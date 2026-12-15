// THE ENGINE CORE. ask(text) -> { kind, solutions, avoid, notes }.
// kinds: solution | no_evidence | refer | need_detail | no_source | busy
// Principle: a solution is shown ONLY if at least one real person reported an outcome. Otherwise we say so.
import { heuristicClassifier } from "./classify.js";
import { buildSolutions } from "./aggregate.js";
import { checkSafety } from "./safety.js";
import { counts, rank } from "./scoring.js";
import { hasArabic, normalize, snippet, stepsFromText } from "./text.js";

const withTimeout = (p, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error("timeout")), ms); p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); }); });

export function createBrain({ sources, store, classifier = heuristicClassifier, rewriter = null, now = () => Date.now(), maxShown = 2, sourceTimeoutMs = 25000 }) {
  async function ask(raw) {
    const text = String(raw || "").trim().slice(0, 500);
    const notes = [];
    const base = { solutions: [], avoid: [], notes };
    const risk = checkSafety(text);
    if (risk) return { kind: "refer", category: risk.category, message: risk.message, ...base };
    if (text.length < 12 || text.split(/\s+/).length < 3)
      return { kind: "need_detail", message: "اكتب المشكلة بجملة كاملة: ما الذي لا يعمل، وعلى أي جهاز أو برنامج؟", ...base };

    let query = text;
    if (rewriter && hasArabic(text)) {
      try { query = (await rewriter(text)) || text; } catch (e) { notes.push({ source: "rewriter", error: String(e.message || e) }); }
    }
    const active = sources.filter((s) => { try { return s.supports(query, text); } catch { return false; } });
    if (!active.length) return { kind: "no_source", message: "لا يوجد مصدر متاح لهذا السؤال. أضف مفتاح YouTube من الإعدادات، أو اكتب السؤال بالإنجليزية.", ...base };

    const ck = normalize(query) + "|" + active.map((s) => s.name).join(",");
    let threads = store.cacheGet(ck, now());
    if (!threads) {
      const res = await Promise.allSettled(active.map((s) => withTimeout(s.search(query), sourceTimeoutMs)));
      threads = []; let failed = 0, quota = 0;
      res.forEach((r, i) => {
        if (r.status === "fulfilled") threads.push(...r.value);
        else { failed++; if (r.reason && r.reason.name === "QuotaError") quota++; notes.push({ source: active[i].name, error: String(r.reason && r.reason.message || r.reason) }); }
      });
      if (failed === active.length && quota > 0) return { kind: "busy", message: "وصلت المنصة حدّها اليومي من عمليات البحث. جرّب غداً.", ...base };
      if (failed === 0) store.cacheSet(ck, threads, now());
    }

    const sols = await buildSolutions(threads, classifier);
    const votes = store.votes();
    for (const s of sols) { if (votes[s.key] === 1) s.fbPos = 1; else if (votes[s.key] === 0) s.fbNeg = 1; }
    const ranked = rank(sols, Math.floor(now() / 1000));
    const avoid = ranked.filter((s) => s.fails >= 2 && s.fails > s.confirms);
    const shown = ranked.filter((s) => { const c = counts(s); return c.pos + c.neg > 0 && s.score > 0 && !avoid.includes(s); }).slice(0, maxShown);
    if (!shown.length) { store.logUnsolved(text); return { kind: "no_evidence", ...base }; }

    const view = (s) => ({ key: s.key, source: s.source, steps: stepsFromText(s.text).length ? stepsFromText(s.text) : [snippet(s.text, 120)],
      label: s.label, confirms: s.confirms + s.fbPos, fails: s.fails + s.fbNeg, accepted: s.askerConfirmed, lastConfirmed: s.lastEvidenceTs,
      url: s.url, author: s.author, proof: s.evidence.slice(0, 4) });
    return { kind: "solution", solutions: shown.map(view), avoid: avoid.slice(0, 2).map((s) => view(s).steps[0]), notes };
  }
  function feedback(key, worked) { store.vote(key, worked); }
  return { ask, feedback };
}
