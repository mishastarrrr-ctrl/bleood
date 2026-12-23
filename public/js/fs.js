// A small virtual filesystem: flat path -> node map, held in memory and written through to IndexedDB.
import { emit } from "./util.js";

const DB = "bleood-fs";
let db = null;
/** @type {Map<string, {type: "dir"|"file", content?: string|Blob, mtime: number, from?: string}>} */
const nodes = new Map();

export const TRASH = "/Trash";
const FOLDERS = ["/Desktop", "/Documents", "/Downloads", "/Music", "/Pictures", TRASH];
const WELCOME = `Welcome to bleood.

This is a whole desktop living inside one browser tab. The seal is in charge.
(You can pet the seal.)

- Floe is the web browser. Pages load inside it, through Scramjet,
  so the address bar of your real browser never changes.
- Click the logo (or press Ctrl/Cmd + K) to search apps, files and the web.
- Drag a window to an edge or a corner to snap it. Alt + O shows every open window.
- Click the time for the calendar, music and quick switches.
- Change the scene, the colour and the weather in Settings.
- Refreshing is safe: your windows and tabs come back.
- Everything you save stays in this browser, on this device. Settings can back it up.
`;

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
  const first = !nodes.size;
  for (const path of FOLDERS) if (!nodes.has(path)) put(path, { type: "dir" });
  if (first) put("/Desktop/read me.txt", { type: "file", content: WELCOME });
}

function put(path, node) {
  const full = { mtime: Date.now(), ...node };
  nodes.set(path, full);
  if (!db) return;
  const tx = db.transaction("files", "readwrite");
  tx.objectStore("files").put(full, path);
  tx.onabort = () => emit("unsaved", { name: base(path), full: tx.error?.name === "QuotaExceededError" });
}
function drop(path) {
  nodes.delete(path);
  db?.transaction("files", "readwrite").objectStore("files").delete(path);
}

export const base = (path) => path.slice(path.lastIndexOf("/") + 1) || "/";
export const parent = (path) => path.slice(0, path.lastIndexOf("/")) || "/";
export const join = (dir, name) => (dir === "/" ? "" : dir) + "/" + name;

/* ---------- what a file is ---------- */
const KINDS = [
  ["image", /\.(png|jpe?g|gif|webp|avif|bmp|ico|svg)$/i],
  ["audio", /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i],
  ["video", /\.(mp4|m4v|webm|mov|ogv|mkv)$/i],
  ["pdf", /\.pdf$/i],
  ["page", /\.html?$/i],
];
export const isImage = (path) => KINDS[0][1].test(path);
/** "dir", "image", "audio", "video", "pdf", "page", "text", or "other" for bytes nothing here can open. */
export function kindOf(path) {
  if (isDir(path)) return "dir";
  const known = KINDS.find(([, test]) => test.test(path))?.[0];
  return known || (isText(path) ? "text" : "other");
}
/** Content is a string for text, a Blob for everything else (older pictures are data: strings). */
export const isText = (path) => {
  const c = read(path);
  return typeof c === "string" && !c.startsWith("data:");
};
export function blobOf(path) {
  const c = read(path);
  if (c instanceof Blob) return c;
  if (!c.startsWith("data:")) return new Blob([c], { type: "text/plain" });
  const [head, body] = c.split(",", 2);
  const bytes = head.endsWith(";base64") ? Uint8Array.from(atob(body), (ch) => ch.charCodeAt(0)) : decodeURIComponent(body);
  return new Blob([bytes], { type: /^data:([^;,]*)/.exec(head)[1] });
}
const urls = new WeakMap();
/** An address the page can show or play this file from. */
export function urlOf(path) {
  const c = read(path);
  if (typeof c === "string" && c.startsWith("data:")) return c;
  if (typeof c === "string") return URL.createObjectURL(blobOf(path));
  if (!urls.has(c)) urls.set(c, URL.createObjectURL(c));
  return urls.get(c);
}
export function bytesOf(path) {
  if (isDir(path)) return [...nodes].reduce((sum, [p, n]) => (n.type === "file" && p.startsWith(path === "/" ? "/" : path + "/") ? sum + bytesOf(p) : sum), 0);
  const c = read(path);
  return c instanceof Blob ? c.size : c.length;
}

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
export const inTrash = (path) => path === TRASH || path.startsWith(TRASH + "/");
export const allFiles = () => [...nodes].filter(([path, n]) => n.type === "file" && !inTrash(path)).map(([path]) => path);
export const entries = () => [...nodes];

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
function checkStays(path) {
  if (path === "/" || FOLDERS.includes(path)) throw new Error(`${path === "/" ? "The root folder" : base(path)} has to stay.`);
}
/** Delete for good. */
export function remove(path) {
  checkStays(path);
  for (const key of [...nodes.keys()]) if (key === path || key.startsWith(path + "/")) drop(key);
  emit("fs");
}
export function move(from, to) {
  if (from === to) return;
  checkStays(from);
  checkName(to);
  if (exists(to)) throw new Error(`${base(to)} already exists.`);
  if (to.startsWith(from + "/")) throw new Error("A folder can't go inside itself.");
  shift(from, to);
  emit("fs");
}
function shift(from, to, extra) {
  for (const [key, { from: _, ...node }] of [...nodes]) {
    if (key !== from && !key.startsWith(from + "/")) continue;
    drop(key);
    put(to + key.slice(from.length), key === from ? { ...node, ...extra } : node);
  }
}

/* ---------- Trash ---------- */
/** Returns where it went, so the caller can offer Undo. */
export function trash(path) {
  if (inTrash(path)) return void remove(path);
  checkStays(path);
  const to = freeName(TRASH, base(path));
  shift(path, to, { from: path });
  emit("fs");
  return to;
}
export function restore(path) {
  const from = nodes.get(path)?.from || join("/Desktop", base(path));
  const to = freeName(isDir(parent(from)) ? parent(from) : "/Desktop", base(from));
  shift(path, to);
  emit("fs");
  return to;
}
export function emptyTrash() {
  for (const { path } of list(TRASH)) for (const key of [...nodes.keys()]) if (key === path || key.startsWith(path + "/")) drop(key);
  emit("fs");
}

/** Bring files in from the device (or a download). Text stays editable, the rest is kept as bytes. */
export async function bring(dir, files) {
  const made = [];
  for (const file of files) {
    const name = (file.name || "file").replaceAll("/", "-");
    const media = KINDS.slice(0, 4).some(([, test]) => test.test(name));
    const text = !media && file.size < 2e6 && !(await file.slice(0, 8192).text()).includes("\0");
    const path = freeName(dir, name);
    // copy the bytes: a File is only a pointer to something on disk that may change or vanish
    write(path, text ? await file.text() : new Blob([await file.arrayBuffer()], { type: file.type }));
    made.push(path);
  }
  return made;
}
/** Swap in a whole new set of files (used when restoring a backup). */
export async function replaceAll(list) {
  const tx = db.transaction("files", "readwrite");
  const files = tx.objectStore("files");
  files.clear();
  for (const [path, node] of list) files.put(node, path);
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error || new Error("The files couldn't be written."));
  });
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
