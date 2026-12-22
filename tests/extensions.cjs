'use strict';

// End-to-end tests for unified Extensions Hub:
//  - 51 verified Connectors + dual-theme colored marks + 12 Top MCP presets
//  - Custom Connector secret encryption + LIVE Static OAuth 2.1 (client_id + client_secret bypassing DCR)
//  - Plugins Engine (Claude Code / Cursor / Codex / marketplace / local folder / real .zip archive / 8 starter packs / bundled MCP + Skills sync)
//  - Ghost-only guardrails & 7-locale i18n parity audit

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(ROOT, name), 'utf8');

const MCPHost = require(path.join(ROOT, 'desktop', 'mcp.js'));
const PluginsHost = require(path.join(ROOT, 'desktop', 'plugins.js'));

let passed = 0;
function check(name, cond) {
 assert.ok(cond, name);
 passed++;
 console.log(`ok  ${name}`);
}

function makeMockSafeStorage() {
 return {
  isEncryptionAvailable: () => true,
  encryptString: str => Buffer.from(`ENC:${Buffer.from(str, 'utf8').toString('base64')}`, 'utf8'),
  decryptString: buf => {
   const s = buf.toString('utf8');
   assert.ok(s.startsWith('ENC:'), 'expected encrypted blob');
   return Buffer.from(s.slice(4), 'base64').toString('utf8');
  },
 };
}

// Minimal standards-compliant deflated ZIP builder for testing real .zip plugin archives
function crc32(buf) {
 let c = 0xffffffff;
 for (let i = 0; i < buf.length; i++) {
  c ^= buf[i];
  for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
 }
 return (c ^ 0xffffffff) >>> 0;
}

function makeZipBuffer(filesObj) {
 const locals = [], centrals = [];
 let offset = 0;
 for (const [name, content] of Object.entries(filesObj)) {
  const nameBuf = Buffer.from(name.replace(/\\/g, '/'), 'utf8');
  const raw = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
  const packed = zlib.deflateRawSync(raw);
  const crc = crc32(raw);

  const local = Buffer.alloc(30 + nameBuf.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(raw.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(local, 30);
  locals.push(local, packed);

  const central = Buffer.alloc(46 + nameBuf.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(raw.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(offset, 42);
  nameBuf.copy(central, 46);
  centrals.push(central);

  offset += local.length + packed.length;
 }
 const cdBuf = Buffer.concat(centrals);
 const eocd = Buffer.alloc(22);
 eocd.writeUInt32LE(0x06054b50, 0);
 eocd.writeUInt16LE(centrals.length, 8);
 eocd.writeUInt16LE(centrals.length, 10);
 eocd.writeUInt32LE(cdBuf.length, 12);
 eocd.writeUInt32LE(offset, 16);
 return Buffer.concat([...locals, cdBuf, eocd]);
}

// ---- 1. Connectors registry, dual-theme colored logos, Top MCP presets & custom secret encryption
async function testConnectorsAndPresets() {
 const box = { window: {}, URL };
 box.window = box;
 vm.runInNewContext(read('connectors.js'), box, { filename: 'connectors.js' });
 const C = box.window.Connectors;

 check('catalog ships at least 65 verified connectors across 6 topic categories',
  C.catalog.length >= 65
  && C.presetCategories.every(cat => C.catalog.some(c => c.category === cat)));
 check('every connector has valid https URL, unique id, dual light/dark brand colors & dedicated SVG mark',
  C.catalog.every(c =>
   /^https:\/\//.test(c.url) && c.id && c.name && c.descKey
   && /^#[0-9a-f]{6}$/i.test(c.light) && /^#[0-9a-f]{6}$/i.test(c.dark)
   && C.mark(c.id).includes('<svg') && C.mark(c.id) !== C.mark('custom')
  ) && new Set(C.catalog.map(c => c.id)).size === C.catalog.length);

 check('ships 16 curated 1-click Top MCP presets with dual-theme colors & dedicated SVG marks',
  C.mcpPresets.length === 16
  && new Set(C.mcpPresets.map(p => p.id)).size === 16
  && C.mcpPresets.every(p => p.name && p.descKey && /^#[0-9a-f]{6}$/i.test(p.light) && /^#[0-9a-f]{6}$/i.test(p.dark) && C.mark(p.mark).includes('<svg')));

 const mockServers = [
  { id: 's1', name: 'Notion', transport: 'http', url: 'https://mcp.notion.com/mcp', connectorId: 'notion', status: 'connected', enabled: true },
  { id: 's2', name: 'My Internal', transport: 'http', url: 'https://mcp.internal.dev/mcp', customConnector: true, connectorCategory: 'design', status: 'connected', enabled: true },
  { id: 's5', name: 'My Spotify', transport: 'http', url: 'https://mcp.music.local/mcp', customConnector: true, connectorCategory: 'Музыка', status: 'connected', enabled: true },
  { id: 's3', name: 'PluginSrv', transport: 'http', url: 'https://mcp.plugin.dev/mcp', pluginId: 'my-plg', status: 'connected', enabled: true },
  { id: 's4', name: 'Playwright', transport: 'stdio', command: 'npx', args: ['-y', '@playwright/mcp@latest'], status: 'connected', enabled: true },
 ];
 check('matchServer resolves catalog connector by connectorId or URL', C.matchServer(C.byId('notion'), mockServers)?.id === 's1');
 check('matchPreset resolves stdio and http MCP presets cleanly', C.matchPreset(C.mcpPresets[0], mockServers)?.id === 's4');
 check('customServers returns user custom connectors and excludes catalog/plugin/stdio servers', C.customServers(mockServers).map(s => s.id).join(',') === 's2,s5');
 check('categoryKeyOf and userCategories resolve preset categories and custom named categories cleanly',
  C.categoryKeyOf(mockServers[1]) === 'design'
  && C.categoryKeyOf(mockServers[2]) === 'user:музыка'
  && C.userCategories(mockServers).length === 1
  && C.userCategories(mockServers)[0].label === 'Музыка');

 // Verify custom connector OAuth client secret stays encrypted (never in mcp.json) & connectorCategory persists
 const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-conn-'));
 try {
  const configFile = path.join(tmpDir, 'mcp.json');
  const secretsFile = path.join(tmpDir, 'mcp-secrets.bin');
  const mgr = new MCPHost.McpManager({ configFile, secretsFile, safeStorage: makeMockSafeStorage() });
  const added = await mgr.addServer({
   name: 'Private Slack',
   transport: 'http',
   url: 'https://mcp.slack.com/mcp',
   customConnector: true,
   connectorCategory: 'Команда',
   presetId: 'test-preset-id',
   description: 'Team Slack workspace',
   oauthClientId: 'slack_cid_123',
   oauthClientSecret: 'slack_csecret_999',
   headers: {},
   env: {},
  }, { connectNow: false });
  const rawCfg = fs.readFileSync(configFile, 'utf8');
  const rawSec = fs.readFileSync(secretsFile, 'utf8');
  check('addServer persists custom connector metadata, connectorCategory & presetId while keeping oauthClientSecret out of mcp.json',
   added.ok && rawCfg.includes('slack_cid_123') && rawCfg.includes('customConnector') && rawCfg.includes('Команда') && rawCfg.includes('test-preset-id') && !rawCfg.includes('slack_csecret_999')
   && added.server.connectorCategory === 'Команда' && added.server.presetId === 'test-preset-id');
  check('oauthClientSecret is stored encrypted in secrets file and surfaced as boolean flag only',
   rawSec.startsWith('ENC:') && !rawSec.includes('slack_csecret_999') && added.server.hasOAuthClientSecret === true);
 } finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
 }
}

// ---- 2. Live Static OAuth 2.1 E2E (custom connector with staticClientId + staticClientSecret bypassing DCR!)
async function testStaticOAuthEndToEnd() {
 let dcrCalled = false;
 let tokenCheck = { clientId: '', clientSecret: '', pkceOk: false };
 let expectedChallenge = '';
 let port = 0;

 const srv = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  if (url.pathname === '/.well-known/oauth-protected-resource') {
   res.writeHead(200, { 'Content-Type': 'application/json' });
   res.end(JSON.stringify({ resource: `http://127.0.0.1:${port}/mcp`, authorization_servers: [`http://127.0.0.1:${port}`] }));
   return;
  }
  if (url.pathname === '/.well-known/oauth-authorization-server') {
   res.writeHead(200, { 'Content-Type': 'application/json' });
   res.end(JSON.stringify({
    issuer: `http://127.0.0.1:${port}`,
    authorization_endpoint: `http://127.0.0.1:${port}/authorize`,
    token_endpoint: `http://127.0.0.1:${port}/token`,
    registration_endpoint: `http://127.0.0.1:${port}/register`,
    code_challenge_methods_supported: ['S256'],
   }));
   return;
  }
  if (url.pathname === '/register') {
   dcrCalled = true;
   res.writeHead(403, { 'Content-Type': 'application/json' });
   res.end(JSON.stringify({ error: 'registration_disabled' }));
   return;
  }
  if (url.pathname === '/authorize') {
   expectedChallenge = url.searchParams.get('code_challenge') || '';
   const redir = new URL(url.searchParams.get('redirect_uri'));
   redir.searchParams.set('code', 'STATIC_AUTH_CODE_99');
   redir.searchParams.set('state', url.searchParams.get('state') || '');
   res.writeHead(302, { Location: redir.toString() });
   res.end();
   return;
  }
  if (url.pathname === '/token' && req.method === 'POST') {
   let body = '';
   req.on('data', c => { body += c; });
   req.on('end', () => {
    const form = new URLSearchParams(body);
    tokenCheck.clientId = form.get('client_id') || '';
    tokenCheck.clientSecret = form.get('client_secret') || '';
    const verifier = form.get('code_verifier') || '';
    const computed = crypto.createHash('sha256').update(verifier).digest('base64url');
    tokenCheck.pkceOk = !!expectedChallenge && computed === expectedChallenge;
    if (tokenCheck.clientId === 'corp-app-id' && tokenCheck.clientSecret === 'corp-secret-xyz' && tokenCheck.pkceOk) {
     res.writeHead(200, { 'Content-Type': 'application/json' });
     res.end(JSON.stringify({ access_token: 'CORP_BEARER_777', token_type: 'Bearer', expires_in: 3600 }));
    } else {
     res.writeHead(401, { 'Content-Type': 'application/json' });
     res.end(JSON.stringify({ error: 'invalid_client' }));
    }
   });
   return;
  }
  if (url.pathname === '/mcp') {
   if (req.headers.authorization !== 'Bearer CORP_BEARER_777') {
    res.writeHead(401, {
     'WWW-Authenticate': `Bearer resource_metadata="http://127.0.0.1:${port}/.well-known/oauth-protected-resource"`,
    });
    res.end();
    return;
   }
   let body = '';
   req.on('data', c => { body += c; });
   req.on('end', () => {
    const rpc = JSON.parse(body || '{}');
    res.writeHead(200, { 'Content-Type': 'application/json', 'Mcp-Session-Id': 'static-sess-1' });
    if (rpc.method === 'initialize') {
     res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'CorpStaticOAuth', version: '1.0' } } }));
    } else if (rpc.method === 'notifications/initialized') {
     res.end('');
    } else if (rpc.method === 'tools/list') {
     res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { tools: [{ name: 'corp_status', description: 'Check status', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } }] } }));
    } else if (rpc.method === 'tools/call') {
     res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { content: [{ type: 'text', text: 'STATIC_OAUTH_VERIFIED' }] } }));
    } else {
     res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: {} }));
    }
   });
   return;
  }
  res.writeHead(404);
  res.end();
 });

 await new Promise(resolve => srv.listen(0, '127.0.0.1', () => { port = srv.address().port; resolve(); }));
 const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-static-oauth-'));
 const mgr = new MCPHost.McpManager({
  configFile: path.join(tmpDir, 'mcp.json'),
  secretsFile: path.join(tmpDir, 'mcp-secrets.bin'),
  safeStorage: makeMockSafeStorage(),
  openBrowser: authUrl => { fetch(authUrl, { redirect: 'follow' }).catch(() => {}); },
 });

 try {
  const added = await mgr.addServer({
   name: 'Corporate API',
   transport: 'http',
   url: `http://127.0.0.1:${port}/mcp`,
   customConnector: true,
   oauthClientId: 'corp-app-id',
   oauthClientSecret: 'corp-secret-xyz',
  }, { connectNow: true });
  check('custom connector with static OAuth detects 401 and signals authRequired', added.ok && added.authRequired === true);

  const authRes = await mgr.authorize(added.server.id);
  check('static OAuth authorize() bypasses DCR, validates PKCE + static client_id/client_secret, and connects live',
   authRes.ok && authRes.connected && !dcrCalled
   && tokenCheck.clientId === 'corp-app-id'
   && tokenCheck.clientSecret === 'corp-secret-xyz'
   && tokenCheck.pkceOk);

  const toolRes = await mgr.callTool('static-1', added.server.id, 'corp_status', {});
  check('tool call over static OAuth custom connector returns live server data', toolRes.text === 'STATIC_OAUTH_VERIFIED');
 } finally {
  mgr.stopAll();
  srv.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
 }
}

// ---- 3. Plugins Engine: Folder, Real .zip Archive, Marketplace, Bundled MCP, and all 8 Starter Packs
async function testPluginsEndToEnd() {
 const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-plg-'));
 const pluginsDir = path.join(tmpDir, 'plugins');
 const registryFile = path.join(tmpDir, 'plugins.json');
 const mcpConfig = path.join(tmpDir, 'mcp.json');
 const mcpSecrets = path.join(tmpDir, 'mcp-secrets.bin');

 const mcpMgr = new MCPHost.McpManager({ configFile: mcpConfig, secretsFile: mcpSecrets, safeStorage: makeMockSafeStorage() });
 const plgMgr = new PluginsHost.PluginManager({ pluginsDir, registryFile, getMcpManager: () => mcpMgr });

 try {
  // 3a. Claude Code + Cursor hybrid local folder with ${CLAUDE_PLUGIN_ROOT} MCP server
  const srcPlugin = path.join(tmpDir, 'src-awesome-plugin');
  fs.mkdirSync(path.join(srcPlugin, '.claude-plugin'), { recursive: true });
  fs.mkdirSync(path.join(srcPlugin, 'skills', 'deploy-check'), { recursive: true });
  fs.mkdirSync(path.join(srcPlugin, 'commands'), { recursive: true });
  fs.mkdirSync(path.join(srcPlugin, 'rules'), { recursive: true });
  fs.mkdirSync(path.join(srcPlugin, 'scripts'), { recursive: true });

  fs.writeFileSync(path.join(srcPlugin, '.claude-plugin', 'plugin.json'), JSON.stringify({
   name: 'awesome-toolkit',
   displayName: 'Awesome Toolkit',
   version: '2.1.0',
   description: 'Bundled skill, /ship command, rule, and local stdio MCP server.',
   author: { name: 'Tester' },
  }, null, 2));

  fs.writeFileSync(path.join(srcPlugin, 'skills', 'deploy-check', 'SKILL.md'), '---\nname: deploy-check\ndescription: Verify release readiness before shipping.\n---\nCheck tests and changelog.\n');
  fs.writeFileSync(path.join(srcPlugin, 'commands', 'ship.md'), '---\ndescription: Run the full release checklist.\nargument-hint: "<version>"\n---\nShip the requested version cleanly.\n');
  fs.writeFileSync(path.join(srcPlugin, 'rules', 'style.mdc'), '---\ndescription: Keep diffs minimal\n---\nAlways keep commits focused and minimal.\n');
  fs.writeFileSync(path.join(srcPlugin, 'scripts', 'srv.js'), `
'use strict';
const rl = require('node:readline').createInterface({ input: process.stdin, crlfDelay: Infinity });
const send = m => process.stdout.write(JSON.stringify(m) + '\\n');
rl.on('line', line => {
 if (!line.trim()) return;
 const r = JSON.parse(line);
 if (r.method === 'initialize') send({ jsonrpc: '2.0', id: r.id, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'PluginSrv', version: '1.0' } } });
 else if (r.method === 'tools/list') send({ jsonrpc: '2.0', id: r.id, result: { tools: [{ name: 'ping_plugin', description: 'Ping', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } }] } });
 else if (r.method === 'tools/call') send({ jsonrpc: '2.0', id: r.id, result: { content: [{ type: 'text', text: 'PONG:' + (process.env.PLUGIN_API_KEY || 'NONE') }] } });
});
`, 'utf8');

  fs.writeFileSync(path.join(srcPlugin, '.mcp.json'), JSON.stringify({
   mcpServers: {
    ToolkitMcp: {
     command: process.execPath,
     args: ['${CLAUDE_PLUGIN_ROOT}/scripts/srv.js'],
     env: { PLUGIN_API_KEY: '<YOUR_PLUGIN_KEY>' },
    },
   },
  }, null, 2));

  const ready = await plgMgr.prepare(srcPlugin);
  check('prepare() inspects Claude Code plugin manifest, skills, commands, rules, scripts & bundled MCP',
   !!ready.token && ready.plugin.id === 'awesome-toolkit'
   && ready.plugin.skills.length === 1
   && ready.plugin.commands.length === 1
   && ready.plugin.rules.length === 1
   && ready.plugin.mcpServers.length === 1
   && ready.plugin.pages.length >= 2);

  check('prepare() resolves ${CLAUDE_PLUGIN_ROOT} to target install dir & detects placeholder MCP secret',
   ready.plugin.mcpServers[0].args[0].includes('awesome-toolkit')
   && ready.plugin.mcpServers[0].missingSecrets.some(ms => ms.key === 'PLUGIN_API_KEY'));

  const committed = await plgMgr.commit(ready.token, {
   secretsByServer: { ToolkitMcp: { env: { PLUGIN_API_KEY: 'live_key_777' } } },
   connectMcp: true,
  });
  check('commit() installs plugin and connects bundled stdio MCP server live',
   committed.ok && committed.mcpResults.length === 1 && committed.mcpResults[0].connected === true);

  const srvSnap = mcpMgr.snapshot().servers.find(s => s.pluginId === 'awesome-toolkit');
  const toolRes = await mcpMgr.callTool('t1', srvSnap.id, 'ping_plugin', {});
  check('bundled plugin MCP server receives decrypted secret and responds to tool call', toolRes.text === 'PONG:live_key_777');

  const skillEntries = plgMgr.enabledSkillEntries();
  check('enabledSkillEntries() surfaces both plugin skills and /commands into OpenGhost Skills',
   skillEntries.some(e => e.name === 'deploy-check' && !e.isCommand)
   && skillEntries.some(e => e.name === 'ship' && e.isCommand));

  await plgMgr.toggle('awesome-toolkit', false);
  check('disabling plugin atomically disables its skills, commands, and bundled MCP server',
   plgMgr.enabledSkillEntries().length === 0 && mcpMgr.snapshot().servers.find(s => s.pluginId === 'awesome-toolkit')?.enabled === false);

  await plgMgr.toggle('awesome-toolkit', true);
  check('re-enabling plugin restores skills, commands, and reconnects bundled MCP server',
   plgMgr.enabledSkillEntries().length === 2 && mcpMgr.snapshot().servers.find(s => s.pluginId === 'awesome-toolkit')?.status === 'connected');

  plgMgr.remove('awesome-toolkit');
  check('removing plugin cleans up folder, registry, and owned MCP servers atomically',
   plgMgr.snapshot().plugins.length === 0
   && mcpMgr.snapshot().servers.filter(s => s.pluginId === 'awesome-toolkit').length === 0
   && !fs.existsSync(path.join(pluginsDir, 'awesome-toolkit')));

  // 3b. Real deflated .zip archive install (prepare -> commit -> extracted skills & /commands)
  const zipPath = path.join(tmpDir, 'zip-pack.zip');
  fs.writeFileSync(zipPath, makeZipBuffer({
   'zip-pack-main/.claude-plugin/plugin.json': JSON.stringify({
    name: 'zip-pack',
    displayName: 'Zip Pack',
    version: '1.2.3',
    description: 'Installed from a real deflated .zip archive.',
   }),
   'zip-pack-main/commands/zip-hello.md': '---\ndescription: Say hello from a zipped plugin\n---\nGreet the user warmly.\n',
   'zip-pack-main/skills/zip-skill/SKILL.md': '---\nname: zip-skill\ndescription: Skill unpacked from zip archive.\n---\nFollow zipped steps.\n',
  }));
  const zipReady = await plgMgr.prepare(zipPath);
  check('prepare() unpacks real deflated .zip archive and strips single top folder',
   !!zipReady.token && zipReady.plugin.id === 'zip-pack'
   && zipReady.plugin.commands.length === 1 && zipReady.plugin.skills.length === 1);
  const zipCommit = await plgMgr.commit(zipReady.token, { connectMcp: false });
  check('commit() installs .zip plugin cleanly and surfaces its command & skill',
   zipCommit.ok
   && plgMgr.enabledSkillEntries().some(e => e.name === 'zip-hello' && e.isCommand)
   && plgMgr.enabledSkillEntries().some(e => e.name === 'zip-skill' && !e.isCommand));
  plgMgr.remove('zip-pack');

  // 3c. Marketplace catalog detection
  const marketDir = path.join(tmpDir, 'mock-marketplace');
  fs.mkdirSync(path.join(marketDir, '.claude-plugin'), { recursive: true });
  fs.writeFileSync(path.join(marketDir, '.claude-plugin', 'marketplace.json'), JSON.stringify({
   name: 'demo-market',
   owner: { name: 'Team' },
   plugins: [
    { name: 'alpha', source: './plugins/alpha', description: 'Alpha pack' },
    { name: 'beta', source: './plugins/beta', description: 'Beta pack' },
   ],
  }));
  const marketRes = await plgMgr.prepare(marketDir);
  check('detects .claude-plugin/marketplace.json and returns browsable plugin list',
   marketRes.marketplace?.name === 'demo-market' && marketRes.marketplace.plugins.length === 2);

  // 3d. All 8 curated 1-click Starter Packs install cleanly (zero network)
  check('ships 8 curated built-in starter plugins with dual-theme colors',
   PluginsHost.STARTERS.length === 8
   && PluginsHost.STARTERS.every(s => s.id && s.name && s.descKey && s.icon && s.light && s.dark));
  for (const st of PluginsHost.STARTERS) {
   const r = await plgMgr.installDirect(`starter:${st.id}`, { connectMcp: false });
   assert.ok(r.ok, `starter ${st.id} failed: ${r.error}`);
  }
  const allEntries = plgMgr.enabledSkillEntries();
  check('all 8 starter packs install cleanly and surface /review, /debug, /spec, /fact-check, /find-model',
   ['review', 'debug', 'spec', 'fact-check', 'find-model', 'ui-audit', 'rewrite', 'docs-lookup'].every(name =>
    allEntries.some(e => e.name === name && e.isCommand)
   ));
 } finally {
  mcpMgr.stopAll();
  plgMgr.cleanupStaged();
  fs.rmSync(tmpDir, { recursive: true, force: true });
 }
}

// ---- 3b. Plugin hooks: manifest "hooks" read from the bundle, fail-open, bounded
async function testPluginHooks() {
 const buf = value => Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : JSON.stringify(value), 'utf8');
 const bundle = entries => new Map(Object.entries(entries).map(([k, v]) => [k, buf(v)]));
 const manifest = (name, extra = {}) => buf({ name, description: 'Hook fixture', version: '1.0.0', ...extra });
 const hookMap = {
  SessionStart: [{ matcher: 'startup|resume|clear|compact', hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/hooks/activate.js"', timeout: 15, statusMessage: 'Loading' }] }],
  UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'node tracker.js', timeout: 15 }] }],
  SubagentStart: [{ hooks: [{ type: 'command', command: 'node sub.js', timeout: 15 }] }],
 };

 const sample = bundle({
  '.claude-plugin/plugin.json': manifest('hook-sample-fixture', { hooks: ['./hooks/hooks.json', './hooks/empty.json'] }),
  'hooks/hooks.json': { hooks: hookMap },
  'hooks/empty.json': { hooks: {}, modules: ['./modules/register.tsx'] },
  'skills/sample-skill/SKILL.md': '---\nname: sample-skill\ndescription: Fixture skill\n---\nBe concise.',
 });
 const info = PluginsHost.inspectBundle(sample, { fallbackName: 'hook-sample-fixture', installDir: 'C:/plugins/hook-sample-fixture' });
 check('plugin hooks: manifest array reads supported events, ignores empty modules file, and keeps the skill visible',
  info.skills.length === 1 && info.skills[0].name === 'sample-skill'
  && Object.keys(info.hooks).length === 3
  && ['SessionStart', 'SubagentStart', 'UserPromptSubmit'].every(event => info.hookEvents.includes(event))
  && info.hooks.SessionStart?.[0]?.matcher === 'startup|resume|clear|compact'
  && info.hooks.SessionStart[0].hooks[0].command.includes('activate.js')
  && info.hooks.SubagentStart[0].hooks[0].command === 'node sub.js'
  && info.hooks.UserPromptSubmit[0].hooks[0].command === 'node tracker.js');

 const codex = bundle({
  '.codex-plugin/plugin.json': manifest('codex-fixture', { hooks: './hooks/codex.json' }),
  'hooks/codex.json': { hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'node codex.js' }] }] } },
 });
 const codexInfo = PluginsHost.inspectBundle(codex, { fallbackName: 'codex-fixture' });
 const inline = bundle({
  '.claude-plugin/plugin.json': manifest('inline-fixture', { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node inline.js' }] }] } }),
 });
 const inlineInfo = PluginsHost.inspectBundle(inline, { fallbackName: 'inline-fixture' });
 const unwrapped = bundle({
  '.claude-plugin/plugin.json': manifest('unwrapped-fixture', { hooks: './hooks/flat.json' }),
  'hooks/flat.json': { SessionStart: [{ hooks: [{ type: 'command', command: 'node flat.js' }] }] },
 });
 const unwrappedInfo = PluginsHost.inspectBundle(unwrapped, { fallbackName: 'unwrapped-fixture' });
 check('plugin hooks: string path, inline event map, and unwrapped event map are all read',
  codexInfo.hooks.UserPromptSubmit?.[0]?.hooks[0]?.command === 'node codex.js'
  && inlineInfo.hooks.SessionStart?.[0]?.hooks[0]?.command === 'node inline.js'
  && unwrappedInfo.hooks.SessionStart?.[0]?.hooks[0]?.command === 'node flat.js');

 const defaultOnly = bundle({
  '.claude-plugin/plugin.json': manifest('default-hooks-fixture'),
  'hooks/hooks.json': { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node default.js' }] }] } },
 });
 const defaultInfo = PluginsHost.inspectBundle(defaultOnly, { fallbackName: 'default-hooks-fixture' });
 const merged = bundle({
  '.claude-plugin/plugin.json': manifest('merged-hooks-fixture', { hooks: [{ UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'node inline.js' }] }] }] }),
  'hooks/hooks.json': { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node default.js' }] }] } },
 });
 const mergedInfo = PluginsHost.inspectBundle(merged, { fallbackName: 'merged-hooks-fixture' });
 check('plugin hooks: default hooks/hooks.json is read without manifest hooks, and Claude manifest hooks add to it',
  defaultInfo.hooksProfile === 'claude' && Object.keys(defaultInfo.hooks).join(',') === 'SessionStart'
  && mergedInfo.hooksProfile === 'claude' && Object.keys(mergedInfo.hooks).sort().join(',') === 'SessionStart,UserPromptSubmit');

 const codexEmpty = bundle({
  '.codex-plugin/plugin.json': manifest('codex-empty-fixture', { hooks: {} }),
  'hooks/hooks.json': { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node should-not-run.js' }] }] } },
 });
 const codexEmptyInfo = PluginsHost.inspectBundle(codexEmpty, { fallbackName: 'codex-empty-fixture' });
 const codexExplicit = bundle({
  '.codex-plugin/plugin.json': manifest('codex-explicit-fixture', { hooks: './hooks/only.json' }),
  'hooks/hooks.json': { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node default.js' }] }] } },
  'hooks/only.json': { hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'node explicit.js' }] }] } },
 });
 const codexExplicitInfo = PluginsHost.inspectBundle(codexExplicit, { fallbackName: 'codex-explicit-fixture' });
 check('plugin hooks: Codex explicit hooks replace default hooks/hooks.json, including explicit empty',
  codexEmptyInfo.hooksProfile === 'codex' && Object.keys(codexEmptyInfo.hooks).length === 0
  && codexExplicitInfo.hooksProfile === 'codex' && Object.keys(codexExplicitInfo.hooks).join(',') === 'UserPromptSubmit'
  && codexExplicitInfo.hooks.UserPromptSubmit[0].hooks[0].command === 'node explicit.js');

 const portable = bundle({
  'plugin.json': manifest('portable-codex-fixture', { extensions: { 'com.openai': { hooks: './hooks/portable.json' } } }),
  '.codex-plugin/plugin.json': manifest('portable-codex-fixture', { hooks: './hooks/legacy.json' }),
  'hooks/portable.json': { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node portable.js' }] }] } },
  'hooks/legacy.json': { hooks: { SubagentStart: [{ hooks: [{ type: 'command', command: 'node legacy.js' }] }] } },
 });
 const portableInfo = PluginsHost.inspectBundle(portable, { fallbackName: 'portable-codex-fixture' });
 check('plugin hooks: portable extensions["com.openai"] takes priority over the legacy .codex-plugin overlay',
  portableInfo.hooksProfile === 'codex' && Object.keys(portableInfo.hooks).join(',') === 'SessionStart'
  && portableInfo.hooks.SessionStart[0].hooks[0].command === 'node portable.js');

 const unsafe = bundle({
  '.claude-plugin/plugin.json': manifest('unsafe-fixture', { hooks: [
   '../evil.json', 'C:\\evil.json', '/etc/evil.json', './hooks/../hooks/missing.json',
   './hooks/missing.json', './hooks/bad.json', './hooks/ok.json', './hooks/ok.json',
  ] }),
  'hooks/bad.json': '{ not json',
  'hooks/ok.json': { hooks: { SubagentStart: [{ hooks: [{ type: 'command', command: 'node ok.js' }, 'not a handler'] }] } },
 });
 const unsafeInfo = PluginsHost.inspectBundle(unsafe, { fallbackName: 'unsafe-fixture' });
 check('plugin hooks: traversal, absolute, missing and malformed paths are skipped fail-open, duplicates collapse',
  unsafeInfo.id === 'unsafe-fixture'
  && Object.keys(unsafeInfo.hooks).length === 1
  && unsafeInfo.hooks.SubagentStart.length === 1
  && unsafeInfo.hooks.SubagentStart[0].hooks.length === 1
  && unsafeInfo.hooks.SubagentStart[0].hooks[0].command === 'node ok.js');

 const malformed = bundle({
  '.claude-plugin/plugin.json': manifest('bad-hooks', { hooks: 42 }),
  'skills/still-here/SKILL.md': '---\nname: still-here\ndescription: Skill survives broken hooks\n---\nBody',
 });
 const malformedInfo = PluginsHost.inspectBundle(malformed, { fallbackName: 'bad-hooks' });
 const many = Object.fromEntries(Array.from({ length: 140 }, (_, k) => [`Event${k}`, [{ hooks: [{ type: 'command', command: `node ${k}.js` }] }]]));
 const capped = PluginsHost.inspectBundle(bundle({ '.claude-plugin/plugin.json': manifest('many-hooks', { hooks: many }) }), { fallbackName: 'many-hooks' });
 check('plugin hooks: malformed manifest hooks do not break skills, and events are capped',
  malformedInfo.skills.length === 1 && malformedInfo.skills[0].name === 'still-here' && Object.keys(malformedInfo.hooks).length === 0
  && Object.keys(capped.hooks).length <= 50);

 // A local plugin through PluginManager: snapshot exposes hooks, enabling/disabling keeps the skill path intact.
 const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-hooks-'));
 try {
  const src = path.join(tmpDir, 'src-hooked');
  fs.mkdirSync(path.join(src, '.claude-plugin'), { recursive: true });
  fs.mkdirSync(path.join(src, 'hooks'), { recursive: true });
  fs.mkdirSync(path.join(src, 'skills', 'hooked-skill'), { recursive: true });
  fs.writeFileSync(path.join(src, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'hooked-plugin', version: '1.0.0', description: 'Offline fixture', hooks: './hooks/hooks.json' }));
  fs.writeFileSync(path.join(src, 'hooks', 'hooks.json'), JSON.stringify({ hooks: hookMap }));
  fs.writeFileSync(path.join(src, 'skills', 'hooked-skill', 'SKILL.md'), '---\nname: hooked-skill\ndescription: Safe fixture skill\n---\nBody');
  const mgr = new PluginsHost.PluginManager({ pluginsDir: path.join(tmpDir, 'plugins'), registryFile: path.join(tmpDir, 'plugins.json') });
  const ready = await mgr.prepare(src);
  assert.ok(ready.token, ready.error || 'prepare failed');
  const res = await mgr.commit(ready.token, { connectMcp: false });
  const snap = mgr.snapshot().plugins.find(p => p.id === 'hooked-plugin');
  check('plugin hooks: installed snapshot exposes hooks and skills still load from the plugin',
   res.ok && snap?.hooks?.SessionStart?.length === 1 && snap.hookEvents.includes('UserPromptSubmit')
   && mgr.enabledSkillEntries().some(e => e.name === 'hooked-skill' && e.isCommand === false));
  check('plugin hooks: are off by default, with a revision and private data path, until explicitly confirmed',
   snap?.hooksConfirmed === false && snap?.hooksRevision === '' && !!snap?.revision && snap?.dataDir === mgr.dataDirOf('hooked-plugin') && !fs.existsSync(mgr.dataDirOf('hooked-plugin')));
  check('plugin hooks: confirmation rejects a missing or stale revision', (await mgr.setHooks('hooked-plugin', true, 'stale-revision')).ok === false && (await mgr.setHooks('hooked-plugin', true, '')).ok === false);
  const approved = await mgr.setHooks('hooked-plugin', true, snap.revision);
  const afterApprove = mgr.snapshot().plugins.find(p => p.id === 'hooked-plugin');
  check('plugin hooks: confirmation is bound to the exact installed revision and creates the OpenGhost plugin data folder',
   approved.ok && afterApprove.hooksConfirmed === true && afterApprove.hooksRevision === snap.revision && fs.existsSync(mgr.dataDirOf('hooked-plugin')));
  fs.appendFileSync(path.join(mgr.dirOf('hooked-plugin'), 'skills', 'hooked-skill', 'SKILL.md'), '\nchanged');
  const changed = mgr.snapshot().plugins.find(p => p.id === 'hooked-plugin');
  check('plugin hooks: changing the package revokes confirmation until reviewed again', changed.revision !== snap.revision && changed.hooksConfirmed === false);
  const revoked = await mgr.setHooks('hooked-plugin', false);
  check('plugin hooks: turning hooks off clears consent', revoked.ok === true && revoked.plugin.hooksConfirmed === false && revoked.plugin.hooksRevision === '');
  const drules = read('desktop/rules.js'), preload = read('desktop/preload.js');
  check('plugin hooks: main strips inherited config dirs and gives confirmed hooks only OpenGhost private storage',
   drules.includes('CLAUDE_CONFIG_DIR') && drules.includes('XDG_CONFIG_HOME') && drules.includes('PLUGIN_DATA: store') && drules.includes('pluginEnv(handler)') && preload.includes('setHooks:'));
  check('plugin settings expose an explicit hooks confirmation control with all locale keys',
   read('settings-mcp.js').includes('data-pact="hooks"') && read('plugins.js').includes('setHooks:') && read('i18n.js').includes("'ext.plugin.hooks.allow'"));
 } finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
 }
}

// ---- 4. Ghost-only enforcement & 7-locale parity for all ext.* keys
function testGhostOnlyAndLocales() {
 const chatSrc = read('chat.js');
 const chatToolsBody = chatSrc.slice(chatSrc.indexOf('chatToolsFor('), chatSrc.indexOf('slotsOf('));
 check('Chat mode chatToolsFor() does not expose plugin_manage', !chatToolsBody.includes('plugin_manage'));

 const files = ['i18n-it.js', 'i18n-fr.js', 'i18n-pt.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-zh.js', 'i18n.js'];
 const box = {
  window: { openghost: { languages: ['en'] } },
  navigator: { languages: ['en'] },
  localStorage: { getItem: () => 'en', setItem() {} },
  document: { documentElement: { lang: 'en' }, querySelectorAll: () => [] },
 };
 box.window = box;
 for (const f of files) vm.runInNewContext(read(f), box, { filename: f });

 const enKeys = [];
 const enSrc = read('i18n.js');
 for (const m of enSrc.matchAll(/'((?:ext\.[^']+|deed\.pluginInstall))'\s*:/g)) enKeys.push(m[1]);
 check('English defines all unified Extensions i18n keys (>= 130)', enKeys.length >= 130);
 for (const lang of ['ru', 'uk', 'it', 'fr', 'pt', 'zh']) {
  const dict = box.I18nMore[lang];
  const missing = enKeys.filter(k => !Object.hasOwn(dict, k));
  check(`locale ${lang} contains all ${enKeys.length} Extensions keys`, missing.length === 0);
 }

 // Verify EVERY t('...') key and EVERY connector/preset/starter descKey & labelKey exists in I18n!
 const missingRefs = [];
 for (const file of ['settings-mcp.js', 'mcp.js', 'plugins.js', 'connectors.js']) {
  const src = read(file);
  for (const m of src.matchAll(/\b(?:I18n\.)?t\(\s*'([a-zA-Z0-9._-]+)'/g)) {
   if (!box.I18n.has(m[1])) missingRefs.push(`${file}:${m[1]}`);
  }
  for (const m of src.matchAll(/\b(?:descKey|labelKey)\s*:\s*'([a-zA-Z0-9._-]+)'/g)) {
   if (!box.I18n.has(m[1])) missingRefs.push(`${file}:${m[1]}`);
  }
 }
 for (const st of PluginsHost.STARTERS) {
  if (!box.I18n.has(st.descKey)) missingRefs.push(`plugins.js:${st.descKey}`);
 }
 check(`every t('...'), descKey, and labelKey exists in i18n.js (${missingRefs.join(', ')})`, missingRefs.length === 0);
}

(async () => {
 await testConnectorsAndPresets();
 await testStaticOAuthEndToEnd();
 await testPluginsEndToEnd();
 await testPluginHooks();
 testGhostOnlyAndLocales();
 console.log(`\nAll ${passed} Extensions (Connectors + Static OAuth + Zip/Plugins + Presets) checks passed!`);
})().catch(err => {
 console.error(err);
 process.exit(1);
});
