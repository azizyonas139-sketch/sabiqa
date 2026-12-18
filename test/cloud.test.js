import test from "node:test";
import assert from "node:assert/strict";
import { createRemote } from "../engine/remote.js";
import { createBrain } from "../engine/brain.js";
import { createStore, memoryStorage } from "../engine/store.js";
import { createWebSearch } from "../engine/sources/websearch.js";
import { createDiscourse, parseDiscourse } from "../engine/sources/discourse.js";
import { createApp } from "../engine/app.js";
import worker, { SQL, _resetLimits } from "../worker/src/index.js";
import { NOW, resp, fakeSource, thread, ans, com } from "../support/helpers.js";

const WORKER = "https://sabiqa-proxy.test";

test("remote client: disabled without https URL, errors are readable, calls hit the right paths", async () => {
  const calls = [];
  const f = async (u, o) => { calls.push([u, o && o.method]); return resp({ tallies: { "se:a:b": { pos: 2, neg: 1 } }, results: [{ title: "t" }], ok: true }); };
  const off = createRemote({ getBase: () => "", getUid: () => "u", fetchFn: f });
  assert.equal(off.enabled(), false);
  assert.equal(createRemote({ getBase: () => "http://insecure.test", getUid: () => "u", fetchFn: f }).enabled(), false);
  const r = createRemote({ getBase: () => WORKER + "/", getUid: () => "uid-12345678", fetchFn: f });
  assert.ok(r.enabled());
  assert.deepEqual(await r.tallies(["se:a:b"]), { "se:a:b": { pos: 2, neg: 1 } });
  await r.vote("se:a:b", true);
  assert.equal(calls[0][0], WORKER + "/votes?keys=se%3Aa%3Ab"); assert.equal(calls[1][1], "POST");
  await assert.rejects(createRemote({ getBase: () => WORKER, getUid: () => "u", fetchFn: async () => resp({ error: "rate limit" }, 429) }).search("q", "en"), /429: rate limit/);
});

// two devices, one shared (fake) Worker with a real tally: a vote from device A changes what device B sees
function sharedWorld() {
  const votes = new Map();
  const db = { prepare: (sql) => ({ bind: (...a) => ({
    async run() { if (sql === SQL.upsertVote) votes.set(a[0] + "|" + a[1], { key: a[0], worked: a[2] }); if (sql === SQL.unsolvedUpsert) world.unsolved.push(a[0]); },
    async all() { const g = {}; for (const v of votes.values()) if (a.includes(v.key)) { g[v.key] = g[v.key] || { key: v.key, pos: 0, n: 0 }; g[v.key].pos += v.worked; g[v.key].n++; } return { results: Object.values(g) }; },
  }) }) };
  const world = { unsolved: [], fetch: async (url, init) => { const u = new URL(url); return worker.fetch(new Request(url, { method: init && init.method, headers: { ...(init && init.headers), Origin: "https://azizyonas139-sketch.github.io", "cf-connecting-ip": "5.5.5.5" }, body: init && init.body }), { ALLOWED_ORIGIN: "https://azizyonas139-sketch.github.io", DB: db }); } };
  return world;
}
const TWO = [thread("t", "se", [ans("a1", "Fix A", { author: "x" }), com("c1", "a1", "worked", "u1"), ans("a2", "Fix B", { author: "y" }), com("c2", "a2", "worked", "u2")])];

test("shared votes: device A's report changes device B's ranking; unsolved questions reach the shared demand map", async () => {
  _resetLimits();
  const w = sharedWorld();
  const device = (uid) => createBrain({ sources: [fakeSource("se", TWO)], store: createStore(), now: () => NOW,
    remote: createRemote({ getBase: () => WORKER, getUid: () => uid, fetchFn: (u, i) => w.fetch(u.replace(WORKER, "https://w.example"), i) }) });
  const A = device("device-aaaaaaaa"), B = device("device-bbbbbbbb");
  const Q = "wifi connected but no internet on phone";
  const first = await A.ask(Q), keyB = first.solutions[1].key;
  A.feedback(keyB, true); await new Promise((r) => setTimeout(r, 30));
  const seenByB = await B.ask(Q);
  assert.equal(seenByB.solutions[0].key, keyB);                            // B has never voted, yet sees A's evidence
  assert.equal(seenByB.solutions[0].confirms, 2);
  const none = await createBrain({ sources: [fakeSource("se", [])], store: createStore(), now: () => NOW,
    remote: createRemote({ getBase: () => WORKER, getUid: () => "device-cccccccc", fetchFn: (u, i) => w.fetch(u.replace(WORKER, "https://w.example"), i) }) }).ask("printer jams every single page");
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(none.kind, "no_evidence"); assert.deepEqual(w.unsolved, ["printer jams every single page"]);
});

test("worker down: engine still answers from local data and says why", async () => {
  const brain = createBrain({ sources: [fakeSource("se", TWO)], store: createStore(), now: () => NOW,
    remote: createRemote({ getBase: () => WORKER, getUid: () => "device-aaaaaaaa", fetchFn: async () => { throw new Error("network down"); } }) });
  const r = await brain.ask("wifi connected but no internet on phone");
  assert.equal(r.kind, "solution"); assert.ok(r.notes.some((n) => n.source === "worker"));
});

test("general lane through the Worker: web results first, labelled web", async () => {
  const remote = { enabled: () => true, search: async (q, lang) => [{ title: "A", snippet: "s", url: "https://a.example" }] };
  const src = createWebSearch({ remote });
  assert.ok(src.supports()); assert.equal(src.lane, "general");
  assert.deepEqual((await src.search("q", "كيف اغسل وجهي"))[0], { title: "A", snippet: "s", url: "https://a.example", source: "web", ts: 0 });
  assert.equal(createWebSearch({ remote: { enabled: () => false } }).supports(), false);
});

const topic = { id: 77, slug: "router-no-internet", title: "Router has no internet", post_stream: { posts: [
  { id: 1, post_number: 1, username: "op", cooked: "<p>help</p>", created_at: "2026-01-01T00:00:00Z" },
  { id: 2, post_number: 2, username: "ann", cooked: "<p>Reboot the router</p>", created_at: "2026-01-02T00:00:00Z", accepted_answer: true },
  { id: 3, post_number: 3, username: "bob", cooked: "<p>worked for me</p>", reply_to_post_number: 2, created_at: "2026-01-03T00:00:00Z" },
  { id: 4, post_number: 4, username: "cara", cooked: "<p>didn't work</p>", reply_to_post_number: 2, created_at: "2026-01-04T00:00:00Z" },
  { id: 5, post_number: 5, username: "dan", cooked: "<p>Change DNS</p>", reply_to_post_number: 1, created_at: "2026-01-05T00:00:00Z" },
  { id: 6, post_number: 6, username: "eve", cooked: "<p>nested reply ignored</p>", reply_to_post_number: 3, created_at: "2026-01-06T00:00:00Z" } ] } };

test("discourse: replies become answers, replies-to-replies become comments, accepted flag kept", () => {
  const th = parseDiscourse("https://forum.example", topic);
  assert.deepEqual(th.posts.filter((p) => p.kind === "answer").map((p) => p.id), ["2", "5"]);
  assert.deepEqual(th.posts.filter((p) => p.kind === "comment").map((p) => [p.id, p.parentId]), [["c3", "2"], ["c4", "2"]]);
  assert.equal(th.posts[0].accepted, true); assert.match(th.posts[0].url, /\/router-no-internet\/77\/2$/);
});

test("discourse source: finds threads via Worker search, reads JSON via Worker fetch, reports robots refusals", async () => {
  const remote = { enabled: () => true,
    search: async () => [{ url: "https://forum.example/t/router-no-internet/77" }, { url: "https://blog.example/post" }, { url: "https://other.example/t/x/9" }],
    fetchPage: async (u) => { if (u.includes("other.example")) throw new Error("Worker HTTP 403: blocked by robots.txt"); return { body: JSON.stringify(topic) }; } };
  const th = await createDiscourse({ remote }).search("router no internet", "router no internet");
  assert.equal(th.length, 1); assert.equal(th[0].source, "forum");
  const allBlocked = { ...remote, fetchPage: async () => { throw new Error("Worker HTTP 403: blocked by robots.txt"); } };
  await assert.rejects(createDiscourse({ remote: allBlocked }).search("router no internet", "x"), /robots/);
});

test("app wiring: Worker URL setting turns the cloud features on", async () => {
  const storage = memoryStorage();
  const app = createApp({ storage, fetchFn: async () => resp({}), now: () => NOW });
  app.saveKeys({ yt: "", gemini: "", worker: " https://sabiqa-proxy.test " });
  assert.equal(app.getKeys().worker, "https://sabiqa-proxy.test");
  assert.equal(storage.getItem("sabiqa:uid"), null);                 // no identity is created until the first shared vote
  app.brain.feedback("se:a:b", true); await new Promise((r) => setTimeout(r, 20));
  assert.ok(storage.getItem("sabiqa:uid").length >= 16);
});
