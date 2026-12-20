'use strict';

// GitHub Copilot via the user's installed official GitHub Copilot CLI (`copilot --headless --no-auto-update --stdio`),
// speaking its documented JSON-RPC 2.0 stdio protocol directly with zero native binary bloat and zero client spoofing.
// Supports both the logged-in Copilot CLI account (`copilot login` / `gh auth`) and an optional Fine-Grained GitHub PAT
// with the `Copilot Requests` account permission.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const NO_VISION = '[A picture was here, but the selected model can\'t see pictures]';
const LEVELS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
const FINISH = new Set(['stop', 'tool_calls', 'length', 'content_filter']);
const RPC_TIMEOUT = 30000;
const SHUTDOWN_WAIT = 1500;

const error = (message, status = 0, code = '') => Object.assign(new Error(message), { status, code });

function executable(file, platform) {
 if (!file) return false;
 try {
  const stat = fs.statSync(file);
  if (!stat.isFile()) return false;
  if (platform !== 'win32') fs.accessSync(file, fs.constants.X_OK);
  return true;
 } catch {
  return false;
 }
}

// Finds the official `copilot` CLI binary across PATH and standard OS install directories.
function findCli({ customPath = '', env = process.env, platform = process.platform, home = os.homedir(), exists = executable } = {}) {
 const p = platform === 'win32' ? path.win32 : path.posix;
 const candidates = [];
 const push = file => { if (file && !candidates.includes(file)) candidates.push(file); };
 if (customPath) push(customPath.trim());
 if (env.COPILOT_CLI_PATH) push(env.COPILOT_CLI_PATH.trim());
 const names = platform === 'win32' ? ['copilot.exe', 'copilot.cmd', 'copilot.bat', 'copilot'] : ['copilot'];
 const pathEnv = env.PATH || env.Path || '';
 for (const dir of pathEnv.split(platform === 'win32' ? ';' : ':').filter(Boolean)) {
  for (const name of names) push(p.join(dir, name));
 }
 if (platform === 'win32') {
  const localApp = env.LOCALAPPDATA || p.join(home, 'AppData', 'Local');
  const appData = env.APPDATA || p.join(home, 'AppData', 'Roaming');
  const progFiles = env.ProgramFiles || env.PROGRAMFILES || 'C:\\Program Files';
  push(p.join(localApp, 'Microsoft', 'WinGet', 'Links', 'copilot.exe'));
  push(p.join(appData, 'npm', 'copilot.cmd'));
  push(p.join(home, '.local', 'bin', 'copilot.exe'));
  push(p.join(home, '.copilot', 'bin', 'copilot.exe'));
  push(p.join(progFiles, 'GitHub Copilot CLI', 'copilot.exe'));
 } else if (platform === 'darwin') {
  push('/opt/homebrew/bin/copilot');
  push('/usr/local/bin/copilot');
  push(p.join(home, '.local', 'bin', 'copilot'));
  push(p.join(home, '.npm-global', 'bin', 'copilot'));
 } else {
  push('/usr/local/bin/copilot');
  push('/usr/bin/copilot');
  push(p.join(home, '.local', 'bin', 'copilot'));
  push(p.join(home, '.npm-global', 'bin', 'copilot'));
 }
 return candidates.find(file => exists(file, platform)) || '';
}

// Minimal, spec-compliant JSON-RPC 2.0 connection over Content-Length framed streams (LSP/stdio framing).
class JsonRpcConnection {
 constructor(readable, writable) {
  this.readable = readable;
  this.writable = writable;
  this.nextId = 1;
  this.pending = new Map();
  this.notifications = new Map();
  this.requests = new Map();
  this.buffer = Buffer.alloc(0);
  this.closed = false;
  this.onData = chunk => this.receive(chunk);
  this.onEnd = () => this.close(error('Copilot CLI disconnected', 0, 'network'));
  readable.on('data', this.onData);
  readable.on('end', this.onEnd);
  readable.on('close', this.onEnd);
  readable.on('error', err => this.close(err));
  writable.on('error', err => this.close(err));
 }

 onNotification(method, handler) {
  this.notifications.set(method, handler);
 }

 onRequest(method, handler) {
  this.requests.set(method, handler);
 }

 write(payload) {
  if (this.closed) throw error('Copilot CLI connection is closed', 0, 'network');
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const frame = Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii'), body]);
  this.writable.write(frame);
 }

 sendRequest(method, params, timeoutMs = RPC_TIMEOUT) {
  if (this.closed) return Promise.reject(error('Copilot CLI connection is closed', 0, 'network'));
  const id = this.nextId++;
  return new Promise((resolve, reject) => {
   const timer = timeoutMs > 0 ? setTimeout(() => {
    this.pending.delete(id);
    reject(error(`Copilot CLI request timed out (${method})`, 0, 'network'));
   }, timeoutMs) : 0;
   this.pending.set(id, {
    resolve: value => { clearTimeout(timer); resolve(value); },
    reject: cause => { clearTimeout(timer); reject(cause); },
   });
   try {
    this.write({ jsonrpc: '2.0', id, method, params: params ?? {} });
   } catch (cause) {
    this.pending.delete(id);
    clearTimeout(timer);
    reject(cause);
   }
  });
 }

 receive(chunk) {
  this.buffer = Buffer.concat([this.buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
  for (;;) {
   const sep = this.buffer.indexOf('\r\n\r\n');
   if (sep < 0) return;
   const header = this.buffer.slice(0, sep).toString('ascii');
   const match = /content-length:\s*(\d+)/i.exec(header);
   if (!match) {
    this.buffer = this.buffer.slice(sep + 4);
    continue;
   }
   const length = Number(match[1]);
   const start = sep + 4;
   if (this.buffer.length < start + length) return;
   const raw = this.buffer.slice(start, start + length).toString('utf8');
   this.buffer = this.buffer.slice(start + length);
   let msg;
   try { msg = JSON.parse(raw); } catch { continue; }
   this.dispatch(msg);
  }
 }

 dispatch(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.id !== undefined && msg.method === undefined) {
   const waiter = this.pending.get(msg.id);
   if (!waiter) return;
   this.pending.delete(msg.id);
   if (msg.error) {
    const err = error(msg.error.message || 'Copilot CLI RPC error', Number(msg.error.data?.statusCode) || 0, String(msg.error.code ?? ''));
    err.rpcCode = msg.error.code;
    err.data = msg.error.data;
    waiter.reject(err);
   } else {
    waiter.resolve(msg.result);
   }
   return;
  }
  if (msg.method && msg.id === undefined) {
   const handler = this.notifications.get(msg.method);
   if (handler) {
    try { handler(msg.params); } catch {}
   }
   return;
  }
  if (msg.method && msg.id !== undefined) {
   const handler = this.requests.get(msg.method);
   if (!handler) {
    try { this.write({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } }); } catch {}
    return;
   }
   Promise.resolve().then(() => handler(msg.params)).then(
    result => { if (!this.closed) try { this.write({ jsonrpc: '2.0', id: msg.id, result: result ?? {} }); } catch {} },
    cause => { if (!this.closed) try { this.write({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: cause?.message || String(cause) } }); } catch {} },
   );
  }
 }

 close(reason) {
  if (this.closed) return;
  this.closed = true;
  this.readable.off('data', this.onData);
  this.readable.off('end', this.onEnd);
  this.readable.off('close', this.onEnd);
  const err = reason || error('Copilot CLI disconnected', 0, 'network');
  for (const waiter of this.pending.values()) waiter.reject(err);
  this.pending.clear();
 }
}

// Shared warm runtime process (keyed by cliPath + token digest), cleanly stopped on disconnect or app quit.
let runtime = null;

function tokenDigest(key) {
 return key ? crypto.createHash('sha256').update(key).digest('hex').slice(0, 16) : '';
}

function spawnCli(cliPath, args, env, spawner = spawn) {
 const isWinScript = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cliPath);
 if (isWinScript) {
  return spawner(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', cliPath, ...args], {
   env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
  });
 }
 return spawner(cliPath, args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
}

function createRuntime({ cliPath, key = '', version = '', spawner = spawn }) {
 const args = ['--headless', '--no-auto-update', '--stdio'];
 const env = { ...process.env };
 delete env.NODE_DEBUG;
 if (key) {
  args.push('--auth-token-env', 'COPILOT_SDK_AUTH_TOKEN', '--no-auto-login');
  env.COPILOT_SDK_AUTH_TOKEN = key;
 }
 const child = spawnCli(cliPath, args, env, spawner);
 const rpc = new JsonRpcConnection(child.stdout, child.stdin);
 const sessions = new Map();
 let stderr = '';
 child.stderr?.on('data', chunk => {
  stderr = (stderr + chunk.toString('utf8')).slice(-4000);
 });

 const entry = {
  signature: `${cliPath}\n${tokenDigest(key)}`,
  cliPath,
  child,
  rpc,
  sessions,
  ready: null,
  exited: false,
 };

 const failSessions = cause => {
  for (const session of [...sessions.values()]) session.onDisconnect?.(cause);
 };
 child.on('error', err => {
  entry.exited = true;
  const cause = error(`Failed to start GitHub Copilot CLI: ${err.message}`, 0, 'copilot_cli_error');
  rpc.close(cause);
  failSessions(cause);
  if (runtime === entry) runtime = null;
 });
 child.on('exit', (code, signal) => {
  entry.exited = true;
  const detail = stderr.trim();
  const cause = error(detail || `GitHub Copilot CLI exited (${signal || code})`, 0, 'network');
  rpc.close(cause);
  failSessions(cause);
  if (runtime === entry) runtime = null;
 });

 rpc.onNotification('session.event', note => {
  const session = note?.sessionId && sessions.get(note.sessionId);
  if (session) session.onEvent(note.event || note);
 });

 // Protocol v2 compatibility: server-to-client tool.call and permission.request RPCs.
 rpc.onRequest('tool.call', async params => {
  const session = params?.sessionId && sessions.get(params.sessionId);
  if (!session) throw error('Unknown Copilot session');
  return session.onV2ToolCall(params);
 });
 rpc.onRequest('permission.request', async params => {
  const session = params?.sessionId && sessions.get(params.sessionId);
  if (!session) return { result: { kind: 'denied-by-rules' } };
  return { result: session.onPermission(params.permissionRequest || params) };
 });

 entry.ready = (async () => {
  try {
   await rpc.sendRequest('connect', {
    clientInfo: { applicationName: 'OpenGhost', applicationVersion: version || '1.5.8' },
    supportedTaskKinds: ['agent', 'client', 'shell'],
   });
  } catch (cause) {
   if (cause?.rpcCode === -32601 || /unhandled method connect|method not found/i.test(cause?.message || '')) {
    await rpc.sendRequest('ping', { message: 'openghost' });
   } else {
    throw cause;
   }
  }
  return entry;
 })();

 entry.ready.catch(() => {
  if (runtime === entry) runtime = null;
 });
 return entry;
}

async function stop() {
 const current = runtime;
 runtime = null;
 if (!current) return;
 try { await Promise.race([current.rpc.sendRequest('shutdown', {}, 800), new Promise(r => setTimeout(r, 800))]); } catch {}
 current.rpc.close(error('Copilot CLI stopped', 0, 'aborted'));
 try { current.child.stdin?.end(); } catch {}
 if (!current.exited) {
  await new Promise(resolve => {
   const timer = setTimeout(() => {
    try { current.child.kill('SIGKILL'); } catch {}
    resolve();
   }, SHUTDOWN_WAIT);
   current.child.once('exit', () => { clearTimeout(timer); resolve(); });
   try { current.child.kill(); } catch {}
  });
 }
}

async function acquire({ key = '', address = '' }, context = {}) {
 if (context.runtime) return context.runtime;
 const finder = context.findCli || findCli;
 const cliPath = finder({ customPath: address });
 if (!cliPath) {
  throw error('GitHub Copilot CLI was not found.', 0, 'copilot_cli_missing');
 }
 const sig = `${cliPath}\n${tokenDigest(key)}`;
 if (runtime && !runtime.exited && !runtime.rpc.closed && runtime.signature === sig) {
  return runtime.ready;
 }
 if (runtime) await stop();
 runtime = createRuntime({ cliPath, key, version: context.version || '', spawner: context.spawn || spawn });
 return runtime.ready;
}

// ---- Model mapping

function groupOf(model) {
 const prov = String(model.provider?.id || model.provider?.name || '').toLowerCase();
 const id = String(model.id || '').toLowerCase();
 if (prov.includes('anthropic') || id.startsWith('claude')) return 'Anthropic';
 if (prov.includes('openai') || /^(gpt-|o[134]|codex)/.test(id)) return 'OpenAI';
 if (prov.includes('google') || id.startsWith('gemini')) return 'Google';
 if (prov.includes('xai') || id.startsWith('grok')) return 'xAI';
 if (prov.includes('deepseek') || id.startsWith('deepseek')) return 'DeepSeek';
 if (prov.includes('github') || id.startsWith('raptor')) return 'GitHub';
 return 'GitHub Copilot';
}

function effortsOf(model) {
 const supported = model.capabilities?.supports?.reasoningEffort === true;
 const raw = Array.isArray(model.supportedReasoningEfforts) ? model.supportedReasoningEfforts.filter(v => typeof v === 'string' && v) : [];
 if (!supported || !raw.length) return { efforts: ['none'], defaultEffort: 'none', thinking: 'none' };
 const efforts = [...LEVELS.filter(l => raw.includes(l)), ...raw.filter(l => !LEVELS.includes(l))];
 const wanted = model.defaultReasoningEffort;
 const defaultEffort = efforts.includes(wanted) ? wanted : efforts.includes('medium') ? 'medium' : efforts.includes('high') ? 'high' : efforts[efforts.length - 1];
 return { efforts, defaultEffort, thinking: 'levels' };
}

function describe(model) {
 const limits = model.capabilities?.limits || {};
 const supports = model.capabilities?.supports || {};
 return {
  id: `copilot:${model.id}`,
  provider: 'copilot',
  api: model.id,
  name: model.name || model.id,
  group: groupOf(model),
  context: Number(limits.max_prompt_tokens) || Number(limits.max_context_window_tokens) || 128000,
  output: Number(limits.max_output_tokens) || 0,
  vision: supports.vision === true,
  tools: true,
  ...effortsOf(model),
 };
}

function described(list) {
 return (Array.isArray(list) ? list : [])
  .filter(model => model?.id && model.policy?.state !== 'disabled')
  .map(describe);
}

async function status({ key = '', address = '' } = {}, context = {}) {
 const finder = context.findCli || findCli;
 const cliPath = context.runtime?.cliPath || finder({ customPath: address });
 if (!cliPath) {
  return { connected: false, installed: false, cliPath: '', login: '', authType: '', code: 'copilot_cli_missing' };
 }
 try {
  const rt = await acquire({ key, address }, context);
  const auth = await rt.rpc.sendRequest('auth.getStatus', {});
  if (auth?.isAuthenticated) {
   return {
    connected: true,
    installed: true,
    cliPath: rt.cliPath || cliPath,
    login: auth.login || '',
    authType: auth.authType || '',
    host: auth.host || '',
   };
  }
  return {
   connected: false,
   installed: true,
   cliPath: rt.cliPath || cliPath,
   login: '',
   authType: '',
   code: key ? 'invalid_token' : 'copilot_not_logged_in',
   message: auth?.statusMessage || '',
  };
 } catch (cause) {
  return {
   connected: false,
   installed: cause?.code !== 'copilot_cli_missing',
   cliPath,
   login: '',
   authType: '',
   code: cause?.code || 'copilot_error',
   message: cause?.message || String(cause),
  };
 }
}

async function models({ key = '', address = '' } = {}, context = {}) {
 const rt = await acquire({ key, address }, context);
 const auth = await rt.rpc.sendRequest('auth.getStatus', {});
 if (!auth?.isAuthenticated) {
  throw error(
   auth?.statusMessage || (key ? 'GitHub token was not accepted by GitHub Copilot.' : 'GitHub Copilot CLI is not signed in.'),
   401,
   key ? 'invalid_token' : 'copilot_not_logged_in',
  );
 }
 const reply = await rt.rpc.sendRequest('models.list', {});
 const list = Array.isArray(reply) ? reply : reply?.models;
 if (!Array.isArray(list)) throw error('GitHub Copilot returned no list of models');
 rt.catalog = list;
 return described(list);
}

// ---- Message / history conversion for a session started from the whole history

function extractContent(content, vision, attachments, imgCounter) {
 if (typeof content === 'string') return content;
 const lines = [];
 for (const part of content || []) {
  if (part.type === 'image_url') {
   const match = /^data:([^;,]+);base64,(.*)$/s.exec(part.image_url?.url || '');
   if (vision && match && attachments) {
    const ext = (match[1].split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '');
    const displayName = `image-${++imgCounter.n}.${ext}`;
    attachments.push({ type: 'blob', data: match[2], mimeType: match[1], displayName });
    lines.push(`[Attached image: ${displayName}]`);
   } else {
    lines.push(NO_VISION);
   }
  } else if (part.text) {
   lines.push(part.text);
  }
 }
 return lines.join('\n');
}

function formatMessages(messages, vision = true) {
 const systemParts = [], turns = [], toolNames = new Map();
 for (const msg of messages || []) {
  if (msg.role === 'system') {
   const txt = extractContent(msg.content, false, null, { n: 0 });
   if (txt) systemParts.push(txt);
  } else {
   if (msg.role === 'assistant') {
    for (const call of msg.tool_calls || []) if (call.id && call.function?.name) toolNames.set(call.id, call.function.name);
   }
   turns.push(msg);
  }
 }
 const attachments = [], imgCounter = { n: 0 };
 // Fast path: single user message (new chat or side completion).
 if (turns.length === 1 && turns[0].role === 'user') {
  const prompt = extractContent(turns[0].content, vision, attachments, imgCounter) || '…';
  return { systemPrompt: systemParts.join('\n\n'), prompt, attachments };
 }
 // Multi-turn or post-tool continuation: separate trailing user/tool messages as the current prompt,
 // and carry earlier conversation turns cleanly in the system context.
 let splitAt = turns.length;
 if (turns.length && turns[turns.length - 1].role === 'tool') {
  while (splitAt > 0 && turns[splitAt - 1].role === 'tool') splitAt--;
 } else if (turns.length && turns[turns.length - 1].role === 'user') {
  // The user's message and the notes the app put after it are the prompt together: the last of them alone would be a note.
  while (splitAt > 0 && turns[splitAt - 1].role === 'user') splitAt--;
 }
 const earlier = turns.slice(0, splitAt);
 const current = turns.slice(splitAt);
 const historyLines = [];
 for (const msg of earlier) {
  if (msg.role === 'user') {
   historyLines.push(`User:\n${extractContent(msg.content, false, null, imgCounter)}`);
  } else if (msg.role === 'assistant') {
   const parts = [];
   if (msg.content) parts.push(msg.content);
   for (const call of msg.tool_calls || []) {
    parts.push(`[Tool Call id=${call.id} name=${call.function.name} args=${call.function.arguments || '{}'}]`);
   }
   if (parts.length) historyLines.push(`Assistant:\n${parts.join('\n')}`);
  } else if (msg.role === 'tool') {
   const name = toolNames.get(msg.tool_call_id) || 'tool';
   historyLines.push(`Tool Result (${name}, id=${msg.tool_call_id}):\n${msg.content || ''}`);
  }
 }
 if (historyLines.length) {
  systemParts.push(`<conversation_history>\n${historyLines.join('\n\n')}\n</conversation_history>\nContinue the conversation naturally from the history above.`);
 }
 let prompt = '';
 if (current.length && current[0].role === 'tool') {
  const blocks = current.map(msg => {
   const name = toolNames.get(msg.tool_call_id) || 'tool';
   return `[Tool Result (${name}, id=${msg.tool_call_id})]\n${msg.content || ''}`;
  });
  prompt = `${blocks.join('\n\n')}\n\nContinue based on the tool result(s) above.`;
 } else if (current.length) {
  prompt = current.map(msg => extractContent(msg.content, vision, attachments, imgCounter)).filter(Boolean).join('\n\n');
 }
 return { systemPrompt: systemParts.join('\n\n'), prompt: prompt || '…', attachments };
}

function serializeArgs(args) {
 if (typeof args === 'string') return args;
 try { return JSON.stringify(args ?? {}); } catch { return '{}'; }
}

function errorFromEvent(data) {
 const type = String(data?.errorType || '').toLowerCase();
 const code = String(data?.errorCode || type || '');
 const status = Number(data?.statusCode)
  || (type === 'authentication' || type === 'authorization' ? 401
   : type === 'quota' ? 402
   : type === 'rate_limit' ? 429 : 0);
 return error(data?.message || 'GitHub Copilot returned an error', status, code);
}

// ---- One Copilot session for the whole of a reply
//
// Copilot counts a premium request for every prompt sent to it; the tools it calls on its way to an answer are free
// (docs.github.com, "Requests in GitHub Copilot": "only the prompts you send count as premium requests"). So a message
// of the user opens one session and sends it one prompt, and the session stays open while the app runs the tools the
// model called: the agent's next step hands the real results to the calls that wait for them
// (`session.tools.handlePendingToolCall`) and goes on reading the same session, as the official SDK does with a tool's
// handler. A step that can't be matched to a waiting session (the chat was summarized, a message was edited, the app
// started again, the session waited too long) opens a new one from the whole history.
// A side job (a title, the facts kept, a prediction) is one prompt of its own: it opens a session that ends with its
// answer, and a call of a tool there ends it at once.
const WAIT_LIMIT = 15 * 60 * 1000;
const SETTLE = 200;

const digest = value => crypto.createHash('sha256').update(JSON.stringify(value ?? null)).digest('hex').slice(0, 24);
const toolsKey = tools => digest((tools || []).map(tool => [tool.function?.name, tool.function?.description, tool.function?.parameters]));
const systemKey = messages => digest((messages || []).filter(message => message.role === 'system').map(message => message.content));
const turnsOf = rt => rt.turns || (rt.turns = new Map());

// A tool's output as Copilot takes it back. Messages the app adds after the results (its notes on the state of things)
// go along with the last one: the session takes no other words until its prompt is answered.
function toolResult(message, extra, vision) {
 const binary = [];
 const take = content => {
  if (typeof content === 'string') return content;
  const lines = [];
  for (const part of content || []) {
   if (part.type === 'image_url') {
    const match = /^data:([^;,]+);base64,(.*)$/s.exec(part.image_url?.url || '');
    if (vision && match) {
     binary.push({ type: 'image', data: match[2], mimeType: match[1] });
     lines.push('[Image attached]');
    } else {
     lines.push(NO_VISION);
    }
   } else if (part.text) {
    lines.push(part.text);
   }
  }
  return lines.join('\n');
 };
 const text = [take(message.content), ...extra.map(more => take(more.content))].filter(Boolean).join('\n\n');
 return { textResultForLlm: text || '(no output)', resultType: 'success', ...(binary.length ? { binaryResultsForLlm: binary } : {}) };
}

// The results of the calls a session waits for, when the request goes on from exactly the step it handed back:
// the model's message with those calls stands where that request ended, the system part is the same, and every call
// has its result.
function follow(live, request) {
 const messages = request.messages || [];
 if (live.model !== request.model || live.tools !== toolsKey(request.tools) || !live.waiting.size) return null;
 const said = messages[live.at];
 if (said?.role !== 'assistant' || systemKey(messages.slice(0, live.at)) !== live.system) return null;
 const ids = (said.tool_calls || []).map(call => call.id);
 if (ids.length !== live.waiting.size || !ids.every(id => live.waiting.has(id))) return null;
 const results = new Map(), extra = [];
 for (const message of messages.slice(live.at + 1)) {
  if (message.role === 'tool' && live.waiting.has(message.tool_call_id) && !results.has(message.tool_call_id)) results.set(message.tool_call_id, message);
  else if (message.role === 'user' || message.role === 'system') extra.push(message);
  else return null;
 }
 return results.size === live.waiting.size ? { results, extra } : null;
}

// Takes a session down in the CLI, in the background.
function drop(rt, sessionId, abort = true) {
 if (rt.rpc.closed) return;
 (async () => {
  if (abort) await rt.rpc.sendRequest('session.abort', { sessionId }, 3000).catch(() => {});
  await rt.rpc.sendRequest('session.detach', { sessionId }, 3000).catch(() => {});
  await rt.rpc.sendRequest('session.delete', { sessionId }, 3000).catch(() => {});
 })();
}

function close(live, { abort = true } = {}) {
 if (live.closed) return;
 live.closed = true;
 clearTimeout(live.timer);
 clearTimeout(live.settle);
 const { rt, sessionId } = live;
 if (live.key && turnsOf(rt).get(live.key) === live) turnsOf(rt).delete(live.key);
 rt.sessions.delete(sessionId);
 // A call answered by a request of the CLI's own (protocol v2) is freed, not left waiting.
 for (const call of live.waiting.values()) call.release?.();
 live.waiting.clear();
 if (live.created) drop(rt, sessionId, abort);
}

// Reads the session until the model has called its tools and waits for them, or has answered, or fails.
function readStep(live, { signal, onEvent = () => {} }) {
 const result = { content: '', reasoning: '', toolCalls: [], finishReason: null, usage: null };
 const expected = new Set();
 let gotContentDelta = false, gotReasoningDelta = false, settled = false;
 let resolveStep, rejectStep;
 const done = new Promise((resolve, reject) => { resolveStep = resolve; rejectStep = reject; });
 done.catch(() => {});
 const step = {
  finish(err, how = '') {
   if (settled) return;
   settled = true;
   clearTimeout(live.settle);
   signal?.removeEventListener('abort', onAbort);
   live.step = null;
   if (err) {
    close(live);
    rejectStep(err);
    return;
   }
   if (how === 'idle') close(live, { abort: false });
   else if (live.keep) {
    live.timer = setTimeout(() => close(live), WAIT_LIMIT);
    live.timer.unref?.();
   }
   resolveStep(how);
  },
  call(id, name, args) {
   if (!name || result.toolCalls.some(call => call.id === id)) return;
   onEvent({ type: 'activity', calling: true });
   result.toolCalls.push({ id, type: 'function', function: { name, arguments: serializeArgs(args) } });
  },
  // The step is handed back when every call the model's message named waits for its result, after a moment of quiet
  // for the rest of its events (the usage of the request).
  check() {
   if (!live.keep || !live.waiting.size || ![...expected].every(id => live.waiting.has(id))) return;
   clearTimeout(live.settle);
   live.settle = setTimeout(() => step.finish(null, 'tools'), SETTLE);
  },
  event(event) {
   if (event.agentId) return;
   const data = event.data || {};
   switch (event.type) {
    case 'assistant.message_delta':
     if (typeof data.deltaContent === 'string' && data.deltaContent) {
      gotContentDelta = true;
      result.content += data.deltaContent;
      onEvent({ type: 'content', delta: data.deltaContent });
     }
     break;
    case 'assistant.reasoning_delta':
     if (typeof data.deltaContent === 'string' && data.deltaContent) {
      gotReasoningDelta = true;
      result.reasoning += data.deltaContent;
      onEvent({ type: 'reasoning', delta: data.deltaContent });
     }
     break;
    case 'assistant.tool_call_delta':
     onEvent({ type: 'activity', calling: true });
     break;
    case 'assistant.message':
     if (!gotContentDelta && typeof data.content === 'string' && data.content) {
      result.content += data.content;
      onEvent({ type: 'content', delta: data.content });
     }
     if (!gotReasoningDelta && typeof data.reasoningText === 'string' && data.reasoningText) {
      result.reasoning += data.reasoningText;
      onEvent({ type: 'reasoning', delta: data.reasoningText });
     }
     for (const req of data.toolRequests || []) {
      const id = req.toolCallId || req.id;
      if (id && live.names.has(req.name)) expected.add(id);
      if (!live.keep) step.call(id || `call_${result.toolCalls.length + 1}`, req.name, req.arguments);
     }
     break;
    case 'tool.requested':
     step.call(data.toolCallId, data.toolName, data.arguments);
     break;
    case 'assistant.usage': {
     const promptTokens = Number(data.inputTokens) || 0;
     const completionTokens = Number(data.outputTokens) || 0;
     const cached = Number(data.cacheReadTokens) || 0;
     const written = Number(data.cacheWriteTokens) || 0;
     if (promptTokens || completionTokens) {
      const prev = result.usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, cached_tokens: 0, written_tokens: 0 };
      result.usage = {
       prompt_tokens: prev.prompt_tokens + promptTokens,
       completion_tokens: prev.completion_tokens + completionTokens,
       total_tokens: prev.total_tokens + promptTokens + completionTokens,
       cached_tokens: prev.cached_tokens + cached,
       written_tokens: prev.written_tokens + written,
      };
     }
     if (typeof data.finishReason === 'string' && data.finishReason) result.finishReason = data.finishReason;
     if (data.contentFilterTriggered) result.finishReason = 'content_filter';
     break;
    }
    case 'session.error':
     step.finish(errorFromEvent(data));
     return;
    case 'session.idle':
     if (data.aborted || signal?.aborted) step.finish(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
     else step.finish(null, 'idle');
     return;
   }
   step.check();
  },
 };
 const onAbort = () => step.finish(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
 live.step = step;
 if (signal?.aborted) onAbort();
 else signal?.addEventListener('abort', onAbort, { once: true });
 // Events that came while no step was reading (the end of the step before) are read now.
 for (const event of live.backlog.splice(0)) if (!settled) step.event(event);
 return {
  result,
  done: done.then(how => {
   if (how === 'tools') result.finishReason = 'tool_calls';
   if (result.finishReason === 'length') result.toolCalls = [];
   if (!FINISH.has(result.finishReason)) result.finishReason = result.toolCalls.length ? 'tool_calls' : 'stop';
   return result;
  }),
  step,
 };
}

// A session's own handlers: events go to the step that reads, or wait for the next one; calls of the app's tools are
// kept until the app has run them (or ended at once, in a side job's session).
function sessionHandlers(live) {
 const rt = live.rt;
 const deliver = event => {
  if (live.step) live.step.event(event);
  else live.backlog.push(event);
 };
 const wait = (id, name, args, call) => {
  if (!id || !name) return;
  live.waiting.set(id, { name, args, ...call });
  deliver({ type: 'tool.requested', data: { toolCallId: id, toolName: name, arguments: args } });
 };
 const handlers = {
  onDisconnect(cause) {
   const err = cause || error('GitHub Copilot CLI disconnected', 0, 'network');
   if (live.step) live.step.finish(err);
   else close(live, { abort: false });
  },
  onPermission(perm) {
   const name = perm?.toolName || perm?.name || '';
   return live.names.has(name) ? { kind: 'approved' } : { kind: 'denied-by-rules' };
  },
  onV2ToolCall(params) {
   if (!live.keep) {
    deliver({ type: 'tool.requested', data: { toolCallId: params.toolCallId, toolName: params.toolName, arguments: params.arguments } });
    return { textResultForLlm: 'Tool call handed off to OpenGhost.', resultType: 'success' };
   }
   return new Promise(resolve => {
    wait(params.toolCallId, params.toolName, params.arguments, {
     answer: result => resolve(result),
     release: () => resolve({ textResultForLlm: 'Cancelled.', resultType: 'failure' }),
    });
   });
  },
  onEvent(event) {
   if (!event || typeof event !== 'object' || live.closed) return;
   const data = event.data || {};
   if (event.type === 'external_tool.requested' && !event.agentId) {
    if (data.hasHandler === false) return;
    if (!live.keep) {
     deliver({ type: 'tool.requested', data });
     if (data.requestId) {
      rt.rpc.sendRequest('session.tools.handlePendingToolCall', { sessionId: live.sessionId, requestId: data.requestId, result: 'Tool call handed off to OpenGhost.' }).catch(() => {});
     }
     return;
    }
    wait(data.toolCallId, data.toolName, data.arguments, {
     requestId: data.requestId,
     answer: result => rt.rpc.sendRequest('session.tools.handlePendingToolCall', { sessionId: live.sessionId, requestId: data.requestId, result }),
    });
    return;
   }
   // The CLI ended a call the app had not answered yet: the session went on without its result, and can't be followed.
   if (event.type === 'external_tool.completed') {
    if ([...live.waiting.values()].some(call => call.requestId && call.requestId === data.requestId)) {
     if (live.step) live.step.finish(error('GitHub Copilot ended a tool call before its result came', 0, 'network'));
     else close(live);
    }
    return;
   }
   if (event.type === 'permission.requested') {
    if (data.requestId && !data.resolvedByHook) {
     rt.rpc.sendRequest('session.permissions.handlePendingPermissionRequest', {
      sessionId: live.sessionId,
      requestId: data.requestId,
      result: handlers.onPermission(data.permissionRequest),
     }).catch(() => {});
    }
    return;
   }
   deliver(event);
  },
 };
 return handlers;
}

// A side job (a title, the facts kept, a prediction) is a prompt of its own, and Copilot counts every prompt at the
// rate of its model. One that the plan includes at no cost (a multiplier of 0 in Copilot's list of models) does those
// jobs for nothing; the chat's own model does them only where there is none, and a prediction, a nicety, is then not
// made at all.
const free = model => model?.billing && Number(model.billing.multiplier) === 0;
async function sideModel(rt, request) {
 if (!rt.catalog) {
  const reply = await rt.rpc.sendRequest('models.list', {}).catch(() => null);
  rt.catalog = Array.isArray(reply) ? reply : Array.isArray(reply?.models) ? reply.models : [];
 }
 const usable = rt.catalog.filter(model => model?.id && model.policy?.state !== 'disabled');
 if (free(usable.find(model => model.id === request.model))) return request.model;
 return usable.find(free)?.id || '';
}

async function stream(request, context = {}) {
 const { signal } = context;
 const rt = await acquire({ key: request.key, address: request.address }, context);
 if (request.once || request.aside) {
  const model = await sideModel(rt, request);
  if (!model && request.aside) return { content: '', reasoning: '', toolCalls: [], finishReason: 'stop', usage: null };
  // Another model's levels of effort are not the chat model's: it thinks as it likes.
  if (model && model !== request.model) request = { ...request, model, effort: 'none', thinking: 'none' };
 }
 const turns = turnsOf(rt);
 const key = request.once || request.aside ? '' : String(request.session || '');
 const vision = request.vision !== false;

 // The agent's next step: the session that waits for these results gets them and goes on.
 const waiting = key ? turns.get(key) : null;
 if (waiting) {
  const next = waiting.closed || waiting.step ? null : follow(waiting, request);
  if (next) {
   clearTimeout(waiting.timer);
   const reading = readStep(waiting, context);
   const calls = [...waiting.waiting.entries()];
   waiting.waiting.clear();
   try {
    for (let i = 0; i < calls.length && !waiting.closed; i++) {
     const [id, call] = calls[i];
     await call.answer(toolResult(next.results.get(id), i === calls.length - 1 ? next.extra : [], vision));
    }
   } catch (cause) {
    reading.step.finish(cause?.status !== undefined ? cause : error('GitHub Copilot did not take the tool results', 0, 'network'));
   }
   const result = await reading.done;
   waiting.at = request.messages.length;
   return result;
  }
  close(waiting);
 }

 const { systemPrompt, prompt, attachments } = formatMessages(request.messages, vision);
 const toolList = Array.isArray(request.tools) ? request.tools : [];
 const names = new Set(toolList.map(tool => tool.function.name));
 const live = {
  rt, key, sessionId: `og-${crypto.randomUUID()}`, model: request.model, tools: toolsKey(toolList), system: systemKey(request.messages),
  at: (request.messages || []).length, names, keep: !!key && names.size > 0,
  waiting: new Map(), backlog: [], step: null, timer: 0, settle: 0, created: false, closed: false,
 };
 if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
 rt.sessions.set(live.sessionId, sessionHandlers(live));
 if (key) turns.set(key, live);
 const reading = readStep(live, context);
 try {
  const createParams = {
   sessionId: live.sessionId,
   model: request.model,
   clientName: 'OpenGhost',
   streaming: true,
   includeSubAgentStreamingEvents: false,
   availableTools: [...names],
   tools: toolList.map(tool => ({
    name: tool.function.name,
    description: tool.function.description || '',
    parameters: tool.function.parameters,
    overridesBuiltInTool: true,
    skipPermission: true,
    hasHandler: true,
    defer: 'never',
    // A side job's session ends on a call: nothing will run it.
    ...(live.keep ? {} : { isTerminal: true }),
   })),
   ...(systemPrompt ? { systemMessage: { mode: 'replace', content: systemPrompt } } : {}),
   ...(request.effort && request.effort !== 'none' && request.thinking !== 'none' ? { reasoningEffort: request.effort } : {}),
   enableConfigDiscovery: false,
   enableSkills: false,
   enableFileHooks: false,
   enableHostGitOperations: false,
   enableSessionStore: false,
   infiniteSessions: { enabled: false },
  };
  await rt.rpc.sendRequest('session.create', createParams);
  // Stopped while the session was being made: it is taken down now that it exists.
  if (live.closed) drop(rt, live.sessionId);
  else {
   live.created = true;
   await rt.rpc.sendRequest('session.send', { sessionId: live.sessionId, prompt, ...(attachments.length ? { attachments } : {}) });
  }
 } catch (cause) {
  reading.step.finish(cause);
 }
 return reading.done;
}

module.exports = {
 findCli, JsonRpcConnection, status, models, stream, stop, described, describe, formatMessages,
};
