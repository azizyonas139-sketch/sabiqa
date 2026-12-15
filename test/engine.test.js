import test from "node:test";
import assert from "node:assert/strict";
import { stripHtml, stepsFromText, normalize, tokens } from "../engine/text.js";
import { labelOne } from "../engine/classify.js";
import { evaluateClassifier, summarizeAudit } from "../engine/eval.js";
import { wilsonLower, recencyFactor, rank, counts } from "../engine/scoring.js";
import { buildSolutions } from "../engine/aggregate.js";
import { heuristicClassifier } from "../engine/classify.js";
import { checkSafety } from "../engine/safety.js";
import { routeSites, DEFAULT_SITES } from "../engine/router.js";
import { createStore, memoryStorage } from "../engine/store.js";
import { NOW, NOW_S, thread, ans, com } from "../support/helpers.js";

test("text: html, entities, steps", () => {
  assert.equal(stripHtml("<p>Tom &amp; Jerry&#39;s</p><li>x</li>"), "Tom & Jerry's\nx");
  assert.deepEqual(stepsFromText("<ol><li>1. Turn off</li><li>2. Wait</li></ol>"), ["Turn off", "Wait"]);
  assert.deepEqual(stepsFromText("just one line"), ["just one line"]);
  assert.equal(normalize("أَشْتَغَلَ"), "اشتغل");
  assert.ok(!tokens("how do I fix the wifi").includes("the"));
});

test("classifier: labels and baseline accuracy", async () => {
  assert.equal(labelOne("Worked for me!"), "confirm");
  assert.equal(labelOne("didn't work, same problem"), "fail");
  assert.equal(labelOne("it stopped working"), "fail");
  assert.equal(labelOne("Did this work for you?"), "none");
  assert.equal(labelOne("اشتغل الحمد لله"), "confirm");
  assert.equal(labelOne("ما اشتغل معي"), "fail");
  const r = await evaluateClassifier();
  assert.ok(r.accuracy >= 0.8, JSON.stringify(r.wrong));
});

test("scoring: small samples penalised, recency monotonic, ranking", () => {
  assert.ok(wilsonLower(1, 1) < wilsonLower(40, 50));
  assert.equal(wilsonLower(0, 0), 0);
  assert.ok(recencyFactor(NOW_S - 86400, NOW_S) > recencyFactor(NOW_S - 86400 * 4000, NOW_S));
  const mk = (c, f) => ({ confirms: c, fails: f, askerConfirmed: false, fbPos: 0, fbNeg: 0, ts: NOW_S, lastEvidenceTs: NOW_S });
  const r = rank([mk(1, 0), mk(40, 10)], NOW_S);
  assert.equal(r[0].confirms, 40);
});

test("aggregate: one vote per author, no self-confirmation, accepted counts double", async () => {
  const th = thread("t", "x", [
    ans("a1", "1. do X", { author: "ann", accepted: true }),
    com("c1", "a1", "worked for me", "bob"), com("c2", "a1", "worked again", "bob"),
    com("c3", "a1", "worked", "ann"), com("c4", "a1", "didn't work", "cara"), com("c5", "a1", "nice", "dan"),
  ]);
  const [s] = await buildSolutions([th], heuristicClassifier);
  assert.equal(s.confirms, 1); assert.equal(s.fails, 1);
  assert.equal(counts(s).pos, 3);                       // 1 confirm + accepted(2)
});

test("safety and router", () => {
  assert.equal(checkSafety("how to fix wifi"), null);
  assert.equal(checkSafety("what dosage of medication").category, "medical");
  assert.equal(checkSafety("اريد ان اموت").category, "crisis");
  assert.deepEqual(routeSites("remove grease stain from shirt"), ["diy", "lifehacks"]);
  assert.deepEqual(routeSites("zzz qqq"), DEFAULT_SITES);
  assert.ok(routeSites("android wifi car battery stain cooking dog bike").length <= 3);
});

test("store: persistence, cache ttl/lru, daily quota", () => {
  const st = memoryStorage();
  const a = createStore(st); a.vote("k1", true); a.logUnsolved("q1");
  const b = createStore(st);
  assert.equal(b.votes().k1, 1); assert.deepEqual(b.unsolved(), ["q1"]);
  b.cacheSet("c", [1], NOW);
  assert.deepEqual(b.cacheGet("c", NOW + 1000), [1]);
  assert.equal(b.cacheGet("c", NOW + 25 * 3600 * 1000), null);
  for (let i = 0; i < 20; i++) b.cacheSet("k" + i, i, NOW + i);
  assert.ok(Object.keys(JSON.parse(st.getItem("sabiqa:v1")).cache).length <= 15);
  assert.ok(b.takeQuota("q", 2, NOW) && b.takeQuota("q", 2, NOW) && !b.takeQuota("q", 2, NOW));
  assert.ok(b.takeQuota("q", 2, NOW + 86400000));       // next day resets
});

test("audit summary", () => {
  const s = summarizeAudit([
    { problem: "a", kind: "solution", solutions: [{ correct: true }, { correct: false }] },
    { problem: "b", kind: "no_evidence", solutions: [] },
    { problem: "c", kind: "solution", solutions: [{ correct: true }] },
  ]);
  assert.equal(s.total, 3); assert.equal(s.coverage, 2 / 3); assert.equal(s.judged, 3); assert.equal(s.precision, 2 / 3);
});
