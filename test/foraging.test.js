import test from "node:test";
import assert from "node:assert/strict";
import { forage, scent } from "../engine/foraging.js";
import { createYouTube } from "../engine/sources/youtube.js";
import { buildSolutions, herdWeight } from "../engine/aggregate.js";
import { heuristicClassifier } from "../engine/classify.js";
import { rank, counts } from "../engine/scoring.js";
import { createStore } from "../engine/store.js";
import { NOW, NOW_S, resp, thread, ans, com } from "../support/helpers.js";

test("scent: cheap title cue ranks candidates; unrelated titles score ~0", () => {
  assert.ok(scent(["remove oil stain from shirt"], "How to remove an oil stain from a shirt") > 0.6);
  assert.equal(scent(["remove oil stain from shirt"], "Best pizza in town"), 0);
});

test("forage: skips low-scent items, opens best first, leaves the patch when a batch adds nothing", async () => {
  const opened = [];
  const mk = (id, sc, y) => ({ item: { id, y }, scent: sc });
  const res = await forage([mk("a", 0.9, 3), mk("b", 0.8, 2), mk("c", 0.7, 0), mk("d", 0.6, 5), mk("low", 0.1, 9)],
    async (it) => { opened.push(it.id); return { result: it.id, yield: it.y }; });
  assert.deepEqual(opened, ["a", "b", "c", "d"]);          // "low" never opened (no quota spent)
  assert.deepEqual(res, ["a", "b", "c", "d"]);
  const opened2 = [];
  await forage([mk("a", 0.9, 4), mk("b", 0.8, 3), mk("c", 0.7, 0), mk("d", 0.6, 0), mk("e", 0.5, 7)],
    async (it) => { opened2.push(it.id); return { result: it.id, yield: it.y }; });
  assert.deepEqual(opened2, ["a", "b", "c", "d"]);          // batch 2 added nothing after evidence was found: "e" is not opened
});

test("forage: poor patch is abandoned after consecutive dry batches", async () => {
  const opened = [];
  await forage(Array.from({ length: 5 }, (_, i) => ({ item: { id: i }, scent: 0.9 - i * 0.01 })), async (it) => { opened.push(it.id); return { result: it.id, yield: 0 }; });
  assert.equal(opened.length, 4);                           // two dry batches of 2, then stop; the fifth is never opened
});

test("youtube: only videos with scent have their comments fetched (quota saved)", async () => {
  const log = [];
  const f = async (url) => {
    log.push(url); const u = new URL(url);
    if (u.pathname.endsWith("/search")) return resp({ items: ["a", "b", "c", "d"].map((v, i) => ({ id: { videoId: v }, snippet: { title: i < 2 ? "كيف أزيل بقعة زيت من القميص" : "أفضل مطاعم المدينة", channelTitle: "x", publishedAt: "2025-01-01T00:00:00Z" } })) });
    return resp({ items: [{ id: "k", snippet: { topLevelComment: { snippet: { textOriginal: "اشتغل معي", authorChannelId: { value: "u" }, publishedAt: "2025-02-01T00:00:00Z" } } } }] });
  };
  const yt = createYouTube({ getKey: () => "K", store: createStore(), fetchFn: f, now: () => NOW });
  const th = await yt.search("كيف أزيل بقعة زيت من القميص", "كيف أزيل بقعة زيت من القميص");
  assert.equal(th.length, 2);
  assert.equal(log.filter((u) => u.includes("commentThreads")).length, 2);     // 2 comment calls instead of 4
});

test("independence: herd cues count half; the weighted ranker differs only when herding exists", async () => {
  assert.equal(herdWeight("worked for me too"), 0.5);
  assert.equal(herdWeight("same here, that fixed it"), 0.5);
  assert.equal(herdWeight("worked for me"), 1);
  assert.equal(herdWeight("انا كمان اشتغل معي"), 0.5);
  const th = thread("t", "x", [
    ans("a1", "Herd fix", { author: "p" }), com("c1", "a1", "worked too", "u1"), com("c2", "a1", "worked as well", "u2"), com("c3", "a1", "same here worked", "u3"),
    ans("a2", "Independent fix", { author: "q" }), com("c4", "a2", "worked for me", "u4"), com("c5", "a2", "that fixed it", "u5"),
  ]);
  const sols = await buildSolutions([th], heuristicClassifier);
  const [h, i] = [sols[0], sols[1]];
  assert.equal(counts(h).pos, 3); assert.equal(counts(h, true).pos, 1.5);
  assert.equal(counts(i).pos, 2); assert.equal(counts(i, true).pos, 2);
  assert.equal(rank(sols.map((s) => ({ ...s })), NOW_S)[0].text, "Herd fix");                       // unweighted: 3 > 2
  assert.equal(rank(sols.map((s) => ({ ...s })), NOW_S, { weighted: true })[0].text, "Independent fix");   // weighted: 2 > 1.5
});
