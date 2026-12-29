(() => {
'use strict';

// Zero-lag native hardware cursor: renders our exact rounded tail-less geometric arrow and its
// liquid-morph frames to a crisp vertical bar (|), plus smooth multi-step color transitions over
// inverted surfaces (such as user message bubbles), as pre-decoded HiDPI SVG data-URL cursors
// driven directly by the OS hardware cursor plane (Windows / macOS / Linux).
//
// Key anti-flicker & smoothness guarantees:
// - Descendants inherit the cursor, so a frame put on a message reaches its paragraphs, spans and padding
//   with ZERO 1-frame flash back to the base arrow or old color.
// - Every element a frame reaches is restyled, so in a long answer the frame goes only to the block under the
//   pointer, its two neighbours and the gaps between them: the cost stays the same however long the answer is.
// - A cursor with a meaning (resize, grab, crosshair, zoom) is left alone wherever the app declares one.
// - Leaving text reverses immediately (0 ms forward-lag) and fast whips across outer containers
//   never strobe between arrow and bar.
// - Fast prose fly-overs (high pointer speed) wait briefly before triggering a morph so brushing
//   past text never twitches, while inputs/textareas and deliberate hovers respond immediately.

const STEPS = 12;                 // 13 shape frames: 0 = arrow, 12 = vertical bar
const COLOR_STEPS = 6;            // 7 tonal steps: 0 = dark ink (light theme), 6 = ivory ink (dark theme)
const MORPH_SPRING = [320, 34];   // Crisp critically-damped ~200 ms liquid morph, zero overshoot
const COLOR_SPRING = [190, 25];   // Silky ~260 ms tonal blend across inverted surfaces
const BAR_H = 22;
const BAR_HALF_W = 0.96;
const HOT_X = 16;
const HOT_Y = 18;
const CANVAS_SIZE = 40;
const SAME_SCOPE_LEAVE_MS = 20;   // Micro-bridge only within the same text block (inline span borders)
const FAST_SWEEP_SPEED = 1.15;    // px/ms (~1150 px/s): fly-over speed threshold on read-only prose
const FAST_ENTER_DELAY_MS = 34;   // Wait before morphing if pointer is flying fast across prose

// Exact 4-vertex geometric arrow measured 1:1 from the reference silhouette (58.5 × 77.5 scaled to 15.5 × 20.5 px),
// anchored in hotspot-relative coordinates so (0, 0) sits right at the rounded top-left click tip.
const ARROW = {
 pts: [
  [-1.19, -3.04],   // P0: top-left corner (r=1.59 -> rounded tip sits at 0,0)
  [17.06, 15.21],   // P1: right corner (45° hypotenuse, horizontal bottom shelf)
  [5.69, 15.21],    // P2: inner concave notch (~47% across)
  [-1.19, 22.09],   // P3: bottom-left corner (45° lower slope, vertical left spine)
 ],
 rad: [1.59, 1.59, 0.66, 1.59],
};

// Cursors that tell what a press will do. The app declares them with !important, and we never paint over them.
const MEANT = /^(grab|grabbing|crosshair|zoom-in|not-allowed|[a-z]+-resize)$/;
const hasMeaning = el => MEANT.test(getComputedStyle(el).cursor);

// How many elements are restyled as one, and from how many on the morph takes three poses instead of thirteen
// (only a single block of code or a table of that size gets there).
const ROOMY = 90;
const HUGE = 500;
// Words of one of these run into each other: the cursor may not change between them.
const WORDS = 'pre, p, h1, h2, h3, h4, h5, h6';

// Interactive UI controls stay as our rounded arrow (never morph into a text bar, never show OS hand).
const INTERACTIVE_SELECTOR = [
 'a',
 'button',
 'summary',
 '[role="button"]',
 '[role="tab"]',
 '[role="menuitem"]',
 '[role="option"]',
 '[role="slider"]',
 '[role="switch"]',
 '.scrollbar',
 '.link-chip',
 '.composer-link',
 'og-mode-card',
].join(',');

const NON_TEXT_INPUT_TYPES = new Set([
 'button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit',
]);

// Endpoints for smooth tonal interpolation: c=0 is light-theme charcoal ink, c=1 is dark-theme ivory ink.
const INK_DARK = { r: 44, g: 41, b: 48, sr: 255, sg: 255, sb: 255, sa: 0.30, shadowOp: 0.16, shadowDy: 1.15, shadowBlur: 1.35 };
const INK_LIGHT = { r: 243, g: 243, b: 247, sr: 14, sg: 14, sb: 18, sa: 0.48, shadowOp: 0.42, shadowDy: 1.25, shadowBlur: 1.50 };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const currentTheme = () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
const baseColorGoal = (theme, inverted) => {
 const darkTheme = theme === 'dark';
 return (inverted ? !darkTheme : darkTheme) ? 1 : 0;
};

function stepSpring(state, goal, [k, c], dt) {
 const steps = Math.max(1, Math.ceil(dt / 0.008));
 const h = dt / steps;
 for (let i = 0; i < steps; i++) {
  state[1] += ((goal - state[0]) * k - state[1] * c) * h;
  state[0] += state[1] * h;
 }
 if (Math.abs(goal - state[0]) < 0.005 && Math.abs(state[1]) < 0.02) {
  state[0] = goal;
  state[1] = 0;
  return false;
 }
 return true;
}

// Build an exact, C1-continuous SVG path for any 4-vertex rounded polygon (handles convex AND concave corners,
// smoothly passing through the straight inflection point as inner notch P2 unfolds into the vertical bar).
function roundedPolygonPath(pts, rad) {
 const n = pts.length;
 const segs = new Array(n);
 for (let i = 0; i < n; i++) {
  const prev = pts[(i + n - 1) % n];
  const curr = pts[i];
  const next = pts[(i + 1) % n];
  const v1x = prev[0] - curr[0], v1y = prev[1] - curr[1];
  const v2x = next[0] - curr[0], v2y = next[1] - curr[1];
  const l1 = Math.hypot(v1x, v1y);
  const l2 = Math.hypot(v2x, v2y);
  if (l1 < 1e-4 || l2 < 1e-4) {
   segs[i] = { x1: curr[0], y1: curr[1], x2: curr[0], y2: curr[1], r: 0, sweep: 1 };
   continue;
  }
  const u1x = v1x / l1, u1y = v1y / l1;
  const u2x = v2x / l2, u2y = v2y / l2;
  const dot = clamp(u1x * u2x + u1y * u2y, -1, 1);
  const half = Math.acos(dot) * 0.5;
  const tanHalf = Math.tan(half);
  const rWant = rad[i];
  if (rWant <= 0.02 || !Number.isFinite(tanHalf) || tanHalf > 40 || tanHalf < 1e-4) {
   segs[i] = { x1: curr[0], y1: curr[1], x2: curr[0], y2: curr[1], r: 0, sweep: 1 };
   continue;
  }
  const d = Math.min(rWant / tanHalf, l1 * 0.495, l2 * 0.495);
  const rEff = d * tanHalf;
  const cross = (-v1x) * v2y - (-v1y) * v2x;
  const sweep = cross >= 0 ? 1 : 0;
  segs[i] = {
   x1: curr[0] + u1x * d,
   y1: curr[1] + u1y * d,
   x2: curr[0] + u2x * d,
   y2: curr[1] + u2y * d,
   r: rEff,
   sweep,
  };
 }
 const f = v => v.toFixed(2);
 let d = `M${f(segs[0].x1)} ${f(segs[0].y1)}`;
 for (let i = 0; i < n; i++) {
  const s = segs[i];
  if (i > 0) d += `L${f(s.x1)} ${f(s.y1)}`;
  if (s.r > 0.04) d += `A${f(s.r)} ${f(s.r)} 0 0 ${s.sweep} ${f(s.x2)} ${f(s.y2)}`;
 }
 return `${d}Z`;
}

function morphPath(t, barH = BAR_H) {
 const m = clamp(t, 0, 1);
 const hh = barH * 0.5;
 const barPts = [
  [-BAR_HALF_W, -hh],
  [BAR_HALF_W, -hh],
  [BAR_HALF_W, hh],
  [-BAR_HALF_W, hh],
 ];
 const pts = ARROW.pts.map((p, i) => [lerp(p[0], barPts[i][0], m), lerp(p[1], barPts[i][1], m)]);
 const rad = ARROW.rad.map(r => lerp(r, BAR_HALF_W, m));
 return roundedPolygonPath(pts, rad);
}

// Build an SVG data-URL cursor for shape morph m in [0..1] and ink lightness c in [0..1] (0 = charcoal, 1 = ivory).
function buildSvgDataUrl(m, c) {
 const d = morphPath(m, BAR_H);
 const r = Math.round(lerp(INK_DARK.r, INK_LIGHT.r, c));
 const g = Math.round(lerp(INK_DARK.g, INK_LIGHT.g, c));
 const b = Math.round(lerp(INK_DARK.b, INK_LIGHT.b, c));
 const sr = Math.round(lerp(INK_DARK.sr, INK_LIGHT.sr, c));
 const sg = Math.round(lerp(INK_DARK.sg, INK_LIGHT.sg, c));
 const sb = Math.round(lerp(INK_DARK.sb, INK_LIGHT.sb, c));
 const sa = lerp(INK_DARK.sa, INK_LIGHT.sa, c).toFixed(2);
 const sw = lerp(0.95, 0.45, m).toFixed(2);
 const shOp = lerp(INK_DARK.shadowOp, INK_LIGHT.shadowOp, c).toFixed(2);
 const shDy = lerp(INK_DARK.shadowDy, INK_LIGHT.shadowDy, c).toFixed(2);
 const shBlur = lerp(INK_DARK.shadowBlur, INK_LIGHT.shadowBlur, c).toFixed(2);
 const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}" viewBox="${-HOT_X} ${-HOT_Y} ${CANVAS_SIZE} ${CANVAS_SIZE}">`
  + `<defs><filter id="s" x="-40%" y="-40%" width="180%" height="180%">`
  + `<feDropShadow dx="0" dy="${shDy}" stdDeviation="${shBlur}" flood-color="#000" flood-opacity="${shOp}"/>`
  + `</filter></defs>`
  + `<path d="${d}" fill="rgb(${r},${g},${b})" stroke="rgba(${sr},${sg},${sb},${sa})" stroke-width="${sw}" stroke-linejoin="round" paint-order="stroke fill" filter="url(#s)"/>`
  + `</svg>`;
 return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// The container whose text, toolbar and padding share one cursor: a message, the composer, a card of an answer.
function scopeOf(el) {
 if (!el || el.nodeType !== 1) return null;
 const send = el.closest?.('send-button.composer-send');
 if (send && !send.hasAttribute('disabled')) return send;
 const msg = el.closest?.('.message');
 if (msg) return msg;
 const comp = el.closest?.('.composer');
 if (comp) return comp;
 const card = el.closest?.('.multi-card-body');
 if (card) return card;
 return el;
}

const sizeOf = el => el.getElementsByTagName('*').length;

// Where a frame goes for the element under the pointer: `parts` with all they hold, and `wide`, the long text around
// them, which takes the frame for its own gaps only.
function zoneOf(el) {
 const root = scopeOf(el);
 if (!root) return null;
 if (root.shadowRoot || sizeOf(root) <= ROOMY) return { parts: [root], wide: null, huge: false };
 const words = el.closest(WORDS);
 let part = words && root.contains(words) ? words : null, wide = null;
 for (let node = part ? part.parentElement : el; node; node = node.parentElement) {
  if (sizeOf(node) > ROOMY) { wide = node; break; }
  part = node;
  if (node === root) break;
 }
 if (part === root) return { parts: [root], wide: null, huge: sizeOf(root) > HUGE };
 if (wide && !root.contains(wide)) wide = null;
 const near = part ? [part.previousElementSibling, part.nextElementSibling].filter(n => n && sizeOf(n) <= ROOMY && !hasMeaning(n)) : [];
 return {
  parts: part ? [part, ...near] : [],
  wide,
  huge: !!part && sizeOf(part) > HUGE || !!wide && wide.childElementCount > HUGE,
 };
}

function isEditable(el) {
 if (!el || el.nodeType !== 1) return false;
 const tag = el.tagName;
 if (tag === 'TEXTAREA') return !el.disabled;
 if (tag === 'INPUT') return !el.disabled && !NON_TEXT_INPUT_TYPES.has((el.type || 'text').toLowerCase());
 return !!el.isContentEditable;
}

function isInvertedSurface(el) {
 if (!el || el.nodeType !== 1) return false;
 if (el.closest?.('.message-bubble')) return true;
 const send = el.closest?.('send-button.composer-send');
 if (send && !send.hasAttribute('disabled')) return true;
 return false;
}

function caretAt(x, y) {
 if (document.caretPositionFromPoint) {
  const pos = document.caretPositionFromPoint(x, y);
  if (pos && pos.offsetNode) return { node: pos.offsetNode, offset: pos.offset };
 }
 if (document.caretRangeFromPoint) {
  const range = document.caretRangeFromPoint(x, y);
  if (range && range.startContainer) return { node: range.startContainer, offset: range.startOffset };
 }
 return null;
}

function probeText(x, y, target, wasText = false) {
 if (!target || target.nodeType !== 1) return null;
 if (target.shadowRoot) return { interactive: true };

 if (isEditable(target)) return { text: true, editable: true };

 const field = target.closest('.composer-field');
 if (field && !target.closest('.scrollbar') && !field.closest('.composer.is-asking, .composer.is-unconnected')) {
  return { text: true, editable: true };
 }

 if (target.closest(INTERACTIVE_SELECTOR)) return { interactive: true };

 const cs = getComputedStyle(target);
 const us = cs.userSelect || cs.webkitUserSelect || '';
 if (us === 'none') return null;

 const hit = caretAt(x, y);
 if (!hit || hit.node.nodeType !== 3) return null;
 const text = hit.node.nodeValue;
 if (!text || !text.trim()) return null;

 const parent = hit.node.parentElement;
 if (!parent || parent.closest(INTERACTIVE_SELECTOR)) return null;
 const pcs = getComputedStyle(parent);
 if ((pcs.userSelect || pcs.webkitUserSelect) === 'none') return null;

 // Spatial hysteresis: entering text requires landing tightly on real glyphs (±1.5 px), while
 // staying in text mode keeps a forgiving cushion (±7 px) across word spaces and line gaps.
 // Prevents phantom bar re-triggers from 1 mm hand tremors just outside a text edge.
 const padX = wasText ? 7 : 1.5;
 const padY = wasText ? 5 : 1;
 const len = text.length;
 const from = Math.max(0, Math.min(hit.offset, len - 1));
 const inside = (idx) => {
  if (!wasText && (idx === 0 || idx === len - 1) && /\s/.test(text[idx])) return false;
  const range = document.createRange();
  range.setStart(hit.node, idx);
  range.setEnd(hit.node, Math.min(len, idx + 1));
  const r = range.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && x >= r.left - padX && x <= r.right + padX && y >= r.top - padY && y <= r.bottom + padY;
 };
 let near = inside(from);
 if (!near && hit.offset > 0) near = inside(hit.offset - 1);
 return near ? { text: true, editable: false } : null;
}

class CustomCursor {
 constructor() {
  // Sparse cache of pre-decoded SVG cursor strings keyed by `mIdx * (COLOR_STEPS + 1) + cIdx`.
  this.frameCache = new Map();
  this.preloaded = [];

  this.theme = currentTheme();
  this.inverted = false;
  this.textMode = false;
  this.selecting = false;

  this.x = -1;
  this.y = -1;
  this.lastMoveTime = 0;
  this.speed = 0;
  this.lastTarget = null;
  this.zone = null;
  this.handsOff = false;
  this.pendingProbe = false;
  this.leaveTimer = 0;
  this.enterTimer = 0;

  this.morph = [0, 0];
  this.morphGoal = 0;
  const initColor = baseColorGoal(this.theme, false);
  this.color = [initColor, 0];
  this.colorGoal = initColor;

  this.raf = 0;
  this.lastTime = 0;

  // The elements that carry the current frame, each with the frame it carries.
  this.applied = new Map();

  this.tick = this.tick.bind(this);
  this.applyBaseTheme(true);
  this.preloadFrames();
  this.bind();
 }

 frameCss(mIdx, cIdx) {
  const key = mIdx * (COLOR_STEPS + 1) + cIdx;
  let entry = this.frameCache.get(key);
  if (!entry) {
   const url = buildSvgDataUrl(mIdx / STEPS, cIdx / COLOR_STEPS);
   const css = `url("${url}") ${HOT_X} ${HOT_Y}, default`;
   entry = { url, css };
   this.frameCache.set(key, entry);
  }
  return entry.css;
 }

 decodeKey(mIdx, cIdx) {
  this.frameCss(mIdx, cIdx);
  const entry = this.frameCache.get(mIdx * (COLOR_STEPS + 1) + cIdx);
  if (!entry || entry.decoded) return;
  entry.decoded = true;
  const img = new Image();
  img.src = entry.url;
  img.decode?.().catch(() => {});
  this.preloaded.push(img);
 }

 // Decode endpoint morph frames + color ramp immediately, then warm intermediate diagonal frames in idle slices.
 preloadFrames() {
  for (let m = 0; m <= STEPS; m++) {
   this.decodeKey(m, 0);
   this.decodeKey(m, COLOR_STEPS);
  }
  for (let c = 1; c < COLOR_STEPS; c++) {
   this.decodeKey(0, c);
   this.decodeKey(STEPS, c);
  }
  const rest = [];
  for (let c = 1; c < COLOR_STEPS; c++) {
   for (let m = 1; m < STEPS; m++) rest.push([m, c]);
  }
  const schedule = window.requestIdleCallback || (fn => setTimeout(fn, 60));
  const pump = () => {
   const batch = rest.splice(0, 12);
   for (const [m, c] of batch) this.decodeKey(m, c);
   if (rest.length) schedule(pump);
  };
  schedule(pump);
 }

 applyBaseTheme(instant = false) {
  this.theme = currentTheme();
  const baseC = baseColorGoal(this.theme, false);
  const root = document.documentElement;
  root.style.setProperty('--og-cursor-base', this.frameCss(0, baseC * COLOR_STEPS));
  root.classList.add('og-cursor-hw');
  const nextGoal = baseColorGoal(this.theme, this.inverted);
  this.colorGoal = nextGoal;
  if (instant || reducedMotion()) this.color = [nextGoal, 0];
  else this.wake();
  this.paintCurrent(true);
 }

 clearOverride() {
  for (const el of this.applied.keys()) this.write(el, '');
  this.applied.clear();
 }

 // A component with its own shadow tree reads the frame from a property, the rest from the cursor itself.
 write(el, css) {
  const name = el.shadowRoot ? '--og-cursor' : 'cursor';
  if (!css) el.style.removeProperty(name);
  else el.style.setProperty(name, css, el.shadowRoot ? '' : 'important');
 }

 setOverride({ parts, wide }, css) {
  const targets = wide ? [...parts, wide] : parts;
  for (const el of this.applied.keys()) {
   if (targets.includes(el)) continue;
   this.write(el, '');
   this.applied.delete(el);
  }
  // Marked once and for good: taking the mark off would restyle the children again for nothing.
  if (wide && !wide.classList.contains('og-cursor-wide')) wide.classList.add('og-cursor-wide');
  for (const el of targets) {
   if (this.applied.get(el) === css) continue;
   this.write(el, css);
   this.applied.set(el, css);
  }
 }

 // Whether the element already shows the current frame, with nothing to paint first.
 covers(el) {
  return !!el && !!this.zone && (this.zone.wide === el || this.zone.parts.some(part => part.contains(el)));
 }

 enter(el) {
  // In a gap of the long text the blocks around it keep the frame: the pointer is on its way to one of them.
  if (this.zone?.wide === el && this.zone.parts.every(part => part.isConnected)) return;
  this.zone = zoneOf(el);
 }

 // Straight back to the arrow, with nothing on its way.
 rest() {
  clearTimeout(this.leaveTimer);
  clearTimeout(this.enterTimer);
  this.leaveTimer = 0;
  this.enterTimer = 0;
  this.selecting = false;
  this.textMode = false;
  this.inverted = false;
  this.zone = null;
  this.morphGoal = 0;
  this.morph = [0, 0];
  this.colorGoal = baseColorGoal(this.theme, false);
  this.color = [this.colorGoal, 0];
  this.clearOverride();
 }

 paintCurrent(force = false) {
  const el = this.lastTarget?.isConnected ? this.lastTarget : (this.x >= 0 ? document.elementFromPoint(this.x, this.y) : null);
  if (!el || el.nodeType !== 1 || this.handsOff) {
   this.clearOverride();
   return;
  }
  if (!this.covers(el)) this.enter(el);
  let mIdx = this.frameIndex;
  let cIdx = this.colorIndex;
  if (this.zone.huge) {
   mIdx = Math.round(mIdx / (STEPS / 2)) * (STEPS / 2);
   cIdx = Math.round(cIdx / (COLOR_STEPS / 2)) * (COLOR_STEPS / 2);
  }
  // At rest in normal arrow mode and theme color, clear inline overrides so zero elements carry inline styles.
  if (mIdx === 0 && cIdx === baseColorGoal(this.theme, false) * COLOR_STEPS) {
   this.clearOverride();
   return;
  }
  if (force) this.applied.forEach((_css, key) => this.applied.set(key, ''));
  this.setOverride(this.zone, this.frameCss(mIdx, cIdx));
 }

 setTextState(isText, instant = false) {
  if (isText) {
   clearTimeout(this.leaveTimer);
   this.leaveTimer = 0;
  } else {
   clearTimeout(this.enterTimer);
   this.enterTimer = 0;
  }
  this.textMode = isText;
  this.morphGoal = isText ? 1 : 0;
  if (instant || reducedMotion()) {
   this.morph = [this.morphGoal, 0];
   this.paintCurrent(false);
   return;
  }
  if (Math.abs(this.morph[0] - this.morphGoal) > 0.005 || Math.abs(this.morph[1]) > 0.02) this.wake();
 }

 setInverted(inverted, instant = false) {
  if (inverted === this.inverted && !instant) return;
  this.inverted = inverted;
  this.colorGoal = baseColorGoal(this.theme, inverted);
  if (instant || reducedMotion()) {
   this.color = [this.colorGoal, 0];
   this.paintCurrent(false);
   return;
  }
  this.wake();
 }

 updateAt(x, y, target) {
  const el = target && target.nodeType === 1 ? target : document.elementFromPoint(x, y);
  this.lastTarget = el;
  if (!el || el.nodeType !== 1) {
   this.clearOverride();
   return;
  }
  if (this.handsOff || (!this.selecting && hasMeaning(el))) {
   this.rest();
   return;
  }

  // Outside what the frame covers the arrow is on screen already.
  const covered = this.covers(el);
  const scopeChanged = !!this.zone && !covered;
  this.enter(el);
  const inverted = isInvertedSurface(el);
  const baseC = baseColorGoal(this.theme, false);
  // Leaving an inverted surface across a brand-new outer DOM scope where Blink already showed base color:
  // settle cleanly onto base color instead of blinking base -> inverted -> base.
  const snapColorExit = scopeChanged && !inverted && this.inverted && Math.abs(this.color[0] - baseC) > 0.05;
  this.setInverted(inverted, snapColorExit);

  if (this.selecting) {
   this.paintCurrent(false);
   return;
  }

  const hit = probeText(x, y, el, this.textMode);
  if (hit?.text) {
   clearTimeout(this.leaveTimer);
   this.leaveTimer = 0;
   if (this.textMode || hit.editable || this.speed < FAST_SWEEP_SPEED) {
    clearTimeout(this.enterTimer);
    this.enterTimer = 0;
    this.setTextState(true, false);
   } else if (!this.enterTimer) {
    // Pointer is flying fast across read-only prose: wait briefly so accidental sweeps never twitch.
    this.enterTimer = setTimeout(() => {
     this.enterTimer = 0;
     if (this.selecting || this.x < 0) return;
     const nowEl = document.elementFromPoint(this.x, this.y);
     this.lastTarget = nowEl;
     const recheck = probeText(this.x, this.y, nowEl, false);
     if (recheck?.text) {
      this.setTextState(true, false);
      this.paintCurrent(false);
     }
    }, FAST_ENTER_DELAY_MS);
   }
  } else {
   clearTimeout(this.enterTimer);
   this.enterTimer = 0;
   if (!this.textMode || hit?.interactive || !covered) {
    // Golden rule against phantom bar bounces:
    // - Where the frame is on screen, smoothly morph bar -> arrow.
    // - Crossing out of it (where Blink ALREADY painted the base arrow before JS ran): settle straight onto
    //   arrow instead of re-injecting a bar frame and bouncing arrow -> bar -> arrow!
    this.setTextState(false, scopeChanged);
   } else if (!this.leaveTimer) {
    // Micro-bridge strictly inside the same message/paragraph (e.g. crossing an inline span border).
    this.leaveTimer = setTimeout(() => {
     this.leaveTimer = 0;
     if (this.selecting || this.x < 0) return;
     const nowEl = document.elementFromPoint(this.x, this.y);
     this.lastTarget = nowEl;
     const recheck = probeText(this.x, this.y, nowEl, this.textMode);
     if (recheck?.text) {
      this.setTextState(true, false);
     } else {
      this.setTextState(false, !this.covers(nowEl));
     }
     this.paintCurrent(false);
    }, SAME_SCOPE_LEAVE_MS);
   }
  }

  this.paintCurrent(false);
 }

 wake() {
  if (this.raf) return;
  this.lastTime = performance.now();
  this.raf = requestAnimationFrame(this.tick);
 }

 tick(now) {
  this.raf = 0;
  const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
  this.lastTime = now;
  if (this.pendingProbe && this.x >= 0 && this.y >= 0) {
   this.pendingProbe = false;
   this.updateAt(this.x, this.y, this.lastTarget);
  }
  let moving = false;
  moving = stepSpring(this.morph, this.morphGoal, MORPH_SPRING, dt) || moving;
  moving = stepSpring(this.color, this.colorGoal, COLOR_SPRING, dt) || moving;
  this.paintCurrent(false);
  if (moving) this.raf = requestAnimationFrame(this.tick);
 }

 bind() {
  window.addEventListener('pointermove', e => {
   if (e.pointerType !== 'mouse') return;
   const now = performance.now();
   if (this.lastMoveTime > 0 && this.x >= 0) {
    const dt = Math.max(1, now - this.lastMoveTime);
    const inst = Math.hypot(e.clientX - this.x, e.clientY - this.y) / dt;
    this.speed = this.speed * 0.45 + inst * 0.55;
   } else {
    this.speed = 0;
   }
   this.lastMoveTime = now;
   this.x = e.clientX;
   this.y = e.clientY;
   this.lastTarget = e.target;

   // Never synchronously re-inject a bar frame onto a different outer scope (that caused Blink's arrow ->
   // JS bar -> arrow phantom bounce when moving 1 mm off text out of a container). Only carry an inverted
   // color frame if the new scope is itself an inverted surface (or during active drag selection).
   if (this.selecting && !this.covers(e.target)) this.paintCurrent(false);

   if (!this.pendingProbe) {
    this.pendingProbe = true;
    if (!this.raf) {
     requestAnimationFrame(() => {
      if (!this.pendingProbe) return;
      this.pendingProbe = false;
      if (this.x < 0 || this.y < 0) return;
      this.updateAt(this.x, this.y, this.lastTarget);
     });
    }
   }
  }, { passive: true, capture: true });

  window.addEventListener('pointerdown', e => {
   if (e.pointerType !== 'mouse') return;
   this.x = e.clientX;
   this.y = e.clientY;
   this.speed = 0;
   // A handle taken hold of keeps its cursor for the whole drag, whatever passes under the pointer.
   this.handsOff = e.target?.nodeType === 1 && hasMeaning(e.target);
   this.updateAt(e.clientX, e.clientY, e.target);
   if (e.button === 0) this.selecting = this.textMode;
  }, { passive: true, capture: true });

  const release = () => {
   const held = this.selecting || this.handsOff;
   this.selecting = false;
   this.handsOff = false;
   if (held && this.x >= 0) this.updateAt(this.x, this.y, null);
  };
  window.addEventListener('pointerup', release, { passive: true, capture: true });
  window.addEventListener('pointercancel', release, { passive: true, capture: true });

  window.addEventListener('scroll', () => {
   if (this.selecting || this.pendingProbe || this.x < 0) return;
   this.pendingProbe = true;
   if (!this.raf) {
    requestAnimationFrame(() => {
     if (!this.pendingProbe) return;
     this.pendingProbe = false;
     if (this.x >= 0) this.updateAt(this.x, this.y, null);
    });
   }
  }, { passive: true, capture: true });

  document.documentElement.addEventListener('mouseleave', () => {
   this.speed = 0;
   if (!this.handsOff) this.rest();
  });

  // Track light/dark theme switches automatically.
  new MutationObserver(() => {
   if (currentTheme() !== this.theme) this.applyBaseTheme(false);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
 }

 // Read-only helpers for tests.
 get frameIndex() { return Math.round(clamp(this.morph[0], 0, 1) * STEPS); }
 get colorIndex() { return Math.round(clamp(this.color[0], 0, 1) * COLOR_STEPS); }
 static get STEPS() { return STEPS; }
 static get COLOR_STEPS() { return COLOR_STEPS; }
 static morphPath(t, barH = BAR_H) { return morphPath(t, barH); }
}

if (document.body) {
 window.customCursor = new CustomCursor();
} else {
 document.addEventListener('DOMContentLoaded', () => { window.customCursor = new CustomCursor(); }, { once: true });
}
window.CustomCursor = CustomCursor;
})();
