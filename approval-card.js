(() => {
'use strict';

// The card that asks before the agent acts. It leads with what the step is for in plain words, says what it does to the
// computer (worked out by the app, so a harmless-sounding sentence can't hide a deletion) and where, and keeps the
// command or the changes one click away. Opening them once keeps them open on the next cards.
const PREVIEW_LINES = 14;
const LEAVE = { duration: 300, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' };
const REVEAL = { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const ICONS = { command: 'terminal', file: 'file', web: 'globe', calendar: 'calendar', mcp: 'mcp' };
const PLACES = { folder: 'folder', file: 'file', site: 'globe' };
const MAX_PLACES = 3;
const KEY = 'openghost.approval.details';
// A rule: a moment, and what then happens.
const RULE_GLYPH = '<svg class="approval-rule-glyph" viewBox="26.6 30 60 60" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="43" cy="60" r="7"/><path d="M50 60h28"/><path d="M69 51l9 9-9 9"/></svg>';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const remembered = () => { try { return localStorage.getItem(KEY) === 'open'; } catch { return false; } };
const remember = open => { try { localStorage.setItem(KEY, open ? 'open' : 'closed'); } catch {} };

function element(tag, className, text) {
 const el = document.createElement(tag);
 el.className = className;
 if (text !== undefined) el.textContent = text;
 return el;
}

// Each piece of the card takes its place in the order of its --i, the way the model confirm comes in.
function staged(el, i) {
 el.style.setProperty('--i', i);
 return el;
}

function lines(text, sign, className) {
 const all = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
 const shown = all.slice(0, PREVIEW_LINES).map(line => {
  const row = element('div', `approval-line ${className}`);
  row.append(element('span', 'approval-sign', sign), element('span', 'approval-text', line || ' '));
  return row;
 });
 if (all.length > PREVIEW_LINES) shown.push(element('div', 'approval-more', I18n.t('approve.more', { count: all.length - PREVIEW_LINES })));
 return shown;
}

function headline(text) {
 const title = element('p', 'approval-title');
 text.split(/(\s+)/).forEach((part, k) => title.append(part.trim() ? staged(element('span', 'approval-word', part), k / 2) : part));
 return title;
}

function place({ kind, label, title }) {
 const chip = element('span', `approval-place is-${kind}`);
 chip.innerHTML = Glyphs[PLACES[kind]] || '';
 chip.append(element('span', 'approval-place-name', label));
 chip.title = title;
 return chip;
}

class ApprovalCard {
 constructor(info) {
  this.info = info;
  this.settled = false;
  this.answer = new Promise(resolve => { this.resolve = resolve; });
  const el = this.el = element('div', `approval is-${info.kind} is-${info.effect || 'run'}`);
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', info.title);

  const icon = element('span', 'approval-icon');
  icon.innerHTML = Glyphs[ICONS[info.kind] || 'terminal'];
  const main = element('div', 'approval-main');
  main.append(headline(info.title));
  const meta = element('div', 'approval-meta');
  let k = 0;
  // A step a rule of the user's asks about says which rule (rules.js): it asks every time, so it has no "always".
  if (info.rule) {
   const chip = staged(element('span', 'approval-effect is-rule'), k++);
   chip.innerHTML = RULE_GLYPH;
   chip.append(element('span', 'approval-rule-name', I18n.t('approve.rule', { name: info.rule })));
   meta.append(chip);
  }
  if (info.badge && info.effect) meta.append(staged(element('span', 'approval-effect', I18n.t(`approve.effect.${info.effect}`)), k++));
  const places = info.places || [];
  for (const item of places.slice(0, MAX_PLACES)) meta.append(staged(place(item), k++));
  if (places.length > MAX_PLACES) meta.append(staged(element('span', 'approval-effect is-count', `+${places.length - MAX_PLACES}`), k++));
  if (info.quote) meta.append(staged(element('span', 'approval-quote', info.quote), k++));
  if (meta.childElementCount) main.append(meta);
  const head = element('div', 'approval-head');
  head.append(icon, main);
  el.append(head);

  const inner = element('div', 'approval-details-inner');
  if (info.code) inner.append(element('pre', 'approval-code', info.code));
  if (info.removed || info.added) {
   const diff = element('div', 'approval-diff');
   if (info.removed) diff.append(...lines(info.removed, '−', 'is-removed'));
   if (info.added) diff.append(...lines(info.added, info.removed ? '+' : '', info.removed ? 'is-added' : 'is-new'));
   inner.append(diff);
  }

  const foot = element('div', 'approval-foot');
  if (inner.childElementCount && info.reveal) {
   this.details = element('div', 'approval-details');
   this.details.append(inner);
   el.append(this.details);
   this.reveal = staged(element('button', 'approval-reveal'), 0);
   this.reveal.type = 'button';
   this.reveal.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.6l3 3 3-3"/></svg>';
   this.reveal.prepend(element('span', 'approval-reveal-label'));
   this.reveal.addEventListener('click', () => this.open(!this.el.classList.contains('is-open'), true));
   this.revealKey = info.reveal;
   foot.append(this.reveal);
   this.open(remembered(), false);
  }
  this.deny = staged(element('button', 'approval-button is-deny', I18n.t('approve.deny')), 1);
  this.allow = staged(element('button', 'approval-button is-allow', I18n.t('approve.allow')), 2);
  this.deny.type = this.allow.type = 'button';
  this.deny.addEventListener('click', () => this.settle('deny'));
  this.allow.addEventListener('click', () => this.settle('allow'));
  if (info.always?.save) {
   this.saveAlways = info.always.save;
   this.always = staged(element('button', 'approval-button is-always', I18n.t('approve.always')), 2);
   this.always.type = 'button';
   this.always.title = info.always.hint;
   this.hint = element('p', 'approval-hint', info.always.hint);
   this.hint.id = `approval-scope-${++ApprovalCard.next}`;
   this.always.setAttribute('aria-describedby', this.hint.id);
   this.allow.style.setProperty('--i', 3);
   this.always.addEventListener('click', () => this.chooseAlways());
  }
  const actions = element('div', 'approval-actions');
  actions.append(this.deny, ...(this.always ? [this.always] : []), this.allow);
  foot.append(actions);
  el.append(foot);
  if (this.hint) el.append(this.hint);
 }

 async chooseAlways() {
  if (this.settled || this.saving) return;
  this.saving = true;
  this.el.setAttribute('aria-busy', 'true');
  for (const button of [this.deny, this.allow, this.always]) button.disabled = true;
  this.always.textContent = I18n.t('approve.saving');
  try {
   await this.saveAlways();
   this.settle('allow');
  } catch {
   if (!this.settled) {
    this.error ||= element('p', 'approval-error');
    this.error.setAttribute('role', 'alert');
    this.error.textContent = I18n.t('approve.saveFailed');
    this.el.append(this.error);
   }
  } finally {
   this.saving = false;
   this.el.removeAttribute('aria-busy');
   this.always.textContent = I18n.t('approve.always');
   if (!this.settled) for (const button of [this.deny, this.allow, this.always]) button.disabled = false;
  }
 }

 // The command or the changes unfold under the headline, and the choice is kept for the next cards.
 open(open, animate) {
  const box = this.details, el = this.el;
  el.classList.toggle('is-open', open);
  this.reveal.setAttribute('aria-expanded', String(open));
  this.reveal.firstChild.textContent = I18n.t(`approve.${open ? 'hide' : 'show'}.${this.revealKey}`);
  if (!animate) { box.hidden = !open; return; }
  remember(open);
  if (reducedMotion()) { box.hidden = !open; return; }
  const from = box.hidden ? 0 : box.offsetHeight;
  box.hidden = false;
  const to = open ? box.scrollHeight : 0;
  for (const animation of box.getAnimations({ subtree: true })) animation.cancel();
  box.animate([{ height: `${from}px` }, { height: `${to}px` }], REVEAL).finished.then(() => {
   if (!el.classList.contains('is-open')) box.hidden = true;
  }, () => {});
  box.firstChild.animate(open
   ? [{ opacity: 0, filter: 'blur(4px)', transform: 'translateY(-6px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }]
   : [{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(4px)' }], { ...REVEAL, duration: open ? REVEAL.duration : 220 });
 }

 settle(value) {
  if (this.settled) return;
  this.settled = true;
  this.el.classList.add('is-answered');
  this.el.classList.toggle('is-allowed', value === 'allow');
  this.deny.disabled = this.allow.disabled = true;
  if (this.always) this.always.disabled = true;
  if (this.reveal) this.reveal.disabled = true;
  this.resolve(value);
 }

 dismiss() {
  const el = this.el;
  if (!el.isConnected) return;
  if (reducedMotion()) { el.remove(); return; }
  el.style.overflow = 'hidden';
  el.animate([
   { height: `${el.offsetHeight}px`, opacity: 1, transform: 'none', filter: 'blur(0)' },
   { height: '0px', marginTop: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0, transform: 'scale(0.97)', filter: 'blur(4px)' },
  ], LEAVE).finished.then(() => el.remove(), () => el.remove());
 }
}

// The cards that ask before the agent acts stand in the composer's place, as the agent's questions do (ask-card.js):
// the composer grows into the card in hand, the cards waiting after it show their edges behind it, and each answered
// card is drawn off the deck as the next one comes up. With none left the composer is itself again. A chat left and
// come back to shows its cards as they stood.
const MORPH = { duration: 460, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const RISE = { duration: 520, easing: 'cubic-bezier(0.3, 1.25, 0.5, 1)' };
const OFF = { duration: 340, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'forwards' };
const UNDER = [null, { y: -10, scale: 0.955, opacity: 1 }, { y: -19, scale: 0.91, opacity: 0.6 }];
const pose = at => at ? `translateY(${at.y}px) scale(${at.scale})` : 'none';
// Asked while the composer is still a question's card, the deck waits for it to be the composer again.
const AFTER_ASK = 340;
const PILL_IN = { duration: 320, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const PILL_OUT = { duration: 180, easing: 'ease-in', fill: 'forwards' };
const CHEV_UP = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 7.5 6 4l3.5 3.5"/></svg>';
const CHEV_DOWN = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg>';

class ApprovalDeck {
 constructor(host) {
  this.host = host;
  this.input = host.querySelector('.composer-input');
  this.root = null;
  this.deck = null;
  this.card = null;
  this.deferBtn = null;
  this.pill = null;
  this.deferredCards = new WeakSet();
  this.expandedCards = new WeakSet();
  this.lastFirst = null;
  this.plates = [];
  this.list = [];
  this.timer = 0;
  // The deck on its way out, while the composer comes back: a card asked for meanwhile takes its place at once.
  this.closing = null;
 }

 hasDraft() {
  if (this.input?.value.trim()) return true;
  const files = this.host.querySelector('.attachments-row');
  return !!(files && files.childElementCount > 0);
 }

 resetCard(card) {
  if (!card?.el) return;
  for (const animation of card.el.getAnimations({ subtree: true })) animation.cancel();
  card.el.classList.remove('is-leaving');
  card.el.style.removeProperty('height');
  card.el.style.removeProperty('overflow');
 }

 clearClosing() {
  if (!this.closing) return;
  this.closing.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
  this.closing.remove();
  this.closing = null;
  if (!this.root) this.host.classList.remove('is-approving');
 }

 // The cards of the chat on screen still waiting, in the order they came; the first is in hand.
 // If the user already has text or attachments in the composer, keep the composer unobstructed and show a waiting
 // banner above it instead until they click to review or send their message.
 show(cards) {
  const list = cards.filter(card => !card.settled);
  this.list = list;
  clearTimeout(this.timer);
  if (!list.length) {
   this.lastFirst = null;
   this.hidePill();
   this.hide();
   return;
  }
  const first = list[0], switched = first !== this.lastFirst;
  this.lastFirst = first;
  if (this.host.classList.contains('is-asking')) { this.timer = setTimeout(() => this.show(this.list), AFTER_ASK); return; }
  const draft = this.hasDraft();
  if (switched && !draft) this.deferredCards.delete(first);
  const keepDeferred = this.deferredCards.has(first) || draft;
  if (!this.expandedCards.has(first) && keepDeferred && (!this.root || switched)) {
   this.deferredCards.add(first);
   this.clearClosing();
   if (this.root) this.hide(true);
   this.showPill(list);
   return;
  }
  this.hidePill(true);
  if (!this.root) this.open(first);
  else if (this.card !== first) this.next(first);
  this.syncDeferButton();
  this.stack(this.root && this.card === first);
 }

 showPill(list) {
  const first = list[0], info = first?.info || {};
  const effect = info.effect || 'run', kind = info.kind || 'command';
  const fresh = !this.pill;
  let pill = this.pill;
  if (!pill) {
   pill = this.pill = element('button', 'approval-pill');
   pill.type = 'button';
   pill.innerHTML = `
    <span class="approval-pill-icon" aria-hidden="true"></span>
    <span class="approval-pill-body">
     <span class="approval-pill-label"></span>
     <span class="approval-pill-title"></span>
    </span>
    <span class="approval-pill-action"><span class="approval-pill-cta"></span>${CHEV_UP}</span>`;
   pill.addEventListener('click', () => this.expand());
   this.host.append(pill);
  }
  pill.className = `approval-pill is-${kind} is-${effect}`;
  pill.querySelector('.approval-pill-icon').innerHTML = Glyphs[ICONS[kind] || 'terminal'] || '';
  const label = list.length > 1 ? I18n.t('approve.waiting.many', { count: list.length }) : I18n.t('approve.waiting');
  pill.querySelector('.approval-pill-label').textContent = label;
  pill.querySelector('.approval-pill-title').textContent = info.title || '';
  pill.querySelector('.approval-pill-cta').textContent = I18n.t('approve.waiting.open');
  pill.setAttribute('aria-label', info.title ? `${label}: ${info.title}` : label);
  this.host.__updateSpace?.();
  if (fresh && !reducedMotion()) {
   pill.animate([
    { opacity: 0, transform: 'translateY(8px) scale(0.97)', filter: 'blur(4px)' },
    { opacity: 1, transform: 'none', filter: 'blur(0)' },
   ], PILL_IN);
  }
 }

 hidePill(instant = false) {
  const pill = this.pill;
  if (!pill) return;
  this.pill = null;
  if (instant || reducedMotion()) {
   pill.remove();
   this.host.__updateSpace?.();
   return;
  }
  pill.classList.add('is-leaving');
  pill.style.pointerEvents = 'none';
  this.host.__updateSpace?.();
  const done = () => { pill.remove(); this.host.__updateSpace?.(); };
  pill.animate([
   { opacity: 1, transform: 'none', filter: 'blur(0)' },
   { opacity: 0, transform: 'translateY(6px) scale(0.97)', filter: 'blur(3px)' },
  ], PILL_OUT).finished.then(done, done);
 }

 expand() {
  if (!this.list.length) return;
  const first = this.list[0];
  this.deferredCards.delete(first);
  this.expandedCards.add(first);
  if (this.host.classList.contains('is-asking')) { this.timer = setTimeout(() => this.show(this.list), AFTER_ASK); return; }
  this.hidePill(true);
  if (!this.root) this.open(first);
  else if (this.card !== first) this.next(first);
  this.syncDeferButton();
  this.stack(this.root && this.card === first);
 }

 defer() {
  if (!this.list.length) return;
  const first = this.list[0];
  this.deferredCards.add(first);
  this.expandedCards.delete(first);
  this.hide(true);
  this.showPill(this.list);
  this.input?.focus({ preventScroll: true });
 }

 syncDeferButton() {
  if (!this.root) return;
  const can = this.hasDraft();
  this.root.classList.toggle('can-defer', can);
  if (this.deferBtn) this.deferBtn.hidden = !can;
 }

 open(card) {
  const host = this.host, from = host.offsetHeight;
  this.clearClosing();
  this.resetCard(card);
  const root = this.root = element('div', 'approvals');
  this.deck = element('div', 'approvals-deck');
  const deferBtn = this.deferBtn = element('button', 'approval-defer');
  deferBtn.type = 'button';
  deferBtn.innerHTML = CHEV_DOWN;
  deferBtn.title = I18n.t('approve.waiting.back');
  deferBtn.setAttribute('aria-label', I18n.t('approve.waiting.back'));
  deferBtn.hidden = !this.hasDraft();
  deferBtn.addEventListener('click', () => this.defer());
  root.addEventListener('keydown', event => {
   if (event.key === 'Escape' && this.hasDraft()) {
    event.preventDefault();
    event.stopPropagation();
    this.defer();
   }
  });
  root.append(this.deck, deferBtn);
  host.classList.add('is-approving');
  host.append(root);
  this.card = card;
  this.deck.append(card.el);
  this.plates = [];
  this.syncDeferButton();
  if (reducedMotion()) return;
  // The composer's own box grows into the card; the card's pieces come in one after another, by their own motion.
  card.el.animate([{ height: `${from}px` }, { height: `${card.el.offsetHeight}px` }], MORPH);
 }

 // The card in hand was answered (or the chat's cards changed): an answered card is drawn off to the side, and the next
 // comes up from behind it. Switching to another chat swaps immediately so the left-behind card never keeps a forwards-filled
 // opacity: 0 animation when that chat is reopened.
 next(card) {
  const old = this.card, deck = this.deck, from = deck.offsetHeight;
  this.card = card;
  this.resetCard(card);
  if (reducedMotion() || !old || !old.settled) {
   if (old) { this.resetCard(old); old.el.remove(); }
   deck.append(card.el);
   return;
  }
  old.el.classList.add('is-leaving');
  deck.append(card.el);
  deck.animate([{ height: `${from}px` }, { height: `${card.el.offsetHeight}px` }], MORPH);
  const gone = () => { if (this.card !== old) { this.resetCard(old); old.el.remove(); } };
  old.el.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(-10px, -12px) rotate(-1.6deg)', opacity: 1, offset: 0.3, easing: 'cubic-bezier(0.4, 0, 1, 1)' }, { transform: 'translate(-150px, 34px) rotate(-9deg)', opacity: 0 }], OFF).finished.then(gone, gone);
  card.el.animate([{ transform: pose(UNDER[1]), opacity: UNDER[1].opacity }, { transform: 'none', opacity: 1 }], RISE);
 }

 // The edges of the cards still waiting, behind the one in hand: one for the next, one for all after it.
 stack(moving) {
  const want = Math.min(2, this.list.length - 1);
  for (const plate of this.plates.splice(want)) plate.remove();
  while (this.plates.length < want) {
   const plate = element('div', 'ask-plate');
   plate.setAttribute('aria-hidden', 'true');
   this.deck.prepend(plate);
   this.plates.push(plate);
   if (!reducedMotion()) plate.animate([{ opacity: 0, transform: 'translateY(0) scale(0.97)' }, {}], { duration: 420, delay: moving ? 0 : 200, easing: MORPH.easing, fill: 'backwards' });
  }
  this.plates.forEach((plate, k) => {
   const at = UNDER[k + 1];
   plate.style.transform = pose(at);
   plate.style.opacity = at.opacity;
   plate.style.zIndex = String(-1 - k);
  });
 }

 // No card waits in the chat on screen: the last one draws in to the composer's height, and the composer is there again.
 hide(instant = false) {
  const root = this.root, card = this.card, host = this.host;
  if (!root) return;
  this.root = this.deck = this.card = this.deferBtn = null;
  this.plates = [];
  this.closing = root;
  const end = () => {
   root.remove();
   if (this.closing === root) this.closing = null;
   if (this.root) return;
   host.classList.remove('is-approving');
   if (reducedMotion()) return;
   for (const child of host.children) child.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  };
  // A card still waiting (its chat was left, or folded back into the waiting banner) goes with no motion.
  if (instant || reducedMotion() || !card?.settled || !card.el.isConnected) { this.resetCard(card); card?.el.remove(); end(); return; }
  host.classList.remove('is-approving');
  root.hidden = true;
  const to = host.offsetHeight;
  root.hidden = false;
  host.classList.add('is-approving');
  for (const plate of root.querySelectorAll('.ask-plate')) plate.animate({ opacity: 0, transform: 'translateY(0) scale(0.97)' }, { duration: 160, easing: 'ease-in', fill: 'forwards' });
  for (const row of card.el.children) row.animate({ opacity: 0 }, { duration: 120, easing: 'ease-in', fill: 'forwards' });
  card.el.animate([{ height: `${card.el.offsetHeight}px` }, { height: `${to}px` }], { duration: 300, easing: MORPH.easing, fill: 'forwards' }).finished.then(end, end);
 }
}

// Card shown in ApprovalDeck when the main agent calls spawn_agent (1 to 3 helpers at once), styled after the manual
// Routine editor (routine-panel.js): clean Routine header, native glass ModelMenu, Routine effort dash-bar, and footer.
class HelperLaunchCard {
 constructor({ items = [], settings }) {
  this.settled = false;
  this.settings = settings;
  this.menu = null;
  this.entries = items.map((item, index) => ({
   callId: item.callId || `h-${index}`,
   title: item.title || '',
   task: String(item.task || '').replace(/\s+/g, ' ').trim(),
   tone: item.tone || '120, 178, 255',
   model: item.model || '',
   effort: item.effort || '',
   agentSuggested: !!item.agentSuggested,
  }));
  const multi = this.entries.length > 1;
  const label = multi
   ? I18n.t('helpers.launch.titleMany', { count: this.entries.length })
   : I18n.t('helpers.launch.title', { name: this.entries[0]?.title || '' });
  this.info = { title: label, kind: 'helper', effect: 'run' };
  this.answer = new Promise(resolve => { this.resolve = resolve; });

  const el = this.el = element('div', `approval is-helper is-helper-launch${multi ? ' is-multi' : ''}`);
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', label);

  // Header: clean Routine panel title typography (for multiple helpers, unified Extensions section-head chip).
  const head = element('div', 'helper-launch-head');
  if (multi) {
   const chip = element('div', 'mcp-section-head helper-launch-chip-head');
   chip.append(
    element('span', 'settings-label', I18n.t('helpers.launch.many')),
    element('span', 'mcp-count', String(this.entries.length)),
   );
   head.append(chip);
  } else {
   const top = element('div', 'helper-launch-top');
   const one = this.entries[0];
   top.append(element('span', 'helper-launch-title', one?.title || I18n.t('helpers.launch.one')));
   if (one?.agentSuggested) top.append(element('span', 'helper-launch-badge', I18n.t('helpers.launch.suggested')));
   head.append(top);
   if (one?.task) head.append(element('p', 'helper-launch-task', one.task));
  }
  el.append(head);

  const chevron = window.RoutinePanel?.CHEVRON || '';
  const openMenu = (entry, btn, paint) => {
   const Menu = window.RoutinePanel?.ModelMenu;
   if (!Menu) return;
   if (!this.menu) {
    this.menu = new Menu({
     settings: this.settings,
     filter: m => m && !m.media && m.tools !== false && (!this.settings?.connected || this.settings.connected(m.provider)),
    });
   }
   if (this.menu.open && this.menu.anchor === btn) {
    this.menu.close();
    return;
   }
   btn.setAttribute('aria-expanded', 'true');
   btn.classList.add('is-open');
   this.menu.show(btn, entry.model, id => {
    entry.model = id;
    paint();
   });
  };

  const buildControls = (entry, single) => {
   const modelBtn = element('button', 'routine-model');
   modelBtn.type = 'button';
   modelBtn.setAttribute('aria-haspopup', 'listbox');
   modelBtn.setAttribute('aria-expanded', 'false');
   const effortBox = element('span', 'routine-effort-box');

   const paint = () => {
    const model = this.settings?.find?.(entry.model);
    const config = this.settings?.configFor?.(entry.model) || { efforts: [], effort: entry.effort || 'none' };
    modelBtn.innerHTML = '';
    modelBtn.append(element('span', 'routine-model-name', model?.name || entry.model || I18n.t('routine.noModelName')));
    if (chevron) modelBtn.insertAdjacentHTML('beforeend', chevron);
    const efforts = config.efforts || [];
    if (!efforts.includes(entry.effort)) entry.effort = config.effort;
    if (efforts.length > 1 && window.RoutinePanel?.effortBar) {
     effortBox.replaceChildren(window.RoutinePanel.effortBar({
      efforts,
      value: entry.effort,
      onChange: level => { entry.effort = level; },
     }));
    } else {
     const only = efforts[0] || entry.effort || 'auto';
     const text = I18n.has(`effort.${only}`) ? I18n.t(`effort.${only}`) : only;
     effortBox.replaceChildren(element('span', 'routine-effort-name', text));
    }
   };
   modelBtn.addEventListener('click', () => openMenu(entry, modelBtn, paint));
   paint();

   if (single) {
    const section = element('section', 'routine-section routine-ai helper-launch-ai');
    const modelLine = element('div', 'routine-line');
    modelLine.append(element('span', 'routine-line-label', I18n.t('routine.model')), modelBtn);
    const effortLine = element('div', 'routine-line');
    effortLine.append(element('span', 'routine-line-label', I18n.t('routine.effort')), effortBox);
    section.append(modelLine, effortLine);
    return section;
   }

   const itemEl = element('div', 'helper-launch-item');
   const itemHead = element('div', 'helper-launch-item-head');
   const ghost = document.createElement('ghost-thinking');
   ghost.className = 'helper-launch-ghost';
   ghost.style.setProperty('--ghost-rgb', entry.tone);
   itemHead.append(ghost, element('span', 'helper-launch-item-name', entry.title));
   if (entry.agentSuggested) itemHead.append(element('span', 'helper-launch-badge', I18n.t('helpers.launch.suggested')));
   if (entry.task) itemHead.append(element('span', 'helper-launch-item-task', entry.task));
   const row = element('div', 'helper-launch-item-row');
   row.append(modelBtn, effortBox);
   itemEl.append(itemHead, row);
   return itemEl;
  };

  if (multi) {
   const list = element('div', 'helper-launch-list');
   for (const entry of this.entries) list.append(buildControls(entry, false));
   el.append(list);
  } else if (this.entries[0]) {
   el.append(buildControls(this.entries[0], true));
  }

  // Footer: Routine panel action buttons (Cancel + Remember for chat + accent Start).
  const foot = element('div', 'routine-foot helper-launch-foot');
  this.deny = element('button', 'routine-action helper-launch-cancel', I18n.t('approve.deny'));
  this.remember = element('button', 'routine-action helper-launch-remember', I18n.t('helpers.launch.remember'));
  this.remember.title = I18n.t('helpers.launch.rememberHint');
  this.allow = element('button', 'routine-action routine-save helper-launch-start', multi
   ? I18n.t('helpers.launch.startCount', { count: this.entries.length })
   : I18n.t('helpers.launch.start'));
  this.deny.type = this.remember.type = this.allow.type = 'button';
  this.deny.addEventListener('click', () => this.settle('deny'));
  this.remember.addEventListener('click', () => this.confirm({ remember: true }));
  this.allow.addEventListener('click', () => this.confirm({ remember: false }));
  const right = element('div', 'helper-launch-foot-actions');
  right.append(this.remember, this.allow);
  foot.append(this.deny, right);
  el.append(foot);

  el.addEventListener('keydown', event => {
   if (this.settled || event.isComposing) return;
   if (event.key === 'Escape') {
    event.preventDefault();
    if (this.menu?.open) { this.menu.close({ focusAnchor: true }); return; }
    this.settle('deny');
   } else if (event.key === 'Enter' && !this.menu?.open && !event.target.closest('button, input')) {
    event.preventDefault();
    this.confirm();
   }
  });
 }

 confirm({ remember = false } = {}) {
  const picks = {};
  for (const entry of this.entries) picks[entry.callId] = { model: entry.model, effort: entry.effort };
  this.settle({ action: 'allow', picks, remember: !!remember });
 }

 settle(choice) {
  if (this.settled) return;
  this.settled = true;
  this.menu?.destroy();
  this.menu = null;
  for (const btn of this.el.querySelectorAll('button')) btn.disabled = true;
  this.resolve(choice);
 }

 dismiss() {
  this.menu?.destroy();
  this.menu = null;
  const el = this.el;
  if (!el.isConnected) return;
  if (reducedMotion()) { el.remove(); return; }
  const style = getComputedStyle(el);
  el.style.overflow = 'hidden';
  el.animate([
   { height: `${el.offsetHeight}px`, marginTop: style.marginTop, paddingTop: style.paddingTop, paddingBottom: style.paddingBottom, opacity: 1, transform: 'none', filter: 'blur(0px)' },
   { height: '0px', marginTop: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0, transform: 'scale(0.97)', filter: 'blur(4px)' },
  ], LEAVE).finished.then(() => el.remove(), () => el.remove());
 }
}

ApprovalCard.next = 0;
window.ApprovalCard = ApprovalCard;
window.ApprovalDeck = ApprovalDeck;
window.HelperLaunchCard = HelperLaunchCard;
})();
