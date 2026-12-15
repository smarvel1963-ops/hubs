// vault-store.js - C:\MarvelApps\photohub\www\js\lib\vault-store.js
// PRIVATE VAULT storage (Scott 11/22: "we also need private session that needs code to view for photo hub").
// Photos and videos put in the vault are SCRAMBLED with the person's code (AES-GCM 256, key made from the code with PBKDF2-SHA256,
// 250,000 rounds, a random salt) and kept on this phone (IndexedDB). Marvel Corp never sees the code or the photos. Without the code
// nobody can open them - and a forgotten code can't be reset, only the whole vault erased.
// 12/05 CLOUD COPY (Scott: "Same code"): lib/vault-cloud.js keeps a copy of the SCRAMBLED items in the person's cloud and any phone opens
// it with the same code. The functions below marked "for the cloud copy" hand it the scrambled pieces as they are - nothing is opened.
// The key lives in memory only while the vault is open; lock() forgets it.
// 11/26 ONCE A SESSION (Scott's Day Hub list 11/25: "You shouldn't have to enter the vault password over and over during the same session"):
// once the code is typed the vault stays open for this run of Photo Hub - leaving the vault or switching apps no longer locks it.
// 12/06 OPEN UNTIL PHOTO HUB CLOSES (Scott: "AND STAYS OPEN TILL APP CLOSES THEN RELOCKS"): the 15-minute lock is gone. It locks when you
// tap Lock or when Photo Hub is closed (the key was only ever in memory, so a closed app - or one Android shut - opens locked).
// 12/06 FINGERPRINT (lib/vault-bio.js): the phone app can open it with a fingerprint instead of the typed code - unlockKnown() below.

import { newest } from './timeline.js';   // 0.28.2

const DB = 'photohub-vault', VER = 1, ROUNDS = 250000, CHECK = 'photohub-vault-ok';
const LS_TRIES = 'photohub.vault.tries';
// the cloud copy's notes on this phone (lib/vault-cloud.js): which account + lock this vault is kept under, removals still to send to it,
// and a "Forgot your code" erase still to do in it
export const LS_CLOUD = 'photohub.vault.cloud', LS_GONE = 'photohub.vault.cloudGone', LS_ERASE = 'photohub.vault.cloudErase';
let key = null, keySalt = null;   // keySalt = the lock the open key belongs to
const lockFns = new Set();

function opened(k, salt) { key = k; keySalt = salt; }
/** fn() runs each time the vault locks (Lock, Forgot your code). Returns a function that stops it. */
export function onLock(fn) { lockFns.add(fn); return () => lockFns.delete(fn); }

function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
      if (!d.objectStoreNames.contains('items')) d.createObjectStore('items', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    let out;
    Promise.resolve(fn(t.objectStore(store))).then((v) => { out = v; });
    t.oncomplete = () => { d.close(); resolve(out); };
    t.onerror = () => { d.close(); reject(t.error); };
    t.onabort = () => { d.close(); reject(t.error); };
  });
}
const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

async function derive(code, salt, rounds = ROUNDS) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(code)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: rounds || ROUNDS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
// all three stores in ONE transaction - all of it lands or none of it does
async function txAll(fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(['meta', 'items', 'blobs'], 'readwrite');
    fn(t);
    t.oncomplete = () => { d.close(); resolve(); };
    t.onerror = () => { d.close(); reject(t.error); };
    t.onabort = () => { d.close(); reject(t.error); };
  });
}
const sameSalt = (a, b) => {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
// a change that belongs to ONE vault: fn(t) runs only while the lock is still `salt` - a vault erased ("Forgot your code") or moved into the
// cloud's one meanwhile gets nothing written into it. -> true when written
async function txIfLock(salt, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(['meta', 'items', 'blobs'], 'readwrite');
    let done = false;
    const r = t.objectStore('meta').get('lock');
    r.onsuccess = () => { if (r.result && sameSalt(r.result.salt, salt)) { fn(t); done = true; } };
    t.oncomplete = () => { d.close(); resolve(done); };
    t.onerror = () => { d.close(); reject(t.error); };
    t.onabort = () => { d.close(); reject(t.error); };
  });
}
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
async function seal(k, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, data) };
}
const open = (k, box) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, k, box.data);

export async function hasCode() { return !!(await tx('meta', 'readonly', (s) => req(s.get('lock')))); }
export function isOpen() { return !!key; }
export function lock() {
  const was = !!key;
  key = null; keySalt = null;
  if (was) lockFns.forEach((fn) => { try { fn(); } catch (e) { /* a screen that is gone */ } });
}

/** First time: the code becomes the vault's key. 4 to 8 digits. */
export async function setCode(code) {
  if (!/^\d{4,8}$/.test(String(code))) throw new Error('Use 4 to 8 numbers.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const k = await derive(code, salt);
  const check = await seal(k, new TextEncoder().encode(CHECK));
  await tx('meta', 'readwrite', (s) => s.put({ salt, rounds: ROUNDS, check }, 'lock'));
  opened(k, salt);
}

/** Wait time after wrong codes: 5 wrong -> 30 s, then doubling, up to 15 minutes. */
export function waitSeconds() {
  try { const t = JSON.parse(localStorage.getItem(LS_TRIES) || '{}'); return Math.max(0, Math.ceil(((t.until || 0) - Date.now()) / 1000)); } catch (e) { return 0; }
}
function wrong() {
  let t = {}; try { t = JSON.parse(localStorage.getItem(LS_TRIES) || '{}'); } catch (e) { t = {}; }
  t.n = (t.n || 0) + 1;
  if (t.n >= 5) t.until = Date.now() + Math.min(900, 30 * 2 ** (t.n - 5)) * 1000;
  try { localStorage.setItem(LS_TRIES, JSON.stringify(t)); } catch (e) { /* private mode */ }
}

/** true = open. A wrong code counts toward the wait. */
export async function unlock(code) {
  if (waitSeconds() > 0) return false;
  const m = await tx('meta', 'readonly', (s) => req(s.get('lock')));
  if (!m) return false;
  const k = await derive(code, m.salt, m.rounds);
  try {
    const ok = new TextDecoder().decode(await open(k, m.check)) === CHECK;
    if (!ok) throw new Error('no');
  } catch (e) { wrong(); return false; }
  try { localStorage.removeItem(LS_TRIES); } catch (e) { /* ignore */ }
  opened(k, m.salt);
  return true;
}

/** 12/06 the code the phone kept behind the fingerprint (lib/vault-bio.js): opens the vault like a typed code, but the fingerprint was
 *  the check, so a code that no longer opens it (the vault took another code) is not counted as a wrong try. true = open. */
export async function unlockKnown(code) {
  const m = await tx('meta', 'readonly', (s) => req(s.get('lock')));
  const k = await keyFor(code, m);
  if (!k) return false;
  try { localStorage.removeItem(LS_TRIES); } catch (e) { /* ignore */ }
  opened(k, m.salt);
  return true;
}

/** Puts a photo / video in the vault (scrambled). thumb = a small JPEG Blob or null. */
export async function add(file, thumb, info = {}) {
  const k = key, salt = keySalt;   // 12/05: read together - a vault moving into the cloud's one swaps both
  if (!k) throw new Error('The vault is locked.');
  const id = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const body = await seal(k, await file.arrayBuffer());
  const tb = thumb ? await seal(k, await thumb.arrayBuffer()) : null;
  const name = await seal(k, new TextEncoder().encode(JSON.stringify({ name: file.name, mime: file.type, date: info.date || file.lastModified || Date.now() })));
  const type = /^video\//.test(file.type) ? 'video' : 'image';
  const row = { id, type, size: file.size, added: Date.now(), name, thumb: tb, durationMs: info.durationMs || null };
  // one step, and only while the vault is still the one this key opens (it can move into the cloud's vault meanwhile)
  if (!(await txIfLock(salt, (t) => { t.objectStore('blobs').put(body, id); t.objectStore('items').put(row); }))) {
    throw new Error('The vault changed while this was going in - add it again.');
  }
  return id;
}

/** Everything in the vault, newest first, with thumbnails opened as object URLs (the caller revokes them). */
export async function list() {
  if (!key) throw new Error('The vault is locked.');
  const rows = await tx('items', 'readonly', (s) => req(s.getAll()));
  const out = [];
  for (const r of rows) {
    let meta = {}; try { meta = JSON.parse(new TextDecoder().decode(await open(key, r.name))); } catch (e) { meta = {}; }
    let thumbUrl = '';
    if (r.thumb) { try { thumbUrl = URL.createObjectURL(new Blob([await open(key, r.thumb)], { type: 'image/jpeg' })); } catch (e) { thumbUrl = ''; } }
    out.push({ id: r.id, type: r.type, size: r.size, added: r.added, durationMs: r.durationMs, name: meta.name || '', mime: meta.mime || '', date: meta.date || r.added, thumbUrl });
  }
  return out.sort(newest);
}

/** The full photo / video, opened, as an object URL (the caller revokes it). */
export async function fullUrl(item) {
  if (!key) throw new Error('The vault is locked.');
  const box = await tx('blobs', 'readonly', (s) => req(s.get(item.id)));
  if (!box) return '';
  return URL.createObjectURL(new Blob([await open(key, box)], { type: item.mime || (item.type === 'video' ? 'video/mp4' : 'image/jpeg') }));
}

export async function remove(id) {
  // kept in the cloud too: the removal goes there next (and from there to every other phone) - noted BEFORE it goes here, so a phone
  // switched off in between still sends it
  if (lsGet(LS_CLOUD)) {
    let g = []; try { g = JSON.parse(lsGet(LS_GONE) || '[]'); } catch (e) { g = []; }
    if (!g.includes(id)) g.push(id);
    lsSet(LS_GONE, JSON.stringify(g.slice(-20000)));
  }
  await txAll((t) => { t.objectStore('blobs').delete(id); t.objectStore('items').delete(id); });
}

/** Forgot the code: everything in the vault is deleted for good and a new code can be set. The vault's cloud copy goes too (lib/vault-cloud.js
 *  does it next time it can; local = true leaves the cloud alone - it was erased on another phone already). */
export async function eraseAll(local = false) {
  lock();
  try { localStorage.removeItem(LS_TRIES); } catch (e) { /* ignore */ }
  let bound = null; try { bound = JSON.parse(lsGet(LS_CLOUD) || 'null'); } catch (e) { bound = null; }
  if (bound && bound.uid && !local) lsSet(LS_ERASE, bound.uid);
  lsSet(LS_CLOUD, null); lsSet(LS_GONE, null);
  import('./vault-bio.js').then((b) => b.forgetAll()).catch(() => { /* web version / older app */ });   // 12/06 the fingerprint's kept code goes too
  await new Promise((resolve) => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = () => resolve(); });
}

// ---------------------------------------------------------------- for the cloud copy (lib/vault-cloud.js)
/** The vault's lock as kept here: { salt, rounds, check } or null. */
export async function lockMeta() { return tx('meta', 'readonly', (s) => req(s.get('lock'))); }
/** Every item as kept here (still scrambled). */
export async function rawItems() { return tx('items', 'readonly', (s) => req(s.getAll())); }
/** 12/06 Storage & Plan: how many items and how big (their own sizes), one row at a time - no code needed, nothing is opened. */
export async function sizes() {
  return tx('items', 'readonly', (s) => new Promise((res, rej) => {
    let count = 0, bytes = 0;
    const c = s.openCursor();
    c.onsuccess = () => { const cur = c.result; if (!cur) { res({ count, bytes }); return; } count++; bytes += Number(cur.value.size) || 0; cur.continue(); };
    c.onerror = () => rej(c.error);
  }));
}
/** One item's scrambled photo / video ({ iv, data }) or undefined. */
export async function rawBlob(id) { return tx('blobs', 'readonly', (s) => req(s.get(id))); }
/** An item exactly as another phone scrambled it (same lock, same code) - only while this phone's lock is still `salt`. -> written? */
export async function putRaw(row, body, salt) {
  return txIfLock(salt, (t) => { t.objectStore('blobs').put(body, row.id); t.objectStore('items').put(row); });
}
/** Drops an item from this phone only (it was removed on another phone) - only while the lock is still `salt`. */
export async function removeLocal(id, salt) {
  return txIfLock(salt, (t) => { t.objectStore('blobs').delete(id); t.objectStore('items').delete(id); });
}
/** The key a code gives for a lock, or null when the code does not open it. Not counted as a wrong try. */
export async function keyFor(code, m) {
  if (!m || !m.salt || !m.check) return null;
  const k = await derive(code, m.salt, m.rounds);
  try { return new TextDecoder().decode(await open(k, m.check)) === CHECK ? k : null; } catch (e) { return null; }
}
/** Like keyFor, but a wrong code counts toward the wait (the code of a vault this phone does not hold yet). null = wrong, or waiting. */
export async function tryKey(code, m) {
  if (waitSeconds() > 0) return null;
  const k = await keyFor(code, m);
  if (!k) { wrong(); return null; }
  try { localStorage.removeItem(LS_TRIES); } catch (e) { /* ignore */ }
  return k;
}
/** A new phone opening the vault kept in the cloud: the right code keeps its lock here and opens it. A wrong one counts toward the wait. */
export async function adoptLock(code, m) {
  const k = await tryKey(code, m);
  if (!k) return false;
  await tx('meta', 'readwrite', (s) => s.put({ salt: m.salt, rounds: m.rounds || ROUNDS, check: m.check }, 'lock'));
  opened(k, m.salt);
  return true;
}
/** One of this vault's items scrambled again under another lock's key k2 (moving it into the vault kept in the cloud). Needs the vault open. */
export async function reseal(row, body, k2, newId) {
  if (!key) throw new Error('The vault is locked.');
  const re = async (box) => (box ? seal(k2, await open(key, box)) : null);
  return { row: { ...row, id: newId, name: await re(row.name), thumb: await re(row.thumb) }, body: await re(body) };
}
/** This phone's vault becomes the one kept in the cloud: its own items are cleared (they were moved into the cloud's vault first) and the
 *  cloud's lock is kept here - in one step, so a phone switched off half-way never has items its lock can't open. It happens only while
 *  this phone's lock is still `fromSalt` and every item here is one of `moved`. -> 'ok' | 'more' (one went in meanwhile: move it too, then
 *  ask again) | 'gone' (the vault here was erased or replaced meanwhile - nothing changed) */
export async function replaceWith(m, k2, moved, fromSalt) {
  const d = await db();
  const out = await new Promise((resolve, reject) => {
    const t = d.transaction(['meta', 'items', 'blobs'], 'readwrite');
    let res = 'gone';
    const r = t.objectStore('meta').get('lock');
    r.onsuccess = () => {
      if (!r.result || !sameSalt(r.result.salt, fromSalt)) return;
      const ids = t.objectStore('items').getAllKeys();
      ids.onsuccess = () => {
        if (ids.result.some((id) => !moved.has(id))) { res = 'more'; return; }
        t.objectStore('items').clear(); t.objectStore('blobs').clear();
        t.objectStore('meta').put({ salt: m.salt, rounds: m.rounds || ROUNDS, check: m.check }, 'lock');
        res = 'ok';
      };
    };
    t.oncomplete = () => { d.close(); resolve(res); };
    t.onerror = () => { d.close(); reject(t.error); };
    t.onabort = () => { d.close(); reject(t.error); };
  });
  if (out === 'ok') opened(k2, m.salt);
  return out;
}
