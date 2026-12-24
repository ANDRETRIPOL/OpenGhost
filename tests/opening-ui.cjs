'use strict';
// The opening (splash.js): each of its sentences in every language, with the marks at another place in each line and
// nothing out of the window; the drawings of an idea and the makers' own marks, one of Anthropic's three; never the same
// sentence or the same mark twice running; and the way it ends, in the empty chat with nothing of it left.
// Run: npm run test:opening-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-opening-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Opening check timeout')),100000);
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
 for(let k=0;k<150&&!await js("typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 await wait(300);
 await wait(500);
 const held=at=>js(`new Promise((done,fail)=>{const from=performance.now(),look=()=>{const splash=document.querySelector('.splash'),all=splash?.getAnimations({subtree:true})||[];if(all.length<12){if(performance.now()-from>9000)fail(Error('no opening'));else setTimeout(look,10);return}for(const a of all){a.pause();a.currentTime=${at}}setTimeout(()=>done([...document.querySelectorAll('.splash-line')].map((line,k)=>{const box=e=>e.getBoundingClientRect(),slot=box(line.querySelector('.splash-slot')),[a,b]=[...line.querySelectorAll('.splash-side')].map(box),em=parseFloat(getComputedStyle(line).fontSize),mark=k===2?box(document.querySelector('.splash-fly')):slot;return {text:[...line.querySelectorAll('.splash-side')].map(e=>e.textContent).join('|'),at:(slot.left+slot.width/2-innerWidth/2)/em,left:box(line).left,right:innerWidth-box(line).right,clear:(!a.width||mark.left>a.right)&&(!b.width||mark.right<b.left),off:Math.hypot(mark.left+mark.width/2-slot.left-slot.width/2,mark.top+mark.height/2-slot.top-slot.height/2),names:[...line.querySelectorAll('.splash-mark')].map(m=>m.dataset.mark),drawn:[...line.querySelectorAll('.splash-mark')].every(m=>{const i=m.querySelector('img'),p=[...m.querySelectorAll('path')];return i?i.complete&&i.naturalWidth>0:p.length?p.every(e=>e.getTotalLength()>0):getComputedStyle(m).maskImage.includes('.svg')})}})),60)};look()})`);
 const starts=[],said=[],THREE=['claude','claude-app','anthropic'],IDEAS=['note','rocket','house','plant'],drew=[];
 // The words of a language: each sentence is three lines with one place for a mark in each.
 const words=lang=>Object.fromEntries([...fs.readFileSync(path.join(root,lang==='en'?'i18n.js':`i18n-${lang}.js`),'utf8').matchAll(/'splash\.(\w+)': '([^']*)'/g)].map(m=>[m[1],m[2].split('\\n')]));
 const LANGS=['en','ru','uk','fr','it','pt','zh'],NAMES=Object.keys(words('en'));check('Seven sentences',NAMES.length,7);
 for(const lang of LANGS){const all=words(lang);check(lang+': every sentence is there, a mark in each of its three lines',NAMES.filter(name=>all[name]?.length!==3||all[name].some(line=>line.split('{mark}').length!==2)),[]);
  check(lang+': in no sentence do the marks stand in a column',await js(`(all=>{const box=document.createElement('div');box.className='splash-lines';box.style.cssText='position:fixed;font-size:100px;width:1600px;visibility:hidden';document.body.append(box);const bad=[];for(const [name,lines] of Object.entries(all)){box.replaceChildren(...lines.map(text=>{const [a,b]=text.split('{mark}'),line=document.createElement('span');line.className='splash-line';for(const [c,t] of [['splash-side',a.trim()],['splash-slot'+(a.trim()?'':' is-first')+(b.trim()?'':' is-last'),''],['splash-side',b.trim()]]){const e=document.createElement('span');e.className=c;e.textContent=t;line.append(e)}return line}));const at=[...box.children].map(l=>{const s=l.children[1].getBoundingClientRect();return (s.left+s.width/2)/100});if(Math.abs(at[0]-at[1])<1||Math.abs(at[1]-at[2])<1)bad.push(name+' '+at.map(x=>x.toFixed(1)))}box.remove();return bad})(${JSON.stringify(all)})`),[])}
 const which=(lang,lines)=>NAMES.find(name=>words(lang)[name].map(line=>line.split('{mark}').map(side=>side.trim()).join('|')).join('/')===lines.map(l=>l.text).join('/'));
 const start=async(lang,size)=>{win.setContentSize(...size);await js("localStorage.setItem('openghost.lang','"+lang+"');0");wc.reload();await wait(250);const lines=await held(1500);starts.push(lines[1].names[1]);said.push(which(lang,lines)||'?');drew.push(lines[0].names.join(' '));return lines};
 for(const [lang,size] of [['en',[1200,860]],['ru',[1200,860]],['uk',[900,620]],['fr',[760,560]],['it',[1600,900]],['pt',[1000,1100]],['zh',[1200,860]],['ru',[700,900]]]){
  const lines=await start(lang,size),name=lang+' '+size.join('x');await shot(lang+'-'+size[0]);
  check(name+': the marks do not stand in a column',Math.abs(lines[0].at-lines[1].at)>1&&Math.abs(lines[1].at-lines[2].at)>1);
  check(name+': all of it is in the window',lines.every(l=>l.left>=8&&l.right>=8));
  check(name+': every mark is in its place between the words',lines.every(l=>l.clear&&l.off<1.5));
  check(name+': no word is left out',NAMES.includes(said.at(-1)));
  check(name+': the marks are drawn, and only those chosen',lines.every(l=>l.drawn)&&lines[0].names.length===3&&lines[0].names[0]==='scribble'&&new Set(lines[0].names).size===3&&lines[0].names.slice(1).every(n=>IDEAS.includes(n))&&lines[1].names.length===2&&lines[1].names[0]==='huggingface'&&THREE.includes(lines[1].names[1]));
 }
 for(let k=0;k<4;k++)await start('en',[1200,860]);
 check('Never the same mark of Anthropic twice running',starts.filter((name,k)=>name===starts[k-1]),[]);
 check('Never the same sentence twice running',said.filter((name,k)=>name===said[k-1]),[]);
 check('Never the same drawings twice running',drew.filter((name,k)=>name===drew[k-1]),[]);
 check('and each of the three marks is met',[...new Set(starts)].sort(),[...THREE].sort());
 // The ground is the Ghost theme's, whatever a person has picked; the chat keeps theirs.
 const ground=async(theme,look)=>{await js(`localStorage.setItem('openghost.theme','${theme}');localStorage.setItem('openghost.look',${JSON.stringify(JSON.stringify(look))});0`);await start('ru',[1200,860]);await shot('ground-'+(look.dark?'own-':'')+theme);return js("(()=>{const g=getComputedStyle(document.querySelector('.splash-bg')),r=getComputedStyle(document.documentElement);return {ground:g.backgroundColor,texture:g.backgroundImage.includes('url'),eye:getComputedStyle(document.querySelector('.splash ghost-thinking')).getPropertyValue('--ghost-eye').trim(),chat:r.getPropertyValue('--chat-bg').trim(),grain:r.getPropertyValue('--chat-texture').includes('url')}})()")};
 const wild={dark:{bubble:'raspberry',ground:'wine',texture:'stock'},light:{bubble:'emerald',ground:'mint',texture:'stock'}};
 const brand=await ground('brand',{});check('On the Ghost theme it is the chat\'s own ground',[brand.ground===brand.chat,brand.grain],[true,true]);
 for(const theme of ['dark','light']){
  const own=await ground(theme,wild),plain=await ground(theme,{});
  check(theme+': the opening is on Ghost\'s ground with its grain',[own.ground,own.eye,own.texture],[plain.ground,own.ground,true]);
  check(theme+': and not on the person\'s own',[own.ground===own.chat,plain.ground===plain.chat,own.chat===plain.chat],[false,false,false]);
  if(own.texture===brand.texture&&own.ground===brand.ground)report.same=theme;
 }
 check('Light or dark, one of them is the ground of Ghost itself',!!report.same);
 // Played to its end.
 await js("localStorage.setItem('openghost.lang','ru');0");wc.reload();await wait(200);
 const took=await js("new Promise(done=>{let from=0;const look=()=>{if(!from&&document.querySelector('.splash')?.getAnimations({subtree:true}).length>12)from=performance.now();if(from&&!document.documentElement.classList.contains('is-splash'))done(Math.round(performance.now()-from));else setTimeout(look,10)};look()})");
 report.took=took;check('It is over in five seconds '+took,took>3000&&took<5000);await wait(200);await shot('end');
 check('Nothing of it is left, and the ghost is in the empty chat',await js("[!!document.querySelector('.splash'),getComputedStyle(document.querySelector('.app')).opacity,getComputedStyle(document.querySelector('.welcome')).visibility,document.querySelectorAll('.app,.welcome').length,document.querySelector('.app').getAnimations().length]"),[false,'1','visible',2,0]);
 check('nor of its ground',await js("document.documentElement.style.getPropertyValue('--opening-bg')+document.documentElement.style.getPropertyValue('--opening-texture')"),'');
 check('No tour follows it',await js("!!document.querySelector('.tour')"),false);
 check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
