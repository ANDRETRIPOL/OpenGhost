'use strict';

const { BrowserWindow, app, ipcMain, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

// How large the app is drawn. By itself it fits the screen it stands on: a screen with more room than Full HD, counted in
// the screen's own points (a 4K screen at 100% or 150%, a 1440p screen, a 5K iMac), draws it larger in the same proportion,
// so the chat takes the same share of it as on Full HD. A screen that is only wider (21:9) is measured by its height, and a
// screen smaller than Full HD keeps the app as it is. A size picked by hand, in Settings → Appearance or with Ctrl + and
// Ctrl − (Cmd on a Mac), holds on every screen; Ctrl 0 goes back to fitting the screen.
const BASE = { width: 1920, height: 1080 };
const FIT = { min: 1, max: 2.5, step: 0.05 };
const SIZES = [0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
// The window can't be made smaller than this, in the page's own points, so a larger app never gets a cramped window.
// At 500pt a single chat keeps its full minimum width after the left sidebar has automatically stepped out; in Split View
// the window minimum doubles to 1000pt so the sidebar steps out first and both chat panes keep their full minimum width.
const SMALLEST = { width: 500, height: 540 };
const TITLE_BAR = 36;
const SAVE_DELAY = 250;
const MIN_VISIBLE = 60;

const file = () => path.join(app.getPath('userData'), 'size.json');
let choice = 'auto';
let savedBounds = null;
let saveTimer = 0;

function normalizeBounds(raw) {
 if (!raw || typeof raw !== 'object') return null;
 const x = Math.round(Number(raw.x)), y = Math.round(Number(raw.y));
 const width = Math.round(Number(raw.width)), height = Math.round(Number(raw.height));
 if (![x, y, width, height].every(Number.isFinite) || width < 200 || height < 200) return null;
 return { x, y, width, height, maximized: !!raw.maximized };
}

function payload() {
 return savedBounds ? { choice, bounds: savedBounds } : { choice };
}

function writeState(sync = false) {
 clearTimeout(saveTimer);
 saveTimer = 0;
 const text = JSON.stringify(payload());
 if (sync) {
  try { fs.writeFileSync(file(), text); } catch {}
 } else {
  fs.promises.writeFile(file(), text).catch(() => {});
 }
}

function read() {
 try {
  const data = JSON.parse(fs.readFileSync(file(), 'utf8'));
  if (data?.choice === 'auto' || SIZES.includes(data?.choice)) choice = data.choice;
  savedBounds = normalizeBounds(data?.bounds);
 } catch {}
}

function overlapArea(a, b) {
 const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
 const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
 return w >= MIN_VISIBLE && h >= MIN_VISIBLE ? w * h : 0;
}

function fitBounds(bounds, displays, primary) {
 const norm = normalizeBounds(bounds);
 if (!norm) return null;
 const list = Array.isArray(displays) && displays.length ? displays : (primary ? [primary] : []);
 if (!list.length) return null;
 let target = null, best = 0;
 for (const d of list) {
  if (!d?.workArea) continue;
  const area = overlapArea(norm, d.workArea);
  if (area > best) { best = area; target = d; }
 }
 const matched = !!target;
 const display = target || primary || list[0];
 const area = display.workArea;
 const zoom = choice === 'auto' ? fit(display) : choice;
 const min = minimum(zoom, display.workAreaSize || { width: area.width, height: area.height }, false);
 const width = Math.min(area.width, Math.max(norm.width, min.width));
 const height = Math.min(area.height, Math.max(norm.height, min.height));
 const x = matched
  ? Math.max(area.x, Math.min(norm.x, area.x + area.width - width))
  : Math.round(area.x + (area.width - width) / 2);
 const y = matched
  ? Math.max(area.y, Math.min(norm.y, area.y + area.height - height))
  : Math.round(area.y + (area.height - height) / 2);
 return { zoom, x, y, width, height, maximized: norm.maximized };
}

function remember(win, immediate = false) {
 if (!win || win.isDestroyed?.()) return false;
 if (typeof win.isVisible === 'function' && !win.isVisible()) return false;
 if (typeof win.isMinimized === 'function' && win.isMinimized()) return false;
 if (typeof win.isFullScreen === 'function' && win.isFullScreen()) return false;
 const maximized = typeof win.isMaximized === 'function' && win.isMaximized();
 const raw = maximized && typeof win.getNormalBounds === 'function' ? win.getNormalBounds() : win.getBounds();
 const rect = normalizeBounds({ ...raw, maximized });
 if (!rect) return false;
 const unchanged = savedBounds && savedBounds.x === rect.x && savedBounds.y === rect.y && savedBounds.width === rect.width && savedBounds.height === rect.height && savedBounds.maximized === rect.maximized;
 savedBounds = rect;
 if (immediate) {
  writeState(true);
  return true;
 }
 if (unchanged) return false;
 clearTimeout(saveTimer);
 saveTimer = setTimeout(() => writeState(false), SAVE_DELAY);
 return true;
}

function fit(display) {
 const { width, height } = display.workAreaSize;
 const scale = Math.min(width / BASE.width, height / BASE.height);
 return +(Math.round(Math.min(FIT.max, Math.max(FIT.min, scale)) / FIT.step) * FIT.step).toFixed(2);
}

const displayOf = win => screen.getDisplayMatching(win.getBounds());
const zoomOf = win => choice === 'auto' ? fit(displayOf(win)) : choice;
const titleBar = win => Math.round(TITLE_BAR * (win && !win.isDestroyed() ? win.webContents.getZoomFactor() : 1));
const state = win => ({ choice, zoom: win.webContents.getZoomFactor(), fit: fit(displayOf(win)), sizes: SIZES });

// In Split View the window's minimum width is twice the single-window minimum width (500 * 2 = 1000 in page points),
// always capped to fit within the current display's work area.
function minimum(zoom = 1, room = BASE, split = false) {
 const maxW = Math.round(room.width * 0.92);
 const singleWidth = Math.min(Math.round(SMALLEST.width * zoom), maxW);
 return {
  width: split ? Math.min(singleWidth * 2, maxW) : singleWidth,
  height: Math.min(Math.round(SMALLEST.height * zoom), Math.round(room.height * 0.9)),
 };
}

function apply(win) {
 if (!win || win.isDestroyed()) return;
 const zoom = zoomOf(win), contents = win.webContents;
 if (Math.abs(contents.getZoomFactor() - zoom) > 0.001) contents.setZoomFactor(zoom);
 const display = displayOf(win), room = display.workAreaSize;
 const min = minimum(zoom, room, !!win.__split);
 const bounds = !win.isMaximized() && !win.isFullScreen() ? win.getBounds() : null;
 win.setMinimumSize(min.width, min.height);
 if (bounds && (bounds.width < min.width || bounds.height < min.height || (win.__split && bounds.x + Math.max(bounds.width, min.width) > display.workArea.x + display.workArea.width))) {
  const area = display.workArea;
  const width = Math.min(area.width, Math.max(bounds.width, min.width));
  const height = Math.min(area.height, Math.max(bounds.height, min.height));
  const x = Math.max(area.x, Math.min(bounds.x, area.x + area.width - width));
  const y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - height));
  win.setBounds({ x, y, width, height });
 }
 // The buttons of the Windows title bar grow with the page's own title bar, which is drawn at the app's size.
 if (process.platform === 'win32') try { win.setTitleBarOverlay({ height: titleBar(win) }); } catch {}
 contents.send('size:changed', state(win));
}

function setSplit(win, split) {
 if (!win || win.isDestroyed()) return null;
 win.__split = !!split;
 apply(win);
 return win.getMinimumSize();
}

function pick(win, next) {
 if (next !== 'auto' && !SIZES.includes(next)) return;
 choice = next;
 writeState(false);
 for (const each of BrowserWindow.getAllWindows()) if (each.__sized) apply(each);
 return win ? state(win) : null;
}

// One step up or down from the size the window shows now, fitted or picked.
function step(win, direction) {
 const now = win.webContents.getZoomFactor();
 const next = direction > 0 ? SIZES.find(size => size > now + 0.001) : SIZES.findLast(size => size < now - 0.001);
 if (next) pick(win, next);
}

function setup(fromApp) {
 read();
 ipcMain.handle('size:get', event => {
  const win = BrowserWindow.fromWebContents(event.sender);
  return fromApp(event) && win ? state(win) : null;
 });
 ipcMain.handle('size:set', (event, next) => fromApp(event) ? pick(BrowserWindow.fromWebContents(event.sender), next) : null);
 ipcMain.on('size:split', (event, split) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  event.returnValue = fromApp(event) && win ? setSplit(win, split) : null;
 });
}

let watching = false;

// A screen whose resolution or scale changes, or one plugged in or out, is fitted again. The screen module is only there
// once the app is ready, so it is watched from the first window on.
function watch() {
 if (watching) return;
 watching = true;
 const refit = () => { for (const win of BrowserWindow.getAllWindows()) if (win.__sized) apply(win); };
 screen.on('display-metrics-changed', refit);
 screen.on('display-added', refit);
 screen.on('display-removed', refit);
}

// The size (and saved position) the window opens with, so its first frame is drawn at it, and the window's own size
// grown in proportion (but never past the screen); both are checked again once the page is in.
function initial(width, height) {
 const primary = screen.getPrimaryDisplay();
 const restored = fitBounds(savedBounds, screen.getAllDisplays?.(), primary);
 if (restored) return restored;
 const zoom = choice === 'auto' ? fit(primary) : choice, room = primary.workAreaSize;
 return { zoom, width: Math.min(Math.round(width * zoom), Math.round(room.width * 0.92)), height: Math.min(Math.round(height * zoom), Math.round(room.height * 0.92)), maximized: false };
}

function attach(win) {
 watch();
 win.__sized = true;
 let display = displayOf(win).id;
 win.webContents.on('did-finish-load', () => {
  win.__split = false;
  apply(win);
 });
 win.on('will-resize', (event, newBounds) => {
  const [minW, minH] = win.getMinimumSize();
  if (newBounds.width < minW || newBounds.height < minH) event.preventDefault();
 });
 // A window taken to another screen fits that one.
 win.on('moved', () => {
  remember(win);
  const now = displayOf(win).id;
  if (now === display) return;
  display = now;
  apply(win);
 });
 win.on('move', () => remember(win));
 win.on('resize', () => remember(win));
 win.on('maximize', () => remember(win));
 win.on('unmaximize', () => remember(win));
 win.on('close', () => remember(win, true));
}

// How large the app is drawn on a screen: fitted to it, or the size picked by hand. A window that is not the app's main
// one (the quick chat's) draws itself at the same size.
const zoom = display => choice === 'auto' ? fit(display) : choice;

module.exports = { SMALLEST, minimum, setSplit, setup, initial, attach, step, pick, titleBar, fit, zoom, normalizeBounds, fitBounds, remember, read };
