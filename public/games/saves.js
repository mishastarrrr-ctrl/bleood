// Loaded first by every game. Games run in a sandboxed frame with no storage of
// their own, so this stands in for localStorage: it starts from the saves bleood
// put in the frame's name, and posts every change back for bleood to keep.
(() => {
  "use strict";

  let id = null;
  const data = new Map();
  try {
    const boot = JSON.parse(window.name);
    if (boot && boot.bleood === 1 && typeof boot.id === "string") {
      id = boot.id;
      for (const [k, v] of Object.entries(boot.saves || {})) data.set(k, String(v));
    }
  } catch {
    // Not opened by bleood. Saves last until the page closes.
  }

  const GAP = 200; // ms between messages, for games that save constantly
  let timer = 0;
  let sent = -GAP;
  let dirty = false;

  function flush() {
    clearTimeout(timer);
    timer = 0;
    if (!dirty || id === null) return;
    dirty = false;
    sent = performance.now();
    const saves = Object.fromEntries(data);
    // The frame's name survives a reload, so a game that reloads itself keeps its saves.
    window.name = JSON.stringify({ bleood: 1, id, saves });
    if (window.parent !== window) window.parent.postMessage({ type: "bleood-game-save", id, saves }, "*");
  }

  function changed() {
    dirty = true;
    if (!timer) timer = setTimeout(flush, Math.max(0, GAP + sent - performance.now()));
  }

  // bleood asks before it closes the window, and waits a moment for the answer.
  addEventListener("message", (e) => {
    if (e.source !== window.parent || e.data?.type !== "bleood-game-flush") return;
    flush();
    window.parent.postMessage({ type: "bleood-game-flushed", id }, "*");
  });
  addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
  });

  function storage(map, onChange) {
    const api = {
      getItem: (k) => map.get(String(k)) ?? null,
      setItem(k, v) {
        k = String(k);
        v = String(v);
        if (map.get(k) === v) return;
        map.set(k, v);
        onChange();
      },
      removeItem(k) {
        if (map.delete(String(k))) onChange();
      },
      clear() {
        if (!map.size) return;
        map.clear();
        onChange();
      },
      key: (i) => [...map.keys()][i] ?? null,
      get length() {
        return map.size;
      },
    };
    // Covers localStorage.score = 1, delete localStorage.score and Object.keys(localStorage).
    return new Proxy(api, {
      get: (t, k) => (k in t || typeof k === "symbol" ? t[k] : map.get(k)),
      set(t, k, v) {
        t.setItem(k, v);
        return true;
      },
      has: (t, k) => k in t || map.has(k),
      deleteProperty(t, k) {
        t.removeItem(k);
        return true;
      },
      ownKeys: () => [...map.keys()],
      getOwnPropertyDescriptor: (t, k) =>
        map.has(k) ? { value: map.get(k), writable: true, enumerable: true, configurable: true } : undefined,
    });
  }

  const put = (name, value) => Object.defineProperty(window, name, { value, configurable: true });
  put("localStorage", storage(data, changed));
  put("sessionStorage", storage(new Map(), () => {}));
})();
