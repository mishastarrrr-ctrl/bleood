// bleood server: static files + the Wisp tunnel Scramjet's transport talks to.
import http from "node:http";
import { createReadStream } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import { server as wisp, logging } from "@mercuryworkshop/wisp-js/server";
import { makeGate } from "./gate.js";

const PORT = Number(process.env.PORT) || 4040;
// Local-only by default: this process can fetch any website for whoever reaches it.
const HOST = process.env.HOST || "127.0.0.1";

const root = fileURLToPath(new URL(".", import.meta.url));
const pkg = (p) => join(root, "node_modules", p);
const MOUNTS = [
  ["/scramjet/", pkg("@mercuryworkshop/scramjet/dist")],
  ["/controller/", pkg("@mercuryworkshop/scramjet-controller/dist")],
  ["/libcurl/", pkg("@mercuryworkshop/libcurl-transport/dist")],
  ["/epoxy/", pkg("@mercuryworkshop/epoxy-transport/dist")],
  ["/fonts/climate-crisis/", pkg("@fontsource-variable/climate-crisis/files")],
  ["/fonts/onest/", pkg("@fontsource-variable/onest/files")],
  ["/fonts/martian-mono/", pkg("@fontsource-variable/martian-mono/files")],
  ["/", join(root, "public")],
];

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".opus": "audio/ogg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".flac": "audio/flac",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "text/xml; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};
const SQUASHABLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".wasm", ".svg"]);

const br = promisify(brotliCompress);
const gz = promisify(gzip);
const squashed = new Map(); // the transports are ~2 MB of JS, so compress once and keep it

function squash(file, info, encoding) {
  const key = `${encoding}:${file}:${info.mtimeMs}`;
  if (!squashed.has(key)) {
    const job = readFile(file).then((buf) =>
      encoding === "br"
        ? br(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
        : gz(buf)
    );
    job.catch(() => squashed.delete(key));
    squashed.set(key, job);
  }
  return squashed.get(key);
}

function resolvePath(pathname) {
  for (const [prefix, dir] of MOUNTS) {
    if (!pathname.startsWith(prefix)) continue;
    const file = normalize(join(dir, pathname.slice(prefix.length) || "index.html"));
    return file.startsWith(dir + sep) ? file : null;
  }
  return null;
}

const gate = makeGate(process.env.PASSWORD, sameOrigin);

// Games are other people's code. They run without an origin, even when opened straight in a tab, so they can't
// reach bleood's files or settings. Keep this in step with the sandbox on the frame in apps/game.js.
const GAMES = join(await realpath(root), "public", "games") + sep;
const GAME_HEADERS = {
  "Content-Security-Policy": "sandbox allow-scripts allow-pointer-lock",
  "Access-Control-Allow-Origin": "*", // a page with no origin needs this to load even its own files
};

async function serve(req, res) {
  if (gate && (await gate.handle(req, res))) return;
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  if (req.url === "/games-base") {
    // where a signed-in page should load games from
    res.writeHead(200, { "Content-Type": TYPES[".json"], "Cache-Control": "no-store" }).end(JSON.stringify(gate ? gate.gamesBase() : "/games/"));
    return;
  }

  let file = null;
  try {
    file = resolvePath(decodeURIComponent(new URL(req.url, "http://x").pathname));
  } catch {
    // malformed URL: falls through to 404
  }
  const info = file && (await stat(file).catch(() => null));
  // the true path on disk, so no odd spelling of the address can dodge the sandbox
  const isGame = !!info && (await realpath(file)).startsWith(GAMES);
  if (!info?.isFile() || (req.gamesOnly && !isGame)) {
    res.writeHead(404, { "Content-Type": "text/plain" }).end("Nothing on this floe.");
    return;
  }

  const ext = extname(file);
  const etag = `"${info.size.toString(36)}-${Math.round(info.mtimeMs).toString(36)}"`;
  const headers = {
    "Content-Type": TYPES[ext] || "application/octet-stream",
    "Cache-Control": ext === ".woff2" ? "private, max-age=604800" : "private, no-cache",
    "X-Content-Type-Options": "nosniff",
    ETag: etag,
    Vary: "Accept-Encoding",
    ...(isGame && GAME_HEADERS),
  };
  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304, headers).end();
    return;
  }

  const accepts = req.headers["accept-encoding"] || "";
  const encoding = /\bbr\b/.test(accepts) ? "br" : /\bgzip\b/.test(accepts) ? "gzip" : null;
  if (encoding && SQUASHABLE.has(ext) && info.size > 1024) {
    const body = await squash(file, info, encoding);
    res.writeHead(200, { ...headers, "Content-Encoding": encoding, "Content-Length": body.length });
    res.end(req.method === "HEAD" ? undefined : body);
    return;
  }

  res.writeHead(200, { ...headers, "Content-Length": info.size });
  if (req.method === "HEAD") res.end();
  else createReadStream(file).on("error", () => res.destroy()).pipe(res);
}

const server = http.createServer((req, res) => {
  serve(req, res).catch((err) => {
    console.error(err);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});

// Loopback and private addresses stay blocked (wisp-js defaults, stated here on purpose)
// so a proxied page can't poke at this machine or the network it sits on.
logging.set_level(logging.WARN);
Object.assign(wisp.options, {
  allow_loopback_ips: false,
  allow_private_ips: false,
  allow_udp_streams: false,
  dns_result_order: "ipv4first",
});

// Only bleood's own page may open the tunnel; other sites can't borrow it.
function sameOrigin(req) {
  try {
    return new URL(req.headers.origin).host === (req.headers["x-forwarded-host"] || req.headers.host);
  } catch {
    return false;
  }
}

server.on("upgrade", (req, socket, head) => {
  if (req.url === "/wisp/" && sameOrigin(req) && (!gate || gate.signedIn(req))) wisp.routeRequest(req, socket, head);
  else socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is taken. Try: PORT=${PORT + 1} npm start`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  console.log(`bleood is afloat at http://${HOST === "127.0.0.1" ? "localhost" : HOST}:${PORT}`);
  if (!gate && HOST !== "127.0.0.1") console.warn("No PASSWORD is set: anyone who can reach this can browse through it.");
});
