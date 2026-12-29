'use strict';
// The living wallpaper under the sidebar (sidebar-scene.js): what is kept, when it is drawn and when it rests, and that
// nothing of it stays once none is picked. The real module over a stand-in page and graphics card; its look is checked
// by eye, its speed in the app.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(JSON.parse(JSON.stringify(got ?? null)), want, name); passed++; };

function page({ saved = '', card = true, calm = false, quick = false, theme = 'dark', choice = theme } = {}) {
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
 c.window = Object.assign(c, { addEventListener: on, Theme: { titleBar: () => { state.titles++; }, get choice() { return choice; }, onChange: fn => { state.themed = fn; }, onSettle: fn => { state.hand = fn; }, settle() { if (choice !== 'brand') return; choice = root.dataset.theme; state.hand(choice); state.themed(); } } });
 root.dataset.theme = theme;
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
check('A pick is kept, shown and wears the dark theme over it', [JSON.parse(p.kept.get('openghost.scene')).dark, p.root.dataset.scene, p.side.dataset.theme, p.bar.dataset.theme, !!p.state.canvas, p.state.titles], ['ocean', 'ocean', 'dark', 'dark', true, 1]);
const second = p.run(1000);
check('It is drawn some sixty times a second', second >= 57 && second <= 61);
check('Beside the chat only: four stretches, a good third of the window at most', p.state.parts.slice(-4).reduce((sum, [, , width, height]) => sum + width * height, 0) < 0.4 * 1200 * 860);
p.state.boxes = [{ left: 240, top: 36, right: 700, bottom: 852 }, { left: 708, top: 36, right: 1192, bottom: 852 }]; p.run(100); p.state.parts.length = 0; p.run(34);
check('With two chats the seam between them is drawn too', p.state.parts.some(([x, , width, height]) => x < 704 && x + width > 704 && height === 860 && width < 60));
p.state.boxes = null; p.run(100);
p.state.box = { ...p.state.box, left: 180 };
const n = p.state.draws.length; while (p.state.draws.length === n) p.run(16);
check('While the chat moves it is drawn whole', p.state.draws.length - n, 1);
p.scene.pick('nonsense');
check('What is none of them is none', [p.scene.picked, JSON.parse(p.kept.get('openghost.scene')).dark, p.root.dataset.scene ?? null, p.side.dataset.theme ?? null], ['', '', null, null]);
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
check('On a slow computer it is the same picture, as sharp, at every frame the page has', [p.state.canvas.width, p.state.canvas.height, p.run(900, 45)], [1200, 860, 20]);

// ---- Each theme its own
p = page({ saved: 'ocean', theme: 'light' });
check('One pick of an earlier version stays the pick of both themes', [p.scene.picked, p.root.dataset.tone, p.side.dataset.theme], ['ocean', 'dark', 'dark']);
p.scene.pick('mist');
check('A light one wears the light theme over it', [p.root.dataset.scene, p.root.dataset.tone, p.side.dataset.theme], ['mist', 'light', 'light']);
p.root.dataset.theme = 'dark'; p.state.themed();
check('The other theme kept its own, and the words turn with it at once', [p.scene.picked, p.side.dataset.theme], ['ocean', 'dark']);
check('Kept by theme', (kept => [kept.dark, kept.light])(JSON.parse(p.kept.get('openghost.scene'))), ['ocean', 'mist']);
p = page({ choice: 'brand' });
check('Ghost comes with dune at night', p.scene.picked, 'dune');
p.root.dataset.theme = 'light'; p.state.themed();
check('and stone by day', [p.scene.picked, p.root.dataset.tone], ['stone', 'light']);
p.scene.pick('mist');
check('Another one picked goes over to the plain light theme', [p.scene.picked, (kept => [kept.dark, kept.light])(JSON.parse(p.kept.get('openghost.scene')))], ['mist', ['', 'mist']]);
check('The dark theme is offered the dark ones, the light one its own first', [p.scene.options('dark').map(list => list.length), p.scene.options('light').map(list => list.length)], [[5], [5, 5]]);

// ---- The light ones: the words of the sidebar read on the deepest fold, and each is of the family of a chat's ground
{
 const rgb = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)), css = read('styles.css').replace(/\r\n/g, '\n');
 const light = color => { const [r, g, b] = color.map(value => { const v = value / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
 const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
 const block = css.slice(css.indexOf('html[data-tone="light"] .sidebar,')), of = name => Number(block.match(new RegExp(`--fg-${name}-opacity: ([\\d.]+)`))[1]);
 const poor = p.scene.options('light')[0].flatMap(id => ['primary', 'secondary', 'tertiary'].map(name => [id, name, contrast(rgb(p.scene.colors(id).deep).map(value => value * (1 - of(name))), rgb(p.scene.colors(id).deep))])).filter(([, name, value]) => value < { primary: 7, secondary: 4.5, tertiary: 3 }[name]);
 check('Dark words read on the deepest fold of every light one', poor, []);
 // Matt and near grey, and a step darker than every light ground, so the chat lies on it as a lighter sheet.
 const own = p.scene.options('light')[0], part = ['deep', 'base', 'light', 'fog'], look = read('look.js').replace(/\r\n/g, '\n');
 const grounds = [...look.slice(look.indexOf(' light: [', look.indexOf('const GROUNDS')), look.indexOf('const TEXTURES')).matchAll(/id: '(\w+)', bg: \[(\d+), (\d+), (\d+)\]/g)].map(([, id, ...bg]) => [id, bg.map(Number)]);
 check('All the light grounds are looked at', grounds.length, 8);
 check('No cloth is a sweet', own.flatMap(id => part.map(name => [id, name, rgb(p.scene.colors(id)[name])])).filter(([, , c]) => Math.max(...c) - Math.min(...c) > 24), []);
 check('No cloth runs into a ground', own.flatMap(id => part.flatMap(name => grounds.map(([ground, bg]) => [id, name, ground, contrast(bg, rgb(p.scene.colors(id)[name]))]))).filter(([, , , value]) => value < 1.12), []);
 check('and every ground is offered real ones', ['cloud', 'cream', 'sand', 'apricot', 'petal', 'lilac', 'sky', 'mint'].filter(ground => { const own = p.scene.suited(ground, 'light'); return !own.length || own.some(id => !p.scene.options('light')[0].includes(id)); }), []);
}

const words = ['settings.look.scene', 'look.scene.none', ...p.scene.names.map(name => `look.scene.${name}`)];
check('Every language names them', ['', '-ru', '-uk', '-fr', '-it', '-pt', '-zh'].map(lang => words.filter(word => !read(`i18n${lang}.js`).includes(`'${word}'`)).length), [0, 0, 0, 0, 0, 0, 0]);
console.log(`sidebar-scene: ${passed} checks passed`);
