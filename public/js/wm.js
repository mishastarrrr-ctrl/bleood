// Window manager: open, move, resize, snap, stack.
import { h, clamp, store, isSmall, emit, closeMenus } from "./util.js";
import { glyph } from "./icons.js";

const layer = document.getElementById("windows");
const snapGhost = document.getElementById("snap");
const wins = [];
let top = 10;
let focused = null;

export const windows = () => wins;
export const focusedWindow = () => focused;

/** The free area windows live in, between the bar and the dock. */
function area() {
  return { w: layer.clientWidth, h: layer.clientHeight };
}

class Win {
  constructor({ app, title, w = 720, h: height = 480, minW = 300, minH = 200, content, header, className = "" }) {
    Object.assign(this, { app, minW, minH, max: false, minimized: false, snap: null });
    this.listeners = { close: [], focus: [], resize: [] };

    this.titleEl = h("span.win-title", title);
    this.maxBtn = h("button.win-btn", { "aria-label": "Maximize", html: glyph.max, onclick: () => this.toggleMax() });
    this.head = h("div.win-head", header || this.titleEl, h("div.win-btns",
      h("button.win-btn", { "aria-label": "Minimize", html: glyph.min, onclick: () => this.minimize() }),
      this.maxBtn,
      h("button.win-btn.x", { "aria-label": "Close", html: glyph.close, onclick: () => this.close() })));
    this.body = h("div.win-body", content);
    this.el = h("section.win", { role: "dialog", "aria-label": title, tabIndex: -1 },
      h("div.win-hatch"), h("div.win-frame", this.head, this.body),
      ["n", "s", "e", "w", "ne", "nw", "se", "sw"].map((d) => h(`i.grip.${d}`, { onpointerdown: (e) => this.startResize(e, d) })));
    if (className) this.el.classList.add(className);

    const a = area();
    const saved = store.get("geometry", {})[app];
    const width = Math.min(saved?.w ?? w, a.w - 16);
    const tall = Math.min(saved?.h ?? height, a.h - 16);
    const step = (wins.length % 6) * 26;
    this.rect = {
      w: Math.max(width, Math.min(minW, a.w)),
      h: Math.max(tall, Math.min(minH, a.h)),
      x: clamp((a.w - width) / 2 - 40 + step, 0, Math.max(0, a.w - width)),
      y: clamp((a.h - tall) / 2 - 40 + step, 0, Math.max(0, a.h - tall)),
    };
    this.paint();

    this.el.addEventListener("pointerdown", () => this.focus(), true);
    this.head.addEventListener("pointerdown", (e) => this.startMove(e));
    this.head.addEventListener("dblclick", (e) => {
      if (!e.target.closest("button, input, [role=tab]")) this.toggleMax();
    });
    layer.append(this.el);
    wins.push(this);
    new ResizeObserver(() => this.fire("resize")).observe(this.body);
    this.focus();
  }

  on(name, fn) { this.listeners[name].push(fn); return this; }
  fire(name) { this.listeners[name].forEach((fn) => fn(this)); }

  paint() {
    const { x, y, w, h: height } = this.rect;
    Object.assign(this.el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${height}px` });
    this.el.classList.toggle("max", this.max);
    this.el.classList.toggle("snapped", !!this.snap);
    this.el.dataset.snap = this.snap || "";
    this.maxBtn.innerHTML = this.max ? glyph.restore : glyph.max;
    this.maxBtn.setAttribute("aria-label", this.max ? "Restore" : "Maximize");
  }

  setTitle(title) {
    this.titleEl.textContent = title;
    this.el.setAttribute("aria-label", title);
    this.title = title;
    if (focused === this) emit("windows");
  }

  focus() {
    if (this.minimized) {
      this.minimized = false;
      this.el.hidden = false;
    }
    if (focused !== this) {
      focused?.el.classList.remove("focused");
      focused = this;
      this.el.classList.add("focused");
      this.el.style.zIndex = ++top;
      if (!this.el.contains(document.activeElement)) this.el.focus({ preventScroll: true });
      this.fire("focus");
    }
    emit("windows");
  }

  static blurAll() {
    focused?.el.classList.remove("focused");
    focused = null;
    emit("windows");
  }

  minimize() {
    this.minimized = true;
    this.el.hidden = true;
    if (focused === this) focusNext();
    emit("windows");
  }

  toggleMax() {
    this.max = !this.max;
    if (this.max) this.snap = null;
    this.paint();
  }

  close() {
    this.fire("close");
    this.el.remove();
    wins.splice(wins.indexOf(this), 1);
    if (focused === this) {
      focused = null;
      focusNext();
    }
    emit("windows");
  }

  remember() {
    store.set("geometry", { ...store.get("geometry", {}), [this.app]: { w: this.rect.w, h: this.rect.h } });
  }

  startMove(e) {
    if (e.button || e.target.closest("button, input, [role=tab]") || isSmall()) return;
    const start = { x: e.clientX, y: e.clientY };
    const from = { ...this.rect };
    let moving = false;
    let target = null;
    drag(e, (ev) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!moving) {
        if (Math.hypot(dx, dy) < 4) return;
        moving = true;
        if (this.max || this.snap) {
          // pull the window back to its own size, keeping it under the pointer
          const box = this.el.getBoundingClientRect();
          const origin = layer.getBoundingClientRect();
          from.x = start.x - origin.left - this.rect.w * ((start.x - box.left) / box.width);
          from.y = box.top - origin.top;
          this.max = false;
          this.snap = null;
        }
      }
      const a = area();
      this.rect.x = clamp(from.x + dx, 90 - this.rect.w, a.w - 90);
      this.rect.y = clamp(from.y + dy, 0, a.h - 34);
      this.paint();
      const origin = layer.getBoundingClientRect();
      const px = ev.clientX - origin.left;
      target = ev.clientY - origin.top < 4 ? "max" : px < 8 ? "left" : px > a.w - 8 ? "right" : null;
      snapGhost.hidden = !target;
      snapGhost.dataset.to = target || "";
    }, () => {
      snapGhost.hidden = true;
      if (target === "max") this.toggleMax();
      else if (target) {
        this.snap = target;
        this.paint();
      }
    });
  }

  startResize(e, dir) {
    if (e.button) return;
    const start = { x: e.clientX, y: e.clientY };
    const from = { ...this.rect };
    drag(e, (ev) => {
      const a = area();
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      const r = this.rect;
      if (dir.includes("e")) r.w = clamp(from.w + dx, this.minW, a.w - from.x);
      if (dir.includes("s")) r.h = clamp(from.h + dy, this.minH, a.h - from.y);
      if (dir.includes("w")) {
        r.w = clamp(from.w - dx, this.minW, from.x + from.w);
        r.x = from.x + from.w - r.w;
      }
      if (dir.includes("n")) {
        r.h = clamp(from.h - dy, this.minH, from.y + from.h);
        r.y = from.y + from.h - r.h;
      }
      this.paint();
    }, () => this.remember());
  }
}

/** Follow the pointer until release. Iframes are made inert so they can't swallow the drag. */
export function drag(e, move, done) {
  e.preventDefault();
  closeMenus();
  document.body.classList.add("dragging");
  const stop = () => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", stop);
    removeEventListener("pointercancel", stop);
    document.body.classList.remove("dragging");
    done?.();
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", stop);
  addEventListener("pointercancel", stop);
}

function focusNext() {
  const next = wins.filter((w) => !w.minimized).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0];
  if (next) next.focus();
  else Win.blurAll();
}

export const openWindow = (options) => new Win(options);
export const blurWindows = () => Win.blurAll();

// Keep windows reachable when the real browser window shrinks.
addEventListener("resize", () => {
  const a = area();
  for (const w of wins) {
    w.rect.w = Math.max(Math.min(w.rect.w, a.w), Math.min(w.minW, a.w));
    w.rect.h = Math.max(Math.min(w.rect.h, a.h), Math.min(w.minH, a.h));
    w.rect.x = clamp(w.rect.x, 0, Math.max(0, a.w - w.rect.w));
    w.rect.y = clamp(w.rect.y, 0, Math.max(0, a.h - w.rect.h));
    w.paint();
  }
});
