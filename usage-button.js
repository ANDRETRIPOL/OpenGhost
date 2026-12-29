(() => {
'use strict';

// The sidebar's Usage button, beside the gear: how much is left where the chat on screen works. The mark of the chat's
// service stands in a gauge, drawn as far as its nearest limit is used; beside it the share and the time until it starts
// over, or the balance, or today's tokens where the account tells nothing. The other services stand after it, small, each
// in a gauge of its own. What it shows it is given (usage-peek.js); a press opens the panel.
const RING = 'M16 3a13 13 0 1 1 0 26a13 13 0 1 1 0-26';
const ring = `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path class="usage-ring-track" d="${RING}"/><path class="usage-ring-mark" d="${RING}" pathLength="1"/></svg>`;
const CHANGE = { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const element = (tag, className, html = '') => Object.assign(document.createElement(tag), { className, innerHTML: html });

class UsageButton extends HTMLElement {
 connectedCallback() {
  if (this.button) return;
  this.button = element('button', 'usage-strip', `
   <span class="usage-ring is-main"><span class="usage-ring-logo"></span>${ring}</span>
   <span class="usage-say"><b></b><span></span></span>
   <span class="usage-rest" aria-hidden="true"></span>`);
  this.button.type = 'button';
  this.append(this.button);
  this.main = this.button.querySelector('.is-main');
  [this.value, this.about] = this.button.querySelector('.usage-say').children;
  this.rest = this.button.querySelector('.usage-rest');
  this.button.addEventListener('click', event => this.dispatchEvent(new CustomEvent('usage-open', { bubbles: true, detail: { keyboard: event.detail === 0 } })));
  this.show(this.state || { value: I18n.t('settings.usage'), about: '', label: I18n.t('settings.usage'), others: [] });
 }

 focus(options) { this.button?.focus(options); }

 // The words of a dialog's button belong to what is pressed, not to the element round it.
 setAttribute(name, value) { name.startsWith('aria-') && this.button ? this.button.setAttribute(name, value) : super.setAttribute(name, value); }

 dress(el, { provider = '', logo = '', tone = '', used = null }) {
  el.dataset.provider = provider;
  const mark = el.querySelector('.usage-ring-logo'), full = used >= 100, high = used >= 80 && !full;
  el.className = `usage-ring${el === this.main ? ' is-main' : ''}${tone ? ` t-${tone}` : ''}${full ? ' is-full' : high ? ' is-high' : ''}${used === null ? ' is-plain' : ''}`;
  if (mark.innerHTML !== logo) mark.innerHTML = logo;
  el.style.setProperty('--used', used === null ? 0 : Math.max(0, Math.min(1, used / 100)));
 }

 // `provider`: whose numbers these are. Another service's come in anew, the same one's change where they stand.
 show(state) {
  const was = this.state;
  this.state = state;
  if (!this.button) return;
  this.dress(this.main, state);
  this.value.textContent = state.value;
  this.about.textContent = state.about || '';
  this.about.hidden = !state.about;
  this.button.setAttribute('aria-label', state.label);
  this.button.title = state.label;
  (state.others || []).forEach((other, k) => {
   const el = this.rest.children[k] || this.rest.appendChild(element('span', 'usage-ring', `<span class="usage-ring-logo"></span>${ring}`));
   this.dress(el, other);
  });
  while (this.rest.children.length > (state.others || []).length) this.rest.lastChild.remove();
  if (!was || was.provider === state.provider || reducedMotion()) return;
  this.main.querySelector('.usage-ring-logo').animate([{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'none' }], CHANGE);
  this.button.querySelector('.usage-say').animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], CHANGE);
 }
}
if (!customElements.get('usage-button')) customElements.define('usage-button', UsageButton);
})();
