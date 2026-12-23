// Music: the songs in Files. The dreads hanging from the top are the visualiser.
import { h, on, settings, toast, menu, calm } from "../util.js";
import { openWindow } from "../wm.js";
import { player, songs, tagsOf, levels, ambience } from "../player.js";
import { takesFiles } from "../dnd.js";
import { launch } from "../apps.js";
import { glyph } from "../icons.js";
import * as fs from "../fs.js";

const DREADS = 40;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default ({ play } = {}) => {
  // longer at the sides, parted over the face, like the seal's own
  const rest = Array.from({ length: DREADS }, (_, i) => 14 + 24 * Math.abs(i / (DREADS - 1) - 0.5) ** 1.3 * 2 + Math.random() * 7);
  const dreads = rest.map((len) => h("i", { style: `height:${len}%` }));
  const art = h("div.cover");
  const title = h("h2");
  const artist = h("p");
  const list = h("div.songs", { role: "list" });
  const tool = (icon, label, run) => h("button.tool", { "aria-label": label, title: label, html: glyph[icon], onclick: run });
  const toggle = tool("play", "Play", () => player.toggle());
  toggle.classList.add("big");
  const shuffle = tool("shuffle", "Shuffle", () => { player.shuffle = !player.shuffle; draw(); });
  const seek = h("input", { type: "range", min: 0, max: 1000, value: 0, "aria-label": "Position", oninput: () => player.length && player.seek((seek.value / 1000) * player.length) });
  const now = h("span.muted", "0:00");
  const total = h("span.muted", "0:00");
  const volume = h("input.vol", { type: "range", min: 0, max: 1, step: 0.02, value: settings.get("volume"), "aria-label": "Volume", oninput: () => settings.set("volume", +volume.value) });
  const picker = h("input", { type: "file", accept: "audio/*", multiple: true, hidden: true, onchange: () => { add(picker.files); picker.value = ""; } });
  const add = async (files) => {
    try {
      const made = await fs.bring("/Music", files);
      if (!player.playing && made[0]) player.play(made[0]);
    } catch (err) { toast(err.message); }
  };
  const moods = h("div.moods");

  let turn = 0;
  async function draw() {
    const mine = ++turn;
    const path = player.path;
    const all = songs();
    toggle.innerHTML = player.playing ? glyph.pause : glyph.play;
    toggle.ariaLabel = toggle.title = player.playing ? "Pause" : "Play";
    toggle.disabled = !all.length;
    shuffle.classList.toggle("on", player.shuffle);
    shuffle.setAttribute("aria-pressed", String(player.shuffle));
    moods.replaceChildren(h("span.muted", "Sounds"), ...ambience.all.map(([id, name]) =>
      h("button.mood", { "aria-pressed": String(ambience.on.has(id)), onclick: () => ambience.toggle(id) }, name)));
    const tags = await Promise.all(all.map(tagsOf));
    if (mine !== turn) return; // drawn again while the tags were being read
    const current = path && tags[all.indexOf(path)];
    title.textContent = current?.title || (all.length ? "Pick a song" : "No songs yet");
    artist.textContent = current ? current.artist : all.length ? `${all.length} ${all.length === 1 ? "song" : "songs"}` : "Drop some here, or add them from your device.";
    art.replaceChildren(h("img", { src: current?.art || "/img/seal-sm.webp", alt: "", className: current?.art ? "" : "seal" }));
    list.replaceChildren(...all.map((p, i) => h("button.song", {
      role: "listitem", className: p === path ? "on" : "",
      onclick: () => (p === path ? player.toggle() : player.play(p)),
      oncontextmenu: (e) => {
        e.preventDefault();
        menu(e.clientX, e.clientY, [
          { label: "Play", run: () => player.play(p) },
          { label: "Show in Files", run: () => launch("files", { path: fs.parent(p) }) },
          { label: "Move to Trash", run: () => { const at = fs.trash(p); toast(`${tags[i].title} moved to Trash`, { actions: [["Undo", () => fs.restore(at)]] }); } },
        ]);
      },
    }, h("span.song-n", p === path && player.playing ? h("span", { html: glyph.sound }) : String(i + 1)), h("b", tags[i].title), h("span", tags[i].artist))));
  }

  let raf = 0;
  const now0 = new Float32Array(DREADS);
  function frame() {
    raf = requestAnimationFrame(frame);
    if (win.minimized || document.hidden) return;
    const loud = levels(DREADS / 2);
    for (let i = 0; i < DREADS; i++) {
      // bass in the middle, high notes at the tips
      const level = loud[Math.floor(Math.abs(i - (DREADS - 1) / 2))];
      now0[i] += (level - now0[i]) * (level > now0[i] ? 0.5 : 0.12);
      dreads[i].style.height = `${rest[i] + now0[i] * 62}%`;
      if (!calm()) dreads[i].style.rotate = `${Math.sin(performance.now() / 1300 + i * 0.5) * (0.6 + now0[i] * 3)}deg`;
    }
    if (document.activeElement !== seek || !seek.matches(":active")) seek.value = player.length ? (player.time / player.length) * 1000 : 0;
    now.textContent = clock(player.time);
    total.textContent = clock(player.length);
  }

  const win = openWindow({
    app: "music", title: "Music", w: 560, h: 560, minW: 320, minH: 380,
    content: h("div.music",
      h("div.stage-top", h("div.dreads", { "aria-hidden": "true" }, dreads), h("div.playing", art, h("div", title, artist))),
      h("div.controls", shuffle, tool("prev", "Previous", () => player.skip(-1)), toggle, tool("next", "Next", () => player.skip(1)),
        now, seek, total, h("span.vol-icon", { html: glyph.sound }), volume),
      list,
      h("div.foot", moods, h("span.grow"), h("button.btn", { onclick: () => picker.click() }, "Add songs"), picker)),
  });
  takesFiles(win.body, "/Music");
  win.again = (args) => args.play && player.play(args.play);
  win.el.addEventListener("keydown", (e) => {
    if (e.code === "Space" && !e.target.closest("button, input")) { e.preventDefault(); player.toggle(); }
  });
  const off = [on("player", draw), on("fs", draw), on("settings", (key) => key === "volume" && (volume.value = settings.get("volume")))];
  win.on("close", () => { cancelAnimationFrame(raf); off.forEach((f) => f()); });
  draw();
  frame();
  if (play) player.play(play);
  return win;
};
