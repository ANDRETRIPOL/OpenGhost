(() => {
'use strict';

// The files of one chat, from a button at the chat's top right, there only while the chat has any: the latest one the
// agent made large and as it looks, the others under it, the code folded into one line, and what the person sent, small.
// The button goes as it is pressed and the panel grows out of its place; shut, the panel draws in to it again.
const SHEETS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.4" y="3.2" width="11.2" height="14" rx="2.6"/><path class="files-back" d="M8.8 20.600h8.100a2.700 2.700 0 0 0 2.700-2.700V7.400"/></svg>'.replace(/(\.\d)00/g, '$1');
const CROSS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.500l7 7M11.500 4.500l-7 7"/></svg>'.replace(/(\.\d)00/g, '$1');
const CHEVRON = '<svg class="files-chevron" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.500 2.500 8 6l-3.500 3.500"/></svg>'.replace(/(\.\d)00/g, '$1');
const GROW = { duration: 560, easing: 'cubic-bezier(0.32, 0.94, 0.3, 1)' }, SHUT = { duration: 240, easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)', fill: 'forwards' };
const EDGE = 8, SETTLE = 350, ROWS = 7;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const t = (key, vars) => I18n.t(key, vars);
const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
const button = (className, html, label) => { const node = el('button', className); node.type = 'button'; node.innerHTML = html; if (label) { node.setAttribute('aria-label', label); node.title = label; } return node; };

class ChatFiles {
 constructor({ chat, main }) {
  Object.assign(this, { chat, main, state: 'closed', files: [], sent: [], code: false });
  this.tools = main.querySelector('.browser-tools');
  this.button = button('files-toggle', SHEETS, t('art.of'));
  this.button.hidden = true;
  this.button.setAttribute('aria-haspopup', 'dialog');
  this.button.setAttribute('aria-expanded', 'false');
  this.tools.prepend(this.button);
  // The panel is cut to shape as it grows, and its shadow would be cut with it: that lies on a layer of its own and grows
  // beside it.
  const root = this.root = el('div', 'files'), pane = this.pane = el('div', 'files-pane glass-lens');
  this.shade = el('div', 'files-shade');
  root.setAttribute('popover', 'manual');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', t('art.of'));
  const head = el('div', 'files-head'), close = button('files-close', CROSS, t('viewer.close'));
  head.append(el('h2', '', t('art.of')), close);
  this.body = el('div', 'files-body');
  pane.append(head, this.body);
  root.append(this.shade, pane);
  document.body.append(root);
  this.gone = new AbortController();
  const { signal } = this.gone;
  this.button.addEventListener('click', () => this.open());
  close.addEventListener('click', event => this.close({ focus: event.detail === 0 }));
  root.addEventListener('click', event => this.press(event));
  root.addEventListener('contextmenu', event => {
   const row = event.target.closest('.files-row, .files-hero'), file = row?.__file;
   if (!file || file.gone || !window.PlaceMenu) return;
   event.preventDefault();
   PlaceMenu.show({ place: file.path, row, x: event.clientX, y: event.clientY, folder: false, gone: done => { if (done === 'missing') ArtifactFiles.no(row); } });
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !event.defaultPrevented && this.state === 'open' && !document.querySelector('dialog[open], .row-menu:popover-open')) { event.preventDefault(); event.stopPropagation(); this.close({ focus: true }); } }, { capture: true, signal });
  document.addEventListener('pointerdown', event => {
   if (this.state !== 'open') return;
   const path = event.composedPath();
   if (!path.includes(root) && !path.some(node => node.matches?.('dialog, .row-menu, .tip'))) this.close();
  }, { capture: true, signal });
  window.addEventListener('resize', () => this.close({ instant: true }), { signal });
  window.addEventListener('artifacts-made', event => { if (event.detail === this.chat.active?.id) this.sync(true); }, { signal });
 }

 destroy() { this.gone.abort(); clearTimeout(this.timer); this.root.remove(); this.button.remove(); }

 // Called as anything in the chat changes: the chat is gone through a moment later, once for many changes. Another chat
 // is looked at at once.
 sync(now = false) {
  const conv = this.chat.active;
  if (conv !== this.conv) { this.conv = conv; this.close({ instant: true }); now = true; }
  if (now) { clearTimeout(this.timer); this.timer = 0; this.count(); } else this.timer ||= setTimeout(() => { this.timer = 0; this.count(); }, SETTLE);
 }

 count() {
  const conv = this.chat.active, messages = conv && !conv.locked ? conv.messages : [];
  this.found = ArtifactsCore.filesOf(messages).filter(file => !file.edited);
  this.sent = ArtifactsCore.sentOf(messages);
  const any = !!(this.found.length || this.sent.length);
  if (!any) this.close({ instant: true });
  if (this.button.hidden === any) {
   this.button.hidden = !any;
   if (any && !reducedMotion()) this.button.animate([{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.3, 1.5, 0.4, 1)' });
  }
  if (this.state === 'open') this.fill();
 }

 // ---- What it shows

 async fill() {
  const conv = this.chat.active, placed = await ArtifactFiles.placed(this.found, () => this.chat.cwd(conv));
  if (conv !== this.chat.active) return;
  const files = this.files = placed.sort((a, b) => a.gone - b.gone || b.at - a.at), good = files.filter(file => file.kind !== 'code'), code = files.filter(file => file.kind === 'code');
  const parts = [], hero = good.find(file => !file.gone);
  if (hero) parts.push(this.hero(hero));
  const rows = good.filter(file => file !== hero);
  parts.push(...rows.slice(0, this.whole ? rows.length : ROWS).map(file => this.row(file)));
  if (rows.length > ROWS && !this.whole) { const more = button('files-more', `<span></span>`); more.firstChild.textContent = t('chats.showAll'); more.dataset.do = 'whole'; more.append(el('i', '', String(rows.length - ROWS))); parts.push(more); }
  if (code.length) {
   // With nothing else made, the code is what there is.
   const open = this.code || !good.length, more = button(`files-more is-code${open ? ' is-open' : ''}`, `${CHEVRON}<span></span>`);
   more.querySelector('span').textContent = t('art.code');
   more.append(el('i', '', String(code.length)));
   more.dataset.do = 'code';
   more.setAttribute('aria-expanded', String(open));
   parts.push(more);
   if (open) parts.push(...code.slice(0, 60).map(file => this.row(file)));
  }
  if (this.sent.length) {
   const label = el('div', 'files-label', t('art.sent'));
   label.append(el('i', '', String(this.sent.length)));
   parts.push(label, this.given());
  }
  this.body.replaceChildren(...parts);
 }

 about(file) { return file.gone ? t('art.gone') : [FileKinds.word(FileKinds.describe(file.name)), file.size ? FileKinds.formatSize(file.size) : ''].filter(Boolean).join(' · '); }

 acts() {
  const acts = el('span', 'files-acts');
  for (const [act, label] of [['app', 'viewer.openApp'], ['folder', 'art.folder'], ['chat', 'art.message']]) { const one = button('files-act', ArtifactFiles.signs[act], t(label)); one.dataset.act = act; acts.append(one); }
  return acts;
 }

 hero(file) {
  const box = el('div', 'files-hero'), frame = el('div', 'files-look'), cap = el('div', 'files-cap'), sign = el('span', 'files-sign'), text = el('div', 'files-text'), open = button('files-open', '', t('attach.open', { name: file.name }));
  open.removeAttribute('title');
  box.__file = file;
  sign.innerHTML = FileKinds.icon(FileKinds.describe(file.name));
  text.append(el('strong', '', file.name), el('small', '', this.about(file)));
  cap.append(sign, text, this.acts());
  box.append(frame, open, cap);
  ArtifactLook.paint(frame, file);
  return box;
 }

 row(file) {
  const row = el('div', `files-row${file.gone ? ' is-gone' : ''}`), sign = el('span', 'files-sign'), text = el('div', 'files-text'), open = button('files-open', '', t('attach.open', { name: file.name }));
  open.removeAttribute('title');
  row.__file = file;
  sign.innerHTML = FileKinds.icon(FileKinds.describe(file.name));
  text.append(el('strong', '', file.name), el('small', '', this.about(file)));
  row.append(open, sign, text, this.acts());
  return row;
 }

 // What was sent: photos as they are, files by their signs; a press goes to the message.
 given() {
  const box = el('div', 'files-given'), urls = new Map();
  for (const { item, index } of this.sent) {
   const cell = button('files-gift', '', item.name), message = this.chat.active.messages[index];
   cell.__at = { index, name: item.name };
   if (item.image) {
    if (!urls.has(index)) urls.set(index, this.chat.promptOf(message).attachments.filter(one => one.image));
    const url = urls.get(index).find(one => one.name === item.name && one.url)?.url;
    if (url) { const image = el('img'); image.src = url; image.alt = ''; image.loading = 'lazy'; image.draggable = false; cell.append(image); cell.classList.add('is-photo'); }
   } else if (item.video?.poster) { const image = el('img'); image.src = item.video.poster; image.alt = ''; cell.append(image); cell.classList.add('is-photo'); }
   if (!cell.classList.contains('is-photo')) cell.innerHTML = FileKinds.icon(FileKinds.describe(item.name));
   box.append(cell);
  }
  return box;
 }

 async press(event) {
  const what = event.target.closest('[data-do]')?.dataset.do;
  if (what === 'code') { this.code = !this.code; this.fill(); return; }
  if (what === 'whole') { this.whole = true; this.fill(); return; }
  const gift = event.target.closest('.files-gift');
  if (gift) { this.go(gift.__at); return; }
  const row = event.target.closest('.files-row, .files-hero'), file = row?.__file;
  if (!file) return;
  const act = event.target.closest('.files-act')?.dataset.act;
  if (act === 'chat') { this.go({ index: file.index, name: file.name }); return; }
  const done = await (act ? ArtifactFiles[act](file) : ArtifactFiles.open(file, this.files.filter(one => (one.kind === 'code') === (file.kind === 'code')), row)).catch(() => 'missing');
  if (done === 'missing') ArtifactFiles.no(row);
  else if (done === 'opened' && file.kind === 'page' && !act) this.close();
 }

 go({ index, name }) {
  this.close();
  if (index >= 0) this.chat.showSaid({ m: index, text: name, marks: [] });
 }

 // ---- Open and shut

 place() {
  const tools = this.tools.getBoundingClientRect(), main = this.main.getBoundingClientRect(), width = Math.min(372, main.width - 2 * EDGE, innerWidth - 2 * EDGE);
  Object.assign(this.root.style, { width: `${width}px`, left: `${Math.round(Math.max(EDGE, tools.right - width + 4))}px`, top: `${Math.round(tools.top - 4)}px` });
  this.pane.style.maxHeight = `${Math.round(Math.min(main.bottom, innerHeight) - tools.top - 8)}px`;
  // Where the panel comes from: its button, inside the panel's own box, as how far in from each side.
  const from = this.button.getBoundingClientRect(), box = this.root.getBoundingClientRect();
  return [from.top - box.top, box.right - from.right, box.bottom - from.bottom, from.left - box.left].map(side => `${Math.max(0, side)}px`);
 }

 // The panel and its shadow between the button's place and their own.
 grow(from, shut = false) {
  const ends = frames => shut ? frames.reverse() : frames, how = shut ? SHUT : GROW, [top, right, bottom, left] = from;
  const pane = this.pane.animate(ends([{ clipPath: `inset(${from.join(' ')} round 14px)`, opacity: shut ? 0 : 0.2 }, { opacity: 1, offset: shut ? 0.4 : 0.16 }, { clipPath: 'inset(0px 0px 0px 0px round 26px)', opacity: 1 }]), how);
  const shade = this.shade.animate(ends([{ top, right, bottom, left, borderRadius: '14px', opacity: 0 }, { top: '0px', right: '0px', bottom: '0px', left: '0px', borderRadius: '26px', opacity: 1 }]), how);
  return [pane, shade];
 }

 async open() {
  if (this.state !== 'closed' || this.button.hidden) return;
  this.state = 'open';
  this.code = this.whole = false;
  await this.fill();
  if (this.state !== 'open') return;
  this.root.showPopover();
  const from = this.place();
  this.button.setAttribute('aria-expanded', 'true');
  this.tools.classList.add('is-files');
  this.root.querySelector('.files-close').focus({ preventScroll: true, focusVisible: false });
  if (reducedMotion()) return;
  this.grow(from);
  [...this.body.children].slice(0, 14).forEach((part, k) => part.animate([{ opacity: 0, transform: 'translateY(16px)', filter: 'blur(5px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }], { duration: 520, delay: 110 + 42 * k, easing: 'cubic-bezier(0.2, 1, 0.3, 1)', fill: 'backwards' }));
 }

 close({ instant = false, focus = false } = {}) {
  if (this.state !== 'open') return;
  this.state = 'closed';
  this.button.setAttribute('aria-expanded', 'false');
  this.tools.classList.remove('is-files');
  const { root } = this, done = () => { if (this.state === 'closed' && root.matches(':popover-open')) root.hidePopover(); };
  if (focus) this.button.focus({ preventScroll: true });
  if (instant || reducedMotion() || !root.matches(':popover-open')) { done(); return; }
  const away = this.grow(this.place(), true);
  away[0].finished.then(() => { done(); for (const one of away) one.cancel(); }, () => {});
 }
}

window.ChatFiles = ChatFiles;
})();
