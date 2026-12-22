(() => {
'use strict';

// Files open in the app, as photos do (photo-viewer.js), from the composer and from a sent message, in Chat and in
// Ghost alike. The card grows into a window over the chat gone dim, in the photo window's frame: the file's name above,
// below the way through the message's files, Open in app and Close. Inside, the file as it is: a PDF in the browser's
// own viewer, text and code with their colours, Markdown drawn, a table as a table, the words and tables of an office
// document, a video or a song with its player. What can't be shown here says so and opens in its own app.
const FLY = { duration: 460, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const LEAF = { duration: 320, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const FADE = { duration: 260, easing: 'ease', fill: 'forwards' };
const GO = { duration: 110, easing: 'ease-out', fill: 'forwards' };
const AWAY = { opacity: 0, transform: 'scale(1.04)', filter: 'blur(12px)' };
// The frame: how near the window's edges it comes, the lines above and below the file, and how wide it is for each
// kind of file (a page reads best narrower than code or a table).
const FRAME = { edge: 28, head: 52, foot: 52, pad: 14 };
const WIDE = { page: 900, code: 1080, table: 1180, media: 1040, audio: 520, note: 440 };
// How much of a file is read to be shown: past these the file is cut and says so.
const READ = { bytes: 6e6, lines: 20000, rows: 2000, cols: 60 };
const OFFICE = new Set(['docx', 'docm', 'odt', 'xlsx', 'xlsm', 'ods', 'pptx', 'odp']);
const SHEETS = new Set(['xlsx', 'xlsm', 'ods']);
const DECKS = new Set(['pptx', 'odp']);
const MARKDOWN = new Set(['md', 'mdx', 'markdown']);
// Formats whose bytes are not text even when they look like it, and which the app has no viewer for.
const OPAQUE = new Set(['doc', 'xls', 'ppt', 'rtf', 'pages', 'numbers', 'key', 'epub', 'mobi', 'fb2', 'psd', 'ai', 'sketch', 'fig', 'xd']);
const CHEVRON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5"/></svg>';
const SAVE = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.25v7.5M4.75 6.75 8 10l3.25-3.25M2.75 13.25h10.5"/></svg>';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const t = (key, vars) => I18n.t(key, vars);

function element(tag, className, text) {
 const el = document.createElement(tag);
 if (className) el.className = className;
 if (text !== undefined) el.textContent = text;
 return el;
}

// What the viewer does with a file: by its kind, and for the rest by whether its bytes read as text.
function kindOf(item) {
 const info = item.info || FileKinds.describe(item.name || '');
 if (item.text !== undefined) return 'text';
 if (info.ext === 'pdf') return 'pdf';
 if (OFFICE.has(info.ext)) return SHEETS.has(info.ext) ? 'sheets' : DECKS.has(info.ext) ? 'slides' : 'document';
 if (OPAQUE.has(info.ext)) return 'none';
 if (info.glyph === 'video') return 'video';
 if (info.glyph === 'audio') return 'audio';
 if (info.glyph === 'image') return 'image';
 if (MARKDOWN.has(info.ext)) return 'markdown';
 if (info.ext === 'csv' || info.ext === 'tsv') return 'table';
 if (['archive', 'font', 'binary', 'book'].includes(info.glyph)) return 'none';
 return 'code';
}

const widthOf = kind => ({ pdf: WIDE.page, document: WIDE.page, markdown: WIDE.page, slides: WIDE.page, text: WIDE.code, code: WIDE.code,
 table: WIDE.table, sheets: WIDE.table, video: WIDE.media, image: WIDE.media, audio: WIDE.audio })[kind] || WIDE.note;

// Text as the composer reads it (attachment-reader.js): a byte-order mark says UTF-16; bytes that hold nothing or too many
// control signs are not text; what is not good UTF-8 is read as Windows-1251.
function decode(bytes) {
 if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
 if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
 const head = bytes.subarray(0, 8192);
 let control = 0;
 for (const b of head) {
  if (b === 0) return null;
  if (b < 9 || (b > 13 && b < 32 && b !== 27)) control++;
 }
 if (control > head.length * 0.01) return null;
 try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, ''); } catch { return new TextDecoder('windows-1251').decode(bytes); }
}

// The file's bytes: the file the user picked or dropped, while this window still holds it; after that, from its place
// on the disk. `error` says why there are none: 'missing' or 'big'.
async function blobOf(item) {
 // A picked file is read from the disk too, lazily: moved or deleted since, it reads no more, and its place is tried.
 if (item.file && await item.file.slice(0, 1).arrayBuffer().then(() => true, () => false)) return { blob: item.file };
 if (item.text !== undefined) return { blob: new Blob([item.text], { type: 'text/plain' }) };
 if (!item.path || !window.openghost?.fileBytes) return { error: 'missing' };
 const answer = await window.openghost.fileBytes(item.path);
 if (!answer?.bytes) return { error: answer?.error || 'missing' };
 return { blob: new File([answer.bytes], item.name || 'file', { type: mime(item) }) };
}

function mime(item) {
 const ext = item.info?.ext || '';
 if (ext === 'pdf') return 'application/pdf';
 if (item.info?.glyph === 'video') return ext === 'webm' ? 'video/webm' : ext === 'mov' ? 'video/quicktime' : 'video/mp4';
 if (item.info?.glyph === 'audio') return ext === 'wav' ? 'audio/wav' : ext === 'ogg' || ext === 'opus' ? 'audio/ogg' : ext === 'flac' ? 'audio/flac' : 'audio/mpeg';
 return '';
}

async function textOf(blob) {
 const cut = blob.size > READ.bytes;
 const text = decode(new Uint8Array(await (cut ? blob.slice(0, READ.bytes) : blob).arrayBuffer()));
 return text === null ? null : { text: text.replace(/\r\n?/g, '\n'), cut };
}

class FileViewer {
 // items: { name, size, info, file?, path?, text?, pages? } in the order of the message's or the composer's files.
 // opener: the card the file is opened from; it grows into the viewer's frame.
 static open(options) {
  if (document.querySelector('dialog.viewer')) return null;
  return new FileViewer(options);
 }

 // Whether a file can be opened at all: one the window still holds, or one with a place on the disk.
 static openable(item) {
  return !!(item && !item.image && (item.file || item.path || item.text !== undefined));
 }

 constructor({ items, index = 0, opener = null, openers = null }) {
  this.items = items;
  this.index = index;
  this.opener = opener;
  this.openers = openers;
  this.urls = [];
  this.closing = false;
  this.token = 0;
  const many = items.length > 1;
  const dialog = this.dialog = element('dialog', 'viewer file-viewer');
  dialog.setAttribute('aria-label', t('viewer.file'));
  dialog.innerHTML = `
   <div class="viewer-frame file-viewer-frame">
    <div class="viewer-head file-viewer-head"><span class="file-viewer-icon"></span><span class="file-viewer-title"><span class="file-viewer-name"></span><span class="file-viewer-meta"></span></span></div>
    <div class="file-viewer-body"></div>
    <div class="viewer-foot">
     <span class="viewer-leaf">${many ? `<button type="button" class="viewer-arrow is-prev" aria-label="${escapeHtml(t('media.prev'))}">${CHEVRON}</button>` : ''}<span class="viewer-count"></span>${many ? `<button type="button" class="viewer-arrow is-next" aria-label="${escapeHtml(t('media.next'))}">${CHEVRON}</button>` : ''}</span>
     <span class="viewer-source"><button type="button" class="file-viewer-save">${SAVE}<span>${escapeHtml(t('viewer.save'))}</span></button></span>
     <button type="button" class="viewer-close">${escapeHtml(t('viewer.close'))}</button>
    </div>
   </div>`;
  this.frame = dialog.querySelector('.viewer-frame');
  this.body = dialog.querySelector('.file-viewer-body');
  this.prev = dialog.querySelector('.is-prev');
  this.next = dialog.querySelector('.is-next');
  this.save = dialog.querySelector('.file-viewer-save');
  dialog.querySelector('.viewer-close').addEventListener('click', () => this.close());
  this.prev?.addEventListener('click', () => this.go(this.index - 1));
  this.next?.addEventListener('click', () => this.go(this.index + 1));
  this.save.addEventListener('click', () => this.saveAs());
  dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
  dialog.addEventListener('keydown', event => this.onKey(event));
  dialog.addEventListener('click', event => { if (event.target === dialog) this.close(); });
  this.resize = () => this.place();
  window.addEventListener('resize', this.resize);
  document.body.append(dialog);
  dialog.showModal();
  this.show(index);
  document.documentElement.classList.add('is-viewing');
  this.fly();
 }

 get item() {
  return this.items[this.index];
 }

 // The frame in the middle of the window, under the title bar: as wide as its kind of file wants, as tall as the
 // window lets it be; a short note, or a song, only as tall as it needs.
 box() {
  const kind = this.kind, bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--titlebar-height')) || 0;
  const top = bar + FRAME.edge, tall = Math.max(240, innerHeight - top - FRAME.edge);
  const width = Math.min(widthOf(kind), innerWidth - 2 * FRAME.edge);
  let height = tall;
  if (this.fit) height = Math.min(tall, FRAME.head + FRAME.foot + this.fit(width - 2 * FRAME.pad));
  return { left: (innerWidth - width) / 2, top: top + (tall - height) / 2, width, height };
 }

 place() {
  const box = this.box();
  Object.assign(this.frame.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  return box;
 }

 say() {
  const item = this.item, many = this.items.length > 1, info = item.info || FileKinds.describe(item.name || '');
  this.dialog.querySelector('.file-viewer-icon').innerHTML = FileKinds.icon(info);
  this.dialog.querySelector('.file-viewer-name').textContent = item.name || '';
  const pages = item.pages ? t(item.pages === 1 ? 'attach.page' : 'attach.pages', { n: item.pages }) : '';
  this.dialog.querySelector('.file-viewer-meta').textContent = [info.name, pages, item.size ? FileKinds.formatSize(item.size) : ''].filter(Boolean).join(' · ');
  this.dialog.querySelector('.viewer-count').textContent = many ? `${this.index + 1} / ${this.items.length}` : '';
  this.prev?.classList.toggle('is-hidden', this.index === 0);
  this.next?.classList.toggle('is-hidden', this.index === this.items.length - 1);
  this.save.hidden = !(item.path || window.openghost?.pathOf?.(item.file) || item.file || item.text !== undefined);
 }

 // The file saved where the user says: a copy on disk, not the original moved or overwritten.
 async saveAs() {
  if (this.saving || !window.openghost?.saveFile) return;
  const item = this.item, place = item.path || window.openghost?.pathOf?.(item.file) || '';
  let bytes;
  if (!place) {
   try {
    if (item.text !== undefined) bytes = new TextEncoder().encode(item.text);
    else if (item.file) bytes = new Uint8Array(await item.file.arrayBuffer());
   } catch { return; }
   if (!(bytes instanceof Uint8Array)) return;
  }
  this.saving = true;
  try {
   if (await window.openghost.saveFile(place, item.name || '', bytes) !== true || this.item !== item) return;
   this.save.classList.add('is-done');
   clearTimeout(this.savedTimer);
   this.savedTimer = setTimeout(() => this.save.classList.remove('is-done'), 1600);
  } catch {} finally { this.saving = false; }
 }

 url(blob) {
  const url = URL.createObjectURL(blob);
  this.urls.push(url);
  return url;
 }

 // The file in hand drawn into the body. A file read from the disk comes a moment later: the body shimmers until then,
 // and a file leafed past in the meantime is not drawn over the next one.
 show(k) {
  this.index = k;
  clearTimeout(this.savedTimer);
  this.save.classList.remove('is-done');
  const token = ++this.token, item = this.item;
  this.kind = kindOf(item);
  this.fit = null;
  this.say();
  this.body.className = `file-viewer-body is-${this.kind} is-loading`;
  this.body.replaceChildren();
  this.place();
  blobOf(item).then(async ({ blob, error }) => {
   if (token !== this.token) return;
   if (error) return this.note(error);
   await this.draw(blob, token);
  }).catch(() => { if (token === this.token) this.note('none'); });
 }

 done(token, view) {
  if (token !== this.token) return false;
  this.body.replaceChildren(view);
  this.body.classList.remove('is-loading');
  return true;
 }

 async draw(blob, token) {
  const kind = this.kind;
  if (kind === 'none') return this.note('none');
  if (kind === 'pdf') {
   const frame = element('iframe', 'file-viewer-pdf');
   frame.title = this.item.name || 'PDF';
   frame.src = `${this.url(blob.type ? blob : new Blob([blob], { type: 'application/pdf' }))}#navpanes=0&view=FitH`;
   return this.done(token, frame);
  }
  if (kind === 'image') {
   const img = element('img', 'file-viewer-image');
   img.alt = this.item.name || '';
   img.onerror = () => { if (token === this.token) this.note('none'); };
   img.src = this.url(blob);
   return this.done(token, img);
  }
  if (kind === 'video' || kind === 'audio') return this.media(blob, token);
  if (OFFICE.has(this.item.info?.ext)) return this.office(blob, token);
  const read = await textOf(blob);
  if (token !== this.token) return;
  if (!read) return this.note('none');
  if (!read.text.trim()) return this.note('empty');
  if (kind === 'markdown') return this.done(token, this.markdown(read.text, read.cut));
  if (kind === 'table') return this.done(token, this.table(this.rows(read.text, this.item.info.ext === 'tsv' ? '\t' : null), read.cut));
  return this.done(token, this.code(read.text, read.cut));
 }

 media(blob, token) {
  const video = this.kind === 'video', el = element(video ? 'video' : 'audio', video ? 'file-viewer-video' : 'file-viewer-audio');
  el.controls = true;
  el.preload = 'metadata';
  el.onerror = () => { if (token === this.token) this.note('none'); };
  if (!video) this.fit = () => 96;
  el.src = this.url(blob);
  this.place();
  return this.done(token, el);
 }

 // An office file shows the words and tables the composer reads from it: a document its paragraphs, a spreadsheet its
 // sheets, a presentation its slides. It says so: the file's own look is in its own app.
 async office(blob, token) {
  const file = blob instanceof File ? blob : new File([blob], this.item.name || 'file');
  const payload = await AttachmentReader.read(file, this.item.info || FileKinds.describe(this.item.name || ''));
  if (token !== this.token) return;
  const text = payload?.type === 'text' ? payload.text.replace(/\r\n?/g, '\n') : '';
  if (!text.trim()) return this.note('none');
  const wrap = element('div', 'file-viewer-office');
  wrap.append(element('div', 'file-viewer-badge', t('viewer.textOnly')));
  if (this.kind === 'sheets') {
   for (const part of text.split(/\n\n(?=Sheet )/)) {
    const [title, ...rows] = part.split('\n');
    const sheet = element('section', 'file-viewer-sheet');
    sheet.append(element('h3', 'file-viewer-sheet-title', title.replace(/^Sheet /, '')));
    sheet.append(this.table(rows.map(row => row.split('\t')), false));
    wrap.append(sheet);
   }
  } else if (this.kind === 'slides') {
   for (const part of text.split(/\n\n(?=Slide \d+\n)/)) {
    const [title, ...lines] = part.split('\n'), n = Number(title.replace(/\D+/g, '')) || 0;
    const slide = element('section', 'file-viewer-slide');
    slide.append(element('div', 'file-viewer-slide-number', t('viewer.slide', { n })));
    const words = lines.filter(line => line.trim());
    if (words.length) slide.append(element('div', 'file-viewer-slide-title', words[0]));
    for (const line of words.slice(1)) slide.append(element('p', '', line));
    wrap.append(slide);
   }
  } else {
   const page = element('article', 'file-viewer-page');
   for (const line of text.split('\n')) page.append(line.trim() ? element('p', '', line) : element('div', 'file-viewer-gap'));
   wrap.append(page);
  }
  if (payload.truncated) wrap.append(element('div', 'file-viewer-cut', t('viewer.cut')));
  return this.done(token, wrap);
 }

 markdown(text, cut) {
  const wrap = element('div', 'file-viewer-prose');
  const page = element('article', 'markdown file-viewer-page');
  page.innerHTML = Markdown.render(text);
  wrap.append(page);
  if (cut) wrap.append(element('div', 'file-viewer-cut', t('viewer.cut')));
  return wrap;
 }

 // Code and plain text with their line numbers beside them, in the chat's own colours for code.
 code(text, cut) {
  let lines = text.split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  const over = lines.length > READ.lines;
  if (over) lines = lines.slice(0, READ.lines);
  const source = lines.join('\n'), kind = this.item.text !== undefined ? 'text' : this.item.info?.ext || 'text';
  const wrap = element('div', 'file-viewer-code');
  const gutter = element('pre', 'file-viewer-gutter');
  gutter.setAttribute('aria-hidden', 'true');
  gutter.textContent = lines.map((_, k) => k + 1).join('\n');
  const pre = element('pre', 'file-viewer-source');
  const code = element('code');
  code.innerHTML = window.Highlight?.code ? Highlight.code(source, kind) : escapeHtml(source);
  pre.append(code);
  wrap.append(gutter, pre);
  wrap.style.setProperty('--gutter', `${String(lines.length).length + 1}ch`);
  if (cut || over) {
   const box = element('div', 'file-viewer-codebox');
   box.append(wrap, element('div', 'file-viewer-cut', t('viewer.cut')));
   return box;
  }
  return wrap;
 }

 // A CSV's rows, quotes and all; one with no comma but semicolons (as Excel writes it in many countries) by those.
 rows(text, by) {
  const first = text.slice(0, text.indexOf('\n') >>> 0);
  const sep = by || (first.split(';').length > first.split(',').length ? ';' : ',');
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length && rows.length <= READ.rows; i++) {
   const c = text[i];
   if (quoted) {
    if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
   } else if (c === '"' && !cell) quoted = true;
   else if (c === sep) { row.push(cell); cell = ''; }
   else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
   else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
 }

 table(rows, cut) {
  const over = rows.length > READ.rows;
  const shown = rows.slice(0, READ.rows).filter(row => row.some(cell => String(cell).trim()));
  const width = Math.min(READ.cols, Math.max(1, ...shown.map(row => row.length)));
  const scroll = element('div', 'file-viewer-table');
  const table = element('table');
  const head = element('thead'), body = element('tbody');
  shown.forEach((row, k) => {
   const tr = element('tr');
   tr.append(element(k ? 'td' : 'th', 'file-viewer-row', String(k + 1)));
   for (let c = 0; c < width; c++) {
    const cell = element(k ? 'td' : 'th', '', row[c] ?? '');
    if (k && /^-?[\d\s.,%$€₽£]+$/.test(String(row[c] ?? '').trim()) && String(row[c] ?? '').trim()) cell.classList.add('is-number');
    tr.append(cell);
   }
   (k ? body : head).append(tr);
  });
  table.append(head, body);
  scroll.append(table);
  if (!(cut || over)) return scroll;
  const box = element('div', 'file-viewer-codebox');
  box.append(scroll, element('div', 'file-viewer-cut', t('viewer.cut')));
  return box;
 }

 // What keeps a file from showing, said plainly under its icon, with the way to open it in its own app below.
 note(reason) {
  const item = this.item, info = item.info || FileKinds.describe(item.name || '');
  const card = element('div', 'file-viewer-note');
  card.insertAdjacentHTML('beforeend', FileKinds.icon(info));
  card.append(element('div', 'file-viewer-note-text', t(`viewer.${reason}`)));
  this.fit = () => 196;
  this.kind = 'note';
  this.body.className = 'file-viewer-body is-note';
  this.body.replaceChildren(card);
  if (reason === 'missing') this.save.hidden = true;
  const was = this.frame.getBoundingClientRect(), now = this.place();
  if (!reducedMotion() && this.flown && Math.abs(was.height - now.height) > 1) this.frame.animate([{ top: `${was.top}px`, height: `${was.height}px`, left: `${was.left}px`, width: `${was.width}px` }, { top: `${now.top}px`, height: `${now.height}px`, left: `${now.left}px`, width: `${now.width}px` }], LEAF);
 }

 // The card the file was opened from grows into the frame: the frame starts as the card, where the card is, and
 // what is inside comes in once it is nearly there.
 fly() {
  const still = reducedMotion(), from = this.opener?.getBoundingClientRect?.(), box = this.frame.getBoundingClientRect();
  this.dialog.animate({ opacity: [0, 1] }, { ...FADE, pseudoElement: '::backdrop' });
  this.flown = true;
  const inside = [...this.frame.children];
  if (still || !from || !from.width || from.bottom < 0 || from.top > innerHeight) {
   this.frame.animate([{ opacity: 0, transform: still ? 'none' : 'scale(0.96)' }, { opacity: 1, transform: 'none' }], { ...FLY, duration: still ? 200 : 360 });
   return;
  }
  const sx = from.width / box.width, sy = from.height / box.height;
  const x = from.left + from.width / 2 - (box.left + box.width / 2), y = from.top + from.height / 2 - (box.top + box.height / 2);
  this.frame.style.transformOrigin = '50% 50%';
  this.frame.animate([{ transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy})`, borderRadius: `${16 / Math.min(sx, sy)}px` }, { transform: 'none', borderRadius: '18px' }], FLY);
  for (const part of inside) part.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: FLY.duration, easing: 'ease-out' });
 }

 go(k) {
  if (this.closing || k < 0 || k >= this.items.length || k === this.index) return;
  const dir = Math.sign(k - this.index), still = reducedMotion(), was = this.frame.getBoundingClientRect();
  this.show(k);
  const now = this.frame.getBoundingClientRect(), px = r => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  if (still) return;
  if (Math.abs(now.width - was.width) > 0.5 || Math.abs(now.height - was.height) > 0.5) this.frame.animate([px(was), px(now)], LEAF);
  this.body.animate({ transform: [`translateX(${dir * 40}px)`, 'none'], opacity: [0, 1] }, LEAF);
  this.dialog.querySelector('.viewer-head').animate({ opacity: [0.2, 1] }, LEAF);
 }

 onKey(event) {
  if (event.target.closest?.('input, textarea, video, audio')) return;
  const to = { ArrowLeft: this.index - 1, ArrowRight: this.index + 1, Home: 0, End: this.items.length - 1 }[event.key];
  if (to === undefined || this.items.length < 2) return;
  event.preventDefault();
  this.go(to);
 }

 close() {
  if (this.closing) return;
  this.closing = true;
  this.token++;
  window.removeEventListener('resize', this.resize);
  const dialog = this.dialog, still = reducedMotion();
  document.documentElement.classList.remove('is-viewing');
  for (const media of this.body.querySelectorAll('video, audio')) media.pause();
  dialog.animate({ opacity: [1, 0] }, { ...GO, pseudoElement: '::backdrop' });
  const flight = this.frame.animate(still ? { opacity: 0 } : AWAY, GO);
  const done = () => {
   dialog.close();
   dialog.remove();
   for (const url of this.urls) URL.revokeObjectURL(url);
   (this.openers?.[this.index] || this.opener)?.focus?.({ preventScroll: true });
  };
  flight.finished.then(done, done);
 }
}

window.FileViewer = FileViewer;
})();
