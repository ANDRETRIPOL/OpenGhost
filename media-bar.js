(() => {
'use strict';

// Dynamic media settings shelf that grows smoothly out of the top of the composer
// whenever a media-generation model (image / video / music) is active in Chat mode.
// Only renders controls supported by the selected model's `media` capability descriptor.
const STORAGE_KEY = 'openghost.mediaPrefs';

const ASPECT_SHAPES = {
 '1:1': [12, 12],
 '16:9': [15, 9],
 '9:16': [9, 15],
 '4:3': [14, 11],
 '3:4': [11, 14],
 '3:2': [15, 10],
 '2:3': [10, 15],
 '21:9': [16, 7],
};

const ICONS = {
 image: '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3" width="13" height="12" rx="2.5"/><circle cx="6.5" cy="7" r="1.2"/><path d="m15.5 12-3.4-3.4a1 1 0 0 0-1.4 0L5.5 13.8"/></svg>',
 video: '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="10.5" height="10" rx="2.2"/><path d="m12.5 7.7 3.5-2.1v6.8l-3.5-2.1z"/></svg>',
 audio: '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 13.5V5.2l7-1.7v8.3"/><circle cx="5" cy="13.5" r="2"/><circle cx="12" cy="11.8" r="2"/></svg>',
 sound: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6.2h2.7L8.8 3.2v9.6L5.2 9.8H2.5z"/><path d="M11.3 5.7a3.2 3.2 0 0 1 0 4.6"/><path d="M13.2 3.8a5.8 5.8 0 0 1 0 8.4"/></svg>',
 mute: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6.2h2.7L8.8 3.2v9.6L5.2 9.8H2.5z"/><path d="m11.5 6 3 4m0-4-3 4"/></svg>',
 sparkle: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2c.4 2.8 2 4.4 4.8 4.8-2.8.4-4.4 2-4.8 4.8-.4-2.8-2-4.4-4.8-4.8 2.8-.4 4.4-2 4.8-4.8z"/></svg>',
};

const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const t = (key, fallback = '') => (window.I18n?.has?.(key) ? window.I18n.t(key) : fallback || key);

function readPrefs() {
 try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}; } catch { return {}; }
}

function writePrefs(prefs) {
 try { localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs)); } catch {}
}

function defaultFor(spec) {
 const out = { kind: spec.kind || 'image' };
 if (spec.aspects?.length) out.aspect = spec.aspects[0];
 if (spec.qualities?.length) out.quality = spec.qualities[0];
 if (spec.counts?.length) out.count = spec.counts[0];
 if (spec.durations?.length) out.duration = spec.durations[0];
 if (spec.resolutions?.length) out.resolution = spec.resolutions[0];
 if (spec.audioToggle) out.audio = true;
 if (spec.instrumentalToggle) out.instrumental = false;
 return out;
}

function sanitize(spec, saved = {}) {
 const def = defaultFor(spec);
 const out = { ...def };
 if (spec.aspects?.length && spec.aspects.includes(saved.aspect)) out.aspect = saved.aspect;
 if (spec.qualities?.length && spec.qualities.includes(saved.quality)) out.quality = saved.quality;
 if (spec.counts?.length && spec.counts.includes(Number(saved.count))) out.count = Number(saved.count);
 if (spec.durations?.length && spec.durations.includes(Number(saved.duration))) out.duration = Number(saved.duration);
 if (spec.resolutions?.length && spec.resolutions.includes(saved.resolution)) out.resolution = saved.resolution;
 if (spec.audioToggle && typeof saved.audio === 'boolean') out.audio = saved.audio;
 if (spec.instrumentalToggle && typeof saved.instrumental === 'boolean') out.instrumental = saved.instrumental;
 return out;
}

class MediaBar {
 constructor({ composer, settings, chat, attachments = null, onChange = null }) {
  Object.assign(this, { composer, settings, chat, attachments, onChange });
  this.prefs = readPrefs();
  this.activeModelId = '';
  this.activeSpec = null;
  this.visible = false;
  this.lastSignature = '';

  const wrap = this.root = document.createElement('div');
  wrap.className = 'media-bar';
  wrap.setAttribute('aria-hidden', 'true');
  wrap.innerHTML = '<div class="media-bar-clip"><div class="media-bar-inner"></div></div>';
  this.inner = wrap.querySelector('.media-bar-inner');

  // Mount inside the composer right before attachments so the composer smoothly grows upward.
  const anchor = composer.querySelector('.composer-attachments') || composer.querySelector('.composer-field') || composer.firstChild;
  composer.insertBefore(wrap, anchor);

  this.inner.addEventListener('click', event => {
   const btn = event.target.closest('button[data-param]');
   if (!btn || !this.activeSpec) return;
   const param = btn.dataset.param;
   const raw = btn.dataset.value;
   const cur = this.options();
   if (param === 'audio') cur.audio = !cur.audio;
   else if (param === 'instrumental') cur.instrumental = !cur.instrumental;
   else if (param === 'count' || param === 'duration') cur[param] = Number(raw);
   else cur[param] = raw;
   this.saveModelPrefs(this.activeModelId, cur);
   this.render(this.activeSpec, this.hasImageAttachment());
   this.onChange?.(this.options());
  });

  this.sync();
 }

 activeModel() {
  if (!this.chat?.isPlainChat?.()) return null;
  if ((this.chat.slotsOf?.()?.length || 0) >= 2) return null;
  const model = this.settings?.find?.(this.chat.model);
  return model?.media ? model : null;
 }

 isMedia() {
  return !!this.activeModel();
 }

 hasImageAttachment() {
  const items = this.attachments?.items || [];
  return items.some(item => item?.kind === 'image' || /^image\//i.test(item?.type || ''));
 }

 saveModelPrefs(modelId, values) {
  if (!modelId) return;
  this.prefs[modelId] = values;
  writePrefs(this.prefs);
 }

 options() {
  const model = this.activeModel();
  if (!model?.media) return null;
  return sanitize(model.media, this.prefs[model.id] || this.prefs[model.media.kind] || {});
 }

 sync() {
  const model = this.activeModel();
  const show = !!model;
  const hasImg = show && this.hasImageAttachment();
  this.activeModelId = model?.id || '';
  this.activeSpec = model?.media || null;

  if (show) {
   const sig = JSON.stringify([model.id, model.media, hasImg, this.options()]);
   if (sig !== this.lastSignature) {
    this.lastSignature = sig;
    this.render(model.media, hasImg);
   }
  } else {
   this.lastSignature = '';
  }

  if (show !== this.visible) {
   this.visible = show;
   this.root.classList.toggle('is-open', show);
   this.root.setAttribute('aria-hidden', String(!show));
   this.composer.classList.toggle('is-media-mode', show);
   this.composer.__updateSpace?.();
  }
 }

 render(spec, hasImg) {
  const opts = sanitize(spec, this.prefs[this.activeModelId] || {});
  const kind = spec.kind || 'image';
  const parts = [];

  // Leading kind badge
  const kindLabel = kind === 'video' ? t('media.kind.video', 'Video') : kind === 'audio' ? t('media.kind.audio', 'Music & audio') : t('media.kind.image', 'Image');
  parts.push(`<span class="media-kind-badge is-${esc(kind)}">${ICONS[kind] || ICONS.image}<span>${esc(kindLabel)}</span></span>`);

  // Aspect ratios with visual mini-rectangles
  if (spec.aspects?.length > 1) {
   const btns = spec.aspects.map(ratio => {
    const [w, h] = ASPECT_SHAPES[ratio] || [12, 12];
    const active = opts.aspect === ratio;
    return `<button type="button" class="media-chip is-aspect${active ? ' is-active' : ''}" data-param="aspect" data-value="${esc(ratio)}" aria-pressed="${active}">
     <span class="media-ratio-box" style="width:${w}px;height:${h}px" aria-hidden="true"></span>
     <span>${esc(ratio)}</span>
    </button>`;
   }).join('');
   parts.push(`<div class="media-group" role="group" aria-label="${esc(t('media.aspect', 'Ratio'))}">${btns}</div>`);
  }

  // Quality (1K / 2K)
  if (spec.qualities?.length > 1) {
   const btns = spec.qualities.map(q => {
    const active = opts.quality === q;
    return `<button type="button" class="media-chip${active ? ' is-active' : ''}" data-param="quality" data-value="${esc(q)}" aria-pressed="${active}">${esc(q)}</button>`;
   }).join('');
   parts.push(`<div class="media-group" role="group" aria-label="${esc(t('media.quality', 'Quality'))}">${btns}</div>`);
  }

  // Resolution (720p / 1080p)
  if (spec.resolutions?.length > 1) {
   const btns = spec.resolutions.map(r => {
    const active = opts.resolution === r;
    return `<button type="button" class="media-chip${active ? ' is-active' : ''}" data-param="resolution" data-value="${esc(r)}" aria-pressed="${active}">${esc(r)}</button>`;
   }).join('');
   parts.push(`<div class="media-group" role="group" aria-label="${esc(t('media.resolution', 'Resolution'))}">${btns}</div>`);
  }

  // Duration (5s / 8s / 10s / 30s / 60s / 120s)
  if (spec.durations?.length > 1) {
   const btns = spec.durations.map(sec => {
    const active = opts.duration === sec;
    return `<button type="button" class="media-chip${active ? ' is-active' : ''}" data-param="duration" data-value="${sec}" aria-pressed="${active}">${sec}s</button>`;
   }).join('');
   parts.push(`<div class="media-group" role="group" aria-label="${esc(t('media.duration', 'Length'))}">${btns}</div>`);
  }

  // Count (1 / 2 / 4)
  if (spec.counts?.length > 1) {
   const btns = spec.counts.map(n => {
    const active = opts.count === n;
    return `<button type="button" class="media-chip${active ? ' is-active' : ''}" data-param="count" data-value="${n}" aria-pressed="${active}">×${n}</button>`;
   }).join('');
   parts.push(`<div class="media-group" role="group" aria-label="${esc(t('media.count', 'Count'))}">${btns}</div>`);
  }

  // Audio toggle for video models
  if (spec.audioToggle) {
   const on = opts.audio !== false;
   parts.push(`<button type="button" class="media-toggle${on ? ' is-active' : ''}" data-param="audio" data-value="${on}" aria-pressed="${on}">
    ${on ? ICONS.sound : ICONS.mute}
    <span>${esc(t('media.sound', 'Audio'))}</span>
   </button>`);
  }

  // Instrumental / vocals toggle for music models
  if (spec.instrumentalToggle) {
   const inst = !!opts.instrumental;
   parts.push(`<button type="button" class="media-toggle${inst ? ' is-active' : ''}" data-param="instrumental" data-value="${inst}" aria-pressed="${inst}">
    ${ICONS.audio}
    <span>${esc(inst ? t('media.instrumental', 'Instrumental') : t('media.vocals', 'With vocals'))}</span>
   </button>`);
  }

  // Auto mode indicator when an image is attached
  if (hasImg && (spec.i2i || spec.i2v)) {
   const label = spec.i2v ? t('media.mode.i2v', 'Image to video') : t('media.mode.edit', 'Image edit');
   parts.push(`<span class="media-mode-pill">${ICONS.sparkle}<span>${esc(label)}</span></span>`);
  }

  this.inner.innerHTML = parts.join('');
 }
}

MediaBar.defaultFor = defaultFor;
MediaBar.sanitize = sanitize;
window.MediaBar = MediaBar;
})();
