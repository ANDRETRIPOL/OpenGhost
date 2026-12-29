(() => {
'use strict';

// A chat taken by its row in the sidebar (chat-list.js) and carried: into another folder of the list, or over the chat to
// be opened beside it (split-view.js). The row's words come off as a small card that follows the pointer on a spring and
// leans into its way. The folder under it takes the list's own highlight round the whole of it and opens its sign; let
// go, the card flies to the chat's new place and becomes its row there. Let go nowhere, it goes back to where it was.
const START = 6;
const FOLLOW = [560, 40], TURN = [240, 24], SIZE = [420, 34];
const LEAN = { most: 5, per: 0.0055 };
const FLY = { least: 380, most: 620, perPx: 0.55, arc: 0.1, archMost: 26, blend: 0.62 };
// Near an end of the list it scrolls by itself, the faster the nearer: `edge` px, at most `speed` px a second.
const ROLL = { edge: 46, speed: 620 };
const WIDTH = 236;
// Once off its row the card slips from under the hand and hangs beside it, so that what it is held over is seen.
const HANG = { x: -16, y: -18 }, SLIP = [200, 27];
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const mix = (from, to, k) => from + (to - from) * k;
// Off softly and to rest softly, most of the way in the first half.
const ease = k => 1 - (1 - k ** 1.35) ** 3.2;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function spring(s, goal, [k, c], dt) {
 const steps = Math.max(1, Math.ceil(dt / 0.006)), h = dt / steps;
 for (let i = 0; i < steps; i++) { s[1] += ((goal - s[0]) * k - s[1] * c) * h; s[0] += s[1] * h; }
}

class ChatDrag {
 // `list`: the ChatList whose rows are carried.
 constructor(list) {
  this.list = list;
  this.pressed = null;
  this.held = null;
  this.landing = null;
  this.move = this.move.bind(this);
  this.up = this.up.bind(this);
  this.key = this.key.bind(this);
  this.cancel = this.cancel.bind(this);
  this.frame = this.frame.bind(this);
  list.list.addEventListener('pointerdown', event => this.press(event));
 }

 get on() { return !!this.held; }

 get split() { return this.list.chat.workspace; }

 press(event) {
  if (event.button !== 0 || !event.isPrimary || event.pointerType === 'touch' || this.held) return;
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.target.closest('[data-action], .chat-rename')) return;
  const row = event.target.closest('.chat-row:not(.is-draft)');
  if (!row?.dataset.id) return;
  this.landing?.end();
  // The press takes the keyboard to the row; carried and let go, the chat gives it back to where it was.
  this.pressed = { id: row.dataset.id, x: event.clientX, y: event.clientY, pointer: event.pointerId, focus: document.activeElement };
  this.listen(true);
 }

 listen(on) {
  const way = on ? 'addEventListener' : 'removeEventListener';
  window[way]('pointermove', this.move, true);
  window[way]('pointerup', this.up, true);
  window[way]('pointercancel', this.cancel, true);
  window[way]('blur', this.cancel);
  window[way]('keydown', this.key, true);
 }

 move(event) {
  const pressed = this.pressed;
  if (!pressed || event.pointerId !== pressed.pointer) return;
  // The button came up where the window could not hear it.
  if (!(event.buttons & 1)) { this.cancel(); return; }
  this.x = event.clientX;
  this.y = event.clientY;
  if (!this.held) {
   if (Math.hypot(this.x - pressed.x, this.y - pressed.y) < START) return;
   if (!this.lift()) { this.drop(); return; }
  }
  event.preventDefault();
  this.aim();
 }

 // Esc puts the chat back, and does nothing else: no agent is stopped by it.
 key(event) {
  if (event.key !== 'Escape' || !this.held) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  this.cancel();
 }

 // The card comes off its row. → false when this chat can go nowhere.
 lift() {
  const { id, x, y, pointer } = this.pressed, item = this.list.rows.get(id), can = this.list.canCarry(id);
  if (!item?.row.isConnected || item.editing || (!can.folder && !can.split)) return false;
  const row = item.row, box = row.getBoundingClientRect(), width = Math.min(WIDTH, box.width);
  const card = document.createElement('div');
  card.className = 'chat-carry';
  card.setAttribute('aria-hidden', 'true');
  card.innerHTML = '<span class="chat-carry-mark"></span><span class="chat-carry-body"><span class="chat-carry-to"><span><i></i><b></b></span></span></span>';
  card.firstChild.innerHTML = Glyphs.bubble;
  const title = item.title.cloneNode(true);
  title.classList.add('chat-carry-title');
  card.children[1].prepend(title);
  card.style.width = `${width}px`;
  // One clear sheet over the page holds the hand's cursor: a rule for everything on the page made all of it be styled anew.
  const hand = document.createElement('div');
  hand.className = 'chat-carry-hand';
  document.body.append(hand, card);
  // Where the pointer holds the card: where it took the row, but on the card, which may be narrower.
  const hold = { x: [clamp(x - box.left, 14, width - 24), 0], y: [y - box.top, 0] };
  this.held = { id, row, can, card, hand, width, hold, target: null, x: [box.left, 0], y: [box.top, 0], turn: [0, 0], size: [1, 0], last: performance.now() };
  row.classList.add('is-carried');
  this.list.root.classList.add('is-carrying');
  this.list.hover(null, true);
  if (can.split) this.split.beginDrag(id);
  try { this.list.list.setPointerCapture(pointer); } catch {}
  if (!reducedMotion()) card.animate([{ boxShadow: '0 0 0 rgba(0, 0, 0, 0)', opacity: 0.4 }, {}], { duration: 200, easing: 'ease-out' });
  this.draw();
  this.raf = requestAnimationFrame(this.frame);
  return true;
 }

 // What lies under the pointer: a folder the chat can go to, the room for a chat beside, or nothing.
 aim() {
  const held = this.held;
  if (!held) return;
  const beside = held.can.split && !!this.split.overDrag(this.x, this.y);
  this.point(beside ? { beside } : this.folderAt(this.x, this.y));
 }

 folderAt(x, y) {
  const held = this.held, room = this.room();
  if (!held.can.folder || x < room.left || x > room.right || y < room.top || y > room.bottom) return null;
  // Between two folders there is a gap: the nearest one counts.
  for (const dy of [0, -8, 8]) {
   const group = document.elementsFromPoint(x, y + dy)[1]?.closest('.chats-folder')?.__group;
   if (group) return this.list.takesChat(group, held.id) ? { group } : null;
  }
  return null;
 }

 room() {
  return (this.list.root.querySelector('.chats-scroll') || this.list.root).getBoundingClientRect();
 }

 point(target) {
  const held = this.held, was = held.target;
  if (was?.group === target?.group && !!was?.beside === !!target?.beside) return;
  was?.group?.section.classList.remove('is-taking');
  held.target = target;
  const { group } = target || {}, refused = !!group && held.can.busy;
  if (group && !refused) group.section.classList.add('is-taking');
  this.list.hover(group && !refused ? group.section : null, true);
  held.card.classList.toggle('is-over', !!target);
  held.card.classList.toggle('is-refused', refused);
  if (!target) return;
  const to = held.card.querySelector('.chat-carry-to');
  to.querySelector('i').innerHTML = target.beside ? Glyphs.split : group.home ? Glyphs.bubble : Glyphs.folder;
  to.querySelector('b').textContent = target.beside ? I18n.t('split.open') : refused ? I18n.t('chat.moveBusy') : group.name.textContent;
 }

 frame(now) {
  const held = this.held;
  if (!held) return;
  const dt = clamp((now - held.last) / 1000, 0, 0.032);
  held.last = now;
  const { hold, card } = held;
  if (reducedMotion()) { hold.x = [HANG.x, 0]; hold.y = [HANG.y, 0]; }
  else { spring(hold.x, HANG.x, SLIP, dt); spring(hold.y, HANG.y, SLIP, dt); }
  // It stays whole in the window.
  const goal = { x: Math.min(this.x - hold.x[0], innerWidth - held.width - 10), y: Math.min(this.y - hold.y[0], innerHeight - card.offsetHeight - 10) };
  if (reducedMotion()) { held.x = [goal.x, 0]; held.y = [goal.y, 0]; }
  else {
   spring(held.x, goal.x, FOLLOW, dt);
   spring(held.y, goal.y, FOLLOW, dt);
   spring(held.turn, clamp(held.x[1] * LEAN.per, -LEAN.most, LEAN.most), TURN, dt);
   spring(held.size, held.target && !card.classList.contains('is-refused') ? 0.96 : 1.02, SIZE, dt);
  }
  this.roll(dt);
  if (held.target?.group) this.list.wake();
  this.draw();
  this.raf = requestAnimationFrame(this.frame);
 }

 draw() {
  const { card, x, y, turn, size } = this.held;
  card.style.transformOrigin = '0 0';
  card.style.transform = `translate(${x[0].toFixed(2)}px, ${y[0].toFixed(2)}px) rotate(${turn[0].toFixed(2)}deg) scale(${size[0].toFixed(3)})`;
 }

 roll(dt) {
  const scroller = this.list.root.querySelector('.chats-scroll');
  if (!scroller || !this.held.can.folder) return;
  const room = scroller.getBoundingClientRect();
  if (this.x < room.left || this.x > room.right) return;
  const up = clamp((room.top + ROLL.edge - this.y) / ROLL.edge, 0, 1), down = clamp((this.y - room.bottom + ROLL.edge) / ROLL.edge, 0, 1);
  if (!up && !down) return;
  // Less than a pixel a frame would be lost: what is left over is kept for the next one.
  this.over = (this.over || 0) + (down ** 2 - up ** 2) * ROLL.speed * dt;
  const step = Math.trunc(this.over);
  if (!step) return;
  this.over -= step;
  const was = scroller.scrollTop;
  scroller.scrollTop += step;
  if (scroller.scrollTop !== was) this.aim();
 }

 up(event) {
  if (this.pressed && event.pointerId !== this.pressed.pointer) return;
  if (!this.held) { this.drop(); return; }
  this.x = event.clientX;
  this.y = event.clientY;
  this.aim();
  // The press ends in a click on what lies under it: this one opens nothing.
  const quiet = click => { click.preventDefault(); click.stopImmediatePropagation(); };
  window.addEventListener('click', quiet, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', quiet, true), 0);
  const { id, target, can } = this.held, held = this.drop();
  if (target?.beside) { this.vanish(held); this.list.onSplit(id); return; }
  if (target?.group && !can.busy && this.list.moveTo(id, target.group.home ? null : { path: target.group.path, name: target.group.name.textContent })) this.land(held, target.group);
  else this.land(held, null);
 }

 cancel() {
  const held = this.drop();
  if (held) this.land(held, null);
 }

 // Lets go of everything but the card, which is still to fly. → what was held.
 drop() {
  const held = this.held, { pointer, focus } = this.pressed || {};
  this.listen(false);
  this.held = this.pressed = null;
  this.over = 0;
  cancelAnimationFrame(this.raf);
  if (!held) return null;
  if (document.activeElement === held.row) {
   held.row.blur();
   if (focus?.isConnected && focus !== document.body && focus !== held.row) focus.focus({ preventScroll: true });
  }
  held.target?.group?.section.classList.remove('is-taking');
  this.list.root.classList.remove('is-carrying');
  held.hand.remove();
  this.list.hover(null, true);
  this.split?.endDrag();
  try { this.list.list.releasePointerCapture(pointer); } catch {}
  return held;
 }

 // Beside the chat: the card melts into the room it was let go over.
 vanish({ row, card }) {
  row.classList.remove('is-carried');
  const gone = () => card.remove();
  if (reducedMotion()) { gone(); return; }
  card.animate([{ opacity: 1, filter: 'blur(0px)', scale: '1' }, { opacity: 0, filter: 'blur(8px)', scale: '1.12' }], { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }).finished.then(gone, gone);
 }

 // The card flies to the chat's row, wherever that is by now, and turns into it. In a folder that does not show the row
 // (a pinned chat stands above the folders) it goes into the folder's sign instead, which gives a nod.
 land(held, group) {
  const { id, card, x, y, turn, size, width } = held, row = this.list.rows.get(id)?.row;
  held.row.classList.remove('is-carried');
  if (reducedMotion()) { card.remove(); return; }
  const home = row?.isConnected && (!group || group.section.contains(row)) ? row : null, sign = group?.section.querySelector('.chats-folder-icon');
  if (!home && !sign) { this.vanish(held); return; }
  if (home) {
   // The card is the row until it lands: the row waits unseen, and does not fly by itself (flip).
   for (const motion of home.getAnimations()) motion.cancel();
   home.style.opacity = '0';
   home.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  card.classList.remove('is-over', 'is-refused');
  card.classList.add('is-landing');
  const from = { x: x[0], y: y[0], turn: turn[0], size: size[0], height: card.offsetHeight }, first = (home || sign).getBoundingClientRect();
  const time = clamp(FLY.least + Math.hypot(first.left - from.x, first.top - from.y) * FLY.perPx, FLY.least, FLY.most), start = performance.now();
  const arch = Math.min(FLY.archMost, Math.abs(first.top - from.y) * FLY.arc);
  card.style.transformOrigin = home ? '0 0' : '50% 50%';
  let raf = 0;
  const end = () => {
   cancelAnimationFrame(raf);
   clearTimeout(late);
   if (this.landing?.card === card) this.landing = null;
   card.remove();
   if (home) home.style.opacity = '';
  };
  const step = now => {
   const part = clamp((now - start) / time, 0, 1), k = clamp(ease(part), 0, 1), fade = clamp((part - FLY.blend) / (1 - FLY.blend), 0, 1);
   const goal = (home || sign).getBoundingClientRect(), room = this.room();
   if (home && !home.isConnected) { end(); return; }
   const wide = home ? mix(width, goal.width, k) : width, high = home ? mix(from.height, goal.height, k) : from.height;
   // Into the sign it goes by its middle, growing small.
   const to = home ? { x: goal.left, y: clamp(goal.top, room.top - high, room.bottom) } : { x: goal.left + goal.width / 2 - width / 2, y: goal.top + goal.height / 2 - from.height / 2 };
   card.style.width = `${wide.toFixed(2)}px`;
   card.style.height = `${high.toFixed(2)}px`;
   card.style.transform = `translate(${mix(from.x, to.x, k).toFixed(2)}px, ${(mix(from.y, to.y, k) - Math.sin(Math.PI * k) * arch).toFixed(2)}px) rotate(${mix(from.turn, 0, k).toFixed(2)}deg) scale(${mix(from.size, home ? 1 : 0.16, k).toFixed(3)})`;
   card.style.opacity = (1 - fade).toFixed(3);
   if (home) home.style.opacity = fade.toFixed(3);
   if (part < 1) { raf = requestAnimationFrame(step); return; }
   end();
   if (!home) sign.animate([{ transform: 'none' }, { transform: 'scale(1.22)' }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(0.34, 1.3, 0.64, 1)' });
   else home.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  // A window out of sight draws no frames: the row must not stay unseen for that.
  const late = setTimeout(end, time + 400);
  this.landing = { card, end };
  raf = requestAnimationFrame(step);
 }
}

window.ChatDrag = ChatDrag;
})();
