'use strict';
// The models kept at hand (settings.js, favorites; model-stage.js, toggleFavorite): a star beside a model's name puts it
// in a list over the services, in the order chosen, whichever service it is from; the picker opens there when the model in
// use is one of them, and the list goes with the last of them. What is kept outlives a service being away.
// Run: npm run test:favorites-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-favorites-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Favorites check timeout')),60000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),quick=require(path.join(root,'desktop/quick.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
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
 await js(`(()=>{const m=(p,id,name,x={})=>({id:p+':'+id,api:id,provider:p,name,context:400000,efforts:['low','high'],defaultEffort:'high',thinking:'levels',tools:true,vision:true,...x});for(const p of ['openai','anthropic','openrouter'])settings.keys[p]='fixture-only';settings.freshen=()=>{};
  settings.catalog.openai=[m('openai','a','Alpha One'),m('openai','b','Alpha Two')];settings.catalog.anthropic=[m('anthropic','c','Beta One'),m('anthropic','d','Beta Two')];settings.catalog.openrouter=Array.from({length:24},(_,k)=>m('openrouter','r'+k,'Gamma '+k,{group:'House '+(k%6)}));
  localStorage.removeItem('openghost.models.favorites');settings.model='anthropic:c';settings.changed();settings.show('anthropic:c')})()`);
 const state=()=>js("({kept:settings.favoriteIds(),list:modelStage.providerList.slice(),shown:[...modelStage.provWheel.querySelectorAll('.model-prov-row')].map(row=>row.dataset.provider),at:modelStage.activeProvider,rows:modelStage.rows.filter(row=>row.isConnected).map(row=>row.dataset.model||row.dataset.company)})");
 const open=async()=>{await js('modelStage.open();0');await wait(900)},close=async()=>{await js('modelStage.cancel();0');for(let k=0;k<80&&await js('modelStage.state')!=='closed';k++)await wait(50)};
 const press=async selector=>{const at=await js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:'nearest'});const b=el.getBoundingClientRect();return{x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)}})()`);wc.sendInputEvent({type:'mouseMove',...at});await wait(200);for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...at,button:'left',clickCount:1});await wait(900)};
 const star=id=>`.model-row[data-model="${id}"] .model-row-star`,service=id=>`.model-prov-row[data-provider="${id}"]`,SERVICES=['openai','anthropic','openrouter'];
 await open();let now=await state();check('With none kept there is no list of them',[now.list,now.at],[SERVICES,'anthropic']);
 await press(star('anthropic:d'));now=await state();check('The first star makes the list, over the services',[now.kept,now.list,now.shown],[['anthropic:d'],['*',...SERVICES],['*',...SERVICES]]);
 check('and the picker stays where it was, open, with the same model in use',[now.at,await js('modelStage.state'),await js('chat.model')],['anthropic','open','anthropic:c']);
 check('The star that flew is gone',await js("document.querySelectorAll('.model-star-flight').length"),0);
 check('A star says what it does',await js(`(s=>[s.getAttribute('aria-pressed'),s.getAttribute('aria-label')===I18n.t('model.favorite.remove')])(document.querySelector('${star('anthropic:d')}'))`),['true',true]);
 await press(service('openai'));await press(star('openai:a'));await press(service('openrouter'));await press('.model-row.is-company');const inner=await js("modelStage.rows.find(row=>row.classList.contains('is-sub')).dataset.model");await press(star(inner));
 await press(service('*'));now=await state();check('The list keeps the order chosen, models of every service together',now.rows,['anthropic:d','openai:a',inner]);
 check('and says whose each is',await js("modelStage.rows.map(row=>row.querySelector('.model-from')?.textContent)"),await js(`['anthropic','openai','openrouter'].map(id=>modelStage.providerLabel(id))`));await shot('favorites');
 await press(star('openai:a'));now=await state();check('A star pressed in the list takes the model out of it',[now.rows,now.at],[['anthropic:d',inner],'*']);
 await close();await open();check('With another model in use the picker opens on its own service',(await state()).at,'anthropic');
 await js("modelStage.selectProvider('*');modelStage.pick(modelStage.rows[0]);0");for(let k=0;k<80&&await js('modelStage.state')!=='closed';k++)await wait(50);check('A model is taken from the list',await js('chat.model'),'anthropic:d');
 await open();check('and the picker opens on the list then',(await state()).at,'*');
 for(const key of ['g','a','m'])await js(`modelStage.root.dispatchEvent(new KeyboardEvent('keydown',{key:'${key}'}));0`);check('Letters typed find the model',await js("modelStage.focused.dataset.find.includes('gam')"));await close();
 await js("settings.keys.anthropic='';settings.changed();0");check('A service away hides its models and forgets none',await js('[settings.favorites.map(model=>model.id),settings.favoriteIds()]'),[[inner],['anthropic:d',inner]]);
 await js("settings.keys.anthropic='fixture-only';settings.changed();settings.show('anthropic:d');0");
 win.setContentSize(620,760);await wait(300);await open();check('In a narrow window the list is there too',[await js('modelStage.compact'),(await state()).at],[true,'*']);await shot('narrow');
 await press(star(inner));await press(star('anthropic:d'));now=await state();check('The last one let go, the list goes and its service is shown',[now.kept,now.list,now.shown,now.at],[[],SERVICES,SERVICES,'anthropic']);
 await js("localStorage.setItem('openghost.models.favorites','{broken');0");check('A record gone bad is an empty list',await js('settings.favoriteIds()'),[]);await close();
 // The names are set tight, so the last letter reaches past its box: it is drawn whole all the same (styles.css, .model-name).
 // Drawn with the cut and without any, a name looks the same; cut at its box, as it once was, it does not. (The blurred ghost behind stirs by some ten levels, a cut
 // edge is over forty.)
 win.setContentSize(1200,860);await js("(()=>{const m=(id,name)=>({id:'anthropic:'+id,api:id,provider:'anthropic',name,context:400000,efforts:['low','high'],defaultEffort:'high',thinking:'levels',tools:true,vision:true});settings.catalog.anthropic=[m('d','Grok 4.7'),m('e','Grok 4.6'),m('f','Grok 4.5'),m('g','Berry May'),m('h','Long '+'name of a model '.repeat(8))];settings.changed();settings.show('anthropic:d')})()");await wait(300);await open();
 const same=(a,b,boxes)=>boxes.map(box=>{const scale=a.getSize().width/1200,at=Object.fromEntries(Object.entries(box).map(([k,v])=>[k,Math.round(v*scale)])),p=a.crop(at).toBitmap(),q=b.crop(at).toBitmap();return p.every((v,k)=>Math.abs(v-q[k])<24)});
 const drawn=async(which,rule,boxes)=>{await js(`(s=>{s.id='probe';s.textContent='*{transition:none!important}.model-picker-shell *{text-shadow:none!important}${which}{${rule}}';document.querySelector('#probe')?.remove();document.head.append(s)})(document.createElement('style'));new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))`);let last=null;for(let k=0;k<8;k++){await wait(100);const now=await wc.capturePage();if(last&&same(now,last,boxes).every(Boolean))return now;last=now}return last};
 for(const [what,which,rows] of [['model','.model-name','.model-row:not([data-model="anthropic:h"]) .model-name'],['service','.model-prov-name','.model-prov-name']]){
  const boxes=await js(`[...document.querySelectorAll('${rows}')].map(el=>{const b=el.getBoundingClientRect();return{x:Math.floor(b.right)-4,y:Math.floor(b.top)-4,width:12,height:Math.ceil(b.height)+10}})`);
  const kept=await drawn(which,'',boxes),free=await drawn(which,'overflow:visible!important',boxes),shut=await drawn(which,'overflow:hidden!important',boxes);
  const whole=same(kept,free,boxes);check(`The name of a ${what} is drawn whole to its last letter`,[whole.length>2,whole.every(Boolean)],[true,true]);check(`and the check can tell a cut one (${what})`,same(shut,free,boxes).some(one=>!one));
 }
 check('A name there is no room for still ends in dots',await js(`(el=>[el.scrollWidth>el.clientWidth,getComputedStyle(el).textOverflow,el.closest('.model-row').getBoundingClientRect().right<=el.closest('.model-slot').parentElement.getBoundingClientRect().right])(document.querySelector('.model-row[data-model="anthropic:h"] .model-name'))`),[true,'ellipsis',true]);await js("document.querySelector('#probe')?.remove();0");await shot('names');await close();
 // Quick Chat with many providers scrolled horizontally: starring reveals Favorites and keeps the flying star strictly inside the card.
 quick.show();
 let qw=null;for(let k=0;k<200;k++){qw=quick.window;if(qw&&!qw.isDestroyed()&&!qw.webContents.isLoading()&&qw.isVisible())break;await wait(50)}
 const qjs=code=>qw.webContents.executeJavaScript(code);
 for(let k=0;k<200&&!await qjs("typeof quickChat!=='undefined'&&typeof settings!=='undefined'&&quickChat.open").catch(()=>false);k++)await wait(50);
 await wait(650);
 await qjs(`(()=>{const m=(p,id,name)=>({id:p+':'+id,api:id,provider:p,name,context:200000,efforts:['low','high'],defaultEffort:'high',thinking:'levels',tools:true,vision:true});
  for(const p of ['openai','anthropic','deepseek','openrouter','local','huggingface','gemini']){settings.keys[p]='fixture-only';settings.catalog[p]=[m(p,'m1',p.toUpperCase()+' One'),m(p,'m2',p.toUpperCase()+' Two')]}
  settings.freshen=()=>{};localStorage.removeItem('openghost.models.favorites');settings.model='local:m1';settings.changed();quickChat.chat.setModel('local:m1');
  window.__flights=[];const orig=Element.prototype.animate;Element.prototype.animate=function(f,o){if(this.classList?.contains('model-star-flight'))window.__flights.push(f.map(x=>x.transform));return orig.call(this,f,o)};
  quickChat.models.open()})()`);
 await wait(700);
 const checkQuickFlight=async(label,clickCode)=>{
  await qjs('window.__flights=[];0');
  const start=await qjs('(()=>({card:quickChat.dialog.getBoundingClientRect().toJSON(),scrollLeft:quickChat.models.provWheel.scrollLeft}))()');
  await qjs(clickCode);
  await wait(850);
  const res=await qjs(`(()=>{const ms=quickChat.models,w=ms.provWheel.getBoundingClientRect(),fav=ms.provWheel.querySelector('.model-prov-row.is-favorites'),fr=fav?.getBoundingClientRect(),sr=fav?.querySelector('svg')?.getBoundingClientRect();
   return{scrollLeft:Math.round(ms.provWheel.scrollLeft),favVisible:!!(fr&&fr.left>=w.left-1&&fr.right<=w.right+1),goal:sr?{x:sr.left+sr.width/2,y:sr.top+sr.height/2}:null,flights:window.__flights,lingering:ms.root.querySelectorAll('.model-star-flight').length}})()`);
  const pts=(res.flights[0]||[]).map(t=>{const m=/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(t||''),s=/scale\(([-\d.]+)\)/.exec(t||'');return m?{x:+m[1],y:+m[2],r:11*(s?+s[1]:1)}:null}).filter(Boolean);
  const inside=pts.length>2&&pts.every(p=>p.x-p.r>=start.card.left-1&&p.x+p.r<=start.card.right+1&&p.y-p.r>=start.card.top-1&&p.y+p.r<=start.card.bottom+1);
  const land=pts[pts.length-1],hit=!!(land&&res.goal&&Math.abs(land.x-res.goal.x)<=2.5&&Math.abs(land.y-res.goal.y)<=2.5);
  check(label,[start.scrollLeft>100,res.scrollLeft===0,res.favVisible,inside,hit,res.lingering===0],[true,true,true,true,true,true]);
 };
 await checkQuickFlight('Quick Chat 1st star while scrolled reveals Favorites and stays inside card',"quickChat.models.root.querySelector('.model-row[data-model=\"local:m1\"] .model-row-star').click();0");
 await qjs("quickChat.models.selectProvider('gemini',{animate:false});0");await wait(200);
 await checkQuickFlight('Quick Chat 2nd star while scrolled reveals Favorites and stays inside card',"quickChat.models.root.querySelector('.model-row[data-model=\"gemini:m1\"] .model-row-star').click();0");
 await qjs('quickChat.models.cancel();0');
 check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
