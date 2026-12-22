'use strict';
// The living wallpaper under the sidebar (sidebar-scene.js): what is kept, when it is drawn and when it rests, and that
// nothing of it stays once none is picked. The real module over a stand-in page and graphics card; its look is checked
// by eye, its speed in the app.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(JSON.parse(JSON.stringify(got ?? null)), want, name); passed++; };

function page({ saved = '', card = true, calm = false, quick = false } = {}) {
 const kept = new Map(saved ? [['openghost.scene', saved]] : []), queue = [], heard = {}, timers = [];
 const state = { now: 1000, draws: [], parts: [], focus: true, hidden: false, dropped: 0, titles: 0, box: { left: 240, top: 36, right: 1192, bottom: 852 } };
 const gl = new Proxy({}, { get: (_, key) => ({
  getProgramParameter: () => true, getAttribLocation: () => 0, getUniformLocation: (_p, name) => name, createProgram: () => ({}), createShader: () => ({}), createBuffer: () => ({}),
  drawElements: (_mode, count) => state.draws.push(count), scissor: (...part) => { state.parts.push(part); }, uniform1f: (name, value) => { state[name] = value; },
  getExtension: () => ({ loseContext: () => { state.dropped++; } }),
 })[key] || (/^[A-Z_]+$/.test(String(key)) ? 1 : () => {}) });
 const element = () => { const names = new Set(); return { dataset: {}, style: {}, width: 0, height: 0, classList: { add: name => names.add(name), remove: name => names.delete(name), contains: name => names.has(name) }, setAttribute() {}, addEventListener() {}, remove() { state.canvas = null; }, getContext: () => card ? gl : null, getBoundingClientRect: () => ({ ...state.box, width: 1, height: 1 }) }; };
 const root = element(), side = element(), bar = element(), main = element();
 if (quick) root.classList.add('is-quick');
 const on = (name, fn) => (heard[name] ||= []).push(fn);
 const document = {
  documentElement: root, body: { prepend: el => { state.canvas = el; } }, createElement: element, addEventListener: on, get hidden() { return state.hidden; }, hasFocus: () => state.focus,
  querySelector: what => what === '.main' ? main : what === '.chat-split' ? null : side, querySelectorAll: what => what === '.main' ? state.boxes ? state.boxes.map(box => ({ getBoundingClientRect: () => ({ ...box, width: 1, height: 1 }) })) : [main] : [side, bar],
 };
 const c = {
  document, Float32Array, Uint16Array, console, devicePixelRatio: 1, innerWidth: 1200, innerHeight: 860, performance: { now: () => state.now },
  localStorage: { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }, matchMedia: () => ({ matches: calm, addEventListener() {} }),
  requestAnimationFrame: fn => queue.push(fn), cancelAnimationFrame: id => { queue[id - 1] = null; }, setTimeout: fn => timers.push(fn), clearTimeout: id => { timers[id - 1] = null; }, getComputedStyle: () => ({ getPropertyValue: () => '240px' }),
 };
 c.window = Object.assign(c, { addEventListener: on, Theme: { titleBar: () => { state.titles++; } } });
 vm.createContext(c);
 vm.runInContext(read('sidebar-scene.js'), c);
 // So many ms go by, a frame of the page every `every` of them. → how many pictures were drawn.
 const run = (ms, every = 16.7) => { let drawn = 0; for (const end = state.now + ms; state.now < end;) { state.now += every; const list = queue.splice(0); for (const fn of list) { const n = state.draws.length; fn?.(state.now); if (state.draws.length > n) drawn++; } } return drawn; };
 return { state, root, side, bar, kept, run, scene: c.SidebarScene, tell: name => (heard[name] || []).forEach(fn => fn({})), later: () => timers.splice(0).forEach(fn => fn?.()) };
}

// ---- Off and on
let p = page();
check('With none picked nothing is made', [p.state.canvas ?? null, p.root.dataset.scene ?? null, p.run(500)], [null, null, 0]);
p.scene.pick('ocean');
check('A pick is kept, shown and wears the dark theme over it', [p.kept.get('openghost.scene'), p.root.dataset.scene, p.side.dataset.theme, p.bar.dataset.theme, !!p.state.canvas, p.state.titles], ['ocean', 'ocean', 'dark', 'dark', true, 1]);
const second = p.run(1000);
check('It is drawn some thirty times a second', second >= 28 && second <= 32);
check('Beside the chat only: four stretches, a good third of the window at most', p.state.parts.slice(-4).reduce((sum, [, , width, height]) => sum + width * height, 0) < 0.4 * 1200 * 860);
p.state.boxes = [{ left: 240, top: 36, right: 700, bottom: 852 }, { left: 708, top: 36, right: 1192, bottom: 852 }]; p.run(100); p.state.parts.length = 0; p.run(34);
check('With two chats the seam between them is drawn too', p.state.parts.some(([x, , width, height]) => x < 704 && x + width > 704 && height === 860 && width < 60));
p.state.boxes = null; p.run(100);
p.state.box = { ...p.state.box, left: 180 };
const n = p.state.draws.length; while (p.state.draws.length === n) p.run(16);
check('While the chat moves it is drawn whole', p.state.draws.length - n, 1);
p.scene.pick('nonsense');
check('What is none of them is none', [p.scene.picked, p.kept.get('openghost.scene'), p.root.dataset.scene ?? null, p.side.dataset.theme ?? null], ['', '', null, null]);
p.later();
check('Picked no more, the canvas goes and the card is given back', [p.state.canvas, p.state.dropped, p.run(500)], [null, 1, 0]);

// ---- Rest
p = page({ saved: 'dusk' });
check('It is there from the start', p.root.dataset.scene, 'dusk');
p.run(500);
const going = p.state.time;
p.run(500);
check('The folds move', p.state.time > going);
p.state.focus = false; p.tell('blur'); p.run(1000);
check('Behind another window it comes to rest and nothing is drawn', p.run(3000), 0);
const stood = p.state.time;
p.state.focus = true; p.tell('focus');
check('In front again it goes on from where it stood', [p.run(1000) > 25, p.state.time - stood < 1.2], [true, true]);
p.state.hidden = true; p.tell('visibilitychange'); p.run(1000);
check('Out of sight neither', p.run(2000), 0);

// ---- Where it cannot be, or should not move
p = page({ saved: 'silk', calm: true });
const still = p.state.time; p.run(1500);
check('Who wants less motion has it standing', [p.root.dataset.scene, p.state.time], ['silk', still]);
p = page({ saved: 'silk', card: false });
check('Without a graphics card the window stays as it was', [p.state.canvas ?? null, p.root.dataset.scene ?? null], [null, null]);
p = page({ saved: 'silk', quick: true });
check('The quick chat has none', p.root.dataset.scene ?? null, null);
p = page({ saved: 'ocean' });
p.run(14000, 45);
check('Where the page cannot keep up it takes less: smaller and half as often', [p.state.canvas.width, p.run(1000) < 18], [840, true]);

const words = ['settings.look.scene', 'look.scene.none', ...p.scene.names.map(name => `look.scene.${name}`)];
check('Every language names them', ['', '-ru', '-uk', '-fr', '-it', '-pt', '-zh'].map(lang => words.filter(word => !read(`i18n${lang}.js`).includes(`'${word}'`)).length), [0, 0, 0, 0, 0, 0, 0]);
console.log(`sidebar-scene: ${passed} checks passed`);
