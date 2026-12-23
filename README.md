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

## Put it online

It needs a host that runs Node and allows WebSockets (a VPS, Railway, Render, Fly). Static hosts such as
GitHub Pages can't run the tunnel. Two rules:

- Serve it over **HTTPS**. Service workers, which Scramjet needs, only run on HTTPS or localhost.
- Set `HOST=0.0.0.0`. By default the server only answers this machine, because anyone who can open the site
  can browse through your connection. Put a login in front of it if it isn't meant for everyone.

## How it fits together

| Where | What |
| --- | --- |
| `server.js` | Static files, plus the Wisp WebSocket tunnel at `/wisp/` |
| `public/sw.js` | Service worker that hands proxied requests to Scramjet |
| `public/js/proxy.js` | Starts Scramjet and its transport |
| `public/js/apps/browser.js` | Floe: tabs, history, address bar, popups |
| `public/js/wm.js` | Window manager |
| `public/js/fs.js` | Virtual files, stored in IndexedDB |
| `public/js/apps.js` | App list. Add an entry and a file in `js/apps/` to make a new app |

## Good to know

- Files, bookmarks and history stay in the visitor's browser.
- Proxied sites share an origin with bleood. Scramjet sandboxes them, but it is experimental, so don't treat
  it as a security boundary for important accounts.
- Scramjet and its transports are AGPL-3.0. If you host a modified version publicly, read what that asks of you.
