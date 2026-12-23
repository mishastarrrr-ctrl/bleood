import { h, ask, toast, emit } from "../util.js";
import { openWindow } from "../wm.js";
import { download } from "./files.js";
import * as fs from "../fs.js";

const YARN = ["#1c2229", "#c4160e", "#d3ae6b", "#8d6f7c", "#7ba39b", "#5b93a8", "#2fc9c8", "#ffffff"];

export default ({ path } = {}) => {
  let file = path || null;
  let colour = YARN[0];
  let size = 6;
  const undo = [];
  const canvas = h("canvas", { width: 960, height: 600, "aria-label": "Drawing" });
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const blank = () => { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); };
  blank();
  if (path) {
    const pic = new Image();
    pic.onload = () => {
      const fit = Math.min(1, 1600 / Math.max(pic.width, pic.height));
      canvas.width = Math.round(pic.width * fit);
      canvas.height = Math.round(pic.height * fit);
      blank();
      ctx.drawImage(pic, 0, 0, canvas.width, canvas.height);
    };
    pic.onerror = () => toast("That picture is damaged.");
    pic.src = fs.urlOf(path);
  }

  const keep = () => {
    undo.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (undo.length > 15) undo.shift();
    undoBtn.disabled = false;
  };
  const spot = (e) => {
    const box = canvas.getBoundingClientRect();
    const k = canvas.width / box.width;
    return [(e.clientX - box.left) * k, (e.clientY - box.top) * k];
  };
  canvas.onpointerdown = (e) => {
    if (e.button) return;
    keep();
    canvas.setPointerCapture(e.pointerId);
    let last = spot(e);
    const dab = (to) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = size;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(...last);
      ctx.lineTo(...to);
      ctx.stroke();
      last = to;
    };
    dab(last);
    canvas.onpointermove = (ev) => (ev.getCoalescedEvents?.() ?? [ev]).concat(ev).forEach((p) => dab(spot(p)));
    canvas.onpointerup = canvas.onpointercancel = () => (canvas.onpointermove = null);
  };

  const swatches = YARN.map((c) => h("button.swatch", { style: `background:${c}`, "aria-label": `Colour ${c}`, onclick: () => choose(c) }));
  const custom = h("input", { type: "color", value: "#c4160e", "aria-label": "Any colour", oninput: () => choose(custom.value) });
  function choose(c) {
    colour = c;
    swatches.forEach((s, i) => s.classList.toggle("on", YARN[i] === c));
  }
  choose(colour);
  const undoBtn = h("button.btn", { disabled: true, onclick: () => { ctx.putImageData(undo.pop(), 0, 0); undoBtn.disabled = !undo.length; } }, "Undo");

  function save() {
    file ||= fs.freeName("/Pictures", "drawing.png");
    if (!/\.png$/i.test(file)) file = fs.freeName(fs.parent(file), fs.base(file).replace(/\.\w+$/, "") + ".png");
    try {
      fs.write(file, canvas.toDataURL("image/png"));
      win.setTitle(fs.base(file));
      emit("session");
      toast(`Saved to ${file.slice(1)}`);
    } catch (err) { toast(err.message); }
  }
  const win = openWindow({
    app: "paint", title: file ? fs.base(file) : "Paint", w: 800, h: 580, minW: 340, minH: 300,
    content: [
      h("div.strip.paints", swatches, custom,
        h("input", { type: "range", min: 1, max: 60, value: size, "aria-label": "Brush size", oninput: (e) => (size = +e.target.value) }),
        h("span.grow"), undoBtn,
        h("button.btn", { onclick: async () => { if (await ask({ title: "Clear the drawing?", note: "You can still undo it.", ok: "Clear" })) { keep(); blank(); } } }, "Clear"),
        h("button.btn", { onclick: () => { save(); download(file); } }, "Download"),
        h("button.btn.main", { onclick: save }, "Save")),
      h("div.easel", canvas)],
  });
  win.keep = () => ({ path: file && fs.exists(file) ? file : undefined });
  win.el.addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key === "z" && undo.length) { e.preventDefault(); undoBtn.click(); }
    if (e.key === "s") { e.preventDefault(); save(); }
  });
  return win;
};
