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

test("aggregate: one vote per author, no self-confirmation, acceptance counts once", async () => {
  const th = thread("t", "x", [
    ans("a1", "1. do X", { author: "ann", accepted: true }),
    com("c1", "a1", "worked for me", "bob"), com("c2", "a1", "worked again", "bob"),
    com("c3", "a1", "worked", "ann"), com("c4", "a1", "didn't work", "cara"), com("c5", "a1", "nice", "dan"),
  ]);
  const [s] = await buildSolutions([th], heuristicClassifier);
  assert.equal(s.confirms, 1); assert.equal(s.fails, 1);
  assert.equal(counts(s).pos, 2);                       // 1 confirm + asker acceptance(1)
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

import { classifyScope } from "../engine/scope.js";
test("scope: knowledge questions are not fix requests; real faults pass", () => {
  assert.equal(classifyScope("اكل السمك يسبب السمنة"), "knowledge");
  assert.equal(classifyScope("does eating fish cause weight gain"), "knowledge");
  assert.equal(classifyScope("لماذا لا يعمل الواي فاي في هاتفي"), "fault");        // "why" but a real fault
  assert.equal(classifyScope("why is my laptop not working after update"), "fault");
  assert.equal(classifyScope("كيف أزيل بقعة زيت من القميص"), "fault");
  assert.equal(classifyScope("how to fix wifi connected but no internet"), "fault");
  assert.equal(classifyScope("my phone wifi keeps dropping every hour"), "unknown");
  assert.equal(checkSafety("اكل السمك يسبب السمنة").category, "medical");
});

import { relevance, isRelevant } from "../engine/text.js";
import { confidenceLabel } from "../engine/scoring.js";

test("relevance gate: matching titles pass, unrelated ones fail", () => {
  assert.ok(isRelevant(relevance("how to install windows in github", "Install Git on Windows for GitHub")));
  assert.ok(!isRelevant(relevance("how to install windows in github", "Make a bold footnote in LaTeX")));
  assert.ok(isRelevant(relevance("wifi connected but no internet on my phone", "Android: WiFi connected but no internet")));
  assert.ok(!isRelevant(relevance("wifi connected but no internet on my phone", "Wifi")));
});

test("labels: acceptance alone is 'limited', never 'worked for some'", () => {
  const base = { confirms: 0, fails: 0, askerConfirmed: true, fbPos: 0, fbNeg: 0 };
  assert.equal(confidenceLabel(base), "تأكيد محدود (1)");
  assert.equal(confidenceLabel({ ...base, askerConfirmed: false }), "بلا تأكيد بعد");
  assert.equal(confidenceLabel({ ...base, confirms: 9, fails: 1 }), "نجح مع أغلب من جرّبوه");
});

test("steps: chatter lines are dropped, real steps stay", () => {
  const t = "<p>First of all: cool tool! But also...</p><p>1. Activate WSL</p><p>2. Install Ubuntu</p>";
  assert.deepEqual(stepsFromText(t), ["Activate WSL", "Install Ubuntu"]);
  assert.deepEqual(stepsFromText("Thanks for asking"), ["Thanks for asking"]);     // all chatter: keep something
});

import { routeSites as rs } from "../engine/router.js";
test("router: dynamic routing over the full Stack Exchange site list", () => {
  const sites = [{ param: "crafts", name: "Arts & Crafts", audience: "crafters making paper folding projects" },
                 { param: "cooking", name: "Seasoned Advice", audience: "people who cook professionally or as a serious hobby" }];
  assert.deepEqual(rs("origami paper folding crease keeps tearing", 3, sites), ["crafts"]);
  assert.deepEqual(rs("people who want questions about stack exchange", 3, sites), DEFAULT_SITES);   // generic words never route
});
