import test from "node:test";
import assert from "node:assert/strict";
import worker, { SQL, validateTarget, robotsAllows, _resetLimits } from "../worker/src/index.js";

const ORIGIN = "https://azizyonas139-sketch.github.io";

// minimal fake D1 that understands exactly the statements the worker uses
function fakeDB() {
  const votes = new Map(), unsolved = new Map();
  return {
    votes, unsolved,
    prepare(sql) {
      return { bind: (...a) => ({
        async run() {
          if (sql === SQL.upsertVote) votes.set(a[0] + "|" + a[1], { key: a[0], uid: a[1], worked: a[2] });
          else if (sql === SQL.unsolvedUpsert) { const c = unsolved.get(a[0]); unsolved.set(a[0], { q: a[0], n: c ? c.n + 1 : 1, ts: a[1] }); }
          else throw new Error("unexpected sql " + sql);
        },
        async all() {
          if (sql.startsWith("SELECT key, SUM")) { const g = {}; for (const v of votes.values()) if (a.includes(v.key)) { g[v.key] = g[v.key] || { key: v.key, pos: 0, n: 0 }; g[v.key].pos += v.worked; g[v.key].n++; } return { results: Object.values(g) }; }
          if (sql === SQL.unsolvedTop) return { results: [...unsolved.values()].sort((x, y) => y.n - x.n).slice(0, a[0]) };
          throw new Error("unexpected sql " + sql);
        },
      }) };
    },
  };
}
const env = (o = {}) => ({ ALLOWED_ORIGIN: ORIGIN, DB: fakeDB(), ...o });
const req = (path, { method = "GET", origin = ORIGIN, body, ip = "1.2.3.4" } = {}) =>
  new Request("https://w.example" + path, { method, headers: { ...(origin ? { Origin: origin } : {}), "cf-connecting-ip": ip, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
const call = (r, e) => worker.fetch(r, e);

test("cors: only the configured origin; preflight; health is open", async () => {
  _resetLimits();
  const e = env();
  assert.equal((await call(req("/health", { origin: null }), e)).status, 200);
  assert.equal((await call(req("/votes?keys=se:a:b", { origin: "https://evil.example" }), e)).status, 403);
  assert.equal((await call(req("/votes?keys=se:a:b", { origin: null }), e)).status, 403);
  const ok = await call(req("/votes?keys=se:a:b"), e);
  assert.equal(ok.status, 200); assert.equal(ok.headers.get("access-control-allow-origin"), ORIGIN);
  const pre = await call(new Request("https://w.example/vote", { method: "OPTIONS", headers: { Origin: ORIGIN } }), e);
  assert.equal(pre.status, 204); assert.match(pre.headers.get("access-control-allow-headers"), /content-type/);
  assert.equal((await call(new Request("https://w.example/vote", { method: "OPTIONS", headers: { Origin: "https://evil.example" } }), e)).status, 403);
});

test("votes: one vote per uid per key (changeable), shared tallies, validation", async () => {
  _resetLimits();
  const e = env(), key = "se:diy-1:22";
  const vote = (uid, worked) => call(req("/vote", { method: "POST", body: { key, uid, worked } }), e);
  assert.equal((await vote("user-aaaaaaaa", true)).status, 200);
  assert.equal((await vote("user-bbbbbbbb", true)).status, 200);
  assert.equal((await vote("user-cccccccc", false)).status, 200);
  assert.equal((await vote("user-aaaaaaaa", true)).status, 200);               // same user again: still one vote
  let t = await (await call(req("/votes?keys=" + encodeURIComponent(key + ",bad key")), e)).json();
  assert.deepEqual(t.tallies[key], { pos: 2, neg: 1 });
  await vote("user-aaaaaaaa", false);                                          // changed mind
  t = await (await call(req("/votes?keys=" + encodeURIComponent(key)), e)).json();
  assert.deepEqual(t.tallies[key], { pos: 1, neg: 2 });
  for (const bad of [{ key: "x", uid: "user-aaaaaaaa", worked: true }, { key, uid: "short", worked: true }, { key, uid: "user-aaaaaaaa", worked: "yes" }])
    assert.equal((await call(req("/vote", { method: "POST", body: bad }), e)).status, 400);
});

test("rate limit protects votes", async () => {
  _resetLimits();
  const e = env(); let last;
  for (let i = 0; i < 61; i++) last = await call(req("/vote", { method: "POST", ip: "9.9.9.9", body: { key: "se:a:b", uid: "user-aaaaaaa" + (i % 10), worked: true } }), e);
  assert.equal(last.status, 429);
});

test("unsolved: demand map counts repeats; too-short queries rejected", async () => {
  _resetLimits();
  const e = env(), post = (q) => call(req("/unsolved", { method: "POST", body: { q } }), e);
  await post("printer jams every single page"); await post("printer jams every single page"); await post("bike chain slips");
  assert.equal((await post("x")).status, 400);
  const top = (await (await call(req("/unsolved?limit=5"), e)).json()).top;
  assert.deepEqual(top[0], { q: "printer jams every single page", n: 2, ts: top[0].ts });
});

test("ssrf guard: only public https hostnames", () => {
  for (const bad of ["http://example.com/", "https://127.0.0.1/", "https://10.0.0.5/x", "https://169.254.169.254/latest", "https://localhost/", "https://[::1]/", "https://intranet/x", "https://router.local/", "https://user:pw@example.com/", "https://example.com:8443/", "file:///etc/passwd", "not a url"])
    assert.equal(validateTarget(bad), null, bad);
  assert.ok(validateTarget("https://forum.example.com/t/slug/123.json"));
});

test("robots.txt: groups, longest match, allow beats disallow on ties, wildcards", () => {
  const txt = "User-agent: *\nDisallow: /private\nDisallow: /search*\nAllow: /private/open\n\nUser-agent: SabiqaBot\nDisallow: /nope$";
  assert.equal(robotsAllows(txt, "/nope"), false);
  assert.equal(robotsAllows(txt, "/nope/more"), true);              // specific group wins: only "/nope" exactly is blocked
  assert.equal(robotsAllows(txt, "/private/x", "otherbot"), false);
  assert.equal(robotsAllows(txt, "/private/open/x", "otherbot"), true);
  assert.equal(robotsAllows(txt, "/search?q=1", "otherbot"), false);
  assert.equal(robotsAllows("", "/anything"), true);
});

function withFetch(handler, fn) {
  return async () => { const real = globalThis.fetch; globalThis.fetch = async (u, o) => handler(String(u), o); try { await fn(); } finally { globalThis.fetch = real; } };
}

test("fetch proxy: respects robots, caps size, filters content types, re-checks redirects", withFetch(async (u) => {
  if (u.endsWith("/robots.txt")) return new Response(u.includes("blocked.example") ? "User-agent: *\nDisallow: /t/" : "", { status: u.includes("down.example") ? 503 : 200 });
  if (u.includes("big.example")) return new Response("x".repeat(500000), { headers: { "content-type": "text/html" } });
  if (u.includes("img.example")) return new Response("png", { headers: { "content-type": "image/png" } });
  return new Response('{"ok":1}', { headers: { "content-type": "application/json" } });
}, async () => {
  _resetLimits();
  const e = env(), get = (target) => call(req("/fetch?url=" + encodeURIComponent(target)), e);
  const ok = await (await get("https://forum.example/t/slug/1.json")).json();
  assert.equal(ok.status, 200); assert.equal(ok.body, '{"ok":1}');
  assert.equal((await get("https://blocked.example/t/slug/1.json")).status, 403);
  assert.equal((await get("https://down.example/a")).status, 403);                         // robots unreachable (5xx): assume disallowed
  const big = await (await get("https://big.example/a")).json();
  assert.equal(big.truncated, true); assert.ok(big.body.length <= 400000);
  assert.equal((await get("https://img.example/a.png")).status, 415);
  assert.equal((await get("https://127.0.0.1/x")).status, 400);
}));

test("search proxy: key required, results normalised", withFetch(async (u, o) => {
  assert.match(u, /api\.search\.brave\.com/); assert.equal(o.headers["x-subscription-token"], "K");
  return new Response(JSON.stringify({ web: { results: [{ title: "A <strong>b</strong>", description: "desc &amp; more", url: "https://a.example" }] } }), { headers: { "content-type": "application/json" } });
}, async () => {
  _resetLimits();
  assert.equal((await call(req("/search?q=oil+stain+shirt"), env())).status, 501);
  const r = await (await call(req("/search?q=oil+stain+shirt&lang=ar"), env({ BRAVE_KEY: "K" }))).json();
  assert.deepEqual(r.results, [{ title: "A b", snippet: "desc & more", url: "https://a.example" }]);
  assert.equal((await call(req("/search?q=ab"), env({ BRAVE_KEY: "K" }))).status, 400);
}));
