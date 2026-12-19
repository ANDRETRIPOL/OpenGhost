'use strict';

// User and agent-authored themes kept as JSON files in ~/OpenGhost/themes/*.json, with ~/OpenGhost/themes/active.json
// holding the active theme id per base mode ({ dark, light }). Watching the folder lets an agent create or edit a theme
// and have every OpenGhost window paint it live without a restart.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { BrowserWindow, ipcMain, shell } = require('electron');

const DIR = () => path.join(os.homedir(), 'OpenGhost', 'themes');
const ACTIVE = () => path.join(DIR(), 'active.json');
const MAX_FILES = 64;
const MAX_BYTES = 128 * 1024;
const SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const CSS_VAR = /^--[a-z0-9-]+$/i;
const UNSAFE_VAL = /[;{}]|url\s*\(|expression\s*\(/i;

const cleanStr = (v, max = 240) => typeof v === 'string' && v.trim() && !UNSAFE_VAL.test(v) ? v.trim().slice(0, max) : '';

function cleanSection(obj, keys) {
 if (!obj || typeof obj !== 'object') return {};
 const out = {};
 for (const key of keys) {
  if (key === 'frame' && Array.isArray(obj.frame)) {
   const stops = obj.frame.map(item => cleanStr(item, 80)).filter(Boolean).slice(0, 3);
   if (stops.length) out.frame = stops;
   continue;
  }
  const val = cleanStr(obj[key], 180);
  if (val) out[key] = val;
 }
 return out;
}

function cleanVars(obj) {
 if (!obj || typeof obj !== 'object') return {};
 const out = {};
 let count = 0;
 for (const [k, v] of Object.entries(obj)) {
  if (count >= 64) break;
  if (!CSS_VAR.test(k)) continue;
  const val = cleanStr(String(v ?? ''), 240);
  if (val) { out[k] = val; count++; }
 }
 return out;
}

function parseTheme(raw, file) {
 let data;
 try { data = JSON.parse(raw); } catch { return null; }
 if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
 const stem = path.basename(file, '.json');
 const id = SLUG.test(String(data.id || '').trim()) ? String(data.id).trim().toLowerCase() : SLUG.test(stem) ? stem.toLowerCase() : '';
 if (!id) return null;
 const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 48) : id;
 const base = ['dark', 'light', 'both'].includes(data.base) ? data.base : 'dark';
 const app = cleanSection(data.app, [
  'bg', 'frame', 'rowActive', 'menuBg', 'popoverBg', 'controlHover', 'stageGround', 'statsCard',
  'accent', 'accentFg', 'link', 'selection',
  'notesBg', 'notesFg', 'notesRim', 'notesCountBg', 'notesCountFg', 'notepadAccent',
 ]);
 const chat = cleanSection(data.chat, ['bg', 'composerBg', 'composerBorder', 'contourInner', 'bubbleBg', 'bubbleFg']);
 if (data.chat && Number.isFinite(Number(data.chat.pictureDim))) chat.pictureDim = Math.max(0, Math.min(92, Math.round(Number(data.chat.pictureDim))));
 if (data.chat && Number.isFinite(Number(data.chat.textContrast))) chat.textContrast = Math.max(0, Math.min(100, Math.round(Number(data.chat.textContrast))));
 const vars = cleanVars(data.vars);
 return { id, name, base, file: path.basename(file), app, chat, vars };
}

function readActive() {
 try {
  const data = JSON.parse(fs.readFileSync(ACTIVE(), 'utf8'));
  return {
   dark: typeof data?.dark === 'string' ? data.dark.trim().toLowerCase() : '',
   light: typeof data?.light === 'string' ? data.light.trim().toLowerCase() : '',
  };
 } catch {
  return { dark: '', light: '' };
 }
}

function writeActive(next) {
 const dir = DIR();
 fs.mkdirSync(dir, { recursive: true });
 const data = {
  dark: typeof next?.dark === 'string' ? next.dark.trim().toLowerCase() : '',
  light: typeof next?.light === 'string' ? next.light.trim().toLowerCase() : '',
 };
 fs.writeFileSync(ACTIVE(), JSON.stringify(data, null, 2) + '\n', 'utf8');
 return data;
}

function listAll() {
 const dir = DIR();
 let entries = [];
 try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return { dir, items: [], active: readActive() }; }
 const files = entries
  .filter(entry => entry.isFile() && entry.name.endsWith('.json') && entry.name !== 'active.json' && !entry.name.startsWith('.'))
  .map(entry => entry.name)
  .sort()
  .slice(0, MAX_FILES);
 const items = [];
 const seen = new Set();
 for (const name of files) {
  const full = path.join(dir, name);
  try {
   const stat = fs.statSync(full);
   if (stat.size > MAX_BYTES) continue;
   const parsed = parseTheme(fs.readFileSync(full, 'utf8'), full);
   if (parsed && !seen.has(parsed.id)) {
    seen.add(parsed.id);
    items.push(parsed);
   }
  } catch {}
 }
 const active = readActive();
 return { dir, items, active };
}

function broadcast() {
 const payload = listAll();
 for (const win of BrowserWindow.getAllWindows()) {
  if (!win.isDestroyed()) win.webContents.send('themes:changed', payload);
 }
 return payload;
}

let watcher = null;
let debounce = 0;

function watch() {
 if (watcher) return;
 const dir = DIR();
 try {
  fs.mkdirSync(dir, { recursive: true });
  watcher = fs.watch(dir, { persistent: false }, () => {
   clearTimeout(debounce);
   debounce = setTimeout(() => { broadcast(); }, 120);
  });
  watcher.on('error', () => {
   try { watcher?.close(); } catch {}
   watcher = null;
  });
 } catch {}
}

function setup(fromApp) {
 watch();
 ipcMain.handle('themes:list', event => fromApp(event) ? listAll() : { dir: '', items: [], active: { dark: '', light: '' } });
 ipcMain.handle('themes:activate', (event, mode, id) => {
  if (!fromApp(event) || (mode !== 'dark' && mode !== 'light')) return null;
  const active = readActive();
  active[mode] = typeof id === 'string' && SLUG.test(id.trim()) ? id.trim().toLowerCase() : '';
  writeActive(active);
  return broadcast();
 });
 ipcMain.handle('themes:remove', (event, id) => {
  if (!fromApp(event) || typeof id !== 'string' || !SLUG.test(id.trim())) return null;
  const target = id.trim().toLowerCase();
  const { dir, items, active } = listAll();
  const match = items.find(item => item.id === target);
  if (match) {
   const full = path.join(dir, match.file);
   if (path.dirname(full) === dir) {
    try { fs.unlinkSync(full); } catch {}
   }
  }
  let changed = false;
  if (active.dark === target) { active.dark = ''; changed = true; }
  if (active.light === target) { active.light = ''; changed = true; }
  if (changed) writeActive(active);
  return broadcast();
 });
 ipcMain.handle('themes:openDir', async event => {
  if (!fromApp(event)) return false;
  const dir = DIR();
  fs.mkdirSync(dir, { recursive: true });
  await shell.openPath(dir);
  return true;
 });
}

module.exports = { setup, listAll, broadcast };
