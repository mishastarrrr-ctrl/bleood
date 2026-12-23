// Every open window at once, live, laid out in a grid. Pick one to go to it.
import { h, toast, isSmall } from "./util.js";
import { windows } from "./wm.js";
import { glyph, icon } from "./icons.js";

const layer = document.getElementById("windows");
let sheet = null;

function close(pick) {
  if (!sheet) return;
  sheet.remove();
  sheet = null;
  layer.classList.remove("overview");
  for (const w of windows()) {
    w.el.style.transform = "";
    if (w.minimized && w !== pick) w.el.hidden = true;
  }
  if (pick) {
    if (pick.minimized) { pick.minimized = false; pick.el.hidden = false; }
    pick.focus();
  }
}

function lay() {
  const all = windows();
  const room = layer.getBoundingClientRect();
  const label = 40;
  // the column count that lets the windows be biggest
  let best = { scale: 0, cols: 1 };
  for (let cols = 1; cols <= all.length; cols++) {
    const cellW = room.width / cols - 28;
    const cellH = room.height / Math.ceil(all.length / cols) - 28 - label;
    const scale = Math.min(...all.map((w) => Math.min(cellW / w.el.offsetWidth, cellH / w.el.offsetHeight, 0.8)));
    if (scale > best.scale) best = { scale, cols };
  }
  const rows = Math.ceil(all.length / best.cols);
  sheet.replaceChildren(...all.map((w, i) => {
    const row = Math.floor(i / best.cols);
    const inRow = row === rows - 1 ? all.length - row * best.cols : best.cols;
    const cx = (room.width / inRow) * ((i % best.cols) + 0.5);
    const cy = (room.height / rows) * (row + 0.5) + label / 2;
    const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = w.el;
    w.el.style.transform = `translate(${cx - x - width / 2}px, ${cy - y - height / 2}px) scale(${best.scale})`;
    const box = { w: width * best.scale, h: height * best.scale };
    return h("div.peek", { style: `left:${room.left + cx - box.w / 2}px;top:${room.top + cy - box.h / 2 - label}px;width:${box.w}px;height:${box.h + label}px` },
      h("button.peek-go", { onclick: () => close(w), "aria-label": `Go to ${w.title || w.app}` },
        h("span.peek-name", h("span", { html: icon(w.app, 24) }), h("b", w.title || w.app))),
      h("button.win-btn.x", { "aria-label": `Close ${w.title || w.app}`, html: glyph.close, onclick: () => {
        w.close();
        if (windows().length) lay();
        else close();
      } }));
  }));
}

export function overview() {
  if (sheet) return close();
  if (!windows().length) return void toast("No windows are open.");
  for (const w of windows()) w.el.hidden = false;
  layer.classList.add("overview");
  sheet = h("div.peeks", {
    role: "dialog", "aria-label": "Open windows",
    onclick: (e) => e.target === sheet && close(),
    onkeydown: (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      const all = [...sheet.querySelectorAll(".peek-go")];
      if (e.key === "Escape") close();
      else if (step) all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus();
    },
  });
  document.getElementById("overlay").append(sheet);
  lay();
  sheet.querySelector(".peek-go")?.focus({ focusVisible: !isSmall() });
}
addEventListener("resize", () => sheet && lay());
