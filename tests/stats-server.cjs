'use strict';
// stats.openghost.tech (server/stats): the real worker over a real SQLite base in memory. A report adds up once however
// often it is sent; what could not be real is left out; everyone sees the same sums, and nobody can change them there.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { DatabaseSync } = require('node:sqlite');
const dir = path.join(__dirname, '..', 'server', 'stats');
const load = name => import(pathToFileURL(path.join(dir, name)).href);
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(got, want, name); passed++; };

// Cloudflare's D1 as far as the worker uses it: prepared statements, and a batch that holds whole or not at all.
function d1() {
 const db = new DatabaseSync(':memory:');
 for (const file of fs.readdirSync(path.join(dir, 'migrations')).sort()) db.exec(fs.readFileSync(path.join(dir, 'migrations', file), 'utf8'));
 const prepare = (sql, args = []) => ({
  bind: (...next) => prepare(sql, next),
  run: async () => { db.prepare(sql).run(...args); return { success: true }; },
  all: async () => ({ results: db.prepare(sql).all(...args).map(row => ({ ...row })) }),
  first: async key => { const row = db.prepare(sql).get(...args); return row ? key ? row[key] : { ...row } : null; },
 });
 return { db, prepare, batch: async list => { db.exec('BEGIN'); try { const out = []; for (const item of list) out.push(await item.all()); db.exec('COMMIT'); return out; } catch (error) { db.exec('ROLLBACK'); throw error; } } };
}

(async () => {
 const { default: worker } = await load('worker.mjs'), ingest = await load('ingest.mjs'), { report } = await load('report.mjs');
 const DB = d1(), today = ingest.dayOf(Date.now());
 let open = true;
 const env = { DB, START: '', LIMIT: { limit: async () => ({ success: open }) }, ASSETS: { fetch: async () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } }) } };
 const prices = ingest.parsePrices([
  { id: 'deepseek/deepseek-v4.1-flash-1214', pricing: { prompt: '0.000001', completion: '0.000002', input_cache_read: '0.0000001' } },
  { id: 'anthropic/claude-haiku-5.5', pricing: { prompt: '0.000003', completion: '0.00001' } },
  { id: 'anthropic/claude-haiku-5.5:free', pricing: { prompt: '0', completion: '0' } }, { id: 'x/broken', pricing: {} },
 ]);
 DB.db.prepare("INSERT INTO meta VALUES ('prices', ?)").run(JSON.stringify(prices));
 const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
 const send = (body, cf = { country: 'UA' }) => { const request = new Request('https://stats.openghost.tech/v1/report', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'CF-Connecting-IP': '203.0.113.7' } }); Object.defineProperty(request, 'cf', { value: cf }); return worker.fetch(request, env); };
 const rows = sql => DB.db.prepare(sql).all().map(row => ({ ...row }));
 const base = { v: 1, app: '1.6.3', os: 'windows' }, spent = { day: today, provider: 'deepseek', model: 'deepseek-v4.1-flash', input: 1000, cached: 600, output: 100, requests: 2 };

 // ---- What is taken
 check('A report is taken', (await send({ ...base, id: uuid(1), active: [{ day: today, week: true, month: true, age: 0 }], tokens: [spent], hours: [{ day: today, hour: 9, requests: 2 }] })).status, 200);
 check('The same report again is answered well and not counted', [(await send({ ...base, id: uuid(1), active: [{ day: today, week: true, month: true, age: 0 }], tokens: [spent] })).status, rows('SELECT requests FROM tokens')[0].requests], [200, 2]);
 await send({ ...base, id: uuid(2), active: [{ day: today, age: 3 }], tokens: [spent] }, { country: 'DE' });
 check('Another one adds to the day', rows("SELECT n FROM active WHERE kind = 'd' AND dim = 'all'")[0].n, 2);
 check('The week and the month count only first times', rows("SELECT kind, n FROM active WHERE kind != 'd' ORDER BY kind"), [{ kind: 'm', n: 1 }, { kind: 'w', n: 1 }]);
 check('Its cost follows the list, cached input apart', Math.round(rows('SELECT cost FROM tokens')[0].cost * 1e9), 2 * (400 * 1000 + 600 * 100 + 100 * 2000));
 check('No address and no whole report is kept anywhere', !JSON.stringify(['active', 'ages', 'tokens', 'hours', 'batches', 'meta'].map(name => rows(`SELECT * FROM ${name}`))).includes('203.0.113'));

 await send({ ...base, id: uuid(8), tokens: [{ ...spent, first: { d: true, m: true } }] });
 check('Users of a model are counted by first times too', rows("SELECT kind, key, n FROM active WHERE dim = 'model' ORDER BY kind"), [{ kind: 'd', key: 'deepseek|deepseek-v4.1-flash', n: 1 }, { kind: 'm', key: 'deepseek|deepseek-v4.1-flash', n: 1 }]);

 // ---- What is not
 const clean = body => ingest.clean({ ...base, id: uuid(9), ...body }, { now: Date.now(), start: '' });
 for (const [name, body] of Object.entries({ 'not JSON': 'x', 'another version': { ...base, v: 2, id: uuid(3), tokens: [spent] }, 'no number of its own': { ...base, tokens: [spent] }, nothing: { ...base, id: uuid(4) }, 'far too long': { ...base, id: uuid(5), tokens: [spent], pad: 'x'.repeat(70000) } })) check(`A report that is ${name} is refused`, (await send(body)).status, 400);
 check('More tokens than those requests could hold are left out', clean({ tokens: [{ ...spent, input: 9e9 }] }), null);
 check('So are days long past, days to come and days that are none', clean({ tokens: ['2020-01-01', ingest.addDays(today, 5), '2026-02-31', 'x', null].map(day => ({ ...spent, day })) }), null);
 check('Days before the counting began too', ingest.clean({ ...base, id: uuid(9), tokens: [{ ...spent, day: ingest.addDays(today, -1) }] }, { now: Date.now(), start: today }), null);
 check('A provider the app has not is left out', clean({ tokens: [{ ...spent, provider: 'evil' }] }), null);
 check('Cached input is never more than the input', clean({ tokens: [{ ...spent, cached: 5000 }] }).tokens[0].cached, 1000);
 check('One day is marked once in a report', clean({ active: [{ day: today }, { day: today }] }).active.length, 1);
 check('Names people gave their own models do not come in', ['local', 'custom'].map(provider => clean({ tokens: [{ ...spent, provider, model: 'my-secret-model' }] }).tokens[0].model), ['local', 'custom']);
 check('Nor a company’s name in a tuned model, nor markup', ['ft:gpt-6:acme::1', '<img src=x>'].map(model => ingest.modelOf('openai', model)), ['fine-tuned', 'other']);
 open = false;
 check('One who sends too often is held back', (await send({ ...base, id: uuid(6), tokens: [spent] })).status, 429);
 open = true;

 // ---- Names and prices
 check('A model’s maker is found whichever way it was reached', [['deepseek', 'x'], ['chatgpt', 'gpt-6'], ['openrouter', 'deepseek/v4'], ['copilot', 'claude-opus-5.6'], ['opencode-go', 'kimi-k3'], ['openrouter', 'some/new'], ['local', 'local']].map(item => ingest.makerOf(...item)), ['DeepSeek', 'OpenAI', 'DeepSeek', 'Anthropic', 'Moonshot AI', 'Other', 'Local models']);
 check('A price is found under any spelling of the name', [['anthropic', 'claude-haiku-5-5-20261001'], ['openrouter', 'anthropic/claude-haiku-5.5'], ['copilot', 'claude-haiku-5.5'], ['deepseek', 'deepseek-v4.1-flash']].map(item => !!ingest.priceOf(prices, ...item)), [true, true, true, true]);
 check('Grok counts for xAI, by a plan and by a key', [['grok', 'grok-9'], ['xai', 'grok-9'], ['grok', 'other']].map(item => ingest.makerOf(...item)), ['xAI', 'xAI', 'xAI']);
 check('and is taken in by both', ['grok', 'xai'].map(provider => clean({ tokens: [{ ...spent, provider, model: 'grok-9' }] })?.tokens[0].provider), ['grok', 'xai']);
 check('One model under several names of xAI’s has the one price', (list => ['grok-9.10', 'grok-9.10-reasoning', 'grok-9.10-0309-non-reasoning', 'grok-9.10-other'].map(model => ingest.priceOf(list, 'xai', model)?.[0] ?? null))(ingest.parsePrices([{ id: 'x-ai/grok-9.10', pricing: { prompt: '0.5', completion: '1' } }])), [0.5, 0.5, 0.5, null]);
 check('A model with no list price is counted as such', [ingest.priceOf(prices, 'openrouter', 'some/new'), ingest.priceOf(prices, 'local', 'local')], [null, null]);

 // ---- What everyone sees
 const kept = new Map(), late = [], ctx = { waitUntil: work => late.push(work) };
 let reads = 0;
 globalThis.caches = { default: { match: async key => kept.get(key.url)?.clone(), put: async (key, answer) => { kept.set(key.url, answer); } } };
 const counting = { ...env, DB: { ...DB, batch: async list => { reads++; return DB.batch(list); } } };
 const get = async (where, init) => { const answer = await worker.fetch(new Request(`https://stats.openghost.tech${where}`, init), counting, ctx); await Promise.all(late.splice(0)); return answer; };
 await send({ ...base, id: uuid(7), tokens: [{ ...spent, provider: 'anthropic', model: 'claude-haiku-5-5', input: 3000, cached: 0, output: 0 }] });
 check('The page opens for anyone', (await get('/')).status, 200);
 const all = await (await get('/api/stats')).json();
 check('Its numbers name every model and maker', [all.models.map(row => row.model).sort(), all.makers.map(row => row.maker).sort(), all.sample], [['claude-haiku-5-5', 'deepseek-v4.1-flash'], ['Anthropic', 'DeepSeek'], false]);
 const seen = await (await get('/api/stats?maker=DeepSeek')).json();
 check('One maker’s models stand beside the sum of all', [seen.maker, seen.models.map(row => row.model), seen.total.input, seen.everyone], ['DeepSeek', ['deepseek-v4.1-flash'], 3000, 6300]);
 const sheet = await get('/api/stats.csv?maker=DeepSeek');
 check('The spreadsheet holds the same', [sheet.headers.get('Content-Type'), (await sheet.text()).includes('claude')], ['text/csv; charset=utf-8', false]);
 const before = reads;
 await get('/api/stats'); await get('/api/stats?maker=<b>&x=1'); await get(`/api/stats?to=${today}&from=nonsense`);
 check('Asked again, also in other words, the numbers come without the base', reads, before);
 // Every country stands on its own: the page folds the later ones by itself (page.js, countries).
 const LANDS = ['US', 'PL', 'FR', 'IT', 'NL', 'FI', 'LV', 'ES', 'BR', 'CA', 'JP'];
 for (const [k, land] of LANDS.entries()) await send({ ...base, id: uuid(40 + k), active: [{ day: today, age: 3 }], tokens: [spent] }, { country: land });
 const lands = (await (await get(`/api/stats?from=${today}`)).json()).countries;
 check('No country is lost among others', [LANDS.every(land => lands.some(row => row.key === land)), lands.some(row => row.key === 'other'), Math.round(lands.reduce((sum, row) => sum + row.share, 0) * 1000)], [true, false, 1000]);
 open = false;
 check('One who asks for ever new numbers is held back, the kept ones still come', [(await get('/api/stats?maker=Google')).status, (await get('/api/stats')).status], [429, 200]);
 open = true;
 check('Nothing can be changed and nothing else is there', [(await get('/api/stats', { method: 'DELETE' })).status, (await get('/', { method: 'POST', body: 'x' })).status, (await get('/me/')).status, (await get('/api/shares')).status, (await get('/v1/report')).status], [405, 405, 404, 404, 405]);
 check('The page may not be framed and runs only its own scripts', await get('/').then(({ headers }) => [/frame-ancestors 'none'/.test(headers.get('Content-Security-Policy')), /script-src 'self';/.test(headers.get('Content-Security-Policy'))]), [true, true]);

 // ---- The numbers of a stretch, on a base of known ones: ten new on Nov 1, four back on the 2nd, two on the 8th
 const known = d1(), put = (table, list) => { for (const row of list) known.db.prepare(`INSERT INTO ${table} VALUES (${row.map(() => '?').join(',')})`).run(...row); };
 put('active', [['2026-10-31', 'd', 'all', '', 5], ['2026-11-01', 'd', 'all', '', 10], ['2026-11-02', 'd', 'all', '', 4], ['2026-11-08', 'd', 'all', '', 2], ['2026-12-01', 'd', 'all', '', 1], ['2026-11-30', 'w', 'all', '', 7], ['2026-11-01', 'm', 'all', '', 12], ['2026-10-01', 'm', 'all', '', 6]]);
 put('ages', [['2026-11-01', 0, 10], ['2026-11-02', 1, 4], ['2026-11-08', 7, 2], ['2026-12-01', 30, 1]]);
 put('tokens', [['2026-10-31', 'deepseek', 'm', 'DeepSeek', 50, 0, 0, 0, 1, 1, 0], ['2026-11-01', 'deepseek', 'm', 'DeepSeek', 100, 60, 0, 10, 2, 3, 0], ['2026-12-02', 'deepseek', 'm', 'DeepSeek', 7, 0, 0, 0, 1, 1, 0]]);
 const november = await report(known, { from: '2026-11-01', to: '2026-11-30', now: Date.parse('2026-12-20T12:00:00Z') });
 check('A past month stands by itself', [november.total.input, november.total.activeDays, november.daily.length, november.months12.at(-1).active, november.months], [100, 16, 30, 12, ['2026-10', '2026-11', '2026-12']]);
 check('Those who came back are counted on their day', november.returning, [{ age: 1, of: 10, share: 0.4 }, { age: 7, of: 10, share: 0.2 }, { age: 30, of: 10, share: 0.1 }]);
 check('A week over the edge of the month is counted whole', [november.weeks.at(-1).tokens, november.weeks.at(-1).partial], [7, false]);
 check('There is no comparison with days before the counting', november.before, null);
 const fresh = await report(known, { from: '2026-11-01', to: '2026-11-30', now: Date.parse('2026-11-05T12:00:00Z') });
 check('A day not over yet is not taken for nobody came back', fresh.returning.map(row => row.of), [10, 0, 0]);
 check('An empty base gives an empty page, not an error', (await report(d1(), { from: '2026-11-01', to: '2026-11-30', now: Date.now() })).total.activeDays, 0);
 console.log(`All ${passed} checks of the statistics server passed`);
})().catch(error => { console.error(error); process.exit(1); });
