(() => {
'use strict';

const GLIDE_SPRING = [520, 40];
const FADE_SPRING = [320, 32];
const FLIP = { duration: 440, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const ENTER = { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const REMOVE = { duration: 320, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' };
const GHOST = { enter: 420, leave: 220, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' };
const COLLAPSE_TIME = 480;
// How long the ghost of a chat whose work is over waits for word of its answer.
const ANSWER_WAIT = 1500;
// The chats without a folder and the routines' chats show this many at first; a row under them shows the rest. The
// rows the rest are shown with come out one after another.
const SHOWN = 5;
const MORE = { step: 32, duration: 380, leave: 220, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
// A fork stands a step in under the chat it came from, a fork of a fork another step, and no deeper ones further in:
// they stand under theirs at the last step, and the mark at the start of a fork names its chat.
const FORK_STEPS = 2;
// A fork just made comes out from under its chat.
const FORK_IN = { duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const CHEVRON = '<svg class="glyph glyph-more" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>';
const CONFIRM_TIME = 3000;
const CLOCK = 30000;
const MINUTE = 60000, HOUR = 60 * MINUTE, DAY = 24 * HOUR, WEEK = 7 * DAY;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const key = path => Library.pathKey(path);
// Whether a chat of a list can go to a folder at all: only a Ghost chat has one, and a routine's or a locked one stays.
function folderBound(list, id) {
 const record = list.library.chat?.(id);
 return !!(list.onMoveFolder && record && record.kind !== 'chat' && !record.routine && !list.library.isLocked(id));
}
// Where a new chat without a folder waits: among the chats.
const HOME = Symbol('home');
// A title blurs away before its stand-in takes its place.
const VEIL_TIME = 420;
// A new title writes itself in letter by letter, the whole of it within `spread`, like the words typed in the composer.
const WRITE = { duration: 360, step: 18, spread: 420 };
const TITLE_MAX = 60;

// Each letter of a new title rises out of a blur a moment after the one before; then the title is plain text again.
function write(el, text) {
 const letters = [...text], step = Math.min(WRITE.step, WRITE.spread / Math.max(1, letters.length));
 el.replaceChildren(...letters.map((letter, k) => {
  const span = element('span', 'chat-letter', letter);
  span.style.animationDelay = `${Math.round(k * step)}ms`;
  return span;
 }));
 clearTimeout(el.__write);
 el.__write = setTimeout(() => { if (el.textContent === text) el.textContent = text; }, WRITE.duration + WRITE.spread + 60);
}

// A locked chat's title is sealed; in its place stands a blurred line of made-up words, different for every chat.
function veiled(id) {
 let seed = [...id].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 7);
 const next = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
 const word = () => Array.from({ length: 3 + Math.floor(next() * 6) }, () => 'aceimnorsuvwxz'[Math.floor(next() * 14)]).join('');
 return Array.from({ length: 2 + Math.floor(next() * 3) }, word).join(' ');
}

function element(tag, className, text) {
 const el = document.createElement(tag);
 el.className = className;
 if (text !== undefined) el.textContent = text;
 return el;
}

function action(className, name, icon) {
 const button = element('button', className);
 button.type = 'button';
 button.dataset.action = name;
 button.innerHTML = icon;
 return button;
}

// Three dots, one over another: the rest of what can be done with a chat.
const DOTS = '<svg class="glyph glyph-dots" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/></svg>';

// The most chats that stand pinned at the top of the list at once (including forks).
const PIN_LIMIT = 5;
// In Chat mode, the left sidebar shows at most this many chats total (pinned + newest unpinned);
// once total chats exceed this cap, an "All chats" button opens the full archive folder dialog.
const CHAT_SIDEBAR_LIMIT = 15;
const CHEVRON_RIGHT = '<svg class="glyph glyph-all-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6.5 15 12l-5.5 5.5"/></svg>';
const SEARCH_ICON = '<svg class="glyph glyph-search" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>';

function archiveBucket(time, now = Date.now()) {
 const d = new Date(now);
 const startToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
 const startYesterday = startToday - DAY;
 const startWeek = startToday - 6 * DAY;
 const startMonth = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
 if (time >= startToday) return 'today';
 if (time >= startYesterday) return 'yesterday';
 if (time >= startWeek) return 'week';
 if (time >= startMonth) return 'month';
 return 'earlier';
}

function label(el, text) {
 el.setAttribute('aria-label', text);
 el.title = text;
}

// When a routine runs next, as short as the time beside a chat: «15:00» within a day, «Fri» within the week, a date
// after that; nothing for one that is paused or has run its only time.
function nextRun(chat) {
 const item = (window.Routines?.of(chat.id) || []).filter(one => Routines.live(one)).sort((a, b) => a.next - b.next)[0];
 if (!item) return '';
 const d = item.next - Date.now();
 if (d < DAY) return new Intl.DateTimeFormat(I18n.lang, { hour: 'numeric', minute: '2-digit' }).format(new Date(item.next));
 if (d < WEEK) return new Intl.DateTimeFormat(I18n.lang, { weekday: 'short' }).format(new Date(item.next));
 return new Date(item.next).toLocaleDateString(I18n.lang, { month: 'short', day: 'numeric' });
}

// A chat's routines as its row shows them: none, on, or all of them paused or done.
function routineState(chat) {
 const items = window.Routines?.of(chat.id) || [];
 if (!items.length) return '';
 return items.some(item => Routines.live(item)) ? 'on' : 'off';
}

const FOLD = 'openghost.routines.collapsed', NEW_ROUTINE = 10000;
// Shut until the person opens it: empty, it would only explain itself at the head of the chats.
const folded = () => { try { return localStorage.getItem(FOLD) !== '0'; } catch { return true; } };

function ago(time, now = Date.now()) {
 const d = Math.max(0, now - time);
 if (d < MINUTE) return I18n.t('time.now');
 if (d < HOUR) return I18n.t('time.minutes', { n: Math.floor(d / MINUTE) });
 if (d < DAY) return I18n.t('time.hours', { n: Math.floor(d / HOUR) });
 if (d < WEEK) return I18n.t('time.days', { n: Math.floor(d / DAY) });
 if (d < 5 * WEEK) return `${Math.floor(d / WEEK)}w`;
 return new Date(time).toLocaleDateString(I18n.lang, { month: 'short', day: 'numeric' });
}

function spring(s, goal, [k, c], dt) {
 const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps;
 for (let i = 0; i < steps; i++) { s[1] += ((goal - s[0]) * k - s[1] * c) * h; s[0] += s[1] * h; }
 if (Math.abs(goal - s[0]) < 0.01 && Math.abs(s[1]) < 0.05) { s[0] = goal; s[1] = 0; return false; }
 return true;
}

// The nodes that are no longer wanted go before anything moves. A row moved in front of a row that is removed in the
// same pass (a new chat's stand-in, say) came out with its buttons' hover style stale: they stayed dimmed under the
// pointer until the list drew that row again.
function place(parent, children) {
 for (const node of [...parent.children]) if (!children.includes(node)) node.remove();
 children.forEach((child, k) => {
  const at = parent.children[k] || null;
  if (at === child) return;
  if (child.isConnected && parent.isConnected && parent.moveBefore) parent.moveBefore(child, at);
  else parent.insertBefore(child, at);
 });
}

class ChatList {
 constructor({ root, library, chat, onNewFolder, onNewChat, onLock, onNewRoutine = null, onSkills = null, onMcp = null, onCalendar = null, onArtifacts = null, onFork = null, onSplit = null, onMoveWorkspace = null, onMoveFolder = null }) {
  this.root = root;
  this.list = root.querySelector('.chats-list');
  this.library = library;
  this.chat = chat;
  this.onNewFolder = onNewFolder;
  this.onNewChat = onNewChat;
  this.onLock = onLock;
  // The routines' group (routines.js): the chats made for a routine of their own, and its plus sets a new one up.
  this.onNewRoutine = onNewRoutine;
  this.routinesFolded = folded();
  // The Skills row above them: a head like a group's that opens the search for skills (spotlight.js).
  this.onSkills = onSkills;
  // The MCP Extensions row right under Skills (Ghost mode only): opens Settings → MCP Extensions.
  this.onMcp = onMcp;
  // The Calendar row under it opens the calendar's page in the chat's place (calendar.js); while it is open no chat's
  // row is the active one.
  this.onCalendar = onCalendar;
  this.onArtifacts = onArtifacts;
  this.calendarOpen = false;
  // Fork a whole chat (chat.js), from the dots' menu; how far in each chat's row stands, as `tree` put it.
  this.onFork = onFork;
  this.onSplit = onSplit;
  this.onMoveWorkspace = onMoveWorkspace;
  this.onMoveFolder = onMoveFolder;
  this.depths = new Map();
  // The groups whose chats all show (see `trim`), and the one whose rest is coming out now.
  this.opened = new Set();
  this.revealing = null;
  // The dots' menu of a row: what the row's own hidden buttons say and allow, as lines.
  this.menu = new RowMenu({
   scroller: root.querySelector('.chats-scroll') || root,
   items: id => this.menuItems(id),
   act: (name, id, row, from, value) => {
    if (name === 'rename') this.rename(id);
    else if (name === 'split') this.onSplit?.(id);
    else if (name === 'fork') this.onFork?.(id);
    else if (name === 'move-workspace') this.onMoveWorkspace?.(id);
    else if (name === 'to-folder') this.moveTo(id, value);
    else if (name === 'to-new-folder') this.library.pick().then(folder => { if (folder) this.moveTo(id, folder); });
    else if (name === 'lock') this.onLock?.(id, row, from);
    else if (name === 'permissions') return this.library.resetPermissions(id);
    else if (name === 'reset-helpers') {
     this.library.update?.(id, { helperDefault: null });
     const open = this.chat?.conversations?.get?.(id);
     if (open) open.helperDefault = null;
    }
    else if (name === 'delete') this.remove(id);
   },
  });
  this.query = '';
  this.workspace = 'ghost';
  this.rows = new Map();
  this.groups = new Map();
  this.glide = element('div', 'chats-glide');
  this.glide.setAttribute('aria-hidden', 'true');
  this.hovered = null;
  this.g = { y: [0, 0], h: [0, 0], o: [0, 0] };
  this.until = 0;
  this.raf = 0;
  this.last = 0;
  this.tick = this.tick.bind(this);
  this.pinnedHead = this.heading(I18n.t('chats.pinned'));
  this.chatsHead = this.heading(I18n.t('chats.home'));
  this.foldersHead = this.heading(I18n.t('chats.folders'), { action: 'new-folder', label: I18n.t('folder.new'), icon: Glyphs.folderAdd });
  this.hint = element('div', 'chats-empty is-hint');
  this.draft = this.row({ id: '' });
  this.draft.row.classList.add('is-draft', 'is-active');
  this.draft.row.setAttribute('aria-current', 'page');
  this.draft.title.textContent = I18n.t('chat.new');
  this.list.addEventListener('click', event => this.onClick(event));
  this.list.addEventListener('contextmenu', event => this.onContextMenu(event));
  this.list.addEventListener('keydown', event => this.onKey(event));
  this.list.addEventListener('pointerover', event => this.hover(event.target.closest('.chat-row, .chats-folder-head, .chats-more, .chats-all-trigger')));
  this.list.addEventListener('pointerleave', () => this.hover(null));
  // A row can be carried into another folder, or over the chat to open beside it (chat-drag.js).
  this.drag = window.ChatDrag ? new ChatDrag(this) : null;
  this.plainSidebarIds = new Set();
  this.archive = null;
  setInterval(() => this.clock(), CLOCK);
  this.render();
 }

 async menuItems(id) {
  const item = this.rows.get(id);
  if (!item) return null;
  const plain = this.workspace === 'chat' || this.library.chat?.(id)?.kind === 'chat';
  let reset = false;
  if (!plain && (this.chat.modeOf?.({ record: this.library.chat(id) }) || this.chat.settings?.mode) === 'ask' && this.library.resetPermissions && this.library.permissions && !this.library.isLocked(id)) {
   try { reset = (await this.library.permissions(id)).length > 0; } catch {}
  }
  // The mode, lock or row can change while the permission file is read.
  if (this.rows.get(id) !== item) return null;
  reset = !plain && reset && (this.chat.modeOf?.({ record: this.library.chat(id) }) || this.chat.settings?.mode) === 'ask' && !this.library.isLocked(id);
  const resetHelpers = !plain && !this.library.isLocked(id) && !!this.library.chat?.(id)?.helperDefault;
  const record = this.library.chat?.(id);
  const canMove = !!(this.onMoveWorkspace && record && !record.routine && !this.library.isLocked(id));
  const canMoveFolder = !plain && folderBound(this, id);
  const moveBusy = (canMove || canMoveFolder) && !!this.chat.isChatActive?.(id);
  const wait = moveBusy ? I18n.t('chat.moveBusy') : '';
  return [
   { name: 'rename', label: I18n.t('chat.rename'), icon: Glyphs.pencil, disabled: item.rename.disabled },
   ...(this.onSplit && this.chat.activeId !== id && !this.chat.workspace?.viewOfId(id) ? [{ name: 'split', label: I18n.t('split.open'), icon: Glyphs.split, disabled: this.chat.workspace && !this.chat.workspace.canFit() }] : []),
   ...(this.onFork ? [{ name: 'fork', label: I18n.t('chat.fork'), icon: Glyphs.fork, disabled: this.library.isLocked(id) }] : []),
   ...(canMove ? [{ name: 'move-workspace', label: I18n.t(plain ? 'chat.moveToGhost' : 'chat.moveToChat'), icon: plain ? Glyphs.ghost : Glyphs.bubble, disabled: moveBusy, title: wait }] : []),
   ...(canMoveFolder ? [{ name: 'move-folder', label: I18n.t('chat.moveToFolder'), icon: Glyphs.folder, disabled: moveBusy, title: wait, lines: () => this.folderLines(id) }] : []),
   { name: 'lock', label: item.lock.getAttribute('aria-label') || I18n.t('chat.lock'), icon: Glyphs.padlock, disabled: item.lock.disabled },
   ...(reset ? [{ name: 'permissions', label: I18n.t('approve.reset'), icon: Glyphs.shield }] : []),
   ...(resetHelpers ? [{ name: 'reset-helpers', label: I18n.t('helpers.resetChoice'), icon: Glyphs.ghost }] : []),
   { name: 'delete', label: I18n.t('chat.delete'), icon: Glyphs.trash },
  ];
 }

 // Where a chat can go from where it is: the chats without a folder, the folders in the order of the list, a new one.
 folderLines(id) {
  const lib = this.library, chat = lib.chat(id);
  if (!chat) return [];
  const folders = lib.folders.filter(folder => !lib.within(chat, folder.path)).sort((a, b) => lib.activity(b) - lib.activity(a));
  return [
   ...(lib.isHome(chat) ? [] : [{ name: 'to-folder', label: I18n.t('chats.home'), icon: Glyphs.bubble, value: null }]),
   ...folders.map(({ path, name }) => ({ name: 'to-folder', label: name, title: path, icon: Glyphs.folder, value: { path, name } })),
   { name: 'to-new-folder', label: I18n.t('folder.new'), icon: Glyphs.folderAdd },
  ];
 }

 setQuery(query) {
  this.query = query;
  this.render();
 }

 setWorkspace(mode) {
  const next = mode === 'chat' ? 'chat' : 'ghost';
  if (next === this.workspace) return;
  this.workspace = next;
  if (next !== 'chat') this.archive?.close();
  this.hover(null);
  this.switchingWorkspace = true;
  this.render();
  this.switchingWorkspace = false;
 }

 entryChats(entry) {
  const pair = this.pairItems?.get(entry.id);
  return pair?.rows || pair?.chats || [entry];
 }

 countEntries(entries) {
  let n = 0;
  for (const entry of entries) n += this.entryChats(entry).length;
  return n;
 }

 takeChats(entries, limit) {
  if (limit <= 0) return [];
  const out = [];
  let used = 0;
  for (const entry of entries) {
   const size = this.entryChats(entry).length;
   if (used + size > limit && used > 0) break;
   if (used >= limit) break;
   out.push(entry);
   used += size;
  }
  return out;
 }

 allChatsTrigger(total) {
  if (!this.allTriggerEl) {
   const btn = this.allTriggerEl = element('button', 'chats-all-trigger');
   btn.type = 'button';
   btn.dataset.action = 'open-all-chats';
   btn.setAttribute('aria-haspopup', 'dialog');
   btn.innerHTML = `<span class="chats-all-trigger-main"><span class="chats-all-trigger-label"></span><span class="chats-all-count"></span></span><span class="chats-all-trigger-chev" aria-hidden="true">${CHEVRON_RIGHT}</span>`;
  }
  this.allTriggerEl.querySelector('.chats-all-trigger-label').textContent = I18n.t('chats.all');
  this.allTriggerEl.querySelector('.chats-all-count').textContent = String(total);
  label(this.allTriggerEl, `${I18n.t('chats.all')} (${total})`);
  return this.allTriggerEl;
 }

 openArchive(tab = 'all') {
  if (!this.archive) this.archive = new ChatArchiveModal(this);
  this.archive.open(tab);
 }

 heading(text, button) {
  const head = element('div', 'chats-heading');
  head.append(element('span', 'chats-heading-text', text));
  if (button) {
   const el = action('chats-heading-action', button.action, button.icon);
   label(el, button.label);
   head.append(el);
  }
  return head;
 }

 // A folder of the list, or with `home` the chats without a folder: a speech bubble instead of the folder, and nothing to
 // delete; or with `routines` the routines' own chats: the routine's clock, and its plus sets a routine up.
 group(folder, collapsed, home = false, routines = false) {
  const section = element('section', `chats-folder${home ? ' is-home' : ''}${routines ? ' is-routines' : ''}${collapsed ? ' is-collapsed' : ''}`);
  const head = element('div', 'chats-folder-head');
  head.setAttribute('role', 'button');
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', String(!collapsed));
  const icon = element('span', 'chats-folder-icon');
  icon.innerHTML = routines ? Glyphs.routine : home ? Glyphs.bubble : Glyphs.folder;
  const name = element('span', 'chats-folder-name', folder.name);
  const add = action('chats-folder-action', routines ? 'new-routine' : 'new-chat', Glyphs.plus);
  const remove = home ? null : action('chats-folder-action is-delete', 'delete-folder', Glyphs.trash);
  head.append(icon, name, add, ...(remove ? [remove] : []));
  const body = element('div', 'chats-folder-body');
  const inner = element('div', 'chats-folder-inner');
  body.inert = collapsed;
  body.append(inner);
  section.append(head, body);
  const group = { section, head, name, add, remove, body, inner, empty: null, path: folder.path, home, confirm: false, timer: 0 };
  section.__group = group;
  return group;
 }

 row(chat) {
  const row = element('div', 'chat-row');
  row.setAttribute('role', 'button');
  row.tabIndex = 0;
  row.dataset.id = chat.id;
  const mark = element('span', 'chat-mark');
  const guard = element('span', 'chat-guard');
  guard.innerHTML = Glyphs.padlock;
  const bolt = element('span', 'chat-bolt');
  bolt.innerHTML = Glyphs.bolt;
  // A chat with routines wears the routine's clock in the dot's place.
  const clock = element('span', 'chat-routine');
  clock.innerHTML = Glyphs.routine;
  // A fork wears a branch.
  const branch = element('span', 'chat-fork');
  branch.innerHTML = Glyphs.fork;
  mark.append(element('span', 'chat-dot'), bolt, guard, clock, branch);
  // Two lines: the title, and under it the time and the start of the chat's last message; at the end its latest
  // picture, small, which gives way to the buttons under the pointer (chat-preview.js works them out).
  const body = element('span', 'chat-body');
  const title = element('span', 'chat-title');
  const line = element('span', 'chat-line');
  const said = element('span', 'chat-said');
  const photo = element('img', 'chat-photo');
  photo.alt = '';
  photo.hidden = true;
  photo.draggable = false;
  photo.decoding = 'async';
  const meta = element('span', 'chat-meta');
  const time = element('span', 'chat-time');
  const actions = element('span', 'chat-actions');
  const rename = action('chat-action is-rename', 'rename', Glyphs.pencil);
  const split = action('chat-action is-split-action', 'split', Glyphs.split);
  const lock = action('chat-action is-lock', 'lock', Glyphs.padlock), pin = action('chat-action', 'pin', Glyphs.pin), remove = action('chat-action is-delete', 'delete', Glyphs.trash);
  // The row shows the split button, the pin and the dots. Renaming, the password and deleting are lines of the dots' menu; their buttons
  // are kept off the page and only hold what the menu says of them (the padlock's words, what is not to be had now).
  const more = action('chat-action is-more', 'more', DOTS);
  label(rename, I18n.t('chat.rename'));
  label(split, I18n.t('split.open'));
  label(remove, I18n.t('chat.delete'));
  label(more, I18n.t('chat.more'));
  more.setAttribute('aria-haspopup', 'menu');
  split.hidden = true;
  actions.append(split, pin, more);
  line.append(time, said);
  body.append(title, line);
  meta.append(photo, actions);
  row.append(element('span', 'chat-stroke'), mark, body, meta);
  return { row, mark, title, time, said, photo, shown: null, rename, split, lock, pin, remove, ghost: null, pinned: null, guarded: null, locked: null, veil: 0, confirm: false, timer: 0, editing: null };
 }

 paint(item, chat) {
  const active = chat.id === this.chat.activeId, routine = routineState(chat);
  const splitShown = !!this.chat.workspace?.viewOfId(chat.id);
  const canSplit = !!this.onSplit && !active && !splitShown;
  item.split.hidden = !canSplit;
  item.split.disabled = !!(this.chat.workspace && !this.chat.workspace.canFit());
  item.row.classList.toggle('is-split-active', splitShown && !active);
  this.guard(item, chat);
  item.time.textContent = this.timeOf(chat);
  this.preview(item, chat);
  item.row.classList.toggle('is-active', active && !this.calendarOpen && !this.artifactsOpen);
  item.row.classList.toggle('is-quick', !!chat.quick);
  item.row.classList.toggle('is-routine', !!routine);
  item.row.classList.toggle('is-routine-off', routine === 'off');
  // A fork whose chat is still there wears the branch; under that chat it stands a step or two in.
  const depth = this.depths.get(chat.id) || 0;
  item.row.classList.toggle('is-forked', !!chat.fork && !!this.library.chat(chat.fork));
  item.row.classList.toggle('is-fork-1', depth === 1);
  item.row.classList.toggle('is-fork-2', depth >= 2);
  const unread = !active && this.chat.isUnread(chat.id);
  item.row.classList.toggle('is-unread', unread);
  if (active) item.row.setAttribute('aria-current', 'page');
  else item.row.removeAttribute('aria-current');
  if (item.pinned !== chat.pinned) {
   item.pinned = chat.pinned;
   item.pin.classList.toggle('is-on', chat.pinned);
   label(item.pin, I18n.t(chat.pinned ? 'chat.unpin' : 'chat.pin'));
  }
  const busy = this.chat.isBusy(chat.id);
  this.busy(item, busy, unread, active || splitShown);
  // Locking waits for the reply to finish, the same as changing the model.
  item.lock.disabled = busy;
 }

 // The start of the chat's last message, the user's marked as theirs, and its latest picture. A protected chat shows
 // neither.
 preview(item, chat) {
  const seen = chat.lock ? null : chat.preview, words = seen?.text ? `${seen.mine ? `${I18n.t('chat.you')} ` : ''}${seen.text}` : '';
  if (item.said.textContent !== words) item.said.textContent = words;
  const src = seen?.photo || '';
  if (item.shown === src) return;
  item.shown = src;
  item.row.classList.toggle('has-photo', !!src);
  item.photo.hidden = !src;
  if (src) item.photo.src = src;
  else item.photo.removeAttribute('src');
 }

 // A protected chat wears a small padlock instead of the dot, shut while the chat is locked; its title then hides behind a blur.
 guard(item, chat) {
  const guarded = !!chat.lock, locked = guarded && this.chat.isLocked(chat.id), first = item.guarded === null;
  const text = locked ? veiled(chat.id) : this.library.titleOf(chat) || '';
  item.row.classList.toggle('is-protected', guarded);
  item.row.classList.toggle('is-locked', locked);
  item.row.title = locked ? I18n.t('chat.locked') : text;
  if (locked) item.row.setAttribute('aria-label', I18n.t('chat.locked'));
  else item.row.removeAttribute('aria-label');
  if (item.guarded !== guarded || item.locked !== locked) {
   item.lock.classList.toggle('is-on', guarded);
   label(item.lock, I18n.t(!guarded ? 'chat.lock' : locked ? 'chat.unlock' : 'chat.protected'));
   // A sealed title can't be renamed until the chat is open.
   item.rename.disabled = locked;
  }
  const closing = locked && item.locked === false && !first && !reducedMotion();
  // The same open chat getting a new title, from the user or from the model that names it, writes it in.
  const retitled = !first && !locked && item.locked === false && !!item.title.textContent && !reducedMotion();
  item.guarded = guarded;
  item.locked = locked;
  // A stand-in already on its way is left to arrive; one that is no longer wanted finds the chat open and stays away.
  if ((locked && item.veil) || item.title.textContent === text) return;
  clearTimeout(item.veil);
  item.veil = 0;
  // Opening, the real title takes the stand-in's place while still blurred and comes into focus; closing, it blurs away first.
  if (closing) item.veil = setTimeout(() => { item.veil = 0; if (item.locked) item.title.textContent = veiled(chat.id); }, VEIL_TIME);
  else if (retitled) write(item.title, text);
  else item.title.textContent = text;
 }

 // Renaming happens in the row: the title turns into a field with its words selected, the time and the buttons step aside,
 // and Enter or clicking away keeps the new name while Esc keeps the old one.
 rename(id) {
  const item = this.rows.get(id), chat = this.library.chat(id);
  if (!item || !chat || item.editing || this.library.isLocked(id)) return;
  const input = element('input', 'chat-rename');
  input.type = 'text';
  input.value = this.library.titleOf(chat) || '';
  input.maxLength = TITLE_MAX;
  input.spellcheck = false;
  input.setAttribute('aria-label', I18n.t('chat.rename'));
  item.editing = input;
  item.title.after(input);
  item.row.classList.add('is-renaming');
  input.focus({ preventScroll: true });
  input.select();
  // A press anywhere else keeps the name. Focus leaving counts only inside the window: stepping over to another app
  // to copy a name leaves the field waiting.
  const outside = event => { if (event.target !== input) finish(true); };
  const finish = keep => {
   if (item.editing !== input) return;
   item.editing = null;
   document.removeEventListener('pointerdown', outside, true);
   const title = input.value.replace(/\s+/g, ' ').trim(), focused = document.activeElement === input;
   item.row.classList.remove('is-renaming');
   input.remove();
   if (focused) item.row.focus({ preventScroll: true });
   // Named by hand, the chat keeps its name: the model that names new chats leaves it alone, even with an answer on its way.
   if (keep && title && title !== (this.library.titleOf(chat) || '')) this.library.update(id, { title, named: true, renamed: true });
  };
  input.addEventListener('keydown', event => {
   event.stopPropagation();
   if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); finish(true); }
   else if (event.key === 'Escape') { event.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => { if (document.hasFocus()) finish(true); });
  document.addEventListener('pointerdown', outside, true);
 }

 // The ghost of a chat at work. Done, with the chat on screen (`seen`), it goes; otherwise it turns into the stroke that
 // says an answer waits (answer-sign.js). That there is one is known a moment after the work is over: until then the
 // ghost stays.
 busy(item, on, unread = false, seen = true) {
  item.row.classList.toggle('is-busy', on || !!item.ghost && !unread && !seen);
  if (on || unread || seen) { clearTimeout(item.waits); item.waits = 0; }
  if (on) { item.turned?.(); item.turned = null; }
  if (!on && item.ghost && !seen) {
   if (unread) {
    const ghost = item.ghost, row = item.row;
    item.ghost = null;
    row.classList.add('is-turning');
    item.turned = AnswerSign.turn(row, ghost, () => {
     // The stroke stands there at once, in the place of the one drawn.
     const stroke = row.querySelector('.chat-stroke');
     stroke.style.transition = 'none';
     row.classList.remove('is-turning');
     void stroke.offsetWidth;
     stroke.style.transition = '';
     item.turned = null;
    });
   } else item.waits ||= setTimeout(() => { item.waits = 0; this.busy(item, false); }, ANSWER_WAIT);
   return;
  }
  if (on && !item.ghost) {
   const ghost = item.ghost = document.createElement('ghost-thinking');
   item.mark.append(ghost);
   if (!reducedMotion()) ghost.animate([{ opacity: 0, transform: 'scale(0.3)' }, { opacity: 1, transform: 'none' }], { duration: GHOST.enter, easing: GHOST.easing });
  } else if (!on && item.ghost) {
   const ghost = item.ghost;
   item.ghost = null;
   if (reducedMotion()) { ghost.remove(); return; }
   ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.4)' }], { duration: GHOST.leave, easing: 'ease-in', fill: 'forwards' })
    .finished.then(() => ghost.remove(), () => ghost.remove());
  }
 }

 // A pair is one entry for ordering and trimming, with each parent's existing fork tree kept under it.
 // This is only workspace presentation: fork creation, saved parent links and folders stay unchanged.
 pairChats(pairs, match, fits = () => true) {
  this.pairItems = new Map();
  const members = new Set(), valid = pairs.map(pair => ({ pair, chats: [this.library.chat(pair.left), this.library.chat(pair.right)] })).filter(entry => entry.chats.every(chat => !!chat && fits(chat)));
  const roots = new Set(valid.flatMap(entry => entry.chats.map(chat => chat.id))), children = new Map();
  for (const chat of this.library.chats) {
   if (fits(chat) && chat.fork && chat.fork !== chat.id && !roots.has(chat.id)) children.set(chat.fork, [...(children.get(chat.fork) || []), chat]);
  }
  const branch = root => {
   const rows = [], visited = new Set(), pending = [root];
   while (pending.length) {
    const chat = pending.pop();
    if (visited.has(chat.id)) continue;
    visited.add(chat.id); rows.push(chat);
    pending.push(...(children.get(chat.id) || []));
   }
   return this.tree(rows);
  };
  for (const { pair, chats } of valid) {
   // A chat in another pair starts its own group, never a duplicate nested inside this one.
   const rows = chats.flatMap(branch), anchor = chats.find(chat => chat.pinned) || chats[0];
   this.pairItems.set(anchor.id, { pair, chats, rows });
   for (const chat of rows) members.add(chat.id);
  }
  return this.library.chats.flatMap(chat => {
   const entry = this.pairItems.get(chat.id);
   if (entry) return entry.rows.some(match) ? [{ ...chat, pinned: entry.rows.some(one => one.pinned), updated: Math.max(...entry.rows.map(one => Number(one.updated) || 0)) }] : [];
   return !members.has(chat.id) && match(chat) ? [chat] : [];
  });
 }

 pairItem({ pair, chats, rows = chats }, anchor, seen) {
  this.pairGroups ||= new Map();
  let group = this.pairGroups.get(pair.left);
  if (!group) {
   group = element('section', 'chat-pair');
   group.setAttribute('role', 'group');
   const head = element('div', 'chat-pair-head');
   const name = element('span', 'chat-pair-label');
   name.innerHTML = `${Glyphs.split}<span></span>`;
   const close = document.createElement('close-button');
   close.className = 'chat-pair-close';
   close.addEventListener('dismiss', () => this.chat.workspace?.unpair(pair.left));
   head.append(name, close); group.append(head);
   this.pairGroups.set(pair.left, group);
  }
  group.dataset.id = anchor.id;
  group.setAttribute('aria-label', I18n.t('split.label'));
  group.querySelector('.chat-pair-label span').textContent = I18n.t('split.label');
  group.querySelector('.chat-pair-close').setAttribute('label', I18n.t('split.close'));
  group.classList.toggle('is-active', this.chat.workspace?.opened && this.chat.workspace.chat.activeId === pair.left && this.chat.workspace.pane?.chat.activeId === pair.right);
  if (!group.isConnected) this.list.append(group);
  place(group, [group.firstElementChild, ...rows.map(chat => this.rowItem(chat, seen))]);
  return group;
 }

 isShown(chat) {
  const pair = this.pairItems?.get(chat.id), chats = pair?.rows || pair?.chats || [chat];
  return chats.some(one => one.id === this.chat.activeId || one.id === this.arrived || this.chat.workspace?.viewOfId?.(one.id));
 }

 item(chat, seen) {
  const pair = this.pairItems?.get(chat.id);
  return pair ? this.pairItem(pair, chat, seen) : this.rowItem(chat, seen);
 }

 rowItem(chat, seen) {
  let item = this.rows.get(chat.id);
  if (!item) {
   item = this.row(chat);
   item.fresh = true;
   this.rows.set(chat.id, item);
  }
  seen.add(chat.id);
  this.paint(item, chat);
  return item.row;
 }

 render() {
  const lib = this.library, query = this.query.trim().toLowerCase(), seen = new Set();
  if (this.chat?.workspaceMode && (this.chat.workspaceMode === 'chat') !== (this.workspace === 'chat')) {
   this.workspace = this.chat.workspaceMode === 'chat' ? 'chat' : 'ghost';
  }
  const plain = this.workspace === 'chat', fits = chat => !!chat && (plain ? chat.kind === 'chat' : chat.kind !== 'chat');
  this.depths = new Map();
  // A locked chat's title is sealed, so a search never finds it.
  const match = chat => fits(chat) && (!query || (this.library.titleOf(chat) || '').toLowerCase().includes(query));
  const recent = (a, b) => b.updated - a.updated;
  const allPairs = this.chat.workspace?.loaded ? this.chat.workspace.pairs.prune(id => lib.chat(id)) : [];
  const pairs = allPairs.filter(pair => fits(lib.chat(pair.left)) && fits(lib.chat(pair.right)));
  const live = this.pairChats(pairs, match, fits);
  const pinned = this.tree(live.filter(chat => chat.pinned));
  const primed = this.rows.size > 0 && !this.switchingWorkspace, before = this.switchingWorkspace ? new Map() : this.measure();
  const order = [this.glide];
  this.pairGroups ||= new Map();
  for (const id of this.pairGroups.keys()) if (!pairs.some(pair => pair.left === id)) this.pairGroups.delete(id);
  if (plain) {
   const soon = chat => Math.min(...(window.Routines?.of(chat.id) || []).filter(item => Routines.live(item)).map(item => item.next), Infinity);
   const routines = this.onNewRoutine ? live.filter(chat => !chat.pinned && chat.routine).sort((a, b) => soon(a) - soon(b) || recent(a, b)) : [];
   const loose = this.tree(live.filter(chat => !chat.pinned && !routines.includes(chat)));
   const draft = !query && this.chat.isDraft;
   const pinnedShown = query ? pinned : this.takeChats(pinned, PIN_LIMIT);
   const pinnedTotal = this.countEntries(pinnedShown);
   const looseTotal = this.countEntries(loose);
   const totalPlain = this.countEntries(pinned) + looseTotal;
   const hasOverflow = !query && totalPlain > CHAT_SIDEBAR_LIMIT;
   const looseShown = hasOverflow ? this.takeChats(loose, Math.max(0, CHAT_SIDEBAR_LIMIT - pinnedTotal)) : loose;
   this.plainSidebarIds = new Set([...pinnedShown, ...looseShown].flatMap(entry => this.entryChats(entry).map(c => c.id)));
   if (this.onCalendar && !query) order.push(this.calendarRow());
   if (this.onArtifacts && !query) order.push(this.artifactsRow());
   if (this.onNewRoutine && (!query || routines.length)) order.push(this.routinesGroup(routines, !!query, seen));
   if (pinnedShown.length) order.push(this.pinnedHead, ...pinnedShown.map(chat => this.item(chat, seen)));
   if (hasOverflow) {
    order.push(this.allChatsTrigger(totalPlain));
   } else if ((pinnedShown.length || this.onNewRoutine || this.onCalendar) && (looseShown.length || draft)) {
    order.push(this.chatsHead);
   }
   if (draft) {
    if (!this.draft.row.isConnected || this.draft.row.parentElement !== this.list) this.draft.fresh = true;
    order.push(this.draft.row);
   }
   order.push(...looseShown.map(chat => this.item(chat, seen)));
   if (!pinnedShown.length && !looseShown.length && !draft && !routines.length) {
    this.hint.textContent = I18n.t(query ? 'chats.nothing' : 'chats.empty');
    order.push(this.hint);
   }
  } else {
   // A routine's own chats stand in the routines' group, the one that runs soonest first.
   const soon = chat => Math.min(...(window.Routines?.of(chat.id) || []).filter(item => Routines.live(item)).map(item => item.next), Infinity);
   const routines = this.onNewRoutine ? live.filter(chat => !chat.pinned && chat.routine).sort((a, b) => soon(a) - soon(b) || recent(a, b)) : [];
   const loose = this.tree(live.filter(chat => !chat.pinned && lib.isHome(chat) && !routines.includes(chat)));
   const folders = lib.folders
    .map(folder => ({ folder, chats: this.tree(live.filter(chat => !chat.pinned && lib.within(chat, folder.path))) }))
    .filter(entry => !query || entry.chats.length || entry.folder.name.toLowerCase().includes(query))
    .sort((a, b) => lib.activity(b.folder) - lib.activity(a.folder));
   // The stand-in row of a new chat stands where its first message will put it: in its folder, or among the chats.
   const draft = !query && this.chat.isDraft ? this.chat.folder || HOME : null;
   if (this.onSkills && !query) order.push(this.skillsRow());
   if (this.onMcp && !query) order.push(this.mcpRow());
   if (this.onCalendar && !query) order.push(this.calendarRow());
   if (this.onArtifacts && !query) order.push(this.artifactsRow());
   if (this.onNewRoutine && (!query || routines.length)) order.push(this.routinesGroup(routines, !!query, seen));
   if (pinned.length) order.push(this.pinnedHead, ...pinned.map(chat => this.item(chat, seen)));
   if (!query || loose.length || I18n.t('chats.home').toLowerCase().includes(query)) order.push(this.home(loose, !!query, seen, draft === HOME));
   order.push(this.foldersHead);
   for (const { folder, chats } of folders) order.push(this.folder(folder, chats, !!query, seen, !!draft?.path && key(draft.path) === key(folder.path)));
   for (const [path, group] of this.groups) if (!lib.folders.some(folder => key(folder.path) === path)) { clearTimeout(group.timer); this.groups.delete(path); }
   if (!folders.length && (!query || !pinned.length && !loose.length)) {
    this.hint.textContent = I18n.t(query ? 'chats.nothing' : 'chats.noFolders');
    order.push(this.hint);
   }
  }
  place(this.list, order);
  for (const [id, item] of this.rows) {
   if (seen.has(id)) continue;
   clearTimeout(item.timer);
   item.ghost?.remove();
   this.rows.delete(id);
  }
  this.flip(before);
  for (const item of [...this.rows.values(), this.draft]) {
   if (!item.fresh) continue;
   item.fresh = false;
   if (!primed || !item.row.isConnected || reducedMotion()) continue;
   // A fork comes out from under its chat, behind it; any other new chat comes in from the left.
   if (this.depths.get(item.row.dataset.id)) {
    item.row.style.zIndex = '0';
    const free = () => { item.row.style.zIndex = ''; };
    item.row.animate([{ opacity: 0, transform: 'translateY(-70%)' }, { opacity: 1, transform: 'none' }], FORK_IN).finished.then(free, free);
   } else item.row.animate([{ opacity: 0, transform: 'translateX(-8px)' }, { opacity: 1, transform: 'none' }], ENTER);
  }
  if (this.hovered) this.wake(FLIP.duration);
  if (this.archive?.isOpen()) this.archive.refresh({ animate: true });
 }

 folder(folder, chats, searching, seen, draft) {
  let group = this.groups.get(key(folder.path));
  if (!group) {
   group = this.group(folder, folder.collapsed);
   this.groups.set(key(folder.path), group);
  }
  group.name.textContent = folder.name;
  group.head.title = folder.path;
  label(group.add, I18n.t('folder.newChat', { name: folder.name }));
  if (!group.confirm) label(group.remove, I18n.t('folder.delete'));
  return this.fill(group, folder.collapsed, chats, searching, seen, draft);
 }

 // The chats without a folder. The group stays even when empty: its plus starts one, and a new chat waits in it.
 home(chats, searching, seen, draft) {
  const home = this.library.home;
  if (!this.homeGroup) {
   this.homeGroup = this.group({ path: null, name: I18n.t('chats.home') }, home.collapsed, true);
   label(this.homeGroup.add, I18n.t('chat.new'));
  }
  this.homeGroup.head.title = home.path;
  return this.fill(this.homeGroup, home.collapsed, chats, searching, seen, draft);
 }

 // The Skills row: the head of a group with nothing under it; a press opens the search for skills.
 skillsRow() {
  if (!this.skillsGroup) {
   const group = this.skillsGroup = this.group({ path: null, name: I18n.t('skills.title') }, true, true);
   group.section.classList.add('is-skills');
   group.skills = true;
   group.head.querySelector('.chats-folder-icon').innerHTML = Glyphs.skill;
   group.head.removeAttribute('aria-expanded');
   group.head.setAttribute('aria-haspopup', 'dialog');
   group.add.remove();
  }
  return this.skillsGroup.section;
 }

 // The MCP Extensions row (Ghost mode only): opens Settings → MCP Extensions, with an optional live connected count.
 mcpRow() {
  if (!this.mcpGroup) {
   const group = this.mcpGroup = this.group({ path: null, name: I18n.t('settings.mcp') }, true, true);
   group.section.classList.add('is-skills', 'is-mcp-row');
   group.mcp = true;
   group.head.querySelector('.chats-folder-icon').innerHTML = Glyphs.mcp;
   group.head.removeAttribute('aria-expanded');
   group.head.setAttribute('aria-haspopup', 'dialog');
   group.add.remove();
  }
  return this.mcpGroup.section;
 }

 // The Calendar row: like the Skills row, a head with nothing under it. Its sign is red while today still has something
 // written on it (calendarDue).
 calendarRow() {
  if (!this.calendarGroup) {
   const group = this.calendarGroup = this.group({ path: null, name: I18n.t('cal.title') }, true, true);
   group.section.classList.add('is-skills', 'is-calendar');
   group.calendar = true;
   group.head.querySelector('.chats-folder-icon').innerHTML = Glyphs.calendar;
   group.head.removeAttribute('aria-expanded');
   group.head.setAttribute('aria-pressed', 'false');
   group.add.remove();
   group.section.classList.toggle('is-due', !!this.due);
  }
  return this.calendarGroup.section;
 }

 // The Artifacts row: of the same kind, and its page stands in the chat's place too (artifacts-page.js).
 artifactsRow() {
  if (!this.artifactsGroup) {
   const group = this.artifactsGroup = this.group({ path: null, name: I18n.t('art.title') }, true, true);
   group.section.classList.add('is-skills', 'is-artifacts');
   group.artifacts = true;
   group.head.querySelector('.chats-folder-icon').innerHTML = Glyphs.sheets;
   group.head.removeAttribute('aria-expanded');
   group.head.setAttribute('aria-pressed', 'false');
   group.add.remove();
  }
  return this.artifactsGroup.section;
 }

 artifacts(open) {
  this.artifactsOpen = open;
  const group = this.artifactsGroup;
  if (group) { group.section.classList.toggle('is-open', open); group.head.setAttribute('aria-pressed', String(open)); }
  this.root.classList.toggle('is-artifacts-open', open);
  for (const item of this.rows.values()) item.row.classList.toggle('is-active', !open && !this.calendarOpen && item.row.dataset.id === this.chat.activeId);
 }

 // The calendar's page opened or put away: its row is the active one, and no chat's row is. `beside`: it is only the
 // calendar in small (calendar-peek.js), and the chat stays the active one.
 calendar(open, beside = false) {
  this.calendarOpen = !!open && !beside;
  const group = this.calendarGroup;
  if (group) { group.section.classList.toggle('is-open', !!open); group.head.setAttribute('aria-pressed', String(!!open)); }
  this.root.classList.toggle('is-calendar-open', this.calendarOpen);
  for (const item of this.rows.values()) item.row.classList.toggle('is-active', !this.calendarOpen && !this.artifactsOpen && item.row.dataset.id === this.chat.activeId);
 }

 calendarDue(on) {
  this.due = !!on;
  this.calendarGroup?.section.classList.toggle('is-due', this.due);
 }

 calendarIcon() { return this.calendarGroup?.head.querySelector('.chats-folder-icon') || null; }

 foldRoutines(shut) {
  this.routinesFolded = shut;
  try { localStorage.setItem(FOLD, shut ? '1' : '0'); } catch {}
 }

 // The routines' group stays even when empty: its plus sets the first one up, and a line says what routines are.
 routinesGroup(chats, searching, seen) {
  if (!this.routinesGroupEl) {
   this.routinesGroupEl = this.group({ path: null, name: I18n.t('routine.title') }, this.routinesFolded, true, true);
   label(this.routinesGroupEl.add, I18n.t('routine.new'));
   this.routinesGroupEl.routines = true;
  }
  const group = this.routinesGroupEl;
  // A routine just set up is seen: its group opens for it.
  if (this.routinesFolded && group.known && chats.some(chat => !group.known.has(chat.id) && Date.now() - chat.created < NEW_ROUTINE)) this.foldRoutines(false);
  if (!searching) group.known = new Set(chats.map(chat => chat.id));
  this.collapse(group, !searching && this.routinesFolded);
  const kids = this.trim(group, chats, searching).map(chat => chat === group.moreRow ? chat : this.item(chat, seen));
  place(group.inner, kids.length ? kids : [group.empty ||= element('div', 'chats-empty is-routines-hint', I18n.t('routine.empty'))]);
  return group.section;
 }

 // A group's chats, newest first, each fork right under the chat it came from, newest first too; a chat and its forks
 // stand where the newest of them would. A fork whose chat is not among these (pinned, in another group, gone) stands
 // on its own. Sets how far in each stands (`depths`).
 tree(chats) {
  const ids = new Set(chats.map(chat => chat.id)), kids = new Map(), newest = new Map();
  const parent = chat => chat.fork && chat.fork !== chat.id && ids.has(chat.fork) ? chat.fork : null;
  for (const chat of chats) {
   const of = parent(chat);
   if (of) kids.set(of, [...(kids.get(of) || []), chat]);
  }
  const latest = chat => {
   if (newest.has(chat.id)) return newest.get(chat.id);
   newest.set(chat.id, chat.updated);
   const time = Math.max(chat.updated, ...(kids.get(chat.id) || []).map(latest));
   newest.set(chat.id, time);
   return time;
  };
  const order = (a, b) => latest(b) - latest(a) || b.updated - a.updated;
  const out = [], placed = new Set();
  const walk = (chat, depth) => {
   if (placed.has(chat.id)) return;
   placed.add(chat.id);
   out.push(chat);
   this.depths.set(chat.id, Math.min(depth, FORK_STEPS));
   for (const kid of [...(kids.get(chat.id) || [])].sort(order)) walk(kid, depth + 1);
  };
  for (const chat of chats.filter(one => !parent(one)).sort(order)) walk(chat, 0);
  // Forks that only lead back to each other (never made so, but a list read from disk may say anything) stand on their own.
  for (const chat of [...chats].sort(order)) walk(chat, 0);
  return out;
 }

 // The first `count` chats of a list with their forks, which never stand apart from their chat.
 heads(chats, count, depth = chat => this.depths.get(chat.id) || 0) {
  const out = [];
  let roots = 0;
  for (const chat of chats) {
   if (!depth(chat) && ++roots > count) break;
   out.push(chat);
  }
  return out;
 }

 // A chat with its forks, from a list laid out by `tree`.
 family(chats, chat, depth = one => this.depths.get(one.id) || 0) {
  let at = chats.indexOf(chat);
  if (at < 0) return [];
  while (at > 0 && depth(chats[at])) at--;
  const out = [chats[at]];
  for (let k = at + 1; k < chats.length && depth(chats[k]); k++) out.push(chats[k]);
  return out;
 }

 // A group of more than SHOWN chats shows the first of them and, under them, a row that shows all (or, once all show,
 // one that shows fewer again). A chat counts with its forks, and is never parted from them. The chat on screen always
 // shows, with its own, and so does the one last moved here. A search shows all that were found.
 trim(group, chats, searching) {
  if (searching || this.heads(chats, SHOWN).length === chats.length) return chats;
  const open = this.opened.has(group);
  let shown = chats;
  if (!open) {
   shown = this.heads(chats, SHOWN);
   for (const chat of chats) if (this.isShown(chat) && !shown.includes(chat)) shown.push(...this.family(chats, chat).filter(one => !shown.includes(one)));
  }
  const row = group.moreRow ||= this.moreRow(group);
  row.dataset.open = String(open);
  row.setAttribute('aria-expanded', String(open));
  row.querySelector('.chats-more-text').textContent = I18n.t(open ? 'chats.showLess' : 'chats.showAll');
  row.querySelector('.chats-more-count').textContent = open ? '' : String(chats.length - shown.length);
  return [...shown, row];
 }

 moreRow(group) {
  const row = element('div', 'chats-more');
  row.setAttribute('role', 'button');
  row.tabIndex = 0;
  row.__group = group;
  row.innerHTML = `<span class="chats-more-sign">${CHEVRON}</span><span class="chats-more-text"></span><span class="chats-more-count"></span>`;
  return row;
 }

 // Shows the rest of a group's chats, one after another, or folds them away again.
 toggleMore(group) {
  if (!this.opened.has(group)) {
   this.opened.add(group);
   const was = new Set(group.inner.querySelectorAll('.chat-row'));
   this.render();
   if (reducedMotion()) return;
   // Only the rows that come out in sight have a flight: with a hundred chats, a blurred flight each, the last of them
   // seconds late and out of sight, held the first frame up.
   const room = (this.root.querySelector('.chats-scroll') || this.list).getBoundingClientRect();
   [...group.inner.querySelectorAll('.chat-row')].filter(row => !was.has(row)).filter(row => row.getBoundingClientRect().top < room.bottom).forEach((row, k) => {
    for (const animation of row.getAnimations()) animation.cancel();
    row.animate([{ opacity: 0, transform: 'translateY(-6px)', filter: 'blur(3px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }], { duration: MORE.duration, delay: k * MORE.step, easing: MORE.easing, fill: 'backwards' });
   });
   return;
  }
  this.opened.delete(group);
  const rows = [...group.inner.children].filter(row => row.matches('.chat-row:not(.is-draft), .chat-pair')), depth = row => this.depths.get(row.dataset.id) || 0;
  const keep = new Set(this.heads(rows, SHOWN, depth));
  for (const shown of rows.filter(row => this.isShown({ id: row.dataset.id }))) for (const row of this.family(rows, shown, depth)) keep.add(row);
  const going = rows.filter(row => !keep.has(row));
  if (reducedMotion() || !going.length) { this.render(); return; }
  // The rows that go fold away, the last first; then the list closes up.
  const done = () => { if (!this.opened.has(group)) this.render(); };
  const flights = going.reverse().map((row, k) => row.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px)' }], { duration: MORE.leave, delay: Math.min(k, 6) * 18, easing: 'ease-in', fill: 'forwards' }).finished);
  Promise.all(flights).then(done, done);
 }

 fill(group, collapsed, chats, searching, seen, draft) {
  this.collapse(group, !searching && collapsed && !draft);
  const kids = (group === this.homeGroup ? this.trim(group, chats, searching) : chats).map(chat => chat === group.moreRow ? chat : this.item(chat, seen));
  if (draft) {
   if (!this.draft.row.isConnected || this.draft.row.parentElement !== group.inner) this.draft.fresh = true;
   kids.unshift(this.draft.row);
  }
  place(group.inner, kids.length || group.home ? kids : [group.empty ||= element('div', 'chats-empty', I18n.t('chats.empty'))]);
  return group.section;
 }

 collapse(group, collapsed) {
  group.body.inert = collapsed;
  if (group.section.classList.contains('is-collapsed') === collapsed) return;
  group.section.classList.toggle('is-collapsed', collapsed);
  group.head.setAttribute('aria-expanded', String(!collapsed));
  this.wake(COLLAPSE_TIME);
 }

 measure() {
  const tops = new Map();
  if (reducedMotion()) return tops;
  for (const node of this.list.querySelectorAll('.chat-row, .chats-more, .chats-folder, .chats-heading, .chats-all-trigger')) tops.set(node, node.getBoundingClientRect().top);
  return tops;
 }

 flip(before) {
  const moved = new Map();
  for (const [node, top] of before) {
   if (!node.isConnected || node.__removing) continue;
   for (const animation of node.getAnimations()) animation.cancel();
   moved.set(node, top);
  }
  for (const [node, top] of moved) moved.set(node, top - node.getBoundingClientRect().top);
  for (const [node, dy] of moved) {
   const parent = node.matches('.chat-row, .chats-more') ? node.closest('.chats-folder') : null;
   const own = dy - (moved.get(parent) || 0);
   if (Math.abs(own) > 0.5) node.animate([{ transform: `translateY(${own}px)` }, { transform: 'none' }], FLIP);
  }
 }

 // Every half minute the times move on: one pass over the chats, and only the labels whose words changed are touched.
 clock() {
  const chats = new Map(this.library.chats.map(chat => [chat.id, chat]));
  for (const [id, item] of this.rows) {
   const chat = chats.get(id);
   if (!chat) continue;
   const text = this.timeOf(chat);
   if (item.time.textContent !== text) item.time.textContent = text;
  }
 }

 // Beside a chat, how long ago it was written in; beside a routine's own chat, when its routine runs next.
 timeOf(chat) {
  return chat.routine ? nextRun(chat) : ago(chat.updated);
 }

 onClick(event) {
  if (event.target.closest('.chat-rename')) return;
  const button = event.target.closest('[data-action]');
  if (button) {
   const id = button.closest('.chat-row')?.dataset.id, group = button.closest('.chats-folder')?.__group;
   if (button.dataset.action === 'open-all-chats') this.openArchive('all');
   else if (button.dataset.action === 'new-folder') this.onNewFolder();
   else if (button.dataset.action === 'new-routine') this.onNewRoutine?.(group.head);
   else if (button.dataset.action === 'new-chat') this.newChat(group);
   else if (button.dataset.action === 'delete-folder') this.askDeleteFolder(group);
   else if (button.dataset.action === 'rename') this.rename(id);
   else if (button.dataset.action === 'split') this.onSplit?.(id);
   else if (button.dataset.action === 'pin') this.togglePin(id);
   else if (button.dataset.action === 'delete') this.askDelete(id);
   else if (button.dataset.action === 'lock') this.onLock?.(id, button.closest('.chat-row'));
   else if (button.dataset.action === 'more') this.menu.toggle(id, button.closest('.chat-row'), button);
   return;
  }
  const head = event.target.closest('.chats-folder-head');
  if (head) {
   this.toggleGroup(head.parentElement.__group);
   return;
  }
  const more = event.target.closest('.chats-more');
  if (more) {
   this.toggleMore(more.__group);
   return;
  }
  const row = event.target.closest('.chat-row');
  if (row) this.chat.open(row.dataset.id);
 }

 onContextMenu(event) {
  if (event.target.closest('.chat-rename, input, textarea')) return;
  const row = event.target.closest('.chat-row');
  const id = row?.dataset.id;
  if (!row || !id || row.classList.contains('is-draft')) return;
  const button = row.querySelector('[data-action="more"]');
  if (!button) return;
  event.preventDefault();
  event.stopPropagation();
  this.menu.open(id, row, button);
 }

 // Where a chat can be carried: to a folder (`busy`: only not now), and beside the chat on screen.
 canCarry(id) {
  const workspace = this.chat.workspace, folder = folderBound(this, id) && this.workspace !== 'chat';
  return { folder, busy: folder && !!this.chat.isChatActive?.(id), split: !!(this.onSplit && workspace && this.chat.activeId !== id && !workspace.viewOfId(id) && workspace.canFit()) };
 }

 // Whether a group of the list is a place this chat can go to: another folder than its own, or the chats without one.
 takesChat(group, id) {
  const chat = this.library.chat(id);
  if (!chat || group.routines || group.skills || group.mcp || group.calendar || group.artifacts) return false;
  if (group.home) return group === this.homeGroup && !this.library.isHome(chat);
  return !this.library.within(chat, group.path) && this.library.folders.some(folder => key(folder.path) === key(group.path));
 }

 // Takes a chat to a folder, or with none to the chats without one. It shows where it went, however old it is (trim).
 moveTo(id, folder) {
  const was = this.arrived;
  this.arrived = id;
  if (this.onMoveFolder?.(id, folder)) return true;
  this.arrived = was;
  return false;
 }

 onKey(event) {
  if (event.key === 'F2' && event.target.classList.contains('chat-row') && !event.target.classList.contains('is-draft')) {
   event.preventDefault();
   this.rename(event.target.dataset.id);
   return;
  }
  if ((event.key !== 'Enter' && event.key !== ' ') || event.target.closest('[data-action]')) return;
  if (event.target.classList.contains('chat-row')) {
   event.preventDefault();
   this.chat.open(event.target.dataset.id);
  } else if (event.target.classList.contains('chats-more')) {
   event.preventDefault();
   this.toggleMore(event.target.__group);
  } else if (event.target.classList.contains('chats-folder-head')) {
   event.preventDefault();
   this.toggleGroup(event.target.parentElement.__group);
  }
 }

 // A folder folds with the index; the routines' group keeps its fold in this window's own storage.
 toggleGroup(group) {
  if (group.skills) { this.onSkills?.(); return; }
  if (group.mcp) { this.onMcp?.(); return; }
  if (group.calendar) { this.onCalendar?.(); return; }
  if (group.artifacts) { this.onArtifacts?.(); return; }
  if (!group.routines) { this.library.toggleFolder(group.path); return; }
  this.foldRoutines(!this.routinesFolded);
  this.render();
 }

 newChat(group) {
  const folder = group?.home ? this.library.home : group && this.library.folders.find(item => key(item.path) === key(group.path));
  if (!folder) return;
  if (folder.collapsed) this.library.toggleFolder(group.path);
  this.onNewChat(group.home ? null : { path: folder.path, name: folder.name });
 }

 // At most PIN_LIMIT chats pinned (including forks): a press on another one's pin shakes it, and its label says why.
 pinnedCount(plain) {
  return this.library.chats.filter(one => one.pinned && (plain ? one.kind === 'chat' : one.kind !== 'chat')).length;
 }

 togglePin(id, fromEl = null) {
  const chat = this.library.chat(id);
  if (!chat) return false;
  const plain = chat.kind === 'chat';
  if (!chat.pinned && this.pinnedCount(plain) >= PIN_LIMIT) { this.refusePin(id, fromEl); return false; }
  this.library.update(id, { pinned: !chat.pinned });
  return true;
 }

 refusePin(id, fromEl = null) {
  const item = this.rows.get(id);
  const pinEl = fromEl || item?.pin;
  if (!pinEl) return;
  label(pinEl, I18n.t('chat.pinLimit', { n: PIN_LIMIT }));
  if (!reducedMotion()) {
   pinEl.animate([{ translate: '0' }, { translate: '-3px 0' }, { translate: '3px 0' }, { translate: '-2px 0' }, { translate: '1px 0' }, { translate: '0' }], { duration: 380, easing: 'ease-out' });
  }
  clearTimeout(pinEl.__pinTimer);
  pinEl.__pinTimer = setTimeout(() => {
   const cur = this.library.chat(id);
   if (!cur?.pinned) label(pinEl, I18n.t('chat.pin'));
  }, 2600);
 }

 askDelete(id) {
  const item = this.rows.get(id);
  if (!item || item.row.__removing) return;
  if (item.confirm) { this.remove(id); return; }
  item.confirm = true;
  item.row.classList.add('is-confirming');
  label(item.remove, I18n.t('chat.deleteConfirm'));
  clearTimeout(item.timer);
  item.timer = setTimeout(() => this.keep(item), CONFIRM_TIME);
 }

 keep(item) {
  clearTimeout(item.timer);
  if (!item.confirm) return;
  item.confirm = false;
  item.row.classList.remove('is-confirming');
  label(item.remove, I18n.t('chat.delete'));
 }

 remove(id) {
  const item = this.rows.get(id);
  clearTimeout(item.timer);
  const done = () => {
   this.chat.remove(id);
   this.library.remove(id);
  };
  if (reducedMotion()) { done(); return; }
  const row = item.row, height = row.offsetHeight;
  row.__removing = true;
  row.inert = true;
  row.style.overflow = 'hidden';
  if (this.hovered === row) this.hover(null);
  row.animate([
   { height: `${height}px`, opacity: 1, transform: 'none' },
   { height: '0px', marginBottom: '0px', opacity: 0, transform: 'translateX(-10px)' },
  ], REMOVE).finished.then(done, done);
  this.wake(REMOVE.duration);
 }

 askDeleteFolder(group) {
  if (!group || group.section.__removing) return;
  if (group.confirm) { this.removeFolder(group); return; }
  const count = this.library.inFolder({ path: group.path }).length;
  group.confirm = true;
  group.section.classList.add('is-confirming');
  label(group.remove, I18n.t(count ? 'folder.deleteConfirm' : 'folder.deleteEmpty', { count }));
  clearTimeout(group.timer);
  group.timer = setTimeout(() => this.keepFolder(group), CONFIRM_TIME);
 }

 keepFolder(group) {
  clearTimeout(group.timer);
  if (!group.confirm) return;
  group.confirm = false;
  group.section.classList.remove('is-confirming');
  label(group.remove, I18n.t('folder.delete'));
 }

 removeFolder(group) {
  clearTimeout(group.timer);
  const done = () => this.chat.removeFolder(group.path, this.library.removeFolder(group.path));
  if (reducedMotion()) { done(); return; }
  const section = group.section;
  section.__removing = true;
  section.inert = true;
  section.style.overflow = 'hidden';
  if (this.hovered && section.contains(this.hovered)) this.hover(null);
  section.animate([
   { height: `${section.offsetHeight}px`, opacity: 1, transform: 'none' },
   { height: '0px', marginTop: '0px', opacity: 0, transform: 'translateX(-10px)' },
  ], REMOVE).finished.then(done, done);
  this.wake(REMOVE.duration);
 }

 // `carried`: a chat is being carried, and only what it is held over is lit (chat-drag.js).
 hover(target, carried = false) {
  if (this.drag?.on && !carried) return;
  const next = target && !target.closest('[inert]') ? target : null;
  if (next === this.hovered) return;
  const left = this.hovered && this.rows.get(this.hovered.dataset.id);
  if (left?.confirm) this.keep(left);
  const folder = this.hovered?.classList.contains('chats-folder-head') && this.hovered.parentElement.__group;
  if (folder?.confirm) this.keepFolder(folder);
  this.hovered = next;
  this.wake();
 }

 wake(extra = 0) {
  this.until = Math.max(this.until, performance.now() + extra);
  if (this.raf) return;
  this.last = performance.now();
  this.raf = requestAnimationFrame(this.tick);
 }

 tick(now) {
  this.raf = 0;
  const dt = Math.min(Math.max((now - this.last) / 1000, 0), 0.032), g = this.g;
  this.last = now;
  const target = this.hovered?.isConnected && !this.hovered.closest('[inert]') ? this.hovered : null;
  if (target) {
   const rect = target.getBoundingClientRect(), y = rect.top - this.list.getBoundingClientRect().top, h = rect.height;
   if (g.o[0] < 0.02) { g.y = [y, 0]; g.h = [h, 0]; }
   g.y.goal = y;
   g.h.goal = h;
  }
  let moving = false;
  if (reducedMotion()) {
   if (target) { g.y = [g.y.goal, 0]; g.h = [g.h.goal, 0]; }
   g.o = [target ? 1 : 0, 0];
  } else {
   if (target) {
    moving = spring(g.y, g.y.goal, GLIDE_SPRING, dt) || moving;
    moving = spring(g.h, g.h.goal, GLIDE_SPRING, dt) || moving;
   }
   moving = spring(g.o, target ? 1 : 0, FADE_SPRING, dt) || moving;
  }
  const style = this.glide.style;
  if (target) {
   const rect = target.getBoundingClientRect(), frame = this.list.getBoundingClientRect();
   style.left = `${(rect.left - frame.left).toFixed(2)}px`;
   style.right = 'auto';
   style.width = `${rect.width.toFixed(2)}px`;
  }
  style.transform = `translateY(${g.y[0].toFixed(2)}px)`;
  style.height = `${Math.max(0, g.h[0]).toFixed(2)}px`;
  style.opacity = Math.min(1, Math.max(0, g.o[0])).toFixed(3);
  // Gone out, it takes no room: left where a row was that is there no more, it would let the list be scrolled past its end.
  style.display = target || g.o[0] > 0.004 ? '' : 'none';
  if (moving || now < this.until) this.raf = requestAnimationFrame(this.tick);
 }
}

class ChatArchiveModal {
 constructor(list) {
  this.list = list;
  this.tab = 'all'; // 'all' | 'older' | 'pinned'
  this.query = '';
  this.confirmId = '';
  this.confirmTimer = 0;
  this.dialog = null;
 }

 isOpen() {
  return !!this.dialog?.open;
 }

 ensure() {
  if (this.dialog) return;
  const dialog = this.dialog = document.createElement('dialog');
  dialog.className = 'chats-archive-dialog';
  dialog.setAttribute('closedby', 'any');
  dialog.setAttribute('aria-labelledby', 'chats-archive-title');
  dialog.tabIndex = -1;
  dialog.innerHTML = `
   <nav class="chats-archive-nav" aria-label="${I18n.t('chats.all')}">
    <div class="chats-archive-heading" id="chats-archive-title">
     <span class="chats-archive-heading-icon" aria-hidden="true">${Glyphs.folder}</span>
     <span class="chats-archive-heading-text"></span>
    </div>
    <div class="chats-archive-tabs" role="tablist" aria-orientation="vertical">
     <span class="chats-archive-glide" aria-hidden="true"></span>
     <button type="button" class="chats-archive-tab" role="tab" data-tab="all" aria-selected="true">
      <span class="chats-archive-tab-icon" aria-hidden="true">${Glyphs.bubble}</span>
      <span class="chats-archive-tab-label"></span>
      <span class="chats-all-count" data-count="all"></span>
     </button>
     <button type="button" class="chats-archive-tab" role="tab" data-tab="older" aria-selected="false">
      <span class="chats-archive-tab-icon" aria-hidden="true">${Glyphs.folder}</span>
      <span class="chats-archive-tab-label"></span>
      <span class="chats-all-count" data-count="older"></span>
     </button>
     <button type="button" class="chats-archive-tab" role="tab" data-tab="pinned" aria-selected="false">
      <span class="chats-archive-tab-icon" aria-hidden="true">${Glyphs.pin}</span>
      <span class="chats-archive-tab-label"></span>
      <span class="chats-all-count" data-count="pinned"></span>
     </button>
    </div>
   </nav>
   <div class="chats-archive-body">
    <div class="chats-archive-top">
     <label class="chats-archive-search">
      <span class="chats-archive-search-icon" aria-hidden="true">${SEARCH_ICON}</span>
      <input type="text" class="chats-archive-input" autocomplete="off" spellcheck="false">
      <button type="button" class="chats-archive-clear" hidden aria-label="${I18n.t('close') || 'Clear'}">${Glyphs.close}</button>
     </label>
     <close-button class="chats-archive-close"></close-button>
    </div>
    <div class="chats-archive-scroll" role="list"></div>
   </div>`;
  document.body.append(dialog);

  this.nav = dialog.querySelector('.chats-archive-nav');
  this.titleText = dialog.querySelector('.chats-archive-heading-text');
  this.tabsWrap = dialog.querySelector('.chats-archive-tabs');
  this.tabGlide = dialog.querySelector('.chats-archive-glide');
  this.tabs = [...dialog.querySelectorAll('.chats-archive-tab')];
  this.input = dialog.querySelector('.chats-archive-input');
  this.clearBtn = dialog.querySelector('.chats-archive-clear');
  this.closeBtn = dialog.querySelector('.chats-archive-close');
  this.scroll = dialog.querySelector('.chats-archive-scroll');

  this.closeBtn.addEventListener('dismiss', () => this.close());
  dialog.addEventListener('click', event => {
   if (event.target === dialog) this.close();
  });
  dialog.addEventListener('close', () => {
   clearTimeout(this.confirmTimer);
   this.confirmId = '';
  });
  this.tabsWrap.addEventListener('click', event => {
   const btn = event.target.closest('.chats-archive-tab');
   if (!btn) return;
   this.setTab(btn.dataset.tab);
  });
  this.input.addEventListener('input', () => {
   this.query = this.input.value;
   this.clearBtn.hidden = !this.query;
   this.renderList({ animate: true });
  });
  this.clearBtn.addEventListener('click', () => {
   this.query = '';
   this.input.value = '';
   this.clearBtn.hidden = true;
   this.input.focus();
   this.renderList({ animate: true });
  });
  this.scroll.addEventListener('scroll', () => this.syncFades(), { passive: true });
  this.scroll.addEventListener('click', event => this.onListClick(event));
  dialog.addEventListener('keydown', event => this.onKey(event));
 }

 open(tab = 'all') {
  this.ensure();
  this.tab = tab;
  this.query = '';
  this.confirmId = '';
  clearTimeout(this.confirmTimer);
  this.input.value = '';
  this.clearBtn.hidden = true;
  this.syncCopy();
  this.refresh();
  if (!this.dialog.open) this.dialog.showModal();
  requestAnimationFrame(() => {
   this.placeGlide(false);
   this.syncFades();
   this.input.focus({ preventScroll: true });
  });
 }

 close() {
  if (this.dialog?.open) this.dialog.close();
 }

 syncCopy() {
  this.titleText.textContent = I18n.t('chats.all');
  this.nav.setAttribute('aria-label', I18n.t('chats.all'));
  this.input.placeholder = I18n.t('chats.archive.search');
  this.input.setAttribute('aria-label', I18n.t('chats.archive.search'));
  const labels = {
   all: I18n.t('chats.archive.tabAll'),
   older: I18n.t('chats.archive.tabOlder'),
   pinned: I18n.t('chats.archive.tabPinned'),
  };
  for (const btn of this.tabs) {
   btn.querySelector('.chats-archive-tab-label').textContent = labels[btn.dataset.tab] || '';
  }
 }

 setTab(tab) {
  if (!['all', 'older', 'pinned'].includes(tab) || tab === this.tab) return;
  this.tab = tab;
  this.confirmId = '';
  clearTimeout(this.confirmTimer);
  this.syncTabStates();
  this.placeGlide(true);
  this.scroll.scrollTop = 0;
  this.renderList({ animate: true });
  this.syncFades();
 }

 syncTabStates() {
  for (const btn of this.tabs) {
   const active = btn.dataset.tab === this.tab;
   btn.setAttribute('aria-selected', String(active));
   btn.tabIndex = active ? 0 : -1;
  }
 }

 placeGlide(animate = true) {
  const active = this.tabs.find(btn => btn.dataset.tab === this.tab);
  if (!active || !this.tabGlide) return;
  if (!animate || reducedMotion()) this.tabGlide.style.transition = 'none';
  this.tabGlide.style.transform = `translateY(${active.offsetTop}px)`;
  this.tabGlide.style.height = `${active.offsetHeight}px`;
  this.tabGlide.style.opacity = '1';
  if (!animate || reducedMotion()) { void this.tabGlide.offsetTop; this.tabGlide.style.transition = ''; }
 }

 plainChats() {
  const lib = this.list.library;
  return lib.chats.filter(c => c && c.kind === 'chat' && !c.routine);
 }

 refresh({ animate = false } = {}) {
  if (!this.dialog) return;
  this.syncCopy();
  this.syncTabStates();
  const all = this.plainChats();
  const sidebarIds = this.list.plainSidebarIds || new Set();
  const pinned = all.filter(c => c.pinned);
  const older = all.filter(c => !sidebarIds.has(c.id));
  this.dialog.querySelector('[data-count="all"]').textContent = String(all.length);
  this.dialog.querySelector('[data-count="older"]').textContent = String(older.length);
  this.dialog.querySelector('[data-count="pinned"]').textContent = String(pinned.length);
  this.renderList({ animate: animate && this.dialog.open });
  if (this.dialog.open) this.placeGlide(false);
 }

 renderList({ animate = false } = {}) {
  const canAnimate = animate && !reducedMotion() && !!this.dialog?.open;
  const beforeRows = new Map();
  const beforeHeads = new Map();
  if (canAnimate) {
   for (const el of this.scroll.querySelectorAll('.chats-archive-row')) {
    beforeRows.set(el.dataset.id, el.getBoundingClientRect().top);
   }
   for (const el of this.scroll.querySelectorAll('.chats-archive-group')) {
    const head = el.querySelector('.chats-archive-group-head');
    if (el.dataset.group && head) beforeHeads.set(el.dataset.group, head.getBoundingClientRect().top);
   }
  }

  const lib = this.list.library;
  const all = this.plainChats();
  const sidebarIds = this.list.plainSidebarIds || new Set();
  const q = this.query.trim().toLowerCase();
  const matches = chat => !q || (!lib.isLocked(chat.id) && (lib.titleOf(chat) || '').toLowerCase().includes(q));
  const recent = (a, b) => (b.updated || 0) - (a.updated || 0);

  let pool = all;
  if (this.tab === 'older') pool = all.filter(c => !sidebarIds.has(c.id));
  else if (this.tab === 'pinned') pool = all.filter(c => c.pinned);
  pool = pool.filter(matches);

  const frag = document.createDocumentFragment();
  if (!pool.length) {
   const msg = q
    ? I18n.t('chats.nothing')
    : this.tab === 'older'
     ? I18n.t('chats.archive.emptyOlder')
     : this.tab === 'pinned'
      ? I18n.t('chats.archive.emptyPinned')
      : I18n.t('chats.empty');
   const empty = element('div', 'chats-archive-empty', msg);
   frag.append(empty);
   this.scroll.replaceChildren(frag);
   if (canAnimate) {
    empty.animate([
     { opacity: 0, transform: 'translateY(6px)', filter: 'blur(3px)' },
     { opacity: 1, transform: 'none', filter: 'blur(0)' },
    ], { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' });
   }
   this.syncFades();
   return;
  }

  const sections = [];
  if (this.tab === 'pinned') {
   sections.push({ key: 'pinned', label: I18n.t('chats.pinned'), chats: [...pool].sort(recent) });
  } else {
   const pinnedIn = this.tab === 'all' ? pool.filter(c => c.pinned).sort(recent) : [];
   const rest = (this.tab === 'all' ? pool.filter(c => !c.pinned) : pool).sort(recent);
   if (pinnedIn.length) sections.push({ key: 'pinned', label: I18n.t('chats.pinned'), chats: pinnedIn });
   const bucketOrder = ['today', 'yesterday', 'week', 'month', 'earlier'];
   const buckets = new Map();
   const now = Date.now();
   for (const chat of rest) {
    const b = archiveBucket(chat.updated || chat.created || 0, now);
    if (!buckets.has(b)) buckets.set(b, []);
    buckets.get(b).push(chat);
   }
   for (const b of bucketOrder) {
    const list = buckets.get(b);
    if (list?.length) sections.push({ key: b, label: I18n.t(`chats.archive.${b}`), chats: list });
   }
  }

  for (const sec of sections) {
   const group = element('section', 'chats-archive-group');
   group.dataset.group = sec.key;
   const head = element('div', 'chats-archive-group-head');
   head.append(element('span', 'chats-archive-group-title', sec.label), element('span', 'chats-all-count', String(sec.chats.length)));
   group.append(head);
   const listEl = element('div', 'chats-archive-rows');
   for (const chat of sec.chats) listEl.append(this.buildRow(chat, sidebarIds));
   group.append(listEl);
   frag.append(group);
  }

  this.scroll.replaceChildren(frag);
  this.syncFades();

  if (canAnimate) {
   const viewRect = this.scroll.getBoundingClientRect();
   const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
   for (const group of this.scroll.querySelectorAll('.chats-archive-group')) {
    const head = group.querySelector('.chats-archive-group-head');
    if (!head) continue;
    const rect = head.getBoundingClientRect();
    if (rect.bottom < viewRect.top - 40 || rect.top > viewRect.bottom + 40) continue;
    const oldTop = beforeHeads.get(group.dataset.group);
    if (oldTop !== undefined) {
     const dy = oldTop - rect.top;
     if (Math.abs(dy) > 1) {
      head.animate([{ transform: `translateY(${dy.toFixed(1)}px)` }, { transform: 'none' }], { duration: 340, easing: ease });
     }
    } else {
     head.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: ease, fill: 'backwards' });
    }
   }
   let enterIdx = 0;
   for (const row of this.scroll.querySelectorAll('.chats-archive-row')) {
    const rect = row.getBoundingClientRect();
    if (rect.bottom < viewRect.top - 40 || rect.top > viewRect.bottom + 40) continue;
    const oldTop = beforeRows.get(row.dataset.id);
    if (oldTop !== undefined) {
     const dy = oldTop - rect.top;
     if (Math.abs(dy) > 1) {
      row.animate([{ transform: `translateY(${dy.toFixed(1)}px)` }, { transform: 'none' }], { duration: 360, easing: ease });
     }
    } else {
     row.animate([
      { opacity: 0, transform: 'translateY(8px) scale(0.985)', filter: 'blur(3px)' },
      { opacity: 1, transform: 'none', filter: 'blur(0)' },
     ], { duration: 280, delay: Math.min(enterIdx++, 10) * 20, easing: ease, fill: 'backwards' });
    }
   }
  }
 }

 buildRow(chat, sidebarIds) {
  const lib = this.list.library;
  const active = chat.id === this.list.chat.activeId && !this.list.calendarOpen;
  const guarded = !!chat.lock, locked = guarded && this.list.chat.isLocked(chat.id);
  const titleText = locked ? veiled(chat.id) : (lib.titleOf(chat) || I18n.t('chat.new'));
  const parent = chat.fork && lib.chat(chat.fork) ? lib.chat(chat.fork) : null;
  const busy = this.list.chat.isBusy(chat.id);
  const splitShown = !!this.list.chat.workspace?.viewOfId(chat.id);
  const canSplit = !!this.list.onSplit && !active && !splitShown;
  const seen = locked ? null : chat.preview;
  const previewText = seen?.text ? `${seen.mine ? `${I18n.t('chat.you')} ` : ''}${seen.text}` : '';

  const row = element('div', 'chats-archive-row');
  row.setAttribute('role', 'listitem');
  row.tabIndex = 0;
  row.dataset.id = chat.id;
  if (active) row.classList.add('is-active');
  if (locked) row.classList.add('is-locked');
  if (busy) row.classList.add('is-busy');
  if (chat.pinned) row.classList.add('is-pinned');
  if (this.confirmId === chat.id) row.classList.add('is-confirming');

  const mark = element('span', 'chats-archive-mark');
  if (guarded) mark.innerHTML = Glyphs.padlock;
  else if (parent) mark.innerHTML = Glyphs.fork;
  else mark.innerHTML = '<span class="chats-archive-dot"></span>';

  const copy = element('div', 'chats-archive-copy');
  const titleLine = element('div', 'chats-archive-title-line');
  const title = element('span', 'chats-archive-title', titleText);
  titleLine.append(title);
  if (parent) {
   const pTitle = lib.isLocked(parent.id) ? I18n.t('chat.locked') : (lib.titleOf(parent) || I18n.t('chat.new'));
   const badge = element('span', 'chats-archive-fork-tag', I18n.t('fork.from', { name: pTitle }));
   titleLine.append(badge);
  }
  copy.append(titleLine);
  if (previewText) copy.append(element('div', 'chats-archive-preview', previewText));

  const right = element('div', 'chats-archive-right');
  if (seen?.photo) {
   const img = element('img', 'chats-archive-photo');
   img.src = seen.photo;
   img.alt = '';
   img.decoding = 'async';
   img.draggable = false;
   right.append(img);
  }
  const time = element('span', 'chats-archive-time', ago(chat.updated || chat.created || Date.now()));
  const actions = element('div', 'chats-archive-actions');
  if (canSplit) {
   const splitBtn = action('chats-archive-act is-split', 'split', Glyphs.split);
   splitBtn.disabled = !!(this.list.chat.workspace && !this.list.chat.workspace.canFit());
   label(splitBtn, I18n.t('split.open'));
   actions.append(splitBtn);
  }
  const pinBtn = action(`chats-archive-act is-pin${chat.pinned ? ' is-on' : ''}`, 'pin', Glyphs.pin);
  label(pinBtn, I18n.t(chat.pinned ? 'chat.unpin' : 'chat.pin'));
  const delBtn = action('chats-archive-act is-delete', 'delete', Glyphs.trash);
  label(delBtn, I18n.t(this.confirmId === chat.id ? 'chat.deleteConfirm' : 'chat.delete'));
  actions.append(pinBtn, delBtn);

  right.append(time, actions);
  row.append(mark, copy, right);
  return row;
 }

 onListClick(event) {
  const btn = event.target.closest('[data-action]');
  const row = event.target.closest('.chats-archive-row');
  if (!row) return;
  const id = row.dataset.id;
  if (btn) {
   event.stopPropagation();
   const act = btn.dataset.action;
   if (act === 'pin') {
    this.list.togglePin(id, btn);
   } else if (act === 'split') {
    this.close();
    this.list.onSplit?.(id);
   } else if (act === 'delete') {
    if (this.confirmId === id) {
     clearTimeout(this.confirmTimer);
     this.confirmId = '';
     this.list.chat.remove(id);
     this.list.library.remove(id);
    } else {
     this.confirmId = id;
     clearTimeout(this.confirmTimer);
     this.confirmTimer = setTimeout(() => { this.confirmId = ''; this.renderList(); }, CONFIRM_TIME);
     this.renderList();
    }
   }
   return;
  }
  this.close();
  this.list.chat.open(id);
 }

 onKey(event) {
  if (event.key === 'Escape' && this.query) {
   event.preventDefault();
   this.query = '';
   this.input.value = '';
   this.clearBtn.hidden = true;
   this.renderList({ animate: true });
   return;
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
   const rows = [...this.scroll.querySelectorAll('.chats-archive-row')];
   if (!rows.length) return;
   event.preventDefault();
   const cur = rows.indexOf(document.activeElement);
   const next = cur < 0
    ? (event.key === 'ArrowDown' ? 0 : rows.length - 1)
    : (cur + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
   rows[next].focus();
   rows[next].scrollIntoView({ block: 'nearest' });
   return;
  }
  if (event.key === 'Enter' && document.activeElement?.classList.contains('chats-archive-row')) {
   event.preventDefault();
   const id = document.activeElement.dataset.id;
   this.close();
   if (id) this.list.chat.open(id);
  }
 }

 syncFades() {
  if (!this.scroll || !this.dialog) return;
  this.dialog.classList.toggle('can-up', this.scroll.scrollTop > 4);
  this.dialog.classList.toggle('can-down', this.scroll.scrollTop + this.scroll.clientHeight < this.scroll.scrollHeight - 4);
 }
}

window.ChatList = ChatList;
})();
