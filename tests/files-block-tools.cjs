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
  console.log(`${count} files-block reveal checks passed.`);
 } finally {
  fs.rmSync(root, { recursive: true, force: true });
 }
})().catch(error => { console.error(error); process.exit(1); });
