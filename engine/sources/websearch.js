// GENERAL lane via the Worker's /search (Brave Search API key lives only in the Worker secret). Not outcome evidence.
import { hasArabic, snippet } from "../text.js";

export function createWebSearch({ remote }) {
  return {
    name: "web", lane: "general",
    supports() { return remote.enabled(); },
    async search(query, original) {
      const text = original || query;
      const res = await remote.search(hasArabic(text) ? text : query, hasArabic(text) ? "ar" : "en");
      return res.slice(0, 6).map((r) => ({ title: r.title, snippet: snippet(r.snippet, 220), url: r.url, source: "web", ts: 0 }));
    },
  };
}
