'use strict';
// Puts the website together: site/index.html with the real app from this repository inside it as the demo.
//   node site/build.cjs [folder, _site by default]
// Cloudflare serves the result (site/wrangler.jsonc). Everything the page and the app ask for is checked to be there.
const fs = require('node:fs'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..'), out = path.resolve(root, process.argv[2] || '_site'), app = path.join(out, 'app');
const REPO = 'ANDRETRIPOL/OpenGhost';
if (out === root || !out.startsWith(root + path.sep)) throw Error('The site is built into a folder of this repository');

const copy = (from, to) => fs.cpSync(path.join(root, from), path.join(out, to), { recursive: true });
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(app, 'desktop'), { recursive: true });
copy('site/index.html', 'index.html');
// The site's icon at the addresses it is looked for: OpenRouter and others show it as the app's logo.
copy('desktop/icon.ico', 'favicon.ico');
copy('desktop/icon.png', 'apple-touch-icon.png');
// The app itself, as it is in this commit: all stylesheets, scripts, icons, sounds, fonts, provider marks.
for (const name of fs.readdirSync(root)) if (name === 'index.html' || /\.(css|js)$/.test(name)) copy(name, `app/${name}`);
for (const name of ['icon.png', 'cursor.png']) copy(`desktop/${name}`, `app/desktop/${name}`);
for (const name of ['sounds', 'brands', 'fonts']) if (fs.existsSync(path.join(root, name))) copy(name, `app/${name}`);
// The demo layer: loaded before every other script of the app, it seeds realistic workspace data and answers in advance.
for (const name of ['demo.js', 'demo-scenarios.js', 'demo.css', 'preview.html', 'preview-boot.js', 'preview.js']) copy(`site/demo/${name}`, `app/${name}`);
copy('site/demo/photos', 'app/demo-photos');
copy('site/demo/previews', 'app/previews');

const page = path.join(app, 'index.html');
let html = fs.readFileSync(page, 'utf8');
const put = (find, text) => { if (!html.includes(find)) throw Error(`app/index.html has no ${find}`); html = html.replace(find, () => text); };
put('<link rel="stylesheet" href="multi-chat.css">', '<link rel="stylesheet" href="multi-chat.css">\n  <link rel="stylesheet" href="demo.css">');
put('<script src="desktop.js"></script>', '<script src="demo-scenarios.js"></script>\n  <script src="demo.js"></script>\n  <script src="desktop.js"></script>');
// Inside the page the message field must not take the focus by itself: it would scroll the website to the demo.
html = html.replaceAll(' autofocus>', '>');
fs.writeFileSync(page, html);

const missing = [];
const need = file => { if (!fs.existsSync(path.join(out, file.split(/[?#]/)[0]))) missing.push(file); };
for (const name of fs.readdirSync(app)) if (name.endsWith('.js')) execFileSync(process.execPath, ['--check', path.join(app, name)], { stdio: 'inherit' });
for (const [, name] of html.matchAll(/(?:src|href)="([^":$]+\.(?:js|css))"/g)) need(`app/${name}`);
for (const [, name] of fs.readFileSync(path.join(out, 'index.html'), 'utf8').matchAll(/(?:src|href)="((?:app|media)\/[^"$]+)"/g)) need(name);
if (missing.length) throw Error(`Missing: ${missing.join(', ')}`);

// The newest release as it stands now. The website asks for it live (sit./worker.mjs); this one is for when GitHub is out of reach.
(async () => {
 let release = {};
 try {
  const { newest } = await import('./worker.mjs');
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'OpenGhost-site', ...(process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) };
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=20`, { headers, signal: AbortSignal.timeout(15000) });
  if (res.ok) release = newest(await res.json()) || {};
 } catch (error) { console.warn(`No release data: ${error.message}`); }
 fs.writeFileSync(path.join(out, 'release.json'), JSON.stringify(release));
 console.log(`${path.relative(root, out)}: ${fs.readdirSync(out, { recursive: true }).length} files, release ${release.tag_name || 'unknown'}`);
})();
