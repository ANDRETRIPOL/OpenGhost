'use strict';

// Another language is a page read anew (i18n.js puts the words in once). So that the words seem to change in place,
// with no blank frame and no jump, the window first holds a picture of itself: a view of its own, laid over the page,
// showing what the window showed. The page reloads under it, and when the new page is on screen (it says so,
// `shown`) the picture dissolves. A page that never says so is uncovered all the same after a while.
const { WebContentsView } = require('electron');

const FADE = 380;
const LIMIT = 8000;
const veils = new Map();

const escapeHtml = text => String(text || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const GHOST_SVG = `<svg class="ghost" viewBox="-3 -5 64 70" aria-hidden="true"><g class="ghost-body"><path class="shape" d="M0 29A29 29 0 0 1 58 29L58 57A2.50 2.50 0 0 1 53.00 57A6 6 0 0 0 41.00 57A3 3 0 0 1 35.00 57A6 6 0 0 0 23.00 57A3 3 0 0 1 17.00 57A6 6 0 0 0 5.00 57A2.50 2.50 0 0 1 0 57Z"/><ellipse class="eye" cx="17" cy="29.5" rx="3.8" ry="4.1"/><ellipse class="eye" cx="41" cy="29.5" rx="3.8" ry="4.1"/></g></svg>`;

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
 html, body { margin: 0; height: 100%; overflow: hidden; background: transparent; }
 body { transition: opacity ${FADE}ms cubic-bezier(0.32, 0.72, 0, 1); }
 img { display: block; width: 100vw; height: 100vh; user-select: none; -webkit-user-drag: none; }
</style></head><body><img id="shot" alt=""></body></html>`;

function reloadPage({ label = 'Reloading…', light = false } = {}) {
 return `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: transparent; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; }
  body { position: relative; transition: opacity ${FADE}ms cubic-bezier(0.32, 0.72, 0, 1); }
  img {
   display: block; width: 100vw; height: 100vh; user-select: none; -webkit-user-drag: none;
   transition: filter 340ms cubic-bezier(0.32, 0.72, 0, 1), transform 340ms cubic-bezier(0.32, 0.72, 0, 1);
   transform: scale(1);
  }
  body.is-in img {
   filter: ${light ? 'blur(9px) saturate(1.12) brightness(0.95)' : 'blur(10px) saturate(1.15) brightness(0.68)'};
   transform: scale(1.012);
  }
  body.is-out img {
   filter: blur(0px) saturate(1) brightness(1);
   transform: scale(1);
  }
  .stage {
   position: fixed; inset: 0; display: grid; place-items: center; pointer-events: none;
  }
  .pill {
   position: relative; display: inline-flex; align-items: center; gap: 11px;
   height: 44px; padding: 0 19px 0 13px; border-radius: 999px;
   background: ${light ? 'rgba(255, 255, 255, 0.82)' : 'rgba(24, 25, 30, 0.82)'};
   color: ${light ? 'rgba(18, 22, 32, 0.92)' : 'rgba(248, 250, 255, 0.94)'};
   box-shadow: inset 0 0 0 1px ${light ? 'rgba(20, 30, 60, 0.12)' : 'rgba(255, 255, 255, 0.14)'}, 0 18px 46px rgba(0, 0, 0, ${light ? '0.16' : '0.45'});
   -webkit-backdrop-filter: blur(22px) saturate(1.6); backdrop-filter: blur(22px) saturate(1.6);
   opacity: 0; transform: translateY(8px) scale(0.92); filter: blur(6px);
   transition: opacity 260ms cubic-bezier(0.32, 0.72, 0, 1), transform 340ms cubic-bezier(0.22, 1, 0.36, 1), filter 260ms ease;
  }
  .pill::before {
   content: ""; position: absolute; inset: 0; border-radius: inherit;
   box-shadow: inset 0 0 0 1.2px ${light ? 'rgba(20, 30, 60, 0.24)' : 'rgba(255, 255, 255, 0.34)'}, inset 0 0 12px ${light ? 'rgba(92, 118, 230, 0.14)' : 'rgba(150, 172, 255, 0.18)'};
   animation: breathe 1.9s ease-in-out infinite;
  }
  body.is-in .pill { opacity: 1; transform: none; filter: blur(0); }
  body.is-out .pill { opacity: 0; transform: translateY(-4px) scale(0.94); filter: blur(6px); transition-duration: 240ms; }
  .ghost { width: 20px; height: 22px; flex: none; overflow: visible; }
  .ghost .shape { fill: ${light ? 'rgb(28, 32, 44)' : 'rgb(250, 250, 252)'}; }
  .ghost .eye { fill: ${light ? 'rgb(255, 255, 255)' : 'rgb(24, 25, 30)'}; transform-box: fill-box; transform-origin: center; animation: blink 2.2s ease-in-out infinite; }
  .ghost-body { animation: float 1.35s ease-in-out infinite; transform-origin: 29px 32px; }
  .label { font-size: 13.5px; font-weight: 560; letter-spacing: -0.01em; white-space: nowrap; }
  @keyframes float { 0%, 100% { transform: translateY(0px) rotate(-2deg); } 50% { transform: translateY(-2.4px) rotate(2deg); } }
  @keyframes blink { 0%, 42%, 52%, 100% { transform: scaleY(1); } 47% { transform: scaleY(0.14); } }
  @keyframes breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.38; } }
  @media (prefers-reduced-motion: reduce) {
   .ghost-body, .ghost .eye, .pill::before { animation: none; }
  }
 </style></head><body><img id="shot" alt=""><div class="stage"><div class="pill">${GHOST_SVG}<span class="label">${escapeHtml(label)}</span></div></div></body></html>`;
}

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
 entry.view.webContents.executeJavaScript(`document.body.classList.add('is-out'); document.body.style.opacity = '0';`).catch(() => {});
 setTimeout(remove, FADE + 60);
}

// Lays the picture over the window; true once it is on screen, so the page may go.
async function hold(win, options = {}) {
 lift(win, true);
 const shot = await win.webContents.capturePage();
 if (shot.isEmpty() || win.isDestroyed()) return false;
 const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
 view.setBackgroundColor('#00000000');
 const [width, height] = win.getContentSize();
 view.setBounds({ x: 0, y: 0, width, height });
 const entry = { view, timer: 0 };
 veils.set(win, entry);
 const html = options.reload ? reloadPage(options) : PAGE;
 try {
  await view.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  // The load event, not decode(): a view not yet in a window draws nothing, and decode() waits for a drawing.
  await view.webContents.executeJavaScript(`new Promise((done, fail) => {
   const img = document.getElementById('shot');
   img.onload = done;
   img.onerror = fail;
   img.src = ${JSON.stringify(shot.toDataURL())};
  })`);
  if (win.isDestroyed() || veils.get(win) !== entry) return false;
  win.contentView.addChildView(view);
  // Two frames, so the picture (and reload pill, if shown) is drawn before the page under it goes.
  await view.webContents.executeJavaScript(`new Promise(done => { requestAnimationFrame(() => { ${options.reload ? "document.body.classList.add('is-in');" : ''} requestAnimationFrame(done); }); setTimeout(done, 150); })`);
  entry.timer = setTimeout(() => lift(win), LIMIT);
  return true;
 } catch {
  lift(win, true);
  return false;
 }
}

module.exports = { hold, lift, veils };
