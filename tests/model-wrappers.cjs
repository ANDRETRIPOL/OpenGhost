'use strict';
// Per-model wrapper rules: always-on skills + extra instructions injected into Part 2 of system()/systemFor().
// Runs real user-context.js, chat.js, and i18n*.js in a lightweight vm context; no network or model is touched.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

let count = 0;
const check = (name, ok, detail = '') => {
 assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`);
 count++;
 console.log(`ok  ${name}`);
};

(async () => {
 // --- 1. In-memory ChatStore + Skills stand-in ----------------------------------------------------------------------
 const db = new Map();
 const storeListeners = new Set();
 const ChatStore = {
  async read(key) { return db.has(key) ? JSON.parse(JSON.stringify(db.get(key))) : null; },
  async write(key, val) { db.set(key, JSON.parse(JSON.stringify(val))); },
  async remove(key) { db.delete(key); },
  onChange(fn) { storeListeners.add(fn); return () => storeListeners.delete(fn); },
 };

 const skillCatalog = {
  ponytail: '<skill_content name="ponytail">\nUse careful verification steps.\n</skill_content>',
  'code-review': '<skill_content name="code-review">\nCheck edge cases first.\n</skill_content>',
  'project-only': '<skill_content name="project-only">\nProject specific rule.\n</skill_content>',
 };
 const Skills = {
  ready: Promise.resolve(),
  items: [
   { name: 'ponytail', description: 'Verification skill' },
   { name: 'code-review', description: 'Review skill' },
  ],
  find(name, folder) {
   if (name === 'project-only' && folder === '/repo') return { name, description: 'Project skill' };
   return this.items.find(s => s.name === name) || null;
  },
  mentions(text, folder) {
   const out = [];
   for (const m of String(text || '').matchAll(/(^|[\s(])\/([a-z0-9][a-z0-9-]{0,63})(?=$|[\s.,;:!?)])/g)) {
    if (this.find(m[2], folder) && !out.includes(m[2])) out.push(m[2]);
   }
   return out;
  },
  loaded() { return new Set(); },
  async content(name, folder) {
   if (name === 'project-only' && folder !== '/repo') return null;
   return skillCatalog[name] || null;
  },
 };

 const ctx = {
  window: { ChatStore, Skills },
  ChatStore,
  Skills,
  Library: { samePath: (a, b) => a === b },
  FileKinds: { describe: () => ({ name: 'Text' }), formatSize: n => `${n} B` },
  AttachmentReader: {},
  setTimeout,
  clearTimeout,
  console,
 };
 ctx.window.window = ctx.window;
 vm.createContext(ctx);
 vm.runInContext(read('user-context.js'), ctx);
 const UC = ctx.window.UserContext;
 await UC.ready;

 // --- 2. Pattern matching -------------------------------------------------------------------------------------------
 const ds = { id: 'deepseek:deepseek-chat', provider: 'deepseek', api: 'deepseek-chat', name: 'DeepSeek' };
 const orDs = { id: 'openrouter:deepseek/deepseek-v3.2', provider: 'openrouter', api: 'deepseek/deepseek-v3.2', name: 'DeepSeek V3.2' };
 const gpt = { id: 'openai:gpt-5.4', provider: 'openai', api: 'gpt-5.4', name: 'GPT-5.4' };
 const claude = { id: 'anthropic:claude-sonnet-4-6', provider: 'anthropic', api: 'claude-sonnet-4-6', name: 'Claude Sonnet' };

 check('glob deepseek:* matches deepseek model', UC.matchModel('deepseek:*', ds));
 check('glob deepseek:* rejects openai model', !UC.matchModel('deepseek:*', gpt));
 check('bare provider name deepseek matches deepseek:*', UC.matchModel('deepseek', ds));
 check('bare provider name deepseek rejects openrouter', !UC.matchModel('deepseek', orDs));
 check('glob openrouter:deepseek/* matches openrouter deepseek', UC.matchModel('openrouter:deepseek/*', orDs));
 check('comma-separated patterns match either', UC.matchModel('deepseek:*, openrouter:deepseek/*', orDs) && UC.matchModel('deepseek:*, openrouter:deepseek/*', ds));
 check('api glob without colon matches across providers', UC.matchModel('deepseek*', ds) && UC.matchModel('deepseek*', orDs));
 check('exact model id matches case-insensitively', UC.matchModel('OpenAI:GPT-5.4', gpt) && !UC.matchModel('OpenAI:GPT-5.4', claude));
 check('wildcard * matches every model', UC.matchModel('*', ds) && UC.matchModel('*', gpt));
 check('regex metacharacters are escaped safely', UC.matchModel('openai:gpt-5.4', gpt) && !UC.matchModel('openai:gpt-5.4', { id: 'openai:gpt-5X4', provider: 'openai', api: 'gpt-5X4' }));
 check('empty pattern or missing config returns false', !UC.matchModel('', ds) && !UC.matchModel('deepseek:*', null));

 // --- 3. CRUD, normalization & persistence --------------------------------------------------------------------------
 const w1 = UC.addWrapper({ pattern: 'deepseek:*', skills: ['/Ponytail', 'ponytail', 'BAD SKILL!'], instructions: 'Prefer concise diffs.' });
 check('addWrapper normalizes & deduplicates skills', JSON.stringify(w1.skills) === JSON.stringify(['ponytail']));
 check('addWrapper persists to ChatStore', Array.isArray(db.get('context')?.wrappers) && db.get('context').wrappers.length === 1);

 check('addWrapperSkill appends valid skill', UC.addWrapperSkill(w1.id, 'code-review') && w1.skills.length === 2);
 check('addWrapperSkill rejects duplicate', !UC.addWrapperSkill(w1.id, 'ponytail'));
 check('addWrapperSkill rejects invalid slug', !UC.addWrapperSkill(w1.id, '../etc/passwd'));
 check('removeWrapperSkill removes skill', UC.removeWrapperSkill(w1.id, 'code-review') && JSON.stringify(w1.skills) === JSON.stringify(['ponytail']));

 const w2 = UC.addWrapper({ pattern: 'deepseek:*, openrouter:deepseek/*', skills: ['code-review', 'missing-skill'], instructions: 'Always verify with tests.' });
 check('multi-rule merge combines instructions and skills in order',
  UC.instructionsFor(ds) === 'Prefer concise diffs.\n\nAlways verify with tests.' &&
  JSON.stringify(UC.skillsFor(ds)) === JSON.stringify(['ponytail', 'code-review', 'missing-skill'])
 );

 // Reload from store to verify persistence round-trip.
 await UC.load();
 check('load() restores saved wrappers cleanly', UC.wrappers.length === 2 && UC.wrappers[0].pattern === 'deepseek:*');

 // --- 4. promptFor() output & disabled/missing handling -------------------------------------------------------------
 const dsPrompt = await UC.promptFor(ds, '/repo');
 check('promptFor includes model instructions block', dsPrompt.includes('# Model-specific instructions') && dsPrompt.includes('<model_instructions>\nPrefer concise diffs.\n\nAlways verify with tests.\n</model_instructions>'));
 check('promptFor includes always-on skills blocks', dsPrompt.includes('# Always-on skills for this model') && dsPrompt.includes('<skill_content name="ponytail">') && dsPrompt.includes('<skill_content name="code-review">'));
 check('promptFor gracefully skips missing skills', !dsPrompt.includes('missing-skill'));
 check('promptFor returns empty string for non-matching model', (await UC.promptFor(gpt, '/repo')) === '');

 UC.updateWrapper(w1.id, { on: false }, { immediate: true });
 const dsAfterToggle = await UC.promptFor(ds, '/repo');
 check('disabled wrapper is excluded from promptFor', !dsAfterToggle.includes('Prefer concise diffs.') && dsAfterToggle.includes('Always verify with tests.'));
 UC.updateWrapper(w1.id, { on: true }, { immediate: true });

 // --- 5. Real Chat.system() & Chat.systemFor() integration ----------------------------------------------------------
 const chatCtx = {
  window: {
   UserContext: UC,
   Skills,
   Memory: { ready: Promise.resolve(), on: false, lines: () => '' },
   AgentPrompt: {
    chat: () => 'STATIC_PLAIN_PROMPT',
    build: () => 'STATIC_AGENT_PROMPT',
    environment: ({ folder }) => `ENV:${folder}`,
    guide: g => `GUIDE:${g.text}`,
   },
   AgentTools: {
    environment: async () => ({ os: 'win32' }),
    guide: async () => null,
    schemas: [],
   },
   I18n: { t: k => k, has: () => false, lang: 'en' },
   addEventListener() {},
  },
  document: { createElement: () => ({}), querySelector: () => null },
  UserContext: UC,
  Skills,
  Memory: { ready: Promise.resolve(), on: false, lines: () => '' },
  AgentPrompt: {
   chat: () => 'STATIC_PLAIN_PROMPT',
   build: () => 'STATIC_AGENT_PROMPT',
   environment: ({ folder }) => `ENV:${folder}`,
   guide: g => `GUIDE:${g.text}`,
  },
  AgentTools: {
   environment: async () => ({ os: 'win32' }),
   guide: async () => null,
   schemas: [],
  },
  I18n: { t: k => k, has: () => false, lang: 'en' },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  setTimeout,
  clearTimeout,
  console,
 };
 chatCtx.window.window = chatCtx.window;
 vm.createContext(chatCtx);
 vm.runInContext(read('chat.js'), chatCtx);
 const Chat = chatCtx.window.Chat;

 const fakeChat = Object.create(Chat.prototype);
 fakeChat.isPlainChat = conv => !!conv.plain;
 fakeChat.agent = conv => !conv.plain;
 fakeChat.config = conv => conv.cfg;
 fakeChat.cwd = conv => conv.folder || '/repo';
 fakeChat.library = { isHome: () => false };
 fakeChat.recordLimit = () => 6000;
 fakeChat.chatToolsFor = () => [];
 fakeChat.history = () => [];

 const gptAgent = await fakeChat.system({ cfg: gpt, folder: '/repo' });
 const dsAgent = await fakeChat.system({ cfg: ds, folder: '/repo' });
 check('Chat.system Part 1 is identical (prompt cache preserved)', gptAgent[0] === dsAgent[0] && gptAgent[0].includes('STATIC_AGENT_PROMPT'));
 check('Chat.system Part 2 injects wrapper only for matching model',
  dsAgent[1].includes('<skill_content name="ponytail">') &&
  dsAgent[1].includes('Prefer concise diffs.') &&
  !gptAgent[1].includes('<skill_content name="ponytail">')
 );

 // Multi-model systemFor: each slot gets its own wrapper.
 const slotGpt = await fakeChat.systemFor({ plain: true, cfg: gpt, folder: '/repo' }, gpt, {});
 const slotDs = await fakeChat.systemFor({ plain: true, cfg: ds, folder: '/repo' }, ds, {});
 check('Chat.systemFor Part 1 stays identical across slots', slotGpt[0] === slotDs[0]);
 check('Chat.systemFor Part 2 isolates wrapper to matching slot',
  slotDs[1].includes('<skill_content name="ponytail">') && !slotGpt[1].includes('<skill_content name="ponytail">')
 );

 // Helper running DeepSeek inside a Claude conversation uses conv.turn.config.
 const helperSys = await fakeChat.system({ cfg: claude, folder: '/repo', turn: { config: ds } });
 check('Chat.system uses conv.turn.config for helper model override', helperSys[1].includes('<skill_content name="ponytail">'));

 // withSkills avoids duplicating a /ponytail mention when already active via wrapper.
 const deduped = await fakeChat.withSkills({ cfg: ds, folder: '/repo' }, 'run /ponytail now', 'run /ponytail now');
 check('withSkills does not re-inject skill already active via wrapper',
  typeof deduped === 'string' && !deduped.includes('<skill_content name="ponytail">') && deduped.includes('ponytail')
 );

 // removeWrapper cleans up completely.
 UC.removeWrapper(w1.id);
 UC.removeWrapper(w2.id);
 check('removeWrapper deletes all rules', UC.wrappers.length === 0 && (await UC.promptFor(ds, '/repo')) === '');

 // --- 5b. Wrapper name & source metadata (from) survive UI edits and reload ------------------------------------------
 const wMeta = UC.addWrapper({
  pattern: 'chatgpt:*, openai:*',
  name: 'Concise GPT',
  from: { kind: 'stack', label: 'stack', file: 'openghost-wrappers.toml' },
  instructions: 'Be brief.',
 });
 check('normalizeWrapper keeps optional name and from metadata',
  wMeta.name === 'Concise GPT' && wMeta.from?.kind === 'stack' && wMeta.from?.file === 'openghost-wrappers.toml');
 UC.updateWrapper(wMeta.id, { on: false, name: 'Concise GPT v2' }, { immediate: true });
 await UC.load();
 const reloaded = UC.findWrapper(wMeta.id);
 check('updateWrapper and reload preserve from metadata and updated name',
  reloaded?.name === 'Concise GPT v2' && reloaded?.on === false && reloaded?.from?.kind === 'stack' && reloaded?.from?.label === 'stack');
 UC.updateWrapper(wMeta.id, { name: '' }, { immediate: true });
 check('clearing name omits empty name field while keeping from', !('name' in UC.findWrapper(wMeta.id)) && UC.findWrapper(wMeta.id).from?.kind === 'stack');
 UC.removeWrapper(wMeta.id);

 // --- 5c. Compound pattern formatting & multi-select model picker ---------------------------------------------------
 const uiSandbox = {
  console,
  I18n: {
   t: (key, params = {}) => ({
    'settings.wrappers.choose': 'Choose model',
    'settings.wrappers.allOf': `All ${params.provider || ''} models`,
    'settings.wrappers.searchModel': 'Search models or type a pattern…',
    'settings.wrappers.usePattern': `Use pattern “${params.pattern || ''}”`,
    'settings.wrappers.noModels': 'No connected models yet',
   }[key] || key),
  },
 };
 uiSandbox.window = uiSandbox;
 vm.runInNewContext(read('settings-general.js'), uiSandbox, { filename: 'settings-general.js' });
 const fakeGen = Object.create(uiSandbox.GeneralSettings.prototype);
 fakeGen.settings = {
  models: [
   { id: 'chatgpt:gpt-6.3-astra', provider: 'chatgpt', name: 'GPT-6.3 Astra' },
   { id: 'openai:gpt-5.6-luna', provider: 'openai', name: 'GPT-5.6 Luna' },
  ],
  providerName: p => ({ chatgpt: 'ChatGPT', openai: 'OpenAI' }[p] || p),
 };
 check('wrapperLabel formats single provider, compound providers, and mixed model+provider lists',
  fakeGen.wrapperLabel('chatgpt:*').text === 'All ChatGPT models' &&
  fakeGen.wrapperLabel('chatgpt:*, openai:*').text === 'ChatGPT, OpenAI' &&
  fakeGen.wrapperLabel('chatgpt:gpt-6.3-astra, openai:*').text === 'GPT-6.3 Astra, OpenAI');
 const menuList = { innerHTML: '' };
 const wMulti = UC.addWrapper({ pattern: 'chatgpt:*, openai:*', instructions: 'Hi' });
 fakeGen.context = UC;
 fakeGen.wrapperMenu = { querySelector: sel => sel === '.wrapper-menu-list' ? menuList : null };
 fakeGen.paintModelMenu(wMulti.id, '');
 check('paintModelMenu marks multiple selected providers aria-selected="true"',
  menuList.innerHTML.includes('data-value="chatgpt:*" aria-selected="true"') &&
  menuList.innerHTML.includes('data-value="openai:*" aria-selected="true"') &&
  menuList.innerHTML.includes('data-value="chatgpt:gpt-6.3-astra" aria-selected="false"'));
 check('files add button is looked up inside the files block, not the wrapper add button',
  read('settings-general.js').includes("this.block.querySelector('.general-drop').addEventListener('click', () => this.picker.click())") &&
  !read('settings-general.js').includes("root.querySelector('.general-drop')"));
 UC.removeWrapper(wMulti.id);

 // --- 6. All 7 locales have every settings.wrappers* key ------------------------------------------------------------
 const keys = [
  'settings.wrappers',
  'settings.wrappers.hint',
  'settings.wrappers.add',
  'settings.wrappers.choose',
  'settings.wrappers.allOf',
  'settings.wrappers.searchModel',
  'settings.wrappers.usePattern',
  'settings.wrappers.noModels',
  'settings.wrappers.name',
  'settings.wrappers.name.placeholder',
  'settings.wrappers.toggle',
  'settings.wrappers.remove',
  'settings.wrappers.skill.add',
  'settings.wrappers.skill.search',
  'settings.wrappers.skill.use',
  'settings.wrappers.skill.empty',
  'settings.wrappers.skill.remove',
  'settings.wrappers.skill.missing',
  'settings.wrappers.instructions',
  'settings.wrappers.instructions.placeholder',
 ];
 for (const file of ['i18n.js', 'i18n-fr.js', 'i18n-it.js', 'i18n-pt.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-zh.js']) {
  const src = read(file);
  const missing = keys.filter(k => !src.includes(`'${k}':`));
  check(`${file} has all ${keys.length} wrapper i18n keys`, missing.length === 0, missing.join(', '));
 }

 console.log(`\n${count} checks passed.`);
})().catch(err => {
 console.error(err);
 process.exit(1);
});
