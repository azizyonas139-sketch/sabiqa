// Audit page: the measurement that decides whether the engine beats plain ranking.
// For each problem we show the POOLED candidates of ALL strategies in hidden order (blind). YOU judge each one:
// "is this a correct, practical fix for this problem, supported by a real first-person report?"
import { createApp } from "./app.js";
import { formatBench, runBench } from "./bench.js";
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
      const c = el(doc, "div", "c"); c.appendChild(el(doc, "b", "", r.problem)); c.appendChild(el(doc, "div", "t", `النتيجة: ${r.kind} | مرشّحون للحكم: ${r.pool.length}`));
      r.pool.forEach((s) => {
        const d = el(doc, "div", "sol"); d.appendChild(el(doc, "div", "", s.steps.join(" / ")));
        s.proof.slice(0, 2).forEach((p) => d.appendChild(el(doc, "div", "t", (p.label === "confirm" ? "نجح: " : "فشل: ") + p.snippet)));
        [["حل صحيح وعملي", true], ["غير صحيح", false]].forEach(([label, v]) => {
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
    $("sum").textContent = `مسائل: ${s.total} | التغطية: ${(s.coverage * 100).toFixed(0)}% | حلول محكوم عليها: ${s.judged} | دقة ما يعرضه المحرك: ${s.precision === null ? "—" : (s.precision * 100).toFixed(0) + "%"}`;
  }
  async function run() {
    const problems = $("problems").value.split("\n").map((x) => x.trim()).filter(Boolean);
    rows.length = 0; $("run").disabled = true;
    for (let i = 0; i < problems.length; i++) {
      $("st").textContent = `${i + 1}/${problems.length}`;
      const a = await app.brain.ask(problems[i], { debug: true });
      const pool = ((a.debug && a.debug.pool) || []).map((p) => ({ ...p, correct: null }));
      const shownKeys = new Set((a.solutions || []).map((s) => s.key));
      for (const s of a.solutions || []) if (!pool.some((p) => p.key === s.key)) pool.push({ ...s, correct: null });
      rows.push({ problem: problems[i], kind: a.kind, pool, threads: (a.debug && a.debug.threads) || [],
        solutions: pool.filter((p) => shownKeys.has(p.key)) });
      show(); summary(); await sleep(delayMs);
    }
    $("st").textContent = "انتهى"; $("run").disabled = false;
  }
  function dataset() {
    return { synthetic: false, rows: rows.map((r) => ({ question: r.problem, kind: r.kind, threads: r.threads,
      judged: r.pool.filter((p) => p.correct !== null).map((p) => p.key), relevant: r.pool.filter((p) => p.correct === true).map((p) => p.key) })) };
  }
  $("run").onclick = run;
  $("export").onclick = async () => {
    const d = dataset();
    $("bench").textContent = formatBench(await runBench(d.rows, { nowSec: Math.floor((now ? now() : Date.now()) / 1000) }));
    $("json").value = JSON.stringify({ summary: summarizeAudit(rows), ...d }, null, 1);
  };
  return { run, rows, dataset };
}
