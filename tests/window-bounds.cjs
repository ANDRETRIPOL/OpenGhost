'use strict';
// Main window bounds persistence: remembers position, size, and maximized state in userData/size.json,
// restores on matching display, clamps to workArea, and falls back to primary display if a monitor was unplugged.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

let count = 0;
const check = (name, ok, detail = '') => {
 assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`);
 count++;
 console.log(`ok  ${name}`);
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'og-window-bounds-'));
let displays = [
 { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 }, workAreaSize: { width: 1920, height: 1040 } },
 { id: 2, workArea: { x: 1920, y: 0, width: 2560, height: 1400 }, workAreaSize: { width: 2560, height: 1400 } },
];

const electronStub = {
 app: { getPath: () => tmp },
 BrowserWindow: { getAllWindows: () => [] },
 ipcMain: { handle() {}, on() {} },
 screen: {
  getPrimaryDisplay: () => displays[0],
  getAllDisplays: () => displays,
  getDisplayMatching: rect => displays.find(d => rect.x >= d.workArea.x && rect.x < d.workArea.x + d.workArea.width) || displays[0],
  on() {},
 },
};

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
 if (request === 'electron') return electronStub;
 return origLoad.call(this, request, parent, isMain);
};

(async () => {
try {
 const sizePath = path.join(__dirname, '..', 'desktop', 'size.js');
 const loadSize = () => {
  delete require.cache[require.resolve(sizePath)];
  return require(sizePath);
 };

 // 1. Fresh start with no size.json returns default centered dimensions (no x/y)
 let Size = loadSize();
 Size.read();
 const fresh = Size.initial(1280, 840);
 check('fresh start has no x/y and uses scaled default size',
  fresh.x === undefined && fresh.y === undefined && fresh.width === 1280 && fresh.height === 840 && fresh.maximized === false);

 // 2. Snapped left-half window saves on close and restores exact bounds
 const makeWin = ({ bounds, normalBounds = bounds, visible = true, minimized = false, maximized = false, fullScreen = false } = {}) => {
  const handlers = new Map();
  return {
   isDestroyed: () => false,
   isVisible: () => visible,
   isMinimized: () => minimized,
   isMaximized: () => maximized,
   isFullScreen: () => fullScreen,
   getBounds: () => bounds,
   getNormalBounds: () => normalBounds,
   getMinimumSize: () => [500, 540],
   setMinimumSize() {},
   setBounds() {},
   webContents: { on() {}, getZoomFactor: () => 1, setZoomFactor() {}, send() {} },
   on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); },
   emit(ev, ...args) { for (const fn of handlers.get(ev) || []) fn(...args); },
  };
 };

 const leftHalf = makeWin({ bounds: { x: 0, y: 0, width: 960, height: 1040 } });
 Size.attach(leftHalf);
 leftHalf.emit('close');

 const onDisk = JSON.parse(fs.readFileSync(path.join(tmp, 'size.json'), 'utf8'));
 check('close persists bounds alongside choice in size.json',
  onDisk.choice === 'auto' && onDisk.bounds?.x === 0 && onDisk.bounds?.y === 0 && onDisk.bounds?.width === 960 && onDisk.bounds?.height === 1040 && onDisk.bounds?.maximized === false);

 Size = loadSize();
 Size.read();
 const restoredLeft = Size.initial(1280, 840);
 check('reopening restores snapped left-half position and size',
  restoredLeft.x === 0 && restoredLeft.y === 0 && restoredLeft.width === 960 && restoredLeft.height === 1040 && restoredLeft.maximized === false);

 // 3. Changing zoom via pick() preserves saved bounds
 Size.pick(null, 1.25);
 const afterPickInitial = Size.initial(1280, 840);
 check('changing zoom choice preserves saved window bounds',
  afterPickInitial.zoom === 1.25 && afterPickInitial.x === 0 && afterPickInitial.y === 0 && afterPickInitial.width === 960 && afterPickInitial.height === 1040);

 // 4. Maximized window persists getNormalBounds() + maximized: true
 const maxWin = makeWin({
  bounds: { x: -8, y: -8, width: 1936, height: 1056 },
  normalBounds: { x: 100, y: 80, width: 1100, height: 820 },
  maximized: true,
 });
 Size.pick(null, 'auto');
 Size.remember(maxWin, true);
 Size = loadSize();
 Size.read();
 const restoredMax = Size.initial(1280, 840);
 check('maximized window saves normal bounds and restores maximized flag',
  restoredMax.maximized === true && restoredMax.x === 100 && restoredMax.y === 80 && restoredMax.width === 1100 && restoredMax.height === 820);

 // 5. Hidden, minimized, or fullscreen windows do not overwrite saved bounds
 const hiddenWin = makeWin({ bounds: { x: 400, y: 400, width: 600, height: 600 }, visible: false });
 const minWin = makeWin({ bounds: { x: -32000, y: -32000, width: 200, height: 200 }, minimized: true });
 const fsWin = makeWin({ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, fullScreen: true });
 check('hidden, minimized, and fullscreen windows are ignored by remember()',
  !Size.remember(hiddenWin, true) && !Size.remember(minWin, true) && !Size.remember(fsWin, true));
 const stillMax = Size.initial(1280, 840);
 check('saved bounds remain intact after ignored window states', stillMax.x === 100 && stillMax.width === 1100);

 // 6. Secondary monitor restores on secondary display with its auto zoom
 const secWin = makeWin({ bounds: { x: 2000, y: 40, width: 1200, height: 900 } });
 Size.remember(secWin, true);
 Size = loadSize();
 Size.read();
 const restoredSec = Size.initial(1280, 840);
 check('window on secondary 1440p monitor restores on that monitor with its auto zoom',
  restoredSec.x === 2000 && restoredSec.y === 40 && restoredSec.width === 1200 && restoredSec.height === 900 && restoredSec.zoom === 1.3);

 // 7. Disconnecting secondary monitor centers window safely onto primary display
 displays = [displays[0]];
 const fallback = Size.initial(1280, 840);
 check('unplugged monitor falls back and centers onto primary display',
  fallback.x === 360 && fallback.y === 70 && fallback.width === 1200 && fallback.height === 900 && fallback.zoom === 1);

 // 8. Oversized or partially off-screen bounds clamp inside workArea and respect minimum size
 const clamped = Size.fitBounds({ x: 1500, y: 800, width: 2400, height: 1500 }, displays, displays[0]);
 check('oversized bounds clamp cleanly to display workArea',
  clamped.width === 1920 && clamped.height === 1040 && clamped.x === 0 && clamped.y === 0);

 const tooSmall = Size.fitBounds({ x: 10, y: 10, width: 250, height: 250 }, displays, displays[0]);
 check('saved bounds smaller than minimum size expand to minimum',
  tooSmall.width === 500 && tooSmall.height === 540);

 check('normalizeBounds rejects corrupt or tiny values',
  Size.normalizeBounds(null) === null && Size.normalizeBounds({ x: NaN, y: 0, width: 800, height: 600 }) === null && Size.normalizeBounds({ x: 0, y: 0, width: 100, height: 100 }) === null);

 // 9. desktop/main.js passes restored x/y and restores maximized state
 const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'main.js'), 'utf8');
 check('desktop/main.js passes restored x/y to BrowserWindow and handles maximized restore',
  mainSrc.includes('Number.isFinite(size.x) && Number.isFinite(size.y)') &&
  mainSrc.includes('win.__restoreMaximized') &&
  mainSrc.includes('win.maximize()'));

 // 10. A delayed debounced save cannot overwrite the bounds written on close (or another immediate save).
 const origAsyncWrite = fs.promises.writeFile;
 let releaseOld;
 fs.promises.writeFile = (...args) => new Promise(resolve => { releaseOld = () => origAsyncWrite(...args).then(resolve, resolve); });
 const delayed = makeWin({ bounds: { x: 300, y: 300, width: 800, height: 600 } });
 Size.attach(delayed);
 delayed.emit('resize');
 await new Promise(resolve => setTimeout(resolve, 300));
 const newer = makeWin({ bounds: { x: 20, y: 30, width: 900, height: 700 } });
 Size.remember(newer, true);
 if (releaseOld) releaseOld();
 await new Promise(resolve => setTimeout(resolve, 20));
 fs.promises.writeFile = origAsyncWrite;
 const afterRace = JSON.parse(fs.readFileSync(path.join(tmp, 'size.json'), 'utf8'));
 check('a delayed earlier save never overwrites newer bounds saved on close',
  afterRace.bounds?.x === 20 && afterRace.bounds?.y === 30 && afterRace.bounds?.width === 900 && afterRace.bounds?.height === 700);

 console.log(`\n${count} checks passed.`);
} finally {
 Module._load = origLoad;
 fs.rmSync(tmp, { recursive: true, force: true });
}
})();
