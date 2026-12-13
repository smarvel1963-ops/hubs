// video-fix.js - C:\MarvelApps\photohub\www\js\native\video-fix.js
// 0.22.0 FIX A VIDEO - the phone side (android/.../VideoFixPlugin.java). Phone app only: a browser can't write a video well. Nothing is sent.

import { isNative, getItems } from './media-library.js';
import * as going from '../lib/going.js';

let plug = null, infoNow = null, infoP = null;
function plugin() {
  const c = globalThis.Capacitor;
  if (!plug && isNative() && c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('VideoFix')) plug = c.registerPlugin('VideoFix');
  return plug;
}
function info() { if (!infoP) { const p = plugin(); infoP = (p ? p.info().catch(() => ({ supported: false })) : Promise.resolve(null)).then((r) => { infoNow = r; return r; }); } return infoP; }
try { if (isNative()) info(); } catch (e) { /* asked again when a video opens */ }

/** true when the viewer shows Fix for this video: it is on this phone (a video that is only in the cloud has to come back to the phone first). */
export function canFixVideo(item) {
  if (!item || item.cloud || item.web || item.type !== 'video' || !plugin()) return false;
  info();
  return !(infoNow && infoNow.supported === false);
}
/** -> what VideoFixPlugin.look gives, frames as addresses the app can show. */
export async function look(item) {
  const r = await plugin().look({ id: String(item.id) });
  return { ...r, frames: (r.frames || []).map((p) => globalThis.Capacitor.convertFileSrc(p)) };
}
/** Makes the copy. onPercent(0-100) while it works. -> { saved, name, folder, sameFolder, width, height, durationMs, item } */
export async function make(item, s, seen, onPercent) {
  const p = plugin();
  let h = null;
  try { h = await p.addListener('progress', (e) => onPercent(Math.max(0, Math.min(100, Number(e.percent) || 0)))); } catch (e) { /* no percent, the work still runs */ }
  going.start('videofix', 'Your fixed video is still being made. If you leave, that stops and nothing is saved.');
  try {
    const r = await p.start({ id: String(item.id), modified: Number(seen.modified) || 0, luts: { r: Array.from(s.luts[0]), g: Array.from(s.luts[1]), b: Array.from(s.luts[2]) }, sat: s.sat || 1, angle: s.angle, turn: s.turn, endMs: s.endMs || 0 });
    const [copy] = r && r.id ? await getItems([String(r.id)]) : [];
    return { ...r, item: copy || null };
  } finally { going.end('videofix'); if (h && h.remove) h.remove(); }
}
export function stop() { const p = plugin(); return p ? p.cancel().catch(() => {}) : Promise.resolve(); }
export function release() { const p = plugin(); if (p) p.clear().catch(() => {}); }
