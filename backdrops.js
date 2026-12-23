(() => {
'use strict';

// Pictures of the user's own under the chat (Settings → Appearance → Chat picture, settings-appearance.js). The user
// adds as many as LIMIT.most, picks one for each theme, or none; until one is picked the chat looks as it always did.
// A picture is kept made fit for a screen (its longer side at most LIMIT.side) in the app's store on the disk, with a
// small square of it for the list in the settings. Under the chat it lies behind a veil of the chat's own ground, so
// the agent's words read on any photo; a picture comes in out of the ground and goes back into it.
const KEY = 'openghost.backdrop';
const INDEX = 'backdrops/index';
const LIMIT = { most: 12, side: 2560, thumb: 120, quality: 0.86, thumbQuality: 0.82 };
// How long a picture takes to go back into the ground before the next one comes out of it (styles.css has the time).
const SWAP = 360;

const root = document.documentElement;
const store = () => window.ChatStore;
const listeners = new Set();
let items = [];
let ready = null;
const urls = new Map();
const pending = new Map();
const SAMPLE = 64;
// Version of the colour reading: pictures saved by an older one are read again.
const FAMILY = 3;
const NEUTRAL = 4, GAIN = 4.2;
// How much the hue directions must agree before the cloth trusts their average: below the floor colours cancel out.
const AGREE = 0.25, AGREE_SPAN = 0.5;

// The colour family of a picture (hue 0–359, chroma 0–100 of the full colours), from RGBA pixels: what the living
// wallpaper takes its tones from (sidebar-scene.js). Neutral pictures keep the quiet hue of silk. Each pixel counts by
// chroma × lightness, so near-black tints (dark background, noise) cannot drag the hue away from the lit colours.
function colorsOf(data, count) {
 let x = 0, y = 0, weight = 0, full = 0, reach = 0;
 for (let k = 0; k + 3 < count; k += 4) {
  if (data[k + 3] < 8) continue;
  const r = data[k] / 255, g = data[k + 1] / 255, b = data[k + 2] / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < 0.02) continue;
  const l = (max + min) / 2, s = d / (1 - Math.abs(2 * l - 1));
  const h = (max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * Math.PI / 3;
  const w = d * l;
  x += Math.cos(h) * w;
  y += Math.sin(h) * w;
  weight += w;
  full += s * w;
  reach += d * w;
 }
 if (!weight) return { hue: 220, chroma: 0 };
 // Saturation alone is blind to how much colour there is: near-black (6,0,0) and near-white (255,249,249) read as pure
 // red. Cap it by the picture's absolute spread (weighted mean max−min), with a small floor for near-neutral pictures.
 // Equal opposite hues cancel their vectors: do not invent the hue between them (red + cyan → green), calm the cloth.
 const ratio = 100 * full / weight, spread = 100 * reach / weight;
 const agreement = Math.max(0, Math.min(1, (Math.hypot(x, y) / weight - AGREE) / AGREE_SPAN));
 const chroma = Math.round(Math.min(ratio, Math.max(0, (spread - NEUTRAL) * GAIN)) * agreement);
 if (chroma <= 0) return { hue: 220, chroma: 0 };
 const hue = Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360) % 360;
 return { hue, chroma: Math.min(100, chroma) };
}

// The pixels of a picture scaled to the small sample, over black so a see-through picture does not read as colourless.
function colorsIn(bitmap) {
 const sample = Object.assign(document.createElement('canvas'), { width: SAMPLE, height: SAMPLE });
 const brush = sample.getContext('2d', { willReadFrequently: true });
 brush.fillStyle = '#000';
 brush.fillRect(0, 0, SAMPLE, SAMPLE);
 brush.drawImage(bitmap, 0, 0, SAMPLE, SAMPLE);
 return colorsOf(brush.getImageData(0, 0, SAMPLE, SAMPLE).data, SAMPLE * SAMPLE * 4);
}

function familyOf(item) {
 if (!item || item.family !== FAMILY) return null;
 const { hue, chroma } = item;
 if (!Number.isFinite(hue) || !Number.isFinite(chroma) || hue < 0 || hue >= 360 || chroma < 0 || chroma > 100) return null;
 return { hue, chroma };
}

// The family of a picture, read once and only kept in memory: writing the whole catalog for three numbers could erase
// a picture another window added meanwhile. It is saved with the next normal catalog change.
async function summary(id) {
 const item = items.find(entry => entry.id === id);
 if (!item) return null;
 const known = familyOf(item);
 if (known) return known;
 if (pending.has(item)) return pending.get(item);
 const work = (async () => {
  const data = await store()?.read(`backdrops/${id}`).catch(() => null);
  if (!data?.data) return null;
  const bitmap = await new Promise((resolve, reject) => {
   const img = new Image();
   img.onload = () => resolve(img);
   img.onerror = reject;
   img.src = data.data;
  });
  const got = colorsIn(bitmap);
  if (!items.includes(item)) return null;
  item.hue = got.hue;
  item.chroma = got.chroma;
  item.family = FAMILY;
  return got;
 })().catch(() => null).finally(() => { if (pending.get(item) === work) pending.delete(item); });
 pending.set(item, work);
 return work;
}

function readPicks() {
 let saved = null;
 try { saved = JSON.parse(localStorage.getItem(KEY)); } catch {}
 return { dark: typeof saved?.dark === 'string' ? saved.dark : '', light: typeof saved?.light === 'string' ? saved.light : '' };
}
let picks = readPicks();
const theme = () => root.dataset.theme === 'light' ? 'light' : 'dark';
const picked = (name = theme()) => items.some(item => item.id === picks[name]) ? picks[name] : '';

function tell(reason = '') {
 for (const listener of listeners) listener(reason);
}

let loaded = false;
async function load() {
 let data;
 try { data = await store()?.read(INDEX); } catch { return false; }
 // A failed read must not look like an empty catalog, and a malformed one is not proof that the pictures are gone.
 if (data != null && !Array.isArray(data?.items)) return false;
 items = Array.isArray(data?.items) ? data.items.filter(item => item?.id && item.thumb) : [];
 loaded = true;
 return true;
}

function save() {
 return store()?.write(INDEX, { version: 1, items });
}

// The picture itself, once read, as an address the page can show without copying it again.
async function urlOf(id) {
 if (urls.has(id)) return urls.get(id);
 const data = await store()?.read(`backdrops/${id}`).catch(() => null);
 const [head, body] = String(data?.data || '').split(',');
 if (!body) return '';
 const type = /data:([^;]+)/.exec(head)?.[1] || 'image/webp';
 const bytes = Uint8Array.from(atob(body), char => char.charCodeAt(0));
 const url = URL.createObjectURL(new Blob([bytes], { type }));
 urls.set(id, url);
 return url;
}

// What the chat shows: the picture picked for the theme on screen, or none. A change of picture goes through the ground.
let shown = '', turn = 0;
async function paint() {
 const id = picked(), mine = ++turn;
 if (id === shown) return;
 const had = shown;
 shown = id;
 if (had && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  root.dataset.picture = 'hidden';
  await new Promise(resolve => setTimeout(resolve, SWAP));
  if (mine !== turn) return;
 }
 if (!id) {
  delete root.dataset.picture;
  root.style.removeProperty('--chat-picture');
  return;
 }
 const url = await urlOf(id).catch(() => '');
 if (mine !== turn) return;
 if (!url) { shown = ''; delete root.dataset.picture; root.style.removeProperty('--chat-picture'); return; }
 // Laid in hidden first, under the whole veil, so the picture comes out of the ground and does not flash in.
 root.style.setProperty('--chat-picture', `url("${url}")`);
 root.dataset.picture = 'hidden';
 await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
 if (mine === turn) root.dataset.picture = 'shown';
}

// A file the user chose, made fit: the picture at most LIMIT.side on its longer side, and a square of it for the list.
async function fit(file) {
 const bitmap = await createImageBitmap(file);
 try {
  const scale = Math.min(1, LIMIT.side / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale)), height = Math.max(1, Math.round(bitmap.height * scale));
  const big = Object.assign(document.createElement('canvas'), { width, height });
  big.getContext('2d').drawImage(bitmap, 0, 0, width, height);
  const side = Math.min(bitmap.width, bitmap.height), small = Object.assign(document.createElement('canvas'), { width: LIMIT.thumb, height: LIMIT.thumb });
  small.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, LIMIT.thumb, LIMIT.thumb);
  const made = { data: big.toDataURL('image/webp', LIMIT.quality), thumb: small.toDataURL('image/webp', LIMIT.thumbQuality), width, height };
  // The colour family is only a bonus: a failed sample must not lose a picture the chat can still show.
  try { const family = colorsIn(bitmap); Object.assign(made, { hue: family.hue, chroma: family.chroma, family: FAMILY }); } catch {}
  return made;
 } finally {
  bitmap.close?.();
 }
}

const id = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

window.Backdrops = {
 LIMIT,
 ready: () => ready,
 get items() { return items.map(item => ({ ...item })); },
 get known() { return loaded; },
 get theme() { return theme(); },
 get: (name = theme()) => picked(name),
 // The raw pick for the theme, even when that picture is absent from the catalog.
 get chosen() { return picks[theme()] || ''; },
 colorsOf,
 summary,
 // Adds the pictures among `files`, as many as there is room for; tells how many were added and how many could not be read.
 async add(files) {
  await ready;
  if (!loaded && !(await load())) return { added: 0, bad: [...files].length, left: 0 };
  let added = 0, bad = 0, fresh = '';
  for (const file of [...files]) {
   if (items.length >= LIMIT.most) break;
   if (!/^image\//.test(file.type || '')) { bad++; continue; }
   try {
    const made = await fit(file), key = id();
    await store().write(`backdrops/${key}`, { version: 1, data: made.data });
    const item = { id: key, thumb: made.thumb, width: made.width, height: made.height, at: Date.now() };
    if (made.family === FAMILY) Object.assign(item, { hue: made.hue, chroma: made.chroma, family: FAMILY });
    items.push(item);
    fresh = key;
    added++;
   } catch {
    bad++;
   }
  }
  if (added) await save();
  // The last one added is the one on the chat now.
  if (fresh) this.pick(fresh);
  else tell();
  return { added, bad, left: [...files].length - added - bad };
 },
 async remove(key) {
  await ready;
  if (!loaded) return;
  if (!items.some(item => item.id === key)) return;
  items = items.filter(item => item.id !== key);
  let changed = false;
  for (const name of ['dark', 'light']) if (picks[name] === key) { picks[name] = ''; changed = true; }
  if (changed) { try { localStorage.setItem(KEY, JSON.stringify(picks)); } catch {} }
  await save();
  await store()?.remove(`backdrops/${key}`).catch(() => {});
  const url = urls.get(key);
  urls.delete(key);
  await paint();
  if (url) URL.revokeObjectURL(url);
  tell('removed');
 },
 // The picture for the theme on screen; '' for none.
 pick(key, name = theme()) {
  if (!loaded) return;
  if (key && !items.some(item => item.id === key)) return;
  if (picks[name] === key) { tell(); return; }
  picks[name] = key;
  try { localStorage.setItem(KEY, JSON.stringify(picks)); } catch {}
  paint();
  tell('pick');
 },
 onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
 },
};

ready = load().then(ok => paint().then(() => ok, () => false), () => false);
window.Theme?.onChange(() => { paint(); tell('theme'); });
// Another window of the app picked a picture, or added or removed one.
window.addEventListener('storage', event => {
 if (event.key !== KEY) return;
 picks = readPicks();
 paint();
 tell('storage');
});
window.ChatStore?.onChange?.(key => {
 if (key !== INDEX) return;
 load().then(ok => { if (!ok) return; paint(); tell('reload'); });
});
})();
