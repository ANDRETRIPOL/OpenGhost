(() => {
'use strict';

// Renderer bridge for MCP extensions:
// - Syncs live server snapshots from desktop/mcp.js via window.openghost.mcp
// - Builds provider-safe dynamic tool schemas (`mcp__<server>__<tool>`) + lossless lookup map
// - Provides McpCard (in-chat confirmation sheet with inline secure secret fields) and McpPill (thread capsule)

const bridge = window.openghost?.mcp;
const MAX_TOOL_NAME = 64;
const MAX_DESC = 1200;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const escapeHtml = text => String(text ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const listeners = new Set();
let snapshot = { file: '', servers: [] };
let loading = null;
let toolMap = new Map();
let cachedSchemas = [];

const slugify = text => String(text || 'mcp').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'mcp';

function shortHash(text) {
 let h = 2166136261;
 for (let i = 0; i < text.length; i++) {
  h ^= text.charCodeAt(i);
  h = Math.imul(h, 16777619);
 }
 return (h >>> 0).toString(36).slice(0, 6);
}

function makeToolName(server, toolName, used) {
 const sSlug = slugify(server.name).slice(0, 22);
 const tSlug = slugify(toolName).slice(0, 34);
 let name = `mcp__${sSlug}__${tSlug}`;
 if (name.length > MAX_TOOL_NAME) {
  const hash = shortHash(`${server.id}:${toolName}`);
  name = `mcp__${sSlug.slice(0, 16)}__${tSlug.slice(0, MAX_TOOL_NAME - 24 - hash.length)}_${hash}`;
 }
 name = name.slice(0, MAX_TOOL_NAME);
 if (used.has(name)) {
  const hash = shortHash(`${server.id}:${toolName}:${used.size}`);
  name = `${name.slice(0, MAX_TOOL_NAME - hash.length - 1)}_${hash}`;
 }
 used.add(name);
 return name;
}

function cleanSchema(raw) {
 const schema = raw && typeof raw === 'object' ? { ...raw } : { type: 'object', properties: {} };
 delete schema.$schema;
 delete schema.$id;
 if (!schema.type) schema.type = 'object';
 if (schema.type === 'object' && (!schema.properties || typeof schema.properties !== 'object')) {
  schema.properties = {};
 }
 if (Array.isArray(schema.required) && !schema.required.length) delete schema.required;
 return schema;
}

function rebuildIndex() {
 const nextMap = new Map();
 const nextSchemas = [];
 const used = new Set();
 let hasResources = false;
 let hasPrompts = false;

 for (const server of snapshot.servers || []) {
  if (!server.enabled || server.status !== 'connected') continue;
  const disabled = new Set(server.disabledTools || []);
  if ((server.resources || []).length) hasResources = true;
  if ((server.prompts || []).length) hasPrompts = true;

  for (const tool of server.tools || []) {
   if (!tool?.name || disabled.has(tool.name)) continue;
   const fnName = makeToolName(server, tool.name, used);
   const ann = tool.annotations || {};
   const readOnly = ann.readOnlyHint === true && ann.destructiveHint !== true;
   const destructive = ann.destructiveHint === true;
   nextMap.set(fnName, {
    serverId: server.id,
    serverName: server.name,
    toolName: tool.name,
    toolTitle: tool.title || tool.name,
    description: tool.description || '',
    readOnly,
    destructive,
    autoApprove: !!server.autoApprove,
   });
   const desc = `[MCP · ${server.name}] ${String(tool.description || tool.title || tool.name).trim()}`.slice(0, MAX_DESC);
   nextSchemas.push({
    type: 'function',
    function: {
     name: fnName,
     description: desc,
     parameters: cleanSchema(tool.inputSchema),
    },
   });
  }
 }

 if (hasResources) {
  nextSchemas.push({
   type: 'function',
   function: {
    name: 'mcp_resource',
    description: 'List or read resources exposed by connected MCP extensions.',
    parameters: {
     type: 'object',
     properties: {
      action: { type: 'string', enum: ['list', 'read'], description: 'list resources or read one by uri' },
      server: { type: 'string', description: 'MCP server name or id (optional for list)' },
      uri: { type: 'string', description: 'Resource URI to read (for action: read)' },
     },
     required: ['action'],
    },
   },
  });
 }

 if (hasPrompts) {
  nextSchemas.push({
   type: 'function',
   function: {
    name: 'mcp_prompt',
    description: 'List or expand prompt templates exposed by connected MCP extensions.',
    parameters: {
     type: 'object',
     properties: {
      action: { type: 'string', enum: ['list', 'get'], description: 'list prompts or get one by name' },
      server: { type: 'string', description: 'MCP server name or id' },
      name: { type: 'string', description: 'Prompt name (for action: get)' },
      arguments: { type: 'object', description: 'Prompt arguments (optional, for action: get)' },
     },
     required: ['action'],
    },
   },
  });
 }

 toolMap = nextMap;
 cachedSchemas = nextSchemas;
}

function applySnapshot(next) {
 snapshot = next && Array.isArray(next.servers) ? next : { file: next?.file || '', servers: [] };
 rebuildIndex();
 for (const fn of listeners) {
  try { fn(snapshot); } catch {}
 }
}

if (bridge?.onChange) {
 bridge.onChange(snap => applySnapshot(snap));
}

function load() {
 if (!bridge) return Promise.resolve(snapshot);
 loading ||= bridge.list().then(snap => {
  applySnapshot(snap);
  return snapshot;
 }).catch(() => snapshot);
 return loading;
}

async function refreshList() {
 if (!bridge) return snapshot;
 const snap = await bridge.list().catch(() => snapshot);
 applySnapshot(snap);
 return snapshot;
}

function watch(fn) {
 listeners.add(fn);
 return () => listeners.delete(fn);
}

function serverAllowed(server, config) {
 if (!config || !server?.pluginId) return true;
 return window.Plugins?.allows ? window.Plugins.allows(server.pluginId, config) : true;
}

function schemas(config = null) {
 if (!config) return cachedSchemas;
 const servers = snapshot.servers || [];
 const allowed = new Set(servers.filter(s => serverAllowed(s, config)).map(s => s.id));
 return cachedSchemas.filter(schema => {
  const name = schema.function?.name;
  if (name === 'mcp_resource' || name === 'mcp_prompt') {
   const field = name === 'mcp_resource' ? 'resources' : 'prompts';
   return servers.some(s => allowed.has(s.id) && s.enabled && s.status === 'connected' && (s[field] || []).length);
  }
  const info = toolMap.get(name);
  return !info || allowed.has(info.serverId);
 });
}

function toolAllowed(name, config = null) {
 if (!config) return true;
 if (name === 'mcp_resource' || name === 'mcp_prompt') {
  const field = name === 'mcp_resource' ? 'resources' : 'prompts';
  return (snapshot.servers || []).some(s => s.enabled && s.status === 'connected' && serverAllowed(s, config) && (s[field] || []).length);
 }
 const info = toolMap.get(name);
 if (!info) return true;
 const server = (snapshot.servers || []).find(s => s.id === info.serverId);
 return !server || serverAllowed(server, config);
}

function isTool(name) {
 return name === 'mcp_resource' || name === 'mcp_prompt' || toolMap.has(name);
}

function resolve(name) {
 return toolMap.get(name) || null;
}

function findServer(query) {
 const q = String(query || '').trim().toLowerCase();
 if (!q) return null;
 return (snapshot.servers || []).find(s => s.id.toLowerCase() === q || s.name.toLowerCase() === q) || null;
}

// Concise status summary for the model's diffed app note (never includes secret values!)
function lines(config = null) {
 const servers = (snapshot.servers || []).filter(s => serverAllowed(s, config));
 if (!servers.length) return '';
 return servers.map(s => {
  const disabled = new Set(s.disabledTools || []);
  const activeTools = (s.tools || []).filter(t => !disabled.has(t.name));
  if (!s.enabled) return `- ${s.name} [disabled]`;
  if (s.status === 'connected') {
   const parts = [`${activeTools.length} ${activeTools.length === 1 ? 'tool' : 'tools'}`];
   if (s.resources?.length) parts.push(`${s.resources.length} ${s.resources.length === 1 ? 'resource' : 'resources'}`);
   if (s.prompts?.length) parts.push(`${s.prompts.length} ${s.prompts.length === 1 ? 'prompt' : 'prompts'}`);
   return `- ${s.name} [connected, ${parts.join(', ')}]`;
  }
  if (s.status === 'connecting') return `- ${s.name} [connecting]`;
  if (s.status === 'auth_required') return `- ${s.name} [sign-in required; call mcp_manage with action: login]`;
  if (s.status === 'authorizing') return `- ${s.name} [signing in via browser]`;
  if (s.status === 'error') return `- ${s.name} [error: ${String(s.error || 'failed').slice(0, 140)}]`;
  return `- ${s.name} [${s.status || 'idle'}]`;
 }).join('\n');
}

async function call(callId, name, args = {}, config = null) {
 if (!bridge) return 'Error: MCP extensions are only available in the desktop app';
 const usable = s => s?.enabled && s.status === 'connected' && serverAllowed(s, config);
 if (name === 'mcp_resource') {
  const action = String(args.action || 'list');
  if (action === 'list') {
   const target = args.server ? findServer(args.server) : null;
   if (args.server && !usable(target)) return `Error: MCP server "${args.server}" is not available for the selected model.`;
   const list = (target ? [target] : snapshot.servers || []).filter(usable);
   const rows = [];
   for (const s of list) {
    for (const r of s.resources || []) {
     rows.push(`- [${s.name}] ${r.uri}${r.name ? ` — ${r.name}` : ''}${r.description ? `: ${r.description}` : ''}`);
    }
   }
   return rows.length ? rows.join('\n') : 'No MCP resources are available.';
  }
  if (action === 'read') {
   const target = args.server
    ? findServer(args.server)
    : (snapshot.servers || []).find(s => usable(s) && (s.resources || []).some(r => r.uri === args.uri));
   if (!usable(target)) return `Error: MCP server not available for resource "${args.uri || ''}".`;
   if (!args.uri) return 'Error: uri is required.';
   const res = await bridge.readResource(callId, target.id, String(args.uri));
   return res?.images?.length ? { text: res.text, images: res.images } : (res?.text || '(empty resource)');
  }
  return 'Error: action must be "list" or "read".';
 }
 if (name === 'mcp_prompt') {
  const action = String(args.action || 'list');
  if (action === 'list') {
   const target = args.server ? findServer(args.server) : null;
   if (args.server && !usable(target)) return `Error: MCP server "${args.server}" is not available for the selected model.`;
   const list = (target ? [target] : snapshot.servers || []).filter(usable);
   const rows = [];
   for (const s of list) {
    for (const p of s.prompts || []) {
     const argList = (p.arguments || []).map(a => `${a.name}${a.required ? '*' : ''}`).join(', ');
     rows.push(`- [${s.name}] ${p.name}${argList ? `(${argList})` : ''}${p.description ? ` — ${p.description}` : ''}`);
    }
   }
   return rows.length ? rows.join('\n') : 'No MCP prompts are available.';
  }
  if (action === 'get') {
   const target = args.server
    ? findServer(args.server)
    : (snapshot.servers || []).find(s => usable(s) && (s.prompts || []).some(p => p.name === args.name));
   if (!usable(target)) return `Error: MCP server not available for prompt "${args.name || ''}".`;
   if (!args.name) return 'Error: name is required.';
   const res = await bridge.getPrompt(callId, target.id, String(args.name), args.arguments || {});
   return res?.text || '(empty prompt)';
  }
  return 'Error: action must be "list" or "get".';
 }

 if (!toolAllowed(name, config)) return `Error: MCP tool "${name}" is not available for the selected model.`;
 const info = toolMap.get(name);
 if (!info) return `Error: MCP tool "${name}" is not currently connected.`;
 const res = await bridge.call(callId, info.serverId, info.toolName, args || {});
 if (res?.images?.length) return { text: res.text || '', images: res.images };
 return typeof res === 'string' ? res : (res?.text ?? '(no output)');
}

function cancel(callId) {
 bridge?.cancel?.(callId);
}

// ---- In-chat confirmation sheet (McpCard)

const transportLabel = t => t === 'stdio' ? 'Stdio' : t === 'sse' ? 'SSE' : 'HTTP';

function commandPreview(srv) {
 if (srv.transport === 'stdio') {
  return [srv.command, ...(srv.args || [])].filter(Boolean).join(' ');
 }
 return srv.url || '';
}

function hostOf(url) {
 try { return new URL(url).hostname; } catch { return ''; }
}

const CARD_ANIM = {
 reveal: { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
 open: { duration: 133, easing: 'cubic-bezier(0.37, 0, 0.63, 1)' },
 close: { duration: 110, easing: 'ease-out', fill: 'forwards' },
 from: { opacity: 0, transform: 'scale(1.09, 0.96)', filter: 'blur(4px)' },
 rest: { opacity: 1, transform: 'none', filter: 'blur(0px)' },
 away: { opacity: 0, transform: 'scale(1.06)', filter: 'blur(12px)' },
 shut: { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' },
};

const FAN_LAYOUT = {
 1: [[36, -2, 6]],
 2: [[19, -6, 14], [52, 5, 8]],
 3: [[6, -8, 22], [36, -2, 4], [66, 7, 16]],
};

const PLUS_SVG = '<svg viewBox="30 30 60 60" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" aria-hidden="true"><path d="M60 43v34M43 60h34"/></svg>';

function buildFanCards(action, servers, target) {
 const items = action === 'remove' ? [target || { name: 'MCP', transport: 'stdio' }] : servers.slice(0, 3);
 const cards = [];
 if (items.length === 1) {
  const s = items[0];
  const cfg = s.transport === 'stdio'
   ? `{\n  "command": "${s.command || ''}",\n  "args": [\n${(s.args || []).slice(0, 3).map(a => `    "${a}"`).join(',\n')}\n  ]\n}`
   : `{\n  "transport": "${s.transport || 'http'}",\n  "url": "${s.url || ''}"\n}`;
  cards.push({ title: 'mcp.json', text: cfg, name: s.name || 'MCP' });
  const envKeys = [...Object.keys(s.env || {}), ...Object.keys(s.headers || {})];
  if (envKeys.length) {
   cards.push({ title: s.transport === 'stdio' ? 'env' : 'headers', text: envKeys.slice(0, 5).map(k => `${k}: ••••••`).join('\n'), name: transportLabel(s.transport) });
  } else {
   cards.push({ title: transportLabel(s.transport), text: commandPreview(s), name: hostOf(s.url) || s.command || 'MCP' });
  }
 } else {
  for (const s of items) {
   cards.push({ title: s.name || 'MCP', text: commandPreview(s), name: transportLabel(s.transport) });
  }
 }
 const list = cards.slice(0, 3);
 const layout = FAN_LAYOUT[list.length] || FAN_LAYOUT[1];
 return list.map((item, k) => {
  const [left, turn, drop] = layout[k];
  const from = (50 - left - 13) * 2.2;
  return `
   <div class="mcp-page" style="left:${left}%;--turn:${turn}deg;--drop:${drop}px;--k:${k};--from:${from}px">
    <h6 class="mcp-page-title">${escapeHtml(item.title)}</h6>
    <div class="mcp-page-text">${escapeHtml(item.text)}</div>
    <span class="mcp-page-name">${escapeHtml(item.name)}</span>
   </div>`;
 }).join('');
}

class McpCard {
 constructor({ action = 'connect', servers = [], target = null }) {
  this.action = action;
  this.servers = Array.isArray(servers) ? servers : [];
  this.target = target;
  this.settled = false;
  this.el = document.createElement('div');
  this.el.className = 'mcp-sheet';
  this.el.setAttribute('role', 'group');

  const primary = action === 'remove' ? target : this.servers[0];
  const headText = action === 'remove' ? I18n.t('mcp.card.removeHead') : I18n.t('mcp.card.addHead');
  const displayName = action === 'remove'
   ? (target?.name || 'MCP')
   : this.servers.length === 1
    ? (this.servers[0]?.name || 'MCP')
    : this.servers.map(s => s.name).slice(0, 2).join(', ') + (this.servers.length > 2 ? ` +${this.servers.length - 2}` : '');
  this.el.setAttribute('aria-label', `${headText} ${displayName}`);

  const tagIcon = primary?.transport === 'stdio' ? Glyphs.terminal : Glyphs.globe;
  const tagText = action === 'remove'
   ? `MCP · ${transportLabel(target?.transport)}`
   : this.servers.length === 1
    ? (hostOf(primary?.url) || `MCP · ${transportLabel(primary?.transport)}`)
    : `MCP · ${this.servers.length}`;

  const headWords = headText.split(/\s+/).filter(Boolean);
  let wordIndex = 0;
  const headHtml = headWords.map(w => `<span class="mcp-sheet-word" style="--w:${wordIndex++}">${escapeHtml(w)}</span>`).join(' ');
  const nameHtml = `<span class="mcp-sheet-name" style="--w:${wordIndex++}">${escapeHtml(displayName)}</span>`;

  const secretFieldsHtml = [];
  if (action === 'connect') {
   this.servers.forEach((srv, sIdx) => {
    for (const ms of srv.missingSecrets || []) {
     const fieldId = `mcp-sec-${sIdx}-${ms.kind}-${ms.key}`.replace(/[^a-zA-Z0-9_-]/g, '_');
     const label = this.servers.length > 1 ? `${srv.name} · ${ms.key}` : ms.key;
     secretFieldsHtml.push(`
      <div class="mcp-sheet-secret">
       <label class="mcp-sheet-secret-label" for="${escapeHtml(fieldId)}">${escapeHtml(label)}</label>
       <div class="mcp-sheet-secret-wrap">
        <input id="${escapeHtml(fieldId)}" class="mcp-sheet-secret-input" type="password" autocomplete="off" spellcheck="false"
         data-server-index="${sIdx}" data-kind="${escapeHtml(ms.kind)}" data-key="${escapeHtml(ms.key)}"
         placeholder="${escapeHtml(ms.placeholder || I18n.t('mcp.card.secretPlaceholder'))}">
        <button type="button" class="mcp-sheet-eye" aria-label="${escapeHtml(I18n.t('settings.key.show'))}" aria-pressed="false">${Glyphs.eye}</button>
       </div>
      </div>`);
    }
   });
  }

  const allItems = action === 'remove' ? [target].filter(Boolean) : this.servers;
  const hasStdio = allItems.some(s => s?.transport === 'stdio');
  const transports = [...new Set(allItems.map(s => transportLabel(s?.transport)))];
  const factsHtml = [
   ...transports.map(tr => `<span class="mcp-sheet-fact">${escapeHtml(tr)}</span>`),
   hasStdio ? `<span class="mcp-sheet-fact is-local">${escapeHtml(I18n.t('mcp.card.localProcess'))}</span>` : '',
   `<button type="button" class="mcp-sheet-inside" aria-expanded="false">${escapeHtml(I18n.t('mcp.card.show'))}</button>`,
  ].filter(Boolean).join('');

  const detailsListHtml = allItems.map(srv => {
   const keys = [...Object.keys(srv.env || {}), ...Object.keys(srv.headers || {})];
   return `
    <div class="mcp-sheet-detail-item">
     <div class="mcp-sheet-detail-head">
      <span class="mcp-sheet-detail-name">${escapeHtml(srv.name || 'MCP')}</span>
      <span class="mcp-sheet-detail-tr">${escapeHtml(transportLabel(srv.transport))}</span>
     </div>
     <code class="mcp-sheet-code">${escapeHtml(commandPreview(srv))}</code>
     ${keys.length ? `<div class="mcp-sheet-chips">${keys.map(k => `<span class="mcp-sheet-chip">${escapeHtml(k)}</span>`).join('')}</div>` : ''}
    </div>`;
  }).join('');

  const aboutText = action === 'remove'
   ? I18n.t('mcp.card.removeAbout')
   : secretFieldsHtml.length
    ? I18n.t('mcp.card.connectSecretsAbout')
    : I18n.t('mcp.card.connectAbout');

  const confirmLabel = action === 'remove' ? I18n.t('mcp.card.remove') : I18n.t('mcp.card.connect');

  this.el.innerHTML = `
   <div class="mcp-fan" aria-hidden="true">${buildFanCards(action, this.servers, target)}</div>
   <div class="mcp-sheet-icon" aria-hidden="true">${Glyphs.mcp}</div>
   <div class="mcp-sheet-body">
    <span class="mcp-sheet-tag">${tagIcon}<span>${escapeHtml(tagText)}</span></span>
    <h3 class="mcp-sheet-title"><span class="mcp-sheet-line">${headHtml}</span>${nameHtml}</h3>
    <p class="mcp-sheet-about">${escapeHtml(aboutText)}</p>
    <div class="mcp-sheet-facts">${factsHtml}</div>
    <div class="mcp-sheet-details" hidden>
     <div class="mcp-sheet-inner">${detailsListHtml}</div>
    </div>
    ${secretFieldsHtml.length ? `<div class="mcp-sheet-secrets">${secretFieldsHtml.join('')}</div>` : ''}
    <button type="button" class="mcp-sheet-add${action === 'remove' ? ' is-danger' : ''}">${action === 'remove' ? '' : PLUS_SVG}<span>${escapeHtml(confirmLabel)}</span></button>
    <button type="button" class="mcp-sheet-later">${escapeHtml(I18n.t('mcp.card.later'))}</button>
   </div>`;

  this.revealBtn = this.el.querySelector('.mcp-sheet-inside');
  this.detailsEl = this.el.querySelector('.mcp-sheet-details');
  this.allowBtn = this.el.querySelector('.mcp-sheet-add');
  this.denyBtn = this.el.querySelector('.mcp-sheet-later');

  this.revealBtn.addEventListener('click', () => this.toggleDetails(!this.el.classList.contains('is-open')));

  for (const eye of this.el.querySelectorAll('.mcp-sheet-eye')) {
   eye.addEventListener('click', () => {
    const input = eye.previousElementSibling;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    eye.setAttribute('aria-pressed', String(show));
    eye.classList.toggle('is-revealed', show);
   });
  }

  this.allowBtn.addEventListener('click', () => this.settle('allow'));
  this.denyBtn.addEventListener('click', () => this.settle('deny'));
  this.el.addEventListener('keydown', e => {
   if (e.key === 'Enter' && e.target.classList.contains('mcp-sheet-secret-input')) {
    e.preventDefault();
    this.settle('allow');
   } else if (e.key === 'Escape') {
    e.preventDefault();
    this.settle('deny');
   }
  });

  this.answer = new Promise(resolve => { this.finish = resolve; });
  if (!reducedMotion()) {
   this.el.classList.add('is-coming');
   this.el.animate([CARD_ANIM.from, CARD_ANIM.rest], CARD_ANIM.open);
   this.el.addEventListener('animationend', event => { if (event.target === this.allowBtn) this.el.classList.remove('is-coming'); });
  }
 }

 toggleDetails(open) {
  const box = this.detailsEl;
  this.el.classList.toggle('is-open', open);
  this.revealBtn.setAttribute('aria-expanded', String(open));
  this.revealBtn.textContent = I18n.t(open ? 'mcp.card.hide' : 'mcp.card.show');
  if (reducedMotion()) { box.hidden = !open; return; }
  const from = box.hidden ? 0 : box.offsetHeight;
  box.hidden = false;
  const to = open ? box.scrollHeight : 0;
  for (const anim of box.getAnimations({ subtree: true })) anim.cancel();
  box.animate([{ height: `${from}px` }, { height: `${to}px` }], CARD_ANIM.reveal).finished.then(() => { if (!this.el.classList.contains('is-open')) box.hidden = true; }, () => {});
  box.firstElementChild?.animate(open
   ? [{ opacity: 0, filter: 'blur(4px)', transform: 'translateY(-6px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }]
   : [{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(4px)' }], { ...CARD_ANIM.reveal, duration: open ? CARD_ANIM.reveal.duration : 220 });
 }

 collectServersWithSecrets() {
  const copy = this.servers.map(s => ({
   ...s,
   env: { ...(s.env || {}) },
   headers: { ...(s.headers || {}) },
  }));
  for (const input of this.el.querySelectorAll('.mcp-sheet-secret-input')) {
   const idx = Number(input.dataset.serverIndex);
   const kind = input.dataset.kind;
   const key = input.dataset.key;
   const val = input.value.trim();
   if (!copy[idx] || !key) continue;
   if (val) {
    if (kind === 'header') copy[idx].headers[key] = val;
    else copy[idx].env[key] = val;
   }
  }
  return copy;
 }

 settle(choice) {
  if (this.settled) return;
  this.settled = true;
  const servers = choice === 'allow' ? this.collectServersWithSecrets() : [];
  this.el.classList.add('is-answered');
  this.el.classList.toggle('is-allowed', choice === 'allow');
  for (const btn of this.el.querySelectorAll('button, input')) btn.disabled = true;
  this.finish({ choice, servers });
 }

 dismiss() {
  const el = this.el;
  if (!el.isConnected) return;
  if (reducedMotion()) { el.remove(); return; }
  const done = () => el.remove();
  el.animate([CARD_ANIM.rest, CARD_ANIM.away], CARD_ANIM.close).finished.then(() => {
   const style = getComputedStyle(el);
   el.animate([
    { height: `${el.offsetHeight}px`, marginTop: style.marginTop, marginBottom: style.marginBottom, opacity: 0 },
    { height: '0px', marginTop: '0px', marginBottom: '0px', opacity: 0 },
   ], CARD_ANIM.shut).finished.then(done, done);
  }, done);
 }
}

// ---- Persisted thread pill (McpPill)

function toolCountText(count) {
 const n = Math.abs(Number(count) || 0), mod10 = n % 10, mod100 = n % 100;
 const key = mod10 === 1 && mod100 !== 11 ? 'mcp.tools.one'
  : (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) && I18n.has?.('mcp.tools.few')) ? 'mcp.tools.few'
  : 'mcp.tools.many';
 return I18n.t(key, { count: n });
}

const McpPill = {
 onOpen: null,
 build(entry) {
  const el = document.createElement('div');
  el.className = `thread-note is-mcp is-${entry.kind || 'connected'}`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'thread-note-pill';
  const labelKey = entry.kind === 'removed' ? 'mcp.pill.removed'
   : entry.kind === 'updated' ? 'mcp.pill.updated'
   : entry.kind === 'error' ? 'mcp.pill.error'
   : 'mcp.pill.connected';
  const labelWord = I18n.t(labelKey, { name: entry.name || 'MCP' });
  const countWord = typeof entry.tools === 'number' && entry.kind !== 'removed' && entry.kind !== 'error'
   ? toolCountText(entry.tools)
   : '';
  btn.innerHTML = `<span class="thread-note-sign" aria-hidden="true">${Glyphs.mcp}</span><span class="thread-note-label">${escapeHtml(labelWord)}</span>${countWord ? `<span class="thread-note-text">${escapeHtml(countWord)}</span>` : ''}`;
  if (entry.detail) btn.title = entry.detail;
  btn.addEventListener('click', () => McpPill.onOpen?.(entry));
  el.append(btn);
  return el;
 },
 enter(el) {
  if (!el || reducedMotion()) return;
  el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
 },
};

window.MCP = {
 available: !!bridge,
 load,
 refreshList,
 watch,
 snapshot: () => snapshot,
 servers: () => snapshot.servers || [],
 schemas,
 toolAllowed,
 isTool,
 resolve,
 findServer,
 lines,
 call,
 cancel,
 parse: raw => bridge ? bridge.parse(raw) : Promise.resolve({ servers: [], error: 'Not in desktop app' }),
 discover: () => bridge ? bridge.discover() : Promise.resolve([]),
 add: (spec, opts) => bridge ? bridge.add(spec, opts) : Promise.resolve({ ok: false, error: 'Not in desktop app' }),
 update: (id, changes, opts) => bridge ? bridge.update(id, changes, opts) : Promise.resolve({ ok: false, error: 'Not in desktop app' }),
 remove: id => bridge ? bridge.remove(id) : Promise.resolve({ ok: false, error: 'Not in desktop app' }),
 toggle: (id, enabled) => bridge ? bridge.toggle(id, enabled) : Promise.resolve({ ok: false, error: 'Not in desktop app' }),
 toggleTool: (id, toolName, enabled) => bridge ? bridge.toggleTool(id, toolName, enabled) : Promise.resolve({ ok: false, error: 'Not in desktop app' }),
 connect: id => bridge ? bridge.connect(id) : Promise.resolve({ ok: false, error: 'Not in desktop app' }),
 disconnect: id => bridge ? bridge.disconnect(id) : Promise.resolve({ ok: false }),
 refresh: id => bridge ? bridge.refresh(id) : Promise.resolve({ ok: false, error: 'Not in desktop app' }),
 authLogin: id => bridge ? bridge.authLogin(id) : Promise.resolve({ ok: false, error: 'Not in desktop app' }),
 authCancel: id => bridge ? bridge.authCancel(id) : Promise.resolve({ ok: false }),
 authLogout: id => bridge ? bridge.authLogout(id) : Promise.resolve({ ok: false, error: 'Not in desktop app' }),
 openConfig: () => bridge ? bridge.openConfig() : Promise.resolve(false),
 // Internal helper for tests
 _applySnapshot: applySnapshot,
};

window.McpCard = McpCard;
window.McpPill = McpPill;
})();
