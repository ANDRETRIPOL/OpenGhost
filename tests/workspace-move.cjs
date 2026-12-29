'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

let count = 0;
const check = (name, ok) => { assert.ok(ok, name); count++; console.log(`ok  ${name}`); };

async function main() {
 const win = {
  matchMedia: () => ({ matches: true }),
  openghost: { platform: 'win32' },
  Skills: { blocks: () => '', loaded: () => new Set() },
  Usage: { parts: () => null },
  Providers: {},
  AgentLine: { show() {}, deed: () => '' },
  MultiChat: {
   normalizeSlots: raw => Array.isArray(raw) ? raw : [],
   pickedResponse: entry => (entry.responses || []).find(r => r.slot === entry.picked) || null,
   laneEntries: entries => entries,
  },
  Helpers: { working: conv => (conv?._workingHelpers || []) },
  workspaceMode: { calls: [], apply(next, opts) { this.calls.push({ next, opts }); } },
 };
 win.window = win;
 const ctx = {
  window: win,
  document: { createElement: () => ({ classList: { add() {}, remove() {}, toggle() {} }, querySelectorAll: () => [], setAttribute() {} }) },
  navigator: { platform: 'Win32', userAgent: '' },
  I18n: { t: k => k, has: () => false },
  Glyphs: { pencil: 'p', fork: 'f', padlock: 'l', shield: 's', ghost: 'g', bubble: 'b', trash: 'd' },
  console, setTimeout, clearTimeout,
 };
 vm.createContext(ctx);
 for (const file of ['chat-preview.js', 'agent-tools.js', 'chat.js', 'chat-list.js']) vm.runInContext(read(file), ctx);
 ctx.ChatPreview = win.ChatPreview;

 const Chat = win.Chat;
 const ChatList = win.ChatList;

 const records = new Map([
  ['c1', { id: 'c1', kind: 'chat', model: 'fal:flux-pro', models: [{ id: 's1', model: 'openai:gpt-5' }, { id: 's2', model: 'deepseek:v3' }], pinned: false, updated: 100 }],
  ['g1', { id: 'g1', kind: '', model: 'openai:gpt-5', folder: 'C:\\Work\\App', mode: 'auto', pinned: true, updated: 200 }],
  ['r1', { id: 'r1', kind: '', routine: 'rt-1', updated: 300 }],
  ['p1', { id: 'p1', kind: 'chat', pinned: true }],
  ['p2', { id: 'p2', kind: 'chat', pinned: true }],
  ['p3', { id: 'p3', kind: 'chat', pinned: true }],
  ['p4', { id: 'p4', kind: 'chat', pinned: true }],
  ['p5', { id: 'p5', kind: 'chat', pinned: true }],
 ]);
 const locked = new Set();
 const lib = {
  get chats() { return [...records.values()]; },
  chat: id => records.get(id) || null,
  update: (id, patch) => { const r = records.get(id); if (r) Object.assign(r, patch); return r; },
  isLocked: id => locked.has(id),
  permissions: async () => [],
  resetPermissions() {},
  saveMessages() {},
 };

 const chat = Object.create(Chat.prototype);
 let openedId = '', changedCount = 0;
 Object.assign(chat, {
  workspaceMode: 'chat',
  library: lib,
  conversations: new Map(),
  active: null,
  settings: {
   mode: 'auto',
   resolve: (id, opts) => (opts?.allowMedia === false && String(id).startsWith('fal:')) ? 'openai:gpt-5' : (id || 'openai:gpt-5'),
  },
  open(id) { openedId = id; },
  onChange() { changedCount++; },
  syncAsk() {},
  onPlan() {},
  jobsRunning: conv => !!conv?._runningJobs,
  modeOf: conv => conv?.record?.mode || 'auto',
 });

 // 1. Guards: draft, routine, locked, single-turn busy, multi-turn busy, helpers busy, jobs busy, mini busy
 check('Unsaved draft cannot be moved', !chat.canMoveWorkspace('').ok);
 check('Routine chat cannot be moved', !chat.canMoveWorkspace('r1').ok && chat.canMoveWorkspace('r1').reason === 'routine');
 locked.add('c1');
 check('Locked chat cannot be moved', !chat.canMoveWorkspace('c1').ok && chat.canMoveWorkspace('c1').reason === 'locked');
 locked.delete('c1');

 const convC1 = {
  id: 'c1', record: records.get('c1'), kind: 'chat', model: 'fal:flux-pro', models: records.get('c1').models,
  sent: 12,
  messages: [
   { role: 'user', content: 'Compare React vs Vue for our CRM' },
   {
    role: 'multi', picked: '',
    responses: [
     { slot: 's1', name: 'GPT-5', model: 'openai:gpt-5', content: 'React has a larger ecosystem.' },
     { slot: 's2', name: 'DeepSeek', model: 'deepseek:v3', content: 'Vue is simpler for small teams.' },
    ],
   },
  ],
 };
 chat.conversations.set('c1', convC1);
 chat.active = convC1;

 convC1.turn = { id: 't1', multi: true };
 check('Multi-model generating chat cannot be moved', !chat.canMoveWorkspace('c1').ok && chat.canMoveWorkspace('c1').reason === 'busy');
 convC1.turn = null;
 convC1._workingHelpers = [{ id: 'h1' }];
 check('Chat with active helpers cannot be moved', !chat.canMoveWorkspace('c1').ok && chat.canMoveWorkspace('c1').reason === 'busy');
 convC1._workingHelpers = [];
 convC1._runningJobs = true;
 check('Chat with running background jobs cannot be moved', !chat.canMoveWorkspace('c1').ok && chat.canMoveWorkspace('c1').reason === 'busy');
 convC1._runningJobs = false;
 const closed = [], mini = { origin: convC1, open: true, chat: { busy: true }, close: how => closed.push(how) };
 win.MiniChat = { all: () => [mini] };
 check('Chat with active mini-chat cannot be moved', !chat.canMoveWorkspace('c1').ok && chat.canMoveWorkspace('c1').reason === 'busy');
 mini.chat.busy = false;
 check('A quiet mini chat does not stand in the way', chat.canMoveWorkspace('c1').ok);

 // 2. Move Chat -> Ghost (with multi-model unpicked research + media model)
 check('Idle Chat conversation can move to Ghost', chat.canMoveWorkspace('c1').ok && chat.canMoveWorkspace('c1').target === 'ghost');
 check('Before moving to Ghost, unpicked multi turn still blocks Chat send via pendingMulti', !!chat.pendingMulti(convC1));
 const movedToGhost = chat.moveWorkspace('c1');
 check('The mini chat of the old mode closes with the move', closed.length === 1 && closed[0]?.stop === true);
 win.MiniChat = null;
 check('moveWorkspace(c1) succeeds and flips kind to Ghost',
  movedToGhost === true &&
  records.get('c1').kind === '' &&
  records.get('c1').models === null &&
  records.get('c1').model === 'openai:gpt-5' &&
  convC1.sent === 0 &&
  win.workspaceMode.calls.at(-1)?.next === 'ghost' &&
  win.workspaceMode.calls.at(-1)?.opts?.restore === false);
 check('After moving to Ghost, pendingMulti returns null so agent can continue immediately', chat.pendingMulti(convC1) === null);
 const ghostHist = chat.history(convC1);
 check('Ghost history preserves ALL 4/2 unpicked research responses as readable context',
  ghostHist.length === 2 &&
  ghostHist[1].content.includes('[GPT-5]') &&
  ghostHist[1].content.includes('[DeepSeek]'));

 // 3. Move Ghost -> Chat (respects 5-pin cap, preserves folder, preserves MCP/tool results as plain-text digest without undeclared tool_calls)
 const convG1 = {
  id: 'g1', record: records.get('g1'), kind: '', model: 'openai:gpt-5', sent: 8,
  messages: [
   { role: 'user', content: 'Check GitHub issues via MCP and package.json' },
   { role: 'mcp', server: 'github', title: 'Connected GitHub MCP' },
   {
    role: 'assistant', model: 'openai:gpt-5', content: 'Found issue #70 and verified npm test.',
    steps: [
     {
      role: 'assistant', content: 'Checking GitHub and package.json...',
      tool_calls: [
       { id: 'tc-mcp', type: 'function', function: { name: 'mcp__github__list_issues', arguments: '{"state":"open"}' } },
       { id: 'tc1', type: 'function', function: { name: 'run_powershell', arguments: '{"command":"cat package.json"}' } },
      ],
     },
     { role: 'tool', tool_call_id: 'tc-mcp', content: 'Issue #70: Office files & Auto mode' },
     { role: 'tool', tool_call_id: 'tc1', content: '{"scripts":{"test":"npm test"}}' },
     { role: 'assistant', content: 'Found issue #70 and verified npm test.' },
    ],
   },
  ],
 };
 chat.conversations.set('g1', convG1);
 chat.active = convG1;
 const movedToChat = chat.moveWorkspace('g1');
 check('moveWorkspace(g1) succeeds, respects 5-pin cap, appends mode-move notice, and preserves folder',
  movedToChat === true &&
  records.get('g1').kind === 'chat' &&
  records.get('g1').pinned === false &&
  records.get('g1').folder === 'C:\\Work\\App' &&
  convG1.messages.at(-1)?.role === 'mode-move' &&
  convG1.messages.at(-1)?.to === 'chat' &&
  convG1.sent === 0);

 const chatHist = chat.history(convG1);
 check('In Chat mode, Ghost MCP & shell results stay in context as plain-text digest with zero undeclared tool_calls',
  chatHist.length === 2 &&
  chatHist[1].role === 'assistant' &&
  !chatHist[1].tool_calls &&
  chatHist[1].content.includes('mcp__github__list_issues') &&
  chatHist[1].content.includes('Issue #70: Office files') &&
  chatHist[1].content.includes('Found issue #70'));

 // Move g1 BACK to Ghost -> replaces consecutive mode-move notice (no stacking!) and restores raw steps + folder!
 chat.moveWorkspace('g1');
 const backHist = chat.history(convG1);
 const moveNotices = convG1.messages.filter(m => m.role === 'mode-move');
 check('Moving g1 back to Ghost deduplicates consecutive move notice and restores original folder & raw steps losslessly',
  moveNotices.length === 1 &&
  moveNotices[0].to === 'ghost' &&
  records.get('g1').folder === 'C:\\Work\\App' &&
  backHist.some(m => m.tool_calls?.some(c => c.function.name === 'mcp__github__list_issues')));

 // Generated media in Chat mode is preserved as context when moved to Ghost
 const convMedia = {
  id: 'c1', record: records.get('c1'), kind: '',
  messages: [
   { role: 'user', content: 'Generate a coffee shop hero image' },
   { role: 'assistant', content: '', media: [{ kind: 'image', path: 'C:\\Media\\hero.png', prompt: 'Specialty coffee bar' }] },
  ],
 };
 const mediaHist = chat.history(convMedia);
 check('Generated media turns remain visible as context after moving Chat -> Ghost',
  mediaHist.length === 2 && mediaHist[1].content.includes('C:\\Media\\hero.png'));

 // 4. Sidebar three-dot menu shows move-workspace WITHOUT icon & disabled state when busy
 const rowStub = () => ({ rename: { disabled: false }, lock: { disabled: false, getAttribute: () => '' } });
 const listStub = {
  workspace: 'ghost',
  rows: new Map([['c1', rowStub()], ['g1', rowStub()], ['r1', rowStub()]]),
  chat,
  library: lib,
  onMoveWorkspace: id => chat.moveWorkspace(id),
 };
 const menuG1 = await ChatList.prototype.menuItems.call(listStub, 'g1');
 const menuR1 = await ChatList.prototype.menuItems.call(listStub, 'r1');
 check('Sidebar menu shows move-workspace with matching icon on Ghost chat and hides it on routine chat',
  menuG1.some(i => i.name === 'move-workspace' && i.icon === 'b' && i.disabled === false) &&
  !menuR1.some(i => i.name === 'move-workspace'));

 convG1.turn = { id: 'busy' };
 const menuG1Busy = await ChatList.prototype.menuItems.call(listStub, 'g1');
 check('Sidebar menu disables move-workspace while chat is busy',
  menuG1Busy.find(i => i.name === 'move-workspace')?.disabled === true);
 convG1.turn = null;

 // 5. All 7 locales define move & moved notice keys
 for (const file of ['i18n.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-fr.js', 'i18n-it.js', 'i18n-pt.js', 'i18n-zh.js']) {
  const src = read(file);
  check(`${file} defines move-workspace i18n keys`,
   src.includes("'chat.moveToGhost':") &&
   src.includes("'chat.moveToChat':") &&
   src.includes("'chat.movedToGhost':") &&
   src.includes("'chat.movedToChat':") &&
   src.includes("'chat.moveBusy':"));
 }

 console.log(`\n${count} checks passed`);
}

main().catch(err => { console.error(err); process.exit(1); });
