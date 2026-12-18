// Scope gate: Sabiqa finds FIXES that worked for people. A factual / opinion question ("does X cause Y?") is not a fix request.
// Without this, such questions return unrelated videos whose comments say "worked" about something else.
// TECH DEBT: keyword heuristic. Measure false positives on real queries before trusting it.
import { normalize } from "./text.js";

const FAULT = /not working|doesn'?t work|won'?t|can'?t|broken|error|stuck|crash|fix|repair|remove|stop |get rid|unclog|reset|clean|solve|leak|jam|slow|لا يعمل|لا تعمل|ما يشتغل|ما تشتغل|مشكل|عطل|خربان|تعطل|توقف|علق|اصلح|ازيل|احل |اتخلص|انظف|ايقاف|وقف|بطيء|يسرب/;
const KNOWLEDGE = /^(هل|لماذا|ماذا|ما هو|ما هي|من هو|متى|كم |اين)|يسبب|هل صحيح|^(is|are|does|do|why|what|who|when|which) |is it true|\bcauses?\b/;

export function classifyScope(text) {
  const t = normalize(text).trim();
  if (FAULT.test(t)) return "fault";
  if (KNOWLEDGE.test(t)) return "knowledge";
  return "unknown";
}
