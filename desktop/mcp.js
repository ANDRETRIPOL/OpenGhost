'use strict';

const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { homedir } = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');

const IDLE = 120000;
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const strings = list => Array.isArray(list) && list.every(x => typeof x === 'string' && !x.includes('\0'));
const dictionary = value => object(value) && strings(Object.values(value));
const validTime = n => Number.isFinite(n) && n >= 1 && n <= 900;

// Only explicit user settings, never instructions or a configuration from the chat's working folder.
function parse(text) {
 if (typeof text !== 'string' || text.length > 256000) throw Error('JSON');
 let data;
 try { data = JSON.parse(text); } catch { throw Error('JSON'); }
 const servers = data?.mcpServers ?? data?.mcp_servers;
 if (!object(servers) || Object.keys(servers).length > 32) throw Error('mcpServers');
 const targets = new Set();
 for (const [id, c] of Object.entries(servers)) {
  if (!/^[\w-]{1,32}$/.test(id) || id.includes('__') || id === 'browser' || !object(c)) throw Error('mcpServers');
  const bad = field => { throw Error(`${id}: ${field}`); };
  if (('command' in c) === ('url' in c)) bad('command / url');
  if ('command' in c) {
   if (typeof c.command !== 'string' || !c.command.trim() || c.command.includes('\0')) bad('command');
   if ('args' in c && !strings(c.args)) bad('args');
   if ('cwd' in c && (typeof c.cwd !== 'string' || !path.isAbsolute(c.cwd))) bad('cwd');
   if ('env' in c && (!dictionary(c.env) || Object.keys(c.env).some(k => !/^[a-zA-Z_]\w*$/.test(k)))) bad('env');
   if ('type' in c && c.type !== 'stdio') bad('type');
  } else {
   if (typeof c.url !== 'string' || !URL.canParse(c.url)) bad('url');
   const url = new URL(c.url);
   if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.hash) bad('url');
   if ('type' in c && !['http', 'streamable-http', 'streamableHttp'].includes(c.type)) bad('type');
   const headers = c.headers ?? c.http_headers ?? {};
   if (!dictionary(headers)) bad('headers');
   try { new Headers(headers); } catch { bad('headers'); }
  }
  for (const k of ['enabled', 'disabled']) if (k in c && typeof c[k] !== 'boolean') bad(k);
  for (const k of ['enabled_tools', 'disabled_tools']) if (k in c && !strings(c[k])) bad(k);
  for (const k of ['startup_timeout_sec', 'tool_timeout_sec']) if (k in c && !validTime(c[k])) bad(k);
  if (c.disabled || c.enabled === false) continue;
  const target = JSON.stringify(c.url ? [new URL(c.url).href, Object.entries(c.headers ?? c.http_headers ?? {}).sort()] : [c.command, c.args ?? [], c.cwd || homedir(), Object.entries(c.env || {}).sort()]);
  if (targets.has(target)) bad('duplicate');
  targets.add(target);
 }
 return servers;
}

// The SDK's standard stdio transport stops the launcher, not the server spawned by npx/uvx.
function stdio(config) {
 const { ReadBuffer, serializeMessage } = require('@modelcontextprotocol/sdk/shared/stdio.js');
 const { getDefaultEnvironment } = require('@modelcontextprotocol/sdk/client/stdio.js');
 const windows = process.platform === 'win32', buffer = new ReadBuffer();
 let child, exited, closed = false;
 return {
  async start() {
   child = spawn(config.command, config.args || [], {
    cwd: config.cwd || homedir(), env: { ...getDefaultEnvironment(), ...config.env },
    stdio: ['pipe', 'pipe', 'ignore'], detached: !windows, windowsHide: true,
   });
   exited = new Promise(resolve => {
    const end = () => { resolve(); if (!closed) this.close(); };
    child.once('error', end);
    child.once('exit', end);
   });
   child.stdin.on('error', () => this.close());
   child.stdout.on('error', () => this.close());
   child.stdout.on('end', () => this.close());
   child.stdout.on('data', chunk => {
    try {
     buffer.append(chunk);
     let message;
     while ((message = buffer.readMessage())) this.onmessage(message);
    } catch { this.close(); }
   });
  },
  async send(message) {
   if (closed) throw Error('Closed');
   await new Promise((resolve, reject) => child.stdin.write(serializeMessage(message), err => err ? reject(err) : resolve()));
  },
  async close() {
   if (closed) return;
   closed = true;
   child?.stdin.end();
   if (child?.pid) {
    if (windows) {
     if (child.exitCode === null) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
    } else {
     await Promise.race([exited, wait(200)]);
     try { process.kill(-child.pid, 'SIGKILL'); } catch { /* the group already exited */ }
    }
    await Promise.race([exited, wait(500)]);
   }
   child?.stdout.destroy();
   this.onclose?.();
  },
 };
}

function transport(c) {
 if (!c.url) return stdio(c);
 const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 return new StreamableHTTPClientTransport(new URL(c.url), {
  requestInit: { headers: c.headers ?? c.http_headers },
  reconnectionOptions: { maxRetries: 0 },
 });
}

// Provider function names are limited to 64 ASCII characters. Keep the original MCP name for the wire.
function toolSchema(id, tool) {
 const raw = `mcp__${id}__${tool.name}`;
 const name = /^[\w-]{1,64}$/.test(raw) ? raw : `${raw.replace(/[^\w-]/g, '_').slice(0, 51)}_${createHash('sha256').update(raw).digest('hex').slice(0, 12)}`;
 return { name, tool: tool.name, description: (tool.description || tool.name).slice(0, 2000), parameters: tool.inputSchema };
}

function output(result) {
 const parts = result.content.map(item => {
  if (item.type === 'text') return item.text;
  if (item.type === 'resource') return item.resource.text || item.resource.uri;
  if (item.type === 'resource_link') return item.uri;
  return `[${item.type}: ${item.mimeType}]`;
 });
 if (result.structuredContent) {
  const json = JSON.stringify(result.structuredContent);
  if (!parts.includes(json)) parts.push(json);
 }
 const text = parts.join('\n') || (result.isError ? 'MCP tool failed' : 'OK');
 return (result.isError ? 'Error: ' : '') + (text.length > 60000 ? text.slice(0, 60000) + '\n[truncated]' : text);
}

// One instance per configured server, owned by the main process. Discovery runs only on demand.
class Server {
 constructor(id, config, { tools = [], idle = IDLE, changed = () => {} } = {}) {
  this.id = id;
  this.config = config;
  this.tools = tools;
  this.idle = idle;
  this.changed = changed;
  this.enabled = !config.disabled && config.enabled !== false;
  this.error = '';
 }

 allowed(tool) {
  const c = this.config;
  return this.enabled && (!c.enabled_tools || c.enabled_tools.includes(tool)) && !c.disabled_tools?.includes(tool);
 }

 async discover(entry) {
  const tools = [], names = new Set();
  let cursor;
  for (let page = 0; page < 32; page++) {
   const result = await entry.client.listTools({ cursor });
   for (const item of result.tools) {
    const tool = toolSchema(this.id, item);
    if (names.has(tool.name) || tools.length >= 512) throw Error('Invalid tool catalog');
    names.add(tool.name);
    tools.push(tool);
   }
   cursor = result.nextCursor;
   if (!cursor) {
    if (this.entry !== entry || JSON.stringify(tools).length > 2000000) throw Error('Invalid catalog');
    this.error = '';
    this.tools = tools;
    this.changed(true);
    return;
   }
  }
  throw Error('Too many pages');
 }

 connect() {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const client = new Client({ name: 'OpenGhost', version: require('../package.json').version });
  const entry = this.entry = { client, wire: transport(this.config), users: 0 };
  client.onclose = () => { if (this.entry === entry) this.close('offline'); };
  const timer = setTimeout(() => { if (this.entry === entry) this.close('timeout'); }, (this.config.startup_timeout_sec || 15) * 1000);
  entry.ready = client.connect(entry.wire).then(() => this.discover(entry)).finally(() => clearTimeout(timer));
  return entry;
 }

 async use(name, args, signal) {
  while (this.closing) await this.closing;
  signal?.throwIfAborted();
  if (!this.enabled) throw Error('MCP disabled');
  if (name && !this.tools.some(t => t.name === name && this.allowed(t.tool))) throw Error('MCP tool unavailable');
  const current = this.entry;
  const entry = current || this.connect();
  clearTimeout(entry.timer);
  entry.users++;
  const cancelled = () => { if (this.entry === entry && entry.users === 1) this.close(); };
  signal?.addEventListener('abort', cancelled, { once: true });
  try {
   await entry.ready;
   signal?.throwIfAborted();
   if (entry !== this.entry) throw Error('MCP disconnected');
   if (!name) {
    if (current) await (entry.check ||= this.discover(entry).finally(() => { entry.check = null; }));
    return;
   }
   const tool = this.tools.find(t => t.name === name && this.allowed(t.tool));
   if (!tool || !object(args)) throw Error('MCP tool unavailable');
   const timeout = (this.config.tool_timeout_sec || 60) * 1000;
   const result = await entry.client.callTool({ name: tool.tool, arguments: args }, undefined, { timeout, signal });
   return output(result);
  } catch (error) {
   // A timeout in one chat must not interrupt another chat using the same session.
   if (!signal?.aborted) entry.retire = error.code === -32001 ? 'timeout' : 'offline';
   throw error;
  } finally {
   signal?.removeEventListener('abort', cancelled);
   if (!--entry.users && entry === this.entry) {
    if (entry.retire || signal?.aborted) await this.close(entry.retire);
    else {
     entry.timer = setTimeout(() => this.close(), this.idle);
     entry.timer.unref();
    }
   }
  }
 }

 close(error = '') {
  const entry = this.entry;
  if (!entry) return this.closing;
  this.entry = null;
  this.error = error;
  clearTimeout(entry.timer);
  this.closing = Promise.resolve().then(async () => {
   if (entry.wire.sessionId) await Promise.race([entry.wire.terminateSession().catch(() => {}), wait(600)]);
   await entry.client.close();
  }).finally(() => { this.closing = null; });
  this.changed(false);
  return this.closing;
 }
}

module.exports = { Server, parse };
