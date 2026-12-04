// Early Safari/WebKit guards for the lightweight standalone widget/drawing preview frame.
(() => {
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));

  if (typeof window.requestIdleCallback !== 'function') {
    window.requestIdleCallback = cb => setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 50 }), 24);
    window.cancelIdleCallback = id => clearTimeout(id);
  }

  // Constructible no-op LiquidGlass so diagram toolbars never drop WebKit backdrop-filter or burn CPU.
  class NoopGlass {
    constructor() {}
    update() {}
    refresh() {}
    resize() {}
    destroy() {}
    dispose() {}
  }
  window.LiquidGlass = NoopGlass;

  const p = new URLSearchParams(location.search);
  const theme = p.get('theme') === 'dark' ? 'dark' : 'light';
  const lang = p.get('lang') === 'ru' ? 'ru' : 'en';
  document.documentElement.dataset.theme = theme;
  document.documentElement.lang = lang;
  try { localStorage.setItem('openghost.lang', lang); } catch {}
  if (p.get('shot') === '1') {
    document.addEventListener('DOMContentLoaded', () => document.body.classList.add('is-shot'));
  }
})();
