'use strict';
// The number in the disc of the notes' and the routines' buttons stands in its middle: measured by its ink on the
// screen, at the usual scales. Run: npm run test:figures-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-figures-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Figures check timeout')),60000);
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
 const lum=p=>p[0]*.11+p[1]*.59+p[2]*.3,base=await js('devicePixelRatio')/wc.getZoomFactor();report.worst=0;
 for(const button of ['.notes-toggle','.routines-pill'])for(const theme of ['dark','light'])for(const scale of [1,1.25,1.5,2]){
  await js(`Theme.set('${theme}').then(()=>0)`);for(let k=0;k<60&&await js('Theme.moving');k++)await wait(50);wc.setZoomFactor(scale/base);await wait(600);
  for(const n of ['1','4','6','8','27']){
   const r=await js(`(()=>{const b=document.querySelector('.main ${button}');b.hidden=false;b.classList.add('has-count');b.classList.remove('is-away');for(const o of document.querySelectorAll('.main :is(.notes-toggle,.routines-pill)'))if(o!==b)o.hidden=true;const c=b.querySelector('[class$=-count]');c.hidden=false;c.textContent='${n}';Figures.center(c);const r=c.getBoundingClientRect();return [r.x,r.y,r.width,r.height,devicePixelRatio]})()`);await wait(70);
   const im=await wc.capturePage(),d=r[4],W=im.getSize().width,bm=im.toBitmap(),px=(x,y)=>{const i=(y*W+x)*4;return lum([bm[i],bm[i+1],bm[i+2]])},[x0,y0]=[r[0]*d,r[1]*d],[x1,y1]=[x0+r[2]*d,y0+r[3]*d],bg=px(Math.round((x0+x1)/2),Math.round(y0+3*d)),cols={},rows={};
   for(let y=Math.ceil(y0+4*d);y<y1-4*d;y++)for(let x=Math.ceil(x0+4*d);x<x1-4*d;x++){const v=Math.min(1,Math.abs(px(x,y)-bg)/200);if(v>.12){cols[x]=Math.max(cols[x]||0,v);rows[y]=Math.max(rows[y]||0,v)}}
   const middle=o=>{const k=Object.keys(o).map(Number).sort((a,b)=>a-b),top=Math.max(...Object.values(o));return (k[0]+1-o[k[0]]/top+k.at(-1)+o[k.at(-1)]/top)/2},dx=(middle(cols)-(x0+x1)/2)/d,dy=(middle(rows)-(y0+y1)/2)/d;
   // A 1 is left out from side to side: it is set by its stem, not by its edges.
   report.worst=Math.max(report.worst,Math.abs(dy),n==='1'?0:Math.abs(dx));check(`${button} ${theme} ${scale*100}%: ${n}`,[n==='1'||Math.abs(dx)<.45,Math.abs(dy)<.5]  ,[true,true]);if(report.failed.length)console.log(button,theme,scale,n,dx.toFixed(2),dy.toFixed(2));
  }}
 console.log('worst',report.worst.toFixed(2));wc.setZoomFactor(1);check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
