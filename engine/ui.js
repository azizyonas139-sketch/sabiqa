// Main page logic. DOM built with textContent only (evidence text comes from the internet: never innerHTML).
import { createApp } from "./app.js";

const SRC = { yt: "يوتيوب", se: "Stack Exchange", wiki: "ويكيبيديا", web: "الويب", forum: "منتدى" };
const el = (doc, tag, cls, txt) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
const safeLink = (doc, href, text, cls) => { if (!/^https:\/\//.test(href || "")) return null; const a = el(doc, "a", cls, text); a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; };

export function mount(doc, { storage, fetchFn, now }) {
  const app = createApp({ storage, fetchFn, now });
  const $ = (id) => doc.getElementById(id);
  let busy = false;

  function card(s, i) {
    const c = el(doc, "div", "c" + (i === 0 ? " top" : ""));
    c.appendChild(el(doc, "div", "t", i === 0 ? "الحل الأرجح" : "إن لم ينجح، جرّب"));
    const ol = el(doc, "ol"); s.steps.forEach((x) => ol.appendChild(el(doc, "li", "", x))); c.appendChild(ol);
    const meta = el(doc, "div"); meta.appendChild(el(doc, "span", "b", SRC[s.source] || s.source)); meta.appendChild(el(doc, "span", "b", s.label));
    if (s.accepted) meta.appendChild(el(doc, "span", "b", "قبله السائل"));
    c.appendChild(meta);
    c.appendChild(el(doc, "div", "t", `أكّده ${s.confirms}، ولم ينجح مع ${s.fails} | تطابق مع سؤالك: ${Math.round((s.relevance || 0) * 100)}%`));
    const link = safeLink(doc, s.url, "المصدر", "t"); if (link) c.appendChild(link);
    if (s.proof.length) {
      const d = el(doc, "details"); d.appendChild(el(doc, "summary", "", "اعرض الدليل"));
      s.proof.forEach((p) => { const row = el(doc, "div", "t", (p.label === "confirm" ? "نجح: " : "فشل: ") + p.snippet + " "); const l = safeLink(doc, p.url, "(التعليق)", "t"); if (l) row.appendChild(l); d.appendChild(row); });
      c.appendChild(d);
    }
    const row = el(doc, "div", "row");
    [["جرّبته ونجح", true], ["جرّبته ولم ينجح", false]].forEach(([label, worked]) => {
      const b = el(doc, "button", "", label); b.type = "button";
      b.onclick = () => { app.brain.feedback(s.key, worked); row.textContent = "سُجّل ردّك على هذا الجهاز"; };
      row.appendChild(b);
    });
    c.appendChild(row);
    return c;
  }

  function generalCards(list, out, title) {
    if (!list || !list.length) return;
    out.appendChild(el(doc, "div", "t", title));
    list.forEach((g) => {
      const c = el(doc, "div", "c"); const a = safeLink(doc, g.url, g.title, "");
      c.appendChild(a || el(doc, "b", "", g.title)); c.appendChild(el(doc, "div", "t", g.snippet));
      c.appendChild(el(doc, "span", "b", SRC[g.source] || g.source)); out.appendChild(c);
    });
  }

  function render(a) {
    const out = $("out"); out.textContent = "";
    if (a.kind === "solution") {
      a.solutions.forEach((s, i) => out.appendChild(card(s, i)));
      if (a.avoid.length) out.appendChild(el(doc, "div", "c", "تجنّب: " + a.avoid.join("؛ ")));
    } else if (a.kind === "general") {
      if (a.results.length) generalCards(a.results, out, "نتائج عامة (معلومات، وليست تجارب أشخاص)");
      else out.appendChild(el(doc, "div", "c", "لم أجد نتائج مناسبة. جرّب صياغة أخرى."));
    } else if (a.kind === "no_evidence") {
      out.appendChild(el(doc, "div", "c", "لم أجد دليلاً كافياً من أشخاص جرّبوا حلاً لمشكلتك. جرّب أن تذكر نوع الجهاز أو رسالة الخطأ بالضبط."));
      generalCards(a.general, out, "نتائج عامة قد تفيدك (غير موثّقة بتجارب أشخاص)");
    } else {
      out.appendChild(el(doc, "div", "c", a.message || "تعذّر الرد."));
    }
    const notes = $("notes"); notes.textContent = "";
    (a.notes || []).forEach((n) => notes.appendChild(el(doc, "div", "t", `${SRC[n.source] || n.source}: ${n.error}`)));
  }

  async function go() {
    if (busy) return;
    const text = $("q").value.trim(); if (!text) return;
    busy = true; $("go").disabled = true;
    const t0 = Date.now(), tick = setInterval(() => { $("st").textContent = `جارٍ البحث... ${Math.round((Date.now() - t0) / 1000)} ث`; }, 1000);
    $("st").textContent = "جارٍ البحث...";
    try { render(await app.brain.ask(text)); }
    catch (e) { render({ kind: "error", message: "حدث خطأ غير متوقع: " + (e && e.message || e), notes: [] }); }
    finally { clearInterval(tick); $("st").textContent = ""; busy = false; $("go").disabled = false; }
  }

  const k = app.getKeys(); $("ytKey").value = k.yt || ""; $("gKey").value = k.gemini || ""; $("wURL").value = k.worker || "";
  $("save").onclick = () => { app.saveKeys({ yt: $("ytKey").value, gemini: $("gKey").value, worker: $("wURL").value }); $("ks").textContent = "حُفظت المفاتيح على هذا الجهاز فقط."; };
  $("go").onclick = go;
  return { app, go };
}
