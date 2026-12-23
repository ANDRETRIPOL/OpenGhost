'use strict';
// The real app in a disposable profile: the picture scene waits without a chat picture, comes alive when one is added
// and picked, wears its hues on the sidebar wallpaper, and falls back to silk when the picture is removed.
// Run: electron tests/scene-from-picture-ui.cjs
const { app, shell } = require('electron'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict');
const root = process.env.OPENGHOST_ROOT || path.resolve(__dirname, '..'), output = fs.mkdtempSync(path.join(os.tmpdir(), 'og-scene-picture-')), report = { output, checks: [] };
let finished = false;
for (const flag of ['disable-backgrounding-occluded-windows', 'disable-background-timer-throttling', 'disable-renderer-backgrounding']) app.commandLine.appendSwitch(flag);
for (const name of ['profile', 'session']) fs.mkdirSync(path.join(output, name));
app.setPath('userData', path.join(output, 'profile')); app.setPath('sessionData', path.join(output, 'session')); shell.writeShortcutLink = () => true;
function finish(error) { if (finished) return; finished = true; console.log(JSON.stringify({ output, checks: report.checks.length, error: error ? String(error.stack || error).slice(0, 800) : null })); app.exit(error ? 1 : 0); }
process.on('uncaughtException', finish); process.on('unhandledRejection', finish); setTimeout(() => finish(Error('Scene picture check timeout')), 90000);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let main = () => null; const update = require(path.join(root, 'desktop/update.js')), setup = update.setup; update.setup = host => { main = host.window; return setup(host) };
require(path.join(root, 'desktop/main.js'));
const ok = (name, condition) => { report.checks.push(name); assert.ok(condition, name); };

app.whenReady().then(async () => {
 let win; for (let k = 0; k < 300; k++) { win = main(); if (win && !win.webContents.isLoading()) break; await wait(50); }
 win.setContentSize(1200, 860); const js = code => win.webContents.executeJavaScript(code); await wait(3000);
 await js("document.querySelector('.tour-skip')?.click()"); await wait(500);
 for (let k = 0; k < 200 && !(await js("typeof settings !== 'undefined' && !document.documentElement.classList.contains('is-splash')").catch(() => false)); k++) await wait(50);
 await js("localStorage.setItem('openghost.lang','ru'); settings.open(); settings.page('appearance'); 0"); await wait(500);
 await js("document.querySelector('#settings-appearance .scene-row').scrollIntoView({ block: 'center' }); 0"); await wait(800);

 const tileInfo = `(()=>{const tile=document.querySelector('#settings-appearance .scene-row .picture-tile[data-id="picture"]');return {count:document.querySelectorAll('#settings-appearance .scene-row .picture-tile').length,exists:!!tile,disabled:tile?.disabled??null,label:tile?.getAttribute('aria-label')??'',opacity:tile?getComputedStyle(tile).opacity:'',checked:tile?.getAttribute('aria-checked')??'',thumb:tile?.style.backgroundImage??''}})()`;
 const empty = await js(tileInfo);
 ok('Seven scene tiles (none, five scenes, picture)', empty.count === 7 && empty.exists);
 ok('Without a chat picture the picture tile is disabled and dimmed', empty.disabled === true && Number(empty.opacity) < 0.6 && empty.label.includes('Сначала'));
 ok('Its swatch is a still, as the others', empty.thumb.includes('data:image'));

 const added = await js(`(async()=>{const c=document.createElement('canvas');c.width=1200;c.height=800;const g=c.getContext('2d');const grad=g.createLinearGradient(0,0,1200,800);grad.addColorStop(0,'#7a1226');grad.addColorStop(1,'#c2263a');g.fillStyle=grad;g.fillRect(0,0,1200,800);g.fillStyle='#e2717a';g.beginPath();g.arc(820,250,170,0,7);g.fill();const b=await new Promise(r=>c.toBlob(r,'image/png'));const res=await Backdrops.add([new File([b],'red.png',{type:'image/png'})]);return {added:res.added,pick:Backdrops.get(),hue:Backdrops.items[0].hue,chroma:Backdrops.items[0].chroma,family:Backdrops.items[0].family}})()`);
 await wait(900);
 ok('The picture was added with the colour family read at once', added.added === 1 && !!added.pick && (added.hue >= 330 || added.hue <= 15));
 ok('Its chroma reads as full colour', added.chroma > 40);
 ok('It records the current colour family version', added.family === 3);
 const ready = await js(tileInfo);
 ok('With a chat picture the picture tile is enabled and labelled', ready.disabled === false && ready.opacity === '1' && ready.label === 'Из картинки');
 ok('Its swatch is drawn for the settings', ready.thumb.includes('data:image'));
 const swatchRGB = await js(`new Promise(resolve => { const tile=document.querySelector('#settings-appearance .scene-row .picture-tile[data-id="picture"]'); const bg=tile.style.backgroundImage; if(!bg.startsWith('url("')) return resolve(null); const img=new Image(); img.onload=()=>{ const c=document.createElement('canvas'); c.width=c.height=4; const g=c.getContext('2d'); g.drawImage(img,0,0,4,4); const d=g.getImageData(0,0,4,4).data; let r=0,gg=0,b=0,n=0; for(let k=0;k<d.length;k+=4){r+=d[k];gg+=d[k+1];b+=d[k+2];n++;} resolve([r/n,gg/n,b/n]); }; img.onerror=()=>resolve(null); img.src=bg.slice(5,-2); })`);
 ok('Before the scene is picked its swatch already wears the picture\'s red cloth', Array.isArray(swatchRGB) && swatchRGB[0] > swatchRGB[1] + 8 && swatchRGB[0] > swatchRGB[2] + 8);

 await js(`document.querySelector('#settings-appearance .scene-row .picture-tile[data-id="picture"]').click(); 0`); await wait(1800);
 const picked = await js(`({picked:SidebarScene.picked,stored:localStorage.getItem('openghost.scene'),scene:document.documentElement.dataset.scene,canvas:!!document.querySelector('.side-scene'),on:document.querySelector('.side-scene')?.classList.contains('is-on')??false,checked:document.querySelector('#settings-appearance .scene-row .picture-tile[data-id="picture"]')?.getAttribute('aria-checked'),name:document.querySelector('#settings-appearance .scene-row .look-name')?.textContent,thumb:document.querySelector('#settings-appearance .scene-row .picture-tile[data-id="picture"]')?.style.backgroundImage??''})`);
 ok('Picked, kept on disk and shown on the wallpaper', picked.picked === 'picture' && picked.stored === 'picture' && picked.scene === 'picture' && picked.canvas && picked.on);
 ok('The row names the pick', picked.checked === 'true' && picked.name === 'Из картинки');
 ok('The swatch is redrawn in the picture\'s cloth', picked.thumb.includes('data:image') && picked.thumb !== empty.thumb);
 let image = await win.webContents.capturePage(); fs.writeFileSync(path.join(output, 'appearance.png'), image.toPNG());

 await js('settings.dialog.close(); 0'); await wait(900);
 image = await win.webContents.capturePage(); fs.writeFileSync(path.join(output, 'wallpaper.png'), image.toPNG());
 const size = image.getSize(), bitmap = image.toBitmap();
 let r = 0, g = 0, b = 0, n = 0;
 for (let y = Math.round(size.height * 0.25); y < size.height * 0.85; y += 4) for (let x = 8; x < Math.round(size.width * 0.16); x += 4) { const k = (y * size.width + x) * 4; b += bitmap[k]; g += bitmap[k + 1]; r += bitmap[k + 2]; n++; }
 r /= n; g /= n; b /= n;
 report.average = [Math.round(r), Math.round(g), Math.round(b)];
 ok('The sidebar wallpaper is red, as the picture', r > g + 8 && r > b + 8);

 await js(`(async()=>{await Backdrops.remove(Backdrops.items[0].id);return 0})()`); await wait(1000);
 const removed = await js(`({picked:SidebarScene.picked,stored:localStorage.getItem('openghost.scene'),scene:document.documentElement.dataset.scene})`);
 ok('Picture removed: silk takes over and is kept', removed.picked === 'silk' && removed.stored === 'silk' && removed.scene === 'silk');
 await js("settings.open(); settings.page('appearance'); 0"); await wait(500);
 await js("document.querySelector('#settings-appearance .scene-row').scrollIntoView({ block: 'center' }); 0"); await wait(700);
 const after = await js(tileInfo);
 ok('The tile is disabled again and the row names silk', after.disabled === true && (await js("document.querySelector('#settings-appearance .scene-row .look-name')?.textContent")) === 'Шёлк');
}).then(() => finish(), finish);
