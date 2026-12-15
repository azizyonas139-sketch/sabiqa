// Audit page: the measurement that decides whether the engine beats plain search.
// For each problem the engine answers; YOU judge each shown solution: is it a genuine first-person success report that matches the problem?
import { createApp } from "./app.js";
import { summarizeAudit } from "./eval.js";

const el = (doc, tag, cls, txt) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function mountAudit(doc, { storage, fetchFn, now, delayMs = 1500 }) {
  const app = createApp({ storage, fetchFn, now });
  const $ = (id) => doc.getElementById(id);
  const rows = [];

  function show() {
    const box = $("rows"); box.textContent = "";
    rows.forEach((r) => {
      const c = el(doc, "div", "c"); c.appendChild(el(doc, "b", "", r.problem)); c.appendChild(el(doc, "div", "t", "النتيجة: " + r.kind));
      r.solutions.forEach((s) => {
        const d = el(doc, "div", "sol"); d.appendChild(el(doc, "div", "", s.steps.join(" / ")));
        s.proof.slice(0, 2).forEach((p) => d.appendChild(el(doc, "div", "t", (p.label === "confirm" ? "نجح: " : "فشل: ") + p.snippet)));
        [["تقرير حقيقي ومطابق", true], ["غير صحيح", false]].forEach(([label, v]) => {
          const b = el(doc, "button", "", label); b.type = "button"; b.setAttribute("aria-pressed", s.correct === v ? "true" : "false");
          b.onclick = () => { s.correct = v; show(); summary(); }; d.appendChild(b);
        });
        c.appendChild(d);
      });
      box.appendChild(c);
    });
  }
  function summary() {
    const s = summarizeAudit(rows);
    $("sum").textContent = `مسائل: ${s.total} | التغطية: ${(s.coverage * 100).toFixed(0)}% | حلول محكوم عليها: ${s.judged} | الدقة: ${s.precision === null ? "—" : (s.precision * 100).toFixed(0) + "%"}`;
  }
  async function run() {
    const problems = $("problems").value.split("\n").map((x) => x.trim()).filter(Boolean);
    rows.length = 0; $("run").disabled = true;
    for (let i = 0; i < problems.length; i++) {
      $("st").textContent = `${i + 1}/${problems.length}`;
      const a = await app.brain.ask(problems[i]);
      rows.push({ problem: problems[i], kind: a.kind, solutions: (a.solutions || []).map((s) => ({ steps: s.steps, proof: s.proof, key: s.key, correct: null })) });
      show(); summary(); await sleep(delayMs);
    }
    $("st").textContent = "انتهى"; $("run").disabled = false;
  }
  $("run").onclick = run;
  $("export").onclick = () => { $("json").value = JSON.stringify({ summary: summarizeAudit(rows), rows }, null, 1); };
  return { run, rows };
}
