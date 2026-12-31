(() => {
'use strict';

// The way into comparing models: an empty Chat with two models or more offers, in words, to ask several at once. It
// stands where the chosen ones will stand (multi-chat.js, MultiRoster); pressed, it opens the list of models, and the
// user picks whom to ask. In a chat under way the sign beside the model's name does the same.
const IN = { duration: 440, delay: 130, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' };
const OUT = { duration: 180, easing: 'ease-in', fill: 'forwards' };
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

class CompareInvite {
 constructor({ main, composer, chat, settings, modelStage }) {
  Object.assign(this, { main, composer, chat, settings, modelStage });
  this.el = null;
  new MutationObserver(() => this.sync()).observe(main, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('splashend', () => this.sync(), { once: true });
  this.sync();
 }

 sync() {
  const due = this.chat.workspaceMode === 'chat' && this.main.classList.contains('is-empty')
   && !this.composer.classList.contains('is-unconnected') && (this.settings.models?.length || 0) >= 2 && !this.chat.busy && (this.chat.slotsOf?.() || []).length < 2;
  // The sign beside the model's name gives way as soon as the invitation is due, not when it comes: under the splash the
  // sign was seen for a moment and then was gone.
  this.composer.classList.toggle('has-invite', due);
  const open = due && !document.documentElement.classList.contains('is-splash');
  if (open === !!this.el) return;
  if (open) this.enter();
  else this.leave();
 }

 enter() {
  const el = this.el = document.createElement('button'), words = document.createElement('span');
  el.type = 'button';
  el.className = 'compare-invite';
  el.title = I18n.t('compare.invite.hint');
  el.innerHTML = MultiChat.compareSign();
  words.className = 'compare-words';
  words.textContent = I18n.t('compare.invite');
  el.append(words);
  el.addEventListener('mousedown', event => event.stopPropagation());
  el.addEventListener('click', () => {
   if (this.chat.busy) return;
   MultiChat.dealSign(el);
   this.modelStage.openAdd(el);
  });
  this.composer.append(el);
  if (!reducedMotion()) el.animate([{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }], IN);
 }

 leave() {
  const el = this.el;
  this.el = null;
  el.inert = true;
  if (reducedMotion()) { el.remove(); return; }
  el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(7px)' }], OUT).finished.catch(() => {}).then(() => el.remove());
 }
}

window.CompareInvite = CompareInvite;
})();
