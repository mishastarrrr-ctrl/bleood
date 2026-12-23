import { h, on, settings, store, ask, toast } from "../util.js";
import { openWindow } from "../wm.js";
import { ENGINES, library } from "../web.js";
import { net, connect, switchTransport, clearSiteData } from "../proxy.js";
import { wipeFS } from "../fs.js";

function choice(key, options, after) {
  const box = h("div.choice", { role: "radiogroup" });
  const draw = () => box.replaceChildren(...options.map(([value, label]) =>
    h("button", {
      role: "radio", "aria-checked": String(settings.get(key) === value),
      onclick: async () => {
        const before = settings.get(key);
        if (before === value) return;
        settings.set(key, value);
        draw();
        try { await after?.(value); } catch (err) {
          settings.set(key, before);
          draw();
          toast(`Couldn't switch. ${err.message}`);
        }
      },
    }, label)));
  draw();
  box.redraw = draw;
  return box;
}
const row = (title, note, control) => h("div.set-row", h("div", h("b", title), note && h("p", note)), control);

export default () => {
  const theme = choice("theme", [["day", "Day"], ["night", "Night"], ["auto", "By the clock"]]);
  const clock = choice("clock", [[true, "Show"], [false, "Hide"]]);
  const engine = h("select.field", { "aria-label": "Search engine", onchange: (e) => settings.set("search", e.target.value) },
    Object.entries(ENGINES).map(([id, e]) => h("option", { value: id, selected: settings.get("search") === id }, e.name)));
  const status = h("p");
  const retry = h("button.btn", { onclick: () => connect().catch(() => {}) }, "Try again");
  const drawNet = () => {
    status.textContent = { on: "Online. Pages load through Scramjet.", wait: "Connecting…", off: `Offline. ${net.error}` }[net.state];
    retry.hidden = net.state !== "off";
  };
  drawNet();

  const win = openWindow({
    app: "settings", title: "Settings", w: 560, h: 560, minW: 320,
    content: h("div.settings",
      h("h2", "Look"),
      row("Time of day", "Changes the ice, the seal and every window.", theme),
      row("Desktop clock", "The numbers melt a little more every minute until midnight.", clock),
      h("h2", "Browser"),
      row("Search engine", null, engine),
      h("div.set-row", h("div", h("b", "Connection"), status), retry),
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
      h("h2", "System"),
      row("Start over", "Deletes your files, bookmarks and settings from this device.",
        h("button.btn.danger", {
          onclick: async () => {
            if (!(await ask({ title: "Erase everything in bleood?", note: "Your files, bookmarks and settings will be deleted. This can't be undone.", ok: "Erase", danger: true }))) return;
            await clearSiteData(() => false).catch(() => {});
            localStorage.clear();
            wipeFS();
            location.reload();
          },
        }, "Erase")),
      h("div.about", h("img", { src: "/img/seal-sm.webp", alt: "", width: 104, height: 97 }),
        h("div", h("img", { src: "/img/logo.png", alt: "bleood", width: 135, height: 40 }), h("p", "Version 1.0. Proxy by Scramjet, from Mercury Workshop.")))),
  });
  const off = [on("net", drawNet), on("settings", () => { theme.redraw(); clock.redraw(); })];
  win.on("close", () => off.forEach((f) => f()));
  return win;
};
