// cloud-list.js - C:\MarvelApps\photohub\www\js\lib\cloud-list.js
// WHAT IS IN YOUR CLOUD BACKUP, REMEMBERED ON THIS PHONE (0.19.0, Scott 12/12: one library - phone and cloud photos together). The cloud
// gives its list 1,000 photos a request, so 68,000 photos = about 70 requests. The list is asked for at most every KEEP_MS (or when you
// pull a fresh one) and kept here in between (IndexedDB: name, date, size, kind and SHA-256 - no pictures), so All Photos and search open
// right away, also without the internet. It belongs to one account: signing out or another account wipes it.
//   get()      -> the photos as items the screens can show ({ cloud: true, id: 'c:<sha>', ... }); never waits for the internet when a list is
//                 kept; starts a fresh one in the background when the kept one is old
//   status()   -> { at, n, busy, sofar, error }        onChange(fn) -> the list changed (or moved along while it is being fetched)
//   removed(shas) / added(items)   what this phone just did itself, so it shows at once

import * as account from './account.js';
import { cloudCall } from '../backup/cloud-target.js';
import { newest } from './timeline.js';
import * as names from './names.js';   // 0.39.0 a renamed photo shows its new name (the backed-up name stays in cname)

const DB = 'photohub-library', STORE = 'kv', KEY = 'cloud';
export const KEEP_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const HEX64 = /^[0-9a-f]{64}$/;

let mem = null;          // { uid, at, list: [items], bySha: Map }
let loading = null, going = null, triedAt = 0;
const st = { busy: false, sofar: 0, error: '' };
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function tell(what) { for (const fn of listeners) { try { fn(what); } catch (e) { /* a screen that is gone */ } } }
export const status = () => ({ ...st, at: mem ? mem.at : 0, n: mem ? mem.list.length : 0 });

/** One cloud photo as an item the grids and the viewer can show. */
export function itemOf(sha, { date = 0, name = '', type = '', size = 0 } = {}) {
  return { id: 'c:' + sha, cloud: true, sha256: sha, type: /^video\//.test(type) ? 'video' : 'image', mime: type, name: names.nameFor(sha) || name, cname: name, date: Number(date) || 0, dateModified: 0,
    size: Number(size) || 0, favorite: false, bucketId: 'cloud', bucketName: 'In the cloud' };
}

// ---------------------------------------------------------------- kept on the phone
let dbp = null;
function db() {
  if (typeof indexedDB === 'undefined' || !indexedDB) return Promise.reject(new Error('no storage'));
  if (!dbp) {
    dbp = new Promise((ok, no) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    dbp.catch(() => { dbp = null; });
  }
  return dbp;
}
async function read() {
  const d = await db();
  return new Promise((ok, no) => { const q = d.transaction(STORE).objectStore(STORE).get(KEY); q.onsuccess = () => ok(q.result || null); q.onerror = () => no(q.error); });
}
async function write(v) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction(STORE, 'readwrite');
    if (v) t.objectStore(STORE).put(v, KEY); else t.objectStore(STORE).delete(KEY);
    t.oncomplete = () => ok(); t.onerror = () => no(t.error); t.onabort = () => no(t.error);
  });
}
/** The list as a few long strings and number columns: 100,000 photos are one record of about 10 MB that opens in a moment. */
export function pack(uid, at, list) {
  const n = list.length, dates = new Float64Array(n), sizes = new Float64Array(n), kinds = new Uint8Array(n), mimes = [], at2 = new Map();
  list.forEach((it, i) => {
    dates[i] = it.date; sizes[i] = it.size;
    let k = at2.get(it.mime);
    if (k === undefined) { k = mimes.length < 255 ? mimes.push(it.mime) - 1 : 0; at2.set(it.mime, k); }
    kinds[i] = k;
  });
  return { v: 1, o: 1, uid, at, n, shas: list.map((it) => it.sha256).join(''), names: list.map((it) => String(it.cname ?? it.name).replace(/\n/g, ' ')).join('\n'), dates, sizes, kinds, mimes };
}
export function unpack(r) {
  if (!r || r.v !== 1 || r.shas.length !== r.n * 64) return null;
  const names = r.names.split('\n'), list = new Array(r.n);
  for (let i = 0; i < r.n; i++) list[i] = itemOf(r.shas.slice(i * 64, i * 64 + 64), { date: r.dates[i], size: r.sizes[i], name: names[i] || '', type: r.mimes[r.kinds[i]] || '' });
  return list;
}

const asMem = (uid, at, list) => ({ uid, at, list, bySha: new Map(list.map((it) => [it.sha256, it])) });
const keep = () => (mem ? write(pack(mem.uid, mem.at, mem.list)).catch(() => null) : Promise.resolve());   // no storage: remembered for this visit only

async function who() { try { await account.init(); } catch (e) { /* this build has no sign-in */ } return account.available() && account.current() ? account.current().uid : ''; }

let watching = false;
function watch() {
  if (watching) return; watching = true;
  names.onChange((shas) => {   // 0.39.0 renamed here or on another device: the kept items show the new name at once
    if (!mem) return;
    let hit = false;
    for (const s of shas) { const it = mem.bySha.get(s); if (!it) continue; const n = names.nameFor(s) || it.cname || ''; if (n !== it.name) { it.name = n; hit = true; } }
    if (hit) tell('list');
  });
  account.onChange((u) => { const id = u ? u.uid : ''; if (mem && mem.uid !== id) { mem = null; write(null).catch(() => null); } loading = null; triedAt = 0; st.error = ''; tell('who'); });
}

/** The list as it is kept now (memory, then the phone). null when there is none for this account yet. */
async function kept(uid) {
  if (mem && mem.uid === uid) return mem;
  if (!loading) loading = (async () => {
    const r = await read().catch(() => null);
    if (r && r.uid === uid) {
      const list = unpack(r);
      // 0.32.0 kept newest first: putting 70,000 photos in order each time the app opens took longer than reading them
      if (list) { if (!r.o) { list.sort(newest); later(); } mem = asMem(uid, r.at, list); }
    }
    return mem;
  })().finally(() => { loading = null; });
  await loading;
  return mem && mem.uid === uid ? mem : null;
}

/** Your cloud photos as items, as far as this phone knows them ([] when signed out). Starts a fresh list in the background when it is old. */
export async function get() {
  watch();
  const uid = await who();
  if (!uid) return [];
  const m = await kept(uid);
  if (!m || Date.now() - m.at > KEEP_MS) refresh().catch(() => null);
  return m ? m.list : [];
}
/** The item of one cloud photo, if the list has it. */
export const find = (sha) => (mem ? mem.bySha.get(sha) || null : null);
/** The whole list in memory now ([] when there is none). */
export const peek = () => (mem ? mem.list : []);
/** True once a list for this account is here. */
export const ready = () => !!mem;

/** A fresh list from the cloud now. force: even when one was tried a moment ago. -> true when it came. */
export function refresh({ force = false } = {}) {
  if (going) return going;
  if (!force && Date.now() - triedAt < RETRY_MS) return Promise.resolve(false);
  triedAt = Date.now();
  names.soon(300, { pull: true });   // 0.39.0 a fresh list: what was renamed on other devices comes too
  going = (async () => {
    const uid = await who();
    if (!uid) return false;
    st.busy = true; st.sofar = 0; st.error = ''; tell('busy');
    const started = Date.now(), dropped = new Set(), extra = new Map();
    changes.add({ dropped, extra });
    try {
      const list = await fetchAll(uid, (n) => { st.sofar = n; tell('busy'); });
      if ((await who()) !== uid) return false;
      const seen = new Set(), fresh = [];
      for (const it of list) if (!seen.has(it.sha256) && !dropped.has(it.sha256)) { seen.add(it.sha256); fresh.push(it); }
      for (const [sha, it] of extra) if (!seen.has(sha)) fresh.push(it);   // backed up while the list was on its way
      mem = asMem(uid, started, fresh.sort(newest));
      await keep();
      return true;
    } catch (e) {
      st.error = (e && e.message) || String(e);
      return false;
    } finally {
      for (const c of changes) if (c.dropped === dropped) changes.delete(c);
      st.busy = false; going = null; tell('list');
    }
  })();
  return going;
}
const changes = new Set();   // what happens on this phone while a list is being fetched

// The cloud lists photos in SHA-256 order, so a big library is asked for in four parts side by side (the first request says if it is big).
async function fetchAll(uid, onCount) {
  const all = [], root = `u/${uid}/p/`;
  async function part(cursor, stopAt) {
    for (let i = 0; i < 2000; i++) {
      const j = await cloudCall(account, '/v1/photos' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
      let past = false;
      for (const it of j.items || []) {
        if (stopAt && it.sha256 >= stopAt) { past = true; break; }
        if (HEX64.test(it.sha256 || '')) all.push(itemOf(it.sha256, { ...it, date: it.date || 0 }));
      }
      onCount(all.length);
      if (past || !j.next || j.next === cursor) return null;
      if (!cursor && !stopAt) return j.next;   // the first request: there is more
      cursor = j.next;
    }
    return null;
  }
  const more = await part('', '');
  if (!more) return all;
  const at = more.startsWith(root) ? more.slice(root.length) : '';
  const cuts = ['4', '8', 'c'].filter((c) => at && at < c);
  await Promise.all([part(more, cuts[0] || ''), ...cuts.map((c, i) => part(root + c, cuts[i + 1] || ''))]);
  return all;
}

const took = new Map();      // what removed() took out, for a delete that did not go through
const out = new Set();       // removed() on this phone: added() never brings one of these back by itself
/** These photos left the cloud (deleted here, or the cloud said they are not there). */
export function removed(shas) {
  const gone = new Set([].concat(shas || []));
  for (const s of gone) out.add(s);
  if (mem) for (const s of gone) if (mem.bySha.has(s)) took.set(s, mem.bySha.get(s));
  for (const c of changes) for (const s of gone) { c.dropped.add(s); c.extra.delete(s); }
  if (!mem || ![...gone].some((s) => mem.bySha.has(s))) return;
  mem.list = mem.list.filter((it) => !gone.has(it.sha256));
  for (const s of gone) mem.bySha.delete(s);
  later(); tell('list');
}
/** The delete did not go through: they are still in the cloud. */
export function back(shas) {
  for (const s of [].concat(shas || [])) out.delete(s);
  const l = [].concat(shas || []).filter((s) => took.has(s)).map((s) => took.get(s));
  for (const it of l) { took.delete(it.sha256); for (const c of changes) c.dropped.delete(it.sha256); }
  if (!mem || !l.length) return;
  for (const it of l) if (!mem.bySha.has(it.sha256)) { mem.list.push(it); mem.bySha.set(it.sha256, it); }
  later(); tell('list');
}
/** The cloud's own count (its /v1/me answer, only when it counted everything): a different number = another phone or the PC sent or
 *  deleted photos, so a fresh list is asked for (at most once an hour: a computer that is sending changes the number all the time). */
const EXPECT_MS = 60 * 60 * 1000;
let expectAt = 0;
export function expect(count) {
  if (!mem || going || !Number.isFinite(count) || count === mem.list.length || Date.now() - mem.at < RETRY_MS || Date.now() - expectAt < EXPECT_MS) return;
  expectAt = Date.now();
  refresh().catch(() => null);
}
/** The list, waiting for the cloud when none is kept yet (Trips). [] when signed out or it can't be reached. */
export async function full() {
  const l = await get();
  if (l.length || !(await who())) return l;
  await refresh();
  return mem ? mem.list : [];
}

/** These photos are in the cloud now: [{ sha256, date, name, type (mime), size }]. Tells nobody (the photo is on this phone already). */
export function added(list) {
  let n = 0;
  for (const x of list || []) {
    if (!HEX64.test(x.sha256 || '') || out.has(x.sha256)) continue;
    const it = itemOf(x.sha256, x);
    for (const c of changes) { c.dropped.delete(x.sha256); c.extra.set(x.sha256, it); }
    if (mem && !mem.bySha.has(x.sha256)) { mem.list.push(it); mem.bySha.set(x.sha256, it); n++; }
  }
  if (n) later();
  return n;
}
let keepT = null;
function later() { clearTimeout(keepT); keepT = setTimeout(() => keep(), 3000); }
