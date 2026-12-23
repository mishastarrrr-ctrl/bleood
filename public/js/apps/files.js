import { h, on, menu, ask, toast, isSmall, sizeOf, emit } from "../util.js";
import { openWindow } from "../wm.js";
import { openPath, launch } from "../apps.js";
import { icon, glyph, fileIcon } from "../icons.js";
import { DRAG, takesFiles } from "../dnd.js";
import * as fs from "../fs.js";

const PLACES = ["/", "/Desktop", "/Documents", "/Downloads", "/Music", "/Pictures", fs.TRASH];
const label = (path) => (path === "/" ? "All files" : fs.base(path));

export function download(path) {
  const href = URL.createObjectURL(fs.blobOf(path));
  h("a", { href, download: fs.base(path) }).click();
  setTimeout(() => URL.revokeObjectURL(href), 30000);
}

export default ({ path = "/Desktop" } = {}) => {
  let here = path;
  let nodes = [];
  let anchor = null;
  const picked = new Set();
  const places = h("nav.places");
  const crumbs = h("div.crumbs");
  const grid = h("div.grid", { tabIndex: 0 });
  const info = h("span.muted");
  const find = h("input.field.find", { placeholder: "Search", "aria-label": "Search files", spellcheck: false, oninput: () => draw() });
  const picker = h("input", { type: "file", multiple: true, hidden: true, onchange: () => { bring(picker.files); picker.value = ""; } });
  const up = h("button.tool", { "aria-label": "Up one folder", html: glyph.up, onclick: () => go(fs.parent(here)) });
  const actions = h("span", { style: "display:contents" });

  const attempt = (fn) => { try { return fn(); } catch (err) { toast(err.message); } };
  const bring = (files) => fs.bring(here, files).catch((err) => toast(err.message));

  function go(to) {
    here = to;
    find.value = "";
    picked.clear();
    draw();
    win?.setTitle(label(here));
    emit("session");
  }
  async function rename(node) {
    const name = await ask({ title: `Rename ${node.name}`, value: node.name, ok: "Rename" });
    if (name) attempt(() => fs.move(node.path, fs.join(fs.parent(node.path), name.replaceAll("/", "-"))));
  }
  const chosen = () => nodes.filter((n) => picked.has(n.path));
  const say = (list) => (list.length === 1 ? list[0].name : `${list.length} items`);
  async function remove(list) {
    if (!list.length) return;
    if (fs.inTrash(here)) {
      if (await ask({ title: `Delete ${say(list)} for good?`, note: "This can't be undone.", ok: "Delete", danger: true })) list.forEach((n) => attempt(() => fs.remove(n.path)));
      return;
    }
    const gone = list.map((n) => attempt(() => fs.trash(n.path))).filter(Boolean);
    if (gone.length) toast(`${say(list)} moved to Trash`, { actions: [["Undo", () => gone.forEach(fs.restore)]] });
  }
  const newFolder = () => attempt(() => fs.mkdir(fs.freeName(here, "folder")));
  const newNote = () => launch("notes", { path: fs.freeName(here, "note.txt"), fresh: true });
  const open = (node) => (node.type === "dir" ? go(node.path) : openPath(node.path));

  function draw() {
    if (!fs.isDir(here)) here = "/";
    const bin = fs.inTrash(here);
    places.replaceChildren(...PLACES.filter(fs.exists).map((p) => {
      const button = h("button", { className: p === here ? "on" : "", onclick: () => go(p) }, h("span", { html: icon(p === fs.TRASH ? "trash" : "folder", 20) }), label(p));
      if (p !== "/") takesFiles(button, p, button);
      return button;
    }));
    const parts = here === "/" ? [] : here.slice(1).split("/");
    crumbs.replaceChildren(h("button", { onclick: () => go("/") }, "All files"),
      ...parts.flatMap((part, i) => [h("span", "/"), h("button", { onclick: () => go("/" + parts.slice(0, i + 1).join("/")) }, part)]));
    up.disabled = here === "/";
    actions.replaceChildren(...(bin
      ? [h("button.btn", { disabled: !fs.list(fs.TRASH).length, onclick: async () => { if (await ask({ title: "Empty the Trash?", note: "Everything in it will be gone for good.", ok: "Empty", danger: true })) fs.emptyTrash(); } }, "Empty Trash")]
      : [h("button.btn", { onclick: newFolder }, "New folder"), h("button.btn", { onclick: () => picker.click() }, "Add files")]));

    const q = find.value.trim().toLowerCase();
    nodes = q
      ? fs.allFiles().filter((p) => (here === "/" || p.startsWith(here + "/")) && fs.base(p).toLowerCase().includes(q)).map((p) => ({ path: p, name: fs.base(p), ...fs.info(p) }))
      : fs.list(here).filter((n) => n.path !== fs.TRASH);
    for (const p of picked) if (!nodes.some((n) => n.path === p)) picked.delete(p);
    grid.replaceChildren(...nodes.map(tile));
    if (!nodes.length) grid.append(h("p.empty", q ? "No files match that." : bin ? "The Trash is empty." : "This folder is empty. Drop files here, or make something new."));
    mark();
  }

  function tile(node) {
    const pic = fs.kindOf(node.path) === "image";
    const el = h("button.item", {
      title: node.name,
      draggable: true,
      ondragstart: (e) => {
        if (!picked.has(node.path)) pick(node, e);
        e.dataTransfer.setData(DRAG, JSON.stringify([...picked]));
      },
      onclick: (e) => { pick(node, e); if (isSmall()) open(node); },
      ondblclick: () => open(node),
      oncontextmenu: (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!picked.has(node.path)) pick(node, e);
        const list = chosen();
        const one = list.length === 1;
        menu(e.clientX, e.clientY, fs.inTrash(here)
          ? [
              ...(here === fs.TRASH ? [{ label: "Put back", run: () => list.forEach((n) => fs.restore(n.path)) }] : []),
              { label: "Delete for good", danger: true, run: () => remove(list) },
            ]
          : [
              ...(one ? [{ label: "Open", run: () => open(node) }] : []),
              ...(one && pic ? [{ label: "Edit in Paint", run: () => launch("paint", { path: node.path }) }] : []),
              ...(one && fs.kindOf(node.path) === "page" && fs.isText(node.path) ? [{ label: "Edit the code", run: () => launch("notes", { path: node.path }) }] : []),
              ...(list.every((n) => n.type === "file") ? [{ label: "Save to this device", run: () => list.forEach((n) => download(n.path)) }] : []),
              ...(one ? [{ label: "Rename", run: () => rename(node) }] : []),
              "-",
              { label: "Move to Trash", run: () => remove(list) },
            ]);
      },
    }, pic ? h("img.thumb", { src: fs.urlOf(node.path), alt: "", loading: "lazy", draggable: false }) : h("span", { html: fileIcon(node.path, 52) }), h("span.item-name", node.name));
    if (node.type === "dir") takesFiles(el, node.path, el);
    return el;
  }

  /** Click picks one; Ctrl/Cmd adds; Shift takes everything between. */
  function pick(node, e = {}) {
    const at = nodes.indexOf(node);
    if (e.shiftKey && anchor) {
      const from = Math.max(0, nodes.findIndex((n) => n.path === anchor));
      picked.clear();
      nodes.slice(Math.min(from, at), Math.max(from, at) + 1).forEach((n) => picked.add(n.path));
    } else if (e.metaKey || e.ctrlKey) {
      picked.has(node.path) ? picked.delete(node.path) : picked.add(node.path);
      anchor = node.path;
    } else {
      picked.clear();
      picked.add(node.path);
      anchor = node.path;
    }
    mark();
  }
  function mark() {
    nodes.forEach((n, i) => grid.children[i].classList.toggle("on", picked.has(n.path)));
    const list = chosen();
    const size = (some) => sizeOf(some.reduce((sum, n) => sum + fs.bytesOf(n.path), 0));
    info.textContent = list.length
      ? `${say(list)}, ${size(list)}`
      : `${nodes.length} ${nodes.length === 1 ? "item" : "items"}${nodes.length ? `, ${size(nodes)}` : ""}`;
  }

  grid.onclick = (e) => { if (e.target === grid) { picked.clear(); mark(); } };
  grid.oncontextmenu = (e) => {
    e.preventDefault();
    if (fs.inTrash(here)) return;
    menu(e.clientX, e.clientY, [
      { label: "New note", run: newNote },
      { label: "New folder", run: newFolder },
      { label: "Add files from this device", run: () => picker.click() },
    ]);
  };
  grid.onkeydown = (e) => {
    const list = chosen();
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      nodes.forEach((n) => picked.add(n.path));
      return mark();
    }
    const cols = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(" ").length);
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (step && nodes.length) {
      e.preventDefault();
      const at = list.length ? nodes.indexOf(list.at(-1)) + step : 0;
      const next = Math.max(0, Math.min(nodes.length - 1, at));
      pick(nodes[next]);
      grid.children[next].focus();
    }
    if (!list.length) return;
    if (e.key === "Enter") { e.preventDefault(); open(list[0]); }
    if (e.key === "Delete" || e.key === "Backspace") remove(list);
    if (e.key === "F2") rename(list[0]);
  };
  takesFiles(grid, () => here, grid);

  const win = openWindow({
    app: "files", title: label(here), w: 760, h: 500, minW: 340,
    content: h("div.files", places, h("div.files-main",
      h("div.strip", up, crumbs, find, actions, picker), grid, h("div.foot", info))),
  });
  win.keep = () => ({ path: here });
  win.on("close", on("fs", draw));
  draw();
  return win;
};
