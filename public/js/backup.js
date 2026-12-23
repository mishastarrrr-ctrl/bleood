// One file holding everything bleood knows, so it can move to another link, browser or computer.
// Layout: "bleood1\n", header length (uint32), JSON header, then the bytes of each non-text file in order.
import { store } from "./util.js";
import * as fs from "./fs.js";

const MAGIC = "bleood1\n";

export function makeBackup() {
  const bytes = [];
  const files = fs.entries().map(([path, { content, ...node }]) => {
    if (!(content instanceof Blob)) return { path, ...node, text: content };
    bytes.push(content);
    return { path, ...node, size: content.size, mime: content.type };
  });
  const saved = Object.fromEntries(Object.keys(localStorage).filter(store.owns).map((k) => [k, localStorage.getItem(k)]));
  const head = new TextEncoder().encode(JSON.stringify({ made: Date.now(), saved, files }));
  return new Blob([MAGIC, new Uint32Array([head.length]), head, ...bytes], { type: "application/octet-stream" });
}

/** Read and check a backup without changing anything. */
export async function openBackup(blob) {
  const start = MAGIC.length + 4;
  if ((await blob.slice(0, MAGIC.length).text()) !== MAGIC) throw new Error("That isn't a bleood backup.");
  const length = new DataView(await blob.slice(MAGIC.length, start).arrayBuffer()).getUint32(0, true);
  let head;
  try { head = JSON.parse(await blob.slice(start, start + length).text()); } catch { throw new Error("That backup is damaged."); }
  let at = start + length;
  const files = [];
  for (const { path, text, size, mime, ...node } of head.files) {
    if (size === undefined) { files.push([path, text === undefined ? node : { ...node, content: text }]); continue; }
    if (at + size > blob.size) throw new Error("That backup is cut short.");
    files.push([path, { ...node, content: new Blob([await blob.slice(at, at + size).arrayBuffer()], { type: mime }) }]);
    at += size;
  }
  return { made: new Date(head.made), saved: head.saved, files };
}

export async function useBackup({ saved, files }) {
  await fs.replaceAll(files);
  for (const key of Object.keys(localStorage)) if (store.owns(key)) localStorage.removeItem(key);
  for (const [key, value] of Object.entries(saved)) if (store.owns(key)) localStorage.setItem(key, value);
}
