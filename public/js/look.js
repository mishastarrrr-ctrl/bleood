// How bleood looks: day or night, the scene behind the seal, and the accent colour.
import { settings, on } from "./util.js";
import { glyph } from "./icons.js";
import * as fs from "./fs.js";

export const SCENES = [["ice", "Ice"], ["dusk", "Dusk"], ["aurora", "Aurora"], ["blood", "Blood moon"], ["own", "Your picture"]];
const DARK = new Set(["dusk", "aurora", "blood"]);
/** name: [on light windows, on dark windows]. White text sits on the first in both. */
export const ACCENTS = {
  blood: ["#c4160e", "#ff6a5e"],
  teal: ["#1d6c83", "#6cc5dd"],
  moss: ["#3a6c60", "#8fd0bf"],
  mauve: ["#7a4f62", "#dba5bb"],
  ochre: ["#87600f", "#e6bd6c"],
  ink: ["#2b3642", "#c7d3de"],
};
const $ = (id) => document.getElementById(id);

export function applyLook() {
  const pick = settings.get("theme");
  const hour = new Date().getHours();
  const night = pick === "night" || (pick === "auto" && (hour < 7 || hour >= 19));
  const own = settings.get("own");
  const scene = settings.get("scene") === "own" && !fs.exists(own) ? "ice" : settings.get("scene");
  const root = document.documentElement;
  root.dataset.theme = night ? "night" : "day";
  // text on the desktop follows the scene, not the windows
  root.dataset.sky = night || DARK.has(scene) ? "dark" : scene === "own" ? "photo" : "light";
  root.dataset.backdrop = scene; // the sky above the photo, on tall screens
  $("desktop").dataset.scene = scene;
  $("desktop").classList.toggle("no-seal", !settings.get("seal"));
  const photo = $("own");
  if (scene === "own") photo.src = fs.urlOf(own);
  photo.hidden = scene !== "own";

  const [fill, bright] = ACCENTS[settings.get("accent")] || ACCENTS.blood;
  root.style.setProperty("--fill", fill);
  root.style.setProperty("--accent", night ? bright : fill);
  $("mode").innerHTML = night ? glyph.sun : glyph.moon;
  $("clock").hidden = !settings.get("clock");
}
on("settings", applyLook);
on("fs", () => settings.get("scene") === "own" && !fs.exists(settings.get("own")) && applyLook());

export function usePicture(path) {
  settings.set("own", path);
  settings.set("scene", "own");
}
