// look.js - C:\MarvelApps\photohub\www\js\lib\look.js
// 0.17.0 NIGHT LOOK (Scott 12/11 "Yes, build them", from his 11/25 design): a dark look, picked on the More page.
// 0.37.0 MIDNIGHT VAULT (Scott 12/25, his pick of three samples: "look 1"): the dark look became Midnight Vault and THE DEFAULT.
// Bright (the 0.17.0 default) is the other pick. A saved "bright" keeps Bright; nothing saved, or a saved "night", is Midnight.
// The page mark keeps the 0.17.0 name "night" (css/night.css keys every rule on html[data-look="night"]).
// The choice is kept on this phone only (localStorage) - nothing goes to the cloud.
// index.html applies the saved look before the first paint (same key, same rule), so a screen never flashes the other look first.

export const KEY = 'photohub.look';
export const LOOKS = [
  { id: 'night', label: 'Midnight', icon: 'moon' },
  { id: 'bright', label: 'Bright', icon: 'sun' },
];
const THEME = { bright: '#4a4fc4', night: '#070a17' };   // the browser / phone bar color for each look

/** 'night' (Midnight, the default) or 'bright' (only when Bright was picked and saved). */
export function current() {
  try { return localStorage.getItem(KEY) === 'bright' ? 'bright' : 'night'; } catch (e) { return 'night'; }
}

/** Puts a look on the page: the data-look mark css/night.css keys on, plus the bar color and the color scheme. */
export function apply(look = current(), doc = globalThis.document) {
  if (!doc || !doc.documentElement) return;
  const night = look !== 'bright';
  if (night) doc.documentElement.setAttribute('data-look', 'night');
  else doc.documentElement.removeAttribute('data-look');
  const tc = doc.querySelector('meta[name="theme-color"]');
  if (tc) tc.setAttribute('content', THEME[night ? 'night' : 'bright']);
  const cs = doc.querySelector('meta[name="color-scheme"]');
  if (cs) cs.setAttribute('content', night ? 'dark' : 'light');
}

/** Saves the pick on this phone and shows it right away. Returns the look now in use. */
export function set(look) {
  const v = look === 'bright' ? 'bright' : 'night';
  try { if (v === 'bright') localStorage.setItem(KEY, 'bright'); else localStorage.removeItem(KEY); } catch (e) { /* private mode: this visit only */ }
  apply(v);
  return v;
}
