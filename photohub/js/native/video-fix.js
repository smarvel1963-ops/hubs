// video-fix.js - C:\MarvelApps\photohub\www\js\native\video-fix.js
// 0.22.0 FIX A VIDEO - the phone side (android/.../VideoFixPlugin.java). Phone app only: a browser can't write a video well. Nothing is sent.
// 0.38.2 (Scott 12/27: "Videos need repair button too"): a video that is ONLY IN THE CLOUD gets Fix too, like a cloud photo - the phone brings
//   the person's own video in from the backup first (checked against its SHA-256), the copy is a new video on the phone.

import { isNative, getItems } from './media-library.js';
import * as going from '../lib/going.js';
import { cloudBase } from '../backup/cloud-target.js';

let plug = null, infoNow = null, infoP = null;
function plugin() {
  const c = globalThis.Capacitor;
  if (!plug && isNative() && c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('VideoFix')) plug = c.registerPlugin('VideoFix');
  return plug;
}
function info() { if (!infoP) { const p = plugin(); infoP = (p ? p.info().catch(() => ({ supported: false })) : Promise.resolve(null)).then((r) => { infoNow = r; return r; }); } return infoP; }
try { if (isNative()) info(); } catch (e) { /* asked again when a video opens */ }

const isSha = (s) => /^[0-9a-f]{64}$/.test(String(s || ''));
/** true when the viewer shows Fix for this video: on this phone, or (0.38.2) only in the cloud - it comes to the phone first. An older phone app can't. */
export function canFixVideo(item) {
  if (!item || item.web || item.type !== 'video' || !plugin() || (item.cloud && !isSha(item.sha256))) return false;
  info();
  return !(infoNow && (infoNow.supported === false || (item.cloud && !infoNow.cloud)));
}
/** How the phone side finds the video: its number, or its name in the cloud. */
const which = (item) => (item.cloud ? { sha256: item.sha256, name: item.name || '', date: Number(item.fileDate ?? item.date) || 0, size: Number(item.size) || 0, cloudUrl: cloudBase() } : { id: String(item.id) });
/** -> what VideoFixPlugin.look gives, frames as addresses the app can show. onIn(got, total): a cloud video coming in. */
export async function look(item, onIn) {
  const p = plugin();
  let h = null;
  if (item.cloud && onIn) { try { h = await p.addListener('incoming', (e) => onIn(Number(e.got) || 0, Number(e.total) || 0)); } catch (e) { /* no numbers, it still comes */ } }
  try {
    const r = await p.look(which(item));
    return { ...r, frames: (r.frames || []).map((f) => globalThis.Capacitor.convertFileSrc(f)) };
  } finally { if (h && h.remove) h.remove(); }
}
/** Makes the copy. onPercent(0-100) while it works. -> { saved, name, folder, sameFolder, width, height, durationMs, item } */
export async function make(item, s, seen, onPercent) {
  const p = plugin();
  let h = null;
  try { h = await p.addListener('progress', (e) => onPercent(Math.max(0, Math.min(100, Number(e.percent) || 0)))); } catch (e) { /* no percent, the work still runs */ }
  going.start('videofix', 'Your fixed video is still being made. If you leave, that stops and nothing is saved.');
  try {
    const r = await p.start({ ...which(item), modified: Number(seen.modified) || 0, luts: { r: Array.from(s.luts[0]), g: Array.from(s.luts[1]), b: Array.from(s.luts[2]) }, sat: s.sat || 1, angle: s.angle, turn: s.turn, endMs: s.endMs || 0 });
    const [copy] = r && r.id ? await getItems([String(r.id)]) : [];
    return { ...r, item: copy || null };
  } finally { going.end('videofix'); if (h && h.remove) h.remove(); }
}
export function stop() { const p = plugin(); return p ? p.cancel().catch(() => {}) : Promise.resolve(); }
export function release() { const p = plugin(); if (p) p.clear().catch(() => {}); }
