// vault-cloud.js - C:\MarvelApps\photohub\www\js\lib\vault-cloud.js
// PRIVATE VAULT CLOUD COPY (12/05, Scott: "Yes, build them" - the vault backed up to the cloud - then "Same code").
// The vault's items are already scrambled with the person's code on this phone (lib/vault-store.js). This keeps a copy of those
// scrambled pieces in the person's cloud (cloud/src/index.js /v1/vault) and any phone signed in to the same account opens them with
// the same code. Nothing is opened to send it: each piece is wrapped a second time with the person's CLOUD KEY (32 random bytes the
// service keeps apart from the files), so the stored files alone can't be tried against codes.
//   - A new phone finds the vault in the cloud ("Your vault is in your cloud") and brings it down once the code is typed.
//   - Removing on one phone removes everywhere (the cloud keeps a small "removed" mark the other phones read).
//   - "Forgot your code" erases the cloud copy too and leaves a mark that THAT vault was erased on purpose; another phone that held it
//     erases its copy when it next looks - only on that mark, never because the cloud's answer merely looks different (review 12/05).
//   - Two vaults made apart (say the web version and the phone, before the cloud copy) are put together the first time one is opened
//     with the code that opens the other: its items move into the cloud's vault and nothing is deleted until they are safely there.
//   - A vault is kept under ONE account: signed in with another, it stays on the phone and is not sent there.
//   - Over 64 MB an item stays only on the phone (wrapping it holds a few copies in the phone's memory); the screen says so.
//     0.39.1: such a big one is kept in pieces (lib/vault-store.js addParts, row.parts) - it is counted here as staying on the phone too.
//   - Every item carries the lock it was scrambled under; one from an erased vault is never kept (it could not be opened).

import * as account from './account.js';
import * as vs from './vault-store.js';
import { cloudBase } from '../backup/cloud-target.js';

export const MAX_BYTES = 64 * 1024 * 1024;   // the service takes 95 MB; a phone wrapping one holds ~4 copies, so 64 is the safe line
const HEADROOM = 2 * 1024 * 1024;   // the wrapping + the thumbnail ride along with the photo
const enc = new TextEncoder(), dec = new TextDecoder();

// ---------------------------------------------------------------- bytes
const b64 = (bytes) => {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (u8) => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
const hexOf = (u8) => Array.from(u8 instanceof Uint8Array ? u8 : new Uint8Array(u8), (x) => x.toString(16).padStart(2, '0')).join('');
const lockIdOf = (m) => hexOf(m.salt);
const sha1Hex = async (u8) => hexOf(new Uint8Array(await crypto.subtle.digest('SHA-1', u8)));

async function cloudKey(k64) { return crypto.subtle.importKey('raw', unb64(k64), 'AES-GCM', false, ['encrypt', 'decrypt']); }
async function wrap(ck, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, ck, bytes));
  const out = new Uint8Array(12 + c.length);
  out.set(iv); out.set(c, 12);
  return out;
}
async function unwrap(ck, u8) { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12) }, ck, u8.subarray(12))); }
const boxOut = (box) => (box ? { iv: b64(box.iv), d: b64(box.data) } : null);
const boxIn = (o) => (o && o.iv && typeof o.d === 'string' ? { iv: unb64(o.iv), data: unb64(o.d).buffer } : null);

// the lock (salt + rounds + the scrambled check word) -> one wrapped string the service keeps beside the vault
async function lockOut(m, ck) { return b64url(await wrap(ck, enc.encode(JSON.stringify({ s: b64(m.salt), r: m.rounds || 250000, c: boxOut(m.check) })))); }
async function lockIn(box, ck) {
  const j = JSON.parse(dec.decode(await unwrap(ck, unb64url(box))));
  return { salt: unb64(j.s), rounds: Number(j.r) || 250000, check: boxIn(j.c) };
}
// one item -> [header length][header (type, size, dates, the scrambled name + thumbnail)][the scrambled photo], wrapped
async function pack(row, body, ck, lk) {
  const head = enc.encode(JSON.stringify({ v: 1, lk, type: row.type, size: row.size, added: row.added, durationMs: row.durationMs || null,
    name: boxOut(row.name), thumb: boxOut(row.thumb), iv: b64(body.iv) }));
  const data = new Uint8Array(body.data);
  const plain = new Uint8Array(4 + head.length + data.length);
  new DataView(plain.buffer).setUint32(0, head.length);
  plain.set(head, 4); plain.set(data, 4 + head.length);
  return wrap(ck, plain);
}
async function unpack(id, u8, ck) {
  const plain = await unwrap(ck, u8);
  const n = new DataView(plain.buffer, plain.byteOffset, plain.byteLength).getUint32(0);
  const h = JSON.parse(dec.decode(plain.subarray(4, 4 + n)));
  const data = plain.slice(4 + n).buffer;
  if (!h.iv || !h.name) throw new Error('damaged');
  return {
    lk: String(h.lk || ''),
    row: { id, type: h.type === 'video' ? 'video' : 'image', size: Number(h.size) || data.byteLength, added: Number(h.added) || Date.now(),
      name: boxIn(h.name), thumb: boxIn(h.thumb), durationMs: h.durationMs || null },
    body: { iv: unb64(h.iv), data },
  };
}

// ---------------------------------------------------------------- the service
let runTok = '';   // during a run every call speaks for the account the run started with
async function call(method, path, body, headers = {}) {
  const tok = runTok || await account.token().catch(() => '');
  if (!tok) throw new Error('Not signed in');
  return globalThis.fetch(cloudBase() + path, { method, body, headers: { ...headers, Authorization: 'Bearer ' + tok } });
}
/** The vault kept in this person's cloud: { ck (cloud key), lock: { id, meta } | null, items: [{ id, size }], gone: Set } */
async function fetchVault() {
  const r = await call('GET', '/v1/vault');
  if (!r.ok) throw new Error(`The cloud answered ${r.status}`);
  const j = await r.json();
  const ck = await cloudKey(j.key);
  let lock = null;
  if (j.lock && j.lock.id && j.lock.box) {
    const meta = await lockIn(j.lock.box, ck);
    if (lockIdOf(meta) !== j.lock.id) throw new Error('The vault lock in the cloud does not match');
    lock = { id: j.lock.id, meta };
  }
  return { ck, lock, items: (j.items || []).filter((x) => x && x.id), gone: new Set(j.gone || []), erased: new Set(j.erased || []), partial: !!j.partial };
}
async function putItem(id, bytes) {
  return call('PUT', '/v1/vault/items/' + id, bytes, { 'Content-Type': 'application/octet-stream', 'X-PH-SHA1': await sha1Hex(bytes) });
}

// ---------------------------------------------------------------- notes on this phone
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
const bound = () => { try { return JSON.parse(lsGet(vs.LS_CLOUD) || 'null'); } catch (e) { return null; } };
const bind = (uid, lock) => lsSet(vs.LS_CLOUD, JSON.stringify({ uid, lock }));
const readGone = () => { try { return JSON.parse(lsGet(vs.LS_GONE) || '[]'); } catch (e) { return []; } };
const writeGone = (g) => lsSet(vs.LS_GONE, g.length ? JSON.stringify(g) : null);

// ---------------------------------------------------------------- status (the vault screen shows it)
let status = { state: 'idle' };
const listeners = new Set();
/** fn(status) after every change. state: signed_out | other_account | working | ok | needs_code | different_code | join_too_big |
 *  erased_elsewhere | none | error. -> stop() */
export function onStatus(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function lastStatus() { return status; }
function setStatus(s) {
  status = { ...s, at: Date.now() };
  for (const fn of listeners) { try { fn(status); } catch (e) { /* a screen went away */ } }
  return status;
}

let running = null, again = false, lastRun = 0, pendingCode = null, pendingK2 = null, knownDifferent = '';
let cache = { at: 0, v: null };
account.onChange(() => { lastRun = 0; cache = { at: 0, v: null }; knownDifferent = ''; });

/** Brings the vault and its cloud copy up to date. force = even if it just ran. Never throws (the status says what happened). */
export function sync(force = false) {
  if (running) { again = true; return running; }
  if (!force && Date.now() - lastRun < (globalThis.PH_VAULT_SYNC_MS ?? 20000) && status.state !== 'error') return Promise.resolve(status);   // tests shorten it
  running = (async () => {
    try {
      do { again = false; await run(); } while (again);
    } catch (e) {
      setStatus({ state: 'error', why: String((e && e.message) || e) });
    } finally {
      running = null; lastRun = Date.now();
    }
    return status;
  })();
  return running;
}
/** Right after the code opened / set the vault on this phone: the code is at hand, so a vault in the cloud made apart can be joined. */
export function afterCode(code) { pendingCode = String(code); return sync(true); }

async function run() {
  const code = pendingCode, pk = pendingK2;
  pendingCode = null; pendingK2 = null;
  await account.init().catch(() => null);   // the sign-in may still be loading
  const me = account.current();
  const tok = me && me.uid ? await account.token().catch(() => '') : '';
  if (!me || !me.uid || !tok) return setStatus({ state: 'signed_out' });
  runTok = tok;
  try { return await runAs(me, code, pk); } finally { runTok = ''; }
}
const sameUser = (me) => { const u = account.current(); return !!u && u.uid === me.uid; };

async function runAs(me, code, pk) {
  // 1. a "Forgot your code" erase still to do in this account comes first - the note goes only when the cloud says it is all gone
  if (lsGet(vs.LS_ERASE) === me.uid) {
    setStatus({ state: 'working', what: 'erase' });
    let done = false;
    for (let i = 0; i < 1000 && !done; i++) {
      const r = await call('DELETE', '/v1/vault');
      if (!r.ok) throw new Error(`Erasing the vault in the cloud - it answered ${r.status}`);
      done = !(await r.json()).more;
    }
    if (!done) throw new Error('Erasing the vault in the cloud is not finished - it goes on next time');
    lsSet(vs.LS_ERASE, null);
    cache = { at: 0, v: null };
  }
  const b = bound();
  if (b && b.uid && b.uid !== me.uid) return setStatus({ state: 'other_account' });
  for (let pass = 0; pass < 4; pass++) {
    const m = await vs.lockMeta();
    if (!m) return status.state === 'erased_elsewhere' ? status : setStatus({ state: 'none' });   // no vault on this phone (the vault screen
    // asks the cloud itself); a vault just erased because it was erased on another phone keeps saying so until a new code is set
    const myId = lockIdOf(m), bb = bound();
    const isBound = !!bb && bb.uid === me.uid && bb.lock === myId;
    setStatus({ state: 'working' });
    const v = await fetchVault();
    if (v.lock && v.lock.id === myId) {   // the same vault: swap what is new on each side
      if (!isBound) bind(me.uid, myId);   // bound only once a look at the cloud shows THIS lock there
      return exchange(v, m);
    }
    if (isBound && v.erased.has(myId)) {
      // this vault was erased on purpose ("Forgot your code" on another phone): it goes here too. Only on that mark - two phones setting
      // up at once, or an odd answer, never erase anything.
      if (!sameUser(me)) return status;   // signed in to another account meanwhile: decide nothing
      await vs.eraseAll(true);
      return setStatus({ state: 'erased_elsewhere' });
    }
    if (!v.lock) {   // the first time this vault is kept in the cloud (or its lock went missing: put it back)
      const r = await call('PUT', '/v1/vault/lock', JSON.stringify({ id: myId, box: await lockOut(m, v.ck) }), { 'Content-Type': 'application/json' });
      if (r.status === 409) continue;   // another phone put its vault there a moment ago: look again
      if (!r.ok) throw new Error(`Saving the vault lock - the cloud answered ${r.status}`);
      continue;   // look again - NOT bound yet: if another phone's lock landed after this one, this phone joins it (or asks) instead
    }
    // another vault is in the cloud (made on another phone apart from this one): with its code, this one moves into it
    const k2 = pk && pk.id === v.lock.id ? pk.k : code ? await vs.keyFor(code, v.lock.meta) : null;
    if (!k2) {
      if (code || pk || knownDifferent === v.lock.id) { knownDifferent = v.lock.id; return setStatus({ state: 'different_code' }); }
      return setStatus({ state: 'needs_code' });
    }
    if ((await joinCloud(v, k2, m)) !== 'ok') return status;
    bind(me.uid, v.lock.id);
    knownDifferent = '';
  }
  return setStatus({ state: 'error', why: 'The vault in the cloud kept changing' });
}

// this phone's items move into the vault kept in the cloud (scrambled again with its key); the phone then keeps the cloud's lock.
// Nothing here is deleted until every item is safely in the cloud, and the swap happens only if nothing else went in meanwhile (one that
// did is moved too, then it asks again). A run cut short picks up where it stopped (the new names are fixed).
const joinId = (id) => (id.length < 25 ? id + 'j' : 'v' + id.slice(-23) + 'j');
async function joinCloud(v, k2, m) {
  const have = new Set(v.items.map((x) => x.id)), moved = new Set();
  for (let round = 0; round < 6; round++) {
    const rows = (await vs.rawItems()).filter((r) => !moved.has(r.id));
    const big = rows.filter((r) => r.parts || (r.size || 0) > MAX_BYTES - HEADROOM).length;
    if (big) { setStatus({ state: 'join_too_big', tooBig: big }); return 'big'; }
    if (rows.length) setStatus({ state: 'working', what: 'join', n: rows.length });
    for (const r of rows) {
      const nid = joinId(r.id);
      if (!have.has(nid) && !v.gone.has(nid)) {   // else moved already (a run cut short) - or moved and removed since
        const body = await vs.rawBlob(r.id);
        if (!body) continue;   // removed here meanwhile
        const re = await vs.reseal(r, body, k2, nid);
        const bytes = await pack(re.row, re.body, v.ck, v.lock.id);
        if (bytes.length > MAX_BYTES) { setStatus({ state: 'join_too_big', tooBig: 1 }); return 'big'; }
        const res = await putItem(nid, bytes);
        if (!res.ok && res.status !== 410) throw new Error(`Moving the vault into the cloud - it answered ${res.status}`);
      }
      moved.add(r.id);
    }
    const out = await vs.replaceWith(v.lock.meta, k2, moved, m.salt);
    if (out === 'ok') { writeGone([]); return 'ok'; }
    if (out === 'gone') return 'gone';   // the vault here was erased meanwhile - nothing to move
  }
  throw new Error('Photos kept going into the vault while it moved - it goes on next time');
}

// the same vault on both sides: removals go up, removals made elsewhere come down, then new items each way. Every write here lands only
// while this phone's lock is still the one this run started with (a "Forgot your code" meanwhile gets nothing written into it).
async function exchange(v, m) {
  let up = 0, down = 0, removed = 0, tooBig = 0, failed = 0;
  const myId = lockIdOf(m), salt = m.salt;
  const cloudIds = new Set(v.items.map((x) => x.id));
  for (const id of readGone()) {
    const r = await call('DELETE', '/v1/vault/items/' + id).catch(() => null);
    if (r && r.ok) { writeGone(readGone().filter((x) => x !== id)); cloudIds.delete(id); } else failed++;
  }
  const rows = [];
  for (const r of await vs.rawItems()) {
    if (v.gone.has(r.id)) { if (await vs.removeLocal(r.id, salt)) removed++; } else rows.push(r);
  }
  const local = new Set(rows.map((r) => r.id)), goneHere = new Set(readGone());
  // a cut-short list (over 10,000 files) can't say what is missing - nothing is sent up then
  const todoUp = v.partial ? [] : rows.filter((r) => !cloudIds.has(r.id) && !goneHere.has(r.id));
  const todoDown = v.items.filter((x) => !local.has(x.id) && !goneHere.has(x.id));
  if (todoUp.length || todoDown.length) setStatus({ state: 'working', up: todoUp.length, down: todoDown.length });
  for (const r of todoUp) {
    if (r.parts || (r.size || 0) > MAX_BYTES - HEADROOM) { tooBig++; continue; }   // 0.39.1 one in pieces stays on this phone
    const body = await vs.rawBlob(r.id);
    if (!body) continue;   // removed here meanwhile
    const bytes = await pack(r, body, v.ck, myId);
    if (bytes.length > MAX_BYTES) { tooBig++; continue; }
    const res = await putItem(r.id, bytes).catch(() => null);
    if (res && res.status === 410) { if (await vs.removeLocal(r.id, salt)) removed++; } else if (res && res.ok) up++; else failed++;
  }
  for (const x of todoDown) {
    try {
      const r = await call('GET', '/v1/vault/items/' + x.id);
      if (!r.ok) { failed++; continue; }
      const got = await unpack(x.id, new Uint8Array(await r.arrayBuffer()), v.ck);
      if (got.lk !== myId) {   // left over from an erased vault (it finished going up after the erase): nobody can open it - clear it
        await call('DELETE', '/v1/vault/items/' + x.id).catch(() => null);
        continue;
      }
      if (readGone().includes(x.id)) continue;   // removed here while it came down
      if (!(await vs.putRaw(got.row, got.body, salt))) return setStatus({ state: 'idle' });   // the vault here changed meanwhile
      down++;
    } catch (e) { failed++; }
  }
  const total = (await vs.rawItems()).length;
  return setStatus({ state: 'ok', up, down, removed, tooBig, failed, total });
}

// ---------------------------------------------------------------- a phone with no vault yet
/** The vault kept in this person's cloud -> { count, lock } or null (none there, signed out, offline). Waits at most 8 seconds. */
export async function cloudVault() {
  await account.init().catch(() => null);
  const me = account.current();
  if (!me || !me.uid) return null;
  if (lsGet(vs.LS_ERASE) === me.uid) { await sync(true); return null; }   // its erase is still to do: nothing to open
  const look = (async () => {
    try {
      const v = await fetchVault();
      cache = { at: Date.now(), v };
      return v.lock ? { count: v.items.length, lock: v.lock.meta } : null;
    } catch (e) { return null; }
  })();
  return Promise.race([look, new Promise((r) => setTimeout(() => r(null), 8000))]);
}
/** The right code keeps the cloud's lock on this phone and brings its items down. -> true, or false (wrong code / waiting). */
export async function openFromCloud(code) {
  const me = account.current();
  if (!me) throw new Error('Not signed in');   // the keypad says it could not reach the cloud - never "wrong code"
  const v = cache.v && Date.now() - cache.at < 120000 ? cache.v : await fetchVault();
  if (!v.lock) return false;
  if (!(await vs.adoptLock(code, v.lock.meta))) return false;
  bind(me.uid, v.lock.id);
  writeGone([]);
  sync(true);
  return true;
}
/** "Forgot your code" on a phone with no vault yet: the vault kept in the cloud is erased. -> true when it is gone. */
export async function eraseCloud() {
  const me = account.current();
  if (!me) return false;
  lsSet(vs.LS_ERASE, me.uid);
  cache = { at: 0, v: null };
  await sync(true);
  return lsGet(vs.LS_ERASE) !== me.uid;
}
/** Moves this phone's vault into the different one kept in the cloud, opened with THAT vault's code. -> 'ok' | 'wrong' | 'wait' | a status */
export async function joinWith(code) {
  const v = await fetchVault();
  if (!v.lock) { await sync(true); return 'ok'; }
  const k2 = await vs.tryKey(code, v.lock.meta);
  if (!k2) return vs.waitSeconds() ? 'wait' : 'wrong';
  pendingK2 = { id: v.lock.id, k: k2 };
  await sync(true);
  return status.state === 'ok' ? 'ok' : status.state;
}
