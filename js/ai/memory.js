// What the computer remembers between matches, kept on this phone only.
//
// Super hard computer players learn from finished matches: which positions
// and moves led to wins, and how the people they play against tend to play.
// It is stored in localStorage under "duo.ai.<key>" so it survives restarts and
// works offline. In Node (tests) it lives in memory only.

const cache = new Map();

function storage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

// The stored object for `key`, created with init() the first time.
export function recall(key, init) {
  if (!cache.has(key)) {
    let v = null;
    try { v = JSON.parse(storage()?.getItem('duo.ai.' + key) ?? 'null'); } catch {}
    cache.set(key, v && typeof v === 'object' ? v : init());
  }
  return cache.get(key);
}

// Save `key` after changing the object recall() returned.
export function keep(key) {
  try { storage()?.setItem('duo.ai.' + key, JSON.stringify(cache.get(key))); } catch {}
}

// Forget everything (or one key). Used by tests and the "reset" button.
export function forget(key) {
  const ls = storage();
  for (const k of key ? [key] : [...cache.keys()]) {
    cache.delete(k);
    try { ls?.removeItem('duo.ai.' + k); } catch {}
  }
  if (!key && ls) {
    try {
      for (let i = ls.length - 1; i >= 0; i--) { const k = ls.key(i); if (k && k.startsWith('duo.ai.')) ls.removeItem(k); }
    } catch {}
  }
}

// A running average that forgets slowly, so recent matches count more.
export function blend(old, x, n, cap = 30) {
  const w = 1 / Math.min(n, cap);
  return old == null ? x : old + (x - old) * w;
}
