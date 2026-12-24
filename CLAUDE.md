# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

bleood is a seal-themed desktop OS in one browser tab. Its browser app, Floe, loads other sites inside the page through Scramjet. See `README.md` for features and a file-by-file table.

## Commands

```bash
npm install
npm start                    # http://localhost:4040 (PORT and HOST override)
npm run dev                  # same, restarts when server files change
npm run share                # password-locked copy on 4041 behind a Cloudflare Quick Tunnel; asks for the password, so it needs a real terminal
node --check public/js/wm.js # syntax check for one file
```

There is no build step, linter or test suite: `public/` is served as written. Check changes by using the app in a browser. `.claude/launch.json` starts the server as `bleood` for the desktop app's browser pane.

## Server (`server.js`, `gate.js`, `share.js`)

- `MOUNTS` in `server.js` maps `/scramjet/`, `/controller/`, `/libcurl/`, `/epoxy/` and `/fonts/*` straight to `node_modules`. They aren't in `public/`, so on a static host the desktop opens but Floe stays offline.
- `/wisp/` is the WebSocket tunnel that carries all proxied traffic. The upgrade handler only accepts same-origin, signed-in requests. The server listens on 127.0.0.1 by default and blocks loopback and private addresses on purpose; keep it that way.
- `gate.js` is active only when `PASSWORD` is set, and then answers 401 to everything except its `OPEN` list. A new asset used by `login.html` must be added there.
- Vercel, Railway and Koyeb ban proxies, so don't try to make Floe work on them.

## Front end (`public/js`)

Plain ES modules, no framework. `util.js` is the base everything uses:

- `h("button.big", { onclick }, ...kids)` builds elements. `toast`, `menu` and `ask` replace native alerts, menus and prompts.
- `emit`/`on` is the event bus that ties modules together: `settings`, `fs`, `net`, `library`, `favicon`, `player`, `windows`, `session`, `unsaved`, `games`. `on` returns its unsubscribe function; call it when a window closes.
- `store` is localStorage under `bleood:`. New settings need a default in `DEFAULTS`.

**Storage is shared with proxied sites**, because they run on bleood's own origin. "Clear browsing data" deletes every localStorage key without the `bleood:` prefix and every IndexedDB database whose name doesn't start with `bleood` or `__scramjet`. Always go through `store` or `fs.js`.

`fs.js` keeps files in an in-memory map that writes through to IndexedDB, so reads are synchronous once `mountFS()` has run.

### Adding an app

1. An entry in `APPS` in `apps.js`.
2. `apps/<id>.js`, whose default export takes `args` and returns the window from `openWindow()`. It is imported on first launch.
3. An icon under the same id in `ICONS` in `icons.js`. Without one it silently gets the plain file icon.

Two optional hooks on the window:

- `win.keep()` returns the `args` that reopen it after a refresh. Emit `session` when that state changes, or it won't be saved until something else triggers a save.
- `win.again(args)` handles a launch while a single-window app is already open.

### Games

`games.js` holds the library (`public/games/games.json` plus bleood's own games in `OWN`), favourites and recents. `apps/games.js` is the front page and `apps/game.js` (hidden app `game`) is the window one game runs in. To add a game, put it in `public/games/<id>/` with an entry in `games.json`, and load `../saves.js` before its own scripts.

- Games are third-party code, so they must never get bleood's origin. The frame has no `allow-same-origin`, and `server.js` sends the same sandbox as a CSP header on everything in `public/games`, so opening a game directly is no way around it. Keep the two in step.
- A page without an origin has no localStorage. `saves.js` stands in for it: bleood hands saves over in the frame's `name`, and the game posts `bleood-game-save` messages back. They're stored under `game-saves:<id>`. Only messages whose `source` is that window's own frame count, never the id alone, or one game could forge another's saves. Closing hides the window at once, then asks the game for its last save and waits up to half a second (`win.parting`).
- Such a page doesn't send the password cookie either. `/games-base` gives signed-in pages an address with an expiring pass in it (`gamesBase` in `gate.js`) that opens only `public/games`. Games must therefore use relative paths.
- Clicks and keys inside a game never reach bleood. A clear layer covers any game that isn't in front, so the first click raises it.
- `dock: "games"` in `APPS` files game windows under the Games icon, and `slot` in `openWindow` gives each its own remembered size.

### Floe and Scramjet

`proxy.js` registers `sw.js`, picks a transport and owns the single Scramjet `Controller`. Each tab in `apps/browser.js` gets its own frame from it, and Scramjet hooks (`tap`) on that frame drive ad blocking, downloads, popups and error pages. Things that look odd but are deliberate:

- Tabs keep their own history stack. Iframes share the real tab's history, so `history.back()` could move a different tab or leave bleood.
- Navigation is found by polling (`Tab.check`, every 400 ms), because `pushState` loads nothing.
- Pictures, videos and PDFs opened directly have no Scramjet client, so `realUrl()` returns null for them. `Tab.bare()` handles those.
- Key presses inside a page never reach bleood's document. `Tab.adopt` listens inside each page and forwards keys to `globalKey` (`keys.js`), then Floe's own `shortcut`.
- Restored tabs are `asleep` and load only when first shown.
- `sw.js` holds requests for a moment after the browser restarts an idle worker, instead of letting them 404.

Service workers need HTTPS or localhost. Claude's built-in browser can refuse them on public links, so test Floe on localhost, or open a shared link in a normal browser.

## Look

Colors, fonts and the uneven `--floe` corners are CSS variables at the top of `css/os.css`; night mode overrides them under `[data-theme="night"]`. `look.js` sets `--fill` and `--accent` from `ACCENTS`, which holds one shade for light windows and one for dark. Desktop text follows `data-sky` (the scene), not the theme. Skip animations when `calm()` is true.

Misha has settled these: the name "bleood", the seal photo as the theme, the red and cyan script logo, and "Made by Misha" in Settings.
