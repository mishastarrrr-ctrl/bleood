import { kindOf } from "./fs.js";

// App icons are little ice floes: four irregular chunks, one glyph each.
const CHUNKS = [
  "M13 5.5 33 3.6c4.6-.4 7.6 1.6 8.6 6L44.2 31c.5 5-1.4 8.5-5.8 9.9L16.5 44.3c-4.8.8-8.4-1.3-9.6-5.9L4 15.8C3.3 10 7 6.2 13 5.5Z",
  "M15.5 4 35.8 6.2c4.9.7 8 3.9 7.9 8.8L42 35.3c-.6 5-3.5 7.9-8.5 8.1L12.3 42c-4.8-.5-7.7-3.5-7.9-8.2L6 12.6C6.5 7 10 3.6 15.5 4Z",
  "M11.7 7 30.6 3.5c5-.8 8.9 1.3 10.4 6l3.4 19.3c.9 5.3-1.2 9.3-6.2 11L18.3 44.2c-5.2 1-9.3-1-10.9-6L3.8 17.7C3 12.3 6 8.2 11.7 7Z",
  "M14 4.3 36.5 4.9c4.7.4 7.3 3 7.4 7.6L43.3 34c-.4 5.2-3.3 8.7-8.3 9.2l-20.7.6c-5.4 0-9-3-9.7-8.2L4.2 14C4.3 8.2 8 4.3 14 4.3Z",
];
const line = 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"';

const ICONS = {
  browser: [0, "#c4160e", "#fff", `<g ${line}><circle cx="24" cy="24" r="10.5"/><path d="M13.5 24h21M24 13.5c3.8 3 5.2 6.6 5.2 10.5S27.8 31.5 24 34.5c-3.8-3-5.2-6.6-5.2-10.5s1.4-7.5 5.2-10.5Z"/></g>`],
  files: [1, "#d3ae6b", "#3c2c10", `<path fill="currentColor" d="M12.5 17.2c0-1.8 1.2-3 3-3h5.2c1 0 1.8.4 2.4 1.2l1.3 1.7h8.1c1.9 0 3 1.2 3 3v10.8c0 1.9-1.2 3.1-3 3.1h-17c-1.8 0-3-1.2-3-3Z"/><path d="M12.5 22h23" stroke="#d3ae6b" stroke-width="1.8"/>`],
  notes: [2, "#f7fafc", "#8a6673", `<g ${line}><path d="M15 16.5h18M15 23h18M15 29.5h10"/></g>`],
  terminal: [3, "#323e4b", "#4fdcd8", `<g ${line}><path d="m14.5 17 6.5 6.5-6.5 6.5M25 31h9"/></g>`],
  paint: [0, "#7ba39b", "#102a26", `<path fill="currentColor" d="M34.7 12.9c1.3 1.2 1.2 2.8.2 4.2L26.6 28l-4.4-3.7L31 13.5c1-1.3 2.5-1.7 3.7-.6ZM20.7 26l4.2 3.6c.5 4.2-3.5 7.2-11.6 5.2 2.5-1.4 2.3-3 2.8-5 .6-2.5 2.3-3.9 4.6-3.8Z"/>`],
  calc: [1, "#8d6f7c", "#fff", `<g ${line}><path d="M18 13.5v7M14.5 17h7M27 17h7M15.5 28.5l5 5M20.5 28.5l-5 5M27 29h7M27 33.5h7"/></g>`],
  fish: [2, "#5b93a8", "#fff", `<path fill="currentColor" d="M12 24c3.6-5.3 8-7.7 12.7-7.7 3.1 0 5.7 1.3 7.8 3.6l4.4-3.8c-.7 5.2-.7 10.6 0 15.8l-4.4-3.8c-2.1 2.3-4.7 3.6-7.8 3.6C20 31.7 15.6 29.3 12 24Z"/><circle cx="19" cy="22.8" r="1.7" fill="#5b93a8"/>`],
  settings: [3, "#a9b8c5", "#1c2229", `<g ${line}><path d="M13.5 18h9M31 18h3.5M13.5 30h3M25 30h9.5"/><circle cx="26.7" cy="18" r="3.4"/><circle cx="20.7" cy="30" r="3.4"/></g>`],
  music: [1, "#54323f", "#ff6a5e", `<g ${line}><path d="M19 31V16.5l13-2.6V28"/></g><ellipse cx="16.2" cy="31.2" rx="3.7" ry="3.1" fill="currentColor"/><ellipse cx="29.2" cy="28.4" rx="3.7" ry="3.1" fill="currentColor"/>`],
  thinice: [3, "#cfe6ee", "#1d5f74", `<path d="M20 12.5v20" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="m21 13 12.5 4.8L21 23.5Z" fill="#c4160e"/><path d="M12 34.5c3-2.4 6-2.4 9 0s6 2.4 9 0 4.5-2.2 6-1.4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`],
  games: [2, "#8fd6d5", "#1c2229", `<path fill="currentColor" d="M10.5 36.8c1-1.7 2.6-2.4 4.6-2.2 2.2-1.5 4.1-4 5.2-7.6 1-3.5 1.7-7.1 5.2-8.4 2.2-.8 4.4-.3 6 .8l3.3.9c1 .3 1 1.6.1 2l-3.6 1.6c.8 3 .7 6-.5 8.7l3.6 3.6c.7.8.1 1.9-.9 1.8l-5.5-.7c-3.3 1.5-9.3 1.6-13.3.6-1.5.9-2.8 1.2-4.1.7-.6-.2-.6-1.1-.1-1.8Z"/><circle cx="28.3" cy="20.9" r="1.1" fill="#8fd6d5"/><circle cx="34.8" cy="14.3" r="4.8" fill="#c4160e"/><path d="M31.2 13c2.4.9 4.8.9 7.2 0" fill="none" stroke="#fff" stroke-width="1.5"/>`],
  viewer: [0, "#5b93a8", "#fff", `<circle cx="18" cy="18.5" r="3" fill="currentColor"/><path fill="currentColor" d="m11.5 34 8-9.5 5 5 5-7 7.5 11.5Z"/>`],
  trash: [2, "#8b9aa8", "#fff", `<g ${line}><path d="M14.5 17.5h19M20.5 17.5v-3h7v3M17 17.5l1.2 17h11.6l1.2-17M22 22.5v7M26 22.5v7"/></g>`],
  audio: [1, "#8d6f7c", "#fff", `<g ${line}><path d="M20 31V17l11-2.4v13.8"/></g><circle cx="17" cy="31" r="3.2" fill="currentColor"/><circle cx="28" cy="28.6" r="3.2" fill="currentColor"/>`],
  video: [3, "#323e4b", "#fff", `<path fill="currentColor" d="M19 15.6v16.8c0 1 1 1.5 1.9 1l13.6-8.4c.8-.5.8-1.5 0-2L20.9 14.6c-.9-.5-1.9 0-1.9 1Z"/>`],
  pdf: [0, "#c4160e", "#fff", `<g ${line}><path d="M16 14.5h16M16 20.5h16M16 26.5h16M16 32.5h8"/></g>`],
  page: [1, "#5b93a8", "#fff", `<g ${line}><path d="m19 17-7 7 7 7M29 17l7 7-7 7"/></g>`],
  other: [3, "#aebbc6", "#34424f", `<g ${line}><path d="M24 14v3M24 21v3M24 28v6"/></g>`],
  folder: [1, "#d3ae6b", "#3c2c10", `<path d="M12 20h24" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" opacity=".55"/>`],
  file: [2, "#c3d2de", "#34424f", `<g ${line} opacity=".8"><path d="M15.5 18h17M15.5 24h17M15.5 30h9"/></g>`],
  image: [0, "#7ba39b", "#fff", `<circle cx="18" cy="18.5" r="3" fill="currentColor"/><path fill="currentColor" d="m11.5 34 8-9.5 5 5 5-7 7.5 11.5Z"/>`],
};

ICONS.game = ICONS.games;

export function icon(name, size = 44) {
  const [chunk, bg, fg, glyph] = ICONS[name] || ICONS.file;
  return `<svg class="floe" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true" style="color:${fg}"><path d="${CHUNKS[chunk]}" fill="${bg}"/>${glyph}</svg>`;
}

/** The icon for something in Files. */
export const fileIcon = (path, size) => icon({ dir: "folder", text: "file" }[kindOf(path)] || kindOf(path), size);

/** A plain chunk with a letter, for sites without a favicon. */
export function letterTile(letter, seed, size = 44) {
  const colours = [["#c4160e", "#fff"], ["#d3ae6b", "#3c2c10"], ["#7ba39b", "#102a26"], ["#8d6f7c", "#fff"], ["#5b93a8", "#fff"], ["#20262e", "#4fdcd8"]];
  let n = 0;
  for (const c of seed) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const [bg, fg] = colours[n % colours.length];
  const safe = /[a-z0-9]/i.test(letter) ? letter.toUpperCase() : "~";
  return `<svg class="floe" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><path d="${CHUNKS[n % 4]}" fill="${bg}"/><text x="24" y="31.5" text-anchor="middle" font-size="21" font-weight="700" fill="${fg}">${safe}</text></svg>`;
}

const g = (d, extra = "") => `<svg class="glyph" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/>${extra}</svg>`;
export const glyph = {
  close: g("m4 4 8 8M12 4l-8 8"),
  max: g("M3.5 3.5h9v9h-9Z"),
  restore: g("M3 6h7v7H3ZM6 6V3h7v7h-3"),
  min: g("M3.5 11.5h9"),
  back: g("M9.8 3.2 5 8l4.8 4.8"),
  forward: g("M6.2 3.2 11 8l-4.8 4.8"),
  reload: g("M12.8 8.4A4.9 4.9 0 1 1 11.2 4.5M11.6 1.9v3h-3"),
  home: g("M2.8 7.6 8 3l5.2 4.6M4.3 6.6V13h7.4V6.6"),
  plus: g("M8 3.2v9.6M3.2 8h9.6"),
  star: g("m8 2.2 1.8 3.7 4 .6-2.9 2.8.7 4L8 11.4l-3.6 1.9.7-4L2.2 6.5l4-.6Z"),
  more: g("", '<g fill="currentColor" stroke="none"><circle cx="3.2" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="12.8" cy="8" r="1.3"/></g>'),
  up: g("M8 13V3.5M4 7.2 8 3.2l4 4"),
  sun: g("M8 1.5v1M8 13.5v1M1.5 8h1M13.5 8h1M3.4 3.4l.7.7M11.9 11.9l.7.7M3.4 12.6l.7-.7M11.9 4.1l.7-.7", '<circle cx="8" cy="8" r="2.9"/>'),
  moon: g("M13 9.6A5.6 5.6 0 0 1 6.4 3a5.6 5.6 0 1 0 6.6 6.6Z"),
  grid: g("M2.8 3.2h4.2v4H2.8ZM9 3.2h4.2v4H9ZM2.8 8.9h4.2v4H2.8ZM9 8.9h4.2v4H9Z"),
  play: g("M5.2 3.4v9.2l7.4-4.6Z"),
  pause: g("M5.5 3.5v9M10.5 3.5v9"),
  next: g("M4 3.8v8.4L10.2 8ZM12 3.8v8.4"),
  prev: g("M12 3.8v8.4L5.8 8ZM4 3.8v8.4"),
  shuffle: g("M2.5 4.5h2.2l5.6 7h3M2.5 11.5h2.2l1.5-1.9M8.7 6.5l1.6-2h3M11.7 2.8l1.8 1.7-1.8 1.7M11.7 9.8l1.8 1.7-1.8 1.7"),
  sound: g("M2.8 6.3v3.4h2.3l3.2 2.7V3.6L5.1 6.3ZM10.8 5.8a3.2 3.2 0 0 1 0 4.4M12.6 4a5.7 5.7 0 0 1 0 8"),
  quiet: g("M2.8 6.3v3.4h2.3l3.2 2.7V3.6L5.1 6.3ZM11 6.3l3 3.4M14 6.3l-3 3.4"),
  shield: g("M8 1.9 13 3.7v4c0 3-2 5.2-5 6.4-3-1.2-5-3.4-5-6.4v-4Z"),
  down: g("M8 2.8v7M4.7 6.9 8 10.2l3.3-3.3M3.2 13.2h9.6"),
  out: g("M9.5 3h3.5v3.5M12.8 3.2 7.5 8.5M6.5 4H3.2v8.8H12V9.5"),
  full: g("M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3"),
  info: g("M8 7.3v3.9", '<circle cx="8" cy="8" r="5.7"/><circle cx="8" cy="4.9" r=".9" fill="currentColor" stroke="none"/>'),
  search: g("m10.7 10.7 3 3", '<circle cx="7" cy="7" r="4.3"/>'),
};
