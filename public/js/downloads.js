// Files that sites send as downloads land in the Downloads folder.
import { toast, sizeOf } from "./util.js";
import { openPath } from "./apps.js";
import { download as saveToDevice } from "./apps/files.js";
import { fetchRaw } from "./proxy.js";
import * as fs from "./fs.js";

const SHOWN = /^(text\/|image\/|audio\/|video\/|multipart\/|application\/(xhtml\+xml|xml|json|pdf|javascript|ld\+json|manifest\+json))/i;
const ENDINGS = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "image/avif": ".avif", "image/svg+xml": ".svg", "application/zip": ".zip", "application/pdf": ".pdf", "audio/mpeg": ".mp3", "video/mp4": ".mp4" };

/** Would a browser save this rather than show it? */
export function isDownload(head) {
  const type = head("content-type");
  return /^\s*attachment/i.test(head("content-disposition")) || (!!type && !SHOWN.test(type));
}
export function nameFor(url, head, hint) {
  const how = head("content-disposition");
  const fancy = /filename\*\s*=\s*[\w-]+''([^;]+)/i.exec(how)?.[1];
  const plain = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(how);
  let name = hint || plain?.[1] || plain?.[2]?.trim() || "";
  try {
    if (!hint && fancy) name = decodeURIComponent(fancy.trim());
    name ||= decodeURIComponent(new URL(url).pathname.split("/").pop());
  } catch { /* odd encoding: use what we have */ }
  name = (name || "download").replace(/[/\\]/g, "-").slice(0, 120);
  if (!/\.\w{1,5}$/.test(name)) name += ENDINGS[head("content-type").split(";")[0].trim()] || "";
  return name;
}

export async function keep(name, body, type, total = 0) {
  const note = toast(`Downloading ${name}`, { stay: true });
  try {
    const parts = [];
    let got = 0;
    let shown = 0;
    const reader = new Response(body).body.getReader();
    for (let step; !(step = await reader.read()).done; ) {
      parts.push(step.value);
      got += step.value.length;
      if (performance.now() - shown < 250) continue;
      shown = performance.now();
      note.say(`Downloading ${name}, ${sizeOf(got)}${total > got ? ` of ${sizeOf(total)}` : ""}`);
    }
    const [path] = await fs.bring("/Downloads", [new File(parts, name, { type })]);
    note.done(`${fs.base(path)} is in Downloads`, [["Open", () => openPath(path)], ["Save to device", () => saveToDevice(path)]]);
  } catch (err) {
    note.done(`${name} didn't download. ${err?.message || err}`);
  }
}
/** Save something by address, like a picture on a page. */
export async function grab(url, folder = "/Pictures") {
  try {
    const { status, type, blob } = await fetchRaw(url);
    if (status !== 200) throw new Error(`The site answered ${status}.`);
    const name = nameFor(url, (k) => (k === "content-type" ? type : ""));
    const [path] = await fs.bring(folder, [new File([blob], name, { type: type.split(";")[0] })]);
    toast(`${fs.base(path)} is in ${fs.base(folder)}`, { actions: [["Open", () => openPath(path)]] });
  } catch (err) { toast(`Couldn't save that. ${err.message}`); }
}
