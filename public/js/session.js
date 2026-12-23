// Remembers what was open, so refreshing (or closing the real tab) loses nothing.
import { store, settings, on } from "./util.js";
import { windows, focusedWindow } from "./wm.js";
import { appById, launch } from "./apps.js";

let live = false; // nothing is saved until the last session has been put back
let timer = 0;

function save() {
  clearTimeout(timer);
  timer = 0;
  if (!live) return;
  store.set("session", [...windows()]
    .sort((a, b) => a.el.style.zIndex - b.el.style.zIndex)
    .map((w) => ({ app: w.app, args: w.keep?.() ?? {}, place: w.place, front: w === focusedWindow() })));
}
/** Something worth remembering changed. */
export const touch = () => (timer ||= setTimeout(save, 600));
/** Stop saving, because everything stored is about to be replaced. */
export const freeze = () => (live = false);

export async function reopen() {
  const last = settings.get("reopen") ? store.get("session", []) : [];
  for (const { app, args, place, front } of last) {
    if (!appById(app)) continue;
    try {
      const win = await launch(app, args);
      if (!win) continue;
      win.place = place;
      if (front && !place.minimized) win.focus();
    } catch (err) {
      console.warn("bleood: couldn't reopen", app, err);
    }
  }
  live = true;
}
on("windows", touch);
on("session", touch);
addEventListener("pagehide", save);
document.addEventListener("visibilitychange", () => document.hidden && save());
