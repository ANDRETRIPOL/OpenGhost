(() => {
'use strict';

const GAP = 8;
const EDGE = 8;
const FADE = 32;
// After a copy the sign turns into a tick, and the menu goes this long after.
const COPIED = 650;
const SOURCE = '.message.is-assistant :is(.message-content, .message-work)';
// The buttons under a message hold none of its words.
const CHROME = '.message-tools, .message-actions';

class SelectionMenu {
 constructor({ onAsk, onMini, canKeep = null, onKeep = null }) {
  this.onAsk = onAsk;
  this.onMini = onMini;
  // Words of one answer of a comparison can be kept for «Собрать из выделенного» (multi-chat.js).
  this.canKeep = canKeep;
  this.onKeep = onKeep;
  this.range = null;
  this.box = null;
  this.text = '';
  this.down = false;
  this.trimming = false;
  this.raf = 0;
  this.focus = new SelectionFocus();
  const el = this.el = document.createElement('div');
  el.className = 'select-menu';
  el.setAttribute('role', 'toolbar');
  // Copy first, as in the system's own menu: not everyone copies with the keys.
  el.innerHTML = `<button type="button" class="select-menu-button is-copy" data-action="copy"><span class="select-menu-signs">${Glyphs.copy}${Glyphs.check}</span><span>${I18n.t('select.copy')}</span></button>`
   + `<span class="select-menu-divider is-keep" aria-hidden="true"></span>`
   + `<button type="button" class="select-menu-button is-keep" data-action="keep">${window.MultiChat?.ICONS?.fuse || ''}<span>${I18n.t('select.keep')}</span></button>`
   + `<span class="select-menu-divider" aria-hidden="true"></span>`
   + `<button type="button" class="select-menu-button" data-action="ask">${Glyphs.quote}<span>${I18n.t('select.ask')}</span></button>`
   + `<span class="select-menu-divider" aria-hidden="true"></span>`
   + `<button type="button" class="select-menu-button" data-action="mini">${Glyphs.bubble}<span>${I18n.t('select.mini')}</span></button>`;
  this.mini = el.querySelector('[data-action="mini"]');
  this.copy = el.querySelector('[data-action="copy"]');
  this.keepButton = el.querySelector('[data-action="keep"]');
  this.keepDivider = el.querySelector('.select-menu-divider.is-keep');
  this.divider = el.querySelectorAll('.select-menu-divider')[2];
  el.addEventListener('pointerdown', event => event.preventDefault());
  el.addEventListener('click', event => this.onClick(event));
  document.addEventListener('selectionchange', () => {
   const selection = document.getSelection();
   if (!selection.rangeCount || selection.isCollapsed) this.focus.release();
   this.schedule();
  });
  document.addEventListener('pointerdown', event => {
   if (el.contains(event.target)) return;
   this.down = true;
   if (event.pointerType !== 'mouse') { this.letGo(event.target); this.hide(); }
  }, true);
  // Only mousedown knows the click count: the second and third click of a double or triple click just widen the selection.
  document.addEventListener('mousedown', event => {
   if (el.contains(event.target) || event.detail >= 2) return;
   this.letGo(event.target);
   this.hide();
  }, true);
  document.addEventListener('pointerup', () => {
   this.down = false;
   this.schedule();
  }, true);
  // Escape lets the selection go along with the menu and the blur, the same as a click elsewhere.
  document.addEventListener('keydown', event => {
   if (event.key !== 'Escape' || !this.shown) return;
   event.preventDefault();
   this.hide();
   document.getSelection().removeAllRanges();
  }, true);
  // Ctrl+C (Cmd+C on a Mac) over the selected words copies them as the menu's own copy button does: the sign turns
  // into a tick, the selection goes and the menu leaves a moment later. Code 'KeyC' keeps it working in any layout.
  document.addEventListener('keydown', event => {
   if (!this.shown || !this.box || event.isComposing || event.defaultPrevented) return;
   if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
   if (event.code !== 'KeyC' && String(event.key).toLowerCase() !== 'c') return;
   // A field keeps its own keys: words selected in the composer are copied by the page itself.
   if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]:not([contenteditable="false"])')) return;
   event.preventDefault();
   this.copySelection();
  }, true);
  window.addEventListener('resize', () => this.hide());
 }

 get shown() {
  return this.el.classList.contains('is-shown');
 }

 schedule() {
  cancelAnimationFrame(this.raf);
  this.raf = requestAnimationFrame(() => this.update());
 }

 // A selection often runs on past the reply it starts in: a triple click reaches the next block, a quick drag the scrollbar or the composer.
 // What counts is the reply's own text, so the selection is cut back to the reply, unless the overflow takes in another message.
 source(range) {
  const of = node => (node.nodeType === 1 ? node : node.parentElement)?.closest(SOURCE);
  const start = of(range.startContainer), end = of(range.endContainer);
  if (start && start === end) return { box: start, range };
  if (start && end && start.closest('.message') === end.closest('.message')) return { box: start.closest('.message'), range };
  const box = start || end;
  if (!box || (start && end) || this.reaches(range, box)) return null;
  // The cut lands on the reply's first or last letter, not on the reply's box, so the trimmed selection stays inside it.
  const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), inner = document.createRange();
  if (start) {
   let last = null;
   while (texts.nextNode()) last = texts.currentNode;
   if (!last) return null;
   inner.setStart(range.startContainer, range.startOffset);
   inner.setEnd(last, last.length);
  } else {
   const first = texts.nextNode();
   if (!first) return null;
   inner.setStart(first, 0);
   inner.setEnd(range.endContainer, range.endOffset);
  }
  return { box, range: inner };
 }

 // Whether the selection takes in words of any message besides this reply.
 reaches(range, box) {
  const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
   if (!node.data.trim() || box.contains(node) || !range.intersectsNode(node)) continue;
   const holder = node.parentElement;
   if (holder?.closest('.message') && !holder.closest(CHROME)) return true;
  }
  return false;
 }

 update() {
  if (this.down) return;
  const selection = document.getSelection();
  if (!selection.rangeCount || selection.isCollapsed) {
   // The words were let go by the copy itself: the tick still plays out and hide() comes on its own.
   if (this.copying) return;
   this.hide();
   return;
  }
  // A new selection while the tick of a copy still shows starts the menu anew, its copy sign fresh.
  if (this.copying) {
   clearTimeout(this.copying);
   this.copying = null;
   this.copy.classList.remove('is-copied');
  }
  const whole = selection.getRangeAt(0), found = this.source(whole), trimmed = found && found.range !== whole;
  // The selection itself shrinks back to the reply, so the highlight shows just what the menu will quote;
  // the change it makes brings this back round with the trimmed selection. Should it not take, the reply's part is used as it is.
  if (trimmed && !this.trimming) {
   this.trimming = true;
   const inner = found.range, forward = selection.anchorNode === whole.startContainer && selection.anchorOffset === whole.startOffset;
   if (forward) selection.setBaseAndExtent(inner.startContainer, inner.startOffset, inner.endContainer, inner.endOffset);
   else selection.setBaseAndExtent(inner.endContainer, inner.endOffset, inner.startContainer, inner.startOffset);
   return;
  }
  this.trimming = false;
  const text = !found ? '' : trimmed ? found.range.toString().trim() : selection.toString().trim();
  const thread = found?.box.closest('.thread');
  if (!text || !thread) { this.hide(); return; }
  const { box, range } = found;
  this.range = range;
  this.box = box;
  this.text = text;
  this.mini.hidden = this.divider.hidden = !!box.closest('dialog, .mini');
  this.keepButton.hidden = this.keepDivider.hidden = !this.canKeep?.(box);
  if (this.el.parentElement !== thread) {
   this.el.classList.remove('is-shown');
   thread.append(this.el);
  }
  // Hidden, the menu is out of the layout; it has to be shown before it can be measured and placed.
  this.el.classList.add('is-shown');
  if (!this.place()) return;
  this.focus.show(range, box);
 }

 // The menu lives inside the scrolled feed, in its content coordinates, so it travels with the text without any work on scroll.
 place() {
  const thread = this.el.parentElement;
  const rects = [...this.range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0);
  if (!rects.length) { this.hide(); return false; }
  const view = thread.getBoundingClientRect(), first = rects[0], last = rects[rects.length - 1];
  const width = this.el.offsetWidth, height = this.el.offsetHeight;
  let top = first.top - height - GAP;
  const below = top < view.top + FADE;
  if (below) top = last.bottom + GAP;
  this.el.classList.toggle('is-below', below);
  const left = Math.min(Math.max(view.left + EDGE, first.left), view.right - width - EDGE);
  this.el.style.translate = `${Math.round(left - view.left + thread.scrollLeft)}px ${Math.round(top - view.top + thread.scrollTop)}px`;
  return true;
 }

 // A press where no words can be selected (the feed's empty margins and gaps) leaves the browser's selection as it was,
 // so the menu hidden at the press came straight back when the button was let go. While words of a reply are selected, such a press
 // lets the selection go, as Escape does; a press on words changes the selection by itself. The feed's scrollbar keeps
 // it, and a selection outside the replies (a note being formatted) is none of the menu's business.
 letGo(target) {
  if (!(target instanceof Element) || target.closest('.thread-scrollbar')) return;
  if (getComputedStyle(target).userSelect !== 'none') return;
  const selection = document.getSelection();
  if (!selection.rangeCount || selection.isCollapsed || !this.source(selection.getRangeAt(0))) return;
  selection.removeAllRanges();
 }

 hide() {
  clearTimeout(this.copying);
  this.copying = null;
  this.copy.classList.remove('is-copied');
  this.el.classList.remove('is-shown');
  this.range = null;
  this.box = null;
  this.focus.hide();
 }

 // Copied: the words go onto the clipboard, the selection is let go, the sign turns into a tick and the menu leaves a moment later.
 copySelection() {
  const { text, box } = this;
  if (!text || !box) return;
  navigator.clipboard.writeText(text).then(() => {
   if (this.box !== box) return;
   this.copy.classList.add('is-copied');
   clearTimeout(this.copying);
   this.copying = setTimeout(() => this.hide(), COPIED);
   document.getSelection()?.removeAllRanges();
  }, () => {});
 }

 onClick(event) {
  const button = event.target.closest('[data-action]');
  if (!button || !this.box) return;
  const { text } = this;
  // Copied: the sign turns into a tick and the menu goes a moment later.
  if (button.dataset.action === 'copy') {
   this.copySelection();
   return;
  }
  // The words kept are marked where they stand, so the range is taken before the selection goes.
  const range = this.range?.cloneRange();
  this.hide();
  document.getSelection().removeAllRanges();
  if (button.dataset.action === 'keep') this.onKeep?.(text, box, range);
  else if (button.dataset.action === 'ask') this.onAsk(text, box);
  else this.onMini(text, box);
 }
}

window.SelectionMenu = SelectionMenu;
})();
