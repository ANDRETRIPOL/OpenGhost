'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, net } = require('electron');
const Media = require('./media');
const Pdf = require('./pdf');
const Office = require('./office');
const Browser = require('./browser');

const OUTPUT = { head: 12000, tail: 18000 };
const TIMEOUT = { shell: 120, max: 900, git: 120, fetch: 30, probe: 10, background: 3600 };
const EXIT_GRACE = 800;
const READ = { lines: 2000, chars: 200000, max: 20 * 1024 * 1024 };
const FETCH_BYTES = 5 * 1024 * 1024;
const LIST = { depth: 2, max: 6, entries: 400 };
const HEAVY = new Set(['node_modules', '.git', '__pycache__', '.venv', 'venv', '.next', '.nuxt', '.cache', '.idea', '.vs', '.gradle', 'target', 'dist', 'build', 'bin', 'obj', 'coverage']);
const IDENTITY = new Set(['commit', 'merge', 'rebase', 'cherry-pick', 'revert', 'tag', 'stash', 'am', 'pull']);

// The agent's shell follows the computer: PowerShell on Windows, zsh on a Mac, bash on Linux.
const SYSTEMS = {
 win32: { os: 'Windows', tool: 'run_powershell', ua: 'Windows NT 10.0; Win64; x64', readParts: 'Get-Content -TotalCount, Select-String' },
 darwin: { os: 'macOS', tool: 'run_zsh', ua: 'Macintosh; Intel Mac OS X 10_15_7', readParts: 'sed -n, grep', shell: { exe: '/bin/zsh', name: 'zsh', version: '' }, versionVar: '$ZSH_VERSION', lang: 'en_US.UTF-8' },
 linux: { os: 'Linux', tool: 'run_bash', ua: 'X11; Linux x86_64', readParts: 'sed -n, grep', shell: { exe: '/bin/bash', name: 'bash', version: '' }, versionVar: '$BASH_VERSION', lang: 'C.UTF-8' },
};
const SYSTEM = SYSTEMS[process.platform] || SYSTEMS.linux;
const WINDOWS = process.platform === 'win32';
// No console window flashes up on Windows; elsewhere a command leads its own process group, so kill() stops all of it.
const SPAWN = WINDOWS ? { windowsHide: true } : { detached: true };

// A chat started without a project folder works in a folder of its own in here. It sits in the home folder, not next to the app:
// an update replaces the app's own folder whole, and Documents and the desktop are often synced by OneDrive or iCloud.
const CHATS = path.join(os.homedir(), 'OpenGhost', 'Chats');
const inChats = dir => {
 const rest = path.relative(CHATS, dir);
 return !!rest && !rest.startsWith('..') && !path.isAbsolute(rest);
};

const UA = `Mozilla/5.0 (${SYSTEM.ua}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
const WINDOWS_POWERSHELL = { exe: 'powershell.exe', name: 'Windows PowerShell', version: '5.1' };

const PRELUDE = [
 "$ProgressPreference = 'SilentlyContinue'",
 '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
 '$OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
 "if ($PSStyle) { $PSStyle.OutputRendering = 'PlainText' }",
 '',
].join('\n');
const EPILOGUE = '\n$openghostOk = $?\nif (-not $openghostOk) { if ($LASTEXITCODE) { exit $LASTEXITCODE }; exit 1 }\nexit 0\n';

const ENV = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(ELECTRON_|npm_)/i.test(name)));
Object.assign(ENV, { NO_COLOR: '1', FORCE_COLOR: '0', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', PAGER: 'cat', PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' });

const jobs = new Map();
let shell = null;
let git = null;

const clampSeconds = (value, fallback) => Math.min(TIMEOUT.max, Math.max(1, Number(value) || fallback));
const ansi = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07/g;

function formatSize(bytes) {
 if (bytes < 1024) return `${bytes} B`;
 if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
 return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

class Output {
 constructor() {
  this.head = '';
  this.tail = '';
  this.total = 0;
 }

 add(chunk) {
  let text = chunk.replace(ansi, '');
  this.total += text.length;
  if (this.head.length < OUTPUT.head) {
   const room = OUTPUT.head - this.head.length;
   this.head += text.slice(0, room);
   text = text.slice(room);
  }
  if (text) this.tail = (this.tail + text).slice(-OUTPUT.tail);
 }

 text() {
  const omitted = this.total - this.head.length - this.tail.length;
  const raw = omitted > 0 ? `${this.head}\n\n[… ${omitted} characters omitted …]\n\n${this.tail}` : this.head + this.tail;
  return raw.replace(/\r\n/g, '\n').split('\n').map(line => line.includes('\r') ? line.split('\r').filter(Boolean).pop() || '' : line).join('\n').trimEnd();
 }
}

function kill(child) {
 if (!child.pid || child.exitCode !== null) return;
 if (WINDOWS) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
 else {
  try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
 }
}

// The commands under way that the user's message sent to the background: the agent no longer waits for them, so the time
// it gave them for its own waiting does not stop them any more. A command that hangs still ends: after an hour, or by End.
const live = new Map();
function background(id) {
 const job = live.get(String(id));
 if (job && !job.away) { job.away = true; job.extend?.(); }
}

function run(id, exe, args, { cwd, timeout }) {
 return new Promise(resolve => {
  let child;
  try {
   child = spawn(exe, args, { cwd, env: ENV, ...SPAWN, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
   resolve({ missing: error.code === 'ENOENT', error: error.message });
   return;
  }
  const output = new Output(), started = Date.now();
  let timedOut = false, cancelled = false, finished = false, grace = 0, timer = 0;
  const job = id && live.get(id);
  const limit = seconds => {
   clearTimeout(timer);
   timeout = seconds;
   timer = setTimeout(() => { timedOut = true; kill(child); }, Math.max(0, seconds * 1000 - (Date.now() - started)));
  };
  limit(job?.away ? TIMEOUT.background : timeout);
  if (job) job.extend = () => { if (!finished && !timedOut) limit(TIMEOUT.background); };
  const finish = result => {
   if (finished) return;
   finished = true;
   clearTimeout(timer);
   clearTimeout(grace);
   jobs.delete(id);
   resolve({ ...result, output: output.text(), timedOut, cancelled, timeout, seconds: (Date.now() - started) / 1000 });
  };
  if (id) jobs.set(id, () => { cancelled = true; kill(child); });
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', chunk => output.add(chunk));
  child.stderr.on('data', chunk => output.add(chunk));
  child.on('error', error => finish({ missing: error.code === 'ENOENT', error: error.message, code: null }));
  // A process started in the background can keep the pipes open long after the command itself is done.
  child.on('exit', code => { grace = setTimeout(() => finish({ code }), EXIT_GRACE); });
  child.on('close', code => finish({ code }));
 });
}

function detectShell() {
 shell ||= WINDOWS ? detectPowerShell() : detectUnixShell();
 return shell;
}

// The Microsoft Store pwsh.exe is an execution alias that takes seconds to start and blocks the main process meanwhile, so only a regular install is used.
function detectPowerShell() {
 const exe = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PowerShell', '7', 'pwsh.exe');
 return (fs.existsSync(exe)
  ? run('', exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.ToString()'], { cwd: os.homedir(), timeout: TIMEOUT.probe })
  : Promise.resolve({ code: 1 }))
  .then(result => result.code === 0 && /^\d/.test(result.output) ? { exe, name: 'PowerShell', version: result.output.trim() } : WINDOWS_POWERSHELL);
}

function detectUnixShell() {
 return run('', SYSTEM.shell.exe, ['-c', `printf %s "${SYSTEM.versionVar}"`], { cwd: os.homedir(), timeout: TIMEOUT.probe })
  .then(result => result.code === 0 && result.output ? { ...SYSTEM.shell, version: result.output.trim() } : SYSTEM.shell);
}

function detectGit() {
 git ||= run('', 'git', ['--version'], { cwd: os.homedir(), timeout: TIMEOUT.probe })
  .then(result => result.code === 0 ? result.output.replace(/^git version\s*/, '').trim() : null);
 return git;
}

// Records also occur in saved tool calls, so protect the whole app store, not just store/record.
const privateRoot = () => path.join(app.getPath('userData'), 'store');
const pathKey = file => {
 const full = path.normalize(file).replace(/^\\\\[?.]\\UNC\\/i, '\\\\').replace(/^\\\\[?.]\\/, '');
 return process.platform === 'linux' ? full : full.toLowerCase();
};
const within = (file, root) => file === root || file.startsWith(root + path.sep);
// Resolve existing parents too, so a new file through a junction/symlink is checked against its real destination.
function physical(file) {
 let parent = path.resolve(file);
 const tail = [];
 for (;;) {
  try { return path.join(fs.realpathSync(parent), ...tail); }
  catch (error) {
   if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
   const next = path.dirname(parent);
   if (next === parent) return path.resolve(file);
   tail.unshift(path.basename(parent));
   parent = next;
  }
 }
}
const inPrivateStore = file => {
 const root = privateRoot(), full = path.resolve(file);
 return within(pathKey(full), pathKey(root)) || within(pathKey(physical(full)), pathKey(physical(root)));
};

function resolvePath(cwd, file) {
 if (typeof file !== 'string' || !file.trim()) throw Object.assign(new Error('path is empty'), { plain: true });
 const clean = file.trim().replace(/^~(?=$|[\\/])/, os.homedir());
 const full = path.resolve(cwd, clean);
 if (inPrivateStore(full)) throw Object.assign(new Error('Application data is private and cannot be opened from a folder.'), { plain: true });
 if (!ownChat(cwd, full)) throw Object.assign(new Error('That folder belongs to another chat. A chat without a project folder works only in its own folder.'), { plain: true });
 return full;
}

// A chat without a project folder keeps to its own folder among the chats: another such chat's folder is not its own.
function ownChat(cwd, full) {
 if (!inChats(cwd) || !inChats(full)) return true;
 const own = path.join(CHATS, path.relative(CHATS, cwd).split(path.sep)[0]), rest = path.relative(own, full);
 return !rest.startsWith('..') && !path.isAbsolute(rest);
}

function explain(error, file = '') {
 if (error.plain) return error.message;
 const where = file ? `: ${file}` : '';
 if (error.code === 'ENOENT') return `No such file or folder${where}`;
 if (error.code === 'EACCES' || error.code === 'EPERM') return `Access denied${where}`;
 if (error.code === 'EBUSY') return `The file is locked by another program${where}`;
 if (error.code === 'EISDIR') return `This is a folder, not a file${where}`;
 if (error.code === 'ENOTDIR') return `This is a file, not a folder${where}`;
 return error.message;
}

const isBinary = buffer => buffer.subarray(0, 8000).includes(0);

function decode(buffer, charset = 'utf-8') {
 let text;
 try { text = new TextDecoder(charset).decode(buffer); } catch { text = buffer.toString('utf8'); }
 if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
 const broken = text.match(/\uFFFD/g)?.length || 0;
 if (charset === 'utf-8' && broken > 8 && broken > text.length / 500) {
  try { return new TextDecoder('windows-1251').decode(buffer); } catch {}
 }
 return text;
}

async function runShell(id, { command, timeout }, cwd) {
 if (typeof command !== 'string' || !command.trim()) return { error: 'command is empty' };
 if (inPrivateStore(cwd) || command.replaceAll('/', '\\').toLowerCase().includes(privateRoot().replaceAll('/', '\\').toLowerCase())) return { error: 'Application data is private and cannot be opened from a folder.' };
 const { exe } = await detectShell();
 const dir = path.join(os.tmpdir(), 'openghost');
 await fs.promises.mkdir(dir, { recursive: true });
 const file = path.join(dir, `command-${process.pid}-${String(id).replace(/[^\w-]/g, '')}.${WINDOWS ? 'ps1' : 'sh'}`);
 if (WINDOWS) await fs.promises.writeFile(file, `\ufeff${PRELUDE}${command}${EPILOGUE}`, 'utf8');
 else await fs.promises.writeFile(file, `#!${SYSTEM.shell.exe}\nexport LANG=${SYSTEM.lang}\n${command}\n`, { mode: 0o700 });
 const seconds = clampSeconds(timeout, TIMEOUT.shell);
 const args = WINDOWS ? ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file] : [file];
 const result = await run(id, exe, args, { cwd, timeout: seconds });
 fs.promises.rm(file, { force: true }).catch(() => {});
 if (result.error && result.code === null) return { error: result.error };
 return { code: result.code, output: result.output, timedOut: result.timedOut, cancelled: result.cancelled, seconds: result.seconds, timeout: result.timeout };
}

async function cancellable(id, work) {
 const controller = new AbortController();
 if (id) jobs.set(id, () => controller.abort());
 try {
  return await work(controller.signal);
 } finally {
  jobs.delete(id);
 }
}

// The text a file holds. A PDF's comes from the viewer built into the app, with how many pages it has; any other file is
// read as it is.
async function fileText(id, full, file, stat) {
 if (Pdf.isPdf(full)) {
  const found = await cancellable(id, signal => Pdf.study(full, signal));
  const pages = found.pages ? ` (${found.pages} ${found.pages === 1 ? 'page' : 'pages'})` : '';
  return found.text ? { text: found.text, pdf: found.pages } : { error: `${file}${pages} has no text in it: its pages are pictures, such as scans. Look at them with pdf_pages.` };
 }
 if (Office.isOffice(full)) {
  if (stat.size > READ.max) return { error: `${file} is ${formatSize(stat.size)}, too big to read at once.` };
  const found = await Office.readOffice(full);
  if (found?.error) return found;
  return found ? { text: found.text, office: found.office, sheets: found.sheets, slides: found.slides } : { error: `${file} could not be read as an Office document.` };
 }
 if (stat.size > READ.max) return { error: `${file} is ${formatSize(stat.size)}, too big to read at once. Read parts of it with ${SYSTEM.tool} (${SYSTEM.readParts}).` };
 const buffer = await fs.promises.readFile(full);
 return isBinary(buffer) ? { binary: true, size: formatSize(stat.size), path: full } : { text: decode(buffer) };
}

async function readFile(id, { path: file, offset, limit }, cwd) {
 const full = resolvePath(cwd, file);
 const stat = await fs.promises.stat(full).catch(error => { throw Object.assign(error, { file }); });
 if (stat.isDirectory()) return { error: `${file} is a folder, use list_files` };
 if (Media.isImage(full)) {
  const picture = await cancellable(id, signal => Media.image(full, signal));
  return { path: full, image: picture.url, width: picture.width, height: picture.height, size: formatSize(stat.size) };
 }
 const found = await fileText(id, full, file, stat);
 if (found.text === undefined) return found;
 const lines = found.text.split(/\r?\n/);
 const start = Math.max(1, Math.floor(Number(offset) || 1));
 const count = Math.min(READ.lines, Math.max(1, Math.floor(Number(limit) || READ.lines)));
 const slice = lines.slice(start - 1, start - 1 + count);
 let text = slice.join('\n'), cut = false;
 if (text.length > READ.chars) { text = text.slice(0, READ.chars); cut = true; }
 return { path: full, text, start, end: start - 1 + slice.length, total: lines.length, cut, pdf: found.pdf, office: found.office, sheets: found.sheets, slides: found.slides };
}

async function writeOffice(id, args, cwd) {
 const file = args?.path;
 if (typeof file !== 'string' || !file.trim()) return { error: 'path is required' };
 const full = resolvePath(cwd, file);
 return Office.writeOffice(full, args || {}, { lang: args?.lang });
}

async function writeFile(id, { path: file, content }, cwd) {
 if (typeof content !== 'string') return { error: 'content must be a string' };
 const full = resolvePath(cwd, file);
 let existed = false, crlf = false, bom = false;
 try {
  const old = await fs.promises.readFile(full);
  existed = true;
  bom = old[0] === 0xef && old[1] === 0xbb && old[2] === 0xbf;
  crlf = old.includes('\r\n');
 } catch (error) {
  if (error.code !== 'ENOENT') throw Object.assign(error, { file });
 }
 const text = crlf ? content.replace(/\r?\n/g, '\r\n') : content;
 await fs.promises.mkdir(path.dirname(full), { recursive: true });
 await fs.promises.writeFile(full, bom ? `\ufeff${text}` : text, 'utf8');
 return { path: full, created: !existed, lines: content.split('\n').length };
}

async function editFile(id, { path: file, old_string: before, new_string: after, replace_all: all }, cwd) {
 if (typeof before !== 'string' || !before) return { error: 'old_string is empty. To create a file or replace all of it use write_file.' };
 if (typeof after !== 'string') return { error: 'new_string must be a string' };
 if (before === after) return { error: 'old_string and new_string are the same' };
 const full = resolvePath(cwd, file);
 const buffer = await fs.promises.readFile(full).catch(error => { throw Object.assign(error, { file }); });
 if (isBinary(buffer)) return { error: `${file} is a binary file` };
 const bom = buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf;
 const text = decode(buffer), crlf = text.includes('\r\n');
 let find = before, put = after;
 if (crlf) {
  find = find.replace(/\r?\n/g, '\r\n');
  put = put.replace(/\r?\n/g, '\r\n');
 }
 const count = text.split(find).length - 1;
 if (!count) return { error: `old_string was not found in ${file}. Read the file again and copy the exact text, including spaces and indentation.` };
 if (count > 1 && !all) return { error: `old_string appears ${count} times in ${file}. Include more surrounding lines so it is unique, or set replace_all to true.` };
 const next = all ? text.split(find).join(put) : text.replace(find, () => put);
 await fs.promises.writeFile(full, bom ? `\ufeff${next}` : next, 'utf8');
 return { path: full, replaced: all ? count : 1 };
}

async function listFiles(id, { path: dir = '.', depth }, cwd) {
 const root = resolvePath(cwd, dir || '.');
 const limit = Math.min(LIST.max, Math.max(1, Math.floor(Number(depth) || LIST.depth)));
 const lines = [];
 let count = 0, more = false;
 async function walk(folder, level, indent) {
  const entries = await fs.promises.readdir(folder, { withFileTypes: true });
  entries.sort((a, b) => (b.isDirectory() - a.isDirectory()) || a.name.localeCompare(b.name));
  for (const entry of entries) {
   if (count >= LIST.entries) { more = true; return; }
   count++;
   const full = path.join(folder, entry.name);
   if (entry.isDirectory()) {
    const heavy = HEAVY.has(entry.name.toLowerCase());
    lines.push(`${indent}${entry.name}/${heavy && level < limit ? '  (not expanded)' : ''}`);
    if (!heavy && level < limit) await walk(full, level + 1, `${indent}  `).catch(() => lines.push(`${indent}  (can't be read)`));
   } else {
    const size = await fs.promises.stat(full).then(stat => formatSize(stat.size), () => '');
    lines.push(`${indent}${entry.name}${size ? `  ${size}` : ''}`);
   }
  }
 }
 await walk(root, 1, '').catch(error => { throw Object.assign(error, { file: dir }); });
 return { path: root, text: lines.join('\n'), more, count };
}

async function hasIdentity(cwd) {
 const result = await run('', 'git', ['config', 'user.email'], { cwd, timeout: TIMEOUT.probe });
 return result.code === 0 && !!result.output.trim();
}

async function runGit(id, { args }, cwd) {
 if (typeof args === 'string') args = args.match(/"[^"]*"|'[^']*'|\S+/g)?.map(part => part.replace(/^(["'])(.*)\1$/, '$2')) || [];
 if (!Array.isArray(args) || !args.length || args.some(part => typeof part !== 'string')) return { error: 'args must be a list of strings, for example ["status"]' };
 if (args[0] === 'git') args = args.slice(1);
 if (!(await detectGit())) return { missing: true };
 const flags = ['-c', 'core.quotepath=off', '-c', 'color.ui=never', '-c', 'core.pager=cat'];
 if (IDENTITY.has(args[0]) && !(await hasIdentity(cwd))) flags.push('-c', 'user.name=OpenGhost', '-c', 'user.email=openghost@localhost');
 const result = await run(id, 'git', [...flags, ...args], { cwd, timeout: TIMEOUT.git });
 if (result.missing) return { missing: true };
 if (result.error && result.code === null) return { error: result.error };
 return { code: result.code, output: result.output, timedOut: result.timedOut, cancelled: result.cancelled };
}

async function readBody(response, limit) {
 const reader = response.body?.getReader();
 if (!reader) return { bytes: Buffer.alloc(0), cut: false };
 const chunks = [];
 let size = 0, cut = false;
 for (;;) {
  const { value, done } = await reader.read();
  if (done) break;
  chunks.push(value);
  size += value.length;
  if (size >= limit) { cut = true; reader.cancel().catch(() => {}); break; }
 }
 return { bytes: Buffer.concat(chunks.map(chunk => Buffer.from(chunk))).subarray(0, limit), cut };
}

// A page fetched through net.request rather than net.fetch. net.fetch makes a web Response of what came, and a Response
// takes only a status between 200 and 599: a site that answers with another (LinkedIn answers 999 to what it takes for
// a robot) made it throw inside Electron, the error came up in a window of its own, and the fetch never ended.
// net.request takes any status; what it gives is shaped as much of a Response as the readers here use.
function pageRequest(href, { headers = {}, signal } = {}) {
 return new Promise((resolve, reject) => {
  const request = net.request({ url: href, redirect: 'follow' });
  for (const [name, value] of Object.entries(headers)) request.setHeader(name, value);
  let where = href, done = false;
  const fail = error => { if (!done) { done = true; reject(error); } };
  signal?.addEventListener('abort', () => { request.abort(); fail(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true });
  request.on('redirect', (status, method, to) => { where = to; });
  request.on('error', fail);
  request.on('response', response => {
   if (done) return;
   done = true;
   try {
    const head = new Headers();
    for (const [name, value] of Object.entries(response.headers || {})) {
     for (const one of [].concat(value)) {
      const str = String(one);
      try {
       head.append(name, str);
      } catch {
       // Non-ByteString header value (e.g. U+2026 ellipsis in Set-Cookie/Link): keep Latin-1 safe copy or skip without crashing main process.
       try { head.append(name, str.replace(/[^\x00-\xff]/g, '?')); } catch {}
      }
     }
    }
    const body = new ReadableStream({
     start(stream) {
      response.on('data', chunk => stream.enqueue(new Uint8Array(chunk)));
      response.on('end', () => stream.close());
      response.on('error', error => stream.error(error));
     },
     cancel() { request.abort(); },
    });
    resolve({ status: response.statusCode, ok: response.statusCode >= 200 && response.statusCode < 300, url: where, headers: head, body });
   } catch (error) {
    try { request.abort(); } catch {}
    reject(error);
   }
  });
  request.end();
 });
}

async function fetchUrl(id, { url }) {
 let address;
 try { address = new URL(String(url || '').trim()); } catch { return { error: `Not a valid address: ${url}` }; }
 if (address.protocol !== 'http:' && address.protocol !== 'https:') return { error: 'Only http and https addresses can be opened' };
 const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), TIMEOUT.fetch * 1000);
 if (id) jobs.set(id, () => controller.abort());
 try {
  const response = await pageRequest(address.href, {
   headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9,ru;q=0.8' },
   signal: controller.signal,
  });
  const type = response.headers.get('content-type') || '';
  const { bytes, cut } = await readBody(response, FETCH_BYTES);
  const textual = !type || /^(text\/|application\/([\w.+-]*\+)?(json|xml|javascript|x-javascript|ecmascript))/i.test(type);
  const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1]?.toLowerCase() || 'utf-8';
  return { status: response.status, url: response.url || address.href, type, size: formatSize(bytes.length), cut, text: textual ? decode(bytes, charset) : null };
 } catch (error) {
  return { error: controller.signal.aborted ? 'The page did not respond in time or loading was stopped' : `Could not open the page: ${error.message}` };
 } finally {
  clearTimeout(timer);
  jobs.delete(id);
 }
}

function videoFrames(id, { path: file, count, start, end, times, save_to: saveTo }, cwd) {
 const full = resolvePath(cwd, file);
 const folder = typeof saveTo === 'string' && saveTo.trim() ? resolvePath(cwd, saveTo) : '';
 return cancellable(id, signal => Media.frames(full, { count, start, end, times, saveTo: folder }, signal));
}

// Pages of a PDF as pictures: what its text can't carry is there to be seen.
async function pdfPages(id, { path: file, pages }, cwd) {
 const full = resolvePath(cwd, file);
 const stat = await fs.promises.stat(full).catch(error => { throw Object.assign(error, { file }); });
 if (stat.isDirectory()) return { error: `${file} is a folder` };
 if (!Pdf.isPdf(full)) return { error: `${file} is not a PDF. Images are looked at with read_file, videos with video_frames.` };
 const found = await cancellable(id, signal => Pdf.look(full, pages, signal));
 return { path: full, ...found };
}

// What a folder holds, to tell which files a command changed while another agent works in the same folder: each file's
// size and time of change, without the folders no one edits by hand. Bounded, so a huge folder costs a moment.
const SNAPSHOT = { files: 20000, ms: 1500 };
const marks = new Map();
let marked = 0;

async function snapshot(cwd) {
 const files = new Map(), until = Date.now() + SNAPSHOT.ms, stack = [''];
 let complete = true;
 while (stack.length) {
  if (files.size >= SNAPSHOT.files || Date.now() > until) { complete = false; break; }
  const rel = stack.pop();
  const entries = await fs.promises.readdir(path.join(cwd, rel), { withFileTypes: true }).catch(() => []);
  const found = [];
  for (const entry of entries) {
   const child = rel ? path.join(rel, entry.name) : entry.name;
   if (entry.isDirectory()) { if (!HEAVY.has(entry.name)) stack.push(child); }
   else if (entry.isFile()) found.push(child);
  }
  const stats = await Promise.all(found.map(child => fs.promises.stat(path.join(cwd, child)).catch(() => null)));
  found.forEach((child, k) => { if (stats[k]) files.set(child, `${stats[k].mtimeMs}:${stats[k].size}`); });
 }
 return { files, complete };
}

// Before a command: what the folder holds now. After it: the files that changed, appeared or went, as paths inside the
// folder. A side that could not read the whole folder in time names only files both sides saw.
async function mark(cwd) {
 if (typeof cwd !== 'string' || !path.isAbsolute(cwd) || inPrivateStore(cwd)) return '';
 const token = String(++marked);
 marks.set(token, { cwd, ...(await snapshot(cwd)) });
 return token;
}

async function changed(token) {
 const { touched, removed } = await changes(token);
 return [...touched, ...removed].slice(0, 200);
}

// The same, told apart: files that changed or appeared (`touched`, the new ones also in `added`), and files that went.
async function changes(token) {
 const before = marks.get(String(token));
 marks.delete(String(token));
 const out = { touched: [], added: [], removed: [] };
 if (!before) return out;
 const after = await snapshot(before.cwd);
 for (const [file, sig] of after.files) {
  const was = before.files.get(file);
  if (was ? was !== sig : before.complete) out.touched.push(file);
  if (!was && before.complete) out.added.push(file);
 }
 if (after.complete) for (const file of before.files.keys()) if (!after.files.has(file)) out.removed.push(file);
 return { touched: out.touched.slice(0, 200), added: out.added.slice(0, 200), removed: out.removed.slice(0, 200) };
}

// The TCP ports something on this computer listens on, read from the system's own list, for a few seconds at a time.
let listening = { at: 0, ports: Promise.resolve([]) };
function ports() {
 if (Date.now() - listening.at < 2000) return listening.ports;
 listening = { at: Date.now(), ports: readPorts().catch(() => []) };
 return listening.ports;
}

async function readPorts() {
 const found = new Set();
 if (WINDOWS) {
  // netstat can omit fresh listeners or leave misleading rows on some Windows builds. Prefer the TCP provider.
  const tcp = await run('', 'powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-NetTCPConnection -ErrorAction Stop | Where-Object { $_.RemotePort -eq 0 } | ForEach-Object { $_.LocalPort }'], { cwd: os.homedir(), timeout: TIMEOUT.probe });
  if (tcp.code === 0) {
   for (const line of tcp.output.split(/\r?\n/)) {
    const port = /^\s*\d{1,5}\s*$/.test(line) ? Number(line) : 0;
    if (port > 0 && port <= 65535) found.add(port);
   }
  } else {
   // Older systems without the cmdlet keep the original, language-independent netstat fallback.
   const { output = '' } = await run('', 'netstat', ['-ano'], { cwd: os.homedir(), timeout: TIMEOUT.probe });
   for (const line of output.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts[0] !== 'TCP' || !/:0$/.test(parts[2] || '')) continue;
    const port = Number(parts[1].slice(parts[1].lastIndexOf(':') + 1));
    if (port) found.add(port);
   }
  }
 } else {
  let { output = '', code } = process.platform === 'linux' ? await run('', 'ss', ['-ltnH'], { cwd: os.homedir(), timeout: TIMEOUT.probe }) : { code: 1 };
  if (code === 0) {
   for (const line of output.split('\n')) {
    const local = line.trim().split(/\s+/)[3] || '', port = Number(local.slice(local.lastIndexOf(':') + 1));
    if (port) found.add(port);
   }
  } else {
   ({ output = '' } = await run('', 'lsof', ['-nP', '-iTCP', '-sTCP:LISTEN'], { cwd: os.homedir(), timeout: TIMEOUT.probe }));
   for (const match of output.matchAll(/:(\d+) \(LISTEN\)/g)) found.add(Number(match[1]));
  }
 }
 return [...found].sort((a, b) => a - b);
}

const TOOLS = {
 [SYSTEM.tool]: runShell,
 read_file: readFile,
 pdf_pages: pdfPages,
 video_frames: videoFrames,
 write_file: writeFile,
 write_office: writeOffice,
 edit_file: editFile,
 list_files: listFiles,
 git: runGit,
 fetch_url: fetchUrl,
};

// Browser exports/uploads are ordinary user files, never a route into keys, cookies, sealed pictures or chat data.
function browserFile(cwd, given) {
 const full = resolvePath(cwd, given), profile = app.getPath('userData');
 if (!ownChat(physical(cwd), physical(full))) throw Object.assign(new Error('That file belongs to another chat folder.'), { plain: true });
 if (within(pathKey(full), pathKey(path.resolve(profile))) || within(pathKey(physical(full)), pathKey(physical(profile)))) {
  throw Object.assign(new Error('The application profile is private and cannot be exported or uploaded through browser tools.'), { plain: true });
 }
 return full;
}

async function workingFolder(cwd) {
 if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) throw Object.assign(new Error('This chat has no project folder'), { plain: true });
 resolvePath(cwd, '.');
 let stat = await fs.promises.stat(cwd).catch(() => null);
 // A chat's own folder is made the first time the agent needs it, so chats that only talk leave nothing on disk.
 if (!stat && inChats(cwd)) stat = await fs.promises.mkdir(cwd, { recursive: true }).then(() => fs.promises.stat(cwd)).catch(() => null);
 if (!stat?.isDirectory()) throw Object.assign(new Error(`The project folder ${cwd} doesn't exist anymore`), { plain: true });
}

async function runTool(id, name, args, cwd, sender) {
 const browser = name.startsWith('browser_'), tool = TOOLS[name], params = args && typeof args === 'object' ? args : {};
 if (!browser && !tool) return { error: `Unknown tool ${name}` };
 // Known from here on: a command can be sent to the background before it has started.
 if (name === SYSTEM.tool) live.set(String(id || ''), {});
 const files = name === 'browser_upload' || (name === 'browser_screenshot' && params.save_to !== undefined);
 try {
  if (!browser || files) await workingFolder(cwd);
  if (browser) return await cancellable(String(id || ''), signal => Browser.run(name, params, sender, signal, files ? { file: given => browserFile(cwd, given) } : null));
  return await tool(String(id || ''), params, cwd);
 } catch (error) {
  return { error: explain(error, error.file) };
 } finally {
  live.delete(String(id || ''));
 }
}

function cancel(id) {
 const stop = jobs.get(String(id));
 if (stop) stop();
}

function cancelAll() {
 for (const stop of jobs.values()) stop();
}

async function environment() {
 const [found, gitVersion] = await Promise.all([detectShell(), detectGit()]);
 return {
  os: `${SYSTEM.os} ${os.release()}`,
  shell: `${found.name} ${found.version}`,
  git: gitVersion,
  home: os.homedir(),
  user: os.userInfo().username,
  // Where the user's own folders really are: Windows may keep them in OneDrive, under names in its language.
  places: Object.fromEntries(['desktop', 'documents', 'downloads'].map(key => { try { return [key, app.getPath(key)]; } catch { return [key, '']; } }).filter(([, where]) => where)),
 };
}

// A project's own instructions for agents: the file AGENTS.md in its folder, the name other coding agents read too.
// Whatever case the name is written in; a file too long is given up to a limit, and the agent reads the rest itself.
const GUIDE = { names: ['agents.md', 'agent.md'], bytes: 32 * 1024 };
async function guide(dir) {
 if (typeof dir !== 'string' || !path.isAbsolute(dir)) return null;
 try {
  const names = await fs.promises.readdir(dir);
  const name = GUIDE.names.map(wanted => names.find(found => found.toLowerCase() === wanted)).find(Boolean);
  if (!name) return null;
  const file = await fs.promises.open(resolvePath(dir, name), 'r');
  try {
   const { size } = await file.stat(), buffer = Buffer.alloc(Math.min(size, GUIDE.bytes));
   const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
   const text = buffer.toString('utf8', 0, bytesRead).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
   const cut = size > GUIDE.bytes;
   // A character split by the limit goes with what was cut.
   return { name, cut, text: (cut ? text.replace(/\uFFFD+$/, '') : text).trim() };
  } finally {
   await file.close();
  }
 } catch {
  return null;
 }
}

// A deleted chat takes its own folder along only while nothing is in it: what the agent made there stays the user's.
async function release(dir) {
 if (typeof dir !== 'string' || !path.isAbsolute(dir) || !inChats(dir)) return false;
 return fs.promises.rmdir(dir).then(() => true, () => false);
}

module.exports = { runTool, cancel, background, cancelAll, environment, guide, release, mark, changed, changes, ports, CHATS, pageRequest };
