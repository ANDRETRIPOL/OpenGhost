'use strict';
// Real desktop/main.js + index.html, real IPC, real components and stylesheet in a disposable profile.
// The OS clipboard and native save dialog are mocked by default so a test run never touches the user's clipboard or
// opens OS dialogs; the synthetic images live only in the temporary output folder and a loopback server.
const { app, shell, clipboard, dialog, nativeImage } = require('electron');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict');
const http = require('node:http');
const Module = require('node:module');
// The full app's main process requires the Anthropic SDK even when no model call is made. This check never calls it;
// when the package is absent locally (as in this workspace) a tiny no-op class lets the real desktop/main.js load.
try { require.resolve('@anthropic-ai/sdk'); } catch {
 const load = Module._load;
 Module._load = function (request, parent, isMain) { return request === '@anthropic-ai/sdk' ? class AnthropicStub { constructor() {} } : load.call(this, request, parent, isMain); };
}
const root = path.resolve(__dirname, '..'), output = fs.mkdtempSync(path.join(os.tmpdir(), 'og-photo-menu-'));
for (const dir of ['profile', 'session', 'workspace']) fs.mkdirSync(path.join(output, dir), { recursive: true });
app.setName('OpenGhost photo menu UI check');
app.setPath('userData', path.join(output, 'profile'));
app.setPath('sessionData', path.join(output, 'session'));
delete process.env.OPENGHOST_UPDATE_AS;
shell.writeShortcutLink = () => true;
process.stdout?.on('error', () => {});
process.stderr?.on('error', () => {});

// In-memory clipboard: keeps the real handlers and nativeImage work, leaves the user's clipboard untouched.
const memoryClipboard = { image: nativeImage.createEmpty(), text: '' };
clipboard.readImage = () => memoryClipboard.image;
clipboard.writeImage = image => { memoryClipboard.image = image; memoryClipboard.text = ''; };
clipboard.readText = () => memoryClipboard.text;
clipboard.writeText = text => { memoryClipboard.text = String(text); memoryClipboard.image = nativeImage.createEmpty(); };
clipboard.clear = () => { memoryClipboard.image = nativeImage.createEmpty(); memoryClipboard.text = ''; };
let saveReply = { canceled: true, filePath: '' }, lastSaveOptions = null, dialogCalls = 0;
dialog.showSaveDialog = async (_window, options) => { dialogCalls++; lastSaveOptions = options; return saveReply; };

const report = { output, checks: [], errors: [], warnings: [], screenshots: [], copyAt: [], saves: [] };
let ended = false;
function finish(error) {
 if (ended) return;
 ended = true;
 if (error) report.error = String(error.stack || error);
 fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
 console.log(JSON.stringify({ output, checks: report.checks.length, error: report.error || null }));
 app.exit(error ? 1 : 0);
}
process.on('uncaughtException', finish);
process.on('unhandledRejection', finish);
setTimeout(() => finish(Error('Photo menu UI check timeout')), 220000);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (name, pass, detail = '') => { assert.ok(pass, `${name}${detail ? ` — ${detail}` : ''}`); report.checks.push(name); };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitFile = async (file, present = true) => { for (let n = 0; n < 100; n++) { if (fs.existsSync(file) === present) return true; await pause(40); } return false; };
const waitUntil = async (fn, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await pause(40); } return false; };

app.on('browser-window-created', (_event, win) => win.webContents.on('console-message', event => {
 if (event.level !== 'error') return;
 // The pre-existing ResizeObserver diagnostic is recorded separately; every other renderer error fails the check.
 if (event.message === 'ResizeObserver loop completed with undelivered notifications.') report.warnings.push(event.message);
 else report.errors.push(event.message);
}));
const Update = require(path.join(root, 'desktop', 'update.js')), setupUpdate = Update.setup;
let mainWindow = () => null;
Update.setup = host => { mainWindow = host.window; return setupUpdate(host); };
require(path.join(root, 'desktop', 'main.js'));

app.whenReady().then(async () => {
 let win;
 for (let n = 0; n < 300; n++) { win = mainWindow(); if (win && !win.webContents.isLoading()) break; await pause(50); }
 assert.ok(win, 'Real main window exists');
 win.setTitle('OpenGhost · photo menu UI check');
 win.setContentSize(1240, 840);
 win.webContents.setBackgroundThrottling(false);
 win.show();
 win.focus();
 const js = code => { report.lastScript = code.slice(0, 400); return win.webContents.executeJavaScript(code); };
 const wait = async (condition, ms = 12000) => { let last = ''; const end = Date.now() + ms; while (Date.now() < end) { try { if (await js(condition)) return true; } catch (error) { last = String(error); } await pause(35); } throw Error(`Not ready: ${condition} ${last}`); };
 const settle = async () => { await pause(70); await js(`Promise.race([Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity && a.playState === 'running').map(a => a.finished.catch(() => {}))), new Promise(resolve => setTimeout(resolve, 1400))]).then(() => null)`).catch(() => {}); await pause(50); };
 const ready = async () => {
  await wait(`typeof chat !== 'undefined' && typeof chatList !== 'undefined' && typeof library !== 'undefined' && !!library.home && typeof attachments !== 'undefined'`);
  await js(`library.ready.then(() => null)`);
  await wait(`!document.documentElement.classList.contains('is-splash')`);
  await pause(250);
  await js(`(() => { const tour = document.querySelector('.tour'); if (tour) { const b = [...tour.querySelectorAll('button')].find(x => /skip|пропуст|ignorer|salta/i.test(x.textContent)); b?.click(); } })()`);
  await wait(`!document.querySelector('.tour')`, 4000).catch(() => {});
 };
 const mouse = (type, x, y, extra = {}) => win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type, x, y, ...extra });
 const pointOf = async expression => js(`(() => { const e = ${expression}; if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y); return { x, y, reachable: hit === e || !!e.contains(hit), hit: hit ? (hit.className && typeof hit.className === 'string' ? hit.className : hit.tagName) : null, width: r.width, height: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom }; })()`);
 const rightClickAt = async (x, y) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button: 'right', buttons: 2, clickCount: 1 }); await mouse('mouseReleased', x, y, { button: 'right', buttons: 0, clickCount: 1 }); await settle(); };
 const rightClick = async expression => { const p = await pointOf(expression); assert.ok(p && p.reachable, `right-click target is reachable: ${expression} ${JSON.stringify(p)}`); await rightClickAt(p.x, p.y); return p; };
 const leftClickAt = async (x, y) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button: 'left', clickCount: 1 }); await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1 }); await settle(); };
 const click = async expression => { const p = await pointOf(expression); assert.ok(p && p.reachable, `click target reachable: ${expression}`); await leftClickAt(p.x, p.y); return p; };
 const keyMap = { Enter: 13, Escape: 27, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, ' ': 32, F10: 121, ContextMenu: 93, Tab: 9 };
 const key = async (name, modifiers = 0, code = name) => {
  const vk = keyMap[name] || name.toUpperCase().charCodeAt(0);
  if (name === 'F10') {
   const mods = modifiers & 8 ? ['shift'] : [];
   win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F10', modifiers: mods });
   win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F10', modifiers: mods });
   await settle();
   return;
  }
  for (const type of ['keyDown', 'keyUp']) await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type, key: name, code: name === ' ' ? 'Space' : code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
  await settle();
 };
 const shot = async name => { await settle(); const file = path.join(output, `${name}.png`); fs.writeFileSync(file, (await win.webContents.capturePage()).toPNG()); report.screenshots.push(file); return file; };
 const menuState = () => js(`(() => { const root = document.querySelector('.edit-menu'); const lines = [...document.querySelectorAll('.edit-menu .row-menu-line')]; return { open: !!root && root.matches(':popover-open'), photo: !!root?.classList.contains('is-photo'), names: lines.map(l => l.dataset.name), labels: lines.map(l => l.querySelector('.row-menu-word')?.textContent), disabled: lines.map(l => l.disabled), glides: document.querySelectorAll('.edit-menu .row-menu-glide').length, status: document.querySelector('.edit-menu .row-menu-status')?.textContent || '', focused: document.activeElement?.dataset?.name || '', active: document.activeElement?.className || '', inDialog: !!root?.closest('dialog[open]'), rect: root ? (() => { const r = root.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; })() : null, viewport: { width: innerWidth, height: innerHeight } }; })()`);
 const menuOpen = () => wait(`!!document.querySelector('.edit-menu')?.matches(':popover-open')`, 3000);
 const menuClosed = () => wait(`!document.querySelector('.edit-menu')?.matches(':popover-open')`, 4000);
 const clickLine = async name => { await click(`document.querySelector('.edit-menu .row-menu-line.is-${name}')`); };
 const readLines = async expected => { const state = await menuState(); check(`Menu lines: ${expected.join(', ')}`, state.names.join(',') === expected.join(','), JSON.stringify(state)); return state; };

 // Boot the real application; set Russian UI and synthetic settings without any model calls.
 await ready();
 await js(`localStorage.setItem('openghost.lang', 'ru'); location.reload(); void 0`).catch(() => {});
 await ready();
 await js(`(async () => {
  await library.ready;
  library.home.path = ${JSON.stringify(path.join(output, 'workspace'))};
  await Theme.set('light');
  settings.models = [{ id: 'pm-fixture', api: 'pm-fixture', provider: 'custom', name: 'Тестовая модель', context: 128000, efforts: ['low', 'high'], defaultEffort: 'low', tools: false }];
  settings.model = 'pm-fixture'; settings.shown = ''; settings.keys.custom = 'fixture-only-key'; settings.hand.custom.address = 'http://127.0.0.1:1';
  settings.connected = () => true; settings.freshen = () => {};
  Providers.stream = () => { throw Error('A photo menu check must not request a model'); };
  Providers.complete = async () => ({ content: '', usage: null });
  Providers.predict = async () => '';
  syncAll();
  return null;
 })()`);
 win.webContents.debugger.attach('1.3');
 await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
 await js(`window.__menuAnimations = []; window.__copiedText = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.__copiedText = String(text); } } }); (() => { const real = Element.prototype.animate; Element.prototype.animate = function (keyframes, options) { if (this.classList?.contains('edit-menu')) window.__menuAnimations.push({ keyframes: JSON.parse(JSON.stringify(keyframes)), options: { ...options, easing: options?.easing } }); return real.call(this, keyframes, options); }; })();`);
 check('Real desktop main.js and index.html loaded with the photo menu included', await js(`!!window.openghost?.copyImage && !!window.openghost?.copyImageAt && !!window.openghost?.savePhoto && typeof PhotoMenu === 'object' && typeof EditMenu === 'function'`));

 // Synthetic asymmetric PNG (transparent bottom-right corner) and JPEG.
 const images = await js(`(async () => {
  const png = document.createElement('canvas'); png.width = 64; png.height = 48;
  const c = png.getContext('2d');
  c.fillStyle = '#ff0000'; c.fillRect(0, 0, 32, 24);
  c.fillStyle = '#00ff00'; c.fillRect(32, 0, 32, 24);
  c.fillStyle = '#0000ff'; c.fillRect(0, 24, 32, 24);
  const jpg = document.createElement('canvas'); jpg.width = 48; jpg.height = 36;
  const j = jpg.getContext('2d');
  j.fillStyle = '#ff8000'; j.fillRect(0, 0, 48, 36);
  j.fillStyle = '#0040ff'; j.fillRect(8, 8, 20, 12);
  return { png: png.toDataURL('image/png'), jpg: jpg.toDataURL('image/jpeg', 0.92) };
 })()`);
 const decode = url => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
 const pngBytes = decode(images.png), jpgBytes = decode(images.jpg);
 const pngPath = path.join(output, 'shot.png'), jpgPath = path.join(output, 'shot.jpg');
 fs.writeFileSync(pngPath, pngBytes); fs.writeFileSync(jpgPath, jpgBytes);
 const remoteNative = nativeImage.createFromBuffer(pngBytes);
 let copyAtMode = 'ok', copyAtCalls = 0;
 win.webContents.copyImageAt = (x, y) => {
  copyAtCalls++;
  report.copyAt.push({ x, y });
  if (copyAtMode === 'ok') { memoryClipboard.image = remoteNative; memoryClipboard.text = ''; }
 };
 const clipboardPixels = () => {
  const image = memoryClipboard.image, size = image.getSize();
  if (image.isEmpty() || !size.width) return null;
  const bmp = image.toBitmap();
  const at = (x, y) => { const i = (y * size.width + x) * 4; return [bmp[i + 2], bmp[i + 1], bmp[i], bmp[i + 3]]; };
  return { size, tl: at(8, 8), tr: at(52, 8), bl: at(8, 40), br: at(52, 40) };
 };

 // Local HTTP server for a remote reply image; no external network.
 let requests = 0;
 const server = http.createServer((request, response) => {
  requests++;
  response.writeHead(200, { 'Content-Type': request.url.includes('.jpg') ? 'image/jpeg' : 'image/png' });
  response.end(request.url.includes('.jpg') ? jpgBytes : pngBytes);
 });
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const port = server.address().port, remoteUrl = `http://127.0.0.1:${port}/remote.png`;

 // Chats: A draft, B restored sent photo, a real assistant files block and a Markdown image stack, C switch/lock.
 const filesFixture = ['```mermaid', 'files', '  title DevKit', '  AGENTS.md | 1 KB', '  STATE.md | 2 KB', '```'].join('\n');
 const setup = await js(`(async () => {
  const make = async (name, messages) => {
   const record = library.create({ folder: null, text: name, attachments: [] });
   library.update(record.id, { title: name, named: true, model: 'pm-fixture', mode: 'chat' });
   await ChatStore.write('chats/' + record.id, { messages, tokens: 10 });
   return record.id;
  };
  const pngUrl = ${JSON.stringify(images.png)};
  const idA = await make('Фото: черновик', []);
  const idB = await make('Фото: чат', [
   { role: 'user', text: '', content: [{ type: 'image_url', image_url: { url: pngUrl } }], attachments: [{ name: 'Sent.png', size: ${pngBytes.length}, image: true, width: 64, height: 48 }], at: 1766400000000 },
   { role: 'assistant', content: 'Текст для выделения в сообщении.', at: 1766400001000 },
   { role: 'assistant', content: '![Удалённое](${remoteUrl}) ![Сохранившееся](__OG__)', at: 1766400002000 },
   { role: 'assistant', content: ${JSON.stringify(filesFixture)}, at: 1766400003000 },
  ]);
  const idC = await make('Фото: переключение', []);
  await library.persist();
  return { idA, idB, idC };
 })()`);
 const { idA, idB, idC } = setup;
 // The ogpic picture is kept by the real app's picture store; then its address is written into chat B.
 const kept = await js(`window.openghost.pictures.file(${JSON.stringify(idB)}, ${JSON.stringify(pngPath)})`);
 check('Real picture store keeps a test picture as ogpic://chat/...', /^ogpic:\/\/chat\//.test(kept.url || ''), JSON.stringify(kept));
 await js(`(async () => { const raw = await ChatStore.read('chats/' + ${JSON.stringify(idB)}); const entry = raw.messages[2]; entry.content = entry.content.replace('__OG__', ${JSON.stringify(kept.url)}); await ChatStore.write('chats/' + ${JSON.stringify(idB)}, raw); })()`);
 await js(`chat.open(${JSON.stringify(idA)}).then(() => null)`);
 await settle();
 check('Draft chat opened in Russian', await js(`I18n.lang === 'ru' && chat.activeId === ${JSON.stringify(idA)} && document.querySelector('.edit-menu') !== null`));

 // Helpers inside the page for synthetic files and the draft composer.
 await js(`window.fileFromUrl = (url, name, type) => { const bin = atob(url.slice(url.indexOf(',') + 1)); const bytes = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k); return new File([bytes], name, { type }); }; window.pmPngUrl = ${JSON.stringify(images.png)}; window.pmJpgUrl = ${JSON.stringify(images.jpg)}; void 0`);

 // 1. Draft photo: right-click, keyboard, copy pixels, save original PNG/JPEG, cancel.
 await js(`attachments.add([fileFromUrl(pmPngUrl, 'Draft.png', 'image/png')]); void 0`);
 await wait(`attachments.items[0]?.payload?.type === 'image' && attachments.items[0].el.querySelector('.attachment-thumb')?.naturalWidth === 64`);
 await settle();
 await rightClick(`attachments.items[0].el.querySelector('.attachment-preview')`);
 await menuOpen();
 let state = await readLines(['copyImage', 'saveImage']);
 check('Draft photo menu: Copy image and Save image as, no address, no Annotate without a callback', state.photo && state.names.join(',') === 'copyImage,saveImage' && state.labels[0] === 'Копировать изображение' && state.labels[1] === 'Сохранить как…' && state.inDialog === false && state.glides === 1, JSON.stringify(state));
 check('Menu opens with keyboard focus on its first line and fits the viewport', state.focused === 'copyImage' && state.rect.left >= 0 && state.rect.top >= 0 && state.rect.right <= state.viewport.width && state.rect.bottom <= state.viewport.height, JSON.stringify(state));
 check('Right-click opened only the menu and did not open the viewer or send', await js(`!document.querySelector('dialog.viewer') && attachments.items.length === 1 && chat.activeId === ${JSON.stringify(idA)}`));
 await shot('draft-menu-light-ru');
 // Same open animation as EditMenu: 133ms scale/blur or opacity in reduced motion.
 const openAnim = await js(`(() => { const a = window.__menuAnimations.filter(x => x.options?.duration === 133).at(-1); return a ? { duration: a.options.duration, easing: a.options.easing, frames: a.keyframes } : null; })()`);
 check('Photo menu uses the existing row menu open motion (133ms, scale .96 and blur 4 to rest)', !!openAnim && openAnim.duration === 133 && openAnim.frames.length === 2 && openAnim.frames[0].transform === 'scale(0.96)' && openAnim.frames[0].filter === 'blur(4px)' && openAnim.frames[1].transform === 'none' && openAnim.frames[1].filter === 'blur(0px)', JSON.stringify(openAnim));
 // Escape closes only the menu and returns focus to the photo's button.
 await key('Escape');
 await menuClosed();
 check('First Escape closes only the menu and returns focus to the draft photo button', await js(`document.activeElement === attachments.items[0].el.querySelector('.attachment-preview') && !document.querySelector('dialog.viewer')`));
 // Keyboard Shift+F10 opens it; arrows move the highlight; Escape returns focus.
 await key('F10', 8, 'F10');
 await menuOpen();
 state = await menuState();
 check('Shift+F10 on the focused draft photo opens the photo menu with its first line focused', state.open && state.photo && state.focused === 'copyImage', JSON.stringify(state));
 await key('ArrowDown');
 state = await menuState();
 check('ArrowDown moves keyboard focus to Save image as', state.focused === 'saveImage', JSON.stringify(state));
 await key('ArrowUp');
 state = await menuState();
 check('ArrowUp moves keyboard focus back to Copy image', state.focused === 'copyImage', JSON.stringify(state));
 // Copy image with Enter: real renderer canvas -> real image:copy IPC -> nativeImage pixels.
 memoryClipboard.image = nativeImage.createEmpty();
 await key('Enter');
 await menuClosed();
 let copied = await (async () => { for (let n = 0; n < 50; n++) { const p = clipboardPixels(); if (p) return p; await pause(30); } return null; })();
 check('Copy image puts the real asymmetric pixels on the clipboard (not a path or text)', !!copied && copied.size.width === 64 && copied.size.height === 48 && copied.tl[0] > 200 && copied.tl[1] < 40 && copied.tl[2] < 40 && copied.tr[1] > 200 && copied.tr[0] < 40 && copied.bl[2] > 200 && copied.bl[0] < 40, JSON.stringify(copied));
 check('Transparent corner survives and nothing was sent or opened by copying', !!copied && copied.br[3] < 20 && await js(`!document.querySelector('dialog.viewer') && attachments.items.length === 1`));
 // Pointer click on Copy image also works and closes the menu.
 await rightClick(`attachments.items[0].el.querySelector('.attachment-preview')`);
 await menuOpen();
 await clickLine('copyImage');
 await menuClosed();
 check('Pointer activation of Copy image leaves one closed menu and keeps focus on the photo', await js(`!document.querySelector('.edit-menu').matches(':popover-open') && document.activeElement === attachments.items[0].el.querySelector('.attachment-preview')`));

 // Save original PNG bytes through the real photo:save IPC and mocked dialog.
 const savedPng = path.join(output, 'saved-draft.png');
 saveReply = { canceled: false, filePath: savedPng }; lastSaveOptions = null;
 await rightClick(`attachments.items[0].el.querySelector('.attachment-preview')`);
 await menuOpen();
 await clickLine('saveImage');
 await waitFile(savedPng);
 report.saves.push({ name: 'draft-png', options: lastSaveOptions, cancelled: false });
 check('Save image as writes the original PNG bytes with a .png filter and default name', fs.readFileSync(savedPng).equals(pngBytes) && /Draft\.png$/.test(lastSaveOptions.defaultPath) && lastSaveOptions.filters[0].extensions.join() === 'png', JSON.stringify(lastSaveOptions));
 check('Saving closes the menu and leaves the draft photo untouched', await js(`!attachments.items[0] || attachments.items[0].name === 'Draft.png'`) && await menuClosed());
 // Cancel writes nothing.
 const canceled = path.join(output, 'canceled.png');
 saveReply = { canceled: true, filePath: canceled }; const beforeCancelCalls = dialogCalls;
 await rightClick(`attachments.items[0].el.querySelector('.attachment-preview')`);
 await menuOpen();
 await clickLine('saveImage');
 await waitUntil(() => dialogCalls > beforeCancelCalls, 3000);
 await menuClosed();
 await pause(150);
 check('Cancelling the save dialog writes no file and closes the menu cleanly', !fs.existsSync(canceled) && !(await js(`!!document.querySelector('.edit-menu')?.matches(':popover-open')`)));

 // JPEG draft keeps the original JPEG bytes and .jpg extension.
 await js(`attachments.remove(attachments.items[0]); attachments.add([fileFromUrl(pmJpgUrl, 'Draft-photo.jpg', 'image/jpeg')]); void 0`);
 await wait(`attachments.items[0]?.payload?.type === 'image' && attachments.items[0].el.querySelector('.attachment-thumb')?.naturalWidth === 48`);
 await settle();
 const savedJpg = path.join(output, 'saved-draft.jpg');
 saveReply = { canceled: false, filePath: savedJpg }; lastSaveOptions = null;
 await rightClick(`attachments.items[0].el.querySelector('.attachment-preview')`);
 await menuOpen();
 await readLines(['copyImage', 'saveImage']);
 await clickLine('saveImage');
 await waitFile(savedJpg);
 report.saves.push({ name: 'draft-jpeg', options: lastSaveOptions });
 check('A JPEG photo is saved as the original JPEG bytes with a .jpg name and filter', fs.readFileSync(savedJpg).equals(jpgBytes) && savedJpg && /Draft-photo\.jpg$/.test(lastSaveOptions.defaultPath) && lastSaveOptions.filters[0].extensions.join() === 'jpg', JSON.stringify(lastSaveOptions));
 // GIF draft cannot keep its format: the line honestly says Save PNG and writes a real PNG.
 const gifUrl = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
 await js(`attachments.take(); attachments.add([fileFromUrl(${JSON.stringify(gifUrl)}, 'tiny.gif', 'image/gif')]); void 0`);
 await wait(`attachments.items[0]?.payload?.type === 'image' && attachments.items[0].payload.format === 'image/gif'`);
 const savedGif = path.join(output, 'saved-from-gif.png');
 saveReply = { canceled: false, filePath: savedGif }; lastSaveOptions = null;
 await rightClick(`attachments.items[0].el.querySelector('.attachment-preview')`);
 await menuOpen();
 state = await readLines(['copyImage', 'savePng']);
 check('An unsupported original format offers the honest Save PNG line', state.labels[1] === 'Сохранить PNG…', JSON.stringify(state.labels));
 await clickLine('savePng');
 await waitFile(savedGif);
 report.saves.push({ name: 'draft-gif-png', options: lastSaveOptions });
 check('Save PNG from a GIF writes a verified PNG with a .png extension', fs.readFileSync(savedGif).subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && /tiny\.png$/.test(lastSaveOptions.defaultPath), JSON.stringify(lastSaveOptions));
 await js(`attachments.take(); void 0`);
 await settle();

 // 2. Restored sent photo, selection, markdown stack in chat B.
 await js(`chat.open(${JSON.stringify(idB)}).then(() => null)`);
 await settle();
 await wait(`document.querySelector('.message.is-user .media.is-openable .media-img')?.naturalWidth === 64`);
 await wait(`!!document.querySelector('.md-gallery .media')`);
 await js(`document.querySelector('.md-gallery-ask')?.click(); void 0`);
 await wait(`document.querySelectorAll('.md-gallery .media-card').length === 2 && [...document.querySelectorAll('.md-gallery .media-img')].every(i => i.complete && i.naturalWidth > 0)`);
 await settle();

 // Sent attachment photo: right-click shows Copy image and Save image as only.
 await rightClick(`document.querySelector('.message.is-user .media .media-img')`);
 await menuOpen();
 await readLines(['copyImage', 'saveImage']);
 const sentOld = await js(`(() => { const m = document.querySelector('.message.is-user .media'); return m ? m.getBoundingClientRect().toJSON() : null; })()`);
 await key('Escape');
 await menuClosed();
 check('Escape from the sent photo menu returns focus to its stack and leaves the chat intact', await js(`document.activeElement === document.querySelector('.message.is-user .media') && !!document.querySelector('.message.is-user .media')`));
 // Copy the sent photo pixels.
 memoryClipboard.image = nativeImage.createEmpty();
 await rightClick(`document.querySelector('.message.is-user .media .media-img')`);
 await menuOpen();
 await clickLine('copyImage');
 await menuClosed();
 copied = await (async () => { for (let n = 0; n < 50; n++) { const p = clipboardPixels(); if (p) return p; await pause(30); } return null; })();
 check('A restored sent photo copies its real pixels', !!copied && copied.size.width === 64 && copied.tr[1] > 200 && copied.bl[2] > 200, JSON.stringify(copied));
 // Save the restored sent photo: data URL original bytes -> original PNG.
 const savedSent = path.join(output, 'saved-sent.png');
 saveReply = { canceled: false, filePath: savedSent }; lastSaveOptions = null;
 await rightClick(`document.querySelector('.message.is-user .media .media-img')`);
 await menuOpen();
 await clickLine('saveImage');
 await waitFile(savedSent);
 report.saves.push({ name: 'sent-png', options: lastSaveOptions });
 check('A restored sent PNG is saved as the same PNG bytes with Sent.png suggested', fs.readFileSync(savedSent).equals(pngBytes) && /Sent\.png$/.test(lastSaveOptions.defaultPath), JSON.stringify(lastSaveOptions));

 // The real Markdown message renders the files diagram through StreamView, not an externally mounted toolbar.
 await wait(`!!document.querySelector('.message.is-assistant .md-diagram .dg-tools')`);
 const commonToolbar = await js(`(() => {
  const file = document.querySelector('.message.is-assistant .md-diagram .dg-tools'), photo = document.querySelector('.message.is-user .media .photo-tools');
  return { file: file.classList.contains('dg-tools'), photo: photo.classList.contains('dg-tools'),
   fileLens: file.style.getPropertyValue('--glass-lens'), photoLens: photo.style.getPropertyValue('--glass-lens') };
 })()`);
 check('Photo and the live files diagram use the same toolbar and real lens', commonToolbar.file && commonToolbar.photo && /^url/.test(commonToolbar.fileLens) && /^url/.test(commonToolbar.photoLens), JSON.stringify(commonToolbar));

 const mediaSelector = '.message.is-user .media', photoToolSelector = mediaSelector + ' .photo-tools';
 const fileSelector = '.message.is-assistant .md-diagram .dg-fv-card', fileToolSelector = '.message.is-assistant .md-diagram .dg-tools';
 const readToolbar = `(el => { const s = getComputedStyle(el); return { duration: s.transitionDuration, curve: s.transitionTimingFunction, props: s.transitionProperty,
  blur: s.getPropertyValue('--glass-backdrop'), fill: s.getPropertyValue('--glass-fill'), color: getComputedStyle(el.firstElementChild).color,
  opacity: s.opacity, scale: s.scale, live: s.pointerEvents === 'auto' }; })`;
 const frames = async (target, reveal) => {
  const toolbar = 'document.querySelector(' + JSON.stringify(target) + ')';
  const measurement = await js(`(() => {
   const el = ${toolbar}, list = el.getAnimations().filter(a => ['opacity', 'scale'].includes(a.transitionProperty));
   const state = ${readToolbar}(el);
   for (const a of list) a.pause();
   const center = node => { const r = node.getBoundingClientRect(); return r.left + r.width / 2; };
   const centers = () => [...el.querySelectorAll('button > svg:first-child')].map(center);
   const shift = new DOMMatrixReadOnly(getComputedStyle(el).transform).m41;
   const movement = [];
   const samples = [0, 60, 120, 160].map(t => {
    for (const a of list) a.currentTime = t;
    const s = getComputedStyle(el);
    movement.push({ pill: center(el), icons: centers() });
    return [Number(Number(s.opacity).toFixed(5)), Number(Number(s.scale).toFixed(5))];
   });
   for (const a of list) a.finish();
   const rest = ${reveal} ? center(el) : movement[0].pill;
   return { state, tracks: list.map(a => a.transitionProperty).sort(), samples, shift, rest, movement };
  })()`);
  const { state } = measurement;
  delete state.opacity; delete state.scale;
  check('Pointer targeting ' + target + ': ' + (reveal ? 'show' : 'hide'), state.live === reveal, JSON.stringify(state));
  return measurement;
 };
 const reach = async selector => {
  const p = await pointOf('document.querySelector(' + JSON.stringify(selector) + ')');
  await mouse('mouseMoved', p.x, p.y);
  return p;
 };
 for (const theme of ['dark', 'light']) {
  await js(`Theme.set(${JSON.stringify(theme)}); void 0`);
  await settle();
  const phases = {};
  for (const [which, target, tool] of [['files', fileSelector, fileToolSelector], ['photo', mediaSelector, photoToolSelector]]) {
   await mouse('mouseMoved', 4, 4); await pause(310);
   await reach(target);
   const shown = await frames(tool, true);
   await pause(460);
   const align = await js(`(() => { const a = document.querySelector(${JSON.stringify(tool)}).getBoundingClientRect();
    const b = document.querySelector(${JSON.stringify(target)}).getBoundingClientRect();
    return { gap: b.top - a.bottom, inset: b.right - a.right, height: a.height }; })()`);
   await mouse('mouseMoved', 4, 4);
   const hidden = await frames(tool, false);
   phases[which] = { shown, hidden, align };
  }
  report['toolbar_' + theme] = phases;
  const timing = ({ state, tracks, samples }) => ({ state, tracks, samples });
  check('Files and photo share actual reveal and hide animation tracks in ' + theme,
   JSON.stringify(timing(phases.files.shown)) === JSON.stringify(timing(phases.photo.shown)) && JSON.stringify(timing(phases.files.hidden)) === JSON.stringify(timing(phases.photo.hidden)) &&
   phases.photo.shown.tracks.join(',') === 'opacity,scale' && phases.photo.hidden.tracks.join(',') === 'opacity,scale', JSON.stringify(phases));
  const { files, photo } = phases;
  const normalized = ({ shown }) => shown.movement.map(({ pill, icons }) => [(pill - shown.rest) / shown.shift,
   (icons.reduce((sum, x) => sum + x, 0) / icons.length - shown.rest) / shown.shift]);
  const exact = normalized(files);
  check('Files and photo have the same side travel and icon center progression in ' + theme,
   files.shown.shift > 40 && photo.shown.shift > 40 && Math.abs(exact[0][0]) > 0.08 && normalized(photo).every((p, i) => p.every((v, k) => Math.abs(v - exact[i][k]) < 0.003)), JSON.stringify(phases));
  check('Photo and files put the toolbar in the same position relative to the painted card',
   ['gap', 'inset', 'height'].every(n => Math.abs(files.align[n] - photo.align[n]) <= 1.5), JSON.stringify({ files: files.align, photo: photo.align }));
 }
 await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
 for (const [target, tool] of [[fileSelector, fileToolSelector], [mediaSelector, photoToolSelector]]) {
  await mouse('mouseMoved', 4, 4); await reach(target);
  const on = await js(readToolbar + '(document.querySelector(' + JSON.stringify(tool) + '))');
  await mouse('mouseMoved', 4, 4);
  const off = await js(readToolbar + '(document.querySelector(' + JSON.stringify(tool) + '))');
  check('Reduced motion: no scale or timing for ' + target, on.duration === '0s' && off.duration === '0s' && on.opacity === '1' && off.opacity === '0' && on.scale === '1' && off.scale === '1');
 }
 await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
 win.setContentSize(540, 720); await settle(); await reach(mediaSelector); await pause(460);
 const narrowPill = await js(`(() => { const t = document.querySelector('${photoToolSelector}'), r = t.getBoundingClientRect();
  return { viewport: innerWidth, left: r.left, right: r.right, height: r.height, live: getComputedStyle(t).pointerEvents }; })()`);
 check('Hover tools fit a narrow app window without touching camera/image clipping', narrowPill.left >= 0 && narrowPill.right <= narrowPill.viewport && Math.abs(narrowPill.height - 36) < 0.1 && narrowPill.live === 'auto', JSON.stringify(narrowPill));
 win.setContentSize(1240, 840); await settle();
 await js(`document.querySelector('.message.is-assistant .md-diagram').remove(); void 0`);

 // The hover pill over a sent photo appears on real pointer hover and runs the same photo actions.
 await mouse('mouseMoved', 4, 4);
 await wait(`getComputedStyle(document.querySelector('.message.is-user .media .photo-tools')).opacity === '0'`, 2000);
 const pillBefore = await js(`(() => { const tools = document.querySelector('.message.is-user .media .photo-tools'); const st = tools && getComputedStyle(tools); return { exists: !!tools, names: tools ? [...tools.querySelectorAll('.photo-tool')].map(b => b.dataset.name) : [], opacity: st?.opacity, pointer: st?.pointerEvents }; })()`);
 check('Sent photo has a hidden hover action pill with Save and Copy when no annotate callback exists', pillBefore.exists && pillBefore.names.join(',') === 'saveImage,copyImage' && pillBefore.opacity === '0' && pillBefore.pointer === 'none', JSON.stringify(pillBefore));
 const pillPoint = await pointOf(`document.querySelector('.message.is-user .media .media-img')`);
 await mouse('mouseMoved', pillPoint.x, pillPoint.y);
 await wait(`getComputedStyle(document.querySelector('.message.is-user .media .photo-tools')).opacity === '1'`, 2000);
 await pause(300);
 const pillShown = await js(`(() => { const tools = document.querySelector('.message.is-user .media .photo-tools'); const media = tools.closest('.media'); const st = tools && getComputedStyle(tools); return { opacity: st?.opacity, scale: st?.scale, pointer: st?.pointerEvents, labels: [...tools.querySelectorAll('.photo-tool')].map(b => b.getAttribute('aria-label')), expected: [I18n.t('photo.save'), I18n.t('photo.copy')], rect: tools.getBoundingClientRect().toJSON(), media: media.getBoundingClientRect().toJSON(), marginTop: parseFloat(getComputedStyle(media).marginTop), direct: tools.parentElement === media }; })()`);
 check('Hovering the sent photo shows the glass pill above its top-right corner with its icon labels', pillShown.opacity === '1' && pillShown.scale === '1' && pillShown.pointer === 'auto' && pillShown.direct && pillShown.marginTop === 42 && Math.abs(pillShown.media.top - pillShown.rect.bottom - 2) <= 1 && Math.abs(pillShown.media.right - pillShown.rect.right - 18) <= 1 && pillShown.labels.join('|') === pillShown.expected.join('|'), JSON.stringify(pillShown));
 memoryClipboard.image = nativeImage.createEmpty();
 const pillCopy = await js(`(() => { const b = document.querySelector('.message.is-user .media .photo-tool.is-copyImage'); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
 await mouse('mouseMoved', pillCopy.x, (pillShown.rect.bottom + pillShown.media.top) / 2);
 await pause(240);
 check('Moving naturally through the gap above the photo keeps the toolbar visible and clickable', await js(readToolbar + '(document.querySelector(' + JSON.stringify(photoToolSelector) + ')).live'));
 await mouse('mouseMoved', pillCopy.x, pillCopy.y);
 await mouse('mousePressed', pillCopy.x, pillCopy.y, { button: 'left', buttons: 1, clickCount: 1 });
 await mouse('mouseReleased', pillCopy.x, pillCopy.y, { button: 'left', buttons: 0, clickCount: 1 });
 await wait(`!!document.querySelector('.message.is-user .media .photo-tool.is-copyImage.is-done')`, 2500);
 copied = await (async () => { for (let n = 0; n < 50; n++) { const p = clipboardPixels(); if (p) return p; await pause(30); } return null; })();
 check('The hover pill Copy image copies real pixels, marks done and opens no menu or viewer', !!copied && copied.size.width === 64 && copied.size.height === 48 && copied.tr[1] > 200 && copied.bl[2] > 200 && !(await js(`!!document.querySelector('.edit-menu')?.matches(':popover-open') || !!document.querySelector('dialog.viewer')`)), JSON.stringify(copied));
 await mouse('mouseMoved', 4, 4);
 await wait(`getComputedStyle(document.querySelector('.message.is-user .media .photo-tools')).opacity === '0'`, 2000);
 check('Leaving the photo hides the hover pill again and keeps the photo untouched', await js(`getComputedStyle(document.querySelector('.message.is-user .media .photo-tools')).opacity === '0' && !!document.querySelector('.message.is-user .media .photo-tool.is-copyImage.is-done')`));

 // The photo viewer over the restored sent photo: menu inside the dialog, Escape layering, arrows stay in menu.
 await click(`document.querySelector('.message.is-user .media')`);
 await wait(`!!document.querySelector('dialog.viewer .viewer-img')?.naturalWidth`);
 await wait(`document.activeElement === document.querySelector('dialog.viewer .viewer-img')`);
 check('PhotoViewer focuses its photo as an accessible anchor', await js(`document.activeElement === document.querySelector('dialog.viewer .viewer-img') && document.querySelector('.viewer-img').tabIndex === 0`));
 await rightClick(`document.querySelector('dialog.viewer .viewer-img')`);
 await menuOpen();
 state = await readLines(['copyImage', 'saveImage']);
 check('Viewer photo menu lives inside the open dialog and fits inside the window', state.inDialog === true && state.rect.left >= 0 && state.rect.right <= state.viewport.width && state.rect.top >= 0 && state.rect.bottom <= state.viewport.height, JSON.stringify(state));
 await key('Escape');
 await menuClosed();
 check('Escape in the viewer closes only the menu; the viewer stays open and focused on the photo', await js(`!!document.querySelector('dialog.viewer') && document.activeElement === document.querySelector('.viewer-img')`));
 await key('Escape');
 await wait(`!document.querySelector('dialog.viewer')`);
 check('The next Escape closes the viewer and returns focus to its stack', await js(`!document.querySelector('dialog.viewer') && document.activeElement === document.querySelector('.message.is-user .media')`));

 // Optional Annotate callback supplied by an owner is shown and called; without one it never appears.
 await js(`PhotoViewer.open({ items: [{ url: pmPngUrl, name: 'Fake.png', width: 64, height: 48, annotate: { available: () => true, run: () => { window.fakeAnnotated = (window.fakeAnnotated || 0) + 1; } } }], index: 0 }); void 0`);
 await wait(`!!document.querySelector('dialog.viewer .viewer-img')?.naturalWidth`);
 await settle();
 await rightClick(`document.querySelector('dialog.viewer .viewer-img')`);
 await menuOpen();
 state = await readLines(['copyImage', 'saveImage', 'annotate']);
 check('An owner-provided annotate callback adds Annotate last', state.labels[2] === 'Разметить…', JSON.stringify(state.labels));
 await clickLine('annotate');
 await wait(`window.fakeAnnotated === 1`);
 check('Activating Annotate runs the supplied callback and keeps the dialog open', await js(`window.fakeAnnotated === 1 && !!document.querySelector('dialog.viewer')`));
 await shot('viewer-menu-annotate');
 await key('Escape');
 await wait(`!document.querySelector('dialog.viewer')`);

 // Old text selection elsewhere must not block a photo; selection on text keeps EditMenu copy.
 await js(`(() => { const p = document.querySelector('.message.is-assistant .message-content p'); const range = document.createRange(); range.selectNodeContents(p); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range); })()`);
 const selectionText = await js(`getSelection().toString()`);
 // Right-clicking an image in Chromium may collapse a selection first; the ownership rule itself is checked with the
 // old selection still present, as a keyboard/programmatic contextmenu delivers it.
 await js(`(() => { const img = document.querySelector('.message.is-user .media .media-img'); const r = img.getBoundingClientRect(); img.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); })()`);
 await menuOpen();
 await readLines(['copyImage', 'saveImage']);
 check('An old selection in another message does not block the photo menu', selectionText.length > 0, selectionText);
 const selectionStill = await js(`getSelection().toString()`);
 check('The old selection was still present when the photo menu opened', selectionStill.length > 0, selectionStill);
 await key('Escape');
 await menuClosed();
 await js(`(() => { const p = document.querySelector('.message.is-assistant .message-content p'); const range = document.createRange(); range.selectNodeContents(p); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range); })()`);
 await rightClick(`document.querySelector('.message.is-assistant .message-content p')`);
 await menuOpen();
 state = await readLines(['copy']);
 check('Right-click on selected text keeps the existing copy-only EditMenu', state.photo === false && state.labels[0] === 'Копировать', JSON.stringify(state));
 await key('Escape');
 await menuClosed();
 await js(`getSelection().removeAllRanges(); void 0`);
 // Existing editable field menu still works and keeps the keyboard in the field.
 await js(`(() => { composerInput.value = 'Проверка поля'; composerInput.setSelectionRange(0, 5); syncComposer(); composerInput.focus(); })()`);
 await settle();
 await rightClick(`composerInput`);
 await menuOpen();
 state = await readLines(['cut', 'copy', 'paste', 'selectAll']);
 await key('Escape');
 await menuClosed();
 check('Editable field context menu stays unchanged and keeps focus in the field', state.photo === false && state.labels[0] === 'Вырезать' && await js(`document.activeElement === composerInput`), JSON.stringify(state));
 await js(`composerInput.value = ''; syncComposer(); composerInput.blur(); void 0`);

 // Markdown stack: remote image has Copy image + Copy address only; no network on open or address copy.
 await settle();
 const requestsBefore = requests;
 await rightClick(`document.querySelector('.md-gallery .media-card:not([inert]) .media-img')`);
 await menuOpen();
 state = await readLines(['copyImage', 'copyAddress']);
 check('Markdown stack remote slide shows Copy image and Copy image address, no Save or Annotate', state.photo && state.labels[1] === 'Копировать адрес изображения', JSON.stringify(state));
 check('Opening the remote photo menu makes no network request', requests === requestsBefore, `${requestsBefore} -> ${requests}`);
 await clickLine('copyAddress');
 await menuClosed();
 const copiedAddress = await js(`window.__copiedText`);
 check('Copy image address copies the image URL itself, not a wrapper link', copiedAddress === remoteUrl, copiedAddress);
 // Remote Copy image uses copyImageAt with an integer point, confirms through clipboard, and returns.
 const callsBefore = copyAtCalls;
 await rightClick(`document.querySelector('.md-gallery .media-card:not([inert]) .media-img')`);
 await menuOpen();
 await clickLine('copyImage');
 await menuClosed();
 check('Remote Copy image calls image:copyAt with integer coordinates from the visible photo', copyAtCalls === callsBefore + 1 && Number.isInteger(report.copyAt.at(-1).x) && Number.isInteger(report.copyAt.at(-1).y) && !memoryClipboard.image.isEmpty(), JSON.stringify(report.copyAt.at(-1)));
 // Failure keeps the chat open and reopens the same menu with a worded status line; Escape closes it.
 copyAtMode = 'fail'; memoryClipboard.text = 'before';
 await rightClick(`document.querySelector('.md-gallery .media-card:not([inert]) .media-img')`);
 await menuOpen();
 await clickLine('copyImage');
 await wait(`!!document.querySelector('.edit-menu .row-menu-status')`, 4000);
 state = await menuState();
 check('Failed remote copy does not close the chat; the menu returns with a readable error', state.open && state.names.join(',') === 'copyImage,copyAddress' && state.status === 'Не удалось скопировать изображение' && await js(`!!document.querySelector('.md-gallery') && !document.querySelector('dialog.viewer')`), JSON.stringify(state));
 check('Failed copy keeps the menu to one highlight and one instance', state.glides === 1 && (await js(`document.querySelectorAll('.edit-menu').length === 1`)));
 copyAtMode = 'ok';
 await key('Escape');
 await menuClosed();
 check('Escape after a failed action returns focus to the stack', await js(`document.activeElement === document.querySelector('.md-gallery .media')`));

 // Stack slide change closes the menu; ogpic slide has Save image as (app-kept bytes) and no address.
 await js(`document.querySelector('.md-gallery .media-arrow.is-prev')?.click(); void 0`);
 await settle();
 await wait(`document.querySelectorAll('.md-gallery .media-card')[0]?.hasAttribute('inert') === false`);
 // Talk to the component through its registered keyboard entry point: focus the stack and open the menu.
 await js(`document.querySelector('.md-gallery .media').focus(); void 0`);
 await key('F10', 8, 'F10');
 await menuOpen();
 state = await menuState();
 check('Shift+F10 on the focused stack opens the current slide’s remote menu', state.open && state.names.join(',') === 'copyImage,copyAddress' && state.focused === 'copyImage', JSON.stringify(state));
 // Arrows inside the menu do not leaf the stack behind it.
 await key('ArrowRight');
 await settle();
 check('ArrowRight in the open menu does not leaf the stack photo', await js(`document.querySelectorAll('.md-gallery .media-card')[0]?.hasAttribute('inert') === false && !!document.querySelector('.edit-menu')?.matches(':popover-open')`));
 // A slide change behind the open menu closes it (here the arrow's click handler runs without a pointer press).
 await js(`document.querySelector('.md-gallery .media-arrow.is-next').click(); void 0`);
 await menuClosed();
 await settle();
 check('A slide change behind the menu closes the photo menu and leaves the ogpic slide on top', await js(`document.querySelectorAll('.md-gallery .media-card')[1]?.hasAttribute('inert') === false && !document.querySelector('.md-gallery .edit-menu') && !document.querySelector('.edit-menu')?.matches(':popover-open')`));
 await rightClick(`document.querySelector('.md-gallery .media-card:not([inert]) .media-img')`);
 await menuOpen();
 state = await readLines(['copyImage', 'saveImage']);
 check('App-kept ogpic photo shows Copy image and Save image as, never Copy image address', state.labels[1] === 'Сохранить как…', JSON.stringify(state));
 const savedOgpic = path.join(output, 'saved-ogpic.jpg');
 saveReply = { canceled: false, filePath: savedOgpic }; lastSaveOptions = null;
 await clickLine('saveImage');
 await waitFile(savedOgpic);
 report.saves.push({ name: 'ogpic-jpeg', options: lastSaveOptions });
 check('Save image as on an ogpic photo writes the app-kept JPEG bytes with a .jpg name', fs.readFileSync(savedOgpic).subarray(0, 2).equals(Buffer.from([0xff, 0xd8])) && /Сохранившееся\.jpg$/.test(lastSaveOptions.defaultPath) && lastSaveOptions.filters[0].extensions.join() === 'jpg', JSON.stringify(lastSaveOptions));
 // Keyboard on the ogpic stack slide; programmatic slide change closes the open menu.
 await js(`document.querySelector('.md-gallery .media').focus(); void 0`);
 await key('F10', 8, 'F10');
 await menuOpen();
 check('Shift+F10 on the ogpic slide opens its own lines', (await menuState()).names.join(',') === 'copyImage,saveImage');
 // Real viewer from the stack leafs both photos; open it with Enter on the stack.
 await key('Escape');
 await menuClosed();
 await key('Enter');
 await wait(`!!document.querySelector('dialog.viewer .viewer-img')?.naturalWidth`);
 await wait(`document.querySelector('.viewer-count')?.textContent === '2 / 2'`);
 check('The stack opens the ogpic photo in the viewer at 2 / 2', await js(`document.querySelector('.viewer-count').textContent === '2 / 2' && document.activeElement === document.querySelector('.viewer-img')`));
 await rightClick(`document.querySelector('dialog.viewer .viewer-img')`);
 await menuOpen();
 await readLines(['copyImage', 'saveImage']);
 check('Viewer menu on the ogpic slide is hosted inside the viewer dialog', (await menuState()).inDialog === true);
 await key('ArrowLeft');
 await settle();
 check('ArrowLeft in the open menu does not leaf the viewer behind it', await js(`document.querySelector('.viewer-count').textContent === '2 / 2' && !!document.querySelector('.edit-menu')?.matches(':popover-open')`));
 await key('ArrowUp');
 await key('Escape');
 await menuClosed();
 check('Escape closes the menu, then the viewer still leaves with the next Escape', await js(`document.querySelector('.viewer-count').textContent === '2 / 2'`) && await js(`!!document.querySelector('dialog.viewer')`));
 await key('ArrowLeft');
 await wait(`document.querySelector('.viewer-count')?.textContent === '1 / 2'`);
 check('Without the menu ArrowLeft leafs the viewer normally', await js(`document.querySelector('.viewer-count').textContent === '1 / 2'`));
 // Close viewer, return to chat A for draft menu states; chat switch closes an open menu.
 await key('Escape');
 await wait(`!document.querySelector('dialog.viewer')`);
 await js(`chat.open(${JSON.stringify(idA)}).then(() => null)`);
 await settle();
 await js(`chat.open(${JSON.stringify(idB)}).then(() => null)`);
 await settle();
 await wait(`document.querySelectorAll('.md-gallery .media-card').length === 2`);
 await rightClick(`document.querySelector('.message.is-user .media .media-img')`);
 await menuOpen();
 await js(`chat.open(${JSON.stringify(idC)}).then(() => null)`);
 await wait(`chat.activeId === ${JSON.stringify(idC)}`);
 await menuClosed();
 check('Switching chats closes an open photo menu', true);

 // 3. Draft photo menu visual states: dark theme, narrow window, 200% zoom, reduced motion, rapid reopen.
 await js(`chat.open(${JSON.stringify(idA)}).then(() => null)`);
 await settle();
 await js(`attachments.add([fileFromUrl(pmPngUrl, 'Draft.png', 'image/png')]); void 0`);
 await settle();
 await wait(`attachments.items[0]?.payload?.type === 'image'`);
 await js(`Theme.set('dark'); void 0`);
 await settle();
 await rightClick(`attachments.items[0].el.querySelector('.attachment-preview')`);
 await menuOpen();
 await shot('draft-menu-dark-ru');
 state = await menuState();
 check('Dark theme keeps the same glass photo menu readable', state.open && state.photo && state.rect.right <= state.viewport.width);
 await key('Escape'); await menuClosed();
 // Narrow window and 200% zoom: menu fits, lines wrap, no clipped content.
 win.setContentSize(390, 700);
 await js(`Theme.set('light'); void 0`);
 await settle();
 await rightClick(`attachments.items[0].el.querySelector('.attachment-preview')`);
 await menuOpen();
 state = await menuState();
 const narrow = await js(`(() => { const root = document.querySelector('.edit-menu'), r = root.getBoundingClientRect(), words = [...root.querySelectorAll('.row-menu-word')].map(w => { const b = w.getBoundingClientRect(), l = w.closest('.row-menu-line').getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, lineLeft: l.left, lineRight: l.right, text: w.textContent }; }); return { rect: r.toJSON(), inner: { w: innerWidth, h: innerHeight }, words, scrollWidth: root.scrollWidth, clientWidth: root.clientWidth, scrollHeight: root.scrollHeight, clientHeight: root.clientHeight }; })()`);
 check('Narrow window: the menu fits inside the viewport and wraps its long Russian lines', narrow.rect.left >= 7 && narrow.rect.right <= narrow.inner.w - 7 && narrow.rect.top >= 7 && narrow.rect.bottom <= narrow.inner.h - 7 && narrow.words.every(w => w.left >= narrow.rect.left - 1 && w.right <= narrow.rect.right + 1 && w.text.length > 0) && narrow.scrollWidth <= narrow.clientWidth + 1, JSON.stringify(narrow));
 await shot('draft-menu-narrow-ru');
 win.webContents.setZoomFactor(2);
 await pause(150);
 await key('Escape'); await menuClosed();
 await rightClick(`attachments.items[0].el.querySelector('.attachment-preview')`);
 await menuOpen();
 state = await menuState();
 const zoomed = await js(`(() => { const r = document.querySelector('.edit-menu').getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: innerWidth, h: innerHeight, line: document.querySelector('.edit-menu .row-menu-line').getBoundingClientRect().toJSON() }; })()`);
 check('200% zoom: the photo menu and its first line remain inside the viewport', zoomed.left >= 7 && zoomed.top >= 7 && zoomed.right <= zoomed.w - 7 && zoomed.bottom <= zoomed.h - 7 && zoomed.line.left >= zoomed.left && zoomed.line.right <= zoomed.right + 1, JSON.stringify(zoomed));
 await shot('draft-menu-zoom200-ru');
 win.webContents.setZoomFactor(1);
 await key('Escape'); await menuClosed();
 win.setContentSize(1240, 840); await pause(120); await settle();
 // Reduced motion: opacity only, no scale/blur jump; focus stays usable.
 await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
 await js(`window.__menuAnimations = []; void 0`);
 await rightClick(`attachments.items[0].el.querySelector('.attachment-preview')`);
 await menuOpen();
 const reduced = await js(`(() => { const a = window.__menuAnimations.filter(x => x.options?.duration === 133).at(-1); return { frames: a?.keyframes || [], focused: document.activeElement?.dataset?.name }; })()`);
 check('Reduced motion replaces the photo menu reveal with a short opacity fade and keeps focus', reduced.frames.length === 2 && reduced.frames.every(f => f.transform === undefined && f.filter === undefined && f.opacity !== undefined) && reduced.focused === 'copyImage', JSON.stringify(reduced));
 await key('Escape'); await menuClosed();
 await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
 // Rapid reopen during the close animation leaves one menu and no orphan animation hiding it.
 await rightClick(`attachments.items[0].el.querySelector('.attachment-preview')`);
 await menuOpen();
 await key('Escape');
 await pause(15);
 await rightClick(`attachments.items[0].el.querySelector('.attachment-preview')`);
 await menuOpen();
 await pause(250);
 state = await menuState();
 check('Rapid close and reopen leaves exactly one visible photo menu with its lines and highlight', state.open && state.names.join(',') === 'copyImage,saveImage' && state.glides === 1 && await js(`document.querySelectorAll('.edit-menu').length === 1`), JSON.stringify(state));
 await shot('draft-menu-reopened-light-ru');
 await key('Escape'); await menuClosed();
 await js(`attachments.take(); void 0`);
 await settle();

 // Selection menu vs photo menu precedence was checked above; old EditMenu leave alone.
 // Lock/chat switch: PhotoMenu.changed closes; the file menu never leaks into another chat.
 const chatMenuClosed = await menuClosed();
 check('Menu remains closed between scenarios', chatMenuClosed);

 check('No renderer errors during the photo menu UI run', report.errors.length === 0, JSON.stringify(report.errors));
 server.close();
 win.destroy();
 finish();
}).catch(finish);
