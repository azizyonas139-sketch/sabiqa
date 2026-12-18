import test from "node:test";
import assert from "node:assert/strict";
import { createBrain } from "../engine/brain.js";
import { createStore } from "../engine/store.js";
import { QuotaError } from "../engine/errors.js";
import { NOW, fakeSource, thread, ans, com } from "../support/helpers.js";

const GOOD = [thread("t1", "se", [
  ans("a1", "1. Turn off\n2. Wait\n3. Turn on", { author: "ann", accepted: true }),
  com("c1", "a1", "worked for me", "bob"), com("c2", "a1", "that fixed it", "cara"), com("c3", "a1", "didn't work", "dan"),
  ans("a2", "Factory reset", { author: "jo" }),
  com("c4", "a2", "doesn't work", "kim"), com("c5", "a2", "did not work", "lee"),
])];
const Q = "wifi connected but no internet on phone";
const mk = (sources, o = {}) => createBrain({ sources, store: createStore(), now: () => NOW, ...o });

test("solution: ranked, avoid list, evidence kept, steps parsed", async () => {
  const r = await mk([fakeSource("se", GOOD)]).ask(Q);
  assert.equal(r.kind, "solution");
  assert.deepEqual(r.solutions[0].steps, ["Turn off", "Wait", "Turn on"]);
  assert.equal(r.solutions[0].confirms, 3); assert.equal(r.solutions[0].fails, 1);   // 2 commenters + the asker's acceptance
  assert.equal(r.solutions[0].accepted, true);
  assert.ok(r.solutions[0].proof.length === 3 && r.solutions[0].proof[0].url);
  assert.deepEqual(r.avoid, ["Factory reset"]);
  assert.ok(!r.solutions.some((s) => s.steps[0] === "Factory reset"));
});

test("abstains: no evidence is reported as no evidence, and logged", async () => {
  const store = createStore();
  const b = createBrain({ sources: [fakeSource("se", [thread("t", "se", [ans("a", "do something")])])], store, now: () => NOW });
  assert.equal((await b.ask(Q)).kind, "no_evidence");
  assert.deepEqual(store.unsolved(), [Q]);
});

test("gates: safety, detail, no source", async () => {
  const b = mk([fakeSource("se", GOOD)]);
  assert.equal((await b.ask("what dosage of medication should I take")).kind, "refer");
  assert.equal((await b.ask("wifi broken")).kind, "need_detail");
  assert.equal((await mk([fakeSource("se", GOOD, { supports: () => false })]).ask(Q)).kind, "no_source");
});

test("cache: second identical ask does not hit the source", async () => {
  const src = fakeSource("se", GOOD), b = mk([src]);
  await b.ask(Q); await b.ask(Q);
  assert.equal(src.calls, 1);
});

test("failures: dead source noted, other source still answers; all-quota => busy", async () => {
  const dead = fakeSource("yt", [], { fail: new Error("HTTP 403: keyInvalid") });
  const r = await mk([dead, fakeSource("se", GOOD)]).ask(Q);
  assert.equal(r.kind, "solution"); assert.equal(r.notes[0].source, "yt"); assert.match(r.notes[0].error, /keyInvalid/);
  const q = await mk([fakeSource("yt", [], { fail: new QuotaError("cap") })]).ask(Q);
  assert.equal(q.kind, "busy");
});

test("local feedback changes the ranking and persists in the store", async () => {
  const two = [thread("t", "se", [
    ans("a1", "Fix A", { author: "x" }), com("c1", "a1", "worked", "u1"),
    ans("a2", "Fix B", { author: "y" }), com("c2", "a2", "worked", "u2"),
  ])];
  const store = createStore(), b = createBrain({ sources: [fakeSource("se", two)], store, now: () => NOW });
  const before = await b.ask(Q);
  const key = before.solutions[1].key;
  b.feedback(key, true);
  assert.equal(store.votes()[key], 1);
  const b2 = createBrain({ sources: [fakeSource("se", two)], store: createStore(), now: () => NOW });
  b2.feedback(before.solutions[0].key, false);
  const after = await b2.ask(Q);
  assert.equal(after.solutions[0].key, before.solutions[1].key);
});

test("rewriter used only for Arabic, its failure is a note not a crash", async () => {
  let called = 0;
  const rewriter = async () => { called++; return "wifi connected no internet phone"; };
  const src = fakeSource("se", GOOD, { supports: (q) => /[a-z]/.test(q) });
  const b = mk([src], { rewriter });
  assert.equal((await b.ask("الواي فاي متصل لكن لا يوجد إنترنت في هاتفي")).kind, "solution");
  assert.equal(called, 1);
  await b.ask(Q); assert.equal(called, 1);
  const bad = mk([fakeSource("se", GOOD)], { rewriter: async () => { throw new Error("Gemini HTTP 429"); } });
  const r = await bad.ask("الواي فاي متصل لكن لا يوجد إنترنت في هاتفي");
  assert.ok(r.notes.some((n) => n.source === "rewriter"));
});

test("knowledge question is redirected without touching any source", async () => {
  const src = fakeSource("se", GOOD), b = mk([src]);
  const r = await b.ask("is it true that cold weather causes colds in kids");
  assert.equal(r.kind, "not_a_problem"); assert.equal(src.calls, 0);
  const real = await b.ask("how to fix wifi connected but no internet on phone");
  assert.equal(real.kind, "solution");
});
