// The panel under the clock: calendar, what's playing, and quick switches.
import { h, on, settings, toast } from "./util.js";
import { player, tagsOf, songs } from "./player.js";
import { ACCENTS } from "./look.js";
import { launch } from "./apps.js";
import { overview } from "./overview.js";
import { glyph } from "./icons.js";

const button = document.getElementById("bar-time");
let panel = null;
let off = [];

function calendar() {
  const box = h("div.cal");
  let shift = 0;
  const draw = () => {
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth() + shift, 1);
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const locale = new Intl.Locale(navigator.language);
    const starts = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay % 7 || 0; // 0 is Sunday
    const lead = (first.getDay() - starts + 7) % 7;
    const step = (by, label, icon) => h("button.tool", { "aria-label": label, html: icon, onclick: () => { shift += by; draw(); } });
    box.replaceChildren(
      h("div.cal-head", h("b", first.toLocaleDateString([], { month: "long", year: "numeric" })), step(-1, "Previous month", glyph.back), step(1, "Next month", glyph.forward)),
      h("div.cal-grid",
        Array.from({ length: 7 }, (_, i) => h("small", new Date(2023, 0, 1 + starts + i).toLocaleDateString([], { weekday: "narrow" }))),
        Array.from({ length: lead }, () => h("i")),
        Array.from({ length: days }, (_, i) => h("span", { className: !shift && i + 1 === now.getDate() ? "today" : "" }, String(i + 1)))));
  };
  draw();
  return box;
}

function nowPlaying() {
  const box = h("div.now");
  const draw = async () => {
    const path = player.path || songs()[0];
    box.hidden = !path;
    if (!path) return;
    const t = await tagsOf(path);
    box.replaceChildren(
      h("button.now-name", { onclick: () => { closePanel(); launch("music"); } }, h("b", t.title), h("small", t.artist || "Music")),
      h("button.tool", { "aria-label": player.playing ? "Pause" : "Play", html: player.playing ? glyph.pause : glyph.play, onclick: () => player.toggle() }),
      h("button.tool", { "aria-label": "Next song", html: glyph.next, onclick: () => player.skip(1) }));
  };
  off.push(on("player", draw));
  draw();
  return box;
}

const flip = (key, label) => {
  const el = h("button.flip", { role: "switch", onclick: () => settings.set(key, !settings.get(key)) }, h("span", label), h("i"));
  const draw = () => el.setAttribute("aria-checked", String(!!settings.get(key)));
  off.push(on("settings", draw));
  draw();
  return el;
};

export function accentPicker() {
  const row = h("div.accents", { role: "radiogroup", "aria-label": "Colour" });
  const draw = () => row.replaceChildren(...Object.entries(ACCENTS).map(([id, [fill]]) =>
    h("button.swatch", { role: "radio", "aria-checked": String(settings.get("accent") === id), "aria-label": id, title: id[0].toUpperCase() + id.slice(1), style: `background:${fill}`, className: settings.get("accent") === id ? "on" : "", onclick: () => settings.set("accent", id) })));
  draw();
  const stop = on("settings", () => (row.isConnected ? draw() : stop()));
  return row;
}

function fullScreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => toast("This browser won't go full screen."));
}

export function closePanel() {
  panel?.remove();
  panel = null;
  off.forEach((f) => f());
  off = [];
  button.setAttribute("aria-expanded", "false");
}
function openPanel() {
  const volume = h("input", { type: "range", min: 0, max: 1, step: 0.02, value: settings.get("volume"), "aria-label": "Volume", oninput: (e) => settings.set("volume", +e.target.value) });
  panel = h("div.panel", { role: "dialog", "aria-label": "Calendar and quick settings" },
    calendar(),
    nowPlaying(),
    h("label.panel-row", h("span", { html: glyph.sound }), volume),
    h("div.panel-flips", flip("snow", "Snow"), flip("shield", "Block ads")),
    accentPicker(),
    h("div.panel-row",
      h("button.btn", { onclick: () => { closePanel(); overview(); } }, "All windows"),
      h("button.btn", { onclick: () => { closePanel(); fullScreen(); } }, document.fullscreenElement ? "Leave full screen" : "Full screen"),
      h("button.btn", { onclick: () => { closePanel(); launch("settings"); } }, "Settings")));
  document.getElementById("overlay").append(panel);
  button.setAttribute("aria-expanded", "true");
}
button.onclick = () => (panel ? closePanel() : openPanel());
addEventListener("pointerdown", (e) => {
  if (panel && !panel.contains(e.target) && !button.contains(e.target)) closePanel();
}, true);
addEventListener("blur", () => setTimeout(() => document.activeElement?.tagName === "IFRAME" && closePanel()));
addEventListener("keydown", (e) => { if (panel && e.key === "Escape") { closePanel(); button.focus(); } });
