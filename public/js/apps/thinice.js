// Thin Ice: minesweeper on a frozen sea. Numbers count the weak spots touching a tile.
import { h, store } from "../util.js";
import { openWindow } from "../wm.js";
import { player, bark } from "../player.js";

const SIZES = { small: ["Small", 9, 9, 10], medium: ["Medium", 14, 12, 26], large: ["Large", 20, 14, 52] };
const CELL = 32;

export default ({ size: start } = {}) => {
  let size = SIZES[start] ? start : store.get("ice-size", "small");
  let cols, rows, weak, cells, begun, over, timer;
  const board = h("div.ice", { role: "grid", "aria-label": "Ice" });
  const left = h("b");
  const time = h("b");
  const word = h("span.ice-word", { role: "status" });
  const pick = h("select.field", { "aria-label": "Board size", onchange: () => { size = pick.value; store.set("ice-size", size); fresh(); fit(); } },
    Object.entries(SIZES).map(([id, [name]]) => h("option", { value: id, selected: id === size }, name)));

  const around = (i) => {
    const x = i % cols;
    const y = (i - x) / cols;
    const out = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && x + dx >= 0 && x + dx < cols && y + dy >= 0 && y + dy < rows) out.push(i + dy * cols + dx);
    }
    return out;
  };
  const seconds = () => (begun ? Math.min(999, Math.floor(((over || Date.now()) - begun) / 1000)) : 0);

  function fresh() {
    [, cols, rows, weak] = SIZES[size];
    clearInterval(timer);
    begun = over = 0;
    word.textContent = "";
    cells = Array.from({ length: cols * rows }, (_, i) => ({ i, weak: false, open: false, flag: false, near: 0, el: h("button.tile", { role: "gridcell", tabIndex: i ? -1 : 0 }) }));
    board.style.gridTemplateColumns = `repeat(${cols}, ${CELL}px)`;
    board.replaceChildren(...cells.map((c) => c.el));
    cells.forEach(paint);
    status();
  }
  function lay(safe) {
    // the first step and everything touching it is always solid
    const dry = new Set([safe, ...around(safe)]);
    const spots = cells.map((c) => c.i).filter((i) => !dry.has(i));
    for (let n = 0; n < weak; n++) {
      const [i] = spots.splice(Math.floor(Math.random() * spots.length), 1);
      cells[i].weak = true;
      around(i).forEach((k) => cells[k].near++);
    }
    begun = Date.now();
    timer = setInterval(status, 500);
  }
  function step(i) {
    const c = cells[i];
    if (over || c.flag) return;
    if (!begun) lay(i);
    if (c.open) {
      // stepping on a number with all its flags placed opens the rest
      const near = around(i);
      if (c.near && near.filter((k) => cells[k].flag).length === c.near) near.filter((k) => !cells[k].open && !cells[k].flag).forEach((k) => !over && step(k));
      return;
    }
    if (c.weak) return sink(c);
    const queue = [i];
    while (queue.length) {
      const at = cells[queue.pop()];
      if (at.open || at.flag) continue;
      at.open = true;
      paint(at);
      if (!at.near) queue.push(...around(at.i));
    }
    if (cells.every((k) => k.open || k.weak)) across();
  }
  function sink(c) {
    over = Date.now();
    clearInterval(timer);
    c.hit = true;
    cells.filter((k) => k.weak || k.flag).forEach((k) => { k.open = k.weak; paint(k); });
    word.textContent = "Splash. The seal got you out.";
    status();
  }
  function across() {
    over = Date.now();
    clearInterval(timer);
    cells.filter((k) => k.weak).forEach((k) => { k.flag = true; paint(k); });
    const best = store.get("ice-best", {});
    const took = seconds();
    const record = !best[size] || took < best[size];
    if (record) store.set("ice-best", { ...best, [size]: took });
    word.textContent = record ? `Across in ${took}s, your best yet.` : `Across in ${took}s. Your best is ${best[size]}s.`;
    if (!player.playing) bark();
    status();
  }
  function flag(i) {
    const c = cells[i];
    if (over || c.open) return;
    c.flag = !c.flag;
    paint(c);
    status();
  }
  function paint(c) {
    const { el } = c;
    const wrong = over && c.flag && !c.weak;
    el.className = ["tile", c.open && "open", c.hit && "hit", c.weak && c.open && "water", c.flag && "flag", wrong && "wrong"].filter(Boolean).join(" ");
    el.textContent = c.open && !c.weak && c.near ? c.near : "";
    el.dataset.n = c.open && !c.weak ? c.near : "";
    el.ariaLabel = c.flag ? "Flagged" : !c.open ? "Unopened ice" : c.weak ? "Water" : c.near ? `${c.near} weak spots nearby` : "Solid ice";
  }
  function status() {
    left.textContent = weak - cells.filter((c) => c.flag).length;
    time.textContent = `${seconds()}s`;
  }

  const at = (e) => { const el = e.target.closest(".tile"); return el ? [...board.children].indexOf(el) : -1; };
  let held = 0;
  let long = false;
  board.onclick = (e) => { const i = at(e); if (i >= 0 && !long) step(i); long = false; };
  board.oncontextmenu = (e) => { e.preventDefault(); const i = at(e); if (i >= 0 && !long) flag(i); };
  // fingers have no right button: press and hold to flag
  board.onpointerdown = (e) => {
    long = false;
    if (e.pointerType === "mouse") return;
    const i = at(e);
    held = setTimeout(() => { if (i >= 0) { long = true; flag(i); navigator.vibrate?.(12); } }, 380);
  };
  board.onpointerup = board.onpointercancel = board.onpointermove = (e) => { if (e.type !== "pointermove" || Math.hypot(e.movementX, e.movementY) > 6) clearTimeout(held); };
  board.onkeydown = (e) => {
    const i = at(e);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + cols, ArrowUp: i - cols }[e.key];
    if (to !== undefined && cells[to]) { e.preventDefault(); cells[to].el.focus(); }
    if (e.key.toLowerCase() === "f") flag(i);
  };

  fresh();
  const win = openWindow({
    app: "thinice", title: "Thin Ice", w: 400, h: 480, minW: 320, minH: 300,
    content: [
      h("div.strip", pick, h("button.btn", { onclick: fresh }, "New game"), h("span.grow"), h("span.ice-stat", left, " weak"), h("span.ice-stat", time)),
      h("div.ice-box", board),
      h("div.foot", word, h("span.muted.ice-help", "Right-click or hold to flag"))],
  });
  const fit = () => win.resizeTo(Math.max(400, cols * (CELL + 3) + 48), rows * (CELL + 3) + 38 + 48 + 40 + 40);
  fit();
  win.keep = () => ({ size });
  win.on("close", () => clearInterval(timer));
  return win;
};
