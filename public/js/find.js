// Find in page: marks every match in a proxied document and steps through them.
import { h } from "./util.js";
import { glyph } from "./icons.js";

const BLOCK = "p,div,li,td,th,h1,h2,h3,h4,h5,h6,section,article,pre,blockquote,button,option,dt,dd,figcaption";
const LIMIT = 2000;

export class Finder {
  /** page() returns the document being looked at, or null. */
  constructor(page) {
    this.page = page;
    this.input = h("input", { "aria-label": "Find in page", placeholder: "Find in page", spellcheck: false, oninput: () => this.run(), onkeydown: (e) => {
      if (e.key === "Enter") { e.preventDefault(); this.step(e.shiftKey ? -1 : 1); }
      if (e.key === "Escape") { e.stopPropagation(); this.close(); }
    } });
    this.count = h("span.muted");
    this.el = h("div.finder", { hidden: true, role: "search" }, this.input, this.count,
      h("button.tool", { "aria-label": "Previous match", html: glyph.back, onclick: () => this.step(-1) }),
      h("button.tool", { "aria-label": "Next match", html: glyph.forward, onclick: () => this.step(1) }),
      h("button.tool", { "aria-label": "Close find", html: glyph.close, onclick: () => this.close() }));
    this.hits = [];
  }
  open() {
    this.el.hidden = false;
    this.input.focus();
    this.input.select();
    this.run();
  }
  close() {
    this.el.hidden = true;
    this.clear();
  }
  clear() {
    const marks = this.win?.CSS?.highlights;
    try { marks?.delete("floe-find"); marks?.delete("floe-here"); } catch { /* that page is gone */ }
    this.hits = [];
    this.at = -1;
    this.count.textContent = "";
  }
  run() {
    this.clear();
    const doc = this.page();
    const q = this.input.value.toLowerCase();
    if (!doc?.body || !q) return;
    this.win = doc.defaultView;

    // one long string of the visible text, remembering which node each stretch came from
    const walk = doc.createTreeWalker(doc.body, 4);
    const spans = [];
    const seen = new Map();
    let text = "";
    let block = null;
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const box = node.parentElement;
      if (!node.data.trim() || !box) continue;
      if (!seen.has(box)) seen.set(box, !/^(script|style|noscript|template|textarea)$/i.test(box.localName) && (box.checkVisibility?.() ?? true));
      if (!seen.get(box)) continue;
      const mine = box.closest(BLOCK);
      if (mine !== block) text += "\n";
      block = mine;
      spans.push({ node, from: text.length });
      // lower-casing a few letters changes their length, which would shift every match after them
      const low = node.data.toLowerCase();
      text += low.length === node.data.length ? low : node.data;
    }
    const locate = (index) => {
      let lo = 0;
      let hi = spans.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (spans[mid].from <= index) lo = mid;
        else hi = mid - 1;
      }
      return [spans[lo].node, Math.min(index - spans[lo].from, spans[lo].node.data.length)];
    };
    for (let i = text.indexOf(q); i >= 0 && this.hits.length < LIMIT; i = text.indexOf(q, i + q.length)) {
      const range = doc.createRange();
      range.setStart(...locate(i));
      const [node, offset] = locate(i + q.length - 1);
      range.setEnd(node, Math.min(offset + 1, node.data.length));
      this.hits.push(range);
    }
    this.paint("floe-find", this.hits);
    // start from the first match at or below what's on screen
    const first = this.hits.findIndex((r) => r.getBoundingClientRect().bottom > 0);
    this.at = Math.max(0, first) - 1;
    if (this.hits.length) this.step(1);
    else this.count.textContent = "None";
  }
  step(by) {
    if (!this.hits.length) return;
    this.at = (this.at + by + this.hits.length) % this.hits.length;
    const hit = this.hits[this.at];
    this.paint("floe-here", [hit]);
    hit.startContainer.parentElement?.scrollIntoView({ block: "center" });
    this.count.textContent = `${this.at + 1} of ${this.hits.length}${this.hits.length === LIMIT ? "+" : ""}`;
  }
  paint(name, ranges) {
    const w = this.win;
    if (!w.Highlight || !w.CSS?.highlights) return; // older browsers still scroll to each match
    if (!w.floeSheet) {
      w.floeSheet = new w.CSSStyleSheet();
      w.floeSheet.replaceSync("::highlight(floe-find){background:#9ff0ee;color:#06282a}::highlight(floe-here){background:#c4160e;color:#fff}");
      w.document.adoptedStyleSheets = [...w.document.adoptedStyleSheets, w.floeSheet];
    }
    w.CSS.highlights.set(name, new w.Highlight(...ranges));
  }
}
