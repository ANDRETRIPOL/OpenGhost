'use strict';
// End-to-end unit + loopback HTTP/SSE tests for prompt caching improvements across:
//  1. desktop/local.js      — Custom API & Ollama reasoning_content/thinking echo, strict proxy 400 fallback, cache hit usage
//  2. desktop/anthropic.js  — 1h ephemeral TTL on all breakpoints + automatic per-endpoint fallback to 5m
//  3. desktop/openrouter.js — Claude seam (message.cache) preservation on aside/digest/Predictions + 1h TTL + <=4 breakpoints + 5m fallback
//  4. desktop/openai.js     — cache key without prompt_cache_retention + ChatGPT x-codex-turn-state sticky routing
//  5. helpers.js            — Parent tool schema sharing (identical prefix), seam tracking, and warm digest compaction
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');

const ROOT = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
let passed = 0;
const check = (name, ok, detail = '') => {
 assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`);
 passed++;
 console.log(`ok  ${name}`);
};

const loadOrig = Module._load;
Module._load = function (name, ...rest) {
 if (name === 'electron') return { app: { getPath: () => '', getVersion: () => '1.6.4' } };
 return loadOrig.call(this, name, ...rest);
};
const Local = require('../desktop/local.js');
const Anthropic = require('../desktop/anthropic.js');
const OpenRouter = require('../desktop/openrouter.js');
const OpenAI = require('../desktop/openai.js');
Module._load = loadOrig;

async function startServer(handler) {
 const server = http.createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : null;
  await handler(req, res, body);
 });
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const url = `http://127.0.0.1:${server.address().port}`;
 return {
  url,
  close: () => { server.closeAllConnections?.(); return new Promise(resolve => server.close(resolve)); },
 };
}

async function testLocalCustomAndOllama() {
 // 1A. Custom API: echoes reasoning_content for same provider+address+model, reads prompt_cache_hit_tokens, ignores foreign model.
 const got = [];
 let step = 0;
 const srv = await startServer((req, res, body) => {
  got.push(body);
  step++;
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  if (step === 1) {
   res.end([
    `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'First thought', tool_calls: [{ index: 0, id: 'call_1', function: { name: 'read_file', arguments: '{"path":"a.js"}' } }] } }] })}`,
    `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 5000, completion_tokens: 40, prompt_cache_hit_tokens: 4200 } })}`,
    'data: [DONE]\n',
   ].join('\n\n'));
   return;
  }
  res.end([
   `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'Second thought', content: 'Final answer' }, finish_reason: 'stop' }], usage: { prompt_tokens: 5500, completion_tokens: 30, prompt_tokens_details: { cached_tokens: 5000, cache_write_tokens: 500 } } })}`,
   'data: [DONE]\n',
  ].join('\n\n'));
 });
 try {
  const baseReq = { provider: 'custom', address: `${srv.url}/v1`, key: 'k', model: 'deepseek-reasoner', vision: false, thinking: 'levels', effort: 'high' };
  const first = await Local.stream({ ...baseReq, messages: [{ role: 'user', content: 'Check a.js' }] });
  check('Custom API captures native reasoning metadata and prompt_cache_hit_tokens',
   first.native?.field === 'reasoning_content' && first.native?.reasoning === 'First thought' && first.usage?.cached_tokens === 4200,
   JSON.stringify({ native: first.native, usage: first.usage }));

  const history = [
   { role: 'user', content: 'Check a.js' },
   { role: 'assistant', content: '', tool_calls: first.toolCalls, native: first.native, reasoning_content: first.reasoning },
   { role: 'tool', tool_call_id: 'call_1', content: 'console.log(1)' },
  ];
  const second = await Local.stream({ ...baseReq, messages: history });
  const echoedMsg = got[1].messages.find(m => m.role === 'assistant');
  check('Custom API echoes reasoning_content back to the same endpoint+model in tool loops',
   echoedMsg?.reasoning_content === 'First thought' && second.usage?.cached_tokens === 5000 && second.usage?.written_tokens === 500,
   JSON.stringify({ echoedMsg, usage: second.usage }));

  // Foreign model on same endpoint must NOT receive first model's reasoning_content
  await Local.stream({ ...baseReq, model: 'other-model', messages: history });
  const foreignMsg = got[2].messages.find(m => m.role === 'assistant');
  check('Custom API does not leak reasoning_content to a different model',
   !('reasoning_content' in foreignMsg),
   JSON.stringify(foreignMsg));
 } finally {
  await srv.close();
 }

 // 1B. Strict Custom API proxy that emits reasoning_content in SSE yet rejects it with HTTP 400 on input.
 const strictGot = [];
 const strictSrv = await startServer((req, res, body) => {
  strictGot.push(body);
  if (body.messages.some(m => m.role === 'assistant' && 'reasoning_content' in m)) {
   res.writeHead(400, { 'Content-Type': 'application/json' });
   res.end(JSON.stringify({ error: { message: 'Extra inputs are not permitted: messages.1.reasoning_content' } }));
   return;
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  res.end(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'Strict thought', content: 'Recovered' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
 });
 try {
  const reqCfg = { provider: 'custom-strict', address: `${strictSrv.url}/v1`, key: 'k', model: 'strict-m', vision: false, thinking: 'none', effort: 'none' };
  const r1 = await Local.stream({ ...reqCfg, messages: [{ role: 'user', content: 'hi' }] });
  const r2 = await Local.stream({
   ...reqCfg,
   messages: [
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: 'Recovered', native: r1.native },
    { role: 'user', content: 'again' },
   ],
  });
  // Next call should remember refusal and skip echoing without wasting a 400 roundtrip
  const before = strictGot.length;
  await Local.stream({
   ...reqCfg,
   messages: [
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: 'Recovered', native: r1.native },
    { role: 'user', content: 'third' },
   ],
  });
  check('Strict proxy 400 on reasoning_content falls back cleanly and remembers refusal',
   r2.content === 'Recovered' && !r2.stale && strictGot.length === before + 1 && !('reasoning_content' in strictGot.at(-1).messages[1]),
   JSON.stringify({ total: strictGot.length, lastMsg: strictGot.at(-1).messages[1] }));
 } finally {
  await strictSrv.close();
 }

 // 1C. Ollama /api/chat echoes `thinking` back on multi-turn tool calls.
 const ollamaGot = [];
 const ollamaSrv = await startServer((req, res, body) => {
  if (req.url === '/api/tags') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ models: [{ name: 'qwen3:8b' }] })); return; }
  if (req.url === '/api/ps') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ models: [] })); return; }
  if (req.url === '/api/show') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ capabilities: ['completion', 'tools', 'thinking'], thinking: { values: [false, true], default: true }, model_info: { 'qwen3.context_length': 131072 } })); return; }
  if (req.url === '/api/chat') {
   ollamaGot.push(body);
   res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
   res.end([
    JSON.stringify({ message: { role: 'assistant', thinking: 'Ollama plan', content: '', tool_calls: [{ function: { name: 'read_file', arguments: { path: 'x.txt' } } }] }, done: false }),
    JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 100, eval_count: 20 }),
   ].join('\n') + '\n');
   return;
  }
  res.writeHead(404); res.end();
 });
 try {
  await Local.models({ provider: 'local', key: ollamaSrv.url });
  const o1 = await Local.stream({ provider: 'local', key: ollamaSrv.url, model: 'qwen3:8b', thinking: 'levels', effort: 'on', window: 131072, messages: [{ role: 'user', content: 'read x' }] });
  check('Ollama captures native thinking metadata', o1.native?.field === 'thinking' && o1.native?.reasoning === 'Ollama plan');
  await Local.stream({
   provider: 'local', key: ollamaSrv.url, model: 'qwen3:8b', thinking: 'levels', effort: 'on', window: 131072,
   messages: [
    { role: 'user', content: 'read x' },
    { role: 'assistant', content: '', tool_calls: o1.toolCalls, native: o1.native },
    { role: 'tool', tool_call_id: o1.toolCalls[0].id, content: 'hello' },
   ],
  });
  const oAssistant = ollamaGot[1].messages.find(m => m.role === 'assistant');
  check('Ollama echoes thinking back on assistant tool turns', oAssistant?.thinking === 'Ollama plan', JSON.stringify(oAssistant));
 } finally {
  await ollamaSrv.close();
 }
}

async function testAnthropic1hAndFallback() {
 // 2A. build() places 1h TTL on system[0], system[last], seam, and top-level (not on aside or once).
 const msgs = [
  { role: 'system', content: 'GLOBAL' },
  { role: 'system', content: 'ENV' },
  { role: 'system', content: 'SUMMARY' },
  { role: 'user', content: 'First' },
  { role: 'assistant', content: 'Answer', cache: true },
  { role: 'user', content: 'Follow-up' },
 ];
 const normal = Anthropic.build({ model: 'claude-sonnet-5', messages: msgs });
 check('Anthropic build uses 1h ephemeral TTL on system[0], system[last], seam, and top-level (<=4 marks)',
  normal.system[0].cache_control?.ttl === '1h' &&
  !normal.system[1].cache_control &&
  normal.system[2].cache_control?.ttl === '1h' &&
  normal.messages[1].content[0].cache_control?.ttl === '1h' &&
  normal.cache_control?.ttl === '1h',
  JSON.stringify(normal));

 const helper = Anthropic.build({ model: 'claude-sonnet-5', messages: msgs, nonstop: true });
 check('A helper keeps its instructions for an hour and its own steps for five minutes, the longer marks first',
  helper.system[0].cache_control?.ttl === '1h' && helper.system[2].cache_control?.ttl === '1h' &&
  helper.messages[1].content[0].cache_control?.type === 'ephemeral' && !helper.messages[1].content[0].cache_control.ttl &&
  helper.cache_control?.type === 'ephemeral' && !helper.cache_control.ttl,
  JSON.stringify(helper));

 const aside = Anthropic.build({ model: 'claude-sonnet-5', messages: msgs, aside: true });
 check('Anthropic aside keeps 1h TTL on system + seam while omitting top-level write',
  aside.system[0].cache_control?.ttl === '1h' &&
  aside.messages[1].content[0].cache_control?.ttl === '1h' &&
  !aside.cache_control);

 const once = Anthropic.build({ model: 'claude-sonnet-5', messages: msgs, once: true });
 check('Anthropic once strips all cache_control marks',
  once.system.every(b => !b.cache_control) && !once.cache_control && !once.messages[1].content[0].cache_control);

 // 2B. Live fallback from 1h to 5m if an endpoint/model rejects `ttl`, remembered per baseURL+model.
 const got = [];
 const srv = await startServer((req, res, body) => {
  got.push(body);
  if (JSON.stringify(body).includes('"ttl":"1h"')) {
   res.writeHead(400, { 'Content-Type': 'application/json' });
   res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'cache_control.ttl "1h" is not supported on this endpoint' } }));
   return;
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const writeEvt = (name, val) => { res.write(`event: ${name}\ndata: ${JSON.stringify(val)}\n\n`); };
  writeEvt('message_start', { type: 'message_start', message: { id: 'm1', type: 'message', role: 'assistant', content: [], model: body.model, stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 100 } } });
  writeEvt('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  writeEvt('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'OK' } });
  writeEvt('content_block_stop', { type: 'content_block_stop', index: 0 });
  writeEvt('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 2 } });
  writeEvt('message_stop', { type: 'message_stop' });
  res.end();
 });
 try {
  const res1 = await Anthropic.stream({ key: 'k', model: 'claude-legacy-test', messages: msgs }, { baseURL: srv.url, allowFallbacks: false });
  const before = got.length;
  const res2 = await Anthropic.stream({ key: 'k', model: 'claude-legacy-test', messages: msgs }, { baseURL: srv.url, allowFallbacks: false });
  check('Anthropic falls back from 1h to 5m automatically on TTL 400 and remembers per endpoint+model',
   res1.content === 'OK' && res2.content === 'OK' && got.length === before + 1 &&
   got[0].cache_control?.ttl === '1h' && got[1].cache_control?.type === 'ephemeral' && !got[1].cache_control?.ttl &&
   got[2].cache_control?.type === 'ephemeral' && !got[2].cache_control?.ttl,
   JSON.stringify(got.map(b => b.cache_control)));
 } finally {
  await srv.close();
 }
}

async function testOpenRouterSeamAnd1h() {
 // 3A. Claude via OpenRouter preserves seam mark (`message.cache`) for aside (Predictions/digest), caps system marks at 2 (<=4 total), and handles tool-only seam gracefully.
 const msgs = [
  { role: 'system', content: 'GLOBAL' },
  { role: 'system', content: 'ENV' },
  { role: 'system', content: 'COMPACT SUMMARY' },
  { role: 'user', content: 'Start' },
  { role: 'assistant', content: 'Running tool', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{}' } }] },
  { role: 'tool', tool_call_id: 'c1', content: 'file body', cache: true },
  { role: 'user', content: 'Predict next message' },
 ];
 const aside = OpenRouter.build({ model: 'anthropic/claude-sonnet-5', messages: msgs, aside: true });
 const countMarks = obj => (JSON.stringify(obj).match(/"cache_control"/g) || []).length;
 check('OpenRouter Claude aside marks system[0], system[last] and seam tool message with 1h TTL (omits top-level)',
  aside.messages[0].content[0].cache_control?.ttl === '1h' &&
  !aside.messages[0].content[1].cache_control &&
  aside.messages[0].content[2].cache_control?.ttl === '1h' &&
  Array.isArray(aside.messages[3].content) && aside.messages[3].content[0].cache_control?.ttl === '1h' &&
  !aside.cache_control &&
  countMarks(aside) === 3,
  JSON.stringify(aside));

 const helper = OpenRouter.build({ model: 'anthropic/claude-sonnet-5', messages: msgs, nonstop: true });
 check('The same for a helper on OpenRouter',
  helper.messages[0].content[0].cache_control?.ttl === '1h' && helper.messages[0].content[2].cache_control?.ttl === '1h' &&
  helper.messages[3].content[0].cache_control?.type === 'ephemeral' && !helper.messages[3].content[0].cache_control.ttl &&
  helper.cache_control?.type === 'ephemeral' && !helper.cache_control.ttl,
  JSON.stringify(helper));

 const normal = OpenRouter.build({ model: 'anthropic/claude-sonnet-5', messages: msgs });
 check('OpenRouter Claude normal request stays <= 4 cache_control marks even with 3 system parts + seam + top-level',
  countMarks(normal) === 4 && normal.cache_control?.ttl === '1h',
  `marks=${countMarks(normal)}`);

 // Tool-call-only assistant seam (content: null) falls back to marking previous markable message without empty text block
 const nullSeamMsgs = [
  { role: 'system', content: 'GLOBAL' },
  { role: 'user', content: 'Do it' },
  { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{}' } }], cache: true },
  { role: 'tool', tool_call_id: 'c1', content: 'ok' },
 ];
 const nullSeam = OpenRouter.build({ model: 'anthropic/claude-sonnet-5', messages: nullSeamMsgs, aside: true });
 check('OpenRouter seam on content-less tool_calls assistant walks back without creating empty text block',
  nullSeam.messages[2].content === null &&
  Array.isArray(nullSeam.messages[1].content) && nullSeam.messages[1].content[0].cache_control?.ttl === '1h',
  JSON.stringify(nullSeam.messages));

 // Non-Anthropic model gets no cache_control marks at all
 const nonClaude = OpenRouter.build({ model: 'deepseek/deepseek-v4', messages: msgs });
 check('OpenRouter non-Anthropic models receive zero cache_control marks', countMarks(nonClaude) === 0);

 // 3B. OpenRouter 1h TTL 400 fallback to 5m (keeps cache marks alive instead of stripping all marks!)
 const got = [];
 const srv = await startServer((req, res, body) => {
  got.push(body);
  if (JSON.stringify(body).includes('"ttl":"1h"')) {
   res.writeHead(400, { 'Content-Type': 'application/json' });
   res.end(JSON.stringify({ error: { message: 'Invalid cache_control ttl: 1h not supported' } }));
   return;
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: 'OR-OK' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
 });
 try {
  const out = await OpenRouter.stream({ key: 'k', model: 'anthropic/claude-legacy-or', messages: msgs, aside: true }, { apiUrl: srv.url });
  check('OpenRouter falls back from 1h to 5m while keeping seam cache_control alive on aside',
   out.content === 'OR-OK' && got.length === 2 &&
   got[1].messages[0].content[0].cache_control?.type === 'ephemeral' &&
   !got[1].messages[0].content[0].cache_control?.ttl &&
   got[1].messages[3].content[0].cache_control?.type === 'ephemeral' &&
   !got[1].messages[3].content[0].cache_control?.ttl,
   JSON.stringify(got[1].messages));
 } finally {
  await srv.close();
 }
}

async function testOpenAIRetentionAndTurnState() {
 const got = [];
 const srv = await startServer((req, res, body) => {
  got.push({ path: req.url, headers: req.headers, body });
  const resHeaders = { 'Content-Type': 'text/event-stream' };
  if (req.url === '/codex/responses' && !req.headers['x-codex-turn-state']) {
   resHeaders['x-codex-turn-state'] = 'turn-token-xyz';
  }
  res.writeHead(200, resHeaders);
  if (req.url === '/codex/responses' && !body.input.some(i => i.type === 'function_call_output')) {
   res.end([
    `data: ${JSON.stringify({ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'call_codex_1', name: 'read_file', arguments: '{}' } })}`,
    `data: ${JSON.stringify({ type: 'response.completed', response: { usage: { input_tokens: 100, output_tokens: 10, total_tokens: 110 } } })}\n`,
   ].join('\n\n'));
   return;
  }
  res.end([
   `data: ${JSON.stringify({ type: 'response.output_text.delta', item_id: 'm1', delta: 'OK' })}`,
   `data: ${JSON.stringify({ type: 'response.completed', response: { usage: { input_tokens: 120, output_tokens: 5, total_tokens: 125, input_tokens_details: { cached_tokens: 100 } } } })}\n`,
  ].join('\n\n'));
 });
 try {
  const ctx = { apiUrl: `${srv.url}/api`, codexUrl: `${srv.url}/codex`, chatgpt: async () => ({ access: 'tok' }), version: '1.6.4' };

  // 4A. The cache is asked for by its key alone: newer models refuse prompt_cache_retention, older ones need no word of it.
  await OpenAI.stream({ provider: 'openai', key: 'k', model: 'gpt-5.4', effort: 'medium', session: 's-ok', messages: [{ role: 'user', content: 'hi' }] }, ctx);
  check('OpenAI API gets the cache key and no prompt_cache_retention',
   got.length === 1 && got[0].body.prompt_cache_key === 's-ok' && !('prompt_cache_retention' in got[0].body), JSON.stringify(got[0].body).slice(0, 300));

  // 4C. ChatGPT Codex backend NEVER sends prompt_cache_retention, captures x-codex-turn-state on tool call,
  //     replays it on tool continuation of the same turn, and drops it on the next user turn.
  const cIdx = got.length;
  const c1 = await OpenAI.stream({ provider: 'chatgpt', model: 'gpt-5.6-sol', effort: 'high', session: 'codex-s1', messages: [{ role: 'user', content: 'run tool' }] }, ctx);
  const c2 = await OpenAI.stream({
   provider: 'chatgpt', model: 'gpt-5.6-sol', effort: 'high', session: 'codex-s1',
   messages: [
    { role: 'user', content: 'run tool' },
    { role: 'assistant', content: '', tool_calls: c1.toolCalls, native: c1.native },
    { role: 'tool', tool_call_id: 'call_codex_1', content: 'tool result' },
   ],
  }, ctx);
  const c3 = await OpenAI.stream({
   provider: 'chatgpt', model: 'gpt-5.6-sol', effort: 'high', session: 'codex-s1',
   messages: [
    { role: 'user', content: 'next completely new user turn' },
   ],
  }, ctx);
  check('ChatGPT Codex never sends prompt_cache_retention and scopes x-codex-turn-state strictly to same-turn tool continuations',
   !got[cIdx].body.prompt_cache_retention &&
   !got[cIdx].headers['x-codex-turn-state'] &&
   got[cIdx + 1].headers['x-codex-turn-state'] === 'turn-token-xyz' &&
   !got[cIdx + 2].headers['x-codex-turn-state'] &&
   c2.content === 'OK' && c3.toolCalls.length === 1,
   JSON.stringify(got.slice(cIdx).map(x => ({ ret: x.body.prompt_cache_retention, ts: x.headers['x-codex-turn-state'] }))));
 } finally {
  await srv.close();
 }
}

async function testHelpersCacheSharingAndDigest() {
 const PARENT_TOOLS = [
  { type: 'function', function: { name: 'read_file', description: 'read', parameters: {} } },
  { type: 'function', function: { name: 'spawn_agent', description: 'spawn', parameters: {} } },
  { type: 'function', function: { name: 'plan', description: 'plan', parameters: {} } },
  { type: 'function', function: { name: 'ask_user', description: 'ask', parameters: {} } },
  { type: 'function', function: { name: 'mcp__github__list_issues', description: 'gh', parameters: {} } },
 ];
 const streamed = [];
 const digested = [];
 const completed = [];
 let callN = 0;

 class FakeConv { constructor(record) { this.record = record; this.messages = []; } }
 function FakeChat() {
  this.helpersOn = true;
  this.main = null;
  this.tools = 0;
  this.library = { chat: () => ({ id: 'c1' }), saveHelpers: async () => {} };
  this.settings = {
   models: [{ id: 'anthropic:claude-sonnet-5', provider: 'anthropic', api: 'claude-sonnet-5', name: 'Sonnet 5', context: 200000, output: 16000, tools: true, efforts: ['high'], defaultEffort: 'high' }],
   connected: () => true,
   windowOf: () => 200000,
   configFor: id => ({ id, provider: 'anthropic', model: 'claude-sonnet-5', name: 'Sonnet 5', ready: true, tools: true, effort: 'high', efforts: ['high'], speed: 'standard', window: 200000, output: 16000 }),
  };
 }
 FakeChat.prototype.toolSchemas = function () { return PARENT_TOOLS; };
 FakeChat.prototype.useTool = function () { return ''; };
 FakeChat.prototype.planBack = function () { return ''; };
 FakeChat.prototype.abort = function () {};
 FakeChat.prototype.stop = function () {};
 FakeChat.prototype.isBusy = function () { return false; };
 FakeChat.prototype.end = function () {};
 FakeChat.prototype.run = function () {};
 FakeChat.prototype.load = function () { return Promise.resolve(); };
 FakeChat.prototype.seat = function () { return null; };
 FakeChat.prototype.peerName = function () { return 'peer'; };
 FakeChat.prototype.taskOf = function () { return 'task'; };
 FakeChat.prototype.notes = function () { return []; };
 FakeChat.prototype.browserOf = function () { return null; };
 FakeChat.prototype.agent = function () { return true; };
 FakeChat.prototype.session = function () { return 'parent-sess'; };
 FakeChat.prototype.resume = function () {};
 FakeChat.prototype.viewOf = function () { return null; };
 FakeChat.prototype.modelOf = function () { return 'anthropic:claude-sonnet-5'; };
 FakeChat.prototype.config = function () { return this.settings.configFor('anthropic:claude-sonnet-5'); };
 FakeChat.prototype.system = async function () { return ['STATIC SYSTEM', 'CHAT ENV']; };
 FakeChat.prototype.rules = async function () { return null; };
 FakeChat.prototype.ruleBefore = async function () { return null; };
 FakeChat.prototype.ruleAfter = async function (_p, _t, _s, out) { return out; };
 FakeChat.prototype.rulePermission = async function () { return null; };
 FakeChat.prototype.ruleStopping = async function () { return ''; };
 FakeChat.prototype.cwd = function () { return '/proj'; };
 FakeChat.prototype.modeOf = function () { return 'full'; };
 FakeChat.prototype.attachedFiles = function () { return { videos: [], pdfs: [] }; };
 FakeChat.prototype.span = function (_p, cfg) { return { on: false, limit: Math.floor((cfg.window || 200000) * 0.9) }; };
 FakeChat.internals = {
  Desk: { enter() {}, leave() {}, refresh: async () => {}, holder: () => null, claim() {} },
  TOOL_NOTES: { cancelled: 'cancelled', reconnect: 'reconnect', declined: 'declined' },
  assistantStep: r => ({ role: 'assistant', content: r.content || '', tool_calls: r.toolCalls || [] }),
  imageStep: () => ({ role: 'user', content: 'img' }),
  estimate: msgs => msgs.reduce((n, m) => n + Math.ceil(String(m.content || '').length / 4), 0),
  spend: () => {},
  sharedKinds: () => null,
  CONTEXT: { chars: 4 },
  COMPACT: {
   total: 120000,
   prompt: 'WRITE SUMMARY',
   head: 'HEAD',
   resume: 'RESUME',
   here: 'COMPACT NOW',
   alive: { share: 0.5, ms: 4 * 60 * 1000, deepseek: 60 * 60 * 1000 },
   think: 4000,
   least: 40,
   output: 4000,
  },
  compactRoom: () => 4000,
  parts: arr => [arr.join('\n')],
 };
 const ctx = {
  Chat: FakeChat,
  AgentTools: {
   schemas: PARENT_TOOLS,
   needsApproval: () => false,
   run: async () => 'file contents',
  },
  AgentLine: { deed: () => ({ verb: 'Reading', what: 'a.js' }), thought: () => '' },
  I18n: { t: k => k, has: () => true },
  Providers: {
   stream: async (_cfg, opts) => {
    streamed.push(opts);
    callN++;
    if (callN === 1) {
     return {
      content: 'Checking',
      toolCalls: [{ id: 'hc1', type: 'function', function: { name: 'read_file', arguments: '{}' } }],
      usage: { prompt_tokens: 30000, completion_tokens: 100, cached_tokens: 28000 },
     };
    }
    return {
     content: 'All done',
     toolCalls: [],
     usage: { prompt_tokens: 31000, completion_tokens: 50, cached_tokens: 29500 },
    };
   },
   digest: async (_cfg, opts) => {
    digested.push(opts);
    return { text: 'Warm cached helper summary with every concrete detail preserved cleanly.', whole: true };
   },
   complete: async () => { completed.push(1); return 'Cold summary'; },
   retry: async () => false,
  },
  CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
  AbortController,
  window: { dispatchEvent() {} },
  setTimeout, clearTimeout,
 };
 vm.runInNewContext(read('helpers.js'), ctx);

 const chat = new FakeChat();
 const parent = new FakeConv({ id: 'c1' });
 parent.id = 'c1';
 const turn = { id: 't1', controller: new AbortController(), config: chat.config(parent), approvals: new Set() };
 await chat.spawnHelper(parent, turn, { task_name: 'Audit', message: 'Check module' });
 await new Promise(resolve => setTimeout(resolve, 40));

 check('Helper sends exact parent tool schemas (byte-identical tools prefix for cache sharing)',
  JSON.stringify(streamed[0]?.tools) === JSON.stringify(PARENT_TOOLS),
  JSON.stringify(streamed[0]?.tools?.map(t => t.function.name)));
 check('A helper says that its steps follow one another', streamed.every(opts => opts.nonstop === true));
 check('Helper tracks seam (cache: true) on the exact last message of its previous step',
  streamed.length === 2 &&
  streamed[1].messages.findIndex(m => m.cache) === streamed[0].messages.length - 1,
  `seam=${streamed[1]?.messages?.findIndex(m => m.cache)} expected=${streamed[0]?.messages?.length - 1}`);

 const helper = [...parent.helpers.values()][0];
 const refused = await chat.helperTool(parent, helper, { id: 'bad', function: { name: 'spawn_agent', arguments: '{}' } });
 check('Chat-only tools remain strictly refused if a helper attempts to call them',
  /^Error: a helper cannot use spawn_agent/.test(refused), refused);

 // Warm compaction of helper uses Providers.digest on the same prefix instead of cold Providers.complete
 helper.controller = new AbortController();
 const ok = await chat.compactHelper(parent, helper, chat.config(parent));
 check('Warm helper compacts via Providers.digest with identical tools + seam and resets sent/warm',
  ok === true && digested.length === 1 && completed.length === 0 &&
  JSON.stringify(digested[0].tools) === JSON.stringify(PARENT_TOOLS) &&
  digested[0].messages.some(m => m.cache) &&
  helper.sent === 0 && helper.warm === null,
  JSON.stringify({ ok, digested: digested.length, completed: completed.length, sent: helper.sent, warm: helper.warm }));

 clearTimeout(parent.helperSave);
}

(async () => {
 await testLocalCustomAndOllama();
 await testAnthropic1hAndFallback();
 await testOpenRouterSeamAnd1h();
 await testOpenAIRetentionAndTurnState();
 await testHelpersCacheSharingAndDigest();
 console.log(`\ncache-improvements: all ${passed} checks passed`);
})().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
