(() => {
'use strict';

// Living wallpaper under the sidebar (Settings → Appearance, settings-appearance.js): soft folds of cloth that roll
// slowly away from the eye, lit from one side and lost in the dark at the top. It lies behind the whole window, so the
// sidebar, the title bar and the seam round the chat are one picture; with none picked the window is as clear as ever.
//
// Every frame is drawn by the graphics card: a net of some thousand knots, each lifted to the height of the cloth there,
// seen at a low angle. (Found point by point along the line of sight, the same picture took a weak card 23 ms a frame
// and slowed the whole app down.) Only what is not covered by the chat is drawn, thirty times a second, and nothing at
// all while the window is out of sight or another one is in front: the folds come to rest and move on when it is back.
const KEY = 'openghost.scene';
const root = document.documentElement;
const FRAME = 1000 / 30;
// How long one wallpaper takes to turn into another, and how fast the folds come to rest and set off again (ms).
const TURN = 800, REST = 700;
// Points of the picture to a point of the page, and the time of a frame: where the page itself cannot keep up (SLOW ms
// from frame to frame over LOOK of them), the next, cheaper one is taken for the rest of the sitting.
const LEVELS = [[1.5, FRAME], [1, FRAME], [0.7, FRAME * 2]];
const SLOW = 27, LOOK = 120;
// The corners of the chat are round, so the picture reaches a little under it.
const UNDER = 18;
const THUMB = 96;
// The net: how many points of the page lie between two columns of it, and its rows from the nearest to the farthest.
const COLUMN = 11, ROWS = 120, NEAR = 1.15, FAR = 13;

// deep, base, light: the cloth in the shade, lit, and where the light lies flat on it. fog: what it is lost in.
// folds: how close they stand across and along, amp: how high, turn: which way they run, from: where in the field. All
// of them are near each other in these: one far off made the whole field race past while one wallpaper became another.
const SCENES = {
 ocean: { deep: '16265c', base: '236fa3', light: '6596bb', fog: '0b0d14', folds: [0.70, 0.33], amp: 0.98, turn: 0.60, from: [20.9, 6.9], speed: 1 },
 dune: { deep: '3f140a', base: 'a04a1f', light: 'bd8456', fog: '0f0b0a', folds: [0.64, 0.33], amp: 1.0, turn: 0.55, from: [20.8, 6.3], speed: 0.85 },
 dusk: { deep: '2a0f6b', base: '8840bd', light: 'b688cc', fog: '0c0a14', folds: [0.70, 0.34], amp: 1.0, turn: 0.62, from: [21.2, 6.2], speed: 1 },
 silk: { deep: '241f2d', base: '5d5669', light: '807b88', fog: '0c0b0f', folds: [0.66, 0.32], amp: 0.98, turn: 0.66, from: [21.0, 6.6], speed: 0.9 },
 aurora: { deep: '0a2b1f', base: '1f8154', light: '559a7b', fog: '0a0d0c', folds: [0.72, 0.36], amp: 1.0, turn: 0.58, from: [20.6, 7.5], speed: 1 },
};
const COLORS = ['deep', 'base', 'light', 'fog'];

const VERTEX = `
precision highp float;
attribute vec2 knot;
uniform vec2 span;
uniform float middle, time, amp, turn;
uniform vec2 folds, from;
varying vec3 slope;
varying float away, rise;

vec3 lean(vec3 p) {
 p = fract(p * vec3(0.1031, 0.1030, 0.0973));
 p += dot(p, p.yxz + 33.33);
 return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0;
}

// Gradient noise: smooth all over, with no grid to be seen in it.
float noise(vec3 p) {
 vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
 return mix(
  mix(mix(dot(lean(i), f), dot(lean(i + vec3(1.0, 0.0, 0.0)), f - vec3(1.0, 0.0, 0.0)), u.x),
      mix(dot(lean(i + vec3(0.0, 1.0, 0.0)), f - vec3(0.0, 1.0, 0.0)), dot(lean(i + vec3(1.0, 1.0, 0.0)), f - vec3(1.0, 1.0, 0.0)), u.x), u.y),
  mix(mix(dot(lean(i + vec3(0.0, 0.0, 1.0)), f - vec3(0.0, 0.0, 1.0)), dot(lean(i + vec3(1.0, 0.0, 1.0)), f - vec3(1.0, 0.0, 1.0)), u.x),
      mix(dot(lean(i + vec3(0.0, 1.0, 1.0)), f - vec3(0.0, 1.0, 1.0)), dot(lean(i + vec3(1.0)), f - vec3(1.0)), u.x), u.y), u.z);
}

float height(vec2 p) {
 float c = cos(turn), s = sin(turn);
 vec2 q = mat2(c, -s, s, c) * p * folds + from;
 return amp * 1.7 * noise(vec3(q.x, q.y, time * 0.16)) + amp * 0.22 * noise(vec3(q * 2.1 + 9.0, time * 0.2));
}

void main() {
 // Where on the picture the column stands, and how far off the row lies: closer together the nearer they are.
 float across = mix(span.x, span.y, knot.x), z = ${NEAR.toFixed(2)} * pow(${(FAR / NEAR).toFixed(4)}, knot.y);
 vec2 p = vec2(across * z / 1.9, z);
 float e = 0.035 + z * 0.008, h = height(p);
 slope = vec3(h - height(p + vec2(e, 0.0)), e, h - height(p + vec2(0.0, e)));
 vec3 sight = vec3(p.x, h - 3.1, z);
 away = length(sight);
 rise = h;
 gl_Position = vec4((across - middle) * 2.0 / (span.y - span.x) * z, 1.42 * z + 1.9 * sight.y, (z - 7.0) / 7.0 * z, z);
}`;
const FRAGMENT = `
precision highp float;
uniform vec3 deep, base, light, fog;
varying vec3 slope;
varying float away, rise;

float hash(vec2 p) {
 vec3 q = fract(vec3(p.xyx) * 0.1031);
 q += dot(q, q.yzx + 33.33);
 return fract((q.x + q.y) * q.z);
}

void main() {
 // Light from the left and from before it, softly: the far side of each fold falls into its own deep tone.
 float lit = dot(normalize(slope), vec3(-0.637, 0.637, -0.4316));
 vec3 color = mix(deep, base, smoothstep(0.02, 0.8, lit));
 color = mix(color, light, 0.68 * smoothstep(0.8, 1.03, lit));
 color *= 0.9 + 0.14 * smoothstep(-0.6, 0.7, rise);
 // Farther off the cloth sinks into the dark, fold after fold.
 color = mix(color, fog, smoothstep(3.6, 11.5, away));
 // The grain of the cloth, and what keeps so slow a change of tone from showing steps.
 color *= 1.0 + (hash(floor(gl_FragCoord.xy)) - 0.5) * 0.17;
 gl_FragColor = vec4(color, 1.0);
}`;

const rgb = hex => [0, 2, 4].map(at => parseInt(hex.slice(at, at + 2), 16) / 255);
// A scene drawn from the colours of the chat's own picture (backdrops.js): the calm folds of silk with the picture's
// hue family, held at the same brightness as the hand-made scenes (the corridor is measured in tests/scene-from-picture.cjs).
const PICTURE = 'picture';
const BANDS = { deep: 0.022, base: 0.13, light: 0.25, fog: 0.004 };
const channel = (n, h, a, l) => l - a * Math.max(-1, Math.min(((n + h / 30) % 12) - 3, 9 - ((n + h / 30) % 12), 1));
const fromHsl = (h, s, l) => { s /= 100; l /= 100; const a = s * Math.min(l, 1 - l); return [channel(0, h, a, l), channel(8, h, a, l), channel(4, h, a, l)]; };
const glow = c => { const f = v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; const [r, g, b] = c.map(f); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
// Lightness solved so a colour of any hue is as bright as the hand-made scene's tone of the same name.
function toned(h, s, want) {
 let lo = 0, hi = 100;
 for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (glow(fromHsl(h, s, mid)) < want) lo = mid; else hi = mid; }
 return fromHsl(h, s, (lo + hi) / 2);
}
const silkPalette = () => Object.fromEntries(COLORS.map(name => [name, rgb(SCENES.silk[name])]));
// The picture's hue family and full colour; grey pictures get cloth grey, near colourless ones silk itself. The cloth
// keeps the picture's own strength (quiet pictures stay muted), and the shade turns only a little, so reds stay red.
function paletteOf(hue, chroma) {
 if (!Number.isFinite(hue) || !Number.isFinite(chroma) || chroma < 4) return silkPalette();
 hue = ((hue % 360) + 360) % 360;
 const full = Math.max(10, Math.min(68, chroma * 0.95));
 const shadow = (hue + 352) % 360, glint = (hue + 5) % 360;
 return {
  deep: toned(shadow, Math.min(75, full * 1.15), BANDS.deep),
  base: toned(hue, full, BANDS.base),
  light: toned(glint, Math.max(5, full * 0.58), BANDS.light),
  fog: toned(shadow, 20, BANDS.fog),
 };
}
// The picture's colours once read; silk's until then.
let own = null, ownId = '', ownFailed = '';
const plain = id => {
 if (id === PICTURE) { const cloth = plain('silk'); return own ? { ...cloth, ...own } : cloth; }
 const scene = SCENES[id]; return { ...scene, ...Object.fromEntries(COLORS.map(name => [name, rgb(scene[name])])) };
};
const blend = (a, b, k) => typeof a === 'number' ? a + (b - a) * k : a.map((value, i) => value + (b[i] - value) * k);
const mixed = (a, b, k) => Object.fromEntries(Object.keys(b).map(key => [key, blend(a[key], b[key], k)]));
const ease = k => k * k * (3 - 2 * k);

// A canvas that draws the folds, or null where the graphics card cannot.
function painter(canvas, keep = false) {
 const gl = canvas.getContext('webgl', { alpha: false, antialias: true, depth: true, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: keep });
 if (!gl) return null;
 const program = gl.createProgram();
 for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  gl.attachShader(program, shader);
 }
 gl.linkProgram(program);
 if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
 gl.useProgram(program);
 gl.enable(gl.DEPTH_TEST);
 gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
 const knot = gl.getAttribLocation(program, 'knot');
 gl.enableVertexAttribArray(knot);
 gl.vertexAttribPointer(knot, 2, gl.FLOAT, false, 0, 0);
 const at = Object.fromEntries(['span', 'middle', 'time', 'amp', 'turn', 'folds', 'from', ...COLORS].map(name => [name, gl.getUniformLocation(program, name)]));
 let columns = 0;
 // The net is laid column after column, so a stretch of the picture is drawn by its own columns alone.
 function weave(count) {
  columns = count;
  const knots = new Float32Array((count + 1) * (ROWS + 1) * 2), threads = new Uint16Array(count * ROWS * 6);
  for (let x = 0, k = 0; x <= count; x++) for (let y = 0; y <= ROWS; y++) { knots[k++] = x / count; knots[k++] = y / ROWS; }
  for (let x = 0, k = 0; x < count; x++) for (let y = 0; y < ROWS; y++) { const a = x * (ROWS + 1) + y, b = a + ROWS + 1; threads.set([a, b, a + 1, a + 1, b, b + 1], k); k += 6; }
  gl.bufferData(gl.ARRAY_BUFFER, knots, gl.STATIC_DRAW);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, threads, gl.STATIC_DRAW);
 }
 return {
  // `anchor`: where across the picture its middle is. `parts`: the stretches to draw, [x, y from the bottom, width,
  // height] in points of the picture; none, all of it. `scale`: points of the picture to a point of the page.
  draw(scene, time, anchor, scale = 1, parts = null) {
   const { width, height } = canvas, count = Math.min(500, Math.max(24, Math.ceil(width / scale / COLUMN)));
   if (count !== columns) weave(count);
   const half = height / 2, left = -anchor / half, right = (width - anchor) / half;
   gl.viewport(0, 0, width, height);
   gl.uniform2f(at.span, left, right);
   gl.uniform1f(at.middle, (left + right) / 2);
   gl.uniform1f(at.time, time);
   gl.uniform1f(at.amp, scene.amp);
   gl.uniform1f(at.turn, scene.turn);
   gl.uniform2fv(at.folds, scene.folds);
   gl.uniform2fv(at.from, scene.from);
   for (const name of COLORS) gl.uniform3fv(at[name], scene[name]);
   gl.clearColor(...scene.fog, 1);
   gl.disable(gl.SCISSOR_TEST);
   gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
   gl.enable(gl.SCISSOR_TEST);
   for (const part of parts || [[0, 0, width, height]]) {
    const first = Math.max(0, Math.floor(part[0] / width * count)), last = Math.min(count, Math.ceil((part[0] + part[2]) / width * count));
    gl.scissor(...part);
    gl.drawElements(gl.TRIANGLES, (last - first) * ROWS * 6, gl.UNSIGNED_SHORT, first * ROWS * 12);
   }
  },
  drop() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
 };
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const listeners = new Set();
let picked = '';
try { picked = localStorage.getItem(KEY) || ''; } catch {}
if (!SCENES[picked] && picked !== PICTURE) picked = '';

let canvas = null, paint = null, scene = null, was = null, goal = null, turned = 0, time = 40, pace = 1, before = 0, frame = 0, leaving = 0, seen = '', level = 0, late = [0, 0], last = 0;

const awake = () => !document.hidden && document.hasFocus() && !calm.matches;

// What the chats leave uncovered, one or two side by side: the sidebar, the seams beside them and those over and under.
function open(width, height, scale) {
 const boxes = [...document.querySelectorAll('.main')].map(el => el.getBoundingClientRect()).filter(box => box.width > 0 && box.height > 0).sort((a, b) => a.left - b.left);
 const now = boxes.map(box => [box.left, box.top, box.right, box.bottom].map(Math.round).join()).join(' ');
 const still = now && now === seen;
 seen = now;
 // On the move (the sidebar folds, the window grows) the whole is drawn, so a chat never uncovers a bare place.
 if (!still) return null;
 const x = value => Math.max(0, Math.min(width, Math.round(value * scale)));
 const top = Math.max(0, Math.round((innerHeight - Math.max(...boxes.map(box => box.top)) - UNDER) * scale)), bottom = Math.max(0, Math.round((innerHeight - Math.min(...boxes.map(box => box.bottom)) + UNDER) * scale));
 const parts = [];
 let from = 0;
 for (const box of boxes) {
  const left = x(box.left + UNDER), right = Math.max(left, x(box.right - UNDER));
  parts.push([from, 0, left - from, height], [left, top, right - left, height - top], [left, 0, right - left, bottom]);
  from = right;
 }
 parts.push([from, 0, width - from, height]);
 return parts.filter(part => part[2] > 0 && part[3] > 0);
}

function draw(now) {
 const scale = Math.min(LEVELS[level][0], devicePixelRatio || 1), width = Math.round(innerWidth * scale), height = Math.round(innerHeight * scale);
 if (!width || !height) return;
 if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; seen = ''; }
 if (was) {
  const k = Math.min(1, (now - turned) / TURN);
  scene = mixed(was, goal, ease(k));
  if (k >= 1) was = null;
 }
 const side = parseFloat(getComputedStyle(document.querySelector('.app') || root).getPropertyValue('--sidebar-size')) || 240;
 paint.draw(scene, time, side * 0.5 * scale, scale, open(width, height, scale));
}

function tick(now) {
 frame = 0;
 if (!paint) return;
 frame = requestAnimationFrame(tick);
 // How the page keeps up: a long pause is no slowness, the window was away.
 const gap = now - last;
 last = now;
 if (gap < 200) { late[0] += gap; late[1]++; }
 if (late[1] >= LOOK) { if (late[0] / late[1] > SLOW && level < LEVELS.length - 1) level++; late = [0, 0]; }
 const past = now - before;
 if (past < LEVELS[level][1] - 2) return;
 before = now;
 // The folds slow down to a stand when nobody looks and gather way again; once they stand nothing is drawn.
 const step = Math.min(past, 100);
 pace = Math.max(0, Math.min(1, pace + (awake() ? step : -step) / REST));
 time += step / 1000 * ease(pace) * scene.speed;
 draw(now);
 if (!pace && !was && !awake()) { cancelAnimationFrame(frame); frame = 0; }
}

function wake() {
 if (!paint || frame) return;
 before = performance.now() - FRAME;
 frame = requestAnimationFrame(tick);
}

function show() {
 if (root.classList.contains('is-quick') || !document.body) return;
 clearTimeout(leaving);
 if (picked === PICTURE && ownId !== (window.Backdrops?.get() || '')) { own = null; ownId = ''; ownFailed = ''; }
 if (!canvas) {
  canvas = document.createElement('canvas');
  canvas.className = 'side-scene';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  paint = painter(canvas);
  if (!paint) { canvas.remove(); canvas = null; return; }
  const own = canvas;
  // The graphics card was taken away (its driver started anew): the wallpaper is made again.
  own.addEventListener('webglcontextlost', () => { if (own !== canvas) return; clear(); setTimeout(() => { if (picked) show(); }, 500); });
  scene = plain(picked);
  was = null;
 } else {
  was = scene;
  goal = plain(picked);
  turned = performance.now();
 }
 if (calm.matches) { was = null; scene = plain(picked); pace = 0; }
 draw(performance.now());
 root.dataset.scene = picked;
 // The words over it are the dark theme's, whatever the app's is: the picture is always dark.
 for (const part of document.querySelectorAll('.sidebar, .titlebar')) part.dataset.theme = 'dark';
 window.Theme?.titleBar();
 requestAnimationFrame(() => canvas?.classList.add('is-on'));
 wake();
}

// The picture's colours, once read, come in over silk; another picture (or the other theme's picture) blends into its own.
function paintOwn() {
 if (picked !== PICTURE || !canvas) return;
 if (calm.matches) { was = null; scene = plain(PICTURE); draw(performance.now()); }
 else { was = scene; goal = plain(PICTURE); turned = performance.now(); wake(); }
}
function clearOwn() {
 if (!own && !ownId && !ownFailed) return false;
 own = null;
 ownId = '';
 ownFailed = '';
 thumbs.delete(PICTURE);
 return true;
}
let syncing = 0;
// Keeps the picture palette in step with the picked backdrop for the theme, whether or not the scene is shown, so the
// settings tile previews it before the scene is picked. A read that is no longer current is ignored.
async function sync(reason = '') {
 if (root.classList.contains('is-quick')) return;
 const mine = ++syncing;
 // Until the pictures are read, none is picked yet: do not mistake that for the picture being gone.
 await window.Backdrops?.ready?.();
 if (mine !== syncing) return;
 const back = window.Backdrops;
 // The catalog could not be read: keep the chosen scene and show neutral cloth until it can be read again.
 if (back && back.known === false) {
  if (clearOwn()) { paintOwn(); for (const listener of listeners) listener(picked); }
  return;
 }
 const id = back?.get() || '';
 if (!id) {
  // The selected picture was removed, or a saved pick no longer exists: silk, as the settings then show.
  if (picked === PICTURE && (reason === 'removed' || !!(back?.chosen || ''))) {
   clearOwn();
   window.SidebarScene.pick('silk');
   return;
  }
  // A theme without its own picture keeps the picked scene; switching back brings its colours again.
  if (clearOwn()) { paintOwn(); for (const listener of listeners) listener(picked); }
  return;
 }
 if (ownId === id && own) return;
 const got = await back.summary(id).catch(() => null);
 if (mine !== syncing) return;
 if (back.known === false || (back.get() || '') !== id) return;
 if (got) { ownId = id; own = paletteOf(got.hue, got.chroma); ownFailed = ''; }
 else { ownId = id; own = null; ownFailed = id; }
 thumbs.delete(PICTURE);
 paintOwn();
 for (const listener of listeners) listener(picked);
}

function clear() {
 cancelAnimationFrame(frame);
 frame = 0;
 const own = canvas, hand = paint;
 canvas = paint = null;
 seen = '';
 own?.remove();
 hand?.drop();
}

function hide() {
 delete root.dataset.scene;
 for (const part of document.querySelectorAll('.sidebar, .titlebar')) delete part.dataset.theme;
 window.Theme?.titleBar();
 canvas?.classList.remove('is-on');
 clearTimeout(leaving);
 leaving = setTimeout(clear, calm.matches ? 0 : 500);
}

document.addEventListener('visibilitychange', wake);
for (const name of ['focus', 'blur', 'resize']) window.addEventListener(name, wake);
// A window that is not the front one still answers the pointer: the sidebar may be folded or widened there.
document.addEventListener('pointermove', () => { if (!frame && paint) { const box = document.querySelector('.main')?.getBoundingClientRect(); if (box && !seen.startsWith(`${Math.round(box.left)},`)) wake(); } }, { passive: true });
calm.addEventListener('change', wake);

const thumbs = new Map();
window.SidebarScene = {
 names: [...Object.keys(SCENES), PICTURE],
 palette: paletteOf,
 get picked() { return picked; },
 // True when the picked backdrop's colours could not be read; the settings row says so.
 get unreadable() { return !!ownFailed; },
 pick(id) {
  if (root.classList.contains('is-quick')) return;
  const next = SCENES[id] || id === PICTURE ? id : '';
  // The picture's colours need a chat picture to take them from.
  if (next === PICTURE && !window.Backdrops?.get()) return;
  if (next === picked) {
   // Picking it again retries colours that could not be read.
   if (next === PICTURE && !own) sync();
   return;
  }
  picked = next;
  try { localStorage.setItem(KEY, next); } catch {}
  if (next) show(); else hide();
  for (const listener of listeners) listener(next);
  if (next === PICTURE) sync();
 },
 onChange(listener) { listeners.add(listener); return () => listeners.delete(listener); },
 // Small pictures of all of them for the settings, drawn once (a new picture's colours redraw its own).
 thumbs() {
  const all = [...Object.keys(SCENES), PICTURE];
  if (all.every(id => thumbs.has(id))) return thumbs;
  const small = Object.assign(document.createElement('canvas'), { width: THUMB, height: THUMB }), hand = painter(small, true);
  if (!hand) return thumbs;
  for (const id of all) if (!thumbs.has(id)) { hand.draw(plain(id), 40, THUMB / 2); thumbs.set(id, small.toDataURL('image/webp', 0.9)); }
  hand.drop();
  return thumbs;
 },
 painter, plain,
};
if (!root.classList.contains('is-quick')) {
 window.Backdrops?.onChange?.(reason => { sync(reason); });
 window.Theme?.onChange?.(() => { sync(); });
 if (picked) show();
 sync();
}
})();
