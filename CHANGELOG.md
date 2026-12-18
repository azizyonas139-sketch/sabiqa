# Changelog
## 0.5.0 — 2026-12-16
- Added: Cloudflare Worker (shared votes + demand map on D1, optional Brave web search, robots-respecting /fetch with SSRF guard); client `remote.js`; forum (Discourse) source; web general lane; Worker URL setting.
- Added (biology-inspired, each testable): foraging — scent pre-filter and patch-leaving rule save API quota (H1); independence weighting of "me too" comments as a separate ranker `outcome_independent` that must beat `outcome_evidence` in the benchmark before it ships (H2).
## 0.4.0 — 2026-12-16
- Fixed (from real phone screenshots): Arabic prayers/hopes/exams no longer count as "it worked"; Arabic morphology no longer defeats the relevance gate; Arabic water-heater / grounding / gas questions are referred to a technician.
- Added: GENERAL lane (Wikipedia, ar/en, no key) so knowledge questions and no-evidence faults still return sourced results; optional Gemini "understander" (intent + English keywords) for real question understanding; UI renders general results labeled as information, not experiences.
## 0.3.0 — 2026-12-16
- Added: honour API `backoff`; link/copy-paste filtering of comments; bounded reformulation loop; ranking strategies + blind pooled audit; benchmark CLI (`tools/bench.js`); DEVELOPMENT_LOG.md.
- Changed: audit page now judges pooled candidates from all strategies (no self-grading).
## 0.2.0 — 2026-12-15
- Added: relevance gate, scope gate, honest labels (asker acceptance counts once and is displayed), dynamic Stack Exchange routing, chatter-free steps.
## 0.1.0 — 2026-12-14
- First static engine for GitHub Pages: Stack Exchange + YouTube sources, keyword classifier, Wilson ranking, local feedback.
