'use strict';
// Photo right-click menu (photo-menu.js + desktop/photo-bytes.js): pure line matrix by source, target ownership,
// safe names, verified byte formats, and source wiring. No DOM or Electron needed here.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); count++; console.log(`ok  ${name}`); };
let count = 0;

const Photo = require('../photo-menu.js');
const Bytes = require('../desktop/photo-bytes.js');
const names = lines => lines.map(line => line.name);
const pngHeader = (width, height) => {
 const bytes = new Uint8Array(33);
 bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
 const view = new DataView(bytes.buffer);
 view.setUint32(16, width); view.setUint32(20, height);
 return bytes;
};
const jpegHeader = (width, height) => new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255]);
const webpVp8x = (width, height) => {
 const bytes = new Uint8Array(30);
 bytes.set(Buffer.from('RIFF'), 0); bytes.set(Buffer.from('WEBP'), 8); bytes.set(Buffer.from('VP8X'), 12);
 bytes.set([10, 0, 0, 0], 16); // chunk size 10
 bytes.set([0, 0, 0, 0], 20); // flags + reserved
 const w = width - 1, h = height - 1;
 bytes.set([w & 255, (w >> 8) & 255, (w >> 16) & 255, h & 255, (h >> 8) & 255, (h >> 16) & 255], 24);
 return bytes;
};

// Lines in menu order by source and capability
const draft = { kind: 'draft', url: 'blob:file-1', name: 'Screen.png', file: { size: 10 } };
check('Draft photo: Copy image, Save image as, no address or Annotate without a callback', names(Photo.lines(draft)) + '' === 'copyImage,saveImage', JSON.stringify(names(Photo.lines(draft))));
const annotate = { available: () => true, run() {} };
check('Draft photo with a callback adds Annotate last', names(Photo.lines({ ...draft, annotate })) + '' === 'copyImage,saveImage,annotate');
check('An unavailable annotate callback keeps Annotate hidden', names(Photo.lines({ ...draft, annotate: { available: () => false, run() {} } })) + '' === 'copyImage,saveImage');
check('A plain function annotate callback counts as available', names(Photo.lines({ ...draft, annotate: () => {} })) + '' === 'copyImage,saveImage,annotate');
const sent = { kind: 'sent', url: 'blob:file-2', name: 'photo.jpg', file: { size: 10 }, originalFormat: 'image/jpeg' };
check('Sent local photo: Copy image, Save image as', names(Photo.lines(sent)) + '' === 'copyImage,saveImage');
const viewer = { kind: 'viewer', url: 'data:image/webp;base64,AAAA', name: 'photo.webp' };
check('Viewer data photo: Copy image, Save image as', names(Photo.lines(viewer)) + '' === 'copyImage,saveImage');
check('A blob with no original bytes is honestly Save PNG', names(Photo.lines({ kind: 'stack', url: 'blob:no-file', name: 'x' })) + '' === 'copyImage,savePng');
check('A data GIF without original bytes is honestly Save PNG', names(Photo.lines({ kind: 'stack', url: 'data:image/gif;base64,AAAA', name: 'x.gif' })) + '' === 'copyImage,savePng');
check('A known unsupported original format is honestly Save PNG', names(Photo.lines({ ...draft, file: { size: 10 }, originalFormat: 'image/gif' })) + '' === 'copyImage,savePng');
const remote = { kind: 'markdown', url: 'https://cdn.example/pic.png?x=1', name: 'Picture', href: 'https://site.example/page' };
check('Remote photo: Copy image and Copy image address, no Save', names(Photo.lines(remote, { copyAt: true })) + '' === 'copyImage,copyAddress', JSON.stringify(names(Photo.lines(remote, { copyAt: true }))));
check('Remote Copy image is disabled with a worded reason when copy-at is unavailable', (() => { const line = Photo.lines(remote, { copyAt: false })[0]; return line.name === 'copyImage' && line.disabled === true && line.reasonKey === 'photo.copyUnavailable'; })());
check('Remote Copy image address copies the image URL, never the wrapper link', Photo.publicAddress(remote) === remote.url);
const local = { kind: 'markdown', url: 'ogpic://chat/abc/0123456789abcdef0123.jpg', name: 'Kept picture' };
check('App-kept ogpic photo: Copy image and Save image as, no public address', names(Photo.lines(local, { copyAt: true })) + '' === 'copyImage,saveImage' && Photo.publicAddress(local) === '');
check('ogpic Copy image is disabled with a reason without copy-at', (() => { const line = Photo.lines(local, { copyAt: false })[0]; return line.name === 'copyImage' && line.disabled && line.reasonKey === 'photo.copyUnavailable'; })());
check('Local copy is disabled with a reason without the image copy bridge', (() => { const line = Photo.lines(draft, { copy: false })[0]; return line.name === 'copyImage' && line.disabled && line.reasonKey === 'photo.copyUnavailable'; })());
// Hover pill: same available actions, diagram tool order (annotate, save, copy address, copy image), disabled omitted
check('Hover tools use diagram order and drop Annotate when no callback exists', names(Photo.toolLines(draft, { copy: true, save: true })) + '' === 'saveImage,copyImage' && names(Photo.toolLines({ ...draft, annotate }, { copy: true, save: true })) + '' === 'annotate,saveImage,copyImage', JSON.stringify([names(Photo.toolLines(draft, { copy: true, save: true })), names(Photo.toolLines({ ...draft, annotate }, { copy: true, save: true }))]));
check('Hover tools keep Save PNG for an unsupported original and remote copy address before copy image', names(Photo.toolLines({ ...draft, file: { size: 10 }, originalFormat: 'image/gif' }, { copy: true, save: true })) + '' === 'savePng,copyImage' && names(Photo.toolLines(remote, { copyAt: true })) + '' === 'copyAddress,copyImage' && names(Photo.toolLines(remote, { copy: false, copyAt: false, save: false })) + '' === 'copyAddress' && Photo.toolLines(draft, { copy: false, copyAt: false, save: false }).length === 0 && Photo.toolLines({ ...draft, video: true }, { copy: true, save: true }).length === 0);
check('A video or unknown source has no hover pill', Photo.lines({ ...draft, video: true }).length === 0 && Photo.lines({ url: 'javascript:alert(1)' }).length === 0 && Photo.lines({ url: '' }).length === 0 && Photo.lines(null).length === 0);
check('Other sources never gain a remote address', ['data:image/png;base64,AAAA', 'blob:abc', 'ogpic://chat/a/b.jpg', 'file:///C:/x.png', 'javascript:alert(1)'].every(url => !Photo.publicAddress({ url })));
check('Remote URL allowlist accepts only http and https', Photo.isRemoteUrl('http://x/y.png') && Photo.isRemoteUrl('https://x/y.png') && !Photo.isRemoteUrl('HTTP://') === false && !Photo.isRemoteUrl('ftp://x/y.png') && !Photo.isRemoteUrl('file:///C:/x.png') && !Photo.isRemoteUrl('data:image/png;base64,AA'));

// Target ownership: components register their own elements; nothing is guessed from CSS size or alt
const owner = { nodeType: 1, parentElement: null };
const child = { nodeType: 1, parentElement: owner };
const other = { nodeType: 1, parentElement: null };
const info = { kind: 'draft', url: 'blob:x', name: 'x.png', element: child, anchor: owner };
Photo.attach(owner, info);
check('A descendant of an owned photo resolves to that owner descriptor', Photo.photoFromTarget(child) === info);
const dynamic = { nodeType: 1, parentElement: null };
let slide = 0;
Photo.attach(dynamic, () => ({ kind: 'stack', url: `https://cdn/${slide}.png`, slide }), { keyboardOnly: true });
check('A keyboard-only container does not hijack a pointer right-click', Photo.photoFromTarget(dynamic, { keyboard: false }) === null);
const first = Photo.photoFromTarget(dynamic, { keyboard: true });
slide = 1;
const second = Photo.photoFromTarget(dynamic, { keyboard: true });
check('The keyboard-only container returns the current slide each time', first.slide === 0 && second.slide === 1, JSON.stringify([first, second]));
check('An unowned element has no photo menu', Photo.photoFromTarget(other) === null);
Photo.detach(owner);
check('Detached elements no longer resolve', Photo.photoFromTarget(child) === null);

// Selection takes priority only when the context click belongs to it
const selection = (target) => ({ rangeCount: 1, isCollapsed: false, toString: () => 'selected words', getRangeAt: () => ({ intersectsNode: node => node === target }) });
check('A selection under the right-click target wins', Photo.selectionRelevant(selection(child), child) === true);
check('An old selection in another message does not block a photo', Photo.selectionRelevant(selection(other), child) === false);
check('Collapsed or blank selections do not win', Photo.selectionRelevant({ rangeCount: 1, isCollapsed: true, toString: () => 'x', getRangeAt: () => ({ intersectsNode: () => true }) }, child) === false && Photo.selectionRelevant({ rangeCount: 1, isCollapsed: false, toString: () => '   ', getRangeAt: () => ({ intersectsNode: () => true }) }, child) === false);

// Safe names: no paths, service characters, reserved Windows names, or overlong stems
check('A Windows path keeps only its file stem', Photo.safeStem('C:\\Users\\me\\Screen.png') === 'Screen');
check('A URL keeps its decoded last segment stem', Photo.safeStem('https://cdn.example/a/my%20pic.png?size=2') === 'my pic');
check('Service characters become single spaces', Photo.safeStem('a<b>c:d*e?f"g|h') === 'a b c d e f g h');
check('Windows reserved stems are avoided', ['CON', 'prn', 'Aux', 'NUL', 'COM1', 'lpt9'].every(name => Photo.safeStem(`${name}.png`).toLowerCase() !== name.toLowerCase()));
check('Only dots or spaces falls back', Photo.safeStem('   ...   ') === 'image' && Photo.safeStem('', 'photo') === 'photo');
check('Stems cap at 80 characters', Photo.safeStem('x'.repeat(200)).length === 80);
check('safeImageName keeps one known extension and fileName uses verified format', Photo.safeImageName('Screen.png') === 'Screen.png' && Photo.fileName('Screen.png', 'jpeg') === 'Screen.jpg' && Photo.fileName('my.photo', 'webp') === 'my.photo.webp');
check('fileName never keeps a reserved Windows name', !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(Photo.fileName('C:\\tmp\\CON.png', 'png')));

// Bytes are read as PNG/JPEG/WebP by signature and dimensions, not by name
const png = Photo.inspectBytes(pngHeader(12, 10));
check('PNG bytes are recognised with their real size', png.format === 'png' && png.ext === 'png' && png.width === 12 && png.height === 10, JSON.stringify(png));
const jpeg = Photo.inspectBytes(jpegHeader(320, 200));
check('JPEG bytes are recognised with their real size', jpeg.format === 'jpeg' && jpeg.ext === 'jpg' && jpeg.width === 320 && jpeg.height === 200, JSON.stringify(jpeg));
const webp = Photo.inspectBytes(webpVp8x(300, 200));
check('WebP bytes are recognised with their real size', webp.format === 'webp' && webp.ext === 'webp' && webp.width === 300 && webp.height === 200, JSON.stringify(webp));
check('GIF and unknown bytes are rejected, not labelled PNG', Photo.inspectBytes(Buffer.from('GIF89a00000000')).error === 'unsupported' && Photo.inspectBytes(new Uint8Array(4)).error === 'unsupported');
check('Truncated headers are rejected', Photo.inspectBytes(pngHeader(10, 10).subarray(0, 20)).error === 'unsupported');
check('Oversized buffers are rejected before decoding', Photo.inspectBytes({ length: Photo.LIMITS.bytes + 1 }).error === 'tooBig');
check('Over 32 megapixels is rejected before decoding', Photo.inspectBytes(pngHeader(10000, 4000)).error === 'tooBig' && Photo.inspectBytes(pngHeader(8000, 4000)).width === 8000);
check('A file name extension does not decide the format', Photo.fileName('photo.jpg', Photo.inspectBytes(pngHeader(1, 1)).format) === 'photo.png');

// Main-process byte helper agrees with the renderer on formats, names and limits
check('Desktop helper reads the same formats and limits', Bytes.LIMITS.bytes === Photo.LIMITS.bytes && Bytes.LIMITS.pixels === Photo.LIMITS.pixels && Bytes.inspect(pngHeader(12, 10)).format === 'png' && Bytes.inspect(jpegHeader(320, 200)).format === 'jpeg' && Bytes.inspect(webpVp8x(300, 200)).format === 'webp');
check('Desktop helper rejects GIF and oversized pixels', Bytes.inspect(Buffer.from('GIF89a00000000')).error === 'unsupported' && Bytes.inspect(pngHeader(10000, 4000)).error === 'tooBig');
check('Desktop helper builds a sanitized name with the verified extension', Bytes.fileName('C:\\temp\\Screen.png', 'jpeg') === 'Screen.jpg' && Bytes.fileName('CON', 'png').toLowerCase() !== 'con.png' && Bytes.fileName('', 'webp', 'image') === 'image.webp');

// Source wiring: one menu owner, narrow bridges, all seven locales
const html = read('index.html'), edit = read('edit-menu.js'), main = read('desktop/main.js'), preload = read('desktop/preload.js');
const pictures = read('desktop/pictures.js'), css = read('styles.css'), pkg = JSON.parse(read('package.json'));
check('index.html loads photo-menu.js before edit-menu.js', html.indexOf('photo-menu.js') > 0 && html.indexOf('photo-menu.js') < html.indexOf('edit-menu.js'));
check('EditMenu remains the only contextmenu owner and uses PhotoMenu', (edit.match(/addEventListener\('contextmenu'/g) || []).length === 1 && edit.includes('PhotoMenu') && html.split('edit-menu.js').length === 2);
check('Preload exposes image copy and photo save while keeping saveImage', ['saveImage:', 'savePhoto:', 'copyImage:', 'copyImageAt:'].every(key => preload.includes(key)));
check('Main process has the narrow image IPC handlers', ['image:copy', 'image:copyAt', 'photo:save', "image:save"].every(key => main.includes(`'${key}'`)) && main.includes("require('electron')") && main.includes('nativeImage'));
check('App picture store can read its own kept bytes without the browser session', pictures.includes('async function read(') && /module\.exports\s*=\s*\{[^}]*\bread\b/.test(pictures));
const slider = read('media-slider.js');
check('Photo menu styles extend the existing row menu, not a new palette', css.includes('.edit-menu.is-photo') && css.includes('.row-menu-status') && css.includes('.viewer-img:focus-visible'));
check('Chat photo stacks attach the hover pill beside the photo menu owner', slider.includes('PhotoMenu?.attachTools?.(this.el') && slider.includes('refreshTools') && slider.includes('PhotoMenu?.attach(img'));
check('Hover pill shares the original diagram CSS and lens, without another set of transition timings', read('photo-menu.js').includes("'dg-tools photo-tools glass-lens'") && read('photo-menu.js').includes('toolbarGlass(tools, available.length)') && read('diagram.js').includes('toolbarGlass(tools)') && /prefers-reduced-motion[^@]*--dg-tools-enter: none/.test(css) && !/\.photo-tools \{[^}]*transition/.test(css));
check('Photo toolbar and image share an unbroken pointer target in the reserved band', slider.includes("'media-tools-band'") && css.includes('.media:has(> .photo-tools) > .media-tools-band') && css.includes('.media:not(.is-dragging):hover > .photo-tools'));
check('Photo clipboard works on Electron 44 ClipboardItem and legacy runtimes', main.includes('ClipboardItem') && main.includes('clipboard.write([new ClipboardItem') && main.includes('legacyClipboard') && main.includes('clipboard.writeImage') && main.includes('clipboard.read()'));
check('npm test includes the photo menu unit check', /node tests\/photo-menu\.cjs/.test(pkg.scripts.test));
check('The Electron UI test command is registered', pkg.scripts['test:photo-menu-ui'] === 'electron tests/photo-menu-ui.cjs');

// All seven locales carry every photo key used by the page
{
 const keys = [...read('photo-menu.js').matchAll(/'(photo\.[A-Za-z0-9]+)'/g)].map(m => m[1]);
 const editKeys = [...read('edit-menu.js').matchAll(/'(photo\.[A-Za-z0-9]+)'/g)].map(m => m[1]);
 const used = [...new Set([...keys, ...editKeys])];
 const ctx = { window: {} };
 vm.createContext(ctx);
 for (const file of ['i18n-it.js', 'i18n-fr.js', 'i18n-pt.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-zh.js']) vm.runInContext(read(file), ctx);
 const page = { window: { openghost: { languages: [] }, localStorage: { length: 0, getItem: () => null, setItem() {} } }, localStorage: { length: 0, getItem: () => null, setItem() {} }, navigator: { languages: [] }, document: { querySelectorAll: () => [], documentElement: {} } };
 vm.createContext(page);
 vm.runInContext(read('i18n.js'), page);
 const en = page.window.I18n.t;
 const more = ctx.window.I18nMore;
 const missingEn = used.filter(key => !page.window.I18n.has(key) || !en(key));
 const missing = {};
 for (const [lang, dict] of Object.entries(more)) missing[lang] = used.filter(key => !dict[key]);
 check('Every photo key exists in English', missingEn.length === 0 && used.includes('photo.copy') && used.includes('photo.copyAddress') && used.includes('photo.annotate'), JSON.stringify(missingEn));
 check('Every photo key exists in all six other locales', Object.values(missing).every(list => list.length === 0), JSON.stringify(missing));
 check('Photo labels are translated, not left as keys', ['ru', 'uk', 'it', 'fr', 'pt', 'zh'].every(lang => used.every(key => more[lang][key] && more[lang][key] !== key)));
}

console.log(`\n${count} of ${count} passed`);
