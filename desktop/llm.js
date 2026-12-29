'use strict';

// Requests to OpenAI, Anthropic, xAI, OpenRouter and a local server run here in the main process: the Codex backend, the ChatGPT sign-in and the
// user's own computer are out of reach of the page.
// The page starts a run by id and gets its deltas, then the result or the error, back as events.
const { app, ipcMain } = require('electron');
const OpenAI = require('./openai');
const Claude = require('./anthropic');
const ChatGPT = require('./chatgpt');
const Xai = require('./xai');
const Grok = require('./grok');
const OpenRouter = require('./openrouter');
const OpenCode = require('./opencode');
const Copilot = require('./copilot');
const Local = require('./local');
const GenMedia = require('./gen-media');
const Prices = require('./prices');
const Videos = require('./videos');

const runs = new Map();
const ENGINES = {
 openai: OpenAI, chatgpt: OpenAI, anthropic: Claude, grok: Xai, xai: Xai, openrouter: OpenRouter, 'opencode-go': OpenCode, opencode: OpenCode, copilot: Copilot, local: Local, custom: Local,
 huggingface: GenMedia, fal: GenMedia, replicate: GenMedia, gemini: GenMedia, elevenlabs: GenMedia, suno: GenMedia,
};
const PROVIDERS = new Set(Object.keys(ENGINES));
const isCustom = provider => provider === 'custom' || /^custom-[a-z0-9_-]{1,32}$/.test(String(provider || ''));
const hasProvider = provider => PROVIDERS.has(provider) || isCustom(provider);

const engine = provider => ENGINES[provider] || (isCustom(provider) ? Local : null);

// A model that takes videos gets them as they are. Turned down before a word was answered, for its size or its kind, the
// request goes once more without them and says so. What was turned down is not sent to that model again while the app
// runs: nothing as large, or no video at all where it was not the size.
const watched = new Map();
async function answer(request, context) {
 const which = `${request.provider} ${request.address || ''} ${request.model}`, once = messages => engine(request.provider).stream({ ...request, messages }, context);
 if (!request.video) return once(request.messages);
 const { messages, bytes } = await Videos.attach(request.messages, request.video, watched.get(which));
 if (!bytes) return once(messages);
 let begun = false;
 try {
  return await engine(request.provider).stream({ ...request, messages }, { ...context, onEvent: event => { begun = true; context.onEvent(event); } });
 } catch (problem) {
  if (begun || context.signal.aborted || !Videos.refused(problem)) throw problem;
  watched.set(which, Videos.large(problem) ? bytes - 1 : 0);
  return once(await Videos.without(request.messages, 'the service turned it down'));
 }
}

async function start(sender, id, request) {
 const controller = new AbortController();
 controller.sender = sender;
 runs.set(id, controller);
 const send = data => { if (!sender.isDestroyed()) sender.send('llm:event', { id, ...data }); };
 try {
  if (!hasProvider(request?.provider)) throw new Error('Unknown provider');
  const result = await answer(request, {
   signal: controller.signal,
   onEvent: send,
   chatgpt: ChatGPT.credentials,
   grok: Grok.credentials,
   version: app.getVersion(),
  });
  send({ type: 'done', result });
 } catch (error) {
  const aborted = controller.signal.aborted || error.name === 'AbortError';
  send({ type: 'error', aborted, status: error.status || 0, code: error.code || '', message: aborted ? '' : error.message });
 } finally {
  runs.delete(id);
 }
}

function register(fromApp) {
 ipcMain.on('llm:start', (event, id, request) => { if (fromApp(event)) start(event.sender, id, request); });
 ipcMain.on('llm:abort', (event, id) => { if (fromApp(event)) runs.get(id)?.abort(); });
 // `extra`: what a provider needs besides its key: the address of a service, the names of models written in by hand.
 ipcMain.handle('llm:models', async (event, provider, key, extra) => {
  if (!fromApp(event) || !hasProvider(provider)) return { models: [] };
  const address = typeof extra?.address === 'string' ? extra.address : '', names = Array.isArray(extra?.names) ? extra.names.filter(name => typeof name === 'string' && name).slice(0, 50) : [];
  try {
   const list = await engine(provider).models({ provider, key, address, names }, { chatgpt: ChatGPT.credentials, grok: Grok.credentials, version: app.getVersion() });
   if (provider === 'openai' && Array.isArray(list)) {
    const have = new Set(list.map(item => item.api));
    for (const item of GenMedia.OPENAI_MEDIA_MODELS) if (!have.has(item.api)) list.push(item);
   }
   return { models: list };
  } catch (error) {
   return { error: { status: error.status || 0, code: error.code || '', message: error.message } };
  }
 });
 // A selected model's service tiers, without generating tokens or enumerating the whole catalogue's endpoints.
 ipcMain.handle('llm:speed', async (event, provider, key, model) => {
  if (!fromApp(event) || !hasProvider(provider) || typeof model !== 'string' || !model || model.length > 512 || typeof engine(provider)?.speed !== 'function') return { fast: false };
  try { return await engine(provider).speed({ key: typeof key === 'string' ? key : '', model }); }
  catch (error) { return { error: { status: error.status || 0, message: error.message } }; }
 });
 // How large a request is, told by its provider itself and for nothing; 0 where it tells no such thing.
 ipcMain.handle('llm:count', async (event, request) => {
  if (!fromApp(event) || typeof engine(request?.provider)?.count !== 'function') return 0;
  try { return await engine(request.provider).count(request); } catch { return 0; }
 });
 // What a provider tells of the account behind a key, where it tells anything.
 ipcMain.handle('llm:account', async (event, provider, key) => {
  if (!fromApp(event) || typeof engine(provider)?.account !== 'function') return null;
  try {
   return { account: await engine(provider).account({ provider, key }) };
  } catch (error) {
   return { error: error.message, status: error.status || 0 };
  }
 });
 const auth = (action, account = ChatGPT) => async event => {
  if (!fromApp(event)) return { connected: false };
  try {
   return await action(event);
  } catch (error) {
   return { ...(await account.status()), error: error.message, code: error.code || '' };
  }
 };
 // Where models start to cost more for a long request (prices.js): asked for only while a chat saves that way.
 ipcMain.handle('llm:steps', async event => fromApp(event) ? Prices.steps() : { at: 0, models: {} });
 ipcMain.handle('auth:login', auth(() => ChatGPT.login()));
 ipcMain.handle('auth:logout', auth(() => ChatGPT.logout()));
 ipcMain.handle('auth:status', auth(() => ChatGPT.status()));
 ipcMain.handle('auth:cancel', auth(async () => { ChatGPT.cancel(); return ChatGPT.status(); }));
 // The sign-in to Grok: the page hears the code to compare while the user is at xAI's.
 ipcMain.handle('grok:login', auth(event => Grok.login(code => { if (!event.sender.isDestroyed()) event.sender.send('grok:code', code); }), Grok));
 ipcMain.handle('grok:logout', auth(() => Grok.logout(), Grok));
 ipcMain.handle('grok:status', auth(() => Grok.status(), Grok));
 ipcMain.handle('grok:cancel', auth(async () => { Grok.cancel(); return Grok.status(); }, Grok));
 ipcMain.handle('grok:limits', async event => {
  if (!fromApp(event)) return null;
  try { return { limits: await Grok.limits() }; } catch (error) { return { error: error.message, status: error.status || 0 }; }
 });
 ipcMain.handle('auth:limits', async event => {
  if (!fromApp(event)) return null;
  try {
   return { limits: await ChatGPT.limits() };
  } catch (error) {
   return { error: error.message, status: error.status || 0 };
  }
 });
 ipcMain.handle('copilot:status', async (event, extra) => {
  if (!fromApp(event)) return { connected: false };
  const key = typeof extra?.key === 'string' ? extra.key : '';
  const address = typeof extra?.address === 'string' ? extra.address : '';
  return Copilot.status({ key, address }, { version: app.getVersion() });
 });
 ipcMain.handle('copilot:disconnect', async event => {
  if (!fromApp(event)) return { connected: false };
  await Copilot.stop().catch(() => {});
  return { connected: false };
 });
}

function cancelAll() {
 for (const controller of runs.values()) controller.abort();
 ChatGPT.cancel();
 Grok.cancel();
 Copilot.stop().catch(() => {});
}

// Stops what one window asked for, when that window is gone and another goes on working.
function cancelFrom(sender) {
 for (const controller of runs.values()) if (controller.sender === sender) controller.abort();
}

module.exports = { register, cancelAll, cancelFrom };
