/** Tiny element builder: h("button.big", { onclick }, "text", child) */
export function h(spec, props, ...kids) {
  const [tag, ...classes] = spec.split(".");
  const el = document.createElement(tag || "div");
  if (classes.length) el.className = classes.join(" ");
  if (props && (props instanceof Node || typeof props !== "object" || Array.isArray(props))) {
    kids.unshift(props);
    props = null;
  }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "html") el.innerHTML = v; // only ever used with our own static SVG
    else if (k === "className") el.className = `${el.className} ${v}`.trim();
    else if (k === "style") el.style.cssText = v;
    else if (k in el && !k.startsWith("aria") && k !== "list") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(9).filter((k) => k != null && k !== false));
  return el;
}

const PREFIX = "bleood:";
/** OS settings. Prefixed so they never collide with proxied sites' storage. */
export const store = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  /** Returns false when there was no room. */
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.warn("bleood: could not save", key, err);
      return false;
    }
  },
  owns: (rawKey) => rawKey.startsWith(PREFIX),
};

/** OS-wide events: "settings", "fs", "net", "library", "games". */
export const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
/** Subscribe; returns the unsubscribe function. */
export function on(name, fn) {
  const wrap = (e) => fn(e.detail);
  bus.addEventListener(name, wrap);
  return () => bus.removeEventListener(name, wrap);
}

const DEFAULTS = {
  theme: "day", scene: "ice", accent: "blood", own: "", snow: true, seal: true, clock: true,
  search: "google", suggest: true, shield: true, transport: "libcurl",
  reopen: true, volume: 0.8,
};
export const settings = {
  get: (key) => store.get("settings", {})[key] ?? DEFAULTS[key],
  set(key, value) {
    store.set("settings", { ...store.get("settings", {}), [key]: value });
    emit("settings", key);
  },
};

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const isSmall = () => innerWidth < 720;

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export function sizeOf(bytes) {
  if (bytes < 1000) return `${bytes} bytes`;
  const units = ["KB", "MB", "GB"];
  let n = bytes / 1000;
  let i = 0;
  while (n >= 1000 && i < 2) { n /= 1000; i++; }
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} ${units[i]}`;
}

/** A message at the bottom. actions: [["Undo", fn]]. stay: keep it until .close() or .done(). */
export function toast(message, { actions = [], stay = false } = {}) {
  const text = h("span", message);
  const el = h("div.toast", text);
  let timer = 0;
  const close = () => {
    clearTimeout(timer);
    el.classList.add("out");
    setTimeout(() => el.remove(), 250);
  };
  const offer = (list) => {
    el.querySelectorAll("button").forEach((b) => b.remove());
    el.append(...list.map(([label, run]) => h("button", { onclick: () => { close(); run(); } }, label)));
    if (!stay) timer = setTimeout(close, list.length ? 7000 : 3200);
  };
  document.getElementById("toasts").append(el);
  offer(actions);
  return {
    close,
    say: (words) => (text.textContent = words),
    done(words, list = []) {
      stay = false;
      text.textContent = words;
      offer(list);
    },
  };
}

/** Popup menu. items: [{ label, run, hint, danger, off }, "-"] */
export function menu(x, y, items) {
  closeMenus();
  const el = h("div.menu", { role: "menu" });
  for (const item of items) {
    if (item === "-") el.append(h("hr"));
    else
      el.append(
        h("button", {
          role: "menuitem",
          disabled: item.off,
          className: item.danger ? "danger" : "",
          onclick: () => {
            closeMenus();
            item.run();
          },
        }, h("span", item.label), item.hint && h("kbd", item.hint))
      );
  }
  document.getElementById("overlay").append(el);
  el.style.left = clamp(x, 6, Math.max(6, innerWidth - el.offsetWidth - 6)) + "px";
  el.style.top = clamp(y, 6, Math.max(6, innerHeight - el.offsetHeight - 6)) + "px";
  const buttons = [...el.querySelectorAll("button:not(:disabled)")];
  el.onkeydown = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = buttons.indexOf(document.activeElement);
    buttons[(i + step + buttons.length) % buttons.length]?.focus();
  };
  buttons[0]?.focus({ focusVisible: false });
}
export function closeMenus() {
  document.querySelectorAll("#overlay .menu").forEach((m) => m.remove());
}
addEventListener("pointerdown", (e) => {
  if (!e.target.closest?.(".menu")) closeMenus();
}, true);
addEventListener("keydown", (e) => e.key === "Escape" && closeMenus(), true);

/** Small modal question. Resolves to the text, true, or null when dismissed. */
export function ask({ title, note, value, ok = "OK", danger = false }) {
  return new Promise((resolve) => {
    const input = value === undefined ? null : h("input", { value, "aria-label": title, spellcheck: false });
    const done = (result) => {
      dialog.close();
      dialog.remove();
      resolve(result);
    };
    const dialog = h("dialog.ask", { oncancel: (e) => { e.preventDefault(); done(null); } },
      h("form", { onsubmit: (e) => { e.preventDefault(); done(input ? input.value.trim() || null : true); } },
        h("h2", title), note && h("p", note), input,
        h("div.row", h("button.btn", { type: "button", onclick: () => done(null) }, "Cancel"),
          h(`button.btn.${danger ? "danger" : "main"}`, { type: "submit" }, ok))));
    document.body.append(dialog);
    dialog.showModal();
    input?.select();
  });
}
