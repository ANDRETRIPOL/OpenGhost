(() => {
'use strict';

const TONES = {
 blue: '100, 160, 255',
 steel: '138, 170, 222',
 indigo: '134, 142, 255',
 violet: '168, 140, 255',
 purple: '196, 138, 250',
 pink: '255, 132, 184',
 red: '255, 112, 104',
 orange: '255, 158, 92',
 amber: '255, 196, 92',
 yellow: '236, 212, 98',
 green: '112, 204, 132',
 mint: '92, 212, 184',
 teal: '84, 196, 222',
 cyan: '104, 202, 255',
 brown: '204, 162, 122',
 gray: '168, 170, 180',
};

// The sign of a file: a matt tile in the colour of its kind, and on it a picture of what the file is. `ground` and `ink` are
// the same on the dark theme and on the light one, so a file is known by its colour in both.
const SIGNS = {
 page: { ground: '#C4633F', ink: '#FFE9DD', art: '<rect x="7.2" y="8.6" width="17.6" height="14.8" rx="3" stroke="currentColor" stroke-width="1.9" fill="none"/><path d="M7.4 13.1h17.2" stroke="currentColor" stroke-width="1.9"/><circle cx="10.4" cy="10.9" r=".95" fill="currentColor"/><circle cx="13.3" cy="10.9" r=".95" fill="currentColor"/><path d="M11 17.2h5.4M11 20h3.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><rect x="18.6" y="16.2" width="3.4" height="4.6" rx="1" fill="currentColor"/>' },
 doc: { ground: '#3F6B9E', ink: '#E2EEFB', art: '<path d="M9 9.8h8.4" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><path d="M9 14.7h14M9 18.6h14M9 22.5h8.6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" opacity=".82"/>' },
 sheet: { ground: '#3E7D5C', ink: '#DDF3E6', art: '<rect x="7.4" y="8.4" width="17.2" height="15.2" rx="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="1.9"/><path d="M7.4 13.3h17.2M7.4 18.4h17.2M13.4 13.3v10.3" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M8.3 9.3h15.4v3.2H8.3z" fill="currentColor"/>' },
 slides: { ground: '#B98432', ink: '#FFF0D6', art: '<rect x="6.8" y="7.6" width="18.4" height="12.8" rx="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="1.9"/><path d="M11.4 16.6v-2.2M16 16.6v-5M20.6 16.6v-3.4" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><path d="M16 20.4v2.4M12.6 24.4l3.4-1.6 3.4 1.6" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="1.9"/>' },
 pdf: { ground: '#A8433F', ink: '#FFE3E0', art: '<path fill="currentColor" d="M6.1 12.1h3.5c1.9 0 3.1 1.1 3.1 2.8s-1.2 2.8-3.1 2.8H8.2v2.3H6.1zm2.1 1.7v2.2h1.2c.8 0 1.2-.4 1.2-1.1s-.4-1.1-1.2-1.1zM13.5 12.1h3.1c2.4 0 3.9 1.5 3.9 3.95S19 20 16.6 20h-3.1zm2.1 1.8v4.3h.9c1.3 0 1.9-.8 1.9-2.15s-.6-2.15-1.9-2.15zM21.5 12.1h5.1v1.8h-3v1.5h2.7v1.75h-2.7V20h-2.1z"/>' },
 image: { ground: '#3B7E86', ink: '#DBF3F4', art: '<rect x="7" y="8" width="18" height="16" rx="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="1.9"/><circle cx="12.3" cy="13.1" r="1.9" fill="currentColor"/><path d="M8.2 21.9l5-4.7 2.9 2.6 3.6-4.3 4.2 4.6v1.2a1.9 1.9 0 0 1-1.9 1.9H10.1a1.9 1.9 0 0 1-1.9-1.3z" fill="currentColor"/>' },
 audio: { ground: '#8C5380', ink: '#FBE4F5', art: '<path d="M8 14.2v3.6M12 11v10M16 7.8v16.4M20 11.8v8.4M24 14.2v3.6" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>' },
 video: { ground: '#6A58A3', ink: '#EBE5FD', art: '<path d="M12.2 9.9v12.2c0 .9 1 1.5 1.8 1l9.6-6.1c.7-.5.7-1.5 0-2L14 8.9c-.8-.5-1.8.1-1.8 1z" fill="currentColor"/>' },
 code: { ground: '#4A5260', ink: '#E6EAF1', art: '<path d="M12 11.2 7.2 16l4.8 4.8M20 11.2l4.8 4.8-4.8 4.8M17.7 9l-3.4 14" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="2.2"/>' },
 data: { ground: '#6B6250', ink: '#F2ECDD', art: '<path d="M13.4 8.4h-.9c-1.7 0-2.5.9-2.5 2.5v2.5c0 1.5-.7 2.3-2.2 2.6 1.5.3 2.2 1.1 2.2 2.6v2.5c0 1.6.8 2.5 2.5 2.5h.9M18.6 8.4h.9c1.7 0 2.5.9 2.5 2.5v2.5c0 1.5.7 2.3 2.2 2.6-1.5.3-2.2 1.1-2.2 2.6v2.5c0 1.6-.8 2.5-2.5 2.5h-.9" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="2.1"/><circle cx="16" cy="16" r="1.4" fill="currentColor"/>' },
 terminal: { ground: '#33383F', ink: '#DCE6DC', art: '<path d="M8.6 10.6 14 16l-5.4 5.4M16.4 21.6h7" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="2.4"/>' },
 text: { ground: '#6A6F78', ink: '#F0F1F3', art: '<path d="M8.4 11h15.2M8.4 16h15.2M8.4 21h9.4" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>' },
 archive: { ground: '#7A6248', ink: '#F5E8D8', art: '<path d="M16 7v2.2M16 11.4v2.2M16 15.8v1.2" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><rect x="12.7" y="18" width="6.6" height="7" rx="2" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="2"/><circle cx="16" cy="21.5" r=".9" fill="currentColor"/>' },
 font: { ground: '#565A66', ink: '#ECEDF2', art: '<path d="M7.6 22.4 13 9.6l5.4 12.8M9.5 18.2h7" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="2.1"/><path d="M24.6 16.6v5.8M24.6 19.5a2.7 2.9 0 1 1-5.4 0 2.7 2.9 0 0 1 5.4 0z" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="1.9"/>' },
 book: { ground: '#7B5A8C', ink: '#F2E6F8', art: '<path d="M16 10.6c-2.3-1.7-5-2.1-8.4-1.7v12.8c3.4-.4 6.1 0 8.4 1.7 2.3-1.7 5-2.1 8.4-1.7V8.9c-3.4-.4-6.1 0-8.4 1.7zM16 10.6v12.8" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="2"/>' },
 design: { ground: '#A35A6E', ink: '#FCE5EA', art: '<path d="M8.6 23.4l1.3-4.9L19.6 8.8a1.9 1.9 0 0 1 2.7 0l.9.9a1.9 1.9 0 0 1 0 2.7l-9.7 9.7zM17.2 11.2l3.6 3.6" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="2.1"/>' },
 app: { ground: '#4C5B6B', ink: '#E3ECF4', art: '<path d="M16 7.4l7.4 4.2v8.8L16 24.6l-7.4-4.2v-8.8zM8.9 11.8 16 15.9l7.1-4.1M16 15.9v8.5" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" stroke-width="2"/>' },
};

// A language is known by its letters.
const LETTERS = {
 js: ['#C9A63A', '#2A2410', 'JS'], jsx: ['#C9A63A', '#2A2410', 'JSX'], ts: ['#3A6CA8', '#E4EEFA', 'TS'], tsx: ['#3A6CA8', '#E4EEFA', 'TSX'], py: ['#4A7A9C', '#FFE9A8', 'PY'],
 css: ['#4C63A8', '#E5E9FB', 'CSS'], scss: ['#A05A7E', '#FBE5EF', 'SCSS'], go: ['#3E8FA3', '#E2F5F8', 'GO'], php: ['#5F6499', '#E9EAFA', 'PHP'], rb: ['#96433F', '#FFE4E1', 'RB'],
 rs: ['#8A5A3C', '#FBEADD', 'RS'], java: ['#A5633A', '#FFECDD', 'JAVA'], kt: ['#7A5A9E', '#F0E6FB', 'KT'], swift: ['#B8623C', '#FFEBDF', 'SW'], c: ['#4F6A8C', '#E5EDF7', 'C'],
 cpp: ['#4A6492', '#E4EBF9', 'C++'], cs: ['#5E7A4C', '#EAF5E2', 'C#'], dart: ['#3B7F93', '#E0F3F7', 'DART'], lua: ['#4A5590', '#E6E9FA', 'LUA'], sql: ['#447A78', '#E0F3F1', 'SQL'],
 vue: ['#3F7D62', '#DFF4E9', 'VUE'], md: ['#5C6672', '#EEF2F6', 'MD'], ipynb: ['#A87038', '#FFF0DC', 'NB'],
};
const ALIKE = { mjs: 'js', cjs: 'js', mts: 'ts', cts: 'ts', pyw: 'py', pyi: 'py', sass: 'scss', less: 'css', markdown: 'md', mdx: 'md', h: 'c', hpp: 'cpp', cc: 'cpp', cxx: 'cpp', hh: 'cpp', kts: 'kt', psql: 'sql', erb: 'rb', rake: 'rb' };
// What is on the tile where the kind alone does not say it.
const SIGN_OF = { html: 'page', htm: 'page', xhtml: 'page', svg: 'design', psd: 'design', ai: 'design', sketch: 'design', fig: 'design', xd: 'design', doc: 'doc', docx: 'doc', docm: 'doc', odt: 'doc', pages: 'doc', rtf: 'doc' };
const BY_GLYPH = { code: 'code', braces: 'data', terminal: 'terminal', text: 'text', sheet: 'sheet', slides: 'slides', pdf: 'pdf', image: 'image', audio: 'audio', video: 'video', archive: 'archive', font: 'font', binary: 'app', book: 'book' };
const TILE = 'M16 1.2c11.3 0 14.8 3.5 14.8 14.8S27.3 30.8 16 30.8 1.2 27.3 1.2 16 4.7 1.2 16 1.2z';

const TYPES = {};
const define = (list, tone, glyph, name) => { for (const ext of list.split(' ')) TYPES[ext] = { tone, glyph, name }; };
define('py pyw pyi', 'blue', 'code', 'Python');
define('ipynb', 'orange', 'code', 'Jupyter Notebook');
define('js mjs cjs', 'yellow', 'code', 'JavaScript');
define('jsx', 'yellow', 'code', 'JavaScript React');
define('ts mts cts', 'indigo', 'code', 'TypeScript');
define('tsx', 'indigo', 'code', 'TypeScript React');
define('c h', 'steel', 'code', 'C');
define('cpp cc cxx c++ hpp hh hxx h++ ino', 'violet', 'code', 'C++');
define('cs csx', 'purple', 'code', 'C#');
define('m mm', 'steel', 'code', 'Objective-C');
define('java', 'orange', 'code', 'Java');
define('kt kts', 'purple', 'code', 'Kotlin');
define('scala sc', 'red', 'code', 'Scala');
define('swift', 'orange', 'code', 'Swift');
define('go', 'teal', 'code', 'Go');
define('rs', 'brown', 'code', 'Rust');
define('rb erb rake gemspec', 'red', 'code', 'Ruby');
define('php', 'indigo', 'code', 'PHP');
define('dart', 'cyan', 'code', 'Dart');
define('lua', 'indigo', 'code', 'Lua');
define('r rmd', 'blue', 'code', 'R');
define('jl', 'purple', 'code', 'Julia');
define('pl pm', 'steel', 'code', 'Perl');
define('ex exs', 'purple', 'code', 'Elixir');
define('erl hrl', 'red', 'code', 'Erlang');
define('hs', 'purple', 'code', 'Haskell');
define('clj cljs edn', 'green', 'code', 'Clojure');
define('elm', 'teal', 'code', 'Elm');
define('zig', 'amber', 'code', 'Zig');
define('nim', 'yellow', 'code', 'Nim');
define('fs fsx', 'cyan', 'code', 'F#');
define('vb bas', 'steel', 'code', 'Visual Basic');
define('sol', 'gray', 'code', 'Solidity');
define('asm s', 'gray', 'code', 'Assembly');
define('wat', 'purple', 'code', 'WebAssembly');
define('vue', 'green', 'code', 'Vue');
define('svelte', 'orange', 'code', 'Svelte');
define('astro', 'orange', 'code', 'Astro');
define('glsl hlsl frag vert wgsl shader', 'mint', 'code', 'Shader');
define('cmake gradle', 'green', 'code', 'Build script');
define('dockerfile', 'cyan', 'code', 'Dockerfile');
define('makefile mk', 'gray', 'terminal', 'Makefile');
define('sh bash zsh fish', 'green', 'terminal', 'Shell script');
define('ps1 psm1 psd1', 'blue', 'terminal', 'PowerShell');
define('bat cmd', 'gray', 'terminal', 'Batch file');
define('html htm xhtml', 'orange', 'code', 'HTML');
define('xml xsl xslt plist xaml', 'orange', 'code', 'XML');
define('svg', 'amber', 'code', 'SVG');
define('css', 'cyan', 'braces', 'CSS');
define('scss sass less styl', 'pink', 'braces', 'Stylesheet');
define('json jsonc json5', 'amber', 'braces', 'JSON');
define('jsonl ndjson', 'amber', 'braces', 'JSON Lines');
define('yaml yml', 'pink', 'braces', 'YAML');
define('toml', 'brown', 'braces', 'TOML');
define('ini cfg conf env properties editorconfig', 'gray', 'braces', 'Config');
define('gitignore gitattributes gitmodules dockerignore npmrc', 'gray', 'braces', 'Config');
define('lock', 'gray', 'braces', 'Lockfile');
define('sql psql', 'teal', 'braces', 'SQL');
define('graphql gql', 'pink', 'braces', 'GraphQL');
define('proto', 'blue', 'braces', 'Protocol Buffers');
define('csv tsv', 'green', 'sheet', 'Table');
define('txt text log', 'gray', 'text', 'Text');
define('md mdx markdown rst adoc', 'steel', 'text', 'Markdown');
define('tex bib', 'teal', 'text', 'LaTeX');
define('rtf', 'blue', 'text', 'Rich Text');
define('srt vtt', 'gray', 'text', 'Subtitles');
define('doc docx odt pages', 'blue', 'text', 'Document');
define('xls xlsx xlsm ods numbers', 'green', 'sheet', 'Spreadsheet');
define('ppt pptx odp key', 'orange', 'slides', 'Presentation');
define('pdf', 'red', 'pdf', 'PDF');
define('epub mobi fb2', 'purple', 'book', 'Book');
define('png jpg jpeg jfif gif webp heic heif avif bmp tif tiff ico', 'mint', 'image', 'Image');
define('psd ai sketch fig xd', 'violet', 'image', 'Design');
define('mp3 wav flac aac m4a ogg opus aiff wma', 'pink', 'audio', 'Audio');
define('mp4 mov m4v avi mkv webm wmv flv', 'purple', 'video', 'Video');
define('zip rar 7z tar gz tgz bz2 xz zst', 'brown', 'archive', 'Archive');
define('dmg iso img', 'gray', 'archive', 'Disk image');
define('ttf otf woff woff2', 'gray', 'font', 'Font');
define('exe msi dll so dylib bin app apk ipa deb rpm wasm jar class o', 'gray', 'binary', 'App');

// The names above are kept with a message and told to the agent, so they stay in English; on the screen `word` says them
// in the app's language. A name of a language or a format is the same everywhere and is not here.
const WORDS = {
 Shader: 'shader', 'Build script': 'build', 'Shell script': 'shell', 'Batch file': 'batch', Stylesheet: 'style', Config: 'config', Lockfile: 'lock', Table: 'table', Text: 'text',
 'Rich Text': 'rich', Subtitles: 'subtitles', Document: 'document', Spreadsheet: 'table', Presentation: 'slides', Book: 'book', Image: 'image', Design: 'design', Audio: 'audio',
 Video: 'video', Archive: 'archive', 'Disk image': 'disk', Font: 'font', App: 'app', File: 'file',
};

const NAMES = { dockerfile: 'dockerfile', makefile: 'makefile', gnumakefile: 'makefile', license: 'txt', readme: 'txt', changelog: 'txt', procfile: 'conf', gemfile: 'rb', rakefile: 'rb' };
const LABELS = { dockerfile: 'DOCK', makefile: 'MAKE', gitignore: 'GIT', gitattributes: 'GIT', gitmodules: 'GIT', dockerignore: 'DOCK', editorconfig: 'CFG', npmrc: 'NPM', 'c++': 'C++', 'h++': 'H++' };
const MIME = [[/^image\//, 'png'], [/^audio\//, 'mp3'], [/^video\//, 'mp4'], [/^text\//, 'txt'], [/json/, 'json'], [/pdf/, 'pdf'], [/zip|compressed/, 'zip']];

function extension(name) {
 const lower = name.toLowerCase(), base = lower.split(/[\\/]/).pop();
 if (NAMES[base]) return { ext: NAMES[base], label: LABELS[base] || NAMES[base] };
 const dot = base.lastIndexOf('.');
 if (dot < 0) return { ext: '', label: '' };
 const ext = base.slice(dot + 1);
 return { ext, label: LABELS[ext] || ext };
}

function describe(name, mime = '') {
 let { ext, label } = extension(name);
 let type = TYPES[ext];
 if (!type) {
  const guess = MIME.find(([re]) => re.test(mime));
  type = guess ? TYPES[guess[1]] : { tone: 'gray', glyph: 'text', name: '' };
 }
 label = label.toUpperCase().slice(0, 5) || (type.glyph === 'image' ? 'IMG' : 'FILE');
 return { ext, label, glyph: type.glyph, tone: TONES[type.tone], name: type.name || (ext ? `${ext.toUpperCase()} file` : 'File') };
}

function word(info) {
 const name = String(info?.name || ''), own = /^(\S+) file$/.exec(name);
 if (WORDS[name]) return I18n.t(`filekind.${WORDS[name]}`);
 return own ? I18n.t('filekind.other', { ext: own[1] }) : name;
}

const lettersOf = ext => LETTERS[ALIKE[ext] || ext];

// Which sign a file has: by its extension first, as `info` may have been kept with a message for long.
function signOf(info) {
 const ext = String(info?.ext || '').toLowerCase();
 return lettersOf(ext) ? '' : SIGN_OF[ext] || BY_GLYPH[info?.glyph] || 'text';
}

const tile = (ground, ink, art) => `<svg class="file-icon" viewBox="0 0 32 32" style="color:${ink}" aria-hidden="true"><path d="${TILE}" fill="${ground}"/><path class="file-icon-rim" d="${TILE}"/>${art}</svg>`;
const art = sign => tile(SIGNS[sign].ground, SIGNS[sign].ink, SIGNS[sign].art);

function icon(info) {
 const letters = lettersOf(String(info?.ext || '').toLowerCase());
 if (!letters) return art(signOf(info));
 const [ground, ink, word] = letters, size = { 1: 14.4, 2: 13.6, 3: 10.8 }[word.length] || 8.6;
 return tile(ground, ink, `<text class="file-icon-letters" x="16" y="${(16 + size * 0.36).toFixed(1)}" text-anchor="middle" style="font-size:${size}px">${word}</text>`);
}

function formatSize(bytes) {
 if (bytes < 1000) return `${bytes} B`;
 const units = ['KB', 'MB', 'GB'];
 let value = bytes / 1000, unit = 0;
 while (value >= 1000 && unit < units.length - 1) { value /= 1000; unit++; }
 return `${value < 10 ? value.toFixed(1).replace(/\.0$/, '') : Math.round(value)} ${units[unit]}`;
}

// A video's length the way players write it: 0:07, 4:32, 1:02:05.
function formatDuration(seconds) {
 const total = Math.max(1, Math.round(seconds)), hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60;
 const rest = String(total % 60).padStart(2, '0');
 return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

window.FileKinds = { describe, word, icon, art, ground: sign => SIGNS[sign]?.ground || '', formatSize, formatDuration, tones: TONES };
})();
