import { h, on, settings, menu, toast, ask, isSmall, bus, calm } from "./util.js";
import { icon, glyph, fileIcon } from "./icons.js";
import { APPS, appById, dockApp, launch, toggle, openPath, openUrl } from "./apps.js";
import { windows, focusedWindow, blurWindows } from "./wm.js";
import { connect, net } from "./proxy.js";
import { applyLook } from "./look.js";
import { startWeather } from "./weather.js";
import { player, bark } from "./player.js";
import { overview } from "./overview.js";
import { reopen } from "./session.js";
import { DRAG, takesFiles } from "./dnd.js";
import { closePanel } from "./panel.js";
import { games, loadGames, playGame, coverOf } from "./games.js";
import "./keys.js";
import "./install.js";
import { toUrl } from "./web.js";
import * as fs from "./fs.js";

const $ = (id) => document.getElementById(id);

$("mode").onclick = () =>
  settings.set("theme", document.documentElement.dataset.theme === "night" ? "day" : "night");

/* ---------- clock: the numerals melt from midnight to midnight ---------- */
function tick() {
  const now = new Date();
  // same 12- or 24-hour habit as the person's locale
  const twelve = new Intl.DateTimeFormat([], { hour: "numeric" }).resolvedOptions().hour12;
  const hh = twelve ? String(now.getHours() % 12 || 12) : String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const day = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  const melt = 1979 + Math.round((71 * (now.getHours() * 60 + now.getMinutes())) / 1439);
  $("clock").replaceChildren(h("span", day), h("b", { style: `font-variation-settings:"YEAR" ${melt}` }, h("i", hh), h("i", mm)));
  $("bar-time").textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  $("bar-time").title = day;
  if (settings.get("theme") === "auto") applyLook();
  setTimeout(tick, 60050 - (Date.now() % 60000));
}

/* ---------- dock ---------- */
function buildDock() {
  $("dock").append(...APPS.filter((app) => !app.hidden).map((app) =>
    h("button", {
      "data-app": app.id,
      "aria-label": app.name,
      html: icon(app.id),
      onclick: () => toggle(app.id),
      oncontextmenu: (e) => {
        e.preventDefault();
        const open = windows().filter((w) => dockApp(w.app) === app.id);
        menu(e.clientX, e.clientY, [
          ...(app.many || !open.some((w) => w.app === app.id) ? [{ label: `New ${app.name} window`, run: () => launch(app.id) }] : []),
          ...open.map((w) => ({ label: `Show ${w.title || app.name}`, run: () => w.focus() })),
          ...(open.length ? ["-", { label: open.length > 1 ? "Close all" : "Close", danger: true, run: () => open.forEach((w) => w.close()) }] : []),
        ]);
      },
    }, h("span.tip", app.name), h("span.strand"))));
}
bus.addEventListener("windows", () => {
  const current = focusedWindow();
  for (const button of $("dock").children) {
    const mine = windows().filter((w) => dockApp(w.app) === button.dataset.app);
    button.classList.toggle("open", mine.length > 0);
    button.classList.toggle("here", !!current && dockApp(current.app) === button.dataset.app);
  }
  $("bar-app").textContent = current ? appById(current.app).name : "";
});

/* ---------- desktop icons ---------- */
function drawIcons() {
  const trashed = fs.list(fs.TRASH).length;
  const bin = h("button", {
    html: icon("trash", 48),
    title: "Trash",
    ondblclick: () => openPath(fs.TRASH),
    onclick: () => isSmall() && openPath(fs.TRASH),
    onkeydown: (e) => e.key === "Enter" && openPath(fs.TRASH),
    oncontextmenu: (e) => {
      e.preventDefault();
      e.stopPropagation();
      menu(e.clientX, e.clientY, [
        { label: "Open", run: () => openPath(fs.TRASH) },
        { label: "Empty Trash", danger: true, off: !trashed, run: emptyTrash },
      ]);
    },
  }, h("span", trashed ? `Trash (${trashed})` : "Trash"));
  takesFiles(bin, fs.TRASH, bin);
  $("icons").replaceChildren(...fs.list("/Desktop").map((node) => {
    const button = h("button", {
      html: fileIcon(node.path, 48),
      title: node.name,
      draggable: true,
      ondragstart: (e) => e.dataTransfer.setData(DRAG, JSON.stringify([node.path])),
      ondblclick: () => openPath(node.path),
      onclick: () => isSmall() && openPath(node.path),
      onkeydown: (e) => {
        if (e.key === "Enter") openPath(node.path);
        if (e.key === "Delete" || e.key === "Backspace") trash(node);
      },
      oncontextmenu: (e) => {
        e.preventDefault();
        e.stopPropagation();
        menu(e.clientX, e.clientY, [
          { label: "Open", run: () => openPath(node.path) },
          { label: "Rename", run: () => rename(node) },
          "-",
          { label: "Move to Trash", run: () => trash(node) },
        ]);
      },
    }, h("span", node.name));
    if (node.type === "dir") takesFiles(button, node.path, button);
    return button;
  }), bin);
}
takesFiles($("desktop"), "/Desktop");
async function emptyTrash() {
  const n = fs.list(fs.TRASH).length;
  if (await ask({ title: "Empty the Trash?", note: `${n} ${n === 1 ? "item" : "items"} will be gone for good.`, ok: "Empty", danger: true })) fs.emptyTrash();
}
async function rename(node) {
  const name = await ask({ title: `Rename ${node.name}`, value: node.name, ok: "Rename" });
  if (name) attempt(() => fs.move(node.path, fs.join("/Desktop", name.replaceAll("/", "-"))));
}
function trash(node) {
  attempt(() => {
    const at = fs.trash(node.path);
    toast(`${node.name} moved to Trash`, { actions: [["Undo", () => fs.restore(at)]] });
  });
}
function attempt(fn) {
  try { fn(); } catch (err) { toast(err.message); }
}
on("fs", drawIcons);
on("unsaved", ({ name, full }) => toast(full ? `There's no room left to save ${name}. Empty the Trash or delete something big.` : `${name} couldn't be saved.`));

/* ---------- the seal likes attention ---------- */
document.querySelector(".scene-seal").onclick = (e) => {
  // the picture is a rectangle but the seal isn't
  const box = e.currentTarget.getBoundingClientRect();
  if (Math.hypot((e.clientX - box.left) / box.width - 0.5, (e.clientY - box.top) / box.height - 0.5) > 0.5) return;
  bark();
  if (calm()) return;
  e.currentTarget.animate([
    { transform: "none" },
    { transform: "scale(1.035, .955)", offset: 0.22 },
    { transform: "scale(.985, 1.03) rotate(-.8deg)", offset: 0.5 },
    { transform: "scale(1.008, .993)", offset: 0.76 },
    { transform: "none" },
  ], { duration: 420, easing: "ease-out", composite: "replace" });
};

$("desktop").addEventListener("pointerdown", blurWindows);
$("desktop").addEventListener("contextmenu", (e) => {
  e.preventDefault();
  menu(e.clientX, e.clientY, [
    { label: "New note", run: () => launch("notes", { path: fs.freeName("/Desktop", "note.txt"), fresh: true }) },
    { label: "New folder", run: () => attempt(() => fs.mkdir(fs.freeName("/Desktop", "folder"))) },
    "-",
    { label: "All windows", hint: "Alt O", run: overview },
    { label: "Open browser", run: () => launch("browser") },
    { label: "Change the look", run: () => launch("settings") },
  ]);
});

/* ---------- connection light ---------- */
function drawNet() {
  $("net").dataset.state = net.state;
  $("net").lastElementChild.textContent = { wait: "Connecting", on: "Online", off: "Offline" }[net.state];
  $("net").title = net.state === "off" ? `${net.error} Click to try again.` : "Scramjet proxy";
}
on("net", drawNet);
/* ---------- music in the bar ---------- */
on("player", () => {
  $("song").hidden = !player.path;
  $("song").innerHTML = player.playing ? glyph.pause : glyph.play;
  $("song").ariaLabel = player.playing ? "Pause the music" : "Play the music";
  $("song").title = player.path ? fs.base(player.path) : "";
});
$("song").onclick = () => player.toggle();
$("all").innerHTML = glyph.grid;
$("all").onclick = overview;

$("net").onclick = () => net.state === "off" ? connect() : launch("settings");

/* ---------- launcher ---------- */
let launcher = null;
function closeLauncher() {
  launcher?.remove();
  launcher = null;
  $("logo").setAttribute("aria-expanded", "false");
}
function openLauncher() {
  if (launcher) return closeLauncher();
  closePanel();
  const input = h("input", { placeholder: "Search apps, files and the web", "aria-label": "Search apps, files and the web", spellcheck: false, autocomplete: "off" });
  const results = h("div.launch-results");
  let rows = [];
  let at = 0;

  const row = (art, title, sub, run) => {
    const button = h("button.launch-row", { onclick: () => { closeLauncher(); run(); } },
      typeof art === "string" ? h("span.art", { html: art }) : h("span.art", art), h("span.launch-text", h("b", title), sub && h("small", sub)));
    button.onpointermove = () => mark(rows.indexOf(button));
    return button;
  };
  const mark = (i) => {
    at = i;
    rows.forEach((r, n) => r.classList.toggle("at", n === i));
    rows[i]?.scrollIntoView({ block: "nearest" });
  };
  const draw = () => {
    const q = input.value.trim();
    const hit = (text) => text.toLowerCase().includes(q.toLowerCase());
    rows = APPS.filter((a) => !a.hidden).filter((a) => !q || hit(a.name) || hit(a.about)).map((a) => row(icon(a.id, 36), a.name, a.about, () => launch(a.id)));
    if (q) {
      rows.push(...games().filter((g) => !g.app && (hit(g.name) || hit(g.about))).slice(0, 5)
        .map((g) => row(coverOf(g, 36), g.name, g.about || "Game", () => playGame(g))));
      rows.push(...fs.allFiles().filter((p) => hit(fs.base(p))).slice(0, 5)
        .map((p) => row(fileIcon(p, 36), fs.base(p), fs.parent(p), () => openPath(p))));
      const url = toUrl(q);
      const direct = !/\s/.test(q) && url.includes(q.replace(/^https?:\/\//, "").split("/")[0]) && !url.includes("?");
      const web = row(icon("browser", 36), direct ? `Go to ${q}` : `Search the web for “${q}”`, "Floe", () => openUrl(url));
      direct ? rows.unshift(web) : rows.push(web);
    }
    results.replaceChildren(...rows);
    mark(0);
  };
  input.oninput = draw;
  launcher = h("div.launcher", { role: "dialog", "aria-label": "Launcher" }, input, results);
  launcher.onkeydown = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      mark((at + step + rows.length) % rows.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      rows[at]?.click();
    } else if (e.key === "Escape") closeLauncher();
  };
  $("overlay").append(launcher);
  $("logo").setAttribute("aria-expanded", "true");
  draw();
  input.focus();
  const mine = launcher;
  loadGames().then(() => launcher === mine && input.value.trim() && draw());
}
$("logo").onclick = openLauncher;
addEventListener("pointerdown", (e) => {
  if (launcher && !launcher.contains(e.target) && !$("logo").contains(e.target)) closeLauncher();
}, true);
// clicks inside a proxied page never reach this document, but focus moving there does
addEventListener("blur", () => setTimeout(() => {
  if (document.activeElement?.tagName === "IFRAME") closeLauncher();
}));
addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    openLauncher();
  }
});

/* ---------- boot ---------- */
applyLook();
tick();
buildDock();
drawNet();
const began = performance.now();
connect().catch(() => {});
await Promise.all([
  fs.mountFS(),
  document.fonts.load('80px "Climate Crisis"').catch(() => {}),
  ...[...document.querySelectorAll(".scene img")].map((img) => img.decode().catch(() => {})),
]);
applyLook();
drawIcons();
startWeather();
await Promise.race([reopen(), new Promise((go) => setTimeout(go, 1500))]); // never hold up the desktop for a slow window
setTimeout(() => {
  $("boot").classList.add("done");
  setTimeout(() => $("boot").remove(), 600);
}, Math.max(0, 900 - (performance.now() - began)));
