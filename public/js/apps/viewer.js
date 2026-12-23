// Shows a picture, video, PDF or web page from Files, and steps through its folder.
import { h, on, emit, toast } from "../util.js";
import { openWindow } from "../wm.js";
import { launch } from "../apps.js";
import { usePicture } from "../look.js";
import { download } from "./files.js";
import { glyph } from "../icons.js";
import * as fs from "../fs.js";

const SHOWN = ["image", "video", "pdf", "page"];

export default ({ path } = {}) => {
  if (!path || !fs.exists(path)) return toast("That file isn't there any more."), undefined;
  let zoom = 0; // 0 means fit the window
  const view = h("div.view");
  const bar = h("div.strip");
  const beside = () => fs.list(fs.parent(path)).filter((n) => SHOWN.slice(0, 2).includes(fs.kindOf(n.path))).map((n) => n.path);
  const step = (by) => {
    const all = beside();
    const at = all.indexOf(path);
    if (at >= 0 && all.length > 1) show(all[(at + by + all.length) % all.length]);
  };

  function show(next) {
    path = next;
    zoom = 0;
    const kind = fs.kindOf(path);
    const url = kind === "page" ? "" : fs.urlOf(path);
    const pic = kind === "image" && h("img", { src: url, alt: fs.base(path), draggable: false, onerror: () => toast("That picture is damaged.") });
    // a page someone saved gets no access to bleood: scripts run, but in a world of their own
    view.replaceChildren(
      pic || (kind === "video" ? h("video", { src: url, controls: true, autoplay: true, onerror: () => toast("This browser can't play that video.") })
        : kind === "pdf" ? h("iframe", { src: url, title: fs.base(path) })
        : ""));
    if (kind === "page") {
      const mine = path;
      fs.blobOf(path).text().then((srcdoc) => path === mine && view.replaceChildren(h("iframe", { sandbox: "allow-scripts allow-forms allow-modals", title: fs.base(path), srcdoc })));
    }
    view.className = `view of-${kind}`;

    const many = beside().length > 1 && SHOWN.slice(0, 2).includes(kind);
    const size = (by) => {
      const now = zoom || pic.clientWidth / pic.naturalWidth;
      zoom = Math.max(0.05, Math.min(8, now * by));
      pic.style.width = `${pic.naturalWidth * zoom}px`;
      view.classList.add("zoomed");
    };
    bar.replaceChildren(...[
      many && h("button.tool", { "aria-label": "Previous", html: glyph.back, onclick: () => step(-1) }),
      many && h("button.tool", { "aria-label": "Next", html: glyph.forward, onclick: () => step(1) }),
      pic && h("button.tool", { "aria-label": "Zoom out", onclick: () => size(1 / 1.3) }, "−"),
      pic && h("button.tool", { "aria-label": "Zoom in", onclick: () => size(1.3) }, "+"),
      pic && h("button.btn", { onclick: () => { zoom = 0; pic.style.width = ""; view.classList.remove("zoomed"); } }, "Fit"),
      h("span.grow"),
      pic && h("button.btn", { onclick: () => { usePicture(path); toast("That's your background now"); } }, "Use as background"),
      pic && h("button.btn", { onclick: () => launch("paint", { path }) }, "Edit"),
      kind === "page" && fs.isText(path) && h("button.btn", { onclick: () => launch("notes", { path }) }, "Edit"),
      kind === "page" && h("button.btn", { onclick: () => show(path) }, "Reload"),
      h("button.btn", { onclick: () => download(path) }, "Save to device"),
    ].filter(Boolean));
    if (pic) pic.onwheel = (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); size(e.deltaY < 0 ? 1.1 : 1 / 1.1); } };
    win?.setTitle(fs.base(path));
    emit("session");
  }

  let win = null;
  win = openWindow({ app: "viewer", title: fs.base(path), w: 820, h: 600, minW: 320, minH: 240, content: [bar, view] });
  show(path);
  win.keep = () => ({ path });
  win.el.addEventListener("keydown", (e) => {
    if (e.target.localName === "video") return;
    if (e.key === "ArrowLeft") step(-1);
    if (e.key === "ArrowRight") step(1);
  });
  win.on("close", on("fs", () => !fs.exists(path) && win.close()));
  return win;
};
