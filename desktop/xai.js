'use strict';

// Grok: with a key of the xAI API, or with a sign-in whose plan pays (grok.js). Both go to xAI's public API, which speaks
// OpenAI's Responses, so the requests and the stream are openai.js's own; here is what is xAI's: its address, its list of
// models, how it asks for thinking and how it words its errors. No model is named in this file.
const OpenAI = require('./openai');

const API = 'https://api.x.ai/v1';
// From the least thinking to the most: xAI lists a model's levels in no promised order.
const LEVELS = ['none', 'low', 'medium', 'high', 'xhigh', 'max'];
// The one kind of model that takes no tools of an app's own, which its list does not say: it is talked to as a plain chat.
const TOOLLESS = /multi-agent/;
const error = (message, status = 0, code = '') => Object.assign(new Error(message), { status, code });

const title = id => id.replace(/-(\d{4,8})(?=-|$)/, '').split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
// xAI gives a price in cents for a hundred million tokens; the app counts in dollars for one.
const dollars = value => Number(value) > 0 ? Number(value) / 1e10 : undefined;

function priceOf(entry) {
 const base = { in: dollars(entry.prompt_text_token_price), hit: dollars(entry.cached_prompt_text_token_price), out: dollars(entry.completion_text_token_price) };
 if (!base.in) return null;
 const at = Number(entry.long_context_threshold) || 0;
 const long = { in: dollars(entry.prompt_text_token_price_long_context) || base.in, hit: dollars(entry.cached_prompt_text_token_price_long_context) || base.hit, out: dollars(entry.completion_text_token_price_long_context) || base.out };
 return { ...base, over: at && long.in > base.in ? [{ at, ...long }] : [] };
}

function describe(provider, entry) {
 const said = entry.capabilities || {}, efforts = LEVELS.filter(level => (said.reasoning_effort || []).includes(level)), price = priceOf(entry);
 return {
  id: `${provider}:${entry.id}`,
  provider,
  api: entry.id,
  name: title(entry.id),
  context: Number(entry.context_length) || 0,
  output: 0,
  vision: Array.isArray(entry.input_modalities) ? entry.input_modalities.includes('image') : entry.prompt_image_token_price !== 0,
  tools: !TOOLLESS.test(entry.id),
  efforts: efforts.length ? efforts : ['none'],
  defaultEffort: !efforts.length ? 'none' : efforts.includes(said.default_reasoning_effort) ? said.default_reasoning_effort : efforts.includes('high') ? 'high' : efforts.at(-1),
  thinking: efforts.length ? 'levels' : 'none',
  // A request can be put before the others for twice the price; a plan is not asked for more than it gives.
  fast: provider === 'xai',
  ...(provider === 'xai' && price ? { price, steps: price.over.map(step => step.at) } : {}),
 };
}

// xAI's errors as the app knows them. A key it does not know comes as a plain 400; a balance or a plan that has run out
// as a 403 or a 429 with words; and a plan that is not let into other apps as a 403, on which there is nothing to retry.
function problem(cause, provider) {
 const words = String(cause.message || ''), { status } = cause;
 if (status === 400 && /api key/i.test(words)) return error(words, 401, cause.code);
 if (/usage guidelines|safety_check|content (?:policy|violat)/i.test(`${words} ${cause.code}`)) return error(words, status, 'content_filter');
 if ([402, 403, 429].includes(status) && /credit|balance|spending|exhausted|quota|weekly|usage limit|allowance|purchase/i.test(words)) return error(words, 402, 'insufficient_quota');
 if (provider === 'grok' && status === 403) return error(words, 403, 'grok_plan');
 return cause;
}

// Whom the request is for: the key, or the signed-in plan's token.
const bearer = async ({ provider, key }, { grok }, stale) => provider === 'grok' ? (await grok(stale)).access : key;
const agent = version => `OpenGhost/${version || '0'}`;

async function read(name, token, provider, version) {
 let response;
 try { response = await fetch(`${API}/${name}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': agent(version) }, signal: AbortSignal.timeout(20000) }); }
 catch { throw error('network', 0, 'network'); }
 if (!response.ok) throw problem(await OpenAI.failure(response, 'xAI'), provider);
 return response.json();
}

// With a sign-in, a token that was turned down is refreshed and the same is asked once more.
async function withToken(request, context, run) {
 const token = await bearer(request, context);
 try { return await run(token); } catch (cause) {
  if (request.provider !== 'grok' || cause.status !== 401 || cause.begun) throw cause;
  return run(await bearer(request, context, token));
 }
}

// Two lists make one: the chat models with what they take in, and all the models with how long a chat they hold. The
// newest first, as xAI lists them in no order.
async function models({ provider = 'xai', key }, context = {}) {
 return withToken({ provider, key }, context, async token => {
  const [all, chats] = await Promise.all([
   read('models', token, provider, context.version),
   read('language-models', token, provider, context.version).catch(cause => { if (cause.status === 401) throw cause; return null; }),
  ]);
  const known = new Map((all?.data || []).map(entry => [entry.id, entry]));
  // Without the second list, a chat model is one that writes words for a price or has levels of thinking.
  const list = Array.isArray(chats?.models) ? chats.models.filter(entry => !Array.isArray(entry.output_modalities) || entry.output_modalities.includes('text'))
   : [...known.values()].filter(entry => entry.completion_text_token_price > 0 || entry.capabilities?.reasoning_effort?.length);
  return list.filter(entry => typeof entry?.id === 'string' && entry.id)
   .map(entry => { const more = known.get(entry.id) || {}; return { ...more, ...entry, capabilities: entry.capabilities || more.capabilities, context_length: entry.context_length || more.context_length }; })
   .sort((a, b) => (b.created || 0) - (a.created || 0) || String(b.id).localeCompare(String(a.id), 'en', { numeric: true }))
   .map(entry => describe(provider, entry));
 });
}

// A model without levels of thinking is not told of any: it would turn the request down.
const reasoning = ({ effort, thinking }) => thinking === 'none' || !effort ? null : { effort, ...(effort === 'none' ? {} : { summary: 'auto' }) };

async function stream(request, context) {
 let begun = false;
 const onEvent = event => { begun = true; context.onEvent?.(event); };
 return withToken(request, context, async token => {
  const service = {
   name: 'xAI', native: 'xai', reasoning,
   target: () => ({ url: `${API}/responses`, headers: { Authorization: `Bearer ${token}`, 'User-Agent': agent(context.version) } }),
   problem: cause => problem(cause, request.provider),
  };
  try { return await OpenAI.stream(request, { ...context, onEvent, service }); } catch (cause) { throw begun ? Object.assign(cause, { begun }) : cause; }
 });
}

module.exports = { models, stream, problem, describe };
