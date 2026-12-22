'use strict';
// The composer's context ring (context-ring.js): its pure formatters and thresholds, Chat.contextInfo on real chat.js,
// the composer wiring, and the 7-locale keys. DOM and providers are stand-ins; no app profile or request is touched.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
let count = 0;
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); count++; console.log(`ok  ${name}`); };

// ---- i18n on its own: all 7 languages carry the new keys with the same placeholders
const i18nCtx = { window: {}, localStorage: { getItem: () => 'en', setItem() {}, length: 1 }, navigator: { languages: ['en'] }, document: { querySelectorAll: () => [], documentElement: {} } };
vm.createContext(i18nCtx);
for (const file of ['i18n-it.js', 'i18n-fr.js', 'i18n-pt.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-zh.js', 'i18n.js']) vm.runInContext(read(file), i18nCtx);
const I18n = i18nCtx.window.I18n;
const KEYS = ['context.ring.aria', 'context.ring.tooltip', 'context.ring.compacting', 'context.ring.economy', 'context.ring.split'];
const names = text => (String(text).match(/\{\w+\}/g) || []).sort().join();
check('English defines every context.ring key', KEYS.every(key => I18n.has(key) && I18n.t(key) !== key), KEYS.filter(key => !I18n.has(key)).join());
for (const lang of ['it', 'fr', 'pt', 'ru', 'uk', 'zh']) {
 const dict = i18nCtx.window.I18nMore[lang];
 const missing = KEYS.filter(key => typeof dict[key] !== 'string' || !dict[key].trim());
 check(`${lang}: defines every context.ring key`, missing.length === 0, missing.join());
 const wrong = KEYS.filter(key => names(dict[key]) !== names(I18n.t(key)));
 check(`${lang}: context.ring placeholders match English`, wrong.length === 0, wrong.join());
}

// ---- context-ring.js pure API
const ringCtx = { window: {}, console };
vm.createContext(ringCtx);
vm.runInContext(read('context-ring.js'), ringCtx);
const R = ringCtx.window.ContextRing;
check('context-ring.js exposes the pure API without a DOM', !!R && typeof R.summary === 'function');
check('clamp keeps finite values inside 0..1', R.clamp(0.4) === 0.4 && R.clamp(-0.2) === 0 && R.clamp(2) === 1);
check('clamp treats NaN/undefined as empty and accepts numeric strings', R.clamp(NaN) === 0 && R.clamp(undefined) === 0 && R.clamp('0.5') === 0.5);
check('0% and 13% stay neutral', R.percent(0) === 0 && R.percent(0.13) === 13 && R.tone(0) === 'neutral' && R.tone(0.13) === 'neutral');
check('75% starts the warning band', R.percent(0.75) === 75 && R.tone(0.749) === 'neutral' && R.tone(0.75) === 'warn' && R.tone(0.89) === 'warn');
check('90% starts the critical band', R.percent(0.9) === 90 && R.tone(0.899) === 'warn' && R.tone(0.9) === 'critical' && R.tone(1.4) === 'critical');
check('percent floors at 0 and caps at 100', R.percent(1.5) === 100 && R.percent(-1) === 0 && R.percent('nope') === 0);
check('compact rounds K counts', R.compact(0) === '0' && R.compact(999) === '999' && R.compact(1000) === '1K' && R.compact(116000) === '116K' && R.compact(873000) === '873K');
check('compact rounds M counts', R.compact(1000000) === '1M' && R.compact(1240000) === '1.2M' && R.compact(997000) === '1M');
check('exact keeps every digit grouped', R.exact(116000, 'en') === '116,000' && R.exact(-5) === '0');

check('normalize rejects missing info', R.normalize(null) === null && R.normalize(undefined) === null);
const empty = R.normalize({});
check('normalize fills missing values with zeros', empty.used === 0 && empty.window === 0 && empty.fill === 0 && empty.model === '' && empty.limit === 0 && empty.lanes.length === 0);
const stale = R.normalize({ used: 1500, window: 1000 });
check('stale fill over 100% clamps to 1', stale.fill === 1 && stale.used === 1500 && stale.window === 1000);
const junk = R.normalize({ used: -5, window: 'nope', fill: 'bad', lanes: 'no' });
check('stale NaN/negative values become zero', junk.used === 0 && junk.window === 0 && junk.fill === 0 && junk.lanes.length === 0);
const split = R.normalize({ used: 10, window: 100, fill: 0.1, lanes: [
 { model: 'A', used: 50, window: 200, fill: 0.25 },
 { model: 'B', used: 100, window: 400 },
 { model: 'C', used: 120, window: 300, fill: 0.9, compacting: true },
] });
check('split lanes lead with the fullest lane', split.model === 'C' && split.used === 120 && split.window === 300 && split.fill === 0.9 && split.compacting === true && split.lanes.length === 3);
check('a lane without fill is counted from used/window', split.lanes[1].fill === 0.25);

const summary = R.summary({ used: 116000, window: 873000, fill: 116000 / 873000, model: 'GPT-6' }, I18n.t);
check('summary reads Context · used of window · percent full', summary.headline === 'Context · 116K of 873K · 13% full', summary.headline);
check('summary splits label, amount and fill for the card layout', summary.label === 'Context' && summary.usedText === '116K' && summary.ofText === 'of 873K' && summary.fillText === '13% full', JSON.stringify([summary.label, summary.usedText, summary.ofText, summary.fillText]));
check('summary keeps exact numbers for title and aria', summary.tooltip === '116,000 of 873,000 tokens' && summary.aria === 'Context 13% full: 116,000 of 873,000 tokens, GPT-6', summary.aria);
check('summary at 13% has neutral tone and no state lines', summary.tone === 'neutral' && summary.percent === 13 && summary.states.length === 0 && summary.lanes.length === 0);
const warn = R.summary({ used: 75, window: 100, model: 'M' }, I18n.t);
check('summary marks 75% as warning', warn.tone === 'warn' && warn.percent === 75);
const hot = R.summary({ used: 90, window: 100, model: 'M' }, I18n.t);
check('summary marks 90% as critical', hot.tone === 'critical' && hot.percent === 90);
const busy = R.summary({ used: 50, window: 100, fill: 0.5, model: 'M', compacting: true, economyOn: true, limit: 200000 }, I18n.t);
check('summary shows compacting and economy lines', busy.states.includes('Compacting…') && busy.states.includes('Economy on — compacts near 200K'), JSON.stringify(busy.states));
const lanes = R.summary({ lanes: [{ model: 'One', used: 50000, window: 200000, fill: 0.25 }, { model: 'Two', used: 80000, window: 400000, fill: 0.2 }] }, I18n.t);
check('summary lists each lane of a split view', lanes.lanes.length === 2 && lanes.lanes[0] === 'One: 50K of 200K, 25% full' && lanes.lanes[1] === 'Two: 80K of 400K, 20% full', JSON.stringify(lanes.lanes));
const singleLane = R.summary({ used: 10, window: 100, model: 'One', lanes: [{ model: 'One', used: 10, window: 100, fill: 0.1 }] }, I18n.t);
check('a single lane is not drawn as split rows', singleLane.lanes.length === 0);
const noModel = R.summary({ used: 10, window: 100 }, I18n.t);
check('summary without a model stays readable', noModel.tooltip === '10 of 100 tokens' && !/undefined/.test(noModel.aria) && noModel.aria.includes('10% full'), noModel.aria);
check('summary of nothing is null', R.summary(null, I18n.t) === null);

// ---- chat.js contextInfo on the real Chat prototype
const chatCtx = { window: {}, console, AbortController, DOMException, setTimeout, clearTimeout };
chatCtx.window = chatCtx;
vm.createContext(chatCtx);
vm.runInContext(read('chat.js'), chatCtx);
const Chat = chatCtx.window.Chat;
const model = { id: 'openai:gpt', provider: 'openai', name: 'GPT-6', context: 1000000, output: 8000 };
const makeChat = conv => {
 const chat = Object.create(Chat.prototype);
 Object.assign(chat, {
  active: conv,
  workspaceMode: 'chat',
  settings: {
   resolve: id => id || model.id,
   configFor: (id, effort) => ({ ...model, id, effort: effort || 'low' }),
   windowOf: () => model.context,
   find: () => model,
  },
 });
 return chat;
};
const chat = makeChat({ id: 'c1', record: { id: 'c1', model: model.id, kind: 'chat' }, messages: [{ role: 'user' }], tokens: 116000, locked: false });
const info = chat.contextInfo();
check('contextInfo reads used, window, fill and model from existing chat data', info && info.used === 116000 && info.window === 1000000 && Math.abs(info.fill - 0.116) < 1e-9 && info.model === 'GPT-6' && info.economyOn === false && info.compacting === false && info.lanes.length === 0, JSON.stringify(info));
check('contextInfo is null for a draft without a record', makeChat({ messages: [], tokens: 0 }).contextInfo() === null);
check('contextInfo is null for an empty new chat', makeChat({ record: { id: 'c2', model: model.id, kind: 'chat' }, messages: [], tokens: 0 }).contextInfo() === null);
check('contextInfo still shows a chat with messages but zero tokens', (() => { const out = makeChat({ record: { id: 'c3', model: model.id, kind: 'chat' }, messages: [{ role: 'user' }], tokens: 0 }).contextInfo(); return !!out && out.used === 0 && out.fill === 0; })());
check('contextInfo is null for a locked chat', makeChat({ record: { id: 'c4', model: model.id, kind: 'chat' }, messages: [{ role: 'user' }], tokens: 100, locked: true }).contextInfo() === null);

const compacting = makeChat({ record: { id: 'c5', model: model.id, kind: 'chat' }, messages: [{ role: 'user' }], tokens: 50000, turn: { summarizing: true } });
check('contextInfo reports a summary in progress', compacting.contextInfo().compacting === true);
chatCtx.window.Economy = { limit: () => ({ limit: 200000, window: 1000000, on: true, room: 222222 }) };
const economy = makeChat({ record: { id: 'c6', model: model.id, kind: 'chat', economy: 200000 }, messages: [{ role: 'user' }], tokens: 100000 });
const econ = economy.contextInfo();
check('contextInfo carries the economy limit and fill', econ.economyOn === true && econ.limit === 200000 && econ.window === 1000000 && Math.abs(econ.fill - 100000 / 222222) < 1e-6, JSON.stringify(econ));
delete chatCtx.window.Economy;

const multi = makeChat({ id: 'c7', record: { id: 'c7', model: 'a:one', kind: 'chat', models: [{ id: 's1', model: 'a:one' }, { id: 's2', model: 'b:two' }] }, messages: [{ role: 'user' }], tokens: 80000 });
multi.slotsOf = () => [{ id: 's1', model: 'a:one' }, { id: 's2', model: 'b:two' }];
multi.slotConfig = (conv, slot) => ({ id: slot.model, name: slot.model === 'a:one' ? 'One' : 'Two' });
multi.slotContextInfo = (conv, slot) => slot.model === 'a:one'
 ? { used: 50000, limit: 180000, window: 200000, fill: 0.25, economyOn: false, compacting: false }
 : { used: 80000, limit: 360000, window: 400000, fill: 0.2, economyOn: true, compacting: true };
const splitInfo = multi.contextInfo();
check('multi-model contextInfo leads with the fullest lane and lists all lanes', splitInfo.model === 'One' && splitInfo.used === 50000 && splitInfo.window === 200000 && splitInfo.fill === 0.25 && splitInfo.lanes.length === 2 && splitInfo.compacting === true, JSON.stringify(splitInfo));
const emptyMulti = makeChat({ record: { id: 'c8', model: 'a:one', kind: 'chat', models: [{ id: 's1', model: 'a:one' }, { id: 's2', model: 'b:two' }] }, messages: [], tokens: 0 });
emptyMulti.slotsOf = multi.slotsOf;
emptyMulti.slotConfig = multi.slotConfig;
emptyMulti.slotContextInfo = () => ({ used: 0, limit: 0, window: 0, fill: 0, economyOn: false, compacting: false });
check('multi-model contextInfo is null on an empty new chat', emptyMulti.contextInfo() === null);

// ---- source wiring
const chatSrc = read('chat.js'), indexSrc = read('index.html'), scriptSrc = read('script.js'), stylesSrc = read('styles.css'), splitSrc = read('split-view.js'), ringSrc = read('context-ring.js');
check('chat.js exposes contextInfo from existing context data', /contextInfo\(conv = this\.active\)/.test(chatSrc) && /this\.slotContextInfo\(conv, slot\)/.test(chatSrc) && /fill: this\.fill/.test(chatSrc));
check('index.html mounts the ring beside the economy button', indexSrc.includes('<context-ring class="composer-context" hidden></context-ring>') && /<context-ring[^>]*>[\s\S]*?<\/context-ring>/.test(indexSrc));
check('index.html loads context-ring.js after icon-button.js and before script.js', indexSrc.indexOf('icon-button.js') < indexSrc.indexOf('context-ring.js') && indexSrc.indexOf('context-ring.js') < indexSrc.indexOf('script.js'));
check('script.js syncs the ring in syncAll', /contextRing\?\.sync\(chat\.contextInfo\(\)\)/.test(scriptSrc) && /if \(MAIN_WINDOW\) contextRing = document\.querySelector\('\.main \.composer-context'\)/.test(scriptSrc));
check('split panes sync their own ring', /this\.context\?\.sync\(chat\.contextInfo\(\)\)/.test(splitSrc));
check('styles.css sets the ring size quietly', /\.composer-context\s*\{/.test(stylesSrc) && /--context-ring-size:\s*18px/.test(stylesSrc));
check('quick and mini chats do not mount the ring', !read('quick-chat.js').includes('context-ring') && !read('mini-chat.js').includes('context-ring'));
check('ring markup is a tooltip linked by aria-describedby with ring progress', ringSrc.includes("setAttribute('role', 'tooltip')") && ringSrc.includes('aria-describedby') && ringSrc.includes('stroke-dashoffset') && ringSrc.includes("setProperty('--p'"));
check('ring has no native title tooltip', !ringSrc.includes("setAttribute('title'") && ringSrc.includes("removeAttribute('title')"));
check('the tooltip cache is keyed by language too', /const I = window\.I18n \|\| \{\}, lang = I\.lang \|\| 'en';/.test(ringSrc) && ringSrc.includes('JSON.stringify([lang, view.used'));
check('ring unfolds like the app menus with a spring and staggered lines', ringSrc.includes('function spring(') && ringSrc.includes('.animate(') && ringSrc.includes('tip-line') && ringSrc.includes('transformOrigin'));
check('ring opens on hover, focus and click and respects reduced motion', ringSrc.includes("addEventListener('pointerenter'") && ringSrc.includes("addEventListener('focus'") && ringSrc.includes('activate()') && ringSrc.includes('prefers-reduced-motion'));

console.log(`\n${count} checks passed`);
