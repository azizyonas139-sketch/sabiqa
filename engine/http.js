import { SourceError } from "./errors.js";

/** fetch JSON with a hard timeout. Throws SourceError with a readable message (shown to the user as a note). */
export async function getJson(fetchFn, url, timeoutMs = 12000) {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const r = await fetchFn(url, ctl ? { signal: ctl.signal } : undefined);
    let body = null;
    try { body = await r.json(); } catch { /* non-json */ }
    if (!r.ok) throw new SourceError(`HTTP ${r.status}${body && body.error && body.error.message ? ": " + body.error.message : body && body.error_message ? ": " + body.error_message : ""}`);
    if (body && body.error_id) throw new SourceError(`API error ${body.error_id}: ${body.error_message || ""}`);
    return body;
  } catch (e) {
    if (e && e.name === "AbortError") throw new SourceError("timeout");
    throw e;
  } finally { if (timer) clearTimeout(timer); }
}
