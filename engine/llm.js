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

// OPTIONAL understanding step (user's own Gemini key): intent + English search keywords. Without a key the engine falls back to keyword rules.
// This is what "understands the question" means here; rules alone cannot. UNTESTED live.
export function geminiUnderstander({ getKey, model = "gemini-2.5-flash-lite", fetchFn = (...a) => fetch(...a) } = {}) {
  return async function understand(text) {
    const key = getKey && getKey();
    if (!key) return null;
    const prompt = 'Classify the user message. Return ONLY JSON: {"intent":"fault|howto|knowledge|news|opinion|unsafe","search_en":"4-8 English keywords"}. ' +
      'fault/howto = the user wants to fix or do something practical. knowledge/news/opinion = wants information. unsafe = medical, legal, mains electricity, gas, self-harm.\nMessage: ' + text;
    const r = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }] }),
    });
    if (!r.ok) throw new Error("Gemini HTTP " + r.status);
    const d = await r.json();
    const out = ((((d.candidates || [])[0] || {}).content || {}).parts || []).map((p) => p.text || "").join("");
    const m = out.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      const j = JSON.parse(m[0]);
      return ["fault", "howto", "knowledge", "news", "opinion", "unsafe"].includes(j.intent) ? { intent: j.intent, search_en: String(j.search_en || "").slice(0, 120) } : null;
    } catch { return null; }
  };
}
