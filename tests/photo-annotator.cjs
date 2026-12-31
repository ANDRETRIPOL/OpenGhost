'use strict';

// Unit tests for composer-only freehand rainbow photo annotations:
// - normalizeMarks & formatForModel for freehand zone strokes (clamping, pruning, loop detection, anchor, cap)
// - non-destructive Attachments.applyAnnotations (save, re-edit, clear, revoke)
// - strict composer-only PhotoViewer button gating (absent on sent/thread photos)
// - chat.js userContent, path hints, no thread legend card, single Escape cancel
// - all 7 i18n locale files completeness

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let count = 0;
const check = (name, pass) => {
 assert.ok(pass, name);
 count++;
 console.log('ok  ' + name);
};

class El {
 constructor(tag) {
  this.tagName = tag.toUpperCase();
  this.children = [];
  this.className = '';
  this.attrs = {};
  this.events = {};
  this.style = {};
  this.dataset = {};
  this.hidden = false;
  this.textContent = '';
  this._html = '';
  this.isConnected = true;
  this.classList = {
   add: (...keys) => {
    const a = this.className.split(' ').filter(Boolean);
    for (const k of keys) if (!a.includes(k)) a.push(k);
    this.className = a.join(' ');
   },
   remove: (...keys) => {
    this.className = this.className.split(' ').filter(x => x && !keys.includes(x)).join(' ');
   },
   toggle: (key, on) => {
    let a = this.className.split(' ').filter(Boolean);
    const has = a.includes(key);
    const want = on === undefined ? !has : !!on;
    if (want && !has) a.push(key);
    if (!want && has) a = a.filter(x => x !== key);
    this.className = a.join(' ');
   },
   contains: key => this.className.split(' ').filter(Boolean).includes(key),
  };
 }
 set innerHTML(v) { this._html = String(v); }
 get innerHTML() { return this._html; }
 append(...els) { this.children.push(...els); }
 prepend(...els) { this.children.unshift(...els); }
 insertAdjacentHTML() {}
 getBoundingClientRect() { return { left: 0, top: 0, width: 56, height: 56 }; }
 setAttribute(k, v) { this.attrs[k] = String(v); }
 addEventListener(k, fn) { this.events[k] = fn; }
 removeEventListener() {}
 focus() { this.focused = true; }
 remove() { this.isConnected = false; }
 replaceChildren(...els) { this.children = els; }
 querySelector(selector) {
  const name = selector.startsWith('.') ? selector.slice(1) : '';
  for (const el of this.children) {
   if (name && el.className?.split(' ').includes(name)) return el;
   const found = el.querySelector?.(selector);
   if (found) return found;
  }
  return null;
 }
}

const sampleStroke = (x0, y0, x1, y1, note = '') => ({
 kind: 'stroke',
 points: [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
  { x: x0, y: y0 },
  { x: x0 + 0.01, y: y0 + 0.01 },
 ],
 note,
});

async function main() {
 // 1. Pure PhotoAnnotator helpers
 const ctx = {
  window: {},
  document: { createElement: tag => new El(tag) },
  I18n: { t: (key, vars = {}) => `${key}:${vars.n ?? ''}` },
  console,
 };
 ctx.window = ctx;
 vm.createContext(ctx);
 vm.runInContext(read('photo-annotator.js'), ctx);
 const PA = ctx.window.PhotoAnnotator;

 check('PhotoAnnotator exposes normalizeMarks, formatForModel, renderAnnotatedImage and SPECTRUM',
  typeof PA.normalizeMarks === 'function'
  && typeof PA.formatForModel === 'function'
  && typeof PA.renderAnnotatedImage === 'function'
  && Array.isArray(PA.SPECTRUM) && PA.SPECTRUM.length >= 4);

 const norm = PA.normalizeMarks([
  { points: [{ x: -0.5, y: 1.8 }, { x: 0.2, y: 0.9 }], note: '  Top header  ' },
  { points: [{ x: 0.5, y: 0.5 }], note: 'single point ignored' },
  { points: [{ x: 0.5, y: 0.5 }, { x: 0.501, y: 0.501 }], note: 'tiny smudge ignored' },
  sampleStroke(0.1, 0.2, 0.4, 0.5, 'Card\nlayout'),
 ]);
 check('normalizeMarks clamps stroke coords, drops single points / tiny smudges, and detects closed loops',
  norm.length === 2
  && norm[0].points[0].x === 0 && norm[0].points[0].y === 1 && norm[0].number === 1 && norm[0].note === 'Top header'
  && norm[1].kind === 'stroke' && norm[1].number === 2 && norm[1].closed === true
  && norm[1].anchor.x >= 0.03 && norm[1].anchor.y >= 0.04);

 const many = PA.normalizeMarks(Array.from({ length: 30 }, (_, i) => sampleStroke(0.1, 0.1, 0.3, 0.3, `#${i}`)));
 check('normalizeMarks enforces MAX_MARKS cap (20)', many.length === PA.MAX_MARKS && many[19].number === 20);

 const formatted = PA.formatForModel([
  sampleStroke(0.1, 0.1, 0.3, 0.2, 'Change button color'),
  sampleStroke(0.3, 0.4, 0.5, 0.6, 'Align icons\nvertically'),
  sampleStroke(0.6, 0.6, 0.8, 0.8, ''),
 ]);
 check('formatForModel produces clean numbered zone list with fallback for empty note',
  formatted.includes('1. Change button color')
  && formatted.includes('2. Align icons / vertically')
  && formatted.includes('3. (highlighted without a note)'));
 check('formatForModel returns empty string when there are no marks', PA.formatForModel([]) === '');

 // 2. Composer Attachments integration (non-destructive save, re-edit, clear, revoke)
 const events = [];
 const opened = [];
 let blobSeq = 0;
 const fakeViewer = { open: opts => { opened.push(opts); return { close: () => events.push('close') }; } };
 class FakeFile {
  constructor(parts, name, opts = {}) { this.parts = parts; this.name = name; this.type = opts.type || ''; this.size = 123; }
 }
 const aCtx = {
  window: { matchMedia: () => ({ matches: true }), PhotoViewer: fakeViewer, PhotoAnnotator: PA, openghost: {} },
  PhotoViewer: fakeViewer,
  PhotoAnnotator: PA,
  File: FakeFile,
  Blob: class FakeBlob {},
  console,
  performance: { now: () => 1000 },
  URL: {
   createObjectURL: () => `blob:annotated-${++blobSeq}`,
   revokeObjectURL: url => events.push('revoke:' + url),
  },
  I18n: { t: (key, args = {}) => key + ':' + (args.name || '') },
  FileKinds: { word: info => info?.name || '', icon: () => '', formatSize: () => '', formatDuration: () => '' },
  document: { createElement: tag => new El(tag), documentElement: { classList: { remove() {} }, dataset: { theme: 'light' } }, removeEventListener() {} },
  setTimeout,
  clearTimeout,
 };
 vm.createContext(aCtx);
 vm.runInContext(read('attachments.js'), aCtx);
 const A = aCtx.window.Attachments;

 const origPayload = { type: 'image', url: 'data:image/png;base64,ORIG', width: 1200, height: 800, path: 'C:\\demo\\screen.jpg' };
 const origFile = new FakeFile(['orig'], 'screen.jpg', { type: 'image/jpeg' });
 const draftItem = {
  name: 'screen.jpg',
  file: origFile,
  image: true,
  url: 'blob:orig-1',
  width: 1200,
  height: 800,
  note: '',
  payload: origPayload,
  ready: Promise.resolve(origPayload),
  info: { glyph: 'image' },
 };
 const draft = Object.create(A.prototype);
 Object.assign(draft, {
  items: [draftItem],
  preview: null,
  previewItems: [],
  editing: null,
  panel: { hidePopover() {} },
  input: new El('textarea'),
  row: new El('div'),
  height: { onResize() {} },
  onChange() { events.push('change'); },
 });
 draft.chip(draftItem, false);

 draft.openPhoto(draftItem);
 const openOpts = opened.at(-1);
 check('Composer openPhoto passes annotate hooks to PhotoViewer in main window',
  !!openOpts.annotate && typeof openOpts.annotate.get === 'function' && typeof openOpts.annotate.save === 'function');
 check('Initial annotate.get returns clean originalUrl and empty marks',
  openOpts.annotate.get(0).sourceUrl === 'blob:orig-1' && openOpts.annotate.get(0).marks.length === 0);

 const marks1 = PA.normalizeMarks([sampleStroke(0.15, 0.2, 0.45, 0.5, 'Fix padding')]);
 await openOpts.annotate.save(0, {
  marks: marks1,
  blob: new aCtx.Blob(),
  dataUrl: 'data:image/png;base64,ANN1',
  width: 1200,
  height: 800,
 });
 check('Saving annotations updates url, payload (preserving path), file, thumbnail and badge while preserving originalUrl',
  draftItem.originalUrl === 'blob:orig-1'
  && draftItem.url === 'blob:annotated-1'
  && draftItem.payload.url === 'data:image/png;base64,ANN1'
  && draftItem.payload.path === 'C:\\demo\\screen.jpg'
  && draftItem.file.name === 'screen.png'
  && draftItem.el.querySelector('.attachment-thumb').src === 'blob:annotated-1'
  && draftItem.el.querySelector('.attachment-marks').textContent === '1'
  && draftItem.el.classList.contains('has-marks'));
 check('Re-opening annotate still returns clean originalUrl + saved marks (non-destructive)',
  openOpts.annotate.get(0).sourceUrl === 'blob:orig-1' && openOpts.annotate.get(0).marks.length === 1);

 const marks2 = PA.normalizeMarks([
  sampleStroke(0.15, 0.2, 0.45, 0.5, 'Fix padding'),
  sampleStroke(0.55, 0.3, 0.85, 0.6, 'Check alignment'),
 ]);
 await openOpts.annotate.save(0, {
  marks: marks2,
  blob: new aCtx.Blob(),
  dataUrl: 'data:image/png;base64,ANN2',
  width: 1200,
  height: 800,
 });
 check('Second annotation revokes previous annotated blob URL but keeps originalUrl alive',
  events.includes('revoke:blob:annotated-1') && !events.includes('revoke:blob:orig-1')
  && draftItem.url === 'blob:annotated-2'
  && draftItem.el.querySelector('.attachment-marks').textContent === '2');

 await openOpts.annotate.save(0, { marks: [], blob: null, dataUrl: '', width: 0, height: 0 });
 check('Clearing all annotations restores originalUrl, originalFile, originalPayload and clears badge',
  draftItem.url === 'blob:orig-1'
  && draftItem.file === origFile
  && draftItem.payload === origPayload
  && draftItem.annotations.length === 0
  && draftItem.el.querySelector('.attachment-marks').textContent === ''
  && !draftItem.el.classList.contains('has-marks')
  && events.includes('revoke:blob:annotated-2'));

 await openOpts.annotate.save(0, {
  marks: marks1,
  blob: new aCtx.Blob(),
  dataUrl: 'data:image/png;base64,ANN3',
  width: 1200,
  height: 800,
 });
 const beforeRemove = events.length;
 draft.remove(draftItem);
 const revokedOnRemove = events.slice(beforeRemove).filter(e => e.startsWith('revoke:'));
 check('Removing an annotated draft revokes both annotated URL and originalUrl',
  revokedOnRemove.includes('revoke:blob:annotated-3') && revokedOnRemove.includes('revoke:blob:orig-1'));

 aCtx.window.openghost = { quick: true };
 const quickItem = { name: 'q.png', image: true, url: 'blob:q', width: 400, height: 300, payload: origPayload, ready: Promise.resolve(origPayload), info: { glyph: 'image' } };
 draft.items = [quickItem];
 draft.chip(quickItem, false);
 draft.openPhoto(quickItem);
 check('Quick chat window does not enable studio annotator', !opened.at(-1).annotate);

 // 3. Strict composer-only & architectural invariants
 const pvSrc = read('photo-viewer.js');
 check('PhotoViewer only renders .viewer-annotate when annotate option is explicitly provided',
  pvSrc.includes('this.annotate = annotate && window.PhotoAnnotator ? annotate : null;')
  && pvSrc.includes('${this.annotate ? `<button type="button" class="viewer-annotate">'));
 const chatSrc = read('chat.js');
 const sliderOpenLine = chatSrc.match(/slider\.openable\(k => window\.PhotoViewer\?\.open\([^\n]+\)\)/)?.[0] || '';
 check('Sent thread MediaSlider opens PhotoViewer WITHOUT annotate option (composer-only)',
  sliderOpenLine.length > 0 && !sliderOpenLine.includes('annotate'));
 check('chat.js userContent passes PhotoAnnotator.formatForModel for annotated images (Chat & Ghost modes)',
  chatSrc.includes('PhotoAnnotator.formatForModel(item.annotations)'));
 check('chat.js does not render an extra .message-annotations bubble below sent photos',
  !chatSrc.includes("card.className = 'message-annotations'"));
 check('chat.js passes disk path for files/images in Ghost mode and marks pasted screenshots as not on disk',
  chatSrc.includes('const place = agent && payload.path ? ` path="${attr(payload.path)}"` : \'\';')
  && chatSrc.includes('attached directly in chat, not a file on disk'));
 check('attachment-reader.js preserves disk path on image payloads',
  read('attachment-reader.js').includes("payload.type === 'image' && path"));
 check('PhotoViewer handles Escape once via dialog cancel without double-closing on annotator exit',
  pvSrc.includes('this.annotatorClosedAt = performance.now();')
  && !read('photo-annotator.js').includes("event.key === 'Escape'"));
 check('photo-annotator includes bottom-to-top iridescent sweep and freehand pen without pin markers',
  read('photo-annotator.css').includes('@keyframes annotator-aurora-sweep')
  && !read('photo-annotator.js').includes("kind: 'pin'"));

 // 4. All 7 locales have every annotate.* translation key
 const requiredKeys = [
  'annotate.button',
  'annotate.title',
  'annotate.canvasLabel',
  'annotate.notesLabel',
  'annotate.notesTitle',
  'annotate.clear',
  'annotate.empty',
  'annotate.undo',
  'annotate.cancel',
  'annotate.done',
  'annotate.notePlaceholder',
  'annotate.removeMark',
 ];
 for (const locale of ['i18n.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-fr.js', 'i18n-it.js', 'i18n-pt.js', 'i18n-zh.js']) {
  const src = read(locale);
  const missing = requiredKeys.filter(k => !src.includes(`'${k}':`));
  check(`${locale}: contains all ${requiredKeys.length} annotate.* keys`, missing.length === 0);
 }

 console.log(`\n${count} checks passed`);
}

main().catch(err => {
 console.error(err);
 process.exitCode = 1;
});
