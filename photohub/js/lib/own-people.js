// own-people.js - C:\MarvelApps\photohub\www\js\lib\own-people.js
// PEOPLE YOU ADD YOURSELF (0.36.0, Scott 12/24: "Do we have on photo hub people page need to be able to add people"). People (screens/people.js)
// only listed the people the phone found by their faces, so someone it had not found could not be put there. Now "Add a person" on People
// makes one by hand: a name and the photos you pick (screens/photos.js ?into=own-...). No face is read for them - they are a named list of
// photos. Kept on this phone only (localStorage), never sent anywhere; "Turn off People" erases them with the rest of People.
//   person = { id: 'own-<time>', name, created, ids: [the phone's own photo ids, the last added first] }
// The Gallery search finds their photos by name (native/faces.js findEach adds them). Phone photos only: a photo that is only in the cloud
// is not added (the page says so), and one deleted from the phone since drops out when the list is read (items).

import { newest } from './timeline.js';

const KEY = 'photohub.people.own';
const MAX = 20000;   // photos one person can hold (the phone's room for lists is shared with albums)
const good = (p) => !!p && typeof p.id === 'string' && p.id.startsWith('own-') && typeof p.name === 'string' && Array.isArray(p.ids);
let kept = null;
function load() {
  if (!kept) { try { kept = (JSON.parse(localStorage.getItem(KEY)) || []).filter(good).map((p) => ({ ...p, ids: p.ids.map(String) })); } catch (e) { kept = []; } }
  return kept;
}
function store() {
  try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch (e) { return false; /* private mode, or this phone's room for lists is full */ }
  try { globalThis.dispatchEvent(new Event('photohub:people')); } catch (e) { /* no window (tests) */ }   // the search reads names again (lib/ask.js)
  return true;
}
const clean = (name) => String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
const plain = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();   // "José" is found by "jose"
const words = (name) => plain(clean(name)).split(/[^\p{L}\p{N}']+/u).filter(Boolean);

/** true for a person added by hand (their id), false for one the phone found by face. */
export const isOwn = (id) => String(id || '').startsWith('own-');
/** One person added by hand, or null. */
export function get(id) { return load().find((p) => p.id === String(id)) || null; }
/** The people added by hand, as People shows them: [{ id, name, photos, hidden: false, own: true }] - the newest first. */
export function list() { return load().map((p) => ({ id: p.id, name: p.name, photos: p.ids.length, hidden: false, own: true })); }

/** A new person with this name and no photos yet -> the person, or null (no name, or no room on the phone). */
export function add(name) {
  const n = clean(name);
  if (!n) return null;
  load();
  let id = 'own-' + Date.now().toString(36);
  while (get(id)) id += 'x';
  const p = { id, name: n, created: Date.now(), ids: [] };
  kept.unshift(p);
  if (!store()) { kept.shift(); return null; }
  return p;
}
/** A new name (not empty) -> true when saved. */
export function rename(id, name) {
  const p = get(id), n = clean(name);
  if (!p || !n) return false;
  const was = p.name;
  p.name = n;
  if (!store()) { p.name = was; return false; }
  return true;
}
/** Off People. Their photos are not touched. */
export function remove(id) { load(); const was = kept; kept = kept.filter((p) => p.id !== String(id)); if (!store()) { kept = was; return false; } return true; }
/** "Turn off People": every person added by hand is gone from this phone. */
export function clearAll() { kept = []; try { localStorage.removeItem(KEY); } catch (e) { /* nothing kept */ } try { globalThis.dispatchEvent(new Event('photohub:people')); } catch (e) { /* no window */ } }

/** Puts these photos with the person -> { added, cloud (only in the cloud, not added), full (no room) }. Photos already there count as neither. */
export function addPhotos(id, items) {
  const p = get(id), out = { added: 0, cloud: 0, full: false };
  if (!p) return out;
  const have = new Set(p.ids), fresh = [];
  for (const it of items || []) {
    if (!it) continue;
    if (it.cloud || it.web || it.id == null || it.id === '') { out.cloud++; continue; }
    const k = String(it.id);
    if (have.has(k)) continue;
    have.add(k); fresh.push(k);
  }
  if (!fresh.length) return out;
  if (p.ids.length + fresh.length > MAX) { out.full = true; return out; }
  const was = p.ids;
  p.ids = [...fresh.reverse(), ...was];
  if (!store()) { p.ids = was; out.full = true; return out; }
  out.added = fresh.length;
  return out;
}
/** Takes these photo ids away from the person (the photos stay on the phone) -> how many. */
export function takeOut(id, ids) {
  const p = get(id);
  if (!p) return 0;
  const go = new Set((ids || []).map(String)), was = p.ids;
  p.ids = was.filter((k) => !go.has(k));
  const n = was.length - p.ids.length;
  if (n && !store()) { p.ids = was; return 0; }
  return n;
}

/** The person's photos as they are on the phone now, newest first. byIds(ids) -> items (native/media-library.js itemsByIds, 500 at a time). */
export async function items(id, byIds) {
  const p = get(id);
  if (!p || !p.ids.length || typeof byIds !== 'function') return [];
  const out = [];
  for (let i = 0; i < p.ids.length; i += 500) out.push(...((await byIds(p.ids.slice(i, i + 500))) || []));
  return out.sort(newest);
}

/** The picture on their People card: the last photo added that is still on the phone (asks for 24 at most, not the whole list). */
export async function cover(id, byIds) {
  const p = get(id);
  if (!p || !p.ids.length || typeof byIds !== 'function') return null;
  const first = p.ids.slice(0, 24), got = new Map(((await byIds(first)) || []).map((x) => [String(x.id), x]));
  for (const k of first) if (got.has(k)) return got.get(k);
  return null;
}

/** Gallery search: for each cleaned word, the Set of photo ids of people added by hand whose name has a word starting with it. */
export function findEach(ws) {
  const people = load().map((p) => ({ w: words(p.name), ids: p.ids }));
  return (ws || []).map((w) => {
    const s = new Set(), q = plain(w);
    if (q.length < 2) return s;
    for (const p of people) if (p.w.some((x) => x.startsWith(q))) for (const k of p.ids) s.add(k);
    return s;
  });
}
