(() => {
'use strict';

// Notes on a photo (media-notes.js): numbered pins and boxes drawn over an image, and the words that go with the marked
// copy into the message. Marks keep their place relative to the media (0..1), so zoom, window size and the size the
// marked copy is drawn at never move one. Pure: no DOM here, and the same code runs in the page and in Node tests.
const NOTE_TEXT_MAX = 2000;
const NOTE_MAX = 99;
const IMAGE_EDGE = 1600;
const SUFFIX = /-notes(?:-\d+)?$/i;
const HEADER = /^Notes on .+ \(numbered marks in the attached image\):\s*$/;

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const round = value => Math.round(value * 10000) / 10000;
const oneLine = text => String(text ?? '').replace(/\s+/g, ' ').trim();
const clampText = text => oneLine(text).slice(0, NOTE_TEXT_MAX);

function point(value) {
 const x = Number(value?.x), y = Number(value?.y);
 return { x: Number.isFinite(x) ? clamp(x, 0, 1) : 0, y: Number.isFinite(y) ? clamp(y, 0, 1) : 0 };
}

// A click or a short drag is a pin; a longer drag is a box, kept inside the media.
function markFromDrag(start, end, minSize = 0.01) {
 const a = point(start), b = point(end);
 const dx = b.x - a.x, dy = b.y - a.y;
 if (Math.abs(dx) < minSize && Math.abs(dy) < minSize) return { kind: 'pin', x: round(a.x), y: round(a.y) };
 const x = round(Math.max(0, Math.min(a.x, b.x))), y = round(Math.max(0, Math.min(a.y, b.y)));
 return {
  kind: 'box',
  x,
  y,
  width: round(clamp(Math.max(Math.abs(dx), minSize), 0, 1 - x)),
  height: round(clamp(Math.max(Math.abs(dy), minSize), 0, 1 - y)),
 };
}

// A mark dragged by a share of the media's width and height, its whole box kept inside the media.
function moveMark(mark, dx, dy) {
 const moveX = Number(dx) || 0, moveY = Number(dy) || 0;
 const x = (Number(mark?.x) || 0) + moveX, y = (Number(mark?.y) || 0) + moveY;
 if (mark?.kind === 'box') {
  const width = clamp(Number(mark.width) || 0, 0, 1), height = clamp(Number(mark.height) || 0, 0, 1);
  return { ...mark, kind: 'box', x: round(clamp(x, 0, 1 - width)), y: round(clamp(y, 0, 1 - height)), width, height };
 }
 return { ...mark, kind: 'pin', x: round(clamp(x, 0, 1)), y: round(clamp(y, 0, 1)) };
}

// New notes numbered on from `offset`: marks added to an image already annotated continue its numbering.
function renumber(notes, offset = 0) {
 const start = Math.max(0, Math.floor(Number(offset) || 0));
 return (Array.isArray(notes) ? notes : []).map((note, k) => ({ ...note, n: start + k + 1 }));
}

// The words sent beside the marked image: one line per note, its number matching the badge drawn on the copy. Empty
// notes are left out; a note's line breaks fold into spaces so every note stays one numbered line.
function notesText(name, notes) {
 const lines = [];
 for (const note of Array.isArray(notes) ? notes : []) {
  const text = clampText(note?.text);
  if (!text) continue;
  const n = Number(note?.n);
  lines.push(`${Number.isInteger(n) && n > 0 ? n : lines.length + 1}. ${text}`);
 }
 if (!lines.length) return '';
 return `Notes on ${oneLine(name) || 'image'} (numbered marks in the attached image):\n${lines.join('\n')}`;
}

// The highest note number already sent in a message's notes blocks; a numbered list the user wrote outside them is
// not counted.
function sentNotesNumberMax(text) {
 let max = 0, inBlock = false;
 for (const raw of String(text ?? '').split(/\r?\n/)) {
  const line = raw.trimEnd();
  if (HEADER.test(line.trim())) { inBlock = true; continue; }
  if (!inBlock) continue;
  const found = line.match(/^\s*(\d{1,3})\.\s+\S/);
  if (found) { max = Math.max(max, Number(found[1])); continue; }
  inBlock = false;
 }
 return max;
}

// The name of the marked copy: `dashboard.png` -> `dashboard-notes.png`, then `-notes-2.png` and on. An image already
// marked keeps its stem, so a copy never reads `dashboard-notes-notes.png`.
function notesImageName(name, generation = 0) {
 const clean = oneLine(name) || 'image';
 const dot = clean.lastIndexOf('.');
 const raw = dot > 0 ? clean.slice(0, dot) : clean;
 const stem = raw.replace(SUFFIX, '') || 'image';
 const gen = Math.max(0, Math.floor(Number(generation) || 0));
 return gen >= 2 ? `${stem}-notes-${gen}.png` : `${stem}-notes.png`;
}

function uniqueNotesImageName(name, taken = []) {
 const used = taken instanceof Set ? taken : new Set(Array.from(taken || [], item => String(item).toLowerCase()));
 for (let generation = 1; generation <= 1000; generation++) {
  const candidate = notesImageName(name, generation);
  if (!used.has(candidate.toLowerCase())) return candidate;
 }
 return notesImageName(name, 1001);
}

// The marked copy's size: no larger than the photo, its long edge at most `maxEdge`.
function noteImageSize(width, height, maxEdge = IMAGE_EDGE) {
 const w = Math.max(1, Math.round(Number(width) || 0)), h = Math.max(1, Math.round(Number(height) || 0));
 const max = Math.max(1, Number(maxEdge) || IMAGE_EDGE);
 const scale = Math.min(1, max / Math.max(w, h));
 return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

// Checks the start of a PNG and reads the size of its IHDR chunk, before trusting bytes the page has just encoded.
function pngInfo(bytes) {
 if (!bytes || bytes.length < 33) return null;
 const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
 for (let i = 0; i < signature.length; i++) if (bytes[i] !== signature[i]) return null;
 if (String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]) !== 'IHDR') return null;
 const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
 const width = view.getUint32(16), height = view.getUint32(20);
 if (!width || !height) return null;
 return { width, height, bitDepth: bytes[24], colorType: bytes[25] };
}

const MediaNotes = {
 NOTE_TEXT_MAX,
 NOTE_MAX,
 IMAGE_EDGE,
 clampText,
 markFromDrag,
 moveMark,
 renumber,
 notesText,
 sentNotesNumberMax,
 notesImageName,
 uniqueNotesImageName,
 noteImageSize,
 pngInfo,
};

if (typeof window !== 'undefined') window.MediaNotes = MediaNotes;
if (typeof module !== 'undefined' && module.exports) module.exports = MediaNotes;
})();
