// Competing ranking strategies over the SAME candidate set. The product claim is only that the last one beats the others,
// and that claim is tested by bench.js on human-judged data -- never assumed.
import { rank } from "./scoring.js";

export const RANKERS = {
  search_order: (s) => s.slice(),                                                     // what a plain search returns
  top_votes: (s) => s.slice().sort((a, b) => (b.votes || 0) - (a.votes || 0)),        // community upvotes
  accepted_first: (s) => s.slice().sort((a, b) => (+!!b.askerConfirmed - +!!a.askerConfirmed) || ((b.votes || 0) - (a.votes || 0))),
  outcome_evidence: (s, nowSec) => rank(s.map((x) => ({ ...x })), nowSec),            // ours
  outcome_independent: (s, nowSec) => rank(s.map((x) => ({ ...x })), nowSec, { weighted: true }),   // ours + herding discount (hypothesis H2)
};

const h = (str) => { let x = 0; for (const c of str) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };

/** Pooled evaluation (TREC style): judge the union of every ranker's top-k, in a hidden deterministic order,
 *  so the judge never sees which strategy proposed what and our own ranker cannot grade its own homework. */
export function poolCandidates(sols, nowSec, k = 3) {
  const seen = new Map();
  for (const fn of Object.values(RANKERS)) for (const s of fn(sols, nowSec).slice(0, k)) if (!seen.has(s.key)) seen.set(s.key, s);
  return [...seen.values()].sort((a, b) => h(a.key) - h(b.key));
}
