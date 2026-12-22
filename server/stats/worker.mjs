// stats.openghost.tech: takes the app's reports and shows everyone what they add up to.
//   POST /v1/report          a report of the app (ingest.mjs)
//   /                        the page; ?from=&to=&maker= picks the days and whose models it is about
//   /api/stats, /api/stats.csv   its numbers
// Neither the address a report came from nor the report itself is kept, in the tables or in the logs.
import { clean, MAKER_NAMES, parsePrices, statements } from './ingest.mjs';
import { rangeOf, report, table } from './report.mjs';

const BODY = 64 * 1024;
const PRICES = 'https://openrouter.ai/api/v1/models';
const KEEP_BATCH = 3 * 86400000;
// The numbers of one choice of days are read from the base once in so many seconds, however many people look.
const FRESH = 300;
const PAGE = {
 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': `public, max-age=${FRESH}`,
};
const say = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// The body as text, or null once it is longer than a report can be.
async function read(request) {
 if (Number(request.headers.get('Content-Length')) > BODY || !request.body) return null;
 const decoder = new TextDecoder();
 let size = 0, text = '';
 for await (const chunk of request.body) {
  size += chunk.byteLength;
  if (size > BODY) return null;
  text += decoder.decode(chunk, { stream: true });
 }
 return text + decoder.decode();
}

async function take(request, env) {
 // The address only holds back one that sends too often; it is not kept.
 const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'none' });
 if (!success) return say(429, { ok: false });
 let body = null;
 try { body = JSON.parse(await read(request)); } catch {}
 const now = Date.now(), got = clean(body, { now, start: env.START });
 if (!got) return say(400, { ok: false });
 const prices = JSON.parse((await env.DB.prepare("SELECT value FROM meta WHERE key = 'prices'").first('value')) || '{}');
 try {
  await env.DB.batch(statements(env.DB, got, { country: request.cf?.country, prices, now }));
 } catch (error) {
  // Taken before: the app did not hear the answer and sent it again.
  if (/UNIQUE constraint failed: batches/.test(String(error?.message))) return say(200, { ok: true });
  console.error(JSON.stringify({ message: 'report not kept', error: String(error?.message || error) }));
  return say(500, { ok: false });
 }
 return say(200, { ok: true });
}

// The numbers for a choice of days and maker, kept for a while under that choice alone: whatever else an address holds
// makes no new one. Only a choice not kept yet counts against how often one may ask.
async function numbers(request, env, ctx, csv) {
 const asked = new URL(request.url), range = rangeOf(asked.searchParams, Date.now()), maker = MAKER_NAMES.has(asked.searchParams.get('maker')) ? asked.searchParams.get('maker') : '';
 const key = new Request(`${asked.origin}${asked.pathname}?${new URLSearchParams({ ...range, maker })}`), kept = await caches.default.match(key);
 if (kept) return kept;
 const { success } = await env.LIMIT.limit({ key: `s:${request.headers.get('CF-Connecting-IP') || 'none'}` });
 if (!success) return say(429, { ok: false });
 const headers = { 'Cache-Control': `public, max-age=${FRESH}`, 'X-Content-Type-Options': 'nosniff' };
 const answer = csv
  ? new Response(await table(env.DB, { ...range, maker }), { headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="openghost-usage-${range.from}-to-${range.to}.csv"` } })
  : Response.json({ ...await report(env.DB, { ...range, now: Date.now(), maker }), sample: env.SAMPLE === '1' }, { headers });
 ctx.waitUntil(caches.default.put(key, answer.clone()));
 return answer;
}

async function page(request, env, file) {
 const answer = await env.ASSETS.fetch(new Request(new URL(file, request.url), { method: 'GET' }));
 const headers = new Headers(answer.headers);
 for (const [name, value] of Object.entries(PAGE)) headers.set(name, value);
 return new Response(answer.body, { status: answer.status, headers });
}

export default {
 async fetch(request, env, ctx) {
  const url = new URL(request.url), path = url.pathname;
  if (path === '/v1/report') return request.method === 'POST' ? take(request, env) : say(405, { ok: false });
  if (request.method !== 'GET' && request.method !== 'HEAD') return say(405, { ok: false });
  if (/^\/(|page\.css|page\.js|charts\.js|icon\.png)$/.test(path)) return page(request, env, path);
  if (path === '/api/stats' || path === '/api/stats.csv') return numbers(request, env, ctx, path.endsWith('.csv'));
  return new Response('Not found', { status: 404, headers: { ...PAGE, 'Cache-Control': 'no-store' } });
 },

 // Once a day: the price list anew, and the numbers of old reports away.
 async scheduled(event, env) {
  await env.DB.prepare('DELETE FROM batches WHERE at < ?').bind(Date.now() - KEEP_BATCH).run();
  const answer = await fetch(PRICES, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  const prices = answer.ok ? parsePrices((await answer.json())?.data) : {};
  // A list that came short is not taken: yesterday's stands.
  if (Object.keys(prices).length < 50) { console.error(JSON.stringify({ message: 'price list not read', status: answer.status })); return; }
  const put = env.DB.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT DO UPDATE SET value = excluded.value');
  await env.DB.batch([put.bind('prices', JSON.stringify(prices)), put.bind('prices-at', String(Date.now()))]);
 },
};
