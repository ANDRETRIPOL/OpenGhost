'use strict';

// Another language is a page read anew (i18n.js puts the words in once). So that the words seem to change in place,
// with no blank frame and no jump, the window first holds a picture of itself: a view of its own, laid over the page,
// showing what the window showed. The page reloads under it, and when the new page is on screen (it says so,
// `shown`) the picture dissolves. A page that never says so is uncovered all the same after a while.
const { WebContentsView } = require('electron');

const FADE = 420;
const LIMIT = 8000;
const veils = new Map();

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
 html, body { margin: 0; height: 100%; overflow: hidden; background: transparent; }
 body { transition: opacity ${FADE}ms cubic-bezier(0.32, 0.72, 0, 1); }
 img { display: block; width: 100vw; height: 100vh; user-select: none; -webkit-user-drag: none; }
</style></head><body><img id="shot" alt=""></body></html>`;

function lift(win, now = false) {
 const entry = veils.get(win);
 if (!entry) return;
 veils.delete(win);
 clearTimeout(entry.timer);
 const remove = () => {
  if (!win.isDestroyed()) {
   try { win.contentView.removeChildView(entry.view); } catch {}
   win.webContents.focus();
  }
  if (!entry.view.webContents.isDestroyed()) entry.view.webContents.close();
 };
 if (now || win.isDestroyed() || entry.view.webContents.isDestroyed()) return remove();
 entry.view.webContents.executeJavaScript(`document.body.style.opacity = '0'`).catch(() => {});
 setTimeout(remove, FADE + 60);
}

// Lays the picture over the window; true once it is on screen, so the page may go.
async function hold(win) {
 lift(win, true);
 const shot = await win.webContents.capturePage();
 if (shot.isEmpty() || win.isDestroyed()) return false;
 const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
 view.setBackgroundColor('#00000000');
 const [width, height] = win.getContentSize();
 view.setBounds({ x: 0, y: 0, width, height });
 const entry = { view, timer: 0 };
 veils.set(win, entry);
 try {
  await view.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`);
  // The load event, not decode(): a view not yet in a window draws nothing, and decode() waits for a drawing.
  await view.webContents.executeJavaScript(`new Promise((done, fail) => {
   const img = document.getElementById('shot');
   img.onload = done;
   img.onerror = fail;
   img.src = ${JSON.stringify(shot.toDataURL())};
  })`);
  if (win.isDestroyed() || veils.get(win) !== entry) return false;
  win.contentView.addChildView(view);
  // Two frames, so the picture is drawn before the page under it goes.
  await view.webContents.executeJavaScript('new Promise(done => { requestAnimationFrame(() => requestAnimationFrame(done)); setTimeout(done, 150); })');
  entry.timer = setTimeout(() => lift(win), LIMIT);
  return true;
 } catch {
  lift(win, true);
  return false;
 }
}

module.exports = { hold, lift, veils };
