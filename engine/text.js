// Text helpers shared by every module. Pure functions, no DOM, runs in browser and Node.
const DIAC = /[\u064B-\u0652\u0640]/g;
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(t) {
  return String(t || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, n) => (ENT[n.toLowerCase()] !== undefined ? ENT[n.toLowerCase()] : m));
}

export function normalize(t) {
  return decodeEntities(t).toLowerCase().replace(/[\u2019\u2018]/g, "'").replace(DIAC, "")
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
}

const STOP = new Set("the a an is are was be to of in on for and or it my i me this that with not no do does did how why what can but when after keeps every so have has just get got your you at by from as if hello hi please مرحبا مرحبب مرحبا اهلا السلام عليكم لو سمحت من فضلك في من على الى عن مع هذا هذه ما لا هل كيف لماذا انا لي".split(" "));
export function tokens(t) {
  return (normalize(t).match(/[a-z0-9\u0600-\u06FF]+/g) || []).filter((w) => w.length > 1 && !STOP.has(w));
}

export function stripHtml(t) {
  return decodeEntities(String(t || "").replace(/<(br|\/p|\/li|\/pre)\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();
}

export function snippet(t, n = 140) {
  const s = String(t || "").split(/\s+/).join(" ");
  return s.length <= n ? s : s.slice(0, n - 1) + "…";
}

export function hasArabic(t) { return /[\u0600-\u06FF]/.test(t || ""); }
export function hasLatin(t) { return /[A-Za-z]/.test(t || ""); }

function stemAr(w) {
  let x = w.replace(/^(وال|فال|بال|كال|لل|ال)/, "");
  if (x.length >= 4 && /^[لبكا]/.test(x)) x = x.slice(1);               // ل ب ك prefixes and the imperative alef (اغسل -> غسل)
  else if (x.length >= 5 && /^[وف]/.test(x)) x = x.slice(1);
  const m = x.match(/^(.{3,}?)(هم|ها|هن|ني|نا|كم|ات|ون|ين|ان|ي|ه)$/);
  return m ? m[1] : x;
}
export function stem(w) {
  if (/^[a-z]+$/.test(w)) {
    if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
    if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
    return w;
  }
  return /[\u0600-\u06FF]/.test(w) ? stemAr(w) : w;
}
export const stemTokens = (t) => tokens(t).map(stem);

/** How much of the QUESTION is covered by a thread title. {ratio, matched, total} */
export function relevance(queryText, titleText) {
  const q = [...new Set(stemTokens(queryText))];
  const t = new Set(stemTokens(titleText));
  const matched = q.filter((w) => t.has(w)).length;
  return { ratio: q.length ? matched / q.length : 0, matched, total: q.length };
}
export function isRelevant(r) { return r.total <= 2 ? r.matched >= 1 : r.ratio >= 0.4 && r.matched >= 2; }

const CHATTER = /^(first of all|thanks?\b|thank you|hi\b|hello|great\b|cool\b|nice\b|good question|welcome|edit:|update:|note:|disclaimer|i'?m not sure|in my opinion|hope this helps)/i;
export function stepsFromText(text, max = 5) {
  const all = stripHtml(text).split("\n").map((l) => l.trim().replace(/^[-*•\s]+/, "")).filter(Boolean);
  const clean = all.filter((l) => !CHATTER.test(l));
  const lines = clean.length ? clean : all;
  const numbered = lines.filter((l) => /^\d+[.)]/.test(l));
  return (numbered.length ? numbered : lines).slice(0, max).map((l) => l.replace(/^\d+[.)]\s*/, "").slice(0, 200));
}
