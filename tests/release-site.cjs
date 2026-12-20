'use strict';
// Run the actual website release selector, including its network fallback, without a browser or external requests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'site/index.html'), 'utf8');
// The release code of the page, in its three places: the repository and fallback version, the notes, and the selector.
const between = (from, to) => {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `Find ${from}`);
  return html.slice(a, b);
};
const code = [between('const REPO =', '\n', 0) + '\n' + between('const FALLBACK =', '\n'), between('const NOTES = {', '\nconst DECKS'), between('const assetsFor =', 'const ua = navigator.userAgent')].join('\n');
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
vm.runInContext(`${code}\nglobalThis.api = { readRelease, pickRelease, loadRelease, notes: NOTES, fallback: FALLBACK, repo: REPO, current: () => release };`, box);
const api = box.api;
const base = 'https://github.com/ANDRETRIPOL/OpenGhost/releases';
const release = (version, extra = {}) => ({
  tag_name: `v${version}`, draft: false, prerelease: true,
  html_url: `${base}/tag/v${version}`,
  assets: [`OpenGhost-${version}-Setup.exe`, `OpenGhost-${version}-mac.dmg`, `OpenGhost-${version}-linux.tar.gz`].map(name => ({ name, state: 'uploaded', size: 123, browser_download_url: `${base}/download/v${version}/${name}` })),
  body: '- **Extensions hub.** Connectors, plugins & MCP.\n- **Image, video and audio generation in Chat.** Six new providers.',
  ...extra,
});
const old = release('1.6.1'), beta = release('1.6.2');
check('Package, lock and site fallback agree', () => assert.deepEqual([pkg.version, lock.version, lock.packages[''].version, api.fallback], ['1.6.2', '1.6.2', '1.6.2', '1.6.2']));
check('Draft is never selected', () => assert.equal(api.pickRelease([release('9.0.0', { draft: true }), beta]).version, '1.6.2'));
check('A beta is selected after a stable release', () => assert.equal(api.pickRelease([old, beta]).version, '1.6.2'));
check('Version order is numeric, not lexical', () => assert.equal(api.pickRelease([release('1.6.3'), release('1.6.4')]).version, '1.6.4'));
check('Major and minor version order is numeric', () => assert.equal(api.pickRelease([release('1.99.0'), release('2.0.0'), release('1.100.0')]).version, '2.0.0'));
check('An object from release.json is accepted', () => assert.equal(api.pickRelease(beta).version, '1.6.2'));
check('Malformed versions are ignored', () => assert.equal(api.pickRelease([release('1.6.3junk'), release('1.5'), release('nightly'), beta]).version, '1.6.2'));
check('Null and empty data are safe', () => assert.equal([null, {}, [], { message: 'rate limit' }, [null, {}]].every(value => api.pickRelease(value) === null), true));
check('A release with missing platform files is skipped', () => assert.equal(api.pickRelease([release('1.6.3', { assets: beta.assets.slice(0, 2) }), beta]).version, '1.6.2'));
check('A file still uploading is not offered', () => assert.equal(api.pickRelease([release('1.6.3', { assets: release('1.6.3').assets.map((a, i) => i ? a : { ...a, state: 'starter' }) }), beta]).version, '1.6.2'));
for (const [kind, suffix] of [['win', 'Setup.exe'], ['mac', 'mac.dmg'], ['linux', 'linux.tar.gz']]) {
  check(`${kind} uses its exact release asset`, () => assert.equal(api.readRelease(beta).assets[kind].url, `${base}/download/v1.6.2/OpenGhost-1.6.2-${suffix}`));
}
check('English notes name extensions and media generation', () => assert.match(api.notes.en.join(' '), /Extensions hub[\s\S]*Generate images, video and audio/));
check('Russian notes name extensions and media generation', () => assert.match(api.notes.ru.join(' '), /Расширения[\s\S]*Генерация фото, видео и звука/));
check('Ukrainian notes name extensions and media generation', () => assert.match(api.notes.uk.join(' '), /Розширення[\s\S]*Генерація фото, відео та звуку/));
check('All three website languages have five current highlights', () => assert.deepEqual(Object.values(api.notes).map(notes => notes.length), [5, 5, 5]));
check('Release notes are read from the release body', () => assert.match(api.readRelease(beta).notes.join(' '), /Extensions hub[\s\S]*Image, video and audio/));
check('README has the three versioned downloads and the extensions hub', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  for (const asset of beta.assets) assert.ok(readme.includes(asset.browser_download_url));
  assert.match(readme, /Extensions hub/);
});
check('Pages includes prereleases instead of using the stable-only endpoint', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/pages.yml'), 'utf8');
  assert.ok(workflow.includes('/releases?per_page=20'));
  assert.ok(!workflow.includes('/releases/latest'));
  assert.ok(workflow.includes('select(.draft == false'));
  assert.ok(workflow.includes('map(tonumber)'));
});
async function main() {
  const API = `https://api.github.com/repos/${api.repo}/releases?per_page=20`;
  requests = []; replies = [{ ok: true, json: async () => [old, beta] }];
  await api.loadRelease();
  check('release.json is read first, with no-store', () => {
    assert.equal(requests[0].url, 'release.json');
    assert.equal(requests[0].init.cache, 'no-store');
    assert.equal(requests.length, 1);
  });
  check('The newest beta is painted', () => assert.equal(api.current().version, '1.6.2'));
  requests = []; replies = [new Error('offline'), { ok: true, json: async () => beta }];
  await api.loadRelease();
  check('A missing release.json falls back to the releases list of the API', () => assert.equal(requests[1].url, API));
  check('The API fallback keeps the beta version', () => assert.equal(api.current().version, '1.6.2'));
  requests = []; replies = [{ ok: false }, { ok: false }];
  await api.loadRelease();
  check('Both failures leave the current version intact', () => assert.equal(api.current().version, '1.6.2'));
  requests = []; replies = [{ ok: true, json: async () => ({}) }, { ok: true, json: async () => [old, beta] }];
  await api.loadRelease();
  check('An empty release.json also asks the API', () => assert.equal(requests[1].url, API));
  requests = []; replies = [{ ok: true, json: async () => ({ message: 'limited' }) }, { ok: true, json: async () => beta }];
  await api.loadRelease();
  check('Unexpected data in release.json safely asks the API', () => assert.equal(requests[1].url, API));
  console.log(`${checks}/${checks} release-site checks passed`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
