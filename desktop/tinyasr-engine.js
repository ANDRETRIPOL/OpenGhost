'use strict';
// TinyASR offline engine. The workers read only pinned, local model assets.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const zlib=require('node:zlib');
const {performance}=require('node:perf_hooks');
const {parentPort,isMainThread,workerData}=require('node:worker_threads');
const PACKS=require('./tinyasr-packs.json');
const ASSETS={
 'tinylid.bin.gz':['40237963d6012b31ac8a62a3efe887f0a1a1a07ed6dd99bf0b3e48b739029876',3877996],
 'tinyasr.wasm':['feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7',885977],

 'silero_vad.onnx.gz':['4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',1936861],
 'tinypar.tpar.gz':['cc84c450dd4e4fd84932e09f1e4154cced22ce2026a2e949d26ceeca072a4d50',714826],
};
const ROOT=path.join(__dirname,'..','vendor','tinyasr');
const MAX_SAMPLES=16000*120;
const LANGS=new Set(PACKS.flatMap(p=>p.langs));
const packIndex=new Map(PACKS.map(p=>[p.file,p]));
const matchesSize=(dir,name,size)=>{try{return fs.statSync(path.join(dir,name)).size===size;}catch{return false;}};
function assetPath(dir,modelDir,file){
 const item=ASSETS[file];if(!item)return null;
 return [modelDir,dir].find(d=>d&&matchesSize(d,file,item[1]))||null;
}
function modelPath(dir,modelDir,file){
 const p=packIndex.get(file);if(!p)return null;
 return [modelDir,dir].find(d=>d&&matchesSize(d,file,p.bytes))||null;
}
function packFor(lang,dir=ROOT,modelDir=dir){return PACKS.find(p=>p.langs.includes(lang)&&modelPath(dir,modelDir,p.file))||null;}
function catalog(dir=ROOT,modelDir=dir){return PACKS.map(p=>({...p,installed:!!modelPath(dir,modelDir,p.file)}));}
function installedLanguages(dir=ROOT,modelDir=dir){return [...new Set(catalog(dir,modelDir).filter(p=>p.installed).flatMap(p=>p.langs))];}
function ready(dir=ROOT,lang='auto',modelDir=dir){return Object.keys(ASSETS).every(name=>!!assetPath(dir,modelDir,name))&&(lang==='auto'?installedLanguages(dir,modelDir).length>0:!!packFor(lang,dir,modelDir));}
function getAsset(dir,name,modelDir=dir){
 const item=ASSETS[name]||[packIndex.get(name)?.sha256,packIndex.get(name)?.bytes];
 const [hash,size]=item,location=ASSETS[name]?assetPath(dir,modelDir,name):modelPath(dir,modelDir,name);if(!location)throw Error('model_missing');const raw=fs.readFileSync(path.join(location,name));
 if(raw.length!==size||crypto.createHash('sha256').update(raw).digest('hex')!==hash)throw Error('TinyASR asset verification failed: '+name);
 return name.endsWith('.gz')?zlib.gunzipSync(raw,{maxOutputLength:128*1024*1024}):raw;
}
function wordsToText(words){
 let out='';
 for(const w of words){
  if(typeof w?.text!=='string')continue;
  if(w.text==='\n'||w.text==='\n\n'){out=out.trimEnd()+w.text;continue;}
  if(out&&!/\s$/.test(out)&&!w.join&&!/^[.,!?;:%…)\]}]/u.test(w.text))out+=' ';
  out+=w.text;
 }
 return out.trim();
}
function validate(pcm,lang){
 if(!(pcm instanceof Float32Array)||!pcm.length||pcm.length>MAX_SAMPLES)throw Error('invalid_audio');
 if(lang!=='auto'&&!LANGS.has(lang))throw Error('invalid_language');
 for(const v of pcm)if(!Number.isFinite(v)||Math.abs(v)>1.01)throw Error('invalid_audio');
}
function languageDetector(dir=ROOT,modelDir=dir){
 const bin=getAsset(dir,'tinyasr.wasm',modelDir),mod=new WebAssembly.Module(bin);
 const x=new WebAssembly.Instance(mod,{env:{now:()=>performance.now()/1000}}).exports;
 const bytes=()=>new Uint8Array(x.memory.buffer);
 function alloc(n){const p=x.tinylid_alloc(n);if(!p)throw Error('TinyLID allocation failed');return [p,n];}
 function put(b){const p=alloc(b.byteLength);bytes().set(b,p[0]);return p;}
 const free=p=>x.tinylid_dealloc(p[0],p[1]);
 const asset=put(getAsset(dir,'tinylid.bin.gz',modelDir));let model;
 try{model=x.tinylid_load(...asset);if(!model)throw Error('TinyLID load failed');}finally{free(asset);}
 const vad=put(getAsset(dir,'silero_vad.onnx.gz',modelDir));
 try{if(x.tinylid_set_vad(model,...vad)!==0)throw Error('TinyLID VAD failed');}finally{free(vad);}
 function detect(pcm,candidates,minSpeech=4000){
  validate(pcm,'auto');
  const audio=alloc(pcm.byteLength),speech=alloc(pcm.byteLength),langs=put(Buffer.from(candidates.join(',')+'\0')),out=alloc(32),prob=alloc(4);
  try{
   new Float32Array(x.memory.buffer,audio[0],pcm.length).set(pcm);
   const count=Number(x.tinylid_speech(model,audio[0],pcm.length,speech[0]));
   if(count<0)throw Error('TinyLID speech detection failed');
   if(count<minSpeech)return null;
   const rc=x.tinylid_detect(model,audio[0],pcm.length,langs[0],out[0],32,prob[0]);
   if(rc<0)throw Error('TinyLID language detection failed');
   if(rc===0)return null;
   const code=new TextDecoder().decode(bytes().subarray(out[0],out[0]+32)).split('\0')[0];
   if(!candidates.includes(code))throw Error('detected_language_not_installed');
   return {lang:code,confidence:new Float32Array(x.memory.buffer,prob[0],1)[0]};
  }finally{for(const p of [audio,speech,langs,out,prob])free(p);}
 }
 return {detect};
}
function engine(dir=ROOT,fileName="en-ru-uk.tzf.gz",modelDir=dir){
 const bin=getAsset(dir,'tinyasr.wasm',modelDir);
 const mod=new WebAssembly.Module(bin);
 const x=new WebAssembly.Instance(mod,{env:{now:()=>performance.now()/1000}}).exports;
 const memory=()=>new Uint8Array(x.memory.buffer);
 function alloc(n){const p=x.tinyasr_alloc(n);if(!p)throw Error('TinyASR allocation failed');return p;}
 function put(bytes){const p=alloc(bytes.length);memory().set(bytes,p);return [p,bytes.length];}
 function free(pair){x.tinyasr_dealloc(pair[0],pair[1]);}
 function str(p){
  if(!p)return '';
  const m=memory();let end=p;while(end<m.length&& m[end])end++;
  return new TextDecoder().decode(m.subarray(p,end));
 }
 const location=modelPath(dir,modelDir,fileName);if(!location)throw Error('model_missing');
 const m=put(getAsset(location,fileName)),v=put(getAsset(dir,'silero_vad.onnx.gz',modelDir)), e=alloc(512);
 let model;
 try{memory()[e]=0;model=x.tinyasr_load(m[0],m[1],v[0],v[1],e,512);if(!model)throw Error(str(e)||'Could not load TinyASR');}
 finally{free(m);free(v);x.tinyasr_dealloc(e,512);}
 const para=put(getAsset(dir,'tinypar.tpar.gz',modelDir)),pe=alloc(256);
 try{memory()[pe]=0;x.tinyasr_set_para(model,para[0],para[1],pe,256);}
 finally{free(para);x.tinyasr_dealloc(pe,256);}
 function transcribe(pcm,lang){
  validate(pcm,lang);
  const l=put(Buffer.from(lang+'\0','utf8')),err=alloc(512);
  let file;
  try{memory()[err]=0;file=x.tinyasr_file_new(model,l[0],4,err,512);if(!file)throw Error(str(err)||'Could not start TinyASR');}
  finally{free(l);x.tinyasr_dealloc(err,512);}
  const words=[];
  const drain=()=>{for(let i=0;i<1000;i++){const p=x.tinyasr_file_next(file);if(!p)return;const w=JSON.parse(str(p));if(!Array.isArray(w))throw Error('Invalid recognition result');words.push(...w);}throw Error('Recognition result limit');};
  try{
   for(let i=0;i<pcm.length;i+=80000){const chunk=pcm.subarray(i,i+80000), p=alloc(chunk.byteLength);
    try{new Float32Array(x.memory.buffer,p,chunk.length).set(chunk);x.tinyasr_file_push(file,p,chunk.length);}finally{x.tinyasr_dealloc(p,chunk.byteLength);}
    drain();
   }
   x.tinyasr_file_finish(file);drain();
   return wordsToText(words).slice(0,30000);
  } finally {x.tinyasr_file_free(file);}
 }
 function stream(lang){
  if(!packIndex.get(fileName)?.langs.includes(lang))throw Error('invalid_language');
  const l=put(Buffer.from(lang+'\0','utf8')),err=alloc(512);
  let s;
  try{memory()[err]=0;s=x.tinyasr_session_new(model,l[0],x.tinyasr_clock(),4,0,err,512);if(!s)throw Error(str(err)||'Could not start streaming TinyASR');}
  finally{free(l);x.tinyasr_dealloc(err,512);}
  let committed=[],open=[],tail=[];
  function events(ptr){
   const ev=JSON.parse(str(ptr)||'[]');
   if(!Array.isArray(ev))throw Error('invalid_stream_events');
   for(const e of ev){
    if(e.type==='commit'){committed.push(...(e.words||[]));open=[];tail=[];}
    else if(e.type==='replace'){committed=e.words||[];open=[];tail=[];}
    else if(e.type==='partial'){open=e.open||[];tail=e.tail||[];}
   }
   return wordsToText([...committed,...open,...tail]).slice(0,30000);
  }
  function push(pcm){
   if(!s)throw Error('stream_closed');validate(pcm,lang);const p=alloc(pcm.byteLength);
   try{new Float32Array(x.memory.buffer,p,pcm.length).set(pcm);return events(x.tinyasr_session_push(s,p,pcm.length));}
   finally{x.tinyasr_dealloc(p,pcm.byteLength);}
  }
  function close(){if(s){x.tinyasr_session_free(s);s=0;}}
  function finish(){if(!s)throw Error('stream_closed');try{return events(x.tinyasr_session_finish(s));}finally{close();}}
  return {push,finish,close};
 }
 return {transcribe,stream};
}
if(!isMainThread&&parentPort){
 let instance=null,loaded=null,stream=null,detector=null,auto=null;
 const dir=workerData?.dir||ROOT,modelDir=workerData?.modelDir||dir;
 function load(lang){
  const pack=packFor(lang,dir,modelDir);if(!pack)throw Error('model_missing');
  if(loaded!==pack.file){stream?.close();stream=null;instance=engine(dir,pack.file,modelDir);loaded=pack.file;}
  return instance;
 }
 function candidates(){return installedLanguages(dir,modelDir);}
 function detect(pcm,minSpeech){detector ||= languageDetector(dir,modelDir);return detector.detect(pcm,candidates(),minSpeech);}
 function join(chunks,total){const out=new Float32Array(total);let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}return out;}
 function resolveAuto(final=false){
  if(!auto||!auto.total)return '';
  if(!final&&auto.total<auto.next)return '';
  auto.next=auto.total+48000;
  const pcm=join(auto.chunks,auto.total),probe=final?pcm:pcm.subarray(Math.max(0,pcm.length-480000));
  const result=detect(probe,final?4000:24000);
  if(!result)return '';
  if(!final&&result.confidence<.65&&auto.total<160000)return '';
  const lang=result.lang;stream=load(lang).stream(lang);
  let text='';for(const chunk of auto.chunks)text=stream.push(chunk);
  auto=null;return text;
 }
 parentPort.on('message',({id,pcm,lang,op='batch'})=>{
  try{
   let text='';
   if(op==='batch'){
    if(lang==='auto'){const found=detect(pcm,4000);if(found)text=load(found.lang).transcribe(pcm,found.lang);}
    else text=load(lang).transcribe(pcm,lang);
   }else if(op==='start'){
    stream?.close();stream=null;auto=null;
    if(lang==='auto'){detector ||= languageDetector(dir,modelDir);auto={chunks:[],total:0,next:48000};}
    else stream=load(lang).stream(lang);
   }else if(op==='push'){
    if(auto){validate(pcm,'auto');auto.chunks.push(pcm);auto.total+=pcm.length;if(auto.total>MAX_SAMPLES)throw Error('audio_limit');text=resolveAuto();}
    else if(stream)text=stream.push(pcm);
    else throw Error('stream_closed');
   }else if(op==='finish'){
    if(auto){resolveAuto(true);auto=null;}
    if(stream){text=stream.finish();stream=null;}
   }else throw Error('invalid_operation');
   parentPort.postMessage({id,ok:true,text});
  }catch(error){stream?.close();stream=null;auto=null;parentPort.postMessage({id,ok:false,error:String(error.message||'TinyASR error').slice(0,240)});}
 });
}
module.exports={engine,ready,validate,wordsToText,MAX_SAMPLES,ROOT,PACKS,ASSETS,catalog,packFor,languageDetector,installedLanguages};