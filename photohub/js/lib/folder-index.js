// folder-index.js - C:\MarvelApps\photohub\www\js\lib\folder-index.js
// WHICH PHOTOS ARE IN YOUR FOLDERS (0.19.0, Scott 12/12: one library, Unsorted and search). Each cloud folder is a file of its own
// (lib/folders.js), so finding "is this photo in any folder?" would mean opening every one. This keeps each folder's photo list on this
// phone with the version it came from, and only opens the folders that changed since. Photos' SHA-256 numbers only, no pictures. It
// belongs to one account: signing out or another account wipes it.

import * as account from './account.js';
import * as F from './folders.js';

const DB = 'photohub-folders', STORE = 'f', FRESH_MS = 60 * 1000, AT_ONCE = 6;
let mem = null;        // { uid, at, folders: Map(id -> { p, ver, shas: Set }), all: Set }
let going = null, watching = false;

let dbp = null;
function db() {
  if (typeof indexedDB === 'undefined' || !indexedDB) return Promise.reject(new Error('no storage'));
  if (!dbp) {
    dbp = new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    dbp.catch(() => { dbp = null; });
  }
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((ok, no) => { const t = d.transaction(STORE, mode), s = t.objectStore(STORE); let out = null; fn(s, (v) => { out = v; }); t.oncomplete = () => ok(out); t.onerror = () => no(t.error); t.onabort = () => no(t.error); });
}
const readKept = (uid) => tx('readonly', (s, out) => { const m = new Map(); out(m); const q = s.openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return; if (c.value && c.value.uid === uid) m.set(String(c.key), c.value); c.continue(); }; });
const split = (s) => { const out = new Set(); for (let i = 0; i + 64 <= s.length; i += 64) out.add(s.slice(i, i + 64)); return out; };

const EMPTY = { uid: '', at: 0, folders: new Map(), all: new Set() };
const total = (folders) => { const all = new Set(); for (const f of folders.values()) for (const s of f.shas) all.add(s); return all; };

/** What is kept now (never waits for the internet): { folders: Map(id -> { p, shas }), all: every photo in a folder }. */
export const peek = () => mem || EMPTY;

/** The folders and their photos, asking the cloud for the ones that changed. Signed out or offline: what is kept. */
export async function load({ fresh = false } = {}) {
  if (!watching) { watching = true; account.onChange((u) => { if (mem && mem.uid !== (u ? u.uid : '')) { mem = null; tx('readwrite', (s) => s.clear()).catch(() => null); } }); F.onChange(() => { if (mem) mem.at = 0; }); }
  if (!fresh && mem && Date.now() - mem.at < FRESH_MS) return mem;
  if (going) return going;
  going = (async () => {
    try { await account.init(); } catch (e) { /* this build has no sign-in */ }
    const uid = account.available() && account.current() ? account.current().uid : '';
    if (!uid) return EMPTY;
    if (!mem || mem.uid !== uid) {
      const folders = new Map();
      try { for (const [id, r] of await readKept(uid)) folders.set(id, { p: r.p, ver: r.ver, shas: split(r.shas || '') }); } catch (e) { /* no storage: this visit only */ }
      mem = { uid, at: 0, folders, all: total(folders) };
    }
    let list;
    try { list = await F.list(fresh); } catch (e) { return mem; }   // offline: what is kept
    const folders = new Map(), todo = [], put = [];
    for (const f of list) {
      const k = mem.folders.get(f.id);
      if (k && k.ver && k.ver === f.ver) folders.set(f.id, { ...k, p: f.p });
      else if (!f.k && f.k !== undefined) folders.set(f.id, { p: f.p, ver: f.ver, shas: new Set() });   // an empty folder needs no look
      else todo.push(f);
    }
    let failed = 0;
    const next = async () => {
      for (let f = todo.shift(); f; f = todo.shift()) {
        try { const { doc, ver } = await F.get(f.id); const shas = new Set(doc ? F.members(doc) : []); folders.set(f.id, { p: f.p, ver: ver || f.ver, shas }); put.push(f.id); }
        catch (e) { failed++; const k = mem.folders.get(f.id); if (k) folders.set(f.id, { ...k, p: f.p }); }   // not this time: the older list is better than none
      }
    };
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, todo.length) }, next));
    if ((account.current() || {}).uid !== uid) return EMPTY;
    const gone = [...mem.folders.keys()].filter((id) => !folders.has(id));
    mem = { uid, at: failed ? Date.now() - FRESH_MS + 10000 : Date.now(), folders, all: total(folders) };
    if (put.length || gone.length) tx('readwrite', (s) => { for (const id of gone) s.delete(id); for (const id of put) { const f = folders.get(id); s.put({ uid, p: f.p, ver: f.ver, shas: [...f.shas].join('') }, id); } }).catch(() => null);
    return mem;
  })().finally(() => { going = null; });
  return going;
}
