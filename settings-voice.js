(() => {
'use strict';

// Settings → Composer → Voice input: whether there is a microphone in the message field, which language the person
// speaks, and whether another one is found out by itself. Where the speech model is missing the block stays out of sight.
const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ARROWS = '<svg class="lang-arrows" viewBox="0 0 10 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 5.2L5 2.4l2.8 2.8M2.2 8.8L5 11.6l2.8-2.8"/></svg>';

class VoiceSettings {
 constructor(root) {
  const t = key => escapeHtml(I18n.t(key)), knob = '<span class="memory-switch-knob"></span>';
  root.insertAdjacentHTML('beforeend', `
   <section class="general-block general-quick voice-settings" hidden>
    <div class="general-head quick-head">
     <span class="settings-label" id="settings-voice-label">${t('settings.voice')}</span>
     <button type="button" class="memory-switch voice-on" role="switch" aria-labelledby="settings-voice-label">${knob}</button>
    </div>
    <p class="settings-hint">${t('settings.voice.hint')} ${t('voice.local')}</p>
    <div class="quick-row"><span class="quick-row-label" id="settings-voice-lang">${t('settings.voice.lang')}</span><button type="button" class="lang-button voice-pick" aria-haspopup="dialog" aria-labelledby="settings-voice-lang settings-voice-now"><span id="settings-voice-now"></span>${ARROWS}</button></div>
    <div class="quick-row"><span class="quick-row-label" id="settings-voice-auto">${t('settings.voice.auto')}</span><button type="button" class="memory-switch voice-auto" role="switch" aria-labelledby="settings-voice-auto">${knob}</button></div>
   </section>`);
  this.root = root.lastElementChild;
  const $ = name => this.root.querySelector(name);
  Object.assign(this, { on: $('.voice-on'), pick: $('.voice-pick'), auto: $('.voice-auto'), now: $('#settings-voice-now') });
  this.on.addEventListener('click', () => Voice.set({ on: !Voice.state.on }));
  this.auto.addEventListener('click', () => Voice.set({ auto: !Voice.state.auto }));
  this.pick.addEventListener('click', async () => { const lang = await VoiceLanguage.ask(this.pick, { ...Voice.state, lang: this.lang() }); if (lang) Voice.set({ lang }); });
  window.addEventListener('voice-state', () => this.paint());
  this.paint();
 }

 // Until the person was asked, the app's own language.
 lang() { const { lang, langs } = Voice.state; return lang || (langs.includes(I18n.lang) ? I18n.lang : 'en'); }

 paint() {
  const state = window.Voice?.state;
  this.root.hidden = !state?.ready;
  if (!state?.ready) return;
  this.root.classList.toggle('is-off', !state.on);
  this.on.setAttribute('aria-checked', String(state.on));
  this.auto.setAttribute('aria-checked', String(state.on && state.auto));
  this.auto.disabled = this.pick.disabled = !state.on;
  this.now.textContent = VoiceLanguage.name(this.lang());
 }
}

window.VoiceSettings = VoiceSettings;
})();
