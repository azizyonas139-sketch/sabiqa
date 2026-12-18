// node tools/bench.js eval/dataset.json   -> prints the ranking comparison (works in Termux).
import { readFileSync } from "node:fs";
import { formatBench, runBench } from "../engine/bench.js";

const file = process.argv[2];
if (!file) { console.error("usage: node tools/bench.js <dataset.json>"); process.exit(1); }
const data = JSON.parse(readFileSync(file, "utf8"));
if (data.synthetic) console.error("WARNING: synthetic dataset: this tests the harness, it is NOT evidence about real-world quality.");
console.log(formatBench(await runBench(data.rows || data)));
