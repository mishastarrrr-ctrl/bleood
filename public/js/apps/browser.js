// Floe: a browser inside the browser. Every page is an iframe served by Scramjet.
import { h, on, menu, closeMenus, toast, clamp } from "../util.js";
import { openWindow } from "../wm.js";
import { launch } from "../apps.js";
import { glyph } from "../icons.js";
import { createFrame, dropFrame, realUrl, tap } from "../proxy.js";
import { toUrl, hostOf, library, favicon, learnFavicon } from "../web.js";

const START = "floe://start";
const HISTORY = "floe://history";
const isInternal = (url) => url.startsWith("floe://");
const pretty = (url) => (url === START ? "" : url.replace(/^https:\/\//, "").replace(/^([^/?#]+)\/$/, "$1"));

class Tab {
  constructor(browser) {
    this.browser = browser;
    this.url = START;
    this.title = "New tab";
    // Own history: iframes all share the real tab's joint history, so history.back() could
    // rewind a different tab, or leave bleood altogether.
    this.stack = [START];
    this.at = 0;
    this.typed = false; // the next page was asked for by address bar, bookmark or menu
    this.acted = false; // the person has interacted with the current page
    this.hopping = false; // the next page is a back/forward move
    this.zoom = 1;
    this.pane = h("div.pane");
    this.button = h("div.tab", {
      role: "tab", tabIndex: 0,
      onpointerdown: (e) => { if (e.button === 0 && !e.target.closest("button")) browser.show(this); },
      onauxclick: (e) => e.button === 1 && browser.closeTab(this),
      onkeydown: (e) => (e.key === "Enter" || e.key === " ") && e.target === this.button && browser.show(this),
    });
    this.drawInternal();
  }

  // A page that failed was never added to the stack, so Back means "the page I was on".
  get stranded() { return !!this.error && !!this.pending && this.pending !== this.stack[this.at]; }
  get canBack() { return this.at > 0 || this.stranded; }
  get canForward() { return this.at < this.stack.length - 1; }

  async go(url) {
    this.typed = true;
    if (isInternal(url)) {
      this.commit(url);
      this.setLoading(false);
      this.drawInternal();
      return;
    }
    const sameDoc = this.url.split("#")[0] === url.split("#")[0] && url.includes("#");
    this.pending = url;
    this.internal?.remove();
    this.internal = null;
    this.clearError();
    if (!sameDoc) this.setLoading(true);
    this.browser.sync();
    try {
      await this.ensureFrame();
    } catch (err) {
      this.fail(err.message);
      return;
    }
    if (this.pending !== url) return; // something newer was asked for while connecting
    this.iframe.hidden = false;
    this.frame.go(url);
  }

  async ensureFrame() {
    if (this.frame) return;
    if (!this.framing) this.framing = this.makeFrame().finally(() => (this.framing = null));
    return this.framing;
  }
  async makeFrame() {
    const iframe = h("iframe", {
      title: "Web page",
      allow: "autoplay; fullscreen; clipboard-write; encrypted-media; picture-in-picture; gamepad",
    });
    const frame = await createFrame(iframe);
    if (this.closed) return dropFrame(frame);
    iframe.onload = () => {
      if (iframe.contentWindow?.location.href === "about:blank") return;
      this.check();
      this.setLoading(false);
      this.finish();
    };
    iframe.floeError = (message) => this.fail(message);
    tap(frame.hooks.init.pre, (ctx) => this.adopt(ctx.window, ctx.client, ctx.isTopLevel));
    tap(frame.hooks.init.post, (ctx) => this.capturePopups(ctx.window, ctx.client));
    tap(frame.hooks.error.request, (ctx, props) => {
      if (!["iframe", "document", "frame"].includes(ctx.rawrequest.destination)) return;
      const why = JSON.stringify(String(ctx.error?.message || ctx.error || "")).replace(/</g, "\\u003c");
      props.setResponse = {
        status: 502, statusText: "Bad Gateway",
        headers: [["content-type", "text/html; charset=utf-8"]],
        body: `<!doctype html><meta charset="utf-8"><body style="font:14px system-ui;color:#789">This part of the page didn't load.<script>frameElement?.floeError?.(${why})</script>`,
      };
    });
    this.pane.append(iframe);
    this.iframe = iframe;
    this.frame = frame;
    this.applyZoom();
  }

  /** Listen inside each proxied document before its own scripts run. */
  adopt(win, client, isTop) {
    const touch = () => {
      this.acted = true;
      closeMenus();
      this.browser.hideHints();
      this.browser.win.focus();
    };
    win.addEventListener("pointerdown", touch, true);
    win.addEventListener("keydown", (e) => {
      this.acted = true;
      this.browser.shortcut(e);
    }, true);
    if (isTop) win.addEventListener("pagehide", () => this.setLoading(true));

    const linkFrom = (e) => {
      const a = e.composedPath().find((n) => n?.localName === "a" && n.href);
      if (!a) return null;
      const href = typeof a.href === "string" ? a.href : a.href.baseVal;
      return /^https?:/.test(href) ? { a, href } : null;
    };
    const leaves = (a) => {
      const target = a.getAttribute("target") || win.document.querySelector("base[target]")?.getAttribute("target") || "";
      return target.toLowerCase() === "_blank";
    };
    const click = (e) => {
      const link = linkFrom(e);
      if (!link) return;
      const newTab = e.button === 1 || e.metaKey || e.ctrlKey;
      if (!newTab && !(e.button === 0 && leaves(link.a))) return;
      e.preventDefault();
      e.stopPropagation();
      this.browser.newTab(link.href, { background: newTab && !e.shiftKey });
    };
    win.addEventListener("click", click, true);
    win.addEventListener("auxclick", (e) => e.button === 1 && click(e), true);
    win.addEventListener("submit", (e) => {
      if (e.target.getAttribute?.("target")?.toLowerCase() === "_blank") e.target.removeAttribute("target");
    }, true);
    win.addEventListener("contextmenu", (e) => {
      const link = linkFrom(e);
      if (!link || e.defaultPrevented || !isTop) return;
      e.preventDefault();
      const box = this.iframe.getBoundingClientRect();
      menu(box.left + e.clientX * this.zoom, box.top + e.clientY * this.zoom, [
        { label: "Open in new tab", run: () => this.browser.newTab(link.href, { background: true }) },
        { label: "Open in new window", run: () => launch("browser", { url: link.href }) },
        { label: "Copy link", run: () => copy(link.href) },
      ]);
    });
  }

  /** window.open() becomes a tab here instead of a real browser window. */
  capturePopups(win, client) {
    win.open = (url) => {
      const abs = (u) => { try { return new URL(String(u), client.url.href).href; } catch { return ""; } };
      const first = url ? abs(url) : "";
      const tab = this.browser.newTab(/^https?:/.test(first) ? first : undefined);
      const location = {
        get href() { return tab.url; },
        set href(u) { tab.go(abs(u)); },
        assign: (u) => tab.go(abs(u)),
        replace: (u) => tab.go(abs(u)),
        toString: () => tab.url,
      };
      return {
        get closed() { return !!tab.closed; },
        get location() { return location; },
        set location(u) { tab.go(abs(u)); },
        close: () => this.browser.closeTab(tab),
        focus: () => this.browser.show(tab),
        blur() {}, postMessage() {}, opener: null,
      };
    };
  }

  /** Notice navigations, including pushState ones that load nothing. */
  check() {
    if (!this.iframe || this.iframe.hidden) return;
    const url = realUrl(this.iframe.contentWindow);
    if (!url || !/^https?:/.test(url)) return;
    const title = this.iframe.contentDocument?.title || hostOf(url);
    if (url === this.url && title === this.title) return;
    if (url !== this.url || this.pending) this.commit(url);
    this.title = title;
    if (!this.loading) library.visit(url, title);
    this.browser.sync();
  }

  commit(url) {
    if (this.hopping) this.stack[this.at] = url;
    else if (url !== this.stack[this.at]) {
      // A page that moves on by itself is a redirect: replace it, so Back doesn't bounce.
      if (this.typed || this.acted) this.stack = [...this.stack.slice(0, ++this.at), url];
      else this.stack[this.at] = url;
    }
    this.url = url;
    this.typed = this.acted = this.hopping = false;
    this.pending = null;
    if (isInternal(url)) this.title = url === HISTORY ? "History" : "New tab";
    this.browser.sync();
  }

  finish() {
    const doc = this.iframe?.contentDocument;
    if (!doc || isInternal(this.url)) return;
    library.visit(this.url, this.title);
    let href = "";
    try {
      const link = doc.querySelector('link[rel~="icon" i][href]') || doc.querySelector('link[rel="apple-touch-icon" i][href]');
      href = link?.href || "";
    } catch { /* fall back below */ }
    if (!/^(https?|data):/.test(href)) href = new URL("/favicon.ico", this.url).href;
    learnFavicon(this.url, href);
  }

  hop(step) {
    const to = this.at + (step < 0 && this.stranded ? 0 : step);
    if (to < 0 || to >= this.stack.length) return;
    this.at = to;
    this.go(this.stack[to]);
    this.hopping = true;
    if (isInternal(this.stack[to])) this.hopping = false;
  }

  reload() {
    if (isInternal(this.url) && !this.pending) return this.drawInternal();
    if (this.error || !this.frame) return this.go(this.pending || this.url);
    this.setLoading(true);
    this.iframe.contentWindow.location.reload();
  }
  stop() {
    this.iframe?.contentWindow?.stop();
    this.pending = null;
    this.setLoading(false);
  }

  setLoading(loading) {
    clearTimeout(this.timer);
    this.loading = loading;
    // downloads and streams never fire "load", so don't leave the yarn growing for ever
    if (loading) this.timer = setTimeout(() => this.setLoading(false), 45000);
    this.browser.sync();
  }

  fail(message) {
    this.clearError();
    this.setLoading(false);
    const target = this.pending || this.url;
    const host = hostOf(target);
    this.title = host || "Can't open page";
    this.error = h("div.sheet.lost",
      h("img", { src: "/img/seal-sm.webp", alt: "", width: 170, height: 159 }),
      h("h2", `Couldn't reach ${host || "that page"}`),
      h("p", "Check the address for typos. If it looks right, the site may be down or refusing the proxy."),
      message && h("code", message),
      h("button.btn.main", { onclick: () => this.go(target) }, "Try again"));
    this.pane.append(this.error);
    this.browser.sync();
  }
  clearError() {
    this.error?.remove();
    this.error = null;
  }

  drawInternal() {
    this.internal?.remove();
    this.clearError();
    if (this.iframe) {
      // leaving the web: drop the page so it stops playing and loading
      dropFrame(this.frame);
      this.iframe.remove();
      this.iframe = this.frame = null;
    }
    this.internal = this.url === HISTORY ? historyPage(this) : startPage(this);
    this.pane.append(this.internal);
  }

  setZoom(z) {
    this.zoom = clamp(Math.round(z * 10) / 10, 0.5, 2);
    this.applyZoom();
  }
  applyZoom() {
    if (!this.iframe) return;
    const size = `${100 / this.zoom}%`;
    Object.assign(this.iframe.style, { width: size, height: size, transform: this.zoom === 1 ? "" : `scale(${this.zoom})` });
  }

  destroy() {
    this.closed = true;
    clearTimeout(this.timer);
    if (this.frame) dropFrame(this.frame);
    this.pane.remove();
    this.button.remove();
  }
}

function copy(text) {
  navigator.clipboard.writeText(text).then(() => toast("Link copied"), () => toast("Couldn't copy the link"));
}

/* ---------- internal pages ---------- */
function startPage(tab) {
  const input = h("input", { placeholder: "Search or type an address", "aria-label": "Search or type an address", spellcheck: false, autocomplete: "off" });
  const grid = h("div.marks");
  const draw = () => grid.replaceChildren(...library.bookmarks().map((b) =>
    h("button", {
      title: b.url,
      onclick: (e) => e.metaKey || e.ctrlKey ? tab.browser.newTab(b.url, { background: true }) : tab.go(b.url),
      onauxclick: (e) => e.button === 1 && tab.browser.newTab(b.url, { background: true }),
      oncontextmenu: (e) => {
        e.preventDefault();
        menu(e.clientX, e.clientY, [
          { label: "Open in new tab", run: () => tab.browser.newTab(b.url, { background: true }) },
          { label: "Remove bookmark", danger: true, run: () => library.toggleMark(b.url) },
        ]);
      },
    }, favicon(b.url, 40), h("span", b.title))));
  draw();
  const page = h("div.sheet.start",
    h("form", { onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) tab.go(toUrl(input.value)); } },
      h("img", { src: "/img/seal.webp", alt: "", draggable: false }), input),
    grid);
  const redraw = () => (page.isConnected ? draw() : off.forEach((f) => f()));
  const off = [on("library", redraw), on("favicon", redraw)];
  page.focusMe = () => input.focus();
  return page;
}

function historyPage(tab) {
  const filter = h("input.field", { placeholder: "Search history", "aria-label": "Search history", spellcheck: false });
  const list = h("div.visits");
  const draw = () => {
    const q = filter.value.toLowerCase();
    const hits = library.history().filter((v) => (v.title + v.url).toLowerCase().includes(q)).slice(0, 200);
    let day = "";
    list.replaceChildren(...hits.flatMap((v) => {
      const at = new Date(v.at);
      const label = at.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
      const head = label !== day && h("h3", (day = label));
      return [head, h("button", { onclick: () => tab.go(v.url), title: v.url }, favicon(v.url, 16), h("b", v.title),
        h("span", hostOf(v.url)), h("time", at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })))].filter(Boolean);
    }));
    if (!hits.length) list.append(h("p.empty", q ? "Nothing in your history matches that." : "Pages you visit will be listed here."));
  };
  filter.oninput = draw;
  draw();
  return h("div.sheet.past", h("div.past-head", h("h2", "History"), filter,
    h("button.btn", { onclick: () => { library.clearHistory(); draw(); } }, "Clear")), list);
}

/* ---------- the window ---------- */
class Browser {
  constructor({ url } = {}) {
    this.tabs = [];
    this.closedUrls = [];
    this.strip = h("div.tabs", { role: "tablist" });
    const plus = h("button.win-btn.plus", { "aria-label": "New tab", title: "New tab (Alt+T)", html: glyph.plus, onclick: () => this.newTab() });

    const tool = (name, label, run) => h("button.tool", { "aria-label": label, title: label, html: glyph[name], onclick: run });
    this.backBtn = tool("back", "Back", () => this.tab.hop(-1));
    this.fwdBtn = tool("forward", "Forward", () => this.tab.hop(1));
    this.reloadBtn = tool("reload", "Reload", () => (this.tab.loading ? this.tab.stop() : this.tab.reload()));
    this.starBtn = tool("star", "Bookmark this page", () => library.toggleMark(this.tab.url, this.tab.title));
    this.input = h("input", {
      "aria-label": "Address", placeholder: "Search or type an address", spellcheck: false, autocomplete: "off", autocapitalize: "off",
      onfocus: () => { this.input.value = this.tab.url === START ? "" : this.tab.pending || this.tab.url; setTimeout(() => this.input.select()); },
      onblur: () => { setTimeout(() => this.hideHints(), 120); this.sync(); },
      oninput: () => this.drawHints(),
      onkeydown: (e) => this.omniKey(e),
    });
    this.hints = h("div.hints", { hidden: true });
    this.icon = h("span.omni-icon");
    this.yarn = h("i");
    this.stage = h("div.stage");
    const more = tool("more", "More", () => this.moreMenu(more));

    this.win = openWindow({
      app: "browser", title: "Floe", w: 1080, h: 700, minW: 360, minH: 260, className: "win-browser",
      header: [this.strip, plus],
      content: [
        h("div.tools", this.backBtn, this.fwdBtn, this.reloadBtn, tool("home", "New tab page", () => this.tab.go(START)),
          h("div.omni", this.icon, this.input, this.starBtn, this.hints), more, h("div.rope.load", this.yarn)),
        this.stage,
      ],
    });
    this.win.browser = this;
    this.win.el.addEventListener("keydown", (e) => this.shortcut(e));
    const poll = setInterval(() => this.tabs.forEach((t) => t.check()), 400);
    const off = [on("library", () => this.sync()), on("favicon", () => this.sync())];
    this.win.on("close", () => {
      this.gone = true;
      clearInterval(poll);
      off.forEach((f) => f());
      this.tabs.forEach((t) => t.destroy());
    });
    this.newTab(url);
  }

  newTab(url, { background = false } = {}) {
    const tab = new Tab(this);
    const after = this.tab ? this.tabs.indexOf(this.tab) + 1 : 0;
    this.tabs.splice(after, 0, tab);
    this.strip.insertBefore(tab.button, this.strip.children[after] || null);
    this.stage.append(tab.pane);
    if (background && this.tab) this.sync();
    else this.show(tab);
    if (url) tab.go(url);
    else if (!background) tab.internal?.focusMe?.();
    return tab;
  }

  show(tab) {
    if (tab.closed) return;
    this.tab = tab;
    for (const t of this.tabs) t.pane.classList.toggle("on", t === tab);
    this.sync();
    tab.button.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  closeTab(tab) {
    if (tab.closed) return;
    const i = this.tabs.indexOf(tab);
    if (!isInternal(tab.url)) this.closedUrls.push(tab.url);
    this.tabs.splice(i, 1);
    tab.destroy();
    if (!this.tabs.length) return this.win.close();
    if (this.tab === tab) this.show(this.tabs[Math.min(i, this.tabs.length - 1)]);
  }

  /** Redraw the chrome from the current tab's state. */
  sync() {
    if (this.gone || !this.tab) return;
    for (const t of this.tabs) {
      const key = [t.title, t.url, t.loading, t === this.tab].join("\n");
      t.button.setAttribute("aria-selected", t === this.tab);
      if (t.drawn === key && !t.button.querySelector(".favicon svg")) continue;
      t.drawn = key;
      t.button.title = t.title;
      t.button.replaceChildren(
        t.loading ? h("span.spin") : isInternal(t.url) ? h("span.favicon", { html: glyph[t.url === HISTORY ? "reload" : "search"] }) : favicon(t.url),
        h("span.tab-title", t.title),
        h("button.tab-x", { "aria-label": `Close ${t.title}`, html: glyph.close, onclick: () => this.closeTab(t) }));
    }
    const t = this.tab;
    const address = t.pending || t.url;
    this.backBtn.disabled = !t.canBack;
    this.fwdBtn.disabled = !t.canForward;
    this.reloadBtn.innerHTML = t.loading ? glyph.close : glyph.reload;
    this.reloadBtn.ariaLabel = this.reloadBtn.title = t.loading ? "Stop" : "Reload";
    this.starBtn.hidden = isInternal(t.url);
    this.starBtn.classList.toggle("on", library.isMarked(t.url));
    this.starBtn.ariaLabel = this.starBtn.title = library.isMarked(t.url) ? "Remove bookmark" : "Bookmark this page";
    if (document.activeElement !== this.input) this.input.value = pretty(address);
    this.icon.replaceChildren(isInternal(address) ? h("span", { html: glyph.search }) : favicon(address));
    if (this.yarnFor !== t || this.yarnOn !== !!t.loading) {
      this.yarnFor = t;
      this.yarnOn = !!t.loading;
      this.yarn.className = "";
      if (t.loading) {
        void this.yarn.offsetWidth; // restart the growth
        this.yarn.className = "growing";
      }
    }
    if (this.win.title !== t.title) this.win.setTitle(t.title);
  }

  /* ----- address bar suggestions ----- */
  drawHints() {
    const q = this.input.value.trim().toLowerCase();
    this.pick = -1;
    if (!q) return this.hideHints();
    const seen = new Set();
    const pool = [...library.bookmarks(), ...library.history()].filter((v) => {
      if (seen.has(v.url) || !(v.title + " " + v.url).toLowerCase().includes(q)) return false;
      return seen.add(v.url);
    }).slice(0, 6);
    this.hints.replaceChildren(...pool.map((v) =>
      h("button", { tabIndex: -1, onpointerdown: (e) => { e.preventDefault(); this.goFromBar(v.url); } }, favicon(v.url), h("b", v.title), h("span", pretty(v.url)))));
    this.hintUrls = pool.map((v) => v.url);
    this.hints.hidden = !pool.length;
  }
  hideHints() { this.hints.hidden = true; }
  goFromBar(url) {
    this.hideHints();
    this.input.blur();
    this.tab.go(url);
  }
  omniKey(e) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && !this.hints.hidden) {
      e.preventDefault();
      const n = this.hints.children.length;
      this.pick = (this.pick + step + n) % n;
      [...this.hints.children].forEach((c, i) => c.classList.toggle("at", i === this.pick));
    } else if (e.key === "Enter") {
      const chosen = !this.hints.hidden && this.pick >= 0 ? this.hintUrls[this.pick] : null;
      const text = this.input.value.trim();
      if (chosen || text) this.goFromBar(chosen || (isInternal(text) ? text : toUrl(text)));
    } else if (e.key === "Escape") {
      this.hideHints();
      this.input.blur();
    }
  }

  shortcut(e) {
    const mod = e.metaKey || e.ctrlKey;
    const keys = {
      KeyT: () => (e.shiftKey ? this.reopen() : this.newTab()),
      KeyW: () => this.closeTab(this.tab),
      ArrowLeft: () => this.tab.hop(-1),
      ArrowRight: () => this.tab.hop(1),
    };
    let run = e.altKey && !mod ? keys[e.code] : null;
    if (run && e.code.startsWith("Arrow") && e.target.closest?.("input, textarea, [contenteditable]")) run = null;
    if (mod && !e.altKey && e.code === "KeyL") run = () => this.input.focus();
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  }
  reopen() {
    const url = this.closedUrls.pop();
    if (url) this.newTab(url);
  }

  moreMenu(anchor) {
    const box = anchor.getBoundingClientRect();
    const t = this.tab;
    const web = !isInternal(t.url);
    menu(box.right - 220, box.bottom + 4, [
      { label: "New tab", hint: "Alt T", run: () => this.newTab() },
      { label: "New window", run: () => launch("browser") },
      { label: "Reopen closed tab", hint: "Alt Shift T", off: !this.closedUrls.length, run: () => this.reopen() },
      "-",
      { label: "History", run: () => t.go(HISTORY) },
      { label: "Copy link", off: !web, run: () => copy(t.url) },
      "-",
      { label: `Zoom in (${Math.round(t.zoom * 100)}%)`, off: !web, run: () => t.setZoom(t.zoom + 0.1) },
      { label: "Zoom out", off: !web, run: () => t.setZoom(t.zoom - 0.1) },
      { label: "Full screen page", off: !web, run: () => this.stage.requestFullscreen?.() },
      "-",
      { label: "Browser settings", run: () => launch("settings") },
    ]);
  }
}

export default (args) => new Browser(args).win;
