// YouTube Data API (official, CORS-enabled). Videos = candidate solutions; comments = outcome reports.
// Works for ANY topic and for Arabic. Needs the USER'S OWN API key (GitHub Pages has no server to hide one).
// Quota per Google docs: ~100 search calls/day by default; we cap at 90 and count locally. UNTESTED live.
import { getJson } from "../http.js";
import { QuotaError, SourceError } from "../errors.js";

const BASE = "https://www.googleapis.com/youtube/v3";
const toSec = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? Math.floor(t / 1000) : 0; };

export function createYouTube({ getKey, store, fetchFn = (...a) => fetch(...a), now = () => Date.now(), searchCap = 90, videos = 5, lang = null, timeoutMs = 12000 } = {}) {
  const url = (path, p) => `${BASE}${path}?${new URLSearchParams(p)}`;
  return {
    name: "yt",
    supports() { return !!(getKey && getKey()); },
    async search(query) {
      const key = getKey();
      if (!key) throw new SourceError("لا يوجد مفتاح YouTube");
      if (store && !store.takeQuota("yt-search", searchCap, now())) throw new QuotaError("سقف البحث اليومي في YouTube");
      const p = { part: "snippet", type: "video", maxResults: videos, q: query, key };
      if (lang) p.relevanceLanguage = lang;
      const items = (await getJson(fetchFn, url("/search", p), timeoutMs)).items || [];
      const out = await Promise.allSettled(items.filter((it) => it.id && it.id.videoId).map(async (it) => {
        const vid = it.id.videoId, sn = it.snippet || {}, link = "https://www.youtube.com/watch?v=" + vid;
        const th = { id: vid, source: "yt", title: sn.title || "", url: link, posts: [
          { id: vid, kind: "answer", text: "شاهد هذا الشرح: " + (sn.title || ""), author: sn.channelTitle || "", ts: toSec(sn.publishedAt), url: link }] };
        const cs = await getJson(fetchFn, url("/commentThreads", { part: "snippet", videoId: vid, maxResults: 100, order: "relevance", textFormat: "plainText", key }), timeoutMs);
        for (const c of cs.items || []) {
          const s = (c.snippet && c.snippet.topLevelComment && c.snippet.topLevelComment.snippet) || {};
          th.posts.push({ id: "c" + c.id, kind: "comment", text: s.textOriginal || s.textDisplay || "", parentId: vid,
            author: (s.authorChannelId && s.authorChannelId.value) || s.authorDisplayName || "", ts: toSec(s.publishedAt), url: `${link}&lc=${c.id}` });
        }
        return th;
      }));
      const ths = out.filter((r) => r.status === "fulfilled").map((r) => r.value);   // comments disabled on some videos: skip them
      if (!ths.length && out.length) throw out[0].reason;
      return ths;
    },
  };
}
