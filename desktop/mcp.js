'use strict';

// MCP (Model Context Protocol) host in the main process:
// - Smart parser accepting Claude Desktop / Cursor / VS Code JSON, single server JSON,
//   CLI commands (`claude mcp add`, `codex mcp add`, `npx`, `uvx`, `node`, `python`, `docker`),
//   Codex TOML snippets, or remote MCP HTTP/SSE URLs.
// - Persistent non-secret config in ~/OpenGhost/mcp.json; sensitive env vars and auth headers
//   encrypted with Electron safeStorage in userData/store/auth/mcp-secrets.bin.
// - Full MCP protocol client (2025-03-26+): Stdio JSON-RPC 2.0 (with Windows .cmd/.bat shim
//   resolution and process-tree cleanup) + Streamable HTTP with automatic legacy HTTP+SSE fallback.
// - Supports tools (with pagination & live tools/list_changed), resources, prompts, image/audio/
//   embedded resource results, and request cancellation.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const McpOAuth = require('./mcp-oauth');

const WINDOWS = process.platform === 'win32';
const PROTOCOL_VERSION = '2025-03-26';
const CLIENT_INFO = { name: 'OpenGhost', version: '1.6.1' };
const DEFAULT_TIMEOUT = 120000;
const CONNECT_TIMEOUT = 25000;
const STDERR_KEEP = 6 * 1024;
const MAX_PAGES = 20;

const SECRET_KEY_RE = /(key|token|secret|pass|pwd|auth|cred|cookie|bearer|private|cert|signature|pat|oauth|webhook)/i;
const PLACEHOLDER_RE = /^(<[^>]+>|\$\{[^}]+\}|\$[A-Z0-9_]+|your[_-]?[a-z0-9_-]*|replace[_-]?me|changeme|placeholder|todo|xxx+|sk-\.\.\.|ghp_\.\.\.|bearer\s+(your[_-]?|<|xxx|\$))/i;

const isSecretKey = (key, kind = 'env') => {
 if (kind === 'header') {
  const lower = String(key || '').trim().toLowerCase();
  return lower === 'authorization' || lower === 'cookie' || lower === 'x-api-key' || lower === 'api-key' || SECRET_KEY_RE.test(lower);
 }
 return SECRET_KEY_RE.test(String(key || '').trim());
};

const looksPlaceholder = value => {
 const raw = String(value ?? '').trim();
 if (!raw) return true;
 if (PLACEHOLDER_RE.test(raw)) return true;
 if (/^bearer\s*$/i.test(raw)) return true;
 return false;
};

// ---- Paths & atomic JSON helpers

const defaultHome = () => path.join(os.homedir(), 'OpenGhost');
const defaultConfigFile = () => path.join(defaultHome(), 'mcp.json');

function readJsonFile(file) {
 try {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
 } catch (error) {
  return error.code === 'ENOENT' ? null : { __error: error.message };
 }
}

function writeJsonAtomic(file, data) {
 fs.mkdirSync(path.dirname(file), { recursive: true });
 const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
 const text = `${JSON.stringify(data, null, 2)}\n`;
 fs.writeFileSync(temp, text, 'utf8');
 for (let attempt = 0; ; attempt++) {
  try {
   fs.renameSync(temp, file);
   return;
  } catch (error) {
   if (WINDOWS && (error.code === 'EPERM' || error.code === 'EACCES' || error.code === 'EBUSY') && attempt < 5) {
    try { fs.copyFileSync(temp, file); fs.unlinkSync(temp); return; } catch {}
    continue;
   }
   try { fs.unlinkSync(temp); } catch {}
   throw error;
  }
 }
}

function writeBufferAtomic(file, buffer) {
 fs.mkdirSync(path.dirname(file), { recursive: true });
 const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
 fs.writeFileSync(temp, buffer);
 for (let attempt = 0; ; attempt++) {
  try {
   fs.renameSync(temp, file);
   return;
  } catch (error) {
   if (WINDOWS && (error.code === 'EPERM' || error.code === 'EACCES' || error.code === 'EBUSY') && attempt < 5) {
    try { fs.copyFileSync(temp, file); fs.unlinkSync(temp); return; } catch {}
    continue;
   }
   try { fs.unlinkSync(temp); } catch {}
   throw error;
  }
 }
}

// ---- Encrypted secrets store (mirrors desktop/keys.js pattern using safeStorage)

class SecretStore {
 constructor({ file = null, safeStorage = null } = {}) {
  this.file = file;
  this.safeStorage = safeStorage;
  this.data = {};
  this.loaded = false;
 }

 load() {
  this.loaded = true;
  if (!this.file) return this.data;
  try {
   const raw = fs.readFileSync(this.file);
   if (this.safeStorage?.isEncryptionAvailable?.()) {
    const plain = this.safeStorage.decryptString(raw);
    const parsed = JSON.parse(plain);
    this.data = parsed && typeof parsed === 'object' ? parsed : {};
   } else {
    // Only reached if OS keychain is unavailable; keep encrypted-only policy when file looks binary.
    const text = raw.toString('utf8');
    if (text.startsWith('{')) {
     const parsed = JSON.parse(text);
     this.data = parsed && typeof parsed === 'object' ? parsed : {};
    }
   }
  } catch (error) {
   if (error.code !== 'ENOENT') this.data = {};
  }
  return this.data;
 }

 save() {
  if (!this.file) return;
  const plain = JSON.stringify(this.data);
  if (this.safeStorage?.isEncryptionAvailable?.()) {
   writeBufferAtomic(this.file, this.safeStorage.encryptString(plain));
  } else {
   writeBufferAtomic(this.file, Buffer.from(plain, 'utf8'));
  }
 }

 getServer(serverId) {
  if (!this.loaded) this.load();
  const entry = this.data[serverId];
  return {
   env: entry?.env && typeof entry.env === 'object' ? { ...entry.env } : {},
   headers: entry?.headers && typeof entry.headers === 'object' ? { ...entry.headers } : {},
   oauth: entry?.oauth && typeof entry.oauth === 'object' ? { ...entry.oauth } : null,
   oauthClientSecret: typeof entry?.oauthClientSecret === 'string' ? entry.oauthClientSecret : '',
  };
 }

 setServer(serverId, { env = {}, headers = {}, oauth = undefined, oauthClientSecret = undefined }) {
  if (!this.loaded) this.load();
  const prevOAuth = this.data[serverId]?.oauth || null;
  const prevClientSecret = typeof this.data[serverId]?.oauthClientSecret === 'string' ? this.data[serverId].oauthClientSecret : '';
  const nextOAuth = oauth === undefined ? prevOAuth : oauth;
  const nextClientSecret = oauthClientSecret === undefined ? prevClientSecret : String(oauthClientSecret || '');
  const cleanEnv = {}, cleanHeaders = {};
  for (const [k, v] of Object.entries(env || {})) if (k && v !== undefined && v !== null && String(v) !== '') cleanEnv[k] = String(v);
  for (const [k, v] of Object.entries(headers || {})) if (k && v !== undefined && v !== null && String(v) !== '') cleanHeaders[k] = String(v);
  if (!Object.keys(cleanEnv).length && !Object.keys(cleanHeaders).length && !nextOAuth && !nextClientSecret) delete this.data[serverId];
  else this.data[serverId] = {
   env: cleanEnv,
   headers: cleanHeaders,
   ...(nextOAuth ? { oauth: nextOAuth } : {}),
   ...(nextClientSecret ? { oauthClientSecret: nextClientSecret } : {}),
  };
  this.save();
 }

 setOAuth(serverId, oauth) {
  const cur = this.getServer(serverId);
  this.setServer(serverId, { env: cur.env, headers: cur.headers, oauth: oauth || null, oauthClientSecret: cur.oauthClientSecret });
 }

 deleteServer(serverId) {
  if (!this.loaded) this.load();
  if (serverId in this.data) {
   delete this.data[serverId];
   this.save();
  }
 }
}

// ---- Smart MCP input parser (JSON / CLI / URL / TOML)

function tokenizeShell(line) {
 const tokens = [];
 let cur = '', quote = '', escaped = false;
 const text = String(line || '').replace(/\\\r?\n/g, ' ').replace(/`\r?\n/g, ' ').trim();
 for (let i = 0; i < text.length; i++) {
  const ch = text[i];
  if (escaped) { cur += ch; escaped = false; continue; }
  if (ch === '\\' && quote !== "'") {
   const next = text[i + 1];
   if (next === '"' || next === "'" || next === '\\' || next === ' ') { escaped = true; continue; }
   cur += ch;
   continue;
  }
  if (quote) {
   if (ch === quote) { quote = ''; continue; }
   cur += ch;
   continue;
  }
  if (ch === '"' || ch === "'") { quote = ch; continue; }
  if (/\s/.test(ch)) {
   if (cur) { tokens.push(cur); cur = ''; }
   continue;
  }
  cur += ch;
 }
 if (cur) tokens.push(cur);
 return tokens;
}

function stripJsonComments(text) {
 let out = '', inStr = false, quote = '', esc = false;
 for (let i = 0; i < text.length; i++) {
  const ch = text[i], next = text[i + 1];
  if (inStr) {
   out += ch;
   if (esc) esc = false;
   else if (ch === '\\') esc = true;
   else if (ch === quote) inStr = false;
   continue;
  }
  if (ch === '"' || ch === "'") { inStr = true; quote = ch; out += ch; continue; }
  if (ch === '/' && next === '/') { while (i < text.length && text[i] !== '\n') i++; out += '\n'; continue; }
  if (ch === '/' && next === '*') { i += 2; while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++; i++; continue; }
  out += ch;
 }
 // Remove trailing commas before } or ]
 return out.replace(/,\s*([}\]])/g, '$1');
}

function tryParseJson(raw) {
 const cleaned = stripJsonComments(String(raw || '').trim());
 if (!cleaned) return null;
 try { return JSON.parse(cleaned); } catch {}
 // Try extracting the outermost JSON object or array from surrounding text
 const firstObj = cleaned.indexOf('{'), lastObj = cleaned.lastIndexOf('}');
 if (firstObj >= 0 && lastObj > firstObj) {
  try { return JSON.parse(cleaned.slice(firstObj, lastObj + 1)); } catch {}
 }
 const firstArr = cleaned.indexOf('['), lastArr = cleaned.lastIndexOf(']');
 if (firstArr >= 0 && lastArr > firstArr) {
  try { return JSON.parse(cleaned.slice(firstArr, lastArr + 1)); } catch {}
 }
 return null;
}

function prettyName(raw) {
 const s = String(raw || '').trim()
  .replace(/^@[^/]+\//, '')
  .replace(/^(mcp[-_]?server[-_]?|server[-_]?|mcp[-_]?)/i, '')
  .replace(/([-_]?mcp[-_]?server|[-_]?mcp|[-_]?server)$/i, '')
  .replace(/@[\d.^~a-z-]+$/i, '')
  .replace(/\.[a-z0-9]+$/i, '')
  .replace(/[._-]+/g, ' ')
  .trim();
 if (!s) return 'MCP Server';
 return s.split(/\s+/).map(w => w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)).join(' ').slice(0, 48);
}

function deriveNameFromCommand(command, args = []) {
 const all = [command, ...args].filter(Boolean);
 for (const tok of args) {
  if (!tok || tok.startsWith('-')) continue;
  if (/^@[^/]+\//.test(tok) || /mcp/i.test(tok) || /\.(js|mjs|cjs|ts|py)$/.test(tok)) {
   return prettyName(path.basename(tok.replace(/\\/g, '/')));
  }
 }
 for (const tok of args) {
  if (!tok || tok.startsWith('-') || /^[./\\]/.test(tok) || /^[a-z]:\\/i.test(tok)) continue;
  if (/^[a-z0-9@._/-]+$/i.test(tok)) return prettyName(tok.split('/').pop());
 }
 return prettyName(path.basename(String(command || 'mcp').replace(/\\/g, '/')));
}

function deriveNameFromUrl(urlStr) {
 try {
  const u = new URL(urlStr);
  const hostParts = u.hostname.split('.').filter(p => p && !/^(www|mcp|api|app|sse|com|org|net|io|ai|dev|co|localhost)$/i.test(p));
  if (hostParts.length) return prettyName(hostParts[0]);
  const segs = u.pathname.split('/').filter(p => p && !/^(mcp|sse|v\d+|api)$/i.test(p));
  if (segs.length) return prettyName(segs[0]);
  return u.hostname === 'localhost' || u.hostname === '127.0.0.1' ? `Local ${u.port || 'MCP'}` : prettyName(u.hostname);
 } catch {
  return 'MCP Server';
 }
}

function normalizeServerSpec(name, spec) {
 if (!spec || typeof spec !== 'object') return null;
 const url = String(spec.url || spec.serverUrl || spec.httpUrl || spec.sseUrl || spec.endpoint || '').trim();
 let command = String(spec.command || spec.cmd || '').trim();
 let args = Array.isArray(spec.args) ? spec.args.map(a => String(a)) : [];
 const cwd = String(spec.cwd || spec.workingDirectory || '').trim();
 const rawType = String(spec.type || spec.transport || '').trim().toLowerCase();

 // Handle `"command": "npx -y @foo/bar"` when args is omitted
 if (command && !args.length && /\s/.test(command) && !fs.existsSync(command)) {
  const parts = tokenizeShell(command);
  if (parts.length > 1) {
   command = parts[0];
   args = parts.slice(1);
  }
 }

 let transport = '';
 if (url) {
  if (rawType === 'sse' || /\/sse(?:[/?#]|$)/i.test(url)) transport = 'sse';
  else transport = 'http';
 } else if (command) {
  transport = 'stdio';
 } else {
  return null;
 }

 const env = {};
 if (spec.env && typeof spec.env === 'object' && !Array.isArray(spec.env)) {
  for (const [k, v] of Object.entries(spec.env)) {
   if (String(k).trim()) env[String(k).trim()] = v === null || v === undefined ? '' : String(v);
  }
 }
 const headers = {};
 const rawHeaders = spec.headers || spec.httpHeaders || spec.requestHeaders;
 if (rawHeaders && typeof rawHeaders === 'object' && !Array.isArray(rawHeaders)) {
  for (const [k, v] of Object.entries(rawHeaders)) {
   if (String(k).trim()) headers[String(k).trim()] = v === null || v === undefined ? '' : String(v);
  }
 }
 if (spec.bearerToken && !headers.Authorization && !headers.authorization) {
  headers.Authorization = `Bearer ${spec.bearerToken}`;
 }

 const finalName = String(name || spec.name || spec.title || '').trim()
  || (url ? deriveNameFromUrl(url) : deriveNameFromCommand(command, args));

 // Detect placeholders / missing secrets so UI/chat can ask cleanly for them
 const missingSecrets = [];
 for (const [k, v] of Object.entries(env)) {
  if (looksPlaceholder(v) && (isSecretKey(k, 'env') || v === '' || PLACEHOLDER_RE.test(v))) {
   missingSecrets.push({ kind: 'env', key: k, placeholder: String(v || '') });
  }
 }
 for (const [k, v] of Object.entries(headers)) {
  if (looksPlaceholder(v)) {
   missingSecrets.push({ kind: 'header', key: k, placeholder: String(v || '') });
  }
 }

 return {
  name: finalName,
  transport,
  command: transport === 'stdio' ? command : '',
  args: transport === 'stdio' ? args : [],
  cwd: transport === 'stdio' ? cwd : '',
  url: transport !== 'stdio' ? url : '',
  env,
  headers,
  enabled: spec.disabled === true ? false : spec.enabled !== false,
  autoApprove: !!spec.autoApprove,
  missingSecrets,
 };
}

function isServerObject(obj) {
 if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
 return !!(obj.command || obj.cmd || obj.url || obj.serverUrl || obj.httpUrl || obj.sseUrl || obj.endpoint);
}

function extractServersFromJson(parsed) {
 const out = [];
 if (!parsed || typeof parsed !== 'object') return out;
 if (Array.isArray(parsed)) {
  for (const item of parsed) {
   const norm = normalizeServerSpec(item?.name, item);
   if (norm) out.push(norm);
  }
  return out;
 }
 // Wrapper containers: mcpServers, servers, mcp.servers, mcp_servers
 const container = parsed.mcpServers || parsed.mcp_servers || parsed.servers || parsed.mcp?.servers || parsed.mcp?.mcpServers;
 if (container && typeof container === 'object' && !Array.isArray(container)) {
  for (const [key, val] of Object.entries(container)) {
   const norm = normalizeServerSpec(key, val);
   if (norm) out.push(norm);
  }
  return out;
 }
 // Direct single server object
 if (isServerObject(parsed)) {
  const norm = normalizeServerSpec(parsed.name, parsed);
  if (norm) out.push(norm);
  return out;
 }
 // Bare map of `{ "my-server": { command/url ... } }`
 const entries = Object.entries(parsed);
 if (entries.length && entries.every(([, v]) => isServerObject(v))) {
  for (const [key, val] of entries) {
   const norm = normalizeServerSpec(key, val);
   if (norm) out.push(norm);
  }
 }
 return out;
}

function parseTomlServers(raw) {
 const text = String(raw || '');
 if (!/\[mcp_servers\./i.test(text)) return [];
 const servers = {};
 let current = null, section = 'root';
 for (const rawLine of text.split(/\r?\n/)) {
  const line = rawLine.replace(/#.*$/, '').trim();
  if (!line) continue;
  const head = /^\[mcp_servers\.([^\].]+)(?:\.(env|http_headers|headers))?\]$/i.exec(line);
  if (head) {
   const name = head[1].replace(/^["']|["']$/g, '').trim();
   current = servers[name] ||= { name, env: {}, headers: {} };
   section = (head[2] || 'root').toLowerCase();
   continue;
  }
  if (line.startsWith('[')) { current = null; continue; }
  if (!current) continue;
  const kv = /^([A-Za-z0-9_.-]+|"[^"]+"|'[^']+')\s*=\s*(.+)$/.exec(line);
  if (!kv) continue;
  const k = kv[1].replace(/^["']|["']$/g, '');
  const valRaw = kv[2].trim();
  let val = valRaw;
  if (/^\[.*\]$/.test(valRaw)) {
   try { val = JSON.parse(valRaw.replace(/'/g, '"')); } catch { val = []; }
  } else if (/^["'].*["']$/.test(valRaw)) {
   val = valRaw.slice(1, -1);
  } else if (valRaw === 'true' || valRaw === 'false') {
   val = valRaw === 'true';
  }
  if (section === 'env') current.env[k] = String(val);
  else if (section === 'headers' || section === 'http_headers') current.headers[k] = String(val);
  else if (k === 'command') current.command = String(val);
  else if (k === 'args' && Array.isArray(val)) current.args = val.map(String);
  else if (k === 'url') current.url = String(val);
  else if (k === 'cwd') current.cwd = String(val);
  else if (k === 'enabled') current.enabled = !!val;
  else if (k === 'bearer_token_env_var' && val) {
   current.headers.Authorization = `Bearer ${process.env[String(val)] || `\${${val}}`}`;
  }
 }
 return Object.entries(servers).map(([name, spec]) => normalizeServerSpec(name, spec)).filter(Boolean);
}

function parseCliCommand(raw) {
 const tokens = tokenizeShell(raw);
 if (!tokens.length) return [];

 // Leading ENV=VAL assignments: e.g. GITHUB_TOKEN=xxx npx -y @modelcontextprotocol/server-github
 const env = {};
 let idx = 0;
 while (idx < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx])) {
  const eq = tokens[idx].indexOf('=');
  env[tokens[idx].slice(0, eq)] = tokens[idx].slice(eq + 1);
  idx++;
 }
 const rest = tokens.slice(idx);
 if (!rest.length) return [];

 // `claude mcp add-json <name> '<json>'`
 if (/^claude$/i.test(rest[0]) && rest[1] === 'mcp' && rest[2] === 'add-json' && rest.length >= 5) {
  const name = rest[3];
  const jsonPart = rest.slice(4).join(' ');
  const parsed = tryParseJson(jsonPart);
  if (parsed) {
   const norm = normalizeServerSpec(name, parsed);
   if (norm) return [norm];
  }
 }

 // `claude mcp add ...` or `codex mcp add ...`
 if (/^(claude|codex|cursor|opencode)$/i.test(rest[0]) && rest[1] === 'mcp' && rest[2] === 'add') {
  const headers = {};
  let transport = '', url = '';
  const positional = [];
  let afterDoubleDash = false;
  for (let i = 3; i < rest.length; i++) {
   const t = rest[i];
   if (!afterDoubleDash && t === '--') { afterDoubleDash = true; continue; }
   if (!afterDoubleDash) {
    if (t === '--transport' || t === '-t') { transport = String(rest[++i] || '').toLowerCase(); continue; }
    if (t.startsWith('--transport=')) { transport = t.slice(12).toLowerCase(); continue; }
    if (t === '--scope' || t === '-s') { i++; continue; }
    if (t.startsWith('--scope=')) continue;
    if (t === '--url') { url = String(rest[++i] || ''); continue; }
    if (t.startsWith('--url=')) { url = t.slice(6); continue; }
    if (t === '-e' || t === '--env') {
     const pair = String(rest[++i] || '');
     const eq = pair.indexOf('=');
     if (eq > 0) env[pair.slice(0, eq)] = pair.slice(eq + 1);
     continue;
    }
    if (t.startsWith('--env=')) {
     const pair = t.slice(6);
     const eq = pair.indexOf('=');
     if (eq > 0) env[pair.slice(0, eq)] = pair.slice(eq + 1);
     continue;
    }
    if (t === '-H' || t === '--header') {
     const pair = String(rest[++i] || '');
     const colon = pair.indexOf(':');
     if (colon > 0) headers[pair.slice(0, colon).trim()] = pair.slice(colon + 1).trim();
     continue;
    }
    if (t.startsWith('--header=')) {
     const pair = t.slice(9);
     const colon = pair.indexOf(':');
     if (colon > 0) headers[pair.slice(0, colon).trim()] = pair.slice(colon + 1).trim();
     continue;
    }
    if (t.startsWith('-')) continue;
   }
   positional.push(t);
  }
  const name = positional[0] || '';
  if (url) {
   const norm = normalizeServerSpec(name, { url, type: transport || undefined, headers, env });
   return norm ? [norm] : [];
  }
  if (positional.length >= 2) {
   const target = positional[1];
   if (/^https?:\/\//i.test(target)) {
    const norm = normalizeServerSpec(name, { url: target, type: transport || undefined, headers, env });
    return norm ? [norm] : [];
   }
   const norm = normalizeServerSpec(name, { command: target, args: positional.slice(2), env, headers });
   return norm ? [norm] : [];
  }
 }

 // Bare runner commands: npx / pnpx / bunx / uvx / uv / node / python / python3 / docker / deno / binary path
 const cmd = rest[0];
 const KNOWN_RUNNERS = /^(npx|pnpx|pnpm|npm|bunx|bun|uvx|uv|node|nodejs|python|python3|py|docker|podman|deno|ruby|go|java|dotnet|mcp-remote)(\.(exe|cmd|bat))?$/i;
 if (KNOWN_RUNNERS.test(path.basename(cmd)) || /^[./\\]/.test(cmd) || /^[a-z]:\\/i.test(cmd)) {
  const args = rest.slice(1);
  // Extract `-e KEY=VAL` from `docker run` / `podman run` into env (passing `-e KEY` to docker) so secrets are encrypted!
  if (/^(docker|podman)(\.exe)?$/i.test(path.basename(cmd)) && args[0] === 'run') {
   const cleaned = [];
   for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if ((a === '-e' || a === '--env') && typeof args[i + 1] === 'string' && args[i + 1].includes('=')) {
     const pair = args[++i], eq = pair.indexOf('=');
     const k = pair.slice(0, eq).trim(), v = pair.slice(eq + 1);
     if (k) { env[k] = v; cleaned.push(a, k); continue; }
    }
    cleaned.push(a);
   }
   const norm = normalizeServerSpec('', { command: cmd, args: cleaned, env });
   return norm ? [norm] : [];
  }
  const norm = normalizeServerSpec('', { command: cmd, args, env });
  return norm ? [norm] : [];
 }

 return [];
}

function parseInput(raw) {
 const input = String(raw || '').trim();
 if (!input) return { servers: [], format: 'empty', error: 'Input is empty' };

 // 1. Extract code fences if the user pasted markdown from docs
 const blocks = [];
 const fenceRe = /```[a-z0-9_-]*\r?\n([\s\S]*?)```/gi;
 let m;
 while ((m = fenceRe.exec(input)) !== null) {
  if (m[1].trim()) blocks.push(m[1].trim());
 }
 const candidates = blocks.length ? [...blocks, input] : [input];

 // 2. Check explicit CLI commands like `claude mcp add-json <name> '<json>'` BEFORE generic JSON extraction
 // so the explicit server name in the command isn't lost to substring JSON matching.
 for (const cand of candidates) {
  if (/^\s*(?:\$\s+)?(?:[A-Za-z_][A-Za-z0-9_]*=\S+\s+)*(?:claude|codex|cursor|opencode)\s+mcp\s+add(?:-json)?\b/i.test(cand)) {
   const cli = parseCliCommand(cand.replace(/^\s*\$\s+/, ''));
   if (cli.length) return { servers: cli, format: 'cli' };
  }
 }

 // 3. Try JSON
 for (const cand of candidates) {
  const parsed = tryParseJson(cand);
  if (parsed) {
   const servers = extractServersFromJson(parsed);
   if (servers.length) return { servers, format: 'json' };
  }
 }

 // 3. Try Codex TOML
 for (const cand of candidates) {
  const tomlServers = parseTomlServers(cand);
  if (tomlServers.length) return { servers: tomlServers, format: 'toml' };
 }

 // 4. Try bare URL (single line or inside text)
 for (const cand of candidates) {
  const lines = cand.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length === 1 && /^https?:\/\/\S+$/i.test(lines[0])) {
   const norm = normalizeServerSpec('', { url: lines[0] });
   if (norm) return { servers: [norm], format: 'url' };
  }
 }

 // 5. Try CLI command(s) — supports multiple lines of `claude mcp add ...` / `npx ...`
 for (const cand of candidates) {
  // First try as a single (possibly multi-line continued) command
  const single = parseCliCommand(cand);
  if (single.length) return { servers: single, format: 'cli' };
  // Or line-by-line commands
  const multi = [];
  for (const line of cand.split(/\r?\n/)) {
   const trimmed = line.trim().replace(/^\$\s+/, '');
   if (!trimmed || trimmed.startsWith('#')) continue;
   const found = parseCliCommand(trimmed);
   if (found.length) multi.push(...found);
  }
  if (multi.length) return { servers: multi, format: 'cli' };
 }

 // 6. Last resort: find any http(s)://... URL embedded in text
 const urlMatch = /https?:\/\/[^\s<>"'`)\]]+/i.exec(input);
 if (urlMatch) {
  const norm = normalizeServerSpec('', { url: urlMatch[0].replace(/[.,;]+$/, '') });
  if (norm) return { servers: [norm], format: 'url' };
 }

 return { servers: [], format: 'unknown', error: 'Could not recognize an MCP server configuration (JSON, command, or URL).' };
}

// ---- External app discovery (Claude Desktop, Claude Code, Cursor, Codex — read-only import)

function discoverExternal() {
 const home = os.homedir();
 const candidates = [];
 if (WINDOWS) {
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  candidates.push({ source: 'Claude Desktop', file: path.join(appData, 'Claude', 'claude_desktop_config.json'), kind: 'json' });
 } else if (process.platform === 'darwin') {
  candidates.push({ source: 'Claude Desktop', file: path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'), kind: 'json' });
 } else {
  candidates.push({ source: 'Claude Desktop', file: path.join(home, '.config', 'Claude', 'claude_desktop_config.json'), kind: 'json' });
 }
 candidates.push(
  { source: 'Claude Code', file: path.join(home, '.claude.json'), kind: 'json' },
  { source: 'Cursor', file: path.join(home, '.cursor', 'mcp.json'), kind: 'json' },
  { source: 'Codex', file: path.join(home, '.codex', 'config.toml'), kind: 'toml' },
 );

 const found = [];
 for (const item of candidates) {
  try {
   if (!fs.existsSync(item.file)) continue;
   const raw = fs.readFileSync(item.file, 'utf8');
   const servers = item.kind === 'toml' ? parseTomlServers(raw) : extractServersFromJson(tryParseJson(raw));
   for (const srv of servers) {
    found.push({ ...srv, importSource: item.source, importFile: item.file });
   }
  } catch {}
 }
 return found;
}

// ---- Cross-platform command resolution & process-tree cleanup

function augmentedEnv(extra = {}) {
 const env = {};
 for (const [k, v] of Object.entries(process.env)) {
  if (/^(ELECTRON_|npm_)/i.test(k)) continue;
  env[k] = v;
 }
 const home = os.homedir();
 const pathKey = Object.keys(env).find(k => k.toLowerCase() === 'path') || 'PATH';
 const sep = WINDOWS ? ';' : ':';
 const extras = WINDOWS
  ? [
    process.env.APPDATA && path.join(process.env.APPDATA, 'npm'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'nodejs'),
    path.join(home, '.local', 'bin'),
    path.join(home, '.cargo', 'bin'),
   ].filter(Boolean)
  : [
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    '/usr/local/bin',
    path.join(home, '.local', 'bin'),
    path.join(home, '.npm-global', 'bin'),
    path.join(home, '.cargo', 'bin'),
    path.join(home, '.bun', 'bin'),
   ];
 const cur = String(env[pathKey] || '').split(sep).filter(Boolean);
 const seen = new Set(cur.map(p => WINDOWS ? p.toLowerCase() : p));
 for (const dir of extras) {
  const key = WINDOWS ? dir.toLowerCase() : dir;
  if (!seen.has(key) && fs.existsSync(dir)) {
   cur.push(dir);
   seen.add(key);
  }
 }
 env[pathKey] = cur.join(sep);
 env.PYTHONIOENCODING = env.PYTHONIOENCODING || 'utf-8';
 env.PYTHONUTF8 = env.PYTHONUTF8 || '1';
 env.NO_COLOR = '1';
 for (const [k, v] of Object.entries(extra || {})) {
  if (k && v !== undefined && v !== null) env[k] = String(v);
 }
 return env;
}

function resolveCommand(command, env) {
 const cmd = String(command || '').trim();
 if (!cmd) return '';
 if (path.isAbsolute(cmd) || /[\\/]/.test(cmd)) {
  if (fs.existsSync(cmd)) return cmd;
  if (WINDOWS) {
   for (const ext of ['.exe', '.cmd', '.bat']) {
    if (fs.existsSync(cmd + ext)) return cmd + ext;
   }
  }
  return cmd;
 }
 const pathKey = Object.keys(env).find(k => k.toLowerCase() === 'path') || 'PATH';
 const dirs = String(env[pathKey] || '').split(WINDOWS ? ';' : ':').filter(Boolean);
 const exts = WINDOWS ? String(env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
 const hasExt = WINDOWS && /\.[a-z0-9]+$/i.test(cmd);
 for (const dir of dirs) {
  const tryExts = hasExt ? [''] : exts;
  for (const ext of tryExts) {
   const full = path.join(dir, cmd + ext);
   try {
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
   } catch {}
  }
 }
 return cmd;
}

function quoteCmdArg(arg) {
 const s = String(arg ?? '');
 if (!s) return '""';
 if (!/[\s"&|<>^()%!]/.test(s)) return s;
 return `"${s.replace(/"/g, '""')}"`;
}

function killProcessTree(child) {
 if (!child || !child.pid) return;
 try {
  if (WINDOWS) {
   const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
   killer.unref?.();
  } else {
   try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child.kill('SIGTERM'); } catch {} }
   setTimeout(() => {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch {} }
   }, 800).unref?.();
  }
 } catch {}
}

// ---- Stdio JSON-RPC Transport

class StdioTransport {
 constructor({ command, args = [], cwd = '', env = {} }) {
  this.command = command;
  this.args = args;
  this.cwd = cwd;
  this.env = env;
  this.child = null;
  this.buffer = '';
  this.stderr = '';
  this.closed = false;
  this.onmessage = null;
  this.onerror = null;
  this.onclose = null;
 }

 start() {
  return new Promise((resolve, reject) => {
   const env = augmentedEnv(this.env);
   const resolved = resolveCommand(this.command, env);
   const cwd = this.cwd && fs.existsSync(this.cwd) ? this.cwd : os.homedir();
   const isBatch = WINDOWS && /\.(cmd|bat)$/i.test(resolved);
   let settled = false;
   const done = (fn, arg) => { if (!settled) { settled = true; fn(arg); } };

   try {
    if (isBatch) {
     const line = [quoteCmdArg(resolved), ...this.args.map(quoteCmdArg)].join(' ');
     this.child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], {
      cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, windowsVerbatimArguments: true,
     });
    } else {
     this.child = spawn(resolved, this.args, {
      cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, detached: !WINDOWS,
     });
    }
   } catch (error) {
    done(reject, error);
    return;
   }

   this.child.once('spawn', () => done(resolve));
   this.child.once('error', error => {
    const err = error.code === 'ENOENT'
     ? new Error(`Command not found: "${this.command}". Make sure it is installed and on PATH.`)
     : error;
    this.onerror?.(err);
    done(reject, err);
   });

   this.child.stdout.setEncoding('utf8');
   this.child.stdout.on('data', chunk => {
    this.buffer += chunk;
    let idx;
    while ((idx = this.buffer.indexOf('\n')) !== -1) {
     const line = this.buffer.slice(0, idx).replace(/\r$/, '').trim();
     this.buffer = this.buffer.slice(idx + 1);
     if (!line) continue;
     if (!line.startsWith('{') && !line.startsWith('[')) continue;
     try {
      const msg = JSON.parse(line);
      this.onmessage?.(msg);
     } catch {}
    }
   });

   this.child.stderr.setEncoding('utf8');
   this.child.stderr.on('data', chunk => {
    this.stderr = (this.stderr + chunk).slice(-STDERR_KEEP);
   });

   this.child.on('exit', (code, signal) => {
    this.closed = true;
    const reason = code && code !== 0
     ? `Process exited with code ${code}${this.stderr.trim() ? `: ${this.stderr.trim().slice(-400)}` : ''}`
     : signal ? `Process terminated (${signal})` : '';
    if (!settled) done(reject, new Error(reason || 'Process exited before starting'));
    this.onclose?.(reason);
   });
  });
 }

 send(msg) {
  if (this.closed || !this.child?.stdin || this.child.stdin.destroyed) {
   return Promise.reject(new Error('MCP stdio transport is closed'));
  }
  return new Promise((resolve, reject) => {
   this.child.stdin.write(`${JSON.stringify(msg)}\n`, 'utf8', err => err ? reject(err) : resolve());
  });
 }

 close() {
  if (this.closed) return;
  this.closed = true;
  try { this.child?.stdin?.end(); } catch {}
  killProcessTree(this.child);
 }
}

// ---- Streamable HTTP + Legacy HTTP+SSE Transport

async function* parseSseStream(body) {
 const reader = body.getReader();
 const decoder = new TextDecoder();
 let buf = '', event = 'message', dataLines = [];
 try {
  for (;;) {
   const { value, done } = await reader.read();
   if (done) break;
   buf += decoder.decode(value, { stream: true });
   let idx;
   while ((idx = buf.indexOf('\n')) !== -1) {
    const rawLine = buf.slice(0, idx).replace(/\r$/, '');
    buf = buf.slice(idx + 1);
    if (rawLine === '') {
     if (dataLines.length) {
      yield { event, data: dataLines.join('\n') };
      event = 'message';
      dataLines = [];
     }
     continue;
    }
    if (rawLine.startsWith(':')) continue;
    const colon = rawLine.indexOf(':');
    const field = colon < 0 ? rawLine : rawLine.slice(0, colon);
    const val = colon < 0 ? '' : rawLine.slice(colon + 1).replace(/^ /, '');
    if (field === 'event') event = val || 'message';
    else if (field === 'data') dataLines.push(val);
   }
  }
  if (dataLines.length) yield { event, data: dataLines.join('\n') };
 } finally {
  try { reader.releaseLock(); } catch {}
 }
}

function makeAuthError(res, fallback) {
 const www = res.headers.get('www-authenticate') || '';
 const parsed = McpOAuth.parseWwwAuthenticate(www);
 const err = new Error(parsed.errorDescription || fallback || `HTTP ${res.status}: Sign-in required`);
 err.code = 'AUTH_REQUIRED';
 err.status = res.status;
 err.wwwAuthenticate = www;
 err.resourceMetadataUrl = parsed.resourceMetadataUrl || '';
 err.scope = parsed.scope || '';
 return err;
}

class HttpTransport {
 constructor({ url, headers = {}, preferSse = false }) {
  this.url = url;
  this.headers = headers || {};
  this.preferSse = !!preferSse;
  this.mode = preferSse ? 'sse' : 'streamable';
  this.sessionId = '';
  this.sseEndpoint = '';
  this.sseAbort = null;
  this.closed = false;
  this.onmessage = null;
  this.onerror = null;
  this.onclose = null;
 }

 baseHeaders(extra = {}) {
  return {
   ...this.headers,
   ...(this.sessionId ? { 'MCP-Session-Id': this.sessionId } : {}),
   'MCP-Protocol-Version': PROTOCOL_VERSION,
   ...extra,
  };
 }

 async start() {
  if (this.preferSse) await this.startLegacySse();
 }

 async startLegacySse() {
  this.mode = 'sse';
  this.sseAbort = new AbortController();
  const res = await fetch(this.url, {
   method: 'GET',
   headers: { ...this.headers, Accept: 'text/event-stream', 'Cache-Control': 'no-cache' },
   signal: this.sseAbort.signal,
  });
  if (res.status === 401 || (res.status === 403 && /insufficient_scope/i.test(res.headers.get('www-authenticate') || ''))) {
   throw makeAuthError(res, `HTTP ${res.status}: Sign-in required`);
  }
  if (res.status === 403) {
   throw new Error(`HTTP 403: Access denied.`);
  }
  if (!res.ok || !res.body) throw new Error(`SSE connection failed (HTTP ${res.status})`);

  let resolveEndpoint, rejectEndpoint;
  const endpointReady = new Promise((resFn, rejFn) => { resolveEndpoint = resFn; rejectEndpoint = rejFn; });
  const timer = setTimeout(() => rejectEndpoint(new Error('Timed out waiting for SSE endpoint event')), 12000);

  (async () => {
   try {
    for await (const frame of parseSseStream(res.body)) {
     if (this.closed) break;
     if (frame.event === 'endpoint') {
      clearTimeout(timer);
      const target = frame.data.trim();
      this.sseEndpoint = new URL(target, this.url).href;
      resolveEndpoint(this.sseEndpoint);
     } else if (frame.data) {
      try {
       const msg = JSON.parse(frame.data);
       this.onmessage?.(msg);
      } catch {}
     }
    }
    if (!this.closed) this.onclose?.('SSE stream closed');
   } catch (error) {
    clearTimeout(timer);
    if (!this.closed) {
     rejectEndpoint(error);
     this.onerror?.(error);
     this.onclose?.(error.message);
    }
   }
  })();

  await endpointReady;
 }

 async send(msg, { signal } = {}) {
  if (this.closed) throw new Error('MCP HTTP transport is closed');
  if (this.mode === 'sse') {
   if (!this.sseEndpoint) await this.startLegacySse();
   const res = await fetch(this.sseEndpoint, {
    method: 'POST',
    headers: { ...this.headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(msg),
    signal,
   });
   if (res.status === 401 || (res.status === 403 && /insufficient_scope/i.test(res.headers.get('www-authenticate') || ''))) {
    throw makeAuthError(res, `HTTP ${res.status}: Sign-in required`);
   }
   if (res.status === 403) {
    throw new Error(`HTTP 403: Access denied.`);
   }
   if (!res.ok && res.status !== 202) {
    const txt = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}${txt ? `: ${txt.slice(0, 200)}` : ''}`);
   }
   // Some hybrid servers return JSON inline even after SSE endpoint negotiation
   const ct = (res.headers.get('content-type') || '').toLowerCase();
   if (ct.includes('application/json')) {
    const body = await res.json().catch(() => null);
    if (body) this.onmessage?.(body);
   }
   return;
  }

  // Streamable HTTP POST
  const res = await fetch(this.url, {
   method: 'POST',
   headers: this.baseHeaders({
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
   }),
   body: JSON.stringify(msg),
   signal,
  });

  // Fallback to legacy HTTP+SSE when initializing against an older SSE server
  if (msg.method === 'initialize' && (res.status === 404 || res.status === 405 || res.status === 400 || res.status === 501)) {
   await this.startLegacySse();
   return this.send(msg, { signal });
  }

  if (res.status === 401 || (res.status === 403 && /insufficient_scope/i.test(res.headers.get('www-authenticate') || ''))) {
   throw makeAuthError(res, `HTTP ${res.status}: Sign-in required`);
  }
  if (res.status === 403) {
   throw new Error(`HTTP 403: Access denied.`);
  }
  const sid = res.headers.get('mcp-session-id');
  if (sid) this.sessionId = sid;

  if (res.status === 202 || res.status === 204) return;
  if (!res.ok) {
   const txt = await res.text().catch(() => '');
   throw new Error(`HTTP ${res.status}${txt ? `: ${txt.slice(0, 240)}` : ''}`);
  }

  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/event-stream') && res.body) {
   for await (const frame of parseSseStream(res.body)) {
    if (this.closed) break;
    if (!frame.data) continue;
    try {
     const parsed = JSON.parse(frame.data);
     this.onmessage?.(parsed);
    } catch {}
   }
   return;
  }
  if (ct.includes('application/json')) {
   const parsed = await res.json().catch(() => null);
   if (parsed) {
    if (Array.isArray(parsed)) for (const item of parsed) this.onmessage?.(item);
    else this.onmessage?.(parsed);
   }
  }
 }

 close() {
  if (this.closed) return;
  this.closed = true;
  if (this.sseAbort) {
   try { this.sseAbort.abort(); } catch {}
   this.sseAbort = null;
  }
  if (this.mode === 'streamable' && this.sessionId) {
   fetch(this.url, { method: 'DELETE', headers: this.baseHeaders() }).catch(() => {});
   this.sessionId = '';
  }
 }
}

// ---- MCP Protocol Client (speaks JSON-RPC 2.0 over StdioTransport or HttpTransport)

class McpClient {
 constructor(serverConfig, secrets, { onNotify, onClose } = {}) {
  this.config = serverConfig;
  this.secrets = secrets || { env: {}, headers: {} };
  this.onNotify = onNotify;
  this.onClose = onClose;
  this.transport = null;
  this.nextId = 1;
  this.pending = new Map();
  this.serverInfo = null;
  this.capabilities = {};
  this.protocolVersion = PROTOCOL_VERSION;
  this.connected = false;
 }

 get stderr() {
  return this.transport?.stderr || '';
 }

 async connect() {
  const mergedEnv = { ...(this.config.env || {}), ...(this.secrets.env || {}) };
  const mergedHeaders = { ...(this.config.headers || {}), ...(this.secrets.headers || {}) };

  this.transport = this.config.transport === 'stdio'
   ? new StdioTransport({ command: this.config.command, args: this.config.args || [], cwd: this.config.cwd || '', env: mergedEnv })
   : new HttpTransport({ url: this.config.url, headers: mergedHeaders, preferSse: this.config.transport === 'sse' });

  this.transport.onmessage = msg => this.handleMessage(msg);
  this.transport.onerror = err => {
   for (const item of this.pending.values()) item.reject(err);
   this.pending.clear();
  };
  this.transport.onclose = reason => {
   const was = this.connected;
   this.connected = false;
   const err = new Error(reason || 'MCP server disconnected');
   for (const item of this.pending.values()) item.reject(err);
   this.pending.clear();
   if (was) this.onClose?.(reason);
  };

  await this.transport.start();

  const init = await this.request('initialize', {
   protocolVersion: PROTOCOL_VERSION,
   capabilities: { roots: { listChanged: false } },
   clientInfo: CLIENT_INFO,
  }, { timeout: CONNECT_TIMEOUT });

  this.protocolVersion = init?.protocolVersion || PROTOCOL_VERSION;
  this.capabilities = init?.capabilities || {};
  this.serverInfo = init?.serverInfo || null;
  this.connected = true;

  await this.notify('notifications/initialized', {}).catch(() => {});
  return init;
 }

 handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (Array.isArray(msg)) {
   for (const each of msg) this.handleMessage(each);
   return;
  }
  // Server-initiated request (has both id and method)
  if (msg.id !== undefined && msg.method) {
   this.handleServerRequest(msg);
   return;
  }
  // Response to our request
  if (msg.id !== undefined) {
   const entry = this.pending.get(msg.id);
   if (!entry) return;
   this.pending.delete(msg.id);
   clearTimeout(entry.timer);
   if (msg.error) {
    const err = new Error(msg.error.message || `MCP error ${msg.error.code || ''}`);
    err.code = msg.error.code;
    err.data = msg.error.data;
    entry.reject(err);
   } else {
    entry.resolve(msg.result);
   }
   return;
  }
  // Server notification
  if (msg.method) {
   this.onNotify?.(msg.method, msg.params);
  }
 }

 handleServerRequest(msg) {
  let result = {};
  if (msg.method === 'roots/list') result = { roots: [] };
  else if (msg.method === 'ping') result = {};
  else {
   this.transport?.send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Method not supported: ${msg.method}` } }).catch(() => {});
   return;
  }
  this.transport?.send({ jsonrpc: '2.0', id: msg.id, result }).catch(() => {});
 }

 notify(method, params) {
  if (!this.transport) return Promise.resolve();
  return this.transport.send({ jsonrpc: '2.0', method, ...(params !== undefined ? { params } : {}) });
 }

 request(method, params, { timeout = DEFAULT_TIMEOUT, signal = null } = {}) {
  if (!this.transport) return Promise.reject(new Error('MCP server is not connected'));
  const id = this.nextId++;
  const payload = { jsonrpc: '2.0', id, method, ...(params !== undefined ? { params } : {}) };

  return new Promise((resolve, reject) => {
   let done = false;
   const finish = (fn, val) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    this.pending.delete(id);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
    fn(val);
   };
   const timer = setTimeout(() => {
    this.notify('notifications/cancelled', { requestId: id, reason: 'Timeout' }).catch(() => {});
    finish(reject, new Error(`MCP request "${method}" timed out after ${Math.round(timeout / 1000)}s`));
   }, timeout);
   const onAbort = signal ? () => {
    this.notify('notifications/cancelled', { requestId: id, reason: 'Cancelled by user' }).catch(() => {});
    finish(reject, new Error('Cancelled'));
   } : null;
   if (signal) {
    if (signal.aborted) { onAbort(); return; }
    signal.addEventListener('abort', onAbort, { once: true });
   }

   this.pending.set(id, { resolve: val => finish(resolve, val), reject: err => finish(reject, err), timer });
   this.transport.send(payload, { signal }).catch(err => finish(reject, err));
  });
 }

 async listAll(method, key) {
  const items = [];
  let cursor = undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
   const res = await this.request(method, cursor ? { cursor } : {}, { timeout: CONNECT_TIMEOUT });
   const chunk = Array.isArray(res?.[key]) ? res[key] : [];
   items.push(...chunk);
   cursor = res?.nextCursor;
   if (!cursor) break;
  }
  return items;
 }

 async discover() {
  const tools = await this.listAll('tools/list', 'tools').catch(err => {
   // Some minimal servers only expose resources/prompts and return -32601 for tools/list
   if (err.code === -32601) return [];
   throw err;
  });
  let resources = [];
  if (this.capabilities?.resources) {
   resources = await this.listAll('resources/list', 'resources').catch(() => []);
  }
  let prompts = [];
  if (this.capabilities?.prompts) {
   prompts = await this.listAll('prompts/list', 'prompts').catch(() => []);
  }
  return { tools, resources, prompts };
 }

 callTool(name, args = {}, options = {}) {
  return this.request('tools/call', { name, arguments: args || {} }, options);
 }

 readResource(uri, options = {}) {
  return this.request('resources/read', { uri }, options);
 }

 getPrompt(name, args = {}, options = {}) {
  return this.request('prompts/get', { name, arguments: args || {} }, options);
 }

 close() {
  this.connected = false;
  for (const item of this.pending.values()) {
   clearTimeout(item.timer);
   item.reject(new Error('MCP server closed'));
  }
  this.pending.clear();
  this.transport?.close();
  this.transport = null;
 }
}

// ---- Result formatting (converts MCP content blocks to OpenGhost text + vision images)

function formatToolResult(result, serverName, toolName) {
 if (!result || typeof result !== 'object') return String(result ?? '(empty result)');
 const parts = [];
 const images = [];
 const blocks = Array.isArray(result.content) ? result.content : [];

 for (const item of blocks) {
  if (!item || typeof item !== 'object') continue;
  if (item.type === 'text') {
   if (item.text) parts.push(String(item.text));
  } else if (item.type === 'image' && item.data) {
   const mime = item.mimeType || 'image/png';
   images.push({ label: `${serverName}:${toolName}`, url: `data:${mime};base64,${item.data}` });
   parts.push(`[Image (${mime}) attached below]`);
  } else if (item.type === 'audio' && item.data) {
   parts.push(`[Audio content (${item.mimeType || 'audio/*'}, ${Math.round(item.data.length * 0.75)} bytes)]`);
  } else if (item.type === 'resource' && item.resource) {
   const r = item.resource;
   if (typeof r.text === 'string') {
    parts.push(`${r.uri ? `[Resource: ${r.uri}]\n` : ''}${r.text}`);
   } else if (r.blob && /^image\//i.test(r.mimeType || '')) {
    images.push({ label: r.uri || `${serverName}:${toolName}`, url: `data:${r.mimeType};base64,${r.blob}` });
    parts.push(`[Image resource ${r.uri || ''} attached below]`);
   } else if (r.blob) {
    parts.push(`[Binary resource ${r.uri || ''} (${r.mimeType || 'application/octet-stream'})]`);
   }
  } else if (item.type === 'resource_link') {
   parts.push(`[Resource link: ${item.name || item.uri} (${item.uri})${item.description ? ` — ${item.description}` : ''}]`);
  } else {
   try { parts.push(JSON.stringify(item)); } catch {}
  }
 }

 if (result.structuredContent !== undefined && !parts.length) {
  try { parts.push(JSON.stringify(result.structuredContent, null, 2)); } catch {}
 } else if (result.structuredContent !== undefined && result.structuredContent !== null) {
  try {
   const structured = JSON.stringify(result.structuredContent, null, 2);
   if (structured && !parts.join('\n').includes(structured.slice(0, 80))) {
    parts.push(structured);
   }
  } catch {}
 }

 let text = parts.join('\n\n').trim() || '(no output)';
 if (text.length > 100000) text = `${text.slice(0, 100000)}\n\n[Output truncated at 100,000 characters]`;
 if (result.isError) text = `Error: ${text}`;
 return images.length ? { text, images } : { text };
}

function formatResourceResult(result) {
 const contents = Array.isArray(result?.contents) ? result.contents : [];
 if (!contents.length) return { text: '(empty resource)' };
 const parts = [], images = [];
 for (const item of contents) {
  if (typeof item.text === 'string') {
   parts.push(`${item.uri ? `# ${item.uri}\n` : ''}${item.text}`);
  } else if (item.blob && /^image\//i.test(item.mimeType || '')) {
   images.push({ label: item.uri || 'resource', url: `data:${item.mimeType};base64,${item.blob}` });
   parts.push(`[Image resource ${item.uri || ''} attached below]`);
  } else if (item.blob) {
   parts.push(`[Binary resource ${item.uri || ''} (${item.mimeType || 'application/octet-stream'})]`);
  }
 }
 let text = parts.join('\n\n').trim() || '(empty resource)';
 if (text.length > 100000) text = `${text.slice(0, 100000)}\n\n[Resource truncated at 100,000 characters]`;
 return images.length ? { text, images } : { text };
}

function formatPromptResult(result) {
 const lines = [];
 if (result?.description) lines.push(result.description);
 const msgs = Array.isArray(result?.messages) ? result.messages : [];
 for (const m of msgs) {
  const role = m.role || 'user';
  const c = m.content;
  const text = typeof c === 'string' ? c : c?.type === 'text' ? c.text : JSON.stringify(c);
  lines.push(`[${role}]\n${text}`);
 }
 return { text: lines.join('\n\n').trim() || '(empty prompt)' };
}

// ---- Server Manager

class McpManager {
 constructor({ configFile = null, secretsFile = null, safeStorage = null, onChange = null, openBrowser = null, onShowApp = null } = {}) {
  this.configFile = configFile || defaultConfigFile();
  this.secrets = new SecretStore({ file: secretsFile, safeStorage });
  this.onChange = onChange;
  this.openBrowser = openBrowser;
  this.onShowApp = onShowApp;
  this.servers = [];
  this.clients = new Map();
  this.runtime = new Map();
  this.calls = new Map();
  this.watcher = null;
  this.watchTimer = null;
  this.ignoreWatchUntil = 0;
  this.loaded = false;
 }

 ensureLoaded() {
  if (this.loaded) return;
  this.loadFromDisk();
 }

 loadFromDisk() {
  this.loaded = true;
  this.secrets.load();
  const data = readJsonFile(this.configFile);
  if (data && !data.__error && Array.isArray(data.servers)) {
   this.servers = data.servers.map(s => this.cleanStoredServer(s)).filter(Boolean);
  } else if (data && !data.__error && data.mcpServers && typeof data.mcpServers === 'object') {
   // Also gracefully accept hand-edited Claude-style mcpServers in ~/OpenGhost/mcp.json!
   const parsed = extractServersFromJson(data);
   this.servers = parsed.map(spec => this.splitAndStoreSecrets(this.newId(spec.name), spec));
  } else if (!data) {
   this.servers = [];
  }
  for (const s of this.servers) {
   if (!this.runtime.has(s.id)) {
    this.runtime.set(s.id, this.blankRuntime(s.enabled ? 'idle' : 'disabled'));
   }
  }
 }

 cleanStoredServer(s) {
  if (!s || typeof s !== 'object' || !s.id) return null;
  const transport = s.transport === 'http' || s.transport === 'sse' ? s.transport : 'stdio';
  return {
   id: String(s.id),
   name: String(s.name || 'MCP Server').trim() || 'MCP Server',
   transport,
   command: transport === 'stdio' ? String(s.command || '') : '',
   args: transport === 'stdio' && Array.isArray(s.args) ? s.args.map(String) : [],
   cwd: transport === 'stdio' ? String(s.cwd || '') : '',
   url: transport !== 'stdio' ? String(s.url || '') : '',
   env: s.env && typeof s.env === 'object' ? { ...s.env } : {},
   secretEnvKeys: Array.isArray(s.secretEnvKeys) ? [...new Set(s.secretEnvKeys.map(String))] : [],
   headers: s.headers && typeof s.headers === 'object' ? { ...s.headers } : {},
   secretHeaderKeys: Array.isArray(s.secretHeaderKeys) ? [...new Set(s.secretHeaderKeys.map(String))] : [],
   enabled: s.enabled !== false,
   disabledTools: Array.isArray(s.disabledTools) ? [...new Set(s.disabledTools.map(String))] : [],
   autoApprove: !!s.autoApprove,
   ...(s.connectorId ? { connectorId: String(s.connectorId) } : {}),
   ...(s.presetId ? { presetId: String(s.presetId) } : {}),
   ...(s.customConnector ? { customConnector: true } : {}),
   ...(s.connectorCategory ? { connectorCategory: String(s.connectorCategory).trim().slice(0, 48) } : {}),
   ...(s.description ? { description: String(s.description).slice(0, 240) } : {}),
   ...(s.pluginId ? { pluginId: String(s.pluginId) } : {}),
   ...(s.oauthClientId ? { oauthClientId: String(s.oauthClientId).trim() } : {}),
   createdAt: Number(s.createdAt) || Date.now(),
   updatedAt: Number(s.updatedAt) || Date.now(),
  };
 }

 newId(name = '') {
  const slug = String(name || 'mcp').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'mcp';
  return `${slug}-${crypto.randomBytes(3).toString('hex')}`;
 }

 blankRuntime(status = 'idle') {
  return { status, error: '', stderr: '', tools: [], resources: [], prompts: [], serverInfo: null, connectedAt: 0, authHint: null };
 }

 splitAndStoreSecrets(id, spec, existingSecrets = null) {
  const prev = existingSecrets || this.secrets.getServer(id);
  const publicEnv = {}, secretEnv = {}, secretEnvKeys = [];
  for (const [k, v] of Object.entries(spec.env || {})) {
   const key = String(k).trim();
   if (!key) continue;
   const val = String(v ?? '');
   if (isSecretKey(key, 'env') || (prev.env && key in prev.env)) {
    secretEnvKeys.push(key);
    if (val !== '') secretEnv[key] = val;
    else if (prev.env?.[key] && spec.keepExistingSecrets) secretEnv[key] = prev.env[key];
   } else {
    publicEnv[key] = val;
   }
  }
  // Preserve unchanged secret keys if editing without replacing them
  if (spec.keepExistingSecrets && Array.isArray(spec.secretEnvKeys)) {
   for (const key of spec.secretEnvKeys) {
    if (!secretEnvKeys.includes(key) && prev.env?.[key]) {
     secretEnvKeys.push(key);
     secretEnv[key] = prev.env[key];
    }
   }
  }

  const publicHeaders = {}, secretHeaders = {}, secretHeaderKeys = [];
  for (const [k, v] of Object.entries(spec.headers || {})) {
   const key = String(k).trim();
   if (!key) continue;
   const val = String(v ?? '');
   if (isSecretKey(key, 'header') || (prev.headers && key in prev.headers)) {
    secretHeaderKeys.push(key);
    if (val !== '') secretHeaders[key] = val;
    else if (prev.headers?.[key] && spec.keepExistingSecrets) secretHeaders[key] = prev.headers[key];
   } else {
    publicHeaders[key] = val;
   }
  }
  if (spec.keepExistingSecrets && Array.isArray(spec.secretHeaderKeys)) {
   for (const key of spec.secretHeaderKeys) {
    if (!secretHeaderKeys.includes(key) && prev.headers?.[key]) {
     secretHeaderKeys.push(key);
     secretHeaders[key] = prev.headers[key];
    }
   }
  }

  const nextClientSecret = spec.oauthClientSecret !== undefined
   ? (String(spec.oauthClientSecret || '').trim() || (spec.keepExistingSecrets ? prev.oauthClientSecret : ''))
   : prev.oauthClientSecret;
  this.secrets.setServer(id, { env: secretEnv, headers: secretHeaders, oauthClientSecret: nextClientSecret });
  const now = Date.now();
  return this.cleanStoredServer({
   id,
   name: spec.name,
   transport: spec.transport,
   command: spec.command,
   args: spec.args,
   cwd: spec.cwd,
   url: spec.url,
   env: publicEnv,
   secretEnvKeys,
   headers: publicHeaders,
   secretHeaderKeys,
   enabled: spec.enabled !== false,
   disabledTools: spec.disabledTools || [],
   autoApprove: !!spec.autoApprove,
   connectorId: spec.connectorId || '',
   presetId: spec.presetId || '',
   customConnector: !!spec.customConnector,
   connectorCategory: spec.connectorCategory || '',
   description: spec.description || '',
   pluginId: spec.pluginId || '',
   oauthClientId: spec.oauthClientId || '',
   createdAt: spec.createdAt || now,
   updatedAt: now,
  });
 }

 saveToDisk() {
  this.ignoreWatchUntil = Date.now() + 500;
  writeJsonAtomic(this.configFile, { version: 1, servers: this.servers });
 }

 watchConfig() {
  if (this.watcher) return;
  try {
   fs.mkdirSync(path.dirname(this.configFile), { recursive: true });
   const base = path.basename(this.configFile).toLowerCase();
   this.watcher = fs.watch(path.dirname(this.configFile), (eventType, filename) => {
    if (!filename || path.basename(String(filename)).toLowerCase() !== base) return;
    if (Date.now() < this.ignoreWatchUntil) return;
    clearTimeout(this.watchTimer);
    this.watchTimer = setTimeout(() => {
     this.loadFromDisk();
     this.emitChange();
    }, 180);
   });
   this.watcher.unref?.();
  } catch {}
 }

 emitChange() {
  this.onChange?.(this.snapshot());
 }

 serverView(s) {
  const rt = this.runtime.get(s.id) || this.blankRuntime(s.enabled ? 'idle' : 'disabled');
  const sec = this.secrets.getServer(s.id);
  return {
   id: s.id,
   name: s.name,
   transport: s.transport,
   command: s.command,
   args: s.args,
   cwd: s.cwd,
   url: s.url,
   env: s.env,
   secretEnv: s.secretEnvKeys.map(key => ({ key, hasValue: !!sec.env[key] })),
   headers: s.headers,
   secretHeaders: s.secretHeaderKeys.map(key => ({ key, hasValue: !!sec.headers[key] })),
   enabled: s.enabled,
   disabledTools: s.disabledTools,
   autoApprove: s.autoApprove,
   connectorId: s.connectorId || '',
   presetId: s.presetId || '',
   customConnector: !!s.customConnector,
   connectorCategory: s.connectorCategory || '',
   description: s.description || '',
   pluginId: s.pluginId || '',
   oauthClientId: s.oauthClientId || '',
   hasOAuthClientSecret: !!sec.oauthClientSecret,
   oauthConnected: !!sec.oauth?.accessToken,
   authRequired: s.enabled && rt.status === 'auth_required',
   status: s.enabled ? rt.status : 'disabled',
   error: s.enabled ? rt.error : '',
   stderr: rt.stderr || '',
   serverInfo: rt.serverInfo || null,
   tools: rt.tools || [],
   resources: rt.resources || [],
   prompts: rt.prompts || [],
   connectedAt: rt.connectedAt || 0,
  };
 }

 snapshot() {
  this.ensureLoaded();
  return {
   file: this.configFile,
   servers: this.servers.map(s => this.serverView(s)),
  };
 }

 findServer(idOrName) {
  this.ensureLoaded();
  const q = String(idOrName || '').trim();
  if (!q) return null;
  return this.servers.find(s => s.id === q)
   || this.servers.find(s => s.name.toLowerCase() === q.toLowerCase())
   || null;
 }

 async connectAllEnabled() {
  this.ensureLoaded();
  const tasks = this.servers.filter(s => s.enabled).map(s => this.connect(s.id).catch(() => {}));
  await Promise.allSettled(tasks);
 }

 async resolveClientSecrets(server, { forceRefresh = false } = {}) {
  const sec = this.secrets.getServer(server.id);
  const hasExplicitAuth = Object.keys(server.headers || {}).some(k => k.toLowerCase() === 'authorization')
   || Object.keys(sec.headers || {}).some(k => k.toLowerCase() === 'authorization');
  if (server.transport === 'stdio' || hasExplicitAuth || !sec.oauth?.accessToken) {
   return sec;
  }
  let oauth = sec.oauth;
  const expiring = oauth.expiresAt && (oauth.expiresAt - 60000 < Date.now());
  if ((forceRefresh || expiring) && oauth.refreshToken) {
   try {
    oauth = await McpOAuth.refreshAccessToken(oauth);
    this.secrets.setOAuth(server.id, oauth);
   } catch (error) {
    if (error.status === 400 || error.status === 401) {
     this.secrets.setOAuth(server.id, null);
     return { ...sec, oauth: null };
    }
   }
  }
  return {
   ...sec,
   oauth,
   headers: { ...sec.headers, Authorization: `${oauth.tokenType || 'Bearer'} ${oauth.accessToken}` },
  };
 }

 async connect(id, { retriedRefresh = false } = {}) {
  this.ensureLoaded();
  const server = this.findServer(id);
  if (!server) return { ok: false, error: 'Server not found' };
  if (!server.enabled) return { ok: false, error: 'Server is disabled' };

  this.disconnect(server.id, { silent: true });
  const rt = { ...this.blankRuntime('connecting') };
  this.runtime.set(server.id, rt);
  this.emitChange();

  const secrets = await this.resolveClientSecrets(server, { forceRefresh: retriedRefresh });
  const client = new McpClient(server, secrets, {
   onNotify: method => {
    if (method === 'notifications/tools/list_changed' || method === 'notifications/resources/list_changed' || method === 'notifications/prompts/list_changed') {
     this.refreshCapabilities(server.id).catch(() => {});
    }
   },
   onClose: reason => {
    if (this.clients.get(server.id) !== client) return;
    this.clients.delete(server.id);
    const cur = this.runtime.get(server.id) || this.blankRuntime('idle');
    if (server.enabled && cur.status !== 'auth_required' && cur.status !== 'authorizing') {
     this.runtime.set(server.id, {
      ...cur,
      status: reason ? 'error' : 'idle',
      error: reason || '',
      stderr: client.stderr || cur.stderr,
     });
     this.emitChange();
    }
   },
  });

  this.clients.set(server.id, client);
  try {
   await client.connect();
   if (this.clients.get(server.id) !== client) return { ok: false, error: 'Replaced' };
   const { tools, resources, prompts } = await client.discover();
   if (this.clients.get(server.id) !== client) return { ok: false, error: 'Replaced' };
   this.runtime.set(server.id, {
    status: 'connected',
    error: '',
    stderr: client.stderr || '',
    serverInfo: client.serverInfo,
    tools,
    resources,
    prompts,
    connectedAt: Date.now(),
    authHint: null,
   });
   this.emitChange();
   return { ok: true, server: this.serverView(server) };
  } catch (error) {
   const stderr = client.stderr || '';
   client.close();
   if (this.clients.get(server.id) === client) {
    this.clients.delete(server.id);
    if (error.code === 'AUTH_REQUIRED' && server.transport !== 'stdio') {
     // If we have a refresh token and haven't retried yet, silently renew and reconnect!
     if (!retriedRefresh && secrets.oauth?.refreshToken) {
      return this.connect(server.id, { retriedRefresh: true });
     }
     if (secrets.oauth) this.secrets.setOAuth(server.id, null);
     this.runtime.set(server.id, {
      ...this.blankRuntime('auth_required'),
      authHint: { resourceMetadataUrl: error.resourceMetadataUrl || '', scope: error.scope || '' },
     });
     this.emitChange();
     return { ok: false, authRequired: true, error: error.message || 'Sign-in required', server: this.serverView(server) };
    }
    this.runtime.set(server.id, {
     ...this.blankRuntime('error'),
     error: error.message || 'Failed to connect',
     stderr,
    });
    this.emitChange();
   }
   return { ok: false, error: error.message || 'Failed to connect', stderr, server: this.serverView(server) };
  }
 }

 async authorize(id) {
  this.ensureLoaded();
  const server = this.findServer(id);
  if (!server) return { ok: false, error: 'Server not found' };
  if (server.transport === 'stdio' || !server.url) {
   return { ok: false, error: 'Browser OAuth is only used for remote HTTP/SSE MCP servers.' };
  }
  const prevRt = this.runtime.get(server.id) || this.blankRuntime('auth_required');
  const authHint = prevRt.authHint || {};

  this.disconnect(server.id, { silent: true });
  this.runtime.set(server.id, { ...this.blankRuntime('authorizing'), authHint });
  this.emitChange();

  try {
   const sec = this.secrets.getServer(server.id);
   const tokens = await McpOAuth.authorizeServer({
    serverId: server.id,
    serverName: server.name,
    serverUrl: server.url,
    authHint,
    staticClientId: server.oauthClientId || '',
    staticClientSecret: sec.oauthClientSecret || '',
    openBrowser: this.openBrowser,
    onShowApp: this.onShowApp,
   });
   this.secrets.setOAuth(server.id, tokens);
   const conn = await this.connect(server.id);
   return {
    ok: conn.ok,
    connected: conn.ok,
    authRequired: !!conn.authRequired,
    connectError: conn.ok ? '' : (conn.error || ''),
    error: conn.ok ? '' : (conn.error || ''),
    server: this.serverView(server),
   };
  } catch (error) {
   const cancelled = error.code === 'CANCELLED';
   this.runtime.set(server.id, {
    ...this.blankRuntime(cancelled ? 'auth_required' : 'error'),
    error: cancelled ? '' : (error.message || 'Sign-in failed'),
    authHint,
   });
   this.emitChange();
   return { ok: false, cancelled, error: error.message || 'Sign-in failed', server: this.serverView(server) };
  }
 }

 cancelAuth(id) {
  const server = this.findServer(id);
  McpOAuth.cancelAuth(server ? server.id : id);
 }

 logout(id) {
  this.ensureLoaded();
  const server = this.findServer(id);
  if (!server) return { ok: false, error: 'Server not found' };
  McpOAuth.cancelAuth(server.id);
  this.secrets.setOAuth(server.id, null);
  this.disconnect(server.id, { silent: true });
  this.runtime.set(server.id, this.blankRuntime(server.enabled ? 'auth_required' : 'disabled'));
  this.emitChange();
  return { ok: true, server: this.serverView(server) };
 }

 async refreshCapabilities(id) {
  const server = this.findServer(id);
  const client = server && this.clients.get(server.id);
  if (!server || !client?.connected) return this.connect(id);
  try {
   const { tools, resources, prompts } = await client.discover();
   const cur = this.runtime.get(server.id) || this.blankRuntime('connected');
   this.runtime.set(server.id, { ...cur, status: 'connected', error: '', tools, resources, prompts });
   this.emitChange();
   return { ok: true, server: this.serverView(server) };
  } catch (error) {
   return this.connect(id);
  }
 }

 disconnect(id, { silent = false } = {}) {
  const server = this.findServer(id);
  const key = server ? server.id : id;
  const client = this.clients.get(key);
  if (client) {
   this.clients.delete(key);
   client.close();
  }
  if (server) {
   const cur = this.runtime.get(server.id) || this.blankRuntime();
   this.runtime.set(server.id, {
    ...cur,
    status: server.enabled ? 'idle' : 'disabled',
    error: '',
    tools: server.enabled ? cur.tools : [],
    resources: server.enabled ? cur.resources : [],
    prompts: server.enabled ? cur.prompts : [],
   });
   if (!silent) this.emitChange();
  }
 }

 async addServer(spec, { connectNow = true } = {}) {
  this.ensureLoaded();
  const norm = normalizeServerSpec(spec?.name, spec);
  if (!norm) return { ok: false, error: 'Invalid MCP server configuration (command or URL is required)' };

  // Update in place if matching connectorId, presetId, same plugin+name, or replaceExisting by name
  const existing = (spec?.connectorId && this.servers.find(s => s.connectorId === spec.connectorId))
   || (spec?.presetId && this.servers.find(s => s.presetId === spec.presetId))
   || (spec?.pluginId && this.servers.find(s => s.pluginId === spec.pluginId && s.name.toLowerCase() === norm.name.toLowerCase()))
   || (spec?.replaceExisting ? this.servers.find(s => s.name.toLowerCase() === norm.name.toLowerCase()) : null);
  const id = existing ? existing.id : this.newId(norm.name);
  const stored = this.splitAndStoreSecrets(id, {
   ...norm,
   connectorId: spec?.connectorId || existing?.connectorId || '',
   presetId: spec?.presetId || existing?.presetId || '',
   customConnector: spec?.customConnector !== undefined ? !!spec.customConnector : !!existing?.customConnector,
   connectorCategory: spec?.connectorCategory !== undefined ? String(spec.connectorCategory || '').trim() : (existing?.connectorCategory || ''),
   description: spec?.description !== undefined ? String(spec.description || '') : (existing?.description || ''),
   pluginId: spec?.pluginId || existing?.pluginId || '',
   oauthClientId: spec?.oauthClientId !== undefined ? String(spec.oauthClientId || '') : (existing?.oauthClientId || ''),
   oauthClientSecret: spec?.oauthClientSecret !== undefined ? String(spec.oauthClientSecret || '') : undefined,
   disabledTools: existing?.disabledTools || [],
   createdAt: existing?.createdAt,
   keepExistingSecrets: !!existing,
  });

  if (existing) {
   const idx = this.servers.findIndex(s => s.id === existing.id);
   this.servers[idx] = stored;
  } else {
   this.servers.push(stored);
  }
  this.runtime.set(stored.id, this.blankRuntime(stored.enabled ? 'idle' : 'disabled'));
  this.saveToDisk();
  this.emitChange();

  if (connectNow && stored.enabled) {
   const res = await this.connect(stored.id);
   return { ok: true, connected: res.ok, authRequired: !!res.authRequired, connectError: res.ok ? '' : res.error, server: this.serverView(stored), updated: !!existing };
  }
  return { ok: true, connected: false, server: this.serverView(stored), updated: !!existing };
 }

 async updateServer(id, changes, { reconnect = true } = {}) {
  this.ensureLoaded();
  const idx = this.servers.findIndex(s => s.id === id);
  if (idx < 0) return { ok: false, error: 'Server not found' };
  const prev = this.servers[idx];
  const merged = {
   ...prev,
   ...changes,
   env: changes.env !== undefined ? changes.env : prev.env,
   headers: changes.headers !== undefined ? changes.headers : prev.headers,
   secretEnvKeys: changes.secretEnvKeys !== undefined ? changes.secretEnvKeys : prev.secretEnvKeys,
   secretHeaderKeys: changes.secretHeaderKeys !== undefined ? changes.secretHeaderKeys : prev.secretHeaderKeys,
   keepExistingSecrets: changes.keepExistingSecrets !== false,
  };
  const stored = this.splitAndStoreSecrets(prev.id, merged);
  this.servers[idx] = stored;
  this.saveToDisk();
  this.emitChange();

  if (!stored.enabled) {
   this.disconnect(stored.id);
   return { ok: true, server: this.serverView(stored) };
  }
  if (reconnect) {
   const res = await this.connect(stored.id);
   return { ok: true, connected: res.ok, authRequired: !!res.authRequired, connectError: res.ok ? '' : res.error, server: this.serverView(stored) };
  }
  return { ok: true, server: this.serverView(stored) };
 }

 removeServer(id) {
  this.ensureLoaded();
  const server = this.findServer(id);
  if (!server) return { ok: false, error: 'Server not found' };
  McpOAuth.cancelAuth(server.id);
  this.disconnect(server.id, { silent: true });
  this.runtime.delete(server.id);
  this.secrets.deleteServer(server.id);
  this.servers = this.servers.filter(s => s.id !== server.id);
  this.saveToDisk();
  this.emitChange();
  return { ok: true, removed: server.name };
 }

 // Atomically enable/disable all MCP servers owned by a plugin.
 async setPluginServersEnabled(pluginId, enabled) {
  this.ensureLoaded();
  const owned = this.servers.filter(s => s.pluginId === pluginId);
  if (!owned.length) return [];
  const results = [];
  for (const s of owned) {
   results.push(await this.toggleServer(s.id, enabled));
  }
  return results;
 }

 // Remove every MCP server bundled with a plugin when the plugin is uninstalled.
 removePluginServers(pluginId) {
  this.ensureLoaded();
  const owned = this.servers.filter(s => s.pluginId === pluginId);
  for (const s of owned) this.removeServer(s.id);
  return owned.length;
 }

 async toggleServer(id, enabled) {
  this.ensureLoaded();
  const server = this.findServer(id);
  if (!server) return { ok: false, error: 'Server not found' };
  server.enabled = !!enabled;
  server.updatedAt = Date.now();
  this.saveToDisk();
  if (!server.enabled) {
   this.disconnect(server.id);
   return { ok: true, server: this.serverView(server) };
  }
  const res = await this.connect(server.id);
  return { ok: true, connected: res.ok, authRequired: !!res.authRequired, connectError: res.ok ? '' : res.error, server: this.serverView(server) };
 }

 toggleTool(id, toolName, enabled) {
  this.ensureLoaded();
  const server = this.findServer(id);
  if (!server) return { ok: false, error: 'Server not found' };
  const set = new Set(server.disabledTools || []);
  if (enabled) set.delete(toolName);
  else set.add(toolName);
  server.disabledTools = [...set];
  server.updatedAt = Date.now();
  this.saveToDisk();
  this.emitChange();
  return { ok: true, server: this.serverView(server) };
 }

 async ensureConnectedClient(id) {
  const server = this.findServer(id);
  if (!server) throw new Error(`MCP server "${id}" not found`);
  if (!server.enabled) throw new Error(`MCP server "${server.name}" is disabled`);
  let client = this.clients.get(server.id);
  if (!client?.connected) {
   const res = await this.connect(server.id);
   if (!res.ok) throw new Error(`Could not connect to MCP server "${server.name}": ${res.error}`);
   client = this.clients.get(server.id);
  }
  return { server, client };
 }

 async runWithAuthRetry(serverId, fn) {
  const { server, client } = await this.ensureConnectedClient(serverId);
  try {
   return await fn(server, client);
  } catch (error) {
   if (error.code === 'AUTH_REQUIRED') {
    const retryConn = await this.connect(server.id, { retriedRefresh: true });
    if (retryConn.ok) {
     const freshClient = this.clients.get(server.id);
     if (freshClient) return await fn(server, freshClient);
    }
    throw new Error(`Sign-in expired for MCP server "${server.name}". Use mcp_manage (action: "login") or sign in via Settings → MCP Extensions.`);
   }
   throw error;
  }
 }

 async callTool(callId, serverId, toolName, args = {}) {
  const controller = new AbortController();
  if (callId) this.calls.set(callId, controller);
  try {
   return await this.runWithAuthRetry(serverId, async (server, client) => {
    if (server.disabledTools.includes(toolName)) {
     return { text: `Error: tool "${toolName}" is disabled on MCP server "${server.name}".` };
    }
    const raw = await client.callTool(toolName, args, { signal: controller.signal });
    return formatToolResult(raw, server.name, toolName);
   });
  } catch (error) {
   return { text: `Error: ${error.message || 'MCP tool call failed'}` };
  } finally {
   if (callId) this.calls.delete(callId);
  }
 }

 async readResource(callId, serverId, uri) {
  const controller = new AbortController();
  if (callId) this.calls.set(callId, controller);
  try {
   return await this.runWithAuthRetry(serverId, async (_server, client) => {
    const raw = await client.readResource(uri, { signal: controller.signal });
    return formatResourceResult(raw);
   });
  } catch (error) {
   return { text: `Error: ${error.message || 'MCP resource read failed'}` };
  } finally {
   if (callId) this.calls.delete(callId);
  }
 }

 async getPrompt(callId, serverId, name, args = {}) {
  const controller = new AbortController();
  if (callId) this.calls.set(callId, controller);
  try {
   return await this.runWithAuthRetry(serverId, async (_server, client) => {
    const raw = await client.getPrompt(name, args, { signal: controller.signal });
    return formatPromptResult(raw);
   });
  } catch (error) {
   return { text: `Error: ${error.message || 'MCP prompt read failed'}` };
  } finally {
   if (callId) this.calls.delete(callId);
  }
 }

 cancelCall(callId) {
  const ctrl = this.calls.get(callId);
  if (ctrl) {
   this.calls.delete(callId);
   ctrl.abort();
  }
 }

 stopAll() {
  clearTimeout(this.watchTimer);
  try { this.watcher?.close(); } catch {}
  this.watcher = null;
  McpOAuth.cancelAll();
  for (const ctrl of this.calls.values()) { try { ctrl.abort(); } catch {} }
  this.calls.clear();
  for (const client of this.clients.values()) { try { client.close(); } catch {} }
  this.clients.clear();
 }
}

// ---- Electron Main-Process Integration

let manager = null;

function setup({ fromApp, changed } = {}) {
 const { app, ipcMain, safeStorage, shell } = require('electron');
 const secretsFile = path.join(app.getPath('userData'), 'store', 'auth', 'mcp-secrets.bin');
 manager = new McpManager({
  configFile: defaultConfigFile(),
  secretsFile,
  safeStorage,
  onChange: snap => changed?.(snap),
  openBrowser: url => shell.openExternal(url),
  onShowApp: () => app.emit('openghost:show'),
 });

 ipcMain.handle('mcp:list', event => fromApp(event) ? manager.snapshot() : { file: '', servers: [] });
 ipcMain.handle('mcp:parse', (event, raw) => fromApp(event) ? parseInput(raw) : { servers: [], error: 'Not allowed' });
 ipcMain.handle('mcp:discover', event => fromApp(event) ? discoverExternal() : []);
 ipcMain.handle('mcp:add', (event, spec, opts) => fromApp(event) ? manager.addServer(spec, opts) : { ok: false, error: 'Not allowed' });
 ipcMain.handle('mcp:update', (event, id, changes, opts) => fromApp(event) ? manager.updateServer(id, changes, opts) : { ok: false, error: 'Not allowed' });
 ipcMain.handle('mcp:remove', (event, id) => fromApp(event) ? manager.removeServer(id) : { ok: false, error: 'Not allowed' });
 ipcMain.handle('mcp:toggle', (event, id, enabled) => fromApp(event) ? manager.toggleServer(id, enabled) : { ok: false, error: 'Not allowed' });
 ipcMain.handle('mcp:toggle-tool', (event, id, toolName, enabled) => fromApp(event) ? manager.toggleTool(id, toolName, enabled) : { ok: false, error: 'Not allowed' });
 ipcMain.handle('mcp:connect', (event, id) => fromApp(event) ? manager.connect(id) : { ok: false, error: 'Not allowed' });
 ipcMain.handle('mcp:disconnect', (event, id) => { if (fromApp(event)) manager.disconnect(id); return { ok: true }; });
 ipcMain.handle('mcp:refresh', (event, id) => fromApp(event) ? manager.refreshCapabilities(id) : { ok: false, error: 'Not allowed' });
 ipcMain.handle('mcp:auth-login', (event, id) => fromApp(event) ? manager.authorize(id) : { ok: false, error: 'Not allowed' });
 ipcMain.handle('mcp:auth-cancel', (event, id) => { if (fromApp(event)) manager.cancelAuth(id); return { ok: true }; });
 ipcMain.handle('mcp:auth-logout', (event, id) => fromApp(event) ? manager.logout(id) : { ok: false, error: 'Not allowed' });
 ipcMain.handle('mcp:call', (event, callId, serverId, toolName, args) => fromApp(event) ? manager.callTool(callId, serverId, toolName, args) : { text: 'Error: Not allowed' });
 ipcMain.handle('mcp:cancel', (event, callId) => { if (fromApp(event)) manager.cancelCall(callId); });
 ipcMain.handle('mcp:read-resource', (event, callId, serverId, uri) => fromApp(event) ? manager.readResource(callId, serverId, uri) : { text: 'Error: Not allowed' });
 ipcMain.handle('mcp:get-prompt', (event, callId, serverId, name, args) => fromApp(event) ? manager.getPrompt(callId, serverId, name, args) : { text: 'Error: Not allowed' });
 ipcMain.handle('mcp:open-config', event => {
  if (!fromApp(event)) return false;
  manager.ensureLoaded();
  if (!fs.existsSync(manager.configFile)) manager.saveToDisk();
  shell.showItemInFolder(manager.configFile);
  return true;
 });
}

function load() {
 if (!manager) return;
 manager.loadFromDisk();
 manager.watchConfig();
 // Connect enabled MCP servers in the background so startup never blocks
 manager.connectAllEnabled().catch(() => {});
}

function stopAll() {
 manager?.stopAll();
}

function getManager() {
 return manager;
}

module.exports = {
 setup,
 load,
 stopAll,
 getManager,
 // Pure exports for tests
 parseInput,
 discoverExternal,
 normalizeServerSpec,
 isSecretKey,
 looksPlaceholder,
 formatToolResult,
 formatResourceResult,
 formatPromptResult,
 McpClient,
 McpManager,
 McpOAuth,
 SecretStore,
 StdioTransport,
 HttpTransport,
};
