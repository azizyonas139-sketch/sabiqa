// Sabiqa edge helper (Cloudflare Worker, free plan). One file, no dependencies.
//   GET  /health
//   GET  /votes?keys=a,b      shared outcome tallies         (D1)
//   POST /vote                {key, worked, uid}             (D1, one vote per uid per key)
//   POST /unsolved            {q}   |  GET /unsolved?limit=  (D1: demand map = what people asked and we could not answer)
//   GET  /search?q=&lang=     general web results            (Brave Search API key in secret BRAVE_KEY; optional)
//   GET  /fetch?url=          page fetch for sources that browsers cannot reach (CORS) -- robots.txt respected, SSRF-guarded
// Only origins listed in ALLOWED_ORIGIN may call it (browsers). // TECH DEBT: Origin can be forged by non-browser clients;
// the in-memory rate limit is per isolate. Both reduce, not eliminate, abuse of /fetch and /search.

export const SQL = {
  upsertVote: "INSERT INTO votes (key, uid, worked, ts) VALUES (?, ?, ?, ?) ON CONFLICT(key, uid) DO UPDATE SET worked = excluded.worked, ts = excluded.ts",
  tally: (n) => `SELECT key, SUM(worked) AS pos, COUNT(*) AS n FROM votes WHERE key IN (${Array(n).fill("?").join(",")}) GROUP BY key`,
  unsolvedUpsert: "INSERT INTO unsolved (q, n, ts) VALUES (?, 1, ?) ON CONFLICT(q) DO UPDATE SET n = n + 1, ts = excluded.ts",
  unsolvedTop: "SELECT q, n FROM unsolved ORDER BY n DESC, ts DESC LIMIT ?",
};

const UA = "SabiqaBot/0.1 (+https://github.com/azizyonas139-sketch/sabiqa)";
const KEY_RE = /^[a-z]{1,8}:[A-Za-z0-9_.-]{1,60}:[A-Za-z0-9_.-]{1,60}$/;
const UID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_FETCH_BYTES = 400000;
const ALLOWED_TYPES = /^(text\/html|application\/json|text\/plain|application\/xhtml\+xml)/i;

const buckets = new Map();
export function _resetLimits() { buckets.clear(); robotsCache.clear(); }
function limited(ip, name, limit, windowMs = 3600000, now = Date.now()) {
  const k = name + "|" + ip, b = (buckets.get(k) || []).filter((t) => now - t < windowMs);
  if (b.length >= limit) { buckets.set(k, b); return true; }
  b.push(now); buckets.set(k, b); return false;
}

const allowedOrigins = (env) => String(env.ALLOWED_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean);
function cors(request, env) {
  const o = request.headers.get("Origin");
  if (!o || !allowedOrigins(env).includes(o)) return null;
  return { "Access-Control-Allow-Origin": o, Vary: "Origin", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "content-type", "Access-Control-Max-Age": "86400" };
}
const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff", ...extra } });

// ---------- target validation (SSRF) ----------
export function validateTarget(raw) {
  let u; try { u = new URL(raw); } catch { return null; }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || (u.port && u.port !== "443")) return null;
  if (!h.includes(".") || h === "localhost" || /\.(local|localhost|internal|lan|home|corp)$/.test(h)) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":") || h.startsWith("[")) return null;   // IP literals (v4/v6)
  if (u.username || u.password) return null;
  return u;
}

// ---------- robots.txt (RFC 9309, simplified) ----------
const robotsCache = new Map();
export function robotsAllows(txt, path, ua = "sabiqabot") {
  const groups = []; let cur = null, lastWasUa = false;
  for (const raw of String(txt || "").split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim(); if (!line) continue;
    const i = line.indexOf(":"); if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
    if (k === "user-agent") { if (!lastWasUa) { cur = { uas: [], rules: [] }; groups.push(cur); } cur.uas.push(v.toLowerCase()); lastWasUa = true; }
    else if ((k === "allow" || k === "disallow") && cur) { cur.rules.push([k, v]); lastWasUa = false; }
    else lastWasUa = false;
  }
  const g = groups.find((x) => x.uas.some((a) => a !== "*" && ua.includes(a))) || groups.find((x) => x.uas.includes("*"));
  if (!g) return true;
  let best = null;
  for (const [k, pat] of g.rules) {
    if (!pat) continue;
    const re = new RegExp("^" + pat.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    if (re.test(path)) { const len = pat.length; if (!best || len > best.len || (len === best.len && k === "allow")) best = { len, allow: k === "allow" }; }
  }
  return best ? best.allow : true;
}
async function robotsOk(u) {
  const c = robotsCache.get(u.origin);
  let txt = c && Date.now() - c.t < 3600000 ? c.txt : undefined;
  if (txt === undefined) {
    try {
      const r = await fetch(u.origin + "/robots.txt", { headers: { "user-agent": UA }, signal: AbortSignal.timeout(5000) });
      if (r.status >= 500) txt = "User-agent: *\nDisallow: /";          // unreachable/5xx: assume disallowed
      else if (!r.ok) txt = "";                                           // 4xx: no restrictions
      else txt = (await r.text()).slice(0, 200000);
    } catch { txt = "User-agent: *\nDisallow: /"; }
    robotsCache.set(u.origin, { t: Date.now(), txt });
  }
  return robotsAllows(txt, u.pathname + u.search);
}

async function readCapped(res, cap) {
  const reader = res.body.getReader(), parts = []; let n = 0, truncated = false;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    n += value.length; if (n > cap) { parts.push(value.slice(0, value.length - (n - cap))); truncated = true; await reader.cancel(); break; }
    parts.push(value);
  }
  const buf = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  return { text: new TextDecoder("utf-8").decode(buf), truncated };
}

// ---------- routes ----------
async function handleFetch(url, ip) {
  if (limited(ip, "fetch", 60)) return json({ error: "rate limit" }, 429);
  const t = validateTarget(url.searchParams.get("url"));
  if (!t) return json({ error: "url not allowed" }, 400);
  if (!(await robotsOk(t))) return json({ error: "blocked by robots.txt" }, 403);
  let res;
  try { res = await fetch(t.href, { headers: { "user-agent": UA, accept: "text/html,application/json;q=0.9,text/plain;q=0.8" }, redirect: "follow", signal: AbortSignal.timeout(8000) }); }
  catch { return json({ error: "fetch failed" }, 502); }
  if (!validateTarget(res.url || t.href)) return json({ error: "redirect not allowed" }, 400);
  const type = res.headers.get("content-type") || "";
  if (!ALLOWED_TYPES.test(type)) return json({ error: "content type not allowed", contentType: type }, 415);
  const { text, truncated } = await readCapped(res, MAX_FETCH_BYTES);
  return json({ url: res.url || t.href, status: res.status, contentType: type, body: text, truncated });
}

async function handleSearch(url, env, ip) {
  if (limited(ip, "search", 60)) return json({ error: "rate limit" }, 429);
  if (!env.BRAVE_KEY) return json({ error: "search not configured" }, 501);
  const q = (url.searchParams.get("q") || "").trim().slice(0, 200);
  if (q.length < 3) return json({ error: "query too short" }, 400);
  const lang = url.searchParams.get("lang") === "ar" ? "ar" : "en";
  let r;
  try { r = await fetch("https://api.search.brave.com/res/v1/web/search?" + new URLSearchParams({ q, count: "8", search_lang: lang }), { headers: { accept: "application/json", "x-subscription-token": env.BRAVE_KEY }, signal: AbortSignal.timeout(8000) }); }
  catch { return json({ error: "search failed" }, 502); }
  if (!r.ok) return json({ error: "search provider HTTP " + r.status }, 502);
  const d = await r.json();
  const strip = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
  return json({ results: ((d.web && d.web.results) || []).slice(0, 8).map((x) => ({ title: strip(x.title), snippet: strip(x.description), url: x.url })) });
}

async function readJson(request, max = 2048) {
  const txt = await request.text(); if (txt.length > max) return null;
  try { return JSON.parse(txt); } catch { return null; }
}

async function route(request, env, headers) {
  const url = new URL(request.url), ip = request.headers.get("cf-connecting-ip") || "unknown", p = url.pathname, m = request.method;
  if (p === "/health") return json({ ok: true, search: !!env.BRAVE_KEY, db: !!env.DB }, 200, headers || {});
  if (!headers) return json({ error: "origin not allowed" }, 403);
  const out = (res) => { for (const [k, v] of Object.entries(headers)) res.headers.set(k, v); return res; };

  if (p === "/votes" && m === "GET") {
    const keys = (url.searchParams.get("keys") || "").split(",").filter((k) => KEY_RE.test(k)).slice(0, 60);
    if (!keys.length) return out(json({ tallies: {} }));
    const rows = (await env.DB.prepare(SQL.tally(keys.length)).bind(...keys).all()).results || [];
    const tallies = {}; for (const r of rows) tallies[r.key] = { pos: Number(r.pos), neg: Number(r.n) - Number(r.pos) };
    return out(json({ tallies }));
  }
  if (p === "/vote" && m === "POST") {
    if (limited(ip, "vote", 60)) return out(json({ error: "rate limit" }, 429));
    const b = await readJson(request);
    if (!b || !KEY_RE.test(String(b.key)) || !UID_RE.test(String(b.uid)) || typeof b.worked !== "boolean") return out(json({ error: "bad vote" }, 400));
    await env.DB.prepare(SQL.upsertVote).bind(b.key, b.uid, b.worked ? 1 : 0, Math.floor(Date.now() / 1000)).run();
    return out(json({ ok: true }));
  }
  if (p === "/unsolved" && m === "POST") {
    if (limited(ip, "unsolved", 120)) return out(json({ error: "rate limit" }, 429));
    const b = await readJson(request, 1024), q = b && typeof b.q === "string" ? b.q.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 300) : "";
    if (q.length < 8) return out(json({ error: "bad query" }, 400));
    await env.DB.prepare(SQL.unsolvedUpsert).bind(q, Math.floor(Date.now() / 1000)).run();
    return out(json({ ok: true }));
  }
  if (p === "/unsolved" && m === "GET") {
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit")) || 20));
    return out(json({ top: (await env.DB.prepare(SQL.unsolvedTop).bind(limit).all()).results || [] }));
  }
  if (p === "/search" && m === "GET") return out(await handleSearch(url, env, ip));
  if (p === "/fetch" && m === "GET") return out(await handleFetch(url, ip));
  return out(json({ error: "not found" }, 404));
}

export default {
  async fetch(request, env) {
    const headers = cors(request, env);
    if (request.method === "OPTIONS") return headers ? new Response(null, { status: 204, headers }) : new Response(null, { status: 403 });
    try { return await route(request, env, headers); }
    catch (e) { return json({ error: "internal" }, 500, headers || {}); }
  },
};
