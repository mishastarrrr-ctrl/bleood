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
  folder: [1, "#d3ae6b", "#3c2c10", `<path d="M12 20h24" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" opacity=".55"/>`],
  file: [2, "#c3d2de", "#34424f", `<g ${line} opacity=".8"><path d="M15.5 18h17M15.5 24h17M15.5 30h9"/></g>`],
  image: [0, "#7ba39b", "#fff", `<circle cx="18" cy="18.5" r="3" fill="currentColor"/><path fill="currentColor" d="m11.5 34 8-9.5 5 5 5-7 7.5 11.5Z"/>`],
};

export function icon(name, size = 44) {
  const [chunk, bg, fg, glyph] = ICONS[name] || ICONS.file;
  return `<svg class="floe" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true" style="color:${fg}"><path d="${CHUNKS[chunk]}" fill="${bg}"/>${glyph}</svg>`;
}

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
  search: g("m10.7 10.7 3 3", '<circle cx="7" cy="7" r="4.3"/>'),
};
