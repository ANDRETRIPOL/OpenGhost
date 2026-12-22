(() => {
'use strict';

// Right-click actions on a photo: which lines a photo has (by where it came from), and how each line is done.
// The menu itself belongs to edit-menu.js, the one owner of contextmenu; components here only register the element
// they own, so nothing is guessed from CSS size or alt text. Pure helpers run in Node tests too.
const LIMITS = { bytes: 25 * 1024 * 1024, pixels: 32 * 1000 * 1000 };
const EXT = { png: 'png', jpeg: 'jpg', webp: 'webp' };
const MIME = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
const MIMES = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/pjpeg': 'jpeg', 'image/webp': 'webp' };
const IMAGE_EXT = /\.(?:png|jpe?g|jfif|webp|gif|bmp|avif|tiff?)$/i;
const RESERVED = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;
const OWNED = new WeakMap();
const RECT_TOLERANCE = 2;
const LOAD_TIMEOUT = 5000;
const TOOL_DONE_TIME = 1400;
const TOOL_STATUS_TIME = 2800;
const TOOL_NOTE = '<svg class="photo-icon is-action" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const TOOL_ICONS = {
 annotate: `${TOOL_NOTE}<path d="M10.2 3.3l2.5 2.5M3 13l.6-3 6.9-6.9a1.4 1.4 0 0 1 2 0l.4.4a1.4 1.4 0 0 1 0 2L6 12.4z"/></svg>`,
 saveImage: `${TOOL_NOTE}<path d="M8 2.25v7.5M4.75 6.75L8 10l3.25-3.25M2.75 13.25h10.5"/></svg>`,
 savePng: `${TOOL_NOTE}<path d="M8 2.25v7.5M4.75 6.75L8 10l3.25-3.25M2.75 13.25h10.5"/></svg>`,
 copyAddress: `${TOOL_NOTE}<path d="M6.8 9.2a2.8 2.8 0 0 0 4 0l2.1-2.1a2.8 2.8 0 0 0-4-4L8.2 3.8"/><path d="M9.2 6.8a2.8 2.8 0 0 0-4 0L3.1 8.9a2.8 2.8 0 0 0 4 4l1.4-1.4"/></svg>`,
 copyImage: `${TOOL_NOTE}<rect x="5.25" y="5.25" width="8.5" height="8.5" rx="2.25"/><path d="M10.75 3.25a2 2 0 0 0-2-2h-4.5a3 3 0 0 0-3 3v4.5a2 2 0 0 0 2 2"/></svg>`,
};
const TOOL_CHECK = '<svg class="photo-icon is-check" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';
const TOOL_ORDER = ['annotate', 'savePng', 'saveImage', 'copyAddress', 'copyImage'];

const isArr = value => value && typeof value.length === 'number';
const ascii = (bytes, at, length) => { let out = ''; for (let k = 0; k < length; k++) out += String.fromCharCode(bytes[at + k] ?? 0); return out; };
const u32 = (bytes, at) => ((bytes[at] * 0x1000000) + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3]) >>> 0;
const u32le = (bytes, at) => ((bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0);

function formatOfMime(mime) {
 return MIMES[String(mime || '').trim().toLowerCase()] || '';
}

function dataFormat(url) {
 const match = /^data:([^;,]+)/i.exec(String(url || ''));
 return match ? formatOfMime(match[1]) : '';
}

function urlKind(url) {
 const text = String(url || '').trim();
 if (/^https?:\/\//i.test(text)) return 'remote';
 if (/^ogpic:\/\/chat\//i.test(text)) return 'ogpic';
 if (/^data:image\//i.test(text)) return 'data';
 if (/^blob:/i.test(text)) return 'blob';
 return 'other';
}

const isRemoteUrl = url => urlKind(url) === 'remote';

// Only a real http(s) image address is public; ogpic belongs to the app, data/blob/file are not addresses.
function publicAddress(photo) {
 const url = String(photo?.url || '').trim();
 if (!isRemoteUrl(url)) return '';
 try {
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  return url;
 } catch { return ''; }
}

// PNG, JPEG and WebP by their own bytes: size and pixel caps are checked before anything decodes the picture.
function inspectBytes(input) {
 if (!isArr(input)) return { error: 'unsupported' };
 if (input.length > LIMITS.bytes) return { error: 'tooBig' };
 const bytes = input;
 let format = '', width = 0, height = 0;
 if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a && ascii(bytes, 12, 4) === 'IHDR') {
  format = 'png'; width = u32(bytes, 16); height = u32(bytes, 20);
 } else if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
  let at = 2;
  while (at + 3 < bytes.length) {
   if (bytes[at] !== 0xff) { at++; continue; }
   while (at < bytes.length && bytes[at] === 0xff) at++;
   if (at >= bytes.length) break;
   const marker = bytes[at++];
   if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
   if (marker === 0xd9 || marker === 0xda) break;
   if (at + 1 >= bytes.length) break;
   const length = (bytes[at] << 8) | bytes[at + 1];
   if (length < 2) break;
   const sof = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf);
   if (sof) {
    if (at + 6 >= bytes.length) break;
    height = (bytes[at + 3] << 8) | bytes[at + 4];
    width = (bytes[at + 5] << 8) | bytes[at + 6];
    format = 'jpeg';
    break;
   }
   at += length;
  }
 } else if (bytes.length >= 16 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
  let at = 12;
  while (at + 8 <= bytes.length) {
   const kind = ascii(bytes, at, 4), size = u32le(bytes, at + 4), start = at + 8;
   if (kind === 'VP8 ') {
    if (start + 10 <= bytes.length && bytes[start + 3] === 0x9d && bytes[start + 4] === 0x01 && bytes[start + 5] === 0x2a) {
     width = (bytes[start + 6] | (bytes[start + 7] << 8)) & 0x3fff;
     height = (bytes[start + 8] | (bytes[start + 9] << 8)) & 0x3fff;
     format = 'webp';
    }
    break;
   }
   if (kind === 'VP8L') {
    if (start + 5 <= bytes.length && bytes[start] === 0x2f) {
     const bits = u32le(bytes, start + 1);
     width = (bits & 0x3fff) + 1;
     height = ((bits >>> 14) & 0x3fff) + 1;
     format = 'webp';
    }
    break;
   }
   if (kind === 'VP8X') {
    if (start + 10 <= bytes.length) {
     width = (bytes[start + 4] | (bytes[start + 5] << 8) | (bytes[start + 6] << 16)) + 1;
     height = (bytes[start + 7] | (bytes[start + 8] << 8) | (bytes[start + 9] << 16)) + 1;
     format = 'webp';
    }
    break;
   }
   at = start + size + (size & 1);
  }
 }
 if (!format || !width || !height) return { error: 'unsupported' };
 if (width * height > LIMITS.pixels) return { error: 'tooBig' };
 return { format, mime: MIME[format], ext: EXT[format], width, height };
}

function lastSegment(text) {
 const raw = String(text ?? '').trim();
 if (!raw) return '';
 if (/^data:/i.test(raw)) return '';
 if (/^https?:\/\//i.test(raw)) {
  try {
   const url = new URL(raw);
   const name = url.pathname.split('/').filter(Boolean).pop() || '';
   try { return decodeURIComponent(name); } catch { return name; }
  } catch {
   return raw.replace(/[?#].*$/, '').split('/').filter(Boolean).pop() || '';
  }
 }
 return raw.split(/[\\/]/).filter(Boolean).pop() || '';
}

// A filename stem without a path, service characters, trailing dots or a Windows device name; the extension is added
// from the verified bytes later.
function safeStem(text, fallback = 'image') {
 let stem = lastSegment(text);
 if (IMAGE_EXT.test(stem)) stem = stem.replace(IMAGE_EXT, '');
 stem = stem.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
 stem = stem.replace(/^[. ]+|[. ]+$/g, '').slice(0, 80).trim();
 if (!stem) stem = fallback;
 if (RESERVED.test(stem)) stem = `image-${stem}`;
 stem = stem.slice(0, 80).replace(/[. ]+$/g, '');
 return stem || fallback;
}

function safeImageName(text, fallback = 'image.png') {
 const raw = String(text ?? '').trim();
 const wanted = IMAGE_EXT.exec(raw) || [];
 const stemText = wanted.length ? raw.slice(0, -wanted[0].length) : raw;
 const fallbackExt = IMAGE_EXT.exec(fallback) || ['.png'];
 let ext = (wanted[0] || fallbackExt[0]).toLowerCase().replace(/\.jpeg$|\.jfif$/i, '.jpg');
 const fallbackStem = String(fallback).replace(IMAGE_EXT, '') || 'image';
 return `${safeStem(stemText, safeStem(fallbackStem))}${ext}`;
}

function fileName(name, format, fallback = 'image') {
 return `${safeStem(name, fallback)}.${EXT[format] || 'png'}`;
}

function annotateAvailable(photo) {
 const annotate = photo?.annotate;
 if (!annotate) return false;
 if (typeof annotate === 'function') return true;
 if (typeof annotate.run !== 'function') return false;
 try { return typeof annotate.available !== 'function' || !!annotate.available(); } catch { return false; }
}

// Which bridges this window really has; no line is shown for an action it cannot do.
function caps() {
 const api = typeof window !== 'undefined' ? window.openghost : null;
 return { copy: typeof api?.copyImage === 'function', copyAt: typeof api?.copyImageAt === 'function', save: typeof api?.savePhoto === 'function' };
}

// Ordered lines for one photo. caps says which bridges this window really has; no line is shown for a video frame.
function lines(photo, caps = {}) {
 if (!photo || photo.video) return [];
 const kind = urlKind(photo.url);
 if (kind === 'other') return [];
 const can = { copy: caps.copy !== false, copyAt: caps.copyAt !== false, save: caps.save !== false };
 const out = [];
 const copyDisabled = kind === 'remote' || kind === 'ogpic' ? !can.copyAt : !can.copy;
 out.push({ name: 'copyImage', labelKey: 'photo.copy', icon: 'copyImage', disabled: copyDisabled, reasonKey: copyDisabled ? 'photo.copyUnavailable' : '' });
 const hasBytes = !!(photo.file || photo.bytes);
 const canSave = kind === 'remote' ? hasBytes && can.save : can.save;
 if (canSave) {
  let pngOnly = false;
  if (!hasBytes) {
   if (kind === 'blob') pngOnly = true;
   else if (kind === 'data') pngOnly = !(photo.originalFormat ? formatOfMime(photo.originalFormat) : dataFormat(photo.url));
  } else if (photo.originalFormat && !formatOfMime(photo.originalFormat)) {
   pngOnly = true;
  }
  if (photo.pngOnly) pngOnly = true;
  out.push({ name: pngOnly ? 'savePng' : 'saveImage', labelKey: pngOnly ? 'photo.savePng' : 'photo.save', icon: 'download' });
 }
 const address = publicAddress(photo);
 if (address) out.push({ name: 'copyAddress', labelKey: 'photo.copyAddress', icon: 'link' });
 if (annotateAvailable(photo)) out.push({ name: 'annotate', labelKey: 'photo.annotate', icon: 'annotate' });
 return out;
}

// The hover pill over a sent photo reuses the photo menu's available actions in the order the diagram tools use:
// annotate (pencil), save (download), copy address, copy image last. Disabled lines are left out.
function toolLines(photo, caps = {}) {
 const available = lines(photo, caps);
 return TOOL_ORDER.map(name => available.find(line => line.name === name && !line.disabled)).filter(Boolean);
}

// A glass pill of round photo actions over a message's photo, shown on hover or keyboard focus (media-slider.js).
// Each button runs the same PhotoMenu.act as the right-click line; a success marks the button, a failure speaks a note.
function attachTools(host, getPhoto) {
 if (!host || typeof document === 'undefined') return null;
 let current = null;
 try { current = getPhoto(); } catch {}
 const available = toolLines(current, caps());
 if (!available.length) return null;
 const tools = document.createElement('div');
 tools.className = 'dg-tools photo-tools glass-lens';
 tools.setAttribute('role', 'toolbar');
 const note = document.createElement('div');
 note.className = 'photo-tools-status glass-lens';
 note.setAttribute('role', 'status');
 let noteTimer = 0;
 const say = key => {
  note.textContent = I18n.t(key);
  note.classList.add('is-shown');
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => { note.classList.remove('is-shown'); note.textContent = ''; }, TOOL_STATUS_TIME);
 };
 for (const line of available) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `dg-tool photo-tool is-${line.name}`;
  button.dataset.name = line.name;
  button.setAttribute('aria-label', I18n.t(line.labelKey));
  button.innerHTML = `${TOOL_ICONS[line.name] || ''}${TOOL_CHECK}`;
  tools.append(button);
 }
 tools.addEventListener('click', async event => {
  const button = event.target.closest?.('.photo-tool');
  if (!button || tools.busy) return;
  event.stopPropagation();
  let photo = null;
  try { photo = getPhoto(); } catch {}
  if (!photo) return;
  const rect = visibleRect(photo.element);
  const point = rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
  const name = button.dataset.name;
  tools.busy = true;
  let result = null;
  try { result = await act(name, photo, { openedRect: rect, point }); } catch { result = null; }
  tools.busy = false;
  if (!result || !result.ok) { say(result?.key || 'photo.actionFailed'); return; }
  if (name === 'annotate' || result.canceled) return;
  button.classList.add('is-done');
  clearTimeout(button.doneTimer);
  button.doneTimer = setTimeout(() => button.classList.remove('is-done'), TOOL_DONE_TIME);
 });
 host.append(tools, note);
 window.Diagram?.toolbarGlass(tools, available.length);
 return tools;
}

function attach(element, descriptor, options = {}) {
 if (!element || (typeof element !== 'object' && typeof element !== 'function')) return;
 const get = typeof descriptor === 'function' ? descriptor : () => descriptor;
 OWNED.set(element, { get, keyboardOnly: !!options.keyboardOnly });
}

function detach(element) {
 OWNED.delete(element);
}

// Walks up from the context-click target to the component that owns it. A keyboard-only owner (a photo stack) only
// answers Shift+F10/Menu on its own focused element, never a pointer press on its arrows or dots.
function photoFromTarget(target, { keyboard = false } = {}) {
 let node = target;
 if (node && node.nodeType === 3) node = node.parentElement;
 while (node && typeof node === 'object') {
  const entry = OWNED.get(node);
  if (entry && (!entry.keyboardOnly || keyboard)) {
   try {
    const photo = entry.get();
    if (photo) return photo;
   } catch {}
  }
  node = node.parentElement || null;
 }
 return null;
}

// Text selection takes the menu only when the context click is part of that selection.
function selectionRelevant(selection, target) {
 if (!selection || !selection.rangeCount || selection.isCollapsed) return false;
 let text = '';
 try { text = String(selection).trim(); } catch {}
 if (!text) return false;
 let node = target;
 if (node && node.nodeType === 3) node = node.parentElement;
 if (!node || typeof node !== 'object') return false;
 try { return !!selection.getRangeAt(0).intersectsNode(node); } catch { return false; }
}

function visibleRect(element) {
 if (!element || !element.isConnected || typeof element.getBoundingClientRect !== 'function') return null;
 const style = getComputedStyle(element);
 if (!style || style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return null;
 const measure = element.getBoundingClientRect();
 let left = Math.max(measure.left, 0), top = Math.max(measure.top, 0), right = Math.min(measure.right, innerWidth), bottom = Math.min(measure.bottom, innerHeight);
 for (let parent = element.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
  const css = getComputedStyle(parent);
  if (!css) continue;
  if (/(?:hidden|clip|auto|scroll)/.test(`${css.overflow} ${css.overflowX} ${css.overflowY}`)) {
   const box = parent.getBoundingClientRect();
   left = Math.max(left, box.left); top = Math.max(top, box.top); right = Math.min(right, box.right); bottom = Math.min(bottom, box.bottom);
  }
 }
 const width = right - left, height = bottom - top;
 if (!(width > 0) || !(height > 0)) return null;
 return { left, top, width, height, right, bottom };
}

function sameRect(one, two) {
 return !!one && !!two && ['left', 'top', 'width', 'height'].every(key => Math.abs(one[key] - two[key]) <= RECT_TOLERANCE);
}

function insidePoint(point, rect) {
 return !!point && !!rect && Number.isFinite(point.x) && Number.isFinite(point.y) && point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
}

function dataUrlBytes(url) {
 const text = String(url || ''), comma = text.indexOf(',');
 if (comma < 0) return null;
 const meta = text.slice(5, comma).split(';'), mime = (meta[0] || '').toLowerCase(), base64 = meta.some(item => item.toLowerCase() === 'base64');
 if (!mime.startsWith('image/')) return null;
 const body = text.slice(comma + 1);
 if (base64) {
  if (body.length > Math.ceil(LIMITS.bytes / 3) * 4 + 8) return { error: 'tooBig' };
  try {
   const binary = atob(body), out = new Uint8Array(binary.length);
   for (let k = 0; k < binary.length; k++) out[k] = binary.charCodeAt(k);
   return out;
  } catch { return null; }
 }
 if (body.length > LIMITS.bytes * 3) return { error: 'tooBig' };
 try {
  const decoded = decodeURIComponent(body), out = new Uint8Array(decoded.length);
  for (let k = 0; k < decoded.length; k++) out[k] = decoded.charCodeAt(k) & 0xff;
  return out;
 } catch { return null; }
}

async function imageFor(photo) {
 const element = photo.element;
 if (element && element.tagName === 'IMG' && element.complete && element.naturalWidth > 0) return { img: element, width: element.naturalWidth, height: element.naturalHeight };
 const url = String(photo.url || '');
 if (!/^(?:blob:|data:image\/)/i.test(url)) return null;
 const img = new Image();
 img.decoding = 'async';
 const loaded = await new Promise(resolve => {
  const timer = setTimeout(() => { done(false); }, LOAD_TIMEOUT);
  const done = ok => { clearTimeout(timer); img.onload = null; img.onerror = null; resolve(ok); };
  img.onload = () => done(true); img.onerror = () => done(false);
  img.src = url;
  if (img.complete && img.naturalWidth > 0) done(true);
 });
 return loaded && img.naturalWidth > 0 ? { img, width: img.naturalWidth, height: img.naturalHeight } : null;
}

// Decodes the photo at its real pixel size into a PNG, checked against the project limits before and after drawing.
async function canvasPng(photo, failKey) {
 if (photo.file && Number(photo.file.size) > LIMITS.bytes) return { ok: false, key: 'photo.tooBig' };
 const found = await imageFor(photo);
 if (!found) return { ok: false, key: failKey };
 const { img, width, height } = found;
 if (!width || !height) return { ok: false, key: failKey };
 if (width * height > LIMITS.pixels) return { ok: false, key: 'photo.tooBig' };
 const canvas = document.createElement('canvas');
 canvas.width = width; canvas.height = height;
 let blob = null;
 try {
  const context = canvas.getContext('2d');
  if (!context) return { ok: false, key: failKey };
  context.drawImage(img, 0, 0, width, height);
  blob = await new Promise(resolve => { try { canvas.toBlob(resolve, 'image/png'); } catch { resolve(null); } });
 } catch { return { ok: false, key: failKey }; }
 if (!blob) return { ok: false, key: failKey };
 if (blob.size > LIMITS.bytes) return { ok: false, key: 'photo.tooBig' };
 return { ok: true, bytes: new Uint8Array(await blob.arrayBuffer()) };
}

async function copyPixels(photo) {
 const api = window.openghost;
 if (typeof api?.copyImage !== 'function') return { ok: false, key: 'photo.copyUnavailable' };
 const png = await canvasPng(photo, 'photo.copyFailed');
 if (!png.ok) return png;
 let copied = false;
 try { copied = await api.copyImage(png.bytes); } catch { copied = false; }
 return copied ? { ok: true, key: 'photo.copied' } : { ok: false, key: 'photo.copyFailed' };
}

// For remote http(s) and app-kept ogpic photos the pixels are those the window really shows at an integer point of
// the same element the menu was opened on. If the photo moved or rebuilt since, nothing is copied.
async function copyAt(photo, context = {}) {
 const api = window.openghost;
 if (typeof api?.copyImageAt !== 'function') return { ok: false, key: 'photo.copyUnavailable' };
 const now = visibleRect(photo.element);
 if (!now || !sameRect(now, context.openedRect)) return { ok: false, key: 'photo.changed' };
 const point = insidePoint(context.point, now) ? context.point : { x: now.left + now.width / 2, y: now.top + now.height / 2 };
 const x = Math.round(point.x), y = Math.round(point.y);
 if (!Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, key: 'photo.changed' };
 let copied = false;
 try { copied = await api.copyImageAt(x, y); } catch { copied = false; }
 return copied ? { ok: true, key: 'photo.copied' } : { ok: false, key: 'photo.copyFailed' };
}

function saveResult(result) {
 if (result?.saved === true) return { ok: true };
 if (result?.reason === 'canceled') return { ok: true, canceled: true };
 const keys = { tooBig: 'photo.tooBig', unsupported: 'photo.unsupported', unavailable: 'photo.saveUnavailable', failed: 'photo.saveFailed' };
 return { ok: false, key: keys[result?.reason] || 'photo.saveFailed' };
}

async function savePhoto(photo, forcePng) {
 const kind = urlKind(photo.url);
 const api = window.openghost;
 if (typeof api?.savePhoto !== 'function') return { ok: false, key: 'photo.saveUnavailable' };
 if (kind === 'ogpic') {
  let result = null;
  try { result = await api.savePhoto({ name: photo.name || '', ogpic: photo.url }); } catch { result = null; }
  return saveResult(result);
 }
 if (kind === 'remote' && !photo.file && !photo.bytes) return { ok: false, key: 'photo.saveUnavailable' };
 let bytes = null;
 if (!forcePng) {
  if (photo.bytes instanceof Uint8Array) bytes = photo.bytes;
  else if (kind === 'data' && !photo.file) {
   const decoded = dataUrlBytes(photo.url);
   if (decoded?.error === 'tooBig') return { ok: false, key: 'photo.tooBig' };
   bytes = decoded;
  } else if (photo.file) {
   if (Number(photo.file.size) > LIMITS.bytes) return { ok: false, key: 'photo.tooBig' };
   try { bytes = new Uint8Array(await photo.file.arrayBuffer()); } catch { bytes = null; }
  }
  if (bytes) {
   const info = inspectBytes(bytes);
   if (info.error === 'tooBig') return { ok: false, key: 'photo.tooBig' };
   if (!info.error) {
    let result = null;
    try { result = await api.savePhoto({ name: photo.name || '', bytes }); } catch { result = null; }
    return saveResult(result);
   }
  }
 }
 const png = await canvasPng(photo, 'photo.saveFailed');
 if (!png.ok) return png;
 let result = null;
 try { result = await api.savePhoto({ name: photo.name || '', bytes: png.bytes }); } catch { result = null; }
 return saveResult(result);
}

async function copyAddress(photo) {
 const address = publicAddress(photo);
 if (!address) return { ok: false, key: 'photo.copyAddressFailed' };
 try { await navigator.clipboard.writeText(address); return { ok: true, key: 'photo.addressCopied' }; } catch {}
 try {
  const area = document.createElement('textarea');
  area.value = address; area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
  (document.querySelector('dialog[open]') || document.body).append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok ? { ok: true, key: 'photo.addressCopied' } : { ok: false, key: 'photo.copyAddressFailed' };
 } catch { return { ok: false, key: 'photo.copyAddressFailed' }; }
}

async function annotate(photo) {
 const annotate = photo?.annotate;
 if (!annotateAvailable(photo)) return { ok: false, key: 'photo.annotateUnavailable' };
 const run = typeof annotate === 'function' ? annotate : annotate.run;
 try {
  const done = await run(photo);
  return done === false ? { ok: false, key: 'photo.annotateUnavailable' } : { ok: true, focus: false };
 } catch { return { ok: false, key: 'photo.annotateUnavailable' }; }
}

async function act(name, photo, context = {}) {
 if (name === 'copyImage') return urlKind(photo?.url) === 'remote' || urlKind(photo?.url) === 'ogpic' ? copyAt(photo, context) : copyPixels(photo);
 if (name === 'saveImage' || name === 'savePng') return savePhoto(photo, name === 'savePng');
 if (name === 'copyAddress') return copyAddress(photo);
 if (name === 'annotate') return annotate(photo);
 return { ok: false, key: 'photo.actionFailed' };
}

function changed() {
 if (typeof document !== 'undefined' && typeof CustomEvent === 'function') document.dispatchEvent(new CustomEvent('openghost:photo-changed'));
}

const PhotoMenu = {
 LIMITS, attach, detach, photoFromTarget, selectionRelevant,
 urlKind, isRemoteUrl, publicAddress, formatOfMime, dataFormat, inspectBytes,
 safeStem, safeImageName, fileName, caps, lines, toolLines, attachTools, act, visibleRect, sameRect, changed,
};

if (typeof window !== 'undefined') window.PhotoMenu = PhotoMenu;
if (typeof module !== 'undefined' && module.exports) module.exports = PhotoMenu;
})();
