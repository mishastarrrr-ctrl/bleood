// Shared browser knowledge: address parsing, search engines, bookmarks, history, favicons.
import { settings, store, emit } from "./util.js";
import { fetchRaw } from "./proxy.js";
import { letterTile } from "./icons.js";

export const ENGINES = {
  google: { name: "Google", url: "https://www.google.com/search?q=" },
  duckduckgo: { name: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
  bing: { name: "Bing", url: "https://www.bing.com/search?q=" },
  brave: { name: "Brave Search", url: "https://search.brave.com/search?q=" },
};

/** What someone typed -> a full URL, searching when it does not look like an address. */
export function toUrl(text) {
  const t = text.trim();
  if (/^https?:\/\//i.test(t)) {
    try { return new URL(t).href; } catch { /* not a URL after all: search for it */ }
  }
  if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i.test(t)) {
    try { return new URL("https://" + t).href; } catch { /* same */ }
  }
  return (ENGINES[settings.get("search")] || ENGINES.google).url + encodeURIComponent(t);
}

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** What other people search for that starts like this. Never throws: suggestions are a nicety. */
export async function suggest(text) {
  try {
    const { status, blob } = await fetchRaw(`https://duckduckgo.com/ac/?type=list&q=${encodeURIComponent(text)}`);
    const list = status === 200 ? JSON.parse(await blob.text())[1] : [];
    return Array.isArray(list) ? list.filter((s) => typeof s === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
}

/* ---------- bookmarks and history ---------- */
const STARTERS = [
  ["Google", "https://www.google.com/"],
  ["YouTube", "https://www.youtube.com/"],
  ["Wikipedia", "https://www.wikipedia.org/"],
  ["Reddit", "https://www.reddit.com/"],
  ["Discord", "https://discord.com/app"],
  ["GitHub", "https://github.com/"],
  ["Spotify", "https://open.spotify.com/"],
  ["Seals", "https://en.wikipedia.org/wiki/Harbor_seal"],
].map(([title, url]) => ({ title, url }));

export const library = {
  bookmarks: () => store.get("bookmarks", STARTERS),
  isMarked: (url) => library.bookmarks().some((b) => b.url === url),
  toggleMark(url, title) {
    const list = library.bookmarks();
    store.set("bookmarks", library.isMarked(url) ? list.filter((b) => b.url !== url) : [...list, { url, title: title || hostOf(url) }]);
    emit("library");
  },
  history: () => store.get("history", []),
  visit(url, title) {
    const rest = library.history().filter((v) => v.url !== url);
    store.set("history", [{ url, title: title || hostOf(url), at: Date.now() }, ...rest].slice(0, 400));
  },
  clearHistory() {
    store.set("history", []);
    emit("library");
  },
};

/* ---------- favicons, cached per host ---------- */
const pending = new Set();
export function favicon(url, size = 16) {
  const host = hostOf(url);
  const img = document.createElement("span");
  img.className = "favicon";
  img.style.width = img.style.height = size + "px";
  const saved = store.get("favicons", {})[host];
  if (saved) {
    const pic = new Image(size, size);
    pic.alt = "";
    pic.src = saved;
    img.append(pic);
  } else img.innerHTML = letterTile(host[0] || "~", host, size);
  return img;
}
export async function learnFavicon(pageUrl, iconUrl) {
  const host = hostOf(pageUrl);
  if (!host || pending.has(host) || store.get("favicons", {})[host]) return;
  pending.add(host); // one attempt per host per session
  try {
    let data = iconUrl;
    if (!iconUrl.startsWith("data:")) {
      const { status, type, blob } = await fetchRaw(iconUrl);
      if (status !== 200 || blob.size > 40000 || !blob.size || /html/.test(type)) return;
      data = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(new Blob([blob], { type: type.split(";")[0] || "image/x-icon" }));
      });
    }
    const ok = await new Promise((resolve) => {
      const probe = new Image();
      probe.onload = () => resolve(true);
      probe.onerror = () => resolve(false);
      probe.src = data;
    });
    if (!ok) return;
    const all = Object.entries(store.get("favicons", {})).slice(-59);
    store.set("favicons", { ...Object.fromEntries(all), [host]: data });
    emit("favicon", host);
  } catch {
    // no icon is fine: the letter tile stays
  }
}
