'use strict';
// Real Attachments + PhotoViewer + media-notes.js and the stylesheet in an isolated Electron profile. No model or app store.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..'), out = fs.mkdtempSync(path.join(os.tmpdir(), 'og-media-notes-'));
app.setPath('userData', path.join(out, 'profile'));
app.setPath('sessionData', path.join(out, 'session'));
app.on('window-all-closed', () => {});
process.stdout?.on('error', () => {});
process.stderr?.on('error', () => {});
const report = { output: out, checks: [], errors: [], screenshots: [] };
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
setTimeout(() => finish(Error('Media notes UI timeout')), 150000);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (name, pass) => { assert.ok(pass, name); report.checks.push(name); };

const scripts = ['i18n-ru.js', 'i18n-fr.js', 'i18n-it.js', 'i18n.js', 'glyphs.js', 'file-kinds.js', 'smooth-height.js', 'media-notes.js', 'attachments.js', 'photo-viewer.js'];
const fixture = path.join(out, 'fixture.html');
fs.writeFileSync(fixture, `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(path.join(root, 'styles.css')).href}"><style>
body{margin:0;overflow:auto;background:var(--chat-bg)}.fixture-title{font:600 20px/1.4 system-ui;margin:36px 32px 12px;color:var(--fg-primary)}.fixture-note{font:13px/1.5 system-ui;margin:0 32px 30px;color:var(--fg-secondary)}#host{width:min(680px,calc(100% - 48px));margin:0 auto}.fixture-composer.composer{position:relative;inset:auto;transform:none;width:100%;max-width:none;margin:0;padding:14px}.fixture-composer textarea{display:block;width:100%;min-height:70px;border:0;resize:none;background:none;color:var(--fg-primary);font:15px/1.5 system-ui;padding:12px;outline:none}.drop-zone{display:none}
</style><script>localStorage.setItem('openghost.lang','ru');</script></head><body><h1 class="fixture-title">Заметки на фото</h1><p class="fixture-note">Изолированная проверка просмотрщика и композера. Агент не запускается.</p><div id="host"><div class="composer fixture-composer"><div class="composer-attachments"><div class="attachments-row"></div></div><textarea id="input" placeholder="Сообщение ещё не отправлено"></textarea></div></div><input id="picker" type="file" hidden><div class="note-panel" popover="manual"><div class="note-thumb"></div><div class="note-title"></div><textarea class="note-input"></textarea><button class="note-done">Готово</button></div><div class="drop-zone"><div class="drop-art"></div></div>${scripts.map(file => `<script src="${pathToFileURL(path.join(root, file)).href}"></script>`).join('')}</body></html>`);

app.whenReady().then(async () => {
 const win = new BrowserWindow({ show: false, width: 1000, height: 780, webPreferences: { offscreen: true, backgroundThrottling: false } });
 win.webContents.on('console-message', e => { if (e.level === 'error') report.errors.push(e.message); });
 const js = code => { report.lastScript = code.slice(0, 400); return win.webContents.executeJavaScript(code); };
 const wait = async condition => { for (let n = 0; n < 240; n++) { if (await js(condition)) return; await pause(25); } throw Error('Not ready: ' + condition); };
 const settle = async () => { await pause(60); await js(`Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))).then(()=>null)`); await pause(30); };
 const mouse = (type, x, y, extra = {}) => win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type, x, y, ...extra });
 const rectOf = async selector => js(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}})()`);
 const clickAt = async (x, y) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button: 'left', clickCount: 1 }); await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1 }); await settle(); };
 const click = async selector => { const r = await rectOf(selector); await clickAt(r.x + r.width / 2, r.y + r.height / 2); };
 const dragAt = async (x1, y1, x2, y2) => { await mouse('mouseMoved', x1, y1); await mouse('mousePressed', x1, y1, { button: 'left', clickCount: 1 }); for (let k = 1; k <= 6; k++) await mouse('mouseMoved', x1 + (x2 - x1) * k / 6, y1 + (y2 - y1) * k / 6, { button: 'left', buttons: 1 }); await mouse('mouseReleased', x2, y2, { button: 'left', clickCount: 1 }); await settle(); };
 const key = async key => { const code = { Enter: 13, Escape: 27, ArrowRight: 39, ArrowLeft: 37 }[key]; for (const type of ['keyDown', 'keyUp']) await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code }); await settle(); };
 const shot = async name => { await settle(); const p = path.join(out, name + '.png'); fs.writeFileSync(p, (await win.webContents.capturePage()).toPNG()); report.screenshots.push(p); };
 const markPoint = async (rx, ry) => { const r = await rectOf('.viewer-marks'); return [r.x + r.width * rx, r.y + r.height * ry]; };
 const type = async text => { await win.webContents.insertText(text); await settle(); };

 await win.loadFile(fixture);
 win.webContents.debugger.attach('1.3');
 await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
 await js(`
  window.AttachmentReader={read:(file,info)=>info.glyph==='image'?createImageBitmap(file).then(async bmp=>{const width=bmp.width,height=bmp.height;bmp.close?.();const url=await new Promise(res=>{const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(file)});return {type:'image',url,width,height}}):Promise.resolve({type:'text',text:'fixture'})};
  window.changes=0;
  window.a=new Attachments({tray:document.querySelector('.composer-attachments'),picker:document.querySelector('#picker'),panel:document.querySelector('.note-panel'),main:document.querySelector('#host'),zone:document.querySelector('.drop-zone'),input:document.querySelector('#input'),onChange:()=>changes++,onText:(text)=>{const i=document.querySelector('#input');i.setRangeText(text,i.selectionStart,i.selectionEnd,'end');i.dispatchEvent(new Event('input',{bubbles:true}))}});
  window.photoFile=async(name,color,label,w=900,h=600)=>{const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const c=canvas.getContext('2d');c.fillStyle='#f4f4f4';c.fillRect(0,0,w,h);c.fillStyle=color;c.beginPath();c.roundRect(w*.16,h*.26,w*.68,h*.46,h*.23);c.fill();c.fillStyle='white';c.font='bold 86px system-ui';c.textAlign='center';c.fillText(label,w/2,h*.56);return new File([await new Promise(r=>canvas.toBlob(r,'image/png'))],name,{type:'image/png'})};
  void 0`);

 await js(`photoFile('Screen.png','#246bd1','Экран').then(file=>{window.file=file;a.add([file]);return null})`);
 await wait(`a.items[0]?.payload?.type==='image'&&a.items[0].el.querySelector('.attachment-preview img')?.naturalWidth===900`);
 await settle();
 await js(`(()=>{const i=document.querySelector('#input');i.value='Please fix:';i.setSelectionRange(i.value.length,i.value.length)})();void 0`);

 // Open the draft photo; Annotate only shows when the viewer has somewhere to hand notes.
 await click('.attachment-preview');
 await wait(`!!document.querySelector('dialog.viewer .viewer-img')?.naturalWidth`);
 check('Draft photo opens in the viewer with Annotate beside Close', await js(`!document.querySelector('.viewer-annotate').hidden&&document.querySelector('.viewer-annotate').textContent==='Разметить'`));
 await click('.viewer-annotate');
 await wait(`!!document.querySelector('.viewer-notes')&&!!document.querySelector('.viewer-marks')`);
 check('Annotate mode shows the notes panel, the marks layer and hides leafing', await js(`document.querySelector('dialog.viewer').classList.contains('is-annotating')&&document.querySelector('.viewer-notes-hint').textContent.length>0`));
 const geo1 = await js(`(()=>{const img=document.querySelector('.viewer-img').getBoundingClientRect(),layer=document.querySelector('.viewer-marks').getBoundingClientRect(),frame=document.querySelector('.viewer-frame').getBoundingClientRect(),panel=document.querySelector('.viewer-notes').getBoundingClientRect();return {img:{x:img.x,y:img.y,w:img.width,h:img.height},layer:{x:layer.x,y:layer.y,w:layer.width,h:layer.height},frameRight:frame.right,panelLeft:panel.left,panelRight:panel.right,inner:innerWidth}})()`);
 check('Marks layer lies exactly over the photo', Math.abs(geo1.img.x - geo1.layer.x) < 1 && Math.abs(geo1.img.y - geo1.layer.y) < 1 && Math.abs(geo1.img.w - geo1.layer.w) < 1 && Math.abs(geo1.img.h - geo1.layer.h) < 1);
 check('The photo frame keeps clear of the notes panel', geo1.frameRight <= geo1.panelLeft + 1 && geo1.panelRight <= geo1.inner);

 // Pin: click on the photo, type the note, the marks layer takes pointer capture.
 const [px, py] = await markPoint(0.3, 0.4);
 await clickAt(px, py);
 await wait(`document.querySelectorAll('.viewer-note').length===1`);
 check('A click on the photo places a pin and a note, focused for typing', await js(`document.querySelector('.viewer-mark.is-pin')&&document.activeElement?.classList.contains('viewer-note-text')`));
 await type('Make this button bigger');
 check('Typed note text stays in its textarea and enables Done', await js(`document.querySelector('.viewer-note-text').value==='Make this button bigger'&&!document.querySelector('.viewer-notes-done').disabled`));

 // Box: drag on the photo, type the second note.
 const [bx1, by1] = await markPoint(0.55, 0.3), [bx2, by2] = await markPoint(0.8, 0.55);
 await dragAt(bx1, by1, bx2, by2);
 await wait(`document.querySelectorAll('.viewer-note').length===2`);
 check('Dragging on the photo draws a box with its own numbered note', await js(`document.querySelector('.viewer-mark.is-box')&&document.querySelectorAll('.viewer-mark-badge').length===2&&document.querySelector('.viewer-mark.is-box .viewer-mark-badge').textContent==='2'`));
 await type('Move this block down');
 check('Second note keeps its text', await js(`document.querySelectorAll('.viewer-note-text')[1].value==='Move this block down'`));
 const pinShare = () => js(`(()=>{const l=document.querySelector('.viewer-marks').getBoundingClientRect(),m=document.querySelector('.viewer-mark.is-pin').getBoundingClientRect();return {x:(m.x+m.width/2-l.x)/l.width,y:(m.y+m.height/2-l.y)/l.height}})()`);
 const pinBefore = await pinShare(), pinRect = await rectOf('.viewer-mark.is-pin');
 await dragAt(pinRect.x + pinRect.width / 2, pinRect.y + pinRect.height / 2, pinRect.x + pinRect.width / 2 + 54, pinRect.y + pinRect.height / 2 + 36);
 const pinAfter = await pinShare();
 check('A placed pin can be dragged across the photo', pinAfter.x - pinBefore.x > 0.03 && pinAfter.y - pinBefore.y > 0.03, JSON.stringify({ pinBefore, pinAfter }));
 await click('.viewer-notes-undo'); await settle();
 const pinBack = await pinShare();
 check('Undo puts a dragged pin back where it stood', Math.abs(pinBack.x - pinBefore.x) < 0.01 && Math.abs(pinBack.y - pinBefore.y) < 0.01 && await js(`document.querySelectorAll('.viewer-note').length===2`), JSON.stringify({ pinBefore, pinBack }));
 const boxShare = await js(`(()=>{const l=document.querySelector('.viewer-marks').getBoundingClientRect(),b=document.querySelector('.viewer-mark.is-box').getBoundingClientRect();return {x:(b.x-l.x)/l.width,y:(b.y-l.y)/l.height,w:b.width/l.width,h:b.height/l.height}})()`);
 check('The box keeps the shares of the photo it was drawn on', Math.abs(boxShare.x - 0.55) < 0.02 && Math.abs(boxShare.y - 0.3) < 0.02 && Math.abs(boxShare.w - 0.25) < 0.02 && Math.abs(boxShare.h - 0.25) < 0.02);

 // Window resize keeps marks at their places on the photo.
 win.setContentSize(1120, 820); await pause(180); await settle();
 const boxShare2 = await js(`(()=>{const l=document.querySelector('.viewer-marks').getBoundingClientRect(),b=document.querySelector('.viewer-mark.is-box').getBoundingClientRect();return {x:(b.x-l.x)/l.width,y:(b.y-l.y)/l.height,w:b.width/l.width,h:b.height/l.height}})()`);
 check('A window resize does not move the marks on the photo', Math.abs(boxShare2.x - boxShare.x) < 0.01 && Math.abs(boxShare2.w - boxShare.w) < 0.01 && Math.abs(boxShare2.h - boxShare.h) < 0.01, JSON.stringify({ boxShare, boxShare2 }));
 await shot('annotate-light');
 await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
 await js(`document.documentElement.dataset.theme='dark';void 0`); await settle(); await shot('annotate-dark');
 check('Dark appearance keeps the notes panel and marks usable', await js(`document.querySelector('.viewer-notes')&&document.querySelectorAll('.viewer-mark').length===2`));

 // Done: marked PNG joins the tray and notes go into the message, never sent.
 await js(`(()=>{const i=document.querySelector('#input');i.setSelectionRange(i.value.length,i.value.length)})();void 0`);
 await click('.viewer-notes-done');
 await wait(`!document.querySelector('dialog.viewer')`);
 await wait(`a.items.length===2&&a.items[1].payload?.type==='image'`);
 await settle();
 const added = await js(`(async()=>{const item=a.items[1],buf=new Uint8Array(await item.file.slice(0,33).arrayBuffer()),info=window.MediaNotes.pngInfo(buf);const bmp=await createImageBitmap(item.file),c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;const x=c.getContext('2d');x.drawImage(bmp,0,0);const data=x.getImageData(0,0,c.width,c.height).data;let blue=0;for(let k=0;k<data.length;k+=4){if(data[k]<95&&data[k+1]>60&&data[k+1]<140&&data[k+2]>170)blue++}return {name:item.name,type:item.file.type,size:item.file.size,info,blue,value:document.querySelector('#input').value,tray:document.querySelectorAll('.attachments-row .attachment').length}})()`);
 check('Done adds a marked PNG to the tray under its -notes name', added.name === 'Screen-notes.png' && added.type === 'image/png' && added.tray === 2 && added.info && added.info.width === 900 && added.info.height === 600, JSON.stringify(added));
 check('The marked PNG really carries the blue marks', added.blue > 40, String(added.blue));
 check('Notes go into the message after a blank line, numbered and unchanged', added.value === 'Please fix:\n\nNotes on Screen-notes.png (numbered marks in the attached image):\n1. Make this button bigger\n2. Move this block down', added.value);
 check('Nothing is sent by itself and the viewer is gone', await js(`!document.querySelector('dialog.viewer')&&document.querySelector('#input').value.startsWith('Please fix:')`));

 // Notes on a sent photo number on after those already sent, and the unique name avoids the tray.
 await js(`PhotoViewer.open({items:[{url:a.items[0].url,name:'Screen.png',width:900,height:600}],index:0,annotate:{names:()=>a.items.map(i=>i.name),after:()=>2,add:r=>a.addAnnotated(r)}});void 0`);
 await wait(`!!document.querySelector('dialog.viewer')`);
 check('A sent photo opens with Annotate as well', await js(`!document.querySelector('.viewer-annotate').hidden`));
 await click('.viewer-annotate'); await wait(`!!document.querySelector('.viewer-marks')`);
 const [sx, sy] = await markPoint(0.5, 0.5); await clickAt(sx, sy); await wait(`document.querySelectorAll('.viewer-note').length===1`);
 await type('Third note on the same image');
 await click('.viewer-notes-done'); await wait(`!document.querySelector('dialog.viewer')`);
 await wait(`a.items.length===3&&a.items[2].payload?.type==='image'`);
 const second = await js(`({name:a.items[2].name,value:document.querySelector('#input').value})`);
 check('New notes number on after sent notes and the name avoids the tray', second.name === 'Screen-notes-2.png' && second.value.endsWith('\n3. Third note on the same image') && !second.value.includes('\n1. Third'), JSON.stringify(second));

 // Esc leaves the notes first, then closes the photo; undo takes back a placed mark; nothing enters the draft.
 await js(`PhotoViewer.open({items:[{url:a.items[0].url,name:'Plain.png',width:900,height:600}],index:0,annotate:{names:()=>[],after:()=>0,add:r=>a.addAnnotated(r)}});void 0`);
 await wait(`!!document.querySelector('dialog.viewer')`);
 await click('.viewer-annotate'); await wait(`!!document.querySelector('.viewer-marks')`);
 const [ux, uy] = await markPoint(0.2, 0.2), [ux2, uy2] = await markPoint(0.7, 0.7);
 await clickAt(ux, uy); await wait(`document.querySelectorAll('.viewer-note').length===1`);
 await clickAt(ux2, uy2); await wait(`document.querySelectorAll('.viewer-note').length===2`);
 check('Undo is offered after marks are placed', await js(`!document.querySelector('.viewer-notes-undo').disabled`));
 await click('.viewer-notes-undo'); await settle();
 check('Undo takes back the last mark and leaves the first', await js(`document.querySelectorAll('.viewer-note').length===1&&document.querySelectorAll('.viewer-mark').length===1`));
 await click('.viewer-notes-undo'); await settle();
 check('Undo back to no notes shows the hint and disables Done', await js(`document.querySelectorAll('.viewer-note').length===0&&!document.querySelector('.viewer-notes-hint').hidden&&document.querySelector('.viewer-notes-done').disabled`));
 const [ex, ey] = await markPoint(0.4, 0.4); await clickAt(ex, ey); await wait(`document.querySelectorAll('.viewer-note').length===1`);
 await type('Draft note');
 await key('Escape');
 check('Escape leaves the notes editor first, the photo stays open', await js(`!document.querySelector('.viewer-notes')&&!!document.querySelector('dialog.viewer')&&!document.querySelector('.viewer-annotate').hidden`));
 await click('.viewer-annotate'); await wait(`!!document.querySelector('.viewer-notes')`);
 check('Coming back to the notes keeps the marks and words made before Escape', await js(`document.querySelectorAll('.viewer-note').length===1&&document.querySelector('.viewer-note-text').value==='Draft note'&&!document.querySelector('.viewer-notes-done').disabled`));
 await key('Escape'); await key('Escape'); await wait(`!document.querySelector('dialog.viewer')`);
 check('A second Escape closes the photo and changes nothing in the draft', await js(`a.items.length===3`));

 // A photo opened read-only (no annotate) or a video's frame has no Annotate button.
 await js(`PhotoViewer.open({items:[{url:a.items[0].url,name:'Plain.png',width:900,height:600}],index:0});void 0`);
 await wait(`!!document.querySelector('dialog.viewer')`);
 check('A photo with nowhere to hand notes has no Annotate button', await js(`document.querySelector('.viewer-annotate').hidden`));
 await key('Escape'); await wait(`!document.querySelector('dialog.viewer')`);
 await js(`PhotoViewer.open({items:[{url:a.items[0].url,name:'Clip.png',width:900,height:600,video:true}],index:0,annotate:{names:()=>[],after:()=>0,add:r=>a.addAnnotated(r)}});void 0`);
 await wait(`!!document.querySelector('dialog.viewer')`);
 check('A video frame has no Annotate button', await js(`document.querySelector('.viewer-annotate').hidden`));
 await key('Escape'); await wait(`!document.querySelector('dialog.viewer')`);

 // When the composer cannot take the notes, they stay and are offered to copy.
 await js(`PhotoViewer.open({items:[{url:a.items[0].url,name:'Locked.png',width:900,height:600}],index:0,annotate:{names:()=>[],after:()=>0,add:()=>false}});void 0`);
 await wait(`!!document.querySelector('dialog.viewer')`);
 await click('.viewer-annotate'); await wait(`!!document.querySelector('.viewer-marks')`);
 const [lx, ly] = await markPoint(0.3, 0.3); await clickAt(lx, ly); await wait(`document.querySelectorAll('.viewer-note').length===1`);
 await type('Keep these notes');
 await click('.viewer-notes-done'); await wait(`!document.querySelector('.viewer-notes-copy').hidden`);
 check('When notes cannot join the message they stay, with Copy notes and a reason', await js(`!!document.querySelector('.viewer-notes')&&document.querySelector('.viewer-note-text').value==='Keep these notes'&&document.querySelector('.viewer-notes-status').textContent.includes('Скопируйте')`));
 await key('Escape'); await key('Escape'); await wait(`!document.querySelector('dialog.viewer')`);

 // Narrow window: the notes panel moves under the photo and both fit inside the window.
 win.setContentSize(520, 760); await pause(180); await settle();
 await js(`PhotoViewer.open({items:[{url:a.items[0].url,name:'Narrow.png',width:900,height:600}],index:0,annotate:{names:()=>[],after:()=>0,add:()=>false}});void 0`);
 await wait(`!!document.querySelector('dialog.viewer')`);
 await click('.viewer-annotate'); await wait(`!!document.querySelector('.viewer-notes')`); await settle();
 const narrow = await js(`(()=>{const frame=document.querySelector('.viewer-frame').getBoundingClientRect(),panel=document.querySelector('.viewer-notes').getBoundingClientRect();return {frameBottom:frame.bottom,frameRight:frame.right,panelTop:panel.top,panelBottom:panel.bottom,panelLeft:panel.left,panelRight:panel.right,innerW:innerWidth,innerH:innerHeight}})()`);
 check('Narrow window: notes panel docks under the photo, inside the window', narrow.panelBottom <= narrow.innerH && narrow.panelLeft >= 0 && narrow.panelRight <= narrow.innerW && narrow.frameBottom <= narrow.panelTop + 1 && narrow.frameRight <= narrow.innerW, JSON.stringify(narrow));
 await shot('annotate-narrow');
 await key('Escape'); await key('Escape'); await wait(`!document.querySelector('dialog.viewer')`);

 check('No renderer errors', report.errors.length === 0, JSON.stringify(report.errors));
 await js(`a.destroy();void 0`);
 win.destroy();
 finish();
}).catch(finish);
