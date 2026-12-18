import test from "node:test";
import assert from "node:assert/strict";
import { getJson, _resetBackoff } from "../engine/http.js";
import { buildSolutions } from "../engine/aggregate.js";
import { heuristicClassifier } from "../engine/classify.js";
import { createBrain, trimQuery } from "../engine/brain.js";
import { createStore } from "../engine/store.js";
import { RANKERS, poolCandidates } from "../engine/rankers.js";
import { runBench, precisionAt, mrr, ndcgAt, formatBench } from "../engine/bench.js";
import { NOW, NOW_S, resp, thread, ans, com } from "../support/helpers.js";

test("http: honours the source's backoff request instead of hammering it", async () => {
  _resetBackoff();
  const f = async () => resp({ items: [], backoff: 30 });
  await getJson(f, "https://api.example.test/a");
  await assert.rejects(getJson(f, "https://api.example.test/b"), /backoff/);
  await getJson(f, "https://other.test/a");                              // other hosts unaffected
  _resetBackoff();
});

test("immune: link comments and long copy-paste are ignored, short repeats are not", async () => {
  const long = "I tried this exactly as described and it worked perfectly for my router model";
  const th = thread("t", "x", [
    ans("a1", "1. do X", { author: "ann" }),
    com("c1", "a1", "worked! see https://spam.example/buy", "s1"),
    com("c2", "a1", long, "u1"), com("c3", "a1", long, "u2"), com("c4", "a1", long + "!", "u3"),
    com("c5", "a1", "worked for me", "u4"), com("c6", "a1", "worked for me", "u5"),
  ]);
  const [s] = await buildSolutions([th], heuristicClassifier);
  assert.equal(s.ignored.links, 1);
  assert.equal(s.ignored.dupes, 2);                                       // c3 and c4 (same text after punctuation squash)
  assert.equal(s.confirms, 3);                                            // c2 + two genuine short "worked for me"
});

test("research loop: nothing proven -> one reformulation with the most specific words -> found", async () => {
  const long = "my phone shows wifi connected but there is absolutely no internet lately";
  assert.ok(trimQuery(long).split(" ").length <= 4);
  const calls = [];
  const src = { name: "se", supports: () => true, async search(q) {
    calls.push(q);
    return q.split(" ").length <= 4 ? [thread("t", "se", [ans("a", "1. Reboot router", { author: "x" }), com("c1", "a", "worked", "u1"), com("c2", "a", "that fixed it", "u2")])] : [];
  } };
  const b = createBrain({ sources: [src], store: createStore(), now: () => NOW });
  const r = await b.ask(long);
  assert.equal(r.kind, "solution"); assert.equal(calls.length, 2);
  assert.ok(r.notes.some((n) => n.source === "planner"));
  const none = await createBrain({ sources: [{ name: "se", supports: () => true, async search() { return []; } }], store: createStore(), now: () => NOW, maxAttempts: 1 }).ask(long);
  assert.equal(none.kind, "no_evidence");
});

test("metrics math", () => {
  const rel = new Set(["a", "c"]);
  assert.equal(precisionAt(["a", "b", "c"], rel, 3), 2 / 3);
  assert.equal(mrr(["b", "a"], rel), 0.5);
  assert.equal(mrr(["x"], rel), 0);
  assert.ok(Math.abs(ndcgAt(["a", "c"], rel, 3) - 1) < 1e-9);
  assert.ok(ndcgAt(["b", "a", "c"], rel, 3) < 1);
});

function studyThreads() {
  // top-voted answer has failures; a less popular one has real success reports. Votes != outcomes.
  return [thread("t", "se", [
    ans("a1", "Popular but broken advice", { author: "p" }), com("c1", "a1", "didn't work", "u1"), com("c2", "a1", "no luck", "u2"),
    ans("a2", "Quiet fix that works", { author: "q" }), com("c3", "a2", "worked for me", "u3"), com("c4", "a2", "that fixed it", "u4"),
  ])].map((t) => { t.posts.find((p) => p.id === "a1").score = 900; t.posts.find((p) => p.id === "a2").score = 3; return t; });
}

test("bench: strategies are comparable, pooled candidates are hidden-order and unique", async () => {
  const q = "wifi connected but no internet on phone";
  const rows = [{ question: q, threads: studyThreads(), relevant: ["se:t:a2"] }, { question: q, threads: studyThreads(), relevant: [] }];
  const b = await runBench(rows, { nowSec: NOW_S });
  assert.equal(b.used, 1); assert.equal(b.skipped, 1);
  assert.equal(b.results.top_votes.p1, 0); assert.equal(b.results.outcome_evidence.p1, 1);   // by construction: tests the harness, not reality
  assert.match(formatBench(b), /outcome_evidence/);
  const sols = await buildSolutions(studyThreads(), heuristicClassifier);
  const pool = poolCandidates(sols, NOW_S);
  assert.equal(new Set(pool.map((p) => p.key)).size, pool.length);
  assert.ok(Object.keys(RANKERS).length >= 4);
});

test("brain debug pool: includes candidates even when nothing is proven", async () => {
  const th = [thread("t", "se", [ans("a", "unproven idea", { author: "x" })])];
  const r = await createBrain({ sources: [{ name: "se", supports: () => true, async search() { return th; } }], store: createStore(), now: () => NOW })
    .ask("wifi connected but no internet on phone", { debug: true });
  assert.equal(r.kind, "no_evidence"); assert.equal(r.debug.pool.length, 1); assert.equal(r.debug.threads.length, 1);
});
