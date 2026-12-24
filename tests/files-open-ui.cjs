'use strict';
// A list of files the agent has drawn (diagram.js), with real files on the disk: a press opens one in the app's viewer
// with the others a leaf away, a page opens in the browser and a folder in the file manager, the right button and a file
// of no kind the viewer knows call the menu, and a file that is gone only shakes. Run: npm run test:files-open-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-files-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Files check timeout')),60000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
app.on('browser-window-created',(_event,win)=>win.webContents.on('console-message',event=>{if(event.level==='error'&&!/ERR_|40[0-9]/.test(event.message))report.errors.push(event.message)}));
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,860);win.show();win.focus();const wc=win.webContents,js=code=>wc.executeJavaScript(code);
 const check=(name,value,want=true)=>{report.checks.push(name);if(JSON.stringify(value)!==JSON.stringify(want))report.failed.push(name+' '+JSON.stringify(value))};
 for(let k=0;k<300&&!await js("typeof settings!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 for(let k=0;k<150&&!await js("typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);await js("window.workspaceMode?.apply('ghost',{animate:false});0");
 await wait(300);
 await wait(500);
 const dir=path.join(output,'made'),pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');fs.mkdirSync(path.join(dir,'sub'),{recursive:true});
 for(const [name,data] of Object.entries({'plan.md':'# The plan\n\nFirst **this**, then that.','app.js':'const a = 1;\nconsole.log(a);','sales.csv':'City,Sum\nRome,10\nParis,20','cover.png':pixel,'page.html':'<h1>Hi</h1>','all.zip':'PK','sub/deep.txt':'Deep words'}))fs.writeFileSync(path.join(dir,name),data);
 // What the system would open is only written down, nothing is started.
 const opened=[];shell.openPath=async target=>{opened.push(path.basename(target));return ''};shell.showItemInFolder=target=>opened.push('shown '+path.basename(target));
 const code='files\ntitle Made\npath '+dir+'\nview tree\nplan.md | 1 KB\napp.js | 1 KB\nsales.csv | 1 KB\ncover.png | 1 KB\npage.html | 1 KB\nall.zip | 1 KB\ngone.txt | 1 KB\nsub/\n  deep.txt | 1 KB';
 await js(`(()=>{const host=document.createElement('div');host.id='files-test';host.style.cssText='position:fixed;z-index:50;left:260px;top:60px;width:700px;height:640px;background:var(--chat-bg)';const el=document.createElement('div');el.className='diagram';host.append(el);document.body.append(host);window.testView=Diagram.view(el,null,{instant:true});testView.update(${JSON.stringify(code)});return 0})()`);await wait(900);await (async()=>process.env.OUT&&fs.writeFileSync(path.join(output,'list.png'),(await wc.capturePage()).toPNG()))();
 const press=async(name,button='left')=>{const at=await js(`(()=>{const e=[...document.querySelectorAll('#files-test [data-key^="fv:row"]')].find(e=>e.dataset.key.endsWith(':'+${JSON.stringify(name)}));if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x+Math.min(60,r.width/2)),y:Math.round(r.y+Math.min(14,r.height/2))}})()`);assert.ok(at,'row '+name);wc.sendInputEvent({type:'mouseMove',...at});for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...at,button,clickCount:1});if(button==='right')await js(`document.elementFromPoint(${at.x},${at.y}).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:${at.x},clientY:${at.y}}));0`);await wait(700)};
 const view=()=>js("(()=>{const d=document.querySelector('dialog.file-viewer');return d?[d.querySelector('.file-viewer-name').textContent,d.querySelector('.viewer-count').textContent,d.querySelector('.file-viewer-body').innerText.replace(/\\s+/g,' ').trim().slice(0,60)||(d.querySelector('.file-viewer-image')?'picture':'')]:null})()"),shut=async()=>{await js("document.querySelector('dialog.file-viewer .viewer-close')?.click();0");await wait(400)};
 const menu=()=>js("(m=>m?m.querySelectorAll('.row-menu-line').length:0)([...document.querySelectorAll('.place-menu')].find(m=>m.offsetWidth&&getComputedStyle(m).visibility!=='hidden'&&getComputedStyle(m).opacity>0.5))");
 await press('plan.md');check('A Markdown file opens drawn, the others a leaf away',await view(),['plan.md','1 / 6','The plan First this, then that.']);if(process.env.OUT)fs.writeFileSync(path.join(output,'open.png'),(await wc.capturePage()).toPNG());
 await js("document.querySelector('dialog.file-viewer .is-next').click();0");await wait(600);check('The next is the next file of the list',(await view())[0],'app.js');await shut();check('Closed, nothing is left',await view(),null);
 await press('sales.csv');check('A table',(await view())?.[2].includes('Rome'));await shut();
 await press('cover.png');check('A picture',await view(),['cover.png','4 / 6','picture']);await shut();
 await press('deep.txt');check('A file inside a folder',(await view())?.[2].includes('Deep words'));await shut();check('None of them left the app',opened,[]);
 await press('page.html');check('A page opens in the browser',[await view(),opened.splice(0)],[null,['page.html']]);
 await press('sub');check('A folder opens in the file manager',[await view(),opened.splice(0)],[null,['sub']]);
 await press('all.zip');check('A file of no kind the viewer knows calls the menu',[await view(),await menu()],[null,3]);await js("PlaceMenu.one.close(true);0");await wait(500);
 await press('plan.md','right');check('So does the right button on any',[await view(),await menu()],[null,3]);await js("PlaceMenu.one.close(true);0");await wait(500);
 await press('gone.txt');check('A file that is gone opens nothing',[await view(),await menu(),opened],[null,0,[]]);
 check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
