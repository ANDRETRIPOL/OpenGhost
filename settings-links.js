(() => {
'use strict';

const api = window.openghost?.links;
const t = name => I18n.t('links.' + name);

let current;
function question(settings, { id, text }) {
 const config = settings.config, ctrl = new AbortController();
 const dialog = document.createElement('dialog');
 dialog.className = 'settings links-question';
 dialog.setAttribute('aria-labelledby', 'links-title');
 dialog.innerHTML = `<h2 id="links-title"></h2><p class="settings-lead"></p><pre tabindex="0"></pre>
  <div class="links-actions"><button type="button" class="settings-button" autofocus></button><button type="button" class="settings-button is-primary"></button></div>`;
 dialog.querySelector('h2').textContent = t('question');
 const hint = dialog.querySelector('p');
 hint.textContent = config.ready ? `${config.name} · ${t('confirm')}` : I18n.t('settings.key.needed');
 dialog.querySelector('pre').textContent = text;
 const [deny, allow] = dialog.querySelectorAll('button');
 deny.textContent = I18n.t('approve.deny');
 allow.textContent = I18n.t('approve.allow');
 allow.disabled = !config.ready;
 let finished = false;
 const finish = answer => {
  if (finished) return;
  finished = true;
  current = null;
  ctrl.abort();
  dialog.close(); dialog.remove();
  api.answer(id, answer);
 };
 dialog.oncancel = deny.onclick = () => finish(null);
 allow.onclick = async event => {
  if (!event.isTrusted || finished || allow.disabled) return;
  allow.disabled = true;
  deny.textContent = I18n.t('model.confirm.cancel');
  hint.textContent = `${config.name} · ${t('waiting')}`;
  try {
   // No conversation, shared memory, tools or project context are passed to an incoming client.
   const answer = await Providers.complete(config, { messages: [{ role: 'user', content: text }], maxTokens: 4096, signal: ctrl.signal, waited: true });
   finish(answer);
  } catch { finish(null); }
 };
 document.body.append(dialog);
 dialog.showModal();
 return { id, cancel: () => finish(null) };
}

function setup(root, settings) {
 api.onQuestion(data => { current = question(settings, data); });
 api.onStop(id => { if (current?.id === id) { current.cancel(); current = null; } });
 root.innerHTML = `<p class="settings-lead"></p>
  <section class="general-block">
   <div class="general-head memory-head"><span class="settings-label"></span><button type="button" class="settings-button links-edit" aria-controls="links-editor"></button></div>
   <div class="links-peers"></div>
   <div id="links-editor" hidden><p class="settings-hint"></p>
    <div class="general-field"><textarea class="general-input" spellcheck="false" autocomplete="off" maxlength="64000" aria-label="ACP / A2A JSON"></textarea></div>
    <div class="links-actions"><button type="button" class="settings-button links-cancel"></button><button type="button" class="settings-button is-primary links-save"></button></div>
   </div>
  </section>
  <section class="general-block">
   <div class="general-head memory-head"><span class="settings-label" id="links-inbound"></span><button type="button" class="memory-switch" role="switch" aria-checked="false" aria-labelledby="links-inbound"><span class="memory-switch-knob"></span></button></div>
   <p class="settings-hint links-private"></p>
   <div class="links-receive" hidden><code></code><div class="links-actions"><button type="button" class="settings-button" data-kind="acp"></button><button type="button" class="settings-button" data-kind="a2a"></button></div></div>
  </section><p role="status" class="settings-status"></p>`;
 const el = s => root.querySelector(s);
 const edit = el('.links-edit'), editor = el('#links-editor'), input = el('textarea'), status = el('.settings-status'), toggle = el('.memory-switch');
 el('.settings-lead').textContent = t('lead');
 el('.settings-label').textContent = t('outgoing');
 el('#links-inbound').textContent = t('incoming');
 el('.links-private').textContent = t('private');
 el('#links-editor .settings-hint').textContent = t('hint');
 el('.links-cancel').textContent = I18n.t('model.confirm.cancel');
 el('.links-save').textContent = I18n.t('routine.save');
 edit.textContent = t('edit');
 const hide = () => { input.value = ''; editor.hidden = true; edit.hidden = false; status.textContent = ''; };
 root.closest('dialog').addEventListener('close', hide);
 new MutationObserver(() => { if (root.hidden) hide(); }).observe(root, { attributes: true, attributeFilter: ['hidden'] });
 const error = () => { status.textContent = t('error'); };
 function render(state) {
  if (!state) return error();
  edit.disabled = state.storageError;
  status.textContent = state.storageError ? t('error') : '';
  el('.links-peers').replaceChildren(...state.agents.map(({ id, protocol }) => {
   const tag = document.createElement('span');
   tag.textContent = `${id} · ${protocol.toUpperCase()}`;
   return tag;
  }));
  toggle.setAttribute('aria-checked', String(!!state.url));
  el('.links-receive').hidden = !state.url;
  el('code').textContent = state.url;
 }
 edit.onclick = async () => {
  const text = await api.edit().catch(() => null);
  if (root.hidden || !root.closest('dialog').open) return;
  if (!text) return error();
  input.value = text;
  edit.hidden = true; editor.hidden = false; input.focus(); input.select();
 };
 el('.links-cancel').onclick = () => { hide(); edit.focus(); };
 el('.links-save').onclick = async () => {
  const state = await api.save(input.value).catch(() => null);
  if (!state) return error();
  hide(); render(state); edit.focus();
 };
 toggle.onclick = async event => {
  if (!event.isTrusted) return;
  toggle.disabled = true;
  render(await api.listen(toggle.getAttribute('aria-checked') !== 'true').catch(() => null));
  toggle.disabled = false;
 };
 for (const button of root.querySelectorAll('[data-kind]')) {
  button.textContent = `${I18n.t('select.copy')} ${button.dataset.kind.toUpperCase()}`;
  button.onclick = async event => {
   if (!event.isTrusted) return;
   status.textContent = await api.copy(button.dataset.kind).catch(() => false) ? I18n.t('about.copied') : t('error');
  };
 }
 api.state().then(render, error);
}
window.AgentLinks = { setup };
})();
