(() => {
'use strict';

// Living dot-matrix placeholders (image & video) and Notes-style black-capsule waveform pills (audio/voice/music)
// for Chat mode media generation.
const ICONS = {
 download: '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3v8.5"/><path d="m5.5 8.5 3.5 3.5 3.5-3.5"/><path d="M3.5 14.5h11"/></svg>',
 check: '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 9.5 3.2 3.2L14 5.5"/></svg>',
 play: '<svg viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M5.2 3.4a1 1 0 0 1 1.5-.86l8.3 4.8a1 1 0 0 1 0 1.72l-8.3 4.8a1 1 0 0 1-1.5-.86V3.4z"/></svg>',
 pause: '<svg viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><rect x="4.5" y="3.2" width="3.3" height="11.6" rx="1.2"/><rect x="10.2" y="3.2" width="3.3" height="11.6" rx="1.2"/></svg>',
 close: '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="m4.5 4.5 9 9m0-9-9 9"/></svg>',
};

const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const t = (key, fallback = '') => (window.I18n?.has?.(key) ? window.I18n.t(key) : fallback || key);
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

function aspectCss(aspect, kind) {
 const raw = String(aspect || (kind === 'video' ? '16:9' : '1:1'));
 const m = /^(\d+)\s*:\s*(\d+)$/.exec(raw);
 return m ? `${m[1]} / ${m[2]}` : (kind === 'video' ? '16 / 9' : '1 / 1');
}

function formatSec(sec) {
 const s = Math.max(0, Math.floor(Number(sec) || 0));
 const m = Math.floor(s / 60), r = s % 60;
 return `${m}:${String(r).padStart(2, '0')}`;
}

async function saveMedia(url, title, btn) {
 if (!url) return;
 let saved = false;
 if (window.openghost?.media?.save) {
  const res = await window.openghost.media.save(url, title || '').catch(() => ({ saved: false }));
  saved = !!res?.saved;
 } else {
  const a = document.createElement('a');
  a.href = url;
  a.download = (title || 'openghost-media').replace(/[^a-zA-Z0-9_-]/g, '_');
  a.click();
  saved = true;
 }
 if (saved && btn) {
  const prev = btn.innerHTML;
  const iconOnly = btn.classList.contains('media-audio-save');
  btn.classList.add('is-saved');
  btn.innerHTML = iconOnly ? ICONS.check : `${ICONS.check}<span>${esc(t('media.saved', 'Saved'))}</span>`;
  setTimeout(() => { btn.classList.remove('is-saved'); btn.innerHTML = prev; }, 1800);
 }
}

// Lightweight fullscreen lightbox for generated images
let lightbox = null;
function openLightbox(url, caption = '') {
 if (!url) return;
 if (!lightbox) {
  lightbox = document.createElement('dialog');
  lightbox.className = 'media-lightbox';
  lightbox.innerHTML = `
   <div class="media-lightbox-bar">
    <span class="media-lightbox-caption"></span>
    <div class="media-lightbox-actions">
     <button type="button" class="media-action-btn is-lb-save">${ICONS.download}<span>${esc(t('media.download', 'Save'))}</span></button>
     <button type="button" class="media-action-btn is-lb-close" aria-label="Close">${ICONS.close}</button>
    </div>
   </div>
   <div class="media-lightbox-stage"><img alt=""></div>`;
  lightbox.addEventListener('click', event => {
   if (event.target === lightbox || event.target.classList.contains('media-lightbox-stage')) lightbox.close();
  });
  lightbox.querySelector('.is-lb-close').addEventListener('click', () => lightbox.close());
  lightbox.querySelector('.is-lb-save').addEventListener('click', () => {
   saveMedia(lightbox.dataset.url, lightbox.dataset.caption, lightbox.querySelector('.is-lb-save'));
  });
  document.body.append(lightbox);
 }
 lightbox.dataset.url = url;
 lightbox.dataset.caption = caption;
 lightbox.querySelector('img').src = url;
 lightbox.querySelector('.media-lightbox-caption').textContent = caption || '';
 if (!lightbox.open) lightbox.showModal();
}

// ---- Living dot-matrix canvas (mirrors OpenGhost's hover dot grid on chat drawings, alive & wordless) ----
function dotHash(x, y) {
 const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
 return n - Math.floor(n);
}

function mountDotField(canvas, { kind = 'image' } = {}) {
 const ctx = canvas.getContext('2d');
 if (!ctx) return () => {};
 let raf = 0, alive = true, everConnected = false, width = 0, height = 0, dpr = 1;
 const pointer = { x: -999, y: -999, active: false };
 const SPACING = 16;
 const startTime = performance.now();

 const resize = () => {
  const rect = canvas.getBoundingClientRect();
  const nextW = Math.round(rect.width);
  const nextH = Math.round(rect.height);
  if (nextW < 2 || nextH < 2) return false;
  width = nextW;
  height = nextH;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = Math.round(width * dpr), ch = Math.round(height * dpr);
  if (canvas.width !== cw || canvas.height !== ch) {
   canvas.width = cw;
   canvas.height = ch;
  }
  return true;
 };

 const parent = canvas.parentElement;
 const onMove = e => {
  const rect = canvas.getBoundingClientRect();
  pointer.x = e.clientX - rect.left;
  pointer.y = e.clientY - rect.top;
  pointer.active = true;
 };
 const onLeave = () => { pointer.active = false; };
 parent?.addEventListener('pointermove', onMove);
 parent?.addEventListener('pointerleave', onLeave);

 const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
  if (resize() && reducedMotion()) draw(performance.now());
 }) : null;
 ro?.observe(canvas);

 const draw = now => {
  if (!alive) return;
  if (canvas.isConnected) {
   everConnected = true;
  } else if (everConnected) {
   stop();
   return;
  } else {
   raf = requestAnimationFrame(draw);
   return;
  }

  if (!resize()) {
   raf = requestAnimationFrame(draw);
   return;
  }

  const sec = (now - startTime) * 0.001;
  const fg = getComputedStyle(document.documentElement).getPropertyValue('--fg-rgb').trim() || '255, 255, 255';
  const isLight = document.documentElement.dataset.theme === 'light';

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const cols = Math.max(2, Math.floor((width - 10) / SPACING));
  const rows = Math.max(2, Math.floor((height - 10) / SPACING));
  const ox = (width - (cols - 1) * SPACING) * 0.5;
  const oy = (height - (rows - 1) * SPACING) * 0.5;
  const cx = width * 0.5, cy = height * 0.5;
  const rx = Math.max(1, width * 0.52), ry = Math.max(1, height * 0.52);

  // Video has a gentle traveling horizontal crest; image breathes organically in 2D interference ripples
  const sweepX = kind === 'video' ? (((sec * 0.42) % 1.45) - 0.225) * width : -9999;

  for (let r = 0; r < rows; r++) {
   const y = oy + r * SPACING;
   const dyN = (y - cy) / ry;
   for (let c = 0; c < cols; c++) {
    const x = ox + c * SPACING;
    const dxN = (x - cx) / rx;
    // Soft elliptical fade toward edges (matches .dg-stage::before radial mask)
    const dist = Math.hypot(dxN, dyN);
    const edge = Math.max(0, Math.min(1, 1 - Math.max(0, dist - 0.52) / 0.5));
    if (edge <= 0.01) continue;

    const seed = dotHash(c, r);
    const wave1 = Math.sin(c * 0.42 + r * 0.28 - sec * 1.9);
    const wave2 = Math.cos(c * 0.24 - r * 0.46 + sec * 1.35 + seed * 1.6);
    const twinkle = Math.sin(sec * (1.2 + seed * 2.1) + seed * 19.0);
    let energy = 0.5 + 0.28 * wave1 + 0.16 * wave2 + 0.18 * twinkle;

    if (kind === 'video') {
     const dSweep = Math.abs(x - sweepX);
     const crest = Math.exp(-(dSweep * dSweep) / (width * width * 0.02));
     energy += crest * 0.58;
    }

    if (pointer.active) {
     const pd = Math.hypot(x - pointer.x, y - pointer.y);
     if (pd < 88) energy += (1 - pd / 88) * 0.52;
    }

    const clamped = Math.max(0, Math.min(1.25, energy));
    const baseAlpha = isLight ? (0.1 + clamped * 0.36) : (0.09 + clamped * 0.42);
    const alpha = Math.min(0.76, baseAlpha * edge);
    const radius = 0.95 + clamped * 0.8;

    ctx.fillStyle = `rgba(${fg}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
   }
  }

  if (!reducedMotion()) raf = requestAnimationFrame(draw);
 };

 const stop = () => {
  alive = false;
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
  ro?.disconnect();
  parent?.removeEventListener('pointermove', onMove);
  parent?.removeEventListener('pointerleave', onLeave);
 };

 raf = requestAnimationFrame(draw);
 return stop;
}

// ---- Organic voice-style waveform heights (with natural phrase breaks & tiny pause dots like Voice Memos) ----
function voiceWaveBars(seed, count = 42) {
 let h = 2166136261;
 const str = String(seed || 'openghost');
 for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
 const next = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1000) / 1000; };
 // Create 2 natural short speech pauses (tiny dot bars) inside the waveform
 const gap1 = Math.floor(count * (0.44 + next() * 0.14));
 const gap2 = Math.floor(count * (0.78 + next() * 0.1));
 const out = [];
 for (let i = 0; i < count; i++) {
  if (i === gap1 || i === gap1 + 1 || i === gap2) {
   out.push(11); // tiny silence dot
   continue;
  }
  const n = next();
  // Phrase envelope: tapers softly at very start, around gaps, and at the tail
  const edge = i === 0 || i === count - 1 ? 0.36 : i === 1 || i === count - 2 ? 0.65 : 1;
  const nearGap = (Math.abs(i - gap1) === 2 || Math.abs(i - (gap1 + 1)) === 2 || Math.abs(i - gap2) === 1) ? 0.58 : 1;
  const pct = Math.round((28 + n * 70) * edge * nearGap);
  out.push(Math.max(12, Math.min(96, pct)));
 }
 return out;
}

// Optionally replace synthetic bars with real decoded audio peaks once audio loads (silent fallback if unsupported)
async function hydrateRealPeaks(url, barEls) {
 if (!url || !barEls.length || typeof AudioContext === 'undefined') return;
 try {
  const res = await fetch(url);
  if (!res.ok) return;
  const buf = await res.arrayBuffer();
  const ac = new AudioContext();
  try {
   const audioBuf = await ac.decodeAudioData(buf);
   const data = audioBuf.getChannelData(0);
   const n = barEls.length;
   const step = Math.max(1, Math.floor(data.length / n));
   const peaks = [];
   for (let i = 0; i < n; i++) {
    // How loud each part is as a whole: a finished song touches its loudest in every part, and by its peaks it was a
    // row of bars of one height.
    let sum = 0;
    const from = i * step, to = Math.min(data.length, from + step);
    for (let j = from; j < to; j++) sum += data[j] * data[j];
    peaks.push(Math.sqrt(sum / Math.max(1, to - from)));
   }
   const loud = Math.max(0.0005, ...peaks), quiet = Math.min(...peaks.filter(peak => peak > loud * 0.06), loud) * 0.7;
   for (let i = 0; i < n; i++) {
    const norm = Math.max(0, (peaks[i] - quiet) / (loud - quiet || 1));
    const pct = peaks[i] < loud * 0.06 ? 11 : Math.round(16 + Math.pow(norm, 0.9) * 80);
    barEls[i].style.setProperty('--h', `${Math.max(11, Math.min(96, pct))}%`);
   }
  } finally {
   ac.close().catch(() => {});
  }
 } catch {}
}

// Keep only one generated audio pill playing at a time
let playingAudio = null;

function buildAudioPlayer(item, meta = {}) {
 const pill = document.createElement('div');
 pill.className = 'media-audio-pill';
 const title = item.title || meta.prompt?.slice(0, 56) || t('media.kind.audio', 'Music & audio');
 const bars = voiceWaveBars(item.url || title, 42);
 const initialDur = item.duration ? formatSec(item.duration) : '0:00';

 pill.innerHTML = `
  <button type="button" class="media-audio-play" aria-label="${esc(t('media.play', 'Play'))}">${ICONS.play}</button>
  <div class="media-audio-wave" role="slider" tabindex="0" aria-label="${esc(title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
   ${bars.map((pct, idx) => `<span class="media-wave-bar" data-idx="${idx}" style="--h:${pct}%"></span>`).join('')}
  </div>
  <span class="media-audio-time">${initialDur}</span>
  <button type="button" class="media-audio-save" aria-label="${esc(t('media.download', 'Save'))}" title="${esc(t('media.download', 'Save'))}">${ICONS.download}</button>
  <audio preload="metadata" src="${esc(item.url)}"></audio>`;

 const audio = pill.querySelector('audio');
 const playBtn = pill.querySelector('.media-audio-play');
 const wave = pill.querySelector('.media-audio-wave');
 const barEls = [...wave.querySelectorAll('.media-wave-bar')];
 const timeEl = pill.querySelector('.media-audio-time');
 const saveBtn = pill.querySelector('.media-audio-save');

 const syncProgress = () => {
  const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (Number(item.duration) || 0);
  const cur = audio.currentTime || 0;
  const ratio = dur > 0 ? Math.min(1, cur / dur) : 0;
  const exact = ratio * barEls.length;
  const lit = Math.floor(exact);
  const hasLead = ratio > 0 && ratio < 1 && lit < barEls.length;
  for (let i = 0; i < barEls.length; i++) {
   barEls[i].classList.toggle('is-played', i < lit);
   barEls[i].classList.toggle('is-lead', hasLead && i === lit);
  }
  timeEl.textContent = (!audio.paused || cur > 0.05) && cur < dur ? formatSec(cur) : formatSec(dur);
  wave.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
 };

 playBtn.addEventListener('click', () => {
  if (audio.paused) {
   if (playingAudio && playingAudio !== audio) playingAudio.pause();
   playingAudio = audio;
   audio.play().catch(() => {});
  } else {
   audio.pause();
  }
 });

 audio.addEventListener('play', () => {
  pill.classList.add('is-playing');
  playBtn.innerHTML = ICONS.pause;
  playBtn.setAttribute('aria-label', t('media.pause', 'Pause'));
 });
 audio.addEventListener('pause', () => {
  pill.classList.remove('is-playing');
  playBtn.innerHTML = ICONS.play;
  playBtn.setAttribute('aria-label', t('media.play', 'Play'));
 });
 audio.addEventListener('ended', () => {
  pill.classList.remove('is-playing');
  playBtn.innerHTML = ICONS.play;
  audio.currentTime = 0;
  syncProgress();
 });
 audio.addEventListener('timeupdate', syncProgress);
 audio.addEventListener('loadedmetadata', () => {
  syncProgress();
  hydrateRealPeaks(item.url, barEls);
 });

 // Click & pointer-drag scrubbing along the waveform
 const seekAt = clientX => {
  const rect = wave.getBoundingClientRect();
  if (!rect.width) return;
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  if (Number.isFinite(audio.duration) && audio.duration > 0) {
   audio.currentTime = ratio * audio.duration;
   syncProgress();
  }
 };
 let scrubbing = false;
 wave.addEventListener('pointerdown', event => {
  scrubbing = true;
  wave.setPointerCapture?.(event.pointerId);
  seekAt(event.clientX);
 });
 wave.addEventListener('pointermove', event => { if (scrubbing) seekAt(event.clientX); });
 const endScrub = () => { scrubbing = false; };
 wave.addEventListener('pointerup', endScrub);
 wave.addEventListener('pointercancel', endScrub);

 wave.addEventListener('keydown', event => {
  if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
  if (event.key === 'ArrowRight') { event.preventDefault(); audio.currentTime = Math.min(audio.duration, audio.currentTime + 5); syncProgress(); }
  else if (event.key === 'ArrowLeft') { event.preventDefault(); audio.currentTime = Math.max(0, audio.currentTime - 5); syncProgress(); }
  else if (event.key === ' ') { event.preventDefault(); playBtn.click(); }
 });

 saveBtn.addEventListener('click', () => saveMedia(item.url, title, saveBtn));
 return pill;
}

function buildResultNode(items, meta = {}, { animate = false } = {}) {
 const list = Array.isArray(items) ? items : [];
 const wrap = document.createElement('div');
 const kind = list[0]?.kind || meta.kind || 'image';
 wrap.className = `media-gallery is-${kind}${list.length > 1 ? ' is-multi' : ''}${animate ? ' is-revealing' : ''}`;
 const ratio = aspectCss(meta.aspect, kind);

 for (const item of list) {
  if (item.kind === 'audio' || kind === 'audio') {
   wrap.append(buildAudioPlayer(item, meta));
   continue;
  }
  if (item.kind === 'video' || kind === 'video') {
   const frame = document.createElement('div');
   frame.className = 'media-video-card';
   frame.style.aspectRatio = ratio;
   frame.innerHTML = `
    <video controls playsinline preload="metadata" src="${esc(item.url)}"></video>
    <div class="media-card-overlay">
     <button type="button" class="media-action-btn">${ICONS.download}<span>${esc(t('media.download', 'Save'))}</span></button>
    </div>`;
   const btn = frame.querySelector('.media-action-btn');
   btn.addEventListener('click', e => { e.stopPropagation(); saveMedia(item.url, meta.prompt?.slice(0, 40), btn); });
   wrap.append(frame);
   continue;
  }
  // Image card
  const frame = document.createElement('div');
  frame.className = 'media-image-card';
  frame.style.aspectRatio = ratio;
  frame.innerHTML = `
   <img src="${esc(item.url)}" alt="${esc(meta.prompt || '')}" loading="lazy">
   <div class="media-card-overlay">
    <button type="button" class="media-action-btn">${ICONS.download}<span>${esc(t('media.download', 'Save'))}</span></button>
   </div>`;
  const img = frame.querySelector('img');
  img.addEventListener('click', () => openLightbox(item.url, meta.prompt || ''));
  const btn = frame.querySelector('.media-action-btn');
  btn.addEventListener('click', e => { e.stopPropagation(); saveMedia(item.url, meta.prompt?.slice(0, 40), btn); });
  wrap.append(frame);
 }

 if (meta.modelName && kind !== 'audio') {
  const foot = document.createElement('div');
  foot.className = 'media-gallery-foot';
  const details = [meta.modelName, meta.aspect, meta.quality, meta.resolution, meta.duration ? `${meta.duration}s` : ''].filter(Boolean);
  foot.textContent = details.join(' · ');
  wrap.append(foot);
 }

 return wrap;
}

function createPending({ kind = 'image', aspect = '1:1', count = 1, modelName = '' } = {}) {
 const host = document.createElement('div');
 host.className = 'media-slot';
 const ratio = aspectCss(aspect, kind);
 const n = kind === 'image' ? Math.max(1, Math.min(4, Number(count) || 1)) : 1;
 const cleanups = [];

 const stopAll = () => {
  while (cleanups.length) {
   try { cleanups.pop()(); } catch {}
  }
 };

 if (kind === 'audio') {
  // Wordless black-capsule pill with gently breathing waveform bars (same silhouette as completed voice pill)
  const bars = voiceWaveBars(modelName || 'pending', 42);
  host.innerHTML = `
   <div class="media-gallery is-audio">
    <div class="media-audio-pill is-pending" aria-busy="true">
     <span class="media-audio-play is-idle" aria-hidden="true">${ICONS.play}</span>
     <div class="media-audio-wave" aria-hidden="true">
      ${bars.map((pct, idx) => `<span class="media-wave-bar" style="--h:${pct}%;--i:${idx}"></span>`).join('')}
     </div>
    </div>
   </div>`;
 } else {
  const gallery = document.createElement('div');
  gallery.className = `media-gallery is-${kind}${n > 1 ? ' is-multi' : ''}`;
  for (let i = 0; i < n; i++) {
   const frame = document.createElement('div');
   frame.className = `media-placeholder is-${kind}`;
   frame.style.aspectRatio = ratio;
   frame.setAttribute('aria-busy', 'true');
   const canvas = document.createElement('canvas');
   canvas.className = 'media-dots-canvas';
   frame.append(canvas);
   gallery.append(frame);
   cleanups.push(mountDotField(canvas, { kind }));
  }
  host.append(gallery);
 }

 return {
  el: host,
  setStage() {},
  resolve(items, meta = {}) {
   stopAll();
   const node = buildResultNode(items, { kind, aspect, modelName, ...meta }, { animate: true });
   host.replaceChildren(node);
   return node;
  },
  fail(message) {
   stopAll();
   host.innerHTML = `<div class="media-error">${esc(message || t('media.failed', 'Generation failed'))}</div>`;
  },
  destroy() {
   stopAll();
  },
 };
}

function renderSaved(items, meta = {}) {
 const host = document.createElement('div');
 host.className = 'media-slot';
 host.append(buildResultNode(items, meta, { animate: false }));
 return host;
}

window.MediaCard = { createPending, renderSaved, openLightbox };
})();
