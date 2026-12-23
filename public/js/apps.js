// Registry: what exists, how it is named, and how to start it. App code loads on first use.
import { windows, focusedWindow } from "./wm.js";
import { toast } from "./util.js";
import * as fs from "./fs.js";

export const APPS = [
  { id: "browser", name: "Floe", about: "Web browser", many: true },
  { id: "files", name: "Files", about: "Your folders", many: true },
  { id: "notes", name: "Notes", about: "Text editor", many: true },
  { id: "terminal", name: "Terminal", about: "Command line", many: true },
  { id: "paint", name: "Paint", about: "Draw something" },
  { id: "calc", name: "Calculator", about: "Sums" },
  { id: "fish", name: "Fish Run", about: "Feed the seal" },
  { id: "settings", name: "Settings", about: "Look, browser, storage" },
];
export const appById = (id) => APPS.find((a) => a.id === id);

/** Start an app, or bring its window forward if it only allows one. */
export async function launch(id, args = {}) {
  const app = appById(id);
  const open = windows().find((w) => w.app === id);
  if (open && !app.many) return open.focus();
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
  if (fs.isDir(path)) return launch("files", { path });
  if (fs.isImage(path)) return launch("paint", { path });
  return launch("notes", { path });
}
