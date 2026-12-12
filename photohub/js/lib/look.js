// look.js - C:\MarvelApps\photohub\www\js\lib\look.js
// 0.17.0 NIGHT LOOK (Scott 12/11 "Yes, build them", from his 11/25 design): a dark look with glowing blue edges, picked on the More page.
// The bright look stays the default. The choice is kept on this phone only (localStorage) - nothing goes to the cloud.
// index.html applies the saved look before the first paint (same key, same rule), so a screen never flashes the other look first.
// The look itself is css/night.css: every rule there starts with html[data-look="night"].

export const KEY = 'photohub.look';
export const LOOKS = [
  { id: 'bright', label: 'Bright', icon: 'sun' },
  { id: 'night', label: 'Night', icon: 'moon' },
];
const THEME = { bright: '#4a4fc4', night: '#0b1222' };   // the browser / phone bar color for each look

/** 'night' or 'bright' (anything else, or nothing saved, is the default bright look). */
export function current() {
  try { return localStorage.getItem(KEY) === 'night' ? 'night' : 'bright'; } catch (e) { return 'bright'; }
}

/** Puts a look on the page: the data-look mark css/night.css keys on, plus the bar color and the color scheme. */
export function apply(look = current(), doc = globalThis.document) {
  if (!doc || !doc.documentElement) return;
  const night = look === 'night';
  if (night) doc.documentElement.setAttribute('data-look', 'night');
  else doc.documentElement.removeAttribute('data-look');
  const tc = doc.querySelector('meta[name="theme-color"]');
  if (tc) tc.setAttribute('content', THEME[night ? 'night' : 'bright']);
  const cs = doc.querySelector('meta[name="color-scheme"]');
  if (cs) cs.setAttribute('content', night ? 'dark' : 'light');
}

/** Saves the pick on this phone and shows it right away. Returns the look now in use. */
export function set(look) {
  const v = look === 'night' ? 'night' : 'bright';
  try { if (v === 'night') localStorage.setItem(KEY, 'night'); else localStorage.removeItem(KEY); } catch (e) { /* private mode: this visit only */ }
  apply(v);
  return v;
}
