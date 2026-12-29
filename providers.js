(() => {
'use strict';

// Every model call goes through here: DeepSeek straight from the page, OpenAI, ChatGPT, Anthropic and OpenRouter through the main process.
// Whatever the provider, a call resolves to the same result: content, reasoning, tool calls, finish reason and usage.
const bridge = window.openghost?.llm || null;
const mediaBridge = window.openghost?.media || null;
const listeners = new Map();
const mediaListeners = new Map();
bridge?.onEvent(data => listeners.get(data.id)?.(data));
mediaBridge?.onEvent(data => mediaListeners.get(data.id)?.(data));

// The least window a model is offered with. Every request of an agent's chat carries its base, which no summary makes
// smaller: the instructions, their formatting guide and the tools (about 29,000 tokens as the app counts them, 20,956
// as GPT-6 Luna did), the chat's private record once full (about 12,000) and the app's notes (tests/model-window.cjs). Above it the work needs room of its own (economy.js, ROOM),
// and a chat is summarized at 90% of its window. A model with less would summarize every few steps and forget its
// work: it is not offered at all (settings.js), as the agent's work matters more than the number of models.
const AGENT = 49000, ROOM = 48000;
const NEED = Math.ceil((AGENT + ROOM) / 0.9 / 1000) * 1000;
const NAMES = {
 deepseek: 'DeepSeek', openai: 'OpenAI', chatgpt: 'ChatGPT', anthropic: 'Anthropic', grok: 'Grok', xai: 'xAI', openrouter: 'OpenRouter',
 'opencode-go': 'OpenCode Go', opencode: 'OpenCode', copilot: 'GitHub Copilot', local: 'Local', custom: 'Custom API',
 huggingface: 'Hugging Face', fal: 'fal.ai', replicate: 'Replicate', gemini: 'Google Gemini', elevenlabs: 'ElevenLabs', suno: 'Suno',
};
const isCustom = provider => provider === 'custom' || /^custom-[a-z0-9_-]{1,32}$/.test(String(provider || ''));
const customName = provider => (typeof localStorage !== 'undefined' && localStorage.getItem(`${provider}.title`)?.trim()) || NAMES.custom;

class ProviderError extends Error {
 constructor(message, status = 0, code = '') {
  super(message);
  this.name = 'ProviderError';
  this.status = status;
  this.code = code;
 }
}

function explain(provider, { status = 0, code = '', message = '' }) {
 const name = isCustom(provider) ? customName(provider) : (NAMES[provider] || provider);
 code = String(code || '').trim().toLowerCase();
 // A local server is the user's own program: when it is not there the app says so in plain words, and when it answers
 // with an error, its own words say more than a status would (a model too large for the memory, a name it does not know).
 if (provider === 'local') return code === 'network' ? I18n.t('error.local') : message || I18n.t('error.statusOf', { provider: name, status });
 // A service at the user's own address: the same, but a key it does not take and a balance that has run out are said as
 // with any other provider.
 if (isCustom(provider) && status !== 401 && status !== 402) return code === 'network' ? I18n.t('error.custom') : message || I18n.t('error.statusOf', { provider: name, status });
 if (provider === 'copilot' && code === 'copilot_cli_missing') return I18n.t('error.copilot.cli');
 if (provider === 'copilot' && code === 'copilot_not_logged_in') return I18n.t('error.copilot.login');
 // The plan is signed in, but xAI does not let it into other apps: its own words go along, as only it knows why.
 if (code === 'grok_plan') return I18n.t('error.grok.plan', { words: message ? ` xAI: “${message.replace(/\s+/g, ' ').slice(0, 300)}”` : '' }).trim();
 if (code === 'network') return I18n.t('error.connect', { provider: name });
 if (status === 401) return I18n.t(provider === 'chatgpt' ? 'error.signin' : provider === 'grok' ? 'error.grok.signin' : 'error.key', { provider: name });
 // A plan has limits rather than money: "payment required" is an empty balance only where one pays as one goes.
 if (status === 402 && provider !== 'copilot' && provider !== 'chatgpt' && provider !== 'grok') return I18n.t('error.balance', { provider: name });
 if (status === 402 || QUOTA.has(code)) return I18n.t('error.quota', { provider: name });
 if (status === 429) return I18n.t('error.rate', { provider: name });
 if (status >= 500) return I18n.t('error.server', { provider: name });
 return message || I18n.t('error.statusOf', { provider: name, status });
}

const aborted = partial => Object.assign(new DOMException('Aborted', 'AbortError'), { partial });

// A blink of the network, a moment of overload. A wrong key, an empty balance or a refusal of the content is not one of
// these: asking again would get the same answer. A local server's own 500 usually means the request itself cannot be
// done (the model does not fit, the name is unknown), so that is not waited out either.
const TRANSIENT = new Set([408, 409, 429, 500, 502, 503, 504, 529]);
const QUOTA = new Set(['insufficient_quota', 'billing_error', 'credit_balance_exhausted', 'organization_spend_limit_exceeded', 'project_spend_limit_exceeded', 'organization_usage_limit_exceeded']);
const PERMANENT = new Set([...QUOTA, 'content_filter']);
// An HTTP 200 stream may end with an error code, with no numeric status at all. It is still a temporary failure.
const TRANSIENT_CODES = new Set(['server_error', 'internal_server_error', 'server_overloaded', 'server_is_overloaded', 'overloaded_error', 'service_unavailable', 'service_unavailable_error', 'temporarily_unavailable', 'rate_limit_exceeded', 'rate_limit_error', 'slow_down']);
const OVERLOAD_MESSAGE = 'our servers are currently overloaded. please try again later.';
const WAITS = [1000, 2000, 4000, 8000, 16000, 32000];

function transient(error, provider) {
 if (!error || error.name === 'AbortError') return false;
 const code = String(error.code || '').trim().toLowerCase();
 if (PERMANENT.has(code)) return false;
 const status = Number(error.status) || 0;
 // Explicit request/auth errors win over a misleading symbolic code. Preserve local model errors as before.
 if (status >= 400) return !(provider === 'local' && status === 500) && TRANSIENT.has(status);
 if (code === 'network') return true;
 if (provider === 'local') return false;
 if (TRANSIENT_CODES.has(code)) return true;
 // The known GPT overload wording can arrive without either field. Do not infer retries from arbitrary error text.
 return !code && (provider === 'openai' || provider === 'chatgpt')
  && String(error.message || '').replace(/\s+/g, ' ').trim().toLowerCase() === OVERLOAD_MESSAGE;
}

// What kind of trouble a failure is, for the line that tells of it (notice-line.js).
function trouble({ status = 0, code = '' } = {}) {
 status = Number(status) || 0;
 code = String(code || '').trim().toLowerCase();
 if (status === 402 || QUOTA.has(code)) return 'money';
 if (status === 401 || code === 'unready' || code.startsWith('copilot_') || code === 'grok_plan') return 'key';
 if (code === 'network') return 'net';
 if (status === 429 || code.startsWith('rate_limit')) return 'rate';
 if (status >= 500 || TRANSIENT_CODES.has(code)) return 'server';
 return 'other';
}

// `hand`: given what ends the pause at once, for a user who will not wait.
function pause(ms, signal, hand) {
 if (signal?.aborted) return Promise.reject(aborted());
 return new Promise((resolve, reject) => {
  const stop = () => { clearTimeout(timer); reject(aborted()); };
  const go = () => { clearTimeout(timer); signal?.removeEventListener('abort', stop); resolve(); };
  const timer = setTimeout(go, ms);
  signal?.addEventListener('abort', stop, { once: true });
  hand?.(go);
 });
}

// One outage budget for both safe request replays and Chat's continuation from saved progress. A partial stream
// must not acquire another six attempts just because the next request contains its retained text.
// `onRetry` is told of the wait: how long it is, what for, of whom, and `now`, which ends it.
async function retry(config, error, { signal, onRetry, retryBudget = { used: 0 } } = {}) {
 if (signal?.aborted) throw aborted(error?.partial);
 if (!transient(error, config.provider) || retryBudget.used >= WAITS.length) return false;
 const ms = WAITS[retryBudget.used++];
 let go = null;
 onRetry?.({ ms, until: Date.now() + ms, kind: trouble(error), provider: isCustom(config.provider) ? customName(config.provider) : NAMES[config.provider] || config.provider, now: () => go?.() });
 await pause(ms, signal, end => { go = end; });
 return true;
}

// The same request, again, only before any content, reasoning or tool activity. Chat can continue a partial response
// with a different request and retained history, but this layer never blindly replays one that has already begun.
async function endure(config, run, { signal, onRetry, retryBudget = { used: 0 } } = {}) {
 let begun = false;
 const begin = () => { begun = true; };
 for (;;) {
  try {
   return await run(begin);
  } catch (error) {
   if (begun || !await retry(config, error, { signal, onRetry, retryBudget })) throw error;
  }
 }
}

// The kinds of file a video can be, by the names services call them (as in desktop/videos.js, which reads the file), and
// how large the videos of one request may be together.
const FILMS = { mp4: ['video/mp4'], m4v: ['video/mp4', 'video/x-m4v'], webm: ['video/webm'], mov: ['video/quicktime', 'video/mov'], mkv: ['video/x-matroska', 'video/matroska'], mpeg: ['video/mpeg', 'video/mpg'], mpg: ['video/mpeg', 'video/mpg'], avi: ['video/x-msvideo', 'video/avi'], wmv: ['video/x-ms-wmv', 'video/wmv'], flv: ['video/x-flv'], '3gp': ['video/3gpp'] };
const FILM_MOST = 20 * 1024 * 1024;

// Whether the model watches this video itself: its service names it as one that does, takes files of this kind, and the
// file goes into a request whole. Any other video is looked at by its frames (video_frames).
function watches(config, { path = '', size = 0 } = {}) {
 const types = bridge && config?.video?.types;
 return !!types && !!path && size > 0 && size <= FILM_MOST && (FILMS[String(path).split('.').pop().toLowerCase()] || []).some(kind => types.includes(kind) || types.includes('*'));
}

// A chat with a video in it goes on with a model that takes none: the place of the video says so in words.
const filmless = messages => messages.map(message => !Array.isArray(message.content) || !message.content.some(part => part.type === 'video_url') ? message
 : { ...message, content: message.content.map(part => part.type !== 'video_url' ? part : { type: 'text', text: `[The video ${part.video_url.name || ''} can't be shown to the selected model. Look at its frames with video_frames where you have that tool.]` }) });

// How large a request is, from the provider itself, where it tells one free of charge; 0 anywhere else, and after a
// failure, when the app goes by its own count.
async function count(config, { messages, tools, signal }) {
 if (config.provider !== 'anthropic' || !bridge?.count || signal?.aborted) return 0;
 const { provider, key, model, effort, vision, thinking, output } = config;
 return Number(await bridge.count({ provider, key, model, effort, vision, thinking, output, messages: filmless(messages), tools }).catch(() => 0)) || 0;
}

// `once`: a request nothing will follow, so there is no point in paying a provider to keep its start in a cache.
// `nonstop`: a helper's step, which the next one follows at once, so its cache need not outlive a pause.
function viaMain(config, { messages, tools, signal, onReasoning, onContent, onActivity, maxTokens, session, once = false, aside = false, nonstop = false }) {
 if (!bridge) return Promise.reject(new ProviderError(I18n.t('error.desktop', { provider: isCustom(config.provider) ? customName(config.provider) : NAMES[config.provider] })));
 const id = `llm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
 const request = {
  provider: config.provider, key: config.key, address: config.address, window: config.window, model: config.model, effort: config.effort, vision: config.vision,
  thinking: config.thinking, output: config.output, route: config.route, fast: config.fast === true, ultraEffort: config.ultraEffort, fastBeta: config.fastBeta || '', speed: config.speed || 'standard', video: config.video || undefined, messages: config.video ? messages : filmless(messages), tools, maxTokens, session, once, aside, nonstop,
 };
 return new Promise((resolve, reject) => {
  const partial = { content: '', reasoning: '', toolCalls: [], finishReason: null, usage: null };
  if (signal?.aborted) { reject(aborted(partial)); return; }
  const stop = () => bridge.abort(id);
  const finish = () => {
   listeners.delete(id);
   signal?.removeEventListener('abort', stop);
  };
  listeners.set(id, event => {
   if (event.type === 'content') {
    partial.content += event.delta;
    onContent?.(event.delta, partial);
   } else if (event.type === 'reasoning') {
    partial.reasoning += event.delta;
    onReasoning?.(event.delta, partial);
   } else if (event.type === 'activity') {
    onActivity?.(event);
   } else if (event.type === 'done') {
    finish();
    // The provider learned something about the model on the way: what the picker and the effort control show is out of date.
    if (event.result?.stale) window.dispatchEvent(new CustomEvent('models-stale', { detail: config.provider }));
    resolve({ ...partial, ...event.result });
   } else if (event.type === 'error') {
    finish();
    reject(event.aborted ? aborted(partial) : Object.assign(new ProviderError(explain(config.provider, event), event.status, event.code || ''), { partial }));
   }
  });
  signal?.addEventListener('abort', stop, { once: true });
  bridge.start(id, request);
 });
}

// Every answer's tokens go into the app's own count of usage, whatever the call was for.
function counted(config, result) {
 Usage.record(config, result.usage);
 return result;
}

// `onCalling`: the model has begun to write a call of a tool (its name or its arguments), not only to think.
function heard(begin, onContent, onReasoning, onCalling) {
 return {
  onActivity: event => { begin(); if (event?.calling) onCalling?.(); },
  onContent: (delta, partial) => { if (delta) begin(); onContent?.(delta, partial); },
  onReasoning: (delta, partial) => { if (delta) begin(); onReasoning?.(delta, partial); },
 };
}

async function stream(config, options) {
 // A model whose window is smaller than the agent's instructions would lose them without a word: said before it is asked.
 if (config.window && config.window < NEED) throw new ProviderError(I18n.t('error.window', { window: config.window.toLocaleString('en-US'), need: NEED.toLocaleString('en-US') }));
 const { messages, tools, signal, onReasoning, onContent, onCalling, onRetry, retryBudget } = options;
 const result = await endure(config, begin => {
  const live = heard(begin, onContent, onReasoning, onCalling);
  if (config.provider !== 'deepseek') return viaMain(config, { ...options, ...live });
  return DeepSeek.streamChat({ key: config.key, model: config.model, effort: config.effort, vision: config.vision, messages, tools, signal, ...live });
 }, { signal, onRetry, retryBudget });
 if (retryBudget) retryBudget.used = 0;
 return counted(config, result);
}

// Short side jobs, such as naming a chat or compacting it, think as little as the model allows. `onUsage` hears what the job
// cost, for a chat that keeps count of its own tokens.
// `waited`: the user waits on this answer in the middle of a reply (a chat's summary, the look at a plan's step), so it
// goes at the chat's own speed; a job done behind the user's back (a title, the facts kept) takes the standard one.
async function complete(config, { messages, signal, maxTokens = 40, onUsage, waited = false }) {
 const once = begin => config.provider === 'deepseek'
  ? DeepSeek.complete({ key: config.key, model: config.model, messages, signal, maxTokens, ...heard(begin) })
  : sideComplete(config, { messages, signal, maxTokens, waited, ...heard(begin) });
 const result = counted(config, await endure(config, once, { signal }));
 onUsage?.(result.usage);
 return config.provider === 'deepseek' ? result.content : result.content.trim();
}

function sideComplete(config, { messages, signal, maxTokens, waited = false, ...live }) {
 const efforts = config.efforts || [];
 const effort = efforts.includes('none') ? 'none' : efforts[0] || 'low';
 // A model that always thinks spends its room on thinking first, so it gets room for both. So does a service's model:
 // its "none" is only offered, and one that turns it down is asked again with nothing said and thinks as it likes.
 const room = config.provider === 'anthropic' || isCustom(config.provider) || config.route?.kind === 'messages' || !efforts.includes('none') ? Math.max(maxTokens, 2048) : maxTokens;
 return viaMain({ ...config, effort, speed: waited ? config.speed : 'standard' }, { messages, signal, maxTokens: room, once: true, ...live });
}

// A prediction of the user's next message (predictions.js): the chat's own request with a word from the app at its end,
// so that a provider reads the chat from its cache and is paid for little more than the answer.
// - It thinks as the chat does, not less. Asking for less thinking was tried and costs more: Claude's documentation says
//   a change of thinking or effort always invalidates the cache of the messages, and DeepSeek, measured, keeps a cache
//   apart for every setting of them, so the whole new part of the chat was paid for a second time, where the thinking
//   a one-line answer takes is some tens of tokens. With GPT the cache reads either way, but told to think less it
//   predicted nothing where it otherwise did. Only its two highest levels are brought down to `high`.
// - A model on the user's own computer has no price and no cache to lose, only time: it thinks as little as it can.
// - The answer is a few words: the room for it is small, larger where the model thinks first, and an answer that runs
//   on is cut off.
const PREDICT = { plain: 80, thinking: 2048, most: 400, steep: ['xhigh', 'max', 'ultra', 'persistent'], openai: ['openai', 'chatgpt'] };
async function predict(config, { messages, tools, signal, session }) {
 const efforts = config.efforts || [];
 let effort = config.effort;
 if (config.provider === 'local') effort = efforts.includes('none') ? 'none' : efforts[0] || effort;
 else if (PREDICT.openai.includes(config.provider) && PREDICT.steep.includes(effort) && efforts.includes('high')) effort = 'high';
 const maxTokens = effort === 'none' ? PREDICT.plain : PREDICT.thinking;
 const stop = new AbortController(), cut = () => stop.abort();
 signal?.addEventListener('abort', cut, { once: true });
 let long = false;
 const onContent = (delta, partial) => { if (partial.content.length > PREDICT.most) { long = true; cut(); } };
 const options = { messages, tools, signal: stop.signal, onContent, maxTokens, session, aside: true };
 try {
  if (signal?.aborted) return '';
  const result = counted(config, await endure(config, begin => {
   const live = heard(begin, onContent);
   return config.provider === 'deepseek'
    ? DeepSeek.streamChat({ key: config.key, model: config.model, effort, vision: config.vision, ...options, ...live })
    : viaMain({ ...config, effort }, { ...options, ...live });
  }, { signal: stop.signal }));
  // Told not to call tools, a model that calls one all the same has predicted nothing.
  return result.toolCalls?.length ? '' : result.content;
 } catch (error) {
  if (long || error.name === 'AbortError') return '';
  throw error;
 } finally {
  signal?.removeEventListener('abort', cut);
 }
}

// A chat's summary written by the chat's own model from the chat's own request, a word from the app at its end: the
// provider reads everything before that word from its cache. As with a prediction, nothing else of the request may
// change, or the cache is lost: not the tools, not the effort, not the speed. → { text, whole }: `whole` is false for an
// answer cut short, turned down, or that called a tool instead of writing.
async function digest(config, { messages, tools, signal, session, maxTokens, onUsage }) {
 const options = { messages, tools, signal, maxTokens, session, aside: true };
 const result = counted(config, await endure(config, begin => {
  const live = heard(begin);
  return config.provider === 'deepseek'
   ? DeepSeek.streamChat({ key: config.key, model: config.model, effort: config.effort, vision: config.vision, ...options, ...live })
   : viaMain(config, { ...options, ...live });
 }, { signal }));
 onUsage?.(result.usage);
 return { text: String(result.content || '').trim(), whole: !result.toolCalls?.length && !['length', 'content_filter', 'tool_calls'].includes(result.finishReason) };
}

// `extra`: what a provider needs besides its key (see the main process's side).
async function models(provider, key, extra) {
 if (provider === 'deepseek') return (await DeepSeek.listModels(key)).map(model => ({ ...model, provider: 'deepseek', api: model.id }));
 if (!bridge) return [];
 const reply = await bridge.models(provider, key, extra);
 if (reply.error) throw new ProviderError(explain(provider, reply.error), reply.error.status);
 return reply.models;
}

// What a provider tells of the account behind a key, for the providers asked through the main process; null when it
// can't be read.
async function account(provider, key) {
 const reply = await bridge?.account?.(provider, key).catch(() => null);
 return reply?.account || null;
}

async function speed({ provider, key, model }) {
 if (!bridge?.speed) return { fast: false };
 const reply = await bridge.speed(provider, key, model);
 if (reply?.error) throw new ProviderError(reply.error.message, reply.error.status);
 return { fast: reply?.fast === true };
}

function generateMedia(config, { prompt, options = {}, images = [], chatId = '', signal, onStatus } = {}) {
 if (!mediaBridge) return Promise.reject(new ProviderError(I18n.t('error.desktop', { provider: isCustom(config.provider) ? customName(config.provider) : (NAMES[config.provider] || config.provider) })));
 const id = `med-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
 const request = {
  provider: config.provider,
  key: config.key,
  address: config.address || '',
  model: config.model,
  prompt,
  options: { ...options, kind: config.media?.kind || options.kind || 'image' },
  images,
  chatId,
 };
 return new Promise((resolve, reject) => {
  if (signal?.aborted) { reject(aborted()); return; }
  const cleanup = () => { mediaListeners.delete(id); signal?.removeEventListener('abort', onAbort); };
  const onAbort = () => { mediaBridge.abort(id); cleanup(); reject(aborted()); };
  signal?.addEventListener('abort', onAbort, { once: true });
  mediaListeners.set(id, data => {
   if (data.type === 'status') { onStatus?.(data.stage); return; }
   if (data.type === 'done') { cleanup(); resolve({ items: data.items || [] }); return; }
   if (data.type === 'abort') { cleanup(); reject(aborted()); return; }
   if (data.type === 'error') { cleanup(); reject(new ProviderError(explain(config.provider, data), data.status || 0)); }
  });
  mediaBridge.generate(id, request);
 });
}

window.Providers = { stream, complete, predict, digest, watches, count, models, account, speed, retry, trouble, generateMedia, isCustom, customName, NAMES, NEED, AGENT, available: !!bridge };
})();
