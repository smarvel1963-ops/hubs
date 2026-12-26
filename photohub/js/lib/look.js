// look.js - C:\MarvelApps\photohub\www\js\lib\look.js
// 0.17.0 NIGHT LOOK (Scott 12/11 "Yes, build them", from his 11/25 design): a dark look, picked on the More page.
// 0.37.0 MIDNIGHT VAULT (Scott 12/25, his pick of three samples: "look 1"): the dark look became Midnight Vault.
// 0.37.1 FOLLOWS THE PHONE (Scott 12/25: "All apps must have light and dark mode ability", then "Yes, both" to "Should each app follow the
// phone's light or dark setting, with a switch to change it?"): the default is now Phone - Midnight when the phone (or the computer / browser
// for the web version) is set to dark, Bright when it is set to light, and it changes with it while Photo Hub is open. More -> Look also
// offers Midnight or Bright, to keep one look whatever the phone says.
// Saved on this phone only (localStorage, nothing goes to the cloud): "night" = always Midnight (also a Night picked in 0.17.0-0.36.0 - it
// stays Midnight), "bright" = always Bright, nothing saved = Phone (also everyone on Bright in 0.17.0-0.36.0: Bright was the default then
// and was not saved, so a picked Bright and the default can't be told apart).
// The page mark keeps the 0.17.0 name "night" (css/night.css keys every rule on html[data-look="night"]).
// index.html applies the same rule before the first paint (same key), so a screen never flashes the other look first.

export const KEY = 'photohub.look';
export const LOOKS = [
  { id: 'auto', label: 'Phone', icon: 'phone' },
  { id: 'night', label: 'Midnight', icon: 'moon' },
  { id: 'bright', label: 'Bright', icon: 'sun' },
];
const THEME = { bright: '#4a4fc4', night: '#070a17' };   // the browser / phone bar color for each look
const DARK = '(prefers-color-scheme: dark)';
let told = null;     // true / false once the Android app said the phone switched (MainActivity.onConfigurationChanged): it knows first
let memo = 'auto';   // the last pick made this visit
let kept = true;     // false when that pick could not be saved (private mode, or this phone's storage for Photo Hub is full): memo is the
                     // pick then, for the rest of this visit - so a phone switch or a redraw of More never undoes it

/** Is the phone (computer, browser) set to dark? false when it can't be told (then Bright, the light look). */
export function phoneIsDark(win = globalThis) {
  if (told !== null) return told;
  try { return !!(win && typeof win.matchMedia === 'function' && win.matchMedia(DARK).matches); } catch (e) { return false; }
}

/** What was picked on More: 'auto' (Phone - the default), 'night' (always Midnight) or 'bright' (always Bright). */
export function pick() {
  if (!kept) return memo;
  try { const v = localStorage.getItem(KEY); return v === 'night' || v === 'bright' ? v : 'auto'; } catch (e) { return memo; }
}

/** The look on the screen now: 'night' (Midnight) or 'bright'. */
export function current(p = pick()) {
  return p === 'auto' ? (phoneIsDark() ? 'night' : 'bright') : p;
}

/** Puts a look on the page: the data-look mark css/night.css keys on, plus the bar color and the color scheme. */
export function apply(look = current(), doc = globalThis.document) {
  if (!doc || !doc.documentElement) return;
  const night = look !== 'bright';
  if (night) doc.documentElement.setAttribute('data-look', 'night');
  else doc.documentElement.removeAttribute('data-look');
  const q = (s) => (typeof doc.querySelector === 'function' ? doc.querySelector(s) : null);
  const tc = q('meta[name="theme-color"]');
  if (tc) tc.setAttribute('content', THEME[night ? 'night' : 'bright']);
  const cs = q('meta[name="color-scheme"]');
  if (cs) cs.setAttribute('content', night ? 'dark' : 'light');
}

/** Saves the pick on this phone and shows it right away. Anything but 'night' / 'bright' is Phone. Returns the pick now in force. */
export function set(look) {
  const v = look === 'night' || look === 'bright' ? look : 'auto';
  memo = v;
  try { if (v === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); kept = true; } catch (e) { kept = false; /* this visit only */ }
  apply(current(v));
  return v;
}

/** While Phone is picked, a change of the phone's light / dark setting shows at once. fn() (optional) runs after such a change, so a
 *  screen that draws colors itself can redraw. Call once. -> stop() */
export function follow(fn = null, win = globalThis) {
  let mq = null;
  try { mq = win && typeof win.matchMedia === 'function' ? win.matchMedia(DARK) : null; } catch (e) { mq = null; }
  const on = () => { if (pick() !== 'auto') return; apply(); if (fn) { try { fn(); } catch (e) { /* a screen that went away */ } } };
  // the Android app tells the screens itself when the phone switches (some phones' web part only sees it after a restart)
  if (win) win.phPhoneDark = (dark) => { told = !!dark; on(); };
  const heard = () => { told = null; on(); };   // the browser part saw it: from now on it says it again
  if (mq && typeof mq.addEventListener === 'function') { mq.addEventListener('change', heard); return () => mq.removeEventListener('change', heard); }
  if (mq && typeof mq.addListener === 'function') { mq.addListener(heard); return () => mq.removeListener(heard); }
  return () => {};
}
