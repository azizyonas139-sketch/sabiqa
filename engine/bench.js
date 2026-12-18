// Reproducible comparison of ranking strategies on a labeled dataset.
// dataset row: { question, threads:[...], relevant:[solutionKey,...] }  (relevant = judged correct by a human)
import { buildSolutions } from "./aggregate.js";
import { heuristicClassifier } from "./classify.js";
import { RANKERS } from "./rankers.js";
import { isRelevant, relevance } from "./text.js";

export const precisionAt = (keys, rel, k) => keys.slice(0, k).filter((x) => rel.has(x)).length / k;
export const mrr = (keys, rel) => { const i = keys.findIndex((x) => rel.has(x)); return i < 0 ? 0 : 1 / (i + 1); };
export function ndcgAt(keys, rel, k) {
  const dcg = keys.slice(0, k).reduce((a, x, i) => a + (rel.has(x) ? 1 / Math.log2(i + 2) : 0), 0);
  let idcg = 0; for (let i = 0; i < Math.min(rel.size, k); i++) idcg += 1 / Math.log2(i + 2);
  return idcg ? dcg / idcg : 0;
}

export async function runBench(rows, { classifier = heuristicClassifier, nowSec = Math.floor(Date.now() / 1000), k = 3 } = {}) {
  const res = {}; let skipped = 0, used = 0;
  for (const name of Object.keys(RANKERS)) res[name] = { p1: 0, pk: 0, mrr: 0, ndcg: 0 };
  for (const row of rows) {
    const rel = new Set(row.relevant || []);
    if (!rel.size) { skipped++; continue; }                     // no known-correct answer: cannot score ranking quality
    used++;
    const sols = (await buildSolutions(row.threads, classifier)).filter((s) => isRelevant(relevance(row.question, s.title)));
    for (const [name, fn] of Object.entries(RANKERS)) {
      const keys = fn(sols, nowSec).map((s) => s.key);
      res[name].p1 += precisionAt(keys, rel, 1); res[name].pk += precisionAt(keys, rel, k);
      res[name].mrr += mrr(keys, rel); res[name].ndcg += ndcgAt(keys, rel, k);
    }
  }
  for (const r of Object.values(res)) for (const m of Object.keys(r)) r[m] = used ? r[m] / used : 0;
  return { used, skipped, k, results: res };
}

export function formatBench(b) {
  const f = (x) => x.toFixed(2);
  const lines = [`أسئلة مُقيَّمة: ${b.used} (تخطّيت ${b.skipped} بلا حل صحيح معروف)`, `الترتيب | P@1 | P@${b.k} | MRR | NDCG@${b.k}`];
  for (const [n, r] of Object.entries(b.results)) lines.push(`${n} | ${f(r.p1)} | ${f(r.pk)} | ${f(r.mrr)} | ${f(r.ndcg)}`);
  return lines.join("\n");
}
