// npm run share: asks for a password, then puts a locked copy of bleood on a public Cloudflare link.
// It runs beside the normal one, so http://localhost:4040 keeps working without a password.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const PORT = process.env.SHARE_PORT || "4041";
const MIN = 8;

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
    rl._writeToOutput = () => {}; // don't echo what's typed
    rl.on("SIGINT", () => process.exit(130));
  });
}

if (!process.stdin.isTTY) {
  console.error("Run this in a terminal, so it can ask for a password.");
  process.exit(1);
}
let password = "";
for (;;) {
  password = await askHidden(`Pick a password for visitors (${MIN}+ characters, it won't show): `);
  if (password.length < MIN) console.log(`Too short. Use at least ${MIN} characters.`);
  else if ((await askHidden("Type it again: ")) !== password) console.log("Those didn't match.");
  else break;
}

const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  children.forEach((c) => c.kill());
  process.exitCode = code;
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
process.on("SIGHUP", () => stop());

const server = spawn(process.execPath, [fileURLToPath(new URL("./server.js", import.meta.url))], {
  env: { ...process.env, PASSWORD: password, PORT, HOST: "127.0.0.1" },
  stdio: ["ignore", "pipe", "inherit"],
});
children.push(server);
server.on("exit", (code) => stop(code || 0));

// Only open the tunnel once the locked server is really up on this port.
await new Promise((resolve) => server.stdout.once("data", resolve));
const tunnel = spawn("cloudflared", ["tunnel", "--url", `http://127.0.0.1:${PORT}`], { stdio: ["ignore", "ignore", "pipe"] });
children.push(tunnel);
tunnel.on("error", (err) => {
  console.error(err.code === "ENOENT" ? "cloudflared isn't installed. Run: brew install cloudflared" : err.message);
  stop(1);
});
tunnel.on("exit", (code) => {
  if (!stopping) console.error("The tunnel closed. Last messages:\n" + log.slice(-800));
  stop(code || 0);
});

let log = "";
let shown = false;
console.log("Opening the tunnel...");
tunnel.stderr.on("data", (chunk) => {
  log = (log + chunk).slice(-8000);
  const url = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(log)?.[0];
  if (shown || !url || !log.includes("Registered tunnel connection")) return;
  shown = true;
  console.log(`\nbleood is online:\n\n  ${url}\n\nVisitors need your password. Press Ctrl+C to take it offline.`);
});
