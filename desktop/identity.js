'use strict';

// Who the app says it is to every provider it speaks to, in one place: each of them can tell OpenGhost's requests in
// its own logs. Nothing of the user's is in it, only the app's name, version and the system.
const os = require('node:os');

const HOME = 'https://openghost.tech';
const VERSION = (() => { try { return require('../package.json').version || '0'; } catch { return '0'; } })();
const USER_AGENT = `OpenGhost/${VERSION} (${os.platform()} ${os.release()}; ${os.arch()})`;
const named = headers => ({ ...headers, 'User-Agent': USER_AGENT });

// OpenRouter knows an app by its address and takes its logo from the icon of the site there; a request with another
// address would count for another app. `X-Title` is the older name of the title's header.
const OPENROUTER = { 'HTTP-Referer': HOME, 'X-OpenRouter-Title': 'OpenGhost', 'X-Title': 'OpenGhost', 'X-OpenRouter-Categories': 'personal-agent,general-chat' };

// DeepSeek is asked by the page itself, and a page cannot name itself: its requests are named on their way out.
function setup(session) {
 session.webRequest.onBeforeSendHeaders({ urls: ['https://api.deepseek.com/*'] }, (details, done) => done({ requestHeaders: named(details.requestHeaders) }));
}

module.exports = { HOME, USER_AGENT, OPENROUTER, named, setup };
