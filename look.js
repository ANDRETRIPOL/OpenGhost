(() => {
'use strict';

// The looks picked in Settings → Appearance: the colour of the user's own messages, the chat's ground and the texture of
// that ground (chat-texture.js). Each theme
// keeps its own pick, and until something is picked a theme looks as it always did. Like the theme, the pick lands on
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
  cream: ['mocha', 'ember', 'honey', 'emerald'],
  sand: ['mocha', 'graphite', 'lagoon', 'honey'],
  apricot: ['ember', 'raspberry', 'apricot', 'mocha'],
  petal: ['raspberry', 'orchid', 'petal', 'graphite'],
  lilac: ['violet', 'lilac', 'orchid', 'cobalt'],
  sky: ['ocean', 'cobalt', 'sky', 'storm'],
  mint: ['emerald', 'lagoon', 'mint', 'graphite'],
 },
};
const PARTS = { bubble: () => BUBBLES, ground: theme => GROUNDS[theme], texture: () => TEXTURES };
// What follows the ground: on the dark theme the message field, its edge and the fine line inside a card's rim are a
// touch lighter than the chat, by this much.
const LIFT = { composer: 7, border: 14, contour: 10 };
const VEIL = { dark: 0.86, light: 0.84 };
const VARS = ['--user-bubble', '--user-bubble-fg', '--chat-texture', '--chat-bg', '--drop-veil-bg', '--composer-bg', '--composer-border', '--contour-inner'];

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
   const was = saved?.[theme]?.[part], id = (part === 'ground' ? MOVED.ground[theme] : MOVED[part])[was] || was;
   look[theme][part] = PARTS[part](theme).some(item => item.id === id) ? id : STOCK;
  }
 }
 return look;
}

let look = read();
const theme = () => root.dataset.theme === 'light' ? 'light' : 'dark';
const picked = (name, part) => PARTS[part](name).find(item => item.id === look[name][part]);

function paint() {
 const name = theme(), bubble = picked(name, 'bubble'), ground = picked(name, 'ground');
 for (const key of VARS) root.style.removeProperty(key);
 if (bubble?.bg) {
  root.style.setProperty('--user-bubble', `rgb(${list(bubble.bg)})`);
  root.style.setProperty('--user-bubble-fg', list(bubble.fg));
 }
 const texture = window.ChatTexture?.tile(look[name].texture, name);
 if (texture) { root.style.setProperty('--chat-texture', texture); root.dataset.texture = look[name].texture; }
 else delete root.dataset.texture;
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

paint();
window.Theme?.onChange(() => { paint(); tell(); });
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
 get: (part, name = theme()) => look[name][part],
 // The colours of `part` that go with what is picked for the other part, the best first; none while that is Default.
 suited(part, name = theme()) {
  if (part === 'texture') return [];
  const pairs = SUITS[name];
  if (part === 'bubble') return [...(pairs[look[name].ground] || [])];
  return GROUNDS[name].filter(item => pairs[item.id]?.includes(look[name].bubble)).map(item => item.id);
 },
 set(part, id, name = theme()) {
  if (!PARTS[part]?.(name).some(item => item.id === id) || look[name][part] === id) return;
  look[name][part] = id;
  try { localStorage.setItem(KEY, JSON.stringify(look)); } catch {}
  paint();
  tell();
 },
 onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
 },
};
})();
