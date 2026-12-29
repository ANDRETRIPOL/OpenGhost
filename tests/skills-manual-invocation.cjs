'use strict';

// Manual-only skills (disable-model-invocation: true / autoinvoke: false):
// - Parsed in desktop/skills.js and desktop/plugins.js (skills, commands, agents)
// - Hidden from model catalog (Skills.lines / Chat.notes) and blocked from unrequested skill(use)
// - Still available to the user via /name (Skills.of/find/mentions/spans/content, SkillPicker, Chat.withSkills)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
 if (request === 'electron') {
  return { app: { on: () => {}, getVersion: () => '1.6.4' }, ipcMain: { handle: () => {} } };
 }
 return origLoad.call(this, request, parent, isMain);
};
let SkillsHost;
try {
 SkillsHost = require(path.join(ROOT, 'desktop', 'skills.js'));
} finally {
 Module._load = origLoad;
}
const PluginsHost = require(path.join(ROOT, 'desktop', 'plugins.js'));

let passed = 0;
function check(name, ok, detail = '') {
 assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`);
 passed++;
 console.log(`ok  ${name}`);
}

function makeSkillMd(lines, body = 'Follow these steps carefully.') {
 return `---\n${lines.join('\n')}\n---\n${body}\n`;
}

function loadChatPrototype(skillsObj) {
 const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval, URL, URLSearchParams, Intl,
  window: null,
  document: {
   documentElement: { dataset: {} },
   createElement: () => ({ className: '', style: {}, setAttribute: () => {}, append: () => {}, querySelector: () => ({}), addEventListener: () => {} }),
   body: { append: () => {} },
   addEventListener: () => {},
  },
  matchMedia: () => ({ matches: true }),
  I18n: { lang: 'en', t: k => k, has: () => false },
  Glyphs: { skill: '<svg/>', globe: '<svg/>' },
  LinkChip: { fill: () => {} },
  Skills: skillsObj,
  UserContext: { ready: Promise.resolve() },
  Memory: { on: false, ready: Promise.resolve(), lines: () => '' },
  CalendarAgent: { on: false, note: () => '' },
  Notepad: { note: () => '' },
  Routines: { note: () => '' },
  Browser: { note: () => '' },
  AgentPrompt: { state: () => '' },
  AgentPlan: { open: () => [], lines: () => '' },
  AgentTools: { shell: 'run_powershell', schemas: [] },
  MCP: { available: false, lines: () => '' },
  Plugins: { available: false, lines: () => '' },
 };
 sandbox.window = sandbox;
 vm.runInNewContext(read('chat.js'), sandbox, { filename: 'chat.js' });
 return sandbox;
}

(async () => {
 // --- 1. desktop/skills.js frontmatter & describe parsing ---
 check('default skill without flags has disableModelInvocation=false',
  SkillsHost.describe(makeSkillMd(['name: normal', 'description: Auto skill']), 'normal').disableModelInvocation === false);

 check('disable-model-invocation: true (unquoted) sets disableModelInvocation=true',
  SkillsHost.describe(makeSkillMd(['name: manual-a', 'description: Manual skill', 'disable-model-invocation: true']), 'manual-a').disableModelInvocation === true);

 check('disable-model-invocation supports quotes, uppercase, inline comment, CRLF and BOM',
  SkillsHost.describe('\uFEFF---\r\nname: manual-b\r\ndescription: Manual B\r\ndisable-model-invocation: "TRUE" # user only\r\n---\r\nBody\r\n', 'manual-b').disableModelInvocation === true &&
  SkillsHost.describe(makeSkillMd(['name: manual-c', 'description: Manual C', "disable-model-invocation: 'true'"]), 'manual-c').disableModelInvocation === true &&
  SkillsHost.describe(makeSkillMd(['name: manual-d', 'description: Manual D', 'disable-model-invocation: true # comment']), 'manual-d').disableModelInvocation === true);

 check('autoinvoke: false sets disableModelInvocation=true',
  SkillsHost.describe(makeSkillMd(['name: manual-oc', 'description: OpenCode manual', 'autoinvoke: false']), 'manual-oc').disableModelInvocation === true &&
  SkillsHost.describe(makeSkillMd(['name: manual-oc2', 'description: OpenCode manual 2', 'autoinvoke: "FALSE" # opt out']), 'manual-oc2').disableModelInvocation === true);

 check('explicit false/true opt-ins and malformed values remain auto-invocable',
  SkillsHost.describe(makeSkillMd(['name: auto-a', 'description: Auto A', 'disable-model-invocation: false']), 'auto-a').disableModelInvocation === false &&
  SkillsHost.describe(makeSkillMd(['name: auto-b', 'description: Auto B', 'autoinvoke: true']), 'auto-b').disableModelInvocation === false &&
  SkillsHost.describe(makeSkillMd(['name: auto-c', 'description: Auto C', 'disable-model-invocation: maybe']), 'auto-c').disableModelInvocation === false &&
  SkillsHost.describe(makeSkillMd(['name: auto-d', 'description: Auto D', 'autoinvoke: yes']), 'auto-d').disableModelInvocation === false);

 check('conflicting flags fail closed toward manual-only',
  SkillsHost.describe(makeSkillMd(['name: mix-1', 'description: Mix 1', 'disable-model-invocation: true', 'autoinvoke: true']), 'mix-1').disableModelInvocation === true &&
  SkillsHost.describe(makeSkillMd(['name: mix-2', 'description: Mix 2', 'disable-model-invocation: false', 'autoinvoke: false']), 'mix-2').disableModelInvocation === true);

 check('codexImplicitDisabled parses Codex agents/openai.yaml policy.allow_implicit_invocation',
  SkillsHost.codexImplicitDisabled('policy:\n  allow_implicit_invocation: false\n') === true &&
  SkillsHost.codexImplicitDisabled('\uFEFFinterface:\r\n  display_name: "Demo"\r\npolicy: # codex\r\n  # comment\r\n  allow_implicit_invocation: "FALSE" # manual\r\ndependencies:\r\n  tools: []\r\n') === true &&
  SkillsHost.codexImplicitDisabled('policy: { allow_implicit_invocation: false }\n') === true &&
  SkillsHost.codexImplicitDisabled('policy:\n  allow_implicit_invocation: true\n') === false &&
  SkillsHost.codexImplicitDisabled('interface:\n  allow_implicit_invocation: false\n') === false &&
  SkillsHost.codexImplicitDisabled('policy:\n  allow_implicit_invocation: maybe\n') === false);

 // --- 2. Disk discovery + desktop/plugins.js parity ---
 const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'og-manual-skills-'));
 try {
  const projectDir = path.join(tmp, 'proj');
  const autoDir = path.join(projectDir, '.agents', 'skills', 'proj-auto');
  const manualDir = path.join(projectDir, '.agents', 'skills', 'proj-manual');
  const codexDir = path.join(projectDir, '.agents', 'skills', 'proj-codex');
  fs.mkdirSync(autoDir, { recursive: true });
  fs.mkdirSync(manualDir, { recursive: true });
  fs.mkdirSync(path.join(codexDir, 'agents'), { recursive: true });
  fs.writeFileSync(path.join(autoDir, 'SKILL.md'), makeSkillMd(['name: proj-auto', 'description: Auto project skill'], 'Auto body'));
  fs.writeFileSync(path.join(manualDir, 'SKILL.md'), makeSkillMd(['name: proj-manual', 'description: Manual project skill', 'disable-model-invocation: true'], 'Manual body'));
  fs.writeFileSync(path.join(codexDir, 'SKILL.md'), makeSkillMd(['name: proj-codex', 'description: Codex manual project skill'], 'Codex body'));
  const codexYaml = path.join(codexDir, 'agents', 'openai.yaml');
  fs.writeFileSync(codexYaml, 'policy:\n  allow_implicit_invocation: false\n');

  const pluginsDir = path.join(tmp, 'plugins');
  const registryFile = path.join(tmp, 'plugins.json');
  const srcPlugin = path.join(tmp, 'src-plugin');
  fs.mkdirSync(path.join(srcPlugin, '.claude-plugin'), { recursive: true });
  fs.mkdirSync(path.join(srcPlugin, 'skills', 'plg-auto'), { recursive: true });
  fs.mkdirSync(path.join(srcPlugin, 'skills', 'plg-manual'), { recursive: true });
  fs.mkdirSync(path.join(srcPlugin, 'skills', 'plg-codex', 'agents'), { recursive: true });
  fs.mkdirSync(path.join(srcPlugin, 'commands'), { recursive: true });
  fs.mkdirSync(path.join(srcPlugin, 'agents'), { recursive: true });
  fs.writeFileSync(path.join(srcPlugin, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'manual-pack', version: '1.0.0' }));
  fs.writeFileSync(path.join(srcPlugin, 'skills', 'plg-auto', 'SKILL.md'), makeSkillMd(['name: plg-auto', 'description: Plugin auto skill'], 'Plugin auto body'));
  fs.writeFileSync(path.join(srcPlugin, 'skills', 'plg-manual', 'SKILL.md'), makeSkillMd(['name: plg-manual', 'description: Plugin manual skill', 'disable-model-invocation: true'], 'Plugin manual body'));
  fs.writeFileSync(path.join(srcPlugin, 'skills', 'plg-codex', 'SKILL.md'), makeSkillMd(['name: plg-codex', 'description: Plugin Codex manual skill'], 'Plugin codex body'));
  fs.writeFileSync(path.join(srcPlugin, 'skills', 'plg-codex', 'agents', 'openai.yaml'), 'policy:\n  allow_implicit_invocation: false\n');
  fs.writeFileSync(path.join(srcPlugin, 'commands', 'cmd-manual.md'), makeSkillMd(['description: Manual command', 'disable-model-invocation: true'], 'Run manual cmd'));
  fs.writeFileSync(path.join(srcPlugin, 'commands', 'cmd-auto.md'), makeSkillMd(['description: Auto command'], 'Run auto cmd'));
  fs.writeFileSync(path.join(srcPlugin, 'agents', 'ag-manual.md'), makeSkillMd(['description: Manual agent', 'autoinvoke: false'], 'Manual agent role'));

  const mgr = new PluginsHost.PluginManager({ pluginsDir, registryFile, getMcpManager: () => null });
  const staged = await mgr.prepare(srcPlugin);
  assert.ok(staged.token, 'plugin prepare succeeded');
  await mgr.commit(staged.token, { connectMcp: false });
  const entries = mgr.enabledSkillEntries();
  const byName = new Map(entries.map(e => [e.name, e]));
  check('desktop/plugins.js preserves disableModelInvocation on skills, Codex openai.yaml, commands and agents',
   byName.get('plg-auto')?.disableModelInvocation === false &&
   byName.get('plg-manual')?.disableModelInvocation === true &&
   byName.get('plg-codex')?.disableModelInvocation === true &&
   byName.get('cmd-auto')?.disableModelInvocation === false &&
   byName.get('cmd-manual')?.disableModelInvocation === true &&
   byName.get('ag-manual')?.disableModelInvocation === true);

  SkillsHost.setPluginProvider(() => mgr.enabledSkillEntries());
  const listed = await SkillsHost.list(projectDir, null);
  const listedMap = new Map(listed.map(s => [s.name, s]));
  check('desktop/skills.js list() exposes project, Codex openai.yaml and plugin manual flags accurately',
   listedMap.get('proj-auto')?.disableModelInvocation === false &&
   listedMap.get('proj-manual')?.disableModelInvocation === true &&
   listedMap.get('proj-codex')?.disableModelInvocation === true &&
   listedMap.get('plg-manual')?.disableModelInvocation === true &&
   listedMap.get('plg-codex')?.disableModelInvocation === true &&
   listedMap.get('cmd-manual')?.disableModelInvocation === true);

  // Editing or removing agents/openai.yaml without touching SKILL.md invalidates the skill cache
  fs.writeFileSync(codexYaml, 'policy:\n  allow_implicit_invocation: true\n');
  const afterAllow = new Map((await SkillsHost.list(projectDir, null)).map(s => [s.name, s]));
  fs.writeFileSync(codexYaml, 'policy:\n  allow_implicit_invocation: false\n');
  const afterDenyAgain = new Map((await SkillsHost.list(projectDir, null)).map(s => [s.name, s]));
  fs.unlinkSync(codexYaml);
  const afterDelete = new Map((await SkillsHost.list(projectDir, null)).map(s => [s.name, s]));
  check('desktop/skills.js cache invalidates when agents/openai.yaml changes or is removed',
   afterAllow.get('proj-codex')?.disableModelInvocation === false &&
   afterDenyAgain.get('proj-codex')?.disableModelInvocation === true &&
   afterDelete.get('proj-codex')?.disableModelInvocation === false);

  const manualRead = await SkillsHost.read('proj-manual', projectDir, null);
  check('desktop/skills.js read() still reads full body of manual-only skills for explicit /name',
   !!manualRead && manualRead.body === 'Manual body' && manualRead.disableModelInvocation === true);

  // --- 3. Renderer skills.js + skill-picker.js ---
  const readCalls = [];
  const bridgeItems = [
   { name: 'auto-skill', description: 'Available automatically', from: 'agents', dir: '/skills/auto', disableModelInvocation: false },
   { name: 'manual-skill', description: 'User slash only', from: 'agents', dir: '/skills/manual', disableModelInvocation: true },
   { name: 'plg-manual', description: 'Plugin manual skill', from: 'plugin:p1', pluginId: 'p1', dir: '/p1', disableModelInvocation: true },
   { name: 'plg-auto', description: 'Plugin auto skill', from: 'plugin:p1', pluginId: 'p1', dir: '/p1', disableModelInvocation: false },
  ];
  const rendererEnv = {
   console, setTimeout, clearTimeout, URL, Intl,
   window: null,
   document: {
    documentElement: { dataset: {} },
    createElement: () => ({ className: '', style: {}, setAttribute: () => {}, append: () => {}, querySelector: () => ({}), addEventListener: () => {} }),
   },
   matchMedia: () => ({ matches: true }),
   I18n: { lang: 'en', t: k => k, has: () => false },
   Glyphs: { skill: '<svg/>', globe: '<svg/>' },
   LinkChip: { fill: () => {} },
   openghost: {
    skills: {
     onChange: () => {},
     list: async () => bridgeItems,
     read: async name => {
      readCalls.push(name);
      const item = bridgeItems.find(s => s.name === name);
      return item ? { ...item, body: `Body of ${name}`, files: [] } : null;
     },
    },
   },
  };
  rendererEnv.window = rendererEnv;
  vm.runInNewContext(read('skills.js'), rendererEnv, { filename: 'skills.js' });
  vm.runInNewContext(read('skill-picker.js'), rendererEnv, { filename: 'skill-picker.js' });
  const Skills = rendererEnv.Skills;
  await Skills.refresh('/repo');

  const catalog = Skills.lines('/repo');
  check('Skills.lines() omits manual-only skills while keeping auto-invocable ones',
   catalog.includes('- auto-skill:') &&
   catalog.includes('- plg-auto:') &&
   !catalog.includes('manual-skill') &&
   !catalog.includes('plg-manual'));

  check('Skills.of/find/mentions/spans still include manual-only skills for user /name invocation',
   Skills.of('/repo').some(s => s.name === 'manual-skill') &&
   !!Skills.find('manual-skill', '/repo') &&
   Skills.mentions('Please run /manual-skill now', '/repo').join(',') === 'manual-skill' &&
   Skills.spans('Run /manual-skill', '/repo').length === 1);

  const picker = Object.create(rendererEnv.SkillPicker.prototype);
  Skills.folder = '/repo';
  check('SkillPicker.found() still surfaces manual-only skills for /name autocomplete',
   picker.found('manual').some(s => s.name === 'manual-skill') &&
   picker.found('').some(s => s.name === 'manual-skill'));

  // --- 4. Chat.notes, Chat.withSkills, Chat.useSkill invariants ---
  const chatEnv = loadChatPrototype(Skills);
  const ChatProto = chatEnv.Chat.prototype;
  const makeChat = () => {
   const c = Object.create(ChatProto);
   c.cwd = () => '/repo';
   c.isPlainChat = () => false;
   c.agent = () => true;
   c.modeOf = () => 'auto';
   c.browserOf = () => null;
   c.seat = () => null;
   c.routinable = () => false;
   c.history = conv => conv._history || [];
   return c;
  };
  const chat = makeChat();

  const savedItems = Skills.items.slice();
  const savedFolder = Skills.folders.get('/repo').slice();
  const manualOnly = bridgeItems.filter(s => s.disableModelInvocation);
  Skills.items = manualOnly;
  Skills.folders.set('/repo', manualOnly);
  const notesAllManual = chat.notes({ messages: [] }, []);
  check('Chat.notes() sends no skills note on a fresh chat when all skills are manual-only',
   !notesAllManual.some(m => String(m.content || '').includes('the skills you can use')));

  const prevNote = [{ role: 'user', content: `${chatEnv.Chat.internals.TOOL_NOTES.skills}\n- auto-skill: Available automatically` }];
  const notesBecameManual = chat.notes({ messages: [] }, prevNote);
  const becameMsg = notesBecameManual.find(m => String(m.content || '').includes(chatEnv.Chat.internals.TOOL_NOTES.skills));
  check('Chat.notes() updates an existing chat with skillsNone if previously auto skills become manual-only',
   !!becameMsg && becameMsg.content.includes(chatEnv.Chat.internals.TOOL_NOTES.skillsNone) && !becameMsg.content.includes('manual-skill'));

  Skills.items = savedItems;
  Skills.folders.set('/repo', savedFolder);
  const notesMixed = chat.notes({ messages: [] }, []);
  const mixedMsg = notesMixed.find(m => String(m.content || '').includes(chatEnv.Chat.internals.TOOL_NOTES.skills));
  check('Chat.notes() lists only auto-invocable skills in mixed catalog',
   !!mixedMsg && mixedMsg.content.includes('- auto-skill:') && !mixedMsg.content.includes('manual-skill') && !mixedMsg.content.includes('plg-manual'));

  const helperNotes = chat.notes({ messages: [], helperOf: 'parent-1' }, []);
  const helperSkillsMsg = helperNotes.find(m => String(m.content || '').includes(chatEnv.Chat.internals.TOOL_NOTES.skills));
  check('Helper Chat.notes() excludes manual-only skills too',
   !!helperSkillsMsg && helperSkillsMsg.content.includes('- auto-skill:') && !helperSkillsMsg.content.includes('manual-skill'));

  readCalls.length = 0;
  const expanded = await chat.withSkills({ messages: [], _history: [] }, 'Do task', '/manual-skill do task');
  check('Chat.withSkills() loads manual-only skill body when user types /manual-skill',
   typeof expanded === 'string' &&
   expanded.includes('<skill_content name="manual-skill">') &&
   expanded.includes('Body of manual-skill') &&
   readCalls.length === 1 && readCalls[0] === 'manual-skill');

  readCalls.length = 0;
  const turn = { pills: [], queue: [] };
  const refused = await chat.useSkill({ messages: [], _history: [] }, turn, null, { action: 'use', name: 'manual-skill' });
  check('Chat.useSkill() refuses model invocation of manual-only skill without calling bridge.read',
   refused.includes('manual-only') &&
   refused.includes('/manual-skill') &&
   refused.includes('- auto-skill:') &&
   !refused.includes('plg-manual') &&
   readCalls.length === 0 &&
   turn.pills.length === 0);

  readCalls.length = 0;
  const alreadyFromHistory = await chat.useSkill(
   { messages: [], _history: [{ role: 'user', content: '<skill_content name="manual-skill">\nBody\n</skill_content>' }] },
   { pills: [], queue: [] },
   null,
   { action: 'use', name: 'manual-skill' }
  );
  check('Chat.useSkill() returns already-loaded when user already invoked /manual-skill',
   alreadyFromHistory.includes('already above') && readCalls.length === 0);

  readCalls.length = 0;
  const turnAuto = { pills: [], queue: [] };
  const loadedAuto = await chat.useSkill({ messages: [], _history: [] }, turnAuto, null, { action: 'use', name: 'auto-skill' });
  check('Chat.useSkill() loads auto-invocable skill normally and pushes pill',
   loadedAuto.includes('<skill_content name="auto-skill">') &&
   readCalls.length === 1 && readCalls[0] === 'auto-skill' &&
   turnAuto.pills.length === 1 && turnAuto.pills[0].name === 'auto-skill');

  chat.askSkill = async () => 'allow';
  const origPrepare = Skills.prepare, origCommit = Skills.commit;
  Skills.prepare = async () => ({ token: 'tok1', skill: { name: 'new-manual', description: 'Manual added', disableModelInvocation: true } });
  Skills.commit = async () => ({ skill: { name: 'new-manual', description: 'Manual added', dir: '/skills/new-manual', scripts: false, compatibility: '', disableModelInvocation: true }, updated: false });
  const addedManual = await chat.useSkill({ messages: [] }, { pills: [], queue: [] }, null, { action: 'add', url: 'https://example.com/SKILL.md' });
  Skills.prepare = origPrepare;
  Skills.commit = origCommit;
  check('Chat.useSkill(add) notes manual-only invocation for added disable-model-invocation skills',
   addedManual.includes('manual-only') && addedManual.includes('/new-manual') && !addedManual.includes('Load it with action use'));

  console.log(`\nPASS ${passed}/${passed} manual-invocation skill checks`);
 } finally {
  SkillsHost.setPluginProvider(null);
  fs.rmSync(tmp, { recursive: true, force: true });
 }
})().catch(err => {
 console.error(err);
 process.exit(1);
});
