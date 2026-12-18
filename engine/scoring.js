// Evidence -> probability-like score. Counting, not vibes. Small samples are penalised (Wilson lower bound).
export const HALF_LIFE_DAYS = 1095;   // tunable, UNTESTED on real data
export const RECENCY_FLOOR = 0.3;
export const UNKNOWN_AGE = 0.8;

export function wilsonLower(pos, n, z = 1.96) {
  if (n <= 0) return 0;
  const p = pos / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n);
  return Math.max(0, (c - m) / d);
}

export function recencyFactor(tsSec, nowSec) {
  if (!tsSec) return UNKNOWN_AGE;
  const age = Math.max(0, (nowSec - tsSec) / 86400);
  return Math.max(RECENCY_FLOOR, Math.pow(0.5, age / HALF_LIFE_DAYS));
}

export function counts(s, weighted = false) {
  const c = weighted && s.wConfirms !== undefined ? s.wConfirms : s.confirms, f = weighted && s.wFails !== undefined ? s.wFails : s.fails;
  return { pos: c + (s.askerConfirmed ? 1 : 0) + s.fbPos, neg: f + s.fbNeg };
}

export function confidenceLabel(s, weighted = false) {
  const { pos, neg } = counts(s, weighted), n = pos + neg;
  if (!n) return "بلا تأكيد بعد";
  if (neg === 0 && pos < 3) return `تأكيد محدود (${pos})`;
  const lb = wilsonLower(pos, n);
  return lb >= 0.55 ? "نجح مع أغلب من جرّبوه" : lb >= 0.3 ? "نجح مع بعضهم" : "نتائجه متضاربة";
}

export function rank(solutions, nowSec, { weighted = false } = {}) {
  for (const s of solutions) {
    const { pos, neg } = counts(s, weighted);
    s.score = wilsonLower(pos, pos + neg) * recencyFactor(s.lastEvidenceTs || s.ts, nowSec);
    s.label = confidenceLabel(s, weighted);
  }
  return [...solutions].sort((a, b) => b.score - a.score || counts(b, weighted).pos - counts(a, weighted).pos);
}
