# bleood

A seal-themed operating system that lives in one browser tab. It has windows, files, apps, and a real
web browser (Floe) that loads other sites inside the page through
[Scramjet](https://github.com/MercuryWorkshop/scramjet). The address bar of your actual browser never changes.

## Run it

```bash
npm install
```

```bash
npm start
```

Then open <http://localhost:4040>. Set `PORT` to use another port.

## What's in it

- **Floe**, the browser: tabs you can drag, pin and mute, an ad and tracker shield you can switch off per site,
  downloads that land in Files, find in page, search suggestions, per-site zoom, and pop-out video where your
  browser allows it. The shield blocks known ad and tracker servers, so YouTube's own ads still play.
- **Files** for any kind of file, with a Trash. Drag files in from your computer.
- **Music** with a dreadlock visualiser and background sounds, **Viewer** for pictures, videos and PDFs,
  **Thin Ice** (minesweeper), and Notes, Paint, Terminal, Calculator and the fish game.
- Windows and tabs come back after a refresh.
- Scenes, colours, snow, and your own picture as the background, in Settings. Click the clock for the calendar
  and quick switches, or the seal for a bark.
- Shortcuts are listed in Settings. The most useful are Cmd/Ctrl+K to search and Alt+O to see every window.

**Settings, System** can save everything to one `.bleood` file and load it back. Browsers keep data separately for
each address, and a shared link's address changes each time, so use that file to move your things across.
It doesn't include logins to websites.

## Put it online

The free way is to run it on your own computer behind a
[Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).
Install the tunnel app once:

```bash
brew install cloudflared
```

Then, whenever you want bleood online:

```bash
npm run share
```

It asks you to pick a password, then prints a public link. Everyone who has the password browses through your
internet connection, so only give it to people you trust. The link changes each time, and works only while
the command is running and your computer is awake. Press Ctrl+C to go offline.

(Cloudflare's own `--allowed-mail` lock isn't used because it
[signs people out within seconds](https://github.com/cloudflare/cloudflared/issues/1752).)

If you use a server instead:

- Read the host's rules first. Many ban proxies, including
  [Vercel](https://vercel.com/docs/limits/fair-use-guidelines), Railway and Koyeb.
- It has to run Node, allow WebSockets and serve over **HTTPS**, which Scramjet's service worker needs.
  Static hosts such as GitHub Pages can't run the tunnel, so the desktop opens there but Floe stays offline.
- Set `HOST=0.0.0.0`, and set `PASSWORD` so strangers can't use it.

## How it fits together

| Where | What |
| --- | --- |
| `server.js` | Static files, plus the Wisp WebSocket tunnel at `/wisp/` |
| `gate.js` | The password page, on only when `PASSWORD` is set |
| `share.js` | `npm run share` |
| `public/sw.js` | Service worker that hands proxied requests to Scramjet |
| `public/js/proxy.js` | Starts Scramjet and its transport |
| `public/js/apps/browser.js` | Floe: tabs, history, address bar, popups |
| `public/js/wm.js` | Window manager |
| `public/js/shield.js`, `downloads.js`, `find.js` | Floe's ad shield, downloads, and find in page |
| `public/js/fs.js` | Virtual files and Trash, stored in IndexedDB |
| `public/js/session.js`, `backup.js` | Bringing windows back after a refresh, and `.bleood` files |
| `public/js/look.js`, `weather.js` | Scenes, colours and snow |
| `public/js/panel.js`, `overview.js`, `keys.js` | Panel under the clock, all-windows view, shortcuts |
| `public/js/player.js` | Everything that makes sound |
| `public/js/apps.js` | App list. Add an entry and a file in `js/apps/` to make a new app |

## Good to know

- Files, bookmarks and history stay in the visitor's browser.
- Proxied sites share an origin with bleood. Scramjet sandboxes them, but it is experimental, so don't treat
  it as a security boundary for important accounts.
- Scramjet and its transports are AGPL-3.0. If you host a modified version publicly, read what that asks of you.
