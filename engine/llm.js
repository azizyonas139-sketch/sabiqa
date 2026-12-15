// OPTIONAL query rewriter (Arabic -> short English keywords) using the user's own Gemini key.
// The engine never needs it; it only widens English-source coverage for Arabic questions. UNTESTED live.
export function geminiRewriter({ getKey, model = "gemini-2.5-flash-lite", fetchFn = (...a) => fetch(...a) } = {}) {
  return async function rewrite(text) {
    const key = getKey && getKey();
    if (!key) return null;
    const r = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Rewrite this problem as 4-8 English search keywords. Output the keywords only.\n" + text }] }] }),
    });
    if (!r.ok) throw new Error("Gemini HTTP " + r.status);
    const d = await r.json();
    const out = (((d.candidates || [])[0] || {}).content || {}).parts;
    const s = (out || []).map((p) => p.text || "").join("").trim().replace(/\s+/g, " ").slice(0, 120);
    return s || null;
  };
}
