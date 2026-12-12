// thumb-store.js - C:\MarvelApps\photohub\www\js\lib\thumb-store.js
// SMALL COPIES KEPT ON THE PHONE (0.18.0, Scott 12/12: "speed of thumbnails from server"). The small pictures of photos that live only in
// the cloud are kept here between app starts, so a folder you looked at before opens right away (and without the internet).
//   - Only small copies, only of your own cloud photos, only on this phone / in this browser (IndexedDB).
//   - At most CAP_BYTES. Past that, the ones not looked at for the longest go first, down to 80%.
//   - Wiped when you sign out or someone else signs in (owner()); one photo's copy goes when the photo is deleted (drop()).
// Every call is safe to make when the browser has no storage (private mode, full disk): it just remembers nothing.

const DB = 'photohub-small';
const OWNER = 'photohub.smallOwner';
export const CAP_BYTES = 200 * 1000 * 1000;   // about 8,000 small pictures
const KEEP = 0.8;
const TOUCH_MS = 4000;

let uid = '';            // whose copies may be read and written right now ('' = nobody signed in: nothing is read or written)
let cap = CAP_BYTES;
let opening = null;
let total = null;        // bytes kept, counted once and then kept up to date
let trimming = false;
const touched = new Map();   // key -> when it was last looked at, written together every few seconds
let touchT = null;

const has = () => typeof indexedDB !== 'undefined' && !!indexedDB;
const key = (sha) => `${uid}/${sha}`;

function open() {
  if (!has()) return Promise.reject(new Error('no storage'));
  if (!opening) {
    opening = new Promise((ok, no) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('pic', { keyPath: 'k' }); r.result.createObjectStore('meta', { keyPath: 'k' }); };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null; }; ok(r.result); };
      r.onerror = () => { opening = null; no(r.error); };
    });
  }
  return opening;
}
async function tx(mode, fn) {
  const d = await open();
  return new Promise((ok, no) => {
    const t = d.transaction(['pic', 'meta'], mode);
    let out;
    fn(t.objectStore('pic'), t.objectStore('meta'), (v) => { out = v; }, t);
    t.oncomplete = () => ok(out);
    t.onerror = t.onabort = () => no(t.error || new Error('storage'));
  });
}

/** Who is signed in (their id, or '' for nobody). wipe = they signed out. A different person than last time: the old copies go first. */
export async function owner(id, { wipe = false } = {}) {
  const next = String(id || '');
  let last = '';
  try { last = localStorage.getItem(OWNER) || ''; } catch (e) { /* private mode */ }
  uid = '';                                     // nothing is read or written while the old ones go
  if (wipe || (next && last && last !== next)) await clear();
  try { if (next) localStorage.setItem(OWNER, next); else if (wipe) localStorage.removeItem(OWNER); } catch (e) { /* private mode */ }
  uid = next;
}

/** The kept small copy (a Blob), or null. */
export async function get(sha) {
  if (!uid) return null;
  const k = key(sha);
  try {
    const row = await tx('readonly', (pic, meta, done) => { const r = pic.get(k); r.onsuccess = () => done(r.result); });
    if (!row || !row.b || k !== key(sha)) return null;   // signed out while it was being read
    touched.set(k, Date.now());
    if (!touchT) touchT = setTimeout(flushTouched, TOUCH_MS);
    return new Blob([row.b], { type: row.type || 'image/jpeg' });
  } catch (e) { return null; }
}

async function flushTouched() {
  touchT = null;
  const list = [...touched]; touched.clear();
  try {
    await tx('readwrite', (pic, meta) => {
      for (const [k, t] of list) { const r = meta.get(k); r.onsuccess = () => { if (r.result) { r.result.t = t; meta.put(r.result); } }; }
    });
  } catch (e) { /* only the order they are cleaned up in */ }
}

/** Keeps one small copy. Never throws; a full phone just does not keep it. */
export async function put(sha, blob) {
  if (!uid || !blob || !blob.size) return false;
  const k = key(sha);
  try {
    const b = await blob.arrayBuffer();
    if (!uid || k !== key(sha)) return false;   // signed out meanwhile
    if (total === null) await count();
    if (!uid || k !== key(sha)) return false;   // ...or while it was counting
    let was = 0;
    await tx('readwrite', (pic, meta) => {
      const r = meta.get(k);
      r.onsuccess = () => { was = r.result ? r.result.n : 0; pic.put({ k, b, type: blob.type || 'image/jpeg' }); meta.put({ k, n: b.byteLength, t: Date.now() }); };
    });
    total = Math.max(0, (total || 0) - was) + b.byteLength;
    if (total > cap) await trim();
    return true;
  } catch (e) { return false; }
}

/** These photos were deleted: their small copies go from this phone too. */
export async function drop(shas) {
  const ks = [].concat(shas || []).map(key);
  if (!uid || !ks.length) return;
  for (const k of ks) touched.delete(k);
  try { await tx('readwrite', (pic, meta) => { for (const k of ks) { pic.delete(k); meta.delete(k); } }); total = null; } catch (e) { /* nothing kept */ }
}

/** Everything kept here goes (sign-out, another account). */
export async function clear() {
  touched.clear();
  try { await tx('readwrite', (pic, meta) => { pic.clear(); meta.clear(); }); } catch (e) { /* nothing kept */ }
  total = 0;
}

async function rows() { try { return (await tx('readonly', (pic, meta, done) => { const r = meta.getAll(); r.onsuccess = () => done(r.result || []); })) || []; } catch (e) { return []; } }
async function count() { total = (await rows()).reduce((s, r) => s + (r.n || 0), 0); return total; }

async function trim() {
  if (trimming) return;
  trimming = true;
  try {
    const all = (await rows()).map((r) => ({ ...r, t: touched.get(r.k) || r.t })).sort((a, b) => a.t - b.t);   // longest not looked at first
    let sum = all.reduce((s, r) => s + r.n, 0);
    const out = [];
    for (const r of all) { if (sum <= cap * KEEP) break; out.push(r.k); sum -= r.n; }
    if (out.length) await tx('readwrite', (pic, meta) => { for (const k of out) { pic.delete(k); meta.delete(k); } });
    total = sum;
  } catch (e) { total = null; } finally { trimming = false; }
}

/** How many small copies are kept on this phone and how much space they take. */
export async function stats() { const r = await rows(); return { count: r.length, bytes: r.reduce((s, x) => s + (x.n || 0), 0), cap }; }
/** Tests only: a smaller limit. */
export function setCap(n) { cap = n; }
