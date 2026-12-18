import test from "node:test";
import assert from "node:assert/strict";
import { createStackExchange } from "../engine/sources/stackexchange.js";
import { createYouTube } from "../engine/sources/youtube.js";
import { geminiRewriter } from "../engine/llm.js";
import { createStore } from "../engine/store.js";
import { NOW, resp } from "../support/helpers.js";

function seFetch(log, { failSites = [] } = {}) {
  return async (url) => {
    log.push(url);
    const u = new URL(url), site = u.searchParams.get("site");
    if (failSites.includes(site)) return resp({ error_id: 502, error_message: "throttle" }, 400);
    if (u.pathname.endsWith("/search/advanced")) return resp({ items: [{ question_id: 11, title: "Oil stain", link: `https://${site}.test/q/11` }] });
    if (u.pathname.endsWith("/answers")) return resp({ items: [{ answer_id: 21, question_id: 11, body: "<p>1. Use dish soap</p>", owner: { display_name: "ann" }, is_accepted: true, creation_date: 1700000000, link: `https://${site}.test/a/21` }] });
    return resp({ items: [{ comment_id: 31, post_id: 21, body: "worked for me", owner: { display_name: "bob" }, creation_date: 1700000100 }] });
  };
}

test("stackexchange: 3 calls per site, mapping, attribution anchors", async () => {
  const log = [];
  const se = createStackExchange({ fetchFn: seFetch(log) });
  assert.ok(se.supports("remove oil stain from shirt")); assert.ok(!se.supports("كيف أزيل البقع"));
  const th = await se.search("remove oil stain from shirt");
  assert.equal(log.length, 6);                                        // diy + lifehacks, 3 calls each
  assert.ok(log.some((u) => u.includes("site=diy")) && log.some((u) => u.includes("site=lifehacks")));
  const t = th[0], a = t.posts.find((p) => p.kind === "answer"), c = t.posts.find((p) => p.kind === "comment");
  assert.equal(a.text, "1. Use dish soap"); assert.equal(a.accepted, true); assert.equal(a.author, "ann");
  assert.equal(c.parentId, "21"); assert.match(c.url, /#comment31_21$/);
});

test("stackexchange: partial site failure tolerated; total failure surfaces", async () => {
  const log = [];
  const th = await createStackExchange({ fetchFn: seFetch(log, { failSites: ["diy"] }) }).search("remove oil stain from shirt");
  assert.ok(th.length >= 1);
  await assert.rejects(createStackExchange({ fetchFn: seFetch([], { failSites: ["diy", "lifehacks"] }) }).search("remove oil stain from shirt"), /throttle/);
});

function ytFetch(log) {
  return async (url) => {
    log.push(url);
    const u = new URL(url);
    if (u.pathname.endsWith("/search")) return resp({ items: [
      { id: { videoId: "v1" }, snippet: { title: "كيف أزيل بقعة زيت بسرعة", channelTitle: "Home", publishedAt: "2025-01-01T00:00:00Z" } },
      { id: { videoId: "v2" }, snippet: { title: "ازالة بقعة زيت بدون تعليقات", channelTitle: "X", publishedAt: "2025-02-01T00:00:00Z" } }] });
    if (u.searchParams.get("videoId") === "v2") return resp({ error: { message: "commentsDisabled" } }, 403);
    return resp({ items: [{ id: "k1", snippet: { topLevelComment: { snippet: { textOriginal: "نجح معي", authorChannelId: { value: "u1" }, publishedAt: "2025-03-01T00:00:00Z" } } } }] });
  };
}

test("youtube: needs key, skips videos without comments, counts quota, errors are readable", async () => {
  const store = createStore();
  let key = null; const log = [];
  const yt = createYouTube({ getKey: () => key, store, fetchFn: ytFetch(log), now: () => NOW, searchCap: 2 });
  assert.equal(yt.supports(), false);
  key = "K";
  assert.equal(yt.supports(), true);
  const th = await yt.search("كيف أزيل بقعة زيت", "كيف أزيل بقعة زيت");
  assert.deepEqual(th.map((t) => t.id), ["v1"]);
  assert.equal(th[0].posts[1].parentId, "v1"); assert.match(th[0].posts[1].url, /&lc=k1$/);
  await yt.search("another"); 
  await assert.rejects(yt.search("third"), (e) => e.name === "QuotaError");
});

test("gemini rewriter: parses text, tolerates missing key and HTTP errors", async () => {
  const ok = geminiRewriter({ getKey: () => "k", fetchFn: async () => resp({ candidates: [{ content: { parts: [{ text: " remove  oil stain shirt " }] } }] }) });
  assert.equal(await ok("بقعة زيت"), "remove oil stain shirt");
  assert.equal(await geminiRewriter({ getKey: () => "" })("x"), null);
  await assert.rejects(geminiRewriter({ getKey: () => "k", fetchFn: async () => resp({}, 429) })("x"), /429/);
});

test("stackexchange: site list fetched once, cached 7 days, drives routing", async () => {
  const log = [], store = createStore();
  const fetchFn = async (url) => {
    log.push(url); const u = new URL(url);
    if (u.pathname.endsWith("/sites")) return resp({ items: [{ site_type: "main_site", api_site_parameter: "crafts", name: "Arts & Crafts", audience: "crafters making paper folding projects" }, { site_type: "meta_site", api_site_parameter: "meta.crafts", name: "Meta", audience: "paper folding" }] });
    return resp({ items: [] });
  };
  const se = createStackExchange({ fetchFn, store, now: () => NOW });
  await se.search("origami paper folding crease keeps tearing").catch(() => {});
  await se.search("origami paper folding crease keeps tearing").catch(() => {});
  assert.equal(log.filter((u) => u.includes("/sites")).length, 1);
  assert.ok(log.some((u) => u.includes("site=crafts")));
  assert.ok(!log.some((u) => u.includes("meta.crafts")));
});
