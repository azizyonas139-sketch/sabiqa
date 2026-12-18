// Measurement tools. THE LABELED SET IS SYNTHETIC (hand-written): it tests the harness and the baseline,
// NOT real-world accuracy. Replace with ~100-300 real labeled comments (see audit.html for the full-pipeline audit).
import { heuristicClassifier } from "./classify.js";

export const LABELED = [
  ["Worked for me, thanks!", "confirm"], ["That fixed it.", "confirm"], ["solved my problem", "confirm"],
  ["this works on Android 14 too", "confirm"], ["did the trick", "confirm"], ["problem is gone now", "confirm"],
  ["اشتغل الحمد لله", "confirm"], ["نجح معي", "confirm"], ["تم الحل شكراً", "confirm"], ["زبطت معي", "confirm"],
  ["Didn't work, same problem.", "fail"], ["doesn't work for me", "fail"], ["no luck", "fail"],
  ["still happens after reboot", "fail"], ["stopped working after the update", "fail"],
  ["ما اشتغل معي", "fail"], ["لم ينجح", "fail"], ["نفس المشكلة", "fail"],
  ["Did this work for you?", "none"], ["Which Android version are you on?", "none"],
  ["Thanks for the explanation", "none"], ["هل جرّبت إعادة التشغيل؟", "none"],
  ["ادعولي انجح كلش تعبت", "none"], ["انا من اشد معجبين الدحيح واتمنى من الله يحقق احلامي", "none"], ["نجح ابني في الامتحان", "none"], ["الحمد لله اشتغل معي", "confirm"],   // regressions from real screenshots
  ["worked until the update, now it's broken", "fail"],      // known hard: mixed claim
  ["I thought it would work but sadly no", "fail"],          // known hard: hedged negative
];

export async function evaluateClassifier(classifier = heuristicClassifier, labeled = LABELED) {
  const preds = await classifier(labeled.map((x) => x[0]));
  const wrong = labeled.map((x, i) => [x[0], x[1], preds[i]]).filter((r) => r[1] !== r[2]);
  return { n: labeled.length, accuracy: 1 - wrong.length / labeled.length, wrong };
}

/** rows: [{problem, kind, solutions:[{correct: true|false|null}]}] -> the numbers the product is judged by. */
export function summarizeAudit(rows) {
  const total = rows.length;
  const answered = rows.filter((r) => r.kind === "solution" && r.solutions.length > 0);
  let judged = 0, correct = 0;
  for (const r of answered) for (const s of r.solutions) if (s.correct === true || s.correct === false) { judged++; if (s.correct) correct++; }
  return { total, coverage: total ? answered.length / total : 0, judged, precision: judged ? correct / judged : null };
}
