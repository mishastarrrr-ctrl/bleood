// Floe: a browser inside the browser. Every page is an iframe served by Scramjet.
import { h, on, menu, closeMenus, toast, clamp, store, settings, emit } from "../util.js";
import { openWindow, drag } from "../wm.js";
import { launch } from "../apps.js";
import { glyph } from "../icons.js";
import { createFrame, dropFrame, net, realUrl, tap } from "../proxy.js";
import { toUrl, hostOf, library, favicon, learnFavicon, ENGINES, suggest } from "../web.js";
import { shield, nothing, TIDY } from "../shield.js";
import { isDownload, nameFor, keep, grab } from "../downloads.js";
import { Finder } from "../find.js";
import { globalKey } from "../keys.js";
import { solve } from "./calc.js";

const START = "floe://start";
const HISTORY = "floe://history";
const isInternal = (url) => url.startsWith("floe://");
const pretty = (url) => (url === START ? "" : url.replace(/^https:\/\//, "").replace(/^([^/?#]+)\/$/, "$1"));

class Tab {
  /** asleep: a tab put back after a refresh, which only loads once it's looked at. */
  constructor(browser, { url = START, title = "New tab", pinned = false, asleep = false, spawned = false } = {}) {
    this.browser = browser;
    this.url = asleep ? url : START;
    this.title = title;
    this.pinned = pinned;
    this.asleep = asleep && !isInternal(url);
    this.spawned = spawned; // opened by a page, so it can close itself if it was only a download
    this.blocked = 0;
    // Own history: iframes all share the real tab's joint history, so history.back() could
    // rewind a different tab, or leave bleood altogether.
    this.stack = [this.url];
    this.at = 0;
    this.typed = false; // the next page was asked for by address bar, bookmark or menu
    this.acted = false; // the person has interacted with the current page
    this.hopping = false; // the next page is a back/forward move
    this.zoom = 1;
    this.pane = h("div.pane");
    this.button = h("div.tab", {
      role: "tab", tabIndex: 0,
      onpointerdown: (e) => {
        e.stopPropagation(); // the title bar behind would start moving the window
        if (e.button !== 0 || e.target.closest("button")) return;
        browser.show(this);
        if (e.pointerType === "mouse") browser.dragTab(e, this);
      },
      oncontextmenu: (e) => { e.preventDefault(); browser.tabMenu(e, this); },
      onauxclick: (e) => e.button === 1 && browser.closeTab(this),
      onkeydown: (e) => (e.key === "Enter" || e.key === " ") && e.target === this.button && browser.show(this),
    });
    if (!this.asleep) this.drawInternal();
  }

  wake() {
    if (!this.asleep) return;
    this.asleep = false;
    this.go(this.url);
  }

  // A page that failed was never added to the stack, so Back means "the page I was on".
  get stranded() { return !!this.error && !!this.pending && this.pending !== this.stack[this.at]; }
  get canBack() { return this.at > 0 || this.stranded; }
  get canForward() { return this.at < this.stack.length - 1; }

  async go(url) {
    this.typed = true;
    this.asleep = false;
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
      if (this.bare()) this.adopt(iframe.contentWindow, null, true);
      this.check();
      this.setLoading(false);
      this.finish();
    };
    iframe.floeError = (message) => this.fail(message);
    tap(frame.hooks.fetch.intercept, ({ parsed }, props) => {
      const kind = parsed.destination;
      const page = ["document", "iframe", "frame"].includes(kind);
      if (!shield.blocks(parsed.url.hostname, hostOf(this.pending || this.url)) || (page && kind === "document" && !parsed.isIframe)) return;
      this.blocked++;
      this.browser.soon();
      props.response = nothing(page ? "text/html" : kind === "script" ? "text/javascript" : kind === "style" ? "text/css" : "text/plain");
    });
    tap(frame.hooks.fetch.preresponse, ({ parsed }, props) => {
      if (!["document", "iframe", "frame"].includes(parsed.destination)) return;
      const res = props.response;
      if (res.status < 200 || res.status >= 300) return; // redirects come back here at the end of the chain
      const head = (name) => String(res.rawHeaders.find(([k]) => k.toLowerCase() === name)?.[1] ?? "");
      const wanted = this.wanted;
      this.wanted = null;
      if (!wanted && !isDownload(head)) return;
      const zipped = head("content-encoding");
      keep(nameFor(parsed.url.href, head, wanted?.name), res.body, head("content-type").split(";")[0], zipped ? 0 : +head("content-length"));
      props.response = { rawHeaders: [], status: 204, statusText: "No Content", body: null };
      this.stayPut();
    });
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

  /** What was asked for turned out to be a download, so stay on the page that was showing. */
  stayPut() {
    this.setLoading(false);
    this.pending = null;
    if (this.spawned && !this.at && this.stack[0] === START) return this.browser.closeTab(this);
    if (isInternal(this.url)) this.drawInternal();
    this.browser.sync();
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
      if (!globalKey(e)) this.browser.shortcut(e);
    }, true);
    if (isTop) {
      this.blocked = 0;
      win.addEventListener("pagehide", () => {
        this.setLoading(true);
        this.browser.finder.close();
      });
    }
    if (shield.on(hostOf(this.pending || this.url))) {
      try {
        const sheet = new win.CSSStyleSheet();
        sheet.replaceSync(TIDY);
        win.document.adoptedStyleSheets = [...win.document.adoptedStyleSheets, sheet];
      } catch { /* cosmetic only */ }
    }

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
      if (link.a.hasAttribute("download") && !newTab) {
        // let it load as a page; the answer is caught on the way in and filed in Downloads
        this.wanted = { name: link.a.getAttribute("download") };
        link.a.removeAttribute("download");
        link.a.removeAttribute("target");
        return;
      }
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
      const path = e.composedPath();
      // typing boxes keep the real menu, for spelling and paste
      if (e.defaultPrevented || !isTop || path.some((n) => n.isContentEditable || /^(input|textarea|select)$/.test(n?.localName))) return;
      e.preventDefault();
      const link = linkFrom(e);
      const pic = path.find((n) => n?.localName === "img" && /^https?:/.test(n.currentSrc || n.src));
      const picUrl = pic && (realSrc(pic.currentSrc) || pic.src);
      const words = String(win.getSelection() || "").trim();
      const box = this.iframe.getBoundingClientRect();
      const b = this.browser;
      menu(box.left + e.clientX * this.zoom, box.top + e.clientY * this.zoom, [
        ...(link ? [
          { label: "Open in new tab", run: () => b.newTab(link.href, { background: true }) },
          { label: "Open in new window", run: () => launch("browser", { url: link.href }) },
          { label: "Copy link", run: () => copy(link.href) }, "-"] : []),
        ...(picUrl ? [
          { label: "Save picture to Files", run: () => grab(picUrl) },
          { label: "Open picture in new tab", run: () => b.newTab(picUrl) }, "-"] : []),
        ...(words ? [
          { label: "Copy", run: () => copy(words, "Copied") },
          { label: `Search for “${words.length > 22 ? words.slice(0, 22) + "…" : words}”`, run: () => b.newTab(searchUrl(words)) }, "-"] : []),
        { label: "Back", hint: "Alt ←", off: !this.canBack, run: () => this.hop(-1) },
        { label: "Forward", hint: "Alt →", off: !this.canForward, run: () => this.hop(1) },
        { label: "Reload", hint: "Alt R", run: () => this.reload() },
        { label: "Find in page", hint: "Alt F", run: () => b.find() },
      ]);
    });
  }

  /** window.open() becomes a tab here instead of a real browser window. */
  capturePopups(win, client) {
    win.open = (url) => {
      const abs = (u) => { try { return new URL(String(u), client.url.href).href; } catch { return ""; } };
      const first = url ? abs(url) : "";
      const tab = this.browser.newTab(/^https?:/.test(first) ? first : undefined, { spawned: true });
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

  /** The address of a plain picture, video or PDF. Scramjet only runs inside web pages, so it can't say. */
  bare() {
    try {
      const { document: doc, location } = this.iframe.contentWindow;
      if (/html/.test(doc.contentType) || realUrl(this.iframe.contentWindow)) return "";
      const url = realSrc(location.href);
      return /^https?:/.test(url) && url !== location.href ? url : "";
    } catch { return ""; }
  }

  /** Notice navigations, including pushState ones that load nothing. */
  check() {
    if (!this.iframe || this.iframe.hidden) return;
    const bare = this.bare();
    const url = bare || realUrl(this.iframe.contentWindow);
    if (!url || !/^https?:/.test(url)) return;
    const title = (bare ? fileIn(url) : this.iframe.contentDocument?.title) || hostOf(url);
    this.listen();
    if (url === this.url && title === this.title) return;
    if (url !== this.url || this.pending) this.commit(url);
    this.title = title;
    if (!this.loading) library.visit(url, title);
    this.browser.sync();
  }

  /** Is this tab making noise? Keeps a muted tab muted as pages add players. */
  listen() {
    let loud = false;
    for (const m of this.iframe.contentDocument?.querySelectorAll("video, audio") ?? []) {
      if (this.muted && !m.muted) { m.muted = true; m.floeMuted = true; }
      else if (!this.muted && m.floeMuted) { m.muted = false; m.floeMuted = false; }
      if (!m.paused && m.readyState > 2 && (this.muted || (!m.muted && m.volume > 0))) loud = true;
    }
    if (loud === !!this.loud) return;
    this.loud = loud;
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
    if (isInternal(url)) {
      this.title = url === HISTORY ? "History" : "New tab";
      this.loud = false;
    }
    this.zoom = store.get("zooms", {})[hostOf(url)] || 1;
    this.applyZoom();
    emit("session");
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
      // when bleood itself is offline, the address isn't the problem
      ...(net.state === "off"
        ? [h("h2", "Floe is offline"), h("p", message)]
        : [h("h2", `Couldn't reach ${host || "that page"}`),
          h("p", "Check the address for typos. If it looks right, the site may be down or refusing the proxy."),
          message && h("code", message)]),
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
    const { [hostOf(this.url)]: _, ...rest } = store.get("zooms", {});
    store.set("zooms", this.zoom === 1 ? rest : { ...rest, [hostOf(this.url)]: this.zoom });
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

function copy(text, done = "Link copied") {
  navigator.clipboard.writeText(text).then(() => toast(done), () => toast("Couldn't copy that"));
}
const searchUrl = (words) => (ENGINES[settings.get("search")] || ENGINES.google).url + encodeURIComponent(words);
/** currentSrc is a proxied address; turn it back into the site's own. */
function realSrc(url) {
  const at = url?.indexOf("/~/sj/") ?? -1;
  if (at < 0) return url;
  const rest = /(?:https?%3A|https?:).*/i.exec(url.slice(at))?.[0];
  try { return rest ? decodeURIComponent(rest) : ""; } catch { return ""; }
}

function fileIn(url) {
  try { return decodeURIComponent(new URL(url).pathname.split("/").pop()); } catch { return ""; }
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
  constructor({ url, tabs, at = 0 } = {}) {
    this.tabs = [];
    this.closedUrls = [];
    this.strip = h("div.tabs", { role: "tablist" });
    const plus = h("button.win-btn.plus", { "aria-label": "New tab", title: "New tab (Alt+T)", html: glyph.plus, onclick: () => this.newTab() });

    const tool = (name, label, run) => h("button.tool", { "aria-label": label, title: label, html: glyph[name], onclick: run });
    this.backBtn = tool("back", "Back", () => this.tab.hop(-1));
    this.fwdBtn = tool("forward", "Forward", () => this.tab.hop(1));
    this.reloadBtn = tool("reload", "Reload", () => (this.tab.loading ? this.tab.stop() : this.tab.reload()));
    this.starBtn = tool("star", "Bookmark this page", () => library.toggleMark(this.tab.url, this.tab.title));
    this.shieldBtn = h("button.tool.shield", { onclick: () => this.shieldMenu() });
    this.finder = new Finder(() => (isInternal(this.tab.url) ? null : this.tab.iframe?.contentDocument));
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
          h("div.omni", this.icon, this.input, this.shieldBtn, this.starBtn, this.hints), more, h("div.rope.load", this.yarn)),
        this.stage,
      ],
    });
    this.win.browser = this;
    this.stage.append(this.finder.el);
    this.win.keep = () => ({
      tabs: this.tabs.map((t) => ({ url: t.pending || t.url, title: t.title, pinned: t.pinned })),
      at: this.tabs.indexOf(this.tab),
    });
    this.win.el.addEventListener("keydown", (e) => this.shortcut(e));
    const poll = setInterval(() => this.tabs.forEach((t) => t.check()), 400);
    const off = [on("library", () => this.sync()), on("favicon", () => this.sync()), on("settings", () => this.sync())];
    this.win.on("close", () => {
      this.gone = true;
      clearInterval(poll);
      off.forEach((f) => f());
      this.tabs.forEach((t) => t.destroy());
    });
    if (tabs?.length) {
      for (const t of tabs) {
        const tab = new Tab(this, { ...t, asleep: true });
        this.tabs.push(tab);
        this.strip.append(tab.button);
        this.stage.append(tab.pane);
      }
      this.show(this.tabs[at] || this.tabs[0]);
    } else this.newTab(url);
  }

  newTab(url, { background = false, spawned = false } = {}) {
    const tab = new Tab(this, { spawned });
    const pins = this.tabs.filter((t) => t.pinned).length;
    const after = Math.max(pins, this.tab ? this.tabs.indexOf(this.tab) + 1 : 0);
    this.tabs.splice(after, 0, tab);
    this.strip.insertBefore(tab.button, this.strip.children[after] || null);
    this.stage.append(tab.pane);
    emit("session");
    if (background && this.tab) this.sync();
    else this.show(tab);
    if (url) tab.go(url);
    else if (!background) tab.internal?.focusMe?.();
    return tab;
  }

  show(tab) {
    if (tab.closed) return;
    if (this.tab !== tab) this.finder.close();
    this.tab = tab;
    tab.wake();
    emit("session");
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
    emit("session");
    if (!this.tabs.length) return this.win.close();
    if (this.tab === tab) this.show(this.tabs[Math.min(i, this.tabs.length - 1)]);
  }

  /** Slide a tab along the strip. Pinned tabs stay among themselves. */
  dragTab(e, tab) {
    const x = e.clientX;
    let moving = false;
    drag(e, (ev) => {
      if (!moving && Math.abs(ev.clientX - x) < 6) return;
      moving = true;
      tab.button.classList.add("moving");
      // it belongs after every neighbour whose middle the pointer has passed
      const rest = this.tabs.filter((t) => t !== tab);
      const passed = rest.filter((t) => {
        const box = t.button.getBoundingClientRect();
        return t.pinned === tab.pinned && box.left + box.width / 2 < ev.clientX;
      }).length;
      const first = tab.pinned ? 0 : rest.filter((t) => t.pinned).length;
      rest.splice(first + passed, 0, tab);
      this.tabs = rest;
      this.order();
    }, () => {
      tab.button.classList.remove("moving");
      if (moving) emit("session");
    });
  }
  order() {
    this.tabs.forEach((t, i) => this.strip.children[i] !== t.button && this.strip.insertBefore(t.button, this.strip.children[i]));
  }
  pin(tab) {
    tab.pinned = !tab.pinned;
    this.tabs.sort((a, b) => b.pinned - a.pinned);
    this.order();
    this.sync();
    emit("session");
  }
  tabMenu(e, tab) {
    const web = !isInternal(tab.url);
    const others = this.tabs.filter((t) => t !== tab && !t.pinned);
    menu(e.clientX, e.clientY, [
      { label: "Reload", run: () => (tab.asleep ? tab.wake() : tab.reload()) },
      { label: "Duplicate", off: !web, run: () => { this.show(tab); this.newTab(tab.url); } },
      { label: tab.pinned ? "Unpin" : "Pin", run: () => this.pin(tab) },
      { label: tab.muted ? "Unmute" : "Mute", off: !web, run: () => this.mute(tab) },
      { label: "Move to new window", off: !web || this.tabs.length < 2, run: () => { launch("browser", { url: tab.url }); this.closeTab(tab); } },
      "-",
      { label: "Close other tabs", off: !others.length, run: () => { this.show(tab); others.forEach((t) => this.closeTab(t)); } },
      { label: "Close", hint: "Alt W", run: () => this.closeTab(tab) },
    ]);
  }
  mute(tab) {
    tab.muted = !tab.muted;
    if (tab.iframe) tab.listen();
    this.sync();
  }
  shieldMenu() {
    const site = hostOf(this.tab.url);
    const box = this.shieldBtn.getBoundingClientRect();
    const on = shield.on(site);
    const n = this.tab.blocked;
    menu(box.right - 250, box.bottom + 6, [
      { label: on ? `${n} ${n === 1 ? "ad or tracker" : "ads and trackers"} blocked here` : "Not blocking on this site", off: true, run() {} },
      "-",
      settings.get("shield")
        ? { label: on ? `Allow ads on ${site}` : `Block ads on ${site}`, run: () => { shield.flip(site); this.tab.reload(); } }
        : { label: "Turn blocking on", run: () => { settings.set("shield", true); this.tab.reload(); } },
      { label: "Browser settings", run: () => launch("settings", { page: "floe" }) },
    ]);
  }
  find() {
    if (!isInternal(this.tab.url)) this.finder.open();
  }
  /** Many requests can be blocked in a burst; redraw once for all of them. */
  soon() {
    this.later ||= setTimeout(() => { this.later = 0; this.sync(); }, 200);
  }

  /** Redraw the chrome from the current tab's state. */
  sync() {
    if (this.gone || !this.tab) return;
    for (const t of this.tabs) {
      const key = [t.title, t.url, t.loading, t === this.tab, t.pinned, t.loud, t.muted].join("\n");
      t.button.setAttribute("aria-selected", t === this.tab);
      if (t.drawn === key && !t.button.querySelector(".favicon svg")) continue;
      t.drawn = key;
      t.button.title = t.title;
      t.button.classList.toggle("pinned", t.pinned);
      t.button.replaceChildren(...[
        t.loading ? h("span.spin") : isInternal(t.url) ? h("span.favicon", { html: glyph[t.url === HISTORY ? "reload" : "search"] }) : favicon(t.url),
        !t.pinned && h("span.tab-title", t.title),
        (t.loud || t.muted) && h("button.tab-sound", { "aria-label": t.muted ? "Unmute tab" : "Mute tab", title: t.muted ? "Unmute" : "Mute", html: t.muted ? glyph.quiet : glyph.sound, onclick: () => this.mute(t) }),
        !t.pinned &&
        h("button.tab-x", { "aria-label": `Close ${t.title}`, html: glyph.close, onclick: () => this.closeTab(t) })].filter(Boolean));
    }
    const t = this.tab;
    const address = t.pending || t.url;
    this.backBtn.disabled = !t.canBack;
    this.fwdBtn.disabled = !t.canForward;
    this.reloadBtn.innerHTML = t.loading ? glyph.close : glyph.reload;
    this.reloadBtn.ariaLabel = this.reloadBtn.title = t.loading ? "Stop" : "Reload";
    const site = hostOf(t.url);
    const guarded = shield.on(site);
    this.shieldBtn.hidden = isInternal(t.url);
    this.shieldBtn.classList.toggle("asleep", !guarded);
    const count = guarded && t.blocked ? String(Math.min(999, t.blocked)) : "";
    if (this.shieldBtn.dataset.n !== count || !this.shieldBtn.firstChild) {
      this.shieldBtn.dataset.n = count;
      this.shieldBtn.innerHTML = glyph.shield;
      if (count) this.shieldBtn.append(h("b", count));
    }
    this.shieldBtn.ariaLabel = this.shieldBtn.title = guarded ? `${t.blocked} ads and trackers blocked` : "Ads allowed here";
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
    const text = this.input.value.trim();
    const q = text.toLowerCase();
    this.pick = -1;
    if (!q) return this.hideHints();
    const seen = new Set();
    const open = this.tabs.filter((t) => t !== this.tab && !isInternal(t.url) && (t.title + " " + t.url).toLowerCase().includes(q)).slice(0, 2)
      .map((t) => seen.add(t.url) && ({ art: favicon(t.url), title: t.title, note: "Switch to tab", go: () => { this.hideHints(); this.input.blur(); this.show(t); } }));
    const known = [...library.bookmarks(), ...library.history()].filter((v) => {
      if (seen.has(v.url) || !(v.title + " " + v.url).toLowerCase().includes(q)) return false;
      return seen.add(v.url);
    }).slice(0, 4).map((v) => ({ art: favicon(v.url), title: v.title, note: pretty(v.url), go: () => this.goFromBar(v.url) }));
    const sum = this.sum(text);
    const draw = (ideas) => {
      const rows = [
        ...(sum ? [{ art: h("span", { html: glyph.search }), title: `${text} = ${sum}`, note: "Copy the answer", go: () => { this.hideHints(); this.input.blur(); copy(sum, `${sum} copied`); } }] : []),
        ...open, ...known,
        ...ideas.map((idea) => ({ art: h("span.omni-icon", { html: glyph.search }), title: idea, note: "", go: () => this.goFromBar(searchUrl(idea)) })),
      ].slice(0, 8);
      this.rows = rows;
      this.pick = -1;
      this.hints.replaceChildren(...rows.map((r) => h("button", { tabIndex: -1, onpointerdown: (e) => { e.preventDefault(); r.go(); } }, r.art, h("b", r.title), h("span", r.note))));
      this.hints.hidden = !rows.length;
    };
    draw(this.ideas?.for && q.startsWith(this.ideas.for) ? this.ideas.list.filter((i) => i.startsWith(q)) : []);
    clearTimeout(this.asking);
    if (!settings.get("suggest") || /^https?:|^[^\s]+\.[a-z]{2,}(\/|$)/i.test(text)) return;
    this.asking = setTimeout(async () => {
      const list = (await suggest(text)).filter((i) => i.toLowerCase() !== q);
      if (this.input.value.trim() !== text || document.activeElement !== this.input) return; // typed on since
      this.ideas = { for: q, list };
      if (this.pick < 0) draw(list.slice(0, 5));
    }, 130);
  }
  /** "12*4" in the address bar gets an answer. */
  sum(text) {
    if (!/\d\s*[-+*/^%(]/.test(text) || /[a-z]{2,}|:\/\//i.test(text)) return "";
    try {
      const n = solve(text);
      return Number.isFinite(+n) ? String(n) : "";
    } catch { return ""; }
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
      this.pick = this.pick < 0 && step < 0 ? n - 1 : (this.pick + step + n) % n;
      [...this.hints.children].forEach((c, i) => c.classList.toggle("at", i === this.pick));
    } else if (e.key === "Enter") {
      if (!this.hints.hidden && this.pick >= 0) return this.rows[this.pick].go();
      const text = this.input.value.trim();
      if (text) this.goFromBar(isInternal(text) ? text : toUrl(text));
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
      KeyF: () => this.find(),
      KeyR: () => this.tab.reload(),
      ArrowLeft: () => this.tab.hop(-1),
      ArrowRight: () => this.tab.hop(1),
    };
    let run = e.altKey && !mod ? keys[e.code] : null;
    if (run && e.code.startsWith("Arrow") && e.target.closest?.("input, textarea, [contenteditable]")) run = null;
    if (e.altKey && !mod && /^Digit[1-9]$/.test(e.code)) {
      const tab = e.code === "Digit9" ? this.tabs.at(-1) : this.tabs[e.code.at(-1) - 1];
      run = tab && (() => this.show(tab));
    }
    if (mod && !e.altKey && !e.shiftKey && e.code === "KeyF" && !isInternal(this.tab.url)) run = () => this.find();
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
      { label: "Downloads", run: () => launch("files", { path: "/Downloads" }) },
      { label: "Find in page", hint: "Alt F", off: !web, run: () => this.find() },
      { label: "Copy link", off: !web, run: () => copy(t.url) },
      { label: "Pop out the video", off: !web || !this.video(), run: () => this.popOut() },
      "-",
      { label: `Zoom in (${Math.round(t.zoom * 100)}%)`, off: !web, run: () => t.setZoom(t.zoom + 0.1) },
      { label: "Zoom out", off: !web, run: () => t.setZoom(t.zoom - 0.1) },
      { label: "Full screen page", off: !web, run: () => this.stage.requestFullscreen?.() },
      "-",
      { label: "Browser settings", run: () => launch("settings", { page: "floe" }) },
    ]);
  }
  /** The biggest video on the page. */
  video() {
    const all = [...(this.tab.iframe?.contentDocument?.querySelectorAll("video") ?? [])].filter((v) => v.readyState > 0);
    return all.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  }
  popOut() {
    const video = this.video();
    video.disablePictureInPicture = false;
    if (!video.requestPictureInPicture || !document.pictureInPictureEnabled) return void toast("This browser can't pop out videos.");
    video.requestPictureInPicture().catch((err) => toast(`That video won't pop out. ${err.message}`));
  }
}

export default (args) => new Browser(args).win;
