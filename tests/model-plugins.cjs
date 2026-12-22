'use strict';
// Per-model plugin scope: registry persistence + renderer gating for plugins, skills, and MCP tools.
// Runs real desktop/plugins.js, plugins.js, skills.js and mcp.js in lightweight sandboxes; no network or model is touched.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const PluginsHost = require(path.join(__dirname, '..', 'desktop', 'plugins.js'));

let count = 0;
const check = (name, ok, detail = '') => {
 assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`);
 count++;
 console.log(`ok  ${name}`);
};

(async () => {
 // --- 1. PluginManager stores, normalizes and persists the per-model pattern -------------------------------------------------
 const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'og-model-plugins-'));
 try {
  const pluginsDir = path.join(tmp, 'plugins');
  const registryFile = path.join(tmp, 'plugins.json');
  const src = path.join(tmp, 'src-model-plugin');
  fs.mkdirSync(path.join(src, '.claude-plugin'), { recursive: true });
  fs.mkdirSync(path.join(src, 'skills', 'ponytail-test'), { recursive: true });
  fs.mkdirSync(path.join(src, 'commands'), { recursive: true });
  fs.mkdirSync(path.join(src, 'rules'), { recursive: true });
  fs.writeFileSync(path.join(src, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'model-plugin', version: '1.0.0' }));
  fs.writeFileSync(path.join(src, 'skills', 'ponytail-test', 'SKILL.md'), '---\nname: ponytail-test\ndescription: Lazy test skill.\n---\nBe lazy.\n');
  fs.writeFileSync(path.join(src, 'commands', 'hello.md'), '---\ndescription: Say hello\n---\nHello.\n');
  fs.writeFileSync(path.join(src, 'rules', 'style.md'), '---\ndescription: Minimal diffs\n---\nKeep diffs minimal.\n');

  const makeMgr = () => new PluginsHost.PluginManager({ pluginsDir, registryFile, getMcpManager: () => null });
  const mgr = makeMgr();
  const ready = await mgr.prepare(src);
  check('prepare() stages a local plugin bundle', !!ready.token && ready.plugin.id === 'model-plugin');
  const committed = await mgr.commit(ready.token, { connectMcp: false });
  check('new plugin starts global (models is empty)', committed.ok && mgr.snapshot().plugins[0].models === '');

  const set = mgr.setModels('model-plugin', ' opencode-go:deepseek-v4.1-flash ');
  check('setModels() trims and returns updated plugin', set.ok && set.plugin.models === 'opencode-go:deepseek-v4.1-flash');
  const saved = JSON.parse(fs.readFileSync(registryFile, 'utf8'));
  check('per-model pattern persists in plugins.json', saved.plugins[0].models === 'opencode-go:deepseek-v4.1-flash');
  check('reloading Manager restores per-model pattern', makeMgr().snapshot().plugins[0].models === 'opencode-go:deepseek-v4.1-flash');
  check('setModels() rejects an unknown plugin id', mgr.setModels('missing', 'x').ok === false);
  check('setModels() caps pattern length at 120', mgr.setModels('model-plugin', 'x'.repeat(300)).plugin.models.length === 120);

  await mgr.toggle('model-plugin', false);
  await mgr.toggle('model-plugin', true);
  check('toggle() preserves the per-model pattern', mgr.snapshot().plugins[0].models === 'x'.repeat(120));
  mgr.setModels('model-plugin', 'opencode-go:deepseek-v4.1-flash');
  check('enabledSkillEntries() still exposes pluginId for renderer-side scope filtering',
   mgr.enabledSkillEntries().some(e => e.name === 'ponytail-test' && e.pluginId === 'model-plugin'));
 } finally {
  fs.rmSync(tmp, { recursive: true, force: true });
 }

 // --- 2. Renderer plugin scope, Skills gating, and MCP tool/schema gating --------------------------------------------------
 const items = [
  { name: 'global-skill', description: 'Global skill', from: 'agents' },
  { name: 'ponytail', description: 'Lazy senior dev', from: 'plugin:pony', pluginId: 'pony' },
  { name: 'pony-audit', description: 'Audit command', from: 'plugin:pony', pluginId: 'pony', isCommand: true },
  { name: 'global-cmd', description: 'Global command', from: 'plugin:global', pluginId: 'global', isCommand: true },
 ];
 const bodies = { ponytail: 'Ponytail skill body', 'pony-audit': 'Audit body', 'global-skill': 'Global body', 'global-cmd': 'Global cmd body' };
 const mcpCalls = { readResource: [], getPrompt: [], call: [] };
 const sandbox = {
  console,
  setTimeout, clearTimeout,
  document: { createElement: () => ({ setAttribute() {}, querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} }, style: {} }) },
  openghost: {
   skills: {
    onChange() {},
    list: async () => items,
    read: async name => ({ name, body: bodies[name] || `${name} body`, dir: '/skills', files: [], compatibility: '', license: '' }),
   },
   mcp: {
    onChange() {},
    list: async () => ({ servers: [] }),
    readResource: async (_callId, serverId, uri) => { mcpCalls.readResource.push([serverId, uri]); return { text: `Resource ${uri}` }; },
    getPrompt: async (_callId, serverId, name) => { mcpCalls.getPrompt.push([serverId, name]); return { text: `Prompt ${name}` }; },
    call: async (_callId, serverId, toolName) => { mcpCalls.call.push([serverId, toolName]); return 'tool-output'; },
   },
  },
 };
 sandbox.window = sandbox;
 vm.runInNewContext(read('plugins.js'), sandbox, { filename: 'plugins.js' });
 vm.runInNewContext(read('skills.js'), sandbox, { filename: 'skills.js' });
 vm.runInNewContext(read('mcp.js'), sandbox, { filename: 'mcp.js' });
 const Plugins = sandbox.Plugins, Skills = sandbox.Skills, MCP = sandbox.MCP;
 Plugins._applySnapshot({
  dir: '/plugins',
  starters: [],
  plugins: [
   { id: 'pony', name: 'pony', displayName: 'Ponytail', enabled: true, models: 'opencode-go:deepseek-v4.1-flash', skills: [{ name: 'ponytail', description: 'Lazy' }], commands: [{ name: 'pony-audit', description: 'Audit' }], rules: [{ name: 'lazy', body: 'Keep diffs small.' }], mcpServers: [{ name: 'PonySrv' }] },
   { id: 'global', name: 'global', displayName: 'Global Plugin', enabled: true, models: '', skills: [{ name: 'global-cmd', description: 'Global' }], commands: [], rules: [{ name: 'global-rule', body: 'Global guideline.' }], mcpServers: [] },
   { id: 'off', name: 'off', displayName: 'Disabled Plugin', enabled: false, models: '', skills: [], commands: [], rules: [{ name: 'off', body: 'Hidden guideline.' }], mcpServers: [] },
  ],
 });

 const flash = { id: 'opencode-go:deepseek-v4.1-flash', provider: 'opencode-go', model: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash 1214' };
 const sameProviderGpt = { id: 'opencode-go:gpt-5.6-luna', provider: 'opencode-go', model: 'gpt-5.6-luna' };
 const chatgpt = { id: 'chatgpt:gpt-6.3-astra', provider: 'chatgpt', model: 'gpt-6.3-astra' };

 check('Plugins.allows() matches exact model id, including model api field', Plugins.allows('pony', flash));
 check('Plugins.allows() rejects other models and other providers', !Plugins.allows('pony', sameProviderGpt) && !Plugins.allows('pony', chatgpt));
 check('Plugins.allows() treats empty models as global', Plugins.allows('global', flash) && Plugins.allows('global', chatgpt));
 check('Plugins.allows() rejects disabled plugin even without a model config', !Plugins.allows('off', null));
 check('model pattern matching works for globs, provider:*, and comma lists',
  Plugins.matchModel('opencode-go:*', flash) && !Plugins.matchModel('opencode-go:*', chatgpt) &&
  Plugins.matchModel('*deepseek-v4.1-flash*', flash) && !Plugins.matchModel('*deepseek-v4.1-flash*', chatgpt) &&
  Plugins.matchModel('chatgpt:*, opencode-go:deepseek-*', flash) && Plugins.matchModel('chatgpt:*, opencode-go:deepseek-*', chatgpt));
 check('Plugins.lines() includes scoped plugins/rules only for the matching model',
  Plugins.lines(flash).includes('- Ponytail') && Plugins.lines(flash).includes('[Plugin rule: Ponytail / lazy]') &&
  Plugins.lines(flash).includes('[Plugin rule: Global Plugin / global-rule]') &&
  !Plugins.lines(chatgpt).includes('Ponytail') && !Plugins.lines(chatgpt).includes('Keep diffs small.') &&
  Plugins.lines(chatgpt).includes('[Plugin rule: Global Plugin / global-rule]') &&
  !Plugins.lines(flash).includes('Hidden guideline.'));
 check('Plugins.lines() without config keeps backward-compatible enabled listing', Plugins.lines().includes('Ponytail') && Plugins.lines().includes('Global Plugin'));

 await Skills.refresh();
 check('Skills catalog filters scoped plugin skills and /commands per model',
  Skills.lines('/repo', flash).includes('- ponytail:') && Skills.lines('/repo', flash).includes('- pony-audit:') &&
  !Skills.lines('/repo', chatgpt).includes('- ponytail:') && !Skills.lines('/repo', chatgpt).includes('- pony-audit:') &&
  Skills.lines('/repo', chatgpt).includes('- global-skill:') && Skills.lines('/repo', chatgpt).includes('- global-cmd:'));
 check('Skills.find() and mentions() ignore scoped plugin skills for non-matching models',
  !!Skills.find('ponytail', '/repo', flash) && !Skills.find('ponytail', '/repo', chatgpt) &&
  Skills.mentions('/ponytail /global-skill', '/repo', flash).join(',') === 'ponytail,global-skill' &&
  Skills.mentions('/ponytail /global-skill', '/repo', chatgpt).join(',') === 'global-skill' &&
  Skills.spans('/ponytail', '/repo', chatgpt).length === 0 && Skills.spans('/ponytail', '/repo', flash).length === 1);
 check('Skills.content() refuses scoped plugin skills for non-matching models',
  (await Skills.content('ponytail', '/repo', chatgpt)) === null &&
  (await Skills.content('ponytail', '/repo', flash)).includes('<skill_content name="ponytail">') &&
  (await Skills.content('ponytail', '/repo', flash)).includes('Ponytail skill body'));
 Skills.config = flash;
 check('Skills default config follows the active chat model for composer/UI helpers',
  !!Skills.find('ponytail', '/repo') && Skills.of('/repo').some(s => s.name === 'ponytail'));
 Skills.config = chatgpt;
 check('Skills default config hides scoped plugin skills when the active model changes',
  !Skills.find('ponytail', '/repo') && !Skills.of('/repo').some(s => s.name === 'ponytail'));

 MCP._applySnapshot({
  file: 'mcp.json',
  servers: [
   { id: 's-pony', name: 'PonySrv', pluginId: 'pony', enabled: true, status: 'connected', tools: [{ name: 'lazy_tool', description: 'Lazy', inputSchema: { type: 'object' } }], resources: [{ uri: 'pony://1', name: 'PonyDoc' }], prompts: [{ name: 'pony_prompt', description: 'Pony prompt' }] },
   { id: 's-global', name: 'GlobalSrv', pluginId: 'global', enabled: true, status: 'connected', tools: [{ name: 'global_tool', description: 'Global', inputSchema: { type: 'object' } }], resources: [], prompts: [] },
   { id: 's-user', name: 'UserSrv', enabled: true, status: 'connected', tools: [{ name: 'user_tool', description: 'User', inputSchema: { type: 'object' } }], resources: [], prompts: [] },
  ],
 });
 const fnNames = cfg => MCP.schemas(cfg).map(s => s.function.name);
 check('MCP.schemas() exposes scoped plugin tools only for the matching model',
  fnNames(flash).includes('mcp__ponysrv__lazy_tool') && !fnNames(chatgpt).includes('mcp__ponysrv__lazy_tool') &&
  fnNames(chatgpt).includes('mcp__globalsrv__global_tool') && fnNames(chatgpt).includes('mcp__usersrv__user_tool'));
 check('MCP.schemas() gates aggregate resource tool to models allowed to see its plugin',
  fnNames(flash).includes('mcp_resource') && !fnNames(chatgpt).includes('mcp_resource'));
 check('MCP.schemas() without config preserves all connected tools', fnNames().includes('mcp__ponysrv__lazy_tool') && fnNames().includes('mcp_resource'));
 check('MCP.lines() filters scoped plugin servers per model',
  MCP.lines(flash).includes('- PonySrv [connected') && !MCP.lines(chatgpt).includes('PonySrv') &&
  MCP.lines(chatgpt).includes('- GlobalSrv [connected') && MCP.lines(chatgpt).includes('- UserSrv [connected'));
 check('MCP.toolAllowed() blocks a disallowed model from calling a scoped plugin tool',
  MCP.toolAllowed('mcp__ponysrv__lazy_tool', flash) && !MCP.toolAllowed('mcp__ponysrv__lazy_tool', chatgpt) &&
  MCP.toolAllowed('mcp__globalsrv__global_tool', chatgpt) && !MCP.toolAllowed('mcp_resource', chatgpt));
 check('MCP.schemas() gates aggregate prompt tool to models allowed to see its plugin',
  fnNames(flash).includes('mcp_prompt') && !fnNames(chatgpt).includes('mcp_prompt'));
 const resourceListFlash = await MCP.call('call-1', 'mcp_resource', { action: 'list' }, flash);
 const resourceListGpt = await MCP.call('call-2', 'mcp_resource', { action: 'list' }, chatgpt);
 check('MCP resource list returns only servers in the model scope',
  resourceListFlash.includes('PonyDoc') && !resourceListGpt.includes('PonyDoc') && resourceListGpt === 'No MCP resources are available.');
 check('MCP resource list and read reject a server outside the model scope',
  (await MCP.call('call-3', 'mcp_resource', { action: 'list', server: 'PonySrv' }, chatgpt)).startsWith('Error:') &&
  (await MCP.call('call-4', 'mcp_resource', { action: 'read', server: 'PonySrv', uri: 'pony://1' }, chatgpt)).startsWith('Error:') &&
  mcpCalls.readResource.length === 0 &&
  (await MCP.call('call-5', 'mcp_resource', { action: 'read', server: 'PonySrv', uri: 'pony://1' }, flash)) === 'Resource pony://1' &&
  mcpCalls.readResource[0][0] === 's-pony');
 check('MCP prompt get rejects a server outside the model scope',
  (await MCP.call('call-6', 'mcp_prompt', { action: 'get', server: 'PonySrv', name: 'pony_prompt' }, chatgpt)).startsWith('Error:') &&
  mcpCalls.getPrompt.length === 0 &&
  (await MCP.call('call-7', 'mcp_prompt', { action: 'get', server: 'PonySrv', name: 'pony_prompt' }, flash)) === 'Prompt pony_prompt' &&
  mcpCalls.getPrompt[0][0] === 's-pony');
 check('MCP direct tool call enforces the model scope as well',
  (await MCP.call('call-8', 'mcp__ponysrv__lazy_tool', {}, chatgpt)).startsWith('Error:') && mcpCalls.call.length === 0 &&
  (await MCP.call('call-9', 'mcp__ponysrv__lazy_tool', {}, flash)) === 'tool-output' && mcpCalls.call[0][0] === 's-pony');
 check('renderer passes the model config through the existing AgentTools.run path',
  read('agent-tools.js').includes("MCP.call(id, name, args, config)") &&
  read('chat.js').includes("config: window.MCP?.isTool?.(name) ? (turn.config || this.config?.(conv) || null) : null") &&
  read('helpers.js').includes("config: window.MCP?.isTool?.(name) ? (turn.config || null) : null"));

 // --- 3. App-style popover picker structure, independence from PR #66, and i18n parity --------------------------------------
 const settingsMcpSrc = read('settings-mcp.js');
 const mcpCssSrc = read('mcp.css');
 check('settings-mcp.js uses frosted .lang-menu popover button instead of native <select>',
  !settingsMcpSrc.includes('<select') &&
  settingsMcpSrc.includes('lang-button ext-plugin-scope-btn') &&
  settingsMcpSrc.includes('lang-menu ext-plugin-scope-menu') &&
  settingsMcpSrc.includes('role="listbox"') &&
  settingsMcpSrc.includes('aria-selected='));
 check('plugin scope UI has zero dependency on PR #66 wrapper keys or CSS',
  !settingsMcpSrc.includes('settings.wrappers.') && !settingsMcpSrc.includes('wrapper-menu') &&
  !mcpCssSrc.includes('wrapper-menu'));

 // Exercise pluginScopeLabel and paintPluginScopeMenu in a lightweight sandbox
 const uiSandbox = {
  console,
  navigator: { platform: 'Win32' },
  I18n: {
   t: (key, params = {}) => ({
    'ext.plugin.scope': 'Models',
    'ext.plugin.scope.all': 'All models',
    'ext.plugin.scope.allOf': `All ${params.provider || ''} models`,
    'ext.plugin.scope.search': 'Search models or type a pattern…',
    'ext.plugin.scope.usePattern': `Use pattern “${params.pattern || ''}”`,
    'ext.plugin.scope.noModels': 'No connected models yet',
   }[key] || key),
  },
  Plugins,
 };
 uiSandbox.window = uiSandbox;
 vm.runInNewContext(settingsMcpSrc, uiSandbox, { filename: 'settings-mcp.js' });
 const listEl = { innerHTML: '' };
 const fakeHub = Object.create(uiSandbox.McpSettings.prototype);
 fakeHub.settings = {
  models: [
   { id: 'opencode-go:deepseek-v4.1-flash', provider: 'opencode-go', name: 'DeepSeek V4.1 Flash 1214' },
   { id: 'chatgpt:gpt-6.3-astra', provider: 'chatgpt', name: 'GPT-6.3 Astra' },
  ],
  providerName: p => ({ 'opencode-go': 'OpenCode Go', chatgpt: 'ChatGPT' }[p] || p),
 };
 fakeHub.pluginScopeMenu = { querySelector: sel => sel === '.ext-plugin-scope-list' ? listEl : null };
 check('pluginScopeLabel formats empty, model, provider:*, and custom patterns',
  fakeHub.pluginScopeLabel('') === 'All models' &&
  fakeHub.pluginScopeLabel('opencode-go:deepseek-v4.1-flash') === 'DeepSeek V4.1 Flash 1214' &&
  fakeHub.pluginScopeLabel('opencode-go:*') === 'All OpenCode Go models' &&
  fakeHub.pluginScopeLabel('deepseek:*, openrouter:*') === 'deepseek:*, openrouter:*');
 fakeHub.paintPluginScopeMenu('pony', '');
 check('paintPluginScopeMenu renders All models, provider groups, and marks active option aria-selected',
  listEl.innerHTML.includes('data-value=""') &&
  listEl.innerHTML.includes('ext-plugin-scope-head">OpenCode Go</div>') &&
  listEl.innerHTML.includes('data-value="opencode-go:*"') &&
  listEl.innerHTML.includes('data-value="opencode-go:deepseek-v4.1-flash" aria-selected="true"'));
 fakeHub.paintPluginScopeMenu('pony', 'astra');
 check('paintPluginScopeMenu filters by search query and offers custom pattern option',
  listEl.innerHTML.includes('GPT-6.3 Astra') &&
  !listEl.innerHTML.includes('DeepSeek V4.1 Flash 1214') &&
  listEl.innerHTML.includes('Use pattern “astra”'));

 // --- 4. All 7 locales carry all Extensions scope keys ----------------------------------------------------------------------
 const keys = [
  'ext.plugin.scope',
  'ext.plugin.scope.all',
  'ext.plugin.scope.allOf',
  'ext.plugin.scope.search',
  'ext.plugin.scope.usePattern',
  'ext.plugin.scope.noModels',
  'ext.plugin.scope.hint',
 ];
 for (const file of ['i18n.js', 'i18n-fr.js', 'i18n-it.js', 'i18n-pt.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-zh.js']) {
  const src = read(file);
  const missing = keys.filter(k => !src.includes(`'${k}':`));
  check(`${file} has all ${keys.length} plugin scope i18n keys`, missing.length === 0, missing.join(', '));
 }

 console.log(`\n${count} checks passed.`);
})().catch(err => {
 console.error(err);
 process.exit(1);
});
