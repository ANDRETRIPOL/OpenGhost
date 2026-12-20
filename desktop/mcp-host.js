'use strict';

const { ipcMain, BrowserWindow } = require('electron');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const Keys = require('./keys');
const { parse, Server } = require('./mcp');

const page = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const appFrame = e => e.senderFrame === e.sender.mainFrame && e.senderFrame?.url === page;
const calls = new Map();
let servers = new Map(), storageError = false, updating = false, quitting = false;

function state() {
 return { storageError, servers: [...servers.values()].map(s => ({
  id: s.id, transport: s.config.url ? 'HTTP' : 'stdio', enabled: s.enabled,
  status: !s.enabled ? 'off' : s.error || (s.entry ? (s.entry.connected ? 'online' : 'checking') : 'idle'),
  tools: s.tools.map(t => ({ ...t, allowed: s.allowed(t.tool) })),
 })) };
}

function notify() {
 for (const win of BrowserWindow.getAllWindows()) if (!win.isDestroyed() && win.webContents.getURL() === page) win.webContents.send('mcp:changed', state());
}

function save(next) {
 const mcpServers = Object.fromEntries([...next].map(([id, s]) => [id, s.config]));
 const tools = Object.fromEntries([...next].map(([id, s]) => [id, s.tools]));
 Keys.saveSecret('mcp', { mcpServers, tools });
}

function make(id, config, tools) {
 const server = new Server(id, config, { tools, changed(catalog) {
  if (servers.get(id) !== server || quitting) return;
  if (catalog) {
   if (server.entry) server.entry.connected = true;
   try { save(servers); } catch { storageError = true; }
  }
  notify();
 } });
 return server;
}

async function check(s) {
 if (!s?.enabled || quitting) return;
 s.error = '';
 const run = s.use();
 notify();
 try { await run; } catch { s.error ||= 'offline'; }
 // A settings check alone should not leave a server running.
 if (s.entry && !s.entry.users) await s.close();
 notify();
}

async function change(request) {
 if (updating || quitting) return { error: 'busy' };
 updating = true;
 try {
  const { action, id, text } = request;
  const old = servers.get(id);
  if (action === 'check') { await check(old); return {}; }
  let configs;
  if (action === 'save') {
   try { configs = parse(text); } catch (e) { return { error: 'invalid', field: e.message }; }
  } else {
   if (!old || action !== 'toggle') return { error: 'invalid' };
   configs = Object.fromEntries([...servers].map(([key, s]) => [key, s.config]));
   configs[id] = { ...old.config, enabled: !old.enabled };
   delete configs[id].disabled;
   try { parse(JSON.stringify({ mcpServers: configs })); } catch (e) { return { error: 'invalid', field: e.message }; }
  }
  const next = new Map(), probes = [];
  for (const [key, cfg] of Object.entries(configs)) {
   const prior = servers.get(key);
   if (JSON.stringify(cfg) === JSON.stringify(prior?.config)) next.set(key, prior);
   else {
    const s = make(key, cfg, action === 'toggle' ? prior.tools : []);
    next.set(key, s);
    if (s.enabled) probes.push(s);
   }
  }
  try { save(next); } catch { return { error: 'storage' }; }
  const previous = servers;
  servers = next;
  storageError = false;
  const stopping = [];
  for (const [key, s] of previous) if (s !== next.get(key)) {
   s.enabled = false;
   stopping.push(s.close());
  }
  notify();
  await Promise.all(stopping);
  // Limit concurrent launchers when a whole configuration is imported.
  const worker = async () => { while (probes.length && !quitting) await check(probes.shift()); };
  await Promise.all([worker(), worker(), worker()]);
  return {};
 } finally { updating = false; }
}

function setup(main) {
 try {
  const data = Keys.readSecret('mcp');
  // The editor's size limit applies to the configuration, not to the server's cached tool schemas.
  const configs = parse(JSON.stringify({ mcpServers: data.mcpServers }));
  for (const [id, config] of Object.entries(configs)) servers.set(id, make(id, config, data.tools?.[id] || []));
 } catch (e) { if (e.code !== 'ENOENT') storageError = true; }
 ipcMain.handle('mcp:state', e => appFrame(e) ? state() : null);
 ipcMain.handle('mcp:edit', e => {
  if (!appFrame(e) || e.sender !== main()?.webContents || storageError) return null;
  return JSON.stringify({ mcpServers: Object.fromEntries([...servers].map(([id, s]) => [id, s.config])) }, null, 2);
 });
 ipcMain.handle('mcp:change', (e, request) => appFrame(e) && e.sender === main()?.webContents && !storageError ? change(request) : { error: 'storage' });
 ipcMain.handle('mcp:call', async (e, id, name, args) => {
  if (!appFrame(e) || quitting || typeof name !== 'string' || typeof id !== 'string') return 'Error: MCP unavailable';
  const server = servers.get(name.split('__')[1]);
  const key = `${e.sender.id}:${id}`;
  if (!server?.enabled || !server.tools.some(t => t.name === name && server.allowed(t.tool)) || calls.has(key)) return 'Error: MCP tool unavailable';
  const ctrl = new AbortController(), cancel = () => ctrl.abort();
  calls.set(key, ctrl);
  e.sender.once('destroyed', cancel);
  e.sender.once('render-process-gone', cancel);
  e.sender.once('did-start-navigation', cancel);
  try { return await server.use(name, args, ctrl.signal); }
  catch (error) {
   const reason = ctrl.signal.aborted ? 'cancelled' : error.code === -32001 || server.error === 'timeout' ? 'timed out' : 'failed';
   return `Error: MCP ${name} ${reason}. Do not repeat a side effect without checking its outcome.`;
  } finally {
   calls.delete(key);
   for (const type of ['destroyed', 'render-process-gone', 'did-start-navigation']) e.sender.removeListener(type, cancel);
  }
 });
 ipcMain.handle('mcp:cancel', (e, id) => { if (appFrame(e)) calls.get(`${e.sender.id}:${id}`)?.abort(); });
}

function shutdown() {
 if (quitting) return;
 quitting = true;
 for (const ctrl of calls.values()) ctrl.abort();
 const closing = [...servers.values()].map(s => { s.enabled = false; return s.close(); }).filter(Boolean);
 if (closing.length) return Promise.allSettled(closing);
}

module.exports = { setup, shutdown };
