'use strict';

// Pure-Node native Office (.docx, .xlsx, .pptx + .odt/.ods/.odp reading) engine with zero third-party dependencies.
// Uses only node:fs, node:path and node:zlib to read and generate spec-compliant OOXML ZIP archives with clean metadata,
// locale-matched language & paper size (A4 / Letter), and true 16:9 widescreen slides.

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const READ_EXTS = new Set(['.docx', '.docm', '.xlsx', '.xlsm', '.pptx', '.odt', '.ods', '.odp']);
const WRITE_EXTS = new Set(['.docx', '.xlsx', '.pptx']);
const MAX_ENTRY_BYTES = 30 * 1024 * 1024;
const MAX_TOTAL_BYTES = 60 * 1024 * 1024;
const MAX_SHEET_ROWS = 5000;

const LOCALE_INFO = {
 ru: { lang: 'ru-RU', paper: 'a4' },
 uk: { lang: 'uk-UA', paper: 'a4' },
 pt: { lang: 'pt-BR', paper: 'a4' },
 fr: { lang: 'fr-FR', paper: 'a4' },
 it: { lang: 'it-IT', paper: 'a4' },
 zh: { lang: 'zh-CN', paper: 'a4' },
 en: { lang: 'en-US', paper: 'letter' },
};

const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function unxml(s) {
 return String(s || '').replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return XML_ENTITIES[e.toLowerCase()] ?? m;
  const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
 });
}

function escXml(s) {
 return String(s ?? '')
  .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');
}

const stripXml = xml => unxml(String(xml || '').replace(/<[^>]+>/g, ''));
const tidy = text => String(text || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const escCell = text => String(text ?? '').replace(/[\r\n]+/g, '<br>').replace(/\|/g, '\\|').trim();
const byNumber = (a, b) => Number(a.match(/(\d+)\.xml$/)?.[1] || 0) - Number(b.match(/(\d+)\.xml$/)?.[1] || 0);

// ---- Pure Node.js ZIP reader & writer (CRC-32 + Store / Deflate) ----------------------------------------------------

const CRC_TABLE = (() => {
 const table = new Uint32Array(256);
 for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  table[i] = c >>> 0;
 }
 return table;
})();

function crc32(buf) {
 let c = 0xffffffff;
 for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
 return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
 const year = Math.max(1980, date.getUTCFullYear());
 const dosTime = ((date.getUTCHours() & 0x1f) << 11) | ((date.getUTCMinutes() & 0x3f) << 5) | ((date.getUTCSeconds() >> 1) & 0x1f);
 const dosDate = (((year - 1980) & 0x7f) << 9) | (((date.getUTCMonth() + 1) & 0x0f) << 5) | (date.getUTCDate() & 0x1f);
 return { dosTime, dosDate };
}

function readZip(buffer, wanted = () => true) {
 const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
 let eocd = -1;
 for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
  if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
 }
 if (eocd < 0) return null;
 const totalEntries = buf.readUInt16LE(eocd + 10);
 let pos = buf.readUInt32LE(eocd + 16);
 const files = new Map();
 let totalOut = 0;

 for (let k = 0; k < totalEntries && pos + 46 <= buf.length; k++) {
  if (buf.readUInt32LE(pos) !== 0x02014b50) break;
  const method = buf.readUInt16LE(pos + 10);
  const compSize = buf.readUInt32LE(pos + 20);
  const uncompSize = buf.readUInt32LE(pos + 24);
  const nameLen = buf.readUInt16LE(pos + 28);
  const extraLen = buf.readUInt16LE(pos + 30);
  const commentLen = buf.readUInt16LE(pos + 32);
  const localOff = buf.readUInt32LE(pos + 42);
  const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
  pos += 46 + nameLen + extraLen + commentLen;

  if (!wanted(name) || (method !== 0 && method !== 8)) continue;
  if (uncompSize > MAX_ENTRY_BYTES || totalOut + uncompSize > MAX_TOTAL_BYTES) continue;
  if (localOff + 30 > buf.length || buf.readUInt32LE(localOff) !== 0x04034b50) continue;
  const lNameLen = buf.readUInt16LE(localOff + 26);
  const lExtraLen = buf.readUInt16LE(localOff + 28);
  const dataStart = localOff + 30 + lNameLen + lExtraLen;
  if (dataStart + compSize > buf.length) continue;
  const raw = buf.subarray(dataStart, dataStart + compSize);
  const out = method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: MAX_ENTRY_BYTES }) : Buffer.from(raw);
  totalOut += out.length;
  if (totalOut > MAX_TOTAL_BYTES) break;
  files.set(name, out);
 }
 return files;
}

function writeZip(entries) {
 const { dosTime, dosDate } = dosDateTime();
 const locals = [];
 const centrals = [];
 let offset = 0;

 for (const entry of entries) {
  const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
  const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8');
  const crc = crc32(raw);
  const deflated = raw.length > 0 ? zlib.deflateRawSync(raw, { level: 6 }) : raw;
  const useDeflate = deflated.length < raw.length;
  const body = useDeflate ? deflated : raw;
  const method = useDeflate ? 8 : 0;

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4); // version needed 2.0
  local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(dosTime, 10);
  local.writeUInt16LE(dosDate, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(raw.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4); // version made by
  central.writeUInt16LE(20, 6); // version needed
  central.writeUInt16LE(0x0800, 8); // UTF-8 flag
  central.writeUInt16LE(method, 10);
  central.writeUInt16LE(dosTime, 12);
  central.writeUInt16LE(dosDate, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(body.length, 20);
  central.writeUInt32LE(raw.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(offset, 42);

  locals.push(local, nameBuf, body);
  centrals.push(central, nameBuf);
  offset += local.length + nameBuf.length + body.length;
 }

 const cdSize = centrals.reduce((sum, b) => sum + b.length, 0);
 const eocd = Buffer.alloc(22);
 eocd.writeUInt32LE(0x06054b50, 0);
 eocd.writeUInt16LE(0, 4);
 eocd.writeUInt16LE(0, 6);
 eocd.writeUInt16LE(entries.length, 8);
 eocd.writeUInt16LE(entries.length, 10);
 eocd.writeUInt32LE(cdSize, 12);
 eocd.writeUInt32LE(offset, 16);
 eocd.writeUInt16LE(0, 20);

 return Buffer.concat([...locals, ...centrals, eocd]);
}

// ---- Office Readers (.docx, .xlsx, .pptx, .odt, .ods, .odp) ----------------------------------------------------------

function isOffice(filePath) {
 return READ_EXTS.has(path.extname(String(filePath || '')).toLowerCase());
}

function isWritableOffice(filePath) {
 return WRITE_EXTS.has(path.extname(String(filePath || '')).toLowerCase());
}

function markdownTable(rows) {
 if (!rows.length) return '';
 const cols = Math.max(...rows.map(r => r.length));
 if (!cols) return '';
 const pad = row => Array.from({ length: cols }, (_, i) => escCell(row[i] ?? ''));
 const head = `| ${pad(rows[0]).join(' | ')} |`;
 const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`;
 const body = rows.slice(1).map(r => `| ${pad(r).join(' | ')} |`);
 return [head, sep, ...body].join('\n');
}

function parseDocxParagraph(pXml) {
 const style = pXml.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/i)?.[1] || '';
 const isList = /<w:numPr\b/i.test(pXml);
 const text = stripXml(
  pXml
   .replace(/<w:tab\b[^>]*\/>/g, '\t')
   .replace(/<w:br\b[^>]*\/>/g, '\n')
   .replace(/<w:cr\b[^>]*\/>/g, '\n')
 ).trim();
 if (!text) return '';
 const heading = /^(?:Heading|Заголовок|Titre|Titel|Título)(\d)$/i.exec(style);
 if (heading) return `${'#'.repeat(Math.min(6, Math.max(1, Number(heading[1]))))} ${text}`;
 if (/^Title$/i.test(style)) return `# ${text}`;
 if (/^Subtitle$/i.test(style)) return `## ${text}`;
 if (isList) return `- ${text}`;
 return text;
}

function parseDocxTable(tblXml) {
 const rows = [];
 for (const tr of tblXml.matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)) {
  const cells = [];
  for (const tc of tr[1].matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)) {
   const paras = [...tc[1].matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)]
    .map(m => stripXml(m[1].replace(/<w:tab\b[^>]*\/>/g, ' ').replace(/<w:br\b[^>]*\/>/g, '\n')).trim())
    .filter(Boolean);
   cells.push(paras.join('\n'));
  }
  if (cells.length) rows.push(cells);
 }
 return markdownTable(rows);
}

function readDocx(zip) {
 const docXml = zip.get('word/document.xml')?.toString('utf8');
 if (!docXml) return null;
 const body = docXml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/)?.[1] || docXml;
 // Walk top-level paragraphs and tables in exact document order.
 const blocks = [];
 const tokenRe = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
 for (const m of body.matchAll(tokenRe)) {
  const chunk = m[0];
  if (chunk.startsWith('<w:tbl')) {
   const tbl = parseDocxTable(chunk);
   if (tbl) blocks.push(tbl);
  } else {
   const para = parseDocxParagraph(chunk);
   if (para) blocks.push(para);
  }
 }
 const fnXml = zip.get('word/footnotes.xml')?.toString('utf8');
 if (fnXml) {
  const notes = [];
  for (const fn of fnXml.matchAll(/<w:footnote\b([^>]*)>([\s\S]*?)<\/w:footnote>/g)) {
   if (/\bw:type="(?:separator|continuationSeparator)"/i.test(fn[1])) continue;
   const id = fn[1].match(/\bw:id="([^"]+)"/)?.[1] || '';
   const text = tidy(stripXml(fn[2].replace(/<\/w:p>/g, '\n')));
   if (text) notes.push(`[^${id}]: ${text}`);
  }
  if (notes.length) blocks.push(notes.join('\n'));
 }
 return { text: tidy(blocks.join('\n\n')), office: 'docx' };
}

function columnIndex(ref) {
 let n = 0;
 for (const c of String(ref || '').replace(/\d+$/, '').toUpperCase()) n = n * 26 + (c.charCodeAt(0) - 64);
 return Math.max(0, n - 1);
}

function columnLetters(index) {
 let n = index + 1, out = '';
 while (n > 0) {
  const rem = (n - 1) % 26;
  out = String.fromCharCode(65 + rem) + out;
  n = Math.floor((n - 1) / 26);
 }
 return out;
}

function parseRels(xml) {
 const map = new Map();
 for (const m of String(xml || '').matchAll(/<Relationship\b([^>]+)\/?>/g)) {
  const id = m[1].match(/\bId="([^"]+)"/)?.[1];
  const target = m[1].match(/\bTarget="([^"]+)"/)?.[1];
  if (id && target) map.set(id, target);
 }
 return map;
}

function resolveRel(baseDir, target) {
 if (!target) return '';
 if (target.startsWith('/')) return target.slice(1);
 return path.posix.normalize(path.posix.join(baseDir, target));
}

function readXlsx(zip) {
 const sharedXml = zip.get('xl/sharedStrings.xml')?.toString('utf8') || '';
 const shared = [...sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)]
  .map(m => stripXml(m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, '')));
 const wbXml = zip.get('xl/workbook.xml')?.toString('utf8') || '';
 const rels = parseRels(zip.get('xl/_rels/workbook.xml.rels')?.toString('utf8') || '');
 const ordered = [];
 for (const m of wbXml.matchAll(/<sheet\b([^>]+)\/?>/g)) {
  const name = unxml(m[1].match(/\bname="([^"]*)"/)?.[1] || `Sheet ${ordered.length + 1}`);
  const rid = m[1].match(/\br:id="([^"]+)"/)?.[1];
  const target = rid ? resolveRel('xl', rels.get(rid)) : '';
  if (target && zip.has(target)) ordered.push({ name, path: target });
 }
 if (!ordered.length) {
  const fallback = [...zip.keys()].filter(k => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k)).sort(byNumber);
  fallback.forEach((p, idx) => ordered.push({ name: `Sheet ${idx + 1}`, path: p }));
 }
 if (!ordered.length) return null;

 const sections = [];
 for (const sheet of ordered) {
  const xml = zip.get(sheet.path)?.toString('utf8') || '';
  const rows = [];
  let truncated = false;
  for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
   if (rows.length >= MAX_SHEET_ROWS) { truncated = true; break; }
   const cells = [];
   for (const cell of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = cell[1], body = cell[2] || '';
    const ref = attrs.match(/\br="([A-Z]+\d+)"/i);
    const kind = attrs.match(/\bt="(\w+)"/)?.[1];
    const formula = unxml(body.match(/<f\b[^>]*>([\s\S]*?)<\/f>/)?.[1] || '');
    const rawVal = kind === 'inlineStr' ? stripXml(body) : unxml(body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? '');
    let text = kind === 's' ? (shared[Number(rawVal)] ?? '') : kind === 'b' ? (rawVal === '1' ? 'TRUE' : 'FALSE') : rawVal;
    if (!text && formula) text = `=${formula}`;
    const col = ref ? columnIndex(ref[1]) : cells.length;
    cells[col] = String(text).replace(/[\t\r\n]+/g, ' ');
   }
   if (cells.some(c => c !== undefined && c !== '')) rows.push(Array.from(cells, c => c ?? ''));
  }
  const maxCols = rows.length ? Math.max(...rows.map(r => r.length)) : 0;
  const formatted = !rows.length
   ? '(empty sheet)'
   : maxCols <= 20
    ? markdownTable(rows)
    : rows.map(r => r.join('\t')).join('\n');
  sections.push(`## Sheet: ${sheet.name}\n\n${formatted}${truncated ? `\n\n[Truncated at ${MAX_SHEET_ROWS} rows]` : ''}`);
 }
 return { text: tidy(sections.join('\n\n')), office: 'xlsx', sheets: ordered.length };
}

function parsePptxTable(tblXml) {
 const rows = [];
 for (const tr of tblXml.matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g)) {
  const cells = [];
  for (const tc of tr[1].matchAll(/<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/g)) {
   const paras = [...tc[1].matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)]
    .map(m => stripXml(m[1].replace(/<a:br\b[^>]*\/>/g, '\n')).trim())
    .filter(Boolean);
   cells.push(paras.join('\n'));
  }
  if (cells.length) rows.push(cells);
 }
 return markdownTable(rows);
}

function readPptx(zip) {
 const presXml = zip.get('ppt/presentation.xml')?.toString('utf8') || '';
 const presRels = parseRels(zip.get('ppt/_rels/presentation.xml.rels')?.toString('utf8') || '');
 const slidePaths = [];
 for (const m of presXml.matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)) {
  const target = resolveRel('ppt', presRels.get(m[1]));
  if (target && zip.has(target)) slidePaths.push(target);
 }
 if (!slidePaths.length) {
  slidePaths.push(...[...zip.keys()].filter(k => /^ppt\/slides\/slide\d+\.xml$/i.test(k)).sort(byNumber));
 }
 if (!slidePaths.length) return null;

 const out = [];
 slidePaths.forEach((slidePath, idx) => {
  const xml = zip.get(slidePath)?.toString('utf8') || '';
  const parts = [];
  for (const m of xml.matchAll(/<a:tbl\b[^>]*>[\s\S]*?<\/a:tbl>|<p:txBody\b[^>]*>[\s\S]*?<\/p:txBody>/g)) {
   if (m[0].startsWith('<a:tbl')) {
    const tbl = parsePptxTable(m[0]);
    if (tbl) parts.push(tbl);
   } else {
    const paras = [...m[0].matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)]
     .map(p => stripXml(p[1].replace(/<a:br\b[^>]*\/>/g, '\n')).trim())
     .filter(Boolean);
    if (paras.length) parts.push(paras.join('\n'));
   }
  }
  // Speaker notes via slide relationships if present.
  const base = path.posix.basename(slidePath);
  const relsPath = `ppt/slides/_rels/${base}.rels`;
  const sRels = parseRels(zip.get(relsPath)?.toString('utf8') || '');
  let notesText = '';
  for (const target of sRels.values()) {
   if (!/notesSlide/i.test(target)) continue;
   const nPath = resolveRel('ppt/slides', target);
   const nXml = zip.get(nPath)?.toString('utf8') || '';
   const nParas = [...nXml.matchAll(/<p:txBody\b[^>]*>([\s\S]*?)<\/p:txBody>/g)]
    .flatMap(b => [...b[0].matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)])
    .map(p => stripXml(p[1]).trim())
    .filter(t => t && !/^\d+$/.test(t));
   if (nParas.length) notesText = nParas.join(' ');
  }
  const slideBody = parts.join('\n\n') || '(empty slide)';
  out.push(`## Slide ${idx + 1}\n\n${slideBody}${notesText ? `\n\n> Notes: ${notesText}` : ''}`);
 });
 return { text: tidy(out.join('\n\n')), office: 'pptx', slides: slidePaths.length };
}

function readOdf(zip, ext) {
 const xml = zip.get('content.xml')?.toString('utf8');
 if (!xml) return null;
 const text = tidy(stripXml(
  xml
   .replace(/<text:tab\b[^>]*\/>/g, '\t')
   .replace(/<text:line-break\b[^>]*\/>/g, '\n')
   .replace(/<\/text:(?:p|h)>/g, '\n')
   .replace(/<\/table:table-cell>/g, '\t')
   .replace(/<\/table:table-row>/g, '\n')
 ));
 return { text, office: ext.slice(1) };
}

async function readOffice(filePath) {
 const ext = path.extname(String(filePath || '')).toLowerCase();
 if (!READ_EXTS.has(ext)) return null;
 const buffer = await fs.promises.readFile(filePath);
 const zip = readZip(buffer, name => {
  if (ext.startsWith('.od')) return name === 'content.xml';
  if (ext === '.docx' || ext === '.docm') return name === 'word/document.xml' || name === 'word/footnotes.xml';
  if (ext === '.xlsx' || ext === '.xlsm') return name === 'xl/sharedStrings.xml' || name === 'xl/workbook.xml' || name === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/sheet\d+\.xml$/i.test(name);
  if (ext === '.pptx') return name === 'ppt/presentation.xml' || name === 'ppt/_rels/presentation.xml.rels' || /^ppt\/slides\/slide\d+\.xml$/i.test(name) || /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/i.test(name) || /^ppt\/notesSlides\/notesSlide\d+\.xml$/i.test(name);
  return false;
 });
 if (!zip || !zip.size) return { error: `Could not read ${path.basename(filePath)} as a valid Office archive` };
 if (ext.startsWith('.od')) return readOdf(zip, ext) || { error: `No readable content found in ${path.basename(filePath)}` };
 if (ext === '.docx' || ext === '.docm') return readDocx(zip) || { error: `No document body found in ${path.basename(filePath)}` };
 if (ext === '.xlsx' || ext === '.xlsm') return readXlsx(zip) || { error: `No worksheets found in ${path.basename(filePath)}` };
 return readPptx(zip) || { error: `No slides found in ${path.basename(filePath)}` };
}

// ---- Clean Shared OOXML Metadata (zero vendor spoofing, zero stray thumbnails) ---------------------------------------

function resolveLocale(lang) {
 const code = String(lang || 'en').toLowerCase().slice(0, 2);
 return LOCALE_INFO[code] || LOCALE_INFO.en;
}

function corePropsXml(title = '', creator = '') {
 const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
 return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
 <dc:title>${escXml(title)}</dc:title>
 <dc:creator>${escXml(creator)}</dc:creator>
 <dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>
 <dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>
</cp:coreProperties>`;
}

function appPropsXml() {
 return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
 <Application>OpenGhost</Application>
</Properties>`;
}

// ---- DOCX Writer -----------------------------------------------------------------------------------------------------

function parseInlineRuns(text, lang) {
 const src = String(text ?? '');
 const out = [];
 const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g;
 let last = 0;
 const emit = (val, opts = {}) => {
  if (!val) return;
  const rPr = [
   opts.bold ? '<w:b/>' : '',
   opts.italic ? '<w:i/>' : '',
   opts.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>' : '',
   `<w:lang w:val="${lang}"/>`,
  ].filter(Boolean).join('');
  out.push(`<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${escXml(val)}</w:t></w:r>`);
 };
 for (const m of src.matchAll(re)) {
  if (m.index > last) emit(src.slice(last, m.index));
  if (m[1] !== undefined) emit(m[1], { bold: true });
  else if (m[2] !== undefined) emit(m[2], { italic: true });
  else if (m[3] !== undefined) emit(m[3], { code: true });
  last = m.index + m[0].length;
 }
 if (last < src.length) emit(src.slice(last));
 return out.join('') || `<w:r><w:rPr><w:lang w:val="${lang}"/></w:rPr><w:t/></w:r>`;
}

function markdownToBlocks(markdown) {
 const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
 const blocks = [];
 for (let i = 0; i < lines.length;) {
  const line = lines[i];
  if (!line.trim()) { i++; continue; }
  if (/^-{3,}$|^\*{3,}$|^_{3,}$/.test(line.trim())) { blocks.push({ type: 'rule' }); i++; continue; }
  const h = /^(#{1,4})\s+(.*)$/.exec(line);
  if (h) { blocks.push({ type: 'heading', level: h[1].length, text: h[2].trim() }); i++; continue; }
  // Markdown table
  if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
   const splitRow = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim().replace(/<br\s*\/?>/gi, '\n'));
   const rows = [splitRow(line)];
   i += 2;
   while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { rows.push(splitRow(lines[i])); i++; }
   blocks.push({ type: 'table', rows });
   continue;
  }
  // Bullet list
  if (/^\s*[-*+]\s+/.test(line)) {
   const items = [];
   while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*[-*+]\s+/, '').trim()); i++; }
   blocks.push({ type: 'bullets', items });
   continue;
  }
  // Numbered list
  if (/^\s*\d+[.)]\s+/.test(line)) {
   const items = [];
   while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*\d+[.)]\s+/, '').trim()); i++; }
   blocks.push({ type: 'numbered', items });
   continue;
  }
  // Paragraph
  const para = [];
  while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s+|[-*+]\s+|\d+[.)]\s+|-{3,}$)/.test(lines[i])) {
   if (lines[i].includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) break;
   para.push(lines[i].trim());
   i++;
  }
  if (para.length) blocks.push({ type: 'paragraph', text: para.join(' ') });
 }
 return blocks;
}

function buildDocx(spec, locale) {
 const lang = spec.language || locale.lang;
 const paper = (spec.page_size || spec.pageSize || locale.paper).toLowerCase() === 'letter' ? 'letter' : 'a4';
 const landscape = !!spec.landscape;
 const dims = paper === 'letter' ? { w: 12240, h: 15840 } : { w: 11906, h: 16838 };
 const pgW = landscape ? dims.h : dims.w;
 const pgH = landscape ? dims.w : dims.h;
 const usableW = pgW - 2880; // 1 inch left + right margins

 const contentBlocks = Array.isArray(spec.blocks) && spec.blocks.length
  ? spec.blocks
  : typeof spec.markdown === 'string' && spec.markdown.trim()
   ? markdownToBlocks(spec.markdown)
   : typeof spec.content === 'string' && spec.content.trim()
    ? markdownToBlocks(spec.content)
    : [];
 const blocks = [];
 const firstBlock = contentBlocks[0];
 const sameTitle = spec.title && firstBlock?.type === 'heading' && Number(firstBlock.level || 1) === 1
  && String(firstBlock.text || '').trim().toLowerCase() === String(spec.title).trim().toLowerCase();
 if (spec.title && !sameTitle) blocks.push({ type: 'heading', level: 1, text: spec.title });
 if (spec.subtitle) blocks.push({ type: 'subtitle', text: spec.subtitle });
 blocks.push(...contentBlocks);

 const bodyXml = [];
 for (const b of blocks) {
  if (!b || typeof b !== 'object') continue;
  if (b.type === 'page_break') {
   bodyXml.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
  } else if (b.type === 'rule') {
   bodyXml.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="6" w:color="CBD5E1"/></w:pBdr><w:spacing w:before="120" w:after="160"/></w:pPr></w:p>');
  } else if (b.type === 'heading') {
   const lvl = Math.min(3, Math.max(1, Number(b.level) || 1));
   bodyXml.push(`<w:p><w:pPr><w:pStyle w:val="Heading${lvl}"/></w:pPr>${parseInlineRuns(b.text || '', lang)}</w:p>`);
  } else if (b.type === 'subtitle') {
   bodyXml.push(`<w:p><w:pPr><w:spacing w:after="200"/></w:pPr><w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="24"/><w:lang w:val="${lang}"/></w:rPr><w:t xml:space="preserve">${escXml(b.text || '')}</w:t></w:r></w:p>`);
  } else if (b.type === 'bullets' || b.type === 'numbered') {
   const numId = b.type === 'numbered' ? '2' : '1';
   for (const item of Array.isArray(b.items) ? b.items : []) {
    bodyXml.push(`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr><w:spacing w:after="80"/></w:pPr>${parseInlineRuns(item, lang)}</w:p>`);
   }
  } else if (b.type === 'table') {
   const rows = Array.isArray(b.rows) ? b.rows : [];
   const allRows = Array.isArray(b.headers) && b.headers.length ? [b.headers, ...rows] : rows;
   if (!allRows.length) continue;
   const colCount = Math.max(1, ...allRows.map(r => (Array.isArray(r) ? r.length : 0)));
   const colW = Math.floor(usableW / colCount);
   const grid = Array.from({ length: colCount }, () => `<w:gridCol w:w="${colW}"/>`).join('');
   const trs = allRows.map((row, rIdx) => {
    const isHead = rIdx === 0;
    const tcs = Array.from({ length: colCount }, (_, cIdx) => {
     const raw = Array.isArray(row) ? (row[cIdx] ?? '') : '';
     const lines = String(raw).split('\n');
     const ps = lines.map(line => {
      const runs = isHead
       ? `<w:r><w:rPr><w:b/><w:color w:val="0F172A"/><w:lang w:val="${lang}"/></w:rPr><w:t xml:space="preserve">${escXml(line)}</w:t></w:r>`
       : parseInlineRuns(line, lang);
      return `<w:p><w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr>${runs}</w:p>`;
     }).join('');
     const shd = isHead ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>' : '';
     return `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/>${shd}<w:tcMar><w:top w:w="90" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar></w:tcPr>${ps}</w:tc>`;
    }).join('');
    return `<w:tr>${isHead ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${tcs}</w:tr>`;
   }).join('');
   bodyXml.push(`<w:tbl><w:tblPr><w:tblW w:w="${usableW}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/></w:tblBorders></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${trs}</w:tbl><w:p><w:pPr><w:spacing w:after="100"/></w:pPr></w:p>`);
  } else {
   bodyXml.push(`<w:p><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr>${parseInlineRuns(b.text || '', lang)}</w:p>`);
  }
 }

 const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
 <w:body>
  ${bodyXml.join('\n  ')}
  <w:sectPr>
   <w:pgSz w:w="${pgW}" w:h="${pgH}"${landscape ? ' w:orient="landscape"' : ''}/>
   <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
  </w:sectPr>
 </w:body>
</w:document>`;

 const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
 <w:docDefaults>
  <w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:color w:val="1E293B"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="${lang}"/></w:rPr></w:rPrDefault>
  <w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>
 </w:docDefaults>
 <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
 <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="140"/></w:pPr><w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr></w:style>
 <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="100"/></w:pPr><w:rPr><w:b/><w:color w:val="1E293B"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>
 <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="180" w:after="80"/></w:pPr><w:rPr><w:b/><w:color w:val="334155"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>
</w:styles>`;

 const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
 <w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="540" w:hanging="260"/></w:pPr></w:lvl></w:abstractNum>
 <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="540" w:hanging="260"/></w:pPr></w:lvl></w:abstractNum>
 <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
 <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;

 const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
 <w:themeFontLang w:val="${lang}"/>
</w:settings>`;

 const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="xml" ContentType="application/xml"/>
 <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
 <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
 <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
 <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
 <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
 <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

 const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
 <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
 <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

 const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
 <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
 <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
</Relationships>`;

 return {
  buffer: writeZip([
   { name: '[Content_Types].xml', data: contentTypes },
   { name: '_rels/.rels', data: rootRels },
   { name: 'docProps/core.xml', data: corePropsXml(spec.title || '', spec.author || '') },
   { name: 'docProps/app.xml', data: appPropsXml() },
   { name: 'word/document.xml', data: documentXml },
   { name: 'word/_rels/document.xml.rels', data: docRels },
   { name: 'word/styles.xml', data: stylesXml },
   { name: 'word/numbering.xml', data: numberingXml },
   { name: 'word/settings.xml', data: settingsXml },
  ]),
  meta: { format: 'docx', blocks: blocks.length, paper, language: lang },
 };
}

// ---- XLSX Writer -----------------------------------------------------------------------------------------------------

function sanitizeSheetName(name, fallback, used) {
 let clean = String(name || fallback).replace(/[:\\/?*\[\]]/g, ' ').trim().slice(0, 31) || fallback;
 let candidate = clean, n = 2;
 while (used.has(candidate.toLowerCase())) {
  const suffix = ` (${n++})`;
  candidate = `${clean.slice(0, 31 - suffix.length)}${suffix}`;
 }
 used.add(candidate.toLowerCase());
 return candidate;
}

function buildXlsx(spec, locale) {
 const rawSheets = Array.isArray(spec.sheets) && spec.sheets.length
  ? spec.sheets
  : [{ name: spec.title || 'Sheet1', headers: spec.headers, columns: spec.columns, rows: spec.rows || [] }];

 const sharedStrings = [];
 const sharedMap = new Map();
 const intern = str => {
  const key = String(str);
  if (sharedMap.has(key)) return sharedMap.get(key);
  const idx = sharedStrings.length;
  sharedStrings.push(key);
  sharedMap.set(key, idx);
  return idx;
 };

 const usedNames = new Set();
 const sheetFiles = [];
 const wbSheetsXml = [];
 const wbRelsXml = [];
 const ctOverrides = [];
 let totalRows = 0;

 rawSheets.forEach((sheet, idx) => {
  const sheetId = idx + 1;
  const sName = sanitizeSheetName(sheet?.name, `Sheet${sheetId}`, usedNames);
  // The tool speaks of `headers` (agent-tools.js, write_office); `columns` is the older name.
  const cols = Array.isArray(sheet?.headers) && sheet.headers.length ? sheet.headers : Array.isArray(sheet?.columns) ? sheet.columns : null;
  const dataRows = Array.isArray(sheet?.rows) ? sheet.rows : [];
  const allRows = [];
  if (cols && cols.length) {
   allRows.push(cols);
   for (const r of dataRows) {
    if (Array.isArray(r)) allRows.push(r);
    else if (r && typeof r === 'object') allRows.push(cols.map(c => r[c] ?? ''));
   }
  } else {
   for (const r of dataRows) if (Array.isArray(r)) allRows.push(r);
  }
  totalRows += allRows.length;

  const widths = [];
  const rowsXml = allRows.map((row, rIdx) => {
   const rNum = rIdx + 1;
   const isHead = rIdx === 0 && allRows.length > 1;
   const cellsXml = row.map((val, cIdx) => {
    const ref = `${columnLetters(cIdx)}${rNum}`;
    const strLen = String(val ?? '').length;
    widths[cIdx] = Math.min(48, Math.max(widths[cIdx] || 10, strLen + 3));
    const style = isHead ? ' s="1"' : ' s="2"';
    if (val === null || val === undefined || val === '') return `<c r="${ref}"${style}/>`;
    if (typeof val === 'number' && Number.isFinite(val)) return `<c r="${ref}"${style}><v>${val}</v></c>`;
    if (typeof val === 'boolean') return `<c r="${ref}" t="b"${style}><v>${val ? 1 : 0}</v></c>`;
    const s = String(val);
    if (s.startsWith('=') && s.length > 1) return `<c r="${ref}"${style}><f>${escXml(s.slice(1))}</f></c>`;
    return `<c r="${ref}" t="s"${style}><v>${intern(s)}</v></c>`;
   }).join('');
   return `<row r="${rNum}"${isHead ? ' ht="22" customHeight="1"' : ''}>${cellsXml}</row>`;
  }).join('\n  ');

  const colsXml = widths.length
   ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
   : '';
  const freezeXml = allRows.length > 1 ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
 ${freezeXml}
 ${colsXml}
 <sheetData>
  ${rowsXml}
 </sheetData>
</worksheet>`;

  sheetFiles.push({ name: `xl/worksheets/sheet${sheetId}.xml`, data: sheetXml });
  wbSheetsXml.push(`<sheet name="${escXml(sName)}" sheetId="${sheetId}" r:id="rId${sheetId}"/>`);
  wbRelsXml.push(`<Relationship Id="rId${sheetId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetId}.xml"/>`);
  ctOverrides.push(`<Override PartName="/xl/worksheets/sheet${sheetId}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
 });

 const stylesRid = rawSheets.length + 1;
 const sharedRid = rawSheets.length + 2;
 wbRelsXml.push(`<Relationship Id="rId${stylesRid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`);
 wbRelsXml.push(`<Relationship Id="rId${sharedRid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>`);

 const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
 <sheets>${wbSheetsXml.join('')}</sheets>
</workbook>`;

 const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wbRelsXml.join('')}</Relationships>`;

 const sharedXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">
 ${sharedStrings.map(s => `<si><t xml:space="preserve">${escXml(s)}</t></si>`).join('\n ')}
</sst>`;

 const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
 <fonts count="2">
  <font><sz val="11"/><color rgb="FF1E293B"/><name val="Calibri"/></font>
  <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
 </fonts>
 <fills count="3">
  <fill><patternFill patternType="none"/></fill>
  <fill><patternFill patternType="gray125"/></fill>
  <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>
 </fills>
 <borders count="2">
  <border><left/><right/><top/><bottom/><diagonal/></border>
  <border><left style="thin"><color rgb="FFE2E8F0"/></left><right style="thin"><color rgb="FFE2E8F0"/></right><top style="thin"><color rgb="FFE2E8F0"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>
 </borders>
 <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
 <cellXfs count="3">
  <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
  <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
  <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
 </cellXfs>
</styleSheet>`;

 const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="xml" ContentType="application/xml"/>
 <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
 <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
 <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
 ${ctOverrides.join('\n ')}
 <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
 <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

 const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
 <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
 <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

 return {
  buffer: writeZip([
   { name: '[Content_Types].xml', data: contentTypes },
   { name: '_rels/.rels', data: rootRels },
   { name: 'docProps/core.xml', data: corePropsXml(spec.title || '', spec.author || '') },
   { name: 'docProps/app.xml', data: appPropsXml() },
   { name: 'xl/workbook.xml', data: workbookXml },
   { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
   { name: 'xl/styles.xml', data: stylesXml },
   { name: 'xl/sharedStrings.xml', data: sharedXml },
   ...sheetFiles,
  ]),
  meta: { format: 'xlsx', sheets: rawSheets.length, rows: totalRows, language: spec.language || locale.lang },
 };
}

// ---- PPTX Writer (True 16:9 widescreen screen16x9) -------------------------------------------------------------------

function pptTextBox({ id, name, x, y, cx, cy, paragraphs }) {
 return `<p:sp>
  <p:nvSpPr><p:cNvPr id="${id}" name="${escXml(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
  <p:txBody><a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720"/><a:lstStyle/>${paragraphs}</p:txBody>
 </p:sp>`;
}

function pptTableShape({ id, x, y, cx, cy, rows, lang, dark }) {
 const cols = Math.max(1, ...rows.map(r => r.length));
 const colW = Math.floor(cx / cols);
 const rowH = Math.min(540000, Math.floor(cy / Math.max(1, rows.length)));
 const headBg = dark ? '1E293B' : 'F1F5F9';
 const bodyBg = dark ? '111827' : 'FFFFFF';
 const headFg = dark ? 'F8FAFC' : '0F172A';
 const bodyFg = dark ? 'E2E8F0' : '334155';
 const grid = Array.from({ length: cols }, () => `<a:gridCol w="${colW}"/>`).join('');
 const trs = rows.map((row, rIdx) => {
  const isHead = rIdx === 0;
  const cells = Array.from({ length: cols }, (_, cIdx) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="${lang}" sz="${isHead ? 1500 : 1400}"${isHead ? ' b="1"' : ''}><a:solidFill><a:srgbClr val="${isHead ? headFg : bodyFg}"/></a:solidFill></a:rPr><a:t>${escXml(row[cIdx] ?? '')}</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="${isHead ? headBg : bodyBg}"/></a:solidFill></a:tcPr></a:tc>`).join('');
  return `<a:tr h="${rowH}">${cells}</a:tr>`;
 }).join('');
 return `<p:graphicFrame>
  <p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>
  <p:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${rowH * rows.length}"/></p:xfrm>
  <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${grid}</a:tblGrid>${trs}</a:tbl></a:graphicData></a:graphic>
 </p:graphicFrame>`;
}

function buildPptx(spec, locale) {
 const lang = spec.language || locale.lang;
 const dark = spec.theme === 'dark';
 const bg = dark ? '0F172A' : 'FFFFFF';
 const fg = dark ? 'F8FAFC' : '0F172A';
 const subFg = dark ? '94A3B8' : '475569';
 const accent = dark ? '60A5FA' : '2563EB';

 const slides = Array.isArray(spec.slides) && spec.slides.length
  ? spec.slides
  : [{ title: spec.title || 'Presentation', subtitle: spec.subtitle || '' }];

 const zipEntries = [];
 const sldIdsXml = [];
 const presRelsXml = [
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>',
 ];
 const ctOverrides = [
  '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>',
  '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>',
  '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>',
  '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>',
 ];

 slides.forEach((slide, idx) => {
  const n = idx + 1;
  const rid = `rId${n + 1}`;
  sldIdsXml.push(`<p:sldId id="${255 + n}" r:id="${rid}"/>`);
  presRelsXml.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${n}.xml"/>`);
  ctOverrides.push(`<Override PartName="/ppt/slides/slide${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);

  const shapes = [];
  let nextId = 2;
  const tableRows = Array.isArray(slide.table)
   ? slide.table
   : (slide.table && typeof slide.table === 'object'
    ? [...(Array.isArray(slide.table.headers) && slide.table.headers.length ? [slide.table.headers] : []), ...(Array.isArray(slide.table.rows) ? slide.table.rows : [])]
    : []);
  const isCover = idx === 0 && !slide.bullets?.length && !tableRows.length && !slide.text;

  // Subtle accent bar
  shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="${nextId++}" name="AccentBar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="731520" y="${isCover ? 2150000 : 540000}"/><a:ext cx="685800" cy="54000"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${accent}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`);

  if (slide.title) {
   shapes.push(pptTextBox({
    id: nextId++, name: 'Title',
    x: 731520, y: isCover ? 2350000 : 700000, cx: 10728960, cy: isCover ? 1100000 : 860000,
    paragraphs: `<a:p><a:r><a:rPr lang="${lang}" sz="${isCover ? 4000 : 2800}" b="1"><a:solidFill><a:srgbClr val="${fg}"/></a:solidFill></a:rPr><a:t>${escXml(slide.title)}</a:t></a:r></a:p>`,
   }));
  }

  let bodyY = isCover ? 3550000 : 1680000;
  if (slide.subtitle) {
   shapes.push(pptTextBox({
    id: nextId++, name: 'Subtitle',
    x: 731520, y: bodyY, cx: 10728960, cy: 620000,
    paragraphs: `<a:p><a:r><a:rPr lang="${lang}" sz="${isCover ? 2200 : 1800}"><a:solidFill><a:srgbClr val="${subFg}"/></a:solidFill></a:rPr><a:t>${escXml(slide.subtitle)}</a:t></a:r></a:p>`,
   }));
   bodyY += 680000;
  }

  const bodyParas = [];
  if (typeof slide.text === 'string' && slide.text.trim()) {
   for (const line of slide.text.split(/\r?\n/).filter(Boolean)) {
    bodyParas.push(`<a:p><a:pPr><a:spcAft><a:spcPts val="1000"/></a:spcAft></a:pPr><a:r><a:rPr lang="${lang}" sz="1800"><a:solidFill><a:srgbClr val="${fg}"/></a:solidFill></a:rPr><a:t>${escXml(line)}</a:t></a:r></a:p>`);
   }
  }
  if (Array.isArray(slide.bullets) && slide.bullets.length) {
   for (const item of slide.bullets) {
    bodyParas.push(`<a:p><a:pPr marL="285750" indent="-171450"><a:spcAft><a:spcPts val="900"/></a:spcAft><a:buChar char="•"/></a:pPr><a:r><a:rPr lang="${lang}" sz="1900"><a:solidFill><a:srgbClr val="${fg}"/></a:solidFill></a:rPr><a:t>${escXml(item)}</a:t></a:r></a:p>`);
   }
  }
  if (bodyParas.length) {
   const hasTable = tableRows.length > 0;
   const h = hasTable ? 2100000 : (6200000 - bodyY);
   shapes.push(pptTextBox({ id: nextId++, name: 'Body', x: 731520, y: bodyY, cx: 10728960, cy: Math.max(900000, h), paragraphs: bodyParas.join('') }));
   bodyY += Math.max(900000, h) + 180000;
  }

  if (tableRows.length) {
   shapes.push(pptTableShape({ id: nextId++, x: 731520, y: bodyY, cx: 10728960, cy: Math.max(1200000, 6200000 - bodyY), rows: tableRows, lang, dark }));
  }

  const slideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
 <p:cSld>
  <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bg}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
  <p:spTree>
   <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
   <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
   ${shapes.join('\n   ')}
  </p:spTree>
 </p:cSld>
 <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;

  const slideRels = [
   '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>',
  ];

  if (typeof slide.notes === 'string' && slide.notes.trim()) {
   slideRels.push(`<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${n}.xml"/>`);
   ctOverrides.push(`<Override PartName="/ppt/notesSlides/notesSlide${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`);
   const notesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
 <p:cSld><p:spTree>
  <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
  <p:grpSpPr/>
  <p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="${lang}"/><a:t>${escXml(slide.notes.trim())}</a:t></a:r></a:p></p:txBody></p:sp>
 </p:spTree></p:cSld>
</p:notes>`;
   const notesRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${n}.xml"/>
</Relationships>`;
   zipEntries.push({ name: `ppt/notesSlides/notesSlide${n}.xml`, data: notesXml });
   zipEntries.push({ name: `ppt/notesSlides/_rels/notesSlide${n}.xml.rels`, data: notesRels });
  }

  zipEntries.push({ name: `ppt/slides/slide${n}.xml`, data: slideXml });
  zipEntries.push({ name: `ppt/slides/_rels/slide${n}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slideRels.join('')}</Relationships>` });
 });

 // True 16:9 widescreen (13.333" x 7.5" = 12192000 x 6858000 EMU, type="screen16x9")
 const presentationXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
 <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
 <p:sldIdLst>${sldIdsXml.join('')}</p:sldIdLst>
 <p:sldSz cx="12192000" cy="6858000" type="screen16x9"/>
 <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`;

 const slideMasterXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
 <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
 <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
 <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`;

 const slideMasterRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
 <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`;

 const slideLayoutXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
 <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`;

 const slideLayoutRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`;

 const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="OpenGhost">
 <a:themeElements>
  <a:clrScheme name="OpenGhost">
   <a:dk1><a:srgbClr val="0F172A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
   <a:dk2><a:srgbClr val="334155"/></a:dk2><a:lt2><a:srgbClr val="F1F5F9"/></a:lt2>
   <a:accent1><a:srgbClr val="2563EB"/></a:accent1><a:accent2><a:srgbClr val="0EA5E9"/></a:accent2>
   <a:accent3><a:srgbClr val="10B981"/></a:accent3><a:accent4><a:srgbClr val="F59E0B"/></a:accent4>
   <a:accent5><a:srgbClr val="8B5CF6"/></a:accent5><a:accent6><a:srgbClr val="EC4899"/></a:accent6>
   <a:hlink><a:srgbClr val="2563EB"/></a:hlink><a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink>
  </a:clrScheme>
  <a:fontScheme name="OpenGhost">
   <a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
   <a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
  </a:fontScheme>
  <a:fmtScheme name="OpenGhost"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
 </a:themeElements>
</a:theme>`;

 const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="xml" ContentType="application/xml"/>
 ${ctOverrides.join('\n ')}
 <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
 <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

 const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
 <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
 <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

 return {
  buffer: writeZip([
   { name: '[Content_Types].xml', data: contentTypes },
   { name: '_rels/.rels', data: rootRels },
   { name: 'docProps/core.xml', data: corePropsXml(spec.title || '', spec.author || '') },
   { name: 'docProps/app.xml', data: appPropsXml() },
   { name: 'ppt/presentation.xml', data: presentationXml },
   { name: 'ppt/_rels/presentation.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRelsXml.join('')}</Relationships>` },
   { name: 'ppt/slideMasters/slideMaster1.xml', data: slideMasterXml },
   { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: slideMasterRels },
   { name: 'ppt/slideLayouts/slideLayout1.xml', data: slideLayoutXml },
   { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: slideLayoutRels },
   { name: 'ppt/theme/theme1.xml', data: themeXml },
   ...zipEntries,
  ]),
  meta: { format: 'pptx', slides: slides.length, aspect: '16:9', language: lang },
 };
}

async function writeOffice(filePath, spec = {}, options = {}) {
 const ext = path.extname(String(filePath || '')).toLowerCase();
 if (!WRITE_EXTS.has(ext)) {
  return { error: `Unsupported Office extension "${ext || '(none)'}". Use .docx, .xlsx, or .pptx.` };
 }
 const locale = resolveLocale(options.lang || spec.lang || 'en');
 const built = ext === '.docx'
  ? buildDocx(spec, locale)
  : ext === '.xlsx'
   ? buildXlsx(spec, locale)
   : buildPptx(spec, locale);
 const existed = fs.existsSync(filePath);
 await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
 await fs.promises.writeFile(filePath, built.buffer);
 return { path: filePath, created: !existed, bytes: built.buffer.length, ...built.meta };
}

module.exports = { isOffice, isWritableOffice, readOffice, writeOffice, readZip, writeZip };
