// Stack Exchange API (CORS-enabled). English content; many NON-technical sites (diy, cooking, gardening, mechanics...).
// UNTESTED live (sandbox has no network): logic is tested with a mocked fetch. 3 calls per site (questions, answers, comments).
// Licence: CC BY-SA with attribution -> every solution keeps author + direct link. Anonymous quota: 300 calls/day per IP (per docs; verify).
import { getJson } from "../http.js";
import { hasArabic, hasLatin, stripHtml } from "../text.js";
import { routeSites } from "../router.js";

const API = "https://api.stackexchange.com/2.3";

export function createStackExchange({ fetchFn = (...a) => fetch(...a), key = null, pageSize = 5, timeoutMs = 12000, store = null, now = () => Date.now() } = {}) {
  const url = (path, p) => `${API}${path}?${new URLSearchParams(key ? { ...p, key } : p)}`;

  async function oneSite(query, site) {
    const qs = (await getJson(fetchFn, url("/search/advanced", { q: query, site, order: "desc", sort: "relevance", pagesize: pageSize, answers: 1 }), timeoutMs)).items || [];
    if (!qs.length) return [];
    const ids = qs.map((q) => q.question_id).join(";");
    const ans = (await getJson(fetchFn, url(`/questions/${ids}/answers`, { site, order: "desc", sort: "votes", pagesize: 30, filter: "withbody" }), timeoutMs)).items || [];
    if (!ans.length) return [];
    const aids = ans.slice(0, 100).map((a) => a.answer_id).join(";");
    const coms = (await getJson(fetchFn, url(`/answers/${aids}/comments`, { site, order: "desc", sort: "creation", pagesize: 100, filter: "withbody" }), timeoutMs)).items || [];
    const threads = new Map(qs.map((q) => [q.question_id, { id: `${site}-${q.question_id}`, source: "se", title: q.title || "", url: q.link || "", posts: [] }]));
    const ansQ = new Map();
    for (const a of ans) {
      const th = threads.get(a.question_id); if (!th) continue;
      ansQ.set(a.answer_id, th);
      th.posts.push({ id: String(a.answer_id), kind: "answer", text: stripHtml(a.body), author: (a.owner && a.owner.display_name) || "",
        ts: a.creation_date || 0, score: a.score || 0, accepted: !!a.is_accepted, url: a.link || th.url });
    }
    for (const c of coms) {
      const th = ansQ.get(c.post_id); if (!th) continue;
      th.posts.push({ id: `c${c.comment_id}`, kind: "comment", text: stripHtml(c.body), parentId: String(c.post_id),
        author: (c.owner && (c.owner.display_name || String(c.owner.user_id))) || "", ts: c.creation_date || 0,
        url: `${th.url}#comment${c.comment_id}_${c.post_id}` });
    }
    return [...threads.values()].filter((t) => t.posts.some((p) => p.kind === "answer"));
  }

  async function loadSites() {
    if (!store) return [];
    const c = store.kvGet("se:sites", now(), 7 * 86400000);
    if (c) return c;
    try {
      const d = await getJson(fetchFn, url("/sites", { pagesize: 500 }), timeoutMs);
      const sites = (d.items || []).filter((x) => x.site_type === "main_site").map((x) => ({ param: x.api_site_parameter, name: x.name || "", audience: x.audience || "" }));
      if (sites.length) store.kvSet("se:sites", sites, now());
      return sites;
    } catch { return []; }
  }

  return {
    name: "se",
    supports(query) { return hasLatin(query) && !hasArabic(query); },
    async search(query) {
      const sites = routeSites(query, 3, await loadSites());
      const res = await Promise.allSettled(sites.map((s) => oneSite(query, s)));
      const ok = res.filter((r) => r.status === "fulfilled");
      if (!ok.length) throw res[0].reason;                      // every site failed: surface the reason
      return ok.flatMap((r) => r.value);
    },
  };
}
