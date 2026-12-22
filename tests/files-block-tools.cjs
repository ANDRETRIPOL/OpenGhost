'use strict';
// A files block's reveal action: one file or folder is shown selected in the file manager; several open their shared
// folder once. No window, app profile or external program is opened (the shell is a fixture).
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict');
const Reveal = require('../desktop/reveal.js');
let count = 0;
const check = (name, value) => { assert.ok(value, name); count++; console.log('ok  ' + name); };

(async () => {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'og-files-reveal-'));
 try {
  const base = path.join(root, 'base'), sub = path.join(base, 'sub'), away = path.join(root, 'away');
  fs.mkdirSync(sub, { recursive: true });
  fs.mkdirSync(away);
  const a = path.join(base, 'a.md'), b = path.join(base, 'b.txt'), c = path.join(sub, 'c.txt'), d = path.join(away, 'd.txt');
  for (const file of [a, b, c, d]) fs.writeFileSync(file, 'fixture');
  const calls = [];
  const shell = {
   showItemInFolder: target => calls.push(['show', target]),
   openPath: async target => { calls.push(['open', target]); return ''; },
  };
  const run = async (targets, basePath = '') => {
   calls.length = 0;
   return Reveal.reveal(targets, shell, process.platform, {}, basePath);
  };

  check('One file is shown selected in its folder', await run(a) === 'shown' && calls.length === 1 && calls[0][0] === 'show' && calls[0][1] === a);
  check('One folder is shown selected in its parent', await run(sub) === 'shown' && calls.length === 1 && calls[0][0] === 'show' && calls[0][1] === sub);
  check('Several files open their shared folder once', await run([a, b], base) === 'opened' && calls.length === 1 && calls[0][0] === 'open' && calls[0][1] === base);
  check('Files in a tree open the block base folder', await run([a, c], base) === 'opened' && calls.length === 1 && calls[0][1] === base);
  check('A missing entry does not hide the one that exists', await run([a, path.join(base, 'gone.txt')], base) === 'shown' && calls.length === 1 && calls[0][0] === 'show' && calls[0][1] === a);
  check('Duplicates count as one file', await run([a, a], base) === 'shown' && calls.length === 1 && calls[0][0] === 'show');
  check('Nothing found is reported missing without opening anything', await run([path.join(base, 'gone.txt'), path.join(away, 'gone.md')], base) === 'missing' && calls.length === 0);
  check('A missing base falls back to the folder holding the files', await run([a, b], path.join(root, 'no-such-base')) === 'opened' && calls.length === 1 && calls[0][0] === 'open' && calls[0][1] === base);
  check('Empty and invalid targets are safely missing', await run([null, 4, '']) === 'missing' && calls.length === 0);

  const utf8 = path.join(base, 'note.md'), utf16 = path.join(base, 'utf16.txt'), cp1251 = path.join(base, 'cp1251.txt'), binary = path.join(base, 'bin.dat'), big = path.join(base, 'big.txt');
  fs.writeFileSync(utf8, '\uFEFF# Привет\nстрока');
  fs.writeFileSync(utf16, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Привет', 'utf16le')]));
  fs.writeFileSync(cp1251, Buffer.from([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2]));
  fs.writeFileSync(binary, Buffer.from([0, 1, 2, 3, 0, 4]));
  const fd = fs.openSync(big, 'w'); fs.ftruncateSync(fd, 16 * 1024 * 1024 + 1); fs.closeSync(fd);
  check('A UTF-8 file is read as its words without the BOM', (await Reveal.text(utf8)).text === '# Привет\nстрока');
  check('A UTF-16 file with a BOM is read as text', (await Reveal.text(utf16)).text === 'Привет');
  check('Text that is not UTF-8 falls back to Windows-1251', (await Reveal.text(cp1251)).text === 'Привет');
  check('A binary file is not copied as text', (await Reveal.text(binary)).error === 'binary');
  check('A missing file reports missing for text copy', (await Reveal.text(path.join(base, 'gone.md'))).error === 'missing');
  check('A file past the text copy cap is refused', (await Reveal.text(big)).error === 'big');

  // File viewer Save as: zero-byte files save, and a reply that lands after navigation marks nothing.
  const vm = require('node:vm');
  const box = { window: {}, I18n: { t: key => key }, FileKinds: { describe: () => ({ ext: 'txt', glyph: 'text' }) }, console, setTimeout, clearTimeout };
  box.window.window = box.window;
  vm.createContext(box);
  const VmBytes = vm.runInContext('Uint8Array', box);
  box.TextEncoder = class { encode(text) { return VmBytes.from(new TextEncoder().encode(text)); } };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'file-viewer.js'), 'utf8'), box);
  const View = box.window.FileViewer;
  const setup = (items, saveFile) => {
   const save = { set: new Set() };
   save.classList = { add: name => save.set.add(name), remove: name => save.set.delete(name), contains: name => save.set.has(name) };
   box.window.openghost = { saveFile };
   const viewer = Object.create(View.prototype);
   Object.assign(viewer, { items, index: 0, save });
   return viewer;
  };
  const saves = [];
  let viewer = setup([{ name: 'empty.txt', text: '' }], async (source, name, bytes) => { saves.push({ source, name, bytes }); return true; });
  await viewer.saveAs();
  check('Save as sends an empty file as zero bytes instead of skipping it', saves.length === 1 && ArrayBuffer.isView(saves[0].bytes) && saves[0].bytes.length === 0 && viewer.save.classList.contains('is-done'));
  let release = null;
  const pending = new Promise(resolve => { release = resolve; });
  viewer = setup([{ name: 'a.txt', path: path.join(root, 'a.txt') }, { name: 'b.txt', path: path.join(root, 'b.txt') }], () => pending);
  const saving = viewer.saveAs();
  viewer.index = 1;
  release(true);
  await saving;
  check('A Save as reply that lands after moving to another file marks nothing', !viewer.save.classList.contains('is-done'));
  console.log(`${count} files-block reveal/text checks passed.`);
 } finally {
  fs.rmSync(root, { recursive: true, force: true });
 }
})().catch(error => { console.error(error); process.exit(1); });
