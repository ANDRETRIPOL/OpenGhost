(() => {
'use strict';

// A card inside a reply that offers to move this chat between Chat and Ghost. The model writes it as a ```switch block:
//   {"to":"ghost","reason":"...","continue":"..."}
//   {"to":"chat","reason":"..."}
// "continue" is the message the model suggests to go on with. The model may have read it off a web page, so it is never
// sent on its own: the card shows it, the move puts it in the message field, and sending it is up to the user.
const LIMITS = { reason: 340, continueText: 2000 };
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const t = key => (window.I18n?.has?.(key) ? window.I18n.t(key) : '');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const CHECK_SVG = '<svg class="msc-check" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.4 6.4 11.6 12.8 4.8"/></svg>';

const iconFor = to => (to === 'ghost' ? window.Glyphs?.ghost : window.Glyphs?.bubble) || '';

function cleanText(value, limit) {
 const out = String(value ?? '').replace(/\s+/g, ' ').trim();
 if (!out) return '';
 return out.length > limit ? `${out.slice(0, limit - 1).trimEnd()}…` : out;
}

// The suggested message keeps its lines: it goes into the field as it is.
function cleanMessage(value, limit) {
 return String(value ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, limit).trimEnd();
}

function parseLooseLines(body) {
 const out = {};
 for (const raw of String(body || '').split('\n')) {
  const m = /^\s*(to|target|mode|reason|why|continue|prompt|task)\s*[:=]\s*(.+?)\s*$/i.exec(raw);
  if (!m) continue;
  const key = m[1].toLowerCase();
  const val = m[2].replace(/^(['"`])([\s\S]*)\1$/, '$2').trim();
  if (key === 'to' || key === 'target' || key === 'mode') out.to = val;
  else if (key === 'reason' || key === 'why') out.reason = val;
  else out.continue = val;
 }
 return out;
}

function normalize(raw) {
 if (!raw || typeof raw !== 'object') return null;
 const target = String(raw.to ?? raw.target ?? raw.mode ?? '').trim().toLowerCase();
 const to = target === 'ghost' ? 'ghost' : target === 'chat' ? 'chat' : '';
 if (!to) return null;
 return {
  to,
  reason: cleanText(raw.reason ?? raw.why ?? raw.message ?? '', LIMITS.reason),
  continueText: cleanMessage(raw.continue ?? raw.continueText ?? raw.prompt ?? raw.task ?? '', LIMITS.continueText),
 };
}

function parse(input) {
 if (input && typeof input === 'object') return normalize(input);
 const text = String(input || '').trim();
 if (!text) return null;
 let parsed = null;
 if (window.Blocks?.parse) parsed = window.Blocks.parse(text);
 if (!parsed) {
  try { parsed = JSON.parse(text); } catch {}
 }
 if (!parsed || typeof parsed !== 'object') parsed = parseLooseLines(text);
 return normalize(parsed);
}

// The words that stand in place of the button, or next to it, for each state the chat tells (Chat.modeCardState).
const NOTES = {
 busy: 'modeCard.busy',
 routine: 'modeCard.routine',
 elsewhere: 'modeCard.unavailable',
};

class ModeCardElement extends HTMLElement {
 connectedCallback() {
  if (!this._built) this.build();
  else this.sync();
  if (!this._onLang) {
   this._onLang = () => this.render();
   window.addEventListener('langchange', this._onLang);
  }
 }

 disconnectedCallback() {
  if (this._onLang) {
   window.removeEventListener('langchange', this._onLang);
   this._onLang = null;
  }
 }

 build() {
  this._built = true;
  this.info = this.dataset.json ? parse(this.dataset.json) : null;
  if (!this.info) { this.hidden = true; return; }
  // What keeps a chat from moving ends without a word to the card: helpers, a background command, the mini chat.
  this.addEventListener('pointerenter', () => this.sync());
  this.addEventListener('focusin', () => this.sync());
  this.addEventListener('click', event => {
   if (event.target.closest?.('.msc-go')) this.go();
  });
  this.render();
 }

 // The chat this card is in answers it (Chat.modeCardState). Alone on a page it has nothing to move.
 get state() {
  const ask = new CustomEvent('mode-card-state', { bubbles: true, detail: { to: this.info.to, state: 'elsewhere' } });
  this.dispatchEvent(ask);
  return ask.detail.state;
 }

 go() {
  this.sync();
  if (this.dataset.state !== 'ready') return;
  const draft = this.querySelector('.msc-draft-text');
  const height = this.firstElementChild.getBoundingClientRect().height;
  this.dispatchEvent(new CustomEvent('mode-switch-card', {
   bubbles: true,
   detail: { to: this.info.to, text: this.info.continueText, from: draft?.getBoundingClientRect() || null },
  }));
  this.sync();
  if (this.dataset.state === 'done') this.fold(height);
 }

 // The card closes down to the line that says it is done.
 fold(from) {
  const card = this.firstElementChild, to = card.getBoundingClientRect().height;
  if (reduced() || !card.animate || Math.abs(from - to) < 1) return;
  card.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
 }

 render() {
  const info = this.info;
  if (!info) return;
  const ghost = info.to === 'ghost', side = ghost ? 'modeCard.toGhost' : 'modeCard.toChat';
  const draft = ghost ? info.continueText : '';
  this.innerHTML = '<div class="msc-card">'
   + `<span class="msc-icon" aria-hidden="true">${iconFor(info.to)}</span>`
   + '<div class="msc-body">'
   + `<p class="msc-reason">${esc(info.reason || t(`${side}.reason`))}</p>`
   + (draft ? `<div class="msc-draft"><span class="msc-draft-label">${esc(t('modeCard.draft'))}</span><p class="msc-draft-text">${esc(draft)}</p></div>` : '')
   + `<div class="msc-foot"><button type="button" class="msc-go">${esc(t(`${side}.go`))}</button><span class="msc-note"></span></div>`
   + '</div>'
   + `<div class="msc-done">${CHECK_SVG}<span>${esc(t(`${side}.done`))}</span></div>`
   + '</div>';
  this.sync();
 }

 sync() {
  if (!this.info || !this.firstElementChild) return;
  const state = this.isConnected ? this.state : 'elsewhere';
  this.dataset.state = state;
  this.querySelector('.msc-go').disabled = state !== 'ready';
  const hint = this.info.to === 'ghost' && this.info.continueText ? t('modeCard.hint') : '';
  this.querySelector('.msc-note').textContent = NOTES[state] ? t(NOTES[state]) : hint;
 }
}

if (!customElements.get('og-mode-card')) customElements.define('og-mode-card', ModeCardElement);

function syncAll(scope = document) {
 if (!scope?.querySelectorAll) return;
 scope.querySelectorAll('og-mode-card').forEach(card => card.sync?.());
}

window.ModeSwitchCard = { parse, normalize, syncAll };
})();
