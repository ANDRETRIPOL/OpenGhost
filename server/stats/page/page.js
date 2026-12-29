(() => {
'use strict';

const $ = id => document.getElementById(id);
const DAY = 86400000;
const iso = time => new Date(time).toISOString().slice(0, 10), addDays = (day, n) => iso(Date.parse(day) + n * DAY);
const date = (day, options) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(`${day}T00:00:00Z`));
const short = day => date(day, { month: 'short', day: 'numeric' }), long = day => date(day, { month: 'short', day: 'numeric', year: 'numeric' }), monthName = day => date(day, { month: 'long', year: 'numeric' });
const whole = n => Math.round(n).toLocaleString('en-US');
const compact = n => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: Math.abs(n) >= 1e4 && Math.abs(n) < 1e6 ? 0 : 1 }).format(n);
const money = n => n >= 1000 ? `$${whole(n)}` : `$${n.toFixed(2)}`;
const percent = n => n > 0 && n < 0.01 ? '<1%' : `${Math.round(n * 100)}%`;
const escapeHtml = text => String(text ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ROUTES = { chatgpt: 'ChatGPT subscription', openai: 'OpenAI API', anthropic: 'Anthropic API', grok: 'Grok subscription', xai: 'xAI API', deepseek: 'DeepSeek API', openrouter: 'OpenRouter', 'opencode-go': 'OpenCode Go subscription', opencode: 'OpenCode', copilot: 'GitHub Copilot subscription', local: 'On the user’s computer', custom: 'The user’s own endpoint' };
const NAMES = { windows: 'Windows', macos: 'macOS', linux: 'Linux', other: 'Other', local: 'Local models', custom: 'Custom API', 'fine-tuned': 'Fine-tuned models', '??': 'Unknown' };
const regions = new Intl.DisplayNames('en', { type: 'region' });
// Fewer than ten a day are told to a tenth: 0 would say nobody.
const people = n => n && n < 10 ? n.toFixed(1) : whole(n);
const nameOf = key => NAMES[key] || key, country = key => NAMES[key] || (() => { try { return regions.of(key); } catch { return key; } })();

// Whose models the page is about: '' for all. A provider can be sent the address with its own name in it.
let maker = new URLSearchParams(location.search).get('maker') || '';
let data = null, growthBy = 'weeks', asked = 0, allCountries = false;

const quick = () => {
 const today = data?.today || iso(Date.now()), first = `${today.slice(0, 7)}-01`, before = addDays(first, -1);
 return [['Last 7 days', addDays(today, -6), today], ['Last 30 days', addDays(today, -29), today], ['This month', first, today], ['Last month', `${before.slice(0, 7)}-01`, before]];
};

async function load(from, to, push = true) {
 const mine = ++asked, query = new URLSearchParams({ from, to, ...(maker ? { maker } : {}) });
 $('main').setAttribute('aria-busy', 'true');
 $('failed').hidden = true;
 try {
  const answer = await fetch(`/api/stats?${query}`);
  if (!answer.ok) throw new Error(answer.status === 429 ? 'Too many requests. Wait a minute and try again.' : 'The statistics could not be loaded. Reload the page to try again.');
  const got = await answer.json();
  if (mine !== asked) return;
  data = got;
  maker = got.maker;
  if (push) history.replaceState(null, '', `${location.pathname}?${new URLSearchParams({ from: data.from, to: data.to, ...(maker ? { maker } : {}) })}`);
  paint();
  $('main').setAttribute('aria-busy', 'false');
 } catch (error) {
  if (mine !== asked) return;
  $('failed').textContent = error instanceof TypeError ? 'No connection. Check the internet and reload the page.' : error.message;
  $('failed').hidden = false;
 }
}

// How a number stands to the one before it, in words as well as by the arrow.
function change(now, before) {
 if (!before) return '';
 const by = now / before - 1;
 return Math.abs(by) < 0.005 ? 'no change' : `${by > 0 ? '▲' : '▼'} ${percent(Math.abs(by))}`;
}

function paint() {
 const { from, to, total, before } = data, days = total.days, all = total.input + total.output;
 document.title = `OpenGhost usage statistics, ${short(from)} to ${long(to)}`;
 $('about').textContent = from === to ? long(from) : `${short(from)} to ${long(to)}`;
 $('sample').hidden = !data.sample;
 const whose = data.maker ? `${data.maker} ` : '';
 $('tokens-title').textContent = `${whose}${whose ? 'tokens' : 'Tokens'} per day`;
 $('growth-title').textContent = data.maker ? `Growth: all users, ${data.maker} tokens` : 'Growth';
 $('each-title').textContent = data.maker ? `${data.maker} models, per active user, per day` : 'Per active user, per day';
 $('makers-title').textContent = data.maker ? 'How users reach these models' : 'Model makers, by tokens';
 $('csv').href = `/api/stats.csv?${new URLSearchParams({ from, to, ...(maker ? { maker } : {}) })}`;
 $('from').value = from; $('to').value = to;
 $('from').min = $('to').min = data.first; $('from').max = $('to').max = data.today;
 $('quick').replaceChildren(...quick().map(([name, a, b]) => button(name, a === from && b === to, () => load(a, b))));
 $('maker').replaceChildren(new Option('all makers', ''), ...[...new Set([...data.makers.map(row => row.maker), ...(maker ? [maker] : [])])].map(name => new Option(nameOf(name), name)));
 $('maker').value = maker;
 const month = from.slice(0, 7), isMonth = from.endsWith('-01') && (to === lastDay(month) || (month === data.today.slice(0, 7) && to === data.today));
 $('month').replaceChildren(new Option('Pick a month', ''), ...[...data.months].reverse().map(item => new Option(monthName(`${item}-01`), item)));
 $('month').value = isMonth && data.months.includes(month) ? month : '';
 tiles(days, all, before);

 Charts.draw($('chart-active'), { kind: 'line', format: compact, label: `Daily active users from ${long(from)} to ${long(to)}: ${whole(total.activeDays / days)} on average`, rows: data.daily.map(row => ({ label: long(row.day), short: short(row.day), values: [row.active], tip: [['', 'Active users', whole(row.active)]] })) });
 const parts = [['is-one', 'New input'], ['is-two', 'Cached input'], ['is-three', 'Output']], split = row => [row.input - row.cached, row.cached, row.output];
 $('legend').innerHTML = parts.map(([mark, name], k) => `<span><i class="${mark}"></i>${name} ${all ? percent(split(total)[k] / all) : ''}</span>`).join('');
 Charts.draw($('chart-tokens'), { kind: 'bars', format: compact, label: `${whose}tokens per day: ${compact(all)} in all`, rows: data.daily.map(row => ({ label: long(row.day), short: short(row.day), values: split(row), tip: [...split(row).map((value, k) => [...parts[k], compact(value)]), ['', 'Total', compact(row.input + row.output)]] })) });
 const busiest = data.hours.reduce((best, n, k) => n > data.hours[best] ? k : best, 0), requests = data.hours.reduce((a, b) => a + b, 0), hour = k => `${String(k).padStart(2, '0')}:00`;
 $('hours-note').textContent = requests ? `Busiest from ${hour(busiest)} to ${hour((busiest + 1) % 24)}, ${percent(data.hours[busiest] / requests)} of all requests` : '';
 Charts.draw($('chart-hours'), { kind: 'bars', format: compact, label: 'Requests by the hour of the day, UTC', rows: data.hours.map((n, k) => ({ label: `${hour(k)} to ${hour((k + 1) % 24)} UTC`, short: String(k).padStart(2, '0'), values: [n], tip: [['', 'Requests', whole(n)], ['', 'Average per day', whole(n / days)]] })) });

 growth();
 models();
 const routes = new Map();
 for (const row of data.models) routes.set(row.provider, (routes.get(row.provider) || 0) + row.input + row.output);
 const parted = data.maker ? [...routes].map(([key, sum]) => [ROUTES[key] || key, sum]).sort((a, b) => b[1] - a[1]) : data.makers.slice(0, 9).map(row => [nameOf(row.maker), row.input + row.output]);
 bars('makers', parted.map(([name, sum]) => [name, all ? sum / all : 0]));
 countries();
 bars('systems', data.systems.map(row => [nameOf(row.key), row.share]));
 bars('versions', data.versions.map(row => [nameOf(row.key), row.share]));
 bars('returning', data.returning.map(row => [row.age === 1 ? 'Next day' : `After ${row.age} days`, row.share]));
 const newest = data.returning[0];
 $('returning-note').textContent = `${whole(total.fresh)} new users in this period. ${newest.of ? 'Counted on exactly that day, for those whose day has come.' : ''}`;
 const each = n => total.activeDays ? n / total.activeDays : 0;
 $('each').innerHTML = [['Tokens', compact(each(all))], ['of them cached input', compact(each(total.cached))], ['Requests', each(total.requests).toFixed(1)], ['Value at list prices', money(each(total.cost))]].map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('');
 method();
}

const lastDay = month => addDays(`${iso(Date.parse(`${month}-01`) + 32 * DAY).slice(0, 7)}-01`, -1);

function tiles(days, all, before) {
 const { total } = data, whose = data.maker ? `${data.maker} ` : '', than = before ? `vs ${days === 1 ? 'the day before' : `the ${days} days before`}` : '';
 // A week or a month that is not over may be small only because it has just begun: then the last whole one leads.
 const latest = (rows, name) => {
  const done = rows.filter(row => !row.partial && (row.to <= data.to || rows === data.months12)).at(-1), open = rows.at(-1)?.partial ? rows.at(-1) : null, prior = done && rows[rows.indexOf(done) - 1];
  if (done && !(open && open.active >= done.active)) return [whole(done.active), [name(done), prior && `${change(done.active, prior.active)} vs ${name(prior)}`, open && `${whole(open.active)} so far ${rows === data.weeks ? 'this week' : 'this month'}`]];
  return open ? [whole(open.active), [`${name(open)}, so far`, done && `${whole(done.active)} in ${name(done)}`]] : ['0', []];
 };
 const against = (now, then) => [before && then ? `${change(now, then)} ${than}` : ''];
 const cards = [
  ['Monthly active users', ...latest(data.months12, row => monthName(row.from))],
  ['Weekly active users', ...latest(data.weeks, row => `${short(row.from)} to ${short(row.to)}`)],
  ['Daily active users', whole(total.activeDays / days), ['average', ...against(total.activeDays, before?.activeDays)]],
  [`${whose}${whose ? 'tokens' : 'Tokens'}`, compact(all), [`${compact(all / days)} a day`, data.maker && `${percent(all / (data.everyone || 1))} of all tokens in OpenGhost`, ...against(all, before && before.input + before.output)]],
  [data.maker ? `${data.maker} value at list prices` : 'Value at list prices', money(total.cost), [`${money(total.cost / days)} a day`, ...against(total.cost, before?.cost)]],
  [data.maker ? `${data.maker} requests` : 'Requests', compact(total.requests), [`${whole(total.requests / days)} a day`, ...against(total.requests, before?.requests)]],
 ];
 $('tiles').innerHTML = cards.map(([name, value, notes]) => `<div class="tile"><span>${escapeHtml(name)}</span><b>${value}</b>${notes.filter(Boolean).map(note => `<small>${escapeHtml(note)}</small>`).join('')}</div>`).join('');
}

function growth() {
 $('growth-by').replaceChildren(...[['weeks', 'Weeks'], ['months12', 'Months']].map(([key, name]) => button(name, growthBy === key, () => { growthBy = key; growth(); })));
 const rows = data[growthBy], most = Math.max(1, ...rows.map(row => row.active));
 $('growth').innerHTML = `<thead><tr><th>${growthBy === 'weeks' ? 'Week' : 'Month'}</th><th>Active users</th><th>Change</th><th>Tokens</th><th>Change</th><th>Requests</th><th>List price value</th></tr></thead><tbody>${rows.map((row, k) => {
  const last = rows[k - 1], first = data.first > row.from;
  // A stretch not whole, at either end, has no fair change.
  const to = key => row.partial || !last || first || data.first > last.from ? (row.partial ? 'so far' : '') : change(row[key], last[key]);
  return `<tr><td>${growthBy === 'weeks' ? `${short(row.from)} to ${short(row.to)}` : monthName(row.from)}<div class="bar" data-width="${row.active / most}"></div></td><td>${whole(row.active)}</td><td>${to('active')}</td><td>${compact(row.tokens)}</td><td>${to('tokens')}</td><td>${whole(row.requests)}</td><td>${money(row.cost)}</td></tr>`;
 }).reverse().join('')}</tbody>`;
 size($('growth'));
}

function models() {
 const rows = data.models, all = data.everyone, most = Math.max(1, ...rows.map(row => row.input + row.output));
 $('models-title').textContent = data.maker ? `${data.maker} models` : 'Models';
 $('models-note').textContent = data.maker ? `${percent(rows.reduce((sum, row) => sum + row.input + row.output, 0) / (all || 1))} of all tokens in OpenGhost` : `${rows.length} in this period`;
 $('models').innerHTML = rows.length ? `<thead><tr><th>Model</th><th>Users a day</th><th>New input</th><th>Cached input</th><th>Output</th><th>Requests</th><th>List price value</th><th>Share of all tokens</th></tr></thead><tbody>${rows.map(row => {
  const sum = row.input + row.output;
  return `<tr><td>${escapeHtml(nameOf(row.model))}<small>${escapeHtml(row.provider === 'local' || row.provider === 'custom' ? ROUTES[row.provider] : `${row.maker} · ${ROUTES[row.provider] || row.provider}`)}</small><div class="bar" data-width="${sum / most}"></div></td><td>${people(row.users / data.total.days)}</td><td>${compact(row.input - row.cached)}</td><td>${compact(row.cached)}</td><td>${compact(row.output)}</td><td>${whole(row.requests)}</td><td>${row.unpriced === sum ? 'no list price' : money(row.cost)}</td><td>${percent(sum / (all || 1))}</td></tr>`;
 }).join('')}</tbody>` : '<tbody><tr><td class="empty">Nothing in this period yet.</td></tr></tbody>';
 size($('models'));
}

function bars(id, rows) {
 const most = Math.max(0.0001, ...rows.map(row => row[1] || 0));
 $(id).innerHTML = rows.length ? rows.map(([name, share]) => `<div><span title="${escapeHtml(name)}">${escapeHtml(name)}</span><span>${share === null ? '' : `<div class="bar" data-width="${share / most}"></div>`}</span><span>${share === null ? 'soon' : percent(share)}</span></div>`).join('') : '<p class="empty">Nothing in this period yet.</p>';
 size($(id));
}
// The first countries, and the rest behind one line that opens: a choice of other days leaves it as it was.
const FIRST = 9;
function countries() {
 const rows = data.countries.map(row => [country(row.key), row.share]), rest = rows.slice(FIRST), sum = rest.reduce((all, row) => all + row[1], 0);
 // One country left over is shown as itself.
 if (rest.length < 2) { bars('countries', rows); return; }
 bars('countries', [...rows.slice(0, FIRST), ['', sum], ...rest]);
 const lines = [...$('countries').children], line = lines[FIRST], more = Object.assign(document.createElement('button'), { type: 'button', className: 'more' });
 more.append(...line.childNodes);
 more.firstElementChild.textContent = `Other (${rest.length})`;
 more.firstElementChild.title = '';
 line.replaceWith(more);
 const show = () => {
  more.setAttribute('aria-expanded', String(allCountries));
  for (const row of lines.slice(FIRST + 1)) row.hidden = !allCountries;
 };
 more.addEventListener('click', () => { allCountries = !allCountries; show(); });
 for (const row of lines.slice(FIRST + 1)) row.classList.add('is-rest');
 show();
}

// Styles in the markup are not allowed on this page (its security policy), only those set from here.
const size = root => { for (const bar of root.querySelectorAll('[data-width]')) bar.style.width = `${Math.round(Number(bar.dataset.width) * 1000) / 10}%`; };

function method() {
 const { total } = data, all = total.input + total.output;
 const priced = all ? 1 - total.unpriced / all : 1;
 $('method').innerHTML = [
  ...(data.maker ? [['On this page', `Tokens, requests and dollars are for ${data.maker} models, whichever way they were reached. Users, countries and hours are for the whole app.`]] : []),
  ['Active user', 'An installation of OpenGhost that got at least one answer from a model in that day, week or month. Opening the app does not count. One person with two computers counts twice.'],
  ['Users a day', 'For a model: the installations that got an answer from it, on an average day of the period. Someone who uses two models counts for both.'],
  ['Weeks and months', 'Calendar ones: a week runs from Monday to Sunday. Growth is compared only between whole ones.'],
  ['Tokens', 'As the providers report them with each answer. Cached input is the part of the prompt read from the provider’s cache; it is always shown on its own.'],
  ['List price value', `What the same tokens cost at the standard prices in OpenRouter’s public list${data.pricesAt ? `, read ${long(iso(data.pricesAt))}` : ''}, taken on the day they were reported. Off-peak discounts and long-context surcharges are left out. Use through a subscription is valued the same way, so this is not what users paid. ${percent(priced)} of the tokens in this period have a list price; the rest add nothing to the value.`],
  ['Days and hours', 'A day is the user’s own calendar day. Peak hours are in UTC.'],
  ['Countries', 'Found from the connection when a report arrives. The address itself is not kept.'],
  ['What is not known', 'No identifier is collected and only totals are kept, so there is no telling who used what. Users can turn the statistics off, so real use may be higher.'],
  ['How to check it', 'OpenGhost names itself in the requests it sends, so a provider can compare these numbers with its own logs. Reports come from users’ computers: ones that could not be real are dropped, but the provider’s logs remain the final check. The app and the code of this page are open source.'],
  ['Counting since', data.first ? long(data.first) : 'No data yet'],
 ].map(([name, text]) => `<dt>${name}</dt><dd>${escapeHtml(text)}</dd>`).join('');
}

function button(name, on, press) {
 const el = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
 el.setAttribute('aria-pressed', String(on));
 el.addEventListener('click', press);
 return el;
}

$('pdf').addEventListener('click', () => print());
$('month').addEventListener('change', () => { const month = $('month').value; if (month) load(`${month}-01`, month === data.today.slice(0, 7) ? data.today : lastDay(month)); });
$('maker').addEventListener('change', () => { maker = $('maker').value; load(data.from, data.to); });
for (const id of ['from', 'to']) $(id).addEventListener('change', () => { if ($('from').value && $('to').value) load($('from').value, $('to').value < $('from').value ? $('from').value : $('to').value); });

const wanted = new URLSearchParams(location.search), today = iso(Date.now());
load(wanted.get('from') || addDays(today, -29), wanted.get('to') || today, false);
})();
