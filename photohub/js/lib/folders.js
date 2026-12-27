// folders.js - C:\MarvelApps\photohub\www\js\lib\folders.js
// YOUR FOLDERS IN THE CLOUD (11/28, Scott: "the d drive needs to match cloud and both need matching folders as i fix all of them into
// right places" -> "phone and d drive"). The same folders as the PC's D:\PhotoHub\Folders (the PC helper keeps them the same both ways).
// Each folder is its own file in the cloud, so a folder of thousands of photos is fine and the phone only reads the folder you open.
// A change is sent as a small "what I changed" copy; the cloud only saves it on the version it was built on, so when the PC or another
// phone saved in between, this reads the folder again, puts the two together (lib/folder-merge.js) and tries again - nobody's change is lost.

import * as account from './account.js';
import { cloudBase } from '../backup/cloud-target.js';
import { cleanDoc, merge, tidy, same, members, cleanPath, newId, FOLDER_ID } from './folder-merge.js';
import * as cloudList from './cloud-list.js';
import * as rough from './rough.js';
import { nameFor } from './names.js';   // 0.39.0 a renamed photo shows its new name in a folder too
import { planMoves, cleanName } from './folder-plan.js';   // 0.36.0 rename and file many folders at once

export { members, cleanPath, planMoves, cleanName };
let cache = { at: 0, list: null };
const listeners = new Set();
/** fn() runs after any folder changes here (screens redraw). -> stop() */
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
let hold = 0, held = false;   // 0.36.0 while a batch of folders is saved, the screens redraw once at the end (not once a folder)
const changed = () => { cache = { at: 0, list: null }; if (hold) { held = true; return; } for (const fn of listeners) { try { fn(); } catch (e) { /* a screen went away */ } } };

async function call(method, path, body, headers = {}) {
  const tok = await account.token().catch(() => '');
  if (!tok) throw new Error('Sign in to see your folders');
  return globalThis.fetch(cloudBase() + path, { method, body, headers: { ...headers, Authorization: 'Bearer ' + tok } });
}
async function fail(r, what) {
  const j = await r.json().catch(() => ({}));
  return new Error(j.error || `${what} - the cloud answered ${r.status}`);
}

/** Every folder: [{ id, p, pt, c, g, k (photos), u, ver }] - deleted ones left out. Kept 30 s. */
export async function list(fresh = false) {
  if (!fresh && cache.list && Date.now() - cache.at < 30000) return cache.list;
  const r = await call('GET', '/v1/folders');
  if (!r.ok) throw await fail(r, 'Could not read your folders');
  const j = await r.json();
  cache = { at: Date.now(), list: (j.folders || []).filter((f) => FOLDER_ID.test(f.id) && !f.g) };
  return cache.list;
}

/** 0.29.0 Was it only that there is no internet? (then a move waits - lib/moves.js) */
export const noNet = (e) => (typeof navigator !== 'undefined' && navigator.onLine === false) || e instanceof TypeError;
/** 0.29.0 The folders to choose from: the cloud's, or without internet the ones this phone remembers (lib/folder-index.js): [{ id, p }]. */
export async function choices() {
  try { return await list(true); }
  catch (e) {
    if (!noNet(e)) throw e;
    const { load } = await import('./folder-index.js'), kept = [...(await load()).folders].map(([id, f]) => ({ id, p: f.p }));
    if (!kept.length) throw new Error('No internet - your folders can\'t be shown right now');
    return kept;
  }
}

/** One folder: { doc, ver } (doc null when it is not there). */
export async function get(id) {
  const r = await call('GET', `/v1/folders/${id}`);
  if (r.status === 404) return { doc: null, ver: 'new' };
  if (!r.ok) throw await fail(r, 'Could not open that folder');
  return { doc: cleanDoc(await r.json().catch(() => ({}))), ver: r.headers.get('X-PH-Version') || '' };
}

async function sha1Hex(bytes) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const goneErr = (p) => Object.assign(new Error(`"${String(p || '').split('/').pop()}" was deleted on another device - pick another folder`), { code: 'GONE' });
/** Puts a change into a folder (later change wins). -> the folder as now saved. late (0.29.0 lib/moves.js): a move made earlier that comes through only now -
 *  what was done after it, here or on another device, still wins, and it never brings a deleted folder back. */
export async function save(id, change, { late = false, lead = false } = {}) {
  const ch = cleanDoc(change);
  for (let i = 0; i < 6; i++) {
    const { doc: cur, ver } = await get(id);
    // 0.28.1 what you do now is the latest word, also when the PC's clock ran ahead of this phone's (or a photo moved out would stay)
    if (late && (!cur || cur.g > 0)) throw goneErr(ch.p);
    if (lead && cur && cur.pt >= ch.pt) ch.pt = cur.pt + 1;   // 0.36.0 a folder moved just now: its new place is the latest word, also against the PC's fast clock
    if (cur && i === 0 && !late) for (const [sha, t] of Object.entries(ch.m)) { const c = cur.m[sha] || 0; if (c * t < 0 && Math.abs(c) >= Math.abs(t)) ch.m[sha] = Math.sign(t) * (Math.abs(c) + 1); }
    const doc = tidy(cur ? merge(cur, ch) : ch);
    if (cur && same(doc, tidy(cur))) return doc;
    const bytes = new TextEncoder().encode(JSON.stringify(doc));
    const info = { p: doc.p, pt: doc.pt, c: doc.c, g: doc.g, k: members(doc).length, u: Date.now() };
    const r = await call('PUT', `/v1/folders/${id}?base=${encodeURIComponent(ver)}`, bytes,
      { 'Content-Type': 'application/json', 'X-PH-SHA1': await sha1Hex(bytes), 'X-PH-Folder': JSON.stringify(info).replace(/[^ -~]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) });   // 0.29.0 a name with an emoji or an accent: a header takes plain letters only
    if (r.status === 409) continue;   // the PC or another phone saved in between - read it again and put the two together
    if (!r.ok) throw await fail(r, 'Could not save that folder');
    changed();
    return doc;
  }
  throw new Error('That folder kept changing - please try again');
}

/** 0.28.2 The photos in a folder as items the grid and the viewer can show, the newest first (lib/timeline.js newest). A photo has the same day here
 *  as everywhere else: the one in your cloud's list (for a photo put in on the PC the folder only knows the file's own time, which can be the day it was
 *  copied), or the year you gave an old print. */
export function itemsOf(doc) {
  return rough.apply(members(doc).map((sha) => {
    const m = doc.meta[sha] || {}, c = cloudList.find(sha);
    return { cloud: true, id: sha, sha256: sha, type: m.v ? 'video' : 'image', name: nameFor(sha) || m.n || (c && c.name) || '', date: (c && c.date > 0 ? c.date : m.d) || 0 };
  })).sort(rough.newest);
}
/** Brings in what this phone remembers of the cloud's list for itemsOf() - at most a moment, the folder opens anyway. */
export const ready = (ms = 1500, also = null) => Promise.race([Promise.allSettled([cloudList.get(), also]), new Promise((ok) => setTimeout(ok, ms))]);
/** fn() when the cloud's list was not here before and came in (from the cloud, or from this phone when that took longer than ready() waits). -> stop() */
export function onListed(fn) {
  let had = cloudList.ready(), on = true;
  const look = () => { const now = cloudList.ready(); if (on && now && !had) fn(); had = now; };
  if (!had) cloudList.get().then(look).catch(() => null);
  const stop = cloudList.onChange((what) => { if (what !== 'busy') look(); });
  return () => { on = false; stop(); };
}

const metaOf = (it) => ({ d: Number(it.fileDate ?? it.date) || 0, v: it.type === 'video' ? 1 : 0, n: String(it.name || '').slice(0, 120) });

/** 0.28.1 The folder with this name (big or small letters are the same, as on the PC), or null. */
export async function find(path) { const p = cleanPath(path).toLowerCase(); return (p && (await list(true)).find((f) => f.p.toLowerCase() === p)) || null; }

/** Makes a folder (path like "Trips/Beach 2026"). -> id */
export async function create(path) {
  const p = cleanPath(path);
  if (!p) throw new Error('Give the folder a name');
  const now = Date.now(), id = newId();
  await save(id, { p, pt: now, c: now, g: 0, m: {}, meta: {} });
  return id;
}

/** Puts photos in ( [{ sha256, date, type, name }] ). -> how many went in; with at (a move made earlier, lib/moves.js) -> the cloud names that are in the
 *  folder now: one that was taken out of it after that time stays out, and then it may not leave the place it is in. */
export async function add(id, path, items, { at = 0 } = {}) {
  const now = at || Date.now(), m = {}, meta = {};
  for (const it of items) if (it && /^[0-9a-f]{64}$/.test(it.sha256 || '')) { m[it.sha256] = now; meta[it.sha256] = metaOf(it); }
  if (!Object.keys(m).length) return at ? [] : 0;
  const d = await save(id, { p: path, m, meta }, { late: !!at });
  if (d.g > 0) { changed(); throw goneErr(path); }   // 0.28.1: nothing went in, so nothing may leave its album
  return at ? Object.keys(m).filter((s) => d.m[s] > 0) : Object.keys(m).length;
}

/** Takes photos out (the photos themselves stay in Photo Hub). */
export async function remove(id, path, shas, { at = 0 } = {}) {
  const now = at || Date.now(), m = {};
  for (const s of shas) if (/^[0-9a-f]{64}$/.test(s || '')) m[s] = -now;
  if (Object.keys(m).length) try { await save(id, { p: path, m }, { late: !!at }); } catch (e) { if (!at || e.code !== 'GONE') throw e; }   // 0.29.0 a folder that is gone has nothing in it any more
}

/** Renames (or moves) a folder - and every folder inside it, so the tree stays the same on the PC. 0.36.0: the same checked batch as moveMany()
 *  (a name that is there already is refused, not two folders turned into one). id is not needed any more (a folder that only holds folders has none). */
export async function rename(id, oldPath, newPath) {
  const p = cleanPath(newPath);
  if (!p || p === oldPath) return oldPath;
  const parts = p.split('/');
  await moveMany([oldPath], { to: parts.slice(0, -1).join('/'), names: { [oldPath]: parts[parts.length - 1] } });
  return p;
}

// 0.36.0 MANY FOLDERS RENAMED / FILED AT ONCE (Scott 12/24: "rename folders ... and then file them where you want as well all is one batch just by
// clicking"). lib/folder-plan.js works out every folder that changes; each one is then saved with the same time, parents first. The batch is kept
// on this phone until every folder is saved, so no internet halfway, or the app closed halfway, never leaves a tree half moved on the PC: it is
// finished by finishMoves() (the Folders screen, the internet coming back). What another device did to one of them after that time still wins,
// and a folder deleted meanwhile is left deleted.
const JOB_KEY = 'photohub.folderMoves.v1', JOB_DAYS = 14;
const store = () => { try { return globalThis.localStorage || null; } catch (e) { return null; } };
const uidNow = () => { try { const u = account.current(); return u ? u.uid : ''; } catch (e) { return ''; } };
function readJob() {
  try { const j = JSON.parse(store()?.getItem(JOB_KEY) || 'null'); return j && Array.isArray(j.saves) ? j : null; } catch (e) { return null; }
}
function keepJob(j) { try { if (j && j.saves.length) store()?.setItem(JOB_KEY, JSON.stringify(j)); else store()?.removeItem(JOB_KEY); } catch (e) { /* no storage: this visit only */ } }
const STOP_KEY = 'photohub.folderMoves.stopped', STUCK_MS = 3600000;
let running = null, hooked = false, busy = false, retryT = 0, retryMs = 30000;
const jobListeners = new Set();
/** fn() when the folders still waiting to move change (a screen's note). -> stop() */
export function onMovesChange(fn) { jobListeners.add(fn); return () => jobListeners.delete(fn); }
const jobChanged = () => { for (const fn of jobListeners) { try { fn(); } catch (e) { /* a screen went away */ } } };
/** How many folders still wait to be saved in their new place on this phone (0 = none). */
export function waitingMoves() { const j = readJob(); return j && j.uid === uidNow() ? j.saves.length : 0; }
/** How many folders of a batch could NOT be moved (the cloud kept saying no for an hour): the screen says so until the next move. 0 = none. */
export function stoppedMoves() {
  try { const x = JSON.parse(store()?.getItem(STOP_KEY) || 'null'); return x && x.uid === uidNow() && Date.now() - x.at < 86400000 ? x.n : 0; } catch (e) { return 0; }
}
const setStopped = (n) => { try { if (n) store()?.setItem(STOP_KEY, JSON.stringify({ uid: uidNow(), n, at: Date.now() })); else store()?.removeItem(STOP_KEY); } catch (e) { /* fine */ } };
// a batch that stopped halfway goes on by itself: the internet back, the app back on screen, and after a save the cloud said no to, again in a while
function hook() {
  if (hooked || typeof window === 'undefined' || !window.addEventListener) return;
  hooked = true;
  window.addEventListener('online', () => { finishMoves().catch(() => null); });
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && waitingMoves()) finishMoves().catch(() => null); });
}
function retryLater() {
  if (retryT || typeof setTimeout === 'undefined') return;
  retryT = setTimeout(() => { retryT = 0; finishMoves().catch(() => null); }, retryMs);
  retryMs = Math.min(retryMs * 2, 600000);
}

async function runJob(j, fresh) {
  hook();
  hold++;
  try {
    // a batch finished later (no internet, the app closed): a place another device gave a folder of its own meanwhile stays that folder's - the one
    // from this batch, and what is inside it, stay where they are (never two folders with one name)
    const all = fresh ? null : await list(true);
    // this folder stays where it is - so the folders inside it stay with it, and the screen says how many could not move
    const keepHere = (s, k) => { const was = j.saves.length; j.saves = j.saves.filter((x) => x !== s && !x.p.toLowerCase().startsWith(k + '/')); setStopped(stoppedMoves() + was - j.saves.length); keepJob(j); };
    while (j.saves.length) {
      const s = j.saves[0], k = s.p.toLowerCase();
      if (all) {   // the same rule as lib/folder-plan.js: that name, or folders under it, belong to another folder now
        const mine = new Set(j.saves.map((x) => x.id));
        if (all.some((f) => !mine.has(f.id) && (f.p.toLowerCase() === k || f.p.toLowerCase().startsWith(k + '/')))) { keepHere(s, k); continue; }
      }
      let doc = null;
      try { doc = await save(s.id, { p: s.p, pt: j.at }, { late: true, lead: fresh }); }
      catch (e) { if (e.code !== 'GONE') throw e; }   // deleted on another device: nothing to move
      if (doc && doc.p.toLowerCase() !== k) { keepHere(s, k); continue; }   // another device moved it after this batch: that wins, and its folders stay in it
      j.saves.shift(); j.bad = 0; retryMs = 30000;
      keepJob(j);
    }
  } catch (e) {
    if (!noNet(e)) {   // the cloud said no (not the internet): again in a while; after an hour of that it stops, and the screen says so
      j.bad = j.bad || Date.now();
      if (Date.now() - j.bad > STUCK_MS) { console.warn('Folders: stopped moving', j.saves.length, 'folders -', e && e.message); setStopped(stoppedMoves() + j.saves.length); j.saves = []; }
      else retryLater();
    } else if (typeof navigator === 'undefined' || navigator.onLine !== false) retryLater();   // the cloud could not be reached, though the phone is online: no "online" comes
    throw e;
  } finally {
    keepJob(j);
    hold--; if (!hold && held) { held = false; changed(); }
    jobChanged();
  }
}

/** Finishes a batch that stopped halfway (no internet, the app closed). -> folders saved now (0 = nothing waited or still no internet). */
export function finishMoves() {
  if (running) return running;
  const j = readJob(), me = uidNow();
  if (!j || !me) return Promise.resolve(0);   // not signed in (yet): it waits
  if (j.uid !== me || Date.now() - (j.at || 0) > JOB_DAYS * 86400000) {   // another account's (never run here), or too old (said on the screen)
    if (j.uid === me) setStopped(stoppedMoves() + j.saves.length);
    keepJob(null); jobChanged(); return Promise.resolve(0);
  }
  const n = j.saves.length;
  running = runJob(j, false).then(() => n, (e) => { if (!noNet(e)) console.warn('Folders: a move did not finish yet -', e && e.message); return 0; }).finally(() => { running = null; });
  return running;
}

/** Renames and / or files many folders in one go. picks = their paths; to = null (they stay where they are), '' (the top) or a folder's path;
 *  names = { path: 'new name' }. Throws with .code 'PLAN' (and .bad = the folder it is about) when it can't be done - then nothing changed;
 *  with no internet halfway it throws with .later = true: the rest is kept and finishes by itself. -> { moves: [{ from, to }], n: folders saved } */
export async function moveMany(picks, { to = null, names = {} } = {}) {
  if (busy) throw new Error('Folders are being moved right now - try again in a moment');   // two batches worked out on the same list would undo each other
  busy = true;
  try {
    if (running || readJob()) await finishMoves().catch(() => 0);   // an older batch first: this one is worked out on what the cloud says after it
    if (waitingMoves()) throw new Error('Some folders from before are still moving - try again in a moment');   // never written over (they would stay half moved)
    const pl = planMoves(await list(true), picks, { to, names });
    if (pl.error) throw Object.assign(new Error(pl.error), { code: 'PLAN', bad: pl.bad });
    setStopped(0);
    if (!pl.saves.length) return { moves: pl.moves, n: 0 };
    const j = { uid: uidNow(), at: Date.now(), saves: pl.saves.map(({ id, p }) => ({ id, p })) }, total = j.saves.length;
    keepJob(j); jobChanged();
    try { running = runJob(j, true); await running; }
    catch (e) {
      if (!noNet(e) && j.saves.length === total) {   // the cloud said no to the first one: nothing changed, say why (nothing left to try again)
        keepJob(null); jobChanged();
        if (retryT) { clearTimeout(retryT); retryT = 0; }
        retryMs = 30000;
        throw e;
      }
      throw Object.assign(new Error(noNet(e) ? 'No internet - the rest of the folders move by themselves when it is back'
        : 'Some folders could not move yet - the rest move by themselves in a moment'), { later: true, moves: pl.moves });
    } finally { running = null; }
    return { moves: pl.moves, n: pl.saves.length };
  } finally { busy = false; }
}

/** Deletes a folder and the folders inside it. Every photo stays in Photo Hub (and in the PC's dated folders). */
export async function removeFolder(id, path) {
  const now = Date.now();
  const inside = (await list(true)).filter((f) => f.id !== id && f.p.startsWith(path + '/'));
  for (const f of [{ id, p: path }, ...inside]) await save(f.id, { p: f.p, g: now });
}

/** The folders right inside path ('' = the top): [{ name, path, id|null (a folder that only holds folders has none), k, sub }] */
export function children(all, path) {
  const pre = path ? path + '/' : '';
  const out = new Map();
  for (const f of all) {
    if (pre && !f.p.startsWith(pre)) continue;
    const rest = f.p.slice(pre.length);
    if (!rest) continue;
    const name = rest.split('/')[0], full = pre + name;
    const e = out.get(name.toLowerCase()) || { name, path: full, id: null, k: 0, sub: 0 };
    if (rest === name) { e.id = f.id; e.k = f.k; e.name = name; } else e.sub++;
    out.set(name.toLowerCase(), e);
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}
