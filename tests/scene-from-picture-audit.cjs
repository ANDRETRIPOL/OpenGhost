'use strict';
// Audit regressions for the living wallpaper's picture read (backdrops.js): background colour reads never write the
// catalog, damaged cache records are read again, a failed colour sample never loses an imported picture, and an EIO
// catalog read is not mistaken for an empty list. Real backdrops.js over a stand-in page and store.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let passed = 0;
const plain = value => JSON.parse(JSON.stringify(value ?? null));
const check = (name, got, want = true) => { assert.deepEqual(plain(got), plain(want), name); passed++; };
const tick = () => new Promise(resolve => setImmediate(resolve));
const settle = async (rounds = 4) => { for (let i = 0; i < rounds; i++) await tick(); };
const clone = value => JSON.parse(JSON.stringify(value));

function redPixels() {
 const data = new Uint8ClampedArray(64 * 64 * 4);
 for (let k = 0; k < data.length; k += 4) { data[k] = 200; data[k + 1] = 30; data[k + 2] = 30; data[k + 3] = 255; }
 return data;
}

function backdropsWorld({ index = null, files = {}, picks = null, pixels = null, readError = false } = {}) {
 const world = {
  files: new Map(Object.entries(files)), pixels: pixels || redPixels(), readError, failSample: false, failCore: false, failImage: false, holdImages: false,
  images: [], writes: [], reads: [], storeListeners: [], themeListeners: [], bitmapClosed: false,
 };
 if (index !== null) world.files.set('backdrops/index', clone(index));
 const store = {
  read(key) {
   world.reads.push(key);
   if (world.readError) return Promise.reject(new Error('EIO'));
   return Promise.resolve(world.files.has(key) ? clone(world.files.get(key)) : null);
  },
  write(key, value) { world.writes.push(key); world.files.set(key, clone(value)); return Promise.resolve(); },
  remove(key) { world.files.delete(key); return Promise.resolve(); },
  onChange(fn) { world.storeListeners.push(fn); },
 };
 const makeCanvas = () => ({
  width: 0, height: 0,
  getContext(kind) {
   if (kind !== '2d') return null;
   if (this.width === 64 && this.height === 64) {
    if (world.failSample) return null;
    return { fillRect() {}, drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(world.pixels) }) };
   }
   if (world.failCore) return null;
   return { fillRect() {}, drawImage() {} };
  },
  toDataURL: () => 'data:image/webp;base64,AAAA',
 });
 class FakeImage {
  constructor() { this.onload = null; this.onerror = null; }
  set src(value) {
   this._src = value;
   if (world.failImage) { Promise.resolve().then(() => this.onerror?.(new Error('decode'))); return; }
   world.images.push(this);
   if (!world.holdImages) Promise.resolve().then(() => this.onload?.());
  }
  get src() { return this._src; }
 }
 const c = {
  console, Uint8ClampedArray, Float32Array, Uint16Array, Image: FakeImage, atob: s => Buffer.from(s, 'base64').toString('binary'),
  URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
  localStorage: {
   map: new Map(picks ? [['openghost.backdrop', JSON.stringify(picks)]] : []),
   getItem(key) { return this.map.get(key) ?? null; },
   setItem(key, value) { this.map.set(key, String(value)); },
  },
  matchMedia: () => ({ matches: false }),
  addEventListener() {},
  requestAnimationFrame: fn => Promise.resolve().then(() => fn(0)),
  createImageBitmap: async () => ({ width: 1400, height: 900, close() { world.bitmapClosed = true; } }),
  document: {
   documentElement: { dataset: {}, style: { setProperty() {}, removeProperty() {} } },
   createElement: makeCanvas,
   body: { prepend() {} },
  },
 };
 c.window = Object.assign(c, { ChatStore: store, Theme: { onChange: fn => world.themeListeners.push(fn) } });
 vm.createContext(c);
 vm.runInContext(read('backdrops.js'), c);
 world.emit = key => { for (const fn of world.storeListeners) fn(key); };
 world.flushImages = () => { for (const img of world.images.splice(0)) img.onload?.(); };
 return { Backdrops: c.window.Backdrops, world };
}

(async () => {
 // B. A background colour read never writes the whole catalog (another window may have changed it meanwhile).
 const itemA = { id: 'a', thumb: 't', width: 10, height: 10 };
 const w1 = backdropsWorld({ index: { version: 1, items: [itemA] }, files: { 'backdrops/a': { version: 1, data: 'data:image/webp;base64,AAAA' } } });
 await settle();
 check('A fresh catalog is known', w1.Backdrops.known, true);
 w1.world.holdImages = true;
 const reading = w1.Backdrops.summary('a');
 await settle(3);
 check('An old picture is decoded once for its family', w1.world.images.length, 1);
 const changed = clone(w1.world.files.get('backdrops/index'));
 changed.items.push({ id: 'b', thumb: 'tb', width: 5, height: 5, hue: 200, chroma: 30, family: 3 });
 w1.world.files.set('backdrops/index', changed);
 const writesBefore = w1.world.writes.length;
 w1.world.flushImages();
 const got = await reading;
 await settle(3);
 check('The summary returns the read colour family', [got && got.hue, got && got.chroma > 70], [0, true]);
 check('Another window\'s added picture survives the background read', w1.world.files.get('backdrops/index').items.map(item => item.id), ['a', 'b']);
 check('The summary writes nothing to the catalog', w1.world.writes.slice(writesBefore).includes('backdrops/index'), false);
 check('The in-memory item still learns its family', [w1.Backdrops.items[0].family, w1.Backdrops.items[0].hue, w1.Backdrops.items[0].chroma > 70], [3, 0, true]);

 // Another window deletes the picture while its colours are being read: the old read must not bring it back.
 const w2 = backdropsWorld({ index: { version: 1, items: [itemA] }, files: { 'backdrops/a': { version: 1, data: 'data:image/webp;base64,AAAA' } } });
 await settle();
 w2.world.holdImages = true;
 const removedRead = w2.Backdrops.summary('a');
 await settle(3);
 w2.world.files.set('backdrops/index', { version: 1, items: [] });
 w2.world.flushImages();
 await removedRead; await settle(3);
 check('A removed picture is not restored by the old background read', w2.world.files.get('backdrops/index').items, []);

 // A normal add still persists the family it read, and a restart uses it without decoding the picture again.
 const w3 = backdropsWorld();
 await settle();
 const added = await w3.Backdrops.add([{ type: 'image/png' }]);
 await settle(3);
 const freshId = w3.Backdrops.items[0]?.id || '';
 const savedIndex = w3.world.files.get('backdrops/index');
 check('A normal add reports one imported picture', added, { added: 1, bad: 0, left: 0 });
 check('A normal add writes its read family to the index', [freshId !== '', savedIndex?.items?.[0]?.family, typeof savedIndex?.items?.[0]?.hue, savedIndex?.items?.[0]?.chroma > 70], [true, 3, 'number', true]);
 const w4 = backdropsWorld({ index: savedIndex, files: { [`backdrops/${freshId}`]: w3.world.files.get(`backdrops/${freshId}`) } });
 await settle();
 const cached = await w4.Backdrops.summary(freshId);
 check('A restart reuses the saved family without decoding the picture', [w4.world.images.length, cached.hue, cached.chroma], [0, savedIndex.items[0].hue, savedIndex.items[0].chroma]);

 // E. A damaged cache record is a cache miss, not a palette full of NaNs.
 const w5 = backdropsWorld({ index: { version: 1, items: [{ id: 'a', thumb: 't', family: 3, hue: 150 }] }, files: { 'backdrops/a': { version: 1, data: 'data:image/webp;base64,AAAA' } } });
 await settle();
 const repaired = await w5.Backdrops.summary('a');
 await settle();
 check('A family record without chroma is read again', [w5.world.images.length, repaired?.hue, repaired?.chroma > 70], [1, 0, true]);
 const w6 = backdropsWorld({ index: { version: 1, items: [{ id: 'a', thumb: 't', family: 3, hue: 150 }] } });
 await settle();
 check('A damaged record with no stored picture reads as unavailable', await w6.Backdrops.summary('a'), null);
 const w7 = backdropsWorld({ index: { version: 1, items: [{ id: 'a', thumb: 't', family: 3, hue: 360, chroma: 50 }] }, files: { 'backdrops/a': { version: 1, data: 'data:image/webp;base64,AAAA' } } });
 await settle();
 const normalized = await w7.Backdrops.summary('a');
 check('An out-of-range cached hue is read again into 0..359', [w7.world.images.length, normalized?.hue], [1, 0]);

 // I. A failed colour analysis is only a missing bonus: the picture itself is imported and kept.
 const w8 = backdropsWorld();
 await settle();
 w8.world.failSample = true;
 const partial = await w8.Backdrops.add([{ type: 'image/png' }]);
 await settle(3);
 const item8 = w8.Backdrops.items[0];
 check('A failed colour sample still imports the picture', partial, { added: 1, bad: 0, left: 0 });
 check('...with no family recorded yet', [!!item8?.id, item8?.family ?? null, w8.world.files.get('backdrops/index')?.items?.length], [true, null, 1]);
 w8.world.failSample = false;
 const laterFamily = await w8.Backdrops.summary(item8.id);
 await settle(3);
 check('...and reads the family later when the sample works', [laterFamily?.chroma > 70, w8.Backdrops.items[0].family], [true, 3]);
 const w9 = backdropsWorld();
 await settle();
 w9.world.failCore = true;
 check('A failed main canvas still refuses the picture honestly', await w9.Backdrops.add([{ type: 'image/png' }]), { added: 0, bad: 1, left: 0 });
 check('The refused picture closes its bitmap', w9.world.bitmapClosed, true);

 // C. A catalog read error is not an empty catalog; a later good read brings the choice back.
 const w10 = backdropsWorld({ index: { version: 1, items: [{ id: 'a', thumb: 't' }] }, files: { 'backdrops/a': { version: 1, data: 'data:image/webp;base64,AAAA' } }, picks: { dark: 'a' }, readError: true });
 await settle();
 check('A failed catalog read leaves the catalog unknown, not empty', [w10.Backdrops.known, w10.Backdrops.get('dark')], [false, '']);
 w10.world.readError = false;
 w10.world.emit('backdrops/index');
 await settle(5);
 check('A later good read restores the picked picture', [w10.Backdrops.known, w10.Backdrops.get('dark')], [true, 'a']);
 const recovered = await w10.Backdrops.summary('a');
 await settle();
 check('...and its colours are read', [recovered?.hue, recovered?.chroma > 70], [0, true]);

 // A second background read of the same picture joins the first instead of reading and decoding twice.
 const wCoalesce = backdropsWorld({ index: { version: 1, items: [itemA] }, files: { 'backdrops/a': { version: 1, data: 'data:image/webp;base64,AAAA' } } });
 await settle();
 wCoalesce.world.holdImages = true;
 const first = wCoalesce.Backdrops.summary('a'), second = wCoalesce.Backdrops.summary('a');
 await settle(3);
 check('Two concurrent reads of one picture decode it once', [wCoalesce.world.images.length, wCoalesce.world.reads.filter(key => key === 'backdrops/a').length], [1, 1]);
 wCoalesce.world.flushImages();
 check('Both callers get the same read family', [await first, await second].map(got => got.hue), [0, 0]);

 // F/G. SceneSettings enables the picture tile once the catalog finishes loading (no change event needed) and shows
 // the unreadable-picture hint when the colours cannot be read.
 const settingsSource = read('settings-appearance.js');
 const start = settingsSource.indexOf('class SceneSettings {');
 const end = settingsSource.indexOf('\n// Settings', start);
 if (start < 0 || end < 0) throw new Error('SceneSettings class not found');
 const classSource = settingsSource.slice(start, end);
 const sceneListeners = [];
 const safe = { names: ['ocean', 'dune', 'dusk', 'silk', 'aurora', 'picture'], picked: 'ocean', unreadable: false, onChange: fn => sceneListeners.push(fn), thumbs: () => new Map(), pick() {} };
 let catalogLoaded = false, releaseReady;
 const readyGate = new Promise(done => { releaseReady = done; });
 const backdrops = { get: () => catalogLoaded ? 'a' : '', ready: () => readyGate, onChange() {} };
 const tileOf = id => {
  const attrs = {};
  return { dataset: { id }, disabled: false, style: {}, title: '', tabIndex: 0, focus() {}, setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return attrs[k] ?? null; } };
 };
 const tiles = ['', ...safe.names].map(tileOf);
 const said = { textContent: '', classList: { on: false, toggle(name, on) { if (name === 'is-on') this.on = !!on; } } };
 const lookName = { textContent: '' };
 const rowMock = {
  hidden: false, addEventListener() {},
  querySelectorAll: selector => selector === '.picture-tile' ? tiles : [],
  querySelector: selector => selector === '.look-name' ? lookName : selector === '.scene-said' ? said : null,
 };
 const rootMock = { insertAdjacentHTML() {}, querySelector: selector => selector === '.scene-row' ? rowMock : null };
 const settingsContext = {
  SidebarScene: safe, I18n: { t: key => key }, escapeHtml: value => String(value),
  IntersectionObserver: class { observe() {} disconnect() {} },
 };
 settingsContext.window = { Backdrops: backdrops, Theme: { onChange() {} } };
 vm.createContext(settingsContext);
 vm.runInContext(`${classSource}\nglobalThis.__SceneSettings = SceneSettings;`, settingsContext);
 const SceneSettings = settingsContext.__SceneSettings;
 const settings = new SceneSettings(rootMock);
 const pictureTile = tiles.find(tile => tile.dataset.id === 'picture');
 check('Before the catalog is read the picture tile is disabled', pictureTile.disabled, true);
 catalogLoaded = true;
 releaseReady(true);
 await settle(2);
 check('A slow catalog read re-enables the picture tile without a change event', pictureTile.disabled, false);
 check('A readable picture shows no unreadable hint', [said.textContent, said.classList.on], ['', false]);
 safe.unreadable = true;
 for (const fn of sceneListeners) fn();
 check('An unreadable picture shows the explanation hint', [said.textContent, said.classList.on], ['look.scene.picture.bad', true]);
 safe.unreadable = false;
 for (const fn of sceneListeners) fn();
 check('The hint clears when colours are readable again', [said.textContent, said.classList.on], ['', false]);
 void settings;

 console.log(`scene-from-picture-audit: ${passed} checks passed`);
})().catch(error => { console.error(error); process.exit(1); });
