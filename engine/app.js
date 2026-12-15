// Composition root: wires sources + brain + store. Used by the UI and by the audit page.
import { createBrain } from "./brain.js";
import { createStore } from "./store.js";
import { createYouTube } from "./sources/youtube.js";
import { createStackExchange } from "./sources/stackexchange.js";
import { geminiRewriter } from "./llm.js";

const KEYS = "sabiqa:keys";

export function createApp({ storage, fetchFn, now = () => Date.now() }) {
  const store = createStore(storage);
  let keys = {};
  try { keys = JSON.parse(storage.getItem(KEYS) || "{}") || {}; } catch { keys = {}; }
  const sources = [createYouTube({ getKey: () => keys.yt, store, fetchFn, now }), createStackExchange({ fetchFn })];
  const brain = createBrain({ sources, store, now, rewriter: geminiRewriter({ getKey: () => keys.gemini, fetchFn }) });
  return {
    brain, store,
    getKeys: () => ({ ...keys }),
    saveKeys(next) { keys = { yt: (next.yt || "").trim(), gemini: (next.gemini || "").trim() }; storage.setItem(KEYS, JSON.stringify(keys)); },
  };
}
