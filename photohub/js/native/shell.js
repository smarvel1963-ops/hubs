// shell.js - C:\MarvelApps\photohub\www\js\native\shell.js
// SHARE THIS APP, RATE IT, SEND FEEDBACK, LEAVE (0.18.0 - the Testers Community asks of 12/03). Phone app: AppShellPlugin.java (the phone's
// own share menu, Google Play, the email app). Web version: the browser's share menu or the copied link, and an email link. Photo Hub sends
// nothing itself - the person picks where it goes and presses Send.

import { isNative } from './media-library.js';

export const APP_URL = 'https://smarvel1963-ops.github.io/hubs/photohub/';   // opens on every phone and computer
export const CONTACT = 'smarvel1963@gmail.com';   // the same address as on the privacy page and the store page
const PITCH = 'I use Photo Hub by Marvel Corp to keep all my photos and videos sorted in one place. Take a look:';

let plugin = null;
function shell() {
  const c = globalThis.Capacitor;
  if (!isNative() || !c || (typeof c.isPluginAvailable === 'function' && !c.isPluginAvailable('AppShell'))) return null;
  return plugin || (plugin = c.registerPlugin('AppShell'));
}

/** -> 'shared' | 'copied' | 'cancel' | 'failed' */
export async function shareApp() {
  const text = `${PITCH} ${APP_URL}`, p = shell();
  if (p) { try { await p.shareText({ text, title: 'Share Photo Hub' }); return 'shared'; } catch (e) { return copy(text); } }
  if (typeof navigator.share === 'function') {
    try { await navigator.share({ title: 'Photo Hub', text: PITCH, url: APP_URL }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
  }
  return copy(text);
}
async function copy(text) { try { await navigator.clipboard.writeText(text); return 'copied'; } catch (e) { return 'failed'; } }

/** 0.33.0 "Send an app to someone" (lib/appsend.js, one file for all our apps) asks the browser for its share menu. Inside the phone app there
 *  is none: the phone's own share menu, the same one as Share this app, answers instead. */
export function giveShare() {
  if (!shell() || typeof navigator.share === 'function') return;
  const share = async ({ title = '', text = '', url = '' } = {}) => { await shell().shareText({ title: title || 'Photo Hub', text: [text, url].filter(Boolean).join('\n') }); };
  try { Object.defineProperty(navigator, 'share', { value: share, configurable: true }); } catch (e) { /* the list copies the link instead */ }
}

/** Only the phone app has a Google Play page to rate. */
export const canRate = () => !!shell();
export async function rateApp() { const p = shell(); if (!p) return false; try { await p.openStore(); return true; } catch (e) { return false; } }

/** Opens an email to Marvel Corp with the version filled in, so a problem is easy to look up. -> false when there is no email app. */
export async function sendFeedback(version) {
  const subject = `Photo Hub feedback (${version}${isNative() ? ', Android app' : ', web version'})`;
  const body = 'What I like, what I would change, or what went wrong:\n\n';
  const p = shell();
  if (p) { try { await p.email({ to: CONTACT, subject, body }); return true; } catch (e) { return false; } }
  location.href = `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return true;
}

/** 0.25.0 the screen stays on while a slideshow plays. Without a way to do it the screen dims as always. */
let lock = null, want = false;
export function keepOn(on) {
  want = on;
  try {
    const p = shell();
    if (isNative()) { if (p) Promise.resolve(p.keepOn({ on })).catch(() => {}); return; }
    if (on && !lock && navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => { if (want && !lock) { lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; }); } else l.release().catch(() => {}); }).catch(() => {});
    if (!on && lock) { lock.release().catch(() => {}); lock = null; }
  } catch (e) { /* the screen may dim */ }
}

export const isPhoneApp = () => isNative();

/** 0.30.0 a video fills the whole screen (lib/player.js). Phone app: the phone's own bars go away, and the screen turns for a wide video (sideways)
 *  - the browser's full screen does nothing in there. A browser: its own full screen, where it has one (an iPhone has not: the page's own
 *  full size is all there is). -> true when the browser's own full screen is on. */
export async function fullScreen(on, sideways = false) {
  if (isNative()) { const p = shell(); if (p) { try { await p.fullScreen({ on, sideways }); } catch (e) { /* the bars stay, the video still fills the window */ } } return false; }
  const d = document, el = d.documentElement, ask = el.requestFullscreen || el.webkitRequestFullscreen, leave = d.exitFullscreen || d.webkitExitFullscreen;
  try {
    if (!on) { if (leave && (d.fullscreenElement || d.webkitFullscreenElement)) await leave.call(d); return false; }
    if (!ask) return false;
    await ask.call(el, { navigationUI: 'hide' });
    if (sideways && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
    return !!(d.fullscreenElement || d.webkitFullscreenElement);
  } catch (e) { return false; }
}

/** Closes the phone app. */
export async function leaveApp() { const p = shell(); if (p) await p.leave().catch(() => null); }
