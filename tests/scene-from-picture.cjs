'use strict';
// The wallpaper from the chat's own picture (backdrops.js colours, sidebar-scene.js palette): the colours of the
// picture stay in the corridor of the hand-made scenes, neutral pictures get cloth grey or silk, and the picture scene
// follows picture changes and falls back to silk when the picture is removed. The real modules over a stand-in page.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let passed = 0;
const plain = value => JSON.parse(JSON.stringify(value ?? null));
const check = (name, got, want = true) => { assert.deepEqual(plain(got), plain(want), name); passed++; };
const near = (name, got, want, delta) => { assert.ok(Math.abs(got - want) <= delta, `${name}: ${got} not within ${delta} of ${want}`); passed++; };
const tick = () => new Promise(resolve => setImmediate(resolve));

function backdropsModule() {
 const heard = {};
 const canvas = () => ({ getContext: () => ({ fillRect() {}, drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }) });
 const c = {
  console, Uint8ClampedArray, atob: s => Buffer.from(s, 'base64').toString('binary'), URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
  localStorage: { getItem: () => null, setItem() {} }, matchMedia: () => ({ matches: false }),
  addEventListener: (name, fn) => (heard[name] ||= []).push(fn),
  document: { documentElement: { dataset: {}, style: {} }, createElement: canvas },
 };
 c.window = Object.assign(c, {});
 vm.createContext(c);
 vm.runInContext(read('backdrops.js'), c);
 return c.window.Backdrops;
}

function page({ saved = '', picture = '', summaries = {}, slow = {}, calm = false, late = false, failed = false, quick = false } = {}) {
 const kept = new Map(saved ? [['openghost.scene', saved]] : []), queue = [], heard = {}, timers = [];
 const state = { now: 1000, draws: [], colors: {}, focus: true, hidden: false, dropped: 0, box: { left: 240, top: 36, right: 1192, bottom: 852 } };
 const gl = new Proxy({}, { get: (_, key) => ({
  getProgramParameter: () => true, getAttribLocation: () => 0, getUniformLocation: (_p, name) => name, createProgram: () => ({}), createShader: () => ({}), createBuffer: () => ({}),
  drawElements: () => state.draws.push(1), scissor() {}, uniform1f: (name, value) => { state[name] = value; },
  uniform3fv: (name, value) => { state.colors[name] = [...value]; },
  getExtension: () => ({ loseContext: () => { state.dropped++; } }),
 })[key] || (/^[A-Z_]+$/.test(String(key)) ? 1 : () => {}) });
 const element = () => { const names = new Set(); return { dataset: {}, style: {}, width: 0, height: 0, classList: { add: name => names.add(name), remove: name => names.delete(name), contains: name => names.has(name) }, setAttribute() {}, addEventListener() {}, remove() { state.canvas = null; }, getContext: () => gl, getBoundingClientRect: () => ({ ...state.box, width: 1, height: 1 }), toDataURL: () => 'data:image/webp;base64,AA' }; };
 const root = element(), side = element(), bar = element(), main = element();
 const on = (name, fn) => (heard[name] ||= []).push(fn);
 const document = {
  documentElement: root, body: { prepend: el => { state.canvas = el; } }, createElement: element, addEventListener: on, get hidden() { return state.hidden; }, hasFocus: () => state.focus,
  querySelector: what => what === '.main' ? main : side, querySelectorAll: () => [main],
 };
 let current = picture, raw = picture, loaded = !late && !failed, failedLoad = failed, release = () => {};
 const gate = late ? new Promise(done => { release = done; }) : Promise.resolve();
 const back = {
  get: () => loaded && !failedLoad ? current : '',
  get known() { return loaded && !failedLoad; },
  get chosen() { return loaded && !failedLoad ? raw : ''; },
  ready: () => gate,
  summary: async id => { if (slow[id]) await slow[id]; return loaded && !failedLoad && summaries[id] ? { ...summaries[id] } : null; },
  onChange: fn => (heard.backdrops ||= []).push(fn),
 };
 if (quick) root.classList.add('is-quick');
 const c = {
  document, Float32Array, Uint16Array, console, devicePixelRatio: 1, innerWidth: 1200, innerHeight: 860, performance: { now: () => state.now },
  localStorage: { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }, matchMedia: () => ({ matches: calm, addEventListener() {} }),
  requestAnimationFrame: fn => queue.push(fn), cancelAnimationFrame: id => { queue[id - 1] = null; }, setTimeout: fn => timers.push(fn), clearTimeout: id => { timers[id - 1] = null; }, getComputedStyle: () => ({ getPropertyValue: () => '240px' }),
 };
 c.window = Object.assign(c, { addEventListener: on, Theme: { titleBar() {}, onChange: fn => (heard.theme ||= []).push(fn) }, Backdrops: back });
 vm.createContext(c);
 vm.runInContext(read('sidebar-scene.js'), c);
 const run = (ms, every = 16.7) => { let drawn = 0; for (const end = state.now + ms; state.now < end;) { state.now += every; for (const fn of queue.splice(0)) { const n = state.draws.length; fn?.(state.now); if (state.draws.length > n) drawn++; } } return drawn; };
 return {
  state, root, kept, run, scene: c.SidebarScene,
  setPicture(id, reason = '', chosen = id) { current = id; raw = chosen; loaded = true; for (const fn of heard.backdrops || []) fn(reason); },
  setTheme() { for (const fn of heard.theme || []) fn('light'); },
  release() { loaded = true; release(); },
  recover(after = 'reload') { failedLoad = false; loaded = true; for (const fn of heard.backdrops || []) fn(after); },
 };
}

// ---- Colours read from the picture
const bd = backdropsModule();
const rgba = rows => new Uint8ClampedArray(rows.flatMap(([r, g, b, a = 255]) => [r, g, b, a]));
const red = bd.colorsOf(rgba([[200, 30, 30], [220, 40, 40]]), 8);
check('Red picture: hue at zero degrees', red.hue >= 355 || red.hue <= 2);
check('Red picture: full colour', red.chroma > 70);
const blue = bd.colorsOf(rgba([[30, 50, 210]]), 4);
near('Blue picture: hue in the blue range', blue.hue, 233, 3);
check('Grey picture: no colour to take', bd.colorsOf(rgba([[120, 120, 120], [180, 180, 180]]), 8), { hue: 220, chroma: 0 });
check('See-through pixels count for nothing', bd.colorsOf(rgba([[255, 0, 0, 0]]), 4), { hue: 220, chroma: 0 });
const darkTints = Array.from({ length: 60 }, (_, i) => [8 + (i % 3), 6, 16 + (i % 5)]);
const reds = [[210, 30, 50], [230, 40, 60], [190, 25, 45]];
const onBlack = bd.colorsOf(rgba([...darkTints, ...reds]), (darkTints.length + reds.length) * 4);
check('A dark background does not drag a red picture to magenta', onBlack.hue >= 345 || onBlack.hue <= 5);
check('A red picture on black still reads as full colour', onBlack.chroma > 70);
check('A near-black monochrome frame gives no bright cloth', bd.colorsOf(rgba([[6, 0, 0], [6, 0, 0]]), 8), { hue: 220, chroma: 0 });
check('A near-white monochrome frame gives no bright cloth', bd.colorsOf(rgba([[255, 249, 249], [255, 249, 249]]), 8), { hue: 220, chroma: 0 });
const quietBlue = bd.colorsOf(rgba([[38, 47, 57]]), 4);
check('A muted blue photo keeps a real but quiet strength', quietBlue.chroma > 10 && quietBlue.chroma < 35);
const rounded = bd.colorsOf(rgba([[255, 0, 2, 255]]), 4);
check('Hue stays in 0..359 after rounding', rounded.hue === 0 && Number.isInteger(rounded.hue));
const equal = bd.colorsOf(rgba([...Array(8).fill([255, 0, 0]), ...Array(8).fill([0, 255, 255])]), 64);
check('Equal opposite colours cancel into neutral cloth, not a third hue', equal, { hue: 220, chroma: 0 });
const majority = bd.colorsOf(rgba([...Array(6).fill([255, 0, 0]), ...Array(2).fill([0, 255, 255])]), 32);
check('A clear majority keeps its hue at a calmer strength', [majority.hue, majority.chroma > 15 && majority.chroma < 55], [0, true]);
const accent = bd.colorsOf(rgba([...Array(20).fill([128, 128, 128]), [255, 0, 0]]), 84);
check('One vivid accent on grey still picks the accent', [accent.hue, accent.chroma > 70], [0, true]);

// ---- The palette stays in the corridor the five hand-made scenes keep to
const lum = c => { const f = v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; const [r, g, b] = c.map(f); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hsl = ([r, g, b]) => { const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0; let h = 0; if (d) { h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; } return [h, s * 100, l * 100]; };
const turn = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const probe = page();
for (const hue of [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]) {
 for (const chroma of [25, 70, 100]) {
  const p = probe.scene.palette(hue, chroma);
  near(`base is as bright as the scenes' bases (hue ${hue}/${chroma})`, contrast([1, 1, 1], p.base), 5.83, 0.05);
  near(`deep is as deep as the scenes' shade (hue ${hue}/${chroma})`, contrast([1, 1, 1], p.deep), 14.6, 0.1);
  near(`light is as bright as the scenes' creases (hue ${hue}/${chroma})`, contrast([1, 1, 1], p.light), 3.5, 0.05);
  near(`fog is as dark as the scenes' fog (hue ${hue}/${chroma})`, contrast([1, 1, 1], p.fog), 19.4, 0.1);
  check(`the tones rise deep < base < light (hue ${hue}/${chroma})`, lum(p.deep) < lum(p.base) && lum(p.base) < lum(p.light));
  const strength = Math.max(10, Math.min(68, chroma * 0.95));
  near(`the cloth keeps the picture's own strength (hue ${hue}/${chroma})`, hsl(p.base)[1], strength, 0.5);
  check(`the shade stays under the cloth's ceiling (hue ${hue}/${chroma})`, hsl(p.deep)[1] <= 75.1);
 }
}
for (const hue of [0, 90, 180, 270]) {
 const p = probe.scene.palette(hue, 70);
 near(`base keeps the picture's hue ${hue}`, turn(hsl(p.base)[0], hue), 0, 0.5);
 near(`deep turns the same way every scene does, from ${hue}`, turn(hsl(p.deep)[0], (hue + 352) % 360), 0, 0.5);
 near(`light warms a touch, from ${hue}`, turn(hsl(p.light)[0], (hue + 5) % 360), 0, 0.5);
}
const muted = probe.scene.palette(212, 20);
near('A quiet picture gives a quiet cloth', hsl(muted.base)[1], 19, 0.5);
const redCloth = probe.scene.palette(348, 75);
near('A red picture keeps a red shade, never magenta', turn(hsl(redCloth.deep)[0], 340), 0, 0.5);
const grey = probe.scene.palette(120, 8);
near('Grey picture: cloth grey around ten percent', hsl(grey.base)[1], 10, 0.5);
const silk = probe.scene.plain('silk');
const colourless = probe.scene.palette(40, 3);
check('Nearly colourless picture: silk itself', [colourless.deep, colourless.base, colourless.light, colourless.fog], [silk.deep, silk.base, silk.light, silk.fog]);
const damaged = probe.scene.palette(NaN, 50), noChroma = probe.scene.palette(150, undefined);
const silkLike = p => ['deep', 'base', 'light', 'fog'].every(name => JSON.stringify(p[name]) === JSON.stringify(silk[name]));
check('A damaged colour record falls back to silk', silkLike(damaged) && silkLike(noChroma));
check('Two pictures give two different cloths', JSON.stringify(probe.scene.palette(10, 70)) !== JSON.stringify(probe.scene.palette(200, 70)));

// ---- The picture scene follows the picture
(async () => {
 const summaries = { a: { hue: 355, chroma: 70 }, b: { hue: 205, chroma: 65 } };
 const close = (p, want) => ['deep', 'base', 'light', 'fog'].every(name => p.state.colors[name] && Math.hypot(...p.state.colors[name].map((v, i) => v - want[name][i])) < 0.002);

 let p = page({ summaries });
 check('The picture scene is offered beside the five', p.scene.names, ['ocean', 'dune', 'dusk', 'silk', 'aurora', 'picture']);
 p.scene.pick('picture');
 check('Without a picture it cannot be picked', [p.scene.picked, p.kept.get('openghost.scene') ?? null, p.root.dataset.scene ?? null], ['', null, null]);
 check('Settings thumbnails include it', [...p.scene.thumbs().keys()], ['ocean', 'dune', 'dusk', 'silk', 'aurora', 'picture']);

 p = page({ picture: 'a', summaries });
 p.scene.pick('picture');
 check('Picked, kept and marked as the scene', [p.scene.picked, p.kept.get('openghost.scene'), p.root.dataset.scene], ['picture', 'picture', 'picture']);
 p.run(100); await tick(); p.run(1200);
 check('The folds take the picture\'s colours after the blend', close(p, p.scene.palette(355, 70)));

 p.setPicture('b'); await tick(); await tick(); p.run(1200);
 check('Another picture: another palette, blended in', close(p, p.scene.palette(205, 65)));

 p.setPicture('', 'removed', ''); await tick(); await tick();
 check('Picture removed: silk takes over and is kept as the pick', [p.scene.picked, p.kept.get('openghost.scene'), p.root.dataset.scene], ['silk', 'silk', 'silk']);

 p = page({ saved: 'picture', picture: 'a', summaries });
 check('A saved picture scene comes up', [p.scene.picked, p.root.dataset.scene], ['picture', 'picture']);
 await tick(); p.run(1200);
 check('...and finds its colours', close(p, p.scene.palette(355, 70)));
 p.setPicture('', 'removed', ''); await tick(); await tick();
 check('After removal silk stays until chosen again', [p.scene.picked, p.root.dataset.scene], ['silk', 'silk']);
 p.setPicture('b'); await tick(); await tick();
 check('A new picture alone does not switch the scene back', p.scene.picked, 'silk');
 p.scene.pick('picture'); await tick(); p.run(1200);
 check('Chosen again, the picture scene wears the new picture\'s colours', close(p, p.scene.palette(205, 65)));

 p = page({ saved: 'picture', picture: 'b', summaries, calm: true });
 await tick();
 check('Who wants less motion gets the colours without a blend', close(p, p.scene.palette(205, 65)));

 // At startup the pictures are still being read from disk: the saved pick must not fall back to silk meanwhile.
 p = page({ saved: 'picture', picture: 'a', summaries, late: true });
 p.run(100); await tick();
 check('While pictures load the saved pick is kept', [p.scene.picked, p.kept.get('openghost.scene')], ['picture', 'picture']);
 p.release(); await tick(); await tick(); p.run(1200);
 check('...and gets the picture\'s colours once they are read', close(p, p.scene.palette(355, 70)));

 const sameColour = (a, b) => ['deep', 'base', 'light', 'fog'].every(name => a[name].every((v, i) => Math.abs(v - b[name][i]) < 0.002));

 // A. A Quick Chat window does not manage the scene choice of the main one.
 p = page({ saved: 'picture', picture: 'a', summaries, quick: true });
 p.kept.set('openghost.scene', 'dune');
 p.setPicture('', 'removed', ''); await tick(); await tick();
 check('Quick Chat does not overwrite the scene picked in the main window', p.kept.get('openghost.scene'), 'dune');
 check('Quick Chat draws no wallpaper canvas', p.state.canvas ?? null, null);
 p.scene.pick('silk');
 check('Quick Chat cannot pick a scene either', [p.kept.get('openghost.scene'), p.scene.picked], ['dune', 'picture']);

 // C. A failed catalog read keeps the saved scene instead of turning it into silk.
 p = page({ saved: 'picture', picture: 'a', summaries, failed: true });
 p.run(100); await tick(); await tick();
 check('A failed catalog read keeps the saved scene pick', [p.scene.picked, p.kept.get('openghost.scene')], ['picture', 'picture']);
 check('...and shows neutral cloth meanwhile', close(p, p.scene.plain('silk')));
 p.recover('reload'); await tick(); await tick(); p.run(1200);
 check('A later successful read brings the picture colours back', close(p, p.scene.palette(355, 70)));

 // D. The settings swatch has the picked picture's colours before the scene is chosen, and follows A -> B.
 p = page({ picture: 'a', summaries });
 await tick(); await tick(); await tick();
 check('Preview swatch gets the picture colours before the scene is picked', [p.scene.picked, sameColour(p.scene.plain('picture'), p.scene.palette(355, 70))], ['', true]);
 p.scene.pick('ocean'); await tick();
 const drewBeforePreview = p.state.draws.length;
 p.setPicture('b'); await tick(); await tick(); await tick();
 check('Changing the picture updates the swatch while another scene is shown', [p.scene.picked, sameColour(p.scene.plain('picture'), p.scene.palette(205, 65))], ['ocean', true]);
 check('The preview update does not redraw the main wallpaper', p.state.draws.length, drewBeforePreview);

 let releaseOld;
 const oldRead = new Promise(done => { releaseOld = done; });
 p = page({ picture: 'a', slow: { a: oldRead }, summaries });
 await tick();
 p.setPicture('b'); await tick(); await tick(); await tick();
 releaseOld(); await tick(); await tick(); await tick();
 check('A late reading of the old picture is ignored', [p.scene.picked, sameColour(p.scene.plain('picture'), p.scene.palette(205, 65))], ['', true]);

 // G. A selected picture whose colours cannot be read keeps the scene and says so; picking it again retries.
 const later = {};
 p = page({ saved: 'picture', picture: 'a', summaries: later });
 await tick(); await tick(); p.run(1200);
 check('An unreadable picture keeps the scene pick and reports it', [p.scene.picked, p.kept.get('openghost.scene'), p.scene.unreadable], ['picture', 'picture', true]);
 check('...while the cloth stays neutral until it is read', close(p, p.scene.plain('silk')));
 later.a = { hue: 355, chroma: 70 };
 p.scene.pick('picture'); await tick(); await tick(); p.run(1200);
 check('Picking the tile again retries the unreadable picture', [p.scene.unreadable, close(p, p.scene.palette(355, 70))], [false, true]);
 p.setPicture('', 'removed', ''); await tick(); await tick();
 check('Removing the broken picture still falls back to silk', [p.scene.picked, p.kept.get('openghost.scene')], ['silk', 'silk']);

 // A theme without its own picture keeps the chosen scene and restores it on return.
 p = page({ saved: 'picture', picture: 'a', summaries });
 await tick(); await tick(); p.run(1200);
 p.setPicture('', 'theme', ''); await tick(); await tick(); p.run(1200);
 check('A theme without its own picture keeps the picture scene', [p.scene.picked, p.kept.get('openghost.scene')], ['picture', 'picture']);
 check('...and shows neutral cloth until another theme has a picture', close(p, p.scene.plain('silk')));
 p.setPicture('a'); await tick(); await tick(); p.run(1200);
 check('Switching back to a theme with its picture restores the colours', close(p, p.scene.palette(355, 70)));

 p = page({ picture: 'a', summaries });
 await tick(); await tick(); await tick();
 p.scene.pick('ocean'); await tick();
 p.setPicture('', 'removed', ''); await tick(); await tick();
 check('Removing the picture while another scene is shown keeps that scene and clears the swatch', [p.scene.picked, sameColour(p.scene.plain('picture'), p.scene.plain('silk'))], ['ocean', true]);

 // The words of the scene name every language, and so does its hint.
 const words = ['look.scene.picture', 'look.scene.picture.need', 'look.scene.picture.bad'];
 check('Every language names the picture scene and its hint', ['', '-ru', '-uk', '-fr', '-it', '-pt', '-zh'].map(lang => words.filter(word => !read(`i18n${lang}.js`).includes(`'${word}'`)).length), [0, 0, 0, 0, 0, 0, 0]);
 console.log(`scene-from-picture: ${passed} checks passed`);
})().catch(error => { console.error(error); process.exit(1); });
