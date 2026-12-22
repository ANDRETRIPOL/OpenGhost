(() => {
'use strict';

// The calendar in small: a card of clear glass that comes out beside the sidebar at a press on its Calendar row, with the
// chat left where it is. On its left, on a pane of its own, the day shown: its date, how many events and tasks it has,
// and its tasks to tick off. On its right, on black, the month and the events to come. The big page (calendar.js) with
// its weeks, hours, dragging and other calendars is one press away and goes back into this.
//
// It has no hand of its own: the page's (calendar-hand.js) opens the card of an entry, takes a new one in words and
// ticks a task off for whichever of the two is on screen (`hand.page`). Its measures are those of the picture it was
// made after, a square of 848: each is a number of `--u` (calendar-peek.css), so it is the same at any size.
const Core = window.CalendarCore;
const Store = window.CalendarStore;
const UI = window.CalendarUI;
const { fmt, format, ICONS, el, t, roll, todayWall, startOf, dayOf, mondayOf, EASE, reduced } = UI;
const SIZE = 456, LEAST = 400, EDGE = 12, GAP = 10, TOP = 44;
// Rows of tasks that fit without scrolling: a day with fewer shows empty places for more.
const PLACES = 4;
// How far ahead the events to come are looked for: near first, the whole year only when there are few.
const NEAR = 45, FAR = 400, COMING = 12;
// How much the wheel turns over the month before it goes to another, and how long until it may again (ms).
const TURN = 60, REST = 260;
// How much of the card can be seen through (calendar-peek.css): past it all is black, and what is behind may stay.
const CLEAR = 0.7;

const svg = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const dots = [[8, 12], [12, 12], [16, 12], [8, 16], [12, 16], [16, 16]].map(([x, y]) => `<rect x="${x - 0.9}" y="${y - 0.9}" width="1.8" height="1.8" rx=".3" fill="currentColor" stroke="none"/>`).join('');
const SIGNS = {
 events: svg(`<rect x="3.5" y="4.5" width="17" height="16" rx="2.2"/><path d="M3.5 8.8h17M8 2.8v3M12 2.8v3M16 2.8v3"/>${dots}`),
 tasks: svg('<rect x="4" y="4.5" width="16" height="16.5" rx="2.2"/><rect x="8.6" y="2.7" width="6.8" height="3.6" rx="1" fill="currentColor" stroke="none"/><path d="M7.8 10.4h8.4M7.8 13.8h8.4M7.8 17.2h5"/>'),
 event: svg('<rect x="3.5" y="4.5" width="17" height="16.5" rx="2.2"/><path d="M3.5 9.2h17M8 2.8v3M16 2.8v3"/><rect x="12.4" y="13" width="4.6" height="4.6" rx=".6" fill="currentColor" stroke="none"/>'),
 alarm: svg('<circle cx="12" cy="13" r="7.6"/><path d="M12 8.8V13l2.8 1.8M4 6.4l3-2.8M20 6.4l-3-2.8"/>'),
 expand: svg('<path d="M13.5 5H19v5.5M19 5l-6 6M10.5 19H5v-5.5M5 19l6-6"/>'),
};
// A task's ring: broken while it waits, whole with a tick once done.
const RING = '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle class="calp-ring-wait" cx="14" cy="14" r="11.6" pathLength="80" stroke-dasharray="6.2 3.8" stroke-dashoffset="3"/><circle class="calp-ring-done" cx="14" cy="14" r="11.6"/><path class="calp-ring-tick" d="M9.2 14.4l3.4 3.4 6.4-7.2" pathLength="1"/></svg>';

const locale = () => (I18n.lang === 'en' ? 'en-US' : I18n.lang);
const utc = day => new Date(Date.UTC(day.y, day.m - 1, day.d));
const say = (day, options) => format({ ...options, timeZone: 'UTC' }, locale()).format(utc(day));
const numberOf = day => Core.dayNumber(day.y, day.m, day.d);
const same = (a, b) => a.y === b.y && a.m === b.m && a.d === b.d;
// The first letter of a name of a day or a count large, where the language writes it small.
const large = text => text.replace(/\p{L}/u, letter => letter.toLocaleUpperCase(I18n.lang));

class CalendarPeek {
 constructor({ page, list = null, main }) {
  Object.assign(this, { page, list, main, hand: page.hand, opened: false, view: 'peek' });
  const now = todayWall();
  this.anchor = { y: now.y, m: now.m, d: now.d };
  this.month = { y: now.y, m: now.m, d: 1 };
  this.build();
  this.hand?.wire(this.body);
  if (this.hand) this.hand.opener = this;
  page.onShrink = () => { const day = Core.dayKey(page.anchor); page.close(); this.open({ at: { day } }); };
  Store.on(() => { if (this.opened) this.render(); });
  // «In 20 min» and the day itself keep up with the clock, but not under an open card.
  setInterval(() => { if (this.opened && !this.hand?.pop) this.render(); }, 30000);
  // A press anywhere else puts it away. Seen before the hand sees it: with a card open the press only closes the card.
  window.addEventListener('pointerdown', event => {
   if (!this.opened || this.hand?.pop || this.hand?.menu) return;
   if (!this.root.contains(event.target) && !event.target.closest?.('.cal-pop, .cal-menu, .cal-reminder, .chats-folder.is-calendar')) this.close();
  }, true);
  document.addEventListener('keydown', event => this.key(event));
  window.addEventListener('resize', () => { if (this.opened) this.place(); });
 }

 build() {
  // Dark whatever the theme, as it is on black: the words in it take the dark theme's colours.
  const root = this.root = el('section', 'calp');
  root.dataset.theme = 'dark';
  root.hidden = true;
  root.tabIndex = -1;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', t('cal.title'));
  this.body = el('div', 'calp-body');

  const pane = el('div', 'calp-pane');
  this.date = el('div', 'calp-date');
  this.weekday = el('div', 'calp-weekday');
  const count = sign => { const line = el('div', 'calp-count'), glyph = el('span', 'calp-sign'), text = el('span'); glyph.innerHTML = SIGNS[sign]; line.append(glyph, text); pane.append(line); return text; };
  pane.append(this.date, this.weekday);
  this.events = count('events');
  this.tasks = count('tasks');
  this.rows = el('div', 'calp-rows');
  pane.append(el('div', 'calp-heading', t('cal.peek.reminders')), this.rows);

  const side = el('div', 'calp-side');
  const tools = el('div', 'calp-tools');
  this.monthName = el('span', 'calp-month');
  const tool = (glyph, label, act) => { const button = el('button', 'calp-tool'); button.type = 'button'; button.innerHTML = glyph; button.title = label; button.setAttribute('aria-label', label); button.addEventListener('click', event => { event.stopPropagation(); act(button); }); return button; };
  this.addButton = tool(ICONS.plus, t('cal.add'), button => this.hand?.quick({ anchor: button, day: this.onToday() ? null : Core.dayKey(this.anchor) }));
  tools.append(this.monthName, tool(ICONS.left, t('cal.prev'), () => this.turn(-1)), tool(ICONS.right, t('cal.next'), () => this.turn(1)), this.addButton, tool(SIGNS.expand, t('cal.peek.expand'), () => this.expand()));
  this.names = el('div', 'calp-names');
  this.grid = el('div', 'calp-grid');
  this.grid.addEventListener('click', event => { const day = event.target.closest('.calp-day')?.dataset.day; if (day) this.show(dayOf(day)); });
  this.coming = el('div', 'calp-coming');
  side.append(tools, this.names, this.grid, this.coming);
  // The wheel over the month goes through the months, one at a turn.
  let sum = 0, until = 0;
  for (const part of [this.names, this.grid]) part.addEventListener('wheel', event => {
   event.preventDefault();
   if (event.timeStamp < until) return;
   sum += event.deltaY || event.deltaX;
   if (Math.abs(sum) < TURN) return;
   this.turn(Math.sign(sum));
   sum = 0;
   until = event.timeStamp + REST;
  }, { passive: false });

  this.body.append(pane, side);
  root.append(this.body);
  document.body.append(root);
 }

 onToday() { return same(this.anchor, todayWall()); }

 // The press on the row: the big page goes away if it is out, otherwise this comes or goes.
 toggle() { if (this.page.opened) this.page.close(); else if (this.opened) this.close(); else this.open(); }

 async open({ at = null } = {}) {
  await Store.ready;
  Store.seedTags([t('cal.tag.work'), t('cal.tag.personal'), t('cal.tag.health'), t('cal.tag.family')]).catch(() => {});
  if (this.page.opened) { this.page.open({ at }); return; }
  const today = todayWall();
  if (at?.day) this.anchor = dayOf(at.day) || this.anchor;
  else if (!this.opened) this.anchor = { y: today.y, m: today.m, d: today.d };
  this.month = { ...this.anchor, d: 1 };
  if (this.hand) this.hand.page = this;
  if (this.opened) { this.render(); if (at?.id) this.hand?.reveal(at); return; }
  this.opened = true;
  clearTimeout(this.leaving);
  this.was = document.activeElement;
  this.list?.calendar?.(true, true);
  this.shown = '';
  this.root.hidden = false;
  this.place();
  this.render();
  this.rows.scrollTop = this.coming.scrollTop = 0;
  this.root.focus({ preventScroll: true });
  for (const run of this.root.getAnimations()) run.cancel();
  // Out from beside the sidebar, growing from its row.
  if (!reduced()) this.root.animate([{ opacity: 0, transform: 'translateX(-26px) scale(0.95)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }], { duration: 420, easing: EASE });
  if (at?.id) requestAnimationFrame(() => this.hand?.reveal(at));
 }

 close() {
  if (!this.opened) return;
  this.opened = false;
  this.hand?.dismiss();
  this.list?.calendar?.(false);
  if (this.root.contains(document.activeElement) && this.was?.isConnected) this.was.focus({ preventScroll: true });
  const under = [...this.under || []];
  this.under = null;
  for (const node of under) node.classList.add('is-closing');
  setTimeout(() => { if (!this.opened) for (const node of under) this.cover(node); }, 240);
  if (reduced()) { this.root.hidden = true; return; }
  const away = this.root.animate([{ opacity: 1, transform: 'none', filter: 'blur(0px)' }, { opacity: 0, transform: 'translateX(-14px) scale(0.97)', filter: 'blur(5px)' }], { duration: 190, easing: 'ease-in', fill: 'forwards' });
  away.finished.then(() => { if (!this.opened) this.root.hidden = true; away.cancel(); }, () => {});
 }

 // To the big page on the same day, and back (`onShrink`).
 expand() {
  const day = Core.dayKey(this.anchor);
  this.close();
  this.page.open({ at: { day } });
 }

 // Beside the sidebar, level with its row; where the sidebar is folded away, in the chat's corner under its buttons.
 // In a low or narrow window it is smaller, and never past the window's edges.
 place() {
  const main = this.main.getBoundingClientRect(), row = this.list?.calendarIcon?.()?.getBoundingClientRect();
  const size = Math.max(Math.min(LEAST, innerWidth - 2 * EDGE), Math.min(SIZE, innerHeight - TOP - EDGE, innerWidth - 2 * EDGE));
  const beside = row?.width && row.right <= main.left + 1;
  const x = Math.max(EDGE, Math.min(main.left + GAP, innerWidth - size - EDGE)), y = beside ? row.top + row.height / 2 - size * 0.14 : main.top + 56;
  const top = Math.max(TOP, Math.min(y, innerHeight - size - EDGE));
  Object.assign(this.root.style, { left: `${Math.round(x)}px`, top: `${Math.round(top)}px`, transformOrigin: `0 ${beside ? Math.round(row.top + row.height / 2 - top) : 0}px` });
  this.root.style.setProperty('--size', `${Math.round(size)}px`);
  this.box = { x: Math.round(x), y: Math.round(top), size: Math.round(size) };
  this.clear();
 }

 // The glass is clear, so the chat's words, its composer and its ghost would be read through it: whatever of the chat
 // lies under the card steps aside there (.is-under-calendar), and only its ground is seen.
 clear() {
  if (!this.opened) return;
  const { x, y, size } = this.box, under = new Set();
  for (const node of document.querySelectorAll('.main > *')) {
   const rect = node.getBoundingClientRect();
   if (!rect.width || rect.right <= x || rect.left >= x + size * CLEAR || rect.bottom <= y || rect.top >= y + size) continue;
   under.add(node);
   for (const [name, value] of [['x', x - rect.left], ['y', y - rect.top], ['width', size * CLEAR], ['height', size]]) node.style.setProperty(`--hole-${name}`, `${value}px`);
   node.classList.remove('is-closing');
   node.classList.add('is-under-calendar');
  }
  for (const node of this.under || []) if (!under.has(node)) this.cover(node);
  this.under = under;
 }

 // Back as it was, and nothing of the hole left on it.
 cover(node) {
  node.classList.remove('is-under-calendar', 'is-closing');
  for (const name of ['x', 'y', 'width', 'height']) node.style.removeProperty(`--hole-${name}`);
 }

 // Another day in the pane; its month comes with it.
 show(day) {
  if (same(day, this.anchor)) return;
  const step = Math.sign(numberOf(day) - numberOf(this.anchor));
  this.anchor = { y: day.y, m: day.m, d: day.d };
  const turned = (day.y - this.month.y) * 12 + day.m - this.month.m;
  this.month = { y: day.y, m: day.m, d: 1 };
  this.rows.scrollTop = this.coming.scrollTop = 0;
  this.render({ step, turned });
 }

 // Another month in the grid; the day in the pane stays.
 turn(step) {
  const m = this.month.m - 1 + step;
  this.month = { y: this.month.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 + 1, d: 1 };
  this.render({ turned: step });
 }

 render({ step = 0, turned = 0 } = {}) {
  if (!this.opened) return;
  const day = this.anchor, now = Date.now(), today = todayWall(), onToday = same(day, today);
  const times = Store.times(startOf(day), startOf(Core.addDays(day, 1)) - 1);
  const events = times.filter(time => time.kind === 'event');
  const own = times.filter(time => time.kind === 'task');
  const undated = onToday ? Store.undated().map(item => Store.time(item, { key: 'undated', start: 0, end: 0, allDay: true, day: '' }, null)) : [];
  const all = [...(onToday ? Store.overdue(now) : []), ...own, ...undated];
  const tasks = [...all.filter(time => !time.done), ...all.filter(time => time.done)];

  this.label(this.date, say(day, { month: 'short', day: 'numeric' }).replace(/\./g, '').toLocaleUpperCase(I18n.lang), step);
  this.label(this.weekday, large(say(day, { weekday: 'long' })), step);
  this.events.textContent = this.counted('cal.brief.events', events.length);
  this.tasks.textContent = this.counted('cal.peek.tasks', tasks.filter(time => !time.done).length);
  this.drawRows(tasks, now, today);
  this.drawMonth(today, turned);
  this.drawComing(day, now, today);
  this.clear();
  if (step && !reduced()) for (const box of [this.rows, this.coming]) box.animate([{ opacity: 0, transform: `translateX(${step * 10}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE });
 }

 counted(key, n) { const text = t(key, { n }); return I18n.lang === 'en' ? large(text) : text; }

 label(node, text, step) {
  const was = node.dataset.text;
  if (was === text) return;
  node.dataset.text = text;
  node.textContent = text;
  if (was && step) roll(node, was, text, step, false);
 }

 drawRows(tasks, now, today) {
  const rows = tasks.map(time => {
   const row = el('div', `calp-row${time.done ? ' is-done' : ''}`);
   this.page.tagNode(row, time);
   const ring = el('button', `cal-ring calp-ring${time.priority ? ` is-p${time.priority}` : ''}${time.done ? ' is-done' : ''}`);
   ring.type = 'button';
   ring.innerHTML = RING;
   ring.setAttribute('aria-label', t(time.done ? 'cal.undone' : 'cal.done'));
   const name = el('div', 'cal-row-title calp-name');
   name.append(el('span', 'cal-strike', time.title));
   name.title = time.title;
   const late = !time.done && time.day && (time.day < Core.dayKey(today) || (!time.allDay && time.start < now));
   const when = !time.day ? t('cal.undated') : time.day < Core.dayKey(today) && !time.repeat && !same(this.anchor, dayOf(time.day)) ? `${t('cal.overdue')} · ${say(dayOf(time.day), { month: 'short', day: 'numeric' })}` : time.allDay ? t('cal.allDay') : fmt.clock(time.start);
   row.append(ring, name, el('div', `calp-when${late ? ' is-late' : ''}`, when));
   return row;
  });
  // Empty places up to what fits, as a paper list has them: a press on one writes there.
  for (let k = rows.length; k < PLACES; k++) {
   const row = el('button', 'calp-row is-empty');
   row.type = 'button';
   row.style.setProperty('--k', k - tasks.length);
   const ring = el('span', 'calp-ring');
   ring.innerHTML = RING;
   row.append(ring, el('div', 'calp-name', t('cal.peek.none')), el('div', 'calp-when', t('cal.peek.write')));
   row.addEventListener('click', event => { event.stopPropagation(); this.hand?.quick({ anchor: ring, day: Core.dayKey(this.anchor), kind: 'task' }); });
   rows.push(row);
  }
  this.fill(this.rows, rows);
 }

 drawMonth(today, turned) {
  const month = this.month, first = mondayOf(month), last = Core.addDays({ y: month.m === 12 ? month.y + 1 : month.y, m: month.m === 12 ? 1 : month.m + 1, d: 1 }, -1);
  const weeks = Math.ceil((numberOf(last) - numberOf(first) + 1) / 7);
  this.monthName.textContent = fmt.month(month);
  this.root.classList.toggle('is-away', month.y !== today.y || month.m !== today.m);
  if (!this.names.childNodes.length) for (let k = 0; k < 7; k++) this.names.append(el('span', '', say(Core.addDays(first, k), { weekday: 'narrow' }).toLocaleUpperCase(I18n.lang)));
  const busy = new Set(Store.times(startOf(first), startOf(Core.addDays(first, weeks * 7)) - 1).filter(time => !time.done).map(time => time.day));
  const drawn = JSON.stringify([month.y, month.m, Core.dayKey(today), [...busy].sort()]);
  if (drawn !== this.shown) {
   this.shown = drawn;
   this.grid.style.setProperty('--weeks', weeks);
   this.grid.replaceChildren(...Array.from({ length: weeks * 7 }, (_, k) => {
    const day = Core.addDays(first, k), key = Core.dayKey(day);
    const cell = el('button', `calp-day${day.m !== month.m ? ' is-out' : ''}${same(day, today) ? ' is-today' : ''}${busy.has(key) ? ' is-busy' : ''}`, String(day.d));
    cell.type = 'button';
    cell.dataset.day = key;
    cell.setAttribute('aria-label', fmt.long(day));
    return cell;
   }));
   if (turned && !reduced()) this.grid.animate([{ opacity: 0, transform: `translateY(${Math.sign(turned) * 12}px)` }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE });
  }
  const on = Core.dayKey(this.anchor);
  for (const cell of this.grid.children) { cell.classList.toggle('is-on', cell.dataset.day === on); cell.setAttribute('aria-pressed', String(cell.dataset.day === on)); }
 }

 // The events from the day shown on. One that repeats is told once, the next time it comes, or every daily one would
 // leave no room for another; on the day itself all are there.
 next(day, now) {
  const from = startOf(day), key = Core.dayKey(day);
  const find = days => {
   const told = new Set(), out = [];
   for (const time of Store.times(from, startOf(Core.addDays(day, days)) - 1).filter(time => time.kind === 'event').sort((a, b) => a.start - b.start)) {
    if (time.end <= Math.max(from, this.onToday() ? now : 0)) continue;
    if (time.repeat && time.day !== key && told.has(time.id)) continue;
    told.add(time.id);
    out.push(time);
    if (out.length === COMING) break;
   }
   return out;
  };
  const near = find(NEAR);
  return near.length >= 3 ? near : find(FAR);
 }

 drawComing(day, now, today) {
  const events = this.next(day, now), nodes = [];
  const name = date => { const gap = numberOf(date) - numberOf(today); return gap === 0 ? t('cal.today') : gap === 1 ? t('cal.tomorrow') : say(date, { month: 'numeric', day: '2-digit' }); };
  let last = '';
  for (const [k, time] of events.entries()) {
   const date = dayOf(time.day), fresh = time.day !== last, first = !k;
   last = time.day;
   const item = el('div', `calp-event${first ? ' is-first' : ''}${fresh ? '' : ' is-same'}`);
   this.page.tagNode(item, time);
   if (first) nodes.push(el('div', 'calp-next', name(date)));
   const sign = el('span', 'calp-sign'), alarm = el('span', 'calp-sign'), title = el('div', 'calp-title');
   sign.innerHTML = SIGNS.event;
   alarm.innerHTML = SIGNS.alarm;
   if (!first && fresh) title.append(el('b', '', name(date)), ' ');
   title.append(time.title);
   title.title = time.title;
   const clock = time.allDay ? t('cal.allDay') : fmt.span(time);
   const going = !time.allDay && fmt.soon(time, now);
   item.append(sign, title, alarm, el('div', 'calp-clock', first || !fresh ? (going ? `${clock} · ${going}` : clock) : `${this.away(numberOf(date) - numberOf(today))} · ${time.allDay ? clock : fmt.clock(time.start)}`));
   nodes.push(item);
  }
  if (!events.length) {
   const none = el('button', 'calp-none');
   none.type = 'button';
   none.append(el('span', '', t('cal.peek.free')), el('span', 'calp-clock', t('cal.add')));
   none.addEventListener('click', event => { event.stopPropagation(); this.hand?.quick({ anchor: none, day: Core.dayKey(day), kind: 'event' }); });
   nodes.push(none);
  }
  this.fill(this.coming, nodes);
 }

 // «In 3 days», «in 2 wk.», «in 1 mo.».
 away(days) {
  const words = new Intl.RelativeTimeFormat(locale(), { style: 'short', numeric: 'always' });
  return days < 14 ? words.format(days, 'day') : days < 30 ? words.format(Math.round(days / 7), 'week') : days < 365 ? words.format(Math.max(1, Math.round(days / 30.4)), 'month') : words.format(Math.round(days / 365), 'year');
 }

 // New lines in a list, which stays where it was scrolled to.
 fill(box, nodes) {
  const top = box.scrollTop;
  box.replaceChildren(...nodes);
  box.scrollTop = top;
 }

 // What the hand asks of the page it works for (calendar-hand.js).
 tagChip(tag) { return this.page.tagChip(tag); }
 layout(...args) { return this.page.layout(...args); }
 go(step) { this.show(Core.addDays(this.anchor, step)); }

 key(event) {
  if (!this.opened || event.defaultPrevented) return;
  if (this.hand?.key(event)) return;
  if (event.key === 'Escape') { event.preventDefault(); this.close(); return; }
  if (event.target.closest?.('input, textarea, [contenteditable="true"]') || event.altKey) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) { event.preventDefault(); Store.takeBack(); return; }
  if (event.ctrlKey || event.metaKey) return;
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
  if (step) { event.preventDefault(); this.go(step); }
  else if (event.key === 'PageUp' || event.key === 'PageDown') { event.preventDefault(); this.turn(event.key === 'PageUp' ? -1 : 1); }
  else if (event.key === 'Home') { event.preventDefault(); this.show(todayWall()); }
  // Any letter starts a new entry, with that letter in the field.
  else if (event.key.length === 1 && /\S/.test(event.key) && !event.target.closest?.('button')) { event.preventDefault(); this.hand?.quick({ anchor: this.addButton, text: event.key, day: this.onToday() ? null : Core.dayKey(this.anchor) }); }
 }
}

window.CalendarPeek = CalendarPeek;
})();
