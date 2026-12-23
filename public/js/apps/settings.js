import { h, on, settings, store, ask, toast, sizeOf } from "../util.js";
import { openWindow } from "../wm.js";
import { ENGINES, library } from "../web.js";
import { net, connect, switchTransport, clearSiteData } from "../proxy.js";
import { SCENES, usePicture } from "../look.js";
import { accentPicker } from "../panel.js";
import { SHORTCUTS } from "../keys.js";
import { makeBackup, openBackup, useBackup } from "../backup.js";
import { freeze } from "../session.js";
import { glyph } from "../icons.js";
import { install } from "../install.js";
import * as fs from "../fs.js";

const row = (title, note, control) => h("div.set-row", h("div", h("b", title), note && h("p", note)), control);

export default ({ page = "look" } = {}) => {
  let off = [];
  const listen = (name, fn) => off.push(on(name, fn));

  function choice(key, options, after) {
    const box = h("div.choice", { role: "radiogroup" });
    const draw = () => box.replaceChildren(...options.map(([value, label]) =>
      h("button", {
        role: "radio", "aria-checked": String(settings.get(key) === value),
        onclick: async () => {
          const before = settings.get(key);
          if (before === value) return;
          settings.set(key, value);
          try { await after?.(value); } catch (err) {
            settings.set(key, before);
            toast(`Couldn't switch. ${err.message}`);
          }
        },
      }, label)));
    draw();
    listen("settings", draw);
    return box;
  }
  function flip(key, title, note) {
    const el = h("button.flip", { role: "switch", "aria-label": title, onclick: () => settings.set(key, !settings.get(key)) }, h("i"));
    const draw = () => el.setAttribute("aria-checked", String(!!settings.get(key)));
    draw();
    listen("settings", draw);
    return row(title, note, el);
  }

  function scenes() {
    const file = h("input", { type: "file", accept: "image/*", hidden: true, onchange: async () => {
      if (!file.files.length) return;
      try { usePicture((await fs.bring("/Pictures", file.files))[0]); } catch (err) { toast(err.message); }
      file.value = "";
    } });
    const grid = h("div.scenes", { role: "radiogroup", "aria-label": "Scene" });
    const draw = () => {
      const own = settings.get("own");
      const have = own && fs.exists(own);
      grid.replaceChildren(...SCENES.map(([id, name]) => {
        const art = id !== "own"
          ? h("div.mini", { "data-scene": id }, h("img.scene-ice", { src: "/img/ice.webp", alt: "" }), h("div.scene-tint"), h("div.scene-lights", h("i"), h("i"), h("i")), h("img.scene-seal", { src: "/img/seal-sm.webp", alt: "" }))
          : h("div.mini", have ? h("img", { src: fs.urlOf(own), alt: "" }) : h("span", { html: glyph.plus }));
        return h("button", {
          role: "radio", "aria-checked": String(settings.get("scene") === id),
          onclick: () => (id === "own" && (!have || settings.get("scene") === "own") ? file.click() : settings.set("scene", id)),
        }, art, id === "own" && settings.get("scene") === "own" ? "Change picture" : name);
      }), file);
    };
    draw();
    listen("settings", (key) => ["scene", "own"].includes(key) && draw());
    return grid;
  }

  const PAGES = {
    look: ["Look", () => [
      h("h2", "Scene"), scenes(),
      row("Colour", "Buttons, highlights and today's date.", accentPicker()),
      row("Time of day", "Changes the sky and every window.", choice("theme", [["day", "Day"], ["night", "Night"], ["auto", "By the clock"]])),
      flip("snow", "Snow", "Falls behind your windows."),
      flip("seal", "The seal", "Click it. It likes that."),
      flip("clock", "Desktop clock", "The numbers melt a little more every minute until midnight."),
    ]],
    floe: ["Floe", () => {
      const status = h("p");
      const retry = h("button.btn", { onclick: () => connect().catch(() => {}) }, "Try again");
      const drawNet = () => {
        status.textContent = { on: "Online. Pages load through Scramjet.", wait: "Connecting…", off: `Offline. ${net.error}` }[net.state];
        retry.hidden = net.state !== "off";
      };
      drawNet();
      listen("net", drawNet);
      return [
        h("h2", "Browsing"),
        row("Search engine", null, h("select.field", { "aria-label": "Search engine", onchange: (e) => settings.set("search", e.target.value) },
          Object.entries(ENGINES).map(([id, e]) => h("option", { value: id, selected: settings.get("search") === id }, e.name)))),
        flip("shield", "Block ads and trackers", "The shield in the toolbar shows how many. Ads that come from the site itself, like YouTube's, still play."),
        flip("suggest", "Suggest searches as I type", "Sends what you type in the address bar to DuckDuckGo."),
        h("h2", "Connection"),
        h("div.set-row", h("div", h("b", "Status"), status), retry),
        row("Transport", "How Floe carries traffic. If a site misbehaves on one, try the other.",
          choice("transport", [["libcurl", "libcurl"], ["epoxy", "Epoxy"]], async (kind) => {
            await switchTransport(kind);
            toast("Switched. Reload open pages to use it.");
          })),
        row("Browsing data", "Signs you out of sites and clears history, cookies and what sites have stored.",
          h("button.btn", {
            onclick: async () => {
              if (!(await ask({ title: "Clear browsing data?", note: "You'll be signed out of every site in Floe. Bookmarks and files stay.", ok: "Clear", danger: true }))) return;
              try {
                await clearSiteData(store.owns);
                library.clearHistory();
                toast("Browsing data cleared");
              } catch (err) { toast(`Couldn't clear it. ${err.message}`); }
            },
          }, "Clear")),
      ];
    }],
    system: ["System", () => {
      const file = h("input", { type: "file", accept: ".bleood", hidden: true, onchange: () => { bringBack(file.files[0]); file.value = ""; } });
      const room = h("p", "Working it out…");
      navigator.storage?.estimate?.().then(({ usage, quota }) => (room.textContent = `${sizeOf(fs.bytesOf("/"))} of files. ${sizeOf(Math.max(0, quota - usage))} free in this browser.`), () => (room.textContent = `${sizeOf(fs.bytesOf("/"))} of files.`));
      return [
        h("h2", "Your things"),
        h("div.set-row", h("div", h("b", "Storage"), room)),
        row("Backup", "One file with your files, bookmarks, history and settings. Use it to move to a new link or computer. It doesn't include site logins.",
          h("div.btns", h("button.btn", { onclick: backUp }, "Back up"), h("button.btn", { onclick: () => file.click() }, "Restore"), file)),
        flip("reopen", "Reopen windows", "Puts windows and tabs back after a refresh."),
        h("h2", "This device"),
        install.offer && row("Install bleood", "Opens in its own window, without the browser around it.",
          h("button.btn.main", { onclick: async (e) => { const button = e.currentTarget; await install.offer.prompt(); install.offer = null; button.disabled = true; } }, "Install")),
        row("Start over", "Deletes your files, bookmarks and settings from this device.",
          h("button.btn.danger", {
            onclick: async () => {
              if (!(await ask({ title: "Erase everything in bleood?", note: "Your files, bookmarks and settings will be deleted. This can't be undone.", ok: "Erase", danger: true }))) return;
              freeze();
              await clearSiteData(() => false).catch(() => {});
              localStorage.clear();
              fs.wipeFS();
              location.reload();
            },
          }, "Erase")),
        h("div.about", h("img", { src: "/img/seal-sm.webp", alt: "", width: 104, height: 97 }),
          h("div", h("img", { src: "/img/logo.png", alt: "bleood", width: 135, height: 40 }), h("p", "Version 2.0. Made by Misha."))),
      ].filter(Boolean);
    }],
    keys: ["Shortcuts", () => SHORTCUTS.flatMap(([where, list]) => [h("h2", where), h("div.keys", list.flatMap(([key, what]) => [h("kbd", key), h("span", what)]))])],
  };

  function backUp() {
    const url = URL.createObjectURL(makeBackup());
    h("a", { href: url, download: `bleood ${new Date().toLocaleDateString("en-CA")}.bleood` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function bringBack(blob) {
    try {
      const backup = await openBackup(blob);
      const count = backup.files.filter(([, n]) => n.type === "file").length;
      const when = backup.made.toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" });
      if (!(await ask({ title: "Restore this backup?", note: `It's from ${when} and holds ${count} ${count === 1 ? "file" : "files"}. It replaces everything in bleood now.`, ok: "Restore", danger: true }))) return;
      freeze();
      await useBackup(backup);
      location.reload();
    } catch (err) { toast(err.message); }
  }

  const nav = h("nav.places");
  const body = h("div.settings");
  function show(id) {
    page = PAGES[id] ? id : "look";
    off.forEach((f) => f());
    off = [];
    nav.replaceChildren(...Object.entries(PAGES).map(([key, [name]]) => h("button", { className: key === page ? "on" : "", onclick: () => show(key) }, name)));
    body.replaceChildren(...PAGES[page][1]());
    body.scrollTop = 0;
  }
  show(page);
  const win = openWindow({ app: "settings", title: "Settings", w: 720, h: 600, minW: 320, content: h("div.set", h("div.set-in", nav, body)) });
  win.keep = () => ({ page });
  win.again = (args) => args.page && show(args.page);
  win.on("close", () => off.forEach((f) => f()));
  return win;
};
