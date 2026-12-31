'use strict';
// Puts the website together: site/index.html with the real app from this repository inside it as the demo.
//   node site/build.cjs [folder, _site by default]
// OPENGHOST_APP: a folder with another state of the app (a branch not put out yet) to show in place of this one's.
// Cloudflare serves the result (site/wrangler.jsonc). Everything the page and the app ask for is checked to be there.
const fs = require('node:fs'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..'), out = path.resolve(root, process.argv[2] || '_site'), app = path.join(out, 'app');
const source = process.env.OPENGHOST_APP ? path.resolve(process.env.OPENGHOST_APP) : root;
const REPO = 'ANDRETRIPOL/OpenGhost';
if (out === root || !out.startsWith(root + path.sep)) throw Error('The site is built into a folder of this repository');

const copy = (from, to, at = root) => fs.cpSync(path.join(at, from), path.join(out, to), { recursive: true });
const fromApp = (from, to) => copy(from, to, source);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(app, 'desktop'), { recursive: true });
for (const name of ['index.html', 'site.css', 'site.js', 'words.js', 'pen.js', 'strip.js', 'og.jpg']) copy(`site/${name}`, name);
// The site's icon at the addresses it is looked for: OpenRouter and others show it as the app's logo.
fromApp('desktop/icon.ico', 'favicon.ico');
fromApp('desktop/icon.png', 'apple-touch-icon.png');
// The app itself, as it is in this commit: all stylesheets, scripts, icons, sounds, fonts, provider marks.
for (const name of fs.readdirSync(source)) if (name === 'index.html' || /\.(css|js)$/.test(name)) fromApp(name, `app/${name}`);
for (const name of ['icon.png', 'cursor.png']) fromApp(`desktop/${name}`, `app/desktop/${name}`);
for (const name of ['sounds', 'brands', 'fonts']) if (fs.existsSync(path.join(source, name))) fromApp(name, `app/${name}`);
// The demo layer: loaded before every other script of the app, it seeds realistic workspace data and answers in advance.
for (const name of ['demo.js', 'demo-scenarios.js', 'demo.css']) copy(`site/demo/${name}`, `app/${name}`);
copy('site/answers.js', 'app/answers.js');
copy('site/demo/photos', 'app/demo-photos');
copy('site/demo/media', 'app/demo-media');

const page = path.join(app, 'index.html');
let html = fs.readFileSync(page, 'utf8');
const put = (find, text) => { if (!html.includes(find)) throw Error(`app/index.html has no ${find}`); html = html.replace(find, () => text); };
put('<link rel="stylesheet" href="multi-chat.css">', '<link rel="stylesheet" href="multi-chat.css">\n  <link rel="stylesheet" href="demo.css">');
put('<script src="desktop.js"></script>', '<script src="answers.js"></script>\n  <script src="demo-scenarios.js"></script>\n  <script src="demo.js"></script>\n  <script src="desktop.js"></script>');
// The demo's own song is read by the app to draw its wave.
put('connect-src https://api.deepseek.com', "connect-src 'self' https://api.deepseek.com");
// Inside the page the message field must not take the focus by itself: it would scroll the website to the demo.
html = html.replaceAll(' autofocus>', '>');
// The app is some two hundred small files; sent for one by one they took it five seconds to come up even from a disk.
// Here they go as a few: the styles, the scripts of the head and those of the body, each in its own order. The body's are
// cut in pieces: the app shares its thread with the page around it, which gets to breathe between two of them.
const joined = [];
function join(rx, name, between, tag, most = Infinity) {
 const files = [...html.matchAll(rx)].map(([, file]) => file), pieces = [];
 if (!files.length) throw Error(`Nothing to join into ${name}`);
 let size = Infinity;
 for (const file of files) {
  const text = `${between(file)}\n${fs.readFileSync(path.join(app, file), 'utf8')}\n`;
  if (size + text.length > most) { pieces.push(''); size = 0; }
  if (!pieces.length) pieces.push('');
  pieces[pieces.length - 1] += text;
  size += text.length;
  joined.push(file);
 }
 const names = pieces.map((text, k) => { const file = pieces.length > 1 ? name.replace('.', `-${k + 1}.`) : name; fs.writeFileSync(path.join(app, file), text); return file; });
 let first = true;
 html = html.replace(rx, () => { const put = first ? names.map(tag).join('') : ''; first = false; return put; });
 return names;
}
const cut = html.indexOf('</head>');
const [head, body] = [html.slice(0, cut), html.slice(cut)];
html = head;
join(/<link rel="stylesheet" href="([^":]+\.css)">\n?/g, 'all.css', file => `/* ${file} */`, file => `<link rel="stylesheet" href="${file}">\n`);
join(/<script src="([^":]+\.js)"><\/script>\n?/g, 'head.js', file => `;// ${file}`, file => `<script src="${file}"></script>\n`);
const done = html;
html = body;
const bodies = join(/<script src="([^":]+\.js)"><\/script>\n?/g, 'body.js', file => `;// ${file}`, file => `<script src="${file}"></script>\n`, 420000);
html = done + html;
fs.writeFileSync(page, html);
// The page around it fetches them ahead (site.js).
{
 const index = path.join(out, 'index.html'), text = fs.readFileSync(index, 'utf8'), ahead = ['all.css', 'head.js', ...bodies].map(file => `app/${file}`).join(' ');
 if (!text.includes(' data-ahead=""')) throw Error('site/index.html does not say where the app is fetched ahead');
 fs.writeFileSync(index, text.replace(' data-ahead=""', ` data-ahead="${ahead}"`));
}

// The strip of answers: the app's styles, and of its scripts those that draw.
{
 const scripts = joined.filter(name => /^(theme|chat-texture|look|i18n.*|highlight|glyphs|file-kinds|markdown.*|math.*|blocks.*|diagram.*|stream-.*|liquid-glass|link-chip|smooth.*|answers)\.js$/.test(name) && name !== 'diagram-stage.js');
 fs.writeFileSync(path.join(app, 'strip.js'), scripts.map(file => `;// ${file}\n${fs.readFileSync(path.join(app, file), 'utf8')}\n`).join(''));
 const strip = fs.readFileSync(path.join(root, 'site/strip.html'), 'utf8');
 fs.writeFileSync(path.join(out, 'strip.html'), strip.replace('<!-- styles -->', '<link rel="stylesheet" href="app/all.css">').replace('<!-- scripts -->', '<script src="app/strip.js"></script>'));
}

// The hand at the end of the demo knows every letter it is to write.
{
 const window = {};
 for (const name of ['words.js', 'pen.js']) new Function('window', fs.readFileSync(path.join(root, 'site', name), 'utf8'))(window);
 const unknown = [...new Set(Object.values(window.SITE_WORDS).flatMap(words => [...words.end.join('')]))].filter(letter => !window.SITE_PEN.knows(letter));
 if (unknown.length) throw Error(`site/pen.js cannot write ${unknown.join(' ')}`);
}

const missing = [];
const need = file => { if (!fs.existsSync(path.join(out, file.split(/[?#]/)[0]))) missing.push(file); };
for (const name of fs.readdirSync(app)) if (name.endsWith('.js')) execFileSync(process.execPath, ['--check', path.join(app, name)], { stdio: 'inherit' });
for (const [, name] of html.matchAll(/(?:src|href)="([^":$]+\.(?:js|css))"/g)) need(`app/${name}`);
for (const name of joined) need(`app/${name}`);
for (const name of bodies) need(`app/${name}`);
for (const [, name] of fs.readFileSync(path.join(out, 'index.html'), 'utf8').matchAll(/(?:src|href)="((?:app|media)\/[^"$]+)"/g)) need(name);
if (missing.length) throw Error(`Missing: ${missing.join(', ')}`);

// The newest release as it stands now. The website asks for it live (sit./worker.mjs); this one is for when GitHub is out of reach.
(async () => {
 let release = {};
 try {
  const { newest } = await import('./worker.mjs');
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'OpenGhost-site', ...(process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) };
  const res = await fetch('https://api.github.com/repositories/1387462962/releases?per_page=20', { headers, signal: AbortSignal.timeout(15000) });
  if (res.ok) release = newest(await res.json()) || {};
 } catch (error) { console.warn(`No release data: ${error.message}`); }
 fs.writeFileSync(path.join(out, 'release.json'), JSON.stringify(release));
 // As many stars as the page itself was written with, until the website asks (worker.mjs).
 fs.writeFileSync(path.join(out, 'stars.json'), JSON.stringify({ stars: Number(/const STARS = (\d+)/.exec(fs.readFileSync(path.join(root, 'site/site.js'), 'utf8'))[1]) }));
 console.log(`${path.relative(root, out)}: ${fs.readdirSync(out, { recursive: true }).length} files, release ${release.tag_name || 'unknown'}`);
})();
