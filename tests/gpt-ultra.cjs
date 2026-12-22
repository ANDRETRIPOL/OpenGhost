'use strict';
// GPT's Ultra through desktop/openai.js with a stand-in for the network: the catalogue's level for it is kept with the
// model, and a request on Ultra carries that level, never "ultra" itself (the backend turns that down with a 400).
const path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), results = [];
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); results.push(name); };
const OpenAI = require(path.join(root, 'desktop', 'openai.js'));

const levels = names => names.map(effort => ({ effort, description: '' }));
const catalogue = [
 { slug: 'named', visibility: 'list', priority: 1, supported_reasoning_levels: levels(['low', 'medium', 'high', 'xhigh', 'max', 'ultra']), multi_agent_reasoning_effort: 'xhigh' },
 { slug: 'unnamed', visibility: 'list', priority: 2, supported_reasoning_levels: levels(['low', 'high', 'max', 'ultra']) },
 { slug: 'odd', visibility: 'list', priority: 3, supported_reasoning_levels: levels(['low', 'high', 'ultra']), multi_agent_reasoning_effort: 'ultra' },
 { slug: 'plain', visibility: 'list', priority: 4, supported_reasoning_levels: levels(['low', 'medium', 'high']) },
 { slug: 'astra', visibility: 'list', priority: 5, supported_reasoning_levels: levels(['low', 'medium', 'high', 'xhigh', 'ultra', 'persistent']), multi_agent_reasoning_effort: 'persistent' },
];
const sent = [];
global.fetch = async (url, init = {}) => {
 if (String(url).includes('/models')) return new Response(JSON.stringify({ models: catalogue }), { status: 200 });
 sent.push(JSON.parse(init.body));
 const events = [
  { type: 'response.output_item.added', item: { type: 'clock_call' } },
  { type: 'response.output_text.delta', item_id: 'a', delta: 'ok' },
  { type: 'response.completed', response: { usage: {} } },
 ];
 return new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), { status: 200 });
};

(async () => {
 const models = await OpenAI.models({ provider: 'chatgpt' }, { chatgpt: async () => ({ access: 'x', account: 'a' }), codexUrl: 'https://example.invalid/codex' });
 const by = Object.fromEntries(models.map(model => [model.api, model]));
 check('Ultra is the level the catalogue names for it', by.named.ultraEffort === 'xhigh');
 check('Without one named, Ultra is the model\'s Max', by.unnamed.ultraEffort === 'max');
 check('A catalogue naming Ultra itself falls back to the highest other level', by.odd.ultraEffort === 'high');
 check('A catalogue naming persistent for Ultra falls back to the highest wire level (never persistent)', by.astra.ultraEffort === 'xhigh');
 check('A model without Ultra has nothing for it', by.plain.ultraEffort === undefined);
 const ask = async (effort, ultraEffort, provider = 'chatgpt', extra = {}) => {
  const activities = [];
  await OpenAI.stream({ provider, key: 'sk-test', model: 'astra', effort, ultraEffort, messages: [{ role: 'user', content: 'hi' }], ...extra }, { chatgpt: async () => ({ access: 'x', account: 'a' }), codexUrl: 'https://example.invalid/codex', apiUrl: 'https://example.invalid/v1', onEvent: e => { if (e.type === 'activity') activities.push(e); } });
  return { body: sent.at(-1), activities };
 };
 check('A request on Ultra carries the catalogue\'s level', (await ask('ultra', 'xhigh')).body.reasoning.effort === 'xhigh');
 check('A request on Ultra with a model read before this change still never carries "ultra"', (await ask('ultra', undefined)).body.reasoning.effort === 'xhigh');
 check('Other levels go as they are', (await ask('max', 'xhigh')).body.reasoning.effort === 'max' && (await ask('low', 'xhigh')).body.reasoning.effort === 'low');
 const codexPersist = await ask('persistent', 'xhigh', 'chatgpt');
 check('Persistent on ChatGPT Codex backend sends effort: "disabled" (never "persistent") and no clock tool',
  codexPersist.body.reasoning?.effort === 'disabled' && !codexPersist.body.tools);
 const apiPersist = await ask('persistent', 'xhigh', 'openai');
 check('Persistent on OpenAI API sends reasoning.experimental.persistent.deadline: "24h" without reasoning.effort and adds hosted clock tool',
  apiPersist.body.reasoning?.experimental?.persistent?.deadline === '24h'
  && apiPersist.body.reasoning?.effort === undefined
  && Array.isArray(apiPersist.body.tools) && apiPersist.body.tools.some(t => t.type === 'clock'));
 check('clock_call SSE item emits non-calling activity event',
  apiPersist.activities.some(a => a.calling === false));
 const fs = require('node:fs');
 const providers = fs.readFileSync(path.join(root, 'providers.js'), 'utf8'), settings = fs.readFileSync(path.join(root, 'settings.js'), 'utf8');
 check('The model\'s Ultra level reaches the request', /ultraEffort: model\?\.ultraEffort/.test(settings) && /ultraEffort: config\.ultraEffort/.test(providers));
 check('Predictions drop persistent down to high like other steep levels', /steep:\s*\[[^\]]*'persistent'/.test(providers));
 for (const file of ['i18n.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-fr.js', 'i18n-it.js', 'i18n-pt.js', 'i18n-zh.js']) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  check(`${file} defines effort.persistent and effort.persistent.hint`, src.includes("'effort.persistent':") && src.includes("'effort.persistent.hint':"));
 }
 for (const name of results) console.log(`ok  ${name}`);
 console.log(`\n${results.length} checks passed`);
})().catch(error => { console.error(error); process.exit(1); });
