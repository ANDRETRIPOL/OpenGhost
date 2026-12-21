'use strict';
// Notes on an image (media-notes.js): marks kept relative to the media, their numbering, the words sent with the marked
// copy, its name and size, and the check of the PNG the page encodes. Real module, no DOM.
const assert = require('node:assert/strict');
const Notes = require('../media-notes.js');
let count = 0;
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); count++; console.log(`ok  ${name}`); };
const close = (a, b) => Math.abs(a - b) < 1e-9;

// Marks from a click and from a drag
const pin = Notes.markFromDrag({ x: 0.25, y: 0.5 }, { x: 0.252, y: 0.501 });
check('A click is a pin at the place it touched', pin.kind === 'pin' && close(pin.x, 0.25) && close(pin.y, 0.5), JSON.stringify(pin));
const tiny = Notes.markFromDrag({ x: 0.25, y: 0.5 }, { x: 0.255, y: 0.507 });
check('A drag shorter than the least size in both axes is a pin', tiny.kind === 'pin', JSON.stringify(tiny));
const box = Notes.markFromDrag({ x: 0.7, y: 0.8 }, { x: 0.2, y: 0.3 });
check('A drag is a box, whichever way it is drawn', box.kind === 'box' && close(box.x, 0.2) && close(box.y, 0.3) && close(box.width, 0.5) && close(box.height, 0.5), JSON.stringify(box));
const line = Notes.markFromDrag({ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.102 });
check('A thin sideways drag is a box no thinner than the least size', line.kind === 'box' && close(line.width, 0.4) && close(line.height, 0.01), JSON.stringify(line));
const upright = Notes.markFromDrag({ x: 0.1, y: 0.1 }, { x: 0.102, y: 0.5 });
check('A thin upright drag is a box no narrower than the least size', upright.kind === 'box' && close(upright.width, 0.01) && close(upright.height, 0.4), JSON.stringify(upright));
const edge = Notes.markFromDrag({ x: 0.995, y: 0.99 }, { x: 1.4, y: 1.7 });
check('A drag past the edge is kept inside the media', edge.kind === 'box' && edge.x + edge.width <= 1.0001 && edge.y + edge.height <= 1.0001 && edge.x <= 1 && edge.y <= 1, JSON.stringify(edge));
const outside = Notes.markFromDrag({ x: -2, y: 9 }, { x: -1, y: 8 });
check('A click outside the media stays at its edge', outside.kind === 'pin' && outside.x === 0 && outside.y === 1, JSON.stringify(outside));
const swapped = Notes.markFromDrag({ x: 0.9, y: 0.9 }, { x: 0.1, y: 0.2 });
check('A box drawn upwards and leftwards keeps a positive size', swapped.kind === 'box' && swapped.x === 0.1 && swapped.y === 0.2 && close(swapped.width, 0.8) && close(swapped.height, 0.7), JSON.stringify(swapped));

// Moving marks: the whole mark stays inside the media
const movedPin = Notes.moveMark({ kind: 'pin', x: 0.9, y: 0.1 }, 0.4, -0.5);
check('A pin dragged past the edge stops at the edge', movedPin.kind === 'pin' && movedPin.x === 1 && movedPin.y === 0, JSON.stringify(movedPin));
const movedBox = Notes.moveMark({ kind: 'box', x: 0.2, y: 0.3, width: 0.5, height: 0.4 }, 0.9, 0.9);
check('A box dragged past the edge keeps its size and stops inside', movedBox.kind === 'box' && close(movedBox.width, 0.5) && close(movedBox.height, 0.4) && close(movedBox.x, 0.5) && close(movedBox.y, 0.6), JSON.stringify(movedBox));
const backBox = Notes.moveMark({ kind: 'box', x: 0.5, y: 0.6, width: 0.5, height: 0.4 }, -2, -2);
check('A box dragged past the other edge stops at zero', backBox.kind === 'box' && backBox.x === 0 && backBox.y === 0 && close(backBox.width, 0.5), JSON.stringify(backBox));
const stayBox = Notes.moveMark({ kind: 'box', x: 0.1, y: 0.2, width: 0.3, height: 0.3 }, 0.05, -0.02);
check('Moving a box keeps its shape and moves both corners', stayBox.kind === 'box' && close(stayBox.x, 0.15) && close(stayBox.y, 0.18) && close(stayBox.width, 0.3) && close(stayBox.height, 0.3), JSON.stringify(stayBox));

// Numbering and the words beside the marked copy
const numbered = Notes.renumber([{ kind: 'pin', x: 0.1, y: 0.1, text: 'Make this button bigger' }, { kind: 'box', x: 0, y: 0, width: 0.2, height: 0.2, text: 'This row' }], 2);
check('New notes are numbered on after those already sent', numbered.map(note => note.n).join() === '3,4', JSON.stringify(numbered.map(note => note.n)));
const text = Notes.notesText('dashboard-notes.png', numbered);
check('Notes read as one numbered line under the image name', text === 'Notes on dashboard-notes.png (numbered marks in the attached image):\n3. Make this button bigger\n4. This row', text);
const folded = Notes.notesText('shot.png', [{ n: 1, text: '  First line\nsecond   line  ' }]);
check('A note with line breaks stays one numbered line', folded.endsWith('\n1. First line second line'), folded);
const blanks = Notes.notesText('shot.png', [{ n: 1, text: '   ' }, { n: 2, text: 'Only one' }]);
check('An empty note is left out of the words', blanks.endsWith('\n2. Only one') && !blanks.includes('\n1.'), blanks);
check('No notes make no words', Notes.notesText('shot.png', [{ text: '  ' }, {}]) === '');
const long = Notes.notesText('shot.png', [{ n: 1, text: 'x'.repeat(2500) }]);
check('A very long note is cut to the limit', long.length === 'Notes on shot.png (numbered marks in the attached image):\n'.length + '1. '.length + 2000, String(long.length));
check('A note with no number takes its place in order', Notes.notesText('a.png', [{ text: 'one' }, { text: 'two' }]).endsWith('\n1. one\n2. two'));
check('No name still makes a header', Notes.notesText('', [{ n: 1, text: 'one' }]).startsWith('Notes on image (numbered marks'));

// Numbers already sent in the chat, to go on after them
const sent = 'Here is what to fix.\n\nNotes on dashboard.png (numbered marks in the attached image):\n1. Make this button bigger\n2. Move the table up\n\nAnd that is all.';
check('The highest note already sent is read from its block', Notes.sentNotesNumberMax(sent) === 2);
check('A numbered list the user wrote outside the notes is not counted', Notes.sentNotesNumberMax('1. One\n2. Two\n3. Three') === 0);
check('Two notes blocks in one message count up to the highest', Notes.sentNotesNumberMax(`${sent}\nNotes on other.png (numbered marks in the attached image):\n3. Third\n4. Fourth\n1. mine`) === 4);
check('A notes block that ends at a blank line ignores what follows', Notes.sentNotesNumberMax('Notes on a.png (numbered marks in the attached image):\n1. First\n\n5. Not a note') === 1);
check('Text with no notes block has no number', Notes.sentNotesNumberMax('Hello\n1. not a note') === 0 && Notes.sentNotesNumberMax('') === 0 && Notes.sentNotesNumberMax(null) === 0);

// Names of marked copies
check('A marked copy is named -notes', Notes.notesImageName('dashboard.png') === 'dashboard-notes.png');
check('A second marked copy of the same name is numbered', Notes.notesImageName('dashboard.png', 2) === 'dashboard-notes-2.png');
check('A marked image is not marked twice in its name', Notes.notesImageName('dashboard-notes.png') === 'dashboard-notes.png' && Notes.notesImageName('dashboard-notes-2.png', 3) === 'dashboard-notes-3.png');
check('A dotted name keeps its dots', Notes.notesImageName('my.photo.jpeg') === 'my.photo-notes.png');
check('A name with no extension still gets one', Notes.notesImageName('screenshot') === 'screenshot-notes.png');
const taken = ['dashboard-notes.png', 'Dashboard-notes-2.png'];
check('A free marked name is chosen around those in the tray', Notes.uniqueNotesImageName('dashboard.png', taken) === 'dashboard-notes-3.png');
check('A free name is the first one when nothing is taken', Notes.uniqueNotesImageName('dashboard.png', []) === 'dashboard-notes.png');
check('A set of taken names works as well as a list', Notes.uniqueNotesImageName('a.png', new Set(['a-notes.png'])) === 'a-notes-2.png');

// Size of the marked PNG
check('A small image keeps its size', Notes.noteImageSize(800, 500).width === 800 && Notes.noteImageSize(800, 500).height === 500);
const wide = Notes.noteImageSize(4000, 2000);
check('A large image is capped at its long edge, keeping its shape', wide.width === 1600 && wide.height === 800, JSON.stringify(wide));
const tall = Notes.noteImageSize(1200, 3600);
check('A tall image is capped by its height', tall.height === 1600 && tall.width === 533, JSON.stringify(tall));
check('The cap may be set', Notes.noteImageSize(1200, 600, 900).width === 900 && Notes.noteImageSize(1200, 600, 900).height === 450);
check('Silly sizes still give a pixel', Notes.noteImageSize(0, 0).width === 1 && Notes.noteImageSize(0, 0).height === 1);

// The PNG check for bytes the page has just encoded
const png = new Uint8Array(33);
png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
png.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
new DataView(png.buffer).setUint32(16, 1600); new DataView(png.buffer).setUint32(20, 900);
png[24] = 8; png[25] = 6;
const info = Notes.pngInfo(png);
check('A PNG header gives the size of the image', info && info.width === 1600 && info.height === 900 && info.bitDepth === 8 && info.colorType === 6, JSON.stringify(info));
const notPng = new Uint8Array(png); notPng[0] = 0x00;
check('Bytes that are not a PNG are refused', Notes.pngInfo(notPng) === null);
const notHeader = new Uint8Array(png); notHeader[12] = 0x58;
check('A PNG without its IHDR first is refused', Notes.pngInfo(notHeader) === null);
check('Short bytes are refused', Notes.pngInfo(png.slice(0, 20)) === null && Notes.pngInfo(null) === null);

console.log(`\n${count} checks passed`);
