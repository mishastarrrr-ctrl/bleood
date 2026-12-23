import { h, settings, sizeOf, emit } from "../util.js";
import { bark } from "../player.js";
import { openWindow } from "../wm.js";
import { APPS, launch, openPath, openUrl } from "../apps.js";
import { fetchRaw, net } from "../proxy.js";
import { toUrl } from "../web.js";
import { solve } from "./calc.js";
import * as fs from "../fs.js";

const SEAL = String.raw`
     .-~~~~~-.
   /{ { } } } }\
  { { o } } o } }
  {(   \_v_/   )}
   \{         }/
  __/         \__
 (___\_______/___)`;

export default ({ cwd: from } = {}) => {
  let cwd = from && fs.isDir(from) ? from : "/";
  const past = [];
  let at = 0;
  const began = Date.now();
  const out = h("div.term-out");
  const prompt = h("span.term-prompt");
  const input = h("input", { "aria-label": "Command", spellcheck: false, autocomplete: "off", autocapitalize: "off" });
  const screen = h("div.term", { onclick: () => !String(getSelection()) && input.focus() }, out, h("label.term-line", prompt, input));

  const print = (text, cls = "") => {
    out.append(h("pre", { className: cls }, text));
    screen.scrollTop = screen.scrollHeight;
  };
  const place = () => (prompt.textContent = `${cwd === "/" ? "~" : "~" + cwd} $`);
  const need = (value, what) => { if (!value) throw new Error(`Which ${what}?`); return value; };
  const file = (name) => {
    const path = fs.resolve(cwd, need(name, "file"));
    if (!fs.exists(path)) throw new Error(`No such file: ${name}`);
    return path;
  };

  const COMMANDS = {
    help: ["list commands", () => Object.entries(COMMANDS).map(([k, [about]]) => k.padEnd(10) + about).join("\n")],
    ls: ["list a folder", ([p]) => {
      const dir = fs.resolve(cwd, p);
      if (!fs.isDir(dir)) throw new Error(`Not a folder: ${p}`);
      return fs.list(dir).map((n) => (n.type === "dir" ? n.name + "/" : n.name)).join("\n");
    }],
    cd: ["change folder", ([p]) => {
      const dir = fs.resolve(cwd, p || "/");
      if (!fs.isDir(dir)) throw new Error(`Not a folder: ${p}`);
      cwd = dir;
      place();
      emit("session");
    }],
    pwd: ["show this folder", () => cwd],
    cat: ["print a file", ([p]) => {
      const path = file(p);
      return fs.isText(path) ? fs.read(path) : `(${fs.kindOf(path)}, ${sizeOf(fs.bytesOf(path))}; try: open)`;
    }],
    echo: ["print, or write with > file", (args) => args.join(" ")],
    touch: ["make an empty file", ([p]) => { const path = fs.resolve(cwd, need(p, "file")); if (!fs.exists(path)) fs.write(path, ""); }],
    mkdir: ["make a folder", ([p]) => fs.mkdir(fs.resolve(cwd, need(p, "folder")))],
    mv: ["move or rename", ([a, b]) => {
      const from = file(a);
      const to = fs.resolve(cwd, need(b, "destination"));
      fs.move(from, fs.isDir(to) ? fs.join(to, fs.base(from)) : to);
    }],
    rm: ["move to Trash (-r for folders)", (args) => {
      const path = file(args.find((a) => !a.startsWith("-")));
      if (fs.isDir(path) && !args.some((a) => /^-\w*r/.test(a))) throw new Error("That's a folder. Use rm -r to take it and everything inside.");
      fs.trash(path);
    }],
    play: ["play a song", ([p]) => { launch("music", { play: p ? file(p) : undefined }); }],
    open: ["open an app or file", ([p]) => {
      const app = APPS.find((a) => [a.id, a.name.toLowerCase()].includes(need(p, "app or file").toLowerCase()));
      if (app) launch(app.id);
      else openPath(file(p));
    }],
    browse: ["open a site, or search", (args) => { openUrl(toUrl(need(args.join(" "), "site"))); }],
    curl: ["fetch a page through the proxy", async ([p]) => {
      const { status, type, blob } = await fetchRaw(toUrl(need(p, "address")));
      const body = /text|json|xml|javascript/.test(type) ? (await blob.text()).slice(0, 4000) : `(${blob.size} bytes)`;
      return `${status} ${type}\n${body}${blob.size > 4000 ? "\n…" : ""}`;
    }],
    calc: ["work out a sum", (args) => String(solve(need(args.join(""), "sum")))],
    theme: ["day, night or auto", ([t]) => {
      if (!["day", "night", "auto"].includes(t)) throw new Error("Pick day, night or auto.");
      settings.set("theme", t);
    }],
    scene: ["ice, dusk, aurora or blood", ([s]) => {
      if (!["ice", "dusk", "aurora", "blood"].includes(s)) throw new Error("Pick ice, dusk, aurora or blood.");
      settings.set("scene", s);
    }],
    snow: ["on or off", ([s]) => { settings.set("snow", s ? s === "on" : !settings.get("snow")); }],
    date: ["show the date", () => new Date().toString()],
    seal: ["summon the seal", () => { bark(); return SEAL.slice(1); }],
    about: ["about this system", () => `${SEAL.slice(1)}\n\nbleood 2.0\nproxy     Scramjet ${globalThis.$scramjet?.versionInfo?.version ?? ""} (${{ on: "online", off: "offline", wait: "connecting" }[net.state]})\ntransport ${settings.get("transport")}\nfiles     ${fs.allFiles().length}\nuptime    ${Math.round((Date.now() - began) / 1000)}s in this window`],
    history: ["past commands", () => past.join("\n")],
    clear: ["clear the screen", () => { out.replaceChildren(); }],
    exit: ["close the terminal", () => { win.close(); }],
  };

  async function run(line) {
    print(`${prompt.textContent} ${line}`, "typed");
    if (!line.trim()) return;
    past.push(line);
    at = past.length;
    // words, with quotes kept together; a trailing "> file" or ">> file" redirects
    const words = [...line.matchAll(/"([^"]*)"|'([^']*)'|(>>?)|([^\s>]+)/g)].map((m) => ({ text: m[1] ?? m[2] ?? m[3] ?? m[4], op: !!m[3] }));
    const cut = words.findIndex((w) => w.op);
    const args = (cut < 0 ? words : words.slice(0, cut)).map((w) => w.text);
    const name = args.shift();
    try {
      const command = Object.hasOwn(COMMANDS, name) && COMMANDS[name];
      if (!command) throw new Error(`${name}: command not found. Type help for a list.`);
      input.disabled = true;
      const result = await command[1](args);
      if (cut >= 0) {
        const path = fs.resolve(cwd, need(words[cut + 1]?.text, "file"));
        if (fs.exists(path) && !fs.isText(path)) throw new Error(`${fs.base(path)} isn't text.`);
        fs.write(path, (words[cut].text === ">>" ? fs.read(path) : "") + (result ?? "") + "\n");
      } else if (result) print(result);
    } catch (err) {
      print(err.message, "bad");
    }
    input.disabled = false;
    input.focus();
  }

  input.onkeydown = (e) => {
    if (e.key === "Enter") {
      const line = input.value;
      input.value = "";
      run(line);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      at = Math.max(0, Math.min(past.length, at + (e.key === "ArrowUp" ? -1 : 1)));
      input.value = past[at] ?? "";
    } else if (e.key === "Tab") {
      e.preventDefault();
      const [, head, stub] = /^(.*?)([^\s]*)$/.exec(input.value);
      const dir = fs.resolve(cwd, stub.includes("/") ? stub.slice(0, stub.lastIndexOf("/") + 1) : "");
      const leaf = stub.slice(stub.lastIndexOf("/") + 1);
      const pool = head ? fs.list(dir).map((n) => n.name + (n.type === "dir" ? "/" : "")) : Object.keys(COMMANDS);
      const hits = pool.filter((n) => n.startsWith(leaf));
      if (hits.length === 1) input.value = head + stub.slice(0, stub.length - leaf.length) + hits[0];
      else if (hits.length) print(hits.join("  "));
    } else if (e.key.toLowerCase() === "l" && e.ctrlKey) {
      e.preventDefault();
      out.replaceChildren();
    }
  };
  place();
  print("bleood 2.0. Type help to see what you can do.");
  const win = openWindow({ app: "terminal", title: "Terminal", w: 620, h: 400, content: screen });
  win.keep = () => ({ cwd });
  win.on("focus", () => input.focus());
  input.focus();
  return win;
};
