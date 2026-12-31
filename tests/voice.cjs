'use strict';
// The voice input without a window: the speech engine starts with its helpers, opens every language the app speaks and
// hears no words in silence and noise (where the packs are here, npm run voice), the sums of the packs are held, every
// word of it is said in all seven languages, and the packs and the microphone's permission go into the app.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..'), read = name => fs.readFileSync(path.join(root, name), 'utf8');
const results = [], check = (name, actual, expected = true) => results.push({ name, pass: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
const { Engine, LANGS, PACKS } = require('../desktop/voice-engine');

(async () => {
 check('The seven languages of the app are heard, and what else the packs hold', ['en', 'ru', 'uk', 'fr', 'it', 'pt', 'zh', 'de', 'es'].every(lang => LANGS.includes(lang)) && new Set(LANGS).size === LANGS.length);
 const bring = read('scripts/voice-packs.cjs'), pack = JSON.parse(read('package.json')).build;
 check('Every pack the engine reads is brought, held to its sum', PACKS.every(({ file }) => new RegExp(`'${file.replace(/\./g, '\\.')}': '[0-9a-f]{64}'`).test(bring)));
 check('The packs stand beside the archive of the built app, and not in it', [pack.extraResources, pack.files.includes('!voice/**')], [[{ from: 'voice', to: 'voice' }], true]);
 check('A Mac says why it asks for the microphone', typeof pack.mac.extendInfo.NSMicrophoneUsageDescription, 'string');
 const keys = [...read('i18n.js').matchAll(/'((?:settings\.)?voice(?:\.[a-z.]+)?)':/g)].map(found => found[1]);
 check('There are words for it', keys.length >= 16);
 for (const lang of ['ru', 'uk', 'fr', 'it', 'pt', 'zh']) check(`All of them in ${lang}`, keys.filter(key => !read(`i18n-${lang}.js`).includes(`'${key}':`)), []);

 if (!PACKS.every(({ file }) => fs.existsSync(path.join(root, 'voice', file)))) console.log('The packs are not here: the engine itself was not tried (npm run voice).');
 else {
  const told = [], engine = new Engine({ dir: path.join(root, 'voice'), wasm: path.join(root, 'desktop/tinyasr.wasm'), threads: 2, tell: (kind, data) => told.push({ kind, ...data }) });
  await engine.start();
  check('It starts with its helpers', engine.helpers.length, 1);
  const second = 16000, noise = Float32Array.from({ length: second }, () => (Math.random() - 0.5) * 0.004);
  for (const [k, lang] of LANGS.entries()) {
   told.length = 0;
   engine.begin({ id: k + 1, lang, auto: k === 0, likely: [lang] });
   engine.push(k + 1, new Float32Array(second));
   engine.push(k + 1, noise);
   engine.push(999, noise);
   engine.end(k + 1);
   const words = told.flatMap(one => [...one.settled || [], ...one.open || []]), end = told.at(-1);
   check(`${lang} opens, hears no words where there are none, and ends`, [words.length, end.kind, end.id, end.lang], [0, 'end', k + 1, lang]);
  }
  engine.begin({ id: 50, lang: 'en' });
  engine.push(50, noise);
  engine.cancel();
  told.length = 0;
  engine.push(50, noise);
  engine.end(50);
  check('A take thrown away says nothing more', told, []);
  let refused = '';
  try { engine.begin({ id: 51, lang: 'xx' }); } catch (error) { refused = error.message; }
  check('A language there is no pack for is refused in words', /xx/.test(refused));
 }
 const failed = results.filter(one => !one.pass);
 for (const one of failed) console.log('FAIL', one.name, JSON.stringify(one.actual), 'expected', JSON.stringify(one.expected));
 console.log(`voice: ${results.length - failed.length} of ${results.length} checks passed`);
 process.exit(failed.length ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
