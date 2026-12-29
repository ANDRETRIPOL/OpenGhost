'use strict';

// OpenCode: both OpenCode Go (monthly subscription, `/inference/go/...`) and OpenCode API (pay-as-you-go balance, `/inference/...`).
// Free/Zen `-free` models are excluded; every paid chat model is routed through the protocol OpenCode lists for it:
// Anthropic Messages (`messages`), OpenAI Responses (`responses`), OpenAI-compatible Chat Completions (`chat-completions`),
// or Google Gemini (`generate-content`). OpenCode Go requires an `x-opencode-session` header on every request.
const crypto = require('node:crypto');
const os = require('node:os');
const Anthropic = require('./anthropic');
const OpenAI = require('./openai');
const Videos = require('./videos');

const ORIGIN = 'https://opencode.ai';
const NO_VISION = '[A picture was here, but the selected model can\'t see pictures]';
const LEVELS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
const PROTOCOL_ORDER = ['messages', 'responses', 'chat-completions', 'generate-content'];
const CHAT_FINISH = new Set(['stop', 'tool_calls', 'length', 'content_filter']);
const GEMINI_FINISH = { STOP: 'stop', MAX_TOKENS: 'length', SAFETY: 'content_filter', RECITATION: 'content_filter', BLOCKLIST: 'content_filter', PROHIBITED_CONTENT: 'content_filter', SPII: 'content_filter' };
const GROUPS = {
 alibaba: 'Qwen', qwen: 'Qwen', anthropic: 'Anthropic', deepseek: 'DeepSeek', google: 'Google',
 meituan: 'Meituan', meta: 'Meta', minimax: 'MiniMax', mistral: 'Mistral', moonshotai: 'Moonshot',
 kimi: 'Moonshot', openai: 'OpenAI', tencent: 'Tencent', xai: 'xAI', xiaomi: 'Xiaomi',
 zhipuai: 'Z.AI', zai: 'Z.AI', 'z-ai': 'Z.AI',
};

const error = (message, status = 0, code = '') => Object.assign(new Error(message), { status, code });
const isGo = provider => provider === 'opencode-go';
const titled = slug => String(slug || '').split(/[-_]/).filter(Boolean).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
const routeCache = new Map();
// OpenCode asks a client to name itself in User-Agent rather than send an SDK's or an HTTP library's name
// (opencode.ai/docs/go). Every request to it, the SDK routes included, goes out as OpenGhost.
const USER_AGENT = (() => {
 let version = '';
 try { version = require('../package.json').version || ''; } catch {}
 return `OpenGhost/${version || '0'} (${os.platform()} ${os.release()}; ${os.arch()})`;
})();
const named = headers => ({ ...headers, 'User-Agent': USER_AGENT });

function groupOf(model) {
 const prefix = String(model.canonical_id || '').split('/')[0].toLowerCase();
 if (!prefix) return 'OpenCode';
 return GROUPS[prefix] || titled(prefix);
}

// Excludes `-free` / zero-price models and non-chat entries (embeddings, images, videos, live, etc.).
function isPaidChat(model) {
 if (!model?.id || model.type !== 'chat') return false;
 if (/-free$/i.test(model.id)) return false;
 const inputPrice = model.cost?.text?.input?.price;
 if (inputPrice !== undefined && Number(inputPrice) === 0) return false;
 return true;
}

// Picks the best supported protocol OpenCode advertises for a model.
function pickRoute(model) {
 const api = model?.api;
 if (!api || typeof api !== 'object') return null;
 const order = model.recommended_api && PROTOCOL_ORDER.includes(model.recommended_api)
  ? [model.recommended_api, ...PROTOCOL_ORDER.filter(kind => kind !== model.recommended_api)]
  : PROTOCOL_ORDER;
 for (const kind of order) {
  const entry = api[kind];
  if (entry?.base_url) {
   return {
    kind,
    baseUrl: String(entry.base_url).replace(/\/+$/, ''),
    ...(entry.compatibility?.reasoning_field ? { reasoningField: entry.compatibility.reasoning_field } : {}),
   };
  }
 }
 return null;
}

// Converts OpenCode per-1M-token USD pricing into OpenGhost's per-token price & step structure (economy.js).
function pricingOf(cost) {
 const input = cost?.text?.input, output = cost?.text?.output;
 const toToken = value => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n / 1e6 : undefined;
 };
 const baseIn = toToken(input?.price);
 if (baseIn === undefined) return { steps: [], price: null };
 const base = {
  in: baseIn,
  hit: toToken(input?.cache?.read),
  write: toToken(input?.cache?.write),
  out: toToken(output?.price),
 };
 const overrides = new Map();
 for (const item of Array.isArray(input?.overrides) ? input.overrides : []) {
  const at = Number(item?.when?.context?.gt);
  if (!(at > 0) || !Number.isFinite(at)) continue;
  const key = Math.round(at);
  overrides.set(key, { at: key, in: toToken(item.price), hit: toToken(item.cache?.read), write: toToken(item.cache?.write) });
 }
 for (const item of Array.isArray(output?.overrides) ? output.overrides : []) {
  const at = Number(item?.when?.context?.gt);
  if (!(at > 0) || !Number.isFinite(at)) continue;
  const key = Math.round(at);
  const existing = overrides.get(key) || { at: key };
  existing.out = toToken(item.price);
  overrides.set(key, existing);
 }
 const over = [...overrides.values()].sort((a, b) => a.at - b.at);
 const steps = over.filter(item => item.in === undefined || item.in > base.in).map(item => item.at);
 return { steps, price: { ...base, over } };
}

function effortsOf(model, routeKind) {
 const r = model.capabilities?.reasoning;
 if (!r?.supported) return { efforts: ['none'], defaultEffort: 'none', thinking: 'none' };
 const raw = Array.isArray(r.effort) ? r.effort.filter(level => typeof level === 'string' && level) : [];
 const ordered = raw.length
  ? [...LEVELS.filter(level => raw.includes(level)), ...raw.filter(level => !LEVELS.includes(level))]
  : [];
 const toggle = r.toggle === true;
 if (routeKind === 'messages') {
  if (ordered.length) {
   const efforts = [...(toggle && !ordered.includes('none') ? ['none'] : []), ...ordered];
   return { efforts, defaultEffort: efforts.includes('high') ? 'high' : efforts[efforts.length - 1], thinking: 'adaptive' };
  }
  return { efforts: ['none', 'low', 'high'], defaultEffort: 'high', thinking: 'budget' };
 }
 const levels = ordered.length ? ordered : ['low', 'medium', 'high'];
 const ownOff = toggle && !levels.includes('none');
 const efforts = ownOff ? ['none', ...levels] : levels;
 const defaultEffort = efforts.includes('medium') ? 'medium' : efforts.includes('high') ? 'high' : efforts[efforts.length - 1];
 return { efforts, defaultEffort, thinking: ordered.length ? (ownOff ? 'switch' : 'levels') : 'toggle' };
}

function describe(provider, model) {
 const route = pickRoute(model);
 if (!route) return null;
 const inputs = Array.isArray(model.modalities?.input) ? model.modalities.input : [];
 const videos = inputs.map(String).filter(item => item.startsWith('video/'));
 const caps = model.capabilities || {};
 const { steps, price } = isGo(provider) ? { steps: [], price: null } : pricingOf(model.cost);
 const context = Number(model.limit?.input) || Number(model.limit?.context) || 0;
 const output = Number(model.limit?.output) || 0;
 const fast = Array.isArray(caps.service_tier) && caps.service_tier.includes('priority');
 const described = {
  id: `${provider}:${model.id}`,
  provider,
  api: model.id,
  name: model.name || model.id,
  group: groupOf(model),
  context,
  output,
  vision: inputs.some(item => String(item).startsWith('image/')),
  // The kinds of video it takes, by name. Only on the two ways of asking whose shape for a video is known.
  ...(videos.length && ['chat-completions', 'generate-content'].includes(route.kind) ? { video: { types: videos } } : {}),
  tools: caps.tools?.supported !== false,
  fast,
  ...(steps.length ? { steps } : {}),
  ...(price ? { price } : {}),
  ...effortsOf(model, route.kind),
  route,
 };
 routeCache.set(`${provider}:${model.id}`, route);
 return described;
}

function described(provider, list) {
 return (Array.isArray(list) ? list : [])
  .filter(isPaidChat)
  .map(model => describe(provider, model))
  .filter(Boolean);
}

async function failure(response, label = 'OpenCode') {
 let detail = '', code = '';
 try {
  const body = await response.json();
  detail = body.error?.message || body.message || (typeof body._tag === 'string' && body._tag !== 'Unauthorized' ? body._tag : '') || '';
  code = String(body.error?.code || body.error?.type || body._tag || '');
 } catch {}
 return error(detail || `${label} returned error ${response.status}`, response.status, code);
}

async function safeFetch(url, options) {
 try {
  return await fetch(url, { ...options, headers: named(options?.headers) });
 } catch (cause) {
  if (cause?.name === 'AbortError') throw cause;
  throw error('network', 0, 'network');
 }
}

// Validates the API key before returning the public catalog.
// - OpenCode Go checks `/inference/go/v1/usage` (fallback `/zen/go/v1/usage`, then `/console/api/v1/models` on 404).
// - OpenCode API checks `/console/api/v1/models`.
async function verifyKey(provider, key, origin = ORIGIN) {
 if (!key) throw error(`${isGo(provider) ? 'OpenCode Go' : 'OpenCode'} API key is missing`, 401, 'unauthorized');
 const headers = { Authorization: `Bearer ${key}` };
 const checks = isGo(provider)
  ? [`${origin}/inference/go/v1/usage`, `${origin}/zen/go/v1/usage`, `${origin}/console/api/v1/models`]
  : [`${origin}/console/api/v1/models`];
 const label = isGo(provider) ? 'OpenCode Go' : 'OpenCode';
 for (let i = 0; i < checks.length; i++) {
  const response = await safeFetch(checks[i], { headers });
  if (response.ok) return response;
  if (response.status === 404 && i < checks.length - 1) continue;
  const problem = await failure(response, label);
  if (isGo(provider) && (response.status === 402 || response.status === 403) && !problem.message) {
   throw error('OpenCode Go subscription is required for this key', response.status, problem.code || 'subscription_required');
  }
  throw problem;
 }
 return null;
}

async function fetchCatalog(provider, origin = ORIGIN) {
 const url = isGo(provider) ? `${origin}/inference/go/v1/models` : `${origin}/inference/v1/models`;
 const response = await safeFetch(url);
 if (!response.ok) throw await failure(response, isGo(provider) ? 'OpenCode Go' : 'OpenCode');
 const list = (await response.json())?.data;
 if (!Array.isArray(list)) throw error('OpenCode sent no list of models');
 return described(provider, list);
}

async function models({ provider = 'opencode', key }, { origin = ORIGIN } = {}) {
 await verifyKey(provider, key, origin);
 return fetchCatalog(provider, origin);
}

async function account({ provider, key }, { origin = ORIGIN } = {}) {
 if (!isGo(provider) || !key) return null;
 for (const url of [`${origin}/inference/go/v1/usage`, `${origin}/zen/go/v1/usage`]) {
  const response = await safeFetch(url, { headers: { Authorization: `Bearer ${key}` } }).catch(() => null);
  if (!response) return null;
  if (response.status === 404) continue;
  if (!response.ok) return null;
  try {
   return await response.json();
  } catch {
   return null;
  }
 }
 return null;
}

// OpenCode Go rejects requests without `x-opencode-session`. Derive a deterministic fallback from the chat if absent.
function sessionIdOf(request) {
 if (typeof request.session === 'string' && request.session.trim()) return request.session.trim();
 const seed = JSON.stringify((request.messages || []).slice(0, 2));
 return `og-${crypto.createHash('sha256').update(`${request.provider}:${request.model}:${seed}`).digest('hex').slice(0, 24)}`;
}

async function resolveRoute(request, origin = ORIGIN) {
 if (request.route?.kind && request.route?.baseUrl) return request.route;
 const key = `${request.provider}:${request.model}`;
 if (routeCache.has(key)) return routeCache.get(key);
 await fetchCatalog(request.provider, origin).catch(() => null);
 if (routeCache.has(key)) return routeCache.get(key);
 // Safe fallback if a model was removed from the catalog while a chat is open.
 const base = isGo(request.provider) ? `${origin}/inference/go` : `${origin}/inference`;
 if (/^claude-/i.test(request.model)) return { kind: 'messages', baseUrl: `${base}/anthropic/v1` };
 if (/^gemini-/i.test(request.model)) return { kind: 'generate-content', baseUrl: `${base}/google/v1beta` };
 if (/^(gpt-|o\d|grok-)/i.test(request.model)) return { kind: 'responses', baseUrl: `${base}/openai/v1` };
 return { kind: 'chat-completions', baseUrl: `${base}/openai/v1`, reasoningField: 'reasoning_content' };
}

// ---- OpenAI-compatible Chat Completions SSE adapter

const textOf = content => typeof content === 'string' ? content : (content || []).filter(part => part.type === 'text').map(part => part.text).join('\n');

function chatParts(content, vision) {
 if (!Array.isArray(content)) return content || '';
 return content.map(part => part.type === 'video_url' ? { type: 'video_url', video_url: { url: part.video_url.url } } : part.type !== 'image_url' ? { type: 'text', text: part.text || '' }
  : vision ? { type: 'image_url', image_url: { url: part.image_url.url } } : { type: 'text', text: NO_VISION });
}

function chatConvert(messages, { provider, model, vision = true, reasoningField = 'reasoning_content' } = {}) {
 const lead = messages.findIndex(message => message.role !== 'system'), count = lead < 0 ? messages.length : lead;
 const system = messages.slice(0, count).map(message => textOf(message.content)).filter(Boolean), out = [];
 if (system.length) out.push({ role: 'system', content: system.join('\n\n') });
 for (const message of messages.slice(count)) {
  if (message.role === 'tool') {
   out.push({ role: 'tool', tool_call_id: message.tool_call_id, content: message.content || '' });
  } else if (message.role === 'assistant') {
   const calls = (message.tool_calls || []).map(call => ({ id: call.id, type: 'function', function: { name: call.function.name, arguments: call.function.arguments || '{}' } }));
   const entry = { role: 'assistant', content: message.content || (calls.length ? null : '') };
   if (calls.length) entry.tool_calls = calls;
   if (message.native?.provider === provider && message.native.model === model && message.native.reasoning) {
    entry[reasoningField] = message.native.reasoning;
   }
   out.push(entry);
  } else {
   out.push({ role: message.role === 'system' ? 'system' : 'user', content: chatParts(message.content, vision) });
  }
 }
 return out;
}

const STREAM_DONE = Symbol('stream done');
async function* sseEvents(body) {
 const decoder = new TextDecoder();
 let buffer = '';
 for await (const chunk of body) {
  buffer += decoder.decode(chunk, { stream: true });
  const lines = buffer.split('\n');
  buffer = lines.pop();
  for (const raw of lines) {
   const line = raw.trimEnd();
   if (!line.startsWith('data:')) continue;
   const data = line.slice(5).trim();
   if (data === '[DONE]') { yield STREAM_DONE; return; }
   if (!data) continue;
   let event;
   try { event = JSON.parse(data); } catch { continue; }
   yield event;
  }
 }
 const line = buffer.trimEnd();
 if (line.startsWith('data:')) {
  const data = line.slice(5).trim();
  if (data === '[DONE]') yield STREAM_DONE;
  else if (data) {
   try { yield JSON.parse(data); } catch {}
  }
 }
}

const refusedChat = { reasoning: new Set(), streamOptions: new Set() };

async function streamChatCompletions(request, route, { signal, onEvent = () => {}, sessionHeaders }) {
 const reasoningField = route.reasoningField || 'reasoning_content';
 const cacheKey = `${request.provider}:${request.model}`;
 const extras = {
  reasoning: !refusedChat.reasoning.has(cacheKey),
  streamOptions: !refusedChat.streamOptions.has(cacheKey),
 };
 const buildBody = () => {
  const body = {
   model: request.model,
   messages: chatConvert(request.messages, { provider: request.provider, model: request.model, vision: request.vision !== false, reasoningField }),
   stream: true,
  };
  if (extras.streamOptions) body.stream_options = { include_usage: true };
  if (extras.reasoning && request.thinking && request.thinking !== 'none') {
   if (request.effort && request.effort !== 'none') body.reasoning_effort = request.effort;
   else if (request.thinking === 'switch' || request.thinking === 'toggle') body.reasoning_effort = 'none';
  }
  if (request.maxTokens) body.max_tokens = request.output ? Math.min(request.maxTokens, request.output) : request.maxTokens;
  if (request.tools?.length) {
   body.tools = request.tools.map(tool => ({ type: 'function', function: { name: tool.function.name, description: tool.function.description, parameters: tool.function.parameters } }));
  }
  return body;
 };
 const headers = { Authorization: `Bearer ${request.key}`, 'Content-Type': 'application/json', Accept: 'text/event-stream', ...sessionHeaders };
 let response, dropped = '';
 for (;;) {
  const body = buildBody();
  response = await safeFetch(`${route.baseUrl}/chat/completions`, { method: 'POST', signal, headers, body: JSON.stringify(body) });
  if (response.ok) break;
  const problem = await failure(response, isGo(request.provider) ? 'OpenCode Go' : 'OpenCode');
  const drop = problem.status !== 400 ? ''
   : body.stream_options && /stream_options|include_usage/i.test(problem.message) ? 'streamOptions'
   : body.reasoning_effort !== undefined && /reason|effort|think/i.test(problem.message) ? 'reasoning' : '';
  if (!drop) throw problem;
  extras[drop] = false;
  dropped = drop;
 }
 if (dropped) refusedChat[dropped].add(cacheKey);
 const calls = [], result = { content: '', reasoning: '', toolCalls: [], finishReason: null, usage: null };
 let ended = false;
 try {
  for await (const event of sseEvents(response.body)) {
   if (event === STREAM_DONE) { ended = true; break; }
   if (event.error) throw error(event.error.message || 'OpenCode stopped the answer', Number(event.error.status || event.error.code) || 0, String(event.error.code || event.error.type || ''));
   if (event.usage) {
    const usage = event.usage, sent = usage.prompt_tokens_details || {};
    result.usage = {
     prompt_tokens: usage.prompt_tokens || 0,
     completion_tokens: usage.completion_tokens || 0,
     total_tokens: usage.total_tokens || (usage.prompt_tokens || 0) + (usage.completion_tokens || 0),
     cached_tokens: sent.cached_tokens ?? usage.prompt_cache_hit_tokens ?? 0,
     written_tokens: sent.cache_write_tokens || 0,
    };
   }
   const choice = event.choices?.[0];
   if (!choice) continue;
   const delta = choice.delta || {};
   const thought = typeof delta[reasoningField] === 'string' && delta[reasoningField]
    ? delta[reasoningField]
    : typeof delta.reasoning_content === 'string' && delta.reasoning_content
     ? delta.reasoning_content
     : typeof delta.reasoning === 'string' && delta.reasoning ? delta.reasoning : '';
   if (thought) {
    result.reasoning += thought;
    onEvent({ type: 'reasoning', delta: thought });
   }
   if (typeof delta.content === 'string' && delta.content) {
    result.content += delta.content;
    onEvent({ type: 'content', delta: delta.content });
   }
   for (const part of delta.tool_calls || []) {
    onEvent({ type: 'activity', calling: true });
    const last = calls.length - 1, fresh = part.id && last >= 0 && calls[last].id && calls[last].id !== part.id;
    const call = calls[part.index ?? (fresh ? last + 1 : Math.max(0, last))] ||= { id: '', type: 'function', function: { name: '', arguments: '' } };
    if (part.id) call.id = part.id;
    if (part.function?.name) call.function.name += part.function.name;
    if (part.function?.arguments) call.function.arguments += part.function.arguments;
   }
   if (choice.finish_reason) result.finishReason = choice.finish_reason;
  }
  if (!ended && !result.finishReason) throw error('OpenCode disconnected before completing the answer', 0, 'network');
 } catch (cause) {
  if (cause?.name === 'AbortError' || cause?.status !== undefined) throw cause;
  if (!result.finishReason) throw error('network', 0, 'network');
 }
 result.toolCalls = calls.filter(call => call?.function.name);
 if (result.finishReason === 'length') result.toolCalls = [];
 if (!CHAT_FINISH.has(result.finishReason)) result.finishReason = result.toolCalls.length ? 'tool_calls' : 'stop';
 if (result.reasoning && result.toolCalls.length) {
  result.native = { provider: request.provider, model: request.model, reasoning: result.reasoning };
 }
 return result;
}

// ---- Google Gemini (`generate-content`) SSE adapter

function parseArgs(value) {
 try {
  const parsed = JSON.parse(value || '{}');
  return parsed && typeof parsed === 'object' ? parsed : {};
 } catch {
  return {};
 }
}

// Removes JSON Schema keywords Gemini's OpenAPI-subset `parameters` rejects while keeping structure intact.
function cleanGeminiSchema(schema) {
 if (!schema || typeof schema !== 'object') return undefined;
 if (Array.isArray(schema)) return schema.map(cleanGeminiSchema);
 const out = {};
 for (const [key, value] of Object.entries(schema)) {
  if (key === '$schema' || key === 'additionalProperties' || key === '$defs' || key === 'definitions') continue;
  if (key === 'type' && Array.isArray(value)) {
   const main = value.find(item => item !== 'null') || 'string';
   out.type = main;
   if (value.includes('null')) out.nullable = true;
   continue;
  }
  if (key === 'properties' && value && typeof value === 'object') {
   out.properties = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cleanGeminiSchema(v)]));
   continue;
  }
  if (key === 'items') { out.items = cleanGeminiSchema(value); continue; }
  if ((key === 'anyOf' || key === 'oneOf') && Array.isArray(value)) {
   out.anyOf = value.map(cleanGeminiSchema);
   continue;
  }
  out[key] = value;
 }
 return out;
}

function geminiParts(content, vision) {
 if (typeof content === 'string') return content ? [{ text: content }] : [{ text: '…' }];
 const parts = [];
 for (const part of content || []) {
  if (part.type === 'image_url') {
   const match = /^data:([^;,]+);base64,(.*)$/s.exec(part.image_url?.url || '');
   if (vision && match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
   else parts.push({ text: NO_VISION });
  } else if (part.type === 'video_url') {
   const match = Videos.data(part.video_url?.url);
   if (match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
  } else if (part.text) {
   parts.push({ text: part.text });
  }
 }
 return parts.length ? parts : [{ text: '…' }];
}

function geminiConvert(messages, { model, vision = true } = {}) {
 const system = [], contents = [], toolNames = new Map();
 const pushTurn = (role, parts) => {
  if (!parts.length) return;
  const last = contents[contents.length - 1];
  if (last?.role === role) last.parts.push(...parts);
  else contents.push({ role, parts: [...parts] });
 };
 for (const message of messages) {
  if (message.role === 'system') {
   const t = textOf(message.content);
   if (t) system.push(t);
   continue;
  }
  if (message.role === 'assistant') {
   for (const call of message.tool_calls || []) if (call.id && call.function?.name) toolNames.set(call.id, call.function.name);
   if (message.native?.provider === 'opencode-gemini' && message.native.model === model && Array.isArray(message.native.parts) && message.native.parts.length) {
    pushTurn('model', message.native.parts);
    continue;
   }
   const parts = [];
   if (message.content) parts.push({ text: message.content });
   for (const call of message.tool_calls || []) {
    parts.push({ functionCall: { ...(call.id ? { id: call.id } : {}), name: call.function.name, args: parseArgs(call.function.arguments) } });
   }
   pushTurn('model', parts);
   continue;
  }
  if (message.role === 'tool') {
   const name = toolNames.get(message.tool_call_id) || 'tool';
   pushTurn('user', [{
    functionResponse: {
     ...(message.tool_call_id ? { id: message.tool_call_id } : {}),
     name,
     response: { result: message.content || '' },
    },
   }]);
   continue;
  }
  pushTurn('user', geminiParts(message.content, vision));
 }
 return { system: system.join('\n\n'), contents };
}

const refusedGeminiThinking = new Set();

async function streamGemini(request, route, { signal, onEvent = () => {}, sessionHeaders }) {
 const cacheKey = `${request.provider}:${request.model}`;
 let withThinking = !refusedGeminiThinking.has(cacheKey);
 const { system, contents } = geminiConvert(request.messages, { model: request.model, vision: request.vision !== false });
 const buildBody = () => {
  const body = { contents };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  const gen = {};
  if (request.maxTokens) gen.maxOutputTokens = request.output ? Math.min(request.maxTokens, request.output) : request.maxTokens;
  if (withThinking && request.thinking && request.thinking !== 'none') {
   if (request.effort && request.effort !== 'none') {
    gen.thinkingConfig = { includeThoughts: true, thinkingLevel: request.effort.toUpperCase() };
   } else if (request.thinking === 'switch' || request.thinking === 'toggle') {
    gen.thinkingConfig = { thinkingBudget: 0 };
   }
  }
  if (Object.keys(gen).length) body.generationConfig = gen;
  if (request.tools?.length) {
   body.tools = [{
    functionDeclarations: request.tools.map(tool => ({
     name: tool.function.name,
     description: tool.function.description || '',
     ...(tool.function.parameters ? { parameters: cleanGeminiSchema(tool.function.parameters) } : {}),
    })),
   }];
  }
  return body;
 };
 const url = `${route.baseUrl}/models/${encodeURIComponent(request.model)}:streamGenerateContent?alt=sse`;
 const headers = { 'x-goog-api-key': request.key, 'Content-Type': 'application/json', Accept: 'text/event-stream', ...sessionHeaders };
 let response, droppedThinking = false;
 for (;;) {
  const body = buildBody();
  response = await safeFetch(url, { method: 'POST', signal, headers, body: JSON.stringify(body) });
  if (response.ok) break;
  const problem = await failure(response, isGo(request.provider) ? 'OpenCode Go' : 'OpenCode');
  if (problem.status === 400 && body.generationConfig?.thinkingConfig && /think/i.test(problem.message)) {
   withThinking = false;
   droppedThinking = true;
   continue;
  }
  throw problem;
 }
 if (droppedThinking) refusedGeminiThinking.add(cacheKey);
 const result = { content: '', reasoning: '', toolCalls: [], finishReason: null, usage: null };
 const nativeParts = [];
 let callSeq = 0, rawFinish = '';
 const recordPart = part => {
  const last = nativeParts[nativeParts.length - 1];
  if (typeof part.text === 'string' && !part.thoughtSignature && last && typeof last.text === 'string' && !last.thoughtSignature && Boolean(last.thought) === Boolean(part.thought)) {
   last.text += part.text;
   return;
  }
  nativeParts.push({ ...part });
 };
 try {
  for await (const event of sseEvents(response.body)) {
   if (event === STREAM_DONE) break;
   if (event.error) throw error(event.error.message || 'OpenCode stopped the answer', Number(event.error.code) || 0, String(event.error.status || ''));
   if (event.usageMetadata) {
    const u = event.usageMetadata;
    const prompt = u.promptTokenCount || 0;
    const completion = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
    result.usage = {
     prompt_tokens: prompt,
     completion_tokens: completion,
     total_tokens: u.totalTokenCount || (prompt + completion),
     cached_tokens: u.cachedContentTokenCount || 0,
     written_tokens: 0,
    };
   }
   const candidate = event.candidates?.[0];
   if (!candidate) continue;
   for (const part of candidate.content?.parts || []) {
    recordPart(part);
    if (part.thought && typeof part.text === 'string' && part.text) {
     result.reasoning += part.text;
     onEvent({ type: 'reasoning', delta: part.text });
    } else if (typeof part.text === 'string' && part.text) {
     result.content += part.text;
     onEvent({ type: 'content', delta: part.text });
    } else if (part.functionCall?.name) {
     onEvent({ type: 'activity', calling: true });
     result.toolCalls.push({
      id: part.functionCall.id || `call_${++callSeq}`,
      type: 'function',
      function: { name: part.functionCall.name, arguments: JSON.stringify(part.functionCall.args ?? {}) },
     });
    }
   }
   if (candidate.finishReason) rawFinish = candidate.finishReason;
  }
  if (!rawFinish && !result.content && !result.toolCalls.length) {
   throw error('OpenCode disconnected before completing the answer', 0, 'network');
  }
 } catch (cause) {
  if (cause?.name === 'AbortError' || cause?.status !== undefined) throw cause;
  if (!rawFinish) throw error('network', 0, 'network');
 }
 const mapped = GEMINI_FINISH[rawFinish] || 'stop';
 if (mapped === 'length') result.toolCalls = [];
 result.finishReason = mapped === 'stop' && result.toolCalls.length ? 'tool_calls' : mapped;
 if (nativeParts.some(part => part.thoughtSignature || part.functionCall)) {
  result.native = { provider: 'opencode-gemini', model: request.model, parts: nativeParts };
 }
 return result;
}

async function stream(request, context = {}) {
 const origin = context.origin || ORIGIN;
 const route = await resolveRoute(request, origin);
 const sessionHeaders = named({ 'x-opencode-session': sessionIdOf(request) });
 if (route.kind === 'messages') {
  const baseURL = route.baseUrl.replace(/\/v1\/?$/, '');
  return (context.anthropic || Anthropic).stream(request, { ...context, baseURL, defaultHeaders: sessionHeaders, allowFallbacks: false });
 }
 if (route.kind === 'responses') {
  return (context.openai || OpenAI).stream(request, { ...context, apiUrl: route.baseUrl, extraHeaders: sessionHeaders });
 }
 if (route.kind === 'generate-content') {
  return streamGemini(request, route, { ...context, sessionHeaders });
 }
 return streamChatCompletions(request, route, { ...context, sessionHeaders });
}

module.exports = {
 models, account, stream, described, describe, pickRoute, pricingOf, isPaidChat,
 chatConvert, geminiConvert, cleanGeminiSchema, sessionIdOf, routeCache, USER_AGENT,
};
