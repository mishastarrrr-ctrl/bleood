// Everything that makes sound: songs from Files, background ambience, and the seal.
// It outlives the music window, so closing that doesn't stop the song.
import { settings, emit, on, toast } from "./util.js";
import * as fs from "./fs.js";

const audio = new Audio();
let ctx = null;
let master = null;
let meter = null;

/** Browsers only allow sound after a click, so the graph is built on first use. */
function wake() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    meter = ctx.createAnalyser();
    meter.fftSize = 512;
    meter.smoothingTimeConstant = 0.78;
    master.gain.value = settings.get("volume");
    ctx.createMediaElementSource(audio).connect(master);
    master.connect(meter).connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}
on("settings", (key) => {
  if (key === "volume" && master) master.gain.setTargetAtTime(settings.get("volume"), ctx.currentTime, 0.02);
});

/* ---------- songs ---------- */
export const songs = () => fs.allFiles().filter((p) => fs.kindOf(p) === "audio")
  .sort((a, b) => fs.base(a).localeCompare(fs.base(b), undefined, { numeric: true }));

export const player = {
  path: null,
  shuffle: false,
  get playing() { return !audio.paused; },
  get time() { return audio.currentTime; },
  get length() { return Number.isFinite(audio.duration) ? audio.duration : 0; },
  async play(path = player.path || songs()[0]) {
    if (!path) return;
    wake();
    if (path !== player.path) {
      player.path = path;
      audio.src = fs.urlOf(path);
      tagsOf(path).then((t) => {
        if (player.path !== path || !("mediaSession" in navigator)) return;
        navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, artwork: t.art ? [{ src: t.art }] : [] });
      });
    }
    try {
      await audio.play();
    } catch (err) {
      if (err.name !== "AbortError") toast(`${fs.base(path)} won't play in this browser.`);
    }
    emit("player");
  },
  pause() { audio.pause(); },
  toggle() { return player.playing ? player.pause() : player.play(); },
  seek(to) { audio.currentTime = to; emit("player"); },
  skip(step) {
    const all = songs();
    if (!all.length) return;
    if (step < 0 && audio.currentTime > 3) return player.seek(0);
    const at = all.indexOf(player.path);
    let next = (at + step + all.length) % all.length;
    if (player.shuffle && all.length > 1) do next = Math.floor(Math.random() * all.length); while (next === at);
    return player.play(all[next]);
  },
};
for (const name of ["play", "pause", "loadedmetadata"]) audio.addEventListener(name, () => emit("player"));
audio.addEventListener("ended", () => {
  const all = songs();
  // stop after the last song, unless shuffling
  if (player.shuffle || all.indexOf(player.path) < all.length - 1) player.skip(1);
  else emit("player");
});
on("fs", () => {
  if (!player.path || fs.exists(player.path)) return;
  audio.pause();
  audio.removeAttribute("src");
  player.path = null;
  emit("player");
});
if ("mediaSession" in navigator) {
  navigator.mediaSession.setActionHandler("previoustrack", () => player.skip(-1));
  navigator.mediaSession.setActionHandler("nexttrack", () => player.skip(1));
}

/** How loud each of n bands is, 0 to 1. */
export function levels(n) {
  if (!meter) return new Array(n).fill(0);
  const bins = new Uint8Array(meter.frequencyBinCount);
  meter.getByteFrequencyData(bins);
  return Array.from({ length: n }, (_, i) => {
    // low notes get fewer bins, the way ears hear them
    const from = Math.floor(1.5 + 150 * (i / n) ** 1.8);
    const to = Math.max(from + 1, Math.floor(1.5 + 150 * ((i + 1) / n) ** 1.8));
    let sum = 0;
    for (let k = from; k < to; k++) sum += bins[k];
    return Math.min(1, (sum / (to - from) / 255) * (0.85 + (i / n) * 0.5));
  });
}

/* ---------- titles and covers from ID3v2 tags ---------- */
const tags = new Map();
export function tagsOf(path) {
  const key = `${path}:${fs.info(path)?.mtime}`;
  if (!tags.has(key)) tags.set(key, readTags(path).catch(() => ({})).then((t) => ({ title: fs.base(path).replace(/\.\w+$/, ""), artist: "", art: "", ...t })));
  return tags.get(key);
}
async function readTags(path) {
  const blob = fs.blobOf(path);
  const top = new Uint8Array(await blob.slice(0, 10).arrayBuffer());
  if (String.fromCharCode(...top.slice(0, 3)) !== "ID3" || top[3] < 3) return {};
  const synch = (b, i) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
  const b = new Uint8Array(await blob.slice(10, 10 + synch(top, 6)).arrayBuffer());
  const decode = (bytes) => new TextDecoder(["latin1", "utf-16", "utf-16be", "utf-8"][bytes[0]] || "utf-8").decode(bytes.subarray(1)).replace(/\0+$/, "").split("\0")[0].trim();
  const out = {};
  for (let i = 0; i + 10 < b.length && b[i]; ) {
    const id = String.fromCharCode(...b.slice(i, i + 4));
    const size = top[3] === 4 ? synch(b, i + 4) : ((b[i + 4] << 24) | (b[i + 5] << 16) | (b[i + 6] << 8) | b[i + 7]) >>> 0;
    const body = b.subarray(i + 10, i + 10 + size);
    if (id === "TIT2") out.title = decode(body) || undefined;
    if (id === "TPE1") out.artist = decode(body);
    if (id === "APIC") {
      const mimeEnd = body.indexOf(0, 1);
      const wide = body[0] === 1 || body[0] === 2;
      let at = mimeEnd + 2;
      while (at < body.length && !(body[at] === 0 && (!wide || body[at + 1] === 0))) at += wide ? 2 : 1;
      out.art = URL.createObjectURL(new Blob([body.slice(at + (wide ? 2 : 1))], { type: new TextDecoder().decode(body.subarray(1, mimeEnd)) }));
    }
    i += 10 + size;
  }
  if (!out.title) delete out.title;
  return out;
}

/* ---------- ambience: filtered noise that breathes ---------- */
// gains are set so each peaks near half of full scale, leaving room to mix them
const AMBIENCE = {
  waves: { name: "Waves", type: "lowpass", freq: 520, q: 0.4, gain: 0.15, sway: [0.09, 0.11, 260] },
  wind: { name: "Blizzard", type: "bandpass", freq: 640, q: 1.6, gain: 1.4, sway: [0.13, 0.55, 330] },
  deep: { name: "Under the ice", type: "lowpass", freq: 130, q: 1.2, gain: 0.24, sway: [0.05, 0.055, 40] },
};
export const ambience = {
  all: Object.entries(AMBIENCE).map(([id, a]) => [id, a.name]),
  on: new Map(),
  toggle(id) {
    const running = ambience.on.get(id);
    if (running) {
      running.out.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      setTimeout(() => running.parts.forEach((p) => p.stop()), 1600);
      ambience.on.delete(id);
    } else {
      const c = wake();
      const { type, freq, q, gain, sway } = AMBIENCE[id];
      const noise = c.createBuffer(2, c.sampleRate * 6, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = noise.getChannelData(ch);
        let brown = 0;
        for (let i = 0; i < data.length; i++) data[i] = (brown = (brown + (Math.random() * 2 - 1) * 0.06) / 1.004) * 1.4;
        // fold the end into the start so the loop has no click
        const fade = c.sampleRate / 2;
        for (let i = 0; i < fade; i++) data[i] = data[i] * (i / fade) + data[data.length - fade + i] * (1 - i / fade);
      }
      const source = c.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      source.loopEnd = 5.5;
      const filter = Object.assign(c.createBiquadFilter(), { type });
      filter.frequency.value = freq;
      filter.Q.value = q;
      const swell = c.createGain();
      swell.gain.value = gain;
      const lfo = c.createOscillator();
      lfo.frequency.value = sway[0];
      const depth = c.createGain();
      depth.gain.value = sway[1];
      const bend = c.createGain();
      bend.gain.value = sway[2];
      const out = c.createGain();
      out.gain.value = 0;
      out.gain.setTargetAtTime(1, c.currentTime, 0.5);
      lfo.connect(depth).connect(swell.gain);
      lfo.connect(bend).connect(filter.frequency);
      source.connect(filter).connect(swell).connect(out).connect(master);
      source.start();
      lfo.start();
      ambience.on.set(id, { out, parts: [source, lfo] });
    }
    emit("player");
  },
};

/** "Arf." Two short formant yelps, a little different each time. */
export function bark() {
  const c = wake();
  const pitch = 0.9 + Math.random() * 0.3;
  for (const [i, delay] of (Math.random() < 0.5 ? [0] : [0, 0.21]).entries()) {
    const t = c.currentTime + delay + 0.01;
    const voice = c.createOscillator();
    voice.type = "sawtooth";
    voice.frequency.setValueAtTime(260 * pitch, t);
    voice.frequency.exponentialRampToValueAtTime((i ? 430 : 480) * pitch, t + 0.05);
    voice.frequency.exponentialRampToValueAtTime(210 * pitch, t + 0.17);
    const mouth = Object.assign(c.createBiquadFilter(), { type: "bandpass" });
    mouth.Q.value = 2.4;
    mouth.frequency.setValueAtTime(600, t);
    mouth.frequency.linearRampToValueAtTime(1250, t + 0.06);
    mouth.frequency.linearRampToValueAtTime(520, t + 0.17);
    const loud = c.createGain();
    loud.gain.setValueAtTime(0.0001, t);
    loud.gain.exponentialRampToValueAtTime(1.6, t + 0.025);
    loud.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    voice.connect(mouth).connect(loud).connect(master);
    voice.start(t);
    voice.stop(t + 0.2);
  }
}
