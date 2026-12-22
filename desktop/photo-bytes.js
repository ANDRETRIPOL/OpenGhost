'use strict';

// Photo bytes and names at the main-process boundary: only PNG, JPEG or WebP with sizes within the project limits may
// be copied or written, and the saved extension comes from those bytes, never from the name the page sent.
const LIMITS = { bytes: 25 * 1024 * 1024, pixels: 32 * 1000 * 1000 };
const EXT = { png: 'png', jpeg: 'jpg', webp: 'webp' };
const MIME = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
const LABEL = { png: 'PNG', jpeg: 'JPEG', webp: 'WebP' };
const IMAGE_EXT = /\.(?:png|jpe?g|jfif|webp|gif|bmp|avif|tiff?)$/i;
const RESERVED = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

const ascii = (bytes, at, length) => { let out = ''; for (let k = 0; k < length; k++) out += String.fromCharCode(bytes[at + k] ?? 0); return out; };
const u32 = (bytes, at) => ((bytes[at] * 0x1000000) + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3]) >>> 0;
const u32le = (bytes, at) => ((bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0);

function done(format, width, height) {
 if (!format || !width || !height) return { error: 'unsupported' };
 if (width * height > LIMITS.pixels) return { error: 'tooBig' };
 return { format, mime: MIME[format], ext: EXT[format], label: LABEL[format], width, height };
}

function inspect(input) {
 const bytes = Buffer.isBuffer(input) ? input : (input instanceof Uint8Array ? Buffer.from(input.buffer, input.byteOffset, input.byteLength) : null);
 if (!bytes || !bytes.length) return { error: 'unsupported' };
 if (bytes.length > LIMITS.bytes) return { error: 'tooBig' };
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
 return done(format, width, height);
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
  } catch { return raw.replace(/[?#].*$/, '').split('/').filter(Boolean).pop() || ''; }
 }
 return raw.split(/[\\/]/).filter(Boolean).pop() || '';
}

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

function fileName(name, format, fallback = 'image') {
 return `${safeStem(name, fallback)}.${EXT[format] || 'png'}`;
}

module.exports = { LIMITS, inspect, safeStem, fileName };
