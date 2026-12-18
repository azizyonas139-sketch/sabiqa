// Threads -> Solutions with counted evidence.
// Integrity rules: one vote per author per answer (latest wins); an author cannot confirm their own answer.
import { normalize, snippet } from "./text.js";

const LINK = /https?:\/\/|www\./i;                                // "worked, see my link" is how affiliate spam looks
const squash = (t) => normalize(t).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const MIN_DUPE_LEN = 40;
// Social-influence cues: "worked too", "same here"... are correlated with what came before (Lorenz et al. 2011), so they count half.
const ME_TOO = /\b(too|also|as well|same here|me too|ditto)\b|\+1|انا كمان|وانا كذلك|نفس الشي|معي كمان|ايضا/;
export const herdWeight = (t) => (ME_TOO.test(normalize(t)) ? 0.5 : 1);                                      // short phrases ("worked for me") legitimately repeat

export async function buildSolutions(threads, classifier) {
  const out = [];
  for (const th of threads) {
    const answers = th.posts.filter((p) => p.kind === "answer");
    const comments = th.posts.filter((p) => p.kind === "comment");
    const labels = comments.length ? await classifier(comments.map((c) => c.text)) : [];
    const byParent = new Map();
    comments.forEach((c, i) => {
      if (!byParent.has(c.parentId)) byParent.set(c.parentId, []);
      byParent.get(c.parentId).push([c, labels[i]]);
    });
    for (const a of answers) {
      const sol = {
        key: `${th.source}:${th.id}:${a.id}`, source: th.source, title: th.title || "", text: a.text, url: a.url || th.url,
        author: a.author, ts: a.ts || 0, confirms: 0, fails: 0, askerConfirmed: !!a.accepted,
        lastEvidenceTs: 0, evidence: [], fbPos: 0, fbNeg: 0, score: 0, label: "", votes: a.score || 0, wConfirms: 0, wFails: 0, ignored: { links: 0, dupes: 0 },
      };
      const votes = new Map(), seen = new Set();
      for (const [c, lab] of byParent.get(a.id) || []) {
        if (lab === "none" || !lab) continue;
        if (LINK.test(c.text)) { sol.ignored.links++; continue; }
        const sq = squash(c.text);
        if (sq.length >= MIN_DUPE_LEN) { if (seen.has(sq)) { sol.ignored.dupes++; continue; } seen.add(sq); }
        const who = c.author || `anon-${c.id}`;
        if (a.author && who === a.author) continue;        // self-confirmation
        votes.set(who, [c, lab]);
      }
      for (const [c, lab] of votes.values()) {
        const w = herdWeight(c.text);
        if (lab === "confirm") { sol.confirms++; sol.wConfirms += w; sol.lastEvidenceTs = Math.max(sol.lastEvidenceTs, c.ts || 0); }
        else { sol.fails++; sol.wFails += w; }
        sol.evidence.push({ label: lab, author: c.author, url: c.url || sol.url, snippet: snippet(c.text), ts: c.ts || 0 });
      }
      out.push(sol);
    }
  }
  return out;
}
