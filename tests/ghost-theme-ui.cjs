'use strict';
// The Ghost theme (theme.js) with a real mouse: it is there on the first start, and whatever is changed in it goes over
// to the plain theme on screen with only that one thing changed; Ghost itself stays as it was made.
// Run: npm run test:ghost-ui
const {app,shell,nativeTheme}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-ghost-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Ghost check timeout')),60000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
app.on('browser-window-created',(_event,win)=>win.webContents.on('console-message',event=>{if(event.level==='error'&&!/ERR_|40[0-9]/.test(event.message))report.errors.push(event.message)}));
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,860);win.show();win.focus();const wc=win.webContents,js=code=>wc.executeJavaScript(code);
 const check=(name,value,want=true)=>{report.checks.push(name);if(JSON.stringify(value)!==JSON.stringify(want))report.failed.push(name+' '+JSON.stringify(value))};
 const shot=async name=>{if(process.env.OUT)fs.writeFileSync(path.join(output,name+'.png'),(await wc.capturePage()).toPNG())};
 for(let k=0;k<300&&!await js("typeof settings!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 for(let k=0;k<150&&!await js("typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);await js("window.workspaceMode?.apply('ghost',{animate:false});0");
 await wait(300);
 await wait(500);
 const click=async q=>{const p=await js(`(()=>{const e=document.querySelector(${JSON.stringify(q)});e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);await wait(120);wc.sendInputEvent({type:'mouseMove',...p});for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...p,button:'left',clickCount:1});for(let k=0;k<60&&(await wait(60),await js('Theme.moving'));k++);await wait(150)};
 const now=()=>js("(()=>{const s=document.documentElement,v=k=>s.style.getPropertyValue(k);return {choice:Theme.choice,theme:s.dataset.theme,card:document.querySelector('.theme-option[aria-checked=\"true\"]').dataset.choice,cards:document.querySelectorAll('.theme-option[aria-checked=\"true\"]').length,bubble:Look.get('bubble'),ground:Look.get('ground'),texture:Look.get('texture'),scene:SidebarScene.picked,shown:s.dataset.scene||'',chat:v('--chat-bg'),field:getComputedStyle(composer).backgroundColor}})()");
 const settle=async()=>{for(let k=0;k<60&&(await wait(60),await js('Theme.moving'));k++);await wait(200)};
 await js("settings.open();settings.page('appearance',true);0");await wait(500);
 const GHOST={dark:{bubble:'cobalt',ground:'graphite',texture:'grain',scene:'dune'},light:{bubble:'storm',ground:'cream',texture:'grain',scene:'stone'}},look=s=>({bubble:s.bubble,ground:s.ground,texture:s.texture,scene:s.scene});
 for(const theme of ['dark','light']){
  nativeTheme.themeSource=theme==='dark'?'dark':'light';await wait(300);await js("Theme.set('brand').then(()=>0)");
  // The app hands the choice to the computer (nativeTheme 'system'): the test plays the computer.
  nativeTheme.themeSource=theme;await settle();
  let was=await now();check(theme+': Ghost is as it was made',[was.choice,was.theme,was.card,look(was)],['brand',theme,'brand',GHOST[theme]]);await shot('ghost-'+theme);
  await click('.look-row[data-part="bubble"] .look-swatch[data-id="ember"]');let s=await now();
  check(theme+': another colour of messages goes over to the plain theme',[s.choice,s.card,s.cards,s.bubble],[theme,theme,1,'ember']);
  check(theme+': and nothing else has changed',[s.ground,s.texture,s.scene,s.shown,s.chat,s.field],[was.ground,was.texture,was.scene,was.shown,was.chat,was.field]);await shot('changed-'+theme);
  await click('.theme-option[data-choice="brand"]');nativeTheme.themeSource=theme;await settle();s=await now();check(theme+': pressed again, Ghost is whole',[s.choice,look(s)],['brand',GHOST[theme]]);
  await click('.look-row[data-part="bubble"] .look-swatch[aria-checked="true"]');check(theme+': what it has already is no change',(await now()).choice,'brand');
  const other=theme==='dark'?'silk':'mist';await click('.scene-row .picture-tile[data-id="'+other+'"]');s=await now();check(theme+': so does another wallpaper',[s.choice,look(s)],[theme,{...GHOST[theme],scene:other}]);check(theme+': the rest of the look is saved with it',await js("(()=>{const t=document.documentElement.dataset.theme,l=JSON.parse(localStorage['openghost.look'])[t],s=JSON.parse(localStorage['openghost.scene'])[t];return {bubble:l.bubble,ground:l.ground,texture:l.texture,scene:s}})()"),{...GHOST[theme],scene:other});
  await click('.theme-option[data-choice="brand"]');nativeTheme.themeSource=theme;await settle();await click('.look-row[data-part="texture"] .look-swatch[data-id="linen"]');s=await now();check(theme+': and another texture',[s.choice,look(s)],[theme,{...GHOST[theme],texture:'linen'}]);check(theme+': and the wallpaper is saved with a texture',await js("(()=>{const t=document.documentElement.dataset.theme,l=JSON.parse(localStorage['openghost.look'])[t],s=JSON.parse(localStorage['openghost.scene'])[t];return {bubble:l.bubble,ground:l.ground,texture:l.texture,scene:s}})()"),{...GHOST[theme],texture:'linen'});
  await click('.theme-option[data-choice="brand"]');nativeTheme.themeSource=theme;await settle();await click('.look-row[data-part="ground"] .look-swatch.is-stock');s=await now();check(theme+': and another ground',[s.choice,look(s),s.chat],[theme,{...GHOST[theme],ground:'stock'},'']);
 }
 check('Each plain theme took its own',await js("[Look.get('ground','dark'),Look.get('bubble','dark'),Look.get('bubble','light')]"),['stock','cobalt','storm']);
 wc.reload();for(let k=0;k<200&&!await js("typeof settings!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 check('After a restart it is as it was left',await js("[Theme.choice,Look.get('bubble'),Look.get('ground'),SidebarScene.picked]"),['light','storm','stock','stone']);
 check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
