// One small persistent memory: local feedback, unsolved queries, source cache, daily quota counters.
// Browser: pass localStorage. Node/tests: default in-memory. NOTE: GitHub Pages has no backend, so feedback is LOCAL to this device.
const KEY = "sabiqa:v1";

export function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)) };
}

export function createStore(storage = memoryStorage()) {
  let db;
  try { db = JSON.parse(storage.getItem(KEY) || "null"); } catch { db = null; }
  db = db || { votes: {}, unsolved: [], cache: {}, quota: {} };
  db.kv = db.kv || {};
  const save = () => { try { storage.setItem(KEY, JSON.stringify(db)); } catch { /* quota full: drop cache and retry */ db.cache = {}; try { storage.setItem(KEY, JSON.stringify(db)); } catch { /* give up */ } } };
  return {
    vote(solutionKey, worked) { db.votes[solutionKey] = worked ? 1 : 0; save(); },     // one vote per solution per device
    votes() { return db.votes; },
    logUnsolved(q) { db.unsolved = [q, ...db.unsolved.filter((x) => x !== q)].slice(0, 200); save(); },
    unsolved() { return db.unsolved; },
    cacheGet(k, nowMs, ttlMs = 24 * 3600 * 1000) { const e = db.cache[k]; return e && nowMs - e.t < ttlMs ? e.v : null; },
    cacheSet(k, v, nowMs, maxEntries = 15) {
      db.cache[k] = { t: nowMs, v };
      const keys = Object.keys(db.cache).sort((a, b) => db.cache[b].t - db.cache[a].t);
      for (const old of keys.slice(maxEntries)) delete db.cache[old];
      save();
    },
    kvGet(k, nowMs, ttlMs) { const e = db.kv[k]; return e && nowMs - e.t < ttlMs ? e.v : null; },
    kvSet(k, v, nowMs) { db.kv[k] = { t: nowMs, v }; save(); },
    takeQuota(name, cap, nowMs) {        // returns false when the daily cap is reached
      const day = Math.floor(nowMs / 86400000), q = db.quota[name];
      if (!q || q.day !== day) db.quota[name] = { day, used: 0 };
      if (db.quota[name].used >= cap) return false;
      db.quota[name].used++; save(); return true;
    },
  };
}
