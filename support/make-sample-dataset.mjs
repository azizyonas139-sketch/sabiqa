// Generates eval/sample-dataset.json (SYNTHETIC: documents the format and exercises the harness; proves nothing about the real world).
import { writeFileSync } from "node:fs";
import { thread, ans, com } from "./helpers.js";
const rows = [
  { question: "wifi connected but no internet on phone",
    threads: [thread("t1", "se", [ans("a1", "Popular but broken advice", { author: "p" }), com("c1", "a1", "didn't work", "u1"), com("c2", "a1", "no luck", "u2"),
                                  ans("a2", "Quiet fix that works", { author: "q" }), com("c3", "a2", "worked for me", "u3"), com("c4", "a2", "that fixed it", "u4")])],
    relevant: ["se:t1:a2"] },
];
rows[0].threads[0].posts[0].score = 900; rows[0].threads[0].posts[3].score = 3;
writeFileSync(new URL("../eval/sample-dataset.json", import.meta.url), JSON.stringify({ synthetic: true, rows }, null, 1));
