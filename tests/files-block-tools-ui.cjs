'use strict';
// Real Diagram files block + FileViewer + PlaceMenu in an isolated Electron renderer. No app profile or external
// program is used: openghost calls and files are fixtures.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..'), out = fs.mkdtempSync(path.join(os.tmpdir(), 'og-files-block-'));
app.setPath('userData', path.join(out, 'profile'));
app.setPath('sessionData', path.join(out, 'session'));
app.on('window-all-closed', () => {});
process.stdout?.on('error', () => {});
process.stderr?.on('error', () => {});
const report = { output: out, checks: [], errors: [] };
let ended = false;
function finish(error) {
 if (ended) return;
 ended = true;
 if (error) report.error = String(error.stack || error);
 fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
 console.log(JSON.stringify({ output: out, checks: report.checks.length, error: report.error || null }));
 app.exit(error ? 1 : 0);
}
process.on('uncaughtException', finish);
process.on('unhandledRejection', finish);
setTimeout(() => finish(Error('Files block UI timeout')), 120000);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (name, pass) => { assert.ok(pass, name); report.checks.push(name); };

const scripts = ['i18n-ru.js', 'i18n.js', 'glyphs.js', 'file-kinds.js', 'tex.js', 'highlight.js', 'markdown.js', 'row-menu.js', 'place-menu.js', 'file-viewer.js', 'diagram.js'];
const fixture = path.join(out, 'fixture.html');
fs.writeFileSync(fixture, `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(path.join(root, 'styles.css')).href}"><link rel="stylesheet" href="${pathToFileURL(path.join(root, 'file-viewer.css')).href}"><style>
body{margin:0;background:var(--chat-bg);color:var(--fg-primary)}#host{width:min(680px,calc(100% - 48px));margin:32px auto;font-size:15px}
</style><script>localStorage.setItem('openghost.lang','ru');</script></head><body><div id="host" class="markdown"></div>${scripts.map(file => `<script src="${pathToFileURL(path.join(root, file)).href}"></script>`).join('')}</body></html>`);

app.whenReady().then(async () => {
 const win = new BrowserWindow({ show: false, width: 1000, height: 820, webPreferences: { offscreen: true, backgroundThrottling: false } });
 win.webContents.on('console-message', event => { if (event.level === 'error') report.errors.push(event.message); });
 const js = code => { report.lastScript = code.slice(0, 400); return win.webContents.executeJavaScript(code); };
 const wait = async condition => { for (let n = 0; n < 240; n++) { if (await js(condition)) return; await pause(25); } throw Error('Not ready: ' + condition); };
 const settle = async () => { await pause(80); await js(`Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))).then(()=>null)`); await pause(40); };
 await win.loadFile(fixture);
 await js(`
  window.calls=[];
  window.openghost={
   openPath: target => { calls.push(['open', target]); return Promise.resolve('opened'); },
   fileBytes: target => {
    calls.push(['bytes', target]);
    if (!/\\.md$|\\.txt$/.test(target)) return Promise.resolve({error:'missing'});
    const text = target.endsWith('.md') ? '# Заметка\\n\\nПервый файл списка.\\n\\n| Механизм | Столбец 2 | Столбец 3 | Столбец 4 | Столбец 5 | Столбец 6 |\\n| --- | --- | --- | --- | --- | --- |\\n| OpenCode | значение один | значение два | значение три | значение четыре | значение пять |' : 'Второй файл списка.';
    const bytes = new TextEncoder().encode(text);
    return Promise.resolve({bytes, size:bytes.length});
   },
   copyPath: target => { calls.push(['copy', target]); return Promise.resolve(true); },
   revealPath: (target, base) => { calls.push(['reveal', target, base]); return Promise.resolve('shown'); },
   saveFile: (source, name, bytes) => { calls.push(['save', source, name, bytes]); return Promise.resolve(true); },
   copyContents: target => { calls.push(['contents', target]); return Promise.resolve(true); },
   terminalAt: target => { calls.push(['terminal', target]); return Promise.resolve('opened'); },
  };
  window.source='files\\n  title Downloads\\n  path C:\\\\Users\\\\test\\\\Downloads\\n  report.md | 7.1 KB | 2026-09-27 14:05\\n  notes.txt | 1 KB | 2026-09-27 14:05\\n  photos/ | 2 items | 2026-09-27 14:05';
  window.view=Diagram.view(document.querySelector('#host'), ()=>{}, {instant:true});
  view.update(window.source); void 0`);
 await wait(`window.view.result?.kind==='files'&&!!document.querySelector('.dg-tools')`);
 await settle();

 check('Files block toolbar keeps only reveal and copy', await js(`[...document.querySelectorAll('.dg-tool')].map(b=>b.dataset.action).join(',')==='reveal,copy'`));
 check('Files toolbar fits two buttons and uses localized labels', await js(`document.querySelector('.dg-tools').style.width==='68px'&&[...document.querySelectorAll('.dg-tool')].map(b=>b.getAttribute('aria-label')).join('|')==='Открыть в проводнике|Скопировать пути'`));
 await js(`document.querySelector('.dg-tool[data-action="copy"]').click();void 0`);
 await wait(`calls.some(c=>c[0]==='copy')`);
 check('Copy button copies every listed path', await js(`(()=>{const c=calls.find(c=>c[0]==='copy');return Array.isArray(c[1])&&c[1].length===3&&c[1][0].endsWith('report.md')&&c[1][2].endsWith('photos')})()`));
 check('Copy shows its existing done mark', await js(`document.querySelector('.dg-tool[data-action="copy"]').classList.contains('is-done')`));
 await js(`calls.length=0;document.querySelector('.dg-tool[data-action="reveal"]').click();void 0`);
 await wait(`calls.some(c=>c[0]==='reveal')`);
 check('Reveal button opens the files block paths in its base folder', await js(`(()=>{const c=calls.find(c=>c[0]==='reveal');return Array.isArray(c[1])&&c[1].length===3&&c[2]==='C:\\\\Users\\\\test\\\\Downloads'})()`));

 // Left click a file opens the in-app viewer with all files of the block.
 await js(`calls.length=0;document.querySelector('[data-key^="fv:row:0"]').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:220,clientY:140}));void 0`);
 await wait(`!!document.querySelector('dialog.viewer .file-viewer-page .md-table')`);
 check('Left click opens the native file viewer instead of the action menu', await js(`!PlaceMenu.one?.id&&document.querySelector('.file-viewer-name').textContent==='report.md'&&document.querySelector('.file-viewer-page h1')?.textContent==='Заметка'`));
 check('The viewer leaves folders out and leafs through the block files', await js(`document.querySelector('.viewer-count').textContent==='1 / 2'&&calls.some(c=>c[0]==='bytes'&&c[1].endsWith('report.md'))`));
 check('Wide Markdown tables stay inside the reading column without horizontal body scroll', await js(`(()=>{const body=document.querySelector('.file-viewer-body'),page=document.querySelector('.file-viewer-page'),table=document.querySelector('.file-viewer-page > .md-table.md-wide');return !!table&&body.scrollWidth<=body.clientWidth+1&&table.getBoundingClientRect().width<=page.getBoundingClientRect().width+1&&table.getBoundingClientRect().right<=page.getBoundingClientRect().right+1})()`));
 check('The viewer footer offers Save as, not Open in app', await js(`document.querySelector('.file-viewer-save')?.textContent==='Сохранить как…'&&!document.querySelector('.file-viewer-open')`));
 await js(`document.querySelector('.file-viewer-save').click();void 0`);
 await wait(`calls.some(c=>c[0]==='save')`);
 check('Save as in the viewer sends the file path and name to the main process', await js(`(()=>{const c=calls.find(c=>c[0]==='save');return c[1]==='C:\\\\Users\\\\test\\\\Downloads\\\\report.md'&&c[2]==='report.md'})()`));
 check('Save as marks success on the footer button', await js(`document.querySelector('.file-viewer-save').classList.contains('is-done')`));
 await js(`document.querySelector('.viewer-arrow.is-next').click();void 0`);
 await wait(`document.querySelector('.file-viewer-name').textContent==='notes.txt'`);
 check('The next file in the block opens in the same viewer', await js(`document.querySelector('.viewer-count').textContent==='2 / 2'`));
 await js(`document.querySelector('.viewer-close').click();void 0`);
 await wait(`!document.querySelector('dialog.viewer')`); await settle();

 // A folder still opens in the file manager on a left press.
 await js(`calls.length=0;document.querySelector('[data-key^="fv:row:2"]').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:220,clientY:220}));void 0`);
 await wait(`calls.some(c=>c[0]==='open')`);
 check('Left click on a folder still opens it in the file manager', await js(`calls.find(c=>c[0]==='open')[1]==='C:\\\\Users\\\\test\\\\Downloads\\\\photos'&&!document.querySelector('dialog.viewer')`));

 // Right click opens the four-item action menu: save for a file, reveal, copy contents and terminal.
 await js(`calls.length=0;document.querySelector('[data-key^="fv:row:0"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:240,clientY:150}));void 0`);
 await wait(`!!PlaceMenu.one?.id`);
 check('Right click opens the place menu with Save as, Show in folder, Copy and Terminal', await js(`[...document.querySelectorAll('.row-menu-line')].map(b=>b.dataset.name).join(',')==='save,reveal,copy,terminal'&&[...document.querySelectorAll('.row-menu-line .row-menu-word')].map(b=>b.textContent).join('|')==='Сохранить как…|Открыть в проводнике|Скопировать|Открыть в терминале'`));
 await js(`document.querySelector('.row-menu-line[data-name="copy"]').click();void 0`);
 await wait(`calls.some(c=>c[0]==='contents')`);
 check('The menu Copy action copies that row file content', await js(`calls.find(c=>c[0]==='contents')[1]==='C:\\\\Users\\\\test\\\\Downloads\\\\report.md'&&!calls.some(c=>c[0]==='copy')`));
 await pause(450);
 await js(`calls.length=0;document.querySelector('[data-key^="fv:row:0"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:240,clientY:150}));void 0`);
 await wait(`!!PlaceMenu.one?.id`);
 await js(`document.querySelector('.row-menu-line[data-name="save"]').click();void 0`);
 await wait(`calls.some(c=>c[0]==='save')`);
 check('The menu Save as action targets that row file', await js(`(()=>{const c=calls.find(c=>c[0]==='save');return c[1]==='C:\\\\Users\\\\test\\\\Downloads\\\\report.md'&&c[2]===''})()`));
 await pause(450);
 await js(`calls.length=0;document.querySelector('[data-key^="fv:row:0"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:240,clientY:150}));void 0`);
 await wait(`!!PlaceMenu.one?.id`);
 await js(`document.querySelector('.row-menu-line[data-name="reveal"]').click();void 0`);
 await wait(`calls.some(c=>c[0]==='reveal')`);
 check('The menu reveal action targets that row file', await js(`calls.find(c=>c[0]==='reveal')[1]==='C:\\\\Users\\\\test\\\\Downloads\\\\report.md'`));

 // A block without an absolute path keeps its rows inert and shows no path-only toolbar.
 await js(`calls.length=0;document.querySelector('#host').replaceChildren();window.view.dispose();window.view=Diagram.view(document.querySelector('#host'), ()=>{}, {instant:true});window.view.update('files\\n  title Notes\\n  path src/app\\n  app.js | 1 KB | 2026-09-27 14:05');void 0`);
 await wait(`window.view.result?.kind==='files'`);
 await settle();
 check('A relative path files block shows no path-only toolbar', await js(`!document.querySelector('.dg-tools')`));
 await js(`document.querySelector('[data-key^="fv:row:0"]')?.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:220,clientY:150}));void 0`);
 await pause(80);
 check('A relative path row opens nothing', await js(`calls.length===0&&!document.querySelector('dialog.viewer')`));
 check('No renderer errors occurred', report.errors.length === 0);
 win.destroy(); finish();
}).catch(finish);
