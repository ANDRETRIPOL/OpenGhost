(() => {
'use strict';

// The texture of the chat's ground (Settings → Appearance, look.js): a small tile drawn once when it is picked and laid
// over the ground's colour, so any texture goes with any colour. Each is a relief of light and shade so faint that the
// words over it read as on the plain ground. Every tile joins its own edges: no seam shows where it repeats.
const DOTS = 2;
const TAU = Math.PI * 2;

// A number for a place, the same every time.
function chance(x, y, seed) {
 let h = Math.imul(x + 374761, 668265263) ^ Math.imul(y + 144665, 2246822519) ^ Math.imul(seed + 1, 3266489917);
 h = Math.imul(h ^ (h >>> 15), 2246822519);
 h = Math.imul(h ^ (h >>> 13), 3266489917);
 return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const soft = k => k * k * k * (k * (k * 6 - 15) + 10);
const mix = (a, b, k) => a + (b - a) * k;
const wrap = (n, size) => ((n % size) + size) % size;

// Smooth noise from 0 to 1 over a tile of `across` by `down` cells; x and y run from 0 to 1. The numbers of its cells are
// worked out once, when it is first asked for: a tile asks for some hundred thousand places.
function noise(across, down, seed) {
 let cells = null;
 return (x, y) => {
  if (!cells) { cells = new Float32Array(across * down); for (let k = 0; k < cells.length; k++) cells[k] = chance(k % across, Math.floor(k / across), seed); }
  const px = x * across, py = y * down, ix = Math.floor(px), iy = Math.floor(py), u = soft(px - ix), v = soft(py - iy);
  const x0 = wrap(ix, across), x1 = wrap(ix + 1, across), y0 = wrap(iy, down) * across, y1 = wrap(iy + 1, down) * across;
  return mix(mix(cells[y0 + x0], cells[y0 + x1], u), mix(cells[y1 + x0], cells[y1 + x1], u), v);
 };
}

// Smooth noise about 0 made of slopes instead of heights: its hills are round, where the other's keep to the cells.
function hills(across, down, seed) {
 let cells = null;
 return (x, y) => {
  if (!cells) { cells = new Float32Array(across * down * 2); for (let k = 0; k < across * down; k++) { const turn = chance(k % across, Math.floor(k / across), seed) * TAU; cells[k * 2] = Math.cos(turn); cells[k * 2 + 1] = Math.sin(turn); } }
  const px = x * across, py = y * down, ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy, u = soft(fx), v = soft(fy);
  const x0 = wrap(ix, across), x1 = wrap(ix + 1, across), y0 = wrap(iy, down) * across, y1 = wrap(iy + 1, down) * across;
  const p = (y0 + x0) * 2, q = (y0 + x1) * 2, r = (y1 + x0) * 2, w = (y1 + x1) * 2;
  return mix(mix(cells[p] * fx + cells[p + 1] * fy, cells[q] * (fx - 1) + cells[q + 1] * fy, u), mix(cells[r] * fx + cells[r + 1] * (fy - 1), cells[w] * (fx - 1) + cells[w + 1] * (fy - 1), u), v);
 };
}
const pulp = noise(150, 260, 2), fibre = noise(260, 130, 3), cloud = noise(90, 90, 4), warp = noise(90, 6, 6), weft = noise(6, 90, 6), wide = hills(4, 4, 9), near = hills(8, 8, 10);
const land = (x, y) => (wide(x, y) + near(x, y) * 0.22) * 7;

// size: the tile in points of the page. ink: how much light (above 0) or shade (below) lies at a place, from -1 to 1;
// x and y run from 0 to 1 over the tile, px and py count its dots.
const TEXTURES = {
 grain: { size: 160, ink: (x, y, px, py) => (chance(px, py, 1) - 0.5) * 1.5 },
 paper: { size: 260, ink: (x, y, px, py) => (pulp(x, y) - 0.5) * 0.75 + (fibre(x, y) - 0.5) * 0.75 + (cloud(x, y) - 0.5) * 0.35 + (chance(px, py, 5) - 0.5) * 0.35 },
 linen: { size: 180, ink: (x, y, px, py) => { const over = (Math.floor(px / 4) + Math.floor(py / 4)) % 2 === 0; return (over ? 0.5 : -0.35) * (0.55 + 0.9 * (over ? warp : weft)(x, y)) + (chance(px, py, 7) - 0.5) * 0.35; } },
 velvet: { size: 160, ink: (x, y, px, py) => Math.sin(x * TAU * 20) * 0.62 + (chance(px, py, 8) - 0.5) * 0.5 },
 dots: { size: 22, ink: (x, y) => Math.max(0, Math.min(1, 1.9 - Math.hypot(x - 0.5, y - 0.5) * 22)) * 1.7 },
 grid: { size: 30, ink: (x, y, px, py) => px < 1 || py < 1 ? 1 : 0 },
 contour: { size: 420, ink: (x, y) => {
  // As thick everywhere, however steep the ground: the distance to the line is measured in dots.
  const e = 1 / 840, h = land(x, y), off = Math.abs(h - Math.round(h));
  return off > 0.25 ? 0 : Math.max(0, 1.5 - off / Math.max(0.0001, Math.hypot(land(x + e, y) - h, land(x, y + e) - h)));
 } },
};
// How strong the light and the shade are, on each theme: a light ground takes shade better than light.
const STRENGTH = { dark: { light: 0.066, shade: 0.24 }, light: { light: 0.5, shade: 0.06 } };
// A drawing (dots, lines) is all of one kind: light on the dark theme, shade on the light one.
const DRAWN = new Set(['dots', 'grid', 'contour']);

// The picture is kept in the window's memory and the style only names it. Written into the style itself, its two hundred
// thousand letters were read through again whenever anything about the chat's pane changed, for some 30 ms each time.
function address(canvas) {
 const data = canvas.toDataURL();
 try {
  const text = atob(data.slice(data.indexOf(',') + 1)), bytes = new Uint8Array(text.length);
  for (let k = 0; k < text.length; k++) bytes[k] = text.charCodeAt(k);
  return URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
 } catch {
  return data;
 }
}

const made = new Map();
// The tile as a value for a background: its picture, place and size. `sample`: only a corner of it this many points
// wide, and stronger, to pick it by in the settings.
const FORCE = 2.4;
function tile(id, theme, sample = 0) {
 const texture = TEXTURES[id];
 if (!texture) return '';
 const key = `${id} ${theme} ${sample}`, force = sample ? FORCE : 1;
 if (made.has(key)) return made.get(key);
 const whole = texture.size * DOTS, side = Math.min(whole, (sample || texture.size) * DOTS), canvas = Object.assign(document.createElement('canvas'), { width: side, height: side });
 const context = canvas.getContext('2d'), image = context.createImageData(side, side), { light, shade } = STRENGTH[theme];
 for (let py = 0, k = 0; py < side; py++) for (let px = 0; px < side; px++, k += 4) {
  let ink = texture.ink(px / whole, py / whole, px, py);
  if (DRAWN.has(id)) ink = (theme === 'light' ? -1.25 : 1) * ink;
  image.data[k] = image.data[k + 1] = image.data[k + 2] = ink > 0 ? 255 : 0;
  image.data[k + 3] = Math.round(255 * Math.min(1, Math.abs(ink) * (ink > 0 ? light : shade) * force));
 }
 context.putImageData(image, 0, 0);
 const value = `url("${address(canvas)}") 0 0 / ${side / DOTS}px ${side / DOTS}px`;
 made.set(key, value);
 return value;
}

window.ChatTexture = { names: Object.keys(TEXTURES), tile, TEXTURES };
})();
