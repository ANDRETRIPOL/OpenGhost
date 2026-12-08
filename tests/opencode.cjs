'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');
const OpenCode = require('../desktop/opencode');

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

const SAMPLE_CATALOG = [
 {
  id: 'big-pickle', name: 'Big Pickle', type: 'chat',
  recommended_api: 'chat-completions',
  api: { 'chat-completions': { base_url: 'https://opencode.ai/inference/openai/v1' } },
  cost: { text: { input: { price: 0 }, output: { price: 0 } } },
 },
 {
  id: 'deepseek-v4.1-flash-free', name: 'DeepSeek Free', type: 'chat',
  canonical_id: 'deepseek/deepseek-v4.1-flash',
  recommended_api: 'chat-completions',
  api: { 'chat-completions': { base_url: 'https://opencode.ai/inference/openai/v1' } },
  cost: { text: { input: { price: 0 }, output: { price: 0 } } },
 },
 {
  id: 'embed-v1', name: 'Embed', type: 'embedding',
  recommended_api: 'embeddings',
  api: { embeddings: { base_url: 'https://opencode.ai/inference/openai/v1' } },
  cost: { text: { input: { price: 0.1 } } },
 },
 {
  id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', type: 'chat',
  canonical_id: 'anthropic/claude-haiku-5-5',
  recommended_api: 'messages',
  api: { messages: { base_url: 'https://opencode.ai/inference/anthropic/v1' } },
  limit: { context: 1000000, output: 128000 },
  modalities: { input: ['text', 'image/png'], output: ['text'] },
  capabilities: {
   tools: { supported: true },
   reasoning: { supported: true, toggle: true, effort: ['low', 'medium', 'high', 'max'] },
  },
  cost: {
   text: {
    input: { price: 0.1, cache: { read: 0.01, write: 0.125 }, overrides: [{ when: { context: { gt: 200000 } }, price: 0.5, cache: { read: 0.05 } }] },
    output: { price: 0.5, overrides: [{ when: { context: { gt: 200000 } }, price: 2.5 }] },
   },
  },
 },
 {
  id: 'gpt-5', name: 'GPT-5', type: 'chat',
  canonical_id: 'openai/gpt-5',
  recommended_api: 'responses',
  api: { responses: { base_url: 'https://opencode.ai/inference/openai/v1' } },
  limit: { context: 400000, input: 272000, output: 128000 },
  modalities: { input: ['text', 'image/jpeg'], output: ['text'] },
  capabilities: {
   tools: { supported: true },
   reasoning: { supported: true, effort: ['minimal', 'low', 'medium', 'high'] },
   service_tier: ['priority', 'flex'],
  },
  cost: { text: { input: { price: 1.07, cache: { read: 0.107 } }, output: { price: 8.5 } } },
 },
 {
  id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', type: 'chat',
  canonical_id: 'deepseek/deepseek-v4.1-flash',
  recommended_api: 'chat-completions',
  api: { 'chat-completions': { base_url: 'https://opencode.ai/inference/openai/v1', compatibility: { reasoning_field: 'reasoning_content' } } },
  limit: { context: 1000000, output: 65536 },
  modalities: { input: ['text'], output: ['text'] },
  capabilities: { tools: { supported: true }, reasoning: { supported: true, toggle: true, effort: ['low', 'high', 'max'] } },
  cost: { text: { input: { price: 0.12, cache: { read: 0.0024 } }, output: { price: 0.48 } } },
 },
 {
  id: 'gemini-4-argon', name: 'Gemini 4 Argon', type: 'chat',
  canonical_id: 'google/gemini-4-argon',
  recommended_api: 'interactions',
  api: {
   interactions: { base_url: 'https://opencode.ai/inference/google/v1beta' },
   'generate-content': { base_url: 'https://opencode.ai/inference/google/v1beta' },
  },
  limit: { context: 1048576, output: 65536 },
  modalities: { input: ['text', 'image/webp'], output: ['text'] },
  capabilities: { tools: { supported: true }, reasoning: { supported: true, effort: ['low', 'medium', 'high'] } },
  cost: { text: { input: { price: 4, cache: { read: 0.2 } }, output: { price: 20 } } },
 },
];

async function withServer(handler, run) {
 const server = http.createServer(handler);
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const { port } = server.address();
 const origin = `http://127.0.0.1:${port}`;
 try {
  return await run(origin);
 } finally {
  await new Promise(resolve => server.close(resolve));
 }
}

async function readBody(req) {
 const chunks = [];
 for await (const chunk of req) chunks.push(chunk);
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function main() {
 // 1. Catalog filtering & mapping
 const apiModels = OpenCode.described('opencode', SAMPLE_CATALOG);
 assert.deepEqual(apiModels.map(m => m.api), ['claude-haiku-5-5', 'gpt-5', 'deepseek-v4.1-flash', 'gemini-4-argon']);

 const claude = apiModels.find(m => m.api === 'claude-haiku-5-5');
 assert.equal(claude.id, 'opencode:claude-haiku-5-5');
 assert.equal(claude.group, 'Anthropic');
 assert.equal(claude.thinking, 'adaptive');
 assert.deepEqual(claude.efforts, ['none', 'low', 'medium', 'high', 'max']);
 assert.equal(claude.vision, true);
 assert.deepEqual(claude.steps, [200000]);
 assert.equal(claude.price.in, 0.1 / 1e6);
 assert.equal(claude.price.hit, 0.01 / 1e6);
 assert.equal(claude.price.write, 0.125 / 1e6);
 assert.equal(claude.price.out, 0.5 / 1e6);
 assert.equal(claude.price.over[0].at, 200000);
 assert.equal(claude.price.over[0].out, 2.5 / 1e6);
 assert.deepEqual(claude.route, { kind: 'messages', baseUrl: 'https://opencode.ai/inference/anthropic/v1' });

 const gpt = apiModels.find(m => m.api === 'gpt-5');
 assert.equal(gpt.context, 272000, 'limit.input takes precedence over total context');
 assert.equal(gpt.fast, true);
 assert.equal(gpt.group, 'OpenAI');
 assert.equal(gpt.route.kind, 'responses');

 const ds = apiModels.find(m => m.api === 'deepseek-v4.1-flash');
 assert.equal(ds.vision, false);
 assert.equal(ds.thinking, 'switch');
 assert.deepEqual(ds.efforts, ['none', 'low', 'high', 'max']);
 assert.equal(ds.route.reasoningField, 'reasoning_content');

 const gemini = apiModels.find(m => m.api === 'gemini-4-argon');
 assert.equal(gemini.group, 'Google');
 assert.equal(gemini.route.kind, 'generate-content');
 assert.equal(gemini.thinking, 'levels');
 assert.deepEqual(gemini.efforts, ['low', 'medium', 'high']);

 // OpenCode Go models omit per-token pay-as-you-go pricing (billed under subscription limits)
 const goModels = OpenCode.described('opencode-go', SAMPLE_CATALOG);
 assert.equal(goModels.find(m => m.api === 'claude-haiku-5-5').id, 'opencode-go:claude-haiku-5-5');
 assert.equal(goModels.find(m => m.api === 'claude-haiku-5-5').price, undefined);
 assert.equal(goModels.find(m => m.api === 'claude-haiku-5-5').steps, undefined);

 // 2. Economy treats opencode-go as limit subscription, opencode as pay-as-you-go money
 const Economy = loadEconomy();
 assert.equal(Economy.stepOf(goModels[0]), 0);
 assert.equal(Economy.priceOf(goModels[0]).kind, 'limit');
 assert.equal(Economy.stepOf(claude), 200000);
 assert.equal(Economy.priceOf(claude).kind, 'money');
 assert.equal(Economy.priceOf(claude).known, true);

 // 3. Key validation for both opencode and opencode-go
 await withServer((req, res) => {
  const auth = req.headers.authorization;
  if (req.url === '/console/api/v1/models') {
   if (auth !== 'Bearer oc_valid_api') {
    res.writeHead(401, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ _tag: 'Unauthorized' }));
    return;
   }
   res.writeHead(200, { 'content-type': 'application/json' });
   res.end(JSON.stringify({ data: [] }));
   return;
  }
  if (req.url === '/inference/go/v1/usage') {
   if (auth === 'Bearer oc_bad') {
    res.writeHead(401, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ type: 'error', error: { type: 'AuthError', message: 'Unauthorized' } }));
    return;
   }
   if (auth === 'Bearer oc_no_sub') {
    res.writeHead(403, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ type: 'error', error: { message: 'OpenCode Go subscription inactive' } }));
    return;
   }
   res.writeHead(200, { 'content-type': 'application/json' });
   res.end(JSON.stringify({ plan: 'go', used: 12 }));
   return;
  }
  if (req.url === '/inference/v1/models' || req.url === '/inference/go/v1/models') {
   res.writeHead(200, { 'content-type': 'application/json' });
   res.end(JSON.stringify({ data: SAMPLE_CATALOG }));
   return;
  }
  res.writeHead(404);
  res.end();
 }, async origin => {
  await assert.rejects(() => OpenCode.models({ provider: 'opencode', key: 'oc_bad' }, { origin }), err => err.status === 401);
  const okApi = await OpenCode.models({ provider: 'opencode', key: 'oc_valid_api' }, { origin });
  assert.equal(okApi.length, 4);

  await assert.rejects(() => OpenCode.models({ provider: 'opencode-go', key: 'oc_bad' }, { origin }), err => err.status === 401);
  await assert.rejects(() => OpenCode.models({ provider: 'opencode-go', key: 'oc_no_sub' }, { origin }), err => err.status === 403 && /inactive/i.test(err.message));
  const okGo = await OpenCode.models({ provider: 'opencode-go', key: 'oc_valid_go' }, { origin });
  assert.equal(okGo.length, 4);
  assert.equal(okGo[0].provider, 'opencode-go');

  const acct = await OpenCode.account({ provider: 'opencode-go', key: 'oc_valid_go' }, { origin });
  assert.equal(acct.plan, 'go');
 });

 // 4. Delegation to Anthropic (`messages`) and OpenAI (`responses`) passes x-opencode-session and stripped baseURL
 let capturedAnthropic = null;
 const anthRes = await OpenCode.stream({
  provider: 'opencode-go', key: 'oc_key', model: 'claude-haiku-5-5', session: 'chat-42',
  messages: [{ role: 'user', content: 'hi' }],
  route: { kind: 'messages', baseUrl: 'https://opencode.ai/inference/go/anthropic/v1' },
 }, {
  anthropic: {
   async stream(req, ctx) {
    capturedAnthropic = { req, ctx };
    return { content: 'ok', reasoning: '', toolCalls: [], finishReason: 'stop', usage: null };
   },
  },
 });
 assert.equal(anthRes.content, 'ok');
 assert.equal(capturedAnthropic.ctx.baseURL, 'https://opencode.ai/inference/go/anthropic');
 assert.equal(capturedAnthropic.ctx.defaultHeaders['x-opencode-session'], 'chat-42');
 assert.equal(capturedAnthropic.ctx.defaultHeaders['User-Agent'], OpenCode.USER_AGENT);
 assert.equal(capturedAnthropic.ctx.allowFallbacks, false);

 let capturedOpenAI = null;
 await OpenCode.stream({
  provider: 'opencode-go', key: 'oc_key', model: 'gpt-5',
  messages: [{ role: 'user', content: 'hi' }],
  route: { kind: 'responses', baseUrl: 'https://opencode.ai/inference/go/openai/v1' },
 }, {
  openai: {
   async stream(req, ctx) {
    capturedOpenAI = { req, ctx };
    return { content: 'ok', reasoning: '', toolCalls: [], finishReason: 'stop', usage: null };
   },
  },
 });
 assert.equal(capturedOpenAI.ctx.apiUrl, 'https://opencode.ai/inference/go/openai/v1');
 assert.match(capturedOpenAI.ctx.extraHeaders['x-opencode-session'], /^og-[0-9a-f]{24}$/);
 assert.equal(capturedOpenAI.ctx.extraHeaders['User-Agent'], OpenCode.USER_AGENT);

 // 5. Chat Completions SSE streaming (reasoning_content + tool calls + usage + 400 reasoning fallback)
 let chatAttempt = 0, chatReqHeaders = null, chatReqBody = null;
 await withServer(async (req, res) => {
  chatAttempt++;
  chatReqHeaders = req.headers;
  chatReqBody = await readBody(req);
  if (chatAttempt === 1 && chatReqBody.reasoning_effort) {
   res.writeHead(400, { 'content-type': 'application/json' });
   res.end(JSON.stringify({ error: { message: 'Unsupported parameter: reasoning_effort' } }));
   return;
  }
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  res.write(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'Thinking...' } }] })}\n\n`);
  res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Hello ' } }] })}\n\n`);
  res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'read_file', arguments: '{"path":' } }] } }] })}\n\n`);
  res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"a.txt"}' } }] }, finish_reason: 'tool_calls' }] })}\n\n`);
  res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 25, total_tokens: 125, prompt_tokens_details: { cached_tokens: 40 } } })}\n\n`);
  res.write('data: [DONE]\n\n');
  res.end();
 }, async origin => {
  const seen = [];
  const result = await OpenCode.stream({
   provider: 'opencode-go', key: 'oc_go_key', model: 'deepseek-v4.1-flash', session: 'sess-chat',
   thinking: 'switch', effort: 'high',
   messages: [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'Read a.txt' }],
   tools: [{ type: 'function', function: { name: 'read_file', description: 'Read', parameters: { type: 'object', properties: { path: { type: 'string' } } } } }],
   route: { kind: 'chat-completions', baseUrl: `${origin}/openai/v1`, reasoningField: 'reasoning_content' },
  }, { onEvent: e => seen.push(e) });
  assert.equal(chatAttempt, 2, 'retries once without rejected reasoning_effort');
  assert.equal(chatReqHeaders.authorization, 'Bearer oc_go_key');
  assert.equal(chatReqHeaders['x-opencode-session'], 'sess-chat');
  assert.match(chatReqHeaders['user-agent'], /^OpenGhost\/\S+ \(/, 'OpenCode asks clients to name themselves');
  assert.equal(chatReqBody.reasoning_effort, undefined);
  assert.equal(result.reasoning, 'Thinking...');
  assert.equal(result.content, 'Hello ');
  assert.equal(result.finishReason, 'tool_calls');
  assert.equal(result.toolCalls.length, 1);
  assert.equal(result.toolCalls[0].function.name, 'read_file');
  assert.equal(result.toolCalls[0].function.arguments, '{"path":"a.txt"}');
  assert.equal(result.usage.cached_tokens, 40);
  assert.equal(result.native.reasoning, 'Thinking...');
  assert.ok(seen.some(e => e.type === 'reasoning' && e.delta === 'Thinking...'));
  assert.ok(seen.some(e => e.type === 'activity' && e.calling === true));
 });

 // 6. Gemini `generate-content` SSE streaming (thought + text + functionCall + thoughtSignature + schema cleanup)
 let gemHeaders = null, gemBody = null;
 await withServer(async (req, res) => {
  gemHeaders = req.headers;
  gemBody = await readBody(req);
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ thought: true, text: 'Plan step 1' }] } }] })}\n\n`);
  res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Checking file.' }, { functionCall: { id: 'fc_9', name: 'list_dir', args: { dir: '.' } }, thoughtSignature: 'sig-abc' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 80, candidatesTokenCount: 15, thoughtsTokenCount: 10, totalTokenCount: 105, cachedContentTokenCount: 20 } })}\n\n`);
  res.end();
 }, async origin => {
  const result = await OpenCode.stream({
   provider: 'opencode', key: 'oc_gem_key', model: 'gemini-4-argon', session: 'sess-gem',
   thinking: 'levels', effort: 'high',
   messages: [{ role: 'system', content: 'Sys' }, { role: 'user', content: 'List dir' }],
   tools: [{ type: 'function', function: { name: 'list_dir', description: 'List', parameters: { $schema: 'http://json-schema.org/draft-07/schema#', type: 'object', additionalProperties: false, properties: { dir: { type: ['string', 'null'] } } } } }],
   route: { kind: 'generate-content', baseUrl: `${origin}/google/v1beta` },
  });
  assert.equal(gemHeaders['x-goog-api-key'], 'oc_gem_key');
  assert.equal(gemHeaders['x-opencode-session'], 'sess-gem');
  assert.equal(gemHeaders['user-agent'], OpenCode.USER_AGENT);
  assert.equal(gemBody.systemInstruction.parts[0].text, 'Sys');
  assert.deepEqual(gemBody.generationConfig.thinkingConfig, { includeThoughts: true, thinkingLevel: 'HIGH' });
  const params = gemBody.tools[0].functionDeclarations[0].parameters;
  assert.equal(params.$schema, undefined);
  assert.equal(params.additionalProperties, undefined);
  assert.equal(params.properties.dir.type, 'string');
  assert.equal(params.properties.dir.nullable, true);
  assert.equal(result.reasoning, 'Plan step 1');
  assert.equal(result.content, 'Checking file.');
  assert.equal(result.finishReason, 'tool_calls');
  assert.equal(result.toolCalls[0].id, 'fc_9');
  assert.equal(result.usage.completion_tokens, 25);
  assert.equal(result.usage.cached_tokens, 20);
  assert.equal(result.native.provider, 'opencode-gemini');
  assert.equal(result.native.parts.find(p => p.functionCall).thoughtSignature, 'sig-abc');

  // Verify round-trip of thoughtSignature & functionResponse on next turn
  const next = OpenCode.geminiConvert([
   { role: 'user', content: 'List dir' },
   { role: 'assistant', content: result.content, tool_calls: result.toolCalls, native: result.native },
   { role: 'tool', tool_call_id: 'fc_9', content: 'file1.js' },
  ], { model: 'gemini-4-argon' });
  assert.equal(next.contents[1].parts.find(p => p.functionCall).thoughtSignature, 'sig-abc');
  assert.equal(next.contents[2].parts[0].functionResponse.name, 'list_dir');
 });

 // 7. i18n parity for OpenCode keys across all 6 locales
 const I18n = loadI18n();
 const requiredKeys = ['usage.name.opencode-go', 'usage.name.opencode', 'settings.opencode-go.key', 'settings.opencode-go.hint', 'settings.opencode.key', 'settings.opencode.hint'];
 for (const lang of ['en', 'ru', 'uk', 'it', 'fr', 'pt', 'zh']) {
  I18n.set(lang);
  for (const key of requiredKeys) {
   assert.ok(I18n.has(key), `Missing ${key} in ${lang}`);
   assert.ok(I18n.t(key).trim().length > 0, `Empty ${key} in ${lang}`);
  }
 }

 console.log('opencode tests passed');
}

main().catch(err => { console.error(err); process.exit(1); });
