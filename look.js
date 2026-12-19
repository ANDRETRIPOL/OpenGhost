(() => {
'use strict';

// The colours picked in Settings → Appearance: app shell/panels (`chrome`), system controls/accents (`accent`), chat
// ground (`ground`), user messages (`bubble`), plus live agent/user-authored custom themes from ~/OpenGhost/themes/.
// Each theme (dark/light) keeps its own pick, and until something is picked a theme looks as it always did.
const KEY = 'openghost.look';
const CONTRAST_KEY = 'openghost.contrast';
const CUSTOM_KEY = 'openghost.customThemes';
const STOCK = 'stock';

const BUBBLES = [
 { id: STOCK },
 { id: 'ink', bg: [33, 30, 28], fg: [247, 238, 233] },
 { id: 'graphite', bg: [69, 72, 75], fg: [234, 241, 248] },
 { id: 'slate', bg: [52, 69, 76], fg: [232, 242, 246] },
 { id: 'navy', bg: [44, 58, 90], fg: [236, 240, 249] },
 { id: 'patina', bg: [58, 84, 84], fg: [231, 243, 243] },
 { id: 'pine', bg: [47, 74, 60], fg: [234, 243, 237] },
 { id: 'moss', bg: [74, 82, 54], fg: [239, 241, 233] },
 { id: 'bordeaux', bg: [102, 46, 51], fg: [248, 237, 237] },
 { id: 'aubergine', bg: [77, 53, 72], fg: [245, 237, 243] },
 { id: 'tobacco', bg: [94, 68, 50], fg: [247, 238, 233] },
 { id: 'terracotta', bg: [116, 66, 52], fg: [248, 238, 235] },
 { id: 'bone', bg: [227, 220, 207], fg: [36, 30, 20] },
 { id: 'sand', bg: [210, 196, 172], fg: [36, 30, 20] },
 { id: 'plaster', bg: [223, 194, 175], fg: [39, 29, 22] },
 { id: 'roseash', bg: [217, 196, 197], fg: [40, 27, 28] },
 { id: 'celadon', bg: [197, 210, 198], fg: [25, 34, 26] },
 { id: 'mist', bg: [188, 202, 210], fg: [22, 33, 39] },
 { id: 'wisteria', bg: [203, 193, 212], fg: [34, 29, 39] },
];

const GROUNDS = {
 dark: [
  { id: STOCK },
  { id: 'ink', bg: [26, 24, 22] },
  { id: 'graphite', bg: [31, 31, 33] },
  { id: 'slate', bg: [26, 31, 35] },
  { id: 'navy', bg: [22, 26, 36] },
  { id: 'iron', bg: [23, 29, 27] },
  { id: 'pine', bg: [22, 28, 23] },
  { id: 'aubergine', bg: [30, 24, 29] },
  { id: 'bordeaux', bg: [31, 23, 25] },
  { id: 'espresso', bg: [30, 25, 21] },
 ],
 light: [
  { id: STOCK },
  { id: 'porcelain', bg: [245, 245, 242] },
  { id: 'paper', bg: [250, 247, 241] },
  { id: 'linen', bg: [243, 238, 227] },
  { id: 'stone', bg: [238, 236, 231] },
  { id: 'plaster', bg: [246, 237, 231] },
  { id: 'celadon', bg: [237, 241, 236] },
  { id: 'mist', bg: [236, 240, 241] },
  { id: 'wisteria', bg: [241, 239, 244] },
 ],
};

// App shell & panels (sidebar backdrop, frame glow, active rows, menus, popovers).
const CHROMES = {
 dark: [
  { id: STOCK },
  { id: 'obsidian', bg: [15, 15, 17], glow: null },
  { id: 'ink', bg: [18, 16, 15], glow: [[76, 62, 52], [62, 50, 46], [56, 48, 42]] },
  { id: 'graphite', bg: [22, 22, 24], glow: [[64, 66, 72], [52, 54, 60], [48, 50, 56]] },
  { id: 'slate', bg: [17, 21, 25], glow: [[54, 78, 92], [44, 64, 80], [46, 66, 76]] },
  { id: 'navy', bg: [14, 17, 26], glow: [[52, 68, 114], [48, 54, 96], [42, 58, 86]] },
  { id: 'iron', bg: [15, 20, 19], glow: [[48, 82, 76], [42, 68, 66], [40, 64, 60]] },
  { id: 'pine', bg: [14, 20, 16], glow: [[48, 84, 60], [44, 70, 54], [40, 66, 52]] },
  { id: 'aubergine', bg: [21, 16, 21], glow: [[86, 54, 86], [72, 46, 80], [64, 46, 68]] },
  { id: 'bordeaux', bg: [23, 15, 17], glow: [[98, 48, 56], [82, 42, 52], [72, 44, 50]] },
  { id: 'espresso', bg: [22, 17, 14], glow: [[92, 66, 46], [76, 54, 42], [68, 52, 40]] },
 ],
 light: [
  { id: STOCK },
  { id: 'snow', bg: [246, 246, 246], glow: null },
  { id: 'porcelain', bg: [240, 240, 236], glow: [[224, 224, 216], [228, 226, 220], [248, 248, 244]] },
  { id: 'paper', bg: [244, 240, 232], glow: [[234, 224, 206], [238, 228, 212], [252, 249, 243]] },
  { id: 'linen', bg: [238, 233, 222], glow: [[226, 216, 198], [230, 220, 206], [248, 244, 236]] },
  { id: 'stone', bg: [234, 232, 227], glow: [[218, 216, 210], [222, 220, 216], [246, 245, 242]] },
  { id: 'plaster', bg: [242, 233, 227], glow: [[234, 214, 204], [236, 218, 210], [250, 244, 240]] },
  { id: 'celadon', bg: [231, 237, 231], glow: [[204, 224, 208], [212, 228, 218], [244, 249, 245]] },
  { id: 'mist', bg: [231, 236, 238], glow: [[200, 220, 230], [210, 224, 234], [244, 248, 250]] },
  { id: 'wisteria', bg: [236, 234, 241], glow: [[214, 208, 234], [220, 214, 238], [247, 246, 252]] },
 ],
};

// System buttons & accents (replaces forced yellow notes pill, tints notepad accent, links and selection).
const ACCENTS = {
 dark: [
  { id: STOCK },
  { id: 'neutral', neutral: true, bg: [120, 122, 128] },
  { id: 'sky', bg: [110, 178, 255], fg: [14, 22, 34] },
  { id: 'indigo', bg: [138, 148, 255], fg: [16, 18, 36] },
  { id: 'violet', bg: [178, 134, 255], fg: [24, 14, 38] },
  { id: 'emerald', bg: [84, 206, 146], fg: [12, 28, 20] },
  { id: 'teal', bg: [78, 198, 196], fg: [10, 28, 28] },
  { id: 'rose', bg: [242, 122, 152], fg: [36, 12, 20] },
  { id: 'coral', bg: [246, 144, 114], fg: [36, 16, 10] },
  { id: 'amber', bg: [244, 188, 72], fg: [32, 24, 8] },
 ],
 light: [
  { id: STOCK },
  { id: 'neutral', neutral: true, bg: [104, 106, 114] },
  { id: 'sky', bg: [28, 108, 214], fg: [255, 255, 255] },
  { id: 'indigo', bg: [68, 82, 214], fg: [255, 255, 255] },
  { id: 'violet', bg: [122, 68, 210], fg: [255, 255, 255] },
  { id: 'emerald', bg: [18, 138, 82], fg: [255, 255, 255] },
  { id: 'teal', bg: [14, 132, 132], fg: [255, 255, 255] },
  { id: 'rose', bg: [198, 52, 92], fg: [255, 255, 255] },
  { id: 'coral', bg: [202, 78, 46], fg: [255, 255, 255] },
  { id: 'amber', bg: [192, 128, 14], fg: [255, 255, 255] },
 ],
};

const MOVED = {
 bubble: { midnight: 'navy', ocean: 'navy', indigo: 'navy', teal: 'patina', forest: 'pine', plum: 'aubergine', bronze: 'tobacco', rose: 'bordeaux', rosegold: 'plaster', blush: 'roseash', peach: 'plaster', lavender: 'wisteria', snow: 'bone' },
 ground: {
  dark: { black: 'ink', midnight: 'navy', indigo: 'navy', teal: 'iron', forest: 'pine', plum: 'aubergine', rose: 'bordeaux' },
  light: { pearl: 'porcelain', sand: 'linen', blush: 'plaster', rosegold: 'plaster', peach: 'plaster', lavender: 'wisteria', mint: 'celadon' },
 },
 chrome: { dark: {}, light: {} },
 accent: { dark: {}, light: {} },
};

const SUITS = {
 dark: {
  ink: ['bone', 'sand', 'tobacco', 'terracotta', 'plaster'],
  graphite: ['bone', 'graphite', 'slate', 'mist'],
  slate: ['mist', 'slate', 'patina', 'bone'],
  navy: ['mist', 'navy', 'wisteria', 'bone'],
  iron: ['celadon', 'patina', 'pine', 'bone'],
  pine: ['celadon', 'pine', 'moss', 'sand'],
  aubergine: ['wisteria', 'aubergine', 'roseash', 'bone'],
  bordeaux: ['roseash', 'bordeaux', 'plaster', 'bone'],
  espresso: ['sand', 'tobacco', 'plaster', 'terracotta'],
 },
 light: {
  porcelain: ['graphite', 'slate', 'navy', 'mist', 'ink', 'bone'],
  paper: ['ink', 'tobacco', 'pine', 'sand', 'bone', 'terracotta'],
  linen: ['tobacco', 'moss', 'terracotta', 'sand', 'bone'],
  stone: ['graphite', 'patina', 'aubergine', 'sand', 'ink'],
  plaster: ['bordeaux', 'terracotta', 'aubergine', 'roseash', 'plaster'],
  celadon: ['pine', 'moss', 'slate', 'celadon', 'patina'],
  mist: ['navy', 'slate', 'patina', 'mist', 'graphite'],
  wisteria: ['aubergine', 'navy', 'graphite', 'wisteria', 'roseash'],
 },
};

const PARTS = {
 chrome: theme => CHROMES[theme],
 accent: theme => ACCENTS[theme],
 ground: theme => GROUNDS[theme],
 bubble: () => BUBBLES,
};
const LIFT = { composer: 5, border: 9, contour: 7 };
const VEIL = { dark: 0.86, light: 0.84 };

const root = document.documentElement;
const listeners = new Set();
const appliedVars = new Set();

const list = color => color.join(', ');
const shift = (color, by) => color.map(value => Math.max(0, Math.min(255, Math.round(value + by))));
const lifted = (color, by) => `rgb(${list(shift(color, by))})`;

function parseRgb(value) {
 if (Array.isArray(value) && value.length === 3) return value.map(Number);
 if (typeof value !== 'string') return null;
 const s = value.trim();
 const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
 if (hex) {
  const h = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
 }
 const rgb = s.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i) || s.match(/^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/);
 if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])].map(n => Math.max(0, Math.min(255, n)));
 return null;
}

function luma(rgb) {
 return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function setVar(key, val) {
 root.style.setProperty(key, val);
 appliedVars.add(key);
}

function clearVars() {
 for (const key of appliedVars) root.style.removeProperty(key);
 appliedVars.clear();
}

function buildFrame(stops, mode) {
 if (!stops || !stops.length) return 'none';
 const [a, b = a, c = b] = stops;
 if (typeof a === 'string') {
  return [
   `radial-gradient(58% 72% at 0% 0%, ${a}, transparent 72%)`,
   `radial-gradient(52% 64% at 0% 100%, ${b}, transparent 70%)`,
   `radial-gradient(26% 36% at 6% 50%, ${c}, transparent 60%)`,
  ].join(', ');
 }
 const alpha = mode === 'light' ? [0.85, 0.45, 0.12, 0.8, 0.4, 0.1, 0.72, 0.26] : [0.5, 0.26, 0.08, 0.42, 0.2, 0.06, 0.2, 0.07];
 return [
  `radial-gradient(58% 72% at 0% 0%, rgba(${list(a)}, ${alpha[0]}), rgba(${list(a)}, ${alpha[1]}) 38%, rgba(${list(a)}, ${alpha[2]}) 68%, transparent)`,
  `radial-gradient(52% 64% at 0% 100%, rgba(${list(b)}, ${alpha[3]}), rgba(${list(b)}, ${alpha[4]}) 38%, rgba(${list(b)}, ${alpha[5]}) 68%, transparent)`,
  `radial-gradient(26% 36% at 6% 50%, rgba(${list(c)}, ${alpha[6]}), rgba(${list(c)}, ${alpha[7]}) 50%, transparent)`,
 ].join(', ');
}

function applyAccentColor(rgb, mode, customFg = null) {
 const ink = customFg || (luma(rgb) > 152 ? [20, 22, 26] : [255, 255, 255]);
 setVar('--link-rgb', list(rgb));
 setVar('--selection-rgb', list(rgb));
 setVar('--notepad-accent', list(rgb));
 if (mode === 'dark') {
  setVar('--notes-pill-fill', `linear-gradient(rgba(${list(rgb)}, 0.88), rgba(${list(shift(rgb, -18))}, 0.84))`);
  setVar('--notes-pill-rim', `rgba(${list(shift(rgb, 56))}, 0.52)`);
  setVar('--notes-pill-fg', `rgb(${list(ink)})`);
  setVar('--notes-pill-count-bg', `rgb(${list(ink)})`);
  setVar('--notes-pill-count-fg', `rgb(${list(rgb)})`);
 } else {
  setVar('--notes-pill-fill', `linear-gradient(rgba(${list(rgb)}, 0.24), rgba(${list(rgb)}, 0.18)), rgba(255, 255, 255, 0.42)`);
  setVar('--notes-pill-rim', `rgba(${list(rgb)}, 0.34)`);
  setVar('--notes-pill-fg', 'var(--fg-primary)');
  setVar('--notes-pill-count-bg', `rgb(${list(rgb)})`);
  setVar('--notes-pill-count-fg', `rgb(${list(ink)})`);
 }
}

function applyNeutralAccent(mode) {
 if (mode === 'dark') {
  setVar('--notes-pill-fill', 'linear-gradient(180deg, rgba(54, 54, 60, 0.65), rgba(38, 38, 42, 0.65))');
  setVar('--notes-pill-rim', 'rgba(255, 255, 255, 0.16)');
  setVar('--notes-pill-fg', 'var(--fg-primary)');
  setVar('--notes-pill-count-bg', 'rgba(255, 255, 255, 0.88)');
  setVar('--notes-pill-count-fg', 'rgb(20, 20, 22)');
  setVar('--notepad-accent', '214, 218, 226');
  setVar('--link-rgb', '196, 204, 216');
  setVar('--selection-rgb', '148, 156, 170');
 } else {
  setVar('--notes-pill-fill', 'linear-gradient(180deg, rgba(255, 255, 255, 0.68), rgba(248, 249, 252, 0.68))');
  setVar('--notes-pill-rim', 'rgba(20, 30, 60, 0.12)');
  setVar('--notes-pill-fg', 'var(--fg-primary)');
  setVar('--notes-pill-count-bg', 'rgb(34, 36, 42)');
  setVar('--notes-pill-count-fg', 'rgb(255, 255, 255)');
  setVar('--notepad-accent', '72, 76, 86');
  setVar('--link-rgb', '56, 62, 74');
  setVar('--selection-rgb', '110, 118, 134');
 }
}

function read() {
 let saved = null;
 try { saved = JSON.parse(localStorage.getItem(KEY)); } catch {}
 const look = {};
 for (const mode of ['dark', 'light']) {
  look[mode] = {};
  for (const part of Object.keys(PARTS)) {
   const was = saved?.[mode]?.[part];
   const map = part === 'bubble' ? MOVED.bubble : (MOVED[part]?.[mode] || {});
   const id = map[was] || was;
   look[mode][part] = PARTS[part](mode).some(item => item.id === id) ? id : STOCK;
  }
 }
 return look;
}

function readContrast() {
 let saved = null;
 try { saved = JSON.parse(localStorage.getItem(CONTRAST_KEY)); } catch {}
 const clamp = v => Number.isFinite(Number(v)) ? Math.max(0, Math.min(100, Math.round(Number(v)))) : 0;
 return { dark: clamp(saved?.dark ?? 0), light: clamp(saved?.light ?? 0) };
}

function readCustomCache() {
 try {
  const data = JSON.parse(localStorage.getItem(CUSTOM_KEY));
  if (data && Array.isArray(data.items) && data.active) return data;
 } catch {}
 return { dir: '', items: [], active: { dark: '', light: '' } };
}

function saveCustomCache(data) {
 try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(data)); } catch {}
}

let look = read();
let contrast = readContrast();
let custom = readCustomCache();
const theme = () => root.dataset.theme === 'light' ? 'light' : 'dark';
const picked = (mode, part) => PARTS[part](mode).find(item => item.id === look[mode][part]);

function activeCustomObj(mode = theme()) {
 const id = custom.active?.[mode] || '';
 if (!id) return null;
 return custom.items.find(item => item.id === id) || null;
}

function applyTextContrast(level, mode) {
 const pct = Math.max(0, Math.min(100, Math.round(Number(level) || 0)));
 if (pct <= 0) return;
 const t = pct / 100;
 const primary = (0.85 + 0.15 * t).toFixed(3);
 const secondary = ((mode === 'light' ? 0.6 : 0.55) + (mode === 'light' ? 0.26 : 0.3) * t).toFixed(3);
 const tertiary = ((mode === 'light' ? 0.32 : 0.25) + 0.3 * t).toFixed(3);
 setVar('--fg-primary-opacity', primary);
 setVar('--fg-secondary-opacity', secondary);
 setVar('--fg-tertiary-opacity', tertiary);
 if (pct >= 20) {
  const shadowAlpha = (((pct - 20) / 80) * (mode === 'light' ? 0.62 : 0.72)).toFixed(3);
  const shadow = mode === 'light'
   ? `0 1px 8px rgba(255, 255, 255, ${shadowAlpha}), 0 0 2px rgba(255, 255, 255, ${shadowAlpha})`
   : `0 1px 10px rgba(0, 0, 0, ${shadowAlpha}), 0 0 2px rgba(0, 0, 0, ${shadowAlpha})`;
  setVar('--chat-text-shadow', shadow);
 }
}

function applyCustomTheme(item, mode) {
 const app = item.app || {}, chat = item.chat || {};
 if (app.bg) {
  const rgb = parseRgb(app.bg);
  setVar('--app-bg', rgb ? `rgb(${list(rgb)})` : app.bg);
  if (rgb) {
   setVar('--stage-ground', `rgb(${list(shift(rgb, mode === 'dark' ? 2 : -4))})`);
   if (!app.rowActive) setVar('--row-active-bg', lifted(rgb, mode === 'dark' ? 22 : 12));
   if (!app.menuBg) setVar('--menu-bg', lifted(rgb, mode === 'dark' ? 14 : 10));
   if (!app.popoverBg) setVar('--popover-bg', lifted(rgb, mode === 'dark' ? 12 : 10));
   if (!app.controlHover) setVar('--control-hover-bg', lifted(rgb, mode === 'dark' ? 16 : -6));
   if (!app.statsCard) setVar('--stats-card', lifted(rgb, mode === 'dark' ? 10 : 12));
  }
 }
 if (app.frame === 'none') setVar('--frame', 'none');
 else if (Array.isArray(app.frame)) setVar('--frame', buildFrame(app.frame, mode));
 else if (typeof app.frame === 'string' && app.frame) setVar('--frame', app.frame);
 else if (app.bg) setVar('--frame', 'none');
 if (app.rowActive) setVar('--row-active-bg', app.rowActive);
 if (app.menuBg) setVar('--menu-bg', app.menuBg);
 if (app.popoverBg) setVar('--popover-bg', app.popoverBg);
 if (app.controlHover) setVar('--control-hover-bg', app.controlHover);
 if (app.stageGround) setVar('--stage-ground', app.stageGround);
 if (app.statsCard) setVar('--stats-card', app.statsCard);

 if (app.accent === 'neutral') {
  applyNeutralAccent(mode);
 } else if (app.accent) {
  const rgb = parseRgb(app.accent), fg = parseRgb(app.accentFg);
  if (rgb) applyAccentColor(rgb, mode, fg);
 }
 if (app.link) { const rgb = parseRgb(app.link); if (rgb) setVar('--link-rgb', list(rgb)); }
 if (app.selection) { const rgb = parseRgb(app.selection); if (rgb) setVar('--selection-rgb', list(rgb)); }
 if (app.notesBg) setVar('--notes-pill-fill', app.notesBg);
 if (app.notesRim) setVar('--notes-pill-rim', app.notesRim);
 if (app.notesFg) setVar('--notes-pill-fg', app.notesFg);
 if (app.notesCountBg) setVar('--notes-pill-count-bg', app.notesCountBg);
 if (app.notesCountFg) setVar('--notes-pill-count-fg', app.notesCountFg);
 if (app.notepadAccent) { const rgb = parseRgb(app.notepadAccent); setVar('--notepad-accent', rgb ? list(rgb) : app.notepadAccent); }

 if (chat.bg) {
  const rgb = parseRgb(chat.bg);
  setVar('--chat-bg', rgb ? `rgb(${list(rgb)})` : chat.bg);
  if (rgb) {
   setVar('--drop-veil-bg', `rgba(${list(rgb)}, ${VEIL[mode]})`);
   if (mode === 'dark') {
    if (!chat.composerBg) setVar('--composer-bg', lifted(rgb, LIFT.composer));
    if (!chat.composerBorder) setVar('--composer-border', lifted(rgb, LIFT.border));
    if (!chat.contourInner) setVar('--contour-inner', lifted(rgb, LIFT.contour));
   }
  }
 }
 if (chat.composerBg) setVar('--composer-bg', chat.composerBg);
 if (chat.composerBorder) setVar('--composer-border', chat.composerBorder);
 if (chat.contourInner) setVar('--contour-inner', chat.contourInner);
 if (chat.bubbleBg) {
  const rgb = parseRgb(chat.bubbleBg);
  setVar('--user-bubble', rgb ? `rgb(${list(rgb)})` : chat.bubbleBg);
  const fg = parseRgb(chat.bubbleFg) || (rgb ? (luma(rgb) > 145 ? [24, 24, 28] : [245, 245, 248]) : null);
  if (fg) setVar('--user-bubble-fg', list(fg));
 } else if (chat.bubbleFg) {
  const fg = parseRgb(chat.bubbleFg);
  if (fg) setVar('--user-bubble-fg', list(fg));
 }
 if (chat.pictureDim !== undefined && Number.isFinite(Number(chat.pictureDim))) {
  setVar('--chat-picture-dim', `${Math.max(0, Math.min(92, Math.round(Number(chat.pictureDim))))}%`);
 }
 if (chat.textContrast !== undefined && Number.isFinite(Number(chat.textContrast))) {
  applyTextContrast(chat.textContrast, mode);
 }
 if (item.vars && typeof item.vars === 'object') {
  for (const [k, v] of Object.entries(item.vars)) {
   if (/^--[a-z0-9-]+$/i.test(k) && typeof v === 'string') setVar(k, v);
  }
 }
}

function paint() {
 const mode = theme();
 const chrome = picked(mode, 'chrome');
 const accent = picked(mode, 'accent');
 const ground = picked(mode, 'ground');
 const bubble = picked(mode, 'bubble');
 clearVars();

 if (chrome?.bg) {
  setVar('--app-bg', `rgb(${list(chrome.bg)})`);
  setVar('--frame', buildFrame(chrome.glow, mode));
  setVar('--stage-ground', lifted(chrome.bg, mode === 'dark' ? 2 : -5));
  if (mode === 'dark') {
   setVar('--row-active-bg', lifted(chrome.bg, 23));
   setVar('--menu-bg', lifted(chrome.bg, 16));
   setVar('--popover-bg', lifted(chrome.bg, 14));
   setVar('--control-hover-bg', lifted(chrome.bg, 18));
   setVar('--stats-card', lifted(chrome.bg, 11));
  } else {
   setVar('--menu-bg', lifted(chrome.bg, 12));
   setVar('--popover-bg', lifted(chrome.bg, 12));
   setVar('--control-hover-bg', lifted(chrome.bg, -6));
  }
 }

 if (accent?.neutral) {
  applyNeutralAccent(mode);
 } else if (accent?.bg) {
  applyAccentColor(accent.bg, mode, accent.fg);
 }

 if (bubble?.bg) {
  setVar('--user-bubble', `rgb(${list(bubble.bg)})`);
  setVar('--user-bubble-fg', list(bubble.fg));
 }

 if (ground?.bg) {
  setVar('--chat-bg', `rgb(${list(ground.bg)})`);
  setVar('--drop-veil-bg', `rgba(${list(ground.bg)}, ${VEIL[mode]})`);
  if (mode === 'dark') {
   setVar('--composer-bg', lifted(ground.bg, LIFT.composer));
   setVar('--composer-border', lifted(ground.bg, LIFT.border));
   setVar('--contour-inner', lifted(ground.bg, LIFT.contour));
  }
 }

 const activeItem = activeCustomObj(mode);
 if (activeItem) applyCustomTheme(activeItem, mode);
 if (contrast[mode] > 0) applyTextContrast(contrast[mode], mode);
}

function tell() {
 for (const listener of listeners) listener();
}

function ingestCustom(payload) {
 if (!payload || !Array.isArray(payload.items)) return;
 custom = {
  dir: payload.dir || '',
  items: payload.items,
  active: payload.active || { dark: '', light: '' },
 };
 saveCustomCache(custom);
 paint();
 tell();
}

paint();
window.Theme?.onChange(() => { paint(); tell(); });
window.addEventListener('storage', event => {
 if (event.key === KEY) {
  look = read();
  paint();
  tell();
 } else if (event.key === CONTRAST_KEY) {
  contrast = readContrast();
  paint();
  tell();
 } else if (event.key === CUSTOM_KEY) {
  custom = readCustomCache();
  paint();
  tell();
 }
});

if (window.openghost?.themes) {
 window.openghost.themes.onChange(payload => ingestCustom(payload));
 window.openghost.themes.list().then(payload => ingestCustom(payload)).catch(() => {});
}

window.Look = {
 STOCK,
 get theme() { return theme(); },
 options: (part, mode = theme()) => PARTS[part]?.(mode) || [],
 get: (part, mode = theme()) => look[mode]?.[part] || STOCK,
 suited(part, mode = theme()) {
  const pairs = SUITS[mode];
  if (part === 'bubble') return [...(pairs[look[mode].ground] || [])];
  if (part === 'ground') return GROUNDS[mode].filter(item => pairs[item.id]?.includes(look[mode].bubble)).map(item => item.id);
  return [];
 },
 set(part, id, mode = theme()) {
  if (!PARTS[part]?.(mode).some(item => item.id === id) || look[mode][part] === id) return;
  look[mode][part] = id;
  try { localStorage.setItem(KEY, JSON.stringify(look)); } catch {}
  paint();
  tell();
 },
 getContrast: (mode = theme()) => contrast[mode] || 0,
 setContrast(value, { mode = theme(), notify = true } = {}) {
  const next = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  if (contrast[mode] === next) return;
  contrast[mode] = next;
  try { localStorage.setItem(CONTRAST_KEY, JSON.stringify(contrast)); } catch {}
  paint();
  if (notify) tell();
 },
 customThemes: () => custom.items.slice(),
 customDir: () => custom.dir || '',
 activeCustom: (mode = theme()) => custom.active?.[mode] || '',
 async setCustom(id, mode = theme()) {
  const next = typeof id === 'string' ? id : '';
  const item = next ? custom.items.find(t => t.id === next) : null;
  if (item && (item.base === 'dark' || item.base === 'light') && item.base !== mode) {
   window.Theme?.set(item.base);
   mode = item.base;
  }
  custom = { ...custom, active: { ...custom.active, [mode]: next } };
  saveCustomCache(custom);
  paint();
  tell();
  if (window.openghost?.themes) {
   const updated = await window.openghost.themes.activate(mode, next).catch(() => null);
   if (updated) ingestCustom(updated);
  }
 },
 async removeCustom(id) {
  if (!id || !window.openghost?.themes) return;
  const updated = await window.openghost.themes.remove(id).catch(() => null);
  if (updated) ingestCustom(updated);
 },
 openThemesFolder() {
  return window.openghost?.themes?.openDir?.();
 },
 onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
 },
};
})();
