import test from "node:test";
import assert from "node:assert/strict";
import { labelOne } from "../engine/classify.js";
import { checkSafety } from "../engine/safety.js";
import { relevance, isRelevant, stem } from "../engine/text.js";
import { createWikipedia } from "../engine/sources/wikipedia.js";
import { geminiUnderstander } from "../engine/llm.js";
import { createBrain } from "../engine/brain.js";
import { createStore } from "../engine/store.js";
import { evaluateClassifier } from "../engine/eval.js";
import { mount } from "../engine/ui.js";
import { memoryStorage } from "../engine/store.js";
import { NOW, resp, fakeSource, thread, ans, com } from "../support/helpers.js";

// --- the real failures seen on the phone ---
test("regression: prayers, hopes and exams are not 'it worked' reports", () => {
  assert.equal(labelOne("ادعولي انجح كلش تعبت"), "none");
  assert.equal(labelOne("انا من اشد معجبين الدحيح واتمنى من الله يحقق احلامي"), "none");
  assert.equal(labelOne("نجح ابني في الامتحان"), "none");
  assert.equal(labelOne("الحمد لله اشتغل معي"), "confirm");
  assert.equal(labelOne("نجح معي شكرا"), "confirm");
  assert.equal(labelOne("ما اشتغل معي"), "fail");
});

test("regression: Arabic morphology no longer defeats the relevance gate", () => {
  assert.equal(stem("اغسل"), stem("لغسل"));
  assert.equal(stem("وجهي"), stem("الوجه"));
  assert.ok(isRelevant(relevance("مرحباً كيف اغسل وجهي", "الطريقة الصحيحة لغسل وتنظيف بشرة الوجه")));
  assert.ok(!isRelevant(relevance("كيف افصل سلم الارضي من السخان ماء", "لحظة انفجار خزان الماء في وسط الحريق")));
});

test("regression: Arabic water-heater / grounding / gas questions go to a technician", () => {
  assert.equal(checkSafety("مرحبب كيف افصل سلم الارضي من السخان ماء").category, "danger");
  assert.equal(checkSafety("كيف افصل اسطوانة الغاز").category, "danger");
  assert.equal(checkSafety("كيف اغسل وجهي"), null);
});

test("classifier baseline still meets the bar including the new regressions", async () => {
  const r = await evaluateClassifier();
  assert.ok(r.accuracy >= 0.85, JSON.stringify(r.wrong));
});

// --- general lane ---
const wikiFetch = async (url) => {
  const u = new URL(url);
  return resp({ query: { search: [{ title: "Outer space", snippet: 'The <span class="searchmatch">space</span> beyond Earth', timestamp: "2026-01-01T00:00:00Z" }] }, _lang: u.hostname });
};

test("wikipedia source: language follows the question, keys not needed, links built safely", async () => {
  const seen = [];
  const w = createWikipedia({ fetchFn: async (u) => { seen.push(u); return wikiFetch(u); } });
  const r = await w.search("space", "هل هناك فضاء");
  assert.match(seen[0], /^https:\/\/ar\.wikipedia\.org\//); assert.match(seen[0], /origin=%2A|origin=\*/);
  assert.equal(r[0].snippet, "The space beyond Earth"); assert.equal(r[0].url, "https://ar.wikipedia.org/wiki/Outer_space");
  await w.search("outer space", "is there space");
  assert.match(seen[1], /^https:\/\/en\.wikipedia\.org\//);
});

const wiki = { name: "wiki", lane: "general", supports: () => true, calls: 0, async search() { wiki.calls++; return [{ title: "Space", snippet: "info", url: "https://w.test/Space", source: "wiki" }]; } };

test("brain: a knowledge question gets general results instead of a refusal", async () => {
  const outcome = fakeSource("se", []);
  const r = await createBrain({ sources: [outcome, wiki], store: createStore(), now: () => NOW }).ask("is there anything beyond the sky");
  assert.equal(r.kind, "general"); assert.equal(r.results.length, 1); assert.equal(outcome.calls, 0);
});

test("brain: fault with no evidence still returns general results (never an empty page)", async () => {
  const r = await createBrain({ sources: [fakeSource("se", [thread("t", "se", [ans("a", "idea")])]), wiki], store: createStore(), now: () => NOW })
    .ask("wifi connected but no internet on phone");
  assert.equal(r.kind, "no_evidence"); assert.equal(r.general.length, 1);
});

test("understander: intent routes the question; unsafe is refused; failure falls back to rules", async () => {
  const mk = (u) => createBrain({ sources: [fakeSource("se", []), wiki], store: createStore(), now: () => NOW, understander: u });
  assert.equal((await mk(async () => ({ intent: "knowledge", search_en: "space" })).ask("tell me about the cosmos please")).kind, "general");
  assert.equal((await mk(async () => ({ intent: "unsafe" })).ask("some risky question here please")).kind, "refer");
  const r = await mk(async () => { throw new Error("Gemini HTTP 429"); }).ask("wifi connected but no internet on phone");
  assert.equal(r.kind, "no_evidence"); assert.ok(r.notes.some((n) => n.source === "understander"));
});

test("gemini understander: parses JSON, rejects unknown intents, tolerates no key", async () => {
  const ok = geminiUnderstander({ getKey: () => "k", fetchFn: async () => resp({ candidates: [{ content: { parts: [{ text: 'Sure: {"intent":"howto","search_en":"wash face properly"}' }] } }] }) });
  assert.deepEqual(await ok("كيف اغسل وجهي"), { intent: "howto", search_en: "wash face properly" });
  const bad = geminiUnderstander({ getKey: () => "k", fetchFn: async () => resp({ candidates: [{ content: { parts: [{ text: '{"intent":"hack"}' }] } }] }) });
  assert.equal(await bad("x"), null);
  assert.equal(await geminiUnderstander({ getKey: () => "" })("x"), null);
});

// --- UI renders the general lane ---
function mkEl() { return { children: [], className: "", attrs: {}, disabled: false, value: "", _t: "", onclick: null, href: "", target: "", rel: "", type: "",
  appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = v; }, get textContent() { return this._t; }, set textContent(v) { this._t = String(v); this.children = []; } }; }
const all = (e) => e._t + "\n" + e.children.map(all).join("\n");
test("ui: knowledge question shows labeled general results", async () => {
  const ids = {}; for (const i of "q go st out notes ytKey gKey wURL save ks".split(" ")) ids[i] = mkEl();
  const doc = { createElement: () => mkEl(), getElementById: (i) => ids[i] };
  mount(doc, { storage: memoryStorage(), fetchFn: wikiFetch, now: () => NOW });
  ids.q.value = "is there anything beyond the sky";
  await ids.go.onclick(); await new Promise((r) => setTimeout(r, 30));
  assert.match(all(ids.out), /نتائج عامة/); assert.match(all(ids.out), /Outer space/); assert.match(all(ids.out), /ويكيبيديا/);
});
