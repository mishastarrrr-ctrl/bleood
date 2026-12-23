import { h, on, menu, ask, toast, isSmall } from "../util.js";
import { openWindow } from "../wm.js";
import { openPath, launch } from "../apps.js";
import { icon, glyph } from "../icons.js";
import * as fs from "../fs.js";

const PLACES = ["/", "/Desktop", "/Documents", "/Pictures"];
const label = (path) => (path === "/" ? "All files" : fs.base(path));

export function download(path) {
  const content = fs.read(path);
  const href = content.startsWith("data:") ? content : URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  h("a", { href, download: fs.base(path) }).click();
  if (!content.startsWith("data:")) setTimeout(() => URL.revokeObjectURL(href), 5000);
}

export default ({ path = "/Desktop" } = {}) => {
  let here = path;
  let picked = null;
  const places = h("nav.places");
  const crumbs = h("div.crumbs");
  const grid = h("div.grid", { tabIndex: 0 });
  const picker = h("input", { type: "file", multiple: true, hidden: true, onchange: () => { bring(picker.files); picker.value = ""; } });
  const up = h("button.tool", { "aria-label": "Up one folder", html: glyph.up, onclick: () => go(fs.parent(here)) });

  const attempt = (fn) => { try { fn(); } catch (err) { toast(err.message); } };

  function go(to) {
    here = to;
    picked = null;
    draw();
  }
  async function bring(files) {
    for (const file of files) {
      if (file.size > 8e6) { toast(`${file.name} is over the 8 MB limit.`); continue; }
      const isPic = file.type.startsWith("image/");
      if (!isPic && (await file.slice(0, 4096).text()).includes("\0")) { toast(`${file.name} isn't text or an image, so bleood can't store it.`); continue; }
      const content = isPic
        ? await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(file); })
        : await file.text();
      attempt(() => fs.write(fs.freeName(here, file.name.replaceAll("/", "-")), content));
    }
  }
  async function rename(node) {
    const name = await ask({ title: `Rename ${node.name}`, value: node.name, ok: "Rename" });
    if (name) attempt(() => fs.move(node.path, fs.join(fs.parent(node.path), name.replaceAll("/", "-"))));
  }
  async function remove(node) {
    const note = node.type === "dir" ? "Everything inside goes too. This can't be undone." : "This can't be undone.";
    if (await ask({ title: `Delete ${node.name}?`, note, ok: "Delete", danger: true })) fs.remove(node.path);
  }
  const newFolder = () => attempt(() => fs.mkdir(fs.freeName(here, "folder")));
  const newNote = () => launch("notes", { path: fs.freeName(here, "note.txt"), fresh: true });
  const open = (node) => (node.type === "dir" ? go(node.path) : openPath(node.path));

  function draw() {
    if (!fs.isDir(here)) here = "/";
    places.replaceChildren(...PLACES.filter(fs.exists).map((p) =>
      h("button", { className: p === here ? "on" : "", onclick: () => go(p) }, h("span", { html: icon("folder", 20) }), label(p))));
    const parts = here === "/" ? [] : here.slice(1).split("/");
    crumbs.replaceChildren(h("button", { onclick: () => go("/") }, "All files"),
      ...parts.flatMap((part, i) => [h("span", "/"), h("button", { onclick: () => go("/" + parts.slice(0, i + 1).join("/")) }, part)]));
    up.disabled = here === "/";
    const nodes = fs.list(here);
    grid.replaceChildren(...nodes.map((node) => {
      const pic = node.type === "file" && fs.isImage(node.name) && node.content.startsWith("data:image/");
      const art = pic ? h("img.thumb", { src: node.content, alt: "" }) : h("span", { html: icon(node.type === "dir" ? "folder" : "file", 52) });
      return h("button.item", {
        title: node.name,
        onclick: (e) => { pick(node, e.currentTarget); if (isSmall()) open(node); },
        onfocus: (e) => pick(node, e.currentTarget),
        ondblclick: () => open(node),
        oncontextmenu: (e) => {
          e.preventDefault();
          e.stopPropagation();
          pick(node, e.currentTarget);
          menu(e.clientX, e.clientY, [
            { label: "Open", run: () => open(node) },
            ...(node.type === "file" ? [{ label: "Download", run: () => download(node.path) }] : []),
            { label: "Rename", run: () => rename(node) },
            "-",
            { label: "Delete", danger: true, run: () => remove(node) },
          ]);
        },
      }, art, h("span.item-name", node.name));
    }));
    if (!nodes.length) grid.append(h("p.empty", "This folder is empty. Drop files here, or make something new."));
  }
  function pick(node, el) {
    picked = node;
    grid.querySelectorAll(".on").forEach((n) => n.classList.remove("on"));
    el.classList.add("on");
  }

  grid.oncontextmenu = (e) => {
    e.preventDefault();
    menu(e.clientX, e.clientY, [
      { label: "New note", run: newNote },
      { label: "New folder", run: newFolder },
      { label: "Add files from this device", run: () => picker.click() },
    ]);
  };
  grid.onkeydown = (e) => {
    if (!picked) return;
    if (e.key === "Enter") { e.preventDefault(); open(picked); }
    if (e.key === "Delete" || e.key === "Backspace") remove(picked);
    if (e.key === "F2") rename(picked);
  };
  grid.ondragover = (e) => { e.preventDefault(); grid.classList.add("drop"); };
  grid.ondragleave = () => grid.classList.remove("drop");
  grid.ondrop = (e) => { e.preventDefault(); grid.classList.remove("drop"); bring(e.dataTransfer.files); };

  const win = openWindow({
    app: "files", title: "Files", w: 700, h: 460, minW: 340,
    content: h("div.files", places, h("div.files-main",
      h("div.strip", up, crumbs, h("button.btn", { onclick: newFolder }, "New folder"), h("button.btn", { onclick: () => picker.click() }, "Add files"), picker), grid)),
  });
  win.on("close", on("fs", draw));
  draw();
  return win;
};
