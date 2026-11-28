// folder-merge.js - C:\MarvelApps\photohub\www\js\lib\folder-merge.js
// FOLDERS - THE RULES (11/28, Scott: "the d drive needs to match cloud and both need matching folders as i fix all of them into right
// places" -> "phone and d drive"). The same rules as pc-helper/folder_sync.py (its Python twin - keep the two the same), so the phone, the
// web version and the PC put two copies of a folder together the same way.
//   folder = { v: 1, p: "Trips/2018 cruise", pt: when named, c: made, g: when deleted (0 = not), m: { sha256: +when in / -when out },
//              meta: { sha256: { d: date taken ms, v: 1 video, n: file name } } }
// The later change wins, one item at a time (the name, deleted or not, each photo). A folder is a list: taking a photo out or deleting
// the folder never deletes the photo. Names are made safe for Windows too, because the PC keeps the same folders on its D: drive.

import { pick } from './album-merge.js';

export { pick };
export const DAY = 86400000;
export const KEEP_TOMBSTONES_MS = 180 * DAY;
export const LIMITS = Object.freeze({ seg: 80, depth: 8, path: 240 });
const SHA = /^[0-9a-f]{64}$/;
export const FOLDER_ID = /^f[0-9a-z]{6,24}$/;
const RESERVED = new Set(['CON', 'PRN', 'AUX', 'NUL', ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((i) => [`COM${i}`, `LPT${i}`])]);
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

export function cleanSeg(s) {
  let x = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>:"\\|?*]/g, '_').trim().replace(/[. ]+$/, '').slice(0, LIMITS.seg).replace(/[. ]+$/, '');
  if (RESERVED.has(x.split('.')[0].toUpperCase())) x += '_';   // Windows refuses folders named CON, NUL, COM1...
  return x;
}
export function cleanPath(p) {
  const segs = String(p == null ? '' : p).split(/[/\\]+/).map(cleanSeg).filter((x) => x && x !== '.' && x !== '..').slice(0, LIMITS.depth);
  return segs.join('/').slice(0, LIMITS.path).replace(/^\/+|\/+$/g, '');
}
export const newId = () => 'f' + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');

function when(x, now) {
  const n = Math.round(Number(x));
  if (!Number.isFinite(n) || n === 0) return 0;
  const lim = now + DAY;   // a clock set wrong can't win forever
  return n > 0 ? Math.min(n, lim) : Math.max(n, -lim);
}

export function cleanDoc(d, now = Date.now()) {
  const src = isObj(d) ? d : {};
  const m = {}, meta = {};
  for (const [sha, t] of Object.entries(isObj(src.m) ? src.m : {})) { const v = when(t, now); if (SHA.test(sha) && v) m[sha] = v; }
  for (const [sha, x] of Object.entries(isObj(src.meta) ? src.meta : {})) {
    if (!SHA.test(sha) || !isObj(x)) continue;
    const dd = Math.round(Number(x.d));
    meta[sha] = { d: Number.isFinite(dd) && dd > 0 ? dd : 0, v: x.v ? 1 : 0, n: String(x.n == null ? '' : x.n).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120) };
  }
  return { v: 1, p: cleanPath(src.p) || 'Folder', pt: Math.max(0, when(src.pt, now)), c: Math.max(0, when(src.c, now)), g: Math.max(0, when(src.g, now)), m, meta };
}

/** Two copies of one folder put together, item by item, later change wins. Both must have been through cleanDoc. */
export function merge(a, b) {
  const named = b.pt > a.pt || (b.pt === a.pt && b.p > a.p) ? b : a;
  const m = { ...a.m };
  for (const [sha, t] of Object.entries(b.m)) m[sha] = pick(m[sha], t);
  return { v: 1, p: named.p, pt: named.pt, c: a.c && b.c ? Math.min(a.c, b.c) : (a.c || b.c), g: Math.max(a.g, b.g), m, meta: { ...b.meta, ...a.meta } };
}

/** A deleted folder keeps only its name; old "taken out" marks are forgotten; file details only for photos in the folder. */
export function tidy(d, now = Date.now()) {
  if (d.g > 0) return { ...d, m: {}, meta: {} };
  const m = {};
  for (const [sha, t] of Object.entries(d.m)) if (!(t < 0 && now + t > KEEP_TOMBSTONES_MS)) m[sha] = t;
  const meta = {};
  for (const [sha, x] of Object.entries(d.meta)) if (m[sha] > 0) meta[sha] = x;
  return { ...d, m, meta };
}

export const members = (d) => Object.keys(d.m).filter((sha) => d.m[sha] > 0);
const stable = (o) => (Array.isArray(o) ? '[' + o.map(stable).join(',') + ']' : isObj(o) ? '{' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}' : JSON.stringify(o));
export const same = (a, b) => stable(a) === stable(b);
