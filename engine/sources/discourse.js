// Forum source (Discourse): finds forum threads through the Worker's search, then reads each thread's public JSON through the
// Worker's robots-respecting /fetch. Replies to a reply = comments; replies to the opening post = candidate answers.
// UNTESTED live. Many forums disallow bots in robots.txt: the Worker then refuses and we report it, we never work around it.
import { hasArabic, stripHtml } from "../text.js";

const THREAD = /^(https:\/\/[^/]+)\/t\/(?:[^/]+\/)?(\d+)/;
const sec = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? Math.floor(t / 1000) : 0; };

export function parseDiscourse(origin, data) {
  const posts = (data.post_stream && data.post_stream.posts) || [];
  const byNum = new Map(posts.map((p) => [p.post_number, p]));
  const isAnswer = (p) => p.post_number !== 1 && (!p.reply_to_post_number || p.reply_to_post_number === 1);
  const th = { id: `forum-${new URL(origin).host}-${data.id}`, source: "forum", title: data.title || "", url: `${origin}/t/${data.slug || "topic"}/${data.id}`, posts: [] };
  for (const p of posts) {
    const url = `${th.url}/${p.post_number}`;
    if (isAnswer(p)) th.posts.push({ id: String(p.id), kind: "answer", text: stripHtml(p.cooked), author: p.username || "", ts: sec(p.created_at), accepted: !!p.accepted_answer, score: p.score || 0, url });
    else if (p.post_number !== 1) {
      const parent = byNum.get(p.reply_to_post_number);
      if (parent && isAnswer(parent)) th.posts.push({ id: "c" + p.id, kind: "comment", text: stripHtml(p.cooked), parentId: String(parent.id), author: p.username || "", ts: sec(p.created_at), url });
    }
  }
  return th;
}

export function createDiscourse({ remote, maxThreads = 3 }) {
  return {
    name: "forum",
    supports() { return remote.enabled(); },
    async search(query, original) {
      const text = original && hasArabic(original) ? original : query;
      const found = (await remote.search(text + " forum", hasArabic(text) ? "ar" : "en")).map((r) => THREAD.exec(r.url)).filter(Boolean).slice(0, maxThreads);
      const out = await Promise.allSettled(found.map(async (m) => parseDiscourse(m[1], JSON.parse((await remote.fetchPage(`${m[1]}/t/${m[2]}.json`)).body))));
      const ok = out.filter((r) => r.status === "fulfilled").map((r) => r.value).filter((t) => t.posts.some((p) => p.kind === "answer"));
      if (!ok.length && out.length) throw out[0].reason;
      return ok;
    },
  };
}
