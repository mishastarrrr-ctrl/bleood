// Scramjet wiring. One Controller for the whole OS; each browser tab gets a Frame from it.
import { emit, settings } from "./util.js";

const CLIENT = Symbol.for("scramjet client global"); // Scramjet's marker on proxied windows
const TRANSPORTS = {
  libcurl: { src: "/libcurl/index.js", make: (wisp) => new globalThis.LibcurlTransport.LibcurlClient({ wisp }) },
  epoxy: { src: "/epoxy/index.js", make: (wisp) => new globalThis.EpoxyTransport.default({ wisp }) },
};

export const net = { state: "wait", error: "" };
let controller = null;
let starting = null;

const loaded = new Map();
function script(src) {
  if (!loaded.has(src)) {
    loaded.set(src, new Promise((resolve, reject) => {
      const el = document.createElement("script");
      el.src = src;
      el.onload = resolve;
      el.onerror = () => {
        loaded.delete(src);
        el.remove();
        reject(new Error(`Could not load ${src}`));
      };
      document.head.append(el);
    }));
  }
  return loaded.get(src);
}

function setState(state, error = "") {
  Object.assign(net, { state, error });
  emit("net", net);
}

async function makeTransport(kind) {
  const t = TRANSPORTS[kind] || TRANSPORTS.libcurl;
  await script(t.src);
  const transport = t.make(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/wisp/`);
  await transport.init();
  return transport;
}

async function start() {
  if (!("serviceWorker" in navigator)) {
    throw new Error(
      isSecureContext
        ? "This browser has service workers turned off (private windows sometimes do this)."
        : "The browser needs HTTPS, or localhost, to run its proxy."
    );
  }
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  } catch (cause) {
    // A static host serves public/ but not the Scramjet files or the tunnel, which come from server.js.
    const part = await fetch("/controller/controller.sw.js", { method: "HEAD" }).catch(() => null);
    if (part?.status === 404) {
      throw new Error("This copy of bleood is online without its server, so it can't load websites. Everything else works.", { cause });
    }
    // Browsers built into other apps often refuse service workers, and their own error doesn't say so.
    const where = / Claude\//.test(navigator.userAgent) ? "Claude's built-in browser" : "This browser";
    throw new Error(`${where} blocked the part of bleood that loads websites. Copy this page's link and open it in your normal browser, like Chrome, Dia or Safari.`, { cause });
  }
  const [reg, transport] = await Promise.all([
    navigator.serviceWorker.ready,
    makeTransport(settings.get("transport")),
    script("/scramjet/scramjet.js").then(() => script("/controller/controller.api.js")),
  ]);

  const c = new globalThis.$scramjetController.Controller({ serviceworker: reg.active, transport });
  await Promise.race([
    c.wait(),
    new Promise((_, no) => setTimeout(() => no(new Error("The proxy's service worker didn't answer.")), 15000)),
  ]);
  // An updated worker starts with no connection to this page, so introduce ourselves again.
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    const next = navigator.serviceWorker.controller;
    if (!next || next === c.serviceWorkerController) return;
    c.serviceWorkerController = next;
    c.setupMessagePort();
  });
  controller = c;
}

/** Start the proxy once; later calls share the result, and a failure can be retried. */
export function connect() {
  if (!starting) {
    setState("wait");
    starting = start().then(
      () => setState("on"),
      (err) => {
        starting = null;
        console.error("bleood: proxy failed to start", err);
        setState("off", err.message);
        throw err;
      }
    );
    starting.catch(() => {});
  }
  return starting;
}

export async function switchTransport(kind) {
  await connect();
  controller.setTransport(await makeTransport(kind));
}

export async function createFrame(iframe) {
  await connect();
  return controller.createFrame(iframe);
}
export function dropFrame(frame) {
  if (controller) controller.frames = controller.frames.filter((f) => f !== frame);
}
export const tap = (hook, fn) => globalThis.$scramjet.Tap.tap(hook, fn);

/** The real URL a proxied window is showing, or null while it is between pages. */
export function realUrl(win) {
  try {
    return win?.[CLIENT]?.url.href ?? null;
  } catch {
    return null;
  }
}

/** Fetch bytes straight through the tunnel (used for favicons and the terminal's curl). */
export async function fetchRaw(url, hops = 5) {
  await connect();
  const res = await controller.transport.request(new URL(url), "GET", null, [["User-Agent", navigator.userAgent]], undefined);
  const header = (name) => {
    const list = Array.isArray(res.headers) ? res.headers : Object.entries(res.headers);
    return list.find(([k]) => k.toLowerCase() === name)?.[1]?.toString() ?? "";
  };
  const next = header("location");
  if (res.status >= 300 && res.status < 400 && next && hops > 0) return fetchRaw(new URL(next, url).href, hops - 1);
  return { status: res.status, type: header("content-type"), blob: await new Response(res.body).blob() };
}

/** Forget proxied sites: cookies, their localStorage and their databases. bleood's own data stays. */
export async function clearSiteData(isOwnKey) {
  await connect();
  controller.cookieJar.clear();
  await controller.persistCookies();
  await controller.propagateCookieSync([], { clear: true });
  for (const key of Object.keys(localStorage)) if (!isOwnKey(key)) localStorage.removeItem(key);
  sessionStorage.clear();
  for (const { name } of (await indexedDB.databases?.()) ?? []) {
    if (name && !name.startsWith("bleood") && !name.startsWith("__scramjet")) indexedDB.deleteDatabase(name);
  }
}
