'use strict';
// The notes open only from the notes' own pills in the chat (a note written down, a reminder brought up). Memory,
// routines, skills, the calendar and extensions (MCP, plugins) stand in the chat with the same .thread-note look and
// open their own things. Real notepad.js in a sandbox; no window, no network.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let count = 0;
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); count++; console.log(`ok  ${name}`); };

const source = read('notepad.js');
const box = { window: {}, console };
box.window.window = box.window;
vm.createContext(box);
vm.runInContext(source, box, { filename: 'notepad.js' });
const { NotePill } = box.window;

// A pill as the chat lays it out: the .thread-note box, its .thread-note-pill button and the words inside the button.
// Only classes and the two lookups a press uses are here.
function pillOf(className) {
 const make = (classes, parent = null) => {
  const me = {
   classes: new Set(classes.split(/\s+/).filter(Boolean)),
   parent,
   dataset: { note: 'n7' },
   matches(selector) { return selector.split(',').some(part => me.classes.has(part.trim().replace(/^\./, ''))); },
   closest(selector) { const want = selector.trim().replace(/^\./, ''); for (let at = me; at; at = at.parent) if (at.classes.has(want)) return at; return null; },
  };
  return me;
 };
 const outer = make(className), button = make('thread-note-pill', outer), word = make('thread-note-text', button);
 return { outer, button, word };
}

const opens = className => { const pill = pillOf(className); return NotePill.owns(pill.word) === pill.outer; };

check('A note written down opens the notes', opens('thread-note is-add'));
check('A reminder brought up opens the notes', opens('thread-note is-remind'));
check('A reminder ticked off still opens the notes', opens('thread-note is-remind is-done'));
check('A note pill pressed on its own button opens the notes', (() => { const p = pillOf('thread-note is-remind'); return NotePill.owns(p.button) === p.outer; })());
check('A memory pill does not open the notes', !opens('thread-note is-memory'));
check('A routine pill does not open the notes', !opens('thread-note is-routine is-ran'));
check('A skill pill does not open the notes', !opens('thread-note is-skill is-used'));
check('A calendar pill does not open the notes', !opens('thread-note is-calendar-pill is-cal-added'));
check('An MCP connector pill does not open the notes', !opens('thread-note is-mcp is-connected'));
check('A plugin pill does not open the notes', !opens('thread-note is-mcp is-plugin is-installed'));
check('An MCP error pill does not open the notes', !opens('thread-note is-mcp is-error'));
check('A press on plain chat text opens nothing', NotePill.owns({ closest: () => null }) === null);
check('A press on something outside a thread pill opens nothing', NotePill.owns(pillOf('thread-list').word) === null);

// The click handler in the chat goes through owns(), and the old catch-all condition does not come back.
check('The chat click handler opens the notes through NotePill.owns', /thread\.addEventListener\('click', event => \{\s*const pill = NotePill\.owns\(event\.target\);\s*if \(pill\) this\.open\(\{ show: pill\.dataset\.note \}\);\s*\}\);/.test(source));
check('The old condition that spared only memory and routines is gone', !source.includes("!pill.classList.contains('is-memory') && !pill.classList.contains('is-routine')"));

console.log(`\n${count} checks passed`);
