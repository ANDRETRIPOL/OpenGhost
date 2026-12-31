'use strict';

I18n.apply();

const app = document.querySelector('.app');
const sidebar = document.querySelector('.sidebar');
const sidebarToggle = document.querySelector('.sidebar-toggle');
const searchButton = document.querySelector('.sidebar-search-button');
const main = document.querySelector('.main');
const splitTemplate = main.cloneNode(true);
const thread = document.querySelector('.thread');
const composer = document.querySelector('.composer');
const composerField = document.querySelector('.composer-field');
const composerInput = document.querySelector('.composer-input');
const composerSend = document.querySelector('.composer-send');
const composerActions = composerSend.parentElement;
const composerPlaceholder = document.querySelector('.composer-placeholder');

let chatList = null;
let folderPill = null;
let modelStage = null, connectCard = null, scenarios = null, compareInvite = null;
let effortSlider = null;
let economyArc = null;
let multiRoster = null;
let notepad = null;
// Routines (routines.js): the panel of the chat's own, opened from its button, and the one that sets a routine up with a
// chat of its own, opened from the sidebar. The app's window runs them; the quick chat's only reads and sets them.
let routinePanel = null;
let routineMaker = null;
// The agent's plan at the top of the chat, in the app's window: the quick chat's has no room for it.
let planIsland = null;
let helperIsland = null;
let updatePill = null;
let sidePanels = null;
let splitView = null;
let workspaceMode = null;
const MAIN_WINDOW = !window.openghost?.quick;
Routines.load();
Skills.load();
window.MCP?.load();

new SmoothHeight(composerField, composerInput);
ComposerSpace.watch(main, composer);
const threadBones = new ThreadBones({ app, main, thread });
ThreadWindow.watch(thread);
const composerScrollbar = new Scrollbar(composerInput, document.querySelector('.composer-scrollbar'));
const threadScrollbar = new Scrollbar(thread, document.querySelector('.thread-scrollbar'), { autoHide: true });
const chatsScrollbar = new Scrollbar(document.querySelector('.chats-scroll'), document.querySelector('.chats-scrollbar'), { autoHide: true });
const composerText = new ComposerText(composerInput, document.querySelector('.composer-mirror'));
LinkChip.watch(document.querySelector('.composer-mirror'));
LinkChip.watch(thread);
const settings = new Settings(document.querySelector('.settings'));
new GeneralSettings({ root: document.querySelector('#settings-general'), context: UserContext });
new MemorySettings({ root: document.querySelector('#settings-memory'), memory: Memory });
new NotifySettings({ root: document.querySelector('#settings-notifications') });
// A pill in the chat that says what the agent remembered opens the memory itself.
MemoryPill.onOpen = () => {
  settings.open();
  settings.page('memory');
};
new AppearanceSettings(document.querySelector('#settings-appearance'));
new AboutSettings(document.querySelector('#settings-about'));
new UsageSettings({ root: document.querySelector('#settings-usage'), settings, dialog: settings.dialog });
// Usage at a glance: the button beside Settings in the sidebar grows into a small panel.
const usagePeek = new UsagePeek({ button: document.querySelector('.sidebar-usage'), settings });
const settingsScrollbar = new Scrollbar(document.querySelector('.settings-page'), document.querySelector('.settings-scrollbar'));
for (const panel of document.querySelectorAll('.settings-panel')) settingsScrollbar.observe(panel);
// The chat's own buttons (the capsule at the top, the notes, the browser, down to the end, the folder) are clear glass
// without a lens (styles.css turns it off for them), so no lens maps are made for them: drawing those maps cost work
// at every start of the page, the quick chat's window included, for nothing that shows.
const threadBottom = document.querySelector('.thread-bottom');
// The capsule at the top of the chat holds the sidebar's button and, when a mini chat was closed while its agent was
// at work, its ghost, which brings the mini chat back: it is as wide as what it holds.
const topTools = document.querySelector('.top-tools');
const notesToggle = document.querySelector('.notes-toggle');
const miniToggle = document.querySelector('.mini-toggle');
const fitTopTools = () => topTools.parentElement.style.setProperty('--top-count', 1 + (miniToggle.hidden ? 0 : 1));
new MutationObserver(fitTopTools).observe(miniToggle, { attributes: true, attributeFilter: ['hidden'] });
miniToggle.innerHTML = `${Glyphs.ghost}<span class="mini-toggle-dot"></span>`;
const library = new Library(ChatStore, syncAll);
window.addEventListener('pagehide', () => {
  library.flush();
  UserContext.flush();
  Memory.flush();
  Usage.flush();
});
// The chat whose unsent words the message field holds now (see putAway and bringOut), and the wait before they are saved.
const UNSENT_DELAY = 300;
let written = null, unsentTimer = 0;
const chat = new Chat({
  main, thread, bottom: threadBottom, settings, library, onChange: syncAll, onList: list => threadScrollbar.observe(list), onUnload: list => threadScrollbar.unobserve(list), onRecall: recall,
  onNotes: (conv, change) => { notepad?.onNotes(conv, change); splitView?.pane?.notepad?.onNotes(conv, change); },
  onLeave: conv => putAway(conv),
  onPredict: conv => { if (conv === chat.active) syncComposer(); splitView?.pane?.sync(); },
  onPlan: conv => { if (conv === chat.active) planIsland?.sync(); chat.syncAsk(); splitView?.pane?.sync(); },
});
if (MAIN_WINDOW) planIsland = new PlanIsland({ main, chat });
// Settings → Rules (settings-rules.js): words become rules with the chat's model; trying one reads the chats.
new RulesSettings({ root: document.querySelector('#settings-rules'), chat: () => chat, settings });
// Settings → Extensions (settings-mcp.js): Connectors, Plugins & MCP servers in one unified hub.
const extensionsSettings = window.McpSettings ? new McpSettings({ root: document.querySelector('#settings-mcp') }) : null;
if (window.McpPill) McpPill.onOpen = () => { settings.open(); settings.page('mcp'); extensionsSettings?.setTab?.('mcp'); };
if (window.PluginPill) PluginPill.onOpen = () => { settings.open(); settings.page('mcp'); extensionsSettings?.setTab?.('plugins'); };
// The agent's helpers, beside the plan (helper-island.js). The quick chat's window has none.
if (MAIN_WINDOW) helperIsland = new HelperIsland({ main, chat, plan: planIsland });
// A widget's timer has run out (blocks.js): the sound of notifications while its chat is on screen, the system's
// notification when it is not.
window.addEventListener('block-ring', event => {
  const d = event.detail;
  d.handled = true;
  if (!d.chat || Notify.looking().includes(d.chat)) Notify.play();
  else Notify.replied(d.chat, d.label || I18n.t('widget.done'), I18n.t('widget.done')).catch(() => Notify.play());
});
// The chats' rows show the last message of each: older chats have it worked out once, a while after the start.
if (MAIN_WINDOW) library.ready.then(() => setTimeout(() => chat.fillPreviews().catch(() => {}), 4000));
// A new version of the app, at the top right beside the globe (desktop/update.js); the plan's island keeps clear of it.
if (MAIN_WINDOW && window.openghost?.update) updatePill = new UpdatePill({ main, bridge: window.openghost.update, onMove: () => planIsland?.fit() });
const lockScreen = new LockScreen({ main, chat, composer, onOpen: () => composerInput.focus({ preventScroll: true }) });
const lockCard = new LockCard({ chat, library, scroller: document.querySelector('.chats-scroll'), screen: lockScreen });
const welcomeGhost = new WelcomeGhost({ main, root: document.querySelector('.welcome'), input: composerInput });
// After an update, what the new version brings, once (whats-new.js).
if (MAIN_WINDOW) WhatsNew.start({ library, onDone: () => composerInput.focus({ preventScroll: true }) });
folderPill = new FolderPill({ button: document.querySelector('.composer-folder'), library, chat });
chatList = new ChatList({
  root: document.querySelector('.chats'),
  library,
  chat,
  onNewFolder: async () => {
    const folder = await library.pick();
    if (!folder) return;
    if (splitView) splitView.newChat(folder);
    else chat.newChat(folder);
    composerInput.focus();
  },
  onNewChat: (folder) => {
    if (splitView) splitView.newChat(folder);
    else chat.newChat(folder);
    composerInput.focus();
  },
  onLock: (id, row, from) => lockCard.open(id, row, from),
  onNewRoutine: MAIN_WINDOW && Routines.available ? head => routineMaker?.open({ anchor: head }) : null,
  // The Skills row above the routines opens the search for skills alone.
  onSkills: MAIN_WINDOW && Skills.available ? () => spotlight.showSkills() : null,
  // The MCP Extensions row right under Skills (Ghost mode only) opens Settings → MCP Extensions.
  onMcp: MAIN_WINDOW && window.MCP?.available ? () => { settings.open(); settings.page('mcp'); } : null,
  // The Calendar row under it opens the calendar in small beside the sidebar, and closes it (calendar-peek.js).
  onCalendar: MAIN_WINDOW && window.CalendarStore?.available ? () => calendarPeek?.toggle() : null,
  // The Artifacts row under it opens the page of the files the agents made (artifacts-page.js), and closes it.
  onArtifacts: MAIN_WINDOW && window.openghost?.artifacts ? () => artifactsPage?.toggle() : null,
  // A fork of the whole chat, from its row's menu (chat.js).
  onFork: MAIN_WINDOW ? id => chat.forkChat(id) : null,
  onSplit: MAIN_WINDOW ? id => splitView?.open(id) : null,
  onMoveWorkspace: MAIN_WINDOW ? id => chat.moveWorkspace(id) : null,
  // A chat taken to another folder, from the same menu.
  onMoveFolder: MAIN_WINDOW ? (id, folder) => chat.moveFolder(id, folder) : null,
});
// What is connected and installed is known from the start, not only once the settings open.
if (MAIN_WINDOW) {
  if (window.MCP?.available) MCP.load();
  if (window.Plugins?.available) Plugins.load();
}
// The files the agents made: a page of all of them in the chat's place, and each chat's own from a button at its top right.
let artifactsPage = null, chatFiles = null;
if (MAIN_WINDOW && window.openghost?.artifacts) {
  artifactsPage = window.artifactsPage = new ArtifactsPage({
    main, list: chatList, library,
    onChat: async file => { workspaceMode?.followRecord(library.chat(file.chat)); await chat.open(file.chat); if (file.index >= 0) chat.showSaid({ m: file.index, text: file.name, marks: [] }); },
  });
  chatFiles = new ChatFiles({ chat, main });
  for (const name of ['open', 'newChat']) {
    const was = chat[name].bind(chat);
    chat[name] = (...args) => { artifactsPage.close(); return was(...args); };
  }
}
// The calendar: in small beside the sidebar (calendar-peek.js), and its page over the chat (calendar.js) one press
// further. Opening a chat or starting a new one puts either away.
let calendarPage = null, calendarPeek = null;
if (MAIN_WINDOW && window.CalendarStore?.available) {
  calendarPage = new CalendarPage({ main, list: chatList });
  calendarPeek = window.calendarPeek = new CalendarPeek({ page: calendarPage, main, list: chatList });
  // One page stands in the chat's place at a time.
  if (artifactsPage) {
    const page = calendarPage.open.bind(calendarPage), files = artifactsPage.open.bind(artifactsPage);
    calendarPage.open = (...args) => { artifactsPage.close(); return page(...args); };
    artifactsPage.open = (...args) => { calendarPage.close(); calendarPeek.close(); return files(...args); };
  }
  for (const name of ['open', 'newChat']) {
    const was = chat[name].bind(chat);
    chat[name] = (...args) => { calendarPage.close(); calendarPeek.close(); return was(...args); };
  }
  // A pill of the agent's in the chat (calendar-agent.js) opens the calendar on its entry.
  thread.addEventListener('click', event => {
    const pill = event.target.closest('.thread-note-pill')?.closest('.thread-note.is-calendar-pill');
    if (pill) calendarPeek.open({ at: { id: pill.dataset.calendar, key: pill.dataset.key || '' } });
  });
}
document.querySelector('.titlebar-name').innerHTML = `${Glyphs.ghost}<span>OpenGhost</span>`;
const modeButton = document.querySelector('.composer-mode');
const browserToggle = document.querySelector('.browser-toggle');
let browserPanel = null;
if (AgentTools.available) {
  modeButton.hidden = false;
  window.modePicker = new ModePicker({ button: modeButton, host: main, settings, chat });
  // Main window gets the visible side browser panel; quick chat gets an off-screen headless panel so the agent
  // has full browser_* access with an inline live preview card that expands into the main app's browser on click.
  if (!window.openghost?.quick) {
    browserToggle.hidden = false;
    browserPanel = window.browserPanel = new BrowserPanel({ app, main, toggle: browserToggle });
  } else {
    browserPanel = window.browserPanel = new BrowserPanel({
      app,
      main,
      toggle: browserToggle,
      quick: true,
      onReveal: tab => window.quickChat?.expandWithBrowser?.(tab?.url || ''),
    });
  }
}
const attachments = new Attachments({
  tray: document.querySelector('.composer-attachments'),
  picker: document.querySelector('.composer-picker'),
  panel: document.querySelector('.note-panel'),
  main,
  zone: document.querySelector('.drop-zone'),
  input: composerInput,
  onChange: syncComposer,
  onText: (text, undo) => composerText.place(text, undo),
  // Files dropped on the open settings go to the settings' own list, not into the message.
  // And files dropped on the open mini chat are the mini chat's.
  isActive: event => (!event || main.contains(event.target)) && !event?.target?.closest?.('.mini') && !chat.active?.locked && !settings.dialog.open,
});
// A fork made from a message of the user's has that message waiting in its field: its words come with the fork's
// draft (chat.js), and its pictures, kept in the message, are put back here.
chat.onForked = (made, prompt) => {
  const pictures = (prompt?.attachments || []).filter(item => item.image && item.url?.startsWith('data:'));
  // The page may fetch nothing but its own provider, so the picture is read out of its data: address by hand.
  const file = ({ url, name }) => {
    try {
      const [head, body] = url.split(',', 2), type = head.slice(5).split(';')[0] || 'image/png';
      const bytes = head.includes(';base64') ? Uint8Array.from(atob(body), char => char.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(body));
      return new File([bytes], name || 'image.png', { type });
    } catch {
      return null;
    }
  };
  const files = pictures.map(file).filter(Boolean);
  const target = splitView?.viewOfId(made.id) || chat;
  if (target.activeId === made.id && files.length) (target === chat ? attachments : splitView.pane.attachments).add(files);
};
// A right click on a field or on selected words: cut, copy, paste, select all (edit-menu.js).
new EditMenu();
new SelectionMenu({
  // Passages kept from the answers of a comparison, for «Собрать из выделенного» (multi-chat.js).
  canKeep: box => !!box.closest('.multi-turn')?.__multiView?.canKeep(box),
  onKeep: (text, box, range) => box.closest('.multi-turn')?.__multiView?.keep(text, range),
  onAsk: (text, box) => {
    const mini = box.closest('.mini')?.__mini;
    if (mini) { mini.quote(text); return; }
    if (box.closest('.is-split-secondary')) { splitView.pane.text.insertQuote(text); splitView.pane.sync(); return; }
    composerText.insertQuote(text);
    syncComposer();
  },
  onMini: (text, box) => {
    const source = box?.closest?.('.is-split-secondary') && splitView?.pane?.chat ? splitView.pane.chat : (splitView?.currentChat || chat);
    if (source.active?.record) MiniChat.open({ settings: source.settings, source, library, quote: text });
  },
});
window.addMenu = new AddMenu({ button: document.querySelector('.composer-add'), host: main, attachments, chat, input: composerInput });
settings.show(chat.model);
modelStage = new ModelStage({
  button: document.querySelector('.composer-model'),
  root: document.querySelector('.model-stage'),
  chat,
  settings,
  input: composerInput,
});
chat.onPickModel = () => modelStage.open();
// With no model to write to, the composer leads to where one is connected.
connectCard = new ConnectCard({ composer, settings, input: composerInput, busy: () => chat.working });
// What an empty chat can begin with, once there is a model that writes (scenarios.js).
if (MAIN_WINDOW) {
  scenarios = window.scenarios = new Scenarios({
    main,
    composer,
    field: composerField,
    mode: () => chat.workspaceMode === 'chat' ? 'chat' : 'ghost',
    ready: () => settings.settled && !!settings.models.length && !connectCard?.shown && !settings.find(chat.model)?.media,
    empty: () => !composerInput.value && !attachments.count,
    own: new OwnScenarios({
      store: ChatStore,
      memory: Memory,
      lang: () => I18n.lang,
      guarded: () => !!library.guarded?.(),
      // The chat's own model, then one of each other service; a model on this computer last, it would take it up.
      models: () => {
        const free = settings.models.filter((model) => !model.media && settings.configFor(model.id).ready), first = settings.find(chat.model);
        const others = free.filter((model, k) => model.provider !== first?.provider && free.findIndex((one) => one.provider === model.provider) === k);
        return [...(free.includes(first) ? [first] : []), ...others.sort((a, b) => (a.provider === 'local') - (b.provider === 'local'))].map((model) => settings.configFor(model.id));
      },
      complete: (config, options) => Providers.complete(config, options),
    }),
    place: (text, from, to) => {
      composerInput.focus({ preventScroll: true });
      composerInput.setSelectionRange(0, composerInput.value.length);
      composerText.place(text);
      composerInput.setSelectionRange(from, to);
      syncComposer();
    },
  });
  settings.watch(() => scenarios.sync());
}
new ComposerSettings({ root: document.querySelector('#settings-composer'), predictions: Predictions, scenarios });
new VoiceSettings(document.querySelector('#settings-composer'));
effortSlider = new EffortSlider({
  button: document.querySelector('.composer-effort'),
  panel: document.querySelector('.effort-panel'),
  settings,
  chat,
});
effortSlider.lock(chat.busy);
// How far the chat saves (economy.js): the arc the button in the composer opens to.
economyArc = new EconomyArc({ button: document.querySelector('.main .composer-economy'), stage: document.querySelector('.economy-stage'), chat, settings });
if (MAIN_WINDOW && window.MultiChat?.MultiRoster) {
  multiRoster = new MultiChat.MultiRoster({ composer, chat, settings, modelStage, effortSlider });
  chat.onNeedPick = () => multiRoster?.nudgePick();
// An empty Chat offers to ask several models at once (compare-invite.js).
if (MAIN_WINDOW) {
  compareInvite = window.compareInvite = new CompareInvite({ main, composer, chat, settings, modelStage });
  settings.watch(() => compareInvite.sync());
}
  // Compare with… under the last reply: the model list opens where it always does, over the composer.
  chat.onSecondOpinion = (button, done, from) => modelStage?.openSecond(null, done, from);
}
if (window.MediaBar) {
  window.mediaBar = new MediaBar({ composer, settings, chat, attachments });
}
notepad = new Notepad({ chat, thread, button: notesToggle });
if (MAIN_WINDOW && Routines.available) {
  routinePanel = new RoutinePanel({ chat, settings, button: document.querySelector('.routines-pill') });
  routineMaker = new RoutinePanel({ chat, settings, mode: 'new', onCreate: createRoutine });
  // A pill of a routine in the chat opens the chat's routines at that routine.
  thread.addEventListener('click', event => {
    const pill = event.target.closest('.thread-note-pill')?.closest('.thread-note.is-routine');
    if (pill && Routines.find(pill.dataset.routine)) routinePanel.open({ show: pill.dataset.routine });
    else if (pill) routinePanel.open();
  });
  Routines.watch(syncAll);
  // A routine that is due runs in its chat; the app is told once the chats are read, so none is lost while the page loads.
  window.openghost.routines.onRun(run => chat.runRoutine(run).catch(() => {}));
  Promise.all([library.ready, Routines.ready]).then(() => window.openghost.routines.ready());
}

// A routine set up from the sidebar gets a chat of its own, with the model and effort picked for it: the chat stands in
// the routines' group with the routine's pill as its first line, and opens.
async function createRoutine({ text, rule, model, effort }) {
  const plain = !!workspaceMode?.isChat;
  const record = library.create({ folder: null, text, attachments: [], kind: plain ? 'chat' : '' });
  library.update(record.id, { model, effort, routine: true });
  const { item } = await Routines.add({ text, rule, chat: record.id, own: true, effort, by: 'user' });
  if (!item) {
    library.remove(record.id);
    return false;
  }
  await library.saveMessages(record.id, [{ role: 'routine', kind: 'set', routine: item.id, text: item.text, say: Routines.say(item.rule) }], 0);
  await chat.open(record.id);
  chat.nameRoutine(record.id, text);
  return true;
}

document.querySelector('.sidebar-settings').addEventListener('settings-open', () => settings.open());

// A closed dialog gives the keyboard back to the field it was opened from, but not the caret, once a field of the dialog
// had it: the field looked ready and nothing typed arrived. The caret goes back where it stood. Its place is read
// before the dialog closes: once the field has the keyboard again, it no longer knows it.
const openedFrom = new WeakMap();
document.addEventListener('beforetoggle', ({ target, newState }) => {
  if (!(target instanceof HTMLDialogElement)) return;
  if (newState === 'open') {
    openedFrom.delete(target);
    if (document.activeElement instanceof HTMLTextAreaElement) openedFrom.set(target, { field: document.activeElement });
    return;
  }
  const from = openedFrom.get(target);
  if (from) from.caret = [from.field.selectionStart, from.field.selectionEnd, from.field.selectionDirection];
}, true);
document.addEventListener('close', ({ target }) => {
  const { field, caret } = openedFrom.get(target) || {};
  if (caret && document.activeElement === field) field.setSelectionRange(...caret);
}, true);

document.querySelector('.sidebar-new-chat').addEventListener('add', () => {
  if (splitView) splitView.newChat();
  else chat.newChat();
  composerInput.focus();
});

function setSidebarCollapsed(collapsed) {
  app.classList.toggle('is-sidebar-collapsed', collapsed);
  sidebarToggle.toggleAttribute('collapsed', collapsed);
  sidebar.inert = collapsed;
  browserPanel?.fit();
}

// In the app's window the sidebar and the browser make room for the chat as the window narrows, and the sidebar can be
// dragged wider or narrower (side-panels.js); the quick chat's window has neither.
if (MAIN_WINDOW) sidePanels = new SidePanels({ app, sidebar, toggle: sidebarToggle, browser: browserPanel });
else sidebarToggle.addEventListener('sidebar-toggle', () => {
  setSidebarCollapsed(!app.classList.contains('is-sidebar-collapsed'));
});

if (MAIN_WINDOW) {
  splitView = new SplitView({ app, main, chat, settings, library, bones: threadBones, sidePanels, template: splitTemplate,
    onBrowsers: panel => { browserPanel = window.browserPanel = panel; },
    changed: syncAll, notes: (conv, change) => { notepad?.onNotes(conv, change); splitView?.pane?.notepad?.onNotes(conv, change); },
  });
  chatList.chat = new Proxy(chat, { get(_target, name) {
    const owner = splitView.currentChat, value = owner[name];
    return typeof value === 'function' ? value.bind(owner) : value;
  } });
}

// Search opens over the middle of the chat; the sidebar's list stays as it is.
const spotlight = new Spotlight({ button: searchButton, anchor: main, library, ghost: welcomeGhost, chat: chatList.chat, onSkill: name => {
  if (splitView?.currentChat !== chat && splitView?.pane) { splitView.pane.text.insertSkill(name); splitView.pane.sync(); }
  else { composerText.insertSkill(name); syncComposer(); }
}, onChat: hit => {
  // Found by what was said in it, the chat stands open at those words.
  if (hit) (splitView?.currentChat || chat).showSaid(hit);
  // The search is going and leaves the keys nowhere; a field pressed meanwhile keeps them.
  const active = document.activeElement;
  if (active && active !== document.body && !spotlight.root.contains(active)) return;
  (splitView?.currentChat !== chat && splitView?.pane ? splitView.pane.input : composerInput).focus({ preventScroll: true });
} });
// Typing / in the message field lists the skills over it.
new SkillPicker({ input: composerInput, text: composerText, anchor: composer, onPick: syncComposer });
const composerImprove = window.ComposerImprove ? new ComposerImprove({
  main,
  composer,
  field: composerField,
  input: composerInput,
  text: composerText,
  mirror: document.querySelector('.composer-mirror'),
  chat,
  settings,
  attachments,
  scrollbar: composerScrollbar,
  onSync: syncComposer,
  onDraft: () => { keepUnsent(); },
}) : null;
window.composerImprove = composerImprove;
new VoiceInput({ composer, input: composerInput, text: composerText, words: () => (chat.active?.record && library.titleOf?.(chat.active.record)) || '' });

if (MAIN_WINDOW && window.WorkspaceMode) {
  const switchEl = document.querySelector('.workspace-switch');
  if (switchEl) {
    workspaceMode = window.workspaceMode = new WorkspaceMode({
      root: switchEl,
      app,
      main,
      composer,
      chat,
      library,
      chatList,
      splitView,
      spotlight,
      onBeforeSwitch: (_prev, next) => {
        if (splitView?.opened) splitView.close({ forget: false, animate: false });
        spotlight?.close?.({ focus: false });
        routinePanel?.close({ instant: true });
        routineMaker?.close({ instant: true });
        for (const mini of [...MiniChat.visible]) mini.close();
        if (next === 'chat') {
          window.BrowserPanel?.releaseHeld?.();
          browserPanel?.setOpen(false);
          splitView?.pane?.browser?.setOpen(false);
          window.modePicker?.dock?.close();
        }
      },
      onAfterSwitch: (_prev, next) => {
        if (browserToggle && browserPanel) browserToggle.hidden = next === 'chat';
        syncAll();
        if (!settings.dialog.open) composerInput.focus({ preventScroll: true });
      },
    });
  }
}

document.addEventListener('keydown', (event) => {
  if (event.code !== 'KeyK' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
  if (document.querySelector('dialog[open]')) return;
  event.preventDefault();
  spotlight.toggle();
});

composer.addEventListener('mousedown', (event) => {
  if (event.target === composer || event.target.classList.contains('composer-toolbar')) {
    event.preventDefault();
    composerInput.focus();
  }
});

function syncComposer() {
  const empty = !composerText.text().trim() && !attachments.count;
  const multiRunning = !!chat.active?.turn?.multi;
  // An empty field offers End while work runs, the helpers' too; words or attachments send a suggestion while the agent
  // itself works, and a plain message while only its helpers do. Multi-model turns wait for winning-reply selection.
  composerSend.configure({ busy: chat.working, suggest: chat.busy && !multiRunning, empty, stopping: !!chat.active?.turn?.controller.signal.aborted });
  const suggesting = chat.busy && !multiRunning && !empty;
  composerActions.classList.toggle('is-suggesting', suggesting);
  // The likely next message waits in the empty field as grey words (predictions.js). Words in the field hide it, and it
  // is back once they are wiped out; it goes for good when a message is sent (Chat.send).
  const predicted = empty ? chat.prediction : '', asked = chat.slotsOf?.().length || 0;
  const idleText = asked >= 2 ? I18n.t('composer.multi.placeholder', { count: asked }) : I18n.t(chat.isPlainChat?.() ? 'composer.chat.placeholder' : 'composer.placeholder');
  if (predicted !== composerField.dataset.predicted || (!predicted && composerPlaceholder.textContent !== idleText)) {
    composerField.dataset.predicted = predicted;
    composerField.classList.toggle('is-predicted', !!predicted);
    if (predicted) {
      composerPlaceholder.innerHTML = '<span class="composer-guess"></span><kbd class="composer-key">Tab</kbd>';
      composerPlaceholder.firstChild.textContent = predicted;
    } else {
      // Chat asks, Ghost is given work to do: the words turn with the space.
      const turned = !!composerPlaceholder.textContent && !composerPlaceholder.firstElementChild && !composerInput.value;
      composerPlaceholder.textContent = idleText;
      if (turned && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) composerPlaceholder.animate([{ opacity: 0, filter: 'blur(6px)', transform: 'translateY(6px)' }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
    composerInput.setAttribute('aria-placeholder', predicted || idleText);
  }
  composerField.classList.toggle('has-value', composerInput.value !== '');
  window.mediaBar?.sync();
  if (typeof composerImprove !== 'undefined') composerImprove?.sync();
  connectCard?.sync();
  scenarios?.sync();
  compareInvite?.sync();
}

// Each chat keeps what was being written in it. When a chat leaves the screen, or locks, the words and files in the field
// are put away with it, and when a chat comes they are brought out again. The words are also kept on the disk as they are
// written, so they are there after a restart; a chat with a password keeps them sealed with its key, and shows them only
// once it is open. Files wait in memory only.

// Writes down what the field holds now for the chat it belongs to. A chat not started yet has no place of its own, so its
// words are kept apart, and moved once it is.
function draftKey(conv) {
  return conv.record ? conv.id : (conv.kind === 'chat' ? 'new-chat' : 'new');
}

function keepUnsent() {
  clearTimeout(unsentTimer);
  const conv = written;
  if (!conv) return;
  const key = draftKey(conv);
  if (conv.keptAs && conv.keptAs !== key) library.saveDraft(conv.keptAs, '');
  conv.keptAs = key;
  library.saveDraft(key, composerText.text());
}

function putAway(conv) {
  if (conv !== written) return;
  keepUnsent();
  const text = composerText.text(), files = attachments.take();
  // The words of a chat with a password are not held in memory while it is locked: they are read from the disk again.
  const sealed = !!conv.record && library.isProtected(conv.id);
  conv.unsent = (!sealed && text.trim()) || files.length ? { text: sealed ? null : text, files } : null;
  written = null;
  composerInput.value = '';
  composerText.refresh();
  composerImprove?.reset();
  // Emptied by the app, the field sends no word of it: its scrollbar is told, or the bar of a long message stays behind.
  composerScrollbar.update();
}

function bringOut() {
  const now = chat.active, want = now && !now.locked ? now : null;
  if (want === written) return;
  if (written) putAway(written);
  written = want;
  if (!want) return;
  const focused = document.activeElement, kept = want.unsent;
  want.unsent = null;
  want.keptAs = draftKey(want);
  if (kept) attachments.give(kept.files);
  const place = text => {
    if (written !== want || composerText.text().trim()) return;
    const { quotes, rest } = Chat.splitQuotes(text);
    if (!rest && !quotes.length) return;
    const before = document.activeElement;
    composerText.restore(rest, quotes);
    // Bringing the words out puts the keyboard in the field; it goes back to where it was.
    if (before instanceof HTMLElement && before !== document.activeElement && before.isConnected && before !== document.body) before.focus({ preventScroll: true });
    syncComposer();
    chat.syncAsk();
  };
  if (typeof kept?.text === 'string') place(kept.text);
  else library.draft(want.keptAs).then(place);
  if (focused instanceof HTMLElement && focused !== document.activeElement && focused.isConnected && focused !== document.body) focused.focus({ preventScroll: true });
}

function syncAll() {
  if (!chatList) return;
  // The marks where forks begin follow their chats' names, and their going.
  main.classList.toggle('is-empty', !chat.active?.locked && !chat.active?.list.childElementCount);
  chat.syncForks();
  // The skills of the chat on screen: its project may have skills of its own.
  const focused = splitView?.currentChat || chat;
  const folder = !focused.isPlainChat?.() && focused.active?.record ? focused.cwd(focused.active) : '';
  if (folder !== Skills.folder) { Skills.folder = folder; if (folder) Skills.refresh(folder); }
  folderPill.sync();
  splitView?.remember();
  chatList.render();
  lockScreen.sync();
  // After the lock screen has let go of the field: words can't be put into a field it holds.
  bringOut();
  chat.syncAsk();
  syncComposer();
  settings.show(chat.model);
  usagePeek.follow(settings.find(focused.model)?.provider);
  effortSlider?.follow();
  modelStage?.sync();
  economyArc?.sync();
  multiRoster?.sync();
  effortSlider?.lock(chat.busy);
  notepad?.sync();
  routinePanel?.sync();
  chatFiles?.sync();
  planIsland?.sync();
  helperIsland?.sync();
  sidePanels?.sync(focused.activeId);
  splitView?.sync();
  ModePicker.sync();
  MiniChat.check();
  workspaceMode?.sync();
}

// The ghost at the top of the chat: there while this chat's mini chat is out of sight with its agent at work or its
// answer ready, and says which.
MiniChat.onSignal = () => {
  splitView?.pane?.signalMini();
  const state = chat.active ? MiniChat.state(chat.active) : '';
  miniToggle.hidden = !state;
  if (!state) return;
  miniToggle.dataset.state = state;
  miniToggle.setAttribute('aria-label', I18n.t(`mini.${state}`));
  miniToggle.title = I18n.t(`mini.${state}`);
};
miniToggle.addEventListener('click', () => { if (chat.active?.record) MiniChat.open({ settings, source: chat, library }); });

// `now`: Ctrl+Enter, the message is read by the agent at once (Chat.sendNow); plain Enter only sends it.
function send(now = false) {
  if (typeof composerImprove !== 'undefined' && composerImprove?.busy) return;
  const text = composerText.text().trim();
  if ((!text && !attachments.count) || !chat.send(text, attachments.items, { now })) return;
  attachments.take();
  composerInput.value = '';
  composerText.refresh();
  composerImprove?.reset();
  // Emptied by the app, the field sends no word of it: its scrollbar is told, or the bar of a long message stays behind.
  composerScrollbar.update();
  syncComposer();
  keepUnsent();
}

// A waiting message taken back to be rewritten: its words return to the field, its files to the tray.
function recall({ rest, quotes, attachments: files }) {
  attachments.give(files);
  composerText.restore(rest, quotes);
  syncComposer();
}

composerInput.addEventListener('input', syncComposer);
composerInput.addEventListener('input', () => {
  clearTimeout(unsentTimer);
  unsentTimer = setTimeout(keepUnsent, UNSENT_DELAY);
});
window.addEventListener('pagehide', keepUnsent);
Predictions.room({ field: composerField, input: composerInput, placeholder: composerPlaceholder });

// Tab or the right arrow in the empty field takes the predicted message into it, to be changed or sent.
composerInput.addEventListener('keydown', (event) => {
  if ((event.key !== 'Tab' && event.key !== 'ArrowRight') || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
  if (composerInput.value !== '' || !chat.prediction) return;
  event.preventDefault();
  composerText.place(chat.takePrediction());
  syncComposer();
});

// Enter sends the message. Ctrl+Enter (Cmd+Enter on a Mac) sends it now: while the agent works, the message is read at
// once as an edit of the request under way, as the "Send now" button under a waiting message does.
composerInput.addEventListener('keydown', (event) => {
  const enter = QueuedRing.enter(event);
  if (!enter) return;
  event.preventDefault();
  send(enter === 'now');
});

// Escape stops the agent from anywhere in the window, not only from the message field. An open menu or dialog, and
// fields that use Escape themselves (renaming, search, the address bar), get it first.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || !chat.working) return;
  if (splitView?.opened && splitView.currentChat !== chat) return;
  if (document.querySelector(':popover-open:not(.mini), dialog[open]')) return;
  event.preventDefault();
  chat.stop();
});

composerSend.addEventListener('composer-send', () => send());
composerSend.addEventListener('composer-stop', () => { chat.stop(); syncComposer(); });

syncComposer();

// Notifications (notify.js): in the app's window the chat on screen and the mini chat open over it are what the user
// sees; a notification pressed opens its chat, and for a reply of a mini chat, the mini chat too.
if (!window.openghost?.quick) {
  Notify.watch(() => [chat.activeId && `chat:${chat.activeId}`, ...[...MiniChat.visible].filter(mini => mini.open).map(mini => `mini:${mini.origin.id}`)]);
  window.openghost?.notify?.onOpen(async key => {
    const kind = key.slice(0, key.indexOf(':')), id = key.slice(key.indexOf(':') + 1);
    const record = library.chat(id);
    if (!record) return;
    if (settings.dialog.open) settings.dialog.close();
    workspaceMode?.followRecord(record);
    await chat.open(id);
    const source = splitView?.viewOfId(id) || chat;
    if (kind === 'mini' && source.activeId === id) MiniChat.open({ settings: source.settings, source, library });
    Notify.look();
  });
}

// The language can't change while an agent, or a helper of one, is at work in this window: the page is read anew for it.
LanguageSettings.busy = () => [chat, ...MiniChat.all().map(mini => mini.chat)]
  .some(one => one && [...one.conversations.values()].some(conv => conv.turn || window.Helpers?.working(conv).length || one.jobsRunning(conv)));
// While an agent works here, the window is not slowed down out of sight (desktop/main.js).
if (!window.openghost?.quick && window.openghost?.working) {
  let working = false;
  setInterval(() => {
    const now = LanguageSettings.busy();
    if (now !== working) window.openghost.working(working = now);
  }, 1000);
}
// Read anew for a new language, the page comes back where it was left: in the settings.
try {
  const page = sessionStorage.getItem('openghost.reopen');
  if (page) {
    sessionStorage.removeItem('openghost.reopen');
    settings.open();
    settings.page(page, true);
    // The page stands as it was left, not coming in: its openings (the settings', the welcome's) end at once. On screen
    // with its fonts, the picture of the window as it was may dissolve into it (desktop/lang-veil.js).
    const still = () => document.getAnimations().forEach(one => {
      try { if (one.effect?.getComputedTiming().endTime !== Infinity) one.finish(); } catch {}
    });
    still();
    Promise.race([document.fonts?.ready, new Promise(done => setTimeout(done, 600))])
      .then(() => requestAnimationFrame(() => { still(); requestAnimationFrame(() => requestAnimationFrame(() => { still(); window.openghost?.lang?.shown?.(); })); }));
  }
} catch {}
