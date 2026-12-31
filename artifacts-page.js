(() => {
'use strict';

// The page of all the files the agents made, in the chat's place as the calendar's is: a shelf of kinds with how many there
// are of each, and under it the files by day, each as it looks (artifacts-look.js) and with the chat it came from. A press
// opens a file in the app; under the pointer it can be opened in its own program, shown in its folder, or gone to in the
// chat at the very reply. Code stands on a tile of its own and not among the rest: of the files an agent writes most are
// code, and what one looks for would be lost among them.
const TILES = [['all', ''], ['page', 'page'], ['doc', 'doc'], ['sheet', 'sheet'], ['image', 'image'], ['media', 'audio'], ['code', 'code']];
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)', DAY = 86400000;
// How many cards are set out at first, and with each reach of the end.
const PORTION = 48;
const ALL = '<svg class="file-icon" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><rect x="4" y="4" width="11" height="11" rx="3.6"/><rect x="17" y="4" width="11" height="11" rx="3.6" opacity=".66"/><rect x="4" y="17" width="11" height="11" rx="3.6" opacity=".66"/><rect x="17" y="17" width="11" height="11" rx="3.6" opacity=".4"/></svg>';
const LENS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.3"/><path d="m10.3 10.3 3.2 3.2"/></svg>';
const CROSS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
const SIGNS = {
 app: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5 8 8M12 9.5V12a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 3 12V5.5A1.5 1.5 0 0 1 4.5 4H7"/></svg>',
 folder: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6l1.5 1.7h4.9A1.5 1.5 0 0 1 14 6.2v5.3a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.500z"/></svg>',
 chat: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 7.4c0 2.7-2.5 4.8-5.5 4.8-.7 0-1.4-.1-2-.3L3 13l.7-2.300C2.9 9.8 2.5 8.7 2.5 7.400c0-2.7 2.5-4.8 5.5-4.800s5.5 2.1 5.5 4.800z"/></svg>',
};
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const bridge = window.openghost?.artifacts;
const t = (key, vars) => I18n.t(key, vars);
const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
const button = (className, html, label) => { const node = el('button', className); node.type = 'button'; node.innerHTML = html; node.setAttribute('aria-label', label); node.title = label; return node; };

// ---- What there is, for the page and for a chat's own list

const Files = {
 // Files as they are on the disk now: { path, name, ext, kind, at, size, stamp, gone, chat, index }. A file that is
 // not in its place may have been taken along with its chat: it is looked for by its name where the chat works now.
 async placed(files, cwdOf = () => '') {
  const found = await bridge.there(files.map(file => file.path)) || [], lost = files.map((file, k) => found[k] ? -1 : k).filter(k => k >= 0);
  const moved = lost.map(k => { const cwd = cwdOf(files[k]); return cwd ? `${cwd.replace(/[\\/]$/, '')}/${ArtifactsCore.nameOf(files[k].path)}` : ''; });
  if (moved.some(Boolean)) (await bridge.there(moved) || []).forEach((one, k) => { if (one) found[lost[k]] = one; });
  return files.map((file, k) => {
   const real = found[k], base = ArtifactsCore.nameOf(real?.path || file.path), ext = ArtifactsCore.extOf(base), name = file.title ? `${file.title.split('\n')[0].slice(0, 60)}.${ext}` : base;
   return { ...file, path: real?.path || file.path, name, ext, kind: ArtifactsCore.kindOf(base), at: file.at || real?.at || 0, size: real?.size || 0, stamp: real?.stamp || '', gone: !real };
  });
 },

 // A press on a file. A page opens in the browser beside the chat, what the app can show in its viewer, with the others
 // to leaf through, and the rest in its own program. 'missing' when it is no longer there.
 async open(file, all = [file], opener = null) {
  if (file.gone) return 'missing';
  const kind = await window.openghost.pathKind(file.path).catch(() => 'missing');
  if (kind !== 'file') return 'missing';
  if (file.kind === 'page' && window.browserPanel?.newTab) { window.browserPanel.setOpen(true); window.browserPanel.newTab(file.path); return 'opened'; }
  if (!window.FileViewer?.shows(file.name)) return window.openghost.openPath(file.path);
  const shown = all.filter(one => !one.gone && one.kind !== 'page' && FileViewer.shows(one.name));
  FileViewer.open({ items: shown.map(one => ({ name: one.name, path: one.path, size: one.size, info: FileKinds.describe(one.name) })), index: Math.max(0, shown.indexOf(file)), opener });
  return 'opened';
 },
 folder: file => bridge.folder(file.path),
 app: file => window.openghost.openPath(file.path),
 // The file is not there any more: its card shakes its head.
 no(node) {
  node.classList.add('is-gone');
  if (!reducedMotion()) node.animate([0, -5, 5, -3, 3, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 380, easing: 'ease-out' });
 },
 signs: SIGNS,
};

// ---- The page

class ArtifactsPage {
 constructor({ main, list, library, onChat }) {
  Object.assign(this, { main, list, library, onChat, opened: false, files: [], kind: 'all', query: '', shown: PORTION, asked: 0 });
  const root = this.root = el('section', 'arts');
  root.hidden = true;
  root.setAttribute('aria-label', t('art.title'));
  const head = el('header', 'arts-head');
  this.find = el('label', 'arts-find');
  this.find.innerHTML = LENS;
  this.input = Object.assign(el('input'), { type: 'text', placeholder: t('art.find'), spellcheck: false });
  this.input.setAttribute('aria-label', t('art.find'));
  this.clear = button('arts-clear', CROSS, t('art.clear'));
  this.clear.hidden = true;
  this.find.append(this.input, this.clear);
  head.append(el('h1', '', t('art.title')), this.find);
  this.shelf = el('div', 'arts-shelf');
  this.shelf.setAttribute('role', 'tablist');
  this.tiles = new Map(TILES.map(([kind, sign]) => {
   const tile = el('button', 'arts-tile');
   tile.type = 'button';
   tile.dataset.kind = kind;
   tile.setAttribute('role', 'tab');
   tile.innerHTML = sign ? FileKinds.art(sign) : ALL;
   if (sign) tile.style.setProperty('--tile', FileKinds.ground(sign));
   tile.append(el('span', 'arts-tile-count'), el('span', 'arts-tile-name', t(`art.kind.${kind}`)));
   this.shelf.append(tile);
   return [kind, tile];
  }));
  this.body = el('div', 'arts-body');
  this.body.tabIndex = -1;
  this.end = el('div', 'arts-end');
  const room = el('div', 'arts-room'), bar = el('div', 'scrollbar');
  bar.setAttribute('aria-hidden', 'true');
  bar.append(el('div', 'scrollbar-thumb'));
  room.append(this.body, bar);
  root.append(head, this.shelf, room);
  new Scrollbar(this.body, bar, { autoHide: true });
  main.append(root);
  this.shelf.addEventListener('click', event => { const tile = event.target.closest('.arts-tile'); if (tile) this.pick(tile.dataset.kind); });
  this.shelf.addEventListener('keydown', event => {
   const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
   if (!step) return;
   event.preventDefault();
   const all = TILES.map(([kind]) => kind), to = all[(all.indexOf(this.kind) + step + all.length) % all.length];
   this.pick(to);
   this.tiles.get(to).focus();
  });
  this.input.addEventListener('input', () => this.search(this.input.value));
  this.clear.addEventListener('click', () => { this.input.value = ''; this.search(''); this.input.focus(); });
  this.body.addEventListener('click', event => this.press(event));
  this.body.addEventListener('keydown', event => { if ((event.key === 'Enter' || event.key === ' ') && event.target.classList.contains('art')) { event.preventDefault(); this.press(event); } });
  this.body.addEventListener('contextmenu', event => {
   const card = event.target.closest('.art'), file = card?.__file;
   if (!file || file.gone || !window.PlaceMenu) return;
   event.preventDefault();
   PlaceMenu.show({ place: file.path, row: card, x: event.clientX, y: event.clientY, folder: false, gone: done => { if (done === 'missing') Files.no(card); } });
  });
  document.addEventListener('keydown', event => this.key(event));
  new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting) && this.opened) this.more(); }, { root: this.body, rootMargin: '500px' }).observe(this.end);
  // Something new is on the page as soon as it is made, and a chat locked or deleted takes its files with it.
  window.addEventListener('artifacts-made', () => { if (this.opened) this.read(); });
 }

 toggle() { if (this.opened) this.close(); else this.open(); }

 open() {
  if (this.opened) return;
  this.opened = true;
  this.list?.artifacts?.(true);
  this.root.hidden = false;
  this.main.classList.add('is-artifacts');
  this.input.value = this.query = '';
  this.clear.hidden = true;
  this.kind = 'all';
  this.shown = PORTION;
  this.body.scrollTop = 0;
  this.render({ rise: true });
  if (!reducedMotion()) this.root.animate([{ opacity: 0, transform: 'translateY(14px) scale(0.992)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
  this.read();
 }

 close() {
  if (!this.opened) return;
  this.opened = false;
  this.list?.artifacts?.(false);
  this.main.classList.remove('is-artifacts');
  if (reducedMotion()) { this.root.hidden = true; return; }
  const away = this.root.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(10px) scale(0.994)' }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
  away.finished.then(() => { if (!this.opened) this.root.hidden = true; away.cancel(); }).catch(() => {});
 }

 // Reads the chats: those on the disk in a process of their own, and those behind a password that are open now, here.
 async read() {
  const mine = ++this.asked, chats = this.library.chats.map(chat => chat.id);
  this.root.classList.add('is-reading');
  const open = this.library.chats.filter(chat => chat.lock && this.library.keys.get(chat.id));
  const own = await Promise.all(open.map(async chat => ({ id: chat.id, files: ArtifactsCore.filesOf((await this.library.conversation(chat.id).catch(() => null))?.messages) })));
  const take = async ({ files = [] } = {}) => {
   const all = [...files, ...ArtifactsCore.gather(own)].filter(file => { const chat = this.library.chat(file.chat); return chat && !(chat.lock && !this.library.keys.get(chat.id)); });
   const placed = await Files.placed(all, file => { const chat = this.library.chat(file.chat); return chat ? this.library.cwdOf(chat) : ''; });
   if (mine !== this.asked || !this.opened) return;
   const seen = new Set();
   // The latest first, and of one file told of twice the latest word.
   this.set(placed.sort((a, b) => b.at - a.at).filter(file => { const key = ArtifactsCore.keyOf(file.path); return !seen.has(key) && seen.add(key); }));
  };
  const last = await bridge.list(chats, part => { if (mine === this.asked) take(part); }).catch(() => null);
  await take(last || {});
  if (mine === this.asked) { this.root.classList.remove('is-reading'); this.ready = true; if (this.opened) this.render(); }
 }

 set(files) {
  const same = files.length === this.files.length && files.every((file, k) => file.path === this.files[k].path && file.stamp === this.files[k].stamp && file.chat === this.files[k].chat);
  this.files = files;
  if (!same) this.render({ flip: true, rise: true });
 }

 found() {
  const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = file => { if (!words.length) return true; const text = `${file.name} ${this.library.chat(file.chat)?.title || ''}`.toLowerCase(); return words.every(word => text.includes(word)); };
  return this.files.filter(hits);
 }

 pick(kind) {
  if (kind === this.kind) return;
  this.kind = kind;
  this.shown = PORTION;
  this.body.scrollTop = 0;
  this.render({ flip: true, rise: true });
 }

 search(text) {
  this.query = text.trim();
  this.clear.hidden = !text;
  this.shown = PORTION;
  this.render({ flip: true, rise: true });
 }

 more() {
  if (this.shown >= this.count) return;
  this.shown += PORTION;
  this.render();
 }

 dayOf(at) {
  if (!at) return t('art.earlier');
  const now = new Date(), day = new Date(at), midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (at >= midnight) return t('cal.today');
  if (at >= midnight - DAY) return t('cal.yesterday');
  const locale = I18n.lang === 'en' ? 'en-GB' : I18n.lang;
  if (at >= midnight - 6 * DAY) return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(day);
  const words = new Intl.DateTimeFormat(locale, { month: 'long', ...(day.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }).format(day);
  return words[0].toUpperCase() + words.slice(1);
 }

 card(file) {
  const card = file.card ||= el('article', 'art');
  card.__file = file;
  if (card.dataset.stamp === `${file.stamp}|${file.name}|${file.gone}`) { card.querySelector('.art-from').textContent = this.from(file); return card; }
  card.dataset.stamp = `${file.stamp}|${file.name}|${file.gone}`;
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', `${file.name}, ${this.from(file)}`);
  card.classList.toggle('is-gone', file.gone);
  const look = el('div', 'art-look'), frame = el('div', 'art-frame'), acts = el('div', 'art-acts'), foot = el('div', 'art-foot'), sign = el('span', 'art-sign'), text = el('div', 'art-text'), name = el('div', 'art-name');
  look.append(frame, acts);
  for (const [act, label] of [['app', 'viewer.openApp'], ['folder', 'art.folder'], ['chat', 'art.chat']]) if (act === 'chat' || !file.gone) { const one = button('art-act', SIGNS[act], t(label)); one.dataset.act = act; acts.append(one); }
  sign.innerHTML = FileKinds.icon(FileKinds.describe(file.name));
  const dot = file.name.lastIndexOf('.');
  name.append(el('span', 'art-base', dot > 0 ? file.name.slice(0, dot) : file.name));
  if (dot > 0) name.append(el('span', 'art-ext', file.name.slice(dot)));
  text.append(name, el('div', 'art-from', this.from(file)));
  foot.append(sign, text);
  card.replaceChildren(look, foot);
  ArtifactLook.watch(frame, file);
  return card;
 }

 from(file) { return file.gone ? t('art.gone') : this.library.chat(file.chat)?.title || t('chat.new'); }

 render({ flip = false, rise = false } = {}) {
  const found = this.found(), count = kind => found.filter(file => file.kind === kind).length, still = reducedMotion();
  const all = found.filter(file => file.kind !== 'code');
  for (const [kind, tile] of this.tiles) {
   const number = kind === 'all' ? all.length : count(kind);
   // The code's number would only be the largest of all; it is there, unread.
   tile.querySelector('.arts-tile-count').textContent = kind === 'code' || (!this.ready && !this.files.length) ? '' : String(number);
   tile.classList.toggle('is-on', kind === this.kind);
   tile.classList.toggle('is-none', !number && (this.ready || !!this.files.length));
   tile.setAttribute('aria-selected', String(kind === this.kind));
   tile.tabIndex = kind === this.kind ? 0 : -1;
  }
  const mine = this.kind === 'all' ? all : found.filter(file => file.kind === this.kind);
  this.count = mine.length;
  // The cards stay the same nodes, so what stands on the page glides to its new place.
  const was = new Map(flip && !still ? [...this.body.querySelectorAll('.art')].map(card => [card, card.getBoundingClientRect()]) : []), old = new Map([...this.body.querySelectorAll('.art')].map(card => [ArtifactsCore.keyOf(card.__file.path), card]));
  const parts = [];
  let day = null, grid = null;
  for (const file of mine.slice(0, this.shown)) {
   file.card ||= old.get(ArtifactsCore.keyOf(file.path));
   const said = this.dayOf(file.at);
   if (said !== day) { day = said; grid = el('div', 'arts-grid'); parts.push(el('h2', 'arts-day', said), grid); }
   grid.append(this.card(file));
  }
  if (!mine.length && this.ready) parts.push(el('p', 'arts-none', t(this.query ? 'art.none.find' : this.kind === 'all' ? 'art.none' : 'art.none.kind')));
  this.body.replaceChildren(...parts, this.end);
  if (still) return;
  let k = 0;
  const box = this.body.getBoundingClientRect();
  for (const card of this.body.querySelectorAll('.art')) {
   const now = card.getBoundingClientRect(), before = was.get(card);
   if (now.top > box.bottom + 80) break;
   if (before && (Math.abs(before.x - now.x) > 1 || Math.abs(before.y - now.y) > 1)) card.animate([{ transform: `translate(${before.x - now.x}px, ${before.y - now.y}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(0.24, 1.04, 0.32, 1)' });
   else if (rise && !before) card.animate([{ opacity: 0, transform: 'translateY(22px) scale(0.968)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: Math.min(420, 38 * k++), easing: EASE, fill: 'backwards' });
  }
 }

 async press(event) {
  const card = event.target.closest('.art'), file = card?.__file;
  if (!file) return;
  const act = event.target.closest('.art-act')?.dataset.act;
  if (act === 'chat') { this.onChat(file); return; }
  const done = await (act ? Files[act](file) : Files.open(file, this.found().filter(one => this.kind === 'all' ? one.kind !== 'code' : one.kind === this.kind), card)).catch(() => 'missing');
  if (done === 'missing') Files.no(card);
 }

 key(event) {
  if (!this.opened || event.defaultPrevented || document.querySelector('dialog[open], .spotlight:popover-open, .row-menu:popover-open')) return;
  const typing = event.target.closest?.('input, textarea, [contenteditable="true"]');
  if (event.key === 'Escape' && (!typing || typing === this.input)) {
   event.preventDefault();
   if (this.input.value) { this.input.value = ''; this.search(''); } else this.close();
   return;
  }
  // What is typed goes into the search.
  if (typing || event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1 || !/\S/.test(event.key)) return;
  this.input.focus();
 }
}

window.ArtifactFiles = Files;
window.ArtifactsPage = ArtifactsPage;
})();
