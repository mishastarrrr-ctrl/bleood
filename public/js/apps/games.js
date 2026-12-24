// Games: the front page. One big pick, then what you played lately, favourites, and everything.
import { h, on, menu, isSmall } from "../util.js";
import { openWindow } from "../wm.js";
import { glyph, letterTile } from "../icons.js";
import { games, loadGames, playGame, coverOf, aboutGame, favourites, recents, isFavourite, toggleFavourite } from "../games.js";

export default () => {
  let state = "wait";
  let pick = null;
  let lastKey = ""; // the thing on this page that last had the keyboard

  const search = h("input.field", { type: "search", placeholder: "Search games", "aria-label": "Search games", spellcheck: false, autocomplete: "off", oninput: () => { page.scrollTop = 0; draw(); }, onkeydown: (e) => {
    if (e.key === "Enter") page.querySelector(".game-go")?.click();
    if (e.key === "Escape" && search.value) { search.value = ""; draw(); }
  } });
  const page = h("div.games");

  const star = (game, key) => {
    const label = isFavourite(game.id) ? `Remove ${game.name} from favourites` : `Add ${game.name} to favourites`;
    return h("button.tool.game-star", { "data-key": `${key}:star`, "aria-label": label, title: isFavourite(game.id) ? "Remove from favourites" : "Add to favourites", "aria-pressed": String(isFavourite(game.id)), html: glyph.star, onclick: () => toggleFavourite(game.id) });
  };
  const info = (game, key) => h("button.tool", { "data-key": `${key}:info`, "aria-label": `About ${game.name}`, title: "About this game", html: glyph.info, onclick: () => aboutGame(game) });
  const options = (game) => (e) => {
    e.preventDefault();
    menu(e.clientX, e.clientY, [
      { label: "Play", run: () => playGame(game) },
      { label: isFavourite(game.id) ? "Remove from favourites" : "Add to favourites", run: () => toggleFavourite(game.id) },
      { label: "About this game", run: () => aboutGame(game) },
    ]);
  };

  const tile = (section) => (game) => {
    const key = `${section}:${game.id}`;
    return h("div.game-tile", { oncontextmenu: options(game) },
      h("button.game-go", { "data-key": `${key}:go`, "aria-label": `Play ${game.name}`, onclick: () => playGame(game) }, coverOf(game, 64)),
      h("div.game-label", h("b", { title: game.name }, game.name), star(game, key), info(game, key)));
  };
  // gn-math isn't part of bleood, so it opens as an ordinary browser tab and nothing is loaded from it here
  const elsewhere = () => h("a.game-tile.game-out", { href: "https://gn-math.dev", target: "_blank", rel: "noopener noreferrer", "data-key": "all:gn-math" },
    h("span.game-cover.lettered", { html: letterTile("g", "gn-math", 64) }),
    h("span.game-label", h("b", "gn-math"), h("span", { html: glyph.out })),
    h("small", "Another website. Opens outside bleood, in a new tab."));

  const big = (game) => h("section.game-big", { "aria-label": game.name, oncontextmenu: options(game) },
    coverOf(game, 120),
    h("div.game-big-text", h("h2", game.name), game.about && h("p", game.about),
      h("div.game-big-row", h("button.btn.main", { "data-key": `big:${game.id}:go`, onclick: () => playGame(game) }, "Play"), star(game, `big:${game.id}`), info(game, `big:${game.id}`))));
  const row = (id, title, list) => list.length > 0 && h("section", h("h3", title), h("div.game-row", { "data-row": id }, list.map(tile(id))));
  const everything = (title, list, extra) => h("section", h("h3", title), h("div.game-grid", list.map(tile("all")), extra));

  function trouble() {
    if (state === "failed") return h("div.game-word", h("p", "The rest of the games didn't load."), h("button.btn", { "data-key": "again", onclick: load }, "Try again"));
    return state === "ready" && games().every((g) => g.app) && h("div.game-word", h("p", "Only bleood's own games are here so far."));
  }

  function draw() {
    const had = page.contains(document.activeElement) ? document.activeElement.dataset.key : "";
    const slid = Object.fromEntries([...page.querySelectorAll("[data-row]")].map((r) => [r.dataset.row, r.scrollLeft]));
    const down = page.scrollTop;
    const q = search.value.trim().toLowerCase();
    let parts;
    if (state === "wait") parts = [h("div.game-wait", h("div.rope", h("i")))];
    else if (q) {
      const found = games().filter((g) => [g.name, g.about, g.author].some((t) => t.toLowerCase().includes(q)));
      const out = "gn-math".includes(q) && elsewhere();
      parts = found.length || out ? [everything("Found", found, out)] : [h("p.empty", `No games match “${search.value.trim()}”.`)];
    } else parts = [big(pick), trouble(), row("recent", "Recently played", recents()), row("favourite", "Favourites", favourites()), everything("All games", games(), elsewhere())];
    page.replaceChildren(...parts.filter(Boolean));
    page.scrollTop = down;
    page.querySelectorAll("[data-row]").forEach((r) => (r.scrollLeft = slid[r.dataset.row] || 0));
    if (had) refocus(had);
  }
  /** Put the keyboard back where it was, or on the same game further down if its row is gone. */
  function refocus(key) {
    const all = [...page.querySelectorAll("[data-key]")];
    const same = key.split(":").slice(1).join(":");
    (all.find((el) => el.dataset.key === key) || all.find((el) => el.dataset.key === `all:${same}`))?.focus({ preventScroll: true });
  }

  async function load() {
    state = "wait";
    draw();
    state = (await loadGames()) ? "ready" : "failed";
    // a different game gets the big spot each time the app opens
    pick = games()[Math.floor(Math.random() * games().length)];
    draw();
  }

  page.addEventListener("focusin", (e) => (lastKey = e.target.dataset.key || lastKey));
  const win = openWindow({ app: "games", title: "Games", w: 860, h: 620, minW: 320, minH: 320, content: [h("div.strip.game-find", h("span", { html: glyph.search }), search), page] });
  win.on("focus", () => document.activeElement === win.el && lastKey && refocus(lastKey));
  win.on("close", on("games", draw));
  load();
  if (!isSmall()) search.focus(); // on a phone this would bring up the keyboard
  return win;
};
