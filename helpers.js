(() => {
'use strict';

// The agent's helpers: other agents the chat's agent starts for parts of its task (spawn_agent), each working at the
// same time in the same folder, with the same model and the same tools, except those that speak for the chat itself
// (asking the user, the plan, the notepad, routines, memory, the record, pictures in the reply) and except starting
// helpers of their own. A helper starts knowing nothing but its task. Its steps are its own: they go to the model in a
// conversation of its own, never into the chat; what it changes is guarded like the files of any other agent at work
// in the folder (Desk), it works in a browser tab of its own, and what it asks to be allowed is asked in the chat's
// own card. Its last answer is its report. The user sees the helpers in the island beside the plan's
// (helper-island.js), can write to one and can stop one.
//
// Helpers work in the background, as long as their work takes: the chat's own turn may end while they go on, and the
// user talks to the chat's agent meanwhile as at any other time. Their reports reach the agent by themselves: in a
// note at its next step, in the answer to wait_agent when it waits for them, and, when its turn has ended, in a turn
// the app starts for it once they have all finished. Only the user stops them all: End stops the chat's agent and its
// helpers together. A helper that was stopped, or was at work when the app closed, keeps its conversation, kept on
// the disk with the chat: the agent sends it on from where it stopped (send_message) once the user wants the work to
// go on.
//
// Only the chats with an island of helpers have them: the main window's chat and the second pane of Split View. The
// mini chat and the quick chat have no room for them, and their agents never get the tools.

const { Desk, TOOL_NOTES, assistantStep, imageStep, estimate, spend, sharedKinds, CONTEXT, COMPACT, compactRoom, parts } = Chat.internals;

// most: helpers at work at once. wait: how long wait_agent waits by default, and at most, in seconds. log: the deeds of a
// helper kept to be shown. compact: the share of its model's window a helper's conversation fills before it is summed
// up, as a chat's is; full: the share at which a helper whose summary failed is asked to finish, cut: what one of its
// steps keeps in the summary. save: how long after a change the helpers are written to the disk, in ms.
const HELPERS = { most: 10, wait: 600, longest: 1800, log: 6, compact: 0.82, full: 0.94, title: 40, save: 800, think: 2500 };
// Calm tones a helper's ghost is drawn in, one each, in the order they start.
const TONES = [
 '120, 178, 255',
 '186, 150, 255',
 '110, 214, 168',
 '240, 188, 110',
 '245, 134, 152',
 '96, 212, 232',
 '172, 218, 112',
 '232, 152, 224',
 '248, 158, 112',
 '142, 198, 255',
];
const OWN = new Set(['spawn_agent', 'wait_agent', 'send_message', 'interrupt_agent', 'list_agents']);
const KEPT = new Set([...OWN, 'ask_user', 'plan', 'notepad', 'routine', 'calendar', 'memory', 'record', 'show_pictures', 'mcp_manage']);
// Who stopped a helper: the user (End, or its Stop in the island), the agent (interrupt_agent), or the app closing.
// Only a helper that finished by itself, or that the agent stopped, starts a turn of the agent's: one the user stopped
// waits for the user's next word.
const BY_USER = new Set(['user', 'restart']);

const NOTE = {
 role: (task, title) => `This message comes from the app, not from the user. You are a helper of the main agent of this chat: it gave you one part of the user's task, named “${title}”, and works on other parts meanwhile, as other helpers may. Everyone works in the same folder at the same time, so change only the files your part needs, and leave the others' files to them. You cannot ask the user anything and nobody sees your work while you do it: do not call chat-only tools (ask_user, plan, spawn_agent, wait_agent, send_message, interrupt_agent, list_agents, notepad, routine, calendar, memory, record, show_pictures, mcp_manage); when something only the user can decide comes up, take the safest reasonable choice, or stop there, and say so in your report. Check your work as the instructions say before you call it done. When you are done, end your turn with your report to the main agent: what you did, which files you changed, how you checked it and what you saw, and what is left or uncertain. Short and plain. Your report goes to the main agent, not to the user.\n\nYour part of the task:\n${task}`,
 fromAgent: text => `A message from the main agent:\n${text}`,
 fromUser: text => `This message comes from the app: the user wrote to you directly, in the window where they watch the helpers. Take it into account from now on:\n${text}`,
 finish: 'This note comes from the app: your conversation is nearly as long as this model can hold. Finish now: end your turn with your report of what is done and what is left.',
 // A helper sent on again after it was stopped: its conversation is as it was.
 resumed: by => `This note comes from the app: you were stopped before you finished, ${by === 'restart' ? 'when the app was closed' : by === 'agent' ? 'by the main agent' : 'by the user'}. Your conversation above is as you left it; the files are as they are now, and others may have changed some since. Go on with your part from where you stopped: look again at what you were doing, without starting over and without redoing what is done.`,
 reports: (text, still) => `This note comes from the app, not from the user: news of your helpers.\n\n${text}${still ? `\n\nStill at work:\n${still}` : ''}\n\nRead this before you go on. Look at what they made yourself before you build on it or tell the user: their work is yours to answer for.`,
 ultra: 'This note comes from the app, not from the user: the user chose the highest effort, Ultra. Hand work out to helpers whenever parts of the task can go on at the same time, or whenever a helper would make the result better: this is what Ultra is for. A small or single-file task still stays with you.',
 notUltra: 'This note comes from the app, not from the user: the effort is no longer Ultra. Decide about helpers as the instructions say.',
};

const words = text => String(text || '').replace(/\s+/g, ' ').trim();
const short = (text, most) => { const one = words(text); return one.length > most ? `${one.slice(0, most - 1)}…` : one; };
const seconds = ms => Math.round(ms / 1000);
const changed = conv => window.dispatchEvent(new CustomEvent('helpers-change', { detail: { conv } }));

// The helpers of a chat, in the order they started.
const listOf = conv => conv?.helpers ? [...conv.helpers.values()] : [];
const working = conv => listOf(conv).filter(helper => helper.state === 'working');
// Finished, stopped or failed, and the agent has not been told yet.
const unread = conv => listOf(conv).filter(helper => helper.state !== 'working' && !helper.reported);

// A helper's name as the agent writes it may differ in case and spaces from how it was started.
function find(conv, name) {
 const key = words(name).toLowerCase();
 return listOf(conv).find(helper => helper.title.toLowerCase() === key || helper.id === key) || null;
}

function wake(conv) {
 const pulse = conv.helperPulse;
 conv.helperPulse = null;
 pulse?.resolve();
 changed(conv);
}

function pulseOf(conv) {
 if (!conv.helperPulse) {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  conv.helperPulse = { promise, resolve };
 }
 return conv.helperPulse.promise;
}

function line(helper) {
 const now = helper.deed ? `${helper.deed.verb}${helper.deed.what ? ` ${helper.deed.what}` : ''}` : '';
 const time = `${seconds((helper.ended || Date.now()) - helper.started)} s`;
 if (helper.state === 'working') return `- “${helper.title}”: at work for ${time}${now ? `, now: ${now}` : ''}${helper.files.size ? `; files it changed: ${[...helper.files].slice(-8).join(', ')}` : ''}.`;
 return `- “${helper.title}”: ${helper.state === 'done' ? 'done' : helper.state === 'stopped' ? 'stopped' : 'failed'} after ${time}.`;
}

// What the agent is told of a helper that is no longer at work; from then on it counts as read.
function report(helper) {
 helper.reported = true;
 const files = helper.files.size ? `\nFiles it changed: ${[...helper.files].join(', ')}.` : '';
 if (helper.state === 'done') return `Helper “${helper.title}” finished. Its report:${helper.final ? `\n${helper.final.trim()}` : ' (it said nothing)'}${files}`;
 const said = helper.final ? `\nWhat it said last:\n${helper.final.trim()}` : '';
 const did = helper.log.length ? `\nIts last steps: ${helper.log.map(item => `${item.verb}${item.what ? ` ${item.what}` : ''}`).join('; ')}.` : '';
 if (helper.state === 'failed') return `Helper “${helper.title}” could not go on: ${helper.error || 'its model failed'}.${said}${did}${files}`;
 const by = helper.stoppedBy === 'user' ? ' by the user' : helper.stoppedBy === 'restart' ? ' when the app was closed' : helper.stoppedBy === 'agent' ? ' by you' : '';
 return `Helper “${helper.title}” was stopped${by} before it finished. Its conversation is kept: when the work should go on (the user asks for it, or your task needs it), send it a message with send_message and it goes on from where it stopped, without starting over. Don't send it on against the user's wish: they may have stopped it on purpose.${said}${did}${files}`;
}

// A helper as it is kept on the disk: its conversation without the pictures it looked at, which are big and can't be
// looked at again anyway.
const SEEN = '[A picture the helper looked at was here.]';
const flat = content => Array.isArray(content) ? content.map(part => part.type === 'image_url' || part.type === 'video_url' ? { type: 'text', text: SEEN } : part) : content;
function stored(helper) {
 return {
  id: helper.id, title: helper.title, task: helper.task, tone: helper.tone, state: helper.state, stoppedBy: helper.stoppedBy, started: helper.started, ended: helper.ended,
  model: helper.model || '', modelName: helper.modelName || '', effort: helper.effort || '',
  final: helper.final, error: helper.error, reported: helper.reported, spent: !!helper.spent, files: [...helper.files], log: helper.log, compacted: helper.compacted || 0,
  messages: helper.messages.map(message => Array.isArray(message.content) ? { ...message, content: flat(message.content) } : message),
 };
}

// A helper read back from the disk: one that was at work when the app closed is stopped now, and goes on when sent on.
function restored(item) {
 const stopped = item.state === 'working';
 return {
  id: item.id, title: item.title, task: item.task, tone: item.tone || TONES[0], conv: null, state: stopped ? 'stopped' : item.state, stoppedBy: stopped ? 'restart' : item.stoppedBy || '',
  model: item.model || '', modelName: item.modelName || '', effort: item.effort || '', ratio: 1,
  started: item.started || Date.now(), ended: item.ended || Date.now(), deed: null, log: Array.isArray(item.log) ? item.log : [], files: new Set(item.files || []),
  final: item.final || '', error: item.error || '', reported: stopped ? false : !!item.reported, spent: !!item.spent, inbox: [], messages: Array.isArray(item.messages) ? item.messages : [],
  warned: false, compacted: item.compacted || 0,
 };
}

const proto = Chat.prototype;

// The tools of a chat: a chat with no island of helpers never gets theirs. A mini chat lists them all the same where the
// chat under it has them (`helpersListed`), so its request begins as the chat's does; called there, they are refused.
const schemas = proto.toolSchemas;
proto.toolSchemas = function toolSchemas(conv = null) {
 const all = schemas.call(this, conv);
 return this.helpersOn || this.helpersListed ? all : all.filter(tool => !OWN.has(tool.function.name));
};

const useTool = proto.useTool;
proto.useTool = function (conv, turn, view, call) {
 const name = call.function.name;
 if (!OWN.has(name)) return useTool.call(this, conv, turn, view, call);
 let args;
 try {
  args = JSON.parse(call.function.arguments || '{}') || {};
 } catch {
  return `Error: the arguments are not valid JSON: ${String(call.function.arguments).slice(0, 300)}. Call the tool again with valid JSON.`;
 }
 if (!this.helpersOn || conv.helperOf) return 'Error: helpers are not available here.';
 // What the step does, in the line beside the agent's ghost, as for its other steps (agent-line.js).
 const deed = AgentLine.deed(name, args, this.cwd(conv));
 if (deed && view) this.say(turn, view, deed);
 if (name === 'spawn_agent') return this.spawnHelper(conv, turn, args, call.id);
 if (name === 'wait_agent') return this.waitHelpers(conv, turn, args);
 if (name === 'send_message') return this.messageHelper(conv, turn, args);
 if (name === 'interrupt_agent') return this.interruptHelper(conv, args);
 return this.listHelpers(conv);
};

// A helper as the user's rules know it (agent_id, agent_type in a hook's JSON).
const ruleAgent = helper => ({ id: helper.id, type: 'helper', name: helper.title });

// A helper's own conversation: keeps its own chosen model & effort while sharing the parent's permission mode & folder.
proto.helperConv = function (parent, helper) {
 helper.conv ||= new (Object.getPrototypeOf(parent).constructor)(parent.record);
 Object.assign(helper.conv, {
  helperOf: parent, brief: parent.brief, pad: null,
  model: helper.model || parent.model,
  effort: helper.effort || parent.effort,
  speed: parent.speed, mode: parent.mode,
 });
 helper.conv.helper = helper;
 return helper.conv;
};

// All connected non-media tool-capable models available for running a helper.
proto.helperModels = function () {
 const all = this.settings?.models || [];
 return all.filter(m => m && !m.media && m.tools !== false && (!this.settings?.connected || this.settings.connected(m.provider)));
};

// Resolve an optional model/effort request for a helper; fails closed if unavailable, non-tool, or ambiguous.
proto.resolveHelperConfig = function (parent, fallbackConfig, wantedModel = '', wantedEffort = '') {
 const rawModel = words(wantedModel), rawEffort = words(wantedEffort).toLowerCase();
 const pool = this.helperModels();
 if (!rawModel) {
  if (!rawEffort || !this.settings?.configFor) return { config: fallbackConfig };
  return { config: this.settings.configFor(fallbackConfig.id, rawEffort) };
 }
 const lower = rawModel.toLowerCase();
 const exact = pool.filter(m => m.id.toLowerCase() === lower || String(m.api || '').toLowerCase() === lower);
 const byName = exact.length ? exact : pool.filter(m => String(m.name || '').toLowerCase() === lower);
 const fuzzy = byName.length ? byName : pool.filter(m => m.id.toLowerCase().includes(lower) || String(m.name || '').toLowerCase().includes(lower));
 if (!fuzzy.length) {
  const any = (this.settings?.models || []).find(m => m.id.toLowerCase() === lower || String(m.api || '').toLowerCase() === lower || String(m.name || '').toLowerCase() === lower);
  if (any?.media) return { error: `Error: model “${rawModel}” is a media-generation model and cannot run as a helper.` };
  if (any && any.tools === false) return { error: `Error: model “${any.name || any.id}” does not support tools and cannot run as a helper.` };
  return { error: `Error: model “${rawModel}” is not connected or not available for helpers. Connected models: ${pool.slice(0, 12).map(m => m.id).join(', ') || 'none'}.` };
 }
 if (fuzzy.length > 1) {
  return { error: `Error: model “${rawModel}” is ambiguous. Specify one of: ${fuzzy.slice(0, 8).map(m => m.id).join(', ')}.` };
 }
 const chosen = fuzzy[0];
 const config = this.settings.configFor(chosen.id, rawEffort || '');
 if (!config?.ready) return { error: `Error: provider for model “${chosen.id}” is not connected.` };
 if (config.tools === false || config.media) return { error: `Error: model “${chosen.id}” cannot run as a helper.` };
 return { config };
};

// Reconstruct the helper's persisted model/effort config on resume/send_message so it never silently reverts to parent's model.
proto.helperConfigOf = function (parent, helper, fallbackConfig) {
 if (!helper?.model || helper.model === fallbackConfig?.id) {
  if (helper?.effort && this.settings?.configFor && fallbackConfig?.id) {
   return { config: this.settings.configFor(fallbackConfig.id, helper.effort) };
  }
  return { config: fallbackConfig };
 }
 return this.resolveHelperConfig(parent, fallbackConfig, helper.model, helper.effort || '');
};

// Ask the user to confirm (or pick another model & effort for each helper) in ApprovalDeck before launching 1–3 helpers.
// If the user previously chose "Remember for chat", automatically launch using the remembered model/effort without blocking.
proto.confirmHelpers = async function (conv, turn, items) {
 const out = new Map();
 const record = (conv.id && this.library?.chat?.(conv.id)) || conv.record;
 const saved = record && 'helperDefault' in record ? record.helperDefault : conv.helperDefault;
 if (saved && typeof saved === 'object' && saved.model) {
  const remembered = this.resolveHelperConfig(conv, turn.config, saved.model, saved.effort || '');
  if (!remembered.error && remembered.config) {
   for (const item of items) out.set(item.callId, { config: remembered.config });
   return out;
  }
 }
 const pool = this.helperModels();
 const deck = !!this.main?.querySelector?.('.composer');
 const canUI = !!(window.HelperLaunchCard && window.RoutinePanel?.ModelMenu && deck && pool.length);
 const anySuggested = items.some(item => item.agentSuggested);
 if (!canUI || (pool.length < 2 && !anySuggested)) {
  for (const item of items) out.set(item.callId, { config: item.suggestedConfig });
  return out;
 }
 const card = new window.HelperLaunchCard({
  items: items.map(item => ({
   callId: item.callId,
   title: item.title,
   task: item.task,
   tone: item.tone,
   model: item.suggestedConfig.id,
   effort: item.suggestedConfig.effort,
   agentSuggested: item.agentSuggested,
  })),
  settings: this.settings,
 });
 const pending = { name: 'spawn_agent', args: { task_name: items[0]?.title || '' }, card };
 if (!turn.approvals.size) this.replied?.(conv, I18n.t('notify.approve', { text: card.info.title }));
 turn.approvals.add(pending);
 (this.viewOf?.(conv) || this).syncAsk?.();
 this.onPlan?.(conv);
 this.viewOf?.(conv)?.followBottom?.();
 const onAbort = () => card.settle('deny');
 turn.controller?.signal?.addEventListener('abort', onAbort, { once: true });
 const choice = await card.answer;
 turn.controller?.signal?.removeEventListener('abort', onAbort);
 turn.approvals.delete(pending);
 this.onPlan?.(conv);
 (this.viewOf?.(conv) || this).syncAsk?.();
 if (turn.controller?.signal?.aborted) {
  for (const item of items) out.set(item.callId, { cancelled: true });
  return out;
 }
 if (!choice || choice === 'deny') {
  for (const item of items) out.set(item.callId, { declined: true });
  return out;
 }
 for (const item of items) {
  const pick = choice.picks?.[item.callId];
  const next = this.resolveHelperConfig(conv, item.suggestedConfig, pick?.model || '', pick?.effort || '');
  out.set(item.callId, next.error ? { error: next.error } : { config: next.config });
 }
 if (choice.remember) {
  const firstResolved = items.length ? out.get(items[0].callId)?.config : null;
  if (firstResolved?.id) {
   const savedChoice = { model: firstResolved.id, effort: firstResolved.effort || '' };
   conv.helperDefault = savedChoice;
   if (conv.record) conv.record.helperDefault = savedChoice;
   if (conv.id && this.library?.update) this.library.update(conv.id, { helperDefault: savedChoice });
  }
 }
 return out;
};

// When the agent invokes 1–3 spawn_agent calls in a single turn, batch their confirmation into one Routine-styled card.
proto.prepareHelperBatch = async function (conv, turn, calls) {
 if (!this.helpersOn || conv.helperOf || !Array.isArray(calls) || !calls.length) return;
 if (turn.controller?.signal?.aborted || this.heldForMessage?.(turn, 'spawn_agent')) return;
 const slots = HELPERS.most - working(conv).length;
 if (slots <= 0) return;
 const items = [], seen = new Set();
 for (const call of calls) {
  if (call?.function?.name !== 'spawn_agent' || items.length >= slots) continue;
  let args;
  try { args = JSON.parse(call.function.arguments || '{}') || {}; } catch { continue; }
  const title = short(args.task_name || args.title, HELPERS.title), task = String(args.message || '').trim();
  if (!title || !task) continue;
  const key = title.toLowerCase();
  if (find(conv, title) || seen.has(key)) continue;
  const resolved = this.resolveHelperConfig(conv, turn.config, args.model, args.effort);
  if (resolved.error) continue;
  seen.add(key);
  items.push({
   callId: call.id || `spawn-${items.length}`,
   title,
   task,
   tone: TONES[((conv.helperSeq || 0) + items.length) % TONES.length],
   suggestedConfig: resolved.config,
   agentSuggested: !!(words(args.model) || words(args.effort)),
  });
 }
 if (!items.length) return;
 turn.helperBatch = await this.confirmHelpers(conv, turn, items);
};

proto.spawnHelper = async function (conv, turn, args, callId = '') {
 const title = short(args.task_name || args.title, HELPERS.title), task = String(args.message || '').trim();
 if (!title || !task) return 'Error: spawn_agent needs task_name (a short name of the part, in the user\'s language) and message (the whole task for the helper).';
 if (working(conv).length >= HELPERS.most) return `Error: ${HELPERS.most} helpers are at work already, the most there can be at once: ${working(conv).map(helper => `“${helper.title}”`).join(', ')}. Wait for one to finish (wait_agent), or do this part yourself.`;
 if (find(conv, title)) return `Error: there is a helper named “${title}” already. Give this one another name, or send that one more work with send_message.`;
 const agentSuggested = !!(words(args.model) || words(args.effort));
 const resolved = this.resolveHelperConfig(conv, turn.config, args.model, args.effort);
 if (resolved.error) return resolved.error;
 let picked;
 if (callId && turn.helperBatch?.has(callId)) {
  picked = turn.helperBatch.get(callId);
  turn.helperBatch.delete(callId);
 } else {
  const tone = TONES[((conv.helperSeq || 0)) % TONES.length];
  const idKey = callId || 'single';
  const batch = await this.confirmHelpers(conv, turn, [{ callId: idKey, title, task, tone, suggestedConfig: resolved.config, agentSuggested }]);
  picked = batch.get(idKey) || { config: resolved.config };
 }
 if (picked.cancelled) return TOOL_NOTES.cancelled;
 if (picked.declined) return `The user declined to start helper “${title}”. Handle this part yourself or ask the user how to proceed.`;
 if (picked.error) return picked.error;
 if (working(conv).length >= HELPERS.most) return `Error: ${HELPERS.most} helpers are at work already, the most there can be at once: ${working(conv).map(helper => `“${helper.title}”`).join(', ')}. Wait for one to finish (wait_agent), or do this part yourself.`;
 if (find(conv, title)) return `Error: there is a helper named “${title}” already. Give this one another name, or send that one more work with send_message.`;
 const helperConfig = picked.config || turn.config;
 conv.helpers ||= new Map();
 conv.helperSeq = (conv.helperSeq || 0) + 1;
 const id = `h${conv.helperSeq}`;
 const helper = {
  id, title, task, conv: null, tone: TONES[(conv.helperSeq - 1) % TONES.length], state: 'working', started: Date.now(), ended: 0,
  model: helperConfig.id, modelName: helperConfig.name || helperConfig.model || '', effort: helperConfig.effort || '', ratio: 1,
  deed: null, log: [], files: new Set(), final: '', error: '', reported: false, stoppedBy: '', inbox: [], messages: [{ role: 'user', content: NOTE.role(task, title) }], warned: false,
 };
 this.helperConv(conv, helper);
 conv.helpers.set(id, helper);
 this.runHelper(conv, helper, helperConfig);
 changed(conv);
 const onModel = helperConfig.id !== turn.config.id ? ` on ${helperConfig.name || helperConfig.id} (${helperConfig.effort})` : '';
 return `Helper “${title}” started${onModel}. It works on its own, at the same time as you, in the same folder, and goes on after your turn ends; the user sees it at work. Do your own part meanwhile (not its part). Its report comes to you by itself when it finishes: at your next step, or in a new turn the app starts for you once all your helpers have finished, if yours has ended by then. Wait for it with wait_agent only when your next step needs its result.`;
};

// A helper's turn: its own requests and steps, until it answers without a step. Never thrown out of: what went wrong
// is its report.
proto.runHelper = async function (parent, helper, config) {
 const conv = this.helperConv(parent, helper), controller = new AbortController();
 helper.controller = controller;
 helper.state = 'working';
 helper.ended = 0;
 helper.spent = false;
 const panel = this.browserOf(parent);
 conv.turn = { id: `${parent.turn?.id || parent.id || 'x'}-${helper.id}`, controller, config, browser: panel, part: null, parts: [], next: null, queue: [], pills: [], approvals: new Set(), tool: '', retryBudget: { used: 0 } };
 Desk.enter(conv, this);
 this.keepHelpers(parent);
 this.onChange?.();
 const room = this.settings.windowOf(config.id) || 128000;
 // Keep the parent chat's exact tool list so helpers share the provider's cached tools + system prefix (as SideChat does).
 // Chat-only tools (KEPT) are still refused in helperTool if called.
 const parentSchemas = this.toolSchemas(parent);
 const tools = this.agent(conv) ? (parentSchemas?.length ? parentSchemas : [...AgentTools.schemas, ...(AgentTools.mcpSchemas?.() || [])]) : null;
 try {
  // The user's rules see a helper start (SubagentStart): what they say goes to it with its task.
  if (!helper.ruled) {
   helper.ruled = true;
   const started = await this.rules(parent, conv.turn, 'SubagentStart', { extra: { agent_id: helper.id, agent_type: 'helper' }, agent_type: 'helper' }, ruleAgent(helper));
   if (started?.context.length) helper.messages.push({ role: 'user', content: `This note comes from the app, from the user's rules:\n${started.context.join('\n\n')}` });
  }
  for (;;) {
   controller.signal.throwIfAborted();
   const system = (await this.system(conv)).map(content => ({ role: 'system', content }));
   if (this.agent(conv)) await Desk.refresh().catch(() => {});
   const messages = [...system, ...helper.messages];
   const notes = this.notes(conv, messages);
   const seamAt = (helper.sent || 0) - 1;
   if (seamAt >= 0 && messages[seamAt]) messages[seamAt] = { ...messages[seamAt], cache: true };
   messages.push(...notes);
   let result;
   try {
    result = await Providers.stream(config, { messages, tools, signal: controller.signal, session: `${this.session(parent)}-${helper.id}`, nonstop: true, retryBudget: conv.turn.retryBudget, onReasoning: (delta, stream) => this.helperThinks(parent, helper, stream.reasoning) });
   } catch (error) {
    if (error?.name === 'AbortError' || controller.signal.aborted) throw error;
    helper.messages.push(...notes);
    helper.sent = messages.length;
    const again = await Providers.retry(config, error, { signal: controller.signal, retryBudget: conv.turn.retryBudget }).catch(() => false);
    if (!again) throw error;
    helper.messages.push({ role: 'user', content: TOOL_NOTES.reconnect });
    continue;
   }
   const step = assistantStep(result);
   helper.messages.push(...notes, step);
   helper.sent = messages.length;
   this.owe(parent, result.usage);
   // Track this helper's own token/char ratio and cache warmth so auto-compaction stays accurate and cache-warm.
   const realIn = Number(result.usage?.prompt_tokens ?? result.usage?.input_tokens) || 0;
   const cachedIn = Number(result.usage?.cached_tokens ?? result.usage?.prompt_cache_hit_tokens ?? result.usage?.prompt_tokens_details?.cached_tokens) || 0;
   helper.warm = realIn > 0 ? { model: config.id, effort: config.effort, speed: config.speed, share: cachedIn / realIn, at: Date.now() } : null;
   helper.prefix = { system, tools };
   if (realIn > 1000) {
    const estIn = estimate(messages) + Math.ceil(JSON.stringify(tools || []).length / CONTEXT.chars);
    if (estIn > 0) helper.ratio = Math.min(2.5, Math.max(0.5, realIn / estIn));
   }
   if (typeof result.content === 'string' && result.content.trim()) helper.final = result.content;
   const calls = step.tool_calls || [];
   if (!calls.length) {
    if (helper.inbox.length) { helper.messages.push(...helper.inbox.splice(0)); continue; }
    // A rule of the user's may not let the helper finish yet (SubagentStop): it goes on with what the rule says.
    const kept = await this.ruleStopping(parent, conv.turn, helper.final || '', ruleAgent(helper));
    if (kept) { helper.messages.push({ role: 'user', content: kept }); continue; }
    helper.state = 'done';
    break;
   }
   conv.turn.stopKept = 0;
   const images = [];
   for (const call of calls) {
    const result = controller.signal.aborted ? TOOL_NOTES.cancelled : await this.helperTool(parent, helper, call);
    const output = await this.ruleAfter(parent, conv.turn, conv.turn.ruleSteps?.get(call.id), typeof result === 'string' ? result : result.text, ruleAgent(helper));
    helper.messages.push({ role: 'tool', tool_call_id: call.id, content: output });
    if (result.images?.length) images.push(...result.images);
   }
   if (images.length) helper.messages.push(imageStep(images));
   if (helper.inbox.length) helper.messages.push(...helper.inbox.splice(0));
   this.keepHelpers(parent);
   // Near the end of its model's window a helper's conversation is summed up, as a chat's is, and it goes on from the
   // summary. Should the summary fail, it is asked to finish, and stopped at the very end. A chat that saves (economy.js)
   // has its helpers summed up at its own limit, their instructions counted in.
   const used = estimate(helper.messages);
   const plan = this.span(parent, config);
   // What the helper sends besides its messages (its instructions and tools), and how its counts compared with
   // the provider's, so its request is held under the limit of its own model as the chat's are.
   const fixed = estimate(system) + Math.ceil(JSON.stringify(tools || []).length / CONTEXT.chars);
   const ratio = config.id === this.modelOf?.(parent) ? (parent.ratio || 1) : (helper.ratio || 1);
   const due = plan.on ? Math.max(plan.limit / ratio - fixed, plan.limit / 2) : room * HELPERS.compact;
   if (used > due && !helper.warned) {
    if (await this.compactHelper(parent, helper, config).catch(error => { if (error?.name === 'AbortError') throw error; return false; })) continue;
    helper.warned = true;
    helper.messages.push({ role: 'user', content: NOTE.finish });
   }
   if (used > room * HELPERS.full) { helper.error = 'its conversation grew longer than its model can hold'; helper.state = 'failed'; break; }
  }
 } catch (error) {
  if (error?.name === 'AbortError' || controller.signal.aborted) helper.state = 'stopped';
  else { helper.state = 'failed'; helper.error = words(error?.message || String(error)).slice(0, 300); }
 } finally {
  for (const pending of conv.turn.approvals) pending.card.settle('deny');
  conv.turn.browser?.drive(conv, false);
  conv.turn = null;
  Desk.leave(conv);
  helper.ended = Date.now();
  helper.deed = null;
  helper.controller = null;
  wake(parent);
  this.keepHelpers(parent);
  this.onChange?.();
  this.wakeAgent(parent);
 }
};

// A step of a helper: the tools of the chat's agent, run the same way, for this helper's own conversation.
proto.helperTool = async function (parent, helper, call) {
 const conv = helper.conv, turn = conv.turn, name = call.function.name, cwd = this.cwd(conv);
 let args;
 try {
  args = JSON.parse(call.function.arguments || '{}') || {};
 } catch {
  return `Error: the arguments are not valid JSON: ${String(call.function.arguments).slice(0, 300)}. Call the tool again with valid JSON.`;
 }
 if (KEPT.has(name)) return `Error: a helper cannot use ${name}. Say what you need in your report instead.`;
 if (name === 'write_file' || name === 'write_office' || name === 'edit_file') {
  const path = AgentTools.place(cwd, args.path), held = path && Desk.holder(conv, path);
  if (held) {
   const task = held.chat.taskOf(held.conv);
   return `Error: ${this.peerName(conv, held)} is changing ${args.path} right now${task ? `, as part of its own task (“${short(task, 120)}”)` : ''}. Leave this file to it: do another part of your work first, or wait until it is done and read the file again before you change it.`;
  }
  if (path) { Desk.claim(conv, path, String(args.path)); helper.files.add(String(args.path)); }
 }
 const shared = name === AgentTools.shell || name === 'git' ? sharedKinds(name, args) : null;
 const refused = shared && this.sharedRefusal(conv, cwd, shared);
 if (refused) return refused;
 const panel = this.browserOf(parent), apart = conv;
 // The user's rules see a helper's step as they see the agent's (chat.js).
 const ruled = await this.ruleBefore(parent, turn, { name, args, cwd, apart, panel, id: call.id, agent: ruleAgent(helper) });
 if (ruled?.deny) return ruled.deny;
 if (ruled?.args) args = ruled.args;
 // Kept by the turn, not on the call: the call is saved with the chat, and this holds the browser and the chat.
 const stepOf = { name, args, cwd, apart, panel, id: call.id, notes: ruled?.notes || '' };
 (turn.ruleSteps ||= new Map()).set(call.id, stepOf);
 let asks = AgentTools.needsApproval(name, args, { mode: this.modeOf(parent), cwd, attached: this.attachedFiles(parent), apart, panel });
 if (asks && this.modeOf(parent) === 'ask' && ruled?.asks !== true) {
  const rule = AgentTools.approvalRule?.(name, args, { cwd, apart, panel });
  if (rule && this.library.permissions) asks = !(await this.library.permissions(parent.id).catch(() => [])).includes(rule.key);
 }
 if (ruled?.asks === true) asks = true;
 else if (ruled?.asks === false) asks = false;
 if (asks && this.modeOf(parent) === 'auto' && ruled?.asks !== true && window.AutoJudge?.enabled?.()) {
  if (!window.AutoJudge.isHardRedLine(name, args, { cwd, apart, panel })) {
   helper.deed = { verb: I18n.t('deed.checking'), what: '' };
   changed(parent);
   const judged = await window.AutoJudge.evaluate({ conv: parent, turn, settings: this.settings, name, args, cwd, apart, panel, signal: turn.controller.signal, helperTitle: helper.title });
   if (judged?.usage) this.owe(parent, judged.usage);
   if (judged?.verdict === 'allow' && !turn.controller.signal.aborted) asks = false;
  }
 }
 const permitted = asks ? await this.rulePermission(parent, turn, { name, args, cwd, apart, panel, agent: ruleAgent(helper) }) : null;
 if (permitted?.deny) return permitted.deny;
 if (permitted?.args) { args = permitted.args; stepOf.args = args; }
 if (permitted?.allow) asks = false;
 if (asks) {
  // Asked in the chat's own card: under the chat's reply while its agent works, in the composer's card all the same
  // while its turn has ended and the helper goes on alone. The card goes with the helper when it is stopped.
  const host = parent.turn || { approvals: (parent.helperApprovals ||= new Set()), next: null, controller: turn.controller };
  const view = parent.turn?.part?.view || { el: document.createElement('div'), status: null };
  helper.asking = true;
  changed(parent);
  const answer = await this.approve(parent, host, view, { name, args, cwd, apart, panel, helper: helper.title, signal: turn.controller.signal, rule: ruled?.rule || '' });
  helper.asking = false;
  changed(parent);
  if (answer !== 'allow') return answer === 'deny' ? TOOL_NOTES.declined : answer;
 }
 if (turn.controller.signal.aborted) return TOOL_NOTES.cancelled;
 // A command says what it does in the agent's own plain words (its description), not as the command itself.
 const said = name === AgentTools.shell && typeof args.description === 'string' ? args.description.replace(/\s+/g, ' ').trim() : '';
 const deed = said ? { verb: said, what: '' } : AgentLine.deed(name, args, cwd, apart);
 if (deed) {
  helper.deed = deed;
  helper.log.push({ ...deed, at: Date.now() });
  if (helper.log.length > HELPERS.log) helper.log.shift();
  changed(parent);
 }
 const id = turn.tool = `${parent.id}-${helper.id}-${++this.tools}`;
 const stopped = new Promise(resolve => turn.controller.signal.addEventListener('abort', () => resolve(TOOL_NOTES.cancelled), { once: true }));
 const browser = name.startsWith('browser_') ? panel : null;
 if (browser) {
  browser.chats?.add(conv);
  browser.drive(conv, true, true);
 }
 try {
  if (shared) return await this.runShared(conv, turn, { el: document.createElement('div'), content: document.createElement('div'), status: null }, { name, args, id, cwd, apart: browser ? conv : null, shared, stopped });
  const done = await Promise.race([AgentTools.run(name, args, { id, cwd, apart: browser ? conv : null, panel: browser }), stopped]);
  return done;
 } catch (error) {
  return `Error: ${error.message}`;
 } finally {
  turn.tool = '';
 }
};

// What a helper thinks about stands in its row where its step's words do, as beside the chat's agent's ghost
// (Chat.think): a new thought at most every HELPERS.think ms. Its thoughts are no steps: they stay out of its log.
proto.helperThinks = function (parent, helper, text) {
 if (helper.state !== 'working') return;
 const about = AgentLine.thought(text);
 if (!about) return;
 const thinking = !!helper.deed?.thought;
 if (thinking && helper.deed.verb === about) return;
 if (thinking && Date.now() - (helper.thoughtAt || 0) < HELPERS.think) return;
 helper.thoughtAt = Date.now();
 helper.deed = { verb: about, what: '', thought: true };
 changed(parent);
};

// What a helper spent goes into the chat's reply under way, or into the next one when the chat's agent is not at work.
proto.owe = function (parent, usage) {
 if (!usage) return;
 const entry = parent.turn?.part?.entry;
 if (entry) spend(entry, usage);
 else (parent.helperOwed ||= []).push(usage);
};

// A helper's conversation summed up, the way a chat's is (chat.js compact), with the same words for the model: its steps
// go as text, the summary takes their place after its task, and it goes on. The user's compaction of the chat leaves
// helpers alone; what a summary cost is counted in the chat's reply, as all a helper spends.
const plain = content => typeof content === 'string' ? content : (content || []).filter(part => part.type === 'text').map(part => part.text).join('\n');
// Everything since its last summary goes in whole, as in a chat's: what one request can't take is summed up in parts.
function helperTranscript(messages) {
 const out = [];
 for (const message of messages.slice(1)) {
  if (message.role === 'user') out.push(`Main agent or app: ${plain(message.content)}`);
  else if (message.role === 'tool') out.push(`[Result] ${plain(message.content)}`);
  else if (message.role === 'assistant') {
   if (message.content) out.push(`Helper: ${plain(message.content)}`);
   for (const call of message.tool_calls || []) out.push(`[Tool ${call.function.name}] ${call.function.arguments || ''}`);
  }
 }
 return out;
}

proto.compactHelper = async function (parent, helper, config) {
 const was = helper.deed;
 helper.deed = { verb: I18n.t('helpers.compacting'), what: '' };
 changed(parent);
 const costs = [];
 try {
  // Parts that fit one request with the task, the summary so far and the answer, the window counted by characters as a
  // chat's is (chat.js compact).
  const room = compactRoom(config), task = helper.messages[0].content;
  const windowSize = Number(config.window) || this.settings.windowOf(config.id) || 128000;
  let summary = '';
  // When the helper's provider cache is still warm, ask for the summary on the exact same prefix (like Chat.digest) so
  // the helper's history is read from cache instead of paid in full as a cold transcript.
  const warm = helper.warm, alive = COMPACT.alive, system = helper.prefix?.system, tools = helper.prefix?.tools ?? null;
  const isWarm = !!Providers.digest && !!warm && !!alive && !!system?.length && !['copilot', 'local'].includes(config.provider)
   && warm.model === config.id && warm.effort === config.effort && warm.speed === config.speed
   && warm.share >= alive.share && Date.now() - warm.at < (config.provider === 'deepseek' ? alive.deepseek : alive.ms);
  if (isWarm) {
   const estTotal = Math.ceil((estimate([...system, ...helper.messages]) + Math.ceil(JSON.stringify(tools || []).length / CONTEXT.chars)) * (helper.ratio || 1));
   const thinks = config.effort && config.effort !== 'none' ? (COMPACT.think || 16000) : 0;
   const least = Math.min(room, COMPACT.output || 8000) + Math.ceil(thinks / 4);
   const digestRoom = Math.floor(Math.min(Number(config.output) || Infinity, windowSize - estTotal * 1.02 - 2000, room + thinks));
   if (digestRoom >= least) {
    const digestMessages = [...system, ...helper.messages];
    const seamAt = (helper.sent || 0) - 1;
    if (seamAt >= 0 && digestMessages[seamAt]) digestMessages[seamAt] = { ...digestMessages[seamAt], cache: true };
    digestMessages.push({ role: 'user', content: `${COMPACT.here}\n\n${COMPACT.prompt}` });
    try {
     const { text: written, whole } = await Providers.digest(config, {
      messages: digestMessages,
      tools,
      signal: helper.controller.signal,
      session: `${this.session(parent)}-${helper.id}`,
      maxTokens: digestRoom,
      onUsage: usage => { costs.push(usage); },
     });
     if (whole && written.length >= (COMPACT.least || 400)) summary = written;
    } catch (error) {
     if (![400, 413, 422].includes(error?.status)) throw error;
    }
   }
  }
  if (!summary) {
   const reach = Math.min(COMPACT.total, Math.floor(windowSize * 0.8 * CONTEXT.chars));
   for (const part of parts(helperTranscript(helper.messages), Math.max(Math.floor(reach / 2), reach - Math.ceil(room * CONTEXT.chars) - String(task).length - 4000))) {
    summary = await Providers.complete(config, {
     messages: [{ role: 'system', content: COMPACT.prompt }, { role: 'user', content: `${task}

${summary ? `[Summary of what came before]
${summary}

` : ''}${part}` }],
     maxTokens: room,
     signal: helper.controller.signal,
     waited: true,
     onUsage: usage => { costs.push(usage); },
    });
    if (!summary) return false;
   }
  }
  helper.messages = [helper.messages[0], { role: 'user', content: `${COMPACT.head}

${summary}

${COMPACT.resume}` }];
  helper.sent = 0;
  helper.warm = null;
  helper.prefix = null;
  helper.compacted = (helper.compacted || 0) + 1;
  return true;
 } finally {
  for (const cost of costs) this.owe(parent, cost);
  helper.deed = was;
  changed(parent);
 }
};

proto.stopHelper = function (conv, helper, by = 'agent') {
 if (helper.state !== 'working') return false;
 helper.stoppedBy = by;
 helper.controller?.abort();
 return true;
};

// The user stops all the chat's work: its helpers stop, and none of them starts a turn of the agent's until the user's
// next word. What they did stays, and so do their conversations.
proto.stopHelpers = function (conv) {
 if (!conv?.helpers) return;
 conv.helpersHeld = true;
 for (const helper of working(conv)) this.stopHelper(conv, helper, 'user');
 changed(conv);
};

// Waits until a helper finishes, the user writes, the chat is stopped, or the time is up; then tells what is new.
proto.waitHelpers = async function (conv, turn, args) {
 if (!unread(conv).length && !working(conv).length) return listOf(conv).length ? 'All your helpers have finished and you have read their reports.' : 'You have no helpers.';
 const limit = Math.min(HELPERS.longest, Math.max(5, Number(args.timeout_seconds) || HELPERS.wait)) * 1000;
 let why = '';
 if (!unread(conv).length) {
  let timer = 0;
  why = await new Promise(resolve => {
   timer = setTimeout(() => resolve('time'), limit);
   turn.release = resolve;
   pulseOf(conv).then(() => resolve('helper'));
   turn.controller.signal.addEventListener('abort', () => resolve('abort'), { once: true });
  });
  clearTimeout(timer);
  turn.release = null;
 }
 if (why === 'abort' || turn.controller.signal.aborted) return TOOL_NOTES.cancelled;
 const out = unread(conv).map(report);
 const still = working(conv);
 if (still.length) out.push(`Still at work:\n${still.map(line).join('\n')}`);
 if (why === 'message') out.push(TOOL_NOTES.message);
 else if (why === 'time' && !out.length) out.push(`No helper finished in ${seconds(limit)} s.`);
 this.keepHelpers(conv);
 return out.join('\n\n');
};

// More work for a helper: told at its next step while it works, a turn of its own when it has finished, and for one
// that was stopped, its own conversation goes on from where it stopped.
proto.messageHelper = function (conv, turn, args) {
 const helper = find(conv, args.target || args.task_name), text = String(args.message || '').trim();
 if (!helper) return `Error: no helper is named “${words(args.target)}”. Your helpers: ${listOf(conv).map(item => `“${item.title}”`).join(', ') || 'none'}.`;
 if (!text) return 'Error: the message is empty.';
 if (helper.state === 'working') {
  helper.inbox.push({ role: 'user', content: NOTE.fromAgent(text) });
  return `Sent: “${helper.title}” reads it after its current step.`;
 }
 if (working(conv).length >= HELPERS.most) return `Error: ${HELPERS.most} helpers are at work already. Wait for one to finish first.`;
 const resolved = this.helperConfigOf(conv, helper, turn.config);
 if (resolved.error) return resolved.error;
 const again = helper.state === 'stopped';
 if (again) helper.messages.push({ role: 'user', content: NOTE.resumed(helper.stoppedBy) });
 helper.messages.push({ role: 'user', content: NOTE.fromAgent(text) });
 helper.final = '';
 helper.reported = false;
 helper.error = '';
 helper.stoppedBy = '';
 helper.started = Date.now();
 this.runHelper(conv, helper, resolved.config);
 changed(conv);
 return again ? `“${helper.title}” goes on from where it stopped, with your message. Its report comes to you when it finishes.` : `“${helper.title}” is at work again on your message. Its report comes to you when it finishes.`;
};

proto.interruptHelper = function (conv, args) {
 const helper = find(conv, args.target || args.task_name);
 if (!helper) return `Error: no helper is named “${words(args.target)}”.`;
 if (!this.stopHelper(conv, helper, 'agent')) return `“${helper.title}” is not at work.`;
 return `“${helper.title}” is stopped. Its files stay as they are, and its conversation is kept: send it a message to have it go on.`;
};

proto.listHelpers = function (conv) {
 return listOf(conv).length ? listOf(conv).map(line).join('\n') : 'You have no helpers.';
};

// The user writes to a helper, or stops it, from the island.
proto.tellHelper = function (conv, id, text) {
 const helper = conv?.helpers?.get(id), said = String(text || '').trim();
 if (!helper || !said || helper.state !== 'working') return false;
 helper.inbox.push({ role: 'user', content: NOTE.fromUser(said) });
 helper.told = (helper.told || 0) + 1;
 changed(conv);
 return true;
};

proto.haltHelper = function (conv, id) {
 const helper = conv?.helpers?.get(id);
 return !!helper && this.stopHelper(conv, helper, 'user');
};

proto.helpersOf = function (conv) {
 return listOf(conv);
};

// The note that tells the agent what its helpers came to; '' when there is nothing new. What it tells counts as read.
proto.helperNews = function (conv) {
 const fresh = unread(conv);
 if (!fresh.length) return '';
 const text = fresh.map(report).join('\n\n'), still = working(conv).map(line).join('\n');
 this.keepHelpers(conv);
 changed(conv);
 return NOTE.reports(text, still);
};

// Once all of a chat's helpers have finished while its agent is not at work, the agent gets a turn to read their
// reports and go on, as if it had waited for them. Not while the user holds the work stopped (End), not for helpers
// only the user stopped, not in a chat that is locked or gone.
proto.wakeAgent = function (conv) {
 if (conv.turn || conv.helpersHeld || working(conv).length || !conv.record || conv.locked || !this.library.chat(conv.id) || !this.agent(conv)) return false;
 if (!unread(conv).some(helper => !BY_USER.has(helper.stoppedBy))) return false;
 const config = this.config(conv);
 if (!config.ready) return false;
 this.resume(conv, config);
 return true;
};

// The helpers go to the disk with the chat, a moment after they change; a chat that is gone or sealed shut keeps none.
proto.keepHelpers = function (conv) {
 if (!this.helpersOn || !conv || conv.helperOf || !conv.record || !this.library.saveHelpers) return;
 clearTimeout(conv.helperSave);
 conv.helperSave = setTimeout(() => {
  conv.helperSave = 0;
  if (!this.library.chat(conv.id)) return;
  this.library.saveHelpers(conv.id, listOf(conv).map(stored)).catch(() => {});
  if (!this.viewOf(conv)) this.scheduleTrim?.();
 }, HELPERS.save);
};

// A turn that would end with reports unread reads them first. One that ends while helpers work just ends: they go on,
// and their reports bring the agent back once they have all finished.
const planBack = proto.planBack;
proto.planBack = function (conv, turn, finish) {
 if (!conv.helpers || conv.helperOf || turn.quiet || turn.controller.signal.aborted || finish === 'length' || finish === 'content_filter') return planBack.call(this, conv, turn, finish);
 const news = this.helperNews(conv);
 if (news) return news;
 if (working(conv).length) return '';
 return planBack.call(this, conv, turn, finish);
};

// End stops the chat's agent and its helpers together.
const abort = proto.abort;
proto.abort = function (conv) {
 abort.call(this, conv);
 this.stopHelpers(conv);
};

// End with the chat's agent not at work stops the helpers that still are, and its commands left in the background.
const stop = proto.stop;
proto.stop = function () {
 const conv = this.active;
 if (conv?.turn) return stop.call(this);
 this.stopJobs?.(conv);
 if (working(conv).length) this.stopHelpers(conv);
};

// The chat is at work while its agent or any of its helpers is.
Object.defineProperty(proto, 'working', { configurable: true, get() { return !!this.active?.turn || working(this.active).length > 0 || this.jobsRunning?.(this.active); } });
const isBusy = proto.isBusy;
proto.isBusy = function (id) {
 return isBusy.call(this, id) || working(this.conversations.get(id)).length > 0 || this.jobsRunning?.(this.conversations.get(id));
};

// When the chat's turn ends, its helpers go on. Stopped helpers whose story the agent read in it and did not send on
// are let go at the user's next message; and helpers that finished while it was ending bring the agent back.
const end = proto.end;
proto.end = function (conv, turn, error, finish) {
 const out = end.call(this, conv, turn, error, finish);
 for (const helper of listOf(conv)) if (helper.state === 'stopped' && helper.reported) helper.spent = true;
 changed(conv);
 this.keepHelpers(conv);
 Promise.resolve(out).then(() => this.wakeAgent(conv)).catch(() => {});
 return out;
};

// A new message of the user: what is done and read is gone from the island; the rest stays, and helpers go on with
// their work. The user's word also lifts End's hold on the helpers that are left.
const run = proto.run;
proto.run = function (conv, prompt, config, bubble) {
 conv.helpersHeld = false;
 if (conv.helpers) {
  for (const helper of listOf(conv)) if (helper.state !== 'working' && helper.reported && (helper.state !== 'stopped' || helper.spent)) conv.helpers.delete(helper.id);
  if (!conv.helpers.size) conv.helpers = null;
  changed(conv);
  this.keepHelpers(conv);
 }
 return run.call(this, conv, prompt, config, bubble);
};

// A chat's helpers come back from the disk with its messages.
const load = proto.load;
proto.load = function (conv) {
 return Promise.resolve(load.call(this, conv)).then(async out => {
  if (this.helpersOn && this.library.helpers && conv.record && !conv.helpers) {
   const items = await this.library.helpers(conv.id).catch(() => []);
   if (items.length && !conv.helpers) {
    conv.helpers = new Map(items.map(item => [item.id, restored(item)]));
    conv.helperSeq = Math.max(0, ...items.map(item => Number(String(item.id).slice(1)) || 0));
    changed(conv);
   }
  }
  return out;
 });
};

// A helper works in a tab of its own, always.
const seat = proto.seat;
proto.seat = function (conv) {
 return conv?.helperOf ? conv : seat.call(this, conv);
};

// How a helper and the agents around it are named to one another.
const peerName = proto.peerName;
proto.peerName = function (conv, peer) {
 const other = peer.conv;
 if (other?.helper) return conv === other.helperOf ? `your helper “${other.helper.title}”` : `the helper “${other.helper.title}” of the main agent of this chat`;
 if (conv?.helperOf && other === conv.helperOf) return 'the main agent of this chat, the one that gave you your task';
 return peerName.call(this, conv, peer);
};

// What a helper is doing, as other agents are told of it: its own part of the task, not the whole note it began with.
const taskOf = proto.taskOf;
proto.taskOf = function (conv) {
 return conv?.helper ? conv.helper.title : taskOf.call(this, conv);
};

// On Ultra the agent is told to hand work out; off it again, that it no longer has to. Told as a note, so the system
// prompt stays the same in every chat (see notes in chat.js). What its helpers came to since its last step comes in a
// note too, and what they spent while it was not at work is counted in this reply.
const notes = proto.notes;
proto.notes = function (conv, messages) {
 const out = notes.call(this, conv, messages);
 if (!this.helpersOn || conv?.helperOf || !this.agent(conv)) return out;
 const ultra = this.config(conv).effort === 'ultra';
 const lastOn = messages.findLastIndex(message => message.role === 'user' && message.content === NOTE.ultra);
 const lastOff = messages.findLastIndex(message => message.role === 'user' && message.content === NOTE.notUltra);
 if (ultra && lastOn <= lastOff) out.push({ role: 'user', content: NOTE.ultra });
 else if (!ultra && lastOn > lastOff) out.push({ role: 'user', content: NOTE.notUltra });
 const entry = conv.turn?.part?.entry;
 if (entry && conv.helperOwed?.length) for (const usage of conv.helperOwed.splice(0)) spend(entry, usage);
 const news = this.helperNews(conv);
 if (news) out.push({ role: 'user', content: news });
 return out;
};

Chat.HELPERS = HELPERS;
window.Helpers = { HELPERS, TONES, listOf, working, unread };
})();
