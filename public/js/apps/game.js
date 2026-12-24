// One game in its own window. Games are other people's code, so each runs in a frame with no origin:
// it can't see bleood's files, settings or history, and hands its saves over by message instead.
import { h, store, toast } from "../util.js";
import { openWindow } from "../wm.js";
import { glyph } from "../icons.js";
import { loadGames, gameById, aboutGame } from "../games.js";

const ROOM = 1_000_000; // characters of saves per game; the browser gives all of bleood about five million
const LAST_WORD = 500; // ms a closing game gets to hand over its last save
const parting = new Map(); // id -> promise, so reopening straight away waits for that save
const slotOf = (id) => `game-saves:${id}`;

/** A flat set of strings that isn't too big, or null. */
function checked(saves) {
  if (!saves || typeof saves !== "object" || Array.isArray(saves)) return null;
  let size = 0;
  for (const [key, value] of Object.entries(saves)) {
    if (typeof value !== "string") return null;
    size += key.length + value.length;
  }
  return size <= ROOM ? saves : null;
}

/** Where to load games from. Behind a password this is an address that works without the sign-in cookie. */
async function gamesBase() {
  const res = await fetch("/games-base");
  if (res.status === 401) throw new Error("Your sign-in ran out. Reload the page to sign in again.");
  return res.ok ? res.json() : "/games/"; // a static host has no server to ask
}

export default async ({ id } = {}) => {
  const loaded = await loadGames();
  const game = gameById(id);
  if (!game || game.app) {
    toast(loaded ? "That game isn't here any more." : "The games didn't load. Check your connection.");
    return;
  }

  let frame = null;
  let saves = null; // read when the game first starts
  let answered = null;
  let timer = 0;
  let warned = false;
  let gone = false;
  let run = 0;

  const stage = h("div.game-stage");
  const cover = h("div.game-cover-up"); // catches the first click on a game that isn't in front

  const message = () => JSON.stringify({ bleood: 1, id, saves });
  function keep() {
    clearTimeout(timer);
    timer = 0;
    if (frame) frame.name = message(); // so a game that reloads itself starts from its latest save
    if (!store.set(slotOf(id), saves)) complain("There's no room left to save");
  }
  function complain(why) {
    if (!warned) toast(`${why} ${game.name}.`);
    warned = true;
  }
  function hear({ source, data }) {
    if (!frame || source !== frame.contentWindow || data?.id !== id) return;
    if (data.type === "bleood-game-flushed") return answered?.();
    if (data.type !== "bleood-game-save") return;
    const next = checked(data.saves);
    if (!next) return complain("bleood couldn't keep the save from");
    saves = next;
    timer ||= setTimeout(keep, 300); // some games save many times a second
  }
  const flush = () => timer && keep();
  /** Ask the game for anything it hasn't sent yet. A game that's stuck, or never started, doesn't hold things up. */
  async function lastWord() {
    if (frame) {
      await new Promise((done) => {
        answered = done;
        setTimeout(done, LAST_WORD);
        frame.contentWindow?.postMessage({ type: "bleood-game-flush" }, "*");
      });
      answered = null;
    }
    flush();
  }

  const focusGame = () => (frame || stage.querySelector("button"))?.focus({ preventScroll: true });

  function card(title, words, button, go) {
    frame = null;
    stage.replaceChildren(h("div.game-card", h("h2", title), words.filter(Boolean).map((w) => h("p", w)), h("button.btn.main", { onclick: go }, button)));
    focusGame();
  }

  async function start() {
    const mine = ++run;
    await lastWord();
    await parting.get(id);
    if (gone || mine !== run) return;
    saves ??= checked(store.get(slotOf(id), {})) || {};
    frame = null;
    const rope = h("div.rope", h("i"));
    stage.replaceChildren(rope);
    try {
      const src = `${await gamesBase()}${id}/index.html`;
      const there = await fetch(src, { method: "HEAD" });
      if (!there.ok) throw new Error("Its files aren't where they should be.");
      if (gone || mine !== run) return;
      // never add allow-same-origin: it would hand the game everything bleood stores
      frame = h("iframe", { title: game.name, sandbox: "allow-scripts allow-pointer-lock", allow: "autoplay; fullscreen; gamepad", name: message() });
      const made = frame;
      made.onload = () => {
        rope.remove();
        made.classList.add("ready");
        if (win.el.classList.contains("focused") && win.el.contains(document.activeElement)) made.focus();
      };
      made.src = src;
      stage.append(made);
      if (win.el.classList.contains("focused")) made.focus();
    } catch (err) {
      if (gone || mine !== run) return;
      const offline = err instanceof TypeError;
      card(`${game.name} didn't load`, [offline ? "Check your connection." : err.message], "Try again", start);
    }
  }

  function fullScreen() {
    if (document.fullscreenElement) return document.exitFullscreen();
    stage.requestFullscreen().then(focusGame, () => toast("This browser won't go full screen."));
  }

  const button = (label, art, onclick) => h("button.win-btn", { "aria-label": label, title: label, html: art, onclick });
  const win = openWindow({
    app: "game", slot: `game:${id}`, title: game.name, w: game.w, h: game.h + 38, minW: 300, minH: 240, className: "win-game",
    header: h("div.game-head", h("span.win-title", game.name), !game.saves && h("span.muted", "Doesn't keep progress"),
      button(`About ${game.name}`, glyph.info, () => aboutGame(game)),
      button("Restart", glyph.reload, () => { if (frame) start(); focusGame(); }),
      document.fullscreenEnabled && button("Full screen", glyph.full, fullScreen)),
    content: [stage, cover],
  });
  win.game = id;
  win.keep = () => ({ id });
  // whenever the window itself is given the keyboard, pass it on to the game
  win.el.addEventListener("focus", focusGame);
  addEventListener("message", hear);
  addEventListener("pagehide", flush);
  win.on("close", () => {
    gone = true;
    const going = lastWord().finally(() => {
      removeEventListener("message", hear);
      removeEventListener("pagehide", flush);
      stage.replaceChildren();
      if (parting.get(id) === going) parting.delete(id);
    });
    parting.set(id, going);
    win.parting = going;
  });

  const hands = !game.touch && matchMedia("(pointer: coarse)").matches && "This one needs a keyboard and mouse.";
  if (game.notice || hands) card(game.name, [game.notice, hands], "Play", start);
  else start();
  return win;
};
