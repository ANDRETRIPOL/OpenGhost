'use strict';

// OpenCode Go's usage in the Usage panel (usage-peek.js): its usage endpoint's rolling, weekly and monthly meters
// become the share used and when each starts over, as the panel draws them. The response also comes through the real
// main-process adapter (desktop/opencode.js) over loopback; a malformed answer has nothing to show.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');
const OpenCode = require('../desktop/opencode');

const root = path.resolve(__dirname, '..');
const HOUR = 3600, DAY = 86400;
const SAMPLE = {
 usage: {
  rolling: { status: 'ok', percent: 30, resetsAt: '2026-11-21T15:00:00.000Z' },
  weekly: { status: 'rate-limited', percent: 100, resetsAt: '2026-11-23T00:00:00.000Z' },
  monthly: { status: 'ok', percent: 50, resetsAt: '2026-12-01T00:00:00.000Z' },
 },
};

function loadPeek() {
 const sandbox = { window: {} };
 vm.createContext(sandbox);
 vm.runInContext(fs.readFileSync(path.join(root, 'usage-peek.js'), 'utf8'), sandbox, { filename: 'usage-peek.js' });
 return sandbox.window.UsagePeek;
}

function loadI18n(lang) {
 const sandbox = {
  window: {},
  localStorage: { getItem: key => key === 'openghost.lang' ? lang : null, setItem() {}, removeItem() {} },
  navigator: { language: 'en-US' },
  document: { documentElement: { lang: 'en' } },
 };
 vm.createContext(sandbox);
 for (const file of ['i18n-ru.js', 'i18n-uk.js', 'i18n-it.js', 'i18n-fr.js', 'i18n-pt.js', 'i18n-zh.js', 'i18n.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), sandbox, { filename: file });
 }
 return sandbox.window.I18n;
}

async function withServer(handler, run) {
 const server = http.createServer(handler);
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const { port } = server.address();
 const origin = `http://127.0.0.1:${port}`;
 try {
  return await run(origin);
 } finally {
  await new Promise(resolve => server.close(resolve));
 }
}

async function main() {
 const UsagePeek = loadPeek();
 assert.equal(typeof UsagePeek.parseGoUsage, 'function', 'usage-peek.js exposes the OpenCode Go response parser');
 const parse = body => {
  const result = UsagePeek.parseGoUsage(body);
  return result ? JSON.parse(JSON.stringify(result)) : result;
 };

 // The documented answer: rolling (5 hours), weekly and monthly, each a share used and an ISO reset instant.
 assert.deepEqual(parse(SAMPLE), {
  windows: [
   { seconds: 5 * HOUR, used: 30, resets: Date.parse('2026-11-21T15:00:00.000Z') },
   { seconds: 7 * DAY, used: 100, resets: Date.parse('2026-11-23T00:00:00.000Z') },
   { seconds: 30 * DAY, used: 50, resets: Date.parse('2026-12-01T00:00:00.000Z') },
  ],
 });

 // rate-limited means the limit is used up, a share outside 0..100 is kept in bounds, and no reset instant is no reset.
 const edge = parse({ usage: {
  rolling: { status: 'rate-limited', percent: 40, resetsAt: '2026-11-21T15:00:00.000Z' },
  weekly: { status: 'ok', percent: 150, resetsAt: 'not a date' },
  monthly: { status: 'ok', percent: -5, resetsAt: '2026-12-01T00:00:00.000Z' },
 } });
 assert.deepEqual(edge.windows.map(span => [span.used, span.resets]), [
  [100, Date.parse('2026-11-21T15:00:00.000Z')],
  [100, 0],
  [0, Date.parse('2026-12-01T00:00:00.000Z')],
 ]);

 // Missing or malformed answers have nothing the panel could draw.
 for (const broken of [
  null, undefined, {}, { usage: null }, { usage: {} },
  { usage: { ...SAMPLE.usage, weekly: undefined } },
  { usage: { ...SAMPLE.usage, monthly: { ...SAMPLE.usage.monthly, status: 'unknown' } } },
  { usage: { ...SAMPLE.usage, rolling: { ...SAMPLE.usage.rolling, percent: '30' } } },
  { usage: { ...SAMPLE.usage, rolling: { ...SAMPLE.usage.rolling, percent: null } } },
  { usage: { ...SAMPLE.usage, rolling: { ...SAMPLE.usage.rolling, resetsAt: null }, weekly: null } },
 ]) assert.equal(parse(broken), null, `malformed response rejected: ${JSON.stringify(broken)}`);

 // The real main-process adapter makes the usage request with the Go key and hands the JSON to the panel parser.
 let asked = null;
 await withServer((req, res) => {
  asked = { url: req.url, authorization: req.headers.authorization, userAgent: req.headers['user-agent'] };
  if (req.headers.authorization !== 'Bearer oc_go_key') {
   res.writeHead(401, { 'content-type': 'application/json' });
   res.end(JSON.stringify({ error: { message: 'Unauthorized' } }));
   return;
  }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(SAMPLE));
 }, async origin => {
  const raw = await OpenCode.account({ provider: 'opencode-go', key: 'oc_go_key' }, { origin });
  assert.deepEqual(raw, SAMPLE);
  assert.equal(asked.url, '/inference/go/v1/usage');
  assert.equal(asked.authorization, 'Bearer oc_go_key');
  assert.match(asked.userAgent, /^OpenGhost\//);
  assert.deepEqual(parse(raw), {
   windows: [
    { seconds: 5 * HOUR, used: 30, resets: Date.parse('2026-11-21T15:00:00.000Z') },
    { seconds: 7 * DAY, used: 100, resets: Date.parse('2026-11-23T00:00:00.000Z') },
    { seconds: 30 * DAY, used: 50, resets: Date.parse('2026-12-01T00:00:00.000Z') },
   ],
  });
  assert.equal(await OpenCode.account({ provider: 'opencode-go', key: 'oc_bad_key' }, { origin }), null);
 });

 // The block name, its window names and its error line are translated in every language the panel speaks.
 const requiredKeys = ['usage.name.opencode-go', 'usage.window.hours', 'usage.window.week', 'usage.window.month', 'usage.opencode.error'];
 for (const lang of ['en', 'ru', 'uk', 'it', 'fr', 'pt', 'zh']) {
  const I18n = loadI18n(lang);
  for (const key of requiredKeys) {
   assert.ok(I18n.has(key), `Missing ${key} in ${lang}`);
   assert.ok(I18n.t(key).trim().length > 0, `Empty ${key} in ${lang}`);
  }
  assert.match(I18n.t('usage.opencode.error'), /OpenCode Go/, `Error line names OpenCode Go in ${lang}`);
 }
 assert.deepEqual(['usage.name.opencode-go', 'usage.window.hours', 'usage.window.week', 'usage.window.month'].map(key => loadI18n('ru').t(key, { n: 5 })), ['OpenCode Go', '5 ч', 'Неделя', 'Месяц']);
 assert.deepEqual(['usage.name.opencode-go', 'usage.window.hours', 'usage.window.week', 'usage.window.month'].map(key => loadI18n('en').t(key, { n: 5 })), ['OpenCode Go', '5 hours', 'Week', 'Month']);

 console.log('opencode-usage tests passed');
}

main().catch(err => { console.error(err); process.exit(1); });
