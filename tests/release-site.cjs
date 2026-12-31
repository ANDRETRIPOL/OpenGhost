'use strict';
// Run the actual website release selector, including its network fallback, without a browser or external requests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'site/site.js'), 'utf8');
// The release code of the page, in its two places: the repository and fallback version, and the selector.
const between = (from, to) => {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `Find ${from}`);
  return html.slice(a, b);
};
const code = [between('const REPO =', '\n', 0) + '\n' + between('const FALLBACK =', '\n'), between('const assetsFor =', '\nconst ua = navigator.userAgent')].join('\n');
assert.ok(code.includes('function pickRelease('), 'Exercise the actual release selector');
const pkg = require('../package.json');
const lock = require('../package-lock.json');
let checks = 0;
function check(name, fn) { fn(); checks++; console.log(`PASS ${name}`); }
let requests = [], replies = [];
const box = vm.createContext({
  paintRelease: () => {},
  fetch: async (url, init) => {
    requests.push({ url, init });
    const response = replies.shift();
    if (response instanceof Error) throw response;
    return response || { ok: false };
  },
});
vm.runInContext(`${code}\nglobalThis.api = { readRelease, pickRelease, loadRelease, fallback: FALLBACK, repo: REPO, current: () => release };`, box);
const api = box.api;
const base = 'https://github.com/ANDRETRIPOL/OpenGhost/releases';
const release = (version, extra = {}) => ({
  tag_name: `v${version}`, draft: false, prerelease: true,
  html_url: `${base}/tag/v${version}`,
  assets: [`OpenGhost-${version}-Setup.exe`, `OpenGhost-${version}-mac.dmg`, `OpenGhost-${version}-linux.tar.gz`].map(name => ({ name, state: 'uploaded', size: 123, browser_download_url: `${base}/download/v${version}/${name}` })),
  body: '- **Living wallpaper.** A slow cloth of colour under the sidebar.\n- **Notes on a photo.** Circle a place and write what to do.',
  ...extra,
});
const old = release('1.6.1'), beta = release('2.0.0');
check('Package, lock and site fallback agree', () => assert.deepEqual([pkg.version, lock.version, lock.packages[''].version, api.fallback], ['2.0.0', '2.0.0', '2.0.0', '2.0.0']));
check('Draft is never selected', () => assert.equal(api.pickRelease([release('9.0.0', { draft: true }), beta]).version, '2.0.0'));
check('A beta is selected after a stable release', () => assert.equal(api.pickRelease([old, beta]).version, '2.0.0'));
check('Version order is numeric, not lexical', () => assert.equal(api.pickRelease([release('2.0.0'), release('2.0.1')]).version, '2.0.1'));
check('Major and minor version order is numeric', () => assert.equal(api.pickRelease([release('1.99.0'), release('2.0.0'), release('1.100.0')]).version, '2.0.0'));
check('An object from release.json is accepted', () => assert.equal(api.pickRelease(beta).version, '2.0.0'));
check('Malformed versions are ignored', () => assert.equal(api.pickRelease([release('1.6.9junk'), release('1.5'), release('nightly'), beta]).version, '2.0.0'));
check('Null and empty data are safe', () => assert.equal([null, {}, [], { message: 'rate limit' }, [null, {}]].every(value => api.pickRelease(value) === null), true));
check('A release with missing platform files is skipped', () => assert.equal(api.pickRelease([release('2.0.1', { assets: beta.assets.slice(0, 2) }), beta]).version, '2.0.0'));
check('A file still uploading is not offered', () => assert.equal(api.pickRelease([release('2.0.1', { assets: release('2.0.1').assets.map((a, i) => i ? a : { ...a, state: 'starter' }) }), beta]).version, '2.0.0'));
for (const [kind, suffix] of [['win', 'Setup.exe'], ['mac', 'mac.dmg'], ['linux', 'linux.tar.gz']]) {
  check(`${kind} uses its exact release asset`, () => assert.equal(api.readRelease(beta).assets[kind].url, `${base}/download/v2.0.0/OpenGhost-2.0.0-${suffix}`));
}
check('The three languages say the same things', () => {
  const words = vm.createContext({ window: {} });
  vm.runInContext(fs.readFileSync(path.join(root, 'site/words.js'), 'utf8'), words);
  const { en, ru, uk } = JSON.parse(JSON.stringify(words.window.SITE_WORDS));
  const keys = value => Object.entries(value).flatMap(([key, inner]) => typeof inner === 'object' && !Array.isArray(inner) ? keys(inner).map(one => `${key}.${one}`) : [Array.isArray(inner) ? `${key} ${inner.length}` : key]).sort();
  assert.deepEqual([keys(ru), keys(uk)], [keys(en), keys(en)]);
  for (const language of [en, ru, uk]) assert.ok(language.hero.length === 3 && language.hero.every(line => line.split('{m}').length === 2));
  const page = fs.readFileSync(path.join(root, 'site/index.html'), 'utf8');
  for (const [, key] of page.matchAll(/data-t(?:-title)?="([^"]+)"/g)) assert.ok(key in en, key);
});
check('Every question of the strip and of the tour has one answer, in three languages', () => {
  const box = vm.createContext({ window: {} });
  for (const file of ['site/answers.js', 'site/demo/demo-scenarios.js']) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), box);
  const { SITE_ANSWERS: answers, DemoScenarios: demo } = box.window;
  assert.equal(answers.names.length, 12);
  for (const lang of ['en', 'ru', 'uk']) {
    const { ask, mini, serve, thanks } = demo.TOUR[lang];
    for (const text of [ask, mini, serve, thanks, ...answers.names.map(name => answers.ask(name, lang))]) assert.equal(demo.SCENARIOS.filter(one => one.match.test(text)).length, 1, `${lang}: ${text}`);
    for (const name of answers.names) assert.ok(answers.line(name, lang).endsWith('}') && !answers.make(name, lang).includes('undefined'), `${lang}/${name}`);
    for (const stage of ['', 'chat', 'ghost']) {
      const { index, chats } = demo.seed(lang, Date.now(), stage);
      assert.ok(!JSON.stringify([index, chats]).includes('undefined'));
      for (const url of JSON.stringify([index, chats]).match(/demo-photos\/[\w.-]+/g)) assert.ok(fs.existsSync(path.join(root, url.replace('demo-photos', 'site/demo/photos'))), url);
    }
  }
});
check('README has the three versioned downloads, what is new and what is counted', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  for (const asset of beta.assets) assert.ok(readme.includes(asset.browser_download_url));
  assert.match(readme, /Speak instead of typing[\s\S]*What OpenGhost counts[\s\S]*## License/);
});
check('Nobody is told of a beta or of the MIT License any more', () => {
  const words = fs.readFileSync(path.join(root, 'site/words.js'), 'utf8'), page = fs.readFileSync(path.join(root, 'site/index.html'), 'utf8'), readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  for (const text of [words, page]) assert.doesNotMatch(text, /\bbeta\b|бета|\bMIT\b|open[- ]source|открытым кодом/i);
  assert.doesNotMatch(readme, /in beta|v[\d.]+ beta|open[- ]source/i);
  const license = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
  assert.match(license, /^# OpenGhost License[\s\S]*PolyForm Noncommercial License 1\.0\.0[\s\S]*MIT License, for the parts named in Part 4/);
  assert.equal(pkg.license, 'SEE LICENSE IN LICENSE');
});
check('The release the site is told of can be a preview', () => {
  const worker = fs.readFileSync(path.join(root, 'site/worker.mjs'), 'utf8');
  assert.ok(worker.includes('/releases?per_page=20'));
  assert.ok(!worker.includes('/releases/latest'));
  assert.ok(worker.includes('!release.draft'));
});
check('The old address leads to the new one', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/pages.yml'), 'utf8');
  assert.ok(workflow.includes('url=https://openghost.tech/') && workflow.includes('node site/build.cjs'));
});
async function main() {
  const API = 'https://api.github.com/repositories/1387462962/releases?per_page=20';
  requests = []; replies = [{ ok: true, json: async () => [old, beta] }];
  await api.loadRelease();
  check('release.json is read first, with no-store', () => {
    assert.equal(requests[0].url, 'release.json');
    assert.equal(requests[0].init.cache, 'no-store');
    assert.equal(requests.length, 1);
  });
  check('The newest beta is painted', () => assert.equal(api.current().version, '2.0.0'));
  requests = []; replies = [new Error('offline'), { ok: true, json: async () => beta }];
  await api.loadRelease();
  check('A missing release.json falls back to the releases list of the API', () => assert.equal(requests[1].url, API));
  check('The API fallback keeps the beta version', () => assert.equal(api.current().version, '2.0.0'));
  requests = []; replies = [{ ok: false }, { ok: false }];
  await api.loadRelease();
  check('Both failures leave the current version intact', () => assert.equal(api.current().version, '2.0.0'));
  requests = []; replies = [{ ok: true, json: async () => ({}) }, { ok: true, json: async () => [old, beta] }];
  await api.loadRelease();
  check('An empty release.json also asks the API', () => assert.equal(requests[1].url, API));
  requests = []; replies = [{ ok: true, json: async () => ({ message: 'limited' }) }, { ok: true, json: async () => beta }];
  await api.loadRelease();
  check('Unexpected data in release.json safely asks the API', () => assert.equal(requests[1].url, API));
  console.log(`${checks}/${checks} release-site checks passed`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
