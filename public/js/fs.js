// A small virtual filesystem: flat path -> node map, held in memory and written through to IndexedDB.
import { emit } from "./util.js";

const DB = "bleood-fs";
let db = null;
/** @type {Map<string, {type: "dir"|"file", content?: string, mtime: number}>} */
const nodes = new Map();

const SEED = {
  "/Desktop": null,
  "/Documents": null,
  "/Pictures": null,
  "/Desktop/read me.txt": `Welcome to bleood.

This is a whole desktop living inside one browser tab. The seal is in charge.

- Floe is the web browser. Pages load inside it, through Scramjet,
  so the address bar of your real browser never changes.
- Click the logo (or press Ctrl/Cmd + K) to search apps, files and the web.
- Drag a window to the left or right edge to snap it. Drag it to the top to fill the screen.
- Everything you save stays in this browser, on this device.
`,
};

export async function mountFS() {
  try {
    db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore("files");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise((resolve, reject) => {
      const cursor = db.transaction("files").objectStore("files").openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) return resolve();
        nodes.set(c.key, c.value);
        c.continue();
      };
      cursor.onerror = () => reject(cursor.error);
    });
  } catch (err) {
    console.warn("bleood: files will not persist this session", err);
  }
  if (!nodes.size) {
    for (const [path, content] of Object.entries(SEED)) {
      put(path, content === null ? { type: "dir" } : { type: "file", content });
    }
  }
}

function put(path, node) {
  const full = { ...node, mtime: Date.now() };
  nodes.set(path, full);
  db?.transaction("files", "readwrite").objectStore("files").put(full, path);
}
function drop(path) {
  nodes.delete(path);
  db?.transaction("files", "readwrite").objectStore("files").delete(path);
}

export const base = (path) => path.slice(path.lastIndexOf("/") + 1) || "/";
export const parent = (path) => path.slice(0, path.lastIndexOf("/")) || "/";
export const join = (dir, name) => (dir === "/" ? "" : dir) + "/" + name;
export const isImage = (path) => /\.(png|jpe?g|gif|webp)$/i.test(path);

/** Resolve "../x", "~", "./y" against a working directory. */
export function resolve(cwd, input = "") {
  const from = input.startsWith("/") || input.startsWith("~") ? [] : cwd.split("/");
  const out = [];
  for (const part of [...from, ...input.replace(/^~/, "").split("/")]) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return "/" + out.join("/");
}

export const isDir = (path) => path === "/" || nodes.get(path)?.type === "dir";
export const exists = (path) => path === "/" || nodes.has(path);
export const read = (path) => nodes.get(path)?.content ?? "";
export const info = (path) => nodes.get(path);

export function list(dir) {
  return [...nodes]
    .filter(([path]) => parent(path) === dir)
    .map(([path, node]) => ({ path, name: base(path), ...node }))
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.type === "dir" ? -1 : 1));
}
export const allFiles = () => [...nodes].filter(([, n]) => n.type === "file").map(([path]) => path);

function checkName(path) {
  if (!base(path).trim() || base(path) === "/") throw new Error("That needs a name.");
  if (!isDir(parent(path))) throw new Error(`There is no folder at ${parent(path)}.`);
}
export function write(path, content) {
  checkName(path);
  if (isDir(path)) throw new Error(`${base(path)} is a folder.`);
  put(path, { type: "file", content });
  emit("fs");
}
export function mkdir(path) {
  checkName(path);
  if (exists(path)) throw new Error(`${base(path)} already exists.`);
  put(path, { type: "dir" });
  emit("fs");
}
export function remove(path) {
  if (path === "/") throw new Error("The root folder has to stay.");
  for (const key of [...nodes.keys()]) if (key === path || key.startsWith(path + "/")) drop(key);
  emit("fs");
}
export function move(from, to) {
  if (from === to) return;
  checkName(to);
  if (exists(to)) throw new Error(`${base(to)} already exists.`);
  if (to.startsWith(from + "/")) throw new Error("A folder can't go inside itself.");
  for (const [key, node] of [...nodes]) {
    if (key !== from && !key.startsWith(from + "/")) continue;
    drop(key);
    put(to + key.slice(from.length), node);
  }
  emit("fs");
}
/** "note.txt" -> "note 2.txt" when taken. */
export function freeName(dir, name) {
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  let path = join(dir, name);
  for (let n = 2; exists(path); n++) path = join(dir, `${stem} ${n}${ext}`);
  return path;
}
export function wipeFS() {
  db?.close();
  indexedDB.deleteDatabase(DB);
}
