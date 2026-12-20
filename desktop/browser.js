'use strict';

const { app, clipboard, Menu, nativeImage, session, webContents } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { fileURLToPath } = require('node:url');
const Lang = require('./lang');
const Pictures = require('./pictures');

const PARTITION = 'persist:browser';
const WORLD = 1077;
const WAIT = { load: 30000, stop: 15000, call: 12000, quiet: [300, 2000], pointer: 70 };
// The agent's pointer on screen: its way takes base + slope × log2(distance / size + 1) ms, at most `most`, and `fix` ms
// more to be brought back after a move longer than `long` px (the same numbers as CURSOR in browser-panel.js).
const POINTER = { base: 170, slope: 92, size: 24, most: 560, long: 140, fix: 120 };
const SNAPSHOT = { view: 9000, full: 40000, frame: 6000 };
const SHOT = { max: 1280, quality: 82, tall: 4 };
const PREVIEW = { maxWidth: 720, quality: 74 };
const UPLOAD = { files: 10, each: 100 * 1024 * 1024, total: 200 * 1024 * 1024 };
const READ_MAX = 4 * 1024 * 1024;
const WAIT_MAX = 60;
const ALLOWED = new Set(['clipboard-sanitized-write', 'fullscreen', 'pointerLock']);
// The browser names itself a plain Chrome on the computer it really runs on. Not on a Mac: there Google refuses a new
// sign-in to a browser that calls itself Chrome and is not ("This browser or app may not be secure"), and lets in the
// one that says what it is, so on a Mac the name is left as Electron gives it.
const PLAIN = process.platform !== 'darwin';
const SYSTEM = { win32: 'Windows NT 10.0; Win64; x64', darwin: 'Macintosh; Intel Mac OS X 10_15_7' }[process.platform] || 'X11; Linux x86_64';
const UA = `Mozilla/5.0 (${SYSTEM}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
const KEYS = {
 enter: ['Enter', 'Enter', 13, '\r'], return: ['Enter', 'Enter', 13, '\r'], tab: ['Tab', 'Tab', 9], escape: ['Escape', 'Escape', 27], esc: ['Escape', 'Escape', 27],
 backspace: ['Backspace', 'Backspace', 8], delete: ['Delete', 'Delete', 46], space: [' ', 'Space', 32, ' '],
 arrowup: ['ArrowUp', 'ArrowUp', 38], arrowdown: ['ArrowDown', 'ArrowDown', 40], arrowleft: ['ArrowLeft', 'ArrowLeft', 37], arrowright: ['ArrowRight', 'ArrowRight', 39],
 up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39],
 pageup: ['PageUp', 'PageUp', 33], pagedown: ['PageDown', 'PageDown', 34], home: ['Home', 'Home', 36], end: ['End', 'End', 35],
};
const MODIFIERS = { alt: 1, control: 2, ctrl: 2, meta: 4, cmd: 4, win: 4, shift: 8 };

// Everything below runs inside the page, in an isolated world the page's own scripts can't see.
function install(base = 1) {
 if (window.__og) return;
 const ACTIVE = new Set(['link', 'button', 'combobox', 'listbox', 'textbox', 'searchbox', 'checkbox', 'radio', 'slider', 'spinbutton', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'treeitem', 'file input', 'clickable']);
 const TYPING = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton']);
 const INPUTS = { button: 'button', submit: 'button', reset: 'button', image: 'button', checkbox: 'checkbox', radio: 'radio', range: 'slider', search: 'searchbox', file: 'file input', number: 'spinbutton', hidden: '' };
 const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'META', 'LINK', 'svg', 'SVG', 'CANVAS', 'VIDEO', 'AUDIO', 'OBJECT', 'EMBED']);
 const INLINE = new Set(['SPAN', 'B', 'I', 'EM', 'STRONG', 'SMALL', 'MARK', 'CODE', 'SUB', 'SUP', 'ABBR', 'TIME', 'FONT', 'U', 'S', 'Q', 'CITE', 'BR', 'WBR', 'DATA', 'VAR', 'KBD', 'SAMP', 'BDI', 'BDO']);
 const SELECTOR = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=option],[role=switch],[role=combobox],[role=textbox],[role=searchbox],[contenteditable=""],[contenteditable=true],[onclick]';
 // The browser's own pickers: a field of these types takes its value in one form only, set at once (browser_type),
 // since typed keys and its calendar or palette (drawn outside the page) never reach it.
 const PICKERS = { date: ['YYYY-MM-DD', '2026-05-31'], time: ['HH:MM', '14:30'], 'datetime-local': ['YYYY-MM-DDTHH:MM', '2026-05-31T14:30'], month: ['YYYY-MM', '2026-05'], week: ['YYYY-Www', '2026-W22'], color: ['#rrggbb', '#3366ff'] };
 // The fields a button without a name may belong to (a calendar beside a date, a cross in a search box).
 const FIELDS = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=image]):not([type=file]):not([type=range]),textarea';
 // What an icon means, read from the words in its classes, its symbol's or picture's name and its test id: a control
 // with no name of its own (a calendar, a cross, a bin) is told by its icon. Directions go with arrows.
 const ICONS = new Map(Object.entries({
  calendar: 'calendar calender datepicker datetimepicker daterange date dates', clock: 'clock time timepicker', search: 'search magnifier magnify loupe',
  close: 'close times xmark dismiss', clear: 'clear eraser', menu: 'menu hamburger burger navicon', 'show password': 'eye eyeslash visibility reveal',
  attach: 'attach attachment paperclip', upload: 'upload', download: 'download', edit: 'edit pencil', delete: 'delete trash bin garbage', plus: 'plus add', minus: 'minus subtract',
  settings: 'settings gear cog cogs', cart: 'cart basket', user: 'user account profile person avatar', like: 'heart like favorite favourite', share: 'share', filter: 'filter funnel', sort: 'sort',
  info: 'info', help: 'help question', phone: 'phone', mail: 'mail envelope email', print: 'print printer', home: 'home house', notifications: 'bell notification notifications', star: 'star',
  play: 'play', pause: 'pause', copy: 'copy clipboard duplicate', refresh: 'refresh reload sync', location: 'location pin marker geo', lock: 'lock', more: 'dots ellipsis kebab meatballs',
  check: 'check tick checkmark', send: 'send', microphone: 'mic microphone', camera: 'camera', expand: 'expand', collapse: 'collapse', previous: 'prev previous', next: 'next', 'sign out': 'logout signout',
 }).flatMap(([meaning, words]) => words.split(' ').map(word => [word, meaning])));
 const ARROWS = new Set(['arrow', 'chevron', 'caret', 'angle', 'triangle']);
 const TOWARD = { left: 'left arrow', prev: 'left arrow', previous: 'left arrow', back: 'left arrow', right: 'right arrow', next: 'right arrow', forward: 'right arrow', down: 'down arrow', up: 'up arrow' };
 const state = { next: base, refs: new Map(), ids: new WeakMap(), document: Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16)).join('-') };
 const clean = text => (text || '').replace(/\s+/g, ' ').trim();
 const cut = (text, max) => text.length > max ? `${text.slice(0, max - 1)}…` : text;
 const quote = (text, max = 100) => `"${cut(clean(text), max).replace(/"/g, '\'')}"`;
 const styleOf = el => el.ownerDocument.defaultView.getComputedStyle(el);
 const shown = el => { const style = styleOf(el); return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0.02; };

 function rectOf(el) {
  const r = el.getBoundingClientRect();
  let x = 0, y = 0, view = el.ownerDocument.defaultView;
  while (view && view.frameElement) {
   const f = view.frameElement.getBoundingClientRect();
   x += f.left + view.frameElement.clientLeft;
   y += f.top + view.frameElement.clientTop;
   view = view.parent;
  }
  return { left: r.left + x, top: r.top + y, right: r.right + x, bottom: r.bottom + y, width: r.width, height: r.height };
 }

 function roleOf(el) {
  const role = el.getAttribute('role');
  if (role) return role.split(/\s+/)[0];
  return nativeRole(el);
 }

 function nativeRole(el) {
  const tag = el.tagName;
  if (tag === 'A') return el.hasAttribute('href') ? 'link' : '';
  if (tag === 'BUTTON' || tag === 'SUMMARY') return 'button';
  if (tag === 'SELECT') return el.multiple ? 'listbox' : 'combobox';
  if (tag === 'TEXTAREA') return 'textbox';
  if (tag === 'INPUT') {
   const type = (el.getAttribute('type') || 'text').toLowerCase();
   return type in INPUTS ? INPUTS[type] : 'textbox';
  }
  if (el.isContentEditable && !el.parentElement?.isContentEditable) return 'textbox';
  if (/^H[1-6]$/.test(tag)) return 'heading';
  return '';
 }

 // A page may give a real control a role that is no control (a day button of a calendar grid marked gridcell, a link
 // marked presentation): it still is one. A role that only hides what it is gives way to what it is.
 const NATIVE = 'a[href],button,input:not([type=hidden]),select,textarea,summary';
 function controlRole(el, role) {
  if (!role || role === 'heading' || ACTIVE.has(role)) return '';
  if (!el.matches(NATIVE) && !(/^(gridcell|cell|row|rowheader|columnheader|listitem|presentation|none|generic|img|image|graphics-\w+)$/.test(role) && !el.querySelector(SELECTOR) && (clickable(el) || pickerIcon(el)))) return '';
  if (!/^(presentation|none|generic|img|image|graphics-\w+)$/.test(role)) return role;
  return nativeRole(el) || 'clickable';
 }

 function clickable(el) {
  if (el.hasAttribute('onclick')) return true;
  if (el.querySelector(SELECTOR)) return false;
  if (styleOf(el).cursor !== 'pointer') return false;
  const parent = el.parentElement;
  return !parent || styleOf(parent).cursor !== 'pointer';
 }

 // The words an element and its first few inner parts are drawn with: classes, test ids, a symbol's or picture's name.
 function signs(el) {
  const words = [];
  const add = text => words.push(...String(text || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean));
  const read = node => {
   for (const name of ['class', 'data-icon', 'data-testid', 'id', 'name']) add(node.getAttribute(name));
   if (/^use$/i.test(node.tagName)) add((node.getAttribute('href') || node.getAttribute('xlink:href') || '').split('#').pop());
   if (/^(img|image)$/i.test(node.tagName)) add((node.getAttribute('src') || node.getAttribute('href') || '').split(/[?#]/)[0].split('/').pop().replace(/\.\w+$/, ''));
  };
  read(el);
  add((backgroundOf(el).split(/[?#]/)[0].split('/').pop() || '').replace(/\.\w+$/, ''));
  for (const node of [...el.querySelectorAll('*')].slice(0, 12)) read(node);
  return words;
 }

 function iconOf(el) {
  const words = signs(el);
  for (const word of words) {
   if (ARROWS.has(word)) return words.map(other => TOWARD[other]).find(Boolean) || 'arrow';
   if (ICONS.has(word)) return ICONS.get(word);
  }
  return '';
 }

 // The one field a control stands beside, within a few levels of it and right next to it on the same line (a calendar
 // at the end of a date, a cross inside a search box): none when there are several, or when it stands apart.
 function fieldOf(el) {
  for (let up = el.parentElement, k = 0; up && k < 3; up = up.parentElement, k++) {
   const found = [...up.querySelectorAll(FIELDS)].filter(field => !el.contains(field));
   if (found.length > 1) return null;
   if (found.length !== 1) continue;
   const field = found[0], a = rectOf(el), b = rectOf(field);
   const across = Math.max(0, a.left - b.right, b.left - a.right), down = Math.max(0, a.top - b.bottom, b.top - a.bottom);
   return shown(field) && across <= 16 && down <= 4 ? field : null;
  }
  return null;
 }

 // The calendar or clock beside a date field that opens its picker, also when the page did not mark it as a control
 // (no pointer cursor, no role): a small icon with no text, next to one field.
 function pickerIcon(el) {
  if (el.childElementCount > 3) return false;
  const r = rectOf(el);
  if (r.width < 6 || r.height < 6 || r.width > 64 || r.height > 64 || clean(el.textContent) || el.querySelector(SELECTOR)) return false;
  return /^(calendar|clock)$/.test(iconOf(el)) && shown(el) && !!fieldOf(el);
 }

 // A check box or radio button the page hides behind a drawing of its own is clicked through its label.
 function standIn(el, seen = () => true) {
  if (el.tagName !== 'INPUT' || !/^(checkbox|radio)$/.test(el.type)) return null;
  return [...(el.labels || [])].find(label => shown(label) && seen(rectOf(label))) || null;
 }

 function labelText(label, control) {
  let text = '';
  const walker = label.ownerDocument.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if (!control.contains(node)) text += ` ${node.data}`;
  return text;
 }

 function nameOf(el, role) {
  const by = el.getAttribute('aria-labelledby');
  let name = el.getAttribute('aria-label') || (by ? by.split(/\s+/).map(id => el.ownerDocument.getElementById(id)?.innerText || '').join(' ') : '');
  if (!name && el.labels?.length) name = [...el.labels].map(label => labelText(label, el)).join(' ');
  if (!name && TYPING.has(role)) name = el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || '';
  if (!name && el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(el.type)) name = el.value;
  if (!name && !TYPING.has(role)) name = el.innerText;
  if (!name) name = el.getAttribute('title') || el.querySelector?.('img[alt]')?.alt || el.querySelector?.('svg title')?.textContent || '';
  return clean(name);
 }

 function idOf(el) {
  let id = state.ids.get(el);
  if (!id) {
   id = state.next++;
   state.ids.set(el, id);
   state.refs.set(id, new WeakRef(el));
  }
  return id;
 }

 function href(el) {
  const raw = el.getAttribute('href') || '';
  if (!raw || raw.startsWith('#') || /^javascript:/i.test(raw)) return '';
  try {
   const url = new URL(el.href);
   return cut(url.origin === location.origin ? `${url.pathname}${url.search}` : `${url.host}${url.pathname}`, 80);
  } catch {
   return '';
  }
 }

 function describe(el, role = roleOf(el) || (clickable(el) ? 'clickable' : el.tagName.toLowerCase())) {
  let text = role;
  const name = nameOf(el, role);
  if (name) text += ` ${quote(name)}`;
  else if (/^(button|clickable|link|menuitem|gridcell)$/.test(role)) {
   // Only a control of an icon's size is told by its icon: the words of a large card are no icon.
   const box = rectOf(el), icon = box.width <= 96 && box.height <= 96 ? iconOf(el) : '', field = fieldOf(el);
   if (icon) text += ` icon=${quote(icon)}`;
   if (field) text += ` for [${idOf(field)}]`;
  }
  if (TYPING.has(role) && el.tagName !== 'SELECT') {
   if (el.tagName === 'INPUT' && Object.hasOwn(PICKERS, el.type)) text += ` type=${el.type}`;
   const value = el.isContentEditable ? el.innerText : el.value;
   if (el.type === 'password') { if (value) text += ' value=••••'; }
   else if (clean(value)) text += ` value=${quote(value, 160)}`;
   if (name !== clean(el.getAttribute('placeholder') || '') && el.getAttribute('placeholder') && !clean(value)) text += ` placeholder=${quote(el.getAttribute('placeholder'))}`;
   if (el.readOnly || el.getAttribute('aria-readonly') === 'true') text += ' readonly';
  }
  if (el.tagName === 'INPUT' && el.type === 'file') {
   if (el.accept) text += ` accept=${quote(el.accept)}`;
   if (el.multiple) text += ' multiple';
   if (el.webkitdirectory) text += ' directory';
   if (el.files?.length) text += ` selected=${quote([...el.files].map(file => file.name).join(', '), 160)}`;
   if (!shown(el) || !rectOf(el).width || !rectOf(el).height) text += ' hidden';
  }
  if (el.tagName === 'SELECT') {
   const options = [...el.options].map(option => clean(option.text)).filter(Boolean);
   const chosen = el.selectedOptions[0];
   if (chosen) text += ` = ${quote(chosen.text)}`;
   text += ` options: ${options.slice(0, 15).join(' | ')}${options.length > 15 ? ` … ${options.length - 15} more` : ''}`;
  }
  if (/^(checkbox|radio|switch|menuitemcheckbox|menuitemradio)$/.test(role)) {
   const on = typeof el.checked === 'boolean' ? el.checked : el.getAttribute('aria-checked') === 'true';
   text += on ? ' checked' : ' unchecked';
  }
  if (el.getAttribute('aria-expanded')) text += el.getAttribute('aria-expanded') === 'true' ? ' expanded' : ' collapsed';
  if (el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-current') && el.getAttribute('aria-current') !== 'false') text += ' current';
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') text += ' disabled';
  if (role === 'link') { const target = href(el); if (target) text += ` -> ${target}`; }
  if (el.ownerDocument.activeElement === el) text += ' focused';
  return text;
 }

 function ownText(el) {
  let text = '';
  for (const node of el.childNodes) if (node.nodeType === 3) text += node.data;
  return clean(text);
 }

 function snapshot({ full = false, max = full ? 40000 : 9000 } = {}) {
  const vw = innerWidth, vh = innerHeight;
  const lines = [], refs = {}, holes = [];
  let size = 0, skipped = 0, visited = 0;
  const push = text => {
   if (size + text.length > max) { skipped++; return; }
   lines.push(text);
   size += text.length + 1;
  };
  const inView = r => r.width >= 1 && r.height >= 1 && (full || (r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw));
  const children = el => {
   if (el.shadowRoot) for (const child of el.shadowRoot.children) visit(child);
   for (const child of el.children) visit(child);
  };
  const visit = el => {
   if (++visited > 20000 || el.getAttribute('aria-hidden') === 'true' || el.hidden) return;
   // A drawing is passed over, unless it is itself what is clicked (a cross or a calendar drawn in SVG).
   if (SKIP.has(el.tagName) && !(el.tagName === 'svg' && (clickable(el) || pickerIcon(el)))) return;
   const role = roleOf(el), acting = controlRole(el, role);
   if (ACTIVE.has(role) || acting || (!role && (clickable(el) || pickerIcon(el)))) {
    if ((inView(rectOf(el)) && shown(el)) || standIn(el, inView)) {
     const id = idOf(el), text = describe(el, acting || role || 'clickable');
     refs[id] = cut(text, 140);
     push(`[${id}] ${text}`);
    }
    if (role !== 'listbox') return;
   } else if (role === 'heading') {
    if (inView(rectOf(el)) && shown(el)) push(`heading${/^H[1-6]$/.test(el.tagName) ? ` ${el.tagName[1]}` : ''} ${quote(el.innerText, 160)}`);
    if (!el.querySelector(SELECTOR)) return;
   } else if (el.tagName === 'IMG') {
    const alt = clean(el.alt);
    if (alt && alt.length > 1 && inView(rectOf(el)) && shown(el)) push(`img ${quote(alt)}`);
    return;
   } else if (el.tagName === 'IFRAME') {
    let doc = null;
    try { doc = el.contentDocument; } catch {}
    if (doc?.body) children(doc.body);
    else if (inView(rectOf(el))) {
     // A frame of another site: the main process reads it in a world of its own and puts it in this place.
     const before = lines.length;
     push(`iframe${el.title ? ` ${quote(el.title)}` : ''} (content not readable)`);
     if (lines.length > before) holes.push({ at: before, rect: rectOf(el) });
    }
    return;
   } else if (SKIP.has(el.tagName)) {
    return;
   } else {
    const own = ownText(el);
    const flat = (own || el.children.length) && [...el.children].every(child => INLINE.has(child.tagName));
    if (flat && !el.shadowRoot && !el.querySelector(SELECTOR)) {
     const text = clean(el.innerText);
     if (text && inView(rectOf(el)) && shown(el)) push(`text ${quote(text, 240)}`);
     return;
    }
    if (own.length > 1 && inView(rectOf(el)) && shown(el)) push(`text ${quote(own, 240)}`);
   }
   children(el);
  };
  children(document.body || document.documentElement);
  // Upload controls are often hidden or live in an open shadow root/frame. They still need explicit refs, not guesses.
  const roots = new Set();let uploadNodes = 0, uploadCount = 0;
  const uploads = root => {
   if (!root || roots.has(root) || uploadCount >= 64) return;roots.add(root);
   for (const el of root.querySelectorAll('*')) {
    if (++uploadNodes > 20000 || uploadCount >= 64) break;
    if (el.tagName === 'INPUT' && el.type === 'file') {
     const id = idOf(el);uploadCount++;
     if (!refs[id]) { const text = describe(el, 'file input');refs[id] = cut(text, 140);push(`[${id}] ${text}`); }
    }
    if (el.shadowRoot) uploads(el.shadowRoot);
    if (el.tagName === 'IFRAME') { try { uploads(el.contentDocument); } catch {} }
   }
  };
  uploads(document);
  const scroller = document.scrollingElement || document.documentElement;
  const height = scroller.scrollHeight, top = scroller.scrollTop;
  return { lines, refs, holes, skipped, document: state.document, scroll: { top, height, vh, vw, below: Math.max(0, height - top - vh) } };
 }

 function element(ref) {
  const el = state.refs.get(Number(ref))?.deref();
  if (!el || !el.isConnected) throw new Error(`Element [${ref}] is no longer on the page. Take a new snapshot.`);
  return el;
 }

 function inside(node, root) {
  for (let n = node; n; n = n.parentNode || n.host) if (n === root) return true;
  return false;
 }

 function point(ref) {
  const el = element(ref), box = rectOf(el), label = standIn(el);
  // A hidden or tiny check box is clicked on its label, as a person would.
  const at = label && (!shown(el) || box.width < 4 || box.height < 4) ? label : el;
  at.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  const r = rectOf(at), vw = innerWidth, vh = innerHeight;
  const x = Math.min(Math.max(r.left + Math.min(r.width / 2, 40), 1), vw - 1);
  const y = Math.min(Math.max(r.top + r.height / 2, 1), vh - 1);
  let hit = document.elementFromPoint(x, y);
  while (hit?.shadowRoot) {
   const deeper = hit.shadowRoot.elementFromPoint(x, y);
   if (!deeper || deeper === hit) break;
   hit = deeper;
  }
  const own = !hit || inside(hit, at) || inside(at, hit) || (hit.tagName === 'IFRAME' && at.ownerDocument !== document);
  return { x, y, label: describe(el), covered: own ? '' : describe(hit), picker: pickerOf(el) };
 }

 const pickerOf = el => el.tagName === 'INPUT' && Object.hasOwn(PICKERS, el.type) ? el.type : '';
 // What browser_type needs to know of a field before it types: whether the browser's own picker fills it, whether it
 // is read-only, what it holds.
 function field(ref) {
  const el = element(ref);
  const focus = el.ownerDocument.activeElement;
  return { picker: pickerOf(el), readonly: !!el.readOnly || el.getAttribute('aria-readonly') === 'true', value: valueOf(el), focused: !!focus && (focus === el || el.contains(focus)) };
 }
 const valueOf = el => el.isContentEditable ? el.innerText : String(el.value ?? '');
 // A value of a picker field in its one form, from the forms people write it in: a date day first with dots or
 // dashes, or with slashes when only one reading is possible; a time with am or pm; a date and time with a space.
 function pickerValue(type, given) {
  const text = clean(given), pad = n => String(n).padStart(2, '0');
  const day = value => {
   let m = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
   if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
   m = value.match(/^(\d{1,2})([./-])(\d{1,2})\2(\d{4})$/);
   if (!m) return '';
   let [d, mo] = [Number(m[1]), Number(m[3])];
   if (m[2] === '/') { if (mo > 12 && d <= 12) [d, mo] = [mo, d]; else if (d <= 12) return ''; }
   return `${m[4]}-${pad(mo)}-${pad(d)}`;
  };
  const hour = value => {
   const m = value.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?\s*m?\.?$/i);
   if (!m) return '';
   let h = Number(m[1]);
   if (m[4]) h = h % 12 + (/p/i.test(m[4]) ? 12 : 0);
   return `${pad(h)}:${m[2]}${m[3] ? `:${m[3]}` : ''}`;
  };
  if (type === 'date') return day(text);
  if (type === 'time') return hour(text);
  if (type === 'datetime-local') { const [d, t] = text.split(/[T\s]+/); const a = day(d || ''), b = hour(t || ''); return a && b ? `${a}T${b}` : ''; }
  if (type === 'month') {
   const m = text.match(/^(\d{4})-(\d{1,2})$/), n = text.match(/^(\d{1,2})[./](\d{4})$/);
   return m ? `${m[1]}-${pad(m[2])}` : n ? `${n[2]}-${pad(n[1])}` : '';
  }
  if (type === 'week') { const m = text.match(/^(\d{4})-?W(\d{1,2})$/i); return m ? `${m[1]}-W${pad(m[2])}` : ''; }
  if (type === 'color') { const m = text.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i); return m ? `#${(m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]).toLowerCase()}` : ''; }
  return '';
 }
 // Sets a picker field at once, the way the page hears a person set it (input and change), so that the page's own
 // scripts, React's included, take the new value.
 function fill(ref, given) {
  const el = element(ref), type = pickerOf(el), [form, example] = PICKERS[type] || [];
  const value = type && clean(given) ? pickerValue(type, given) : '';
  if (!type || (clean(given) && !value)) throw new Error(`[${ref}] is the browser's own ${type} field: write the ${type} as ${form}, for example ${example}`);
  el.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
  if (el.value !== value) throw new Error(`[${ref}] did not take "${value}"`);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return el.value;
 }

 function choose(ref, wanted) {
  const el = element(ref);
  if (el.tagName !== 'SELECT') throw new Error(`[${ref}] is not a dropdown list. Click it and then click the option you need.`);
  const want = clean(String(wanted)).toLowerCase();
  const options = [...el.options];
  const option = options.find(o => clean(o.text).toLowerCase() === want || o.value.toLowerCase() === want)
   || options.find(o => clean(o.text).toLowerCase().includes(want));
  if (!option) throw new Error(`No option like "${wanted}" in [${ref}]. Options: ${options.map(o => clean(o.text)).filter(Boolean).slice(0, 40).join(' | ')}`);
  el.focus();
  el.value = option.value;
  option.selected = true;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return clean(option.text);
 }

 function reveal(ref) {
  element(ref).scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  return true;
 }

 // The picture an element shows, for the agent to show the user (show_pictures): the largest image seen in it, or its
 // own background picture, with the address of the largest size the page offers for it, and where it is drawn on the
 // screen, for a shot of it when there is no address to fetch. Nothing on the page moves.
 const area = r => Math.max(0, r.width) * Math.max(0, r.height);
 function widest(img) {
  let best = img.currentSrc || img.src, most = 0;
  const set = img.getAttribute('srcset') || img.closest('picture')?.querySelector('source[srcset]')?.getAttribute('srcset') || '';
  for (const part of set.split(/,\s+/)) {
   const [url, size] = part.trim().split(/\s+/), width = parseFloat(size) || 0;
   if (url && /w$/.test(size || '') && width > most) { most = width; best = new URL(url, img.baseURI).href; }
  }
  return best;
 }
 function backgroundOf(el) {
  const url = styleOf(el).backgroundImage.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
  return url ? new URL(url, el.baseURI).href : '';
 }
 // An element with no picture of its own (the name or the price of a product, the link under its photo) stands for
 // the photo of the card it is in: up to `PICTURE_UP` levels up, the nearest of the pictures there worth a look.
 const PICTURE_UP = 5, PICTURE_LEAST = 2500;
 function picturesIn(el) {
  return (el.tagName === 'IMG' ? [el] : [...el.querySelectorAll('img')]).filter(img => shown(img) && area(rectOf(img)) > 64);
 }
 function pictureOf(el) {
  let images = picturesIn(el);
  images.sort((a, b) => area(rectOf(b)) - area(rectOf(a)));
  if (!images[0] && !backgroundOf(el)) {
   const at = rectOf(el), middle = r => [r.left + r.width / 2, r.top + r.height / 2];
   const [x, y] = middle(at);
   for (let up = el.parentElement, k = 0; up && up !== document.body && k < PICTURE_UP; up = up.parentElement, k++) {
    const near = picturesIn(up).filter(img => area(rectOf(img)) >= PICTURE_LEAST);
    if (!near.length) continue;
    const far = img => { const [u, v] = middle(rectOf(img)); return Math.hypot(u - x, v - y); };
    images = near.sort((a, b) => far(a) - far(b));
    break;
   }
  }
  if (images[0]) return { src: widest(images[0]), rect: rectOf(images[0]), alt: clean(images[0].alt) };
  return { src: backgroundOf(el), rect: rectOf(el), alt: clean(el.getAttribute('aria-label') || el.title || '') };
 }
 function image(ref) {
  return pictureOf(element(ref));
 }
 // A part of the screen marked on a screenshot: the picture under its middle, when the part is mostly that picture.
 function imageIn(x, y, width, height) {
  const part = { left: x, top: y, right: x + width, bottom: y + height, width, height };
  for (const hit of document.elementsFromPoint(x + width / 2, y + height / 2)) {
   const src = hit.tagName === 'IMG' ? widest(hit) : backgroundOf(hit);
   if (!src || !shown(hit)) continue;
   const r = rectOf(hit), both = area({ width: Math.min(r.right, part.right) - Math.max(r.left, part.left), height: Math.min(r.bottom, part.bottom) - Math.max(r.top, part.top) });
   if (both >= 0.6 * area(part) && both >= 0.4 * area(r)) return { src, rect: r, alt: clean(hit.alt || '') };
   break;
  }
  return { src: '', rect: part, alt: '' };
 }
 // The main photos of the page (show_pictures with photos): the gallery of the listing, product or place the page is
 // about. Its largest photo on the screen first, then the others of the gallery it is in, also those the gallery keeps
 // out of sight; last the photo the page names for links to it. Icons, logos, the page's head and foot and the photos of
 // other offers further down do not count. Nothing on the page moves.
 const PHOTO = { least: 200, up: 6 };
 function photoSource(img) {
  const own = widest(img);
  if (/^https?:/i.test(own)) return own;
  const lazy = ['data-src', 'data-lazy-src', 'data-original', 'data-lazy'].map(name => img.getAttribute(name)).find(Boolean);
  try { return lazy ? new URL(lazy, img.baseURI).href : ''; } catch { return ''; }
 }
 function isPhoto(img) {
  if (img.closest('header, nav, footer, [role="banner"], [role="navigation"]')) return false;
  if (/\b(logo|icon|avatar|sprite|badge|flag)\b/i.test(`${img.className} ${img.alt}`)) return false;
  const r = rectOf(img), wide = Math.max(r.width, img.naturalWidth || 0), tall = Math.max(r.height, img.naturalHeight || 0);
  return wide >= PHOTO.least && tall >= PHOTO.least / 2 && !!photoSource(img);
 }
 function photos(count) {
  const all = [...document.querySelectorAll('img')].filter(isPhoto);
  const main = all.filter(img => shown(img)).sort((a, b) => area(rectOf(b)) - area(rectOf(a)))[0];
  let gallery = [];
  for (let up = main?.parentElement, k = 0; up && up !== document.body && k < PHOTO.up; up = up.parentElement, k++) {
   const near = all.filter(img => up.contains(img));
   if (near.length > 1) { gallery = near; break; }
  }
  // One photo in several sizes (the large one and its thumbnail) is one photo.
  const out = [], seen = new Set();
  const add = (src, alt) => {
   let key = src;
   try { const url = new URL(src); key = url.pathname.length > 12 ? url.origin + url.pathname : src; } catch {}
   if (!src || seen.has(key)) return;
   seen.add(key);
   out.push({ src, alt });
  };
  for (const img of main ? [main, ...gallery] : []) add(photoSource(img), clean(img.alt));
  const named = document.querySelector('meta[property="og:image"], meta[property="og:image:url"], meta[name="og:image"], meta[name="twitter:image"]')?.content;
  if (named) try { add(new URL(named, document.baseURI).href, ''); } catch {}
  return out.slice(0, count);
 }

 function quiet(idle, max) {
  return new Promise(resolve => {
   let timer = 0;
   const done = () => { observer.disconnect(); clearTimeout(timer); clearTimeout(cap); resolve(true); };
   const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(done, idle); });
   observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
   timer = setTimeout(done, idle);
   const cap = setTimeout(done, max);
  });
 }

 function has(text) {
  const want = String(text).toLowerCase();
  if ((document.body?.innerText || '').toLowerCase().includes(want)) return true;
  const hosts = [...document.querySelectorAll('*')].filter(el => el.shadowRoot);
  for (let k = 0; k < hosts.length; k++) {
   const root = hosts[k].shadowRoot;
   for (const child of root.children) if ((child.innerText || child.textContent || '').toLowerCase().includes(want)) return true;
   hosts.push(...[...root.querySelectorAll('*')].filter(el => el.shadowRoot));
  }
  return false;
 }

 function uploadTarget(ref, marker = '') {
  const el = element(ref);
  if (el.tagName !== 'INPUT' || el.type !== 'file') throw new Error(`[${ref}] is not a file input. Click the attachment button first, then use browser_upload for its file chooser.`);
  if (el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true') throw new Error('That file input is disabled');
  if (el.webkitdirectory) throw new Error('Directory uploads are not supported; select individual files instead');
  if (marker) el.setAttribute('data-openghost-upload', marker);
  return true;
 }
 function unmarkUpload(ref, marker) {
  const el = state.refs.get(Number(ref))?.deref();
  if (el?.getAttribute('data-openghost-upload') === marker) el.removeAttribute('data-openghost-upload');
 }
 // What has the keyboard: a field, a frame (of another site, which the main process asks itself) or nothing to type in.
 function typing() {
  let el = document.activeElement;
  for (;;) {
   if (el?.shadowRoot?.activeElement) { el = el.shadowRoot.activeElement; continue; }
   if (el?.tagName === 'IFRAME') {
    let inner = null;
    try { inner = el.contentDocument?.activeElement; } catch {}
    if (!inner) return 'frame';
    el = inner;
    continue;
   }
   break;
  }
  if (!el || el === el.ownerDocument.body || el === el.ownerDocument.documentElement) return 'none';
  return el.isContentEditable || TYPING.has(roleOf(el)) || el.matches('input:not([type=hidden]),textarea,select') ? 'field' : 'none';
 }
 window.__og = { snapshot, typing, point, choose, reveal, quiet, has, image, imageIn, photos, box: ref => rectOf(element(ref)), document: () => state.document, field, fill,
  uploadTarget, unmarkUpload, isFile: ref => { const el = element(ref);return el.tagName === 'INPUT' && el.type === 'file'; } };
}

const installed = base => `(${install.toString()})(${base});`;
const INSTALL = installed(1);
const plain = message => Object.assign(new Error(message), { plain: true });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const guests = new Map();
const downloads = [];
let shown = { open: false, id: 0 };
let ready = false;

function normalize(value) {
 const text = String(value || '').trim();
 if (!text) throw plain('url is empty');
 if (/^(https?|file|about|data):/i.test(text)) return text;
 if (text.startsWith('/')) return `file://${text}`;
 if (/^[a-zA-Z]:[\\/]/.test(text)) return `file:///${text.replace(/\\/g, '/')}`;
 if (/^(localhost|127\.0\.0\.1|\[::1\]|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(text)) return `http://${text}`;
 if (!/\s/.test(text) && /^[^\s/]+\.[a-z]{2,}(:\d+)?(\/|$|\?|#)/i.test(text)) return `https://${text}`;
 return `https://www.google.com/search?q=${encodeURIComponent(text)}`;
}

function uniqueFile(dir, name) {
 const ext = path.extname(name), stem = path.basename(name, ext) || 'download';
 let file = path.join(dir, name || 'download'), k = 1;
 while (fs.existsSync(file)) file = path.join(dir, `${stem} (${k++})${ext}`);
 return file;
}

function setup() {
 if (ready) return;
 ready = true;
 const ses = session.fromPartition(PARTITION);
 if (PLAIN) ses.setUserAgent(UA);
 ses.setPermissionRequestHandler((contents, permission, callback) => callback(ALLOWED.has(permission)));
 ses.setPermissionCheckHandler((contents, permission) => ALLOWED.has(permission));
 ses.on('will-download', (event, item, contents) => {
  item.setSavePath(uniqueFile(app.getPath('downloads'), item.getFilename()));
  item.once('done', (e, result) => {
   if (result !== 'completed') return;
   const file = item.getSavePath();
   downloads.push({ file, at: Date.now(), told: false });
   const host = contents?.hostWebContents;
   if (host && !host.isDestroyed()) host.send('browser:event', { type: 'download', file, name: path.basename(file) });
  });
 });
}

function guard(host, prefs, params) {
 delete prefs.preload;
 prefs.preload = path.join(__dirname, 'browser-preload.js');
 // Electron exposes FedCM but cannot show its account chooser. Let sites use their popup flow.
 prefs.disableBlinkFeatures = [prefs.disableBlinkFeatures, 'FedCm'].filter(Boolean).join(',');
 Object.assign(prefs, { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true, allowRunningInsecureContent: false, spellcheck: true });
 return params.partition === PARTITION && /^(https?|file|about|data):/i.test(params.src || 'about:blank');
}

function adopt(host, guest) {
 guests.set(guest.id, { guest, host, queue: Promise.resolve(), attached: false });
 guest.once('destroyed', () => guests.delete(guest.id));
 guest.on('did-start-navigation', () => { const found = guests.get(guest.id);if (found) { found.chooser = null; found.lastPreview = null; } });
 const tell = (type, data = {}) => { if (!host.isDestroyed()) host.send('browser:event', { type, id: guest.id, ...data }); };
 guest.setWindowOpenHandler(({ url, disposition }) => {
  if (disposition === 'new-window') return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 700, autoHideMenuBar: true, backgroundColor: '#ffffff' } };
  if (/^(https?|file):/i.test(url)) tell('open', { url, background: disposition === 'background-tab' });
  return { action: 'deny' };
 });
 guest.on('before-input-event', (event, input) => {
  if (input.type !== 'keyDown') return;
  const key = input.key.toLowerCase(), ctrl = input.control || input.meta;
  let handled = true;
  if (key === 'f5' || (ctrl && key === 'r')) guest.reload();
  else if (key === 'f12' || (ctrl && input.shift && key === 'i')) guest.toggleDevTools();
  else if (input.alt && key === 'arrowleft') guest.navigationHistory.goBack();
  else if (input.alt && key === 'arrowright') guest.navigationHistory.goForward();
  else if (ctrl && key === 'l') tell('key', { action: 'address' });
  else if (ctrl && key === 't') tell('key', { action: 'new' });
  else if (ctrl && key === 'w') tell('key', { action: 'close' });
  else handled = false;
  if (handled) event.preventDefault();
 });
 guest.on('context-menu', (event, params) => {
  const items = [];
  const add = (label, click, enabled = true) => items.push({ label, click, enabled });
  const line = () => { if (items.length && items.at(-1).type !== 'separator') items.push({ type: 'separator' }); };
  if (params.linkURL) {
   add(Lang.t('menu.openLink'), () => tell('open', { url: params.linkURL, background: false }));
   add(Lang.t('menu.copyLink'), () => clipboard.writeText(params.linkURL));
   line();
  }
  if (params.mediaType === 'image' && params.srcURL) {
   add(Lang.t('menu.openImage'), () => tell('open', { url: params.srcURL, background: false }));
   add(Lang.t('menu.copyImage'), () => guest.copyImageAt(params.x, params.y));
   line();
  }
  if (params.isEditable) {
   add(Lang.t('menu.cut'), () => guest.cut(), params.editFlags.canCut);
   add(Lang.t('menu.copy'), () => guest.copy(), params.editFlags.canCopy);
   add(Lang.t('menu.paste'), () => guest.paste(), params.editFlags.canPaste);
   add(Lang.t('menu.selectAll'), () => guest.selectAll());
   line();
  } else if (params.selectionText) {
   add(Lang.t('menu.copy'), () => guest.copy());
   line();
  }
  add(Lang.t('menu.back'), () => guest.navigationHistory.goBack(), guest.navigationHistory.canGoBack());
  add(Lang.t('menu.forward'), () => guest.navigationHistory.goForward(), guest.navigationHistory.canGoForward());
  add(Lang.t('menu.reload'), () => guest.reload());
  line();
  add(Lang.t('menu.inspect'), () => guest.inspectElement(params.x, params.y));
  Menu.buildFromTemplate(items).popup();
 });
}

function entry(id, host) {
 const found = guests.get(Number(id));
 if (!found || found.guest.isDestroyed() || found.host !== host) throw plain('This browser tab is gone. Open a page again with browser_navigate.');
 return found;
}

async function attach(found) {
 if (found.attached && found.guest.debugger.isAttached()) return;
 if (!found.guest.debugger.isAttached()) found.guest.debugger.attach('1.3');
 found.attached = true;
 watchFrames(found);
 await found.guest.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
 await found.guest.debugger.sendCommand('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }).catch(() => {});
}

function timed(promise, ms, message, signal = null) {
 if (signal?.aborted) return Promise.reject(plain('Stopped by the user'));
 let timer, onAbort;
 const waiters = [promise, new Promise((resolve, reject) => { timer = setTimeout(() => reject(plain(message)), ms); })];
 if (signal) waiters.push(new Promise((resolve, reject) => { onAbort = () => reject(plain('Stopped by the user')); signal.addEventListener('abort', onAbort, { once: true }); }));
 return Promise.race(waiters).finally(() => {
  clearTimeout(timer);
  if (signal && onAbort) signal.removeEventListener('abort', onAbort);
 });
}

function rest(ms, signal = null) {
 if (!signal) return sleep(ms);
 if (signal.aborted) return Promise.reject(plain('Stopped by the user'));
 let timer, onAbort;
 return new Promise((resolve, reject) => {
  timer = setTimeout(resolve, ms);
  onAbort = () => reject(plain('Stopped by the user'));
  signal.addEventListener('abort', onAbort, { once: true });
 }).finally(() => {
  clearTimeout(timer);
  signal.removeEventListener('abort', onAbort);
 });
}

async function world(guest, expression, signal = null) {
 const code = `${INSTALL}(async () => { try { return { ok: await (${expression}) }; } catch (error) { return { error: String(error && error.message || error) }; } })()`;
 const answer = await timed(guest.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]), WAIT.call, 'The page is not responding', signal);
 if (answer?.error) throw plain(answer.error);
 return answer?.ok;
}

// Frames of another site in a page (a seller's chat on a car site, the card form of a payment service, a help window)
// cannot be read from the page's own world. Each is read and used in an isolated world of its own through the browser's
// debugging channel, the way the page itself is, and its elements get numbers of their own: frame k numbers from
// k × FRAME_REFS on. A frame drawn by a process of its own (another site) has a session of its own on that channel.
const FRAME_REFS = 100000;
const FRAME_DEPTH = 3;

function watchFrames(found) {
 if (found.frames) return;
 found.frames = { sessions: new Map(), worlds: new Map(), numbers: new Map(), next: 1 };
 const { sessions, worlds } = found.frames;
 found.guest.debugger.on('message', (_event, method, params) => {
  if (method === 'Target.attachedToTarget' && params.targetInfo?.type === 'iframe') {
   sessions.set(params.targetInfo.targetId, params.sessionId);
   found.guest.debugger.sendCommand('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, params.sessionId).catch(() => {});
  } else if (method === 'Target.detachedFromTarget') {
   for (const [id, session] of sessions) if (session === params.sessionId) { sessions.delete(id); worlds.delete(id); }
  }
 });
}

const cdpOf = guest => (method, params = {}, session = '') => session ? guest.debugger.sendCommand(method, params, session) : guest.debugger.sendCommand(method, params);
const quadBox = quad => {
 const xs = [quad[0], quad[2], quad[4], quad[6]], ys = [quad[1], quad[3], quad[5], quad[7]];
 const left = Math.min(...xs), top = Math.min(...ys), right = Math.max(...xs), bottom = Math.max(...ys);
 return { left, top, right, bottom, width: right - left, height: bottom - top };
};

// Every frame below the page's own, with the session it runs in and where it is drawn in the page: `border` the box of
// its iframe element, `inner` where its own page begins, both in the pixels of the page on screen.
async function frameList(found) {
 const cdp = cdpOf(found.guest), list = new Map();
 const walk = (node, session, top) => {
  if (!top) list.set(node.frame.id, { id: node.frame.id, url: node.frame.url, parent: node.frame.parentId, session });
  for (const child of node.childFrames || []) walk(child, session, false);
 };
 walk((await cdp('Page.getFrameTree')).frameTree, '', true);
 for (const [id, session] of found.frames.sessions) {
  const tree = await cdp('Page.getFrameTree', {}, session).catch(() => null);
  if (!tree) continue;
  const known = list.get(id);
  list.set(id, { id, url: tree.frameTree.frame.url, parent: known?.parent || tree.frameTree.frame.parentId, session });
  walk(tree.frameTree, session, true);
 }
 // The session of a frame's parent holds its iframe element, measured from the top of that session's own page.
 const shift = new Map([['', { x: 0, y: 0 }]]);
 const placed = async frame => {
  if (frame.placed !== undefined) return frame.placed;
  frame.placed = null;
  const parent = frame.parent ? list.get(frame.parent) : null;
  if (parent) await placed(parent);
  const session = parent ? parent.session : '';
  if (!shift.has(session)) {
   const root = [...list.values()].find(item => item.session === session && found.frames.sessions.get(item.id) === session);
   const at = root ? await placed(root) : null;
   shift.set(session, at ? { x: at.inner.left, y: at.inner.top } : null);
  }
  const by = shift.get(session);
  if (!by) return null;
  try {
   const owner = await cdp('DOM.getFrameOwner', { frameId: frame.id }, session);
   const model = (await cdp('DOM.getBoxModel', { backendNodeId: owner.backendNodeId }, session)).model;
   const move = box => ({ ...box, left: box.left + by.x, right: box.right + by.x, top: box.top + by.y, bottom: box.bottom + by.y });
   frame.owner = { backendNodeId: owner.backendNodeId, session };
   frame.placed = { border: move(quadBox(model.border)), inner: move(quadBox(model.content)) };
  } catch {}
  return frame.placed;
 };
 for (const frame of list.values()) await placed(frame);
 return [...list.values()].filter(frame => frame.placed && frame.placed.inner.width >= 1 && frame.placed.inner.height >= 1);
}

function frameNumber(found, id) {
 const numbers = found.frames.numbers;
 if (!numbers.has(id)) numbers.set(id, found.frames.next++);
 return numbers.get(id);
}

async function frameWorld(found, frame, expression) {
 const cdp = cdpOf(found.guest), worlds = found.frames.worlds, base = frameNumber(found, frame.id) * FRAME_REFS + 1;
 const code = `${installed(base)}(async () => { try { return { ok: await (${expression}) }; } catch (error) { return { error: String(error && error.message || error) }; } })()`;
 for (let attempt = 0; ; attempt++) {
  let world = worlds.get(frame.id);
  try {
   if (!world || world.session !== frame.session) {
    const made = await cdp('Page.createIsolatedWorld', { frameId: frame.id, worldName: 'openghost', grantUniveralAccess: false }, frame.session);
    world = { context: made.executionContextId, session: frame.session };
    worlds.set(frame.id, world);
   }
   const reply = await timed(cdp('Runtime.evaluate', { expression: code, contextId: world.context, awaitPromise: true, returnByValue: true }, frame.session), WAIT.call, 'The page is not responding');
   if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description || reply.exceptionDetails.text);
   const answer = reply.result?.value;
   if (answer?.error) throw plain(answer.error);
   return answer?.ok;
  } catch (error) {
   // A frame that went to another page has a new world: it is made again, once.
   if (error.plain) throw error;
   worlds.delete(frame.id);
   if (attempt) throw plain(`The embedded frame could not be read: ${error.message}`);
  }
 }
}

// Moves what a frame's world measured (a point, a box, a picture's box) into the pixels of the page on screen.
function shifted(value, at) {
 if (!value || typeof value !== 'object') return value;
 const out = { ...value };
 if (Number.isFinite(out.x) && Number.isFinite(out.y)) {
  out.x = Math.min(Math.max(out.x + at.left, at.left + 1), at.right - 1);
  out.y = Math.min(Math.max(out.y + at.top, at.top + 1), at.bottom - 1);
 }
 for (const [key, by] of [['left', at.left], ['right', at.left], ['top', at.top], ['bottom', at.top]]) if (Number.isFinite(out[key])) out[key] += by;
 if (out.rect) out.rect = shifted(out.rect, at);
 return out;
}

// Calls a function of the page's script on element ref, in the world of the frame the number belongs to.
async function onRef(found, ref, name, ...args) {
 const number = Number(ref), expression = `__og.${name}(${[number, ...args].map(arg => JSON.stringify(arg)).join(', ')})`;
 const k = Math.floor(number / FRAME_REFS);
 if (!k || !found.frames) return world(found.guest, expression);
 const id = [...found.frames.numbers].find(([, n]) => n === k)?.[0];
 let frame = id && (await frameList(found)).find(item => item.id === id);
 if (!frame) throw plain(`Element [${ref}] is no longer on the page. Take a new snapshot.`);
 // A frame partly out of sight is brought in first, as a person would scroll to it.
 if (name === 'point' && frame.owner) {
  await cdpOf(found.guest)('DOM.scrollIntoViewIfNeeded', { backendNodeId: frame.owner.backendNodeId }, frame.owner.session).catch(() => {});
  frame = (await frameList(found)).find(item => item.id === id) || frame;
 }
 return shifted(await frameWorld(found, frame, expression), frame.placed.inner);
}

// The snapshot with the frames of other sites read into it, each in the place of its iframe line.
async function withFrames(found, snap, full) {
 if (!snap.holes?.length) return snap;
 let frames;
 try { frames = await frameList(found); } catch { return snap; }
 const near = (a, b) => Math.abs(a.left - b.left) < 3 && Math.abs(a.top - b.top) < 3 && Math.abs(a.width - b.width) < 3 && Math.abs(a.height - b.height) < 3;
 const fill = async (part, at, depth) => {
  for (const hole of [...(part.holes || [])].reverse()) {
   const rect = { left: hole.rect.left + at.x, top: hole.rect.top + at.y, width: hole.rect.width, height: hole.rect.height };
   const frame = frames.find(item => near(item.placed.border, rect));
   if (!frame) continue;
   let inner;
   try { inner = await frameWorld(found, frame, `__og.snapshot(${JSON.stringify({ full, max: SNAPSHOT.frame })})`); } catch { continue; }
   if (depth < FRAME_DEPTH) await fill(inner, { x: frame.placed.inner.left, y: frame.placed.inner.top }, depth + 1);
   let host = '';
   try { host = new URL(frame.url).host.replace(/^www\./, ''); } catch {}
   const head = `${part.lines[hole.at].replace(' (content not readable)', '')}${host ? ` from ${host}` : ''}`;
   part.lines[hole.at] = inner.lines.length ? [`${head}:`, ...inner.lines.map(line => `  ${line}`)].join('\n') : `${head} (empty)`;
   Object.assign(part.refs, inner.refs);
   part.skipped += inner.skipped;
  }
 };
 await fill(snap, { x: 0, y: 0 }, 1);
 return snap;
}

// Whether a field has the keyboard, in the page or in one of its frames.
async function typingTo(found) {
 const top = await world(found.guest, '__og.typing()').catch(() => 'field');
 if (top !== 'frame') return top === 'field';
 if (!found.frames) return true;
 const frames = await frameList(found).catch(() => []);
 for (const frame of frames) if (await frameWorld(found, frame, '__og.typing()').catch(() => '') === 'field') return true;
 return false;
}

// Whether the text is on the page or in one of its frames.
async function hasText(found, text) {
 const expression = `__og.has(${JSON.stringify(text)})`;
 if (await world(found.guest, expression).catch(() => false)) return true;
 if (!found.frames) return false;
 const frames = await frameList(found).catch(() => []);
 for (const frame of frames) if (await frameWorld(found, frame, expression).catch(() => false)) return true;
 return false;
}

async function settle(guest, loading = false, signal = null) {
 await rest(loading ? 250 : 120, signal);
 if (guest.isLoading()) {
  let stop;
  const loaded = new Promise(resolve => { stop = resolve; guest.once('did-stop-loading', stop); });
  await timed(loaded, WAIT.stop, 'slow', signal).catch(error => {
   if (signal?.aborted) throw error;
  }).finally(() => { if (stop) guest.removeListener('did-stop-loading', stop); });
 }
 if (signal?.aborted) throw plain('Stopped by the user');
 await world(guest, `__og.quiet(${WAIT.quiet[0]}, ${WAIT.quiet[1]})`, signal).catch(error => {
  if (signal?.aborted) throw error;
 });
}

function percent(scroll) {
 const room = scroll.height - scroll.vh;
 return room > 4 ? Math.round(scroll.top / room * 100) : 0;
}

async function state(guest, { full = false, note = '', signal = null } = {}) {
 if (signal?.aborted) throw plain('Stopped by the user');
 const found = [...guests.values()].find(item => item.guest === guest);
 let snap = await world(guest, `__og.snapshot(${JSON.stringify({ full })})`, signal);
 if (signal?.aborted) throw plain('Stopped by the user');
 if (found?.frames) snap = await withFrames(found, snap, full);
 if (signal?.aborted) throw plain('Stopped by the user');
 const { scroll } = snap, head = [];
 if (note) head.push(note);
 head.push(`Page: ${guest.getTitle() || '(no title)'}`, `URL: ${guest.getURL()}`);
 if (guest.isLoading()) head.push('The page is still loading.');
 const screens = scroll.height / Math.max(1, scroll.vh);
 head.push(screens > 1.05 ? `Viewport ${scroll.vw}×${scroll.vh}, scrolled ${percent(scroll)}% of a page ${screens.toFixed(1)} screens tall.` : `Viewport ${scroll.vw}×${scroll.vh}, the whole page fits on screen.`);
 const fresh = downloads.filter(item => !item.told);
 for (const item of fresh) { item.told = true; head.push(`Downloaded: ${item.file}`); }
 const tail = [];
 if (snap.skipped) tail.push(`[… ${snap.skipped} more lines not shown. ${full ? 'Scroll to them and take a snapshot' : 'Call browser_snapshot with full true or scroll'}.]`);
 else if (!full && scroll.below > 8) tail.push('[More content below: scroll down to see it.]');
 const body = snap.lines.length ? snap.lines.join('\n') : '(nothing readable on screen)';
 return { text: `${head.join('\n')}\n\n${body}${tail.length ? `\n${tail.join('\n')}` : ''}`, refs: snap.refs, page: guest.getURL(), document: snap.document };
}

// How long the agent's pointer takes on screen to get from where it was to x, y, as a hand does (Fitts' law): longer
// the farther, but not much longer for a long way, with the bringing back after a long move (browser-panel.js, point).
function travel(from, x, y, zoom = 1) {
 const dist = from ? Math.hypot(x - from.x, y - from.y) * zoom : 140;
 if (dist < 3) return 0;
 return Math.round(Math.min(POINTER.most, POINTER.base + POINTER.slope * Math.log2(dist / POINTER.size + 1)) + (dist > POINTER.long ? POINTER.fix : 0));
}

async function pointer(found, x, y, signal = null) {
 const { guest, host } = found;
 if (host.isDestroyed()) return;
 const ms = travel(found.pointerAt, x, y, guest.getZoomFactor?.() || 1);
 found.pointerAt = { x, y };
 host.send('browser:event', { type: 'pointer', id: guest.id, x, y, ms });
 const visible = (shown.open && (shown.id === guest.id || shown.ids?.includes(guest.id))) || shown.previewIds?.includes(guest.id);
 if (visible) await rest(ms + WAIT.pointer, signal);
}

async function mouse(guest, x, y, count = 1) {
 const send = params => guest.debugger.sendCommand('Input.dispatchMouseEvent', { x, y, ...params });
 await send({ type: 'mouseMoved' });
 for (let k = 1; k <= count; k++) {
  await send({ type: 'mousePressed', button: 'left', buttons: 1, clickCount: k });
  await send({ type: 'mouseReleased', button: 'left', buttons: 0, clickCount: k });
 }
}

function keyOf(combo) {
 const parts = String(combo || '').split('+').map(part => part.trim()).filter(Boolean);
 if (!parts.length) throw plain('key is empty');
 let modifiers = 0;
 for (const part of parts.slice(0, -1)) {
  const bit = MODIFIERS[part.toLowerCase()];
  if (!bit) throw plain(`Unknown modifier ${part}. Use Control, Alt, Shift or Meta.`);
  modifiers |= bit;
 }
 const last = parts.at(-1), known = KEYS[last.toLowerCase()];
 if (known) {
  const [key, code, vk, text] = known;
  return { key, code, vk, text: modifiers & 7 ? '' : text || '', modifiers };
 }
 if (last.length !== 1) throw plain(`Unknown key ${last}. Use Enter, Tab, Escape, Backspace, Delete, Space, arrows, PageUp, PageDown, Home, End or a single character.`);
 const upper = last.toUpperCase();
 const code = /[A-Z]/.test(upper) ? `Key${upper}` : /\d/.test(last) ? `Digit${last}` : '';
 return { key: last, code, vk: upper.charCodeAt(0), text: modifiers & 7 ? '' : last, modifiers };
}

async function press(guest, combo, commands = null) {
 const { key, code, vk, text, modifiers } = keyOf(combo);
 const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
 const down = { ...base, type: text ? 'keyDown' : 'rawKeyDown', text, unmodifiedText: text, ...(commands?.length ? { commands } : {}) };
 await guest.debugger.sendCommand('Input.dispatchKeyEvent', down);
 await guest.debugger.sendCommand('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
}

// On macOS, Select All is Cmd+A (with CDP editing command so Chromium selects the field instead of sending Ctrl+A).
async function selectAll(guest) {
 if (process.platform === 'darwin') await press(guest, 'Meta+A', ['selectAll']);
 else await press(guest, 'Control+A');
}

// Text typed key by key, for a field that refuses text put in at once (an input mask that takes only keys one by
// one). Each key goes down and up with its code on a plain keyboard, so the page's key handlers read it as typed.
const PUNCT = { '.': [190, 'Period'], ',': [188, 'Comma'], '-': [189, 'Minus'], '_': [189, 'Minus'], '/': [191, 'Slash'], ' ': [32, 'Space'], ':': [186, 'Semicolon'], ';': [186, 'Semicolon'], '+': [187, 'Equal'], '=': [187, 'Equal'], '(': [57, 'Digit9'], ')': [48, 'Digit0'], '@': [50, 'Digit2'] };
const KEYED = 300;
// The one form of each of the browser's own picker fields, for the agent (as in install's PICKERS).
const PICKED = { date: 'YYYY-MM-DD', time: 'HH:MM', 'datetime-local': 'YYYY-MM-DDTHH:MM', month: 'YYYY-MM', week: 'YYYY-Www', color: '#rrggbb' };
async function typeKeys(guest, text, check) {
 for (const char of Array.from(text).slice(0, KEYED)) {
  check();
  const upper = char.toUpperCase();
  const [vk, code] = /^[a-z]$/i.test(char) ? [upper.charCodeAt(0), `Key${upper}`] : /^\d$/.test(char) ? [char.charCodeAt(0), `Digit${char}`] : PUNCT[char] || [0, ''];
  const base = { key: char, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 0 };
  await guest.debugger.sendCommand('Input.dispatchKeyEvent', { ...base, type: 'keyDown', text: char, unmodifiedText: char });
  await guest.debugger.sendCommand('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
 }
}

async function navigate(guest, target, signal = null) {
 if (signal?.aborted) throw plain('Stopped by the user');
 const history = guest.navigationHistory;
 if (target === 'back' || target === 'forward') {
  const can = target === 'back' ? history.canGoBack() : history.canGoForward();
  if (!can) throw plain(`There is no page to go ${target} to`);
  if (target === 'back') history.goBack(); else history.goForward();
  await settle(guest, true, signal);
  return '';
 }
 if (target === 'reload') { guest.reload(); await settle(guest, true, signal); return ''; }
 const url = normalize(target);
 let failure = '';
 await timed(guest.loadURL(url), WAIT.load, 'timeout', signal).catch(error => {
  if (signal?.aborted) throw error;
  if (error.message === 'timeout') failure = 'The page takes long to load, this is what has loaded so far.';
  else if (error.code && error.code !== 'ERR_ABORTED') failure = `The page could not be opened: ${error.code}.`;
 });
 await settle(guest, false, signal);
 return failure;
}

async function saveScreenshot(files, given, image, signal) {
 if (!files?.file) throw plain('This screenshot has no working folder');
 const full = files.file(given);
 if (path.extname(full).toLowerCase() !== '.png') throw plain('Save a browser screenshot to a new .png file');
 signal.throwIfAborted();
 await fs.promises.mkdir(path.dirname(full), { recursive: true });
 files.file(given); // Recheck real parents after mkdir, including a junction into private application data.
 signal.throwIfAborted();
 const handle = await fs.promises.open(full, 'wx');
 let complete = false;
 try {
  signal.throwIfAborted();
  const data = image.toPNG();
  await handle.writeFile(data);
  signal.throwIfAborted();
  complete = true;
  return { path: full, ...image.getSize(), bytes: data.length, format: 'PNG' };
 } finally {
  await handle.close();
  if (!complete) await fs.promises.rm(full, { force: true }).catch(() => {});
 }
}

// The page's visible size in its own pixels, and whether it changed between two of them: a pixel or two of height comes
// and goes as the panel moves, and moves nothing a point is read from.
const viewSize = view => ({ width: Math.round(view?.clientWidth || 0), height: Math.round(view?.clientHeight || 0) });
const resized = (was, now) => Math.abs(was.width - now.width) > 1 || Math.abs(was.height - now.height) > 2;

async function screenshot(tab, args, signal, files) {
 const found = tab.guest ? tab : { guest: tab }, { guest } = found;
 // A private profile file cannot be laundered into an uploadable PNG by navigating to its file URL first.
 if (args.save_to !== undefined && /^file:/i.test(guest.getURL?.() || '')) {
  if (!files?.file) throw plain('This screenshot has no working folder');
  files.file(fileURLToPath(guest.getURL()));
 }
 const cdp = (method, params = {}) => guest.debugger.sendCommand(method, params);
 const full = !!args.full_page, keys = ['x', 'y', 'width', 'height'], region = keys.some(key => args[key] !== undefined), reference = args.ref !== undefined;
 if ((full && (region || reference)) || (region && reference)) throw plain('Choose full_page, an element ref, or one viewport rectangle, not several at once');
 let crop = reference ? await onRef(found, args.ref, 'box') : region ? Object.fromEntries(keys.map(key => [key, Number(args[key])])) : null;
 if (crop && reference) crop = { x: crop.left, y: crop.top, width: crop.width, height: crop.height };
 const metrics = await cdp('Page.getLayoutMetrics'), view = metrics.cssVisualViewport, content = metrics.cssContentSize;
 const width = Math.round(view.clientWidth), height = Math.round(full ? Math.min(content.height, view.clientHeight * SHOT.tall) : view.clientHeight);
 // A shot of the screen takes the page's scroll bars too, so it is as wide as the whole window of the page (innerWidth),
 // not as its visible width: wider by the bar, and by much more in a page zoomed out to fit the panel. Measured by the
 // visible width alone, every point read from the shot lands short of where it is, the more the further right and down.
 const inner = Number(full ? 0 : await world(guest, 'innerWidth').catch(() => 0)), across = inner > 0 ? inner : width;
 if (!width || !height || width * height > 64000000) throw plain('The page is too large to capture safely: choose the viewport or a smaller region');
 if (crop && (!keys.every(key => Number.isFinite(crop[key])) || crop.x < 0 || crop.y < 0 || crop.width < 1 || crop.height < 1 || crop.x + crop.width > view.clientWidth + .5 || crop.y + crop.height > view.clientHeight + .5)) throw plain('The screenshot rectangle must be inside the visible page; scroll the element into view first');
 const params = { format: 'png' };
 if (full) Object.assign(params, { captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale: 1 } });
 signal.throwIfAborted();
 const shot = await timed(cdp('Page.captureScreenshot', params), WAIT.call, 'The page did not draw a screenshot');
 signal.throwIfAborted();
 let image = nativeImage.createFromBuffer(Buffer.from(shot.data, 'base64'));
 if (image.isEmpty()) throw plain('The browser page returned an empty screenshot; wait for it to draw and try again');
 // The size of the page this shot was taken at: x and y read from it hold only while the page keeps that size.
 found.shotView = viewSize(view);
 if (crop) {
  const size = image.getSize(), k = size.width / across;
  const x = Math.round(crop.x * k), y = Math.round(crop.y * k);
  image = image.crop({ x, y, width: Math.min(size.width - x, Math.round(crop.width * k)), height: Math.min(size.height - y, Math.round(crop.height * k)) });
 }
 // Export the original native PNG, not the smaller JPEG preview the model receives. Never resize the page or app.
 const saved = args.save_to !== undefined ? await saveScreenshot(files, args.save_to, image, signal) : null;
 const pageWidth = crop ? crop.width : across, target = Math.min(pageWidth, SHOT.max);
 if (image.getSize().width !== target) image = image.resize({ width: target, quality: 'good' });
 const size = image.getSize();
 return { image: `data:image/jpeg;base64,${image.toJPEG(SHOT.quality).toString('base64')}`, width: size.width, height: size.height, scale: size.width / pageWidth, origin: { x: crop?.x || 0, y: crop?.y || 0 }, saved };
}

// A picture for the agent to show the user (show_pictures), kept for its chat: the picture of element ref, the picture
// in a part of the screen (x, y, width, height in page pixels, read from a screenshot), or the whole screen. A picture
// with an address is fetched at the largest size the page offers; anything else is cut from a shot of the screen.
async function picture(tab, args, signal) {
 const found = tab.guest ? tab : { guest: tab }, { guest } = found;
 const chat = String(args.chat || ''), page = guest.getURL(), title = guest.getTitle();
 const given = key => args[key] !== undefined && args[key] !== null && args[key] !== '';
 const part = ['x', 'y', 'width', 'height'].every(key => given(key) && Number.isFinite(Number(args[key]))) && Number(args.width) > 0 && Number(args.height) > 0;
 let seen = null;
 if (given('ref')) seen = await onRef(found, args.ref, 'image');
 else if (part) seen = await world(guest, `__og.imageIn(${['x', 'y', 'width', 'height'].map(key => Number(args[key])).join(', ')})`);
 if (seen?.src && /^(https?|data):/i.test(seen.src)) {
  const kept = await Pictures.fromWeb(chat, seen.src, page, signal, !!args.sealed).catch(() => null);
  // A thumbnail the page drew larger than it is would look worse than the shot of it.
  if (kept && kept.width >= seen.rect.width * 0.8) return { ...kept, page, title, alt: seen.alt, from: 'picture' };
 }
 const metrics = await guest.debugger.sendCommand('Page.getLayoutMetrics'), view = metrics.cssVisualViewport;
 const shot = await timed(guest.debugger.sendCommand('Page.captureScreenshot', { format: 'png' }), WAIT.call, 'The page did not draw a screenshot');
 let image = nativeImage.createFromBuffer(Buffer.from(shot.data, 'base64'));
 const rect = seen?.rect || null;
 if (rect) {
  const inner = Number(await world(guest, 'innerWidth').catch(() => 0)), k = image.getSize().width / (inner > 0 ? inner : view.clientWidth);
  const left = Math.max(0, rect.left), top = Math.max(0, rect.top), right = Math.min(view.clientWidth, rect.left + rect.width), bottom = Math.min(view.clientHeight, rect.top + rect.height);
  if (right - left < 4 || bottom - top < 4) throw plain('That is not on the screen now: scroll it into view first');
  image = image.crop({ x: Math.round(left * k), y: Math.round(top * k), width: Math.round((right - left) * k), height: Math.round((bottom - top) * k) });
 }
 const kept = await Pictures.keep(chat, { image }, !!args.sealed);
 return { ...kept, page, title, alt: seen?.alt || '', from: rect ? 'part' : 'screen' };
}

// The main photos of the page open now (show_pictures with photos), each fetched at the largest size the page offers
// and kept for the chat. One that cannot be fetched, or is only a small thumbnail, is left out.
async function photosOf(guest, args, signal) {
 const chat = String(args.chat || ''), page = guest.getURL(), title = guest.getTitle();
 const count = Math.min(8, Math.max(1, Math.round(Number(args.count) || 4)));
 const found = await world(guest, `__og.photos(${count})`) || [];
 const pictures = [];
 for (const seen of found) {
  if (signal.aborted) break;
  const kept = await Pictures.fromWeb(chat, seen.src, page, signal, !!args.sealed).catch(() => null);
  if (kept && kept.width >= 160) pictures.push({ ...kept, page, title, alt: seen.alt, from: 'picture' });
 }
 return { pictures };
}

const MIME = { '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.gif':'image/gif', '.avif':'image/avif', '.bmp':'image/bmp', '.svg':'image/svg+xml', '.heic':'image/heic', '.pdf':'application/pdf', '.txt':'text/plain', '.csv':'text/csv', '.json':'application/json', '.zip':'application/zip', '.mp4':'video/mp4', '.webm':'video/webm', '.mp3':'audio/mpeg' };
function acceptsFile(file, accept) {
 const rules = String(accept || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
 if (!rules.length) return true;
 const ext = path.extname(file).toLowerCase(), mime = MIME[ext] || 'application/octet-stream';
 return rules.some(rule => rule === '*/*' || (rule.startsWith('.') ? rule === ext : rule.endsWith('/*') ? mime.startsWith(rule.slice(0, -1)) : rule === mime));
}

async function uploadFiles(found, args, signal, files) {
 const { guest } = found;
 const cdp = (name, params = {}, sessionId) => sessionId ? guest.debugger.sendCommand(name, params, sessionId) : guest.debugger.sendCommand(name, params);
 const current = async () => {
  signal.throwIfAborted();
  if (!args._page || !args._document || guest.getURL() !== args._page || await world(guest, '__og.document()') !== args._document) throw plain('The upload page changed or has no current snapshot. Take a fresh browser_snapshot before selecting files.');
 };
 await current();
 if (!files?.file) throw plain('This upload has no working folder');
 if (!Array.isArray(args.paths) || !args.paths.length || args.paths.length > UPLOAD.files) throw plain(`Pass 1 to ${UPLOAD.files} local file paths`);
 const paths = [], selected = [], real = new Set();let total = 0;
 for (const given of args.paths) {
  signal.throwIfAborted();
  if (typeof given !== 'string' || /^(?:https?:|data:|blob:|ogpic:|file:)/i.test(given.trim())) throw plain('Upload local file paths, not picture URLs or application picture addresses');
  const full = files.file(given), stat = await fs.promises.stat(full);
  if (!stat.isFile()) throw plain('Upload individual regular files, not folders');
  if (stat.size > UPLOAD.each || (total += stat.size) > UPLOAD.total) throw plain('Upload at most 100 MiB per file and 200 MiB in one step');
  const actual = await fs.promises.realpath(full), key = process.platform === 'win32' ? actual.toLowerCase() : actual;
  if (real.has(key)) throw plain('The same file was listed more than once');real.add(key);
  paths.push(full);selected.push({ name: path.basename(full), bytes: stat.size });
 }
 let backendNodeId, sessionId = '', marker = '', searchId = '';
 const reference = args.ref !== undefined && args.ref !== null;
 if (reference) {
  if (!Number.isInteger(Number(args.ref)) || Number(args.ref) < 1) throw plain('Pass a file input ref from the latest snapshot');
  if (Number(args.ref) >= FRAME_REFS) throw plain('This file input is in an embedded frame of another site: click its attachment button, then use browser_upload without ref for the file chooser it opens.');
  marker = crypto.randomBytes(12).toString('hex');
  try {
   await world(guest, `__og.uploadTarget(${Number(args.ref)}, ${JSON.stringify(marker)})`);
   await cdp('DOM.getDocument', { depth: 1, pierce: true });
   const result = await cdp('DOM.performSearch', { query: `[data-openghost-upload="${marker}"]`, includeUserAgentShadowDOM: true });searchId = result.searchId;
   if (result.resultCount !== 1) throw plain('The upload field changed. Take a fresh snapshot and choose it again.');
   const nodes = await cdp('DOM.getSearchResults', { searchId, fromIndex: 0, toIndex: 1 });
   const detail = await cdp('DOM.describeNode', { nodeId: nodes.nodeIds[0] });backendNodeId = detail.node.backendNodeId;
  } finally {
   if (searchId) await cdp('DOM.discardSearchResults', { searchId }).catch(() => {});
   if (marker) await world(guest, `__og.unmarkUpload(${Number(args.ref)}, ${JSON.stringify(marker)})`).catch(() => {});
  }
 } else {
  const chooser = found.chooser;
  if (!chooser || chooser.page !== args._page || chooser.document !== args._document) throw plain('Click the attachment button first, or pass the ref of a file input from the latest snapshot');
  if (!chooser.backendNodeId) throw plain('This site opened a picker that is not an HTML file input. Use its ordinary file attachment control instead.');
  ({ backendNodeId, sessionId = '' } = chooser);
 }
 const object = await cdp('DOM.resolveNode', { backendNodeId }, sessionId);const objectId = object.object?.objectId;
 if (!objectId) throw plain('The file input is gone. Open the attachment control again.');
 try {
  const result = await cdp('Runtime.callFunctionOn', { objectId, functionDeclaration: `function(){return {tag:this.tagName,type:this.type,multiple:!!this.multiple,disabled:this.matches(':disabled')||this.getAttribute('aria-disabled')==='true',directory:!!this.webkitdirectory,accept:String(this.accept||'').slice(0,4096),count:this.files?this.files.length:0}}`, returnByValue: true }, sessionId);
  const input = result.result?.value;
  if (result.exceptionDetails || input?.tag !== 'INPUT' || input.type !== 'file') throw plain('The selected element is not a usable file input');
  if (input.disabled || input.directory) throw plain(input.directory ? 'Directory uploads are not supported' : 'That file input is disabled');
  if (!input.multiple && paths.length > 1) throw plain('This input accepts only one file');
  if (input.count && args.replace !== true) throw plain('This input already has selected files. Use replace true only if the user wants that selection replaced.');
  if (!paths.every(file => acceptsFile(file, input.accept))) throw plain(`These files do not match this input's accepted types (${input.accept}). Choose the correct attachment input.`);
  await current();
  for (let k = 0; k < args.paths.length; k++) files.file(args.paths[k]);
  signal.throwIfAborted();found.chooser = null;
  try { await timed(cdp('DOM.setFileInputFiles', { backendNodeId, files: paths }, sessionId), WAIT.call, 'File selection could not be confirmed. Inspect the attachment preview before trying again.'); }
  catch (error) { if (error.plain) throw error;throw plain('File selection failed or could not be confirmed. Inspect the page before trying again; do not blindly duplicate the upload.'); }
  signal.throwIfAborted();
  return selected;
 } finally {
  await cdp('Runtime.releaseObject', { objectId }, sessionId).catch(() => {});
 }
}

// Intercept only agent input steps. The user's own clicks keep the browser's normal native file picker.
async function perform(found, name, args, signal, files) {
 await attach(found);
 if (!['browser_click', 'browser_press', 'browser_type'].includes(name)) return act(found, name, args, signal, files);
 const { guest } = found, document = await world(guest, '__og.document()');
 found.chooser = null;
 const choose = (_event, method, params, sessionId = '') => {
  if (method === 'Page.fileChooserOpened') found.chooser = { backendNodeId: params.backendNodeId, mode: params.mode, frameId: params.frameId, sessionId, page: guest.getURL(), document };
 };
 guest.debugger.on('message', choose);
 try {
  await guest.debugger.sendCommand('Page.enable');
  await guest.debugger.sendCommand('Page.setInterceptFileChooserDialog', { enabled: true });
  const result = await act(found, name, args, signal, files);
  if (found.chooser && result?.text) result.text += '\nA file chooser was opened by this step; no system dialog is waiting. Use browser_upload with local paths (without ref), or select an explicit file input from a fresh snapshot.';
  return result;
 } finally {
  guest.debugger.removeListener('message', choose);
  await guest.debugger.sendCommand('Page.setInterceptFileChooserDialog', { enabled: false }).catch(() => {});
 }
}

async function act(found, name, args, signal, files) {
 const { guest } = found;
 // A step the user stopped, or took the browser from, goes no further: it asks before each thing it does to the page.
 const check = () => { if (signal.aborted) throw plain('Stopped by the user'); };
 const wait = ms => rest(ms, signal);
 // The step's clicks or keys are in the page: from here on it only waits for the page, and the window's keyboard may go
 // back to the user (the app's window hears of it; nothing changes here).
 const done = () => { if (!found.host.isDestroyed()) found.host.send('browser:event', { type: 'input', id: guest.id }); };
 await attach(found);
 check();
 switch (name) {
  case 'browser_navigate': {
   const raw = String(args.url || '').trim(), word = raw.toLowerCase();
   const note = await navigate(guest, ['back', 'forward', 'reload'].includes(word) ? word : raw, signal);
   return state(guest, { note, signal });
  }
  case 'browser_snapshot':
   return state(guest, { full: !!args.full, signal });
  case 'browser_click': {
   let x = Number(args.x), y = Number(args.y), note = '';
   // The page may be resized under the agent (the user opens or closes the browser panel, or resizes the window): its
   // layout moves, and a point found before may now be on something else. The size the point holds for is `at`.
   const byRef = args.ref !== undefined && args.ref !== null && args.ref !== '';
   const sized = async () => viewSize((await guest.debugger.sendCommand('Page.getLayoutMetrics')).cssVisualViewport);
   const refused = (was, now) => plain(`The page changed size since your last screenshot (${was.width}×${was.height} → ${now.width}×${now.height}), so x and y read from it may point at something else now. Nothing was clicked: take a new browser_screenshot and read x and y from it, or click by ref.`);
   let at = null;
   if (byRef) {
    const spot = await onRef(found, args.ref, 'point');
    ({ x, y } = spot);
    at = await sized();
    if (spot.covered) note = `Note: at that spot [${args.ref}] is covered by ${spot.covered}, the click went there.`;
    else if (spot.picker) note = `Note: [${args.ref}] is the browser's own ${spot.picker} field; its picker is not part of the page and never shows in a snapshot. Set it with browser_type [${args.ref}] and the ${spot.picker} as ${PICKED[spot.picker]}.`;
   } else if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw plain('Pass ref from the snapshot, or x and y in page pixels');
   } else if (found.shotView) {
    at = found.shotView;
    const now = await sized();
    if (resized(at, now)) throw refused(at, now);
   }
   check();
   await pointer(found, x, y, signal);
   check();
   // Again at the press itself: the pointer takes a moment to get there, and the page may have been resized meanwhile.
   // An element is found again where it is now; a point read from a screenshot is not clicked.
   if (at) {
    const now = await sized();
    if (resized(at, now)) {
     if (!byRef) throw refused(at, now);
     ({ x, y } = await onRef(found, args.ref, 'point'));
     await pointer(found, x, y, signal);
     check();
    }
   }
   await mouse(guest, x, y, args.double ? 2 : 1);
   done();
   await settle(guest, false, signal);
   return state(guest, { note, signal });
  }
  case 'browser_type': {
   const text = String(args.text ?? ''), ref = Number(args.ref), given = args.ref !== undefined && args.ref !== null && args.ref !== '';
   let before = null, note = '';
   if (given) {
    if (await onRef(found, ref, 'isFile')) throw plain('A local file cannot be typed into this input. Use browser_upload with local file paths.');
    const kind = await onRef(found, ref, 'field');
    // The browser's own date, time or colour field takes no keys: its value is set at once.
    if (kind.picker) {
     check();
     const value = await onRef(found, ref, 'fill', text);
     if (args.submit) { await wait(60); await press(guest, 'Enter'); }
     done();
     await settle(guest, false, signal);
     return state(guest, { note: `Set [${args.ref}] to "${value}".`, signal });
    }
    const spot = await onRef(found, ref, 'point');
    check();
    await pointer(found, spot.x, spot.y, signal);
    check();
    await mouse(guest, spot.x, spot.y);
    await wait(80);
    // Read-only after the click too (some fields open up on focus): the site fills it from a picker of its own, which
    // the click may have opened.
    before = await onRef(found, ref, 'field');
    if (before.readonly && text) {
     done();
     await settle(guest, false, signal);
     return state(guest, { note: `Note: [${args.ref}] is read-only, so nothing was typed: the site fills it from a picker of its own. It was clicked: if a calendar or a list opened, choose in it; if not, click the button beside the field.`, signal });
    }
   }
   else if (!await typingTo(found)) {
    throw plain('Nothing was typed: no field has the keyboard (Control+A would select the whole page). Pass ref, the [number] of the field from the latest snapshot; a field in an embedded frame has its number there too.');
   }
   check();
   if (args.clear !== false) {
    await selectAll(guest);
    if (!text) await press(guest, 'Delete');
   }
   check();
   if (text) await guest.debugger.sendCommand('Input.insertText', { text });
   // A field that refused the text put in at once (an input mask) gets it key by key.
   if (before?.focused && text) {
    await wait(60);
    const after = await onRef(found, ref, 'field').catch(() => null);
    if (after?.focused && after.value === before.value && after.value.trim() !== text.trim()) {
     check();
     if (args.clear !== false) { await selectAll(guest); await press(guest, 'Delete'); }
     await typeKeys(guest, text, check);
     await wait(60);
     const keyed = await onRef(found, ref, 'field').catch(() => null);
     if (keyed && keyed.value === before.value) note = `Note: [${args.ref}] did not take the text, neither at once nor key by key.`;
    }
   }
   if (args.submit) { await wait(60); await press(guest, 'Enter'); }
   done();
   await settle(guest, false, signal);
   return state(guest, { note, signal });
  }
  case 'browser_select': {
   const chosen = await onRef(found, args.ref, 'choose', String(args.option ?? ''));
   done();
   await settle(guest, false, signal);
   return state(guest, { note: `Chose "${chosen}".`, signal });
  }
  case 'browser_press': {
   const count = Math.min(20, Math.max(1, Math.round(Number(args.times) || 1)));
   for (let k = 0; k < count; k++) { check(); await press(guest, args.key); }
   done();
   await settle(guest, false, signal);
   return state(guest, { signal });
  }
  case 'browser_scroll': {
   if (args.ref !== undefined && args.ref !== null && args.ref !== '') {
    await onRef(found, args.ref, 'reveal');
   } else {
    const metrics = await guest.debugger.sendCommand('Page.getLayoutMetrics');
    const view = metrics.cssVisualViewport, amount = Math.min(10, Math.max(0.1, Number(args.amount) || 0.8));
    const sign = String(args.direction || 'down').toLowerCase() === 'up' ? -1 : 1;
    await guest.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseWheel', x: view.clientWidth / 2, y: view.clientHeight / 2, deltaX: 0, deltaY: sign * view.clientHeight * amount });
   }
   await wait(250);
   await settle(guest, false, signal);
   return state(guest, { signal });
  }
  case 'browser_upload': {
   const selected = await uploadFiles(found, args, signal, files);
   done();
   const note = `Selected ${selected.map(file => JSON.stringify(file.name)).join(', ')} (${selected.reduce((n, file) => n + file.bytes, 0)} bytes) for this page. The site may upload on selection. This tool did not press Send or submit a form: inspect the attachment preview, then follow the user's sending instructions.`;
   try { await settle(guest, false, signal); return await state(guest, { note, signal }); }
   catch (error) { check(); return { text: `${note}\nThe file selection was accepted, but the updated page could not be read (${error.message}). Take a fresh snapshot before any retry; the attachment may already be present.` }; }
  }
  case 'browser_picture':
   return picture(found, args, signal);
  case 'browser_photos':
   return photosOf(guest, args, signal);
  case 'browser_screenshot': {
   const shot = await screenshot(found, args, signal, files);
   const scale = Math.abs(shot.scale - 1) < 0.01 ? 'one screenshot pixel is one page pixel' : `divide screenshot pixels by ${shot.scale.toFixed(3)}`;
   const offset = shot.origin.x || shot.origin.y ? `, then add x ${shot.origin.x}, y ${shot.origin.y} for browser_click` : ', so x and y for browser_click follow that scale';
   const saved = shot.saved ? `\nSaved PNG: ${shot.saved.path} (${shot.saved.width}×${shot.saved.height}, ${shot.saved.bytes} bytes). This is a normal unencrypted file, ready for a browser attachment.` : '';
   return { ...shot, text: `Screenshot of ${args.full_page ? 'the page from the top' : 'the viewport'}: ${guest.getTitle() || guest.getURL()}, ${shot.width}×${shot.height}; ${scale}${offset}.${saved}` };
  }
  case 'browser_read': {
   const html = await timed(guest.executeJavaScript('document.documentElement ? document.documentElement.outerHTML : ""'), WAIT.call, 'The page is not responding', signal);
   return { html: html.slice(0, READ_MAX), url: guest.getURL(), title: guest.getTitle() };
  }
  case 'browser_wait': {
   const seconds = Math.min(WAIT_MAX, Math.max(0.5, Number(args.seconds) || (args.text ? 15 : 2)));
   const until = Date.now() + seconds * 1000;
   let matched = !args.text;
   if (args.text) {
    while (Date.now() < until) {
     check();
     if (await hasText(found, String(args.text))) { matched = true; break; }
     await wait(400);
    }
   } else {
    await wait(seconds * 1000);
   }
   await settle(guest, false, signal);
   return state(guest, { note: args.text ? (matched ? `"${args.text}" is on the page.` : `"${args.text}" did not appear within ${seconds} s.`) : '', signal });
  }
  default:
   throw plain(`Unknown browser tool ${name}`);
 }
}

function run(name, args, host, signal, files = null) {
 const found = entry(args.tab, host);
 const job = found.queue.catch(() => {}).then(() => {
  if (signal?.aborted) throw plain('Stopped by the user');
  return perform(found, name, args, signal, files);
 });
 found.queue = job;
 return job;
}

// Lightweight compositor capture for the inline live preview card in chat; never attaches or interferes with CDP.
async function frame(id, host, options = {}) {
 const found = guests.get(Number(id));
 if (!found || found.guest.isDestroyed() || found.host !== host) return null;
 const { guest } = found, force = !!options?.force;
 if (found.capturing) return found.capturing;
 found.capturing = (async () => {
  try {
   const image = await guest.capturePage();
   if (!image || image.isEmpty()) return null;
   const orig = image.getSize();
   if (!orig.width || !orig.height) return null;
   const resized = orig.width > PREVIEW.maxWidth ? image.resize({ width: PREVIEW.maxWidth, quality: 'good' }) : image;
   const size = resized.getSize();
   const buf = resized.toJPEG(PREVIEW.quality);
   const zoom = guest.getZoomFactor?.() || 1;
   if (!force && found.lastPreview && buf.length === found.lastPreview.length && buf.equals(found.lastPreview)) {
    return { unchanged: true, width: size.width, height: size.height, viewWidth: orig.width, viewHeight: orig.height, zoom };
   }
   found.lastPreview = buf;
   return {
    url: `data:image/jpeg;base64,${buf.toString('base64')}`,
    width: size.width,
    height: size.height,
    viewWidth: orig.width,
    viewHeight: orig.height,
    zoom,
   };
  } catch {
   return null;
  } finally {
   found.capturing = null;
  }
 })();
 return found.capturing;
}

function setShown(value) {
 shown = {
  open: !!value?.open,
  id: Number(value?.id) || 0,
  ids: Array.isArray(value?.ids) ? value.ids.map(Number).filter(Boolean) : [],
  previewIds: Array.isArray(value?.previewIds) ? value.previewIds.map(Number).filter(Boolean) : [],
 };
}

module.exports = { PARTITION, setup, guard, adopt, run, frame, setShown };
