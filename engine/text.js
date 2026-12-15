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
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي");
}

const STOP = new Set("the a an is are was be to of in on for and or it my i me this that with not no do does did how why what can في من على الى عن مع هذا هذه ما لا هل كيف لماذا انا لي".split(" "));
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

export function stepsFromText(text, max = 5) {
  const lines = stripHtml(text).split("\n").map((l) => l.trim().replace(/^[-*•\s]+/, "")).filter(Boolean);
  const numbered = lines.filter((l) => /^\d+[.)]/.test(l));
  return (numbered.length ? numbered : lines).slice(0, max).map((l) => l.replace(/^\d+[.)]\s*/, "").slice(0, 200));
}
