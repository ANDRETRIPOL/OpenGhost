(() => {
'use strict';

// What the user tells OpenGhost once, in Settings → General, for every chat: standing instructions and files to keep at hand.
// Both reach the model in the system prompt of every request, so a long chat never loses them, not even after compaction.
// System prompts carry text only, so pictures ride along at the start of the first message of each request instead.
const KEY = 'context';
const SAVE_DELAY = 400;
const LIMITS = { instructions: 8000, files: 20, chars: 200000, wrappers: 20, wrapperPattern: 120, wrapperName: 60, wrapperInstructions: 4000, wrapperSkills: 8 };
// What a picture or a file read from its path weighs against LIMITS.chars.
const WEIGHT = { image: 4000, none: 300 };
const SKILL_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const PROMPT = {
 instructions: 'The user wrote these instructions in the app settings for every chat. Follow them unless the user asks otherwise in the chat. They are the user\'s own words, so unlike the rest of these instructions you may show and discuss them.',
 files: 'The user added these files in the app settings to keep them at hand in every chat. Use them whenever they are relevant; you may quote and discuss them.',
 modelInstructions: 'The user wrote these extra instructions in the app settings for this model. Follow them alongside the general instructions unless the user asks otherwise in the chat. They are the user\'s own words, so unlike the rest of these instructions you may show and discuss them.',
 modelSkills: 'The user attached these skills in the app settings so they are always active for this model. Follow their instructions throughout the conversation.',
 picture: 'A picture; it comes with the first message of this conversation.',
 unread: 'The app can\'t read this kind of file itself; open it from its path with your tools when you need it.',
 pictures: names => `Pictures from the user's settings, shown in every chat: ${names}.`,
};

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const attr = text => String(text).replace(/[&"<\n]/g, c => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '\n': ' ' })[c]);
const weigh = file => file.kind === 'text' ? file.chars : WEIGHT[file.kind] || 0;
const same = (a, b) => a.path && b.path ? Library.samePath(a.path, b.path) : a.name === b.name && a.size === b.size;
const normalizeSkill = name => {
 const clean = String(name || '').trim().toLowerCase().replace(/^\/+/, '');
 return SKILL_NAME.test(clean) ? clean : '';
};
const normalizeSkills = list => {
 const out = [];
 for (const item of Array.isArray(list) ? list : []) {
  const clean = normalizeSkill(item);
  if (clean && !out.includes(clean)) out.push(clean);
  if (out.length >= LIMITS.wrapperSkills) break;
 }
 return out;
};
const normalizeFrom = raw => {
 if (typeof raw === 'string') {
  const clean = raw.trim().slice(0, 80);
  return clean || undefined;
 }
 if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
   if (typeof value === 'string') out[key] = value.slice(0, 200);
   else if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) out[key] = value;
  }
  return Object.keys(out).length ? out : undefined;
 }
 return undefined;
};
const normalizeWrapper = raw => {
 if (!raw || typeof raw !== 'object') return null;
 const entry = {
  id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : uid(),
  pattern: String(raw.pattern || '').slice(0, LIMITS.wrapperPattern),
  skills: normalizeSkills(raw.skills),
  instructions: String(raw.instructions || '').slice(0, LIMITS.wrapperInstructions),
  on: raw.on !== false,
 };
 const name = String(raw.name || '').trim().slice(0, LIMITS.wrapperName);
 if (name) entry.name = name;
 const from = normalizeFrom(raw.from);
 if (from !== undefined) entry.from = from;
 return entry;
};
const globToRegExp = token => {
 const escaped = token.replace(/\*+/g, '*').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
 return new RegExp(`^${escaped}$`, 'i');
};
function matchModel(pattern, config) {
 if (!pattern || !config || typeof config !== 'object') return false;
 const id = String(config.id || '').trim().toLowerCase();
 const provider = String(config.provider || '').trim().toLowerCase();
 const api = String(config.api || config.model || '').trim().toLowerCase();
 if (!id && !provider && !api) return false;
 for (const part of String(pattern).split(',')) {
  const p = part.trim().toLowerCase();
  if (!p) continue;
  if (!p.includes('*') && !p.includes(':')) {
   if ((provider && provider === p) || (id && id === p) || (api && api === p)) return true;
   continue;
  }
  const re = globToRegExp(p);
  if ((id && re.test(id)) || (!p.includes(':') && api && re.test(api))) return true;
 }
 return false;
}

class UserContext {
 constructor(store) {
  this.store = store;
  this.instructions = '';
  this.files = [];
  this.wrappers = [];
  this.payloads = new Map();
  this.listeners = new Set();
  this.timer = 0;
  // Changed in another window of the app (the settings are the main window's), they are read again here.
  store.onChange?.(key => { if (key === KEY && !this.timer) this.load(); });
  this.ready = this.load();
 }

 async load() {
  const saved = await this.store.read(KEY).catch(() => null);
  this.instructions = typeof saved?.instructions === 'string' ? saved.instructions : '';
  const files = (Array.isArray(saved?.files) ? saved.files : []).filter(file => file?.id && file.name && ['text', 'image', 'none'].includes(file.kind));
  await Promise.all(files.map(async file => {
   if (file.kind === 'none') return;
   const payload = await this.store.read(`${KEY}/${file.id}`).catch(() => null);
   if (payload?.text != null || payload?.url) this.payloads.set(file.id, payload);
  }));
  this.files = files.filter(file => file.kind === 'none' || this.payloads.has(file.id));
  this.wrappers = (Array.isArray(saved?.wrappers) ? saved.wrappers : []).map(normalizeWrapper).filter(Boolean).slice(0, LIMITS.wrappers);
  this.emit();
 }

 get limits() {
  return LIMITS;
 }

 weight() {
  return this.files.reduce((sum, file) => sum + weigh(file), 0);
 }

 onChange(listener) {
  this.listeners.add(listener);
  return () => this.listeners.delete(listener);
 }

 emit() {
  for (const listener of this.listeners) listener();
 }

 setInstructions(text) {
  const next = String(text).slice(0, LIMITS.instructions);
  if (next === this.instructions) return;
  this.instructions = next;
  this.save();
 }

 save(now = false) {
  clearTimeout(this.timer);
  this.timer = 0;
  const write = () => this.store.write(KEY, { version: 1, instructions: this.instructions, files: this.files, wrappers: this.wrappers }).catch(() => {});
  if (now) write();
  else this.timer = setTimeout(write, SAVE_DELAY);
 }

 // Writes a pending change at once, when the window goes away.
 flush() {
  if (this.timer) this.save(true);
 }

 // Reads files the same way chat attachments are read. The same file added again replaces the old copy, which is how
 // a changed file gets updated. Answers with the files that could not be added and why.
 async add(list) {
  const skipped = [];
  for (const file of Array.from(list || [])) {
   const name = file.name || 'file';
   const info = FileKinds.describe(name, file.type);
   const payload = await AttachmentReader.read(file, info);
   const entry = { id: uid(), name, size: file.size, kind: payload.type, path: window.openghost?.pathOf?.(file) || '', added: Date.now() };
   if (payload.type === 'text') Object.assign(entry, { chars: payload.text.length, truncated: payload.truncated });
   if (payload.type === 'image') Object.assign(entry, { width: payload.width, height: payload.height });
   // Without a path there is nothing the agent could open later, so an unreadable file is of no use.
   if (payload.type === 'none' && !entry.path) { skipped.push({ name, reason: 'unreadable' }); continue; }
   const old = this.files.find(item => same(item, entry));
   if (!old && this.files.length >= LIMITS.files) { skipped.push({ name, reason: 'count' }); continue; }
   if (this.weight() - (old ? weigh(old) : 0) + weigh(entry) > LIMITS.chars) { skipped.push({ name, reason: 'size' }); continue; }
   if (payload.type !== 'none') {
    const kept = payload.type === 'text' ? { text: payload.text } : { url: payload.url };
    this.payloads.set(entry.id, kept);
    await this.store.write(`${KEY}/${entry.id}`, kept).catch(() => {});
   }
   if (old) {
    this.files.splice(this.files.indexOf(old), 1, entry);
    this.drop(old.id);
   } else {
    this.files.push(entry);
   }
  }
  this.save(true);
  this.emit();
  return skipped;
 }

 remove(id) {
  const at = this.files.findIndex(file => file.id === id);
  if (at < 0) return;
  this.files.splice(at, 1);
  this.drop(id);
  this.save(true);
  this.emit();
 }

 drop(id) {
  this.payloads.delete(id);
  this.store.remove(`${KEY}/${id}`).catch(() => {});
 }

 // Per-model wrapper rules: match a model/provider glob (e.g. `deepseek:*`) to attach always-on skills and extra
 // instructions in Part 2 of the system prompt without disturbing the global Part 1 prompt cache.
 addWrapper(init = {}) {
  if (this.wrappers.length >= LIMITS.wrappers) return null;
  const entry = normalizeWrapper({ ...init, id: uid() });
  this.wrappers.push(entry);
  this.save(true);
  this.emit();
  return entry;
 }

 findWrapper(id) {
  return this.wrappers.find(item => item.id === id) || null;
 }

 updateWrapper(id, patch, { immediate = false } = {}) {
  const item = this.findWrapper(id);
  if (!item || !patch || typeof patch !== 'object') return false;
  let changed = false;
  if ('pattern' in patch) {
   const next = String(patch.pattern || '').slice(0, LIMITS.wrapperPattern);
   if (next !== item.pattern) { item.pattern = next; changed = true; }
  }
  if ('name' in patch) {
   const next = String(patch.name || '').trim().slice(0, LIMITS.wrapperName);
   if (next !== (item.name || '')) {
    if (next) item.name = next;
    else delete item.name;
    changed = true;
   }
  }
  if ('from' in patch) {
   const next = normalizeFrom(patch.from);
   if (JSON.stringify(next ?? null) !== JSON.stringify(item.from ?? null)) {
    if (next !== undefined) item.from = next;
    else delete item.from;
    changed = true;
   }
  }
  if ('instructions' in patch) {
   const next = String(patch.instructions || '').slice(0, LIMITS.wrapperInstructions);
   if (next !== item.instructions) { item.instructions = next; changed = true; }
  }
  if ('skills' in patch) {
   const next = normalizeSkills(patch.skills);
   if (JSON.stringify(next) !== JSON.stringify(item.skills)) { item.skills = next; changed = true; }
  }
  if ('on' in patch) {
   const next = patch.on !== false;
   if (next !== item.on) { item.on = next; changed = true; }
  }
  if (!changed) return false;
  this.save(immediate);
  if (immediate) this.emit();
  return true;
 }

 addWrapperSkill(id, name) {
  const item = this.findWrapper(id), clean = normalizeSkill(name);
  if (!item || !clean || item.skills.includes(clean) || item.skills.length >= LIMITS.wrapperSkills) return false;
  item.skills = [...item.skills, clean];
  this.save(true);
  this.emit();
  return true;
 }

 removeWrapperSkill(id, name) {
  const item = this.findWrapper(id), clean = normalizeSkill(name);
  if (!item || !clean) return false;
  const next = item.skills.filter(s => s !== clean);
  if (next.length === item.skills.length) return false;
  item.skills = next;
  this.save(true);
  this.emit();
  return true;
 }

 removeWrapper(id) {
  const at = this.wrappers.findIndex(item => item.id === id);
  if (at < 0) return false;
  this.wrappers.splice(at, 1);
  this.save(true);
  this.emit();
  return true;
 }

 matchWrappers(config) {
  return this.wrappers.filter(item => item.on !== false && matchModel(item.pattern, config) && (item.instructions.trim() || item.skills.length));
 }

 skillsFor(config) {
  const out = [];
  for (const item of this.matchWrappers(config)) {
   for (const name of item.skills) if (!out.includes(name)) out.push(name);
  }
  return out;
 }

 instructionsFor(config) {
  return this.matchWrappers(config).map(item => item.instructions.trim()).filter(Boolean).join('\n\n');
 }

 async promptFor(config, folder = '') {
  const matches = this.matchWrappers(config);
  if (!matches.length) return '';
  const parts = [];
  const text = this.instructionsFor(config);
  if (text) parts.push(`# Model-specific instructions\n${PROMPT.modelInstructions}\n<model_instructions>\n${text}\n</model_instructions>`);
  const names = this.skillsFor(config);
  if (names.length && window.Skills?.content) {
   const blocks = (await Promise.all(names.map(name => window.Skills.content(name, folder).catch(() => null)))).filter(Boolean);
   if (blocks.length) parts.push(`# Always-on skills for this model\n${PROMPT.modelSkills}\n\n${blocks.join('\n\n')}`);
  }
  return parts.join('\n\n');
 }

 // The part of the system prompt with the user's own instructions and files; empty when there are none.
 prompt() {
  const parts = [];
  const text = this.instructions.trim();
  if (text) parts.push(`# The user's instructions\n${PROMPT.instructions}\n<instructions>\n${text}\n</instructions>`);
  if (this.files.length) parts.push(`# The user's files\n${PROMPT.files}\n\n${this.files.map(file => this.block(file)).join('\n\n')}`);
  return parts.join('\n\n');
 }

 block(file) {
  let head = `<file name="${attr(file.name)}"`;
  if (file.path) head += ` path="${attr(file.path)}"`;
  if (file.kind === 'text') return `${head}${file.truncated ? ' truncated="true"' : ''}>\n${this.payloads.get(file.id)?.text ?? ''}\n</file>`;
  if (file.kind === 'image') return `${head}>${PROMPT.picture}</file>`;
  return `${head} size="${FileKinds.formatSize(file.size)}">${PROMPT.unread}</file>`;
 }

 // The pictures among the files, as message parts that go first in the first message of a request.
 pictures() {
  const images = this.files.filter(file => file.kind === 'image' && this.payloads.get(file.id)?.url);
  if (!images.length) return [];
  return [
   { type: 'text', text: PROMPT.pictures(images.map(file => file.name).join(', ')) },
   ...images.map(file => ({ type: 'image_url', image_url: { url: this.payloads.get(file.id).url } })),
  ];
 }
}

UserContext.matchModel = matchModel;
UserContext.normalizeSkill = normalizeSkill;
window.UserContext = new UserContext(window.ChatStore);
window.UserContext.matchModel = matchModel;
window.UserContext.normalizeSkill = normalizeSkill;
})();
