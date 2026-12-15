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

export { members, cleanPath };
let cache = { at: 0, list: null };
const listeners = new Set();
/** fn() runs after any folder changes here (screens redraw). -> stop() */
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const changed = () => { cache = { at: 0, list: null }; for (const fn of listeners) { try { fn(); } catch (e) { /* a screen went away */ } } };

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
export async function save(id, change, { late = false } = {}) {
  const ch = cleanDoc(change);
  for (let i = 0; i < 6; i++) {
    const { doc: cur, ver } = await get(id);
    // 0.28.1 what you do now is the latest word, also when the PC's clock ran ahead of this phone's (or a photo moved out would stay)
    if (late && (!cur || cur.g > 0)) throw goneErr(ch.p);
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
    return { cloud: true, id: sha, sha256: sha, type: m.v ? 'video' : 'image', name: m.n || (c && c.name) || '', date: (c && c.date > 0 ? c.date : m.d) || 0 };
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

/** Renames (or moves) a folder - and every folder inside it, so the tree stays the same on the PC. */
export async function rename(id, oldPath, newPath) {
  const p = cleanPath(newPath);
  if (!p || p === oldPath) return oldPath;
  const now = Date.now();
  const inside = (await list(true)).filter((f) => f.id !== id && f.p.startsWith(oldPath + '/'));
  await save(id, { p, pt: now });
  for (const f of inside) await save(f.id, { p: p + f.p.slice(oldPath.length), pt: now });
  return p;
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
