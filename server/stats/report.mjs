// What the page shows, for one stretch of days: everything is read in one go and put together here.
import { addDays, dayOf, firstOf, mondayOf } from './ingest.mjs';

const DAY = 86400000;
const SUMS = 'SUM(input) input, SUM(cached) cached, SUM(written) written, SUM(output) output, SUM(requests) requests, SUM(cost) cost, SUM(unpriced) unpriced';
const NONE = { input: 0, cached: 0, written: 0, output: 0, requests: 0, cost: 0, unpriced: 0 };
const TOP = 9;
const RETURNS = [1, 7, 30];

export const lastOf = month => addDays(firstOf(addDays(`${month}-01`, 32)), -1);
const span = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;

// The days asked for, held to what can be: → { from, to }.
export function rangeOf(params, now) {
 const today = dayOf(now), good = day => /^\d{4}-\d\d-\d\d$/.test(day || '') && dayOf(Date.parse(day) || 0) === day;
 let from = params.get('from'), to = params.get('to');
 if (!good(to) || to > today) to = today;
 if (!good(from) || from > to) from = addDays(to, -29);
 if (span(from, to) > 400) from = addDays(to, -399);
 return { from, to };
}

// The most common keys, the rest together; with `most` as many as there are, each on its own.
function top(rows, most = TOP) {
 const all = rows.reduce((sum, row) => sum + row.n, 0), first = rows.slice(0, most), rest = all - first.reduce((sum, row) => sum + row.n, 0);
 return [...first, ...(rest ? [{ key: 'other', n: rest }] : [])].map(row => ({ key: row.key, share: all ? row.n / all : 0 }));
}

// `maker`: tokens, requests and dollars are then of that maker's models only, with their share of everyone's; people and
// hours stay the whole app's.
export async function report(db, { from, to, now, maker = '' }) {
 const today = dayOf(now), days = span(from, to), before = { from: addDays(from, -days), to: addDays(from, -1) };
 const week = mondayOf(to), month = firstOf(to), weeks = addDays(week, -7 * 11), months = firstOf(addDays(month, -330));
 // The week and the month that `to` is in are counted to their own ends.
 const end = [addDays(week, 6), lastOf(to.slice(0, 7))].sort().at(-1), own = maker ? ' AND maker = ?' : '', whose = maker ? [maker] : [];
 const q = (sql, ...args) => db.prepare(sql).bind(...args);
 const dims = (dim) => q("SELECT key, SUM(n) n FROM active WHERE kind = 'd' AND dim = ? AND day BETWEEN ? AND ? GROUP BY key ORDER BY n DESC, key", dim, from, to);
 const got = await db.batch([
  q("SELECT day, n FROM active WHERE kind = 'd' AND dim = 'all' AND day BETWEEN ? AND ? ORDER BY day", before.from, to),
  q("SELECT day, n FROM active WHERE kind = 'w' AND dim = 'all' AND day BETWEEN ? AND ? ORDER BY day", weeks, week),
  q("SELECT day, n FROM active WHERE kind = 'm' AND dim = 'all' AND day BETWEEN ? AND ? ORDER BY day", months, month),
  q(`SELECT day, ${SUMS} FROM tokens WHERE day BETWEEN ? AND ?${own} GROUP BY day ORDER BY day`, [before.from, months, weeks].sort()[0], end, ...whose),
  q(`SELECT provider, model, maker, ${SUMS} FROM tokens WHERE day BETWEEN ? AND ?${own} GROUP BY provider, model ORDER BY SUM(input + output) DESC`, from, to, ...whose),
  q(`SELECT maker, ${SUMS} FROM tokens WHERE day BETWEEN ? AND ? GROUP BY maker ORDER BY SUM(input + output) DESC`, from, to),
  q('SELECT hour, SUM(requests) requests FROM hours WHERE day BETWEEN ? AND ? GROUP BY hour', from, to),
  q('SELECT day, age, n FROM ages WHERE day BETWEEN ? AND ? AND age IN (0, 1, 7, 30)', before.from, addDays(to, 30)),
  dims('version'), dims('system'), dims('country'),
  q("SELECT MIN(day) first, MAX(day) last FROM active WHERE kind = 'd' AND dim = 'all'"),
  q("SELECT value FROM meta WHERE key = 'prices-at'"),
  q("SELECT key, SUM(n) n FROM active WHERE kind = 'd' AND dim = 'model' AND day BETWEEN ? AND ? GROUP BY key", from, to),
 ]);
 const [active, byWeek, byMonth, perDay, models, makers, hours, ages, versions, systems, countries, [bounds], [priced], users] = got.map(item => item.results);

 const activeOn = new Map(active.map(row => [row.day, row.n])), tokensOn = new Map(perDay.map(row => [row.day, row]));
 const add = (into, row) => { for (const key of Object.keys(NONE)) into[key] += row[key]; return into; };
 const between = (a, b) => { const sum = { ...NONE, activeDays: 0, days: span(a, b) }; for (let day = a; day <= b; day = addDays(day, 1)) { if (tokensOn.has(day)) add(sum, tokensOn.get(day)); sum.activeDays += activeOn.get(day) || 0; } return sum; };
 const ageOn = new Map(ages.map(row => [`${row.day} ${row.age}`, row.n])), newOn = day => ageOn.get(`${day} 0`) || 0;
 const fresh = (a, b) => { let n = 0; for (let day = a; day <= b; day = addDays(day, 1)) n += newOn(day); return n; };
 // Of those first active in this stretch, how many came back on exactly the 1st, 7th or 30th day after. Only the days
 // for which that day is over are counted.
 const returning = RETURNS.map(age => {
  let of = 0, back = 0;
  for (let day = from; day <= to && addDays(day, age) < today; day = addDays(day, 1)) { of += newOn(day); back += ageOn.get(`${addDays(day, age)} ${age}`) || 0; }
  return { age, of, share: of ? back / of : null };
 });
 const sumOf = (a, b) => { const sum = { ...NONE }; for (const row of perDay) if (row.day >= a && row.day <= b) add(sum, row); return sum; };
 const growth = (rows, endOf) => rows.map(row => { const end = endOf(row.day), sum = sumOf(row.day, end); return { from: row.day, to: end, active: row.n, tokens: sum.input + sum.output, requests: sum.requests, cost: sum.cost, partial: end >= today }; });
 const daily = [];
 for (let day = from; day <= to; day = addDays(day, 1)) daily.push({ day, active: activeOn.get(day) || 0, ...NONE, ...tokensOn.get(day) });
 const first = bounds?.first || '';
 const usersOf = new Map(users.map(row => [row.key, row.n]));
 for (const row of models) row.users = usersOf.get(`${row.provider}|${row.model}`) || 0;
 const list = [];
 if (first) for (let at = first.slice(0, 7); at <= today.slice(0, 7); at = addDays(`${at}-01`, 32).slice(0, 7)) list.push(at);

 return {
  from, to, today, first, maker, months: list,
  total: { ...between(from, to), fresh: fresh(from, to) },
  // With no data for the whole stretch before there is nothing fair to compare with.
  before: first && before.from >= first ? { ...before, ...between(before.from, before.to), fresh: fresh(before.from, before.to) } : null,
  daily, weeks: growth(byWeek, day => addDays(day, 6)), months12: growth(byMonth, day => lastOf(day.slice(0, 7))),
  everyone: makers.reduce((sum, row) => sum + row.input + row.output, 0), makers, models,
  hours: Array.from({ length: 24 }, (_, hour) => hours.find(row => row.hour === hour)?.requests || 0),
  returning, versions: top(versions), systems: top(systems), countries: top(countries, Infinity),
  pricesAt: Number(priced?.value) || 0,
 };
}

// One line a day and model, for a spreadsheet.
export async function table(db, { from, to, maker = '' }) {
 const { results } = await db.prepare(`SELECT day, maker, provider, model, input - cached new_input, cached cached_input, output, requests, ROUND(cost, 4) list_price_usd FROM tokens WHERE day BETWEEN ? AND ?${maker ? ' AND maker = ?' : ''} ORDER BY day, maker, model`).bind(from, to, ...(maker ? [maker] : [])).all();
 const head = ['day', 'maker', 'provider', 'model', 'new_input', 'cached_input', 'output', 'requests', 'list_price_usd'];
 // A cell that a spreadsheet would take for a formula is held as text.
 const cell = value => { const text = String(value ?? ''), safe = typeof value === 'string' && /^[=+\-@\t]/.test(text) ? `'${text}` : text; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
 return [head, ...results.map(row => head.map(key => row[key]))].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
