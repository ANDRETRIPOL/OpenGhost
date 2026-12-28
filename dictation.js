(() => {
 'use strict';
 const api=window.openghost?.dictation;
 if(!api||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return;
 const ru=window.I18n?.lang==='ru';
 const t=ru?{
  start:'Диктовка (TinyASR, локально)',stop:'Остановить запись и распознать',loading:'Подключение микрофона…',recording:'Запись',recognizing:'Распознаю локально…',empty:'Речь не распознана',cancel:'Диктовка отменена',unavailable:'Модель TinyASR не установлена',error:'Не удалось распознать',mic:'Нет доступа к микрофону. Проверьте разрешения Windows.',changed:'Чат изменился. Диктовка отменена.',language:'Язык диктовки',busy:'Диктофон занят',inserted:'Текст добавлен',limit:'Максимум 2 минуты на запись',
 }:{
  start:'Dictation (TinyASR, on device)',stop:'Stop and transcribe',loading:'Connecting microphone…',recording:'Recording',recognizing:'Recognizing locally…',empty:'No speech recognized',cancel:'Dictation cancelled',unavailable:'TinyASR model is missing',error:'Could not transcribe',mic:'Microphone access unavailable. Check OS permissions.',changed:'Chat changed. Dictation cancelled.',language:'Dictation language',busy:'Dictation is busy',inserted:'Text added',limit:'Maximum recording: 2 minutes',
 };
 let available=false,state=null;
 const controls=()=>document.querySelectorAll('.dictation-control');
 const names=new Intl.DisplayNames([ru?'ru':'en'],{type:'language'});
 const autoLabel=ru?'Авто':'Auto';
 const languageMeta=code=>code==='auto'?(ru?'Автоопределение языка':'Automatic language detection'):code.toUpperCase()+' · '+(ru?'Локальное распознавание':'On-device recognition');
 const displayName=code=>{
  if(code==='auto')return autoLabel;
  let name;try{name=names.of(code)||code;}catch{name=code;}
  return name.charAt(0).toLocaleUpperCase()+name.slice(1);
 };
 let langs=['auto'],selected='auto',stored='auto';
 try{stored=localStorage.getItem('dictation.language-mode')||'auto';}catch{}
 const languageSettings={
  get models(){return langs.map(code=>({id:code,name:displayName(code),provider:'local'}));},
  find(code){return this.models.find(m=>m.id===code);},
  providerName(){return 'TinyASR';},
  freshen(){},
  open(){settings.open();settings.page('dictation');}
 };
 const languageSelection={
  get model(){return selected;},get busy(){return !!state||!available;},
  isPlainChat(){return false;},hasHistory(){return false;},isMulti(){return false;},
  setModel(code){if(!langs.includes(code)||state)return;stored=selected=code;try{localStorage.setItem('dictation.language-mode',selected);}catch{}paintControls();}
 };
 class LanguageStage extends window.ModelStage{
  sync(){
   const name=displayName(selected);
   this.button.setAttribute('label',t.language+' - '+name);this.button.title=t.language+' - '+name;
   this.button.toggleAttribute('disabled',this.chat.busy);
   if(this.state==='closed')this.button.setName(name);
   if(this.chat.busy&&(this.state==='open'||this.state==='confirm'))this.cancel();
  }
  build(){
   super.build();
   this.list.setAttribute('aria-label',t.language);
   this.provWheel.setAttribute('aria-label',ru?'Движок распознавания':'Recognition engine');
  }
  modelRow(model){
   const row=super.modelRow(model);
   row.querySelector('.model-meta').textContent=languageMeta(model.id);
   row.setAttribute('aria-label',model.name+', '+languageMeta(model.id));
   row.dataset.find=(model.name+' '+model.id+' '+languageMeta(model.id)).toLocaleLowerCase();
   return row;
  }
  providerRow(provider,count){
   const row=super.providerRow(provider,count);
   row.querySelector('.model-prov-ico').innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6"/></svg>';
   row.setAttribute('aria-label','TinyASR, '+(ru?'локальное распознавание':'on-device recognition'));
   return row;
  }
  onKey(event){
   if(event.key==='Tab'&&this.state==='open'){
    event.preventDefault();const rows=[...this.providerRows,...this.rows];const at=rows.indexOf(document.activeElement);
    rows[(at+(event.shiftKey?-1:1)+rows.length)%rows.length]?.focus({preventScroll:true});return;
   }
   super.onKey(event);
  }
  finish(){
   super.finish();this.button.closest('.dictation-control')?.removeAttribute('data-picker-open');paintControls();
  }
 }
 const stageRoot=document.createElement('div');stageRoot.className='model-stage dictation-language-stage';stageRoot.id='dictation-language-stage';stageRoot.setAttribute('popover','manual');stageRoot.setAttribute('role','dialog');stageRoot.setAttribute('aria-label',t.language);document.body.append(stageRoot);
 const dummy=document.createElement('model-button');
 const languageStage=new LanguageStage({button:dummy,root:stageRoot,chat:languageSelection,settings:languageSettings,input:null});
 function openMenu(anchor,keyboard=false){
  if(languageSelection.busy||languageStage.state!=='closed'||!anchor.isConnected)return;
  if(document.querySelector('.model-stage:popover-open,.economy-stage:popover-open'))return;
  anchor.closest('.dictation-control')?.setAttribute('data-picker-open','');
  languageStage.button=anchor;
  languageStage.input=anchor.closest('main')?.querySelector('.composer-input');
  languageStage.sync();languageStage.open(keyboard);
 }
 function paintControls(){
  if(state&&languageStage.state==='open')languageStage.cancel();

  for(const control of controls()){
   control.hidden=false;
   const b=control.querySelector('.composer-dictation'),r=control.querySelector('.dictation-recording'),s=control.querySelector('.dictation-language');
   const recording=state?.control===control&&state.phase==='recording';
   r.hidden=!recording;
   if(languageStage.button!==s||languageStage.state==='closed')s.setName(displayName(selected));
   s.title=t.language+' - '+displayName(selected);s.setAttribute('label',s.title);s.setAttribute('aria-controls',stageRoot.id);
   s.toggleAttribute('disabled',!!state||!available);
   r.setAttribute('aria-label',t.recording);r.querySelector('.dictation-recording-label').textContent=t.recording;

   b.title=available?t.start:t.unavailable;b.setAttribute('label',b.title);
   if(state?.control===control){b.dataset.phase=state.phase;control.dataset.phase=state.phase;control.dataset.live=String(state.live);b.title=state.phase==='recording'?t.stop:t.cancel;b.setAttribute('label',b.title);}
   else{b.removeAttribute('data-phase');control.removeAttribute('data-phase');control.removeAttribute('data-live');control.closest('.composer')?.style.removeProperty('--dictation-level');}
   b.disabled=!available||!!state&&state.control!==control;
  }
 }
 function show(control,message,temporary=false){
  if(!control?.isConnected)return;
  const s=control.closest('.composer')?.querySelector('.dictation-status');if(!s)return;clearTimeout(s.hideTimer);
  if(!s.querySelector('.dictation-status-text')){
   const label=document.createElement('span');label.className='dictation-status-text';s.append(label);
  }
  const label=s.querySelector('.dictation-status-text');if(label.textContent!==message)label.textContent=message;
  s.hidden=!message;if(temporary)s.hideTimer=setTimeout(()=>{if(label.textContent===message)s.hidden=true;},5000);
 }
 function updateRecording(s,secs){
  const timer=s.control.querySelector('.dictation-elapsed');
  timer.textContent=Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0');
 }
 function binding(control){
  const pane=control.closest('main'),input=pane?.querySelector('.composer-input');
  if(!input)return null;
  let owner,text;
  if(pane===main){owner=chat;text=composerText;}
  else if(splitView?.pane?.main===pane){owner=splitView.pane.chat;text=splitView.pane.text;}
  if(!owner)return null;
  return {owner,text,input,id:owner.activeId,active:owner.active,opening:owner.opening,original:input.value,from:input.selectionStart,to:input.selectionEnd};
 }
 function same(s){
  const b=s.binding;return b.input.isConnected&&b.owner.activeId===b.id&&b.owner.active===b.active&&b.owner.opening===b.opening&&!b.input.closest('[inert]');
 }
 function preview(s,text){
  const composer=s.control.closest('.composer');if(!composer)return;
  let p=composer.querySelector('.dictation-live-preview');
  if(!p){
   p=document.createElement('div');p.className='dictation-live-preview';p.setAttribute('aria-live','off');p.hidden=true;
   const prefix=document.createElement('div');prefix.className='dictation-preview-heading';prefix.textContent=ru?'Диктовка · черновик':'Dictation · live draft';
   const body=document.createElement('div');body.className='dictation-preview-text';p.append(prefix,body);composer.querySelector('.composer-toolbar').before(p);
  }
  const body=p.querySelector('.dictation-preview-text');if(body.textContent!==text){window.ComposerText.revealDictation(body,text);p.scrollTop=p.scrollHeight;}
  p.hidden=!text;
 }
 function release(s){clearInterval(s.tick);clearTimeout(s.max);s.stream?.getTracks().forEach(track=>track.stop());s.stream=null;s.capture?.close();s.capture=null;api.disarm().catch(()=>{});}
 function finish(s,message){if(state!==s)return;release(s);preview(s,"");state=null;paintControls();show(s.control,message,true);}
 function cancel(s,message=t.cancel){
  if(!s||state!==s)return;
  state=null;clearInterval(s.tick);clearTimeout(s.max);s.cancelled=true;
  try{if(s.recorder?.state!=='inactive')s.recorder?.stop();}catch{}
  release(s);preview(s,"");s.chunks=[];api.cancel().catch(()=>{});paintControls();show(s.control,message,true);
 }
 function append(s,text){
  const b=s.binding;if(!same(s))return false;
  const unchanged=b.input.value===b.original,from=unchanged?b.from:b.input.value.length,to=unchanged?b.to:b.input.value.length;
  const lead=from>0&&!/\s$/.test(b.input.value.slice(0,from))?' ':'';
  const tail=to<b.input.value.length&&!/^\s/.test(b.input.value.slice(to))?' ':'';
  const insert=lead+text+tail;
  if(b.text?.apply)b.text.apply(insert,from,to,{dictated:true});else{b.input.setRangeText(insert,from,to,'end');b.input.dispatchEvent(new Event('input',{bubbles:true}));}
  b.input.focus({preventScroll:true});return true;
 }
 function enqueue(s,pcm){
  if(state!==s||s.cancelled||!pcm.length)return;
  let energy=0;for(let i=0;i<pcm.length;i+=8)energy+=pcm[i]*pcm[i];s.control.closest(".composer")?.style.setProperty("--dictation-level",String(Math.min(1,Math.sqrt(energy/Math.ceil(pcm.length/8))*7)));
  const left=1920000-(s.samples||0);if(left<=0)return;
  if(pcm.length>left)pcm=pcm.slice(0,left);s.samples=(s.samples||0)+pcm.length;
  s.queue=s.queue.then(async()=>{
   if(state!==s||s.cancelled)return;
   const r=await api.streamPush(pcm);
   if(state!==s||s.cancelled)return;
   if(!r?.ok){cancel(s,t.error+': '+(r?.error||''));return;}
   preview(s,r.text||'');
  }).catch(()=>{if(state===s)cancel(s,t.error);});
 }
 async function captureLive(s,stream){
  let ctx;try{ctx=new AudioContext({sampleRate:16000});}catch{ctx=new AudioContext();}
  const src=ctx.createMediaStreamSource(stream),gain=ctx.createGain();gain.gain.value=0;gain.connect(ctx.destination);
  let node,flush=()=>Promise.resolve();
  try{
   if(!ctx.audioWorklet)throw Error('no audio worklet');
   await ctx.audioWorklet.addModule('dictation-worklet.js');
   node=new AudioWorkletNode(ctx,'openghost-dictation',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
   let done;
   node.port.onmessage=e=>{if(e.data?.pcm)enqueue(s,e.data.pcm);else if(e.data?.done)done?.();};
   flush=()=>new Promise(resolve=>{let timer;done=()=>{clearTimeout(timer);done=null;resolve();};timer=setTimeout(()=>done?.(),300);node.port.postMessage('flush');});
  }catch{
   // Compatibility path for Electron builds that cannot load a local worklet.
   // The muted sink keeps PCM callbacks running without playing mic audio.
   node=ctx.createScriptProcessor(4096,1,1);
   const ratio=ctx.sampleRate/16000;let sum=0,weight=0;
   node.onaudioprocess=e=>{
    const pcm=e.inputBuffer.getChannelData(0),out=[];
    for(const v of pcm){let left=1;while(left>1e-8){const n=Math.min(left,ratio-weight);sum+=v*n;weight+=n;left-=n;if(weight>=ratio-1e-8){out.push(Math.max(-1,Math.min(1,sum/ratio)));sum=0;weight=0;}}}
    if(out.length)enqueue(s,Float32Array.from(out));
   };
  }
  src.connect(node);node.connect(gain);await ctx.resume();
  return {flush,close:()=>{try{src.disconnect();node.disconnect();gain.disconnect();}catch{}ctx.close().catch(()=>{});}};
 }
 async function stopLive(s){
  if(state!==s)return;
  s.phase='recognizing';paintControls();show(s.control,t.recognizing);
  clearInterval(s.tick);clearTimeout(s.max);
  try{
   s.stream?.getTracks().forEach(track=>track.stop());
   await s.capture?.flush();release(s);await s.queue;
   if(state!==s||s.cancelled)return;
   const r=await api.streamFinish();if(state!==s||s.cancelled)return;
   if(!r?.ok){finish(s,t.error+': '+(r?.error||''));return;}
   const text=String(r.text||'').trim();
   if(!text){finish(s,t.empty);return;}
   if(!append(s,text)){finish(s,t.changed);return;}
   finish(s,t.inserted);
  }catch{if(state===s){api.cancel().catch(()=>{});finish(s,t.error);}}
 }
 async function pcmFrom(blob){
  const ctx=new AudioContext();let dec;
  try{dec=await ctx.decodeAudioData(await blob.arrayBuffer());}finally{await ctx.close();}
  if(!dec.duration)return new Float32Array();
  const off=new OfflineAudioContext(1,Math.min(1920000,Math.ceil(dec.duration*16000)),16000);
  const src=off.createBufferSource();src.buffer=dec;src.connect(off.destination);src.start();
  return (await off.startRendering()).getChannelData(0).slice();
 }
 async function recognize(s){
  if(state!==s||s.cancelled)return;
  release(s);s.phase='recognizing';paintControls();show(s.control,t.recognizing);
  try{
   if(!s.chunks.length){finish(s,t.empty);return;}
   const blob=new Blob(s.chunks,{type:s.recorder.mimeType||'audio/webm'});s.chunks=[];
   const pcm=await pcmFrom(blob);if(state!==s||s.cancelled)return;
   if(pcm.length<1600){finish(s,t.empty);return;}
   const result=await api.recognize(pcm,s.lang);
   if(state!==s||s.cancelled)return;
   if(!result?.ok){finish(s,t.error+': '+(result?.error||''));return;}
   const text=String(result.text||'').trim();
   if(!text){finish(s,t.empty);return;}
   if(!append(s,text)){finish(s,t.changed);return;}
   finish(s,t.inserted);
  }catch{if(state===s)finish(s,t.error);}
 }
 function stop(s){
  if(state!==s)return;
  if(s.phase!=='recording'){cancel(s);return;}
  if(s.live){stopLive(s);return;}
  s.phase='recognizing';paintControls();show(s.control,t.recognizing);
  clearInterval(s.tick);clearTimeout(s.max);
  try{s.recorder.stop();}catch{finish(s,t.error);}
  release(s);
 }
 async function start(control){
  if(!available||state)return;
  const b=binding(control);if(!b)return;
  let live=true;try{live=localStorage.getItem('dictation.live')!=='0';}catch{}
  const s=state={control,binding:b,phase:'starting',lang:selected,chunks:[],cancelled:false,live,queue:Promise.resolve(),samples:0};
  paintControls();show(control,t.loading);
  try{
   if(!await api.arm(s.lang))throw Error('not_armed');
   if(s.live){const r=await api.streamStart(s.lang);if(!r?.ok)throw Error(r?.error||'stream_start_failed');}
   if(state!==s){api.disarm().catch(()=>{});return;}
   const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
   if(state!==s||!same(s)){stream.getTracks().forEach(track=>track.stop());if(state===s)cancel(s,t.changed);return;}
   s.stream=stream;
   if(s.live){
    const capture=await captureLive(s,stream);if(state!==s){capture.close();stream.getTracks().forEach(track=>track.stop());return;}s.capture=capture;
   }else{
    const mime=MediaRecorder.isTypeSupported('audio/webm;codecs=opus')?'audio/webm;codecs=opus':undefined;
    s.recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);
    s.recorder.ondataavailable=e=>{if(state===s&&!s.cancelled&&e.data.size)s.chunks.push(e.data);};
    s.recorder.onstop=()=>recognize(s);s.recorder.onerror=()=>cancel(s,t.error);
    s.recorder.start(250);
   }
   stream.getAudioTracks().forEach(track=>track.addEventListener('ended',()=>{if(state===s&&s.phase==='recording')stop(s);},{once:true}));
   s.phase='recording';s.started=Date.now();paintControls();show(s.control,'');updateRecording(s,0);
   s.tick=setInterval(()=>{if(state!==s)return;if(!same(s)){cancel(s,t.changed);return;}const secs=Math.floor((Date.now()-s.started)/1000);updateRecording(s,secs);},250);
   s.max=setTimeout(()=>stop(s),120000);
  }catch(err){if(state===s){release(s);api.cancel().catch(()=>{});finish(s,err?.name==='NotAllowedError'||err?.name==='NotFoundError'?t.mic:t.error);} }
 }
 document.addEventListener('click',e=>{
  const button=e.target.closest('.composer-dictation');if(!button||!e.isTrusted)return;
  const control=button.closest('.dictation-control');if(!control)return;e.preventDefault();
  if(state?.control===control)stop(state);else if(!state)start(control);
 });

 document.addEventListener('model-open',e=>{const anchor=e.target.closest('.dictation-language');if(anchor){e.stopPropagation();openMenu(anchor,!!e.detail?.keyboard);}});
 document.addEventListener('keydown',e=>{if(e.key==='ArrowDown'&&!state){const anchor=e.target.closest?.('.dictation-language');if(anchor){e.preventDefault();openMenu(anchor,true);}}},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&state){e.preventDefault();e.stopImmediatePropagation();cancel(state);}},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&state)cancel(state);});
 window.addEventListener('pagehide',()=>{if(state)cancel(state);});

 function updateLanguages(packs){
  langs=['auto',...new Set(packs.filter(p=>p.installed).flatMap(p=>p.langs))];
  if(!state)selected=langs.includes(stored)?stored:'auto';
  paintControls();
 }
 window.addEventListener('dictation:catalog',e=>{updateLanguages(e.detail);api.ready().then(ok=>{available=!!ok;paintControls();}).catch(()=>{});});
 api.catalog().then(updateLanguages).catch(()=>{});
 api.ready().then(ok=>{available=!!ok;paintControls();}).catch(()=>paintControls());
 new MutationObserver(m=>{if(m.some(x=>[...x.addedNodes].some(n=>n.nodeType===1&&(n.matches?.('.dictation-control')||n.querySelector?.('.dictation-control')))))paintControls();}).observe(document.body,{childList:true,subtree:true});
})();