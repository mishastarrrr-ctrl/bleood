// Shortcuts that work everywhere, including while a proxied page has the keyboard.
import { focusedWindow, nextWindow, showDesktop } from "./wm.js";
import { overview } from "./overview.js";

const mac = /Mac|iPhone|iPad/.test(navigator.platform);
export const SHORTCUTS = [
  ["Everywhere", [
    [mac ? "Cmd K" : "Ctrl K", "Search apps, files and the web"],
    ["Alt O", "See every open window"],
    ["Alt `", "Next window"],
    ["Alt D", "Show the desktop"],
    ["Ctrl Alt Arrows", "Snap left or right, fill the screen, or shrink"],
  ]],
  ["In Floe", [
    [mac ? "Cmd L" : "Ctrl L", "Address bar"],
    ["Alt T", "New tab"],
    ["Alt W", "Close tab"],
    ["Alt Shift T", "Reopen closed tab"],
    ["Alt 1 to 9", "Jump to a tab"],
    ["Alt F", "Find in page"],
    ["Alt R", "Reload"],
    ["Alt Left, Alt Right", "Back and forward"],
  ]],
];

/** Returns true when the key was ours. */
export function globalKey(e) {
  const mod = e.metaKey || e.ctrlKey;
  let run = null;
  if (e.altKey && !mod && !e.shiftKey) run = { KeyO: overview, Backquote: nextWindow, KeyD: showDesktop }[e.code];
  if (e.altKey && e.ctrlKey && !e.metaKey && e.code.startsWith("Arrow")) {
    const w = focusedWindow();
    run = w && {
      ArrowLeft: () => w.snapTo(w.snap === "left" ? "" : "left"),
      ArrowRight: () => w.snapTo(w.snap === "right" ? "" : "right"),
      ArrowUp: () => w.snapTo("max"),
      ArrowDown: () => (w.max || w.snap ? w.snapTo("") : w.minimize()),
    }[e.code];
  }
  if (!run) return false;
  e.preventDefault();
  e.stopPropagation();
  run();
  return true;
}
addEventListener("keydown", globalKey, true);
