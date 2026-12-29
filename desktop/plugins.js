'use strict';

// Plugins (desktop/plugins.js): unified bundle engine for OpenGhost, compatible with Claude Code
// (.claude-plugin/plugin.json + marketplace.json), Cursor (.cursor-plugin/plugin.json),
// Codex / Agent Plugins (plugin.json), local folders, .zip archives, and curated 1-click starter packs.
//
// A plugin packages any combination of:
//  - skills/       (Agent Skills -> surfaced automatically in OpenGhost Skills & /slash picker)
//  - commands/     (Slash commands *.md -> surfaced automatically as /command skills in composer)
//  - agents/       (Specialized agent roles *.md -> surfaced as callable role skills)
//  - rules/        (Persistent guidelines *.md / *.mdc -> injected while enabled, never overriding permissions)
//  - .mcp.json     (Bundled MCP servers -> managed atomically via desktop/mcp.js with ${CLAUDE_PLUGIN_ROOT})

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const MCP = require('./mcp');

const LIMIT = { files: 500, bytes: 45 * 1024 * 1024, file: 12 * 1024 * 1024, ruleChars: 4000, totalRulesChars: 12000, wait: 30000 };
const SKIP = new Set(['.git', 'node_modules', '__pycache__', '.venv', '.DS_Store', '__MACOSX']);
const RUNS = /\.(py|sh|bash|zsh|js|mjs|cjs|ts|ps1|psm1|bat|cmd|exe|rb|pl|php|jar)$/i;
const PAGE_TEXT = /\.(md|markdown|mdc|txt|json|ya?ml|py|js|mjs|cjs|ts|sh|ps1)$/i;
const STAGED_FOR = 30 * 60 * 1000;

const defaultPluginsDir = () => path.join(os.homedir(), 'OpenGhost', 'plugins');
const defaultRegistryFile = () => path.join(os.homedir(), 'OpenGhost', 'plugins.json');

const safeSlug = name => String(name || '')
 .toLowerCase()
 .replace(/[^a-z0-9-]+/g, '-')
 .replace(/-{2,}/g, '-')
 .replace(/^-+|-+$/g, '')
 .slice(0, 64);

const within = (child, root) => {
 const rel = path.relative(root, child);
 return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
};

class Refusal extends Error {}

function writeJsonAtomic(file, obj) {
 fs.mkdirSync(path.dirname(file), { recursive: true });
 const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
 fs.writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
 fs.renameSync(tmp, file);
}

function readJsonSafe(file) {
 try {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
 } catch {
  return null;
 }
}

function tryJson(text) {
 try {
  return JSON.parse(String(text || '').replace(/^\uFEFF/, ''));
 } catch {
  return null;
 }
}

function parseFrontmatter(text) {
 const source = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
 const m = source.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
 if (!m) return null;
 const lines = m[1].split('\n'), head = {};
 const unquote = value => {
  const v = value.trim();
  if (v.length > 1 && v[0] === '"' && v.endsWith('"')) { try { return JSON.parse(v); } catch { return v.slice(1, -1); } }
  if (v.length > 1 && v[0] === "'" && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
 };
 for (let k = 0; k < lines.length; k++) {
  const top = lines[k].match(/^([A-Za-z0-9_-]+):(?:\s(.*)|$)/);
  if (!top) continue;
  const key = top[1], rest = (top[2] || '').trim();
  const block = rest.match(/^([|>])[+-]?\d*$/);
  if (block || !rest) {
   const under = [];
   while (k + 1 < lines.length && (/^\s+\S/.test(lines[k + 1]) || !lines[k + 1].trim())) under.push(lines[++k]);
   while (under.length && !under.at(-1).trim()) under.pop();
   const indent = under.length ? Math.min(...under.filter(item => item.trim()).map(item => item.match(/^\s*/)[0].length)) : 0;
   const body = under.map(item => item.slice(Math.min(indent, item.length)));
   if (block) head[key] = block[1] === '|' ? body.join('\n') : body.join('\n').replace(/([^\n])\n(?=[^\n])/g, '$1 ');
   else head[key] = body.join(' ').trim();
  } else head[key] = unquote(rest);
 }
 return { head, body: source.slice(m[0].length).trim() };
}

function yamlBool(value) {
 if (typeof value === 'boolean') return value;
 if (typeof value !== 'string') return null;
 const clean = value.replace(/\s+#.*$/, '').trim().replace(/^(['"])(.*)\1$/, '$2').trim().toLowerCase();
 if (clean === 'true') return true;
 if (clean === 'false') return false;
 return null;
}

function isModelInvocationDisabled(head) {
 if (!head || typeof head !== 'object') return false;
 return yamlBool(head['disable-model-invocation']) === true || yamlBool(head.autoinvoke) === false;
}

function codexImplicitDisabled(text) {
 const lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
 let inPolicy = false;
 let policyIndent = -1;
 for (const raw of lines) {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const indent = raw.match(/^\s*/)[0].length;
  if (indent === 0) {
   const inlinePolicy = trimmed.match(/^policy:\s*\{([^}]*)\}\s*(?:#.*)?$/);
   if (inlinePolicy) {
    const m = inlinePolicy[1].match(/(?:^|,)\s*allow_implicit_invocation\s*:\s*([^,]+)/);
    if (m) return yamlBool(m[1]) === false;
    inPolicy = false;
    continue;
   }
   inPolicy = /^policy:\s*(?:#.*)?$/.test(trimmed);
   policyIndent = -1;
   continue;
  }
  if (!inPolicy) continue;
  if (policyIndent < 0) policyIndent = indent;
  if (indent !== policyIndent) continue;
  const m = trimmed.match(/^allow_implicit_invocation:(?:\s(.*)|$)/);
  if (m) return yamlBool(m[1] || '') === false;
 }
 return false;
}

function describeSkill(text, folder) {
 const parsed = parseFrontmatter(text);
 if (!parsed) return null;
 const description = typeof parsed.head.description === 'string' ? parsed.head.description.replace(/\s+/g, ' ').trim() : '';
 if (!description) return null;
 const named = typeof parsed.head.name === 'string' ? parsed.head.name.trim() : '';
 return {
  name: (named || folder).slice(0, 64),
  description: description.slice(0, 1024),
  disableModelInvocation: isModelInvocationDisabled(parsed.head),
 };
}

function unzipBuffer(buffer) {
 let end = -1;
 for (let k = buffer.length - 22; k >= Math.max(0, buffer.length - 65557); k--) if (buffer.readUInt32LE(k) === 0x06054b50) { end = k; break; }
 if (end < 0) throw new Refusal('This file is not a valid zip archive.');
 const count = buffer.readUInt16LE(end + 10);
 let at = buffer.readUInt32LE(end + 16);
 const out = new Map();
 let total = 0;
 for (let n = 0; n < count; n++) {
  if (buffer.readUInt32LE(at) !== 0x02014b50) throw new Refusal('This zip archive is damaged.');
  const method = buffer.readUInt16LE(at + 10), packed = buffer.readUInt32LE(at + 20), size = buffer.readUInt32LE(at + 24);
  const nameLen = buffer.readUInt16LE(at + 28), extra = buffer.readUInt16LE(at + 30), note = buffer.readUInt16LE(at + 32), local = buffer.readUInt32LE(at + 42);
  const name = buffer.toString('utf8', at + 46, at + 46 + nameLen).replace(/\\/g, '/');
  at += 46 + nameLen + extra + note;
  if (name.endsWith('/')) continue;
  if (out.size >= LIMIT.files) throw new Refusal(`Archive has more than ${LIMIT.files} files.`);
  total += size;
  if (size > LIMIT.file || total > LIMIT.bytes) throw new Refusal('Archive exceeds maximum size.');
  const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
  const data = buffer.subarray(start, start + packed);
  if (method === 0) out.set(name, Buffer.from(data));
  else if (method === 8) out.set(name, zlib.inflateRawSync(data, { maxOutputLength: LIMIT.file }));
  else throw new Refusal('Unsupported zip compression method.');
 }
 return out;
}

function stripFrontmatter(text) {
 const src = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
 const parsed = parseFrontmatter(src);
 if (parsed) return { head: parsed.head || {}, body: parsed.body || '' };
 return { head: {}, body: src.trim() };
}

function firstSentence(text, max = 180) {
 const clean = String(text || '')
  .replace(/^#+\s*/gm, '')
  .replace(/[`*_>#]/g, '')
  .replace(/\s+/g, ' ')
  .trim();
 return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

// ---- Curated 1-click Starter Plugins (install instantaneously, zero external rate limits)

const STARTERS = [
 {
  id: 'docs-research',
  name: 'Docs & Code Research',
  version: '1.0.0',
  author: 'OpenGhost',
  category: 'dev',
  icon: 'docs',
  light: '#059669',
  dark: '#34D399',
  descKey: 'ext.plugin.starter.docsResearch',
  description: 'Live library docs via Context7 & GitHub repo Q&A via DeepWiki, plus /docs-lookup and research workflow.',
  files: {
   '.claude-plugin/plugin.json': JSON.stringify({
    name: 'docs-research',
    displayName: 'Docs & Code Research',
    version: '1.0.0',
    description: 'Live library documentation via Context7 & DeepWiki MCP servers, plus a /docs-lookup command and deep research skill.',
    author: { name: 'OpenGhost' },
    keywords: ['docs', 'research', 'context7', 'deepwiki'],
   }, null, 2),
   '.mcp.json': JSON.stringify({
    mcpServers: {
     Context7: { type: 'http', url: 'https://mcp.context7.com/mcp' },
     DeepWiki: { type: 'http', url: 'https://mcp.deepwiki.com/mcp' },
    },
   }, null, 2),
   'skills/deep-research/SKILL.md': [
    '---',
    'name: deep-research',
    'description: Research up-to-date framework APIs, library versions, and open-source repository architectures using Context7 and DeepWiki MCP tools.',
    '---',
    '# Deep Docs & Code Research',
    '',
    'When answering questions about libraries, frameworks, SDKs, or public GitHub repositories:',
    '1. Prefer calling the connected Context7 MCP tools to fetch current version-matched API docs instead of relying on stale memory.',
    '2. When the user asks how a public GitHub project is built or structured, query DeepWiki MCP tools for that repository.',
    '3. Cite exact symbols, config keys, and breaking changes concisely. Distinguish verified facts from assumptions.',
   ].join('\n'),
   'commands/docs-lookup.md': [
    '---',
    'description: Look up the latest official documentation and working code examples for a library or API.',
    'argument-hint: "<library and topic>"',
    '---',
    'Look up the latest official documentation for the requested library and topic using Context7 (or DeepWiki for GitHub repos).',
    'Return: (1) the exact up-to-date API signature, (2) a minimal verified example, and (3) any version caveats.',
   ].join('\n'),
  },
 },
 {
  id: 'code-review-pro',
  name: 'Code Review & Git Pro',
  version: '1.0.0',
  author: 'OpenGhost',
  category: 'dev',
  icon: 'review',
  light: '#2563EB',
  dark: '#60A5FA',
  descKey: 'ext.plugin.starter.codeReview',
  description: 'Adds /review for thorough PR & diff audits, /commit-msg for crisp commits, and a security/bug review skill.',
  files: {
   '.claude-plugin/plugin.json': JSON.stringify({
    name: 'code-review-pro',
    displayName: 'Code Review & Git Pro',
    version: '1.0.0',
    description: 'Structured code review, bug & security auditing, and clean commit message commands for Ghost.',
    author: { name: 'OpenGhost' },
    keywords: ['review', 'git', 'security', 'quality'],
   }, null, 2),
   'commands/review.md': [
    '---',
    'description: Run a structured code review over current git changes or selected files, focusing on bugs, edge cases, and security.',
    'argument-hint: "[optional path or branch]"',
    '---',
    'Inspect the current uncommitted git diff (or the specified path/branch).',
    'Report findings strictly ordered by severity:',
    '1. **Critical bugs & security flaws** (data loss, race conditions, injection, broken auth, unhandled errors).',
    '2. **Edge cases & regressions** (null/empty inputs, cross-platform paths, state leaks).',
    '3. **Concrete fixes** with exact file and line references. Skip cosmetic nitpicks unless they hurt readability.',
   ].join('\n'),
   'commands/commit-msg.md': [
    '---',
    'description: Draft a concise, meaningful commit message from staged or working git changes.',
    '---',
    'Read `git diff --cached` (or `git diff` if nothing is staged) and write a clear, concise commit message summarizing the real user-facing or architectural change, without fluff.',
   ].join('\n'),
   'skills/security-audit/SKILL.md': [
    '---',
    'name: security-audit',
    'description: Audit code changes for secret leaks, path traversal, command/SQL injection, unsafe deserialization, and broken access checks.',
    '---',
    '# Practical Security Audit',
    '',
    'When auditing code for security issues:',
    '- Check user-controlled inputs reaching shell commands, file paths, SQL queries, HTML/DOM sinks, and redirects.',
    '- Verify secrets/tokens are never logged, committed, or written in plaintext next to config.',
    '- Flag concrete exploit paths with exact remediation rather than generic boilerplate warnings.',
   ].join('\n'),
  },
 },
 {
  id: 'web-research-pro',
  name: 'Web Research & Fact-Check',
  version: '1.0.0',
  author: 'OpenGhost',
  category: 'research',
  icon: 'search',
  light: '#4338CA',
  dark: '#818CF8',
  descKey: 'ext.plugin.starter.webResearch',
  description: 'Bundles free Exa semantic web search MCP, plus /fact-check, /compare, and a multi-source synthesis skill.',
  files: {
   '.claude-plugin/plugin.json': JSON.stringify({
    name: 'web-research-pro',
    displayName: 'Web Research & Fact-Check',
    version: '1.0.0',
    description: 'Live Exa semantic web search MCP bundled with /fact-check, /compare, and multi-source research synthesis.',
    author: { name: 'OpenGhost' },
    keywords: ['research', 'exa', 'fact-check', 'compare'],
   }, null, 2),
   '.mcp.json': JSON.stringify({
    mcpServers: {
     Exa: { type: 'http', url: 'https://mcp.exa.ai/mcp' },
    },
   }, null, 2),
   'commands/fact-check.md': [
    '---',
    'description: Verify claims against primary sources using Exa web search and return a clear verdict with citations.',
    'argument-hint: "<claim or article>"',
    '---',
    'Use the connected Exa search tools to check the claim against primary, recent sources.',
    'Separate verified facts, nuances, and unverified statements clearly with direct source links.',
   ].join('\n'),
   'commands/compare.md': [
    '---',
    'description: Research and compare tools, libraries, or services side by side using current web sources.',
    'argument-hint: "<option A vs option B>"',
    '---',
    'Search current pricing, capabilities, trade-offs, and real user feedback via Exa.',
    'Present a crisp comparison table followed by clear recommendations by use case.',
   ].join('\n'),
   'skills/deep-synthesis/SKILL.md': [
    '---',
    'name: deep-synthesis',
    'description: Synthesize multi-source web research into clear, cited briefs while checking publication dates and conflicting claims.',
    '---',
    '# Multi-Source Research Synthesis',
    '',
    '- Prefer primary documentation, official changelogs, and dated benchmarks over generic listicles.',
    '- Cross-check controversial or fast-changing numbers across at least two independent sources.',
    '- Surface contradictions explicitly instead of averaging them away.',
   ].join('\n'),
  },
 },
 {
  id: 'debug-perf',
  name: 'Debug & Performance Lab',
  version: '1.0.0',
  author: 'OpenGhost',
  category: 'dev',
  icon: 'debug',
  light: '#DC2626',
  dark: '#F87171',
  descKey: 'ext.plugin.starter.debugPerf',
  description: 'Adds /debug for hypothesis-driven root-cause fixes, /perf for latency & memory audits, and a debugging skill.',
  files: {
   '.claude-plugin/plugin.json': JSON.stringify({
    name: 'debug-perf',
    displayName: 'Debug & Performance Lab',
    version: '1.0.0',
    description: 'Systematic root-cause debugging (/debug), performance profiling (/perf), and regression-safe fix workflow.',
    author: { name: 'OpenGhost' },
    keywords: ['debug', 'performance', 'profiling', 'testing'],
   }, null, 2),
   'commands/debug.md': [
    '---',
    'description: Diagnose a bug systematically by reproducing first, isolating root cause, and verifying the fix.',
    'argument-hint: "<error message or symptom>"',
    '---',
    'Follow strict root-cause debugging:',
    '1. Reproduce or trace the exact failing path before changing code.',
    '2. State the concrete root cause (not just the symptom) with file and line evidence.',
    '3. Apply the minimal targeted fix and add or run a verification test proving the failure is resolved.',
   ].join('\n'),
   'commands/perf.md': [
    '---',
    'description: Audit code, queries, or UI rendering for bottlenecks, redundant work, memory leaks, and layout thrashing.',
    'argument-hint: "[file, endpoint, or view]"',
    '---',
    'Inspect the target for high-impact bottlenecks: N+1 I/O, synchronous blocking on hot paths, unindexed lookups, unbounded caches, excessive re-renders, and layout reflows.',
    'Rank opportunities by measured or expected impact and propose concrete changes.',
   ].join('\n'),
   'skills/root-cause/SKILL.md': [
    '---',
    'name: root-cause',
    'description: Debug intermittent failures, race conditions, memory leaks, and regressions using minimal reproductions and instrumentation.',
    '---',
    '# Root-Cause Engineering',
    '',
    '- Never patch symptoms with blind retries or swallowed exceptions; find where invariant breaks.',
    '- Check async ordering, listener cleanup, stale closures, and boundary conditions first.',
    '- Leave clean tests covering the exact regression path.',
   ].join('\n'),
  },
 },
 {
  id: 'frontend-craft',
  name: 'Frontend Craft',
  version: '1.0.0',
  author: 'OpenGhost',
  category: 'design',
  icon: 'design',
  light: '#9333EA',
  dark: '#C084FC',
  descKey: 'ext.plugin.starter.frontendCraft',
  description: 'Adds /ui-audit for spacing, contrast, and responsive layout checks plus a cohesive UI design-system skill.',
  files: {
   '.claude-plugin/plugin.json': JSON.stringify({
    name: 'frontend-craft',
    displayName: 'Frontend Craft',
    version: '1.0.0',
    description: 'Design-system polish, accessibility checks, and /ui-audit command for clean modern web & desktop interfaces.',
    author: { name: 'OpenGhost' },
    keywords: ['frontend', 'ui', 'design', 'css'],
   }, null, 2),
   'commands/ui-audit.md': [
    '---',
    'description: Audit an interface or component for visual hierarchy, spacing rhythm, dark/light contrast, and keyboard accessibility.',
    'argument-hint: "[file or URL]"',
    '---',
    'Audit the target UI component or page across five concrete checks:',
    '1. Visual hierarchy & typography consistency.',
    '2. Spacing, alignment, border radii, and light/dark theme contrast.',
    '3. Interactive states (hover, focus-visible, disabled, loading, empty, error).',
    '4. Responsive wrapping & overflow on narrow viewports.',
    '5. Keyboard navigation and ARIA labels. Propose direct CSS/markup fixes.',
   ].join('\n'),
   'skills/ui-craft/SKILL.md': [
    '---',
    'name: ui-craft',
    'description: Build calm, cohesive interfaces with consistent spacing tokens, clean dark/light surface contrast, and smooth micro-interactions.',
    '---',
    '# UI Craft Principles',
    '',
    '- Match existing surface hierarchy, radius scale, and typography before introducing new tokens.',
    '- Always verify both dark and light themes; never hardcode raw `#fff`/`#000` over theme variables.',
    '- Respect `prefers-reduced-motion: reduce` for every keyframe or transition.',
    '- Keep empty, loading, and error states calm and actionable rather than noisy.',
   ].join('\n'),
  },
 },
 {
  id: 'writing-studio',
  name: 'Writing & Docs Studio',
  version: '1.0.0',
  author: 'OpenGhost',
  category: 'writing',
  icon: 'writing',
  light: '#EA580C',
  dark: '#FB923C',
  descKey: 'ext.plugin.starter.writingStudio',
  description: 'Adds /rewrite for crisp, natural prose, /tldr for structured briefs, and a clear technical writing skill.',
  files: {
   '.claude-plugin/plugin.json': JSON.stringify({
    name: 'writing-studio',
    displayName: 'Writing & Docs Studio',
    version: '1.0.0',
    description: 'Slash commands (/rewrite, /tldr) and clear writing principles for docs, release notes, and messages.',
    author: { name: 'OpenGhost' },
    keywords: ['writing', 'docs', 'summary', 'copywriting'],
   }, null, 2),
   'commands/rewrite.md': [
    '---',
    'description: Rewrite text to be clearer, tighter, and more natural while preserving the original meaning and tone.',
    'argument-hint: "[paste text or style]"',
    '---',
    'Rewrite the user\'s text to remove filler, tighten phrasing, and clarify structure while keeping their exact intent and language.',
    'Provide the polished version directly without lengthy preamble.',
   ].join('\n'),
   'commands/tldr.md': [
    '---',
    'description: Distill a long document, thread, or spec into a scannable executive summary with key decisions and action items.',
    '---',
    'Summarize the provided material in three crisp blocks: **Bottom line** (1-2 sentences), **Key points** (3-5 bullets), and **Open questions / Next steps** (only if present).',
   ].join('\n'),
   'skills/clear-writing/SKILL.md': [
    '---',
    'name: clear-writing',
    'description: Write crisp, human release notes, READMEs, product copy, and technical docs without marketing fluff or AI cliches.',
    '---',
    '# Clear Writing Guide',
    '',
    '- Lead with the concrete outcome or answer; cut throat-clearing intros.',
    '- Use concrete nouns and active verbs; avoid buzzwords ("delve", "revolutionary", "seamless", "elevate").',
    '- Match the user\'s language naturally and keep lists short and scannable.',
   ].join('\n'),
  },
 },
 {
  id: 'product-spec',
  name: 'Product & Spec Architect',
  version: '1.0.0',
  author: 'OpenGhost',
  category: 'work',
  icon: 'spec',
  light: '#0284C7',
  dark: '#38BDF8',
  descKey: 'ext.plugin.starter.productSpec',
  description: 'Adds /spec for crisp one-page PRDs, /plan-mvp for phased launch roadmaps, and a product scoping skill.',
  files: {
   '.claude-plugin/plugin.json': JSON.stringify({
    name: 'product-spec',
    displayName: 'Product & Spec Architect',
    version: '1.0.0',
    description: 'Turn rough product ideas into clear one-page specs (/spec), scoped MVP milestones (/plan-mvp), and edge-case matrices.',
    author: { name: 'OpenGhost' },
    keywords: ['product', 'prd', 'spec', 'roadmap'],
   }, null, 2),
   'commands/spec.md': [
    '---',
    'description: Draft a crisp one-page product specification covering problem, user flow, scope boundaries, and success metrics.',
    'argument-hint: "<feature or idea>"',
    '---',
    'Write a sharp, actionable one-page spec with: **Problem**, **Target user**, **Core user flow**, **Explicit non-goals**, **Edge cases**, and **Verification criteria**.',
    'Avoid corporate filler; every sentence should resolve an engineering or UX decision.',
   ].join('\n'),
   'commands/plan-mvp.md': [
    '---',
    'description: Break a feature or product into a lean v1 MVP and clear follow-up phases with dependency order.',
    'argument-hint: "<project goal>"',
    '---',
    'Split the project into: **Phase 1 (Shippable MVP)**, **Phase 2 (Polish & Scale)**, and **Cut / Later**, listing the sharpest risks to validate first.',
   ].join('\n'),
   'skills/prd-craft/SKILL.md': [
    '---',
    'name: prd-craft',
    'description: Scope features tightly, surface hidden UX and technical edge cases early, and keep specs concise and buildable.',
    '---',
    '# Pragmatic Product Scoping',
    '',
    '- Always define what is explicitly out of scope so v1 ships cleanly.',
    '- Walk through empty states, error recovery, permissions, and first-run onboarding.',
    '- Prefer reversible architectural choices where requirements are still evolving.',
   ].join('\n'),
  },
 },
 {
  id: 'ai-ml-hub',
  name: 'AI & ML Explorer',
  version: '1.0.0',
  author: 'OpenGhost',
  category: 'ai',
  icon: 'ai',
  light: '#D97706',
  dark: '#FBBF24',
  descKey: 'ext.plugin.starter.aiMlHub',
  description: 'Bundles free Hugging Face MCP to search models, datasets & Spaces, plus /find-model and an ML research skill.',
  files: {
   '.claude-plugin/plugin.json': JSON.stringify({
    name: 'ai-ml-hub',
    displayName: 'AI & ML Explorer',
    version: '1.0.0',
    description: 'Free Hugging Face Hub MCP bundled with /find-model for comparing open models, licenses, and hardware fit.',
    author: { name: 'OpenGhost' },
    keywords: ['ai', 'ml', 'huggingface', 'models'],
   }, null, 2),
   '.mcp.json': JSON.stringify({
    mcpServers: {
     'Hugging Face': { type: 'http', url: 'https://huggingface.co/mcp' },
    },
   }, null, 2),
   'commands/find-model.md': [
    '---',
    'description: Search Hugging Face for the best open-weight model or dataset matching a task, hardware budget, and license.',
    'argument-hint: "<task and hardware, e.g. local STT 8GB VRAM>"',
    '---',
    'Use the connected Hugging Face MCP tools to search current models, check parameter counts, quantizations, licenses, and recent benchmarks.',
    'Recommend top 3 concrete picks with exact repo IDs and why each fits.',
   ].join('\n'),
   'skills/ml-papers/SKILL.md': [
    '---',
    'name: ml-papers',
    'description: Compare open-weight LLMs, vision/audio models, datasets, and Hugging Face Spaces with real VRAM, license, and benchmark checks.',
    '---',
    '# Practical Model Selection',
    '',
    '- Always verify exact license terms (Apache-2.0, MIT, Llama, gated/non-commercial) before recommending a model.',
    '- Estimate practical RAM/VRAM footprints at FP16, Q8, and Q4_K_M when advising local runs.',
    '- Link exact Hugging Face repo slugs rather than vague model family names.',
   ].join('\n'),
  },
 },
];

// ---- Source fetching (GitHub repo/subfolder, owner/repo shorthand, .zip URL, local folder/.zip, starter:<id>)

async function httpGet(url, kind = 'text') {
 const res = await fetch(url, {
  headers: { 'User-Agent': 'OpenGhost-Plugins/1.0', Accept: kind === 'json' ? 'application/vnd.github+json' : '*/*' },
  signal: AbortSignal.timeout(LIMIT.wait),
  redirect: 'follow',
 });
 if (!res.ok) {
  const err = new Error(`${res.status} ${res.statusText}`.trim());
  err.status = res.status;
  err.limited = res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0';
  throw err;
 }
 const size = Number(res.headers.get('content-length') || 0);
 if (size > LIMIT.bytes) throw new Refusal(`Bundle is too large (${Math.round(size / 1048576)} MB).`);
 const buf = Buffer.from(await res.arrayBuffer());
 if (buf.length > LIMIT.bytes) throw new Refusal(`Bundle is too large (${Math.round(buf.length / 1048576)} MB).`);
 return kind === 'json' ? JSON.parse(buf.toString('utf8')) : kind === 'text' ? buf.toString('utf8') : buf;
}

function parseGithubRef(raw) {
 const s = String(raw || '').trim();
 const full = s.match(/^https?:\/\/(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+)(?:\/(tree|blob)\/([^?#\s]+))?/i);
 if (full) return { owner: full[1], repo: full[2].replace(/\.git$/, ''), rest: full[4] ? decodeURIComponent(full[4]).replace(/\/+$/, '') : '' };
 const shorthand = s.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/(.+))?$/);
 if (shorthand && !/^[a-zA-Z]:[\\/]/.test(s) && !s.startsWith('.') && !s.startsWith('/')) {
  // Ensure it's not an existing local path before treating as GitHub owner/repo
  if (!fs.existsSync(s)) {
   return { owner: shorthand[1], repo: shorthand[2].replace(/\.git$/, ''), rest: (shorthand[3] || '').replace(/\/+$/, '') };
  }
 }
 return null;
}

function walkLocalDir(dir) {
 const out = new Map();
 let total = 0;
 const visit = (cur, relPrefix, depth) => {
  if (depth > 8) return;
  let entries = [];
  try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
   if (SKIP.has(entry.name)) continue;
   const full = path.join(cur, entry.name);
   const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
   if (entry.isDirectory()) {
    visit(full, rel, depth + 1);
   } else if (entry.isFile()) {
    if (out.size >= LIMIT.files) throw new Refusal(`Plugin has more than ${LIMIT.files} files.`);
    const st = fs.statSync(full);
    if (st.size > LIMIT.file || total + st.size > LIMIT.bytes) throw new Refusal('Plugin folder exceeds maximum size.');
    total += st.size;
    out.set(rel, fs.readFileSync(full));
   }
  }
 };
 visit(dir, '', 0);
 return out;
}

function stripSingleTopFolder(entries) {
 const keys = [...entries.keys()].filter(k => !k.split('/').some(p => SKIP.has(p)));
 if (!keys.length) return new Map();
 const firstSegments = new Set(keys.map(k => k.includes('/') ? k.slice(0, k.indexOf('/')) : ''));
 if (firstSegments.size === 1) {
  const only = [...firstSegments][0];
  if (only && !['skills', 'commands', 'agents', 'rules', '.claude-plugin', '.cursor-plugin', '.codex-plugin'].includes(only)) {
   const prefix = `${only}/`;
   const stripped = new Map();
   for (const k of keys) stripped.set(k.slice(prefix.length), entries.get(k));
   return stripped;
  }
 }
 const cleaned = new Map();
 for (const k of keys) cleaned.set(k, entries.get(k));
 return cleaned;
}

function findManifestInMap(files) {
 const candidates = [
  ['.claude-plugin/plugin.json', 'claude'],
  ['.cursor-plugin/plugin.json', 'cursor'],
  ['.codex-plugin/plugin.json', 'codex'],
  ['plugin.json', 'open'],
 ];
 for (const [file, format] of candidates) {
  if (files.has(file)) {
   const parsed = tryJson(files.get(file).toString('utf8'));
   if (parsed && typeof parsed === 'object') return { file, format, data: parsed };
  }
 }
 return null;
}

function findMarketplaceInMap(files) {
 for (const file of ['.claude-plugin/marketplace.json', '.cursor-plugin/marketplace.json', 'marketplace.json']) {
  if (files.has(file)) {
   const parsed = tryJson(files.get(file).toString('utf8'));
   if (parsed && Array.isArray(parsed.plugins) && parsed.plugins.length) return { file, data: parsed };
  }
 }
 return null;
}

async function fetchFromGithub({ owner, repo, rest }, wantPlugin = '') {
 const api = `https://api.github.com/repos/${owner}/${repo}`;
 const parts = rest ? rest.split('/').filter(Boolean) : [];
 const tries = [];
 if (parts.length) {
  for (let k = 1; k <= parts.length; k++) tries.push({ ref: parts.slice(0, k).join('/'), sub: parts.slice(k).join('/') });
 }
 const repoInfo = await httpGet(api, 'json').catch(err => {
  if (err.limited) throw new Refusal('GitHub rate limit reached. Try again shortly or install from a local folder / .zip.');
  throw err;
 });
 const defaultBranch = repoInfo?.default_branch || 'main';
 if (!parts.length) tries.push({ ref: defaultBranch, sub: '' });
 else tries.push({ ref: defaultBranch, sub: parts.join('/') });

 let tree = null, ref = defaultBranch, sub = '';
 for (const attempt of tries) {
  try {
   tree = await httpGet(`${api}/git/trees/${encodeURIComponent(attempt.ref)}?recursive=1`, 'json');
   ({ ref, sub } = attempt);
   break;
  } catch (err) {
   if (err.limited) throw new Refusal('GitHub rate limit reached. Try again shortly or install from a local folder / .zip.');
   if (err.status !== 404 && err.status !== 422) throw err;
  }
 }
 if (!tree || !Array.isArray(tree.tree)) throw new Refusal('Could not find that GitHub repository or branch.');

 const blobs = tree.tree.filter(item => item.type === 'blob');
 const rawUrl = blobPath => `https://raw.githubusercontent.com/${owner}/${repo}/${tree.sha}/${blobPath.split('/').map(encodeURIComponent).join('/')}`;

 // Check if the target path contains a marketplace.json catalog!
 const prefix = sub ? `${sub}/` : '';
 const marketPath = ['.claude-plugin/marketplace.json', '.cursor-plugin/marketplace.json', 'marketplace.json']
  .map(p => `${prefix}${p}`)
  .find(p => blobs.some(b => b.path === p));

 if (marketPath) {
  const marketJson = tryJson(await httpGet(rawUrl(marketPath), 'text'));
  if (marketJson && Array.isArray(marketJson.plugins) && marketJson.plugins.length) {
   const wantSlug = safeSlug(wantPlugin);
   if (!wantSlug) {
    return {
     marketplace: {
      name: String(marketJson.name || repo),
      owner: typeof marketJson.owner === 'string' ? marketJson.owner : (marketJson.owner?.name || owner),
      source: `https://github.com/${owner}/${repo}`,
      plugins: marketJson.plugins.map(p => ({
       name: String(p.name || ''),
       displayName: String(p.displayName || p.name || ''),
       description: String(p.description || ''),
       version: String(p.version || ''),
       source: typeof p.source === 'string' ? p.source : (p.source?.url || p.source?.repo || ''),
       installUrl: resolveMarketplacePluginUrl(p.source, owner, repo, ref, sub),
      })).filter(p => p.name && p.installUrl),
     },
    };
   }
   const chosen = marketJson.plugins.find(p => safeSlug(p.name) === wantSlug || String(p.name || '').toLowerCase() === wantPlugin.toLowerCase());
   if (!chosen) {
    const names = marketJson.plugins.map(p => p.name).filter(Boolean).slice(0, 40).join(', ');
    throw new Refusal(`Plugin "${wantPlugin}" not found in marketplace "${marketJson.name || repo}". Available: ${names}`);
   }
   const nextUrl = resolveMarketplacePluginUrl(chosen.source, owner, repo, ref, sub);
   const nextHub = parseGithubRef(nextUrl);
   if (nextHub) return fetchFromGithub(nextHub, '');
   throw new Refusal(`Unsupported marketplace source for "${chosen.name}": ${String(chosen.source || '')}`);
  }
 }

 // If pointing to a manifest file itself, step up to plugin root
 let dir = sub;
 if (dir && /(?:^|\/)(?:\.(?:claude|cursor|codex)-plugin\/)?plugin\.json$/i.test(dir)) {
  dir = dir.replace(/\/?(?:\.(?:claude|cursor|codex)-plugin\/)?plugin\.json$/i, '');
 }
 const dirPrefix = dir ? `${dir}/` : '';
 let mine = blobs.filter(item => (!dir || item.path.startsWith(dirPrefix)) && !item.path.slice(dirPrefix.length).split('/').some(p => SKIP.has(p)));

 // If root has multiple nested plugins (e.g. plugins/foo/.claude-plugin/plugin.json), resolve by name or return marketplace picker
 const rootHasDirect = mine.some(item => {
  const rel = item.path.slice(dirPrefix.length);
  return /^(?:\.(?:claude|cursor|codex)-plugin\/)?plugin\.json$/i.test(rel)
   || /^skills\/[^/]+\/SKILL\.md$/i.test(rel)
   || /^commands\/[^/]+\.md$/i.test(rel)
   || /^hooks\/hooks\.json$/i.test(rel)
   || /^\.mcp\.json$/i.test(rel);
 });

 if (!rootHasDirect) {
  const nestedManifests = mine
   .map(item => item.path.slice(dirPrefix.length))
   .filter(rel => /(?:^|\/)(?:\.(?:claude|cursor|codex)-plugin\/)?plugin\.json$/i.test(rel))
   .map(rel => rel.replace(/\/?(?:\.(?:claude|cursor|codex)-plugin\/)?plugin\.json$/i, ''))
   .filter(Boolean);
  const uniqueDirs = [...new Set(nestedManifests)];
  if (uniqueDirs.length === 1) {
   dir = dir ? `${dir}/${uniqueDirs[0]}` : uniqueDirs[0];
   const nextPrefix = `${dir}/`;
   mine = blobs.filter(item => item.path.startsWith(nextPrefix) && !item.path.slice(nextPrefix.length).split('/').some(p => SKIP.has(p)));
  } else if (uniqueDirs.length > 1) {
   const wantSlug = safeSlug(wantPlugin);
   const matched = wantSlug ? uniqueDirs.find(d => safeSlug(path.posix.basename(d)) === wantSlug) : null;
   if (matched) {
    dir = dir ? `${dir}/${matched}` : matched;
    const nextPrefix = `${dir}/`;
    mine = blobs.filter(item => item.path.startsWith(nextPrefix) && !item.path.slice(nextPrefix.length).split('/').some(p => SKIP.has(p)));
   } else {
    return {
     marketplace: {
      name: repo,
      owner,
      source: `https://github.com/${owner}/${repo}`,
      plugins: uniqueDirs.map(d => ({
       name: path.posix.basename(d),
       displayName: path.posix.basename(d),
       description: d,
       version: '',
       source: `./${d}`,
       installUrl: `https://github.com/${owner}/${repo}/tree/${ref}/${dir ? `${dir}/${d}` : d}`,
      })),
     },
    };
   }
  }
 }

 const finalPrefix = dir ? `${dir}/` : '';
 if (!mine.length) throw new Refusal('No plugin files were found at this GitHub link.');
 if (mine.length > LIMIT.files) throw new Refusal(`This plugin has ${mine.length} files (max ${LIMIT.files}).`);
 const total = mine.reduce((sum, item) => sum + (item.size || 0), 0);
 if (total > LIMIT.bytes) throw new Refusal(`This plugin is too large (${Math.round(total / 1048576)} MB).`);

 const files = new Map();
 const queue = mine.slice();
 const worker = async () => {
  for (let item; (item = queue.shift());) {
   files.set(item.path.slice(finalPrefix.length), await httpGet(rawUrl(item.path), 'buffer'));
  }
 };
 await Promise.all(Array.from({ length: 6 }, worker));
 return {
  files,
  folder: path.posix.basename(dir) || repo,
  source: `https://github.com/${owner}/${repo}/tree/${ref}${dir ? `/${dir}` : ''}`,
  from: `${owner}/${repo}`,
 };
}

function resolveMarketplacePluginUrl(src, owner, repo, ref, baseSub) {
 if (!src) return '';
 if (typeof src === 'object') {
  if (src.url) return String(src.url);
  if (src.repo) return `https://github.com/${String(src.repo).replace(/^\/+/, '')}`;
  return '';
 }
 const s = String(src).trim();
 if (/^https?:\/\//i.test(s)) return s;
 if (s.startsWith('./') || s.startsWith('../') || !s.includes(':')) {
  const clean = path.posix.normalize(path.posix.join(baseSub || '', s)).replace(/^\/+/, '');
  return `https://github.com/${owner}/${repo}/tree/${ref}/${clean}`;
 }
 return s;
}

// ---- Deep Bundle Inspection (Manifest, Skills, Commands, Agents, Rules, Bundled MCP Servers)

function replaceRootVars(value, rootDir) {
 if (!rootDir) return value;
 const norm = String(rootDir);
 const repl = str => String(str).replace(/\$\{(?:CLAUDE_PLUGIN_ROOT|PLUGIN_ROOT|CURSOR_PLUGIN_ROOT)\}/g, norm);
 if (typeof value === 'string') return repl(value);
 if (Array.isArray(value)) return value.map(v => replaceRootVars(v, rootDir));
 if (value && typeof value === 'object') {
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = replaceRootVars(v, rootDir);
  return out;
 }
 return value;
}

// Safely resolves a relative path inside the plugin bundle (never escaping bundle root).
function resolveBundleRel(raw) {
 if (typeof raw !== 'string') return '';
 const trimmed = raw.trim().replace(/\\/g, '/').replace(/^\.\/+/, '');
 if (!trimmed || trimmed.startsWith('/') || /^[a-zA-Z]:/.test(trimmed)) return '';
 const norm = path.posix.normalize(trimmed);
 if (!norm || norm === '.' || norm === '..' || norm.startsWith('../')) return '';
 return norm;
}

const HOOK_LIMIT = { events: 50, handlers: 100 };

// A plugin's hooks run by themselves on the user's computer, so they stay off until the user has allowed them: these very
// hooks, known by their contents. When they change (an update, a file edited in place) they are asked about again.
const hookDigestOf = hooks => hooks ? crypto.createHash('sha256').update(JSON.stringify(hooks)).digest('hex') : '';
// '' when it has none, 'allowed', 'off' (the user said no to these), or 'held' (the user has not been asked yet).
function hooksStateOf(choice, digest) {
 if (!digest) return '';
 if (!choice || choice.digest !== digest) return 'held';
 return choice.allowed === true ? 'allowed' : 'off';
}

// Parses Claude Code / Cursor / Codex plugin lifecycle hooks from default hooks/hooks.json and/or manifest.hooks.
// Bounded, path-safe, deduplicated, and fail-open on malformed JSON so broken hooks never break the rest of a plugin.
function extractPluginHooks(files, manifest, installDir) {
 const rawSources = [];
 const seenFiles = new Set();

 const addFile = rel => {
  const clean = resolveBundleRel(rel);
  if (!clean || seenFiles.has(clean) || !files.has(clean)) return;
  seenFiles.add(clean);
  const parsed = tryJson(files.get(clean).toString('utf8'));
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) rawSources.push({ rel: clean, data: parsed });
 };

 // Standard default hook locations in Claude Code / Codex / Cursor plugin bundles.
 addFile('hooks/hooks.json');
 addFile('hooks.json');

 // Manifest-declared hooks: relative file path, array of paths, or inline event map.
 const declared = manifest?.hooks;
 if (typeof declared === 'string') {
  addFile(declared);
 } else if (Array.isArray(declared)) {
  for (const item of declared) {
   if (typeof item === 'string') addFile(item);
  }
 } else if (declared && typeof declared === 'object') {
  rawSources.push({ rel: 'manifest.hooks', data: declared });
 }

 const merged = {};
 const seenHandlerKeys = new Set();
 let eventCount = 0;
 let handlerCount = 0;
 let firstFile = '';

 for (const src of rawSources) {
  const rootObj = src.data.hooks && typeof src.data.hooks === 'object' && !Array.isArray(src.data.hooks)
   ? src.data.hooks
   : src.data;
  for (const [eventName, rawGroups] of Object.entries(rootObj || {})) {
   if (!eventName || !Array.isArray(rawGroups)) continue;
   if (!merged[eventName] && eventCount >= HOOK_LIMIT.events) continue;
   for (const group of rawGroups) {
    if (!group || typeof group !== 'object') continue;
    // Support both standard `{ matcher?, hooks: [...] }` groups and shorthand direct handler objects `{ type, command }`.
    const list = Array.isArray(group.hooks)
     ? group.hooks
     : (typeof group.type === 'string' ? [group] : []);
    const cleanHandlers = [];
    const matcher = typeof group.matcher === 'string' && group.matcher.trim() ? group.matcher.trim() : undefined;
    for (const h of list) {
     if (handlerCount >= HOOK_LIMIT.handlers) break;
     if (!h || typeof h !== 'object' || typeof h.type !== 'string' || !h.type.trim()) continue;
     const expanded = installDir ? replaceRootVars(h, installDir) : { ...h };
     const dedupeKey = `${eventName}|${matcher || ''}|${JSON.stringify(expanded)}`;
     if (seenHandlerKeys.has(dedupeKey)) continue;
     seenHandlerKeys.add(dedupeKey);
     cleanHandlers.push(expanded);
     handlerCount++;
    }
    if (!cleanHandlers.length) continue;
    if (!merged[eventName]) { merged[eventName] = []; eventCount++; }
    merged[eventName].push(matcher ? { matcher, hooks: cleanHandlers } : { hooks: cleanHandlers });
    if (!firstFile && src.rel !== 'manifest.hooks') firstFile = src.rel;
   }
  }
 }

 const hookEvents = Object.keys(merged).sort();
 return {
  hooks: hookEvents.length ? merged : null,
  hookCount: handlerCount,
  hookEvents,
  hooksFile: firstFile,
  hookDigest: hookEvents.length ? hookDigestOf(merged) : '',
 };
}

function inspectBundle(files, { fallbackName = 'plugin', installDir = '', source = '', from = '', starterId = '' } = {}) {
 const manifestInfo = findManifestInMap(files);
 const manifest = manifestInfo?.data || {};
 const format = manifestInfo?.format || 'bundle';

 const rawName = String(manifest.name || fallbackName || 'plugin').trim();
 const id = safeSlug(rawName) || safeSlug(fallbackName) || 'plugin';
 const displayName = String(manifest.displayName || manifest.title || manifest.name || fallbackName || id).trim();
 const version = String(manifest.version || '').trim();
 const description = String(manifest.description || '').replace(/\s+/g, ' ').trim().slice(0, 400);
 const author = typeof manifest.author === 'string'
  ? manifest.author.trim()
  : String(manifest.author?.name || '').trim();
 const homepage = String(manifest.homepage || manifest.repository?.url || (typeof manifest.repository === 'string' ? manifest.repository : '') || '').trim();

 // Helper to normalize relative subpaths from manifest overrides
 const dirPrefixOf = (prop, def) => {
  const raw = typeof manifest[prop] === 'string' ? manifest[prop] : def;
  const clean = String(raw || def).replace(/^\.\/+/, '').replace(/\/+$/, '');
  return clean ? `${clean}/` : '';
 };

 const skillsPrefix = dirPrefixOf('skills', 'skills');
 const commandsPrefix = dirPrefixOf('commands', 'commands');
 const agentsPrefix = dirPrefixOf('agents', 'agents');
 const rulesPrefix = dirPrefixOf('rules', 'rules');

 const skills = [];
 const commands = [];
 const agents = [];
 const rules = [];
 const scripts = [];
 const mcpSpecs = [];
 const seenSkillNames = new Set();

 const keys = [...files.keys()].sort();
 for (const rel of keys) {
  if (RUNS.test(rel) || /(?:^|\/)scripts\//.test(rel)) scripts.push(rel);

  // 1. Skills: skills/<folder>/SKILL.md (or root SKILL.md if single-skill bundle)
  if (path.posix.basename(rel) === 'SKILL.md' && (rel === 'SKILL.md' || rel.startsWith(skillsPrefix))) {
   const folderName = path.posix.basename(path.posix.dirname(rel));
   const dirRel = path.posix.dirname(rel) === '.' ? '' : path.posix.dirname(rel);
   const text = files.get(rel).toString('utf8');
   const desc = describeSkill(text, folderName === '.' ? id : folderName);
   if (desc) {
    const policyRel = dirRel ? `${dirRel}/agents/openai.yaml` : 'agents/openai.yaml';
    const policyText = files.has(policyRel) ? files.get(policyRel).toString('utf8') : '';
    const slug = safeSlug(desc.name) || safeSlug(folderName) || id;
    if (!seenSkillNames.has(slug)) {
     seenSkillNames.add(slug);
     skills.push({
      name: slug,
      description: desc.description,
      disableModelInvocation: !!desc.disableModelInvocation || (!!policyText && codexImplicitDisabled(policyText)),
      relPath: rel,
      dirRel,
     });
    }
   }
  }

  // 2. Slash Commands: commands/*.md
  if (rel.startsWith(commandsPrefix) && /\.md$/i.test(rel) && !path.posix.basename(rel).startsWith('_')) {
   const base = path.posix.basename(rel, path.extname(rel));
   const slug = safeSlug(base);
   if (slug) {
    const text = files.get(rel).toString('utf8');
    const { head, body } = stripFrontmatter(text);
    const desc = String(head.description || firstSentence(body) || `Slash command /${slug} from ${displayName}`).slice(0, 300);
    commands.push({
     name: slug,
     description: desc,
     argumentHint: String(head['argument-hint'] || head.argumentHint || '').trim(),
     disableModelInvocation: isModelInvocationDisabled(head),
     relPath: rel,
    });
   }
  }

  // 3. Agents: agents/*.md
  if (rel.startsWith(agentsPrefix) && /\.md$/i.test(rel) && !path.posix.basename(rel).startsWith('_')) {
   const base = path.posix.basename(rel, path.extname(rel));
   const slug = safeSlug(base);
   if (slug) {
    const text = files.get(rel).toString('utf8');
    const { head, body } = stripFrontmatter(text);
    const desc = String(head.description || firstSentence(body) || `Agent role ${slug} from ${displayName}`).slice(0, 300);
    agents.push({ name: slug, description: desc, disableModelInvocation: isModelInvocationDisabled(head), relPath: rel });
   }
  }

  // 4. Rules: rules/*.md or rules/*.mdc
  if (rel.startsWith(rulesPrefix) && /\.(?:md|mdc)$/i.test(rel) && !path.posix.basename(rel).startsWith('_')) {
   const text = files.get(rel).toString('utf8');
   const { head, body } = stripFrontmatter(text);
   if (body) {
    rules.push({
     name: path.posix.basename(rel, path.extname(rel)),
     description: String(head.description || firstSentence(body)).slice(0, 220),
     relPath: rel,
     body: body.slice(0, LIMIT.ruleChars),
    });
   }
  }
 }

 // 5. Bundled MCP Servers (.mcp.json and/or manifest.mcpServers)
 const mcpRawObjects = [];
 if (files.has('.mcp.json')) {
  const parsed = tryJson(files.get('.mcp.json').toString('utf8'));
  if (parsed) mcpRawObjects.push(parsed);
 }
 if (typeof manifest.mcpServers === 'string') {
  const rel = manifest.mcpServers.replace(/^\.\/+/, '');
  if (rel !== '.mcp.json' && files.has(rel)) {
   const parsed = tryJson(files.get(rel).toString('utf8'));
   if (parsed) mcpRawObjects.push(parsed);
  }
 } else if (manifest.mcpServers && typeof manifest.mcpServers === 'object') {
  mcpRawObjects.push({ mcpServers: manifest.mcpServers });
 }

 const seenMcpNames = new Set();
 for (const obj of mcpRawObjects) {
  const replaced = installDir ? replaceRootVars(obj, installDir) : obj;
  const parsed = MCP.parseInput(JSON.stringify(replaced));
  for (const srv of parsed?.servers || []) {
   const k = srv.name.toLowerCase();
   if (seenMcpNames.has(k)) continue;
   seenMcpNames.add(k);
   mcpSpecs.push(srv);
  }
 }

 // 6. Lifecycle Hooks (hooks/hooks.json and/or manifest.hooks)
 const { hooks, hookCount, hookEvents, hooksFile, hookDigest } = extractPluginHooks(files, manifest, installDir);

 const componentTotal = skills.length + commands.length + agents.length + rules.length + mcpSpecs.length + hookCount;
 if (!manifestInfo && componentTotal === 0) {
  throw new Refusal('No plugin manifest (plugin.json) or plugin components (skills, commands, rules, hooks, .mcp.json) were found here.');
 }

 // Build up to 3 fanned preview pages for the SkillCard-style PluginCard
 const pages = [];
 if (manifestInfo) {
  pages.push({ title: manifestInfo.file, text: files.get(manifestInfo.file).toString('utf8').slice(0, 380), name: displayName });
 }
 if (skills[0] && files.has(skills[0].relPath)) {
  pages.push({ title: skills[0].relPath, text: files.get(skills[0].relPath).toString('utf8').slice(0, 380), name: skills[0].name });
 } else if (commands[0] && files.has(commands[0].relPath)) {
  pages.push({ title: commands[0].relPath, text: files.get(commands[0].relPath).toString('utf8').slice(0, 380), name: `/${commands[0].name}` });
 }
 if (mcpSpecs.length && files.has('.mcp.json')) {
  pages.push({ title: '.mcp.json', text: files.get('.mcp.json').toString('utf8').slice(0, 380), name: `${mcpSpecs.length} MCP` });
 } else if (hooksFile && files.has(hooksFile)) {
  pages.push({ title: hooksFile, text: files.get(hooksFile).toString('utf8').slice(0, 380), name: `${hookCount} hooks` });
 } else if (rules[0] && files.has(rules[0].relPath)) {
  pages.push({ title: rules[0].relPath, text: files.get(rules[0].relPath).toString('utf8').slice(0, 380), name: rules[0].name });
 } else if (commands[0] && pages.length < 2 && files.has(commands[0].relPath)) {
  pages.push({ title: commands[0].relPath, text: files.get(commands[0].relPath).toString('utf8').slice(0, 380), name: `/${commands[0].name}` });
 }
 if (!pages.length) {
  const firstText = keys.find(k => PAGE_TEXT.test(k));
  if (firstText) pages.push({ title: firstText, text: files.get(firstText).toString('utf8').slice(0, 380), name: displayName });
 }

 return {
  id,
  name: rawName,
  displayName,
  version,
  description: description || firstSentence(skills[0]?.description || commands[0]?.description || rules[0]?.description || ''),
  author,
  homepage,
  format,
  source,
  from,
  starterId,
  skills,
  commands,
  agents,
  rules,
  hooks,
  hookCount,
  hookEvents,
  hookDigest,
  mcpServers: mcpSpecs,
  scripts,
  fileCount: keys.length,
  pages: pages.slice(0, 3),
 };
}

// ---- Plugin Manager

class PluginManager {
 constructor({ pluginsDir = null, registryFile = null, getMcpManager = null, onChange = null, onSkillsChange = null } = {}) {
  this.pluginsDir = pluginsDir || defaultPluginsDir();
  this.registryFile = registryFile || defaultRegistryFile();
  this.getMcpManager = getMcpManager;
  this.onChange = onChange;
  this.onSkillsChange = onSkillsChange;
  this.entries = [];
  this.staged = new Map();
  this.loaded = false;
 }

 ensureLoaded() {
  if (this.loaded) return;
  this.loadFromDisk();
 }

 loadFromDisk() {
  this.loaded = true;
  const raw = readJsonSafe(this.registryFile);
  if (raw && Array.isArray(raw.plugins)) {
   this.entries = raw.plugins
    .filter(p => p && p.id && fs.existsSync(this.dirOf(p.id)))
    .map(p => ({
     id: safeSlug(p.id),
     name: String(p.name || p.id),
     displayName: String(p.displayName || p.name || p.id),
     version: String(p.version || ''),
     description: String(p.description || ''),
     author: String(p.author || ''),
     homepage: String(p.homepage || ''),
     format: String(p.format || 'open'),
     source: String(p.source || ''),
     from: String(p.from || ''),
     starterId: String(p.starterId || ''),
     enabled: p.enabled !== false,
     installedAt: Number(p.installedAt) || Date.now(),
     updatedAt: Number(p.updatedAt) || Date.now(),
     // Absent for a plugin put in before hooks ran at all: its hooks are held until the user is asked.
     hookChoice: p.hookChoice && typeof p.hookChoice === 'object' && p.hookChoice.digest
      ? { digest: String(p.hookChoice.digest), allowed: p.hookChoice.allowed === true } : null,
    }));
  } else {
   this.entries = [];
  }
 }

 saveToDisk() {
  writeJsonAtomic(this.registryFile, { version: 1, plugins: this.entries });
 }

 dirOf(id) {
  return path.join(this.pluginsDir, safeSlug(id));
 }

 inspectInstalled(entry) {
  const dir = this.dirOf(entry.id);
  try {
   const files = walkLocalDir(dir);
   const info = inspectBundle(files, {
    fallbackName: entry.name || entry.id,
    installDir: dir,
    source: entry.source,
    from: entry.from,
    starterId: entry.starterId,
   });
   return {
    ...info,
    id: entry.id,
    displayName: entry.displayName || info.displayName,
    enabled: entry.enabled,
    hooksState: hooksStateOf(entry.hookChoice, info.hookDigest),
    installedAt: entry.installedAt,
    updatedAt: entry.updatedAt,
    dir,
   };
  } catch {
   return {
    ...entry,
    dir,
    skills: [],
    commands: [],
    agents: [],
    rules: [],
    hooks: null,
    hookCount: 0,
    hookEvents: [],
    hookDigest: '',
    hooksState: '',
    mcpServers: [],
    scripts: [],
    fileCount: 0,
    pages: [],
   };
  }
 }

 snapshot() {
  this.ensureLoaded();
  const installed = this.entries.map(e => this.inspectInstalled(e));
  const installedIds = new Set(installed.map(p => p.starterId || p.id));
  const starters = STARTERS.map(s => ({
   id: s.id,
   name: s.name,
   version: s.version,
   author: s.author,
   category: s.category,
   icon: s.icon || '',
   light: s.light || '',
   dark: s.dark || '',
   descKey: s.descKey,
   description: s.description,
   installed: installedIds.has(s.id),
   counts: this.starterCounts(s),
  }));
  return {
   dir: this.pluginsDir,
   plugins: installed,
   starters,
  };
 }

 starterCounts(starter) {
  const files = new Map(Object.entries(starter.files).map(([k, v]) => [k, Buffer.from(v, 'utf8')]));
  const info = inspectBundle(files, { fallbackName: starter.id, starterId: starter.id });
  return {
   skills: info.skills.length,
   commands: info.commands.length,
   agents: info.agents.length,
   rules: info.rules.length,
   mcp: info.mcpServers.length,
  };
 }

 emitChange() {
  this.onChange?.(this.snapshot());
  this.onSkillsChange?.();
 }

 // Hook for desktop/skills.js: returns every skill, slash command & agent role from all ENABLED plugins!
 enabledSkillEntries() {
  this.ensureLoaded();
  const out = [];
  for (const entry of this.entries) {
   if (!entry.enabled) continue;
   const info = this.inspectInstalled(entry);
   for (const sk of info.skills) {
    const file = path.join(info.dir, ...sk.relPath.split('/'));
    const dir = sk.dirRel ? path.join(info.dir, ...sk.dirRel.split('/')) : info.dir;
    out.push({
     name: sk.name,
     description: sk.description,
     compatibility: '',
     license: '',
     dir,
     file,
     scripts: info.scripts.some(s => !sk.dirRel || s.startsWith(`${sk.dirRel}/`)),
     source: entry.source || `plugin:${entry.id}`,
     from: `plugin:${entry.id}`,
     pluginId: entry.id,
     isCommand: false,
     disableModelInvocation: !!sk.disableModelInvocation,
    });
   }
   for (const cmd of info.commands) {
    const file = path.join(info.dir, ...cmd.relPath.split('/'));
    out.push({
     name: cmd.name,
     description: cmd.argumentHint ? `${cmd.description} (${cmd.argumentHint})` : cmd.description,
     compatibility: '',
     license: '',
     dir: info.dir,
     file,
     scripts: false,
     source: entry.source || `plugin:${entry.id}`,
     from: `plugin:${entry.id}`,
     pluginId: entry.id,
     isCommand: true,
     disableModelInvocation: !!cmd.disableModelInvocation,
    });
   }
   for (const ag of info.agents) {
    const file = path.join(info.dir, ...ag.relPath.split('/'));
    out.push({
     name: ag.name,
     description: ag.description,
     compatibility: '',
     license: '',
     dir: info.dir,
     file,
     scripts: false,
     source: entry.source || `plugin:${entry.id}`,
     from: `plugin:${entry.id}`,
     pluginId: entry.id,
     isCommand: true,
     disableModelInvocation: !!ag.disableModelInvocation,
    });
   }
  }
  return out;
 }

 // Stage a plugin from starter:<id>, GitHub URL / owner/repo, .zip URL, local folder, or local .zip
 async prepare(sourceInput, wantPlugin = '') {
  this.ensureLoaded();
  try {
   const raw = String(sourceInput || '').trim();
   if (!raw) throw new Refusal('Provide a GitHub repository URL, owner/repo, .zip archive, or local folder path.');

   let bundle = null;

   // 1. Curated built-in starter pack
   if (raw.startsWith('starter:')) {
    const sid = raw.slice('starter:'.length).trim();
    const starter = STARTERS.find(s => s.id === sid);
    if (!starter) throw new Refusal(`Starter plugin "${sid}" was not found.`);
    const files = new Map(Object.entries(starter.files).map(([k, v]) => [k, Buffer.from(v, 'utf8')]));
    bundle = { files, folder: starter.id, source: raw, from: 'OpenGhost', starterId: starter.id };
   } else if (fs.existsSync(raw)) {
    // 2. Local folder or local .zip archive
    const st = fs.statSync(raw);
    if (st.isDirectory()) {
     const files = walkLocalDir(raw);
     const market = findMarketplaceInMap(files);
     if (market && !wantPlugin) {
      return {
       marketplace: {
        name: String(market.data.name || path.basename(raw)),
        owner: typeof market.data.owner === 'string' ? market.data.owner : (market.data.owner?.name || ''),
        source: raw,
        plugins: market.data.plugins.map(p => ({
         name: String(p.name || ''),
         displayName: String(p.displayName || p.name || ''),
         description: String(p.description || ''),
         version: String(p.version || ''),
         source: typeof p.source === 'string' ? p.source : '',
         installUrl: typeof p.source === 'string' && !/^https?:\/\//i.test(p.source) ? path.resolve(raw, p.source) : String(p.source || ''),
        })).filter(p => p.name && p.installUrl),
       },
      };
     }
     bundle = { files, folder: path.basename(raw), source: raw, from: path.basename(raw) };
    } else if (/\.zip$/i.test(raw)) {
     const entries = stripSingleTopFolder(unzipBuffer(fs.readFileSync(raw)));
     bundle = { files: entries, folder: path.basename(raw, path.extname(raw)), source: raw, from: path.basename(raw) };
    } else {
     throw new Refusal('Choose a plugin folder or a .zip archive.');
    }
   } else {
    // 3. GitHub repo/tree/shorthand or remote .zip URL
    const hub = parseGithubRef(raw);
    const isZipUrl = /^https?:\/\/.+\.zip(?:[?#]|$)/i.test(raw);
    if (hub && !isZipUrl) {
     const res = await fetchFromGithub(hub, wantPlugin);
     if (res.marketplace) return res;
     bundle = res;
    } else if (/^https?:\/\//i.test(raw)) {
     const data = await httpGet(raw, 'buffer');
     if (data.length < 4 || data.readUInt32LE(0) !== 0x04034b50) {
      throw new Refusal('This URL is not a GitHub repository or a .zip plugin archive.');
     }
     const entries = stripSingleTopFolder(unzipBuffer(data));
     const host = (() => { try { return new URL(raw).host; } catch { return ''; } })();
     const fallback = path.posix.basename(new URL(raw).pathname).replace(/\.zip$/i, '') || 'plugin';
     bundle = { files: entries, folder: fallback, source: raw, from: host };
    } else {
     throw new Refusal('Could not recognize that source. Paste a GitHub URL (or owner/repo), a .zip link, or pick a local folder.');
    }
   }

   const preview = inspectBundle(bundle.files, {
    fallbackName: bundle.folder,
    installDir: this.dirOf(safeSlug(bundle.folder) || 'plugin'),
    source: bundle.source,
    from: bundle.from,
    starterId: bundle.starterId || '',
   });
   const finalTarget = this.dirOf(preview.id);
   // Re-inspect with exact finalTarget so ${CLAUDE_PLUGIN_ROOT} reflects final path accurately
   const finalPreview = inspectBundle(bundle.files, {
    fallbackName: bundle.folder,
    installDir: finalTarget,
    source: bundle.source,
    from: bundle.from,
    starterId: bundle.starterId || '',
   });

   fs.mkdirSync(this.pluginsDir, { recursive: true });
   const fresh = path.join(this.pluginsDir, `.staging.${finalPreview.id}.${process.pid}.${Date.now()}`);
   fs.mkdirSync(fresh, { recursive: true });
   for (const [rel, data] of bundle.files) {
    const dest = path.resolve(fresh, rel);
    if (!within(dest, fresh)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
   }

   const existing = this.entries.find(e => e.id === finalPreview.id);
   const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
   const timer = setTimeout(() => this.discard(token), STAGED_FOR);
   timer.unref?.();
   this.staged.set(token, { fresh, target: finalTarget, preview: finalPreview, updated: !!existing, timer });

   return {
    token,
    plugin: {
     ...finalPreview,
     updated: !!existing,
    },
   };
  } catch (err) {
   if (err instanceof Refusal) return { error: err.message };
   return { error: `Could not load plugin: ${err.message}` };
  }
 }

 // `allowHooks`: the user saw the hooks' commands and agreed to them (the card in the chat). Without it they are held.
 async commit(token, { secretsByServer = {}, connectMcp = true, allowHooks = false } = {}) {
  this.ensureLoaded();
  const staged = this.staged.get(token);
  if (!staged) return { error: 'This plugin installation expired. Please try again.' };
  this.staged.delete(token);
  clearTimeout(staged.timer);

  const { fresh, target, preview, updated } = staged;
  try {
   fs.mkdirSync(this.pluginsDir, { recursive: true });
   if (fs.existsSync(target)) {
    const old = path.join(this.pluginsDir, `.old.${preview.id}.${Date.now()}`);
    fs.renameSync(target, old);
    fs.renameSync(fresh, target);
    fs.rmSync(old, { recursive: true, force: true });
   } else {
    fs.renameSync(fresh, target);
   }

   const now = Date.now();
   const prev = this.entries.find(e => e.id === preview.id);
   const record = {
    id: preview.id,
    name: preview.name,
    displayName: preview.displayName,
    version: preview.version,
    description: preview.description,
    author: preview.author,
    homepage: preview.homepage,
    format: preview.format,
    source: preview.source,
    from: preview.from,
    starterId: preview.starterId || '',
    enabled: true,
    installedAt: prev?.installedAt || now,
    updatedAt: now,
    // A yes is never carried over by an update, as the scripts the hooks run may be new; a no to the same hooks is.
    hookChoice: !preview.hookDigest ? null
     : allowHooks === true ? { digest: preview.hookDigest, allowed: true }
     : prev?.hookChoice?.digest === preview.hookDigest && !prev.hookChoice.allowed ? prev.hookChoice
     : null,
   };
   if (prev) {
    const idx = this.entries.findIndex(e => e.id === preview.id);
    this.entries[idx] = record;
   } else {
    this.entries.push(record);
   }
   this.saveToDisk();

   // Wire bundled MCP servers cleanly via McpManager!
   const mcpResults = [];
   const mcpMgr = this.getMcpManager?.();
   if (mcpMgr && preview.mcpServers.length) {
    for (const srv of preview.mcpServers) {
     const extra = secretsByServer[srv.name] || {};
     const mergedEnv = { ...(srv.env || {}), ...(extra.env || {}) };
     const mergedHeaders = { ...(srv.headers || {}), ...(extra.headers || {}) };
     const res = await mcpMgr.addServer({
      ...srv,
      env: mergedEnv,
      headers: mergedHeaders,
      pluginId: preview.id,
      enabled: true,
      replaceExisting: true,
     }, { connectNow: connectMcp });
     mcpResults.push({ name: srv.name, ok: !!res?.ok, connected: !!res?.connected, authRequired: !!res?.authRequired, error: res?.connectError || res?.error || '' });
    }
   }

   this.emitChange();
   return {
    ok: true,
    updated,
    plugin: this.inspectInstalled(record),
    mcpResults,
   };
  } catch (err) {
   try { fs.rmSync(fresh, { recursive: true, force: true }); } catch {}
   return { error: `Could not install plugin: ${err.message}` };
  }
 }

 discard(token) {
  const staged = this.staged.get(token);
  if (!staged) return false;
  this.staged.delete(token);
  clearTimeout(staged.timer);
  try { fs.rmSync(staged.fresh, { recursive: true, force: true }); } catch {}
  return true;
 }

 // Instant 1-click install (used for built-in starter packs & Settings marketplace buttons)
 async installDirect(sourceInput, { name = '', secretsByServer = {}, connectMcp = true } = {}) {
  const ready = await this.prepare(sourceInput, name);
  if (!ready.token) return ready;
  return this.commit(ready.token, { secretsByServer, connectMcp });
 }

 async toggle(id, enabled) {
  this.ensureLoaded();
  const entry = this.entries.find(e => e.id === id);
  if (!entry) return { ok: false, error: 'Plugin not found' };
  entry.enabled = !!enabled;
  entry.updatedAt = Date.now();
  this.saveToDisk();
  const mcpMgr = this.getMcpManager?.();
  if (mcpMgr) await mcpMgr.setPluginServersEnabled(entry.id, entry.enabled);
  this.emitChange();
  return { ok: true, plugin: this.inspectInstalled(entry) };
 }

 // The user's word on a plugin's hooks, for the hooks they were shown (`digest`): if the plugin has changed since,
 // nothing is allowed and they are asked again.
 setHooks(id, digest, allowed) {
  this.ensureLoaded();
  const entry = this.entries.find(e => e.id === id);
  if (!entry) return { ok: false, error: 'Plugin not found' };
  const now = this.inspectInstalled(entry);
  const same = !!now.hookDigest && now.hookDigest === digest;
  if (same) {
   entry.hookChoice = { digest, allowed: allowed === true };
   this.saveToDisk();
  }
  this.emitChange();
  return same ? { ok: true, plugin: this.inspectInstalled(entry) } : { ok: false, error: 'The hooks of this plugin have changed' };
 }

 remove(id) {
  this.ensureLoaded();
  const entry = this.entries.find(e => e.id === id);
  if (!entry) return { ok: false, error: 'Plugin not found' };
  const mcpMgr = this.getMcpManager?.();
  if (mcpMgr) mcpMgr.removePluginServers(entry.id);
  try { fs.rmSync(this.dirOf(entry.id), { recursive: true, force: true }); } catch {}
  this.entries = this.entries.filter(e => e.id !== entry.id);
  this.saveToDisk();
  this.emitChange();
  return { ok: true, removed: entry.displayName || entry.name };
 }

 cleanupStaged() {
  for (const token of [...this.staged.keys()]) this.discard(token);
 }
}

// ---- Electron Main-Process Integration

let manager = null;

function setup({ fromApp, getMcpManager, changed, skillsChanged } = {}) {
 const { app, dialog, ipcMain, shell } = require('electron');
 const Skills = require('./skills');
 manager = new PluginManager({
  pluginsDir: defaultPluginsDir(),
  registryFile: defaultRegistryFile(),
  getMcpManager,
  onChange: snap => changed?.(snap),
  onSkillsChange: () => skillsChanged?.(),
 });

 // Plug directly into OpenGhost's Skills discovery so plugin skills, /commands & agent roles just work!
 Skills.setPluginProvider(() => manager.enabledSkillEntries());

 ipcMain.handle('plugins:list', event => fromApp(event) ? manager.snapshot() : { dir: '', plugins: [], starters: [] });
 ipcMain.handle('plugins:prepare', (event, source, name) => fromApp(event) ? manager.prepare(source, name) : { error: 'Not allowed' });
 ipcMain.handle('plugins:commit', (event, token, opts) => fromApp(event) ? manager.commit(token, opts || {}) : { error: 'Not allowed' });
 ipcMain.handle('plugins:discard', (event, token) => fromApp(event) ? manager.discard(token) : false);
 ipcMain.handle('plugins:install', (event, source, opts) => fromApp(event) ? manager.installDirect(source, opts || {}) : { error: 'Not allowed' });
 ipcMain.handle('plugins:toggle', (event, id, enabled) => fromApp(event) ? manager.toggle(id, enabled) : { ok: false, error: 'Not allowed' });
 ipcMain.handle('plugins:set-hooks', (event, id, digest, allowed) => fromApp(event) ? manager.setHooks(id, digest, allowed) : { ok: false, error: 'Not allowed' });
 ipcMain.handle('plugins:remove', (event, id) => fromApp(event) ? manager.remove(id) : { ok: false, error: 'Not allowed' });
 ipcMain.handle('plugins:pick-local', async (event, kind = 'folder') => {
  if (!fromApp(event)) return '';
  const win = event.sender ? require('electron').BrowserWindow.fromWebContents(event.sender) : null;
  const properties = process.platform === 'darwin'
   ? ['openDirectory', 'openFile']
   : kind === 'zip' ? ['openFile'] : ['openDirectory'];
  const res = await dialog.showOpenDialog(win || undefined, {
   properties,
   filters: [{ name: 'Plugin Archive', extensions: ['zip'] }],
  });
  return res.canceled || !res.filePaths?.length ? '' : res.filePaths[0];
 });
 ipcMain.handle('plugins:open-folder', (event, id) => {
  if (!fromApp(event)) return false;
  manager.ensureLoaded();
  const target = id ? manager.dirOf(id) : manager.pluginsDir;
  fs.mkdirSync(manager.pluginsDir, { recursive: true });
  shell.openPath(fs.existsSync(target) ? target : manager.pluginsDir);
  return true;
 });

 app.on('will-quit', () => manager?.cleanupStaged());
}

function load() {
 manager?.loadFromDisk();
}

module.exports = {
 setup,
 load,
 PluginManager,
 STARTERS,
 inspectBundle,
 parseGithubRef,
 replaceRootVars,
};
