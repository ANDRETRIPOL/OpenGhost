(() => {
 'use strict';
 const api=window.openghost?.dictation, panel=document.querySelector('#settings-dictation');
 if(!panel)return;
 const ru=window.I18n?.lang==='ru';
 const t=ru?{intro:'TinyASR распознаёт речь на вашем компьютере. Аудио не отправляется в облако. По умолчанию язык определяется автоматически из установленных пакетов. Для ручного выбора наведите на микрофон. Дополнительные пакеты загружаются только по запросу.',live:'Распознавание в реальном времени',liveHint:'Черновой текст появляется прямо во время записи. Окончательный текст уточняется после остановки.',search:'Найти язык или пакет…',installed:'Установлено',download:'Скачать',downloading:'Загрузка',failed:'Не удалось скачать пакет. Проверьте подключение и повторите.',empty:'Ничего не найдено',unavailable:'Доступно в настольном OpenGhost.',size:'МБ',packs:'Языковые пакеты'}:{intro:'TinyASR transcribes speech on your computer. Audio never goes to the cloud. The language is detected automatically from installed packs by default. Hover over the microphone to choose one manually. Additional packs download only on request.',live:'Real-time transcription',liveHint:'A live preview appears during recording. Final text is refined after stopping.',search:'Find a language or pack…',installed:'Installed',download:'Download',downloading:'Downloading',failed:'Could not download pack. Check the connection and retry.',empty:'No matches',unavailable:'Available in desktop OpenGhost.',size:'MB',packs:'Language packs'};
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
 if(!api?.catalog){panel.textContent=t.unavailable;return;}
 const names=new Intl.DisplayNames([ru?'ru':'en'],{type:'language'});
 function languageName(code){
  const variants={'uz-Latin-Russian':ru?'Узбекский (латиница, русский)':'Uzbek (Latin, Russian)','no-Bokmål':ru?'Норвежский (букмол)':'Norwegian (Bokmal)','sr_latn':ru?'Сербский (латиница)':'Serbian (Latin)'};
  if(variants[code])return variants[code];try{return names.of(code)||code;}catch{return code;}
 }
 const icon=(kind)=>{
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','2');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',kind==='check'?'m5 12 4 4L19 6':kind==='search'?'M15.5 15.5 20 20M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0':'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4');svg.append(path);return svg;
 };
 const intro=el('p','settings-lead',t.intro);
 const liveSection=el('section','general-block dictation-live-section'),toggleRow=el('div','general-head'),title=el('span','settings-label',t.live),hint=el('p','settings-hint',t.liveHint),toggle=el('button','memory-switch dictation-live-switch');title.id='dictation-live-label';toggle.type='button';toggle.setAttribute('role','switch');toggle.setAttribute('aria-labelledby',title.id);toggle.append(el('span','memory-switch-knob'));
 let live=true;try{live=localStorage.getItem('dictation.live')!=='0';}catch{}
 toggle.setAttribute('aria-checked',String(live));
 toggle.addEventListener('click',()=>{live=!live;toggle.setAttribute('aria-checked',String(live));try{localStorage.setItem('dictation.live',live?'1':'0');}catch{}});
 toggleRow.append(title,toggle);liveSection.append(toggleRow,hint);
 const packSection=el('section','general-block dictation-pack-section'),heading=el('div','general-head'),headingText=el('span','settings-label',t.packs),count=el('span','dictation-pack-count'),searchWrap=el('div','general-field dictation-search-field'),search=el('input','general-input dictation-pack-search');search.type='search';search.placeholder=t.search;search.setAttribute('aria-label',t.search);searchWrap.append(icon('search'),search);heading.append(headingText,count);
 const list=el('div','dictation-pack-list'),status=el('p','settings-status dictation-pack-status');status.setAttribute('role','status');packSection.append(heading,searchWrap,status,list);panel.append(intro,liveSection,packSection);
 let packs=[],loading=null,progress=0,engineReady=false;
 const setupRow=el('div','settings-row dictation-pack-row'),setupDetails=el('div','dictation-pack-details'),setupTitle=el('span','settings-label',ru?'Локальный движок':'Local recognition engine'),setupHint=el('p','settings-hint',ru?'TinyASR + TinyLID, русский, английский и украинский. Около 41 МБ.':'TinyASR + TinyLID, Russian, English and Ukrainian. About 41 MB.'),setupButton=el('button','settings-button dictation-pack-button');
 setupButton.type='button';setupDetails.append(setupTitle,setupHint);setupRow.append(setupDetails,setupButton);panel.insertBefore(setupRow,liveSection);
 function paintSetup(){
  setupButton.textContent=engineReady?t.installed:loading==='setup'?t.downloading+' '+progress+'%':(ru?'Установить':'Install');
  setupButton.disabled=engineReady||!!loading;
  setupButton.classList.toggle('is-installed',engineReady);
 }
 setupButton.addEventListener('click',async e=>{
  if(!e.isTrusted||loading||engineReady)return;
  loading='setup';progress=0;status.textContent='';paintSetup();render();
  try{const r=await api.setup();if(!r?.ok)status.textContent=t.failed;}
  catch{status.textContent=t.failed;}
  finally{loading=null;progress=0;await refresh();}
 });
 function render(){
  const q=search.value.toLocaleLowerCase().trim();
  count.textContent=packs.filter(p=>p.installed).length+' / '+packs.length;
  const shown=packs.filter(p=>[p.name,p.file,...p.langs,...p.langs.map(languageName)].join(' ').toLocaleLowerCase().includes(q));
  const rows=shown.map(p=>{
   const row=el('div','settings-row dictation-pack-row'),detail=el('div','dictation-pack-details'),name=el('span','settings-label',p.langs.map(languageName).join(', ')),sub=el('p','settings-hint',Math.round(p.bytes/1024/1024)+' '+t.size+' · '+p.langs.join(', ')),button=el('button','settings-button dictation-pack-button');
   button.type='button';button.disabled=!engineReady||p.installed||!!loading;button.dataset.pack=p.file;
   const content=el('span','dictation-pack-button-content'),caption=el('span','dictation-download-caption',p.installed?t.installed:loading===p.file?t.downloading+' '+progress+'%':t.download);
   content.append(icon(p.installed?'check':'download'),caption);button.append(content);
   if(p.installed)button.classList.add('is-installed');else if(loading===p.file){button.classList.add('is-downloading');button.style.setProperty('--dictation-progress',progress+'%');button.setAttribute('aria-busy','true');}
   detail.append(name,sub);row.append(detail,button);return row;
  });
  if(!rows.length)rows.push(el('p','settings-lead dictation-empty',t.empty));list.replaceChildren(...rows);
 }
 async function refresh(){
  engineReady=await api.ready();packs=await api.catalog();paintSetup();render();window.dispatchEvent(new CustomEvent('dictation:catalog',{detail:packs}));
 }
 search.addEventListener('input',render);
 list.addEventListener('click',async e=>{
  const button=e.target.closest('button[data-pack]');if(!button||!e.isTrusted||loading)return;
  loading=button.dataset.pack;progress=0;status.textContent='';render();
  try{const r=await api.download(loading);if(!r?.ok)status.textContent=t.failed;}
  catch{status.textContent=t.failed;}
  finally{loading=null;progress=0;await refresh();}
 });
 api.onDownload(p=>{
  if(loading!==p.file)return;const next=Math.min(100,Math.floor(p.received/p.total*100));if(next===progress)return;progress=next;if(loading==='setup'){paintSetup();return;}
  const b=[...list.querySelectorAll('button[data-pack]')].find(x=>x.dataset.pack===p.file);if(!b)return;
  b.style.setProperty('--dictation-progress',progress+'%');b.querySelector('.dictation-download-caption').textContent=t.downloading+' '+progress+'%';
 });
 refresh().catch(()=>{status.textContent=t.failed;});
})();