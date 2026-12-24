'use strict';
// The looks of the chat (look.js, chat-texture.js): every colour is told from the others and the words on it read,
// a pick of the old colours finds its new one, textures join their own edges and stay faint. The real modules.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(JSON.parse(JSON.stringify(got ?? null)), want, name); passed++; };

function page(saved, theme = 'dark', choice = theme, splash = false) {
 const kept = new Map(saved ? [['openghost.look', JSON.stringify(saved)]] : []), style = new Map(), tiles = [];
 let hand = null; const left = [];
 const root = { dataset: { theme }, classList: { contains: name => splash && name === 'is-splash' }, style: { setProperty: (key, value) => style.set(key, value), removeProperty: key => style.delete(key) } };
 const canvas = () => ({ getContext: () => ({ createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), putImageData: image => tiles.push(image) }), toDataURL: () => 'data:image/png;base64,AA' });
 const c = { document: { documentElement: root, createElement: canvas }, localStorage: { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }, console, Uint8ClampedArray };
 c.window = Object.assign(c, { addEventListener() {}, Theme: { get choice() { return choice; }, slot: name => choice === 'brand' ? `brand-${name}` : name, onChange() {}, onSettle: fn => { hand = fn; }, settle() { if (choice !== 'brand') return; hand(theme); choice = theme; left.push(theme); } } });
 vm.createContext(c);
 // Outside the sandbox: there every Math of a hundred thousand places is looked up through it, ten times as slow.
 new Function('window', 'document', read('chat-texture.js'))(c, c.document);
 vm.runInContext(read('look.js'), c);
 return { left, Look: c.Look, ChatTexture: c.ChatTexture, style, root, tiles, kept };
}
const light = color => { const [r, g, b] = color.map(value => { const v = value / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const apart = (a, b) => Math.hypot(...a.map((value, k) => value - b[k]));

const { Look } = page(), bubbles = Look.options('bubble').filter(item => item.bg);
check('The words on every message read', bubbles.filter(item => contrast(item.fg, item.bg) < 4.5).map(item => item.id), []);
// How full a colour is: how far its strongest part stands over its weakest. A pure red has 255.
check('No message shouts', bubbles.filter(item => Math.max(...item.bg) - Math.min(...item.bg) > 75).map(item => item.id), []);
check('Every message is one flat colour', [bubbles.some(item => item.top), /user-bubble-art|bubble-art/.test(read('look.js') + read('styles.css'))], [false, false]);
check('Words of the chat read on every ground', [['dark', [255, 255, 255]], ['light', [0, 0, 0]]].flatMap(([theme, ink]) => Look.options('ground', theme).filter(item => item.bg && contrast(item.bg, ink) < 13).map(item => item.id)), []);
for (const [name, items, least] of [['messages', bubbles, 14], ['dark grounds', Look.options('ground', 'dark').filter(item => item.bg), 11], ['light grounds', Look.options('ground', 'light').filter(item => item.bg), 8]]) {
 const close = items.flatMap((a, k) => items.slice(k + 1).filter(b => apart(a.bg, b.bg) < least).map(b => `${a.id}~${b.id} ${apart(a.bg, b.bg).toFixed(0)}`));
 check(`No two ${name} are the same to the eye`, close, []);
}
check('There is a true black', Look.options('ground', 'dark').find(item => item.id === 'black').bg, [0, 0, 0]);

const ids = part => new Set([...Look.options(part, 'dark'), ...Look.options(part, 'light')].map(item => item.id));
for (const theme of ['dark', 'light']) for (const { id } of Look.options('ground', theme)) {
 const own = page({ [theme]: { ground: id } }, theme).Look.suited('bubble');
 check(`${theme} ${id} has its messages, all of them real`, [own.length > 0, own.every(name => ids('bubble').has(name))], [id !== 'stock', true]);
}
const OLD = { bubble: ['ink', 'slate', 'navy', 'patina', 'pine', 'moss', 'bordeaux', 'aubergine', 'tobacco', 'terracotta', 'bone', 'sand', 'plaster', 'roseash', 'celadon', 'mist', 'wisteria'], dark: ['ink', 'slate', 'navy', 'iron', 'pine', 'aubergine', 'bordeaux', 'espresso'], light: ['porcelain', 'paper', 'linen', 'stone', 'plaster', 'celadon', 'mist', 'wisteria'] };
check('Every old pick finds a new colour', [...OLD.bubble.map(id => page({ dark: { bubble: id } }).Look.get('bubble')), ...OLD.dark.map(id => page({ dark: { ground: id } }).Look.get('ground')), ...OLD.light.map(id => page({ light: { ground: id } }, 'light').Look.get('ground'))].filter(id => id === 'stock'), []);

// ---- Ghost, the app's own look: picks of its own, kept apart from those of the plain themes
{
 const own = page(null, 'light', 'brand');
 check('It comes with its colours, texture and field', ['bubble', 'ground', 'texture'].map(part => own.Look.get(part)), ['storm', 'cream', 'grain']);
 check('and on the dark side too', ['bubble', 'ground', 'texture'].map(part => own.Look.get(part, 'dark')), ['cobalt', 'graphite', 'grain']);
 // The message field is of the chat's own ground, whichever is picked: near it, a little lighter, never a colour apart.
 const near = [];
 for (const theme of ['dark', 'light']) for (const { id, bg } of own.Look.options('ground', theme)) {
  const it = page({ [theme]: { ground: id, field: true } }, theme), field = it.style.get('--tint-bg').match(/\d+/g).map(Number), ground = bg || (theme === 'dark' ? [25, 25, 25] : [255, 255, 255]);
  const hue = Math.max(...field.map((value, k) => value - ground[k])) - Math.min(...field.map((value, k) => value - ground[k]));
  if (apart(field, ground) > 30 || hue > 18 || it.root.dataset.field !== 'own') near.push(`${theme} ${id} ${field}`);
 }
 check('The message field stays by the ground it lies on', near, []);
 check('In a plain theme it is as ever', [page({ light: { ground: 'sand' } }, 'light').style.has('--tint-bg')], [false]);
 own.Look.set('bubble', 'storm');
 check('What it has already is no change', own.left.length, 0);
 own.Look.set('bubble', 'ember');
 check('A change goes over to the plain theme on screen', own.left, ['light']);
 check('which takes the rest of the look with it', (kept => [kept.light.bubble, kept.light.ground, kept.light.texture, kept.dark.bubble])(JSON.parse(own.kept.get('openghost.look'))), ['ember', 'cream', 'grain', 'stock']);
 check('and the message field too', [own.root.dataset.field, own.Look.get('bubble')], ['own', 'ember']);
 own.Look.set('ground', 'stock');
 check('On the plain ground the field is the plain one again', [own.root.dataset.field ?? null, own.style.has('--tint-bg')], [null, false]);
 check('Ghost itself is as it was made', page({ light: { bubble: 'ember' } }, 'light', 'brand').Look.get('bubble'), 'storm');
 const plain = page({ dark: { bubble: 'ember', ground: 'wine' }, light: {} });
 check('What was picked before it came stays as it was', [plain.Look.get('bubble'), plain.Look.get('ground')], ['ember', 'wine']);
}

// ---- Textures
let p = page();
// The opening is on the Ghost theme's ground, whatever is picked, and nothing of it is left on the page without it.
for (const [theme, ground] of [['dark', 'graphite'], ['light', 'cream']]) {
 const own = { dark: { ground: 'wine', texture: 'stock' }, light: { ground: 'mint', texture: 'stock' } }, on = page(own, theme, theme, true), off = page(own, theme);
 const rgb = `rgb(${on.Look.options('ground', theme).find(item => item.id === ground).bg.join(', ')})`;
 check(`${theme}: the opening is on Ghost's ground, the chat on its own`, [on.style.get('--opening-bg'), on.style.has('--opening-texture'), on.style.get('--chat-bg') === rgb, on.style.has('--chat-texture')], [rgb, true, false, false]);
 check(`${theme}: without the opening there is none of it`, [...off.style.keys()].filter(key => key.startsWith('--opening')), []);
}
check('Without a pick nothing is laid over the ground', [p.style.size, p.root.dataset.texture ?? null, p.tiles.length], [0, null, 0]);
p.Look.set('texture', 'linen');
check('A texture goes with the ground, without one of its own colour', [p.root.dataset.texture, /^url\(.*\) 0 0 \/ 180px 180px$/.test(p.style.get('--chat-texture')), p.style.has('--chat-bg')], ['linen', true, false]);
p.Look.set('texture', 'stock');
check('And goes away', [p.style.has('--chat-texture'), p.root.dataset.texture ?? null], [false, null]);
check('Each theme keeps its own', JSON.parse(p.kept.get('openghost.look')).light.texture, 'stock');
for (const theme of ['dark', 'light']) for (const id of p.ChatTexture.names) {
 const q = page(null, theme);
 q.ChatTexture.tile(id, theme);
 const { data, width } = q.tiles[0], at = (x, y) => { const k = (y * width + x) * 4; return (data[k] ? 1 : -1) * data[k + 3]; };
 let most = 0, seam = 0, inside = 0;
 // Light on a light ground and shade on a dark one hardly show, whatever their strength: what counts is the other.
 for (let k = 3; k < data.length; k += 4) if (!!data[k - 3] === (theme === 'dark')) most = Math.max(most, data[k]);
 for (let y = 0; y < width; y++) { seam += Math.abs(at(width - 1, y) - at(0, y)); inside += Math.abs(at(width / 2 - 1, y) - at(width / 2, y)); }
 check(`${id} is faint on the ${theme} theme, yet there`, [most > 6, most <= 40], [true, true]);
 if (!['dots', 'grid'].includes(id)) check(`${id} joins its edges on the ${theme} theme`, seam / width < 10 + 2 * inside / width);
}
const words = [...ids('bubble'), ...ids('ground'), ...p.ChatTexture.names].map(id => `look.${id}`).concat('settings.theme.brand', 'settings.look.texture', 'look.texture.none');
check('Every language names them', ['', '-ru', '-uk', '-fr', '-it', '-pt', '-zh'].map(lang => words.filter(word => !read(`i18n${lang}.js`).includes(`'${word}'`))), [[], [], [], [], [], [], []]);
console.log(`look: ${passed} checks passed`);
