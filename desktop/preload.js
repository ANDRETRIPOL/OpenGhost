'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('openghost', {
 desktop: true,
 platform: process.platform,
 glass: process.argv.includes('--openghost-glass'),
 // The computer's own languages, most preferred first (desktop/main.js), for a page with no language picked yet.
 languages: (found => found ? found.slice(found.indexOf('=') + 1).split(',').filter(Boolean) : [])(process.argv.find(item => item.startsWith('--openghost-languages='))),
 // The quick chat. Whether this window is its own, and the clear room that window keeps round the chat's card (above
 // it, at its sides, below it); its settings; what its window and the main one tell each other.
 quick: process.argv.includes('--openghost-quick'),
 quickRoom: (found => found ? found.slice(found.indexOf('=') + 1).split(',').map(Number) : null)(process.argv.find(item => item.startsWith('--openghost-quick-room='))),
 quickChat: {
  get: () => ipcRenderer.invoke('quick:get'),
  set: next => ipcRenderer.invoke('quick:set', next),
  // The quick window's page: put the window away, the card has gone, the pointer is over the card or clear of it, the
  // card is dragged by its head, the card's new size, this chat goes on in the app, the app's settings are wanted.
  hide: () => ipcRenderer.send('quick:hide'),
  gone: () => ipcRenderer.send('quick:gone'),
  over: over => ipcRenderer.send('quick:over', !!over),
  drag: (phase, dx = 0, dy = 0) => ipcRenderer.send('quick:drag', phase, dx, dy),
  size: (size, done) => ipcRenderer.send('quick:size', size, !!done),
  expand: (id, browserUrl = '') => ipcRenderer.send('quick:expand', id, browserUrl),
  settings: what => ipcRenderer.send('quick:settings', what),
  working: (working, chats = []) => ipcRenderer.send('quick:working', !!working, chats),
  // A photo opened large stands in a window of its own: what to show, stop showing, and what that window says back.
  photo: data => ipcRenderer.send('quick:photo', data),
  photoClose: () => ipcRenderer.send('quick:photo-close'),
  onPhotoTurned: callback => ipcRenderer.on('quick:photo-turned', (event, index) => callback(index)),
  onPhotoClosed: callback => ipcRenderer.on('quick:photo-closed', (event, index) => callback(index)),
  onShown: callback => ipcRenderer.on('quick:shown', (event, data) => callback(data)),
  onAway: callback => ipcRenderer.on('quick:away', () => callback()),
  onClaim: callback => ipcRenderer.on('quick:claim', async (event, id, chat) => {
   let held = false;
   try { held = await callback(chat); } catch {}
   ipcRenderer.send('quick:answer', id, held === true);
  }),
  // The main window's page: whether the quick window keeps a chat (its agent is at work in it there), a chat sent on
  // from the quick window, the settings asked for from there.
  claim: id => ipcRenderer.invoke('quick:claim', id),
  // The chats something is at work in there: as they are now, and whenever they change.
  atWork: () => ipcRenderer.invoke('quick:at-work'),
  onAtWork: callback => ipcRenderer.on('quick:at-work', (event, ids) => callback(ids)),
  onOpen: callback => ipcRenderer.on('quick:open', (event, id, browserUrl) => callback(id, browserUrl || '')),
  onSettings: callback => ipcRenderer.on('quick:settings', (event, what) => callback(what)),
 },
 // Where a dropped or picked file lives on disk, so the agent can open it again later.
 pathOf: file => {
  try { return webUtils.getPathForFile(file) || ''; } catch { return ''; }
 },
 // A PDF's text, by its place on the disk or by its bytes; the viewer that reads it lives in the main process.
 readPdf: source => ipcRenderer.invoke('pdf:read', source),
 pickFolder: () => ipcRenderer.invoke('folder:pick'),
 revealFolder: folder => ipcRenderer.invoke('folder:reveal', folder),
 // A file or a folder of a list drawn in the chat, opened by a press on it: 'opened', 'shown' in its folder, or 'missing'.
 openPath: target => ipcRenderer.invoke('path:open', target),
 pathKind: target => ipcRenderer.invoke('path:kind', target),
 // A sent file's bytes by its place on the disk, for the file viewer: { bytes, size } or { error: 'missing' | 'big' }.
 fileBytes: target => ipcRenderer.invoke('file:bytes', target),
 // A drawing of the chat saved as a picture where the user says: true once it is written.
 saveImage: (name, bytes) => ipcRenderer.invoke('image:save', name, bytes),
 // The app's font as base64, to be put into a picture of a diagram (diagram.js).
 font: () => ipcRenderer.invoke('app:font'),
 // Whether an agent is at work in this window: while one is, the window is not slowed down when it is out of sight.
 working: working => ipcRenderer.send('app:working', !!working),
 // A finished reply that came while the user was not looking (notify.js), and what has been seen since; the choice of
 // notifications and their sound; a notification pressed, which opens its chat.
 notify: {
  get: () => ipcRenderer.invoke('notify:get'),
  set: next => ipcRenderer.invoke('notify:set', next),
  reply: (key, title, text) => ipcRenderer.invoke('notify:reply', key, title, text),
  seen: keys => ipcRenderer.send('notify:seen', keys),
  onOpen: callback => ipcRenderer.on('notify:open', (event, key) => callback(key)),
 },
 // Routines (desktop/routines.js keeps them and says when one is due): what there is, a new one, a change, one taken
 // away, one run now, those of a chat that is gone; that they changed, that one is due, and that this page can run them.
 // Whether the computer is kept awake for them (desktop/awake.js).
 routines: {
  list: () => ipcRenderer.invoke('routines:list'),
  add: data => ipcRenderer.invoke('routines:add', data),
  update: (id, changes) => ipcRenderer.invoke('routines:update', id, changes),
  remove: id => ipcRenderer.invoke('routines:remove', id),
  now: id => ipcRenderer.invoke('routines:now', id),
  forget: chat => ipcRenderer.invoke('routines:forget', chat),
  onChange: callback => ipcRenderer.on('routines:changed', (event, items) => callback(items)),
  onRun: callback => ipcRenderer.on('routines:run', (event, run) => callback(run)),
  ready: () => ipcRenderer.send('routines:ready'),
  awake: {
   get: () => ipcRenderer.invoke('awake:get'),
   set: next => ipcRenderer.invoke('awake:set', next),
  },
 },
 // The calendar (desktop/calendar.js keeps it and sends its reminders): all of it, an entry added, changed, taken away
 // or put back, the tags, a reminder put off; another calendar shown or copied in, changed, taken away or read again; an
 // .ics file copied in; that it changed, that a reminder is due (the page shows it as a card), that a notification was
 // pressed (the calendar opens at its entry), and that this page can show reminders.
 calendar: {
  get: () => ipcRenderer.invoke('calendar:get'),
  add: data => ipcRenderer.invoke('calendar:add', data),
  update: (id, changes) => ipcRenderer.invoke('calendar:update', id, changes),
  remove: id => ipcRenderer.invoke('calendar:remove', id),
  restore: data => ipcRenderer.invoke('calendar:restore', data),
  tags: tags => ipcRenderer.invoke('calendar:tags', tags),
  snooze: (id, key, minutes) => ipcRenderer.invoke('calendar:snooze', id, key, minutes),
  feed: data => ipcRenderer.invoke('calendar:feed', data),
  feedUpdate: (id, changes) => ipcRenderer.invoke('calendar:feed-update', id, changes),
  feedRemove: id => ipcRenderer.invoke('calendar:feed-remove', id),
  feedRefresh: id => ipcRenderer.invoke('calendar:feed-refresh', id),
  import: () => ipcRenderer.invoke('calendar:import'),
  onChange: callback => ipcRenderer.on('calendar:changed', (event, view) => callback(view)),
  onRemind: callback => ipcRenderer.on('calendar:remind', (event, card) => callback(card)),
  onOpen: callback => ipcRenderer.on('calendar:open', (event, place) => callback(place)),
  ready: () => ipcRenderer.send('calendar:ready'),
 },
 // Skills (desktop/skills.js): those a chat in a folder can use, the instructions of one; one fetched from a link to be
 // shown to the user, then put in or let go; and that they changed.
 skills: {
  list: folder => ipcRenderer.invoke('skills:list', folder),
  read: (name, folder) => ipcRenderer.invoke('skills:read', name, folder),
  prepare: (url, name) => ipcRenderer.invoke('skills:prepare', url, name),
  commit: token => ipcRenderer.invoke('skills:commit', token),
  discard: token => ipcRenderer.invoke('skills:discard', token),
  onChange: callback => ipcRenderer.on('skills:changed', () => callback()),
 },
 // MCP extensions (desktop/mcp.js): stdio & HTTP/SSE servers, smart config parsing, tools, resources & prompts.
 mcp: {
  list: () => ipcRenderer.invoke('mcp:list'),
  parse: raw => ipcRenderer.invoke('mcp:parse', raw),
  discover: () => ipcRenderer.invoke('mcp:discover'),
  add: (spec, opts) => ipcRenderer.invoke('mcp:add', spec, opts),
  update: (id, changes, opts) => ipcRenderer.invoke('mcp:update', id, changes, opts),
  remove: id => ipcRenderer.invoke('mcp:remove', id),
  toggle: (id, enabled) => ipcRenderer.invoke('mcp:toggle', id, enabled),
  toggleTool: (id, toolName, enabled) => ipcRenderer.invoke('mcp:toggle-tool', id, toolName, enabled),
  connect: id => ipcRenderer.invoke('mcp:connect', id),
  disconnect: id => ipcRenderer.invoke('mcp:disconnect', id),
  refresh: id => ipcRenderer.invoke('mcp:refresh', id),
  authLogin: id => ipcRenderer.invoke('mcp:auth-login', id),
  authCancel: id => ipcRenderer.invoke('mcp:auth-cancel', id),
  authLogout: id => ipcRenderer.invoke('mcp:auth-logout', id),
  call: (callId, serverId, toolName, args) => ipcRenderer.invoke('mcp:call', callId, serverId, toolName, args),
  cancel: callId => ipcRenderer.invoke('mcp:cancel', callId),
  readResource: (callId, serverId, uri) => ipcRenderer.invoke('mcp:read-resource', callId, serverId, uri),
  getPrompt: (callId, serverId, name, args) => ipcRenderer.invoke('mcp:get-prompt', callId, serverId, name, args),
  openConfig: () => ipcRenderer.invoke('mcp:open-config'),
  onChange: callback => ipcRenderer.on('mcp:changed', (event, snap) => callback(snap)),
 },
 // Plugins (desktop/plugins.js): Claude Code / Cursor / Codex / OpenGhost bundles (skills, commands, rules & MCP).
 plugins: {
  list: () => ipcRenderer.invoke('plugins:list'),
  prepare: (source, name) => ipcRenderer.invoke('plugins:prepare', source, name),
  commit: (token, opts) => ipcRenderer.invoke('plugins:commit', token, opts),
  discard: token => ipcRenderer.invoke('plugins:discard', token),
  install: (source, opts) => ipcRenderer.invoke('plugins:install', source, opts),
  toggle: (id, enabled) => ipcRenderer.invoke('plugins:toggle', id, enabled),
  setHooks: (id, digest, allowed) => ipcRenderer.invoke('plugins:set-hooks', id, digest, allowed),
  remove: id => ipcRenderer.invoke('plugins:remove', id),
  pickLocal: kind => ipcRenderer.invoke('plugins:pick-local', kind),
  openFolder: id => ipcRenderer.invoke('plugins:open-folder', id),
  onChange: callback => ipcRenderer.on('plugins:changed', (event, snap) => callback(snap)),
 },
 // Rules (desktop/rules.js): the user's and a project's, Claude Code's hooks to bring over, a handler run with the
 // moment's JSON, the journal of what the rules did; and that the user's file changed.
 rules: {
  read: () => ipcRenderer.invoke('rules:read'),
  write: rules => ipcRenderer.invoke('rules:write', rules),
  project: folder => ipcRenderer.invoke('rules:project', folder),
  writeProject: (folder, rules) => ipcRenderer.invoke('rules:write-project', folder, rules),
  trust: folder => ipcRenderer.invoke('rules:trust', folder),
  claude: folder => ipcRenderer.invoke('rules:claude', folder),
  run: (id, handler, input, options) => ipcRenderer.invoke('rules:run', id, handler, input, options),
  cancel: id => ipcRenderer.invoke('rules:cancel', id),
  log: line => ipcRenderer.invoke('rules:log', line),
  journal: since => ipcRenderer.invoke('rules:journal', since),
  file: () => ipcRenderer.invoke('rules:file'),
  onChange: callback => ipcRenderer.on('rules:changed', () => callback()),
 },
 // The same place's path into the clipboard, and a terminal opened there ('opened' or 'missing').
 copyPath: target => ipcRenderer.invoke('path:copy', target),
 terminalAt: target => ipcRenderer.invoke('path:terminal', target),
 // Where chats started without a project folder keep their own folders, and letting go of one that stayed empty.
 chatsFolder: () => ipcRenderer.invoke('folder:chats'),
 releaseFolder: folder => ipcRenderer.invoke('folder:release', folder),
 setTitleBar: (color, symbols) => ipcRenderer.send('window:titlebar', color, symbols),
 setTheme: choice => ipcRenderer.invoke('theme:set', choice),
 // A new version of the app (desktop/update.js): how far it has come, putting it in when it has, and each change.
 update: {
  state: () => ipcRenderer.invoke('update:state'),
  install: () => ipcRenderer.invoke('update:install'),
  onState: callback => ipcRenderer.on('update:state', (event, view) => callback(view)),
 },
 // The language the page speaks, for what the main process itself puts on screen; and what the About page shows.
 // `hold`: the window keeps a picture of itself while the page is read anew; `shown`: the new page is on screen.
 lang: { set: next => ipcRenderer.invoke('lang:set', next), hold: () => ipcRenderer.invoke('lang:hold'), shown: () => ipcRenderer.send('lang:shown') },
 about: () => ipcRenderer.invoke('app:about'),
 // How large the app is drawn: fitted to the screen ('auto') or a size picked by hand (see desktop/size.js).
 size: {
  get: () => ipcRenderer.invoke('size:get'),
  set: choice => ipcRenderer.invoke('size:set', choice),
  setSplit: split => ipcRenderer.sendSync('size:split', !!split),
  onChange: callback => ipcRenderer.on('size:changed', (event, state) => callback(state)),
 },
 // On a Mac: whether the system lets the app into every folder without asking, and the system's page where that is set.
 access: {
  state: () => ipcRenderer.invoke('access:state'),
  open: () => ipcRenderer.invoke('access:open'),
  restart: () => ipcRenderer.invoke('access:restart'),
 },
 // Speech into text (desktop/voice.js), all of it on this computer. A take is begun and ended; its sound goes in pieces,
 // 16,000 samples a second, and what is heard comes back as it is read.
 voice: {
  state: () => ipcRenderer.invoke('voice:state'),
  set: changes => ipcRenderer.invoke('voice:set', changes),
  allowed: () => ipcRenderer.invoke('voice:allowed'),
  warm: () => ipcRenderer.send('voice:warm'),
  begin: options => ipcRenderer.invoke('voice:begin', options),
  sound: (id, sound) => ipcRenderer.send('voice:sound', id, sound),
  end: id => ipcRenderer.send('voice:end', id),
  cancel: id => ipcRenderer.send('voice:cancel', id),
  system: () => ipcRenderer.send('voice:system'),
  heard: callback => ipcRenderer.on('voice:heard', (event, data) => callback(data)),
 },
 // The search in the chats (desktop/search.js), by words and, once switched on, by meaning; all on this computer.
 search: {
  state: () => ipcRenderer.invoke('search:state'),
  wake: () => ipcRenderer.invoke('search:wake'),
  find: question => ipcRenderer.invoke('search:find', question),
  on: () => ipcRenderer.invoke('search:on'),
  off: () => ipcRenderer.invoke('search:off'),
  cancel: () => ipcRenderer.invoke('search:cancel'),
  watch: callback => ipcRenderer.on('search:state', (event, state) => callback(state)),
 },
 // The app's statistics (desktop/telemetry.js): one answer's model and tokens, and whether they are gathered at all.
 telemetry: {
  add: answer => ipcRenderer.send('telemetry:add', answer),
  get: () => ipcRenderer.invoke('telemetry:get'),
  set: on => ipcRenderer.invoke('telemetry:set', !!on),
 },
 store: {
  read: key => ipcRenderer.invoke('store:read', key),
  write: (key, value) => ipcRenderer.invoke('store:write', key, value),
  remove: key => ipcRenderer.invoke('store:remove', key),
  // Another window of the app wrote this key.
  onChange: callback => ipcRenderer.on('store:changed', (event, key) => callback(key)),
 },
 // The pictures the agent shows in a chat: one from the internet (with the page it is on) or an image file, kept for
 // the chat; each comes back as { url, width, height } or { error }.
 pictures: {
  web: (chat, url, page, sealed = false) => ipcRenderer.invoke('pictures:web', chat, url, page, sealed),
  file: (chat, file, sealed = false) => ipcRenderer.invoke('pictures:file', chat, file, sealed),
  // A chat with a password: the key for its pictures while it is open (base64 of 32 bytes), forgotten when locked;
  // all its pictures sealed with it or opened with it; and a fork's copies of the pictures of its chat.
  unlock: (chat, raw) => ipcRenderer.invoke('pictures:unlock', chat, raw),
  lock: chat => ipcRenderer.invoke('pictures:lock', chat),
  reseal: (chat, raw, sealing) => ipcRenderer.invoke('pictures:reseal', chat, raw, sealing),
  copy: (from, to) => ipcRenderer.invoke('pictures:copy', from, to),
 },
 // Cut, copy, paste or select all, done by the window where its keyboard is (the menu of a right click).
 edit: action => ipcRenderer.invoke('edit:do', action),
 tools: {
  run: (id, name, args, cwd) => ipcRenderer.invoke('tool:run', id, name, args, cwd),
  cancel: id => ipcRenderer.invoke('tool:cancel', id),
  background: id => ipcRenderer.invoke('tool:background', id),
  environment: () => ipcRenderer.invoke('tool:environment'),
  guide: folder => ipcRenderer.invoke('tool:guide', folder),
  mark: folder => ipcRenderer.invoke('tool:mark', folder),
  changed: token => ipcRenderer.invoke('tool:changed', token),
  changes: token => ipcRenderer.invoke('tool:changes', token),
  ports: () => ipcRenderer.invoke('tool:ports'),
 },
 // The files the agents made: all of them, what a turn's commands made, and how each looks.
 artifacts: {
  list: (chats, onPart) => {
   const heard = (event, data) => onPart?.(data);
   ipcRenderer.on('artifacts:part', heard);
   return ipcRenderer.invoke('artifacts:list', chats).finally(() => ipcRenderer.off('artifacts:part', heard));
  },
  made: turn => ipcRenderer.invoke('artifacts:made', turn),
  there: places => ipcRenderer.invoke('artifacts:there', places),
  look: place => ipcRenderer.invoke('artifacts:look', place),
  keep: (place, value) => ipcRenderer.invoke('artifacts:keep', place, value),
  draw: place => ipcRenderer.invoke('artifacts:draw', place),
  folder: place => ipcRenderer.invoke('artifacts:folder', place),
 },
 // What the app looks at itself before a step of the agent's plan is closed.
 proof: {
  facts: file => ipcRenderer.invoke('proof:facts', file),
  project: cwd => ipcRenderer.invoke('proof:project', cwd),
  glimpse: request => ipcRenderer.invoke('proof:glimpse', request),
 },
 browser: {
  onEvent: callback => ipcRenderer.on('browser:event', (event, data) => callback(data)),
  shown: value => ipcRenderer.send('browser:shown', value),
  frame: (id, options) => ipcRenderer.invoke('browser:frame', id, options),
 },
 llm: {
  start: (id, request) => ipcRenderer.send('llm:start', id, request),
  abort: id => ipcRenderer.send('llm:abort', id),
  onEvent: callback => ipcRenderer.on('llm:event', (event, data) => callback(data)),
  models: (provider, key, extra) => ipcRenderer.invoke('llm:models', provider, key, extra),
  account: (provider, key) => ipcRenderer.invoke('llm:account', provider, key),
  speed: (provider, key, model) => ipcRenderer.invoke('llm:speed', provider, key, model),
  steps: () => ipcRenderer.invoke('llm:steps'),
  count: request => ipcRenderer.invoke('llm:count', request),
 },
 media: {
  generate: (id, request) => ipcRenderer.send('media:generate', id, request),
  abort: id => ipcRenderer.send('media:abort', id),
  save: (url, suggestedName) => ipcRenderer.invoke('media:save', url, suggestedName),
  onEvent: callback => ipcRenderer.on('media:event', (event, data) => callback(data)),
 },
 // The keys come from the main process's memory, read before the window opened, so asking for them never waits on the disk.
 keys: {
  read: () => ipcRenderer.sendSync('keys:read'),
  write: (provider, key) => ipcRenderer.invoke('keys:write', provider, key),
 },
 // Sign in with Grok (desktop/grok.js). `onCode`: the code xAI's page shows, to compare.
 grok: {
  login: () => ipcRenderer.invoke('grok:login'),
  cancel: () => ipcRenderer.invoke('grok:cancel'),
  logout: () => ipcRenderer.invoke('grok:logout'),
  status: () => ipcRenderer.invoke('grok:status'),
  limits: () => ipcRenderer.invoke('grok:limits'),
  onCode: callback => ipcRenderer.on('grok:code', (event, code) => callback(String(code || ''))),
 },
 auth: {
  login: () => ipcRenderer.invoke('auth:login'),
  cancel: () => ipcRenderer.invoke('auth:cancel'),
  logout: () => ipcRenderer.invoke('auth:logout'),
  status: () => ipcRenderer.invoke('auth:status'),
  limits: () => ipcRenderer.invoke('auth:limits'),
 },
 copilot: {
  status: extra => ipcRenderer.invoke('copilot:status', extra),
  disconnect: () => ipcRenderer.invoke('copilot:disconnect'),
 },
});
