(() => {
'use strict';

// Composer-only photo annotation studio:
// - Bottom-to-top frosted iridescent entry wave across the photo
// - Freehand glowing rainbow pen/highlighter to circle or brush over zones (no point pins)
// - Right-hand note list synced with numbered highlights, baked cleanly into a PNG for the model

const MAX_MARKS = 20;
const MIN_STROKE_PX = 10;
const MIN_POINT_STEP_PX = 3;
const MAX_POINTS_PER_STROKE = 140;
const MAX_OUTPUT_SIDE = 2560;

// Apple Intelligence-inspired pastel iridescent spectrum (matching the reference glow).
const SPECTRUM = [
 '#6AD2FF', // sky cyan
 '#9D86FF', // lavender violet
 '#FF7DB8', // rose pink
 '#FFB26E', // warm peach
 '#6AD2FF', // seamless loop back to cyan
];

const UNDO_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.2 6.2H10a3.4 3.4 0 1 1 0 6.8H7.2"/><path d="M6.4 3.8 4 6.2l2.4 2.4"/></svg>';
const TRASH_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 4.6h9.6M6.2 4.6V3.4a1 1 0 0 1 1-1h1.6a1 1 0 0 1 1 1v1.2M4.4 4.6l.6 8a1.2 1.2 0 0 0 1.2 1.1h3.6a1.2 1.2 0 0 0 1.2-1.1l.6-8"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 3l6 6M9 3 3 9"/></svg>';

// What to do, drawn: a loop of the pen, the number it gets, the note beside it.
const GESTURE = `<svg class="annotator-gesture" viewBox="0 0 148 74" aria-hidden="true">
 <defs><linearGradient id="annotator-pen" x1="0" y1="0" x2="1" y2="1">${SPECTRUM.slice(0, 4).map((color, i) => `<stop offset="${i / 3}" stop-color="${color}"/>`).join('')}</linearGradient></defs>
 <path class="annotator-gesture-pen" stroke="url(#annotator-pen)" pathLength="1" d="M24 14C40 2 74 6 77 32C80 58 52 70 31 65C9 60 1 38 13 22C19 14 30 9 44 10"/>
 <g class="annotator-gesture-num"><circle cx="20" cy="15" r="11"/><path d="M17.6 12.4 20.8 10v10"/></g>
 <path class="annotator-gesture-line" pathLength="1" d="M98 30h46"/><path class="annotator-gesture-line" pathLength="1" d="M98 44h28"/>
</svg>`;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const escapeHtml = text => String(text ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const t = (key, vars) => window.I18n?.t ? I18n.t(key, vars) : key;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false;

function cloneMarks(marks) {
 return (Array.isArray(marks) ? marks : []).map(m => ({
  ...m,
  points: Array.isArray(m.points) ? m.points.map(p => ({ x: p.x, y: p.y })) : [],
  anchor: m.anchor ? { x: m.anchor.x, y: m.anchor.y } : undefined,
 }));
}

function downsamplePoints(points, maxCount = MAX_POINTS_PER_STROKE) {
 if (points.length <= maxCount) return points;
 const out = [points[0]];
 const step = (points.length - 1) / (maxCount - 1);
 for (let i = 1; i < maxCount - 1; i++) {
  out.push(points[Math.round(i * step)]);
 }
 out.push(points[points.length - 1]);
 return out;
}

function strokeBounds(points) {
 let minX = 1, minY = 1, maxX = 0, maxY = 0;
 for (const p of points) {
  if (p.x < minX) minX = p.x;
  if (p.y < minY) minY = p.y;
  if (p.x > maxX) maxX = p.x;
  if (p.y > maxY) maxY = p.y;
 }
 return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

function isClosedLoop(points) {
 if (points.length < 6) return false;
 const b = strokeBounds(points);
 const diag = Math.hypot(b.w, b.h);
 if (diag < 0.03) return false;
 const first = points[0], last = points[points.length - 1];
 return Math.hypot(last.x - first.x, last.y - first.y) <= Math.max(0.08, diag * 0.35);
}

// Places the numbered badge cleanly near the top-left-most point of the stroke.
function computeAnchor(points) {
 if (!points.length) return { x: 0.5, y: 0.5 };
 let best = points[0];
 let bestScore = best.y * 1.15 + best.x * 0.45;
 for (const p of points) {
  const score = p.y * 1.15 + p.x * 0.45;
  if (score < bestScore) { bestScore = score; best = p; }
 }
 return { x: clamp(best.x, 0.03, 0.97), y: clamp(best.y, 0.04, 0.96) };
}

// Normalizes freehand zone strokes, clamping coordinates to [0, 1], dropping degenerate strokes, and numbering 1..N.
function normalizeMarks(marks) {
 const out = [];
 for (const raw of Array.isArray(marks) ? marks : []) {
  if (!raw || typeof raw !== 'object') continue;
  if (out.length >= MAX_MARKS) break;
  const rawPts = Array.isArray(raw.points) ? raw.points : [];
  const pts = [];
  for (const pt of rawPts) {
   if (!pt || typeof pt !== 'object') continue;
   const x = clamp(Number(pt.x), 0, 1);
   const y = clamp(Number(pt.y), 0, 1);
   pts.push({ x, y });
  }
  if (pts.length < 2) continue;
  const b = strokeBounds(pts);
  if (Math.hypot(b.w, b.h) < 0.008) continue;
  const cleanPts = downsamplePoints(pts);
  const note = String(raw.note ?? '').replace(/\r\n?/g, '\n').trim();
  const anchor = raw.anchor && Number.isFinite(raw.anchor.x) && Number.isFinite(raw.anchor.y)
   ? { x: clamp(raw.anchor.x, 0.03, 0.97), y: clamp(raw.anchor.y, 0.04, 0.96) }
   : computeAnchor(cleanPts);
  out.push({
   id: raw.id || `m${out.length + 1}`,
   kind: 'stroke',
   number: out.length + 1,
   points: cleanPts,
   closed: raw.closed !== undefined ? !!raw.closed : isClosedLoop(cleanPts),
   anchor,
   note,
  });
 }
 return out;
}

// Compact text block passed to the model alongside the baked annotated PNG.
function formatForModel(marks) {
 const list = normalizeMarks(marks);
 if (!list.length) return '';
 const lines = ['Highlighted zones on this image (numbered iridescent pen outlines):'];
 for (const m of list) {
  const body = m.note ? m.note.replace(/\n+/g, ' / ') : '(highlighted without a note)';
  lines.push(`${m.number}. ${body}`);
 }
 return lines.join('\n');
}

function loadImageElement(src) {
 return new Promise((resolve, reject) => {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('Failed to load image for annotation'));
  img.src = src;
 });
}

// Builds a smooth quadratic Bezier path through midpoints so mouse strokes feel like a soft pen.
function traceSmoothPath(ctx, points, w, h, close = false) {
 if (!points.length) return;
 ctx.beginPath();
 const p0 = points[0];
 ctx.moveTo(p0.x * w, p0.y * h);
 if (points.length === 2) {
  ctx.lineTo(points[1].x * w, points[1].y * h);
 } else {
  for (let i = 1; i < points.length - 1; i++) {
   const curr = points[i];
   const next = points[i + 1];
   const mx = ((curr.x + next.x) * 0.5) * w;
   const my = ((curr.y + next.y) * 0.5) * h;
   ctx.quadraticCurveTo(curr.x * w, curr.y * h, mx, my);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x * w, last.y * h);
 }
 if (close) ctx.closePath();
}

function strokeCenter(points) {
 const b = strokeBounds(points);
 return { cx: (b.minX + b.maxX) * 0.5, cy: (b.minY + b.maxY) * 0.5 };
}

// Smooth 360-degree clockwise-rotating conic rainbow gradient centered on the highlighted zone.
function makeConicIridescent(ctx, cx, cy, phase = 0) {
 const angle = ((phase % 1) + 1) % 1 * Math.PI * 2;
 if (typeof ctx.createConicGradient === 'function') {
  const grad = ctx.createConicGradient(angle, cx, cy);
  const stops = SPECTRUM.length - 1;
  for (let i = 0; i <= stops; i++) {
   grad.addColorStop(i / stops, SPECTRUM[i]);
  }
  return grad;
 }
 const span = 180;
 const dx = Math.cos(angle) * span, dy = Math.sin(angle) * span;
 const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
 const stops = SPECTRUM.length - 1;
 for (let i = 0; i <= stops; i++) grad.addColorStop(i / stops, SPECTRUM[i]);
 return grad;
}

// Draws one softly blended, edge-free translucent iridescent pen stroke whose colors orbit clockwise.
function drawIridescentStroke(ctx, points, w, h, { phase = 0, closed = false, emphasized = false, baseWidth = 11 } = {}) {
 if (points.length < 2) return;
 const { cx, cy } = strokeCenter(points);
 const grad = makeConicIridescent(ctx, cx * w, cy * h, phase);
 const supportsFilter = 'filter' in ctx;

 // Optional whisper-soft translucent rotating aurora fill inside a closed circled zone.
 if (closed) {
  ctx.save();
  traceSmoothPath(ctx, points, w, h, true);
  ctx.fillStyle = grad;
  ctx.globalAlpha = emphasized ? 0.16 : 0.10;
  ctx.fill();
  ctx.restore();
 }

 // Pass 1: wide diffused outer aurora bloom (blurred so there are zero hard edges).
 ctx.save();
 traceSmoothPath(ctx, points, w, h, false);
 ctx.lineCap = 'round';
 ctx.lineJoin = 'round';
 ctx.strokeStyle = grad;
 ctx.lineWidth = baseWidth * (emphasized ? 1.85 : 1.65);
 ctx.globalAlpha = emphasized ? 0.52 : 0.38;
 if (supportsFilter) ctx.filter = `blur(${(baseWidth * 0.68).toFixed(1)}px)`;
 ctx.stroke();
 ctx.restore();

 // Pass 2: rich blended translucent rainbow ribbon (softly feathered — no crisp internal step).
 ctx.save();
 traceSmoothPath(ctx, points, w, h, false);
 ctx.lineCap = 'round';
 ctx.lineJoin = 'round';
 ctx.strokeStyle = grad;
 ctx.lineWidth = baseWidth * (emphasized ? 1.08 : 0.98);
 ctx.globalAlpha = emphasized ? 0.72 : 0.58;
 if (supportsFilter) ctx.filter = `blur(${(baseWidth * 0.24).toFixed(1)}px)`;
 ctx.stroke();
 ctx.restore();

 // Pass 3: subtle diffused luminous warmth in the heart of the ribbon (softly blurred, never a sharp line).
 ctx.save();
 traceSmoothPath(ctx, points, w, h, false);
 ctx.lineCap = 'round';
 ctx.lineJoin = 'round';
 ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
 ctx.lineWidth = baseWidth * 0.42;
 ctx.globalAlpha = emphasized ? 0.34 : 0.22;
 if (supportsFilter) ctx.filter = `blur(${(baseWidth * 0.28).toFixed(1)}px)`;
 ctx.stroke();
 ctx.restore();
}

function drawNumberBadge(ctx, cx, cy, radius, number, borderWidth, dark = false) {
 const bg = dark ? '#FFFFFF' : '#141518';
 const fg = dark ? '#141518' : '#FFFFFF';
 const rim = dark ? 'rgba(20, 21, 24, 0.22)' : 'rgba(255, 255, 255, 0.92)';

 ctx.save();
 ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
 ctx.shadowBlur = radius * 0.75;
 ctx.shadowOffsetX = 0;
 ctx.shadowOffsetY = radius * 0.14;
 ctx.beginPath();
 ctx.arc(cx, cy, radius, 0, Math.PI * 2);
 ctx.fillStyle = bg;
 ctx.fill();
 ctx.restore();

 ctx.save();
 ctx.beginPath();
 ctx.arc(cx, cy, radius, 0, Math.PI * 2);
 ctx.lineWidth = borderWidth;
 ctx.strokeStyle = rim;
 ctx.stroke();

 const label = String(number);
 const fontSize = Math.round(radius * (label.length >= 2 ? 0.96 : 1.12));
 ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
 ctx.fillStyle = fg;
 ctx.textAlign = 'center';
 ctx.textBaseline = 'alphabetic';
 const metrics = ctx.measureText(label);
 const ascent = metrics.actualBoundingBoxAscent || fontSize * 0.72;
 const descent = metrics.actualBoundingBoxDescent || 0;
 const ty = cy + (ascent - descent) * 0.5;
 ctx.fillText(label, cx, ty);
 ctx.restore();
}

// The picture as a line of text for the model and as a file for the tray. Packed at once, in a tenth of a second or two:
// toBlob packs only in the browser's idle moments, which a studio in motion hardly has, and "Done" took up to six.
function packCanvas(canvas) {
 const dataUrl = canvas.toDataURL('image/png');
 if (!dataUrl.startsWith('data:image/png')) throw new Error('Failed to encode annotated image');
 const raw = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
 return { dataUrl, blob: new Blob([Uint8Array.from(raw, letter => letter.charCodeAt(0))], { type: 'image/png' }) };
}

// Bakes clean translucent rainbow pen highlights + numbered badges onto the original image at native resolution.
async function renderAnnotatedImage(sourceUrl, rawMarks) {
 const marks = normalizeMarks(rawMarks);
 const img = await loadImageElement(sourceUrl);
 const natW = img.naturalWidth || img.width || 1;
 const natH = img.naturalHeight || img.height || 1;
 const scale = Math.min(1, MAX_OUTPUT_SIDE / Math.max(natW, natH));
 const w = Math.max(1, Math.round(natW * scale));
 const h = Math.max(1, Math.round(natH * scale));

 const canvas = document.createElement('canvas');
 canvas.width = w;
 canvas.height = h;
 const ctx = canvas.getContext('2d');
 ctx.imageSmoothingEnabled = true;
 ctx.imageSmoothingQuality = 'high';
 ctx.drawImage(img, 0, 0, w, h);

 const basis = Math.min(w, h);
 const strokeW = clamp(basis * 0.015, 7, 22);
 const badgeRadius = Math.round(clamp(basis * 0.022, 12, 28));
 const borderWidth = Math.max(2, Math.round(badgeRadius * 0.15));

 // Pass 1: draw all iridescent highlight strokes beneath the number badges.
 marks.forEach((m, idx) => {
  drawIridescentStroke(ctx, m.points, w, h, {
   phase: (idx * 0.21) % 1,
   closed: m.closed,
   emphasized: false,
   baseWidth: strokeW,
  });
 });

 // Pass 2: draw crisp optically-centered numbered badges at each zone's anchor.
 const darkTheme = document.documentElement?.dataset?.theme !== 'light';
 for (const m of marks) {
  const cx = clamp(m.anchor.x * w, badgeRadius + borderWidth, Math.max(badgeRadius + borderWidth, w - badgeRadius - borderWidth));
  const cy = clamp(m.anchor.y * h, badgeRadius + borderWidth, Math.max(badgeRadius + borderWidth, h - badgeRadius - borderWidth));
  drawNumberBadge(ctx, cx, cy, badgeRadius, m.number, borderWidth, darkTheme);
 }

 return { ...packCanvas(canvas), width: w, height: h, marks };
}

class PhotoAnnotator {
 constructor({ name = '', sourceUrl, marks = [], onSave, onCancel }) {
  this.name = name;
  this.sourceUrl = sourceUrl;
  this.onSave = onSave;
  this.onCancel = onCancel;
  this.marks = normalizeMarks(marks);
  this.history = [];
  this.selectedId = this.marks[0]?.id || null;
  this.hoveredId = null;
  this.saving = false;
  this.seq = this.marks.length + 1;
  this.drawing = null;
  this.destroyed = false;
  this.raf = 0;
  this.startTime = performance.now();

  this.el = document.createElement('div');
  this.el.className = 'annotator';
  this.el.setAttribute('role', 'region');
  this.el.setAttribute('aria-label', t('annotate.title'));
  this.el.innerHTML = `
   <div class="annotator-stage">
    <div class="annotator-canvas-wrap">
     <img class="annotator-img" alt="" draggable="false">
     <div class="annotator-edge-glow" aria-hidden="true"></div>
     <div class="annotator-sweep" aria-hidden="true"></div>
     <canvas class="annotator-draw" aria-label="${escapeHtml(t('annotate.canvasLabel'))}"></canvas>
     <div class="annotator-badges"></div>
    </div>
   </div>
   <aside class="annotator-side" aria-label="${escapeHtml(t('annotate.notesLabel'))}">
    <div class="annotator-side-head">
     <div class="annotator-heading">
      <div class="annotator-side-title">${escapeHtml(t('annotate.notesTitle'))}</div>
      <div class="annotator-name">${escapeHtml(name)}</div>
     </div>
     <div class="annotator-tools">
      <button type="button" class="annotator-tool annotator-undo" disabled>${UNDO_ICON}</button>
      <button type="button" class="annotator-tool annotator-clear" disabled>${TRASH_ICON}</button>
     </div>
    </div>
    <div class="annotator-list"></div>
    <div class="annotator-empty">
     ${GESTURE}
     <p class="annotator-empty-text">${escapeHtml(t('annotate.empty'))}</p>
    </div>
    <div class="annotator-foot">
     <button type="button" class="annotator-cancel">${escapeHtml(t('annotate.cancel'))}</button>
     <button type="button" class="annotator-done">${escapeHtml(t('annotate.done'))}</button>
    </div>
   </aside>`;

  this.wrap = this.el.querySelector('.annotator-canvas-wrap');
  this.img = this.el.querySelector('.annotator-img');
  this.canvas = this.el.querySelector('.annotator-draw');
  this.ctx = this.canvas.getContext('2d');
  this.badgesLayer = this.el.querySelector('.annotator-badges');
  this.sweepEl = this.el.querySelector('.annotator-sweep');
  this.list = this.el.querySelector('.annotator-list');
  this.emptyEl = this.el.querySelector('.annotator-empty');
  this.undoBtn = this.el.querySelector('.annotator-undo');
  this.clearBtn = this.el.querySelector('.annotator-clear');
  this.cancelBtn = this.el.querySelector('.annotator-cancel');
  this.doneBtn = this.el.querySelector('.annotator-done');

  // The two tools are marks alone: in several languages "undo" and "cancel" are one and the same word.
  for (const [button, key] of [[this.undoBtn, 'annotate.undo'], [this.clearBtn, 'annotate.clear']]) {
   button.title = t(key);
   button.setAttribute('aria-label', t(key));
  }

  this.img.src = sourceUrl;

  this.onPointerDown = this.onPointerDown.bind(this);
  this.onPointerMove = this.onPointerMove.bind(this);
  this.onPointerUp = this.onPointerUp.bind(this);
  this.onKeyDown = this.onKeyDown.bind(this);
  this.tick = this.tick.bind(this);

  this.canvas.addEventListener('pointerdown', this.onPointerDown);
  window.addEventListener('pointermove', this.onPointerMove);
  window.addEventListener('pointerup', this.onPointerUp);
  window.addEventListener('pointercancel', this.onPointerUp);
  this.el.addEventListener('keydown', this.onKeyDown);

  this.ro = new ResizeObserver(() => this.resizeCanvas());
  this.ro.observe(this.wrap);
  this.img.addEventListener('load', () => {
   this.resizeCanvas();
   this.triggerSweep();
  }, { once: true });
  if (this.img.complete) requestAnimationFrame(() => { this.resizeCanvas(); this.triggerSweep(); });

  this.undoBtn.addEventListener('click', () => this.undo());
  this.clearBtn.addEventListener('click', () => this.clearAll());
  this.cancelBtn.addEventListener('click', () => { if (!this.saving) this.onCancel?.(); });
  this.doneBtn.addEventListener('click', () => this.commit());

  this.render();
  this.startLoop();
 }

 triggerSweep() {
  if (this.destroyed || reducedMotion() || !this.sweepEl) return;
  this.wrap.classList.remove('is-sweeping', 'is-ready-glow');
  void this.wrap.offsetWidth;
  this.wrap.classList.add('is-sweeping');
  this.sweepEl.addEventListener('animationend', () => {
   if (this.destroyed) return;
   this.wrap.classList.remove('is-sweeping');
   this.wrap.classList.add('is-ready-glow');
  }, { once: true });
 }

 resizeCanvas() {
  if (this.destroyed) return;
  const rect = this.wrap.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.max(1, Math.round(rect.width * dpr));
  const ph = Math.max(1, Math.round(rect.height * dpr));
  if (this.canvas.width !== pw || this.canvas.height !== ph) {
   this.canvas.width = pw;
   this.canvas.height = ph;
  }
  this.paintCanvas(performance.now());
 }

 startLoop() {
  if (reducedMotion()) { this.paintCanvas(performance.now()); return; }
  cancelAnimationFrame(this.raf);
  this.raf = requestAnimationFrame(this.tick);
 }

 tick(now) {
  if (this.destroyed) return;
  if (this.drawing || this.marks.length) this.paintCanvas(now);
  this.raf = requestAnimationFrame(this.tick);
 }

 paintCanvas(now) {
  const ctx = this.ctx;
  const w = this.canvas.width;
  const h = this.canvas.height;
  if (!ctx || !w || !h) return;
  ctx.clearRect(0, 0, w, h);

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const baseWidth = 10 * dpr;
  const elapsed = (now - this.startTime) / 1000;

  this.marks.forEach((mark, idx) => {
   const emphasized = mark.id === this.selectedId || mark.id === this.hoveredId;
   const speed = emphasized ? 0.34 : 0.2;
   drawIridescentStroke(ctx, mark.points, w, h, {
    phase: (idx * 0.23 + elapsed * speed) % 1,
    closed: mark.closed,
    emphasized,
    baseWidth,
   });
  });

  if (this.drawing && this.drawing.points.length >= 2) {
   drawIridescentStroke(ctx, this.drawing.points, w, h, {
    phase: (elapsed * 0.48) % 1,
    closed: false,
    emphasized: true,
    baseWidth: baseWidth * 1.08,
   });
  }
 }

 destroy() {
  if (this.destroyed) return;
  this.destroyed = true;
  cancelAnimationFrame(this.raf);
  this.ro?.disconnect();
  this.canvas.removeEventListener('pointerdown', this.onPointerDown);
  window.removeEventListener('pointermove', this.onPointerMove);
  window.removeEventListener('pointerup', this.onPointerUp);
  window.removeEventListener('pointercancel', this.onPointerUp);
  this.el.removeEventListener('keydown', this.onKeyDown);
  this.el.remove();
 }

 pushHistory() {
  this.history.push(cloneMarks(this.marks));
  if (this.history.length > 40) this.history.shift();
 }

 undo() {
  if (!this.history.length || this.saving) return;
  this.marks = normalizeMarks(this.history.pop());
  if (!this.marks.some(m => m.id === this.selectedId)) {
   this.selectedId = this.marks.at(-1)?.id || null;
  }
  this.render();
 }

 clearAll() {
  if (!this.marks.length || this.saving) return;
  this.pushHistory();
  this.marks = [];
  this.selectedId = null;
  this.render();
 }

 pointOf(event) {
  const rect = this.canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  return {
   rect,
   x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
   y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
   px: event.clientX - rect.left,
   py: event.clientY - rect.top,
  };
 }

 onPointerDown(event) {
  if (event.button !== 0 || this.saving) return;
  if (this.marks.length >= MAX_MARKS) return;
  const pt = this.pointOf(event);
  if (!pt) return;
  event.preventDefault();
  this.drawing = {
   points: [{ x: pt.x, y: pt.y }],
   lastPx: pt.px,
   lastPy: pt.py,
   travel: 0,
  };
  this.paintCanvas(performance.now());
 }

 onPointerMove(event) {
  const d = this.drawing;
  if (!d) return;
  const pt = this.pointOf(event);
  if (!pt) return;
  const step = Math.hypot(pt.px - d.lastPx, pt.py - d.lastPy);
  if (step < MIN_POINT_STEP_PX) return;
  d.travel += step;
  d.lastPx = pt.px;
  d.lastPy = pt.py;
  d.points.push({ x: pt.x, y: pt.y });
  this.paintCanvas(performance.now());
 }

 onPointerUp(event) {
  const d = this.drawing;
  if (!d) return;
  this.drawing = null;

  const pt = this.pointOf(event);
  if (pt) {
   const step = Math.hypot(pt.px - d.lastPx, pt.py - d.lastPy);
   if (step >= 1) {
    d.travel += step;
    d.points.push({ x: pt.x, y: pt.y });
   }
  }

  // Ignore accidental bare clicks without dragging — only zone strokes are created.
  if (d.travel < MIN_STROKE_PX || d.points.length < 2) {
   this.paintCanvas(performance.now());
   return;
  }

  this.pushHistory();
  const cleanPts = downsamplePoints(d.points);
  const id = `m_${Date.now().toString(36)}_${this.seq++}`;
  this.marks.push({
   id,
   kind: 'stroke',
   number: this.marks.length + 1,
   points: cleanPts,
   closed: isClosedLoop(cleanPts),
   anchor: computeAnchor(cleanPts),
   note: '',
  });
  this.marks = normalizeMarks(this.marks);
  this.selectedId = id;
  this.render({ focusId: id });
 }

 onKeyDown(event) {
  const inInput = event.target?.tagName === 'TEXTAREA' || event.target?.tagName === 'INPUT';
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
   event.preventDefault();
   event.stopPropagation();
   this.commit();
   return;
  }
  // Escape is handled solely by the host <dialog>'s cancel event so one press never closes both views.
  if (inInput) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
   event.preventDefault();
   event.stopPropagation();
   this.undo();
   return;
  }
  if ((event.key === 'Delete' || event.key === 'Backspace') && this.selectedId) {
   event.preventDefault();
   event.stopPropagation();
   this.removeMark(this.selectedId);
  }
 }

 removeMark(id) {
  const idx = this.marks.findIndex(m => m.id === id);
  if (idx < 0 || this.saving) return;
  this.pushHistory();
  this.marks.splice(idx, 1);
  this.marks = normalizeMarks(this.marks);
  if (this.selectedId === id) {
   this.selectedId = this.marks[Math.min(idx, this.marks.length - 1)]?.id || null;
  }
  this.render();
 }

 focusNote(id) {
  const field = this.list.querySelector(`.annotator-note-input[data-mark-id="${CSS.escape(id)}"]`);
  if (field) {
   field.focus({ preventScroll: false });
   field.setSelectionRange(field.value.length, field.value.length);
  }
 }

 setHovered(id) {
  this.hoveredId = id;
  for (const el of this.badgesLayer.querySelectorAll('.annotator-zone-badge')) {
   el.classList.toggle('is-hovered', el.dataset.markId === id);
  }
  for (const row of this.list.querySelectorAll('.annotator-item')) {
   row.classList.toggle('is-hovered', row.dataset.markId === id);
  }
  this.paintCanvas(performance.now());
 }

 syncSelection() {
  for (const el of this.badgesLayer.querySelectorAll('.annotator-zone-badge')) {
   el.classList.toggle('is-selected', el.dataset.markId === this.selectedId);
  }
  for (const row of this.list.querySelectorAll('.annotator-item')) {
   row.classList.toggle('is-selected', row.dataset.markId === this.selectedId);
  }
  this.paintCanvas(performance.now());
 }

 render({ focusId = null } = {}) {
  this.marks = normalizeMarks(this.marks);
  const count = this.marks.length;
  this.emptyEl.hidden = count > 0;
  this.list.hidden = count === 0;
  this.clearBtn.disabled = count === 0;
  this.undoBtn.disabled = !this.history.length;

  // Render clickable zone number badges over the canvas.
  this.badgesLayer.replaceChildren();
  for (const mark of this.marks) {
   const btn = document.createElement('button');
   btn.type = 'button';
   btn.className = 'annotator-zone-badge';
   btn.dataset.markId = mark.id;
   if (mark.number >= 10) btn.classList.add('is-wide');
   const digit = document.createElement('span');
   digit.className = 'annotator-num-digit';
   digit.textContent = String(mark.number);
   btn.append(digit);
   btn.setAttribute('aria-label', `#${mark.number}`);
   if (mark.id === this.selectedId) btn.classList.add('is-selected');
   if (mark.id === this.hoveredId) btn.classList.add('is-hovered');
   Object.assign(btn.style, {
    left: `${mark.anchor.x * 100}%`,
    top: `${mark.anchor.y * 100}%`,
   });
   btn.addEventListener('pointerenter', () => this.setHovered(mark.id));
   btn.addEventListener('pointerleave', () => { if (this.hoveredId === mark.id) this.setHovered(null); });
   btn.addEventListener('click', () => {
    this.selectedId = mark.id;
    this.syncSelection();
    this.focusNote(mark.id);
   });
   this.badgesLayer.append(btn);
  }

  // Render right-hand note rows.
  this.list.replaceChildren();
  for (const mark of this.marks) {
   const row = document.createElement('div');
   row.className = 'annotator-item';
   row.dataset.markId = mark.id;
   if (mark.id === this.selectedId) row.classList.add('is-selected');
   if (mark.id === this.hoveredId) row.classList.add('is-hovered');
   if (mark.id === focusId) row.classList.add('is-new');

   const badgeBtn = document.createElement('button');
   badgeBtn.type = 'button';
   badgeBtn.className = 'annotator-item-num';
   if (mark.number >= 10) badgeBtn.classList.add('is-wide');
   const itemDigit = document.createElement('span');
   itemDigit.className = 'annotator-num-digit';
   itemDigit.textContent = String(mark.number);
   badgeBtn.append(itemDigit);
   badgeBtn.setAttribute('aria-label', `#${mark.number}`);
   badgeBtn.addEventListener('click', () => {
    this.selectedId = mark.id;
    this.syncSelection();
    this.focusNote(mark.id);
   });

   const input = document.createElement('textarea');
   input.className = 'annotator-note-input';
   input.dataset.markId = mark.id;
   input.rows = 1;
   input.placeholder = t('annotate.notePlaceholder');
   input.value = mark.note;
   input.addEventListener('focus', () => {
    this.selectedId = mark.id;
    this.syncSelection();
   });
   input.addEventListener('input', () => {
    mark.note = input.value;
   });
   input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.isComposing) {
     e.preventDefault();
     input.blur();
    }
   });

   const delBtn = document.createElement('button');
   delBtn.type = 'button';
   delBtn.className = 'annotator-item-del';
   delBtn.innerHTML = CLOSE_ICON;
   delBtn.setAttribute('aria-label', t('annotate.removeMark', { n: mark.number }));
   delBtn.addEventListener('click', () => this.removeMark(mark.id));

   row.addEventListener('pointerenter', () => this.setHovered(mark.id));
   row.addEventListener('pointerleave', () => { if (this.hoveredId === mark.id) this.setHovered(null); });
   row.append(badgeBtn, input, delBtn);
   this.list.append(row);
  }

  this.paintCanvas(performance.now());
  if (focusId) {
   requestAnimationFrame(() => this.focusNote(focusId));
  }
 }

 async commit() {
  if (this.saving) return;
  this.saving = true;
  this.doneBtn.disabled = true;
  this.cancelBtn.disabled = true;
  try {
   const marks = normalizeMarks(this.marks);
   if (!marks.length) {
    await this.onSave?.({ marks: [], blob: null, dataUrl: '', width: 0, height: 0 });
    return;
   }
   const rendered = await renderAnnotatedImage(this.sourceUrl, marks);
   await this.onSave?.(rendered);
  } catch (err) {
   this.saving = false;
   this.doneBtn.disabled = false;
   this.cancelBtn.disabled = false;
   throw err;
  }
 }
}

PhotoAnnotator.MAX_MARKS = MAX_MARKS;
PhotoAnnotator.SPECTRUM = SPECTRUM;
PhotoAnnotator.normalizeMarks = normalizeMarks;
PhotoAnnotator.formatForModel = formatForModel;
PhotoAnnotator.renderAnnotatedImage = renderAnnotatedImage;
window.PhotoAnnotator = PhotoAnnotator;
})();
