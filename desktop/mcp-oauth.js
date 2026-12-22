'use strict';

// MCP OAuth 2.1 Browser Authorization Flow (zero external dependencies):
// - RFC 9728 Protected Resource Metadata (WWW-Authenticate resource_metadata + well-known)
// - RFC 8414 Authorization Server Metadata + OIDC Discovery + MCP 2025-03-26 fallback
// - RFC 7591 Dynamic Client Registration (DCR)
// - OAuth 2.1 Authorization Code + PKCE (S256) + CSRF state + RFC 8707 resource indicator
// - Ephemeral local loopback callback server (127.0.0.1:0) with OpenGhost callback page
// - Automatic silent refresh_token renewal

const crypto = require('node:crypto');
const http = require('node:http');

const LOGIN_TIMEOUT = 5 * 60 * 1000;
const LINGER_TIME = 90 * 1000;
const DISCOVERY_TIMEOUT = 15 * 1000;

const base64url = buf => Buffer.from(buf).toString('base64url');
const escHtml = text => String(text ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---- OpenGhost-branded browser callback landing page (matches desktop/chatgpt.js)

const GHOST = '<svg viewBox="-1 -1 60 62" aria-hidden="true"><path fill="#0f0f0f" d="M0 29A29 29 0 0 1 58 29L58 57A2.5 2.5 0 0 1 53 57A6 6 0 0 0 41 57A3 3 0 0 1 35 57A6 6 0 0 0 23 57A3 3 0 0 1 17 57A6 6 0 0 0 5 57A2.5 2.5 0 0 1 0 57Z"/><ellipse fill="#fff" cx="17" cy="29.5" rx="3.8" ry="4.1"/><ellipse fill="#fff" cx="41" cy="29.5" rx="3.8" ry="4.1"/></svg>';
const SIGNS = {
 ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 12.6l3.6 3.6 7.4-8.2"/></svg>',
 bad: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 7.5l9 9M16.5 7.5l-9 9"/></svg>',
};

function callbackPage(title, text, { sign = 'ok', button = '' } = {}) {
 return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escHtml(title)}</title><style>
  *{box-sizing:border-box}html{color-scheme:dark;background:#000}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;font:500 15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
  main{width:min(100%,400px);padding:30px 32px 32px;border-radius:28px;background:#fff;color:#0f0f0f;text-align:center;animation:in .6s cubic-bezier(.32,.72,0,1) both}
  .brand{display:flex;align-items:center;justify-content:center;gap:9px;font-size:15px;font-weight:650;letter-spacing:-.01em}
  .brand svg{width:19px;height:20px}
  .sign{display:grid;place-items:center;width:72px;height:72px;margin:30px auto 22px;border-radius:50%;background:#e4f5e9;animation:pop .7s cubic-bezier(.34,1.4,.64,1) .12s both}
  .sign svg{width:34px;height:34px;fill:none;stroke:#23a559;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:24;stroke-dashoffset:24;animation:draw .5s cubic-bezier(.32,.72,0,1) .45s forwards}
  .sign.bad{background:#fbe9e7}.sign.bad svg{stroke:#d5483c}
  h1{margin:0 0 8px;font-size:23px;line-height:1.25;font-weight:680;letter-spacing:-.02em}
  p{margin:0;color:rgba(0,0,0,.56)}
  a{display:block;margin-top:28px;padding:13px 20px;border-radius:999px;background:#0f0f0f;color:#fff;font-weight:620;text-decoration:none;transition:transform .35s cubic-bezier(.34,1.4,.64,1),background-color .2s ease}
  a:hover{background:#262626}a:active{transform:scale(.97)}a:focus-visible{outline:2px solid #23a559;outline-offset:3px}
  @keyframes in{from{opacity:0;transform:translateY(10px) scale(.98)}}@keyframes pop{from{opacity:0;transform:scale(.6)}}@keyframes draw{to{stroke-dashoffset:0}}
  @media (prefers-reduced-motion:reduce){main,.sign,.sign svg{animation:none}.sign svg{stroke-dashoffset:0}}
 </style><main><div class="brand">${GHOST}<span>OpenGhost</span></div><div class="sign ${sign}">${SIGNS[sign]}</div><h1>${escHtml(title)}</h1><p>${escHtml(text)}</p>${button ? `<a href="/open">${escHtml(button)}</a>` : ''}</main>`;
}

// ---- WWW-Authenticate parser (RFC 9728 / RFC 6750)

function parseWwwAuthenticate(header) {
 const raw = String(header || '').trim();
 if (!raw) return {};
 const out = {};
 const paramRe = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"\\]*(?:\\.[^"\\]*)*)"|([^\s,]+))/g;
 let m;
 while ((m = paramRe.exec(raw)) !== null) {
  const key = m[1].toLowerCase();
  const val = (m[2] !== undefined ? m[2].replace(/\\"/g, '"') : m[3] || '').trim();
  if (key && !(key in out)) out[key] = val;
 }
 return {
  resourceMetadataUrl: out.resource_metadata || '',
  scope: out.scope || '',
  error: out.error || '',
  errorDescription: out.error_description || '',
 };
}

function isSafeAuthUrl(rawUrl) {
 try {
  const u = new URL(rawUrl);
  if (u.protocol === 'https:') return true;
  if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]')) return true;
  return false;
 } catch {
  return false;
 }
}

async function fetchJsonQuiet(url, signal) {
 if (!url || !isSafeAuthUrl(url)) return null;
 const ctrl = new AbortController();
 const timer = setTimeout(() => ctrl.abort(), DISCOVERY_TIMEOUT);
 const onAbort = () => ctrl.abort();
 if (signal) {
  if (signal.aborted) { clearTimeout(timer); return null; }
  signal.addEventListener('abort', onAbort, { once: true });
 }
 try {
  const res = await fetch(url, {
   method: 'GET',
   headers: { Accept: 'application/json', 'MCP-Protocol-Version': '2025-06-18' },
   signal: ctrl.signal,
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return data && typeof data === 'object' ? data : null;
 } catch {
  return null;
 } finally {
  clearTimeout(timer);
  if (signal) signal.removeEventListener('abort', onAbort);
 }
}

function canonicalResource(serverUrl) {
 const u = new URL(serverUrl);
 u.hash = '';
 u.search = '';
 return u.href.replace(/\/+$/, '') || u.origin;
}

// ---- RFC 9728 + RFC 8414 + OIDC Discovery

async function discoverOAuth(serverUrl, { resourceMetadataUrl = '', scope = '', signal = null } = {}) {
 const parsedServer = new URL(serverUrl);
 const cleanPath = parsedServer.pathname.replace(/\/+$/, '');

 // 1. Protected Resource Metadata (RFC 9728)
 const prmCandidates = [];
 if (resourceMetadataUrl) {
  try { prmCandidates.push(new URL(resourceMetadataUrl, serverUrl).href); } catch {}
 }
 if (cleanPath && cleanPath !== '/') {
  prmCandidates.push(`${parsedServer.origin}/.well-known/oauth-protected-resource${cleanPath}`);
 }
 prmCandidates.push(`${parsedServer.origin}/.well-known/oauth-protected-resource`);

 let prm = null;
 const seenPrm = new Set();
 for (const url of prmCandidates) {
  if (seenPrm.has(url)) continue;
  seenPrm.add(url);
  prm = await fetchJsonQuiet(url, signal);
  if (prm && (Array.isArray(prm.authorization_servers) || prm.resource)) break;
 }

 const issuerRaw = Array.isArray(prm?.authorization_servers) && prm.authorization_servers[0]
  ? String(prm.authorization_servers[0]).trim()
  : parsedServer.origin;
 const issuerUrl = new URL(issuerRaw);
 const issuerPath = issuerUrl.pathname.replace(/\/+$/, '');

 // 2. Authorization Server Metadata (RFC 8414 + OIDC Discovery)
 const asmCandidates = [];
 if (issuerPath && issuerPath !== '/') {
  asmCandidates.push(`${issuerUrl.origin}/.well-known/oauth-authorization-server${issuerPath}`);
  asmCandidates.push(`${issuerUrl.origin}/.well-known/openid-configuration${issuerPath}`);
  asmCandidates.push(`${issuerUrl.origin}${issuerPath}/.well-known/openid-configuration`);
 }
 asmCandidates.push(`${issuerUrl.origin}/.well-known/oauth-authorization-server`);
 asmCandidates.push(`${issuerUrl.origin}/.well-known/openid-configuration`);

 let asm = null;
 const seenAsm = new Set();
 for (const url of asmCandidates) {
  if (seenAsm.has(url)) continue;
  seenAsm.add(url);
  const found = await fetchJsonQuiet(url, signal);
  if (found?.authorization_endpoint && found?.token_endpoint) {
   asm = found;
   break;
  }
 }

 // MCP 2025-03-26 fallback default endpoints if server didn't serve metadata
 const authorizationEndpoint = asm?.authorization_endpoint || `${issuerUrl.origin}/authorize`;
 const tokenEndpoint = asm?.token_endpoint || `${issuerUrl.origin}/token`;
 const registrationEndpoint = asm?.registration_endpoint || (!asm ? `${issuerUrl.origin}/register` : '');

 if (!isSafeAuthUrl(authorizationEndpoint) || !isSafeAuthUrl(tokenEndpoint)) {
  throw new Error('OAuth server returned an unsafe authorization or token endpoint URL.');
 }

 const resolvedScope = String(scope || '').trim()
  || (Array.isArray(prm?.scopes_supported) ? prm.scopes_supported.join(' ') : '')
  || '';
 const resource = prm?.resource ? String(prm.resource).trim() : (prm ? canonicalResource(serverUrl) : '');

 return {
  issuer: asm?.issuer || issuerRaw,
  authorizationEndpoint,
  tokenEndpoint,
  registrationEndpoint: registrationEndpoint && isSafeAuthUrl(registrationEndpoint) ? registrationEndpoint : '',
  scope: resolvedScope,
  resource,
  codeChallengeMethodsSupported: Array.isArray(asm?.code_challenge_methods_supported) ? asm.code_challenge_methods_supported : ['S256'],
 };
}

// ---- RFC 7591 Dynamic Client Registration

async function registerClient(registrationEndpoint, redirectUri, { signal = null } = {}) {
 if (!registrationEndpoint) {
  throw new Error('This MCP server requires OAuth, but does not advertise a dynamic client registration endpoint.');
 }
 const postReg = async includeAuthMethod => {
  const body = {
   client_name: 'OpenGhost',
   client_uri: 'https://openghost.tech',
   redirect_uris: [redirectUri],
   grant_types: ['authorization_code', 'refresh_token'],
   response_types: ['code'],
   ...(includeAuthMethod ? { token_endpoint_auth_method: 'none' } : {}),
  };
  return fetch(registrationEndpoint, {
   method: 'POST',
   headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
   body: JSON.stringify(body),
   signal,
  });
 };

 let res = await postReg(true);
 if (res.status === 400) res = await postReg(false);
 if (!res.ok) {
  const txt = await res.text().catch(() => '');
  throw new Error(`OAuth client registration failed (HTTP ${res.status})${txt ? `: ${txt.slice(0, 180)}` : ''}`);
 }
 const data = await res.json();
 if (!data?.client_id) throw new Error('OAuth registration response did not include a client_id.');
 return {
  clientId: String(data.client_id),
  clientSecret: data.client_secret ? String(data.client_secret) : '',
  tokenEndpointAuthMethod: String(data.token_endpoint_auth_method || (data.client_secret ? 'client_secret_post' : 'none')),
 };
}

// ---- Token request (authorization_code & refresh_token)

async function postToken({ tokenEndpoint, clientId, clientSecret = '', tokenEndpointAuthMethod = 'none', params, resource = '', signal = null }) {
 const send = async withResource => {
  const form = new URLSearchParams(params);
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' };
  if (clientSecret && tokenEndpointAuthMethod === 'client_secret_basic') {
   headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
  } else {
   form.set('client_id', clientId);
   if (clientSecret) form.set('client_secret', clientSecret);
  }
  if (withResource && resource) form.set('resource', resource);
  return fetch(tokenEndpoint, { method: 'POST', headers, body: form.toString(), signal });
 };

 let res = await send(!!resource);
 if (!res.ok && resource && res.status === 400) {
  const peek = await res.clone().text().catch(() => '');
  if (/resource|invalid_target/i.test(peek)) res = await send(false);
 }
 if (!res.ok) {
  const txt = await res.text().catch(() => '');
  const err = new Error(`OAuth token exchange failed (HTTP ${res.status})${txt ? `: ${txt.slice(0, 200)}` : ''}`);
  err.status = res.status;
  throw err;
 }
 const tokens = await res.json();
 if (!tokens?.access_token) throw new Error('OAuth token response did not include an access_token.');
 const expiresIn = Number(tokens.expires_in);
 return {
  accessToken: String(tokens.access_token),
  refreshToken: tokens.refresh_token ? String(tokens.refresh_token) : '',
  tokenType: String(tokens.token_type || 'Bearer'),
  expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? Date.now() + expiresIn * 1000 : 0,
  scope: tokens.scope ? String(tokens.scope) : '',
 };
}

async function refreshAccessToken(oauth, { signal = null } = {}) {
 if (!oauth?.refreshToken || !oauth?.tokenEndpoint || !oauth?.clientId) {
  throw Object.assign(new Error('No refresh token available'), { status: 401 });
 }
 const fresh = await postToken({
  tokenEndpoint: oauth.tokenEndpoint,
  clientId: oauth.clientId,
  clientSecret: oauth.clientSecret || '',
  tokenEndpointAuthMethod: oauth.tokenEndpointAuthMethod || 'none',
  params: { grant_type: 'refresh_token', refresh_token: oauth.refreshToken },
  resource: oauth.resource || '',
  signal,
 });
 return {
  ...oauth,
  accessToken: fresh.accessToken,
  refreshToken: fresh.refreshToken || oauth.refreshToken,
  tokenType: fresh.tokenType || oauth.tokenType || 'Bearer',
  expiresAt: fresh.expiresAt || 0,
  scope: fresh.scope || oauth.scope || '',
 };
}

// ---- Active login attempts map (one per serverId, cleanly cancellable)

const activeLogins = new Map();
const lingeringClosers = new Set();

function cancelAuth(serverId) {
 const active = activeLogins.get(serverId);
 if (active) {
  activeLogins.delete(serverId);
  active.cancel();
 }
}

function cancelAll() {
 for (const active of [...activeLogins.values()]) {
  try { active.cancel(); } catch {}
 }
 activeLogins.clear();
 for (const close of [...lingeringClosers]) {
  try { close(); } catch {}
 }
 lingeringClosers.clear();
}

async function authorizeServer({
 serverId,
 serverName = 'MCP',
 serverUrl,
 authHint = {},
 staticClientId = '',
 staticClientSecret = '',
 openBrowser,
 onShowApp,
}) {
 cancelAuth(serverId);
 const abortCtrl = new AbortController();
 let loopbackServer = null;
 let lingerTimer = null;
 let timeoutTimer = null;
 let rejectCode = null;
 let settled = false;

 const cleanupServer = () => {
  clearTimeout(timeoutTimer);
  clearTimeout(lingerTimer);
  lingeringClosers.delete(cleanupServer);
  if (loopbackServer) {
   try { loopbackServer.close(); loopbackServer.closeAllConnections?.(); } catch {}
   loopbackServer = null;
  }
 };

 const cancel = () => {
  if (settled) return;
  settled = true;
  abortCtrl.abort();
  cleanupServer();
  rejectCode?.(Object.assign(new Error('Sign-in cancelled'), { code: 'CANCELLED' }));
 };

 activeLogins.set(serverId, { cancel });

 try {
  // 1. Discover OAuth metadata
  const meta = await discoverOAuth(serverUrl, {
   resourceMetadataUrl: authHint?.resourceMetadataUrl || '',
   scope: authHint?.scope || '',
   signal: abortCtrl.signal,
  });

  // 2. Start ephemeral 127.0.0.1 loopback callback server
  const verifier = base64url(crypto.randomBytes(48));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  const state = base64url(crypto.randomBytes(32));

  let resolveCode;
  const codePromise = new Promise((res, rej) => { resolveCode = res; rejectCode = rej; });

  const port = await new Promise((resolve, reject) => {
   const srv = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    if (reqUrl.pathname === '/open') {
     onShowApp?.();
     res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' })
      .end(callbackPage('OpenGhost is open', 'You can close this tab.'));
     cleanupServer();
     return;
    }
    if (reqUrl.pathname !== '/oauth/callback') {
     res.writeHead(404).end();
     return;
    }
    const errParam = reqUrl.searchParams.get('error_description') || reqUrl.searchParams.get('error');
    const codeParam = reqUrl.searchParams.get('code');
    const stateParam = reqUrl.searchParams.get('state');
    const sendHtml = (status, title, body, opts) => {
     res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' }).end(callbackPage(title, body, opts));
    };
    const scheduleLingerClose = () => {
     clearTimeout(timeoutTimer);
     lingeringClosers.add(cleanupServer);
     loopbackServer?.unref?.();
     lingerTimer = setTimeout(cleanupServer, LINGER_TIME);
     lingerTimer.unref?.();
    };
    if (errParam) {
     sendHtml(400, 'Sign-in failed', errParam, { sign: 'bad', button: 'Back to OpenGhost' });
     settled = true;
     scheduleLingerClose();
     rejectCode?.(new Error(errParam));
     return;
    }
    if (!codeParam || stateParam !== state) {
     sendHtml(400, 'Sign-in failed', 'The authorization response did not match this request. Try again from OpenGhost.', { sign: 'bad', button: 'Back to OpenGhost' });
     settled = true;
     scheduleLingerClose();
     rejectCode?.(new Error('OAuth state mismatch'));
     return;
    }
    sendHtml(200, 'You’re signed in', `${serverName} is now connected to OpenGhost. You can close this tab and return to the app.`, { sign: 'ok', button: 'Open OpenGhost' });
    settled = true;
    scheduleLingerClose();
    resolveCode(codeParam);
   });
   srv.once('error', reject);
   srv.listen(0, '127.0.0.1', () => {
    loopbackServer = srv;
    resolve(srv.address().port);
   });
  });

  const redirectUri = `http://127.0.0.1:${port}/oauth/callback`;

  // 3. Dynamic Client Registration (unless user provided static client_id)
  const client = staticClientId
   ? { clientId: staticClientId, clientSecret: staticClientSecret || '', tokenEndpointAuthMethod: staticClientSecret ? 'client_secret_post' : 'none' }
   : await registerClient(meta.registrationEndpoint, redirectUri, { signal: abortCtrl.signal });

  // 4. Open browser to authorization_endpoint with PKCE S256
  const authUrl = new URL(meta.authorizationEndpoint);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', client.clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('state', state);
  if (meta.scope) authUrl.searchParams.set('scope', meta.scope);
  if (meta.resource) authUrl.searchParams.set('resource', meta.resource);

  timeoutTimer = setTimeout(() => {
   settled = true;
   cleanupServer();
   rejectCode?.(new Error('Browser sign-in timed out. Try again.'));
  }, LOGIN_TIMEOUT);

  if (typeof openBrowser !== 'function') throw new Error('No browser opener available');
  await openBrowser(authUrl.href);

  // 5. Wait for OAuth redirect callback
  const code = await codePromise;

  // 6. Exchange authorization code for access + refresh tokens
  const tokens = await postToken({
   tokenEndpoint: meta.tokenEndpoint,
   clientId: client.clientId,
   clientSecret: client.clientSecret,
   tokenEndpointAuthMethod: client.tokenEndpointAuthMethod,
   params: {
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
   },
   resource: meta.resource,
   signal: abortCtrl.signal,
  });

  return {
   ...tokens,
   clientId: client.clientId,
   clientSecret: client.clientSecret,
   tokenEndpointAuthMethod: client.tokenEndpointAuthMethod,
   tokenEndpoint: meta.tokenEndpoint,
   issuer: meta.issuer,
   resource: meta.resource,
  };
 } catch (error) {
  cleanupServer();
  throw error;
 } finally {
  if (activeLogins.get(serverId)?.cancel === cancel) activeLogins.delete(serverId);
 }
}

module.exports = {
 parseWwwAuthenticate,
 discoverOAuth,
 registerClient,
 refreshAccessToken,
 authorizeServer,
 cancelAuth,
 cancelAll,
 callbackPage,
};
