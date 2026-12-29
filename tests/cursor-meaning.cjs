'use strict';
// The app's own cursor (custom-cursor.css) replaces the browser's everywhere except where a cursor tells what a press
// will do. Such a cursor has to be declared with !important, or the arrow silently takes its place.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const MEANT = /cursor:\s*((?:grab|grabbing|crosshair|zoom-in|zoom-out|move|not-allowed|[a-z]+-resize))\s*(!important)?\s*[;}]/g;
let seen = 0;
const lost = [];
for (const file of fs.readdirSync(root).filter(name => name.endsWith('.css'))) {
 const source = fs.readFileSync(path.join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, text => text.replace(/[^\n]/g, ' '));
 for (const m of source.matchAll(MEANT)) {
  seen++;
  if (!m[2]) lost.push(`${file}:${source.slice(0, m.index).split('\n').length} ${m[1]}`);
 }
}
assert.ok(seen > 30, `only ${seen} cursors found: the search is broken`);
assert.deepEqual(lost, [], 'these cursors need !important to be seen');

const own = fs.readFileSync(path.join(root, 'custom-cursor.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const m of own.matchAll(/([^{}]+)\{/g)) assert.ok(/^:where\(.+\)( )*$/s.test(m[1].trim()), `"${m[1].trim()}" must weigh nothing, or it beats the cursors that mean something`);
console.log(`cursor-meaning: ${seen} cursors keep their meaning`);
