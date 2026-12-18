export const NOW = Date.UTC(2026, 11, 14);           // ms
export const NOW_S = Math.floor(NOW / 1000);
export const resp = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data });

/** fake source: returns canned threads */
export function fakeSource(name, threads, { supports = () => true, fail = null } = {}) {
  const s = { name, calls: 0, supports, async search() { s.calls++; if (fail) throw fail; return threads; } };
  return s;
}
export function thread(id, source, posts, url = "https://example.test/" + id, title = "wifi connected but no internet on phone") { return { id, source, title, url, posts }; }
export const ans = (id, text, o = {}) => ({ id, kind: "answer", text, author: o.author || "", ts: o.ts || NOW_S - 86400, accepted: !!o.accepted, url: "https://example.test/a/" + id });
export const com = (id, parentId, text, author, ts = NOW_S - 3600) => ({ id, kind: "comment", text, parentId, author, ts, url: "https://example.test/c/" + id });
