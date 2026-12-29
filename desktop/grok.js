'use strict';

// Sign in with Grok, so that a SuperGrok, X Plus or X Premium plan pays for the models. xAI lets other coding tools use its plans
// this way (its own news name OpenCode, Kilo Code, Hermes and others), through the sign-in its open Grok Build is known
// under: an app of ours can't be registered yet, that is for chosen partners. The app says who it is (`referrer`, the
// User-Agent) and never passes for Grok Build. Whether a plan is let in is xAI's to say (xai.js tells the user).
// The device way: the page of xAI opens in the browser with a short code that the app shows too, and the app asks until
// the user has allowed it. Tokens stay in the main process, encrypted with the OS keychain.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, safeStorage, shell } = require('electron');

const CLIENT_ID = 'b1a00492-073a-47ea-816f-4c329264a828';
const ISSUER = 'https://auth.x.ai';
const SCOPE = 'openid profile email offline_access grok-cli:access api:access';
const REFERRER = 'openghost';
const DEVICE = 'urn:ietf:params:oauth:grant-type:device_code';
const EARLY_REFRESH = 2 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
// The page the user is sent to is xAI's own, whatever the answer says.
const PAGES = /(^|\.)(x\.ai|grok\.com)$/;
// What Grok Build asks for its usage screen. It is no public address: when it does not answer, the app does without.
const USAGE_URL = 'https://cli-chat-proxy.grok.com/v1/billing?format=credits';
const WEEK = 7 * 24 * 60 * 60;

let cache;
let refreshing = null;
let attempt = null;

const file = () => path.join(app.getPath('userData'), 'store', 'auth', 'grok.bin');
const failure = (message, status = 0, code = '') => Object.assign(new Error(message), { status, code });
const agent = () => `OpenGhost/${app.getVersion()} (${os.platform()} ${os.release()}; ${os.arch()})`;
const wait = (ms, signal) => new Promise((resolve, reject) => {
 const stop = () => { clearTimeout(timer); reject(failure('Sign-in cancelled', 0, 'cancelled')); };
 const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
 if (signal?.aborted) stop();
 else signal?.addEventListener('abort', stop, { once: true });
});

function claims(token) {
 try { return JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString()); } catch { return {}; }
}

// The e-mail comes from the id token; a refresh keeps whatever the new tokens leave out.
function describe(tokens, previous = {}) {
 const until = claims(tokens.access_token).exp;
 return {
  access: tokens.access_token,
  refresh: tokens.refresh_token || previous.refresh,
  expires: Number(tokens.expires_in) > 0 ? Date.now() + Number(tokens.expires_in) * 1000 : until ? until * 1000 : Date.now() + HOUR,
  email: claims(tokens.id_token).email || previous.email || '',
 };
}

async function load() {
 if (cache !== undefined) return cache;
 try {
  const data = await fs.promises.readFile(file());
  cache = JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(data) : data.toString('utf8'));
 } catch {
  cache = null;
 }
 return cache;
}

// Swapped whole: the refresh token is a new one each time, and a file left half-written would sign the user out.
async function save(value) {
 cache = value;
 if (!value) { await fs.promises.rm(file(), { force: true }); return; }
 const text = JSON.stringify(value), temp = `${file()}.tmp`;
 await fs.promises.mkdir(path.dirname(file()), { recursive: true });
 await fs.promises.writeFile(temp, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : text, { mode: 0o600 });
 await fs.promises.rename(temp, file()).catch(async () => { await fs.promises.copyFile(temp, file()); await fs.promises.rm(temp, { force: true }); });
}

// → { ok, status, body }: what the sign-in server says is needed whether it agrees or not.
async function post(name, params, signal) {
 let response;
 try {
  response = await fetch(`${ISSUER}/oauth2/${name}`, {
   method: 'POST', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000),
   headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'User-Agent': agent() },
   body: new URLSearchParams({ client_id: CLIENT_ID, ...params }).toString(),
  });
 } catch (cause) {
  if (signal?.aborted) throw failure('Sign-in cancelled', 0, 'cancelled');
  throw failure('network', 0, 'network');
 }
 const body = await response.json().catch(() => ({}));
 return { ok: response.ok, status: response.status, body: body && typeof body === 'object' ? body : {} };
}

const told = ({ status, body }) => failure(body.error_description || `xAI sign-in failed (${status})`, status, String(body.error || ''));

function cancel() {
 attempt?.abort();
}

// `onCode` hears the code the page of xAI asks to compare. Resolves once the user has allowed the app there.
async function login(onCode = () => {}) {
 cancel();
 const own = attempt = new AbortController(), { signal } = own;
 try {
  const asked = await post('device/code', { scope: SCOPE, referrer: REFERRER }, signal);
  if (!asked.ok || !asked.body.device_code) throw told(asked);
  const { device_code, user_code = '', verification_uri, verification_uri_complete, expires_in, interval } = asked.body;
  const page = new URL(verification_uri_complete || verification_uri);
  if (page.protocol !== 'https:' || !PAGES.test(page.hostname)) throw failure('xAI sent an unknown sign-in address');
  onCode(String(user_code));
  await shell.openExternal(page.href);
  const until = Date.now() + (Number(expires_in) > 0 ? Number(expires_in) : 300) * 1000;
  let pause = Math.max(1, Number(interval) || 5) * 1000;
  for (;;) {
   await wait(pause, signal);
   if (Date.now() >= until) throw failure('Sign-in took too long, try again', 0, 'expired');
   const got = await post('token', { grant_type: DEVICE, device_code }, signal).catch(cause => { if (cause.code === 'network') return null; throw cause; });
   if (!got) continue;
   if (got.ok && got.body.access_token) {
    const account = describe(got.body);
    if (!account.refresh) throw failure('xAI sent no lasting sign-in');
    await save(account);
    return status();
   }
   const code = got.body.error;
   if (code === 'authorization_pending' || got.status >= 500) continue;
   if (code === 'slow_down') { pause += 5000; continue; }
   if (code === 'access_denied' || code === 'authorization_denied') throw failure('The sign-in was turned down', got.status, 'denied');
   if (code === 'expired_token') throw failure('Sign-in took too long, try again', got.status, 'expired');
   throw told(got);
  }
 } finally {
  if (attempt === own) attempt = null;
 }
}

// The sign-in is given back to xAI as well, so the tokens are worth nothing afterwards; without an answer they are only
// forgotten here.
async function logout() {
 cancel();
 const account = await load();
 await save(null);
 if (account?.refresh) post('revoke', { token: account.refresh, token_type_hint: 'refresh_token' }).catch(() => {});
 return status();
}

async function status() {
 const account = await load();
 return account ? { connected: true, email: account.email } : { connected: false };
}

// A valid access token, refreshed a little before it runs out, or at once where the last one was turned down (`stale`:
// that one). One refresh serves every waiting request, as each brings a new refresh token and ends the old one.
async function credentials(stale = '') {
 const account = await load();
 if (!account) throw failure('Sign in to Grok in settings first', 401);
 if (account.access !== stale && account.expires - EARLY_REFRESH > Date.now()) return account;
 refreshing ||= (async () => {
  const got = await post('token', { grant_type: 'refresh_token', refresh_token: account.refresh });
  if (got.ok && got.body.access_token) {
   const next = describe(got.body, account);
   // Signed out, or in anew, while the answer was on its way: that stands.
   if (cache !== account) return cache || Promise.reject(failure('Sign in to Grok in settings first', 401));
   await save(next);
   return next;
  }
  if ([400, 401].includes(got.status)) {
   if (cache === account) await save(null);
   throw failure('The Grok sign-in has expired, sign in again in settings', 401);
  }
  throw told(got);
 })().finally(() => { refreshing = null; });
 return refreshing;
}

// How much of the plan's allowance is used, as { plan, windows: [{ seconds, used, resets }] }, the shape of ChatGPT's limits.
function allowance(body) {
 const config = body?.config || body || {}, used = Number(config.creditUsagePercent), period = config.currentPeriod || {};
 const from = Date.parse(period.start || config.billingPeriodStart || ''), to = Date.parse(period.end || config.billingPeriodEnd || '');
 return {
  plan: String(body?.subscriptionTier || ''),
  windows: Number.isFinite(used) ? [{ seconds: from && to > from ? Math.round((to - from) / 1000) : WEEK, used: Math.max(0, Math.min(100, used)), resets: to || 0 }] : [],
 };
}

async function limits() {
 const account = await credentials();
 const response = await fetch(USAGE_URL, { headers: { Authorization: `Bearer ${account.access}`, Accept: 'application/json', 'User-Agent': agent() }, signal: AbortSignal.timeout(15000) });
 if (!response.ok) throw failure(`Grok limits are unavailable (${response.status})`, response.status);
 return allowance(await response.json());
}

module.exports = { login, cancel, logout, status, credentials, limits, allowance };
