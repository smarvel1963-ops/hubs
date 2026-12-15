// backup-marks.js - C:\MarvelApps\photohub\www\js\lib\backup-marks.js
// 12/05 BACKUP CENTER - THE BACKED-UP MARK (Scott "Yes, build them"; the blueprint: "Show exactly which photos have been securely
// backed up"). A small green check on a photo in the grids = that exact version of the photo is in your cloud backup: the cloud said it
// holds the whole file (same size, same SHA-256) when it was sent - backup-engine.js never marks a photo done before that check.
// Where it comes from:
//   - the phone's backup journal (android BackupWorker, shared by the app and the hourly background backup) - id + the file version
//     (modified time, seconds) it was backed up at; an edited photo loses its mark until the new version is backed up
//   - the app's own backup engine (backup/runner.js records) - the phone app, and the web version's picks this visit
// A photo kept only in the cloud already shows the cloud sign (photos.js .incloud) and needs no mark.
// Screens call refresh() as they open; when the list changes every visible grid gets its marks (paint), so no screen has to listen.

import * as runner from '../backup/runner.js';

export const BADGE = '<span class="bk" title="Backed up">&#10003;</span>';
const native = new Map();   // phone id -> Map(backed-up version (modified, seconds) -> its SHA-256)
const engine = new Map();   // photo id -> dateModified (ms) of the version the engine backed up (0 = any)
const engineSha = new Map();   // 0.19.0 photo id -> that version's SHA-256
let loaded = false, loading = null, lastAt = 0, lastDone = -1, lastPhase = '';
const listeners = new Set();
const REFRESH_MS = 20 * 1000;

const sec = (ms) => Math.round((Number(ms) || 0) / 1000);

/** true when this photo (this version) is backed up. */
export function isSafe(it) {
  if (!it) return false;
  if (it.cloud) return true;
  return isSafeId(it.id, it.dateModified);
}
export function isSafeId(id, dateModified) {
  id = String(id);
  const m = Number(dateModified) || 0;
  const n = native.get(id);
  if (!m) return false;   // version unknown: no mark rather than a wrong one
  if (n && n.has(sec(m))) return true;
  return engine.has(id) && engine.get(id) === m;
}
export const ready = () => loaded;
runner.setKept((id, dateModified) => { const n = native.get(String(id)); return (n && n.get(sec(dateModified))) || null; });   // 0.29.0 the cloud name of a photo that went up with Photo Hub closed
/** 0.19.0 One library (lib/library.js): every backed-up photo version - [phone id, version (seconds), sha256]. */
export function* rows() {
  for (const [id, m] of native) for (const [sec, sha] of m) if (sha) yield [id, sec, sha];
  for (const [id, sha] of engineSha) yield [id, sec(engine.get(id)), sha];
}
/** How many versions are known (a cheap "did it change"). */
export const known = () => { let n = engineSha.size; for (const m of native.values()) n += m.size; return n; };
/** fn() after each change of the list. Returns a function that stops it. */
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** Reads the journal + the engine again (at most every 20 s unless force). */
export function refresh({ force = false } = {}) {
  if (loading) return loading;
  if (!force && loaded && Date.now() - lastAt < REFRESH_MS) return Promise.resolve();
  loading = (async () => {
    try {
      const d = await runner.doneList();
      native.clear();
      if (d && Array.isArray(d.ids)) d.ids.forEach((id, i) => {
        const k = String(id), s = native.get(k) || new Map();
        s.set(Number((d.mods || [])[i]) || 0, String((d.shas || [])[i] || '')); native.set(k, s);
      });
      engine.clear();
      engineSha.clear();
      for (const r of runner.records()) if (r && r.status === 'backed_up' && r.verifiedAt) { engine.set(String(r.id), Number(r.photo && r.photo.dateModified) || 0); if (r.sha256) engineSha.set(String(r.id), r.sha256); }
      loaded = true; lastAt = Date.now();
      runner.keptChanged();   // 0.29.0
      paint(typeof document !== 'undefined' ? document : null);
      for (const fn of listeners) { try { fn(); } catch (e) { /* a screen that is gone */ } }
    } finally { loading = null; }
  })();
  return loading;
}

/** Puts the mark on every photo cell under root that is backed up and has none yet (cells carry data-id + data-m). */
export function paint(root) {
  if (!root || !root.querySelectorAll) return;
  for (const c of root.querySelectorAll('.cell[data-id], .tl-cell[data-id]')) {
    if (c.querySelector('.bk, .incloud')) continue;
    if (isSafeId(c.dataset.id, c.dataset.m)) c.insertAdjacentHTML('beforeend', BADGE);
  }
}

// a backup pass that backed photos up: read the list again (throttled), so marks appear while you look
runner.onStatus((s) => {
  const n = s && s.summary ? s.summary.backedUp : -1;
  if (s && (s.phase === 'done' || n !== lastDone || s.phase !== lastPhase)) { lastDone = n; lastPhase = s.phase; refresh({ force: s.phase === 'done' || s.phase === 'idle' }).catch(() => null); }   // idle = somebody else signed in, or nobody
});
