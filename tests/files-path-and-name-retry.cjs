'use strict';
// Verifies two fixes:
// 1. `files` blocks in diagram.js preserve Windows paths (\n, \t, UNC, drive roots, quotes) and filenames with
//    underscores/backslashes (__init__.py, __pycache__/) verbatim, while keeping the diagram toolbar intact.
// 2. `Chat.prototype.name` and `Chat.prototype.nameRoutine` in chat.js only mark a chat `named: true` after the model
//    answers, retry on failure, deduplicate concurrent calls, and preserve manual renames.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
let passed = 0;

function check(label, fn) {
 fn();
 passed++;
 console.log(`ok  ${label}`);
}

async function checkAsync(label, fn) {
 await fn();
 passed++;
 console.log(`ok  ${label}`);
}

function loadDiagram() {
 const windowObj = {
  addEventListener() {},
  removeEventListener() {},
  openghost: { openPath: async () => 'opened' },
  devicePixelRatio: 1,
 };
 const documentObj = {
  readyState: 'loading',
  documentElement: { classList: { contains: () => false } },
  createElement() {
   return {
    getContext: () => ({
     font: '',
     measureText: text => ({ width: String(text || '').length * 7 }),
    }),
   };
  },
  addEventListener() {},
 };
 const sandbox = {
  window: windowObj,
  document: documentObj,
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  I18n: { t: (key, vars) => (vars ? `${key}:${JSON.stringify(vars)}` : key), lang: 'en' },
  console,
  setTimeout,
  clearTimeout,
  Intl,
  Math,
  Date,
  Map,
  Set,
  Number,
  String,
  Array,
  Object,
  RegExp,
 };
 sandbox.globalThis = sandbox;
 vm.createContext(sandbox);
 vm.runInContext(fs.readFileSync(path.join(ROOT, 'file-kinds.js'), 'utf8'), sandbox, { filename: 'file-kinds.js' });
 sandbox.FileKinds = windowObj.FileKinds;
 vm.runInContext(fs.readFileSync(path.join(ROOT, 'diagram.js'), 'utf8'), sandbox, { filename: 'diagram.js' });
 return { Diagram: windowObj.Diagram, source: fs.readFileSync(path.join(ROOT, 'diagram.js'), 'utf8') };
}

function loadChat(completeImpl) {
 const windowObj = {
  addEventListener() {},
  removeEventListener() {},
  matchMedia: () => ({ matches: false }),
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => {},
  MultiChat: {
   pickedResponse: entry => (entry.responses || []).find(r => r.picked) || null,
  },
 };
 const sandbox = {
  window: windowObj,
  document: {
   documentElement: { classList: { contains: () => false } },
   createElement: () => ({ classList: { add() {}, remove() {}, toggle() {} }, append() {}, style: {} }),
   addEventListener() {},
   removeEventListener() {},
  },
  performance: { now: () => Date.now() },
  requestAnimationFrame: windowObj.requestAnimationFrame,
  cancelAnimationFrame: windowObj.cancelAnimationFrame,
  ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
  MutationObserver: class { observe() {} disconnect() {} },
  IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
  Event: class { constructor(type) { this.type = type; } },
  CustomEvent: class { constructor(type, opts) { this.type = type; this.detail = opts?.detail; } },
  I18n: { t: k => k, lang: 'en' },
  AgentTools: { available: false, schemas: [] },
  Routines: { available: false },
  Memory: { on: false, ready: Promise.resolve() },
  UserContext: { ready: Promise.resolve(), prompt: () => '', pictures: () => [] },
  MessageFold: { settle() {} },
  RowGlide: class { clear() {} observe() {} },
  Providers: { complete: (...args) => completeImpl(...args) },
  console,
  setTimeout,
  clearTimeout,
  queueMicrotask,
 };
 sandbox.globalThis = sandbox;
 vm.createContext(sandbox);
 vm.runInContext(fs.readFileSync(path.join(ROOT, 'chat.js'), 'utf8'), sandbox, { filename: 'chat.js' });
 return { Chat: windowObj.Chat, sandbox };
}

function makeChatInstance(completeImpl, initialRecords = []) {
 const { Chat } = loadChat(completeImpl);
 const records = new Map(initialRecords.map(r => [r.id, { ...r }]));
 const updates = [];
 const keys = new Map();
 const library = {
  keys,
  chat: id => records.get(id) || null,
  update(id, changes) {
   const rec = records.get(id);
   if (!rec) return null;
   updates.push({ id, changes: { ...changes } });
   Object.assign(rec, changes);
   return rec;
  },
  remove(id) {
   records.delete(id);
  },
 };
 const instance = Object.create(Chat.prototype);
 instance.library = library;
 instance.config = ({ record }) => (record?.ready === false ? { ready: false } : { ready: true, provider: 'test', model: 'test-model' });
 return { instance, library, records, updates, keys };
}

async function main() {
 const { Diagram, source: diagramSrc } = loadDiagram();
 const tones = { accent: '#000', ink: '#000', muted: '#666', surface: '#fff', line: '#ccc' };

 check('Windows path with \\n, \\t, \\r and __folders stays intact in files card', () => {
  const code = [
   'files',
   'path C:\\Users\\user\\notes\\temp\\__tests__\\project',
   'view tree',
   'plan.md | 1 KB',
   '__init__.py | 240 B',
   '__pycache__/',
   '  mod.cpython-312.pyc | 2 KB',
   'new_dir/',
   '  notes.txt | 512 B',
  ].join('\n');
  const scene = Diagram.compile(code, tones, { width: 640 });
  assert.equal(scene.kind, 'files');
  const head = scene.items.find(item => item.key === 'fv:head');
  assert.equal(head.fixed.name, 'project', 'fallback title should be final folder name');
  assert.equal(scene.places.get('fv:head'), 'C:\\Users\\user\\notes\\temp\\__tests__\\project');
  assert.equal(scene.places.get('fv:row:0:plan.md'), 'C:\\Users\\user\\notes\\temp\\__tests__\\project\\plan.md');
  assert.equal(scene.places.get('fv:row:1:__init__.py'), 'C:\\Users\\user\\notes\\temp\\__tests__\\project\\__init__.py');
  assert.equal(scene.places.get('fv:row:2:__pycache__'), 'C:\\Users\\user\\notes\\temp\\__tests__\\project\\__pycache__');
  assert.equal(scene.places.get('fv:row:3:mod.cpython-312.pyc'), 'C:\\Users\\user\\notes\\temp\\__tests__\\project\\__pycache__\\mod.cpython-312.pyc');
  assert.equal(scene.places.get('fv:row:4:new_dir'), 'C:\\Users\\user\\notes\\temp\\__tests__\\project\\new_dir');
  assert.equal(scene.places.get('fv:row:5:notes.txt'), 'C:\\Users\\user\\notes\\temp\\__tests__\\project\\new_dir\\notes.txt');
  assert.ok(scene.places.folders.has('fv:row:2:__pycache__'));
  assert.ok(scene.places.folders.has('fv:row:4:new_dir'));
 });

 check('Quoted, backticked, bold, UNC, drive-root and forward-slash paths all resolve cleanly', () => {
  const cases = [
   ['path "C:\\Users\\user\\notes"', 'C:\\Users\\user\\notes', 'C:\\Users\\user\\notes\\a.txt'],
   ['path `C:\\Users\\user\\temp`', 'C:\\Users\\user\\temp', 'C:\\Users\\user\\temp\\a.txt'],
   ['path **C:\\Users\\user\\Новая папка**', 'C:\\Users\\user\\Новая папка', 'C:\\Users\\user\\Новая папка\\a.txt'],
   ['path \\\\server\\newshare\\notes', '\\\\server\\newshare\\notes', '\\\\server\\newshare\\notes\\a.txt'],
   ['path C:\\', 'C:\\', 'C:\\a.txt'],
   ['path C:/Users/user/notes', 'C:/Users/user/notes', 'C:/Users/user/notes/a.txt'],
  ];
  for (const [pathLine, wantHead, wantFile] of cases) {
   const scene = Diagram.compile(`files\n${pathLine}\na.txt | 1 KB`, tones, { width: 640 });
   assert.equal(scene.places.get('fv:head'), wantHead, pathLine);
   assert.equal(scene.places.get('fv:row:0:a.txt'), wantFile, pathLine);
  }
 });

 check('Entry names unwrap matching quotes/backticks/bold without breaking \\n or __underscores__', () => {
  const code = [
   'files',
   'title **My Folder**',
   'path C:\\Users\\user\\box',
   '**README.md** | 2 KB',
   '`__init__.py` | 1 KB',
   '"sub\\notes.txt" | 3 KB',
   '\'draft\'.txt | 1 KB',
  ].join('\n');
  const scene = Diagram.compile(code, tones, { width: 640 });
  const head = scene.items.find(item => item.key === 'fv:head');
  assert.equal(head.fixed.name, 'My Folder', 'title directive still cleans markdown');
  assert.equal(scene.places.get('fv:row:0:README.md'), 'C:\\Users\\user\\box\\README.md');
  assert.equal(scene.places.get('fv:row:1:__init__.py'), 'C:\\Users\\user\\box\\__init__.py');
  assert.equal(scene.places.get('fv:row:2:sub\\notes.txt'), 'C:\\Users\\user\\box\\sub\\notes.txt');
  assert.equal(scene.places.get('fv:row:3:\'draft\'.txt'), 'C:\\Users\\user\\box\\\'draft\'.txt');
 });

 check('files card keeps the diagram toolbar (Edit / Save PNG / Copy)', () => {
  assert.ok(!/result\.kind\s*===\s*['"]files['"]/.test(diagramSrc), 'ensureTools must not hide tools on files cards');
 });

 await checkAsync('Failed chat naming leaves named=false and retries on next reply', async () => {
  let calls = 0;
  const { instance, records, updates } = makeChatInstance(async () => {
   calls++;
   if (calls === 1) throw new Error('HTTP 429 rate limit');
   return 'Coffee Shop CRM';
  }, [{ id: 'c1', title: 'Help me build a coffee shop CRM...', named: false }]);

  const conv = {
   id: 'c1',
   record: records.get('c1'),
   messages: [
    { role: 'user', text: 'Help me build a coffee shop CRM' },
    { role: 'assistant', content: 'Let us design the schema.' },
   ],
  };

  await instance.name(conv, { ready: true });
  assert.equal(calls, 1);
  assert.equal(records.get('c1').named, false, 'failed request must not set named=true');
  assert.equal(records.get('c1').title, 'Help me build a coffee shop CRM...');
  assert.equal(updates.length, 0);

  await instance.name(conv, { ready: true });
  assert.equal(calls, 2);
  assert.equal(records.get('c1').named, true);
  assert.equal(records.get('c1').title, 'Coffee Shop CRM');

  await instance.name(conv, { ready: true });
  assert.equal(calls, 2, 'already-named chat must not request title again');
 });

 await checkAsync('Concurrent naming calls for the same chat are deduplicated and unlock after error', async () => {
  let calls = 0;
  let rejectFirst;
  const { instance, records } = makeChatInstance(() => {
   calls++;
   if (calls === 1) return new Promise((_, reject) => { rejectFirst = reject; });
   return Promise.resolve('Second Try Title');
  }, [{ id: 'c2', title: 'Initial snippet', named: false }]);

  const conv = {
   id: 'c2',
   record: records.get('c2'),
   messages: [
    { role: 'user', text: 'Question' },
    { role: 'assistant', content: 'Answer' },
   ],
  };

  const p1 = instance.name(conv, { ready: true });
  const p2 = instance.name(conv, { ready: true });
  assert.equal(calls, 1, 'second overlapping call must be skipped while first is in flight');
  rejectFirst(new Error('network drop'));
  await Promise.all([p1, p2]);
  assert.equal(records.get('c2').named, false);

  await instance.name(conv, { ready: true });
  assert.equal(calls, 2, 'after failure completes, guard releases and retry runs');
  assert.equal(records.get('c2').title, 'Second Try Title');
  assert.equal(records.get('c2').named, true);
 });

 await checkAsync('Manual rename during in-flight naming is never overwritten', async () => {
  let resolveReq;
  const { instance, records } = makeChatInstance(
   () => new Promise(resolve => { resolveReq = resolve; }),
   [{ id: 'c3', title: 'Initial snippet', named: false }],
  );
  const conv = {
   id: 'c3',
   record: records.get('c3'),
   messages: [
    { role: 'user', text: 'Plan a trip' },
    { role: 'assistant', content: 'Here is an itinerary.' },
   ],
  };

  const pending = instance.name(conv, { ready: true });
  // Simulate chat-list.js manual rename while request is in flight.
  instance.library.update('c3', { title: 'My Custom Name', named: true, renamed: true });
  resolveReq('Model Suggested Name');
  await pending;

  assert.equal(records.get('c3').title, 'My Custom Name');
  assert.equal(records.get('c3').named, true);
  assert.equal(records.get('c3').renamed, true);
 });

 await checkAsync('Manual rename flag without named=true still protects title', async () => {
  let resolveReq;
  const { instance, records } = makeChatInstance(
   () => new Promise(resolve => { resolveReq = resolve; }),
   [{ id: 'c3b', title: 'Initial snippet', named: false }],
  );
  const conv = {
   id: 'c3b',
   record: records.get('c3b'),
   messages: [
    { role: 'user', text: 'Plan a trip' },
    { role: 'assistant', content: 'Here is an itinerary.' },
   ],
  };

  const pending = instance.name(conv, { ready: true });
  records.get('c3b').title = 'Hand Named';
  records.get('c3b').renamed = true;
  resolveReq('Model Suggested Name');
  await pending;

  assert.equal(records.get('c3b').title, 'Hand Named');
  assert.equal(records.get('c3b').named, true);
 });

 await checkAsync('Verbose prose marks named=true without overwriting title; empty output allows retry', async () => {
  let step = 0;
  const { instance, records } = makeChatInstance(async () => {
   step++;
   if (step === 1) return '   ...   ';
   return 'Here is a thoughtful ten word title explaining everything in detail right now';
  }, [{ id: 'c4', title: 'Original snippet', named: false }]);

  const conv = {
   id: 'c4',
   record: records.get('c4'),
   messages: [
    { role: 'user', text: 'Explain caching' },
    { role: 'assistant', content: 'Caching stores prompt prefixes.' },
   ],
  };

  await instance.name(conv, { ready: true });
  assert.equal(records.get('c4').named, false, 'empty/punctuation-only response allows retry');
  assert.equal(records.get('c4').title, 'Original snippet');

  await instance.name(conv, { ready: true });
  assert.equal(records.get('c4').named, true, 'verbose model answer stops retry loop');
  assert.equal(records.get('c4').title, 'Original snippet');
 });

 await checkAsync('Deleted or locked-closed chat while naming in flight does not corrupt state', async () => {
  let resolveDel, resolveLock;
  const { instance, records, library } = makeChatInstance((_, { messages }) => {
   const text = messages[1].content;
   if (text.includes('delete me')) return new Promise(r => { resolveDel = r; });
   return new Promise(r => { resolveLock = r; });
  }, [
   { id: 'c5', title: 'Del chat', named: false },
   { id: 'c6', title: 'Locked chat', named: false },
  ]);

  const pDel = instance.name({ id: 'c5', messages: [{ role: 'user', text: 'delete me' }, { role: 'assistant', content: 'ok' }] }, { ready: true });
  library.remove('c5');
  resolveDel('Deleted Title');
  await pDel;
  assert.equal(records.get('c5'), undefined);

  const pLock = instance.name({ id: 'c6', messages: [{ role: 'user', text: 'secret' }, { role: 'assistant', content: 'ok' }] }, { ready: true });
  records.get('c6').lock = { version: 1 };
  resolveLock('Secret Title');
  await pLock;
  assert.equal(records.get('c6').named, false, 'locked chat without unlocked key should stay unnamed');
 });

 await checkAsync('Forked chat and multi-model chat retry naming cleanly after failure', async () => {
  let calls = 0;
  let seenPrompt = '';
  const { instance, records } = makeChatInstance(async (_cfg, { messages }) => {
   calls++;
   seenPrompt = messages[1].content;
   if (calls === 1) throw new Error('offline');
   return 'Forked Espresso Study';
  }, [{ id: 'c7', title: 'Old parent title', named: false }]);

  const conv = {
   id: 'c7',
   record: records.get('c7'),
   messages: [
    { role: 'user', text: 'Parent topic' },
    { role: 'assistant', content: 'Parent reply' },
    { role: 'fork' },
    { role: 'user', text: 'Compare espresso grinders' },
    { role: 'multi', responses: [{ slot: 'a', content: 'Flat burrs vs conical', picked: true }] },
   ],
  };

  await instance.name(conv, { ready: true });
  assert.equal(records.get('c7').named, false);
  await instance.name(conv, { ready: true });
  assert.ok(seenPrompt.includes('Compare espresso grinders') && !seenPrompt.includes('Parent topic'));
  assert.equal(records.get('c7').title, 'Forked Espresso Study');
  assert.equal(records.get('c7').named, true);
 });

 await checkAsync('nameRoutine keeps named=false on failure so later retry or first run names the routine', async () => {
  let calls = 0;
  const { instance, records } = makeChatInstance(async () => {
   calls++;
   if (calls === 1) throw new Error('429');
   return 'Morning Inbox Digest';
  }, [{ id: 'r1', title: 'Check my inbox every morning at 8am...', named: false }]);

  await instance.nameRoutine('r1', 'Check my inbox every morning at 8am and summarize urgent emails');
  assert.equal(calls, 1);
  assert.equal(records.get('r1').named, false);
  assert.equal(records.get('r1').title, 'Check my inbox every morning at 8am...');

  // Routine runs for the first time and produces a reply -> end() calls name(conv, config).
  const conv = {
   id: 'r1',
   record: records.get('r1'),
   messages: [
    { role: 'routine', kind: 'set', text: 'Check my inbox every morning at 8am' },
    { role: 'user', text: 'Check my inbox every morning at 8am' },
    { role: 'assistant', content: 'You have 2 urgent emails today.' },
   ],
  };
  await instance.name(conv, { ready: true });
  assert.equal(calls, 2);
  assert.equal(records.get('r1').named, true);
  assert.equal(records.get('r1').title, 'Morning Inbox Digest');
 });

 console.log(`\nfiles-path-and-name-retry: all ${passed} checks passed`);
}

main().catch(error => {
 console.error(error);
 process.exit(1);
});
