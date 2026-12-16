// app-update.js - C:\MarvelApps\photohub\www\js\native\app-update.js
// GOOGLE PLAY'S ANSWER: is there a newer Photo Hub for this phone? (0.31.0, AppUpdatePlugin.java). Phone app only. Nothing here throws.

import { isNative } from './media-library.js';

let plugin = null;
function play() {
  const c = globalThis.Capacitor;
  if (!isNative() || !c || (typeof c.isPluginAvailable === 'function' && !c.isPluginAvailable('AppUpdate'))) return null;
  return plugin || (plugin = c.registerPlugin('AppUpdate'));
}

export const canAsk = () => !!play();

/** -> { there, left } or null: Google Play gave no answer. left = an update was started and is not finished. */
export async function ask() {
  const p = play();
  if (!p) return null;
  try { const r = await p.ask(); return r && r.answered === true ? { there: r.there === true, left: r.there === true && r.left === true } : null; } catch (e) { return null; }
}

/** Opens Google's own update screen. -> 'done' | 'stopped' (went back) | 'gone' (nothing newer any more) | 'no_answer' | 'failed' */
export async function begin() {
  const p = play();
  if (!p) return 'failed';
  try { const r = await p.begin(); return ['done', 'stopped', 'gone', 'no_answer'].includes(r && r.result) ? r.result : 'failed'; } catch (e) { return 'failed'; }
}
