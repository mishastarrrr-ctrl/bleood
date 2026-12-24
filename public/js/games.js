// The games library: what there is to play, favourites, what was played lately, and starting one.
import { h, store, emit } from "./util.js";
import { windows } from "./wm.js";
import { appById, launch } from "./apps.js";
import { letterTile } from "./icons.js";

const RECENT = 12;

// bleood's own games sit in the library like any other. Picking one starts its app.
// `keep` is the part of the picture to hold on to when a wide space crops it.
const OWN = [["fish", "50% 100%"], ["thinice", "50% 40%"]].map(([id, keep]) => {
  const { name, about } = appById(id);
  return { id, app: id, name, about, author: "Misha", license: "MIT, as part of bleood", cover: `/img/covers/${id}.webp`, keep, touch: true, saves: true };
});

let list = OWN;
let loading = null;

const text = (value) => (typeof value === "string" ? value.trim() : "");
function tidy(raw) {
  const id = text(raw?.id);
  if (!/^[\w-][\w.-]*$/.test(id) || !text(raw.name) || appById(id)) return null;
  let cover = "";
  try {
    const url = new URL(text(raw.cover), `${location.origin}/games/${id}/`);
    if (text(raw.cover) && url.origin === location.origin) cover = url.pathname;
  } catch { /* it gets a lettered tile */ }
  return {
    id, cover, name: text(raw.name), author: text(raw.author), license: text(raw.license), about: text(raw.about),
    source: /^https?:\/\//i.test(text(raw.source)) ? text(raw.source) : "",
    notice: text(raw.notice), credits: Array.isArray(raw.credits) ? raw.credits.map(text).filter(Boolean).join("\n") : text(raw.credits),
    w: Number(raw.w) || 800, h: Number(raw.h) || 600, touch: raw.touch !== false, saves: raw.saves !== false,
  };
}

/** Everything known so far. Fuller once loadGames() has run. */
export const games = () => list;
export const gameById = (id) => list.find((g) => g.id === id);

/** Fetch the list once. Resolves to true, or false when it couldn't be read; the next call tries again. */
export function loadGames() {
  return (loading ||= fetch("/games/games.json").then(async (res) => {
    if (!res.ok) throw new Error(`games.json answered ${res.status}`);
    const found = await res.json();
    if (!Array.isArray(found)) throw new Error("games.json isn't a list");
    const byId = new Map([...OWN, ...found.map(tidy).filter(Boolean)].map((g) => [g.id, g]));
    list = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
    return true;
  }).catch((err) => {
    console.warn("bleood: no games list.", err);
    loading = null;
    return false;
  }));
}

/* ---------- favourites and recents ---------- */
const listed = (key) => {
  const ids = store.get(key, []);
  return Array.isArray(ids) ? ids : [];
};
const known = (key) => listed(key).map(gameById).filter(Boolean);
export const favourites = () => known("games-favourites");
export const recents = () => known("games-recent");
export const isFavourite = (id) => listed("games-favourites").includes(id);
export function toggleFavourite(id) {
  const ids = listed("games-favourites");
  store.set("games-favourites", ids.includes(id) ? ids.filter((i) => i !== id) : [id, ...ids]);
  emit("games");
}

const starting = new Set();
/** Open a game in its own window, or go to it if it's already open. */
export async function playGame(game) {
  if (starting.has(game.id)) return; // a double-click is still one game
  starting.add(game.id);
  try {
    store.set("games-recent", [game.id, ...listed("games-recent").filter((i) => i !== game.id)].slice(0, RECENT));
    emit("games");
    if (game.app) return await launch(game.app);
    const open = windows().find((w) => w.game === game.id);
    if (open) return void open.focus();
    await launch("game", { id: game.id });
  } finally {
    starting.delete(game.id);
  }
}

/** A game's picture, or its first letter when there isn't one. */
export function coverOf(game, size = 44) {
  const box = h("span.game-cover", { "aria-hidden": "true" });
  const letter = () => {
    game.cover = ""; // don't keep asking for a picture that isn't there
    box.classList.add("lettered");
    box.innerHTML = letterTile(game.name[0], game.id, size);
  };
  if (game.cover) box.append(h("img", { alt: "", draggable: false, style: game.keep && `object-position:${game.keep}`, onerror: letter, src: game.cover }));
  else letter();
  return box;
}

/** Who made it, on what terms, and anything worth knowing first. */
export function aboutGame(game) {
  const line = (label, value) => value && [h("dt", label), h("dd", value)];
  const close = () => { dialog.close(); dialog.remove(); };
  const dialog = h("dialog.ask.game-about", {
    "aria-label": `About ${game.name}`,
    oncancel: (e) => { e.preventDefault(); close(); },
    onclick: (e) => e.target === dialog && close(),
  },
    h("h2", game.name), game.about && h("p", game.about), game.notice && h("p.game-notice", game.notice),
    h("dl", line("Made by", game.author), line("Licence", game.license),
      line("Source", game.source && h("a", { href: game.source, target: "_blank", rel: "noopener noreferrer" }, game.source.replace(/^https?:\/\//, ""))),
      line("Credits", game.credits && game.credits.split(/(\/games\/[\w./-]+\.txt)/).map((part, i) => (i % 2 ? h("a", { href: part, target: "_blank", rel: "noopener noreferrer" }, "the notes") : part)))),
    !game.saves && h("p", "Your progress isn't kept when you close it."),
    !game.touch && h("p", "Needs a keyboard and mouse."),
    h("div.row", h("button.btn", { onclick: close, autofocus: true }, "Close")));
  document.body.append(dialog);
  dialog.showModal();
}
