// Threads -> Solutions with counted evidence.
// Integrity rules: one vote per author per answer (latest wins); an author cannot confirm their own answer.
import { snippet } from "./text.js";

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
        key: `${th.source}:${th.id}:${a.id}`, source: th.source, text: a.text, url: a.url || th.url,
        author: a.author, ts: a.ts || 0, confirms: 0, fails: 0, askerConfirmed: !!a.accepted,
        lastEvidenceTs: 0, evidence: [], fbPos: 0, fbNeg: 0, score: 0, label: "",
      };
      const votes = new Map();
      for (const [c, lab] of byParent.get(a.id) || []) {
        if (lab === "none" || !lab) continue;
        const who = c.author || `anon-${c.id}`;
        if (a.author && who === a.author) continue;        // self-confirmation
        votes.set(who, [c, lab]);
      }
      for (const [c, lab] of votes.values()) {
        if (lab === "confirm") { sol.confirms++; sol.lastEvidenceTs = Math.max(sol.lastEvidenceTs, c.ts || 0); }
        else sol.fails++;
        sol.evidence.push({ label: lab, author: c.author, url: c.url || sol.url, snippet: snippet(c.text), ts: c.ts || 0 });
      }
      out.push(sol);
    }
  }
  return out;
}
