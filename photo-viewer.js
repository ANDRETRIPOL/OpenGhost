(() => {
'use strict';

// Photos open large: the user's own and the ones the agent showed. The photo flies out of its stack into a frame in the
// middle of the window, over the chat gone dim: the frame the quick chat's photo window has, with the photo's name
// above it and, below, the way through the stack and Close. The arrows and the keys leaf through the stack it came
// from, and on closing the photo flies back to its place, the stack turned to the photo seen last.
const FLY = { duration: 440, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const LEAF = { duration: 320, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const FADE = { duration: 260, easing: 'ease', fill: 'forwards' };
// The frame round the photo: its sides, the name's line above, the gap and the line below, and how near the window's
// edges it may come. A small picture grows, but not past this many times its own size.
const FRAME = { pad: 14, head: 44, gap: 0, foot: 44, min: 236, edge: 28, grow: 2.5 };
const RADIUS = 8;
// Closing, as the search closes: a little larger, into a blur, quickly.
const GO = { duration: 110, easing: 'ease-out', fill: 'forwards' };
const AWAY = { opacity: 0, transform: 'scale(1.06)', filter: 'blur(12px)' };
const COME = { duration: 360, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', delay: 60, fill: 'backwards' };
// The picture store the agent's previews come from gives the same picture sharper when asked for it wider.
const STORE = /^https:\/\/[\w-]+\.mm\.bing\.net\/th\?/;
const SHARP = 1600;
// While a photo is marked with notes, the notes panel stands beside it (or under it in a narrow window) and the photo
// is laid out in the room left over. The marked copy is drawn no larger than the photo, its long edge at most 1600 px,
// and made smaller up to four times if the PNG comes out heavier than the attachment pipeline likes.
const NOTES = { width: 292, gap: 14, bottom: 200, narrow: 760 };
const RESULT = { edge: 1600, bytes: 6e6, steps: [1, 0.75, 0.5625, 0.421875] };
const MARK = { color: '#2f5bd3', wash: 'rgba(47, 91, 211, 0.14)', ring: 'rgba(255, 255, 255, 0.96)' };
const REMOVE_ICON = '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2.6 2.6l4.8 4.8M7.4 2.6 2.6 7.4"/></svg>';
const CHEVRON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5"/></svg>';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

// Where a photo shows inside its card: the card draws it whole, so it is the card's box cut to the photo's shape.
function shown(img) {
 const box = img.getBoundingClientRect(), ratio = img.naturalWidth / img.naturalHeight;
 if (!box.width || !box.height || !ratio) return null;
 const width = box.width / box.height > ratio ? box.height * ratio : box.width, height = width / ratio;
 return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height };
}

function sharper(url) {
 return STORE.test(url) && /[?&]w=\d+/.test(url) ? url.replace(/([?&])w=\d+/, `$1w=${SHARP}`) : '';
}

// A numbered badge of the marked copy: a blue disc with a light ring, kept inside the image's edges.
function drawBadge(ctx, n, cx, cy, width, height, radius) {
 const x = clamp(cx, radius, Math.max(radius, width - radius));
 const y = clamp(cy, radius, Math.max(radius, height - radius));
 const ring = Math.max(1.5, Math.round(radius * 0.14));
 ctx.beginPath();
 ctx.arc(x, y, radius + ring, 0, Math.PI * 2);
 ctx.fillStyle = MARK.ring;
 ctx.fill();
 ctx.beginPath();
 ctx.arc(x, y, radius, 0, Math.PI * 2);
 ctx.fillStyle = MARK.color;
 ctx.fill();
 const label = String(n);
 ctx.fillStyle = '#ffffff';
 ctx.textAlign = 'center';
 ctx.textBaseline = 'middle';
 ctx.font = `700 ${Math.round(radius * (label.length > 1 ? 0.96 : 1.08))}px "Segoe UI", system-ui, -apple-system, sans-serif`;
 ctx.fillText(label, x, y + radius * 0.04);
}

// Draws the photo with its boxes and pins on the canvas of the marked copy.
function drawMarks(ctx, notes, width, height) {
 const unit = Math.min(width, height);
 const line = Math.max(2, Math.round(unit * 0.006));
 const radius = Math.max(9, Math.min(34, Math.round(unit * 0.026)));
 ctx.save();
 ctx.lineJoin = 'round';
 for (const note of notes) {
  const x = note.x * width, y = note.y * height;
  if (note.kind === 'box') {
   const w = Math.max(1, (note.width || 0) * width), h = Math.max(1, (note.height || 0) * height);
   ctx.fillStyle = MARK.wash;
   ctx.fillRect(x, y, w, h);
   ctx.strokeStyle = MARK.color;
   ctx.lineWidth = line;
   ctx.strokeRect(x, y, w, h);
  }
  drawBadge(ctx, note.n, x, y, width, height, radius);
 }
 ctx.restore();
}

class PhotoViewer {
 // items: { url, name, href, width, height, video } in the stack's order; slider: the stack they are shown in.
 // annotate: how notes on a photo join the message of the chat it came from — { names(), after(item), add(result) }.
 // Without it (or for a video's frame or a remote picture) the photo is only looked at, as before.
 static open(options) {
  if (document.querySelector('dialog.viewer')) return null;
  return new PhotoViewer(options);
 }

 constructor({ items, index = 0, slider = null, opener = null, annotate = null }) {
  this.opener = opener;
  this.items = items;
  this.index = index;
  this.slider = slider;
  this.annotate = annotate && typeof annotate.add === 'function' ? annotate : null;
  this.annotating = false;
  this.notes = [];
  this.selected = -1;
  this.history = [];
  this.copyText = '';
  this.busy = false;
  this.work = 0;
  this.marks = null;
  this.panel = null;
  this.draft = null;
  this.hidden = null;
  this.closing = false;
  const many = items.length > 1;
  const dialog = this.dialog = document.createElement('dialog');
  dialog.className = 'viewer';
  dialog.setAttribute('aria-label', I18n.t('viewer.label'));
  dialog.innerHTML = `
   <div class="viewer-frame">
    <div class="viewer-head"><span class="viewer-caption"></span></div>
    <div class="viewer-foot">
     <span class="viewer-leaf">${many ? `<button type="button" class="viewer-arrow is-prev" aria-label="${escapeHtml(I18n.t('media.prev'))}">${CHEVRON}</button>` : ''}<span class="viewer-count"></span>${many ? `<button type="button" class="viewer-arrow is-next" aria-label="${escapeHtml(I18n.t('media.next'))}">${CHEVRON}</button>` : ''}</span>
     <span class="viewer-source"></span>
     <button type="button" class="viewer-annotate" hidden>${escapeHtml(I18n.t('viewer.annotate'))}</button>
     <button type="button" class="viewer-close">${escapeHtml(I18n.t('viewer.close'))}</button>
    </div>
   </div>`;
  this.frame = dialog.querySelector('.viewer-frame');
  this.prev = dialog.querySelector('.is-prev');
  this.next = dialog.querySelector('.is-next');
  this.annotateBtn = dialog.querySelector('.viewer-annotate');
  dialog.querySelector('.viewer-close').addEventListener('click', () => this.close());
  this.annotateBtn.addEventListener('click', () => this.enterAnnotate());
  this.prev?.addEventListener('click', () => this.go(this.index - 1));
  this.next?.addEventListener('click', () => this.go(this.index + 1));
  dialog.addEventListener('cancel', event => {
   event.preventDefault();
   if (this.annotating) this.exitAnnotate();
   else this.close();
  });
  dialog.addEventListener('keydown', event => this.onKey(event));
  // A click on the dimmed chat around the photo closes it; on the photo itself nothing happens, and while notes are
  // being written a stray click outside does not throw them away.
  dialog.addEventListener('click', event => { if (event.target === dialog && !this.annotating) this.close(); });
  this.resize = () => this.place(this.img, this.index);
  window.addEventListener('resize', this.resize);
  document.body.append(dialog);
  dialog.showModal();
  this.img = this.picture(index);
  this.frame.after(this.img);
  this.place(this.img, index);
  this.say();
  // The sidebar steps back with the chat (see .is-viewing in the styles).
  document.documentElement.classList.add('is-viewing');
  this.fly();
 }

 picture(k) {
  const img = document.createElement('img');
  img.className = 'viewer-img';
  img.alt = this.items[k].name || '';
  img.draggable = false;
  img.decoding = 'async';
  img.src = this.items[k].url;
  this.place(img, k);
  // Until the copy that is already in the stack tells its size, the photo waits to be placed.
  if (!img.complete) img.addEventListener('load', () => this.place(img, k), { once: true });
  const sharp = sharper(this.items[k].url);
  if (sharp) {
   const better = new Image();
   better.onload = () => { if (img.isConnected && better.naturalWidth > img.naturalWidth) img.src = sharp; };
   better.src = sharp;
  }
  return img;
 }

 size(img, k) {
  const item = this.items[k], card = this.slider?.imgs?.[k];
  const width = img.naturalWidth || card?.naturalWidth || item.width, height = img.naturalHeight || card?.naturalHeight || item.height;
  return width && height ? { width, height } : null;
 }

 // The room the notes panel takes while the photo is being marked.
 room() {
  if (!this.annotating) return { side: 0, bottom: 0 };
  return innerWidth < NOTES.narrow ? { side: 0, bottom: NOTES.bottom } : { side: NOTES.width + NOTES.gap, bottom: 0 };
 }

 // The photo as large as its frame may be, and the frame round it in the middle of the room left, under the title bar.
 target(k, img = this.img) {
  const natural = this.size(img, k);
  if (!natural) return null;
  const room = this.room();
  const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--titlebar-height')) || 0;
  const top = bar + FRAME.edge, tall = Math.max(200, innerHeight - top - FRAME.edge);
  const workW = Math.max(120, innerWidth - room.side), workH = Math.max(120, tall - room.bottom);
  const roomW = Math.max(120, workW - 2 * (FRAME.edge + FRAME.pad)), roomH = Math.max(120, workH - FRAME.head - FRAME.gap - FRAME.foot);
  const scale = Math.min(roomW / natural.width, roomH / natural.height, FRAME.grow);
  const width = natural.width * scale, height = natural.height * scale;
  const frameW = Math.max(width + 2 * FRAME.pad, Math.min(FRAME.min, workW - 2 * FRAME.edge)), frameH = FRAME.head + height + FRAME.gap + FRAME.foot;
  const frameTop = top + (workH - frameH) / 2;
  return { left: (workW - width) / 2, top: frameTop + FRAME.head, width, height, frame: { left: (workW - frameW) / 2, top: frameTop, width: frameW, height: frameH } };
 }

 place(img, k) {
  const box = this.target(k, img);
  if (!img || !box) return;
  Object.assign(img.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  // The frame stands round the photo in hand.
  if (img === this.img || !this.img) Object.assign(this.frame.style, { left: `${box.frame.left}px`, top: `${box.frame.top}px`, width: `${box.frame.width}px`, height: `${box.frame.height}px` });
  if (img === this.img) this.layMarks(box);
 }

 // The marks layer lies exactly over the photo and takes its size, so marks set in shares of it stay put on resize.
 layMarks(box) {
  if (!this.marks || !box) return;
  Object.assign(this.marks.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  this.marks.style.setProperty('--mark', `${Math.max(18, Math.min(30, Math.min(box.width, box.height) * 0.04))}px`);
 }

 canAnnotate() {
  const item = this.items[this.index];
  return !!this.annotate && !this.annotating && !!item && !item.video && /^(?:blob:|data:)/.test(item.url || '');
 }

 say() {
  const item = this.items[this.index], many = this.items.length > 1;
  this.dialog.querySelector('.viewer-count').textContent = many ? `${this.index + 1} / ${this.items.length}` : '';
  this.dialog.querySelector('.viewer-caption').textContent = item.name || '';
  this.dialog.querySelector('.viewer-head').dataset.plain = item.name ? '' : I18n.t('viewer.label');
  this.dialog.querySelector('.viewer-source').innerHTML = item.href && window.LinkChip ? LinkChip.html(item.href) : '';
  this.prev?.classList.toggle('is-hidden', this.index === 0);
  this.next?.classList.toggle('is-hidden', this.index === this.items.length - 1);
  if (this.annotateBtn) this.annotateBtn.hidden = !this.canAnnotate();
 }

 // The card the photo left stays empty while the photo is out, so there is only ever one of it.
 hide(k) {
  if (this.hidden) this.hidden.style.visibility = '';
  this.hidden = this.slider?.cards?.[k] || null;
  if (this.hidden) this.hidden.style.visibility = 'hidden';
 }

 from(k) {
  const card = this.slider?.imgs?.[k];
  const box = card && shown(card);
  return box && box.top < innerHeight && box.top + box.height > 0 ? box : null;
 }

 // The transform that puts the photo, drawn at its place here, onto its place in the stack.
 onto(box, img) {
  const at = img.getBoundingClientRect(), scale = box.width / at.width;
  const x = box.left + box.width / 2 - (at.left + at.width / 2), y = box.top + box.height / 2 - (at.top + at.height / 2);
  const radius = parseFloat(getComputedStyle(this.slider.el).borderTopLeftRadius) || 18;
  return { transform: `translate(${x}px, ${y}px) scale(${scale})`, borderRadius: `${radius / scale}px` };
 }

 fly() {
  const box = this.from(this.index), still = reducedMotion();
  this.dialog.animate({ opacity: [0, 1] }, { ...FADE, pseudoElement: '::backdrop' });
  // The frame comes in round the place the photo is flying to.
  this.frame.animate([{ opacity: 0, transform: still ? 'none' : 'scale(0.96)' }, { opacity: 1, transform: 'none' }], { ...COME, delay: still ? 0 : COME.delay });
  if (still || !box) {
   this.img.animate({ opacity: [0, 1], transform: [still ? 'none' : 'scale(0.96)', 'none'] }, FADE);
   return;
  }
  this.hide(this.index);
  this.img.animate([this.onto(box, this.img), { transform: 'none', borderRadius: `${RADIUS}px` }], FLY);
 }

 go(k) {
  if (this.closing || this.annotating || k < 0 || k >= this.items.length || k === this.index) return;
  this.draft = null;
  const dir = Math.sign(k - this.index), old = this.img, still = reducedMotion(), frame = this.frame, was = frame.getBoundingClientRect();
  this.index = k;
  this.img = this.picture(k);
  old.after(this.img);
  this.place(this.img, k);
  // The frame takes the new photo's size in one move.
  const now = frame.getBoundingClientRect(), px = r => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  if (!still && (Math.abs(now.width - was.width) > 0.5 || Math.abs(now.height - was.height) > 0.5)) frame.animate([px(was), px(now)], LEAF);
  // The stack turns along behind the veil, so the photo has its card to fly back to.
  this.slider?.go(k);
  if (this.hidden) this.hide(k);
  this.say();
  if (still) { old.remove(); return; }
  old.animate({ transform: ['none', `translateX(${-dir * 64}px) scale(0.96)`], opacity: [1, 0] }, { ...LEAF, fill: 'forwards' }).finished.then(() => old.remove(), () => old.remove());
  this.img.animate({ transform: [`translateX(${dir * 64}px) scale(0.96)`, 'none'], opacity: [0, 1] }, LEAF);
 }

 onKey(event) {
  if (this.annotating) return;
  const to = { ArrowLeft: this.index - 1, ArrowRight: this.index + 1, Home: 0, End: this.items.length - 1 }[event.key];
  if (to === undefined) return;
  event.preventDefault();
  this.go(to);
 }

 // Notes on the photo: pins and boxes placed on a layer over it, notes typed beside it, and one marked PNG with the
 // notes' words sent to the composer of the chat this photo came from. Nothing is sent by itself.

 enterAnnotate() {
  if (!this.canAnnotate()) return;
  this.annotating = true;
  const draft = this.draft && this.draft.index === this.index ? this.draft : null;
  this.draft = null;
  this.notes = draft ? draft.notes.map(note => ({ ...note })) : [];
  this.selected = draft ? draft.selected : -1;
  this.history = draft ? draft.history.slice() : [];
  this.copyText = '';
  this.busy = false;
  this.work++;
  this.dialog.classList.add('is-annotating');
  this.buildNotes();
  this.place(this.img, this.index);
  this.say();
  this.renderMarks();
  this.renderList();
  this.updateNotes();
  this.panel.querySelector('.viewer-notes-close')?.focus({ preventScroll: true });
 }

 exitAnnotate() {
  if (!this.annotating) return;
  this.stopNotes(true);
  this.annotateBtn?.focus({ preventScroll: true });
 }

 stopNotes(keep = false) {
  if (!this.annotating) return;
  if (keep && this.notes.length) {
   this.draft = { index: this.index, notes: this.notes.map(note => ({ ...note })), selected: this.selected, history: this.history.slice() };
  } else if (keep) this.draft = null;
  this.annotating = false;
  this.work++;
  this.dialog.classList.remove('is-annotating');
  this.marks?.remove();
  this.panel?.remove();
  this.marks = null;
  this.panel = null;
  this.notes = [];
  this.selected = -1;
  this.history = [];
  this.copyText = '';
  this.busy = false;
  this.place(this.img, this.index);
  this.say();
 }

 buildNotes() {
  const panel = this.panel = document.createElement('aside');
  panel.className = 'viewer-notes';
  panel.setAttribute('aria-label', I18n.t('notes.title'));
  panel.innerHTML = `
   <div class="viewer-notes-head"><span class="viewer-notes-title">${escapeHtml(I18n.t('notes.title'))}</span><button type="button" class="viewer-notes-close" aria-label="${escapeHtml(I18n.t('notes.close'))}">&times;</button></div>
   <div class="viewer-notes-hint">${escapeHtml(I18n.t('notes.hint'))}</div>
   <ol class="viewer-notes-list"></ol>
   <div class="viewer-notes-foot">
    <button type="button" class="viewer-notes-undo">${escapeHtml(I18n.t('notes.undo'))}</button>
    <span class="viewer-notes-status" role="status"></span>
    <button type="button" class="viewer-notes-copy" hidden>${escapeHtml(I18n.t('notes.copy'))}</button>
    <button type="button" class="viewer-notes-done">${escapeHtml(I18n.t('notes.done'))}</button>
   </div>`;
  const marks = this.marks = document.createElement('div');
  marks.className = 'viewer-marks';
  marks.addEventListener('pointerdown', event => this.onMarksDown(event));
  this.dialog.append(marks, panel);
  panel.querySelector('.viewer-notes-close').addEventListener('click', () => this.exitAnnotate());
  panel.querySelector('.viewer-notes-undo').addEventListener('click', () => this.undoNotes());
  panel.querySelector('.viewer-notes-done').addEventListener('click', () => this.doneNotes());
  panel.querySelector('.viewer-notes-copy').addEventListener('click', () => this.copyNotes());
 }

 setStatus(text) {
  const status = this.panel?.querySelector('.viewer-notes-status');
  if (status) status.textContent = text || '';
 }

 paintMark(el, note) {
  if (!el || !note) return;
  el.style.left = `${note.x * 100}%`;
  el.style.top = `${note.y * 100}%`;
  if (note.kind === 'box') {
   el.style.width = `${(note.width || 0) * 100}%`;
   el.style.height = `${(note.height || 0) * 100}%`;
  } else {
   el.style.removeProperty('width');
   el.style.removeProperty('height');
  }
 }

 renderMarks() {
  if (!this.marks) return;
  this.marks.replaceChildren();
  this.notes.forEach((note, k) => {
   const mark = document.createElement('button');
   mark.type = 'button';
   mark.className = `viewer-mark is-${note.kind}${k === this.selected ? ' is-selected' : ''}`;
   mark.dataset.k = String(k);
   mark.setAttribute('aria-label', I18n.t('notes.mark', { n: k + 1 }));
   mark.title = note.text.trim() || '';
   this.paintMark(mark, note);
   const badge = document.createElement('span');
   badge.className = 'viewer-mark-badge';
   badge.textContent = String(k + 1);
   mark.append(badge);
   mark.addEventListener('pointerdown', event => this.onMarkDown(event, k));
   mark.addEventListener('keydown', event => this.onMarkKey(event, k));
   this.marks.append(mark);
  });
 }

 renderList() {
  if (!this.panel) return;
  const list = this.panel.querySelector('.viewer-notes-list');
  list.replaceChildren();
  const hint = this.panel.querySelector('.viewer-notes-hint');
  if (hint) hint.hidden = this.notes.length > 0;
  this.notes.forEach((note, k) => {
   const row = document.createElement('li');
   row.className = 'viewer-note';
   row.dataset.k = String(k);
   const badge = document.createElement('span');
   badge.className = 'viewer-note-badge';
   badge.textContent = String(k + 1);
   badge.setAttribute('aria-hidden', 'true');
   const area = document.createElement('textarea');
   area.className = 'viewer-note-text';
   area.rows = 2;
   area.maxLength = MediaNotes.NOTE_TEXT_MAX;
   area.placeholder = I18n.t('notes.placeholder');
   area.setAttribute('aria-label', I18n.t('notes.mark', { n: k + 1 }));
   area.value = note.text;
   area.addEventListener('input', () => {
    let value = area.value;
    if (value.length > MediaNotes.NOTE_TEXT_MAX) {
     value = value.slice(0, MediaNotes.NOTE_TEXT_MAX);
     area.value = value;
    }
    note.text = value;
    const mark = this.marks?.querySelector(`.viewer-mark[data-k="${k}"]`);
    if (mark) mark.title = value.trim();
    this.updateNotes();
   });
   area.addEventListener('focus', () => this.selectNote(k, false));
   const remove = document.createElement('button');
   remove.type = 'button';
   remove.className = 'viewer-note-remove';
   remove.innerHTML = REMOVE_ICON;
   remove.setAttribute('aria-label', I18n.t('notes.remove', { n: k + 1 }));
   remove.addEventListener('click', () => this.removeNote(k, true));
   row.append(badge, area, remove);
   list.append(row);
  });
 }

 updateNotes() {
  if (!this.panel) return;
  const undo = this.panel.querySelector('.viewer-notes-undo');
  const copy = this.panel.querySelector('.viewer-notes-copy');
  const done = this.panel.querySelector('.viewer-notes-done');
  if (undo) undo.disabled = this.busy || !this.history.length;
  if (copy) copy.hidden = !this.copyText;
  if (done) done.disabled = this.busy || !this.notes.some(note => note.text.trim());
 }

 selectNote(k, focus = true) {
  if (k < 0 || k >= this.notes.length) return;
  this.selected = k;
  for (const mark of this.marks?.querySelectorAll('.viewer-mark[data-k]') || []) mark.classList.toggle('is-selected', Number(mark.dataset.k) === k);
  if (!focus) return;
  const area = this.panel?.querySelector(`.viewer-note[data-k="${k}"] textarea`);
  if (area) {
   area.focus({ preventScroll: true });
   area.scrollIntoView?.({ block: 'nearest' });
  }
 }

 pushHistory() {
  this.history.push(JSON.stringify({ notes: this.notes, selected: this.selected }));
  if (this.history.length > 50) this.history.shift();
  this.copyText = '';
  this.setStatus('');
 }

 addNote(mark) {
  if (!this.annotating || this.busy || !mark || this.notes.length >= MediaNotes.NOTE_MAX) return;
  this.pushHistory();
  this.notes.push({ ...mark, text: '' });
  this.selected = this.notes.length - 1;
  this.renderMarks();
  this.renderList();
  this.updateNotes();
  const area = this.panel?.querySelector(`.viewer-note[data-k="${this.selected}"] textarea`);
  area?.focus({ preventScroll: true });
 }

 removeNote(k, focus = false) {
  if (this.busy || k < 0 || k >= this.notes.length) return;
  this.pushHistory();
  this.notes.splice(k, 1);
  this.selected = Math.min(k, this.notes.length - 1);
  this.renderMarks();
  this.renderList();
  this.updateNotes();
  if (!focus) return;
  const area = this.selected >= 0 ? this.panel?.querySelector(`.viewer-note[data-k="${this.selected}"] textarea`) : null;
  (area || this.panel?.querySelector('.viewer-notes-close'))?.focus({ preventScroll: true });
 }

 nudgeNote(k, dx, dy) {
  if (this.busy || k < 0 || k >= this.notes.length) return;
  const note = this.notes[k];
  this.pushHistory();
  const next = MediaNotes.moveMark(note, dx, dy);
  note.x = next.x;
  note.y = next.y;
  if (next.kind === 'box') {
   note.width = next.width;
   note.height = next.height;
  }
  this.paintMark(this.marks?.querySelector(`.viewer-mark[data-k="${k}"]`), note);
  this.updateNotes();
 }

 undoNotes() {
  if (this.busy) return;
  const snapshot = this.history.pop();
  if (!snapshot) return;
  let parsed = null;
  try { parsed = JSON.parse(snapshot); } catch { parsed = null; }
  if (!parsed) { this.updateNotes(); return; }
  this.notes = Array.isArray(parsed.notes) ? parsed.notes : [];
  this.selected = Number.isInteger(parsed.selected) ? parsed.selected : -1;
  if (this.selected >= this.notes.length) this.selected = this.notes.length - 1;
  this.copyText = '';
  this.setStatus('');
  this.renderMarks();
  this.renderList();
  this.updateNotes();
  const area = this.selected >= 0 ? this.panel?.querySelector(`.viewer-note[data-k="${this.selected}"] textarea`) : null;
  (area || this.panel?.querySelector('.viewer-notes-close'))?.focus({ preventScroll: true });
 }

 onMarksDown(event) {
  if (event.button !== 0 || this.busy || !this.marks || event.target.closest('.viewer-mark')) return;
  event.preventDefault();
  const layer = this.marks, rect = layer.getBoundingClientRect(), width = rect.width || 1, height = rect.height || 1;
  const place = ev => ({ x: (ev.clientX - rect.left) / width, y: (ev.clientY - rect.top) / height });
  const start = place(event);
  let end = start;
  const draft = document.createElement('div');
  draft.className = 'viewer-mark is-draft is-pin';
  draft.style.pointerEvents = 'none';
  layer.append(draft);
  const draw = () => {
   const mark = MediaNotes.markFromDrag(start, end);
   draft.classList.toggle('is-pin', mark.kind === 'pin');
   draft.classList.toggle('is-box', mark.kind === 'box');
   this.paintMark(draft, mark);
  };
  draw();
  try { layer.setPointerCapture(event.pointerId); } catch {}
  const cleanup = () => {
   layer.removeEventListener('pointermove', move);
   layer.removeEventListener('pointerup', up);
   layer.removeEventListener('pointercancel', cancel);
   try { layer.releasePointerCapture(event.pointerId); } catch {}
   draft.remove();
  };
  const move = ev => { end = place(ev); draw(); };
  const up = ev => {
   end = place(ev);
   const mark = MediaNotes.markFromDrag(start, end);
   cleanup();
   this.addNote(mark);
  };
  const cancel = () => cleanup();
  layer.addEventListener('pointermove', move);
  layer.addEventListener('pointerup', up);
  layer.addEventListener('pointercancel', cancel);
 }

 onMarkDown(event, k) {
  if (event.button !== 0 || this.busy) return;
  event.preventDefault();
  event.stopPropagation();
  const layer = this.marks, mark = event.currentTarget, note = this.notes[k];
  if (!layer || !note) return;
  const rect = layer.getBoundingClientRect(), width = rect.width || 1, height = rect.height || 1;
  const fromX = event.clientX, fromY = event.clientY;
  const origin = { ...note };
  const snapshot = JSON.stringify({ notes: this.notes, selected: this.selected });
  let moved = false;
  try { mark.setPointerCapture(event.pointerId); } catch {}
  const cleanup = () => {
   mark.removeEventListener('pointermove', move);
   mark.removeEventListener('pointerup', up);
   mark.removeEventListener('pointercancel', cancel);
   try { mark.releasePointerCapture(event.pointerId); } catch {}
  };
  const move = ev => {
   const dx = ev.clientX - fromX, dy = ev.clientY - fromY;
   if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
   moved = true;
   const next = MediaNotes.moveMark(origin, dx / width, dy / height);
   note.x = next.x;
   note.y = next.y;
   if (next.kind === 'box') {
    note.width = next.width;
    note.height = next.height;
   }
   this.paintMark(mark, note);
  };
  const up = () => {
   cleanup();
   if (moved) {
    this.history.push(snapshot);
    if (this.history.length > 50) this.history.shift();
    this.copyText = '';
    this.setStatus('');
    this.updateNotes();
   } else this.selectNote(k);
  };
  const cancel = () => {
   cleanup();
   note.x = origin.x;
   note.y = origin.y;
   if (origin.kind === 'box') {
    note.width = origin.width;
    note.height = origin.height;
   }
   this.paintMark(mark, note);
  };
  mark.addEventListener('pointermove', move);
  mark.addEventListener('pointerup', up);
  mark.addEventListener('pointercancel', cancel);
 }

 onMarkKey(event, k) {
  const step = event.shiftKey ? 0.05 : 0.01;
  const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  if (moves[event.key]) {
   event.preventDefault();
   event.stopPropagation();
   this.nudgeNote(k, moves[event.key][0], moves[event.key][1]);
   return;
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
   event.preventDefault();
   event.stopPropagation();
   this.removeNote(k, true);
   return;
  }
  if (event.key === 'Enter' || event.key === ' ') {
   event.preventDefault();
   event.stopPropagation();
   this.selectNote(k);
  }
 }

 async doneNotes() {
  if (this.busy || !this.annotating || !this.annotate) return;
  const item = this.items[this.index];
  if (!item) return;
  const filled = this.notes.filter(note => note.text.trim());
  if (!filled.length) return;
  const after = Math.max(0, Math.floor(Number(typeof this.annotate.after === 'function' ? this.annotate.after(item) : 0) || 0));
  const numbered = MediaNotes.renumber(filled, after);
  const taken = typeof this.annotate.names === 'function' ? this.annotate.names() : [];
  const name = MediaNotes.uniqueNotesImageName(item.name || 'image', taken || []);
  const text = MediaNotes.notesText(name, numbered);
  if (!text) return;
  const token = this.work;
  this.busy = true;
  this.setStatus('');
  this.updateNotes();
  try {
   const blob = await this.paintResult(this.img, numbered);
   if (token !== this.work || !this.annotating) return;
   if (!blob) { this.setStatus(I18n.t('notes.failed')); return; }
   const added = this.annotate.add({
    blob, name, text,
    notes: numbered.map(({ n, kind, x, y, width = 0, height = 0, text: body }) => ({ n, kind, x, y, width, height, text: body })),
   });
   if (added) { this.close(); return; }
   this.copyText = text;
   this.setStatus(I18n.t('notes.copyNeeded'));
  } catch {
   if (token === this.work && this.annotating) this.setStatus(I18n.t('notes.failed'));
  } finally {
   this.busy = false;
   if (token === this.work && this.annotating) this.updateNotes();
  }
 }

 // The marked copy: the photo drawn at the capped size with its marks, re-encoded smaller up to four times if the PNG
 // comes out heavier than the attachment pipeline takes, then checked for its PNG header and size.
 async paintResult(image, notes) {
  const natural = this.size(image, this.index);
  if (!natural) return null;
  const base = MediaNotes.noteImageSize(natural.width, natural.height, RESULT.edge);
  let blob = null;
  for (const scale of RESULT.steps) {
   const width = Math.max(1, Math.round(base.width * scale)), height = Math.max(1, Math.round(base.height * scale));
   const canvas = document.createElement('canvas');
   canvas.width = width;
   canvas.height = height;
   const ctx = canvas.getContext('2d');
   if (!ctx) return null;
   ctx.imageSmoothingEnabled = true;
   ctx.imageSmoothingQuality = 'high';
   ctx.drawImage(image, 0, 0, width, height);
   drawMarks(ctx, notes, width, height);
   const made = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
   if (!made) return null;
   blob = made;
   if (made.size <= RESULT.bytes) break;
  }
  if (!blob) return null;
  const head = new Uint8Array(await blob.slice(0, 33).arrayBuffer());
  const info = MediaNotes.pngInfo(head);
  if (!info || !info.width || !info.height) return null;
  return blob;
 }

 async copyNotes() {
  if (!this.copyText) return;
  let ok = false;
  try {
   await navigator.clipboard.writeText(this.copyText);
   ok = true;
  } catch { ok = false; }
  if (!ok) {
   try {
    const area = document.createElement('textarea');
    area.value = this.copyText;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    this.dialog.append(area);
    area.select();
    ok = document.execCommand('copy');
    area.remove();
   } catch { ok = false; }
  }
  this.setStatus(I18n.t(ok ? 'notes.copied' : 'notes.copyNeeded'));
 }

 close() {
  if (this.closing) return;
  if (this.annotating) this.stopNotes(false);
  this.draft = null;
  this.closing = true;
  window.removeEventListener('resize', this.resize);
  const dialog = this.dialog, still = reducedMotion();
  // The stack may still be turning to this photo: it is set at once, so the photo lands on a card at rest.
  if (this.slider && this.slider.pos !== this.index) { this.slider.pos = this.index; this.slider.vel = 0; this.slider.render(); }
  // It goes as the search does: the frame and its photo grow a little, as one thing, into a blur, quickly. The photo's
  // card in the stack is there again at once, so the chat under the going frame is whole.
  if (this.hidden) this.hidden.style.visibility = '';
  this.hidden = null;
  document.documentElement.classList.remove('is-viewing');
  const at = this.frame.getBoundingClientRect(), own = this.img.getBoundingClientRect();
  this.img.style.transformOrigin = `${at.left + at.width / 2 - own.left}px ${at.top + at.height / 2 - own.top}px`;
  const away = still ? { opacity: 0 } : AWAY;
  dialog.animate({ opacity: [1, 0] }, { ...GO, pseudoElement: '::backdrop' });
  this.frame.animate(away, GO);
  const flight = this.img.animate(away, GO);
  const done = () => {
   dialog.close();
   dialog.remove();
   (this.opener || this.slider?.el)?.focus?.({ preventScroll: true });
  };
  flight.finished.then(done, done);
 }
}

window.PhotoViewer = PhotoViewer;
})();
