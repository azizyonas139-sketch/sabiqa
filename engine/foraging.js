// Optimal-foraging rules for spending scarce API quota (Pirolli & Card information foraging, Charnov marginal value theorem).
//  - SCENT: estimate a candidate's value from cheap cues (its title) BEFORE paying to open it.
//  - PATCH LEAVING: stop opening candidates once an extra batch stops adding evidence (marginal yield fell to zero).
import { relevance } from "./text.js";

export const MIN_SCENT = 0.34;

/** best coverage of the question's words by this title, over every phrasing we have (original + rewritten) */
export function scent(texts, title) {
  return Math.max(0, ...texts.filter(Boolean).map((t) => relevance(t, title).ratio));
}

/** candidates: [{item, scent}]. openFn(item) -> Promise<{result, yield}>. Returns the opened results. */
export async function forage(candidates, openFn, { minScent = MIN_SCENT, batches = [2, 2, 1], patience = 1 } = {}) {
  const pool = candidates.filter((c) => c.scent >= minScent).sort((a, b) => b.scent - a.scent);
  const opened = []; let total = 0, dry = 0, i = 0;
  for (const size of batches) {
    const batch = pool.slice(i, i + size); if (!batch.length) break; i += size;
    const res = await Promise.allSettled(batch.map((c) => openFn(c.item)));
    let gain = 0;
    for (const r of res) if (r.status === "fulfilled") { opened.push(r.value.result); gain += r.value.yield; }
    total += gain; dry = gain === 0 ? dry + 1 : 0;
    if (total > 0 && gain === 0) break;          // we already have evidence and this batch added none: leave the patch
    if (dry > patience) break;                   // nothing found in consecutive batches: this patch is poor
  }
  return opened;
}
