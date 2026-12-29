(() => {
'use strict';

// What the agent is doing, in one line in the place of its ghost (chat.js), each step's words coming softly over the
// last one's, so the chat never fills up with steps.
// A change the agent has made to a file is shown a moment under it, its lines turning over to the new ones, and then
// folds away: the agent's own words stay the only thing left in the chat.
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
// The glance at an edit: how it opens, how its lines turn over one after another, how long the new ones keep their
// light, how long it stays in view once they have, how it folds, and how much of a change it shows at most.
const GLANCE = { open: 460, lead: 140, flip: 520, step: 110, glow: 1400, settle: 900, hold: 3200, fold: 640, rows: 10, lines: 600 };
// It folds away softly at both ends: a fold that starts at full speed reads as a jerk.
const FOLD = 'cubic-bezier(0.45, 0, 0.25, 1)';
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const base = path => String(path || '').split(/[\\/]/).filter(Boolean).pop() || String(path || '');
const host = url => { try { return new URL(String(url)).host.replace(/^www\./, ''); } catch { return String(url || ''); } };
const quote = text => { const said = String(text ?? '').replace(/\s+/g, ' ').trim(); return said ? `“${said}”` : ''; };
const first = text => String(text || '').split('\n').map(line => line.trim()).find(Boolean) || '';

// What the model is thinking about now, in a few words, from all it has thought in this request so far: the heading of
// its latest summary where the model writes its thinking under headings (GPT's summaries: "**Checking the prices**"),
// else its latest finished sentence, for a model that thinks aloud (DeepSeek, most open models; Claude's summaries).
// A sentence still being written is not shown: it would change with every word.
const THOUGHT = { most: 70, least: 8, tail: 1600 };
const plainWords = text => String(text || '').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
function shorten(text) {
 const said = plainWords(text).replace(/[:;,.]+$/, '');
 if (said.length <= THOUGHT.most) return said;
 const cut = said.slice(0, THOUGHT.most), space = cut.lastIndexOf(' ');
 return `${(space > THOUGHT.most / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '')}…`;
}
function thought(text) {
 const all = String(text || '');
 const heads = [...all.matchAll(/\*\*([^*\n]{3,160}?)\*\*/g)];
 if (heads.length) return shorten(heads.at(-1)[1]);
 const tail = all.slice(-THOUGHT.tail);
 const pieces = tail.split(/(?<=[.!?])\s+|(?<=[。！？])|\n+/);
 // The last piece is still being written unless the text ends where a sentence does.
 if (!/[.!?。！？]\s*$|\n\s*$/.test(tail)) pieces.pop();
 const finished = pieces.map(plainWords).filter(piece => piece.length >= THOUGHT.least);
 return finished.length ? shorten(finished.at(-1)) : '';
}

// The sign before the words: what sort of step it is, told at a glance. They are of the ghost's
// kind: a solid figure of the words' own colour, and what is in it is cut out, so the chat shows through. Only a step that
// failed has colour: its sign turns red. → the figure, what is cut out of it.
const SHAPE = window.Glyphs?.ghost.match(/ d="([^"]+)"/)?.[1] || '';
const SIGNS = {
 think: ['<ellipse cx="12.6" cy="10" rx="9.4" ry="7.6" fill="currentColor"/><circle cx="6.2" cy="19.1" r="2" fill="currentColor"/><circle cx="3" cy="22" r="1.1" fill="currentColor"/>', '<circle cx="8.5" cy="10" r="1.25" fill="currentColor"/><circle cx="12.6" cy="10" r="1.25" fill="currentColor"/><circle cx="16.7" cy="10" r="1.25" fill="currentColor"/>'],
 run: ['<path d="M7 3.8h10a4.6 4.6 0 0 1 4.6 4.6v7.2a4.6 4.6 0 0 1-4.6 4.6H7a4.6 4.6 0 0 1-4.6-4.6V8.4A4.6 4.6 0 0 1 7 3.8Z" fill="currentColor"/>', '<path d="m7.2 9 3 3-3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 15h3.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'],
 git: ['<path d="M7 6v12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M17.2 8.8c0 4.3-3.8 4.9-9.6 6.2" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="7" cy="5.2" r="3.1" fill="currentColor"/><circle cx="7" cy="18.8" r="3.1" fill="currentColor"/><circle cx="17.2" cy="7.6" r="3.1" fill="currentColor"/>', '<circle cx="7" cy="5.2" r="1.15" fill="currentColor"/><circle cx="7" cy="18.8" r="1.15" fill="currentColor"/><circle cx="17.2" cy="7.6" r="1.15" fill="currentColor"/>'],
 read: ['<path d="M7.7 2.4h5.7c.7 0 1.4.3 1.9.8l3.6 3.6c.5.5.8 1.2.8 1.9v9a3.9 3.9 0 0 1-3.9 3.9H7.7a3.9 3.9 0 0 1-3.9-3.9V6.3a3.9 3.9 0 0 1 3.9-3.9Z" fill="currentColor"/>', '<path d="M8.2 12h7.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8.2 16.3h4.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'],
 edit: ['<path d="M15 3.9a3.1 3.1 0 0 1 4.4 0l.7.7a3.1 3.1 0 0 1 0 4.4L9.6 19.5c-.4.4-.9.7-1.5.8l-4 .9a1.1 1.1 0 0 1-1.3-1.3l.9-4c.1-.6.4-1.1.8-1.5Z" fill="currentColor"/>', '<path d="m12.7 6.7 4.6 4.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'],
 folder: ['<path d="M2.6 7.5a3.9 3.9 0 0 1 3.9-3.9h2.2c1 0 1.9.4 2.5 1.2l.9 1.1h5.4a3.9 3.9 0 0 1 3.9 3.9v6.7a3.9 3.9 0 0 1-3.9 3.9h-11a3.9 3.9 0 0 1-3.9-3.9Z" fill="currentColor"/>', '<path d="M1.5 10.2h21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'],
 search: ['<circle cx="10.4" cy="10.4" r="7.9" fill="currentColor"/><path d="m17 17 3.8 3.8" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>', '<path d="M6.7 10.4a3.7 3.7 0 0 1 3.7-3.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'],
 web: ['<circle cx="12" cy="12" r="9.6" fill="currentColor"/>', '<path d="M16.3 7.1c.4-.2.8.2.6.6l-2.7 5.9c-.1.3-.3.5-.6.6l-5.9 2.7c-.4.2-.8-.2-.6-.6l2.7-5.9c.1-.3.3-.5.6-.6Z" fill="currentColor"/>'],
 point: ['<path d="M5.9 3.3 20 8.7c1.5.6 1.4 2.7-.1 3.1l-4.9 1.4c-.9.3-1.6.9-1.8 1.8l-1.4 4.9c-.4 1.5-2.5 1.6-3.1.1L3.3 5.9c-.6-1.6 1-3.2 2.6-2.6Z" fill="currentColor"/>'],
 picture: ['<path d="M7 3.6h10a4.6 4.6 0 0 1 4.6 4.6v7.6a4.6 4.6 0 0 1-4.6 4.6H7a4.6 4.6 0 0 1-4.6-4.6V8.2A4.6 4.6 0 0 1 7 3.6Z" fill="currentColor"/>', '<path d="m1.5 17.3 4.7-4.7a2 2 0 0 1 2.8 0l2.9 2.9 1.3-1.3a2 2 0 0 1 2.8 0l5.2 5.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="16" cy="8.5" r="1.7" fill="currentColor"/>'],
 video: ['<path d="M7 3.6h10a4.6 4.6 0 0 1 4.6 4.6v7.6a4.6 4.6 0 0 1-4.6 4.6H7a4.6 4.6 0 0 1-4.6-4.6V8.2A4.6 4.6 0 0 1 7 3.6Z" fill="currentColor"/>', '<path d="M10.2 9v6l4.9-3Z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'],
 clip: ['<path d="m19.9 11.2-7.8 7.8a4.9 4.9 0 0 1-6.9-6.9l8.2-8.2a3.2 3.2 0 0 1 4.6 4.6l-8.1 8.1a1.6 1.6 0 0 1-2.3-2.3l7.2-7.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'],
 wait: ['<circle cx="12" cy="12" r="9.6" fill="currentColor"/>', '<path d="M12 7v5.3l3.4 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'],
 check: ['<path d="M10.9 2.3c.7-.3 1.5-.3 2.2 0l5.3 2a3 3 0 0 1 1.9 2.8v4.3c0 4.9-3 8.3-7.2 10.2-.7.3-1.5.3-2.2 0-4.2-1.9-7.2-5.3-7.2-10.2V7.1a3 3 0 0 1 1.9-2.8Z" fill="currentColor"/>', '<path d="m8.4 11.9 2.5 2.5 4.7-4.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'],
 helper: [`<path transform="translate(1.2 .9) scale(.372)" d="${SHAPE}" fill="currentColor"/>`, '<g transform="translate(1.2 .9) scale(.372)"><ellipse cx="17" cy="29.5" rx="4.6" ry="5" fill="currentColor"/><ellipse cx="41" cy="29.5" rx="4.6" ry="5" fill="currentColor"/></g>'],
 plug: ['<path d="M8.3 3v4.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M15.7 3v4.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.3 6.9h11.4c.9 0 1.6.7 1.6 1.6v2.3a7.3 7.3 0 0 1-5.9 7.2v2.7a1.4 1.4 0 0 1-2.8 0V18a7.3 7.3 0 0 1-5.9-7.2V8.5c0-.9.7-1.6 1.6-1.6Z" fill="currentColor"/>'],
 plugin: ['<path d="M9.4 5a2.6 2.6 0 0 1 5.2 0v.6h2.7a2.5 2.5 0 0 1 2.5 2.5v2.5h-.7a2.6 2.6 0 0 0 0 5.2h.7v2.5a2.5 2.5 0 0 1-2.5 2.5H6.1a2.5 2.5 0 0 1-2.5-2.5v-2.5h.6a2.6 2.6 0 0 0 0-5.2h-.6V8.1a2.5 2.5 0 0 1 2.5-2.5h3.3Z" fill="currentColor"/>'],
};
let cuts = 0;
function signOf([figure, cut]) {
 if (!cut) return `<svg viewBox="0 0 24 24" aria-hidden="true">${figure}</svg>`;
 const id = `deed-cut-${++cuts}`;
 return `<svg viewBox="0 0 24 24" aria-hidden="true"><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/><g color="#000">${cut}</g></mask><g mask="url(#${id})">${figure}</g></svg>`;
}
// Which sign a step has, by the word for what is done.
const SORT = {
 run: 'run', read: 'read', write: 'edit', edit: 'edit', upload: 'clip', watch: 'video', look: 'folder', folder: 'folder', search: 'search', pictures: 'picture', videos: 'video',
 open: 'web', newTab: 'web', tab: 'web', closeTab: 'web', page: 'web', click: 'point', type: 'point', choose: 'point', press: 'point', scroll: 'point', wait: 'wait',
 helper: 'helper', helpers: 'helper', tellHelper: 'helper', stopHelper: 'helper', mcp: 'plug', mcpConnect: 'plug', mcpAuth: 'plug', mcpRefresh: 'plug', pluginInstall: 'plugin',
};

const told = (text, sort) => { const said = plainWords(first(text)).replace(/[.。]+$/, ''); return said ? { verb: said, what: '', sort } : null; };

// The words for a step: what is done, and to what. Steps with a look of their own in the chat (the plan, the notepad,
// a question, pictures, a skill) and those that change nothing a person would follow say nothing here.
function deed(name, args = {}, cwd = '', apart = null) {
 const say = (verb, what = '') => ({ verb: I18n.t(`deed.${verb}`), what: String(what).replace(/\s+/g, ' ').trim(), sort: SORT[verb] || '' });
 switch (name) {
  // A command goes by what the agent says it does, in the user's own language, as on the card that asks to allow it;
  // the command itself only where nothing was said.
  case AgentTools.shell: return told(args.description, 'run') || say('run', first(args.command));
  case 'git': return told(args.description, 'git') || { ...say('run', `git ${(Array.isArray(args.args) ? args.args : [args.args]).filter(Boolean).join(' ')}`), sort: 'git' };
  case 'read_file':
  case 'pdf_pages': return say('read', base(args.path));
  case 'write_file': return say('write', base(args.path));
  case 'edit_file': return say('edit', base(args.path));
  case 'video_frames': return say('watch', base(args.path));
  // The folder it works in is not named: its name is often only the chat's own number.
  case 'list_files': return args.path && !/^\.[\\/]?$/.test(String(args.path).trim()) ? say('look', base(args.path)) : say('folder');
  case 'web_search': return say('search', quote(args.query));
  case 'find_media': return say(args.kind === 'videos' ? 'videos' : 'pictures', quote(args.query));
  case 'fetch_url':
  case 'browser_navigate': return say('open', host(args.url));
  case 'browser_tabs': return args.action === 'new' ? (args.url ? say('open', host(args.url)) : say('newTab')) : args.action === 'switch' ? say('tab') : args.action === 'close' ? say('closeTab') : null;
  case 'browser_screenshot': return args.save_to !== undefined ? say('write', base(args.save_to)) : say('page');
  case 'browser_upload': return say('upload', (Array.isArray(args.paths) ? args.paths : []).map(base).join(', '));
  case 'browser_snapshot':
  case 'browser_read': return say('page');
  case 'browser_click': {
   // The element by the name the page gives it; a bare number or a place on the screen says nothing to a person.
   const label = AgentTools.describe(name, args, cwd, apart).quote || '';
   return say('click', /^(\[|x (\d|NaN))/.test(label) ? '' : label);
  }
  // What is typed is not repeated in large letters: it may be a name, an address or a code.
  case 'browser_type': return say('type');
  case 'browser_select': return say('choose', quote(args.option));
  case 'browser_press': return say('press', args.key);
  case 'browser_scroll': return say('scroll');
  case 'browser_wait': return say('wait', quote(args.text));
  // The agent's helpers (helpers.js).
  case 'spawn_agent': return say('helper', quote(args.task_name));
  case 'wait_agent': return say('helpers');
  case 'send_message': return say('tellHelper', quote(args.target));
  case 'interrupt_agent': return say('stopHelper', quote(args.target));
  case 'mcp_manage': {
   if (args.action === 'connect') return say('mcpConnect', args.name || '');
   if (args.action === 'login') return say('mcpAuth', args.name || '');
   if (args.action === 'refresh') return say('mcpRefresh', args.name || '');
   return null;
  }
  case 'plugin_manage': {
   if (args.action === 'install') return say('pluginInstall', args.name || '');
   return null;
  }
  case 'mcp_resource': return args.action === 'read' ? say('read', args.uri || '') : say('mcp', args.server || '');
  case 'mcp_prompt': return say('mcp', args.name || args.server || '');
  default: {
   const mcp = window.MCP?.resolve?.(name);
   if (mcp) return say('mcp', `${mcp.serverName} · ${mcp.toolTitle}`);
   return null;
  }
 }
}

// How long a failed step stays at least, and how long when the next one has failed as well.
const HOLD = 2200, AGAIN = 1000;

// Whether a step came to nothing, by what the agent is told of it: a command that ended with an error, or a tool that
// says so. What the user stopped or did not allow is no error.
function failed(output) {
 const said = String(output || '');
 return /^Exit code (?!0\b)/.test(said) ? !/^[^\n]*stopped by the user/.test(said) : /^Error: (?!the user's rule )/.test(said);
}

// The mark of a failed step: its sign goes red, and after its words stands how many steps of this answer have failed.
function mark(line, count) {
 if (!count || line.querySelector('.message-deed-failed')) return;
 line.classList.add('is-failed');
 const badge = document.createElement('span');
 badge.className = 'message-deed-failed';
 badge.innerHTML = '<span></span><b></b>';
 badge.firstChild.textContent = I18n.t('deed.failed');
 badge.lastChild.textContent = count;
 line.append(badge);
 line.parentElement.__held = Date.now() + HOLD;
}

// The words change under a soft front that runs along the line: behind it the new ones have come out of a mist, ahead of
// it the old ones still stand, so the two are never read one through the other. `soft`: how wide the front is, px;
// `pace`: ms for each px of the way, within `least` and `most`; `calm`: how long a line stands before the next may come.
const FRONT = { soft: 64, pace: 1.35, least: 640, most: 1150, calm: 340, easing: 'cubic-bezier(0.35, 0.1, 0.25, 1)' };
const GHOST_OUT = { duration: 460, easing: 'cubic-bezier(0.4, 0, 0.3, 1)' };
// The ghost is this long on the screen before its going can be seen at all; a younger one never shows.
const SEEN = 120;

// A front over one piece of a line. `at`: where the piece begins on the line; `from`, `to`: the way of the front;
// `stops`: what is seen on both sides of it, the front itself at 50%.
function front(el, stops, { at, from, to, timing }) {
 const half = to - from + FRONT.soft * 2;
 Object.assign(el.style, { maskImage: `linear-gradient(90deg, ${stops})`, maskSize: `${half * 2}px 100%`, maskRepeat: 'no-repeat' });
 return el.animate({ maskPosition: [`${from - at - half}px 0`, `${to - at - half}px 0`] }, { ...timing, fill: 'both' });
}
const COMES = `#000 calc(50% - ${FRONT.soft}px), transparent 50%`;
const GOES = `transparent 50%, #000 calc(50% + ${FRONT.soft}px)`;
const MIST = `transparent calc(50% - ${FRONT.soft * 1.5}px), #000 calc(50% - ${FRONT.soft * 0.55}px), transparent calc(50% + ${FRONT.soft * 0.25}px)`;

// The ghost gives its place to the line: it waits with the user until the agent has begun, and is not needed once the
// line tells of the work. It stays in the page unseen, as the room of the line is its room. Returns whether it was seen
// going. Where answers are put together (multi-chat.js) the ghost is the picture itself and stays.
function retire(status) {
 if (status.classList.contains('is-told') || status.closest('.multi-card.is-fuse')) return false;
 const ghost = status.querySelector(':scope > ghost-thinking');
 status.classList.add('is-told');
 if (!ghost) return false;
 const seen = ghost.start && performance.now() - ghost.start > SEEN && ghost.getClientRects().length && !reducedMotion();
 const rest = () => { ghost.rest?.(); status.style.animation = 'none'; };
 if (!seen) { rest(); return false; }
 ghost.animate([
  { visibility: 'visible', opacity: 1, filter: 'blur(0px)', transform: 'none' },
  { visibility: 'visible', opacity: 0, filter: 'blur(7px)', transform: 'translateX(-5px) scale(0.66)' },
 ], GHOST_OUT).finished.then(rest, rest);
 return true;
}

// A place for the line where the agent is at work already: no ghost comes there. If nothing is told for a moment, the
// line says that the agent thinks.
function begin(status) {
 retire(status);
 setTimeout(() => { if (!status.querySelector(':scope > .message-deed')) show(status, { verb: I18n.t('chat.thinking'), what: '', thought: true }); }, 500);
}

// The line of a reply's status, in the ghost's place. The words of the next step come under a soft front that takes the
// last ones away; the sign before them changes only when the step is of another sort. The same step again leaves the
// line as it is.
function show(status, words) {
 if (!status?.isConnected || !words || status.classList.contains('is-leaving')) return;
 // The ghost of the empty chat is still on its way here (welcome-ghost.js): the work is told once it has landed.
 if (status.classList.contains('is-arriving')) {
  if (!status.__words) status.addEventListener('ghost-landed', () => setTimeout(() => { const last = status.__words; status.__words = null; show(status, last); }, 180), { once: true });
  status.__words = words;
  return;
 }
 if (status.__words) { status.__words = words; return; }
 let drum = status.querySelector(':scope > .message-deed');
 if (!drum) {
  drum = document.createElement('div');
  drum.className = 'message-deed';
  drum.setAttribute('aria-live', 'polite');
  status.append(drum);
 }
 const afterGhost = retire(status);
 // Held from the status's foot, where the ghost stands: the room over the ghost changes once words come before it.
 const ghost = status.querySelector('ghost-thinking');
 drum.style.bottom = `${ghost ? status.clientHeight - ghost.offsetTop - ghost.offsetHeight / 2 : status.clientHeight / 2}px`;
 const key = `${words.verb}\n${words.what}`;
 const now = [...drum.children].filter(line => !line.classList.contains('is-gone')), last = now.at(-1);
 // A step that failed is seen for a while before the next one takes its place, and any step for a moment: of steps that
 // are over faster than they can be read only the latest is told.
 const wait = last?.dataset.key === key ? 0 : Math.max((drum.__held || 0) - (words.failed ? HOLD - AGAIN : 0), last ? drum.__calm || 0 : 0) - Date.now();
 clearTimeout(drum.__later);
 if (wait > 0) {
  drum.__later = setTimeout(() => show(status, words), wait);
  return;
 }
 if (last?.dataset.key === key) { mark(last, words.failed); return; }
 const sort = words.sort || (words.thought ? 'think' : words.browserWait ? 'wait' : ''), sign = SIGNS[sort];
 const line = document.createElement('div');
 line.className = 'message-deed-line';
 line.dataset.key = key;
 line.dataset.sort = sign ? sort : '';
 const said = parent => {
  parent.append(words.verb);
  if (!words.what) return;
  const what = document.createElement('span');
  what.className = 'message-deed-what';
  what.textContent = ` ${words.what}`;
  parent.append(what);
 };
 // A step of the same sort keeps the very sign of the last one: only the words change beside it.
 const same = sign && last?.dataset.sort === sort ? last.querySelector('.message-deed-sign') : null;
 let own = null;
 if (sign) {
  const was = same && getComputedStyle(same).color;
  own = same || document.createElement('span');
  if (!same) { own.className = 'message-deed-sign'; own.innerHTML = signOf(sign); }
  line.classList.add('has-sign');
  line.append(own);
  if (same) line.__was = was;
 }
 const layer = name => {
  const el = document.createElement('span');
  el.className = name;
  said(el);
  line.append(el);
  return el;
 };
 const text = layer('message-deed-text');
 // A wave of light runs along the words while the step lasts: the same words, brighter, seen through a moving band.
 const wave = layer('message-deed-wave');
 wave.setAttribute('aria-hidden', 'true');
 drum.append(line);
 mark(line, words.failed);
 drum.__calm = Date.now() + FRONT.calm;
 if (reducedMotion()) { now.forEach(old => old.remove()); return; }

 const badge = line.querySelector('.message-deed-failed');
 const start = text.offsetLeft, wide = Math.max(line.offsetWidth, ...now.map(old => old.offsetWidth)) - start;
 const timing = { duration: Math.min(FRONT.most, Math.max(FRONT.least, 380 + wide * FRONT.pace)), delay: afterGhost ? 200 : 0, easing: FRONT.easing };
 // It runs on past the end until the mist behind it has passed as well.
 const way = { from: start - FRONT.soft, to: start + wide + FRONT.soft * 1.6, timing };
 // The mist: the new words out of focus, only where the front is, so that they gather out of it.
 const mist = layer('message-deed-mist');
 mist.setAttribute('aria-hidden', 'true');
 front(mist, MIST, { ...way, at: mist.offsetLeft });
 const coming = front(text, COMES, { ...way, at: start });
 text.animate({ transform: ['translateX(7px)', 'none'] }, { ...timing, fill: 'backwards' });
 if (badge) front(badge, COMES, { ...way, at: badge.offsetLeft });
 wave.animate({ opacity: [0, 0, 1] }, { duration: timing.duration + timing.delay + 500, easing: 'ease-in' });
 line.__coming = true;
 const settled = () => {
  line.__coming = false;
  mist.remove();
  if (line.classList.contains('is-gone')) return;
  for (const el of [text, badge]) if (el) { for (const run of el.getAnimations()) if (run.effect.getKeyframes().some(frame => frame.maskPosition)) run.cancel(); el.style.maskImage = el.style.maskSize = el.style.maskRepeat = ''; }
 };
 coming.finished.then(settled, settled);
 if (same) {
  const to = getComputedStyle(own).color;
  if (line.__was !== to) own.animate({ color: [line.__was, to] }, { duration: 420, easing: 'ease' });
 } else own?.animate([
  { opacity: 0, filter: 'blur(5px)', transform: afterGhost ? 'scale(1.34)' : 'scale(0.78)' },
  { opacity: 1, filter: 'blur(0px)', transform: 'none' },
 ], { duration: 520, delay: afterGhost ? 130 : 70, easing: 'cubic-bezier(0.22, 0.8, 0.3, 1)', fill: 'backwards' });
 for (const old of now) {
  old.classList.add('is-gone');
  const gone = () => old.remove();
  old.querySelector('.message-deed-wave')?.animate({ opacity: 0 }, { duration: 160, fill: 'forwards' });
  old.querySelector('.message-deed-sign')?.animate([{ opacity: 1, filter: 'blur(0px)', transform: 'none' }, { opacity: 0, filter: 'blur(5px)', transform: 'scale(0.78)' }], { duration: 300, easing: 'ease', fill: 'forwards' });
  // One that had not come whole yet goes at once, all of it.
  if (old.__coming) { old.animate({ opacity: [1, 0], filter: ['blur(0px)', 'blur(4px)'] }, { duration: 220, easing: 'ease', fill: 'forwards' }).finished.then(gone, gone); continue; }
  for (const el of old.querySelectorAll('.message-deed-text, .message-deed-failed')) front(el, GOES, { ...way, at: el.offsetLeft });
  coming.finished.then(gone, gone);
 }
}

// Lines that stayed, went and came, from the old piece of a file to the new one (a longest common run of lines).
function diff(was, now) {
 const a = was.length, b = now.length, out = [];
 if (a * b > 250000) return [...was.map(text => ({ kind: 'del', text })), ...now.map(text => ({ kind: 'add', text }))];
 const run = new Uint16Array((a + 1) * (b + 1)), at = (i, j) => i * (b + 1) + j;
 for (let i = a - 1; i >= 0; i--) for (let j = b - 1; j >= 0; j--) run[at(i, j)] = was[i] === now[j] ? run[at(i + 1, j + 1)] + 1 : Math.max(run[at(i + 1, j)], run[at(i, j + 1)]);
 let i = 0, j = 0;
 while (i < a || j < b) {
  if (i < a && j < b && was[i] === now[j]) { out.push({ kind: 'same', text: was[i] }); i++; j++; }
  else if (j < b && (i === a || run[at(i, j + 1)] >= run[at(i + 1, j)])) out.push({ kind: 'add', text: now[j++] });
  else out.push({ kind: 'del', text: was[i++] });
 }
 return out;
}

// The rows a glance shows: a line that went and the one that came in its place turn over as one row.
function rows(was, now) {
 const split = text => String(text).replace(/\r\n?/g, '\n').replace(/\t/g, '  ').split('\n').slice(0, GLANCE.lines);
 const steps = diff(split(was), split(now)), out = [];
 for (let k = 0; k < steps.length;) {
  if (steps[k].kind === 'same') { out.push(steps[k++]); continue; }
  const gone = [], come = [];
  while (k < steps.length && steps[k].kind !== 'same') (steps[k].kind === 'del' ? gone : come).push(steps[k++].text);
  for (let n = 0; n < Math.max(gone.length, come.length); n++) {
   if (n < gone.length && n < come.length) out.push({ kind: 'swap', was: gone[n], now: come[n] });
   else if (n < gone.length) out.push({ kind: 'del', was: gone[n] });
   else out.push({ kind: 'add', now: come[n] });
  }
 }
 return out;
}

const lit = (text, lang) => text ? Highlight.code(text, lang) : '';

// A change to a file, under the line: its name, how many lines came and went, and the changed lines with one line
// around them, turning over to the new ones. `host` is the reply's element; the glance goes at its end, and goes away
// by itself. Returns the element, or null when there is nothing to show.
function glance(host, { path, was, now }) {
 if (!host?.isConnected || was === now) return null;
 const all = rows(was, now);
 const changed = all.findIndex(row => row.kind !== 'same');
 if (changed < 0) return null;
 const plus = all.filter(row => row.kind === 'add' || row.kind === 'swap').length;
 const minus = all.filter(row => row.kind === 'del' || row.kind === 'swap').length;
 const start = Math.max(0, changed - 1);
 let end = all.length;
 for (let k = all.length - 1; k > changed && all[k].kind === 'same'; k--) end = k;
 end = Math.min(all.length, end + 1);
 const shown = all.slice(start, Math.min(end, start + GLANCE.rows)), cut = end > start + GLANCE.rows;
 // The block keeps its shape but not the indent it has in the file.
 const texts = shown.flatMap(row => [row.text, row.was, row.now]).filter(text => text?.trim());
 const indent = texts.length ? Math.min(...texts.map(text => text.match(/^ */)[0].length)) : 0;
 const trim = text => text === undefined ? undefined : text.slice(indent);
 const lang = (base(path).match(/\.([\w-]+)$/) || [])[1] || '';
 const el = document.createElement('div');
 el.className = `edit-glance${cut ? ' is-cut' : ''}`;
 el.setAttribute('aria-hidden', 'true');
 el.innerHTML = `<div class="edit-glance-file"><span></span><span class="edit-glance-count"><i class="is-plus">+${plus}</i><i class="is-minus">−${minus}</i></span></div><div class="edit-glance-lines">${shown.map(row => {
  if (row.kind === 'same') return `<div class="edit-glance-row"><div>${lit(trim(row.text), lang)}</div></div>`;
  const dot = row.kind === 'del' ? '' : '<i class="edit-glance-dot"></i>';
  return `<div class="edit-glance-row is-${row.kind}">${row.was !== undefined ? `<div class="is-was">${lit(trim(row.was), lang)}</div>` : ''}${row.now !== undefined ? `<div class="is-now">${lit(trim(row.now), lang)}</div>` : ''}${dot}</div>`;
 }).join('')}</div>`;
 el.querySelector('.edit-glance-file span').textContent = base(path);
 host.append(el);
 const lines = [...el.querySelectorAll('.edit-glance-row')], tall = lines[0].offsetHeight;
 const moving = lines.filter(row => row.matches('.is-swap, .is-del, .is-add'));
 for (const row of moving) if (row.classList.contains('is-add')) row.style.height = '0px';
 const fold = () => {
  if (!el.isConnected) return;
  if (reducedMotion()) { el.remove(); return; }
  const gone = () => el.remove();
  el.animate([{ height: `${el.offsetHeight}px`, opacity: 1, filter: 'blur(0px)' }, { height: '0px', opacity: 0, filter: 'blur(6px)' }], { duration: GLANCE.fold, easing: FOLD, fill: 'forwards' }).finished.then(gone, gone);
 };
 if (reducedMotion()) {
  for (const row of moving) { row.style.height = row.classList.contains('is-del') ? '0px' : ''; row.querySelector('.is-was')?.remove(); }
  setTimeout(fold, GLANCE.hold + GLANCE.glow);
  return el;
 }
 el.animate([{ height: '0px', opacity: 0 }, { height: `${el.offsetHeight}px`, opacity: 1 }], { duration: GLANCE.open, easing: EASE });
 const begin = GLANCE.open + GLANCE.lead, timing = delay => ({ duration: GLANCE.flip, delay, easing: EASE, fill: 'both' });
 el.querySelector('.edit-glance-count').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: begin, fill: 'both' });
 moving.forEach((row, k) => {
  const at = begin + k * GLANCE.step;
  const was = row.querySelector('.is-was'), now = row.querySelector('.is-now'), dot = row.querySelector('.edit-glance-dot');
  if (row.classList.contains('is-del')) row.animate([{ height: `${tall}px` }, { height: '0px' }], timing(at + 120));
  if (row.classList.contains('is-add')) row.animate([{ height: '0px' }, { height: `${tall}px` }], timing(at));
  was?.animate([{ transform: 'rotateX(0deg)', opacity: 1 }, { transform: 'rotateX(90deg)', opacity: 0 }], timing(at));
  if (now) {
   now.animate([{ transform: 'rotateX(-90deg)', opacity: 0 }, { transform: 'rotateX(0deg)', opacity: 1 }], timing(at + 60));
   // The new line comes in the light of the ice and takes the colour of its words as it settles.
   now.animate([{ color: 'rgb(var(--glance-ice-rgb))' }, { color: 'rgb(var(--glance-ice-rgb))', offset: 0.55 }, { color: 'var(--fg-primary)' }], { duration: GLANCE.glow + GLANCE.settle, delay: at + 60, easing: 'ease-out', fill: 'backwards' });
  }
  dot?.animate([{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'none', offset: 0.2 }, { opacity: 0.35, transform: 'none' }], { duration: GLANCE.glow + GLANCE.settle, delay: at + 200, easing: EASE, fill: 'both' });
 });
 setTimeout(fold, begin + moving.length * GLANCE.step + GLANCE.flip + GLANCE.hold);
 return el;
}

window.AgentLine = { deed, show, begin, failed, glance, thought, SIGNS, SORT };
})();
