// name-merge.js - C:\MarvelApps\photohub\www\js\lib\name-merge.js
// 0.39.0 RENAME A PHOTO OR VIDEO, EVERYWHERE (Scott 12/27: "Videos need repair button too", "Needs renaming as well" -> asked whether the new
// name shows everywhere or only on the fixed copy -> "1": everywhere - the phone, the web, the folders and the PC copy).
// ONE file used by BOTH sides: the app (lib/names.js) and the cloud service (cloud/src/index.js imports this same file), so the rules can
// never drift apart - the same way as album-merge.js.
//
// The cloud keeps one names list per person: { <sha256>: { n: the name given in Photo Hub, t: when it was given (ms) } }. The name a photo
// was backed up with stays in its stored file's own details; this list says what it is called now. When two devices disagree the LATER
// rename wins, photo by photo. A name is only ever a name: nothing here moves, copies or deletes a photo.

export const LIMITS = Object.freeze({ name: 120, items: 100000, bytes: 8 * 1024 * 1024 });
const SHA = /^[0-9a-f]{64}$/;
const SKEW_MS = 5 * 60 * 1000;   // a device whose clock runs ahead can't make its rename win for ever: past this, it counts as "now"
// Letters a file name can't hold on Windows (the PC copy) or Android: < > : " / \ | ? * and control characters.
const BAD = /[<>:"/\\|?*\u0000-\u001f\u007f]/g;

/** A name as a file can carry it: bad letters out, no spaces or dots at the ends (Windows drops them), not hidden (no leading dot),
 *  at most LIMITS.name letters. '' when nothing usable is left. */
export function cleanName(s) {
  let n = String(s == null ? '' : s).replace(BAD, '').replace(/\s+/g, ' ');
  n = n.replace(/^[\s.]+/, '').replace(/[\s.]+$/, '');
  if (n.length > LIMITS.name) {
    const dot = n.lastIndexOf('.'), ext = dot > 0 && n.length - dot <= 8 ? n.slice(dot) : '';
    n = n.slice(0, LIMITS.name - ext.length).replace(/[\s.]+$/, '') + ext;
  }
  return n;
}

/** 'Beach day.jpg' -> ['Beach day', '.jpg']; a name with no ending (or only a dot first) -> [name, '']. The ending is at most 7 letters. */
export function splitExt(name) {
  const s = String(name || ''), dot = s.lastIndexOf('.');
  if (dot <= 0 || s.length - dot > 8 || !/^\.[A-Za-z0-9]+$/.test(s.slice(dot))) return [s, ''];
  return [s.slice(0, dot), s.slice(dot)];
}
/** The name typed for the first part + the photo's own ending (the ending never changes - a .jpg stays a .jpg). '' when it is not usable. */
export function withEnding(typed, oldName) {
  const ext = splitExt(oldName)[1];
  let base = cleanName(typed);
  if (ext && base.toLowerCase().endsWith(ext.toLowerCase())) base = base.slice(0, -ext.length).replace(/[\s.]+$/, '');   // typed the ending too
  if (!base) return '';
  return cleanName(base.slice(0, LIMITS.name - ext.length) + ext);
}

const when = (t, now) => { const x = Math.round(Number(t)); return Number.isFinite(x) && x > 0 ? (now && x > now + SKEW_MS ? now : x) : 0; };

/** A tidy copy: only real SHA-256 names, a usable name and a time. now (ms) caps a time from a clock that runs ahead. */
export function cleanNames(obj, now = 0) {
  const out = {};
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const [sha, v] of Object.entries(obj)) {
    if (!SHA.test(sha) || !v || typeof v !== 'object') continue;
    const n = cleanName(v.n), t = when(v.t, now);
    if (n && t) out[sha] = { n, t };
  }
  return out;
}

/** Which of two names for one photo stands: the later one; the same time -> the one that sorts first (every device picks the same). */
export function pick(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  if (a.t !== b.t) return a.t > b.t ? a : b;
  return a.n <= b.n ? a : b;
}
/** Both lists together, photo by photo (a new object; a and b are not changed). */
export function mergeNames(a, b) {
  const out = { ...(a || {}) };
  for (const [sha, v] of Object.entries(b || {})) out[sha] = pick(out[sha], v);
  return out;
}
/** true when both lists say the same. */
export function sameNames(a, b) {
  const ka = Object.keys(a || {}), kb = Object.keys(b || {});
  if (ka.length !== kb.length) return false;
  for (const k of ka) { const x = a[k], y = b[k]; if (!y || x.n !== y.n || x.t !== y.t) return false; }
  return true;
}
