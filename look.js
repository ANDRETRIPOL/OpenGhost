(() => {
'use strict';

// The looks picked in Settings → Appearance: the colour of the user's own messages, the chat's ground and the texture of
// that ground (chat-texture.js). Each theme
// keeps its own pick, and until something is picked a theme looks as it always did; the Ghost theme (theme.js, `brand`) is made
// of BRAND and never changes. Like the theme, the pick lands on
// <html> before the first paint, and every window of the app takes it as soon as another one changes it.
const KEY = 'openghost.look';
const STOCK = 'stock';
// A message's colour and the colour of the words on it, the same on both themes: one flat, matt colour each, never a
// shine from top to bottom. Eleven deep ones with light words and eight pale ones with dark. All deep ones are as deep
// and nearly as full as each other, and so are the pale ones: a colour of dyed cloth, not of a lamp, as a chat holds
// many messages and none may shout. The words read at 4.5 to 1 or better.
const BUBBLES = [
 { id: STOCK },
 { id: 'cobalt', bg: [60, 81, 126], fg: [241, 243, 249] },
 { id: 'violet', bg: [86, 70, 114], fg: [244, 242, 248] },
 { id: 'orchid', bg: [108, 67, 96], fg: [247, 241, 245] },
 { id: 'raspberry', bg: [118, 64, 74], fg: [249, 241, 242] },
 { id: 'ember', bg: [122, 74, 57], fg: [249, 242, 239] },
 { id: 'emerald', bg: [48, 90, 71], fg: [239, 245, 242] },
 { id: 'lagoon', bg: [46, 91, 96], fg: [238, 245, 246] },
 { id: 'ocean', bg: [48, 90, 118], fg: [239, 244, 248] },
 { id: 'storm', bg: [69, 77, 94], fg: [241, 243, 249] },
 { id: 'mocha', bg: [93, 72, 61], fg: [248, 242, 239] },
 { id: 'graphite', bg: [60, 61, 64], fg: [242, 243, 249] },
 { id: 'pearl', bg: [231, 232, 235], fg: [30, 35, 51] },
 { id: 'lilac', bg: [209, 200, 229], fg: [38, 33, 49] },
 { id: 'sky', bg: [189, 213, 231], fg: [22, 38, 49] },
 { id: 'mint', bg: [190, 221, 206], fg: [21, 41, 32] },
 { id: 'pistachio', bg: [212, 221, 184], fg: [35, 38, 21] },
 { id: 'honey', bg: [232, 209, 170], fg: [43, 35, 19] },
 { id: 'apricot', bg: [234, 201, 183], fg: [48, 32, 22] },
 { id: 'petal', bg: [232, 199, 205], fg: [49, 30, 34] },
];
// The chat's ground, for each theme its own. The dark ones run from true black to a lifted grey, each a deep colour of
// its own and not one black after another; the light ones are white with one clear breath of colour. `lift`: how much
// lighter the message field is, where the usual step would not show.
const GROUNDS = {
 dark: [
  { id: STOCK },
  { id: 'black', bg: [0, 0, 0], lift: 2.4 },
  { id: 'onyx', bg: [13, 13, 16], lift: 1.5 },
  { id: 'midnight', bg: [13, 17, 43] },
  { id: 'storm', bg: [24, 30, 43] },
  { id: 'abyss', bg: [5, 30, 37] },
  { id: 'forest', bg: [9, 27, 21] },
  { id: 'nebula', bg: [30, 16, 48] },
  { id: 'wine', bg: [35, 12, 22] },
  { id: 'cocoa', bg: [33, 21, 15] },
  { id: 'graphite', bg: [40, 41, 46] },
 ],
 light: [
  { id: STOCK },
  { id: 'cloud', bg: [240, 242, 246] },
  { id: 'cream', bg: [255, 249, 236] },
  { id: 'sand', bg: [245, 237, 223] },
  { id: 'apricot', bg: [255, 242, 232] },
  { id: 'petal', bg: [255, 240, 243] },
  { id: 'lilac', bg: [244, 240, 255] },
  { id: 'sky', bg: [235, 245, 255] },
  { id: 'mint', bg: [235, 249, 242] },
 ],
};
const TEXTURES = [{ id: STOCK }, ...(window.ChatTexture?.names || []).map(id => ({ id }))];
// A pick made from the colours offered before these goes to the nearest of these.
const MOVED = {
 bubble: { ink: 'graphite', slate: 'storm', navy: 'storm', patina: 'lagoon', pine: 'emerald', moss: 'emerald', bordeaux: 'raspberry', aubergine: 'orchid', tobacco: 'mocha', terracotta: 'ember', bone: 'pearl', sand: 'honey', plaster: 'apricot', roseash: 'petal', celadon: 'mint', mist: 'sky', wisteria: 'lilac', midnight: 'cobalt', indigo: 'cobalt', teal: 'lagoon', forest: 'emerald', plum: 'orchid', bronze: 'mocha', rose: 'raspberry', rosegold: 'apricot', blush: 'petal', peach: 'apricot', lavender: 'lilac', snow: 'pearl' },
 ground: {
  dark: { ink: 'onyx', slate: 'storm', navy: 'midnight', iron: 'forest', pine: 'forest', aubergine: 'nebula', bordeaux: 'wine', espresso: 'cocoa', indigo: 'midnight', teal: 'abyss', plum: 'nebula', rose: 'wine' },
  light: { porcelain: 'cloud', paper: 'cream', linen: 'sand', stone: 'cloud', plaster: 'apricot', celadon: 'mint', mist: 'sky', wisteria: 'lilac', pearl: 'cloud', blush: 'petal', rosegold: 'apricot', peach: 'apricot', lavender: 'lilac' },
 },
 texture: {},
};
// Which messages go with which ground, the best first: a full tone of the ground's own family, one across from it, and
// a pale one. Read the other way round it says which grounds go with a message.
const SUITS = {
 dark: {
  black: ['cobalt', 'violet', 'raspberry', 'pearl', 'pistachio'],
  onyx: ['lagoon', 'ember', 'pearl', 'honey'],
  midnight: ['cobalt', 'ocean', 'sky', 'apricot'],
  storm: ['storm', 'ocean', 'sky', 'petal'],
  abyss: ['lagoon', 'ocean', 'mint', 'apricot'],
  forest: ['emerald', 'lagoon', 'pistachio', 'honey'],
  nebula: ['violet', 'orchid', 'lilac', 'petal'],
  wine: ['raspberry', 'orchid', 'petal', 'apricot'],
  cocoa: ['mocha', 'ember', 'honey', 'apricot'],
  graphite: ['graphite', 'pearl', 'cobalt', 'mint'],
 },
 light: {
  cloud: ['graphite', 'storm', 'cobalt', 'sky'],
  cream: ['storm', 'mocha', 'ember', 'honey', 'emerald'],
  sand: ['mocha', 'graphite', 'lagoon', 'honey'],
  apricot: ['ember', 'raspberry', 'apricot', 'mocha'],
  petal: ['raspberry', 'orchid', 'petal', 'graphite'],
  lilac: ['violet', 'lilac', 'orchid', 'cobalt'],
  sky: ['ocean', 'cobalt', 'sky', 'storm'],
  mint: ['emerald', 'lagoon', 'mint', 'graphite'],
 },
};
const PARTS = { bubble: () => BUBBLES, ground: theme => GROUNDS[theme], texture: () => TEXTURES };
const BRAND = {
 dark: { bubble: 'cobalt', ground: 'graphite', texture: 'grain' },
 light: { bubble: 'storm', ground: 'cream', texture: 'grain' },
};
// Its message field is of the chat's own ground, whichever that is: a step lighter, with a trace of the cloth under the
// sidebar in it (dune at night, stone by day). Seen beside the ground, not before it.
const FIELD = { dark: { lift: 8, to: [160, 74, 31], trace: 0.022, border: 8 }, light: { white: 0.5, to: [207, 204, 196], trace: 0.05, border: -13 } };
function fieldOf(ground, name) {
 const { lift = 0, white = 0, to, trace } = FIELD[name];
 return ground.map((value, k) => { const own = value + lift + (255 - value - lift) * white; return Math.round(own + (to[k] - own) * trace); });
}
// What follows the ground: on the dark theme the message field, its edge and the fine line inside a card's rim are a
// touch lighter than the chat, by this much.
const LIFT = { composer: 7, border: 14, contour: 10 };
const STOCK_GROUND = { dark: [25, 25, 25], light: [255, 255, 255] };
const VEIL = { dark: 0.86, light: 0.84 };
const VARS = ['--user-bubble', '--user-bubble-fg', '--chat-texture', '--chat-bg', '--drop-veil-bg', '--composer-bg', '--composer-border', '--contour-inner', '--tint-bg', '--tint-border'];

// The opening's ground (splash.js), there only while it plays.
const OPENING = ['--opening-bg', '--opening-texture'];

const root = document.documentElement;
const listeners = new Set();
const list = color => color.join(', ');
const lifted = (color, by) => `rgb(${list(color.map(value => Math.min(255, Math.round(value + by))))})`;

function read() {
 let saved = null;
 try { saved = JSON.parse(localStorage.getItem(KEY)); } catch {}
 const look = {};
 for (const theme of ['dark', 'light']) {
  look[theme] = {};
  for (const part of Object.keys(PARTS)) {
   const was = saved?.[theme]?.[part], id = (part === 'ground' ? MOVED.ground[theme] : MOVED[part])?.[was] || was;
   look[theme][part] = PARTS[part](theme).some(item => item.id === id) ? id : STOCK;
  }
  // Come over from Ghost, the message field stays of the ground's own colour.
  if (saved?.[theme]?.field) look[theme].field = true;
 }
 return look;
}

let look = read();
const theme = () => root.dataset.theme === 'light' ? 'light' : 'dark';
const ghost = name => window.Theme?.slot?.(name) === `brand-${name}`;
const mine = (name = theme()) => ghost(name) ? { ...BRAND[name], field: true } : look[name];
const picked = (name, part) => PARTS[part](name).find(item => item.id === mine(name)[part]);

// The opening is always on the Ghost theme's ground, light or dark with the theme, whatever a person has made of their own.
function opening(name) {
 for (const key of OPENING) root.style.removeProperty(key);
 if (!root.classList.contains('is-splash')) return;
 const { ground, texture } = BRAND[name], tile = window.ChatTexture?.tile(texture, name);
 root.style.setProperty('--opening-bg', `rgb(${list(GROUNDS[name].find(item => item.id === ground).bg)})`);
 if (tile) root.style.setProperty('--opening-texture', tile);
}

function paint() {
 opening(theme());
 const name = theme(), bubble = picked(name, 'bubble'), ground = picked(name, 'ground');
 for (const key of VARS) root.style.removeProperty(key);
 if (bubble?.bg) {
  root.style.setProperty('--user-bubble', `rgb(${list(bubble.bg)})`);
  root.style.setProperty('--user-bubble-fg', list(bubble.fg));
 }
 const texture = window.ChatTexture?.tile(mine(name).texture, name);
 if (texture) { root.style.setProperty('--chat-texture', texture); root.dataset.texture = mine(name).texture; }
 else delete root.dataset.texture;
 if (mine(name).field) {
  const field = fieldOf(ground?.bg || STOCK_GROUND[name], name);
  root.style.setProperty('--tint-bg', `rgb(${list(field)})`);
  root.style.setProperty('--tint-border', lifted(field, FIELD[name].border));
  root.dataset.field = 'own';
 } else delete root.dataset.field;
 if (!ground?.bg) return;
 root.style.setProperty('--chat-bg', `rgb(${list(ground.bg)})`);
 root.style.setProperty('--drop-veil-bg', `rgba(${list(ground.bg)}, ${VEIL[name]})`);
 if (name !== 'dark') return;
 const lift = ground.lift || 1;
 root.style.setProperty('--composer-bg', lifted(ground.bg, LIFT.composer * lift));
 root.style.setProperty('--composer-border', lifted(ground.bg, LIFT.border * lift));
 root.style.setProperty('--contour-inner', lifted(ground.bg, LIFT.contour * lift));
}

function tell() {
 for (const listener of listeners) listener();
}

function keep() {
 try { localStorage.setItem(KEY, JSON.stringify(look)); } catch {}
 paint();
 tell();
}

paint();
window.Theme?.onChange(() => { paint(); tell(); });
window.addEventListener('splashend', () => opening(theme()), { once: true });
window.Theme?.onSettle?.(name => { look[name] = { ...mine(name) }; keep(); });
// Another window of the app picked a colour.
window.addEventListener('storage', event => {
 if (event.key !== KEY) return;
 look = read();
 paint();
 tell();
});

window.Look = {
 STOCK,
 get theme() { return theme(); },
 options: (part, name = theme()) => PARTS[part](name),
 get: (part, name = theme()) => mine(name)[part],
 // The colour of its message field on the ground it comes with, for the small picture of it in the settings.
 field: name => fieldOf(GROUNDS[name].find(item => item.id === BRAND[name].ground).bg, name),
 // What the Ghost theme is made of.
 brand: name => ({ ...BRAND[name] }),
 // The colours of `part` that go with what is picked for the other part, the best first; none while that is Default.
 suited(part, name = theme()) {
  if (part === 'texture') return [];
  const pairs = SUITS[name];
  if (part === 'bubble') return [...(pairs[mine(name).ground] || [])];
  return GROUNDS[name].filter(item => pairs[item.id]?.includes(mine(name).bubble)).map(item => item.id);
 },
 set(part, id, name = theme()) {
  if (!PARTS[part]?.(name).some(item => item.id === id) || mine(name)[part] === id) return;
  window.Theme?.settle?.();
  look[name][part] = id;
  if (part === 'ground' && id === STOCK) delete look[name].field;
  keep();
 },
 onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
 },
};
})();
