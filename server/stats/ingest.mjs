// A report of the app (app-stats.js), checked and turned into sums. Whatever does not look like the app's own numbers
// is left out, so nobody's made-up report can move the totals far.
export const PROVIDERS = new Set(['chatgpt', 'openai', 'anthropic', 'grok', 'xai', 'deepseek', 'openrouter', 'opencode-go', 'opencode', 'copilot', 'local', 'custom']);
const SYSTEMS = new Set(['windows', 'macos', 'linux']);
const MOST = { active: 40, tokens: 300, hours: 400, back: 40, requests: 5000, request: 2_100_000 };
const DAY = 86400000;

export const dayOf = time => new Date(time).toISOString().slice(0, 10);
export const addDays = (day, n) => dayOf(Date.parse(`${day}T00:00:00Z`) + n * DAY);
export const mondayOf = day => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
export const firstOf = day => `${day.slice(0, 7)}-01`;

const whole = (value, most) => Number.isFinite(value) && value >= 0 ? Math.min(Math.floor(value), most) : 0;
const list = (value, most) => Array.isArray(value) ? value.slice(0, most) : [];

// One spelling for a model however it is written, the same as desktop/prices.js: `anthropic/claude-haiku-5.5` and
// `claude-haiku-5-5-20261001` come to the same.
export const norm = id => String(id || '').toLowerCase().replace(/^~/, '').split(':')[0].replace(/\./g, '-').replace(/-20\d{6}$/, '');

// Who made the model, whichever way it was reached: DeepSeek's own API, OpenRouter, OpenCode...
const OWN = { deepseek: 'DeepSeek', openai: 'OpenAI', chatgpt: 'OpenAI', anthropic: 'Anthropic', grok: 'xAI', xai: 'xAI' };
const MAKERS = [
 ['DeepSeek', /deepseek/], ['Anthropic', /anthropic|claude/], ['OpenAI', /openai|gpt|codex|(^|\/)o[1-9]\b/], ['Google', /google|gemini|gemma/],
 ['Alibaba', /qwen|alibaba/], ['Moonshot AI', /moonshot|kimi/], ['Z.ai', /z-ai|zhipu|glm/], ['xAI', /x-ai|grok/],
 ['MiniMax', /minimax/], ['Mistral', /mistral|codestral|devstral/], ['Meta', /meta-|llama/], ['Xiaomi', /xiaomi|mimo/],
];
export const MAKER_NAMES = new Set([...Object.values(OWN), ...MAKERS.map(([name]) => name), 'Local models', 'Custom API', 'Other']);
export function makerOf(provider, model) {
 if (provider === 'local') return 'Local models';
 if (provider === 'custom') return 'Custom API';
 if (OWN[provider]) return OWN[provider];
 const name = norm(model);
 return MAKERS.find(([, pattern]) => pattern.test(name))?.[0] || 'Other';
}

// The model's name as it is kept. Names people give themselves stay on their computers: the app does not send them, and
// one that comes all the same is dropped here. A model tuned for a company carries that company's name.
export function modelOf(provider, model) {
 if (provider === 'local' || provider === 'custom') return provider;
 const name = String(model || '').trim();
 if (/^ft:|:ft-/i.test(name)) return 'fine-tuned';
 return /^[\w][\w./:@+-]{0,79}$/.test(name) ? name : 'other';
}

// The price list: { 'anthropic/claude-haiku-5-5': [input, cached, written, output] }, dollars a token.
const VENDOR = { deepseek: 'deepseek', openai: 'openai', chatgpt: 'openai', anthropic: 'anthropic', grok: 'x-ai', xai: 'x-ai' };
// xAI sells one model under several names, with a date and with thinking on or off; the list has it once.
const plain = name => name.replace(/-\d{4}(?=-|$)/, '').replace(/-(non-)?reasoning$/, '');
export function parsePrices(models) {
 const out = {};
 for (const model of Array.isArray(models) ? models : []) {
  const id = String(model?.id || '');
  if (!id || id.startsWith('~') || id.includes(':')) continue;
  const price = key => { const n = Number(model.pricing?.[key]); return Number.isFinite(n) && n >= 0 ? n : null; };
  const input = price('prompt'), output = price('completion');
  if (input === null || output === null) continue;
  out[norm(id)] = [input, price('input_cache_read') ?? input, price('input_cache_write') ?? input, output];
 }
 return out;
}
export function priceOf(prices, provider, model) {
 if (provider === 'local' || provider === 'custom') return null;
 const name = norm(model), vendor = VENDOR[provider], bare = name.slice(name.lastIndexOf('/') + 1);
 if (vendor && prices[`${vendor}/${bare}`]) return prices[`${vendor}/${bare}`];
 if (vendor === 'x-ai' && prices[`${vendor}/${plain(bare)}`]) return prices[`${vendor}/${plain(bare)}`];
 if (prices[name]) return prices[name];
 // A list may name a model with its date after it (`deepseek-v4-1-flash-1214`), or the way there may leave the maker out.
 const same = Object.keys(prices).filter(id => { const own = id.slice(id.indexOf('/') + 1); return (!vendor || id.startsWith(`${vendor}/`)) && (own === bare || (own.startsWith(`${bare}-`) && /^-\d{4,8}$/.test(own.slice(bare.length)))); }).sort();
 return same.length ? prices[same.at(-1)] : null;
}

// → { id, version, system, active, tokens, hours } with only what holds, or null when it is no report at all.
export function clean(body, { now, start = '' }) {
 if (body?.v !== 1 || !/^[0-9a-f-]{36}$/.test(body.id || '')) return null;
 const last = addDays(dayOf(now), 1), first = [addDays(dayOf(now), -MOST.back), start].sort().at(-1);
 const dated = item => typeof item?.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(item.day) && dayOf(Date.parse(item.day) || 0) === item.day && item.day >= first && item.day <= last;
 const once = key => { const seen = new Set(); return item => { const id = key(item); return !seen.has(id) && !!seen.add(id); }; };
 const report = {
  id: body.id,
  version: /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(body.app || '') ? body.app : 'other',
  system: SYSTEMS.has(body.os) ? body.os : 'other',
  active: list(body.active, MOST.active).filter(dated).filter(once(item => item.day)).map(item => ({ day: item.day, week: item.week === true, month: item.month === true, age: whole(item.age, 3650) })),
  tokens: [],
  hours: list(body.hours, MOST.hours).filter(dated).filter(item => Number.isInteger(item.hour) && item.hour >= 0 && item.hour < 24).map(item => ({ day: item.day, hour: item.hour, requests: whole(item.requests, MOST.requests) })).filter(item => item.requests),
 };
 for (const item of list(body.tokens, MOST.tokens).filter(dated)) {
  if (!PROVIDERS.has(item.provider)) continue;
  const requests = whole(item.requests, MOST.requests), room = requests * MOST.request;
  const input = whole(item.input, Infinity), output = whole(item.output, Infinity);
  // More than the largest window there is, for that many requests, was never sent.
  if (!requests || input + output > room || !(input + output)) continue;
  const cached = whole(item.cached, input);
  report.tokens.push({ day: item.day, provider: item.provider, model: modelOf(item.provider, item.model), input, cached, written: whole(item.written, input - cached), output, requests, fresh: ['d', 'w', 'm'].filter(kind => item.first?.[kind] === true) });
 }
 return report.active.length || report.tokens.length || report.hours.length ? report : null;
}

export function costOf(row, price) {
 if (!price) return null;
 const [input, hit, write, output] = price;
 return (row.input - row.cached - row.written) * input + row.cached * hit + row.written * write + row.output * output;
}

// The statements that add a report to the sums: one for each table however long the report is, its rows passed as JSON.
// The first refuses a report already taken, and the whole lot with it.
export function statements(db, report, { country, prices, now }) {
 const place = /^[A-Z]{2}$/.test(country || '') && !['XX', 'T1'].includes(country) ? country : '??';
 const active = report.active.flatMap(mark => [
  [mark.day, 'd', 'all', ''], ...(mark.week ? [[mondayOf(mark.day), 'w', 'all', '']] : []), ...(mark.month ? [[firstOf(mark.day), 'm', 'all', '']] : []),
  [mark.day, 'd', 'version', report.version], [mark.day, 'd', 'system', report.system], [mark.day, 'd', 'country', place],
 ]);
 // Who uses a model, the same way: the app says whether this was its first answer from it that day, week or month.
 const starts = { d: day => day, w: mondayOf, m: firstOf };
 for (const row of report.tokens) for (const kind of row.fresh) active.push([starts[kind](row.day), kind, 'model', `${row.provider}|${row.model}`]);
 const tokens = report.tokens.map(row => {
  const cost = costOf(row, priceOf(prices, row.provider, row.model));
  return [row.day, row.provider, row.model, makerOf(row.provider, row.model), row.input, row.cached, row.written, row.output, row.requests, cost ?? 0, cost === null ? row.input + row.output : 0];
 });
 const cells = n => Array.from({ length: n }, (_, k) => `value ->> ${k}`).join(', ');
 const put = (sql, rows) => rows.length ? [db.prepare(sql).bind(JSON.stringify(rows))] : [];
 const sums = ['input', 'cached', 'written', 'output', 'requests', 'cost', 'unpriced'].map(key => `${key} = ${key} + excluded.${key}`).join(', ');
 return [
  db.prepare('INSERT INTO batches (id, at) VALUES (?, ?)').bind(report.id, now),
  ...put(`INSERT INTO active (day, kind, dim, key, n) SELECT ${cells(4)}, 1 FROM json_each(?) WHERE true ON CONFLICT DO UPDATE SET n = n + 1`, active),
  ...put(`INSERT INTO ages (day, age, n) SELECT ${cells(2)}, 1 FROM json_each(?) WHERE true ON CONFLICT DO UPDATE SET n = n + 1`, report.active.map(mark => [mark.day, mark.age])),
  ...put(`INSERT INTO tokens (day, provider, model, maker, input, cached, written, output, requests, cost, unpriced) SELECT ${cells(11)} FROM json_each(?) WHERE true ON CONFLICT DO UPDATE SET ${sums}`, tokens),
  ...put(`INSERT INTO hours (day, hour, requests) SELECT ${cells(3)} FROM json_each(?) WHERE true ON CONFLICT DO UPDATE SET requests = requests + excluded.requests`, report.hours.map(row => [row.day, row.hour, row.requests])),
 ];
}
