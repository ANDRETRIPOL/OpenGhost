'use strict';
// The app's statistics (desktop/telemetry.js) against the real check of the server that takes them: what leaves the
// computer, when, that a user counts once without being told apart, and that off means off. The clock is made.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { create, nameOf } = require('../desktop/telemetry');
const root = path.join(__dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-telemetry-'));
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(got, want, name); passed++; };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
 const { clean } = await import(pathToFileURL(path.join(root, 'server', 'stats', 'ingest.mjs')).href);
 let time = new Date(2026, 11, 22, 12).getTime(), answer = () => ({ ok: true, status: 200 }), k = 0;
 const sent = [], later = days => { time += days * 86400000; };
 const start = (options = {}) => create({ file: options.file || path.join(dir, `${++k}.json`), app: '1.6.3', platform: 'win32', send: true, now: () => time, times: { first: 1e8, save: 1 }, fetch: async (url, init) => { sent.push({ url, ...init, body: JSON.parse(init.body) }); return answer(); }, ...options });
 const spent = { provider: 'deepseek', model: 'deepseek-v4.1-flash', input: 1000, cached: 600, written: 0, output: 50 };
 const last = () => sent.at(-1).body;

 // ---- One user, day after day
 const file = path.join(dir, 'user.json');
 let app = start({ file });
 app.add(spent); app.add(spent); app.add({ ...spent, provider: 'anthropic', model: 'claude-opus-5-6' });
 await app.send();
 check('It goes to the statistics address', sent[0].url, 'https://stats.openghost.tech/v1/report');
 check('A first day opens the day, the week and the month', last().active, [{ day: '2026-12-22', week: true, month: true, age: 0 }]);
 check('Tokens are summed by model', last().tokens.map(row => [row.model, row.input, row.cached, row.output, row.requests]), [['deepseek-v4.1-flash', 2000, 1200, 100, 2], ['claude-opus-5-6', 1000, 600, 50, 1]]);
 check('The server takes the report whole', [clean(last(), { now: time, start: '' }).tokens.length, clean(last(), { now: time, start: '' }).active.length], [2, 1]);
 check('There is nothing in it but this', [Object.keys(last()).sort(), Object.keys(last().tokens[0]).sort(), Object.keys(last().active[0]).sort()], [['active', 'app', 'hours', 'id', 'os', 'tokens', 'v'], ['cached', 'day', 'first', 'input', 'model', 'output', 'provider', 'requests', 'written'], ['age', 'day', 'month', 'week']]);
 const first = last().id;
 app.add(spent);
 await app.send();
 check('Later that day the user is not counted again', [last().active, last().tokens[0].first], [[], undefined]);
 check('The number of a report is another each time, so it ties no two together', last().id !== first);
 app.flush();
 later(1);
 app = start({ file });
 app.add(spent);
 await app.send();
 check('The next day, after a restart, it is a new day of the same week and month', last().active, [{ day: '2026-12-23', week: false, month: false, age: 1 }]);
 check('So it is for the model', last().tokens[0].first, { d: true, w: false, m: false });
 later(10);
 app.add(spent);
 await app.send();
 check('In January it is a new week and a new month', last().active, [{ day: '2027-01-02', week: true, month: true, age: 11 }]);
 later(-5);
 app.add(spent);
 await app.send();
 check('A clock set back opens no day anew', last().active, []);
 later(5);

 // ---- Names that stay here
 check('Names the user gave do not leave', [nameOf('local', 'my-model'), nameOf('custom:acme-inside', 'secret'), nameOf('openai', 'ft:gpt-6:acme::x'), nameOf('evil', 'x')], [['local', 'local'], ['custom', 'custom'], ['openai', 'fine-tuned'], null]);
 app.add({ ...spent, provider: 'custom:acme-inside', model: 'secret', name: 'Acme', text: 'hello', key: 'sk-1' });
 await app.send();
 check('Nor does anything else that comes with an answer', /acme|secret|hello|sk-1/i.test(JSON.stringify(last())), false);

 // ---- No connection, a server in trouble
 app = start();
 app.add(spent);
 answer = () => { throw new Error('offline'); };
 await app.send();
 const kept = last().id;
 app.add(spent);
 answer = () => ({ ok: false, status: 503 });
 await app.send();
 check('What did not arrive is sent again as it was', [last().id, last().tokens[0].requests], [kept, 1]);
 answer = () => ({ ok: true, status: 200 });
 await app.send(); await app.send();
 check('And what gathered meanwhile after it', [last().id !== kept, last().tokens[0].requests], [true, 1]);
 answer = () => ({ ok: false, status: 400 });
 app.add(spent);
 await app.send();
 const before = sent.length;
 await app.send();
 check('One the server refuses is not sent for ever', sent.length, before);
 answer = () => ({ ok: true, status: 200 });
 app.add(spent); later(50); app.add(spent);
 await app.send();
 check('What waited more than a month is let go', last().tokens.length, 1);

 // ---- When
 let many = sent.length;
 app = start({ times: { first: 30, every: 1e9, save: 1 } });
 app.add(spent); app.add(spent);
 await pause(90);
 check('It goes by itself a little after work begins, once', sent.length, many + 1);
 app.add(spent);
 await pause(90);
 check('And not again until its time', sent.length, many + 1);

 // ---- Off
 const off = path.join(dir, 'off.json');
 app = start({ file: off });
 app.add(spent);
 app.set(false);
 app.add(spent);
 many = sent.length;
 await app.send();
 check('Off: what waited is thrown away, nothing more is counted or sent', [sent.length, /deepseek/.test(JSON.stringify(JSON.parse(fs.readFileSync(off, 'utf8')).pending))], [many, false]);
 check('It stays off after a restart', start({ file: off }).on, false);
 app = start({ send: false });
 app.add(spent);
 await app.send();
 check('The app run from its source sends nothing', sent.length, many);
 fs.writeFileSync(path.join(dir, 'broken.json'), '{');
 check('A broken file starts it anew', start({ file: path.join(dir, 'broken.json') }).on, true);

 fs.rmSync(dir, { recursive: true, force: true });
 console.log(`All ${passed} checks of the app's statistics passed`);
 process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
