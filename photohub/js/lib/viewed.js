// viewed.js - C:\MarvelApps\photohub\www\js\lib\viewed.js
// WHICH PHOTOS YOU OPENED, AND WHEN (0.19.0, Scott 12/12: "Photos I haven't looked at in five years"). Photo Hub never noted this before,
// so it starts counting the first time this version opens, and search says so. Kept on this phone only (IndexedDB): the photo's key (the
// same one hearts and albums use) and the last time it was opened full size. Nothing is sent anywhere.

import { sigOf } from './mine.js';

const DB = 'photohub-viewed', STORE = 'v', SINCE = 'photohub.viewedSince';
let dbp = null, mem = null;

function db() {
  if (typeof indexedDB === 'undefined' || !indexedDB) return Promise.reject(new Error('no storage'));
  if (!dbp) {
    dbp = new Promise((ok, no) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
    dbp.catch(() => { dbp = null; });
  }
  return dbp;
}
/** When Photo Hub started noting it (ms). Call it when the app starts. */
export function since() {
  let t = 0;
  try { t = Number(localStorage.getItem(SINCE)) || 0; if (!t) { t = Date.now(); localStorage.setItem(SINCE, String(t)); } } catch (e) { t = t || Date.now(); }
  return t;
}
async function load() {
  if (mem) return mem;
  const m = new Map();
  try {
    const d = await db();
    await new Promise((ok, no) => {
      const q = d.transaction(STORE).objectStore(STORE).openCursor();
      q.onsuccess = () => { const c = q.result; if (!c) return ok(); m.set(String(c.key), Number(c.value) || 0); c.continue(); };
      q.onerror = () => no(q.error);
    });
  } catch (e) { /* no storage: only this visit's looks are known */ }
  mem = mem || m;
  return mem;
}
/** This photo was opened full size just now. */
export async function note(it) {
  if (!it) return;
  since();
  const k = sigOf(it), t = Date.now();
  (await load()).set(k, t);
  try { const d = await db(); d.transaction(STORE, 'readwrite').objectStore(STORE).put(t, k); } catch (e) { /* this visit only */ }
}
/** -> fn(item) = when it was last opened (0 = not since since()). */
export async function reader() { const m = await load(); return (it) => m.get(sigOf(it)) || 0; }
/** Forget all of it (Forget my photos). */
export async function forget() { mem = new Map(); try { localStorage.removeItem(SINCE); const d = await db(); d.transaction(STORE, 'readwrite').objectStore(STORE).clear(); } catch (e) { /* nothing kept */ } }
