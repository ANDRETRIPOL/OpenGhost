(() => {
'use strict';

// Living wallpaper under the sidebar (Settings → Appearance, settings-appearance.js): soft folds of cloth that roll
// slowly away from the eye, lit from one side and lost at the top, in the dark or, those made for the light theme, in a
// bright haze. It lies behind the whole window, so the sidebar, the title bar and the seam round the chat are one
// picture; with none picked the window is as clear as ever. Each theme keeps its own pick.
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
// tone: which theme's words stand on it, the dark one's unless said; grain: how much of it, 0.17 unless said.
// folds: how close they stand across and along, amp: how high, turn: which way they run, from: where in the field. All
// of them are near each other in these: one far off made the whole field race past while one wallpaper became another.
const SCENES = {
 ocean: { deep: '16265c', base: '236fa3', light: '6596bb', fog: '0b0d14', folds: [0.70, 0.33], amp: 0.98, turn: 0.60, from: [20.9, 6.9], speed: 1 },
 dune: { deep: '3f140a', base: 'a04a1f', light: 'bd8456', fog: '0f0b0a', folds: [0.64, 0.33], amp: 1.0, turn: 0.55, from: [20.8, 6.3], speed: 0.85 },
 dusk: { deep: '2a0f6b', base: '8840bd', light: 'b688cc', fog: '0c0a14', folds: [0.70, 0.34], amp: 1.0, turn: 0.62, from: [21.2, 6.2], speed: 1 },
 silk: { deep: '241f2d', base: '5d5669', light: '807b88', fog: '0c0b0f', folds: [0.66, 0.32], amp: 0.98, turn: 0.66, from: [21.0, 6.6], speed: 0.9 },
 aurora: { deep: '0a2b1f', base: '1f8154', light: '559a7b', fog: '0a0d0c', folds: [0.72, 0.36], amp: 1.0, turn: 0.58, from: [20.6, 7.5], speed: 1 },
};
// For the light theme: matt cloth in the greys of good rooms, taupe, stone, smoke, sage and chalk rose, their shade of
// another undertone than their light. Each is a step darker than any light ground of the chat (look.js), so the chat lies
// on it as a lighter sheet: cloths of the ground's own bright hue ran into it, and the window looked like a sweet. The
// shade is no deeper than the dark words over it can bear. SUITS: which go with a ground, the closest first.
const SUITS = {
 cream: ['stone', 'taupe', 'sage'], sand: ['taupe', 'sage'], apricot: ['taupe', 'stone'], petal: ['stone', 'taupe'],
 lilac: ['mist', 'taupe'], sky: ['stone', 'mist'], cloud: ['mist', 'taupe'], mint: ['stone', 'sage'],
};
const PALE = { tone: 'light', grain: 0.06 };
Object.assign(SCENES, {
 taupe: { ...PALE, deep: 'baacae', base: 'd5c9c6', light: 'e4dfd8', fog: 'e0d9d3', folds: [0.64, 0.33], amp: 1.0, turn: 0.55, from: [20.8, 6.3], speed: 0.85 },
 stone: { ...PALE, deep: 'b2b1a8', base: 'cfccc4', light: 'e2dfd9', fog: 'dddad4', folds: [0.66, 0.32], amp: 0.98, turn: 0.66, from: [21.0, 6.6], speed: 0.9 },
 mist: { ...PALE, deep: 'a8b1be', base: 'c4ced5', light: 'e0e0dc', fog: 'd4dbde', folds: [0.70, 0.33], amp: 0.98, turn: 0.60, from: [20.9, 6.9], speed: 1 },
 sage: { ...PALE, deep: 'abb4a7', base: 'cacec2', light: 'e0e0d9', fog: 'dadbd3', folds: [0.72, 0.36], amp: 1.0, turn: 0.58, from: [20.6, 7.5], speed: 1 },
 rose: { ...PALE, deep: 'c0aaac', base: 'd8c8c5', light: 'e5ded9', fog: 'e2d8d3', folds: [0.70, 0.34], amp: 1.0, turn: 0.62, from: [21.2, 6.2], speed: 1 },
});
for (const scene of Object.values(SCENES)) { scene.tone ||= 'dark'; scene.grain ||= 0.17; }
// The Ghost theme's (theme.js), which never change.
const BRAND = { dark: 'dune', light: 'stone' };
const COLORS = ['deep', 'base', 'light', 'fog'];
const NUMBERS = ['amp', 'turn', 'grain'];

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
uniform float grain;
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
 color *= 1.0 + (hash(floor(gl_FragCoord.xy)) - 0.5) * grain;
 gl_FragColor = vec4(color, 1.0);
}`;

const rgb = hex => [0, 2, 4].map(at => parseInt(hex.slice(at, at + 2), 16) / 255);
const plain = id => { const scene = SCENES[id]; return { ...scene, ...Object.fromEntries(COLORS.map(name => [name, rgb(scene[name])])) }; };
const blend = (a, b, k) => typeof a === 'number' ? a + (b - a) * k : a.map((value, i) => value + (b[i] - value) * k);
const mixed = (a, b, k) => Object.fromEntries(Object.keys(b).map(key => [key, typeof b[key] === 'string' ? b[key] : blend(a[key], b[key], k)]));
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
 const at = Object.fromEntries(['span', 'middle', 'time', ...NUMBERS, 'folds', 'from', ...COLORS].map(name => [name, gl.getUniformLocation(program, name)]));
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
   for (const name of NUMBERS) gl.uniform1f(at[name], scene[name]);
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
const theme = () => root.dataset.theme === 'light' ? 'light' : 'dark';
const now = () => window.Theme?.choice === 'brand' ? BRAND[theme()] : picks[theme()];
// Kept as one name in the versions that had one pick for both themes: it stays the pick of both.
function read() {
 let saved = '';
 try { saved = localStorage.getItem(KEY) || ''; if (saved.startsWith('{')) saved = JSON.parse(saved); } catch { saved = ''; }
 return Object.fromEntries(['dark', 'light'].map(name => { const id = typeof saved === 'string' ? saved : saved[name]; return [name, SCENES[id] ? id : '']; }));
}
let picks = read(), picked = now();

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

// `at once`: with the theme the words over it change too, so it does not turn from one into the other.
function show(atOnce = false) {
 if (root.classList.contains('is-quick') || !document.body) return;
 clearTimeout(leaving);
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
 if (calm.matches || atOnce) { was = null; scene = plain(picked); }
 if (calm.matches) pace = 0;
 draw(performance.now());
 root.dataset.scene = picked;
 root.dataset.tone = SCENES[picked].tone;
 // The words over it are those of the picture's own tone, whatever the app's theme is.
 for (const part of document.querySelectorAll('.sidebar, .titlebar')) part.dataset.theme = SCENES[picked].tone;
 window.Theme?.titleBar();
 requestAnimationFrame(() => canvas?.classList.add('is-on'));
 wake();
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
 delete root.dataset.tone;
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
 names: Object.keys(SCENES),
 // What a theme is offered: its own five, and on the light theme the dark ones after them.
 options: (name = theme()) => (name === 'light' ? ['light', 'dark'] : ['dark']).map(tone => Object.keys(SCENES).filter(id => SCENES[id].tone === tone)),
 suited: (ground, name = theme()) => name === 'light' ? SUITS[ground] || [] : [],
 colors: id => SCENES[id] && Object.fromEntries(COLORS.map(name => [name, `#${SCENES[id][name]}`])),
 get picked() { return picked; },
 get tone() { return SCENES[picked]?.tone || ''; },
 pick(id) {
  const next = SCENES[id] ? id : '';
  if (next === now()) return;
  window.Theme?.settle?.();
  picks[theme()] = next;
  keep();
 },
 brand: name => BRAND[name],
 onChange(listener) { listeners.add(listener); return () => listeners.delete(listener); },
 // Small pictures of all of them for the settings, drawn once.
 thumbs() {
  if (thumbs.size) return thumbs;
  const small = Object.assign(document.createElement('canvas'), { width: THUMB, height: THUMB }), hand = painter(small, true);
  if (!hand) return thumbs;
  for (const id of Object.keys(SCENES)) { hand.draw(plain(id), 40, THUMB / 2); thumbs.set(id, small.toDataURL('image/webp', 0.9)); }
  hand.drop();
  return thumbs;
 },
 painter, plain,
};

function keep() {
 try { localStorage.setItem(KEY, JSON.stringify(picks)); } catch {}
 follow();
}

// What is shown is the pick of the theme on screen.
function follow(atOnce = false) {
 const next = now();
 if (next !== picked) {
  picked = next;
  if (next) show(atOnce); else hide();
 }
 for (const listener of listeners) listener(next);
}
window.Theme?.onChange?.(() => follow(true));
window.Theme?.onSettle?.(name => { picks[name] = BRAND[name]; keep(); });
if (picked) show();
})();
