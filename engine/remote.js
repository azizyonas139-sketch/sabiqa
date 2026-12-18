// Client for YOUR Cloudflare Worker (worker/src/index.js). Everything degrades gracefully when no Worker URL is set.
import { SourceError } from "./errors.js";

export function createRemote({ getBase, getUid, fetchFn = (...a) => fetch(...a), timeoutMs = 9000 } = {}) {
  const base = () => String((getBase && getBase()) || "").trim().replace(/\/+$/, "");
  const enabled = () => /^https:\/\/[^/]+/.test(base());
  async function call(path, init = {}) {
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
    try {
      const r = await fetchFn(base() + path, { ...init, ...(ctl ? { signal: ctl.signal } : {}) });
      let body = null; try { body = await r.json(); } catch { /* non-json */ }
      if (!r.ok) throw new SourceError(`Worker HTTP ${r.status}${body && body.error ? ": " + body.error : ""}`);
      return body || {};
    } catch (e) { if (e && e.name === "AbortError") throw new SourceError("Worker timeout"); throw e; }
    finally { if (timer) clearTimeout(timer); }
  }
  const post = (path, data) => call(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  return {
    enabled,
    async tallies(keys) { return keys.length ? (await call("/votes?keys=" + encodeURIComponent(keys.join(",")))).tallies || {} : {}; },
    vote(key, worked) { return post("/vote", { key, worked, uid: getUid() }); },
    logUnsolved(q) { return post("/unsolved", { q }); },
    async search(q, lang) { return (await call(`/search?q=${encodeURIComponent(q)}&lang=${lang}`)).results || []; },
    fetchPage(url) { return call("/fetch?url=" + encodeURIComponent(url)); },
  };
}
