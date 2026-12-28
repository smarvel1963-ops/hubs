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
// 0.39.1 BIG VIDEOS GO IN, IN PIECES (Scott 12/27: "photo still not allowing large vid transfers this is a must" -> "vault"). Before, a photo or
// video was read whole into the phone's memory and scrambled in one go, so a long video ran the phone out of memory, and one kept only in
// your cloud was refused over 200 MB. Now anything over IN_PARTS is scrambled PART bytes at a time as it is read (addParts): each piece is
// kept on its own (blobs "<id>.<n>", its own random start), so only one piece is ever in memory. Opening it (fullUrl) puts the pieces back
// together one by one. The item says parts = how many. Smaller ones are kept exactly as before. Pieces left by a run cut short (the app
// closed half-way) are cleared the next time the vault opens (tidy).

import { newest } from './timeline.js';   // 0.28.2

const DB = 'photohub-vault', VER = 1, ROUNDS = 250000, CHECK = 'photohub-vault-ok';
/** 0.39.1 over this an item is kept in pieces of PART bytes (the cloud copy takes up to 64 MB - lib/vault-cloud.js - so it is the same line). */
export const IN_PARTS = 62 * 1024 * 1024, PART = 4 * 1024 * 1024;
const partKey = (id, n) => `${id}.${n}`;
const partsOf = (id) => IDBKeyRange.bound(`${id}.`, `${id}.\uffff`);   // every piece of one item (an id never has a dot)
const writing = new Set();   // items whose pieces are going in right now: tidy() leaves them alone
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
const newId = () => 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export async function add(file, thumb, info = {}) {
  const k = key, salt = keySalt;   // 12/05: read together - a vault moving into the cloud's one swaps both
  if (!k) throw new Error('The vault is locked.');
  if (file.size > IN_PARTS) return addParts({ name: file.name, type: file.type, expect: file.size }, slices(file), thumb, { ...info, date: info.date || file.lastModified });   // 0.39.1
  const id = newId();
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

/** 0.39.1 A file read PART bytes at a time (a picked file stays on the phone's storage until each piece is read). */
async function* slices(file) {
  for (let at = 0; at < file.size; at += PART) yield new Uint8Array(await file.slice(at, Math.min(file.size, at + PART)).arrayBuffer());
}

/** 0.39.1 A big photo / video into the vault a piece at a time. meta = { name, type, expect (its size when known, else 0) }; pieces = the bytes as
 *  they come (any sizes - an async iterable of Uint8Array). info = { date, durationMs, check(total) -> true when it came whole (a cloud video:
 *  its fingerprint), progress(bytes, expect) }. Nothing is kept unless every piece went in and the check said yes. -> its id */
export async function addParts(meta, pieces, thumb = null, info = {}) {
  const k = key, salt = keySalt;
  const stop = async () => { try { if (meta.cancel) await meta.cancel(); } catch (e) { /* already stopped */ } };   // review: the download / the phone file let go
  if (!k) { await stop(); throw Object.assign(new Error('The vault is locked.'), { code: 'vault' }); }
  const id = newId(), expect = Number(meta.expect) || 0;
  let n = 0, total = 0, fill = 0;
  const buf = new Uint8Array(PART);
  const changed = () => Object.assign(new Error('The vault changed while this was going in - add it again.'), { code: 'vault' });
  const put = async (bytes) => {
    // Lock: it stops (and goes in again with the code). review: only a LOCK stops it - opened again with the code meanwhile (a new key, the same
    // lock) it goes on; a vault that moved into the cloud's one meanwhile is refused by txIfLock below (the salt changed)
    if (!key) throw Object.assign(new Error('The vault was locked while this was going in.'), { code: 'vault' });
    const box = await seal(k, bytes);   // the bytes are copied the moment it starts, so the buffer can take the next piece
    if (!(await txIfLock(salt, (t) => t.objectStore('blobs').put(box, partKey(id, n))))) throw changed();
    n++;
  };
  writing.add(id);
  try {
    for await (const p of pieces) {
      const d = p instanceof Uint8Array ? p : new Uint8Array(p);
      for (let off = 0; off < d.length;) {
        const take = Math.min(PART - fill, d.length - off);
        buf.set(d.subarray(off, off + take), fill); fill += take; off += take; total += take;
        if (fill === PART) { await put(buf); fill = 0; if (info.progress) try { info.progress(total, expect); } catch (e) { /* only a note */ } }
      }
    }
    if (fill) await put(buf.slice(0, fill));
    if (!total) throw new Error('It came empty');
    if (expect && total !== expect) throw Object.assign(new Error('It came cut short - add it again.'), { code: 'short' });
    if (info.check && !(await info.check(total))) throw Object.assign(new Error('It came damaged - add it again.'), { code: 'damaged' });
    const tb = thumb ? await seal(k, await thumb.arrayBuffer()) : null;
    const name = await seal(k, new TextEncoder().encode(JSON.stringify({ name: meta.name || 'video', mime: meta.type || '', date: info.date || Date.now() })));
    const row = { id, type: /^video\//.test(meta.type || '') ? 'video' : 'image', size: total, added: Date.now(), name, thumb: tb, durationMs: info.durationMs || null, parts: n, part: PART };
    // the item shows only now, with every piece in - counted in the same step (review: another tab's tidy() could have cleared them)
    let whole = false;
    if (!(await txIfLock(salt, (t) => { const c = t.objectStore('blobs').count(partsOf(id)); c.onsuccess = () => { if (c.result === n) { t.objectStore('items').put(row); whole = true; } }; }))) throw changed();
    if (!whole) throw Object.assign(new Error('Some of it went missing while it went in - add it again.'), { code: 'damaged' });
    return id;
  } catch (e) {
    await stop();
    await tx('blobs', 'readwrite', (s) => s.delete(partsOf(id))).catch(() => null);   // nothing half in is kept
    throw e;
  } finally { writing.delete(id); }
}

/** 0.39.1 Pieces with no item (a run cut short: the app closed half-way) are cleared - once each time Photo Hub runs, in one step with the list,
 *  so an item that is being written (writing) or has just landed is never touched. */
let tidied = false;
async function tidy() {
  if (tidied) return;
  tidied = true;
  const d = await db();
  await new Promise((resolve) => {
    const t = d.transaction(['items', 'blobs'], 'readwrite');
    const a = t.objectStore('items').getAllKeys(), b = t.objectStore('blobs').getAllKeys();
    b.onsuccess = () => {
      const have = new Set(a.result || []), left = new Set();
      for (const k of b.result || []) { const i = String(k).indexOf('.'); if (i > 0) { const id = String(k).slice(0, i); if (!have.has(id) && !writing.has(id)) left.add(id); } }
      for (const id of left) t.objectStore('blobs').delete(partsOf(id));
    };
    t.oncomplete = t.onerror = t.onabort = () => { d.close(); resolve(); };
  });
}

/** Everything in the vault, newest first, with thumbnails opened as object URLs (the caller revokes them). */
export async function list() {
  if (!key) throw new Error('The vault is locked.');
  await tidy().catch(() => null);
  const rows = await tx('items', 'readonly', (s) => req(s.getAll()));
  const out = [];
  for (const r of rows) {
    let meta = {}; try { meta = JSON.parse(new TextDecoder().decode(await open(key, r.name))); } catch (e) { meta = {}; }
    let thumbUrl = '';
    if (r.thumb) { try { thumbUrl = URL.createObjectURL(new Blob([await open(key, r.thumb)], { type: 'image/jpeg' })); } catch (e) { thumbUrl = ''; } }
    out.push({ id: r.id, type: r.type, size: r.size, added: r.added, durationMs: r.durationMs, name: meta.name || '', mime: meta.mime || '', date: meta.date || r.added, thumbUrl, parts: r.parts || 0 });
  }
  return out.sort(newest);
}

/** The full photo / video, opened, as an object URL (the caller revokes it). 0.39.1 one kept in pieces is put back together piece by piece
 *  (progress(done, all) after each); a missing piece = '' (it can't be opened, it can still be removed). */
export async function fullUrl(item, progress = null) {
  if (!key) throw new Error('The vault is locked.');
  const type = item.mime || (item.type === 'video' ? 'video/mp4' : 'image/jpeg');
  if (item.parts) {
    const k = key, d = await db();
    try {
      let b = new Blob([], { type });
      for (let n = 0; n < item.parts; n++) {
        if (!key) throw new Error('The vault is locked.');   // review: Lock while a big one opens stops it
        const box = await req(d.transaction('blobs', 'readonly').objectStore('blobs').get(partKey(item.id, n)));
        if (!box) return '';
        b = new Blob([b, await open(k, box)], { type });   // each opened piece joins the ones before it, so only one is ever held here
        if (progress) try { progress(n + 1, item.parts); } catch (e) { /* only a note */ }
      }
      return URL.createObjectURL(b);
    } finally { d.close(); }
  }
  const box = await tx('blobs', 'readonly', (s) => req(s.get(item.id)));
  if (!box) return '';
  return URL.createObjectURL(new Blob([await open(key, box)], { type }));
}

export async function remove(id) {
  // kept in the cloud too: the removal goes there next (and from there to every other phone) - noted BEFORE it goes here, so a phone
  // switched off in between still sends it
  if (lsGet(LS_CLOUD)) {
    let g = []; try { g = JSON.parse(lsGet(LS_GONE) || '[]'); } catch (e) { g = []; }
    if (!g.includes(id)) g.push(id);
    lsSet(LS_GONE, JSON.stringify(g.slice(-20000)));
  }
  await txAll((t) => { t.objectStore('blobs').delete(id); t.objectStore('blobs').delete(partsOf(id)); t.objectStore('items').delete(id); });   // 0.39.1 its pieces too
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
/** Every item as kept here (still scrambled). 0.39.1 one with parts is kept in pieces: rawBlob() has nothing for it, and the cloud copy leaves it here. */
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
  return txIfLock(salt, (t) => { t.objectStore('blobs').delete(id); t.objectStore('blobs').delete(partsOf(id)); t.objectStore('items').delete(id); });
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
