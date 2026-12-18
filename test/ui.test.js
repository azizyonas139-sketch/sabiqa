import test from "node:test";
import assert from "node:assert/strict";
import { mount } from "../engine/ui.js";
import { mountAudit } from "../engine/audit-ui.js";
import { memoryStorage } from "../engine/store.js";
import { NOW, resp } from "../support/helpers.js";

function mkEl() {
  return { children: [], className: "", attrs: {}, disabled: false, value: "", _t: "", onclick: null, href: "", target: "", rel: "", type: "",
    appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = v; },
    get textContent() { return this._t; }, set textContent(v) { this._t = String(v); this.children = []; } };
}
function fakeDoc() { const ids = {}; for (const i of 'q go st out notes ytKey gKey wURL save ks problems run export json rows sum bench'.split(' ')) ids[i] = mkEl(); return { ids, createElement: () => mkEl(), getElementById: (i) => ids[i] || (ids[i] = mkEl()) }; }
const all = (e) => e._t + "\n" + e.children.map(all).join("\n");
const find = (e, pred, acc = []) => { if (pred(e)) acc.push(e); e.children.forEach((c) => find(c, pred, acc)); return acc; };
const flush = () => new Promise((r) => setTimeout(r, 30));

const seFetch = async (url) => {
  const u = new URL(url);
  if (u.pathname.endsWith("/search/advanced")) return resp({ items: [{ question_id: 1, title: "Wifi connected but no internet on phone", link: "https://x.test/q/1" }] });
  if (u.pathname.endsWith("/answers")) return resp({ items: [{ answer_id: 2, question_id: 1, body: "<p>1. Reboot router</p><p>2. Wait</p>", owner: { display_name: "ann" }, is_accepted: true, creation_date: 1760000000, link: "https://x.test/a/2" }] });
  return resp({ items: [{ comment_id: 3, post_id: 2, body: "worked for me", owner: { display_name: "bob" }, creation_date: 1760000100 }] });
};

test("ui: ask -> render solution -> vote persists on device", async () => {
  const doc = fakeDoc(), storage = memoryStorage();
  mount(doc, { storage, fetchFn: seFetch, now: () => NOW });
  doc.ids.q.value = "wifi connected but no internet on my phone";
  await doc.ids.go.onclick(); await flush();
  const text = all(doc.ids.out);
  assert.match(text, /Reboot router/); assert.match(text, /الحل الأرجح/); assert.match(text, /Stack Exchange/);
  const vote = find(doc.ids.out, (e) => e._t === "جرّبته ونجح")[0];
  vote.onclick();
  assert.ok(Object.values(JSON.parse(storage.getItem("sabiqa:v1")).votes).includes(1));
  assert.equal(doc.ids.go.disabled, false);
});

test("ui: Arabic without a key explains what to do; keys are saved locally", async () => {
  const doc = fakeDoc(), storage = memoryStorage();
  mount(doc, { storage, fetchFn: seFetch, now: () => NOW });
  doc.ids.q.value = "كيف أزيل بقعة زيت من القميص";
  await doc.ids.go.onclick(); await flush();
  assert.match(all(doc.ids.out), /مفتاح YouTube/);
  doc.ids.ytKey.value = " KEY123 "; doc.ids.save.onclick();
  assert.equal(JSON.parse(storage.getItem("sabiqa:keys")).yt, "KEY123");
});

test("ui: evidence text is never injected as HTML and bad links are dropped", async () => {
  const evil = async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith("/search/advanced")) return resp({ items: [{ question_id: 1, title: "t", link: "javascript:alert(1)" }] });
    if (u.pathname.endsWith("/answers")) return resp({ items: [{ answer_id: 2, question_id: 1, body: "<b>do this</b>", owner: { display_name: "a" }, is_accepted: true, link: "javascript:alert(2)" }] });
    return resp({ items: [] });
  };
  const doc = fakeDoc();
  mount(doc, { storage: memoryStorage(), fetchFn: evil, now: () => NOW });
  doc.ids.q.value = "wifi connected but no internet on my phone";
  await doc.ids.go.onclick(); await flush();
  assert.equal(find(doc.ids.out, (e) => /^javascript:/.test(e.href || "")).length, 0);
});

test("audit page: runs problems, collects judgments, computes precision", async () => {
  const doc = fakeDoc();
  const a = mountAudit(doc, { storage: memoryStorage(), fetchFn: seFetch, now: () => NOW, delayMs: 0 });
  doc.ids.problems.value = "wifi connected but no internet on my phone\nprinter jams every single page";
  await a.run();
  assert.equal(a.rows.length, 2);
  const btn = find(doc.ids.rows, (e) => e._t === "حل صحيح وعملي")[0]; btn.onclick();
  assert.match(doc.ids.sum._t, /دقة ما يعرضه المحرك: 100%/);
  doc.ids.export.onclick();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(JSON.parse(doc.ids.json.value).summary.total, 2);
  assert.match(doc.ids.bench._t, /outcome_evidence/);
});
