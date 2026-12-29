(() => {
'use strict';

// The composer of someone with no model to write to: just installed, nothing connected yet. An ordinary field would take
// the words and lead nowhere, so in its place the composer says what is missing and opens the settings where it is
// connected. It is built as the composer is: words where the message goes, services where the tools are, one button
// where Send is. Once there is a model, the ordinary composer is back with whatever was being written in it.
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const t = key => I18n.t(key);
// Those a newcomer is likeliest to have something of, a subscription first; the button leads to all of them.
const SERVICES = [['openai', 'ChatGPT, OpenAI'], ['copilot', 'GitHub Copilot'], ['anthropic', 'Claude, Anthropic'], ['xai', 'Grok'], ['deepseek', 'DeepSeek'], ['openrouter', 'OpenRouter']];

class ConnectCard {
 // `busy`: work that runs still needs the button that ends it, whatever has become of the model.
 constructor({ composer, settings, input, busy = () => false }) {
  this.composer = composer;
  this.settings = settings;
  this.input = input;
  this.busy = busy;
  this.shown = false;
  settings.watch(() => this.sync());
  this.sync();
 }

 build() {
  const el = document.createElement('div');
  el.className = 'connect-card';
  el.setAttribute('role', 'group');
  el.innerHTML = '<div class="connect-title"></div><div class="connect-text"></div><div class="connect-row"><div class="connect-services"></div><button type="button" class="connect-go"></button></div>';
  el.querySelector('.connect-title').textContent = t('connect.title');
  el.querySelector('.connect-text').textContent = t('connect.text');
  el.setAttribute('aria-label', t('connect.title'));
  const go = el.querySelector('.connect-go');
  go.textContent = t('connect.go');
  go.addEventListener('click', () => this.settings.connect());
  for (const [id, name] of SERVICES) {
   if (id === 'copilot' && !window.openghost?.copilot) continue;
   const button = document.createElement('button');
   button.type = 'button';
   button.className = 'connect-service';
   button.innerHTML = window.ProviderMarks[id];
   button.title = name;
   button.setAttribute('aria-label', name);
   button.addEventListener('click', () => this.settings.connect(id));
   el.querySelector('.connect-services').append(button);
  }
  return el;
 }

 sync() {
  const on = this.settings.settled && !this.settings.models.length && !this.busy();
  if (on === this.shown) return;
  this.shown = on;
  this.composer.classList.toggle('is-unconnected', on);
  // What it stands over keeps its size, so nothing has to be measured anew, but is out of reach.
  for (const part of this.composer.children) if (!part.matches('.connect-card, .composer-folder')) part.inert = on;
  if (on) {
   this.el ||= this.build();
   this.composer.append(this.el);
   if (!reducedMotion()) this.el.animate([{ opacity: 0, filter: 'blur(4px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 320, easing: EASE });
   return;
  }
  this.el?.remove();
  if (!reducedMotion()) for (const part of this.composer.children) if (!part.matches('.composer-folder')) part.animate([{ opacity: 0 }, {}], { duration: 320, easing: EASE });
  if (!document.querySelector('dialog[open]')) this.input?.focus({ preventScroll: true });
 }
}

window.ConnectCard = ConnectCard;
})();
