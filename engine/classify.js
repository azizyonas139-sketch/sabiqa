// Claim classifier: confirm / fail / none. Heuristic baseline AND the plug-in point for a better model.
// SUSPECTED weak on sarcasm, hedged negatives, mixed claims ("worked until the update"). Measure it: see eval.js.
import { normalize } from "./text.js";

const FAIL = [
  /(did(n't| not)|does(n't| not)|do(n't| not)|won't|can't|no longer|stopped)\s+(\w+\s+)?(work|help|fix|solve)/,
  /not\s+work/, /no luck/, /same (error|problem|issue)/,
  /still (happens|broken|fails|failing|getting|have|the same|not|no)\b/, /\bfailed\b/, /\buseless\b/,
  /ما (اشتغل|نجح|نفع|زبط|اتحل)/, /لم (ينجح|يعمل|ينفع)/, /لا يعمل/, /نفس المشكل/, /ما فادني/,
];
const END = "(?=\\s|$|[.!,،؟?])";
const CONFIRM = [
  /\bwork(ed|s|ing)?\b/, /\bfixed\b/, /\bsolved\b/, /did the trick/, /that did it/, /problem (is )?(gone|resolved)/,
  new RegExp("(?:^|\\s)(?:اشتغل|اشتغلت|زبط|زبطت|اتحل|اتحلت|انحل|انحلت|تم الحل|حلت المشكله|نجح معي|نجحت معي|نجح الحل|نجحت الطريقه)" + END),
];
// Hopes, prayers and exams are not outcome reports ("pray that I succeed" is not "it worked").
const WISH = /ادعولي|ادعو لي|ادعوا لي|دعواتكم|اتمنى|ان شاء الله|انشاء الله|يارب|ربي يوفق|الله يوفق|امتحان|اختبار|نتيجه الثانويه/;

export function labelOne(text) {
  const t = normalize(text).trim();
  if (!t || t.endsWith("?") || t.endsWith("؟") || WISH.test(t)) return "none";
  if (FAIL.some((p) => p.test(t))) return "fail";
  if (CONFIRM.some((p) => p.test(t))) return "confirm";
  return "none";
}

/** Batch interface every classifier implements: (texts) => Promise<labels> | labels */
export function heuristicClassifier(texts) { return texts.map(labelOne); }
