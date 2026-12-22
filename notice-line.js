(() => {
'use strict';

// What stands between the agent and its work, told in one capsule under the reply (chat.js, multi-chat.js): the balance
// is empty, a key is not taken, a service does not answer. The mark and its colour say what kind of trouble it is, the
// words say which, and the way out is in the same line.
// While a dropped connection waits to be asked again the capsule stands in the ghost's place and fills up as the wait
// runs out.
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const COME = { duration: 380, easing: EASE };
// A shorter wait is over before a countdown could be read, or its button pressed.
const READABLE = 3000;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const t = (key, vars) => I18n.t(key, vars);

const icon = (body, more = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${more}>${body}</svg>`;
const ICONS = {
 money: icon('<path d="M17 8V6.4a1.9 1.9 0 0 0-2.4-1.9L5.9 6.7A2.5 2.5 0 0 0 4 9.1"/><rect x="4" y="8" width="16" height="11.5" rx="2.8"/><path d="M20 12h-3.2a1.8 1.8 0 0 0 0 3.6H20"/>'),
 key: icon('<circle cx="8.3" cy="15.7" r="3.8"/><path d="M11.1 12.9 19 5M15.6 8.4l2.7 2.7"/>'),
 net: icon('<path d="M4 9.6a12.4 12.4 0 0 1 6.2-3.1M20 9.6a12.4 12.4 0 0 0-5-2.8M7.2 13.2a7.6 7.6 0 0 1 3-1.7M16.8 13.2a7.6 7.6 0 0 0-1.6-1.1M12 17.6h.01M5 4l14 16"/>'),
 rate: icon('<circle cx="12" cy="12" r="7.8"/><path d="M12 7.8V12l2.8 1.8"/>'),
 server: icon('<rect x="4.4" y="4.6" width="15.2" height="6.4" rx="2.1"/><rect x="4.4" y="13" width="15.2" height="6.4" rx="2.1"/><path d="M8 7.8h.01M8 16.2h.01"/>'),
 other: icon('<circle cx="12" cy="12" r="7.8"/><path d="M12 8.2v4.4M12 15.6h.01"/>'),
};
const AGAIN = icon('<path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4"/><path d="M19.8 3.6v4h-4"/>', ' class="notice-again"');
const DOTS = '<span class="notice-dots" aria-hidden="true"><i></i><i></i><i></i></span>';

function capsule(kind, mark) {
 const el = document.createElement('div');
 el.className = 'notice';
 el.dataset.kind = kind || 'other';
 el.innerHTML = `<div class="notice-say"><span class="notice-mark">${mark}</span><span class="notice-text"></span></div>`;
 el.words = el.querySelector('.notice-text');
 return el;
}

function button({ label, again = false, main = false, onClick }) {
 const el = document.createElement('button');
 el.type = 'button';
 el.className = `notice-button${main ? ' is-main' : ''}`;
 if (again) el.innerHTML = AGAIN;
 el.append(label);
 el.addEventListener('click', onClick);
 return el;
}

const come = el => { if (!reducedMotion()) el.animate([{ opacity: 0, filter: 'blur(4px)', transform: 'translateY(6px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], COME); };

// The work has stopped. `kind`: what Providers.trouble makes of the error; `actions`: the ways out, the main one last.
function stopped({ text, kind, actions = [] }) {
 const el = capsule(kind, ICONS[kind] || ICONS.other);
 el.classList.add('message-error');
 el.setAttribute('role', 'alert');
 el.words.textContent = text;
 if (actions.length) {
  const acts = document.createElement('div');
  acts.className = 'notice-actions message-actions';
  acts.append(...actions.map(button));
  el.append(acts);
 }
 come(el);
 return el;
}

const standing = status => status?.querySelector(':scope > .notice') || null;

// The work goes on by itself once the wait is over. `ms`: how long it is; `now`: ends it at once. The next wait of the
// same outage runs in the same capsule.
function waiting(status, { kind, provider, ms, until = Date.now() + ms, now }) {
 if (!status?.isConnected) return null;
 let el = standing(status);
 const fresh = !el;
 if (fresh) {
  el = capsule('wait', DOTS);
  el.setAttribute('role', 'status');
  el.insertAdjacentHTML('afterbegin', '<span class="notice-fill"></span>');
  status.classList.add('is-waiting');
  status.append(el);
 }
 clearInterval(el.timer);
 el.querySelector('.notice-actions')?.remove();
 const fill = el.querySelector('.notice-fill'), left = Math.max(0, until - Date.now());
 for (const run of fill.getAnimations()) run.cancel();
 if (left && !reducedMotion()) fill.animate([{ transform: `scaleX(${1 - left / ms})` }, { transform: 'none' }], { duration: left, fill: 'forwards' });
 // Asked again: how long the answer takes nobody knows, so nothing is counted any more.
 const asking = () => {
  clearInterval(el.timer);
  el.querySelector('.notice-actions')?.remove();
  el.words.textContent = t('chat.reconnecting');
  fill.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' });
 };
 if (left < READABLE) {
  el.words.textContent = t('chat.reconnecting');
  el.timer = setTimeout(asking, left);
 } else {
  const what = t(['rate', 'server'].includes(kind) ? `notice.${kind}` : 'notice.net', { provider });
  const seconds = document.createElement('span');
  seconds.className = 'notice-seconds';
  // A reader of the screen is told of the wait once, not every second.
  seconds.setAttribute('aria-hidden', 'true');
  const [before, after = ''] = t('notice.again', { what, n: '\n' }).split('\n');
  el.words.replaceChildren(before, seconds, after);
  const tick = () => {
   const rest = Math.ceil((until - Date.now()) / 1000);
   if (rest <= 0 || !el.isConnected) return asking();
   if (seconds.textContent !== String(rest)) seconds.textContent = rest;
  };
  tick();
  el.timer = setInterval(tick, 200);
  const acts = document.createElement('div');
  acts.className = 'notice-actions';
  acts.append(button({ label: t('notice.now'), again: true, onClick: () => { asking(); now?.(); } }));
  el.append(acts);
 }
 if (fresh) come(el);
 return el;
}

// The connection is back: the ghost takes its place again.
function over(status) {
 const el = standing(status);
 if (!el) return;
 clearInterval(el.timer);
 el.remove();
 status.classList.remove('is-waiting');
}

window.NoticeLine = { stopped, waiting, over };
})();
