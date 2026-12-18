// THE ENGINE CORE. ask(text) -> { kind, solutions, avoid, notes }.
// kinds: solution | no_evidence | refer | need_detail | not_a_problem | no_source | busy
// Principle: a solution is shown ONLY if at least one real person reported an outcome. Otherwise we say so.
// Research loop (bounded): understand -> search -> read -> verify -> if nothing proven, REFORMULATE once -> report.
import { heuristicClassifier } from "./classify.js";
import { buildSolutions } from "./aggregate.js";
import { checkSafety } from "./safety.js";
import { classifyScope } from "./scope.js";
import { counts, rank } from "./scoring.js";
import { poolCandidates } from "./rankers.js";
import { hasArabic, isRelevant, normalize, relevance, snippet, stepsFromText, tokens } from "./text.js";

const withTimeout = (p, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error("timeout")), ms); p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); }); });

/** Gap -> search again: keep the 4 longest (most specific) words. Deterministic, no model. */
export function trimQuery(q) { return [...new Set(tokens(q))].sort((a, b) => b.length - a.length).slice(0, 4).join(" "); }

export function createBrain({ sources: allSources, store, classifier = heuristicClassifier, rewriter = null, understander = null, remote = null, independence = false, now = () => Date.now(), maxShown = 2, sourceTimeoutMs = 25000, maxAttempts = 2 }) {
  const sources = allSources.filter((s) => s.lane !== "general"), generalSources = allSources.filter((s) => s.lane === "general");
  const view = (s) => ({ key: s.key, source: s.source, steps: stepsFromText(s.text).length ? stepsFromText(s.text) : [snippet(s.text, 120)],
    label: s.label, relevance: s.relevance || 0, confirms: s.confirms + (s.askerConfirmed ? 1 : 0) + s.fbPos, fails: s.fails + s.fbNeg,
    accepted: s.askerConfirmed, lastConfirmed: s.lastEvidenceTs, url: s.url, author: s.author, proof: s.evidence.slice(0, 4) });

  async function general(query, text, notes) {
    const res = await Promise.allSettled(generalSources.map((g) => withTimeout(g.search(query, text), sourceTimeoutMs)));
    const out = [];
    res.forEach((r, i) => { if (r.status === "fulfilled") out.push(...r.value); else notes.push({ source: generalSources[i].name, error: String((r.reason && r.reason.message) || r.reason) }); });
    return out.slice(0, 5);
  }

  async function run(query, text, notes) {
    const active = sources.filter((s) => { try { return s.supports(query, text); } catch { return false; } });
    if (!active.length) return { noSource: true };
    const ck = normalize(text) + "|" + normalize(query) + "|" + active.map((s) => s.name).join(",");
    let threads = store.cacheGet(ck, now());
    if (!threads) {
      const res = await Promise.allSettled(active.map((s) => withTimeout(s.search(query, text), sourceTimeoutMs)));
      threads = []; let failed = 0, quota = 0;
      res.forEach((r, i) => {
        if (r.status === "fulfilled") threads.push(...r.value);
        else { failed++; if (r.reason && r.reason.name === "QuotaError") quota++; notes.push({ source: active[i].name, error: String((r.reason && r.reason.message) || r.reason) }); }
      });
      if (failed === active.length && quota > 0) return { busy: true };
      if (failed === 0) store.cacheSet(ck, threads, now());
    }
    const all = await buildSolutions(threads, classifier);
    const sols = all.filter((s) => {
      const a = relevance(text, s.title), b = relevance(query, s.title), best = a.ratio >= b.ratio ? a : b;
      s.relevance = best.ratio; return isRelevant(best);
    });
    if (all.length > sols.length) notes.push({ source: "filter", error: `استُبعدت ${all.length - sols.length} نتيجة لا تطابق سؤالك` });
    const links = sols.reduce((n, s) => n + s.ignored.links, 0), dupes = sols.reduce((n, s) => n + s.ignored.dupes, 0);
    if (links + dupes) notes.push({ source: "immune", error: `تجاهلتُ ${links} تعليقاً فيه روابط و${dupes} تعليقاً منسوخاً` });
    const votes = store.votes();
    let shared = {};
    if (remote && remote.enabled() && sols.length) {
      try { shared = await remote.tallies(sols.map((s) => s.key).slice(0, 60)); }                    // everyone's outcome reports, not just mine
      catch (e) { notes.push({ source: "worker", error: String((e && e.message) || e) }); }
    }
    for (const s of sols) {
      const t = shared[s.key];
      if (t) { s.fbPos = t.pos; s.fbNeg = t.neg; }                                                    // shared tally already includes my own vote
      else if (votes[s.key] === 1) s.fbPos = 1; else if (votes[s.key] === 0) s.fbNeg = 1;
    }
    const nowSec = Math.floor(now() / 1000), ranked = rank(sols, nowSec, { weighted: independence });
    const avoid = ranked.filter((s) => s.fails >= 2 && s.fails > s.confirms);
    const shown = ranked.filter((s) => { const c = counts(s, independence); return c.pos + c.neg > 0 && s.score > 0 && !avoid.includes(s); }).slice(0, maxShown);
    return { threads, sols, avoid, shown, nowSec };
  }

  async function ask(raw, { debug = false } = {}) {
    const text = String(raw || "").trim().slice(0, 500);
    const notes = [], base = { solutions: [], avoid: [], notes };
    const risk = checkSafety(text);
    if (risk) return { kind: "refer", category: risk.category, message: risk.message, ...base };
    if (text.length < 12 || text.split(/\s+/).length < 3)
      return { kind: "need_detail", message: "اكتب المشكلة بجملة كاملة: ما الذي لا يعمل، وعلى أي جهاز أو برنامج؟", ...base };
    let scope = classifyScope(text), query = text;
    if (understander) {                                          // real understanding when a model is available; rules otherwise
      try {
        const u = await understander(text);
        if (u) {
          if (u.intent === "unsafe") return { kind: "refer", category: "unsafe", message: "هذا الموضوع يحتاج مختصاً (صحة، قانون، كهرباء، غاز). لا نقدّم حلولاً مجمّعة فيه.", ...base };
          scope = u.intent === "fault" || u.intent === "howto" ? "fault" : "knowledge";
          if (u.search_en) query = u.search_en;
        }
      } catch (e) { notes.push({ source: "understander", error: String(e.message || e) }); }
    }
    if (scope === "knowledge") {
      if (!generalSources.length) return { kind: "not_a_problem", message: "سابقة تبحث عن حلول لمشاكل وأعطال جرّبها الناس. سؤالك معلوماتي. اكتبه كمشكلة: ما الذي تريد إصلاحه أو التخلص منه؟", ...base };
      const results = await general(query, text, notes);
      return { kind: "general", results, ...base };
    }

    if (!understander && rewriter && hasArabic(text)) {
      try { query = (await rewriter(text)) || text; } catch (e) { notes.push({ source: "rewriter", error: String(e.message || e) }); }
    }
    let r = await run(query, text, notes);
    if (r.noSource) return { kind: "no_source", message: "لا يوجد مصدر متاح لهذا السؤال. أضف مفتاح YouTube من الإعدادات، أو اكتب السؤال بالإنجليزية.", ...base };
    if (r.busy) return { kind: "busy", message: "وصلت المنصة حدّها اليومي من عمليات البحث. جرّب غداً.", ...base };
    for (let attempt = 1; attempt < maxAttempts && !r.shown.length; attempt++) {
      const q2 = trimQuery(text);
      if (!q2 || q2 === normalize(query)) break;
      notes.push({ source: "planner", error: `لم أجد دليلاً، فأعدت البحث بكلمات أخص: ${q2}` });
      const r2 = await run(q2, text, notes);
      if (r2.busy || r2.noSource) break;
      r = r2; query = q2;
    }
    const extra = debug ? { debug: { threads: r.threads, pool: poolCandidates(r.sols, r.nowSec).map(view) } } : {};
    if (!r.shown.length) { store.logUnsolved(text); if (remote && remote.enabled()) remote.logUnsolved(text).catch(() => {}); return { kind: "no_evidence", general: generalSources.length ? await general(query, text, notes) : [], ...base, ...extra }; }
    return { kind: "solution", solutions: r.shown.map(view), avoid: r.avoid.slice(0, 2).map((s) => view(s).steps[0]), notes, ...extra };
  }
  function feedback(key, worked) { store.vote(key, worked); if (remote && remote.enabled()) remote.vote(key, worked).catch(() => {}); }
  return { ask, feedback };
}
