(() => {
'use strict';

const t = key => I18n.t('mcp.' + key);
const api = window.openghost?.mcp;

class McpSettings {
 constructor(root) {
  root.innerHTML = `
   <p class="settings-lead"></p>
   <section class="general-block">
    <div class="general-head memory-head"><span class="settings-label"></span><button type="button" class="settings-button mcp-edit" aria-expanded="false" aria-controls="mcp-editor"></button></div>
    <div id="mcp-editor" hidden>
     <p class="settings-hint"></p>
     <div class="general-field"><textarea class="general-input" spellcheck="false" autocomplete="off" autocapitalize="off" maxlength="256000" aria-label="MCP JSON"></textarea></div>
     <div class="mcp-actions"><button type="button" class="settings-button mcp-cancel"></button><button type="button" class="settings-button is-primary mcp-save"></button></div>
    </div>
    <p class="settings-status" role="status"></p>
   </section><div class="mcp-list"></div>`;
  const el = selector => root.querySelector(selector);
  const edit = el('.mcp-edit'), editor = el('#mcp-editor'), input = el('textarea'), status = el('.settings-status');
  this.root = root;
  this.list = el('.mcp-list');
  el('.settings-lead').textContent = t('lead');
  el('.settings-label').textContent = t('servers');
  el('.settings-hint').textContent = t('trust');
  el('.mcp-save').textContent = t('save');
  el('.mcp-cancel').textContent = I18n.t('model.confirm.cancel');
  edit.textContent = t('edit');
  const hide = () => {
   editor.hidden = true;
   input.value = '';
   edit.hidden = false;
   edit.setAttribute('aria-expanded', 'false');
   this.list.inert = false;
   status.textContent = '';
  };
  root.closest('dialog').addEventListener('close', hide);
  new MutationObserver(() => { if (root.hidden) hide(); }).observe(root, { attributes: true, attributeFilter: ['hidden'] });
  el('.mcp-cancel').onclick = () => { hide(); edit.focus(); };
  edit.onclick = async () => {
   const text = await api.edit().catch(() => null);
   if (root.hidden || !root.closest('dialog').open) return;
   if (!text) { status.textContent = t('storage'); return; }
   input.value = text;
   edit.hidden = true;
   edit.setAttribute('aria-expanded', 'true');
   editor.hidden = false;
   this.list.inert = true;
   input.focus(); input.select();
  };
  this.change = async request => {
   if (this.busy) return;
   this.busy = true;
   root.setAttribute('aria-busy', 'true');
   status.textContent = t('checking');
   const result = await api.change(request).catch(() => ({ error: 'storage' }));
   this.busy = false;
   root.removeAttribute('aria-busy');
   if (result.error) {
    status.textContent = t(result.error) + (result.field ? ` · ${result.field}` : '');
    return;
   }
   hide();
   if (request.action === 'save') edit.focus();
  };
  el('.mcp-save').onclick = () => this.change({ action: 'save', text: input.value });
  const render = data => {
   if (!data) return;
   if (data.storageError) { edit.disabled = true; status.textContent = t('storage'); }
   const old = new Map([...this.list.children].map(row => [row.dataset.id, row]));
   for (const server of data.servers) {
    const row = old.get(server.id) || this.row(server.id);
    old.delete(server.id);
    row.querySelector('.memory-switch').setAttribute('aria-checked', String(server.enabled));
    const state = row.querySelector('.settings-hint');
    state.dataset.status = server.status;
    state.textContent = `${server.transport} · ${t(server.status)}`;
    row.querySelector('.mcp-check').disabled = !server.enabled || server.status === 'checking';
    const details = row.querySelector('details');
    details.hidden = !server.tools.length;
    details.querySelector('summary').textContent = `${t('tools')} · ${server.tools.filter(x => x.allowed).length}/${server.tools.length}`;
    details.querySelector('ul').replaceChildren(...server.tools.map(tool => {
     const item = document.createElement('li');
     item.textContent = tool.tool;
     item.title = tool.description;
     if (!tool.allowed) item.className = 'is-off';
     return item;
    }));
   }
   for (const row of old.values()) row.remove();
  };
  api.onChange(render);
  api.state().then(render);
 }

 row(id) {
  const row = document.createElement('section');
  row.className = 'general-block';
  row.dataset.id = id;
  row.innerHTML = `<div class="general-head memory-head"><div><span class="settings-label"></span><p class="settings-hint"></p></div>
   <div class="mcp-actions"><button type="button" class="settings-button mcp-check"></button><button type="button" class="memory-switch" role="switch"><span class="memory-switch-knob"></span></button></div></div>
   <details><summary></summary><ul></ul></details>`;
  row.querySelector('.settings-label').textContent = id;
  const toggle = row.querySelector('.memory-switch'), check = row.querySelector('.mcp-check');
  toggle.setAttribute('aria-label', id);
  toggle.onclick = () => this.change({ action: 'toggle', id });
  check.textContent = t('check');
  check.setAttribute('aria-label', `${t('check')} ${id}`);
  check.onclick = () => this.change({ action: 'check', id });
  this.list.append(row);
  return row;
 }
}
window.McpSettings = McpSettings;
})();
