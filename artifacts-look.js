(() => {
'use strict';

// How a file looks, small: a page and a PDF as they open, a picture and a film's frame, the words of a document, the
// first rows of a table, the wave of a song, the first lines of code. Made once for a file as it is now and kept
// (desktop/artifacts.js), a few at a time, only for what has come in sight. Until it is ready, and where there is nothing
// to show, the file's own sign stands there.
const AT_ONCE = 3, SIDE = 640, BARS = 46, LINES = 26;
const READ = { image: 40e6, media: 80e6, sound: 30e6, office: 12e6, text: 2e6 };
const OFFICE = new Set(['docx', 'docm', 'odt', 'xlsx', 'xlsm', 'ods', 'pptx', 'odp']);
const TEXT = new Set(['md', 'mdx', 'markdown', 'txt', 'csv', 'tsv']);
const SONG = new Set(['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'opus']);

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const bridge = window.openghost?.artifacts;
const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };

// ---- Made

async function bytesOf(file, most) {
 if (file.size > most) return null;
 const answer = await window.openghost.fileBytes(file.path);
 return answer?.bytes ? new Blob([answer.bytes]) : null;
}

function shrink(source, width, height) {
 const part = Math.min(1, SIDE / Math.max(width, height * 1.4)), canvas = document.createElement('canvas');
 canvas.width = Math.max(1, Math.round(width * part));
 canvas.height = Math.max(1, Math.round(height * part));
 canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
 return { shot: canvas.toDataURL('image/webp', 0.84) };
}

async function picture(file, ext) {
 const blob = await bytesOf(file, READ.image);
 if (!blob) return null;
 if (ext !== 'svg') {
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (!bitmap) return null;
  try { return shrink(bitmap, bitmap.width, bitmap.height); } finally { bitmap.close(); }
 }
 const url = URL.createObjectURL(new Blob([blob], { type: 'image/svg+xml' })), image = new Image();
 try {
  image.src = url;
  await image.decode();
  return shrink(image, image.naturalWidth || SIDE, image.naturalHeight || SIDE * 0.7);
 } catch { return null; } finally { URL.revokeObjectURL(url); }
}

async function film(file) {
 const blob = await bytesOf(file, READ.media);
 if (!blob) return null;
 const url = URL.createObjectURL(blob), video = Object.assign(document.createElement('video'), { muted: true, preload: 'auto', src: url });
 const once = name => new Promise((resolve, reject) => { video.addEventListener(name, resolve, { once: true }); video.addEventListener('error', () => reject(new Error('no film')), { once: true }); setTimeout(() => reject(new Error('late')), 8000); });
 try {
  await once('loadeddata');
  video.currentTime = Math.min(1, (video.duration || 0) / 4);
  await once('seeked');
  return { ...shrink(video, video.videoWidth, video.videoHeight) };
 } catch { return null; } finally { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); }
}

async function song(file) {
 const blob = await bytesOf(file, READ.sound);
 if (!blob) return null;
 const context = new OfflineAudioContext(1, 1, 8000), sound = await context.decodeAudioData(await blob.arrayBuffer()).catch(() => null);
 if (!sound) return null;
 const data = sound.getChannelData(0), step = Math.max(1, Math.floor(data.length / BARS)), bars = [];
 for (let k = 0; k < BARS; k++) { let sum = 0, count = 0; for (let n = k * step; n < Math.min(data.length, (k + 1) * step); n += Math.max(1, Math.floor(step / 400))) { sum += data[n] ** 2; count++; } bars.push(Math.sqrt(sum / (count || 1))); }
 const top = Math.max(...bars) || 1;
 return { bars: bars.map(bar => Math.round(bar / top * 100) / 100) };
}

const plain = line => line.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(?:[-*+]|\d+\.)\s+/, '• ').replace(/[*_`~]{1,3}/g, '').replace(/^>\s?/, '').trim();
const cells = (line, mark) => line.split(mark).slice(0, 6).map(cell => cell.replace(/^"|"$/g, '').trim().slice(0, 40));

function table(rows) {
 const kept = rows.filter(row => row.some(Boolean)).slice(0, 12);
 return kept.length ? { rows: kept } : null;
}

async function words(file, ext) {
 const blob = await bytesOf(file, OFFICE.has(ext) ? READ.office : READ.text);
 if (!blob) return null;
 let text = '';
 if (OFFICE.has(ext)) text = (await AttachmentReader.read(new File([blob], `file.${ext}`), FileKinds.describe(`file.${ext}`)).catch(() => null))?.text || '';
 else { text = await blob.text(); if (text.slice(0, 4000).includes('\u0000')) return null; }
 text = text.replace(/\r\n?/g, '\n').replace(/^\ufeff/, '');
 if (!text.trim()) return null;
 if (ext === 'csv' || ext === 'tsv') { const first = text.split('\n')[0]; return table(text.split('\n', 14).map(line => cells(line, ext === 'tsv' || first.includes('\t') ? '\t' : first.split(';').length > first.split(',').length ? ';' : /,(?=(?:[^"]*"[^"]*")*[^"]*$)/))); }
 if (['xlsx', 'xlsm', 'ods'].includes(ext)) return table(text.split('\n').filter(line => !/^Sheet /.test(line)).slice(0, 14).map(line => cells(line, '\t')));
 if (ext === 'pptx' || ext === 'odp') { const lines = text.split(/\n\n(?=Slide \d+\n)/)[0].split('\n').filter(line => line.trim() && !/^Slide \d+$/.test(line.trim())); return lines.length ? { slide: lines.slice(0, 7).map(line => line.trim().slice(0, 120)) } : null; }
 if (ArtifactsCore.kindOf(`file.${ext}`) === 'code') return { code: text.split('\n').slice(0, 16).map(line => line.slice(0, 90)) };
 const lines = [], heads = OFFICE.has(ext) ? new Set((await window.openghost.proof?.facts(file.path).catch(() => null))?.headings || []) : new Set();
 let fenced = false;
 for (const raw of text.split('\n')) {
  if (/^\s*(```|~~~)/.test(raw)) { fenced = !fenced; continue; }
  if (/^\s*(?:\|?\s*:?-{3,}|-{3,}|\*{3,})/.test(raw)) continue;
  const head = !fenced && /^#{1,6}\s+/.test(raw), line = plain(raw.replace(/^#{1,6}\s+/, '')).slice(0, 220);
  if (line) lines.push([line, head || heads.has(line) ? 1 : 0]); else if (lines.length && lines.at(-1)[0]) lines.push(['', 0]);
  if (lines.length >= LINES) break;
 }
 return lines.length ? { lines } : null;
}

async function make(file) {
 const ext = ArtifactsCore.extOf(ArtifactsCore.nameOf(file.path)), kind = ArtifactsCore.kindOf(`file.${ext}`);
 if (kind === 'page' || ext === 'pdf') return bridge.draw(file.path);
 if (kind === 'image') return picture(file, ext);
 if (kind === 'media') return SONG.has(ext) ? song(file) : film(file);
 return OFFICE.has(ext) || TEXT.has(ext) || kind === 'code' ? words(file, ext) : null;
}

// ---- A few at a time, and each file once

const known = new Map(), line = [];
let busy = 0;

function next() {
 while (busy < AT_ONCE && line.length) {
  const { file, key, done } = line.shift();
  busy++;
  (async () => {
   const kept = await bridge.look(file.path).catch(() => null);
   if (kept) return kept;
   const made = await make(file).catch(() => null) || { none: true };
   bridge.keep(file.path, made).catch(() => {});
   return made;
  })().catch(() => ({ none: true })).then(look => { known.set(key, look); done(look); }).finally(() => { busy--; next(); });
 }
}

const keyOf = file => `${file.path}|${file.stamp || ''}`;
function lookOf(file) {
 const key = keyOf(file), had = known.get(key);
 if (had) return Promise.resolve(had);
 let done;
 const wait = new Promise(resolve => { done = resolve; });
 known.set(key, wait);
 line.push({ file, key, done });
 next();
 return wait;
}

// ---- Shown

function drawn(look) {
 if (look.shot) { const image = el('img', 'look-shot'); image.alt = ''; image.draggable = false; image.src = look.shot; return image; }
 if (look.rows) {
  const box = el('div', 'look-table'), wide = Math.max(...look.rows.map(row => row.length));
  box.style.setProperty('--columns', Math.min(5, Math.max(2, wide)));
  look.rows.forEach((row, k) => { for (let c = 0; c < Math.min(5, Math.max(2, wide)); c++) box.append(el('span', k ? '' : 'is-head', row[c] || '')); });
  return box;
 }
 if (look.slide) { const box = el('div', 'look-slide'); look.slide.forEach((said, k) => box.append(el(k ? 'p' : 'strong', '', said))); return box; }
 if (look.lines) { const box = el('div', 'look-sheet'); for (const [said, head] of look.lines) box.append(said ? el(head ? 'strong' : 'p', '', said) : el('i')); return box; }
 if (look.bars) { const box = el('div', 'look-wave'); for (const bar of look.bars) box.append(Object.assign(el('i'), { style: `height:${Math.round(8 + bar * 62)}%` })); return box; }
 if (look.code) return el('pre', 'look-code', look.code.join('\n'));
 return null;
}

// Puts the file's look into `box`. What is ready stands there at once; what is not comes out of a blur as it is.
function paint(box, file) {
 const sign = el('span', 'look-sign');
 sign.innerHTML = FileKinds.icon(FileKinds.describe(file.name || ArtifactsCore.nameOf(file.path)));
 box.replaceChildren(sign);
 if (!bridge || file.gone) return;
 const show = (look, at_once) => {
  const node = look && !look.none && drawn(look);
  if (!node || !box.isConnected && !at_once) return;
  box.append(node);
  box.classList.add('has-look');
  if (at_once || reducedMotion()) { sign.remove(); return; }
  node.animate([{ opacity: 0, filter: 'blur(14px)', transform: 'scale(1.05)' }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }], { duration: 560, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }).finished.then(() => sign.remove(), () => sign.remove());
 };
 const had = known.get(keyOf(file));
 if (had && !(had instanceof Promise)) show(had, true); else lookOf(file).then(look => show(look, false));
}

// The same, but not before the box is in sight.
const seen = new WeakMap(), sight = 'IntersectionObserver' in window ? new IntersectionObserver(entries => { for (const { target, isIntersecting } of entries) if (isIntersecting) { sight.unobserve(target); const file = seen.get(target); if (file) paint(target, file); } }, { rootMargin: '240px' }) : null;
function watch(box, file) {
 const had = known.get(keyOf(file));
 if (!sight || (had && !(had instanceof Promise))) { paint(box, file); return; }
 seen.set(box, file);
 const sign = el('span', 'look-sign');
 sign.innerHTML = FileKinds.icon(FileKinds.describe(file.name || ArtifactsCore.nameOf(file.path)));
 box.replaceChildren(sign);
 sight.observe(box);
}

window.ArtifactLook = { paint, watch };
})();
