'use strict';

// OpenAI through the Responses API: with an API key against api.openai.com, or with a ChatGPT sign-in against the Codex backend.
// The chat keeps its history in the Chat Completions shape; this module turns it into Responses input and the stream back into that shape.
const os = require('node:os');

const API_URL = 'https://api.openai.com/v1';
const CODEX_URL = 'https://chatgpt.com/backend-api/codex';
const NO_VISION = '[A picture was here, but the selected model can\'t see pictures]';
// The catalogue asks which version of Codex is asking and leaves out models too new for it. The app is not Codex and
// takes every model there is.
const CLIENT_VERSION = '99.0.0';
// What is taken of a model nothing more is known about: the window Codex itself works in, and the effort levels every
// reasoning model has.
const UNKNOWN = { context: 272000, efforts: ['low', 'medium', 'high'] };
// With names alone to go by: which of them are chat models. The rest of what a key lists draws, speaks, listens or
// counts, and can't hold a chat.
const NAMED = { chat: /^(gpt-\d|o\d|chatgpt-|ft:)/, other: /audio|realtime|image|tts|transcribe|search|embedding|moderation|instruct/ };
const error = (message, status = 0, code = '') => Object.assign(new Error(message), { status, code });

// No model is named in this file. OpenAI serves its own Codex a catalogue of the models an account can use, each with
// its name, its window, its effort levels and what it takes in, already picked and ordered for a model picker, and the
// same catalogue answers an API key. A model OpenAI adds, or takes away from a plan, is in or out of the list the next
// time it is read. The public /models only names models, so it says which of the catalogue's a key may use.
const levelsOf = entry => (entry.supported_reasoning_levels || []).map(level => typeof level === 'string' ? level : level?.effort).filter(Boolean);
// Ultra is no level a request carries: OpenAI's own Codex sends a model's Ultra as the level its catalogue names for work
// handed out to helpers (multi_agent_reasoning_effort), else as its Max, else as its highest other level, and lets the
// model hand work out on its own. The backend turns "ultra" itself down.
const ULTRA = 'ultra';
const PERSISTENT = 'persistent';
const NON_WIRE = new Set([ULTRA, PERSISTENT]);
const ultraOf = (entry, levels) => {
 if (!levels.includes(ULTRA)) return undefined;
 const named = entry.multi_agent_reasoning_effort;
 if (named && !NON_WIRE.has(named) && levels.includes(named)) return named;
 return levels.includes('max') ? 'max' : levels.filter(level => !NON_WIRE.has(level)).at(-1) || 'medium';
};
const offered = list => list.filter(entry => entry?.slug && entry.visibility === 'list').sort((a, b) => (a.priority ?? Infinity) - (b.priority ?? Infinity));

const describe = provider => entry => {
 const levels = levelsOf(entry), efforts = levels.length ? levels : UNKNOWN.efforts;
 return {
  id: `${provider}:${entry.slug}`,
  provider,
  api: entry.slug,
  name: entry.display_name || entry.slug,
  // The catalogue gives two windows: the one Codex works in unless told otherwise, and the most the model takes. The
  // app works in the whole of it.
  context: Number(entry.max_context_window) || Number(entry.context_window) || UNKNOWN.context,
  output: Number(entry.max_output_tokens) || Number(entry.max_completion_tokens) || 0,
  vision: !Array.isArray(entry.input_modalities) || entry.input_modalities.includes('image'),
  efforts,
  ultraEffort: ultraOf(entry, efforts),
  fast: (Array.isArray(entry.service_tiers) && entry.service_tiers.some(tier => ['priority', 'fast'].includes(typeof tier === 'string' ? tier : tier?.id))) || (Array.isArray(entry.additional_speed_tiers) && entry.additional_speed_tiers.includes('fast')),
  defaultEffort: efforts.includes(entry.default_reasoning_level) ? entry.default_reasoning_level : efforts.includes('medium') ? 'medium' : efforts[0],
 };
};

const client = version => ({ originator: 'openghost', 'User-Agent': `OpenGhost/${version} (${os.platform()} ${os.release()}; ${os.arch()})` });

// What the Codex backend wants of a signed-in ChatGPT account.
function signed(account, version) {
 const headers = { Authorization: `Bearer ${account.access}`, ...client(version) };
 if (account.account) headers['ChatGPT-Account-Id'] = account.account;
 if (account.residency) headers['x-openai-internal-codex-residency'] = account.residency;
 return headers;
}

// The catalogue is big and changes rarely: an unchanged one answers "not modified", and the copy kept here is used.
const catalogs = new Map();
// ChatGPT Codex turn-scoped sticky-routing token (x-codex-turn-state), kept only across tool continuations of one turn.
const turnStates = new Map();
function keepTurnState(session, entry) {
 if (!session) return;
 turnStates.delete(session);
 if (turnStates.size >= 64) turnStates.delete(turnStates.keys().next().value);
 turnStates.set(session, entry);
}

async function catalog(who, headers, codexUrl) {
 const had = catalogs.get(who);
 const response = await fetch(`${codexUrl}/models?client_version=${CLIENT_VERSION}`, { headers: { ...headers, ...(had ? { 'If-None-Match': had.etag } : {}) } });
 if (response.status === 304 && had) return had.models;
 if (!response.ok) throw await failure(response);
 const list = (await response.json()).models;
 if (!Array.isArray(list)) throw error('OpenAI sent no list of models');
 const etag = response.headers.get('etag');
 if (etag) catalogs.set(who, { etag, models: list });
 return list;
}

// A model only its name is known of: one the catalogue does not hold, or one the user wrote in by hand.
const title = id => id.replace(/^gpt/, 'GPT').replace(/-([a-z])/g, (match, letter) => `-${letter.toUpperCase()}`);
const byName = id => describe('openai')({ slug: id, display_name: /^ft:/.test(id) ? id : title(id) });
const chats = list => list.filter(item => NAMED.chat.test(item.id) && !NAMED.other.test(item.id)).sort((a, b) => (b.created || 0) - (a.created || 0));

// A key gets every chat model it may use: first the ones the catalogue describes, in the catalogue's order, then the
// others by their names, the newest first, then the ones the user named by hand that neither holds.
async function models({ provider, key, names = [] }, { chatgpt, version = '', apiUrl = API_URL, codexUrl = CODEX_URL } = {}) {
 if (provider === 'chatgpt') {
  const account = await chatgpt();
  return offered(await catalog(`chatgpt ${account.account || ''}`, signed(account, version), codexUrl)).map(describe('chatgpt'));
 }
 const response = await fetch(`${apiUrl}/models`, { headers: { Authorization: `Bearer ${key}` } });
 if (!response.ok) throw await failure(response);
 const usable = new Map(((await response.json()).data || []).map(item => [item.id, item]));
 const listed = await catalog(`key ${key}`, { Authorization: `Bearer ${key}`, ...client(version) }, codexUrl).catch(() => null);
 const rich = (listed || []).filter(entry => entry?.slug && entry.supported_in_api !== false && usable.has(entry.slug))
  .sort((a, b) => (a.visibility === 'list' ? 0 : 1) - (b.visibility === 'list' ? 0 : 1) || (a.priority ?? Infinity) - (b.priority ?? Infinity)).map(describe('openai'));
 // What the catalogue says is not for a key stays out, though the key's own list names it.
 const have = new Set([...rich.map(model => model.api), ...(listed || []).filter(entry => entry?.supported_in_api === false).map(entry => entry.slug)]);
 const rest = chats([...usable.values()]).filter(item => !have.has(item.id)).map(item => byName(item.id));
 for (const model of rest) have.add(model.api);
 const hand = [...new Set(names)].filter(id => !have.has(id)).map(byName);
 return [...rich, ...rest, ...hand];
}

const text = content => typeof content === 'string' ? content : (content || []).filter(part => part.type === 'text').map(part => part.text).join('\n');

function parts(content, vision) {
 if (typeof content === 'string') return [{ type: 'input_text', text: content }];
 return (content || []).map(part => part.type !== 'image_url' ? { type: 'input_text', text: part.text || '' }
  : vision ? { type: 'input_image', image_url: part.image_url.url, detail: 'auto' } : { type: 'input_text', text: NO_VISION });
}

// System messages become the instructions; a reply that came from OpenAI goes back as its own items, reasoning included.
// `native`: whose items those are, for another service that speaks the same API.
function convert(messages, vision, native = 'openai') {
 const instructions = [], input = [];
 for (const message of messages) {
  if (message.role === 'system') instructions.push(text(message.content));
  else if (message.role === 'tool') input.push({ type: 'function_call_output', call_id: message.tool_call_id, output: message.content || '' });
  else if (message.role === 'assistant' && message.native?.provider === native) input.push(...message.native.items);
  else if (message.role === 'assistant') {
   if (message.content) input.push({ role: 'assistant', content: [{ type: 'output_text', text: message.content }] });
   for (const call of message.tool_calls || []) input.push({ type: 'function_call', call_id: call.id, name: call.function.name, arguments: call.function.arguments || '{}' });
  } else input.push({ role: 'user', content: parts(message.content, vision) });
 }
 return { instructions: instructions.join('\n\n'), input };
}

// Items go back without their ids: with store off there is nothing on the server for an id to point at.
function keep(item) {
 if (item.type === 'reasoning') return { type: 'reasoning', summary: item.summary || [], encrypted_content: item.encrypted_content };
 if (item.type === 'function_call') return { type: 'function_call', call_id: item.call_id, name: item.name, arguments: item.arguments || '{}' };
 if (item.type === 'message') return { type: 'message', role: item.role || 'assistant', content: (item.content || []).filter(part => part.type === 'output_text').map(part => ({ type: 'output_text', text: part.text })) };
 return null;
}

async function failure(response, name = 'OpenAI') {
 let detail = '', code = '', param = '';
 try {
  const body = await response.json();
  detail = body.error?.message || (typeof body.error === 'string' ? body.error : '') || body.detail?.message || (typeof body.detail === 'string' ? body.detail : '') || body.message || '';
  code = body.error?.code || body.error?.type || body.detail?.code || (typeof body.error === 'string' && typeof body.code === 'string' ? body.code : '') || '';
  const field = body.error?.param ?? body.detail?.param;
  if (typeof field === 'string') param = field;
 } catch {}
 return Object.assign(error(detail || `${name} returned error ${response.status}`, response.status, code), { param });
}

// Only an explicit unsupported parameter permits request-local compatibility. A rejected effort value is an error,
// never evidence that this model (or another connection with the same name) has no reasoning controls.
function omitUnsupported(body, problem) {
 if (problem.status !== 400) return false;
 if (!['unsupported_parameter', 'unknown_parameter'].includes(problem.code)) return false;
 if (problem.param === 'reasoning' && body.reasoning) {
  delete body.reasoning;
  delete body.include;
 } else if (problem.param === 'reasoning.summary' && body.reasoning?.summary !== undefined) {
  delete body.reasoning.summary;
 } else if (/^include(?:\[\d+\])?$/.test(problem.param) && body.include) {
  delete body.include;
 } else return false; // In particular, never remove the selected reasoning.effort.
 return true;
}

// `alive` hears every piece the connection brings, signs of life included, which carry no event.
async function* events(body, alive = () => {}, name = 'OpenAI') {
 const decoder = new TextDecoder();
 let buffer = '';
 const dataOf = block => block.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
 alive();
 try {
  for await (const chunk of body) {
   alive();
   buffer = (buffer + decoder.decode(chunk, { stream: true })).replace(/\r\n/g, '\n');
   let at;
   while ((at = buffer.indexOf('\n\n')) >= 0) {
    const block = buffer.slice(0, at);
    buffer = buffer.slice(at + 2);
    const data = dataOf(block);
    if (data && data !== '[DONE]') yield JSON.parse(data);
   }
  }
  const data = dataOf(buffer + decoder.decode());
  if (data && data !== '[DONE]') yield JSON.parse(data);
 } catch (cause) {
  if (cause.name === 'AbortError' || cause.status !== undefined) throw cause;
  if (cause instanceof SyntaxError) throw error(`${name} sent an invalid stream event`, 0, 'protocol');
  throw error('network', 0, 'network');
 }
}

async function target({ provider, key, session, model, fast, speed }, { chatgpt, version, apiUrl = API_URL, codexUrl = CODEX_URL, extraHeaders }) {
 if (provider !== 'chatgpt') return { url: `${apiUrl}/responses`, headers: { Authorization: `Bearer ${key}`, ...extraHeaders } };
 const headers = signed(await chatgpt(), version);
 if (session) headers['session-id'] = session;
 // The subscription backend routes before reading inference parameters. This is a routing hint, not a client identity.
 if (typeof model === 'string' && /^[A-Za-z0-9._:/\[\]-]+$/.test(model)) headers['x-codex-routing-hint'] = `model=${model}${fast === true && speed === 'fast' ? ';tier=priority' : ''}`;
 return { url: `${codexUrl}/responses`, headers };
}

// How long a stream may bring nothing at all before its connection counts as lost. ChatGPT's backend sends a sign of
// life every 5 s while it has nothing else to send (an SSE comment), measured over 2,245 events of 25 answers in a row:
// the longest silence was 5.6 s, a model thinking at length included. Thirty seconds of nothing is six of them missed.
// For an API key the app has no measure of its own and takes the one OpenAI's Codex takes for any stream: five minutes.
const QUIET = { chatgpt: 30000, other: 300000 };
const PERSISTENT_QUIET = 120000;

// `context.service`: another company whose service speaks this same API (xai.js). { name: what it is called in the words
// of an error, native: the mark its own items are kept and sent back under, target(): → { url, headers }, reasoning(request):
// what is asked of its thinking, or nothing, problem(error): the error as the app knows such errors }.

async function stream(request, context) {
 const { signal: outer } = context;
 // The request stops when the chat stops it, or when its stream falls silent for too long (see QUIET).
 const own = new AbortController(), relay = () => own.abort(), signal = own.signal;
 if (outer?.aborted) own.abort();
 else outer?.addEventListener('abort', relay, { once: true });
 const quiet = request.provider === 'chatgpt' ? (request.effort === PERSISTENT ? PERSISTENT_QUIET : QUIET.chatgpt) : QUIET.other;
 let timer = 0, lost = false;
 const alive = () => { clearTimeout(timer); timer = setTimeout(() => { lost = true; own.abort(); }, quiet); };
 try {
  return await answer(request, { ...context, signal, alive });
 } catch (cause) {
  if (lost && !outer?.aborted) throw error(`${context.service?.name || 'OpenAI'} sent nothing for ${quiet / 1000} s: the connection was lost`, 0, 'network');
  throw cause;
 } finally {
  clearTimeout(timer);
  outer?.removeEventListener('abort', relay);
 }
}

async function answer(request, context) {
 const { model: api, effort, vision = true, messages, tools } = request;
 const { signal, alive, onEvent = () => {}, service } = context, name = service?.name || 'OpenAI', native = service?.native || 'openai';
 const { instructions, input } = convert(messages, vision, native);
 const persistent = effort === PERSISTENT;
 // Codex advertises "persistent" in the catalogue (e.g. gpt-6.3-astra), but the ChatGPT Codex backend expects
 // effort: "disabled" on the wire, while the public Responses API uses reasoning.experimental.persistent.deadline
 // together with the hosted clock tool and omits reasoning.effort.
 const reasoning = service ? service.reasoning(request) : persistent
  ? (request.provider === 'chatgpt' ? { effort: 'disabled', summary: 'auto' } : { experimental: { persistent: { deadline: '24h' } }, summary: 'auto' })
  : effort && effort !== 'none'
   ? { effort: effort === ULTRA ? request.ultraEffort || 'xhigh' : effort, summary: 'auto' }
   : { effort: 'none' };
 const body = {
  model: api,
  instructions,
  input,
  store: false,
  stream: true,
  include: ['reasoning.encrypted_content'],
  ...(reasoning ? { reasoning } : {}),
 };
 if (request.fast === true && ['standard', 'fast'].includes(request.speed)) body.service_tier = request.speed === 'fast' ? 'priority' : 'default';
 const requestTools = tools?.length
  ? tools.map(tool => ({ type: 'function', name: tool.function.name, description: tool.function.description, parameters: tool.function.parameters, strict: false }))
  : [];
 if (persistent && !service && request.provider !== 'chatgpt') requestTools.push({ type: 'clock' });
 if (requestTools.length) {
  body.tools = requestTools;
  body.tool_choice = 'auto';
  body.parallel_tool_calls = true;
 }
 // One key for all of a chat's requests keeps them on the servers that already hold the chat's cache. OpenAI's own Codex
 // sends the same key; the ChatGPT backend also reads it from the session-id header.
 // How long the cache is kept is left to OpenAI: the older models keep it for a day by themselves, and the newer ones
 // no longer take `prompt_cache_retention`.
 if (request.session) body.prompt_cache_key = request.session;
 // A summary and a short side job say how long the answer may be. Never past what this model can write, when that is known.
 if (request.maxTokens) body.max_output_tokens = request.output > 0 ? Math.min(request.maxTokens, request.output) : request.maxTokens;
 const { url, headers } = service ? await service.target(request) : await target(request, context);
 const savedTurn = request.provider === 'chatgpt' && request.session ? turnStates.get(request.session) : null;
 const sameTurn = !!(savedTurn && input.some(item => item.type === 'function_call_output' && savedTurn.callIds.has(item.call_id)));
 if (sameTurn) headers['x-codex-turn-state'] = savedTurn.token;
 else if (savedTurn) turnStates.delete(request.session);
 const post = async () => {
  try {
   return await fetch(url, { method: 'POST', signal, headers: { ...headers, 'Content-Type': 'application/json', Accept: 'text/event-stream' }, body: JSON.stringify(body) });
  } catch (cause) {
   if (cause.name === 'AbortError') throw cause;
   throw error('network', 0, 'network');
  }
 };
 let response = await post();
 while (!response.ok) {
  const problem = await failure(response, name);
  if (sameTurn) turnStates.delete(request.session);
  const dropped = request.provider === 'chatgpt' ? false : omitUnsupported(body, problem);
  if (!dropped) throw service?.problem(problem) || problem;
  // Each pass removes a rejected parameter once. Reasoning compatibility is never memorized across requests.
  response = await post();
 }
 const responseTurnState = request.provider === 'chatgpt' && request.session
  ? (response.headers?.get?.('x-codex-turn-state') || (sameTurn ? savedTurn.token : ''))
  : '';
 const result = { content: '', reasoning: '', toolCalls: [], finishReason: null, usage: null, native: { provider: native, items: [] } };
 let textItem = '', part = '';
 const say = delta => { result.content += delta; onEvent({ type: 'content', delta }); };
 for await (const event of events(response.body, alive, name)) {
  if ((event.type === 'response.output_item.added' || event.type === 'response.output_item.done') && ['function_call', 'reasoning', 'clock_call'].includes(event.item?.type)
   || event.type === 'response.function_call_arguments.delta') onEvent({ type: 'activity', calling: event.type === 'response.function_call_arguments.delta' || event.item?.type === 'function_call' });
  if (event.type === 'response.output_text.delta') {
   // Separate message items read as separate paragraphs.
   if (textItem && event.item_id !== textItem && result.content) say('\n\n');
   textItem = event.item_id;
   say(event.delta);
  } else if (event.type === 'response.reasoning_summary_text.delta') {
   // Several parts of one summary read as separate paragraphs.
   if (service && event.summary_index > 0 && part !== `${event.item_id} ${event.summary_index}` && result.reasoning) {
    result.reasoning += '\n\n';
    onEvent({ type: 'reasoning', delta: '\n\n' });
   }
   part = `${event.item_id} ${event.summary_index}`;
   result.reasoning += event.delta;
   onEvent({ type: 'reasoning', delta: event.delta });
  } else if (event.type === 'response.output_item.done') {
   const item = keep(event.item);
   if (item) result.native.items.push(item);
   if (item?.type === 'function_call') result.toolCalls.push({ id: item.call_id, type: 'function', function: { name: item.name, arguments: item.arguments } });
  } else if (event.type === 'response.completed' || event.type === 'response.incomplete') {
   const done = event.response || {};
   if (typeof done.service_tier === 'string') result.serviceTier = done.service_tier;
   const usage = done.usage || {};
   const details = usage.input_tokens_details || {};
   result.usage = { prompt_tokens: usage.input_tokens || 0, completion_tokens: usage.output_tokens || 0, total_tokens: usage.total_tokens || 0, cached_tokens: details.cached_tokens || 0, written_tokens: details.cache_write_tokens || 0 };
   const reason = done.incomplete_details?.reason;
   result.finishReason = reason === 'max_output_tokens' ? 'length' : reason === 'content_filter' ? 'content_filter' : result.toolCalls.length ? 'tool_calls' : 'stop';
   if (request.provider === 'chatgpt' && request.session) {
    const callIds = new Set(result.toolCalls.map(call => call.id).filter(Boolean));
    if (callIds.size && responseTurnState) keepTurnState(request.session, { token: responseTurnState, callIds });
    else turnStates.delete(request.session);
   }
   return result;
  } else if (event.type === 'response.failed' || event.type === 'error') {
   const problem = event.response?.error || event.error || event;
   // The envelope's type "error" is not a provider error code; a nested error type can be one.
   const code = problem.code || (problem !== event ? problem.type : '') || '';
   const stopped = error(problem.message || `${name} stopped the answer`, Number(problem.status) || Number(problem.status_code) || 0, code);
   throw service?.problem(stopped) || stopped;
  }
 }
 // A clean EOF can still be a lost connection. No terminal response means the answer is incomplete.
 throw error(`${name} disconnected before completing the answer`, 0, 'network');
}

module.exports = { models, stream, convert, failure };
