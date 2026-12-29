'use strict';

// Claude through the official Anthropic SDK with an API key. Anthropic doesn't let other apps use Claude Pro or Max subscriptions,
// so there is no sign-in here. The chat's history arrives in the Chat Completions shape and goes out as Messages API blocks.
const SDK = require('@anthropic-ai/sdk');
const { named } = require('./identity');

const Anthropic = SDK.default ?? SDK;
const NO_VISION = '[A picture was here, but the selected model can\'t see pictures]';
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MAX_OUTPUT = 64000;
// The Models API does not report Fast support yet. Keep this exception limited to the documented model versions.
const FAST_BETA = 'fast-mode-2026-02-01';
function fastOf(model, now = Date.now()) {
 const version = /^claude-opus-(5-5|5|4-8)(?:-\d{8})?$/.exec(model.id || '')?.[1];
 if (!version || (version === '4-8' && now >= Date.parse('2026-11-30T00:00:00Z'))) return { fast: false };
 return { fast: true, fastBeta: version === '5-5' ? '' : FAST_BETA };
}
const BUDGET = { low: 4096, high: 16000 };
// With a policy decline the server hands the turn to another model instead of stopping, where the model takes this.
const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
const FINISH = { end_turn: 'stop', tool_use: 'tool_calls', max_tokens: 'length', refusal: 'content_filter', pause_turn: 'stop', stop_sequence: 'stop' };

// Models, windows and thinking capabilities come from the Models API. Fast is the documented-version exception
// above because that capability is not reported there yet. The optional fallback/quiet compatibility below is learned
// from standard-speed requests; a Fast refusal must never change thinking capabilities.
const refuses = { fallbacks: new Set(), quiet: new Set(), ttl: new Set() };

// Retries of a dropped connection are the app's own, with one pause for every provider. What stays here is the second
// ask without an extra the model turned down, further down.
// The library would name itself in the User-Agent; the app names itself instead (identity.js).
const client = ({ key, baseURL, defaultHeaders }) => new Anthropic({ apiKey: key, baseURL, defaultHeaders: { ...named(), ...defaultHeaders }, maxRetries: 0 });

// Everything the chat needs about a model comes from the Models API: name, window, vision and the effort levels it takes.
function describe(model) {
 const caps = model.capabilities || {};
 const levels = EFFORT_LEVELS.filter(level => caps.effort?.[level]?.supported);
 const adaptive = !!caps.thinking?.types?.adaptive?.supported;
 const budget = !!caps.thinking?.types?.enabled?.supported;
 let efforts = ['none'], thinking = 'none';
 if (adaptive) {
  thinking = 'adaptive';
  efforts = [...(refuses.quiet.has(model.id) ? [] : ['none']), ...(levels.length ? levels : ['high'])];
 } else if (budget) {
  thinking = 'budget';
  efforts = ['none', 'low', 'high'];
 }
 return {
  id: `anthropic:${model.id}`,
  provider: 'anthropic',
  api: model.id,
  name: model.display_name || model.id,
  context: model.max_input_tokens || 200000,
  output: model.max_tokens || MAX_OUTPUT,
  vision: !!caps.image_input?.supported,
  efforts,
  defaultEffort: efforts.includes('high') ? 'high' : efforts[efforts.length - 1],
  thinking,
  ...fastOf(model),
 };
}

const released = model => Date.parse(model.created_at) || 0;

// Every model the key can use, the newest first, as the Models API lists them, none left out. A model Anthropic
// releases tomorrow is in the list the next time it is read. A model the user named by hand that the list does not
// hold is asked about by its ID; one Anthropic tells nothing of is still offered, as a model that only writes.
async function models(request) {
 const all = [];
 for await (const model of client(request).models.list({ limit: 1000 })) all.push(model);
 const listed = all.sort((a, b) => released(b) - released(a)).map(describe), have = new Set(listed.map(model => model.api));
 const named = [...new Set(request.names || [])].filter(id => !have.has(id));
 const hand = await Promise.all(named.map(id => client(request).models.retrieve(id).catch(() => ({ id, display_name: id })).then(describe)));
 return [...listed, ...hand];
}

const text = content => typeof content === 'string' ? content : (content || []).filter(part => part.type === 'text').map(part => part.text).join('\n');

function image(url, vision) {
 const match = /^data:([^;,]+);base64,(.*)$/s.exec(url || '');
 if (!vision || !match || !IMAGE_TYPES.has(match[1])) return { type: 'text', text: NO_VISION };
 return { type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } };
}

function user(content, vision) {
 const blocks = typeof content === 'string' ? [{ type: 'text', text: content }]
  : (content || []).map(part => part.type === 'image_url' ? image(part.image_url.url, vision) : { type: 'text', text: part.text || '' });
 const kept = blocks.filter(block => block.type !== 'text' || block.text.trim());
 return kept.length ? kept : [{ type: 'text', text: '…' }];
}

function input(value) {
 try { return JSON.parse(value || '{}') || {}; } catch { return {}; }
}

// Claude keeps a request in its cache up to the places marked for it, and reads the cache only at a place an earlier
// request marked. Three places are marked by hand: the end of the system prompt's first part, which every chat shares,
// the end of the whole system prompt, and the message the request before ended with (`cache` on it). The end of the
// request itself is marked by the API, see `stream`. Thinking blocks and empty text can't carry a mark.
// The marks ask for an hour: writing costs 2 times the input instead of 1.25, but a chat is often left for more than five
// minutes, and one such pause would have it all written again. A helper works without a pause and nobody comes back to
// it (`nonstop`), so only its instructions, shared with its chat, are kept for the hour, and its own steps for five
// minutes. Longer-lived marks must come first, and they do. An endpoint or a model that rejects `ttl` gets the 5m marks.
const CACHE_1H = { type: 'ephemeral', ttl: '1h' };
const CACHE_5M = { type: 'ephemeral' };
const MARKABLE = new Set(['text', 'image', 'tool_use', 'tool_result', 'document']);

function marked(blocks, cache = CACHE_1H) {
 const at = blocks.findLastIndex(block => MARKABLE.has(block.type) && (block.type !== 'text' || block.text));
 return at < 0 ? blocks : blocks.with(at, { ...blocks[at], cache_control: cache });
}

function blocksOf(message, vision) {
 if (message.role === 'tool') return [{ type: 'tool_result', tool_use_id: message.tool_call_id, content: message.content || '…' }];
 if (message.role !== 'assistant') return user(message.content, vision);
 if (message.native?.provider === 'anthropic') return message.native.content;
 const blocks = message.content?.trim() ? [{ type: 'text', text: message.content }] : [];
 for (const call of message.tool_calls || []) blocks.push({ type: 'tool_use', id: call.id, name: call.function.name, input: input(call.function.arguments) });
 return blocks;
}

// Consecutive turns of one role merge, so tool results, pictures from tools and queued messages share one user turn, results first.
// The system prompt comes back as its parts, in order.
// `cache`: the mark for a message the request before ended with.
function convert(messages, vision, cache = CACHE_1H) {
 const system = [], out = [];
 for (const message of messages) {
  if (message.role === 'system') { system.push(text(message.content)); continue; }
  const role = message.role === 'assistant' ? 'assistant' : 'user';
  const blocks = message.cache ? marked(blocksOf(message, vision), cache) : blocksOf(message, vision);
  if (!blocks.length) continue;
  const last = out[out.length - 1];
  if (last?.role === role) last.content.push(...blocks);
  else out.push({ role, content: [...blocks] });
 }
 return { system: system.filter(Boolean), messages: out };
}

// `quiet`: the model may be asked to answer without thinking. One that can't thinks as little as it is able to instead.
function thinking({ thinking: mode, effort }, quiet = true) {
 if (mode === 'adaptive') {
  if (effort === 'none' && quiet) return { thinking: { type: 'disabled' } };
  return { thinking: { type: 'adaptive', display: 'summarized' }, output_config: { effort: effort === 'none' ? 'low' : effort } };
 }
 if (mode === 'budget' && BUDGET[effort]) return { thinking: { type: 'enabled', budget_tokens: BUDGET[effort] } };
 return {};
}

// A reply as it goes back without its thinking: Claude's own blocks lose their thinking and redacted thinking, the rest
// (text, tool calls) stays as it was.
function unthought(message) {
 if (message.role !== 'assistant' || message.native?.provider !== 'anthropic') return message;
 const content = message.native.content.filter(block => block.type !== 'thinking' && block.type !== 'redacted_thinking');
 return { ...message, native: { ...message.native, content } };
}

// After a fallback mid-answer only the text before the last switch point is echoed back, together with everything after it.
function echo(content) {
 const last = content.map(block => block.type).lastIndexOf('fallback');
 if (last < 0) return content;
 return [...content.slice(0, last).filter(block => block.type === 'text'), ...content.slice(last + 1)];
}

function problem(cause) {
 if (cause instanceof SDK.APIUserAbortError || cause?.name === 'AbortError') return Object.assign(new Error('Aborted'), { name: 'AbortError' });
 if (cause instanceof SDK.APIConnectionError) return Object.assign(new Error('network'), { status: 0, code: 'network' });
 if (cause instanceof SDK.APIError) {
  const detail = cause.error?.error?.message || cause.message || '';
  return Object.assign(new Error(detail || `Anthropic returned error ${cause.status}`), { status: cause.status || 0, code: cause.error?.error?.type || '' });
 }
 return cause instanceof Error ? cause : new Error(String(cause));
}

// What goes to the Messages API. A request nothing follows (`once`: a summary, a chat's name) asks for no cache at all:
// writing one costs more than plain input, and nobody would read it. A request beside the chat (`aside`: a prediction
// of the user's next message) is the chat's own with a word added: it reads the chat's cache at the marks the chat set
// and writes none at its own end, which no request will ever start with.
function build(request, quiet = true, longCache = true) {
 const { model, vision = true, messages, tools, maxTokens, output, once = false, aside = false, nonstop = false } = request;
 const cache = longCache ? CACHE_1H : CACHE_5M, steps = nonstop ? CACHE_5M : cache;
 const { system, messages: history } = convert(once ? messages.map(({ cache: _drop, ...message }) => message) : messages, vision, steps);
 const params = {
  model,
  max_tokens: Math.min(maxTokens || MAX_OUTPUT, output || MAX_OUTPUT),
  messages: history,
  ...thinking(request, quiet),
 };
 if (request.fast === true && request.speed === 'fast') params.speed = 'fast';
 if (system.length) params.system = system.map((part, k) => ({ type: 'text', text: part, ...(!once && (k === 0 || k === system.length - 1) ? { cache_control: cache } : {}) }));
 // The mark at the end of the request: the API puts it on the last block and moves it on as the chat grows.
 if (!once && !aside) params.cache_control = steps;
 if (tools?.length) params.tools = tools.map(tool => ({ name: tool.function.name, description: tool.function.description, input_schema: tool.function.parameters, eager_input_streaming: true }));
 return params;
}

// A request the API turned down before it answered anything, for something in the request itself rather than the key,
// the account or the load: the same request without an extra may still go through.
const declined = cause => cause instanceof SDK.APIError && cause.status >= 400 && cause.status < 500 && ![401, 403, 408, 409, 429].includes(cause.status);

async function stream(request, { signal, onEvent = () => {}, baseURL, defaultHeaders, allowFallbacks = true } = {}) {
 const { key, model } = request;
 const api = client({ key, baseURL, defaultHeaders });
 let content = '', blocks = 0, began = false;
 const send = ({ fallbacks, quiet, ttl }) => {
  const params = build(request, quiet, ttl);
  const betas = [...(fallbacks ? FALLBACK.betas : []), ...(params.speed === 'fast' && request.fastBeta ? [request.fastBeta] : [])];
  const live = betas.length ? api.beta.messages.stream({ ...params, ...(fallbacks ? { fallbacks: FALLBACK.fallbacks } : {}), betas: [...new Set(betas)] }, { signal }) : api.messages.stream(params, { signal });
  live.on('streamEvent', event => {
   began = true;
   if (event.type === 'content_block_start' && ['tool_use', 'thinking', 'redacted_thinking'].includes(event.content_block?.type)
    || event.type === 'content_block_delta' && ['input_json_delta', 'thinking_delta', 'signature_delta'].includes(event.delta?.type)) onEvent({ type: 'activity', calling: event.content_block?.type === 'tool_use' || event.delta?.type === 'input_json_delta' });
   // Text blocks after the first one start a new paragraph, the same as they are stored.
   if (event.type === 'content_block_start' && event.content_block?.type === 'text' && blocks++ && content) {
    content += '\n\n';
    onEvent({ type: 'content', delta: '\n\n' });
   }
  });
  live.on('text', delta => { content += delta; onEvent({ type: 'content', delta }); });
  live.on('thinking', delta => onEvent({ type: 'reasoning', delta }));
  return live.finalMessage();
 };
 // The request goes with the extras the model is not known to turn down. Turned down, it goes again without one of them,
 // the fallback first; the extra dropped last before it went through is the one the model doesn't take.
 const ttlKey = `${baseURL || ''}\n${model}`;
 const extras = { fallbacks: allowFallbacks && !request.once && !refuses.fallbacks.has(model), quiet: !refuses.quiet.has(model), ttl: !request.once && !refuses.ttl.has(ttlKey) };
 const asksQuiet = request.thinking === 'adaptive' && request.effort === 'none';
 let message, dropped = '', unbound = false;
 for (;;) {
  try {
   message = await send(extras);
   break;
  } catch (cause) {
   const fastRequest = request.fast === true && request.speed === 'fast';
   const detail = cause.error?.error?.message || cause.message || '';
   // A signed thinking block the API holds bound to a history that has since changed: the history goes once more with
   // the thinking taken out of every earlier reply (their text and tool calls stay), as the API's own docs recover it.
   if (!began && !unbound && /bound to a different conversation/i.test(detail)) {
    unbound = true;
    request = { ...request, messages: request.messages.map(unthought) };
    continue;
   }
   // If an endpoint or older model rejects the 1h cache TTL, drop only `ttl` to standard 5m ephemeral and retry once.
   if (!began && declined(cause) && extras.ttl && /\bttl\b|cache_control|ephemeral/i.test(detail) && !/speed|fast/i.test(detail)) {
    extras.ttl = false;
    refuses.ttl.add(ttlKey);
    continue;
   }
   const extra = began || !declined(cause) ? '' : fastRequest
    ? (extras.fallbacks && /fallback/i.test(detail) && !/speed|fast/i.test(detail) ? 'fallbacks' : '')
    : extras.fallbacks ? 'fallbacks' : extras.quiet && asksQuiet ? 'quiet' : '';
   if (!extra) throw problem(cause);
   extras[extra] = false;
   dropped = extra;
  }
 }
 if (dropped) refuses[dropped].add(model);
 let kept = echo(message.content || []);
 // A tool input cut off at max_tokens or by a refusal is never run, and never echoed back.
 if (message.stop_reason === 'max_tokens' || message.stop_reason === 'refusal') kept = kept.filter(block => block.type !== 'tool_use');
 const usage = message.usage || {};
 const prompt = (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0);
 return {
  content,
  reasoning: kept.filter(block => block.type === 'thinking').map(block => block.thinking).join('\n\n'),
  toolCalls: kept.filter(block => block.type === 'tool_use').map(block => ({ id: block.id, type: 'function', function: { name: block.name, arguments: JSON.stringify(block.input ?? {}) } })),
  finishReason: FINISH[message.stop_reason] || message.stop_reason || 'stop',
  usage: { prompt_tokens: prompt, completion_tokens: usage.output_tokens || 0, total_tokens: prompt + (usage.output_tokens || 0), cached_tokens: usage.cache_read_input_tokens || 0, written_tokens: usage.cache_creation_input_tokens || 0 },
  ...(typeof usage.speed === 'string' ? { speed: usage.speed } : {}),
  native: { provider: 'anthropic', content: kept.filter(block => block.type !== 'fallback') },
  // The model turned out unable to answer without thinking: its list of effort levels is to be read again.
  ...(dropped === 'quiet' ? { stale: true } : {}),
 };
}

// The size of a request as Anthropic itself counts it, free of charge and apart from the limits of the chat's own requests.
// The app waits for it before a reply, so not for long.
async function count(request, { baseURL } = {}) {
 const { model, system, messages, tools, thinking: think } = build({ ...request, once: true });
 const told = await client({ ...request, baseURL }).messages.countTokens({ model, messages, ...(system ? { system } : {}), ...(tools ? { tools } : {}), ...(think ? { thinking: think } : {}) }, { timeout: 5000 });
 return Number(told.input_tokens) || 0;
}

module.exports = { models, stream, count, convert, build, describe, fastOf };
