// GENERAL lane source: Wikipedia search (CORS-enabled with origin=*, no key, Arabic and English).
// Not outcome evidence: it answers "what is / is there / why" questions. Labeled as general information in the UI.
// UNTESTED live (sandbox has no network); mapping is tested with a mocked fetch.
import { getJson } from "../http.js";
import { hasArabic, snippet, stripHtml, tokens } from "../text.js";

export function createWikipedia({ fetchFn = (...a) => fetch(...a), limit = 5, timeoutMs = 12000 } = {}) {
  return {
    name: "wiki", lane: "general",
    supports() { return true; },
    async search(query, original) {
      const text = original || query, lang = hasArabic(text) ? "ar" : "en";
      const q = (lang === "ar" ? tokens(text).join(" ") : query) || text;
      const url = "https://" + lang + ".wikipedia.org/w/api.php?" + new URLSearchParams({ action: "query", list: "search", srsearch: q, srlimit: String(limit), format: "json", utf8: "1", origin: "*" });
      const d = await getJson(fetchFn, url, timeoutMs);
      return ((d.query && d.query.search) || []).map((it) => ({
        title: it.title, snippet: snippet(stripHtml(it.snippet), 220), source: "wiki",
        url: "https://" + lang + ".wikipedia.org/wiki/" + encodeURIComponent(String(it.title).replace(/ /g, "_")), ts: Math.floor(Date.parse(it.timestamp || "") / 1000) || 0,
      }));
    },
  };
}
