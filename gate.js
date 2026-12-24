// Optional password gate. Off unless PASSWORD is set; then nothing but the login page is served without it.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";

const COOKIE = "bleood_session";
const DAYS = 7;
const GAME_HOURS = 24;
const WINDOW = 10 * 60 * 1000;
const TRIES_EACH = 8; // wrong guesses per visitor per window
const TRIES_ALL = 100; // and for everyone together, in case someone guesses from many addresses

// What the login page itself needs.
const OPEN = new Set(["/img/logo.png", "/img/seal.webp", "/img/icon.png", "/fonts/onest/onest-latin-wght-normal.woff2"]);

const page = new URL("./public/login.html", import.meta.url);
const digest = (text) => createHash("sha256").update(text).digest();

export function makeGate(password, sameOrigin) {
  if (!password) return null;
  const want = digest(password);
  const secret = randomBytes(32); // new every start, so restarting signs everyone out
  const sign = (text) => createHmac("sha256", secret).update(text).digest("base64url");
  let misses = [];

  /** Is this "expires.signature" one of ours, made for this purpose, and still good? */
  function valid(pass, purpose = "") {
    const [expires, mark] = (pass || "").split(".");
    if (!mark || !(Number(expires) > Date.now())) return false;
    const a = Buffer.from(mark);
    const b = Buffer.from(sign(purpose + expires));
    return a.length === b.length && timingSafeEqual(a, b);
  }
  const signedIn = (req) =>
    valid((req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1));

  // Games run without an origin, so browsers leave the cookie off everything they load. A signed-in page
  // gets a pass to put in the address instead. It only opens files in public/games, and it runs out.
  const GAMES = "/games/~";
  function gamesBase() {
    const expires = String(Date.now() + GAME_HOURS * 36e5);
    return `${GAMES}${expires}.${sign("games:" + expires)}/`;
  }
  function gamePass(req, path) {
    if (!path.startsWith(GAMES)) return false;
    const end = path.indexOf("/", GAMES.length);
    if (end < 0 || !valid(path.slice(GAMES.length, end), "games:")) return false;
    req.url = "/games" + path.slice(end);
    req.gamesOnly = true; // server.js refuses anything that turns out to be elsewhere
    return true;
  }

  // The tunnel is the only way in from outside, and Cloudflare sets this header itself.
  const visitor = (req) => req.headers["cf-connecting-ip"] || req.socket.remoteAddress;

  async function show(res, status, message = "") {
    const html = (await readFile(page, "utf8")).replace("{{message}}", message);
    res.writeHead(status, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
    }).end(html);
  }

  async function login(req, res) {
    if (!sameOrigin(req)) return show(res, 403, "That didn't come from this page. Try again.");
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096) return res.writeHead(413, { Connection: "close" }).end();
    }
    const now = Date.now();
    const who = visitor(req);
    misses = misses.filter((m) => now - m.at < WINDOW);
    if (misses.length >= TRIES_ALL || misses.filter((m) => m.who === who).length >= TRIES_EACH) {
      return show(res, 429, "Too many wrong guesses. Wait 10 minutes, then try again.");
    }
    if (!timingSafeEqual(digest(new URLSearchParams(body).get("password") || ""), want)) {
      misses.push({ who, at: now });
      return show(res, 401, "That's not the password.");
    }
    const expires = String(now + DAYS * 864e5);
    const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
    res.writeHead(303, {
      Location: "/",
      "Cache-Control": "no-store",
      "Set-Cookie": `${COOKIE}=${expires}.${sign(expires)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; SameSite=Lax${secure}`,
    }).end();
  }

  return {
    signedIn,
    gamesBase,
    /** Deals with the request and returns true, or returns false to let it through. */
    async handle(req, res) {
      const path = req.url.split("?")[0];
      if (path === "/login" && req.method === "POST") return await login(req, res), true;
      if (gamePass(req, path) || signedIn(req) || OPEN.has(path)) return false;
      if ((req.headers.accept || "").includes("text/html")) await show(res, 401);
      else res.writeHead(401, { "Content-Type": "text/plain", "Cache-Control": "no-store" }).end("Sign in first.");
      return true;
    },
  };
}
