// Snow over the ice, behind every window. Stops costing anything when nobody can see it.
import { settings, on, calm } from "./util.js";
import { windows } from "./wm.js";

const canvas = document.getElementById("snow");
const g = canvas.getContext("2d");
let flakes = [];
let raf = 0;
let last = 0;
let wind = 0;

function size() {
  const dpr = Math.min(1.5, devicePixelRatio || 1);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const count = Math.min(150, Math.round((innerWidth * innerHeight) / 9000));
  flakes = Array.from({ length: count }, () => flake(Math.random() * innerHeight));
}
function flake(y = -8) {
  const depth = Math.random() ** 1.7; // mostly far away, a few close
  return { x: Math.random() * (innerWidth + 120) - 60, y, r: 0.8 + depth * 2.6, v: 22 + depth * 62, sway: Math.random() * 7, a: 0.45 + depth * 0.45 };
}
const covered = () => windows().some((w) => w.max && !w.minimized);
const wanted = () => settings.get("snow") && !calm() && !document.hidden && !covered();

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.06, (now - last) / 1000);
  if (dt < 0.022) return; // about 40 a second is plenty for snow
  last = now;
  wind = Math.sin(now / 9000) * 16 + Math.sin(now / 3700) * 7;
  g.clearRect(0, 0, innerWidth, innerHeight);
  g.fillStyle = "#fff";
  for (const f of flakes) {
    f.y += f.v * dt;
    f.x += (wind * (f.r / 2) + Math.sin(now / 900 + f.sway) * 9) * dt;
    if (f.y > innerHeight + 8 || f.x < -70 || f.x > innerWidth + 70) Object.assign(f, flake());
    g.globalAlpha = f.a;
    g.beginPath();
    g.arc(f.x, f.y, f.r, 0, 7);
    g.fill();
  }
}
function check() {
  const go = wanted();
  if (go && !raf) {
    last = performance.now();
    raf = requestAnimationFrame(frame);
  } else if (!go && raf) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  canvas.hidden = !settings.get("snow") || calm();
}
export function startWeather() {
  size();
  check();
  addEventListener("resize", size);
  document.addEventListener("visibilitychange", check);
  on("settings", check);
  on("windows", check);
}
