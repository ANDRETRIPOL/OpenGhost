'use strict';

const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const vm = require('node:vm');
const Copilot = require('../desktop/copilot');

const root = path.resolve(__dirname, '..');

function loadI18n() {
 const sandbox = {
  window: {},
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  navigator: { language: 'en-US' },
  document: { documentElement: { lang: 'en' } },
 };
 vm.createContext(sandbox);
 for (const file of ['i18n.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-it.js', 'i18n-fr.js', 'i18n-pt.js', 'i18n-zh.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), sandbox, { filename: file });
 }
 return sandbox.window.I18n;
}

function loadEconomy() {
 const sandbox = {
  window: { openghost: {} },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
 };
 vm.createContext(sandbox);
 vm.runInContext(fs.readFileSync(path.join(root, 'economy.js'), 'utf8'), sandbox, { filename: 'economy.js' });
 return sandbox.window.Economy;
}

// Simulates an official `copilot --headless --no-auto-update --stdio` child process speaking Content-Length JSON-RPC 2.0.
function makeFakeSpawner(onRequest) {
 const launched = [];
 const spawner = (cmd, args, opts) => {
  const child = new EventEmitter();
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  child.stdin = stdin;
  child.stdout = stdout;
  child.stderr = stderr;
  child.killed = false;
  child.kill = () => {
   if (child.killed) return;
   child.killed = true;
   setImmediate(() => { stdout.end(); child.emit('exit', 0, null); });
  };
  const send = obj => {
   const body = Buffer.from(JSON.stringify(obj), 'utf8');
   stdout.write(Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii'), body]));
  };
  const ctx = { cmd, args, opts, child, send, requests: [] };
  launched.push(ctx);
  let buf = Buffer.alloc(0);
  stdin.on('data', chunk => {
   buf = Buffer.concat([buf, chunk]);
   for (;;) {
    const sep = buf.indexOf('\r\n\r\n');
    if (sep < 0) return;
    const m = /content-length:\s*(\d+)/i.exec(buf.slice(0, sep).toString('ascii'));
    const len = Number(m[1]), start = sep + 4;
    if (buf.length < start + len) return;
    const msg = JSON.parse(buf.slice(start, start + len).toString('utf8'));
    buf = buf.slice(start + len);
    ctx.requests.push(msg);
    if (msg.method === 'shutdown') {
     send({ jsonrpc: '2.0', id: msg.id, result: {} });
     continue;
    }
    Promise.resolve().then(() => onRequest(msg, ctx)).then(
     res => { if (msg.id !== undefined && res !== undefined) send({ jsonrpc: '2.0', id: msg.id, ...res }); },
     err => { if (msg.id !== undefined) send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: err.message } }); },
    );
   }
  });
  return child;
 };
 spawner.launched = launched;
 return spawner;
}

const SAMPLE_MODELS = [
 {
  id: 'claude-sonnet-4.5', name: 'Claude Sonnet 4.5',
  provider: { id: 'anthropic' },
  capabilities: { supports: { vision: true, reasoningEffort: true }, limits: { max_prompt_tokens: 180000, max_context_window_tokens: 200000, max_output_tokens: 64000 } },
  supportedReasoningEfforts: ['low', 'medium', 'high'], defaultReasoningEffort: 'medium',
  policy: { state: 'enabled', terms: '' },
 },
 {
  id: 'gpt-5', name: 'GPT-5',
  capabilities: { supports: { vision: true, reasoningEffort: true }, limits: { max_context_window_tokens: 272000, max_output_tokens: 64000 } },
  supportedReasoningEfforts: ['high', 'low', 'medium'], defaultReasoningEffort: 'high',
 },
 {
  id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash',
  capabilities: { supports: { vision: false, reasoningEffort: false }, limits: { max_context_window_tokens: 1000000 } },
 },
 {
  id: 'disabled-model', name: 'Disabled',
  capabilities: { supports: { vision: false, reasoningEffort: false }, limits: { max_context_window_tokens: 128000 } },
  policy: { state: 'disabled', terms: '' },
 },
];

async function until(test, ms = 2000) {
 const end = Date.now() + ms;
 while (!test()) {
  if (Date.now() > end) throw new Error('timed out waiting');
  await new Promise(resolve => setTimeout(resolve, 5));
 }
}

async function main() {
 // 1. CLI discovery across platforms
 assert.equal(Copilot.findCli({ customPath: '/custom/copilot', exists: f => f === '/custom/copilot', platform: 'linux' }), '/custom/copilot');
 assert.equal(Copilot.findCli({ env: { COPILOT_CLI_PATH: 'C:\\bin\\copilot.exe' }, exists: f => f === 'C:\\bin\\copilot.exe', platform: 'win32' }), 'C:\\bin\\copilot.exe');
 assert.equal(Copilot.findCli({ env: { LOCALAPPDATA: 'C:\\Users\\A\\AppData\\Local', PATH: '' }, home: 'C:\\Users\\A', platform: 'win32', exists: f => f.endsWith('WinGet\\Links\\copilot.exe') }), 'C:\\Users\\A\\AppData\\Local\\Microsoft\\WinGet\\Links\\copilot.exe');
 assert.equal(Copilot.findCli({ env: { PATH: '' }, home: '/Users/a', platform: 'darwin', exists: f => f === '/opt/homebrew/bin/copilot' }), '/opt/homebrew/bin/copilot');
 assert.equal(Copilot.findCli({ env: { PATH: '' }, home: '/home/a', platform: 'linux', exists: f => f === '/home/a/.local/bin/copilot' }), '/home/a/.local/bin/copilot');
 assert.equal(Copilot.findCli({ env: { PATH: '' }, home: '/home/a', platform: 'linux', exists: () => false }), '');

 // 2. Missing CLI handling (non-throwing status, clear error code on models)
 const missing = await Copilot.status({}, { findCli: () => '' });
 assert.equal(missing.connected, false);
 assert.equal(missing.installed, false);
 assert.equal(missing.code, 'copilot_cli_missing');
 await assert.rejects(() => Copilot.models({}, { findCli: () => '' }), err => err.code === 'copilot_cli_missing');

 // 3. Model mapping & Economy subscription limit treatment
 const mapped = Copilot.described(SAMPLE_MODELS);
 assert.deepEqual(mapped.map(m => m.api), ['claude-sonnet-4.5', 'gpt-5', 'gemini-3.5-flash']);
 assert.equal(mapped[0].id, 'copilot:claude-sonnet-4.5');
 assert.equal(mapped[0].group, 'Anthropic');
 assert.equal(mapped[0].context, 180000);
 assert.deepEqual(mapped[0].efforts, ['low', 'medium', 'high']);
 assert.equal(mapped[0].defaultEffort, 'medium');
 assert.equal(mapped[1].group, 'OpenAI');
 assert.deepEqual(mapped[1].efforts, ['low', 'medium', 'high']);
 assert.equal(mapped[1].defaultEffort, 'high');
 assert.equal(mapped[2].group, 'Google');
 assert.deepEqual(mapped[2].efforts, ['none']);
 assert.equal(mapped[2].thinking, 'none');

 const Economy = loadEconomy();
 assert.equal(Economy.stepOf(mapped[0]), 0);
 assert.equal(Economy.priceOf(mapped[0]).kind, 'limit');

 // 4. Logged-in user + connect fallback to ping + status + models
 {
  const spawner = makeFakeSpawner(msg => {
   if (msg.method === 'connect') return { error: { code: -32601, message: 'Unhandled method connect' } };
   if (msg.method === 'ping') return { result: { message: 'pong', protocolVersion: 2 } };
   if (msg.method === 'auth.getStatus') return { result: { isAuthenticated: true, login: 'octocat', authType: 'user' } };
   if (msg.method === 'models.list') return { result: { models: SAMPLE_MODELS } };
   return { result: {} };
  });
  const ctx = { findCli: () => '/usr/local/bin/copilot', spawn: spawner, version: '1.5.8' };
  const st = await Copilot.status({}, ctx);
  assert.equal(st.connected, true);
  assert.equal(st.login, 'octocat');
  assert.deepEqual(spawner.launched[0].args, ['--headless', '--no-auto-update', '--stdio']);
  assert.equal(spawner.launched[0].opts.env.COPILOT_SDK_AUTH_TOKEN, undefined);

  const list = await Copilot.models({}, ctx);
  assert.equal(list.length, 3);
  await Copilot.stop();
 }

 // 5. Explicit Fine-Grained PAT + unauthenticated rejection
 {
  const spawner = makeFakeSpawner(msg => {
   if (msg.method === 'connect') return { result: { protocolVersion: 3 } };
   if (msg.method === 'auth.getStatus') return { result: { isAuthenticated: false, statusMessage: 'Bad token' } };
   return { result: {} };
  });
  const ctx = { findCli: () => '/usr/local/bin/copilot', spawn: spawner };
  await assert.rejects(() => Copilot.models({ key: 'github_pat_bad' }, ctx), err => err.status === 401 && err.code === 'invalid_token');
  assert.ok(spawner.launched[0].args.includes('--auth-token-env'));
  assert.ok(spawner.launched[0].args.includes('--no-auto-login'));
  assert.equal(spawner.launched[0].opts.env.COPILOT_SDK_AUTH_TOKEN, 'github_pat_bad');
  await Copilot.stop();
 }

 // 6. Full streaming + UTF-8 multibyte framing + reasoning + tool call handoff + permission defense + vision blob + cleanup
 {
  let createParams = null, sendParams = null, toolHandled = null;
  const permReplies = [];
  const spawner = makeFakeSpawner((msg, proc) => {
   if (msg.method === 'connect') return { result: { protocolVersion: 3 } };
   if (msg.method === 'session.create') { createParams = msg.params; return { result: { sessionId: msg.params.sessionId } }; }
   if (msg.method === 'session.tools.handlePendingToolCall') { toolHandled = msg.params; return { result: { handled: true } }; }
   if (msg.method === 'session.permissions.handlePendingPermissionRequest') { permReplies.push(msg.params); return { result: { handled: true } }; }
   if (msg.method === 'session.detach' || msg.method === 'session.delete') return { result: { success: true } };
   if (msg.method === 'session.send') {
    sendParams = msg.params;
    const sid = msg.params.sessionId;
    setImmediate(() => {
     proc.send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: sid, event: { type: 'assistant.reasoning_delta', data: { deltaContent: 'Думаю… 思考' } } } });
     proc.send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: sid, event: { type: 'assistant.message_delta', data: { deltaContent: 'Привет! ' } } } });
     proc.send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: sid, event: { type: 'assistant.message_delta', data: { deltaContent: 'Проверяю файл.' } } } });
     // Defense-in-depth: permission for unknown built-in shell must be denied, OpenGhost tool approved
     proc.send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: sid, event: { type: 'permission.requested', data: { requestId: 'p1', permissionRequest: { toolName: 'bash' } } } } });
     proc.send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: sid, event: { type: 'permission.requested', data: { requestId: 'p2', permissionRequest: { toolName: 'read_file' } } } } });
     proc.send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: sid, event: { type: 'external_tool.requested', data: { requestId: 'r1', toolCallId: 'tc_1', toolName: 'read_file', arguments: { path: 'notes.md' } } } } });
     proc.send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: sid, event: { type: 'assistant.usage', data: { inputTokens: 120, outputTokens: 30, cacheReadTokens: 50, cacheWriteTokens: 10, finishReason: 'tool_calls' } } } });
     setTimeout(() => {
      proc.send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: sid, event: { type: 'session.idle', data: {} } } });
     }, 25);
    });
    return { result: { messageId: 'm1' } };
   }
   return { result: {} };
  });
  const events = [];
  const res = await Copilot.stream({
   provider: 'copilot', key: '', model: 'claude-sonnet-4.5', effort: 'high', thinking: 'levels', vision: true,
   messages: [
    { role: 'system', content: 'You are OpenGhost.' },
    { role: 'user', content: [{ type: 'text', text: 'Look at this' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } }] },
   ],
   tools: [{ type: 'function', function: { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } } } } }],
  }, { findCli: () => '/usr/local/bin/copilot', spawn: spawner, onEvent: e => events.push(e) });

  assert.equal(createParams.systemMessage.mode, 'replace');
  assert.equal(createParams.systemMessage.content, 'You are OpenGhost.');
  assert.deepEqual(createParams.availableTools, ['read_file']);
  assert.equal(createParams.tools[0].isTerminal, true);
  assert.equal(createParams.tools[0].overridesBuiltInTool, true);
  assert.equal(createParams.tools[0].skipPermission, true);
  assert.equal(createParams.enableSkills, false);
  assert.equal(createParams.infiniteSessions.enabled, false);
  assert.equal(createParams.reasoningEffort, 'high');

  assert.equal(sendParams.attachments.length, 1);
  assert.equal(sendParams.attachments[0].type, 'blob');
  assert.equal(sendParams.attachments[0].mimeType, 'image/png');
  assert.equal(sendParams.attachments[0].data, 'iVBORw0KGgo=');

  assert.equal(res.reasoning, 'Думаю… 思考');
  assert.equal(res.content, 'Привет! Проверяю файл.');
  assert.equal(res.finishReason, 'tool_calls');
  assert.equal(res.toolCalls.length, 1);
  assert.equal(res.toolCalls[0].id, 'tc_1');
  assert.equal(res.toolCalls[0].function.name, 'read_file');
  assert.equal(res.toolCalls[0].function.arguments, '{"path":"notes.md"}');
  assert.equal(res.usage.prompt_tokens, 120);
  assert.equal(res.usage.completion_tokens, 30);
  assert.equal(res.usage.cached_tokens, 50);
  assert.equal(toolHandled.requestId, 'r1');
  assert.equal(permReplies.find(p => p.requestId === 'p1').result.kind, 'denied-by-rules');
  assert.equal(permReplies.find(p => p.requestId === 'p2').result.kind, 'approved');
  // The finished session is taken down in the background.
  await until(() => spawner.launched[0].requests.some(r => r.method === 'session.delete'));
  assert.ok(spawner.launched[0].requests.some(r => r.method === 'session.detach'));
  assert.ok(events.some(e => e.type === 'reasoning' && e.delta.includes('思考')));
  await Copilot.stop();
 }

 // 7. Multi-turn + trailing tool result formatting
 {
  const formatted = Copilot.formatMessages([
   { role: 'system', content: 'Sys' },
   { role: 'user', content: 'Check package.json' },
   { role: 'assistant', content: 'Reading it.', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{"path":"package.json"}' } }] },
   { role: 'tool', tool_call_id: 'c1', content: '{"name":"openghost"}' },
  ], false);
  assert.ok(formatted.systemPrompt.includes('<conversation_history>'));
  assert.ok(formatted.systemPrompt.includes('read_file'));
  assert.ok(formatted.prompt.includes('[Tool Result (read_file, id=c1)]'));
  assert.ok(formatted.prompt.includes('openghost'));
 }

 // 8. session.error mapping, AbortSignal cancellation, and mid-stream process crash recovery
 {
  let abortedRpc = false;
  const spawner = makeFakeSpawner((msg, proc) => {
   if (msg.method === 'connect') return { result: { protocolVersion: 3 } };
   if (msg.method === 'session.create') return { result: { sessionId: msg.params.sessionId } };
   if (msg.method === 'session.abort') { abortedRpc = true; return { result: {} }; }
   if (msg.method === 'session.detach' || msg.method === 'session.delete') return { result: { success: true } };
   if (msg.method === 'session.send') {
    const sid = msg.params.sessionId;
    if (msg.params.prompt === 'rate-limit') {
     setImmediate(() => proc.send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: sid, event: { type: 'session.error', data: { errorType: 'rate_limit', errorCode: 'rate_limited', message: 'Slow down' } } } }));
    } else if (msg.params.prompt === 'crash') {
     setImmediate(() => { proc.child.emit('exit', 1, null); });
    }
    return { result: { messageId: 'm2' } };
   }
   return { result: {} };
  });
  const ctx = { findCli: () => '/usr/local/bin/copilot', spawn: spawner };
  await assert.rejects(() => Copilot.stream({ model: 'gpt-5', messages: [{ role: 'user', content: 'rate-limit' }] }, ctx), err => err.status === 429 && err.code === 'rate_limited');

  const ac = new AbortController();
  setTimeout(() => ac.abort(), 30);
  await assert.rejects(() => Copilot.stream({ model: 'gpt-5', messages: [{ role: 'user', content: 'hang' }] }, { ...ctx, signal: ac.signal }), err => err.name === 'AbortError');
  assert.equal(abortedRpc, true);

  await assert.rejects(() => Copilot.stream({ model: 'gpt-5', messages: [{ role: 'user', content: 'crash' }] }, ctx), err => err.code === 'network');
  await Copilot.stop();
 }

 // 10. One session for the whole reply: tool results go back into the waiting session, one prompt is sent
 {
  const sent = [], created = [], answered = [], aborted = [];
  const ev = (proc, sid, type, data = {}) => proc.send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: sid, event: { type, data } } });
  const spawner = makeFakeSpawner((msg, proc) => {
   const sid = msg.params?.sessionId;
   if (msg.method === 'connect') return { result: { protocolVersion: 3 } };
   if (msg.method === 'session.create') { created.push(msg.params); return { result: { sessionId: sid } }; }
   if (msg.method === 'session.abort') { aborted.push(sid); return { result: {} }; }
   if (msg.method === 'session.detach' || msg.method === 'session.delete') return { result: { success: true } };
   if (msg.method === 'session.send') {
    sent.push(msg.params);
    const prompt = msg.params.prompt;
    setImmediate(() => {
     if (prompt.includes('two files')) {
      ev(proc, sid, 'assistant.message', { content: 'Обе.', toolRequests: [{ toolCallId: 'p1', name: 'read_file' }, { toolCallId: 'p2', name: 'screenshot' }] });
      ev(proc, sid, 'external_tool.requested', { requestId: 'rp1', toolCallId: 'p1', toolName: 'read_file', arguments: { path: 'a' } });
      ev(proc, sid, 'external_tool.requested', { requestId: 'rp2', toolCallId: 'p2', toolName: 'screenshot', arguments: {} });
      return;
     }
     ev(proc, sid, 'assistant.message_delta', { deltaContent: 'Читаю.' });
     ev(proc, sid, 'assistant.message', { content: 'Читаю.', toolRequests: [{ toolCallId: 'tc_a', name: 'read_file' }] });
     ev(proc, sid, 'external_tool.requested', { requestId: 'r_a', toolCallId: 'tc_a', toolName: 'read_file', arguments: { path: 'notes.md' } });
     ev(proc, sid, 'assistant.usage', { inputTokens: 100, outputTokens: 10 });
     if (prompt.includes('give up')) setTimeout(() => ev(proc, sid, 'external_tool.completed', { requestId: 'r_a' }), 300);
    });
    return { result: { messageId: 'm' } };
   }
   if (msg.method === 'session.tools.handlePendingToolCall') {
    answered.push(msg.params);
    if (msg.params.requestId === 'r_a' || msg.params.requestId === 'rp2') {
     setImmediate(() => {
      ev(proc, sid, 'assistant.message_delta', { deltaContent: 'Готово.' });
      ev(proc, sid, 'assistant.usage', { inputTokens: 150, outputTokens: 5, finishReason: 'stop' });
      ev(proc, sid, 'session.idle', {});
     });
    }
    return { result: { success: true } };
   }
   return { result: {} };
  });
  const ctx = { findCli: () => '/usr/local/bin/copilot', spawn: spawner };
  const tools = [
   { type: 'function', function: { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } } } } },
   { type: 'function', function: { name: 'screenshot', description: 'Look', parameters: { type: 'object', properties: {} } } },
  ];
  const first = [{ role: 'system', content: 'You are OpenGhost.' }, { role: 'user', content: 'Прочитай notes.md' }, { role: 'user', content: '[State] mode: auto' }];
  const step1 = await Copilot.stream({ provider: 'copilot', model: 'gpt-5', session: 'chat-1', messages: first, tools }, ctx);
  assert.equal(step1.finishReason, 'tool_calls');
  assert.deepEqual(step1.toolCalls.map(c => c.id), ['tc_a']);
  assert.equal(step1.content, 'Читаю.');
  assert.equal(step1.usage.prompt_tokens, 100);
  assert.equal(created.length, 1);
  assert.equal(created[0].tools[0].isTerminal, undefined, 'a reply keeps its session while the app runs the tools');
  assert.equal(answered.length, 0, 'no stand-in result is given');

  const second = [...first,
   { role: 'assistant', content: 'Читаю.', tool_calls: step1.toolCalls },
   { role: 'tool', tool_call_id: 'tc_a', content: '# Заметки\nкупить хлеб' },
   { role: 'user', content: '[Browser] nothing open' },
  ];
  const step2 = await Copilot.stream({ provider: 'copilot', model: 'gpt-5', session: 'chat-1', messages: second, tools }, ctx);
  assert.equal(step2.content, 'Готово.');
  assert.equal(step2.finishReason, 'stop');
  assert.equal(step2.usage.prompt_tokens, 150);
  assert.equal(sent.length, 1, 'the whole reply is one prompt');
  assert.equal(created.length, 1, 'and one session');
  assert.equal(answered.length, 1);
  assert.equal(answered[0].requestId, 'r_a');
  assert.equal(answered[0].result.resultType, 'success');
  assert.ok(answered[0].result.textResultForLlm.includes('купить хлеб'));
  assert.ok(answered[0].result.textResultForLlm.includes('[Browser] nothing open'), 'the notes of the app after the results go along');
  await until(() => spawner.launched[0].requests.some(r => r.method === 'session.delete'));

  // Two calls at once, a picture among the results.
  answered.length = 0;
  const two = [{ role: 'system', content: 'You are OpenGhost.' }, { role: 'user', content: 'Read two files' }];
  const s1 = await Copilot.stream({ provider: 'copilot', model: 'gpt-5', session: 'chat-2', messages: two, tools, vision: true }, ctx);
  assert.deepEqual(s1.toolCalls.map(c => c.id), ['p1', 'p2']);
  await Copilot.stream({ provider: 'copilot', model: 'gpt-5', session: 'chat-2', vision: true, tools, messages: [...two,
   { role: 'assistant', content: 'Обе.', tool_calls: s1.toolCalls },
   { role: 'tool', tool_call_id: 'p1', content: 'aaa' },
   { role: 'tool', tool_call_id: 'p2', content: [{ type: 'text', text: 'Screen:' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBOR' } }] },
  ] }, ctx);
  assert.deepEqual(answered.map(a => a.requestId), ['rp1', 'rp2']);
  assert.equal(answered[0].result.textResultForLlm, 'aaa');
  assert.deepEqual(answered[1].result.binaryResultsForLlm, [{ type: 'image', data: 'iVBOR', mimeType: 'image/png' }]);
  assert.equal(sent.length, 2);

  // A history that no longer matches (the chat was summarized) starts again from the whole of it; the old session goes.
  const s3 = await Copilot.stream({ provider: 'copilot', model: 'gpt-5', session: 'chat-3', messages: first, tools }, ctx);
  const oldSid = created[created.length - 1].sessionId;
  await Copilot.stream({ provider: 'copilot', model: 'gpt-5', session: 'chat-3', tools, messages: [
   { role: 'system', content: 'Summary of the chat so far.' }, ...first.slice(1),
   { role: 'assistant', content: '', tool_calls: s3.toolCalls }, { role: 'tool', tool_call_id: 'tc_a', content: 'x' },
  ] }, ctx);
  assert.equal(created.length, 4, 'a new session');
  assert.ok(sent[sent.length - 1].prompt.includes('Tool Result'), 'carrying the history as text');
  await until(() => aborted.includes(oldSid));

  // The CLI ended the call itself: the next step can't go on in that session.
  const s4 = await Copilot.stream({ provider: 'copilot', model: 'gpt-5', session: 'chat-4', messages: [{ role: 'user', content: 'give up' }], tools }, ctx);
  await new Promise(resolve => setTimeout(resolve, 400));
  const before = created.length;
  await Copilot.stream({ provider: 'copilot', model: 'gpt-5', session: 'chat-4', tools, messages: [
   { role: 'user', content: 'give up' }, { role: 'assistant', content: '', tool_calls: s4.toolCalls }, { role: 'tool', tool_call_id: 'tc_a', content: 'x' },
  ] }, ctx);
  assert.equal(created.length, before + 1);

  // Stopped while the session waits for its tools: the next step starts again, the stopped session goes.
  const ac = new AbortController();
  const s6 = await Copilot.stream({ provider: 'copilot', model: 'gpt-5', session: 'chat-6', messages: [{ role: 'user', content: 'one' }], tools }, ctx);
  const sid6 = created[created.length - 1].sessionId;
  ac.abort();
  await assert.rejects(() => Copilot.stream({ provider: 'copilot', model: 'gpt-5', session: 'chat-6', tools, messages: [
   { role: 'user', content: 'one' }, { role: 'assistant', content: '', tool_calls: s6.toolCalls }, { role: 'tool', tool_call_id: 'tc_a', content: 'x' },
  ] }, { ...ctx, signal: ac.signal }), err => err.name === 'AbortError');
  await until(() => aborted.includes(sid6));

  // A side job of the same chat is a session of its own and ends on a call.
  const side = await Copilot.stream({ provider: 'copilot', model: 'gpt-5', session: 'chat-5', once: true, messages: [{ role: 'user', content: 'title please' }], tools }, ctx);
  assert.equal(created[created.length - 1].tools[0].isTerminal, true);
  assert.equal(side.toolCalls.length, 1);
  await Copilot.stop();
 }

 // 11. Side jobs go to a model the plan includes at no cost; without one a prediction is not made
 {
  const created = [];
  let catalog = [];
  const spawner = makeFakeSpawner((msg, proc) => {
   const sid = msg.params?.sessionId;
   if (msg.method === 'connect') return { result: { protocolVersion: 3 } };
   if (msg.method === 'models.list') return { result: { models: catalog } };
   if (msg.method === 'session.create') { created.push(msg.params); return { result: { sessionId: sid } }; }
   if (msg.method === 'session.send') {
    setImmediate(() => {
     proc.send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: sid, event: { type: 'assistant.message_delta', data: { deltaContent: 'ok' } } } });
     proc.send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: sid, event: { type: 'session.idle', data: {} } } });
    });
    return { result: { messageId: 'm' } };
   }
   return { result: {} };
  });
  const ctx = { findCli: () => '/usr/local/bin/copilot', spawn: spawner };
  catalog = [
   { id: 'claude-sonnet-4.5', billing: { multiplier: 1 }, policy: { state: 'enabled' } },
   { id: 'gpt-5-mini', billing: { multiplier: 0 }, policy: { state: 'enabled' } },
  ];
  await Copilot.stream({ model: 'claude-sonnet-4.5', effort: 'high', thinking: 'levels', once: true, messages: [{ role: 'user', content: 'Name this chat' }] }, ctx);
  assert.equal(created[0].model, 'gpt-5-mini', 'a title costs nothing');
  assert.equal(created[0].reasoningEffort, undefined);
  await Copilot.stream({ model: 'claude-sonnet-4.5', aside: true, session: 'c', messages: [{ role: 'user', content: 'Guess' }] }, ctx);
  assert.equal(created[1].model, 'gpt-5-mini', 'nor does a prediction');
  await Copilot.stream({ model: 'claude-sonnet-4.5', session: 'c', messages: [{ role: 'user', content: 'Real work' }] }, ctx);
  assert.equal(created[2].model, 'claude-sonnet-4.5', 'the reply itself keeps the chosen model');
  await Copilot.stop();

  catalog = [{ id: 'claude-sonnet-4.5', billing: { multiplier: 1 } }];
  created.length = 0;
  const guess = await Copilot.stream({ model: 'claude-sonnet-4.5', aside: true, session: 'c', messages: [{ role: 'user', content: 'Guess' }] }, ctx);
  assert.equal(created.length, 0, 'no free model: no prediction, no request');
  assert.equal(guess.content, '');
  await Copilot.stream({ model: 'claude-sonnet-4.5', once: true, messages: [{ role: 'user', content: 'Name this chat' }] }, ctx);
  assert.equal(created[0].model, 'claude-sonnet-4.5', 'a title still gets made, on the chat model');
  await Copilot.stop();
 }

 // 12. The user's message and the app's notes after it are the prompt together
 {
  const formatted = Copilot.formatMessages([
   { role: 'system', content: 'Sys' },
   { role: 'user', content: 'Earlier question' },
   { role: 'assistant', content: 'Earlier answer' },
   { role: 'user', content: 'Создай файл' },
   { role: 'user', content: 'This note comes from the app: the day.' },
  ], false);
  assert.ok(formatted.prompt.includes('Создай файл'));
  assert.ok(formatted.prompt.includes('the day'));
  assert.ok(!formatted.systemPrompt.includes('Создай файл'));
  assert.ok(formatted.systemPrompt.includes('Earlier answer'));
 }

 // 9. i18n parity for all 11 Copilot keys across all 6 locales
 const I18n = loadI18n();
 const keys = [
  'usage.name.copilot', 'settings.copilot.label', 'settings.copilot.hint', 'settings.copilot.connect',
  'settings.copilot.disconnect', 'settings.copilot.waiting', 'settings.copilot.connected',
  'settings.copilot.key', 'settings.copilot.keyHint', 'error.copilot.cli', 'error.copilot.login',
 ];
 for (const lang of ['en', 'ru', 'uk', 'it', 'fr', 'pt', 'zh']) {
  I18n.set(lang);
  for (const key of keys) {
   assert.ok(I18n.has(key), `Missing ${key} in ${lang}`);
   assert.ok(I18n.t(key).trim().length > 0, `Empty ${key} in ${lang}`);
  }
 }

 console.log('copilot tests passed');
}

main().catch(err => { console.error(err); process.exit(1); });
