// Composition root: wires sources + brain + store. Used by the UI and by the audit page.
import { createBrain } from "./brain.js";
import { createStore } from "./store.js";
import { createYouTube } from "./sources/youtube.js";
import { createStackExchange } from "./sources/stackexchange.js";
import { geminiRewriter, geminiUnderstander } from "./llm.js";
import { createWikipedia } from "./sources/wikipedia.js";
import { createRemote } from "./remote.js";
import { createWebSearch } from "./sources/websearch.js";
import { createDiscourse } from "./sources/discourse.js";

function userId(storage) {                                   // anonymous, random, per browser: only used to make "one vote per person" possible
  let id = storage.getItem("sabiqa:uid");
  if (!id) {
    const a = new Uint8Array(12); (globalThis.crypto || { getRandomValues: (x) => x.map(() => Math.floor(Math.random() * 256)) }).getRandomValues(a);
    id = Array.from(a, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 20); storage.setItem("sabiqa:uid", id);
  }
  return id;
}

const KEYS = "sabiqa:keys";

export function createApp({ storage, fetchFn, now = () => Date.now() }) {
  const store = createStore(storage);
  let keys = {};
  try { keys = JSON.parse(storage.getItem(KEYS) || "{}") || {}; } catch { keys = {}; }
  const remote = createRemote({ getBase: () => keys.worker, getUid: () => userId(storage), fetchFn });
  const sources = [createYouTube({ getKey: () => keys.yt, store, fetchFn, now }), createStackExchange({ fetchFn, store, now }), createDiscourse({ remote }), createWebSearch({ remote }), createWikipedia({ fetchFn })];
  const brain = createBrain({ sources, store, now, remote, rewriter: geminiRewriter({ getKey: () => keys.gemini, fetchFn }), understander: geminiUnderstander({ getKey: () => keys.gemini, fetchFn }) });
  return {
    brain, store,
    getKeys: () => ({ ...keys }),
    saveKeys(next) { keys = { yt: (next.yt || "").trim(), gemini: (next.gemini || "").trim(), worker: (next.worker || "").trim() }; storage.setItem(KEYS, JSON.stringify(keys)); },
  };
}
