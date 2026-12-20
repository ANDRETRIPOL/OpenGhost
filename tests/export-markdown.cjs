'use strict';
// Chat Markdown export: IPC save handler, menu wiring, i18n keys, and runtime formatting of single- and multi-model chats.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), results = [];
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); results.push(name); };

const mainJs = read('desktop/main.js'), preloadJs = read('desktop/preload.js'), chatJs = read('chat.js'), listJs = read('chat-list.js'), scriptJs = read('script.js');

const saveStart = mainJs.indexOf("ipcMain.handle('markdown:save'");
const saveEnd = mainJs.indexOf("ipcMain.handle('path:terminal'", saveStart);
const saveHandler = saveStart >= 0 && saveEnd > saveStart ? mainJs.slice(saveStart, saveEnd) : '';
check('main.js markdown:save validates sender/text, sanitizes the name, writes UTF-8 and survives write failure',
 saveHandler.length > 0 &&
 /fromApp\(event\)/.test(saveHandler) &&
 /typeof text !== 'string'/.test(saveHandler) &&
 saveHandler.includes("replace(/[\\\\/:*?\"<>|\\u0000-\\u001f]+/g, ' ')") &&
 /\.slice\(0, 80\)/.test(saveHandler) &&
 /extensions: \['md'\]/.test(saveHandler) &&
 /try \{\s*await fs\.promises\.writeFile\(choice\.filePath, text, 'utf8'\);\s*return true;\s*\} catch \{\s*return false;\s*\}/.test(saveHandler));
check('preload.js exposes saveMarkdown bridge',
 /saveMarkdown: \(name, text\) => ipcRenderer\.invoke\('markdown:save', name, text\)/.test(preloadJs));
check('chat-list.js and script.js wire copy/export actions and disable them for locked or active chats',
 /const active = !!this\.chat\.isChatActive\?\.\(id\);/.test(listJs) &&
 /name: 'export', label: I18n\.t\('chat\.export'\), icon: Glyphs\.file, disabled: this\.library\.isLocked\(id\) \|\| active/.test(listJs) &&
 /name: 'copy-markdown', label: I18n\.t\('chat\.copyMarkdown'\), icon: Glyphs\.copy, disabled: this\.library\.isLocked\(id\) \|\| active/.test(listJs) &&
 /else if \(name === 'export'\) this\.onExport\?\.\(id\);/.test(listJs) &&
 /else if \(name === 'copy-markdown'\) this\.onCopyMarkdown\?\.\(id\);/.test(listJs) &&
 /onExport: MAIN_WINDOW && window\.openghost\?\.saveMarkdown \? id => chat\.exportChat\(id\) : null/.test(scriptJs) &&
 /onCopyMarkdown: MAIN_WINDOW \? id => chat\.copyChatMarkdown\(id\) : null/.test(scriptJs));
const markdownStart = chatJs.indexOf('async markdownOfChat(id) {');
const markdownEnd = chatJs.indexOf('// Fork a whole chat', markdownStart);
const markdownSrc = markdownStart >= 0 && markdownEnd > markdownStart ? chatJs.slice(markdownStart, markdownEnd) : '';
check('markdownOfChat refuses active turns; exportChat and copyChatMarkdown catch failed bridges',
 /if \(conv\.turn\) return null;/.test(markdownSrc) &&
 /try \{ return await window\.openghost\.saveMarkdown\(markdown\.title, markdown\.md\); \} catch \{ return false; \}/.test(markdownSrc) &&
 /try \{ await navigator\.clipboard\.writeText\(markdown\.md\); return true; \} catch \{ return false; \}/.test(markdownSrc));

for (const file of ['i18n.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-fr.js', 'i18n-it.js', 'i18n-pt.js', 'i18n-zh.js']) {
 const src = read(file);
 check(`${file} defines chat.export and chat.copyMarkdown`, src.includes("'chat.export':") && src.includes("'chat.copyMarkdown':"));
}

// Runtime verification of Chat.toMarkdown with the real textOf, mediaSummary and replyText helpers, not stubs.
const slice = (from, to) => {
 const a = chatJs.indexOf(from), b = chatJs.indexOf(to, a);
 assert.ok(a > 0 && b > a, `Could not locate ${from}`);
 return chatJs.slice(a, b);
};
const textOfSrc = slice('const textOf =', '\n');
const replyStart = chatJs.indexOf('function replyText(entry) {'), replyEnd = chatJs.indexOf('\n}', replyStart);
assert.ok(replyStart > 0 && replyEnd > replyStart, 'Could not locate replyText');
const replySrc = chatJs.slice(replyStart, replyEnd + 2);
const mediaSrc = slice('function mediaSummary(entry) {', '\n// Preserve key results');
const start = chatJs.indexOf('static toMarkdown(');
const end = chatJs.indexOf('async markdownOfChat(id)', start);
assert.ok(start > 0 && end > start, 'Could not locate Chat.toMarkdown');
const snippet = chatJs.slice(start, end).replace(/^static /, 'function ');
const ctx = {};
vm.runInNewContext(`${textOfSrc}\n${mediaSrc}\n${replySrc}\n${snippet}`, ctx);

const md = ctx.toMarkdown('API Review', [
 { role: 'user', text: 'Check this endpoint', attachments: [{ name: 'spec.yaml' }] },
 { role: 'user', text: 'Run daily', routine: { id: 'r1', at: 1 }, content: 'Routine run text' },
 { role: 'fork', from: 'old', title: 'Old' },
 { role: 'assistant', model: 'openai:gpt-5', content: 'Looks clean.' },
 { role: 'assistant', model: 'openai:gpt-5', content: '', steps: [{ role: 'assistant', content: 'From steps' }] },
 { role: 'assistant', model: 'openai:gpt-5', content: '', media: [{ kind: 'image', path: 'ogmedia://cat.png', prompt: 'Draw a cat' }] },
 { role: 'multi', picked: 's2', responses: [
  { slot: 's1', model: 'openai:gpt-5', content: 'Option A' },
  { slot: 's2', model: 'deepseek:deepseek-chat', content: 'Option B' },
 ] },
], id => ({ 'openai:gpt-5': 'GPT-5', 'deepseek:deepseek-chat': 'DeepSeek Chat' }[id] || id));

check('Runtime: toMarkdown formats title, user + attachments, assistant model/steps/media, and multi-model picked responses while skipping fork and routine cards',
 md.startsWith('# API Review\n\n## User\n\nCheck this endpoint\n\n_Attachments: spec.yaml_') &&
 md.includes('## Assistant (GPT-5)\n\nLooks clean.') &&
 md.includes('## Assistant (GPT-5)\n\nFrom steps') &&
 md.includes('## Assistant (GPT-5)\n\n[Generated image: ogmedia://cat.png — "Draw a cat"]') &&
 md.includes('## Assistant (DeepSeek Chat — picked)\n\nOption B') &&
 !md.includes('Old') && !md.includes('Run daily') && !md.includes('Routine run text'),
 md);

check('Runtime: toMarkdown returns empty string when there is nothing to export',
 ctx.toMarkdown('Only cards', [{ role: 'fork', title: 'Only fork' }, { role: 'user', text: 'Run', routine: { id: 'r1', at: 1 }, content: 'Routine' }]) === '');

for (const name of results) console.log(`ok  ${name}`);
console.log(`\n${results.length} checks passed`);
