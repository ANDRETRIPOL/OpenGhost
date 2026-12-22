'use strict';
// The capsule that tells what stopped the agent (notice-line.js) and what it is told from (providers.js): which trouble a
// failure is, a wait that can be ended at once, words in every language.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let count = 0;
const check = (name, pass) => { assert.ok(pass, name); count++; console.log('ok  ' + name); };
const c = { window: {}, I18n: { t: (key, vars) => `${key} ${JSON.stringify(vars || {})}`, has: () => false }, Usage: { record() {} }, DeepSeek: {}, DOMException, AbortController, setTimeout, clearTimeout, Date, console };
vm.runInNewContext(read('providers.js'), c);
const { trouble, retry } = c.window.Providers;

(async () => {
 const kinds = [
  [{ status: 402 }, 'money'], [{ status: 429, code: 'insufficient_quota' }, 'money'], [{ code: 'credit_balance_exhausted' }, 'money'],
  [{ status: 401 }, 'key'], [{ code: 'copilot_not_logged_in' }, 'key'], [{ code: 'unready' }, 'key'],
  [{ code: 'network' }, 'net'], [{ status: 429 }, 'rate'], [{ code: 'rate_limit_exceeded' }, 'rate'],
  [{ status: 503 }, 'server'], [{ code: 'server_error' }, 'server'], [{ status: 529, code: 'overloaded_error' }, 'server'],
  [{ status: 400, code: 'context_length_exceeded' }, 'other'], [{}, 'other'], [undefined, 'other'],
 ];
 for (const [error, kind] of kinds) check(`${JSON.stringify(error)} is told as "${kind}"`, trouble(error) === kind);

 const budget = { used: 3 }, told = [];
 const began = Date.now(), waited = retry({ provider: 'openai' }, { status: 503 }, { retryBudget: budget, onRetry: wait => told.push(wait) });
 check('A wait tells how long it is, what for and of whom', told[0].ms === 8000 && told[0].until - began >= 7900 && told[0].kind === 'server' && told[0].provider === 'OpenAI');
 told[0].now();
 check('It can be ended at once', await waited === true && Date.now() - began < 1000);
 check('And it is counted as one of the six all the same', budget.used === 4);
 told[0].now();
 const stop = new AbortController(), stopped = retry({ provider: 'openai' }, { status: 503 }, { signal: stop.signal, retryBudget: budget, onRetry: wait => told.push(wait) });
 stop.abort();
 check('End still ends the wait and the work with it', await stopped.then(() => false, error => error.name === 'AbortError'));
 told[1].now();
 check('A balance or a key is never waited out', await retry({ provider: 'openai' }, { status: 402 }) === false && await retry({ provider: 'openai' }, { status: 401 }) === false);

 const keys = ['notice.net', 'notice.rate', 'notice.server', 'notice.again', 'notice.now', 'notice.model', 'error.balance', 'chat.reconnecting', 'chat.retry', 'settings'];
 for (const file of ['i18n.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-fr.js', 'i18n-it.js', 'i18n-pt.js', 'i18n-zh.js']) {
  const words = read(file);
  check(`${file}: has every word of it`, keys.every(key => words.includes(`'${key}':`)) && /'notice\.again': '[^']*\{what\}[^']*\{n\}[^']*'/.test(words) && /'error\.balance': '[^']*\{provider\}/.test(words));
 }
 check('Every wait of a reply and of an answer beside others reaches the capsule', (read('chat.js').match(/onRetry: wait =>/g) || []).length === 4);
 console.log(`\n${count} checks passed`);
})().catch(error => { console.error(error); process.exitCode = 1; });
