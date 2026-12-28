'use strict';
const fs=require('node:fs/promises');
const crypto=require('node:crypto');
const {Worker}=require('node:worker_threads');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {ready,validate,PACKS,ASSETS,catalog,MAX_SAMPLES}=require('./tinyasr-engine');
const GH='https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b/web/';
const HF='https://huggingface.co/TelegramMessenger/TinyASR/resolve/7a22af6ecb5b28aab96afb92be6b528b079a4d7d/models/';
function register({fromApp,electron=require('electron'),root=path.join(__dirname,'..'),workerFactory=(file,options)=>new Worker(file,options)}) {
 const {ipcMain,app,session,net}=electron;
 const assetRoot=path.join(root,'vendor','tinyasr');
 const localPage=pathToFileURL(path.join(root,'index.html')).href;
 const trusted=(e)=>fromApp(e)&&e.senderFrame===e.sender.mainFrame&&e.senderFrame.url===localPage;
 const modelDir=()=>path.join(app.getPath('userData'),'dictation-models');
 const armed=new Map(),watched=new WeakSet();let worker=null,job=null,seq=0,live=null,download=null;
 const allowMedia=(contents,type)=>!!contents&&contents.getURL()===localPage&&type==='audio'&&(armed.get(contents.id)||0)>Date.now();
 function permissions(){
  const ses=session.defaultSession;
  ses.setPermissionCheckHandler((contents,permission,_origin,details)=>permission==='media'?allowMedia(contents,details?.mediaType)&&details?.isMainFrame!==false:true);
  ses.setPermissionRequestHandler((contents,permission,reply,details)=>reply(permission==='media'?details?.isMainFrame!==false&&Array.isArray(details?.mediaTypes)&&details.mediaTypes.length===1&&allowMedia(contents,details.mediaTypes[0]):true));
 }
 function stopWorker(reason){
  const old=worker;worker=null;live=null;if(old)old.terminate().catch(()=>{});
  if(job){const j=job;job=null;clearTimeout(j.timer);j.resolve({ok:false,error:reason});}
 }
 function getWorker(){
  if(worker)return worker;
  const w=workerFactory(path.join(__dirname,'tinyasr-engine.js'),{workerData:{dir:assetRoot,modelDir:modelDir()}});worker=w;
  w.on('message',r=>{if(worker!==w||!job||r.id!==job.id)return;const j=job;job=null;clearTimeout(j.timer);w.unref();j.resolve(r.ok?{ok:true,text:r.text}:{ok:false,error:r.error});});
  w.on('error',()=>{if(worker===w)stopWorker('engine_error');});
  w.on('exit',()=>{if(worker===w)stopWorker('engine_stopped');});
  return w;
 }
 function invoke(e,op,payload={}){
  if(job)return Promise.resolve({ok:false,error:'engine_busy'});
  return new Promise(resolve=>{
   try{
    const w=getWorker(),id=++seq,timer=setTimeout(()=>stopWorker('recognition_timeout'),90000);
    w.ref();job={id,owner:e.sender.id,resolve,timer};w.postMessage({id,op,...payload},payload.pcm?[payload.pcm.buffer]:[]);
   }catch{stopWorker('engine_error');resolve({ok:false,error:'engine_error'});}
  });
 }
 ipcMain.handle('dictation:ready',e=>trusted(e)&&ready(assetRoot,'auto',modelDir()));
 ipcMain.handle('dictation:catalog',e=>trusted(e)?catalog(assetRoot,modelDir()):[]);
 // Downloads are explicit settings actions. No runtime/model files are shipped in
 // the installer; all artifacts are pinned and checked before becoming usable.
 async function installFiles(e,key,files){
  if(download)return {ok:false,error:'download_busy'};
  const controller=new AbortController();download=controller;
  const timer=setTimeout(()=>controller.abort(),300000);
  const bytes=files.reduce((sum,f)=>sum+f.bytes,0);let completed=0,temp;
  const notify=received=>{if(!e.sender.isDestroyed())e.sender.send('dictation:download-progress',{file:key,received,total:bytes});};
  try{
   await fs.mkdir(modelDir(),{recursive:true});
   for(const file of files){
    const dest=path.join(modelDir(),file.name),current=await fs.readFile(dest).catch(()=>null);
    if(current&&current.length===file.bytes&&crypto.createHash('sha256').update(current).digest('hex')===file.sha256){completed+=file.bytes;notify(completed);continue;}
    const r=await net.fetch(file.url,{signal:controller.signal});
    if(!r.ok||!r.body)throw Error('download_failed');
    const parts=[];let total=0;
    for await(const part of r.body){total+=part.byteLength;if(total>file.bytes)throw Error('size_mismatch');parts.push(Buffer.from(part));notify(completed+total);}
    const data=Buffer.concat(parts,total);
    if(total!==file.bytes||crypto.createHash('sha256').update(data).digest('hex')!==file.sha256)throw Error('hash_mismatch');
    temp=dest+'.part';await fs.writeFile(temp,data,{mode:0o600});await fs.rename(temp,dest);temp=null;completed+=total;notify(completed);
   }
   return {ok:true};
  }catch{return {ok:false,error:'download_failed_or_hash_mismatch'};}
  finally{clearTimeout(timer);download=null;if(temp)await fs.unlink(temp).catch(()=>{});}
 }
 const packFile=p=>({name:p.file,url:HF+encodeURIComponent(p.file),bytes:p.bytes,sha256:p.sha256});
 ipcMain.handle('dictation:setup',async e=>{
  if(!trusted(e))return {ok:false,error:'not_allowed'};
  if(ready(assetRoot,'auto',modelDir()))return {ok:true};
  const assets=Object.entries(ASSETS).map(([name,[sha256,bytes]])=>({name,sha256,bytes,url:(name==='tinyasr.wasm'?GH:HF)+encodeURIComponent(name)}));
  const pack=PACKS.find(p=>p.file==='en-ru-uk.tzf.gz');
  return installFiles(e,'setup',[...assets,packFile(pack)]);
 });
 ipcMain.handle('dictation:download',async(e,file)=>{
  if(!trusted(e))return {ok:false,error:'not_allowed'};
  const pack=PACKS.find(p=>p.file===file);
  if(!pack)return {ok:false,error:'unknown_pack'};
  if(!ready(assetRoot,'auto',modelDir()))return {ok:false,error:'setup_required'};
  if(catalog(assetRoot,modelDir()).find(p=>p.file===file)?.installed)return {ok:true};
  return installFiles(e,file,[packFile(pack)]);
 });
 ipcMain.handle('dictation:arm',(e,lang='auto')=>{
  if(!trusted(e)||!ready(assetRoot,lang,modelDir()))return false;
  armed.set(e.sender.id,Date.now()+140000);
  if(!watched.has(e.sender)){watched.add(e.sender);const id=e.sender.id;e.sender.once('destroyed',()=>{armed.delete(id);if(job?.owner===id||live?.owner===id)stopWorker('cancelled');});}
  return true;
 });
 ipcMain.handle('dictation:disarm',e=>{if(trusted(e))armed.delete(e.sender.id);return true;});
 ipcMain.handle('dictation:cancel',e=>{if(!trusted(e))return false;armed.delete(e.sender.id);if(job?.owner===e.sender.id||live?.owner===e.sender.id)stopWorker('cancelled');return true;});
 ipcMain.handle('dictation:recognize',(e,pcm,lang)=>{
  if(!trusted(e))return {ok:false,error:'not_allowed'};
  try{validate(pcm,lang);}catch{return {ok:false,error:'invalid_audio'};}
  if(job||live)return {ok:false,error:'engine_busy'};
  if(!ready(assetRoot,lang,modelDir()))return {ok:false,error:'model_missing'};
  return invoke(e,'batch',{pcm,lang});
 });
 ipcMain.handle('dictation:stream-start',async(e,lang)=>{
  if(!trusted(e)||!(armed.get(e.sender.id)>Date.now()))return {ok:false,error:'not_allowed'};
  if(job||live||!ready(assetRoot,lang,modelDir()))return {ok:false,error:'engine_busy_or_model_missing'};
  live={owner:e.sender.id,lang,total:0};
  const r=await invoke(e,'start',{lang});if(!r.ok)live=null;return r;
 });
 ipcMain.handle('dictation:stream-push',(e,pcm)=>{
  if(!trusted(e)||live?.owner!==e.sender.id)return {ok:false,error:'not_allowed'};
  try{validate(pcm,live.lang);}catch{return {ok:false,error:'invalid_audio'};}
  if(pcm.length>48000||live.total+pcm.length>MAX_SAMPLES)return {ok:false,error:'audio_limit'};
  if(job)return {ok:false,error:'engine_busy'};
  live.total+=pcm.length;return invoke(e,'push',{pcm,lang:live.lang});
 });
 ipcMain.handle('dictation:stream-finish',async(e)=>{
  if(!trusted(e)||live?.owner!==e.sender.id)return {ok:false,error:'not_allowed'};
  if(job)return {ok:false,error:'engine_busy'};
  try{return await invoke(e,'finish');}finally{live=null;}
 });
 app.whenReady().then(permissions);
 app.on('before-quit',()=>{download?.abort();stopWorker('cancelled');});
}
module.exports={register};