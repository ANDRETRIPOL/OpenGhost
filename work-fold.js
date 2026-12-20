(() => {
'use strict';

// The work behind a reply. While the agent works on an answer, its words and the user's messages sent meanwhile stand
// in the chat as they come; when the answer stands, all that work is folded under one small button above it and opens
// again by a press (chat.js). This file holds what tells the answer from the work.

// Where the answer of a finished turn begins in its words: the last step that asked for nothing more (no tool calls)
// is the answer, and the text before it in the same reply was said while the agent worked. -1 when the reply does not
// end with such a step (stopped, failed, or the model asked for a tool last).
function answerStart(entry) {
 const steps = entry?.steps || [], last = steps[steps.length - 1];
 const text = typeof entry?.content === 'string' ? entry.content.trimEnd() : '';
 if (!last || last.role !== 'assistant' || last.tool_calls?.length) return -1;
 const answer = String(last.content || '').trim();
 if (!answer || !text.endsWith(answer)) return -1;
 return text.length - answer.length;
}

// The reply split into the work said on the way and the answer, for an entry whose turn was folded (entry.finalAt).
// The answer is looked for at the end of the text again: a widget's state kept in its fence can change the length of
// the text after the turn, while the saved place still points at the answer.
function split(entry) {
 if (typeof entry?.finalAt !== 'number') return null;
 const text = typeof entry.content === 'string' ? entry.content : '';
 if (!text.trim()) return null;
 const found = answerStart(entry), at = found >= 0 ? found : entry.finalAt;
 if (!Number.isInteger(at) || at < 0 || at >= text.length) return null;
 return { work: text.slice(0, at).trimEnd(), answer: text.slice(at).trim(), at };
}

window.WorkFold = { answerStart, split };
})();
