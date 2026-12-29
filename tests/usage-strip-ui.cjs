'use strict';
// The sidebar's foot in the real app: beside the gear stands the usage of the service the chat on screen works with
// (usage-button.js, fed by usage-peek.js): its mark in a gauge, the nearest limit and when it starts over, its money, or
// today's tokens; the others stand after it. Nothing in it is cut off in any language, in a narrow sidebar or a wide one.
// Run: npm run test:usage-strip-ui (OG_LANGS=fr,ru for some of the languages only)
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-usage-strip-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,errors:report.errors.slice(0,4),error:error?String(error.stack||error).slice(0,700):null},null,1));app.exit(error||report.failed.length?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Usage strip check timeout')),110000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
app.on('browser-window-created',(_event,win)=>win.webContents.on('console-message',event=>{if(event.level==='error'&&!/ERR_|40[0-9]|ResizeObserver loop/.test(event.message))report.errors.push(event.message.slice(0,200))}));
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,860);win.showInactive();const wc=win.webContents,js=code=>wc.executeJavaScript(code);
 const check=(name,value,detail='')=>{report.checks.push(name);if(!value)report.failed.push(name+' '+JSON.stringify(detail).slice(0,400))};
 const ready=async()=>{for(let k=0;k<300&&!await js("typeof usagePeek!=='undefined'&&typeof settings!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);await js("document.querySelector('.tour-skip')?.click();0")};
 const shot=async name=>{if(!process.env.OUT)return;const rect=await js("(()=>{const box=document.querySelector('.sidebar').getBoundingClientRect(),height=Math.min(560,innerHeight);return{x:0,y:Math.round(innerHeight-height),width:Math.round(box.right+14),height}})()");fs.writeFileSync(path.join(output,name+'.png'),(await wc.capturePage(rect)).toPNG())};
 const fill=()=>js(`(async()=>{await Usage.ready;const m=(p,id)=>({id:p+':'+id,api:id,provider:p,name:id,context:400000,efforts:['low','high'],defaultEffort:'high',thinking:'levels',tools:true,vision:true});
  usagePeek.refresh=()=>{};settings.account={connected:true};for(const p of ['anthropic','openrouter','deepseek','opencode-go']){settings.keys[p]='k';settings.catalog[p]=[m(p,'x')]}settings.catalog.chatgpt=[m('chatgpt','x')];
  const d=new Date(),pad=n=>String(n).padStart(2,'0');Usage.data.days={[d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())]:{'anthropic|x':[310000,0,0,4000,3],'chatgpt|x':[900000,0,0,9000,9]}};
  usagePeek.limits={data:{plan:'plus',windows:[{seconds:18000,used:62,resets:Date.now()+8040000},{seconds:604800,used:34,resets:Date.now()+320000000}],models:[],credits:null}};
  usagePeek.go={data:{windows:[{seconds:18000,used:91,resets:Date.now()+2400000}]}};usagePeek.balance={data:[{total:4.2,currency:'USD'}]};usagePeek.credits={data:{free:false,left:12.4,spent:3}};settings.changed();0})()`);
 const turn=provider=>js(`(()=>{const id='${provider}:x';if(chat.active.record)chat.library.update(chat.active.id,{model:id});else chat.active.model=id;settings.setModel(id);syncAll();0})()`);
 const say=()=>js("(()=>{const el=document.querySelector('.usage-strip'),main=el.querySelector('.is-main');return{value:el.querySelector('b').textContent,about:el.querySelector('.usage-say span').textContent,used:Number(main.style.getPropertyValue('--used')),kind:main.className,logo:!!main.querySelector('.usage-ring-logo svg'),others:[...el.querySelectorAll('.usage-rest .usage-ring')].length,label:el.getAttribute('aria-label')}})()");
 const cut=()=>js("[...document.querySelectorAll('.usage-strip b,.usage-strip .usage-say span,.usage-peek .peek-name,.usage-peek .peek-fact-value,.usage-peek .peek-limit-name')].filter(el=>el.offsetParent&&el.scrollWidth>el.clientWidth+1).map(el=>el.textContent)");
 await ready();await fill();
 await turn('chatgpt');let now=await say();
 check('A plan shows its nearest limit, how long until it starts over, and its mark',now.value==='62%'&&/2/.test(now.about)&&/14/.test(now.about)&&Math.abs(now.used-0.62)<0.01&&now.logo,now);
 check('The other services stand after it',now.others===3,now);
 await turn('opencode-go');now=await say();check('The strip goes with the chat\'s service, and a limit nearly used up says so',now.value==='91%'&&/is-high/.test(now.kind),now);
 await turn('openrouter');now=await say();check('A key shows what is left on it',/12[.,]40/.test(now.value)&&/is-plain/.test(now.kind),now);
 await turn('anthropic');now=await say();check('A service that tells nothing shows today\'s tokens',/314/.test(now.value),now);
 await js("usagePeek.limits.data.windows[0].resets=Date.now()-1000;0");await turn('chatgpt');now=await say();check('A limit that has started over since is not shown as it was',now.value==='34%',now);
 await js("usagePeek.limits.data.windows[0].resets=Date.now()+8040000;usagePeek.sum();0");
 // Every part goes one way to its place and stays there: nothing turns back, and nothing moves once it is in.
 const moves=await js(`(async()=>{document.querySelector('.usage-strip').click();const bars=[...document.querySelectorAll('.peek-bar u')],seen=[],start=performance.now();
  await new Promise(done=>{const look=()=>{seen.push({t:performance.now()-start,bars:bars.map(el=>new DOMMatrix(getComputedStyle(el).transform).m42),pane:new DOMMatrix(getComputedStyle(usagePeek.root).transform).m42,heights:bars.map(el=>el.offsetHeight).join()});performance.now()-start<2000?requestAnimationFrame(look):done()};look()});
  const back=pick=>seen.some((one,k)=>k&&pick(one)>pick(seen[k-1])+0.02);
  return{frames:seen.length,bars:bars.some((_,k)=>back(one=>one.bars[k])),pane:back(one=>one.pane),heights:new Set(seen.map(one=>one.heights)).size,late:new Set(seen.filter(one=>one.t>1300).map(one=>JSON.stringify([one.bars,one.pane]))).size}})()`);
 check('The panel and its days come to their places without a twitch',moves.frames>20&&!moves.bars&&!moves.pane&&moves.heights===1&&moves.late===1,moves);
 check('A press opens the panel, over the button that stays',await js("usagePeek.state==='open'&&getComputedStyle(document.querySelector('.usage-strip')).opacity==='1'&&document.querySelector('.usage-strip').getAttribute('aria-expanded')==='true'&&usagePeek.root.getBoundingClientRect().bottom<=document.querySelector('.usage-strip').getBoundingClientRect().top"));
 check('Every service in it has its mark',await js("[...document.querySelectorAll('.usage-peek .peek-provider')].length===5&&[...document.querySelectorAll('.usage-peek .peek-provider')].every(el=>el.querySelector('.peek-logo svg'))"));
 await js("document.querySelector('.usage-strip').click();0");for(let k=0;k<40&&await js("usagePeek.state")!=='closed';k++)await wait(50);check('Another press closes it',await js("usagePeek.state==='closed'"),await js('usagePeek.state'));
 await js("document.querySelector('.sidebar-settings').button.click();0");await wait(500);check('The gear alone opens the settings, and says what it is',await js("settings.dialog.open!==false&&!!document.querySelector('.sidebar-settings').button.getAttribute('aria-label')&&!document.querySelector('.sidebar-settings').textContent.trim()"));
 await js("settings.close?.();0");
 for(const lang of (process.env.OG_LANGS||'fr,pt,it,uk,zh,en,ru').split(',')){
  await js(`localStorage.setItem('openghost.lang','${lang}');0`);wc.reload();await wait(700);await ready();await fill();
  for(const [name,width] of [['narrow',1200],['wide',1900]]){
   win.setContentSize(width,860);await wait(120);await turn('chatgpt');await js("usagePeek.open();0");await wait(name==='wide'||lang==='fr'?350:200);
   const lost=await cut();await js("document.querySelector('.peek-day b').textContent=new Intl.NumberFormat(I18n.lang,{notation:'compact',maximumFractionDigits:0}).format(888000);0");if(await js("(()=>{const range=document.createRange();range.selectNodeContents(document.querySelector('.peek-day b'));return range.getBoundingClientRect().right>document.querySelector('.peek-week').getBoundingClientRect().left})()"))lost.push('the day over the week');check(`${lang}, ${name}: nothing is cut off`,!lost.length,lost);if(['ru','fr'].includes(lang))await wait(700),await shot(lang+'-'+name);await js("usagePeek.close({instant:true});0");
  }
 }
 check('No error in the page',!report.errors.length,report.errors);
 finish();
});
