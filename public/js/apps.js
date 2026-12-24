// Registry: what exists, how it is named, and how to start it. App code loads on first use.
import { windows, focusedWindow } from "./wm.js";
import { toast } from "./util.js";
import * as fs from "./fs.js";

export const APPS = [
  { id: "browser", name: "Floe", about: "Web browser", many: true },
  { id: "files", name: "Files", about: "Your folders", many: true },
  { id: "notes", name: "Notes", about: "Text editor", many: true },
  { id: "terminal", name: "Terminal", about: "Command line", many: true },
  { id: "music", name: "Music", about: "Your songs, and sounds to think to" },
  { id: "paint", name: "Paint", about: "Draw something" },
  { id: "calc", name: "Calculator", about: "Sums" },
  { id: "games", name: "Games", about: "Something to do on the ice" },
  { id: "fish", name: "Fish Run", about: "Feed the seal" },
  { id: "thinice", name: "Thin Ice", about: "Minesweeper on a frozen sea" },
  { id: "settings", name: "Settings", about: "Look, browser, storage" },
  { id: "viewer", name: "Viewer", about: "Pictures, video, documents", many: true, hidden: true },
  { id: "game", name: "Games", about: "One game, in its own window", many: true, hidden: true, dock: "games" },
];
export const appById = (id) => APPS.find((a) => a.id === id);

/** The dock icon an app's windows belong to. */
export const dockApp = (id) => appById(id)?.dock ?? id;

/** Start an app, or bring its window forward if it only allows one. */
export async function launch(id, args = {}) {
  const app = appById(id);
  const open = windows().find((w) => w.app === id);
  if (open && !app.many) {
    open.focus();
    open.again?.(args);
    return open;
  }
  try {
    const mod = await import(`./apps/${id}.js`);
    return mod.default(args);
  } catch (err) {
    console.error(err);
    toast(`${app.name} couldn't open. ${err.message}`);
  }
}

/** Dock click: start, bring forward, or tuck away. */
export function toggle(id) {
  const mine = windows().filter((w) => w.app === id);
  if (!mine.length) return launch(id);
  const current = focusedWindow();
  if (current?.app !== id) return mine.sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0].focus();
  if (mine.length > 1) return mine.sort((a, b) => a.el.style.zIndex - b.el.style.zIndex)[0].focus();
  current.minimize();
}

export async function openUrl(url) {
  const existing = windows().filter((w) => w.browser).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0];
  if (!existing) return launch("browser", { url });
  existing.focus();
  existing.browser.newTab(url);
}

export function openPath(path) {
  switch (fs.kindOf(path)) {
    case "dir": return launch("files", { path });
    case "audio": return launch("music", { play: path });
    case "image": case "video": case "pdf": case "page": return launch("viewer", { path });
    case "text": return launch("notes", { path });
    default: toast(`Nothing here opens ${fs.base(path)}. You can save it to your device from Files.`);
  }
}
