// Made-up numbers for looking at the page before there are any: some two thousand installations that come, stay or
// leave over three months. Goes only into the local base of the "sample" environment, whose page says so.
//   node server/stats/sample.mjs, then the two commands it prints
import { writeFileSync } from 'node:fs';
import { addDays, costOf, dayOf, firstOf, makerOf, mondayOf, parsePrices, priceOf } from './ingest.mjs';

let seed = 20261222;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = rows => { let at = random() * rows.reduce((sum, row) => sum + row[1], 0); for (const row of rows) if ((at -= row[1]) <= 0) return row[0]; return rows[0][0]; };

const today = dayOf(Date.now()), start = addDays(today, -88);
const MODELS = [
 ['deepseek', 'deepseek-v4.1-flash', 34, 0.8], ['anthropic', 'claude-sonnet-5-6', 13, 0.86], ['anthropic', 'claude-opus-5-6', 8, 0.88], ['openai', 'gpt-6.2-sol', 9, 0.74],
 ['chatgpt', 'gpt-6.2-sol', 12, 0.76], ['openrouter', 'deepseek/deepseek-v4.1-flash', 7, 0.7], ['openrouter', 'qwen/qwen4-35b-a3b', 4, 0.4], ['openrouter', 'google/gemini-3.5-flash', 5, 0.55],
 ['grok', 'grok-4.6', 5, 0.8], ['xai', 'grok-4.20-reasoning', 2, 0.7], ['opencode-go', 'kimi-k3', 4, 0.6], ['copilot', 'claude-sonnet-5.6', 3, 0.7], ['local', 'local', 5, 0], ['custom', 'custom', 3, 0.2],
];
const HOURS = [3, 2, 2, 1, 1, 2, 3, 5, 8, 11, 12, 12, 11, 13, 14, 14, 13, 12, 12, 13, 12, 10, 7, 5];
const active = new Map(), ages = new Map(), tokens = new Map(), hours = new Map();
const more = (map, key, n = 1) => map.set(key, (map.get(key) || 0) + n);

for (let k = 0; k < 2100; k++) {
 const born = addDays(start, Math.floor(88 * Math.sqrt(random()))), stays = random(), loyal = stays > 0.72 ? 0.62 : stays > 0.42 ? 0.24 : 0.03;
 const system = pick([['windows', 68], ['macos', 27], ['linux', 5]]), country = pick([['UA', 22], ['US', 17], ['DE', 10], ['PL', 7], ['BR', 7], ['FR', 6], ['IT', 5], ['IN', 5], ['GB', 4], ['CN', 4], ['??', 3], ['CA', 3], ['ES', 3], ['NL', 2]]);
 const mine = [pick(MODELS.map(row => [row, row[2]])), pick(MODELS.map(row => [row, row[2]]))], heavy = 0.3 + 3 * random() ** 3;
 let week = '', month = '';
 for (let day = born, age = 0; day <= today; day = addDays(day, 1), age++) {
  const weekend = [0, 6].includes(new Date(day).getUTCDay()) ? 0.7 : 1;
  if (age && random() > loyal * weekend * (day === today ? 0.7 : 1)) continue;
  const version = day < '2026-12-09' ? '1.6.0' : day < '2026-12-20' ? pick([['1.6.1', 8], ['1.6.0', 2]]) : pick([['1.6.2', 6], ['1.6.1', 3], ['1.6.0', 1]]);
  more(active, `${day}|d|all|`);
  if (mondayOf(day) !== week) more(active, `${week = mondayOf(day)}|w|all|`);
  if (firstOf(day) !== month) more(active, `${month = firstOf(day)}|m|all|`);
  for (const [dim, key] of [['version', version], ['system', system], ['country', country]]) more(active, `${day}|d|${dim}|${key}`);
  more(ages, `${day}|${age}`);
  for (const [provider, model, , hit] of random() > 0.6 ? mine : mine.slice(0, 1)) {
   const requests = 1 + Math.floor(34 * heavy * random()), input = Math.round(requests * (9000 + 52000 * random()));
   const row = tokens.get(`${day}|${provider}|${model}`) || { input: 0, cached: 0, written: 0, output: 0, requests: 0 };
   row.input += input; row.cached += Math.round(input * hit * (0.85 + 0.2 * random())); row.output += Math.round(requests * (350 + 1100 * random())); row.requests += requests;
   row.cached = Math.min(row.cached, row.input);
   tokens.set(`${day}|${provider}|${model}`, row);
   if (requests) more(active, `${day}|d|model|${provider}~${model}`);
   for (let n = 0; n < Math.min(requests, 6); n++) more(hours, `${day}|${pick(HOURS.map((weight, hour) => [hour, weight]))}`, requests / Math.min(requests, 6));
  }
 }
}

const answer = await fetch('https://openrouter.ai/api/v1/models'), prices = parsePrices((await answer.json()).data);
const text = value => typeof value === 'number' ? value : `'${String(value).replace(/'/g, "''")}'`;
const insert = (name, rows) => { const out = []; for (let k = 0; k < rows.length; k += 100) out.push(`INSERT INTO ${name} VALUES ${rows.slice(k, k + 100).map(row => `(${row.map(text).join(',')})`).join(',')};`); return out; };
const sql = [
 ...['active', 'ages', 'tokens', 'hours', 'batches', 'meta'].map(name => `DELETE FROM ${name};`),
 ...insert('active', [...active].map(([key, n]) => [...key.split('|').map(part => part.replace('~', '|')), n])),
 ...insert('ages', [...ages].map(([key, n]) => { const [day, age] = key.split('|'); return [day, Number(age), n]; })),
 ...insert('tokens', [...tokens].map(([key, row]) => { const [day, provider, model] = key.split('|'), cost = costOf(row, priceOf(prices, provider, model)); return [day, provider, model, makerOf(provider, model), row.input, row.cached, row.written, row.output, row.requests, cost ?? 0, cost === null ? row.input + row.output : 0]; })),
 ...insert('hours', [...hours].map(([key, n]) => { const [day, hour] = key.split('|'); return [day, Number(hour), Math.round(n)]; })),
 ...insert('meta', [['prices', JSON.stringify(prices)], ['prices-at', String(Date.now())]]),
].join('\n');
writeFileSync(new URL('.sample.sql', import.meta.url), sql);
const unpriced = MODELS.filter(([provider, model]) => !priceOf(prices, provider, model)).map(row => row[1]);
console.log(`${active.size + ages.size + tokens.size + hours.size} rows, no price: ${unpriced.join(', ') || 'none'}
npx wrangler d1 migrations apply DB --local -c server/stats/wrangler.jsonc --env sample
npx wrangler d1 execute DB --local -c server/stats/wrangler.jsonc --env sample --file server/stats/.sample.sql`);
