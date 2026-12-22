'use strict';

// Media generation (images, video, music/audio) for Chat mode + local persistent storage under ogmedia://chat/<chat>/<file>.
// Supports Hugging Face, fal.ai, Replicate, Google Gemini (Imagen & Veo), ElevenLabs, Suno (compatible gateway),
// plus OpenAI Images, OpenRouter image models, and Custom OpenAI-compatible /images/generations endpoints.
const { app, dialog, ipcMain, net, protocol } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const Local = require('./local');
const { named, OPENROUTER } = require('./identity');

// Every service is told which app asks (identity.js).
const fetch = (url, init = {}) => globalThis.fetch(url, { ...init, headers: named(init.headers) });

const HF_ROUTER = 'https://router.huggingface.co';
const HF_API = 'https://huggingface.co';
const GEMINI_API = 'https://generativelanguage.googleapis.com';
const hfRouteCache = new Map();

const SCHEME = 'ogmedia';
const CHAT_RE = /^[\w-]{1,100}$/;
const FILE_RE = /^[a-f0-9]{20}\.(png|jpg|webp|mp4|webm|mp3|wav|ogg|m4a)$/;
const MIME_BY_EXT = {
 png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp',
 mp4: 'video/mp4', webm: 'video/webm',
 mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4',
};
const EXT_BY_MIME = {
 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp',
 'video/mp4': 'mp4', 'video/webm': 'webm',
 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a',
};

const MEDIA_PROVIDERS = new Set(['huggingface', 'fal', 'replicate', 'gemini', 'elevenlabs', 'suno']);
const runs = new Map();

const mediaDir = chat => path.join(app.getPath('userData'), 'media', chat);
const err = (message, status = 0, code = '') => Object.assign(new Error(message), { status, code });

// ---- Curated media model catalogs with exact per-model capabilities ----
const CATALOGS = {
 huggingface: [
  {
   id: 'huggingface:black-forest-labs/FLUX.1-schnell', provider: 'huggingface', api: 'black-forest-labs/FLUX.1-schnell',
   name: 'FLUX.1 Schnell', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K'], counts: [1, 2, 4], i2i: false },
  },
  {
   id: 'huggingface:black-forest-labs/FLUX.1-dev', provider: 'huggingface', api: 'black-forest-labs/FLUX.1-dev',
   name: 'FLUX.1 Dev', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K', '2K'], counts: [1, 2], i2i: true },
  },
  {
   id: 'huggingface:stabilityai/stable-diffusion-xl-base-1.0', provider: 'huggingface', api: 'stabilityai/stable-diffusion-xl-base-1.0',
   name: 'SDXL 1.0', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K'], counts: [1, 2, 4], i2i: false },
  },
  {
   id: 'huggingface:Wan-AI/Wan2.1-T2V-14B', provider: 'huggingface', api: 'Wan-AI/Wan2.1-T2V-14B',
   name: 'Wan 2.1 Video', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'video', aspects: ['16:9', '9:16', '1:1'], durations: [5], resolutions: ['720p'], audioToggle: false, i2v: true },
  },
 ],
 fal: [
  {
   id: 'fal:fal-ai/flux-pro/v1.1-ultra', provider: 'fal', api: 'fal-ai/flux-pro/v1.1-ultra',
   name: 'FLUX 1.1 Pro Ultra', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K', '2K'], counts: [1, 2, 4], i2i: true },
  },
  {
   id: 'fal:fal-ai/flux/schnell', provider: 'fal', api: 'fal-ai/flux/schnell',
   name: 'FLUX Schnell', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K'], counts: [1, 2, 4], i2i: false },
  },
  {
   id: 'fal:fal-ai/recraft-v3', provider: 'fal', api: 'fal-ai/recraft-v3',
   name: 'Recraft v3', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K', '2K'], counts: [1, 2], i2i: false },
  },
  {
   id: 'fal:fal-ai/ideogram/v3', provider: 'fal', api: 'fal-ai/ideogram/v3',
   name: 'Ideogram v3', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K', '2K'], counts: [1, 2, 4], i2i: true },
  },
  {
   id: 'fal:fal-ai/kling-video/v2.1/master/text-to-video', provider: 'fal', api: 'fal-ai/kling-video/v2.1/master/text-to-video',
   name: 'Kling 2.1 Master', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'video', aspects: ['16:9', '9:16', '1:1'], durations: [5, 10], resolutions: ['720p', '1080p'], audioToggle: false, i2v: true, i2vApi: 'fal-ai/kling-video/v2.1/master/image-to-video' },
  },
  {
   id: 'fal:fal-ai/veo3', provider: 'fal', api: 'fal-ai/veo3',
   name: 'Google Veo 3', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'video', aspects: ['16:9', '9:16'], durations: [5, 8], resolutions: ['720p', '1080p'], audioToggle: true, i2v: true, i2vApi: 'fal-ai/veo3/image-to-video' },
  },
  {
   id: 'fal:fal-ai/wan-t2v', provider: 'fal', api: 'fal-ai/wan-t2v',
   name: 'Wan 2.1 Video', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'video', aspects: ['16:9', '9:16', '1:1'], durations: [5], resolutions: ['720p'], audioToggle: false, i2v: true, i2vApi: 'fal-ai/wan-i2v' },
  },
  {
   id: 'fal:fal-ai/stable-audio', provider: 'fal', api: 'fal-ai/stable-audio',
   name: 'Stable Audio', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'audio', durations: [30, 45], instrumentalToggle: false },
  },
  {
   id: 'fal:fal-ai/ace-step', provider: 'fal', api: 'fal-ai/ace-step',
   name: 'ACE-Step Music', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'audio', durations: [30, 60, 120], instrumentalToggle: true },
  },
 ],
 replicate: [
  {
   id: 'replicate:black-forest-labs/flux-1.1-pro', provider: 'replicate', api: 'black-forest-labs/flux-1.1-pro',
   name: 'FLUX 1.1 Pro', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K', '2K'], counts: [1], i2i: true },
  },
  {
   id: 'replicate:black-forest-labs/flux-schnell', provider: 'replicate', api: 'black-forest-labs/flux-schnell',
   name: 'FLUX Schnell', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K'], counts: [1, 2, 4], i2i: false },
  },
  {
   id: 'replicate:kwaivgi/kling-v2.1', provider: 'replicate', api: 'kwaivgi/kling-v2.1',
   name: 'Kling 2.1 Video', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'video', aspects: ['16:9', '9:16', '1:1'], durations: [5, 10], resolutions: ['720p', '1080p'], audioToggle: false, i2v: true },
  },
  {
   id: 'replicate:wavespeedai/wan-2.1-t2v-480p', provider: 'replicate', api: 'wavespeedai/wan-2.1-t2v-480p',
   name: 'Wan 2.1 Video', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'video', aspects: ['16:9', '9:16', '1:1'], durations: [5], resolutions: ['720p'], audioToggle: false, i2v: false },
  },
  {
   id: 'replicate:meta/musicgen', provider: 'replicate', api: 'meta/musicgen',
   name: 'MusicGen', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'audio', durations: [15, 30], instrumentalToggle: false },
  },
 ],
 gemini: [
  {
   id: 'gemini:imagen-3.0-generate-002', provider: 'gemini', api: 'imagen-3.0-generate-002',
   name: 'Imagen 3', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K'], counts: [1, 2, 4], i2i: false },
  },
  {
   id: 'gemini:imagen-4.0-generate-001', provider: 'gemini', api: 'imagen-4.0-generate-001',
   name: 'Imagen 4', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K', '2K'], counts: [1, 2, 4], i2i: false },
  },
  {
   id: 'gemini:gemini-2.5-flash-image-preview', provider: 'gemini', api: 'gemini-2.5-flash-image-preview',
   name: 'Gemini 2.5 Flash Image', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K'], counts: [1], i2i: true },
  },
  {
   id: 'gemini:veo-2.0-generate-001', provider: 'gemini', api: 'veo-2.0-generate-001',
   name: 'Veo 2 Video', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'video', aspects: ['16:9', '9:16'], durations: [5, 8], resolutions: ['720p'], audioToggle: false, i2v: true },
  },
  {
   id: 'gemini:veo-3.0-generate-preview', provider: 'gemini', api: 'veo-3.0-generate-preview',
   name: 'Veo 3 Video', context: 0, output: 0, vision: true, tools: false,
   media: { kind: 'video', aspects: ['16:9', '9:16'], durations: [5, 8], resolutions: ['720p', '1080p'], audioToggle: true, i2v: true },
  },
 ],
 elevenlabs: [
  {
   id: 'elevenlabs:music_v1', provider: 'elevenlabs', api: 'music_v1',
   name: 'Eleven Music', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'audio', durations: [30, 60, 120], instrumentalToggle: true },
  },
  {
   id: 'elevenlabs:sound_effects', provider: 'elevenlabs', api: 'sound_effects',
   name: 'Sound Effects', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'audio', durations: [5, 10, 22], instrumentalToggle: false },
  },
 ],
 suno: [
  {
   id: 'suno:V4_5', provider: 'suno', api: 'V4_5',
   name: 'Suno v4.5', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'audio', durations: [60, 120, 240], instrumentalToggle: true },
  },
  {
   id: 'suno:V4', provider: 'suno', api: 'V4',
   name: 'Suno v4', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'audio', durations: [60, 120, 180], instrumentalToggle: true },
  },
  {
   id: 'suno:V3_5', provider: 'suno', api: 'V3_5',
   name: 'Suno v3.5', context: 0, output: 0, vision: false, tools: false,
   media: { kind: 'audio', durations: [60, 120], instrumentalToggle: true },
  },
 ],
};

// Extra image models appended to OpenAI API when connected
const OPENAI_MEDIA_MODELS = [
 {
  id: 'openai:gpt-image-1', provider: 'openai', api: 'gpt-image-1',
  name: 'GPT Image 1', context: 0, output: 0, vision: true, tools: false,
  media: { kind: 'image', aspects: ['1:1', '16:9', '9:16'], qualities: ['1K', '2K'], counts: [1, 2, 4], i2i: true },
 },
 {
  id: 'openai:dall-e-3', provider: 'openai', api: 'dall-e-3',
  name: 'DALL·E 3', context: 0, output: 0, vision: false, tools: false,
  media: { kind: 'image', aspects: ['1:1', '16:9', '9:16'], qualities: ['1K', '2K'], counts: [1], i2i: false },
 },
];

function aspectToDims(aspect, quality = '1K') {
 const hi = quality === '2K' || quality === 'HD';
 const base = hi ? 1536 : 1024;
 const table = {
  '1:1': [base, base],
  '16:9': hi ? [1792, 1024] : [1344, 768],
  '9:16': hi ? [1024, 1792] : [768, 1344],
  '4:3': hi ? [1536, 1152] : [1152, 896],
  '3:4': hi ? [1152, 1536] : [896, 1152],
 };
 return table[aspect] || [base, base];
}

function openaiSize(aspect) {
 if (aspect === '16:9' || aspect === '4:3') return '1536x1024';
 if (aspect === '9:16' || aspect === '3:4') return '1024x1536';
 return '1024x1024';
}

function falImageSize(aspect, quality) {
 const [width, height] = aspectToDims(aspect, quality);
 return { width, height };
}

function registerScheme() {
 protocol.registerSchemesAsPrivileged([{
  scheme: SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
 }]);
}

function serve() {
 protocol.handle(SCHEME, async request => {
  const url = new URL(request.url), [, chat, name] = url.pathname.split('/');
  if (url.host !== 'chat' || !CHAT_RE.test(chat || '') || !FILE_RE.test(name || '')) return new Response('', { status: 404 });
  const file = path.join(mediaDir(chat), name);
  try {
   await fs.promises.access(file);
   return net.fetch(pathToFileURL(file).href, { headers: request.headers });
  } catch {
   return new Response('', { status: 404 });
  }
 });
}

async function persistBuffer(chatId, buf, mime, fallbackExt = 'png') {
 const safeChat = CHAT_RE.test(String(chatId || '')) ? String(chatId) : 'default';
 const cleanMime = String(mime || '').split(';')[0].trim().toLowerCase();
 const ext = EXT_BY_MIME[cleanMime] || fallbackExt;
 const dir = mediaDir(safeChat);
 await fs.promises.mkdir(dir, { recursive: true });
 const name = `${crypto.randomBytes(10).toString('hex')}.${ext}`;
 const file = path.join(dir, name);
 await fs.promises.writeFile(file, buf);
 return { url: `${SCHEME}://chat/${safeChat}/${name}`, ext, mime: MIME_BY_EXT[ext] || cleanMime || 'application/octet-stream', bytes: buf.length };
}

async function persistFromSource(chatId, source, fallbackExt = 'png', headers = {}, signal = null) {
 if (typeof source === 'string' && source.startsWith('data:')) {
  const m = source.match(/^data:([^;]+);base64,(.+)$/s);
  if (!m) throw err('Invalid data URL from media provider');
  return persistBuffer(chatId, Buffer.from(m[2], 'base64'), m[1], fallbackExt);
 }
 const res = await fetch(source, { headers, signal });
 if (!res.ok) throw err(`Failed to download generated media (${res.status})`, res.status);
 const buf = Buffer.from(await res.arrayBuffer());
 const ct = res.headers.get('content-type') || '';
 return persistBuffer(chatId, buf, ct, fallbackExt);
}

async function readErrorText(res) {
 try {
  const txt = await res.text();
  try {
   const j = JSON.parse(txt);
   return j?.error?.message || j?.detail || j?.message || (typeof j?.error === 'string' ? j.error : '') || txt.slice(0, 260);
  } catch {
   return txt.slice(0, 260);
  }
 } catch {
  return '';
 }
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
 if (signal?.aborted) { reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })); return; }
 const t = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
 const onAbort = () => { clearTimeout(t); reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })); };
 signal?.addEventListener('abort', onAbort, { once: true });
});

function inferManualKind(id) {
 const low = String(id || '').toLowerCase();
 if (/video|veo|kling|wan|ltx|hunyuan|sora|hailuo|runway|t2v|i2v/.test(low)) return 'video';
 if (/audio|music|suno|sound|speech|tts|lyria|ace-step/.test(low)) return 'audio';
 return 'image';
}

function makeManualModel(provider, api) {
 const kind = inferManualKind(api);
 const media = kind === 'video'
  ? { kind: 'video', aspects: ['16:9', '9:16', '1:1'], durations: [5, 10], resolutions: ['720p', '1080p'], audioToggle: false, i2v: true }
  : kind === 'audio'
   ? { kind: 'audio', durations: [30, 60, 120], instrumentalToggle: true }
   : { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K', '2K'], counts: [1, 2], i2i: true };
 return { id: `${provider}:${api}`, provider, api, name: api.split('/').pop() || api, context: 0, output: 0, vision: kind !== 'audio', tools: false, media };
}

// ---- Text LLM discovery for Hugging Face Router & Google Gemini ----

const HF_NOT_CHAT = /embed|rerank|whisper|tts|speech|transcri|flux|stable-diffusion|sdxl|wan2|ltx-video|musicgen|kokoro|audio|image-gen/i;
const GEMINI_NOT_CHAT = /embed|aqa|imagen|veo|tts|native-audio|image-generation|image-preview|bison|gecko|learnlm/i;

function titleGroup(slug) {
 return String(slug || '').split(/[-_]/).filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

async function fetchHuggingFaceLLMs(k, { routerUrl = HF_ROUTER } = {}) {
 try {
  const res = await fetch(`${routerUrl}/v1/models`, {
   headers: { Authorization: `Bearer ${k}` },
   signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return [];
  const list = (await res.json())?.data;
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
   const id = String(item?.id || '').trim();
   if (!id || HF_NOT_CHAT.test(id)) continue;
   const arch = item.architecture || {};
   const inputMods = Array.isArray(arch.input_modalities) ? arch.input_modalities : [];
   const outputMods = Array.isArray(arch.output_modalities) ? arch.output_modalities : [];
   if (outputMods.length && !outputMods.includes('text')) continue;
   const providers = Array.isArray(item.providers) ? item.providers : [];
   const maxCtx = Math.max(
    Number(item.context_length) || 0,
    ...providers.map(p => Number(p?.context_length) || 0),
   );
   const supportsTools = providers.length ? providers.some(p => p?.supports_tools !== false) : true;
   const owner = item.owned_by || id.split('/')[0] || 'Hugging Face';
   const shortName = id.includes('/') ? id.split('/').slice(1).join('/') : id;
   out.push({
    id: `huggingface:${id}`,
    provider: 'huggingface',
    api: id,
    name: shortName,
    group: titleGroup(owner),
    context: maxCtx || 131072,
    output: 0,
    vision: inputMods.includes('image'),
    tools: supportsTools,
    efforts: ['none', 'auto', 'low', 'medium', 'high'],
    defaultEffort: 'auto',
    thinking: 'levels',
   });
  }
  return out;
 } catch {
  return [];
 }
}

async function fetchGeminiLLMs(k, { geminiUrl = GEMINI_API } = {}) {
 const res = await fetch(`${geminiUrl}/v1beta/models?pageSize=100&key=${encodeURIComponent(k)}`, {
  signal: AbortSignal.timeout(12000),
 });
 if (res.status === 400 || res.status === 401 || res.status === 403) throw err('Invalid Google Gemini API key', res.status);
 if (!res.ok) return [];
 const list = (await res.json())?.models;
 if (!Array.isArray(list)) return [];
 const out = [];
 for (const item of list) {
  const rawName = String(item?.name || '');
  const api = rawName.replace(/^models\//, '');
  if (!api || !/^gemini-/i.test(api) || GEMINI_NOT_CHAT.test(api)) continue;
  const methods = Array.isArray(item.supportedGenerationMethods) ? item.supportedGenerationMethods : [];
  if (!methods.includes('generateContent')) continue;
  const ctx = Number(item.inputTokenLimit) || 1048576;
  const output = Number(item.outputTokenLimit) || 8192;
  const thinks = /2\.5|3\.0|thinking/i.test(api);
  out.push({
   id: `gemini:${api}`,
   provider: 'gemini',
   api,
   name: item.displayName || api,
   context: ctx,
   output,
   vision: true,
   tools: true,
   efforts: thinks ? ['none', 'low', 'medium', 'high'] : ['none'],
   defaultEffort: thinks ? 'medium' : 'none',
   thinking: thinks ? 'levels' : 'none',
  });
 }
 // Put newest / flagship models (2.5 Pro, 2.5 Flash) first
 out.sort((a, b) => {
  const rank = id => (/gemini-2\.5-pro/i.test(id) ? 0 : /gemini-2\.5-flash/i.test(id) ? 1 : /gemini-2\.0/i.test(id) ? 2 : 3);
  return rank(a.api) - rank(b.api) || a.name.localeCompare(b.name);
 });
 return out;
}

// Account info for providers that expose subscription/plan metadata (e.g. Hugging Face PRO)
async function account({ provider, key }, { hfApiUrl = HF_API } = {}) {
 const k = String(key || '').trim();
 if (!k || provider !== 'huggingface') return null;
 const res = await fetch(`${hfApiUrl}/api/whoami-v2`, {
  headers: { Authorization: `Bearer ${k}` },
  signal: AbortSignal.timeout(10000),
 });
 if (!res.ok) return null;
 const data = await res.json();
 return {
  pro: data?.isPro === true,
  name: data?.name || data?.fullname || '',
  plan: data?.isPro === true ? 'PRO' : 'Free',
 };
}

// Text LLM streaming for Hugging Face (router.huggingface.co/v1) and Google Gemini (OpenAI-compatible endpoint)
async function stream(request, ctx) {
 if (request.provider === 'huggingface') {
  return Local.stream({ ...request, provider: 'custom', address: `${HF_ROUTER}/v1` }, ctx);
 }
 if (request.provider === 'gemini') {
  return Local.stream({ ...request, provider: 'custom', address: `${GEMINI_API}/v1beta/openai` }, ctx);
 }
 throw err(`Text chat is not supported for media provider "${request.provider}"`);
}

// Validate key & return curated + LLM + hand-entered models
async function models({ provider, key, address = '', names = [] }, opts = {}) {
 const k = String(key || '').trim();
 if (!k) return [];
 const base = (CATALOGS[provider] || []).map(m => ({ ...m, media: { ...m.media } }));
 const extra = (names || []).filter(n => !base.some(m => m.api === n)).map(n => makeManualModel(provider, n));
 let llms = [];

 // Lightweight key verification + dynamic LLM discovery
 if (provider === 'huggingface') {
  const hfApiUrl = opts.hfApiUrl || HF_API;
  const res = await fetch(`${hfApiUrl}/api/whoami-v2`, { headers: { Authorization: `Bearer ${k}` }, signal: AbortSignal.timeout(10000) });
  if (res.status === 401 || res.status === 403) throw err('Invalid Hugging Face token', res.status);
  llms = await fetchHuggingFaceLLMs(k, { routerUrl: opts.routerUrl || HF_ROUTER });
 } else if (provider === 'replicate') {
  const res = await fetch('https://api.replicate.com/v1/account', { headers: { Authorization: `Bearer ${k}` }, signal: AbortSignal.timeout(10000) });
  if (res.status === 401 || res.status === 403) throw err('Invalid Replicate API token', res.status);
 } else if (provider === 'gemini') {
  llms = await fetchGeminiLLMs(k, { geminiUrl: opts.geminiUrl || GEMINI_API });
 } else if (provider === 'elevenlabs') {
  const res = await fetch('https://api.elevenlabs.io/v1/user', { headers: { 'xi-api-key': k }, signal: AbortSignal.timeout(10000) });
  if (res.status === 401 || res.status === 403) throw err('Invalid ElevenLabs API key', res.status);
 } else if (provider === 'suno') {
  const baseUrl = (address || 'https://api.sunoapi.org').replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(baseUrl)) throw err('Enter a valid Suno API base URL');
 }

 const seen = new Set(llms.map(m => m.api));
 const mediaList = [...base, ...extra].filter(m => !seen.has(m.api));
 return [...llms, ...mediaList];
}

// ---- Provider execution adapters ----

// Resolve which Hugging Face Inference Provider hosts a media model (hf-inference, fal-ai, replicate, together, etc.)
// so HF PRO / pay-as-you-go users can seamlessly run heavy photo & video models hosted on partner providers.
async function resolveHfRoute(model, key, { hfApiUrl = HF_API } = {}) {
 const cacheKey = `${hfApiUrl}|${model}`;
 if (hfRouteCache.has(cacheKey)) return hfRouteCache.get(cacheKey);
 let route = { provider: 'hf-inference', providerId: model };
 try {
  const res = await fetch(`${hfApiUrl}/api/models/${model}?expand[]=inferenceProviderMapping`, {
   headers: key ? { Authorization: `Bearer ${key}` } : {},
   signal: AbortSignal.timeout(8000),
  });
  if (res.ok) {
   const info = await res.json();
   const mapping = info?.inferenceProviderMapping;
   if (mapping && typeof mapping === 'object') {
    const entries = Array.isArray(mapping)
     ? mapping.map(e => [e.provider, e])
     : Object.entries(mapping);
    const live = entries.filter(([, v]) => !v?.status || v.status === 'live');
    const order = ['hf-inference', 'fal-ai', 'together', 'replicate', 'wavespeed', 'nebius'];
    for (const pref of order) {
     const hit = live.find(([name]) => name === pref);
     if (hit) {
      route = { provider: hit[0], providerId: hit[1]?.providerId || model };
      break;
     }
    }
   }
  }
 } catch {}
 hfRouteCache.set(cacheKey, route);
 return route;
}

async function runHuggingFace(req, { signal, onStatus, hfApiUrl = HF_API, routerUrl = HF_ROUTER }) {
 const { key, model, prompt, options = {}, images = [], chatId } = req;
 const kind = options.kind || inferManualKind(model);
 const count = kind === 'image' ? Math.max(1, Math.min(4, Number(options.count) || 1)) : 1;
 const [width, height] = aspectToDims(options.aspect || '1:1', options.quality || '1K');
 const route = await resolveHfRoute(model, key, { hfApiUrl });
 const out = [];

 // Partner provider: fal-ai via Hugging Face Router (billed to HF / HF PRO account)
 if (route.provider === 'fal-ai') {
  onStatus('generating');
  const input = { prompt };
  if (kind === 'image') {
   input.image_size = { width, height };
   input.num_images = count;
   if (images[0]) input.image_url = images[0];
  } else if (kind === 'video') {
   if (options.aspect) input.aspect_ratio = options.aspect;
   if (options.duration) input.duration = String(options.duration);
   if (images[0]) input.image_url = images[0];
  }
  const res = await fetch(`${routerUrl}/fal-ai/${route.providerId}`, {
   method: 'POST',
   headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
   body: JSON.stringify(input),
   signal,
  });
  if (!res.ok) throw err(await readErrorText(res) || `Hugging Face (fal-ai) error (${res.status})`, res.status);
  const data = await res.json();
  const urls = [];
  if (Array.isArray(data?.images)) for (const it of data.images) if (it?.url) urls.push({ url: it.url, ext: 'png', kind: 'image' });
  if (data?.image?.url) urls.push({ url: data.image.url, ext: 'png', kind: 'image' });
  if (data?.video?.url) urls.push({ url: data.video.url, ext: 'mp4', kind: 'video' });
  if (!urls.length) throw err('Hugging Face (fal-ai) returned no media URL');
  onStatus('saving');
  for (const item of urls) out.push({ kind: item.kind, ...(await persistFromSource(chatId, item.url, item.ext, {}, signal)) });
  return out;
 }

 // Partner provider: replicate via Hugging Face Router
 if (route.provider === 'replicate') {
  onStatus('queued');
  const input = { prompt };
  if (kind === 'image' && options.aspect) input.aspect_ratio = options.aspect;
  if (kind === 'video' && options.aspect) input.aspect_ratio = options.aspect;
  if (images[0]) input.image = images[0];
  const res = await fetch(`${routerUrl}/replicate/v1/models/${route.providerId}/predictions`, {
   method: 'POST',
   headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'wait=60' },
   body: JSON.stringify({ input }),
   signal,
  });
  if (!res.ok) throw err(await readErrorText(res) || `Hugging Face (replicate) error (${res.status})`, res.status);
  let pred = await res.json();
  const pollUrl = pred?.urls?.get;
  while (pollUrl && (pred.status === 'starting' || pred.status === 'processing')) {
   onStatus(pred.status === 'starting' ? 'queued' : 'rendering');
   await sleep(2000, signal);
   const pRes = await fetch(pollUrl, { headers: { Authorization: `Bearer ${key}` }, signal });
   if (!pRes.ok) throw err(await readErrorText(pRes) || `Hugging Face poll error (${pRes.status})`, pRes.status);
   pred = await pRes.json();
  }
  if (pred.status === 'failed' || pred.status === 'canceled') throw err(pred.error || 'Hugging Face generation failed');
  const rawOut = Array.isArray(pred.output) ? pred.output : (pred.output ? [pred.output] : []);
  if (!rawOut.length) throw err('Hugging Face (replicate) returned no output');
  onStatus('saving');
  const defExt = kind === 'video' ? 'mp4' : kind === 'audio' ? 'mp3' : 'png';
  for (const u of rawOut) if (typeof u === 'string') out.push({ kind, ...(await persistFromSource(chatId, u, defExt, {}, signal)) });
  return out;
 }

 // Partner provider: together / nebius (OpenAI-compatible /images/generations via HF Router)
 if ((route.provider === 'together' || route.provider === 'nebius') && kind === 'image') {
  onStatus('generating');
  const res = await fetch(`${routerUrl}/${route.provider}/v1/images/generations`, {
   method: 'POST',
   headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
   body: JSON.stringify({ model: route.providerId, prompt, width, height, n: count, response_format: 'b64_json' }),
   signal,
  });
  if (!res.ok) throw err(await readErrorText(res) || `Hugging Face (${route.provider}) error (${res.status})`, res.status);
  const data = await res.json();
  onStatus('saving');
  for (const item of data?.data || []) {
   if (item.b64_json) out.push({ kind: 'image', ...(await persistBuffer(chatId, Buffer.from(item.b64_json, 'base64'), 'image/png', 'png')) });
   else if (item.url) out.push({ kind: 'image', ...(await persistFromSource(chatId, item.url, 'png', {}, signal)) });
  }
  if (!out.length) throw err(`Hugging Face (${route.provider}) returned no image`);
  return out;
 }

 // Default: hf-inference
 for (let i = 0; i < count; i++) {
  onStatus(count > 1 ? `generating (${i + 1}/${count})` : 'generating');
  const url = `${routerUrl}/hf-inference/models/${route.providerId || model}`;
  const body = kind === 'image'
   ? { inputs: prompt, parameters: { width, height, ...(count > 1 ? { seed: Math.floor(Math.random() * 2147483647) } : {}) } }
   : { inputs: prompt };
  const res = await fetch(url, {
   method: 'POST',
   headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: kind === 'video' ? 'video/mp4' : kind === 'audio' ? 'audio/mpeg' : 'image/png' },
   body: JSON.stringify(body),
   signal,
  });
  if (!res.ok) throw err(await readErrorText(res) || `Hugging Face error (${res.status})`, res.status);
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
   const j = await res.json();
   const b64 = j?.image || j?.video || j?.audio || j?.[0]?.image;
   const u = j?.url || j?.video_url || j?.audio_url;
   const defExt = kind === 'video' ? 'mp4' : kind === 'audio' ? 'mp3' : 'png';
   const defMime = kind === 'video' ? 'video/mp4' : kind === 'audio' ? 'audio/mpeg' : 'image/png';
   if (u) out.push({ kind, ...(await persistFromSource(chatId, u, defExt, {}, signal)) });
   else if (b64) out.push({ kind, ...(await persistBuffer(chatId, Buffer.from(b64, 'base64'), defMime, defExt)) });
   else throw err(j?.error || 'Unexpected JSON response from Hugging Face');
  } else {
   const defExt = kind === 'video' ? 'mp4' : kind === 'audio' ? 'mp3' : 'png';
   const buf = Buffer.from(await res.arrayBuffer());
   out.push({ kind, ...(await persistBuffer(chatId, buf, ct, defExt)) });
  }
 }
 return out;
}

async function runFal(req, { signal, onStatus }) {
 const { key, model, prompt, options = {}, images = [], chatId } = req;
 const kind = options.kind || inferManualKind(model);
 const endpoint = (images.length && options.i2vApi) ? options.i2vApi : model;
 const input = { prompt };
 if (kind === 'image') {
  input.image_size = falImageSize(options.aspect || '1:1', options.quality || '1K');
  input.num_images = Math.max(1, Math.min(4, Number(options.count) || 1));
  if (images[0]) input.image_url = images[0];
 } else if (kind === 'video') {
  if (options.aspect) input.aspect_ratio = options.aspect;
  if (options.duration) input.duration = String(options.duration);
  if (options.resolution) input.resolution = options.resolution;
  if (typeof options.audio === 'boolean') input.generate_audio = options.audio;
  if (images[0]) input.image_url = images[0];
 } else if (kind === 'audio') {
  if (options.duration) input.seconds_total = Number(options.duration);
  if (options.duration && endpoint.includes('ace-step')) input.duration = Number(options.duration);
  if (options.instrumental) input.instrumental = true;
 }

 onStatus('queued');
 const submit = await fetch(`https://queue.fal.run/${endpoint}`, {
  method: 'POST',
  headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(input),
  signal,
 });
 if (!submit.ok) throw err(await readErrorText(submit) || `fal.ai error (${submit.status})`, submit.status);
 const ticket = await submit.json();
 const statusUrl = ticket.status_url, responseUrl = ticket.response_url;
 let data = ticket;

 if (statusUrl && responseUrl) {
  for (;;) {
   await sleep(1500, signal);
   const stRes = await fetch(statusUrl, { headers: { Authorization: `Key ${key}` }, signal });
   if (!stRes.ok) throw err(await readErrorText(stRes) || `fal.ai status error (${stRes.status})`, stRes.status);
   const st = await stRes.json();
   if (st.status === 'IN_QUEUE') onStatus('queued');
   else if (st.status === 'IN_PROGRESS') onStatus('rendering');
   else if (st.status === 'COMPLETED') {
    const fin = await fetch(responseUrl, { headers: { Authorization: `Key ${key}` }, signal });
    if (!fin.ok) throw err(await readErrorText(fin) || `fal.ai result error (${fin.status})`, fin.status);
    data = await fin.json();
    break;
   } else if (st.status === 'FAILED') {
    throw err(st.error || 'fal.ai generation failed');
   }
  }
 }

 const urls = [];
 if (Array.isArray(data?.images)) for (const it of data.images) if (it?.url) urls.push({ url: it.url, ext: 'png', kind: 'image' });
 if (data?.image?.url) urls.push({ url: data.image.url, ext: 'png', kind: 'image' });
 if (data?.video?.url) urls.push({ url: data.video.url, ext: 'mp4', kind: 'video' });
 if (data?.audio_file?.url) urls.push({ url: data.audio_file.url, ext: 'mp3', kind: 'audio' });
 if (data?.audio?.url) urls.push({ url: data.audio.url, ext: 'mp3', kind: 'audio' });
 if (!urls.length) throw err('fal.ai returned no media URL');

 onStatus('saving');
 const out = [];
 for (const item of urls) out.push({ kind: item.kind, ...(await persistFromSource(chatId, item.url, item.ext, {}, signal)) });
 return out;
}

async function runReplicate(req, { signal, onStatus }) {
 const { key, model, prompt, options = {}, images = [], chatId } = req;
 const kind = options.kind || inferManualKind(model);
 const input = { prompt };
 if (kind === 'image') {
  if (options.aspect) input.aspect_ratio = options.aspect;
  if (options.count && Number(options.count) > 1) input.num_outputs = Number(options.count);
  if (images[0]) input.image = images[0];
 } else if (kind === 'video') {
  if (options.aspect) input.aspect_ratio = options.aspect;
  if (options.duration) input.duration = Number(options.duration);
  if (images[0]) input.start_image = images[0];
 } else if (kind === 'audio') {
  if (options.duration) input.duration = Number(options.duration);
 }

 onStatus('queued');
 const res = await fetch(`https://api.replicate.com/v1/models/${model}/predictions`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ input }),
  signal,
 });
 if (!res.ok) throw err(await readErrorText(res) || `Replicate error (${res.status})`, res.status);
 let pred = await res.json();
 const pollUrl = pred?.urls?.get;

 while (pollUrl && !['succeeded', 'failed', 'canceled'].includes(pred.status)) {
  onStatus(pred.status === 'starting' ? 'queued' : 'rendering');
  await sleep(1500, signal);
  const pr = await fetch(pollUrl, { headers: { Authorization: `Bearer ${key}` }, signal });
  if (!pr.ok) throw err(await readErrorText(pr) || `Replicate poll error (${pr.status})`, pr.status);
  pred = await pr.json();
 }
 if (pred.status !== 'succeeded') throw err(pred.error || `Replicate generation ${pred.status || 'failed'}`);

 const rawOut = Array.isArray(pred.output) ? pred.output : (pred.output ? [pred.output] : []);
 const urls = rawOut.filter(u => typeof u === 'string' && u.startsWith('http'));
 if (!urls.length) throw err('Replicate returned no media URL');

 onStatus('saving');
 const fallbackExt = kind === 'video' ? 'mp4' : kind === 'audio' ? 'mp3' : 'png';
 const out = [];
 for (const u of urls) out.push({ kind, ...(await persistFromSource(chatId, u, fallbackExt, {}, signal)) });
 return out;
}

async function runGemini(req, { signal, onStatus }) {
 const { key, model, prompt, options = {}, images = [], chatId } = req;
 const kind = options.kind || inferManualKind(model);
 const base = 'https://generativelanguage.googleapis.com/v1beta/models';

 if (kind === 'image' && model.startsWith('imagen-')) {
  onStatus('generating');
  const res = await fetch(`${base}/${encodeURIComponent(model)}:predict?key=${encodeURIComponent(key)}`, {
   method: 'POST',
   headers: { 'Content-Type': 'application/json' },
   body: JSON.stringify({
    instances: [{ prompt }],
    parameters: {
     sampleCount: Math.max(1, Math.min(4, Number(options.count) || 1)),
     aspectRatio: options.aspect || '1:1',
    },
   }),
   signal,
  });
  if (!res.ok) throw err(await readErrorText(res) || `Gemini Imagen error (${res.status})`, res.status);
  const data = await res.json();
  const preds = data?.predictions || [];
  if (!preds.length) throw err('Imagen returned no images');
  const out = [];
  for (const p of preds) {
   if (p?.bytesBase64Encoded) {
    out.push({ kind: 'image', ...(await persistBuffer(chatId, Buffer.from(p.bytesBase64Encoded, 'base64'), p.mimeType || 'image/png', 'png')) });
   }
  }
  return out;
 }

 if (kind === 'image') {
  onStatus('generating');
  const parts = [{ text: prompt }];
  for (const dataUrl of images) {
   const m = String(dataUrl).match(/^data:([^;]+);base64,(.+)$/s);
   if (m) parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
  }
  const res = await fetch(`${base}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
   method: 'POST',
   headers: { 'Content-Type': 'application/json' },
   body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ['IMAGE', 'TEXT'] } }),
   signal,
  });
  if (!res.ok) throw err(await readErrorText(res) || `Gemini Image error (${res.status})`, res.status);
  const data = await res.json();
  const out = [];
  for (const cand of data?.candidates || []) {
   for (const part of cand?.content?.parts || []) {
    if (part?.inlineData?.data) {
     out.push({ kind: 'image', ...(await persistBuffer(chatId, Buffer.from(part.inlineData.data, 'base64'), part.inlineData.mimeType || 'image/png', 'png')) });
    }
   }
  }
  if (!out.length) throw err('Gemini did not return an image for this prompt');
  return out;
 }

 if (kind === 'video') {
  onStatus('queued');
  const instance = { prompt };
  if (images[0]) {
   const m = String(images[0]).match(/^data:([^;]+);base64,(.+)$/s);
   if (m) instance.image = { bytesBase64Encoded: m[2], mimeType: m[1] };
  }
  const parameters = { aspectRatio: options.aspect || '16:9' };
  if (options.duration) parameters.durationSeconds = Number(options.duration);
  if (options.resolution) parameters.resolution = options.resolution;
  const res = await fetch(`${base}/${encodeURIComponent(model)}:predictLongRunning?key=${encodeURIComponent(key)}`, {
   method: 'POST',
   headers: { 'Content-Type': 'application/json' },
   body: JSON.stringify({ instances: [instance], parameters }),
   signal,
  });
  if (!res.ok) throw err(await readErrorText(res) || `Gemini Veo error (${res.status})`, res.status);
  let op = await res.json();
  while (!op.done && op.name) {
   onStatus('rendering');
   await sleep(3000, signal);
   const pr = await fetch(`https://generativelanguage.googleapis.com/v1beta/${op.name}?key=${encodeURIComponent(key)}`, { signal });
   if (!pr.ok) throw err(await readErrorText(pr) || `Gemini Veo poll error (${pr.status})`, pr.status);
   op = await pr.json();
  }
  if (op.error) throw err(op.error.message || 'Veo generation failed');
  const samples = op?.response?.generateVideoResponse?.generatedSamples || op?.response?.videos || [];
  const uri = samples[0]?.video?.uri || samples[0]?.uri;
  if (!uri) throw err('Veo returned no video URI');
  onStatus('saving');
  const sep = uri.includes('?') ? '&' : '?';
  return [{ kind: 'video', ...(await persistFromSource(chatId, `${uri}${sep}key=${encodeURIComponent(key)}`, 'mp4', {}, signal)) }];
 }

 throw err(`Unsupported Gemini media kind: ${kind}`);
}

async function runElevenLabs(req, { signal, onStatus }) {
 const { key, model, prompt, options = {}, chatId } = req;
 onStatus('generating');
 const isSfx = model === 'sound_effects';
 const url = isSfx ? 'https://api.elevenlabs.io/v1/sound-generation' : 'https://api.elevenlabs.io/v1/music';
 const body = isSfx
  ? { text: prompt, duration_seconds: Math.min(22, Math.max(1, Number(options.duration) || 8)) }
  : { prompt, music_length_ms: Math.max(10000, Math.min(300000, (Number(options.duration) || 30) * 1000)), force_instrumental: !!options.instrumental };
 const res = await fetch(url, {
  method: 'POST',
  headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
  body: JSON.stringify(body),
  signal,
 });
 if (!res.ok) throw err(await readErrorText(res) || `ElevenLabs error (${res.status})`, res.status);
 const buf = Buffer.from(await res.arrayBuffer());
 return [{ kind: 'audio', ...(await persistBuffer(chatId, buf, res.headers.get('content-type') || 'audio/mpeg', 'mp3')) }];
}

async function runSuno(req, { signal, onStatus }) {
 const { key, model, prompt, options = {}, address = '', chatId } = req;
 const root = (address || 'https://api.sunoapi.org').replace(/\/+$/, '');
 onStatus('queued');
 const res = await fetch(`${root}/api/v1/generate`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({
   prompt,
   customMode: false,
   instrumental: !!options.instrumental,
   model: model || 'V4_5',
  }),
  signal,
 });
 if (!res.ok) throw err(await readErrorText(res) || `Suno API error (${res.status})`, res.status);
 const created = await res.json();
 const taskId = created?.data?.taskId || created?.taskId || created?.id;
 if (!taskId) throw err(created?.msg || created?.message || 'Suno API returned no taskId');

 for (;;) {
  await sleep(2500, signal);
  const pr = await fetch(`${root}/api/v1/generate/record-info?taskId=${encodeURIComponent(taskId)}`, {
   headers: { Authorization: `Bearer ${key}` },
   signal,
  });
  if (!pr.ok) throw err(await readErrorText(pr) || `Suno status error (${pr.status})`, pr.status);
  const info = await pr.json();
  const status = String(info?.data?.status || info?.status || '').toUpperCase();
  if (status === 'PENDING' || status === 'TEXT_SUCCESS') onStatus('rendering');
  else if (status === 'SUCCESS' || status === 'FIRST_SUCCESS') {
   const tracks = info?.data?.response?.sunoData || info?.data?.sunoData || info?.data || [];
   const list = Array.isArray(tracks) ? tracks : [tracks];
   const out = [];
   onStatus('saving');
   for (const tr of list) {
    const audioUrl = tr?.audioUrl || tr?.audio_url || tr?.streamAudioUrl;
    if (audioUrl) out.push({ kind: 'audio', title: tr?.title || '', ...(await persistFromSource(chatId, audioUrl, 'mp3', {}, signal)) });
   }
   if (!out.length) throw err('Suno finished without an audio URL');
   return out;
  } else if (status.includes('FAIL') || status.includes('ERROR')) {
   throw err(info?.data?.errorMessage || info?.msg || 'Suno generation failed');
  }
 }
}

async function runOpenAIImage(req, { signal, onStatus }) {
 const { key, model, prompt, options = {}, images = [], address = '', chatId } = req;
 const root = (address || 'https://api.openai.com/v1').replace(/\/+$/, '');
 onStatus('generating');
 const size = openaiSize(options.aspect || '1:1');
 const n = model === 'dall-e-3' ? 1 : Math.max(1, Math.min(4, Number(options.count) || 1));

 let res;
 if (images[0] && model !== 'dall-e-3') {
  const m = String(images[0]).match(/^data:([^;]+);base64,(.+)$/s);
  const form = new FormData();
  form.append('model', model);
  form.append('prompt', prompt);
  form.append('size', size);
  form.append('n', String(n));
  if (m) form.append('image', new Blob([Buffer.from(m[2], 'base64')], { type: m[1] }), 'input.png');
  res = await fetch(`${root}/images/edits`, { method: 'POST', headers: key ? { Authorization: `Bearer ${key}` } : {}, body: form, signal });
 } else {
  const body = { model, prompt, n, size };
  if (model === 'gpt-image-1') body.quality = options.quality === '2K' ? 'high' : 'auto';
  else if (model === 'dall-e-3') { body.quality = options.quality === '2K' ? 'hd' : 'standard'; body.response_format = 'b64_json'; }
  res = await fetch(`${root}/images/generations`, {
   method: 'POST',
   headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
   body: JSON.stringify(body),
   signal,
  });
 }
 if (!res.ok) throw err(await readErrorText(res) || `Image API error (${res.status})`, res.status);
 const data = await res.json();
 const out = [];
 for (const item of data?.data || []) {
  if (item.b64_json) out.push({ kind: 'image', ...(await persistBuffer(chatId, Buffer.from(item.b64_json, 'base64'), 'image/png', 'png')) });
  else if (item.url) out.push({ kind: 'image', ...(await persistFromSource(chatId, item.url, 'png', {}, signal)) });
 }
 if (!out.length) throw err('Image API returned no images');
 return out;
}

async function runOpenRouterImage(req, { signal, onStatus }) {
 const { key, model, prompt, options = {}, images = [], chatId } = req;
 onStatus('generating');
 const content = images.length
  ? [{ type: 'text', text: prompt }, ...images.map(url => ({ type: 'image_url', image_url: { url } }))]
  : prompt;
 const body = {
  model,
  messages: [{ role: 'user', content }],
  modalities: ['image', 'text'],
  ...(options.aspect ? { image_config: { aspect_ratio: options.aspect } } : {}),
 };
 const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
  method: 'POST',
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...OPENROUTER },
  body: JSON.stringify(body),
  signal,
 });
 if (!res.ok) throw err(await readErrorText(res) || `OpenRouter image error (${res.status})`, res.status);
 const data = await res.json();
 const msg = data?.choices?.[0]?.message || {};
 const out = [];
 for (const img of msg.images || []) {
  const url = img?.image_url?.url || img?.url;
  if (url) out.push({ kind: 'image', ...(await persistFromSource(chatId, url, 'png', {}, signal)) });
 }
 if (!out.length && Array.isArray(msg.content)) {
  for (const part of msg.content) {
   const url = part?.image_url?.url;
   if (url) out.push({ kind: 'image', ...(await persistFromSource(chatId, url, 'png', {}, signal)) });
  }
 }
 if (!out.length) throw err(typeof msg.content === 'string' && msg.content ? msg.content : 'OpenRouter did not return an image');
 return out;
}

async function generate(req, ctx) {
 const p = req.provider;
 if (p === 'huggingface') return runHuggingFace(req, ctx);
 if (p === 'fal') return runFal(req, ctx);
 if (p === 'replicate') return runReplicate(req, ctx);
 if (p === 'gemini') return runGemini(req, ctx);
 if (p === 'elevenlabs') return runElevenLabs(req, ctx);
 if (p === 'suno') return runSuno(req, ctx);
 if (p === 'openai' || p === 'custom' || /^custom-/.test(p || '')) return runOpenAIImage(req, ctx);
 if (p === 'openrouter') return runOpenRouterImage(req, ctx);
 throw err(`Media generation is not supported for provider "${p}"`);
}

function register(fromApp) {
 ipcMain.on('media:generate', async (event, id, request) => {
  if (!fromApp(event)) return;
  const sender = event.sender;
  const controller = new AbortController();
  runs.set(id, controller);
  const send = payload => { if (!sender.isDestroyed()) sender.send('media:event', { id, ...payload }); };
  try {
   const items = await generate(request, {
    signal: controller.signal,
    onStatus: stage => send({ type: 'status', stage }),
   });
   send({ type: 'done', items });
  } catch (error) {
   if (controller.signal.aborted || error?.name === 'AbortError') send({ type: 'abort' });
   else send({ type: 'error', status: error?.status || 0, message: error?.message || 'Media generation failed' });
  } finally {
   runs.delete(id);
  }
 });

 ipcMain.on('media:abort', (event, id) => {
  if (fromApp(event)) runs.get(id)?.abort();
 });

 ipcMain.handle('media:save', async (event, mediaUrl, suggestedName = '') => {
  if (!fromApp(event) || typeof mediaUrl !== 'string') return { saved: false };
  try {
   const u = new URL(mediaUrl), [, chat, name] = u.pathname.split('/');
   if (u.protocol !== `${SCHEME}:` || u.host !== 'chat' || !CHAT_RE.test(chat || '') || !FILE_RE.test(name || '')) return { saved: false };
   const src = path.join(mediaDir(chat), name);
   const ext = path.extname(name).slice(1) || 'png';
   const base = suggestedName ? suggestedName.replace(/[^a-zA-Z0-9а-яА-ЯёЁ _-]/g, '').trim().slice(0, 48) : `openghost-${name.slice(0, 8)}`;
   const res = await dialog.showSaveDialog({ defaultPath: `${base || 'openghost'}.${ext}` });
   if (res.canceled || !res.filePath) return { saved: false };
   await fs.promises.copyFile(src, res.filePath);
   return { saved: true, path: res.filePath };
  } catch {
   return { saved: false };
  }
 });
}

async function forget(chat) {
 if (!CHAT_RE.test(String(chat || ''))) return;
 try { await fs.promises.rm(mediaDir(chat), { recursive: true, force: true }); } catch {}
}

function cancelAll() {
 for (const controller of runs.values()) controller.abort();
 runs.clear();
}

module.exports = {
 SCHEME,
 MEDIA_PROVIDERS,
 CATALOGS,
 OPENAI_MEDIA_MODELS,
 isMediaProvider: p => MEDIA_PROVIDERS.has(p),
 registerScheme,
 serve,
 forget,
 cancelAll,
 models,
 stream,
 account,
 generate,
 register,
 aspectToDims,
};
