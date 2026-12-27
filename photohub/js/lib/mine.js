// mine.js - C:\MarvelApps\photohub\www\js\lib\mine.js
// HEARTS + YOUR OWN ALBUMS for BOTH versions (11/22 phone-app update, Scott: "yes"). Kept on the phone (localStorage).
// A photo's key: web version = file name + size + date (the same photo picked again keeps its heart); phone app = the phone's own photo id.
// The phone app also keeps a small snapshot of each hearted / album photo (id, date, name, ...) so Favorites and albums can list them
// without reading the whole library. Hearts: "a hearted photo stays on the phone" (Scott 11/22).
//
// 11/22 ALBUMS IN THE CLOUD (Scott: "when you add to app album then it should move them to same album on cloud"): each album also
// remembers WHEN each change was made (so lib/album-sync.js can put two phones together - later change wins), each photo's cloud name
// (its SHA-256, once it is backed up), and the photos that are in the album on ANOTHER phone / the web (cloud-only, shown from the cloud).
//   album = { id, name, nameAt, created, members: [key], at: {key: when put in / taken out}, sha: {key: sha256}, meta: {key: {d, v, n}},
//             cloud: {sha256: +when in / -when out}, cmeta: {sha256: {d, v, n}},
//             swap: {old sha256: when} - 0.6.0: a photo that went up again as its true original; the old copy leaves the album }
//   deleted albums: 'photohub.albums.gone' = {id: when deleted} - deleting an album never deletes a photo.

import { newest } from './timeline.js';

const HEARTS = 'photohub.hearts', ALBUMS = 'photohub.albums', SNAPS = 'photohub.snaps', GONE = 'photohub.albums.gone';
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; /* private mode, or this phone's room for lists is full */ } };
let hearts = new Set(load(HEARTS, []));
let albums = load(ALBUMS, []).map(fixAlbum);
let gone = load(GONE, {});
let snaps = load(SNAPS, {});

// albums made before 11/22 have no change times: their photos count as put in when the album was made
function fixAlbum(a) {
  a.created = Number(a.created) || Date.now();
  a.nameAt = Number(a.nameAt) || a.created;
  a.members = Array.isArray(a.members) ? a.members : [];
  a.at = a.at && typeof a.at === 'object' ? a.at : {};
  for (const k of a.members) if (!a.at[k]) a.at[k] = a.created;
  for (const k of ['sha', 'meta', 'cloud', 'cmeta', 'swap']) if (!a[k] || typeof a[k] !== 'object') a[k] = {};
  return a;
}

export const sigOf = (i) => (i.cloud ? `c:${i.sha256}` : i.web ? `${i.name}|${i.size}|${i.lastModified}` : `n:${i.id}`);
const snapOf = (i) => ({ id: i.id, type: i.type, mime: i.mime, name: i.name, size: i.size, date: i.fileDate ?? i.date, dateModified: i.dateModified, orientation: i.orientation,
  bucketId: i.bucketId, bucketName: i.bucketName, durationMs: i.durationMs, width: i.width, height: i.height, uri: i.uri });
function keepSnap(i) { if (!i.web && !i.cloud) { snaps[sigOf(i)] = snapOf(i); save(SNAPS, snaps); } }
/** album-sync: a phone photo found for a cloud album photo - keep its snapshot so the album can list it. */
export function keepSnapFor(i) { if (i && !i.web && !i.cloud && !snaps[sigOf(i)]) keepSnap(i); }
const snapItems = (sigs) => sigs.filter((s) => s.startsWith('n:')).map((s) => snaps[s]).filter(Boolean).map((x) => ({ ...x, favorite: hearts.has(`n:${x.id}`) }));
const metaOf = (i) => ({ d: Number(i.fileDate ?? i.date) || 0, v: i.type === 'video' ? 1 : 0, n: String(i.name || '').slice(0, 120) });

// ---------- change listeners (album-sync sends a change to the cloud a moment after it is made) ----------
const edited = new Set();
/** cb() after a change made HERE (not after a change that came from the cloud). Returns a function that stops listening. */
export function onAlbumsEdited(cb) { edited.add(cb); return () => edited.delete(cb); }
function saveAlbums(byPerson = true) {
  if (!save(ALBUMS, albums)) try { globalThis.dispatchEvent(new Event('photohub:albums-full')); } catch (e) { /* no window (tests) */ }
  save(GONE, gone);
  if (byPerson) for (const cb of edited) { try { cb(); } catch (e) { /* never block an edit */ } }
  try { globalThis.dispatchEvent(new Event('photohub:albums')); } catch (e) { /* no window (tests) */ }
}

// ---------- hearts ----------
// 0.32.0 the hearts by the photo's own number: the whole library is asked at once, and putting "n:" in front of 100,000 numbers took longer than looking
let byNumber = null;
export function isHearted(i) {
  if (!hearts.size) return false;
  if (i.cloud) return hearts.has(typeof i.id === 'string' && i.id.startsWith('c:') ? i.id : sigOf(i));
  if (i.web) return hearts.has(sigOf(i));
  if (!byNumber) { byNumber = new Set(); for (const k of hearts) if (k.startsWith('n:')) byNumber.add(k.slice(2)); }
  return byNumber.has(String(i.id));
}
/** Turns the heart on / off; returns the new state. On the phone app Android's own favorites still count as favorites. */
export function toggleHeart(i) {
  const s = sigOf(i);
  if (hearts.has(s)) hearts.delete(s); else { hearts.add(s); keepSnap(i); }
  byNumber = null; save(HEARTS, [...hearts]);
  i.favorite = hearts.has(s) || i.androidFav === true;
  return hearts.has(s);
}
/** Phone app: the hearted photos (snapshots), newest first. */
export function heartedItems() { return snapItems([...hearts]).sort(newest); }

// ---------- your own albums ----------
export function albumList() { return albums; }
export function createAlbum(name) {
  const now = Date.now();
  const a = fixAlbum({ id: 'a' + now.toString(36) + Math.random().toString(36).slice(2, 5), name: String(name).trim().slice(0, 40) || 'My album', created: now, nameAt: now, members: [] });
  albums.unshift(a); saveAlbums(); return a.id;
}
export function renameAlbum(id, name) {
  const a = albums.find((x) => x.id === id);
  if (a && String(name).trim()) { a.name = String(name).trim().slice(0, 40); a.nameAt = Date.now(); saveAlbums(); }
}
// 11/25 HOME FOLDERS (Scott: "at that home page you need to add family, personal info and cool stuff so those have easy access"): three
// albums with a FIXED id, so every phone, the web and the PC share the same three (album sync puts them together by id). Each is made the
// first time it is used, and it is never deleted (Rename / Delete are not offered for them).
export const HOME_FOLDERS = [
  { id: 'hf-family', name: 'Family', icon: 'people' },
  { id: 'hf-personal', name: 'Personal Info', icon: 'user' },
  { id: 'hf-cool', name: 'Cool Stuff', icon: 'sparkles' },
];
export const isHomeFolder = (id) => HOME_FOLDERS.some((f) => f.id === id);
/** Makes a home folder the first time it is needed; returns its id (or the id of an album that already exists). */
export function ensureAlbum(id) {
  if (albums.some((a) => a.id === id)) return id;
  const f = HOME_FOLDERS.find((x) => x.id === id);
  if (!f) return null;
  const now = Date.now();
  albums.push(fixAlbum({ id: f.id, name: f.name, created: now, nameAt: 1, members: [] }));   // nameAt 1: its own name never outvotes another phone's
  delete gone[id];
  saveAlbums();
  return id;
}

export function deleteAlbum(id) {   // the photos themselves are never touched
  if (isHomeFolder(id)) return;     // the three home folders always stay
  if (!albums.some((x) => x.id === id)) return;
  albums = albums.filter((x) => x.id !== id); gone[id] = Date.now(); saveAlbums();
}
export function albumName(id) { const a = albums.find((x) => x.id === id); return a ? a.name : ''; }
// 11/25 review: a phone photo that Clean Up freed comes back as a cloud item - it is still that album member (matched by its SHA-256)
const memberBySha = (a, sha) => a.members.find((k) => a.sha[k] === sha);
const isIn = (a, i) => (i.cloud ? (a.cloud[i.sha256] || 0) > 0 || !!memberBySha(a, i.sha256) : a.members.includes(sigOf(i)));
export function albumsWith(i) { return albums.filter((a) => isIn(a, i)).map((a) => a.id); }
/** 0.19.0: fn(item) = true when it is in one of these albums (null = any album) - worked out once, for looking at a whole library. */
export function inAlbums(ids = null) {
  const keys = new Set(), shas = new Set();
  for (const a of albums) {
    if (ids && !ids.includes(a.id)) continue;
    for (const m of a.members) { keys.add(m); if (a.sha[m]) shas.add(a.sha[m]); }
    for (const [sha, t] of Object.entries(a.cloud)) if (t > 0) shas.add(sha);
  }
  return (i) => (i.cloud ? shas.has(i.sha256) : keys.size > 0 && keys.has(sigOf(i)));
}
/** 0.28.1 A change made here is the latest word on that photo, also when another device's clock ran ahead: without this the other device's older
 *  "in" could win at the next sync and bring a moved photo back. -> fn(names the album knows the photo by) = the time to write down */
function latest(a) {
  const lim = Date.now() + 86400000;   // a clock more than a day ahead counts as one day, like in the cloud (lib/album-merge.js)
  const m = new Map(), put = (k, t) => { const n = Math.min(Math.abs(t || 0), lim - 1); if (k && n > (m.get(k) || 0)) m.set(k, n); };
  for (const [k, t] of Object.entries(a.at)) { put(k, t); put(a.sha[k], t); }
  for (const [sha, t] of Object.entries(a.cloud)) put(sha, t);
  return (...names) => Math.max(Date.now(), ...names.map((n) => (m.get(n) || 0) + 1));
}
export function inAlbum(id, i) { const a = albums.find((x) => x.id === id); return !!a && isIn(a, i); }
/** Puts the photo in the album or takes it out; returns true when it is now in. */
export function toggleInAlbum(id, i) {
  const a = albums.find((x) => x.id === id); if (!a) return false;
  if (isIn(a, i)) { removeManyFromAlbum(id, [i]); return false; }
  const now = latest(a);
  if (i.cloud) {   // a photo that is only in the cloud (in this album on another phone / the web)
    a.cloud[i.sha256] = now(i.sha256); a.cmeta[i.sha256] = a.cmeta[i.sha256] || metaOf(i);
    saveAlbums(); return true;
  }
  const s = sigOf(i);
  a.members.push(s); keepSnap(i); a.meta[s] = metaOf(i);
  if (i.sha256 && !a.sha[s]) a.sha[s] = i.sha256;
  a.at[s] = now(s, a.sha[s]);
  saveAlbums(); return true;
}

/** 0.6.0 select many: puts all these photos in the album (one save, one cloud sync). Returns how many were not in it before. */
export function addManyToAlbum(id, items) { return addNewToAlbum(id, items).length; }
/** 0.20.0 was the last add refused because this phone's room for lists is full? (so a screen doesn't say "already in" when nothing was saved) */
let wasFull = false;
export const lastAddFull = () => wasFull;
export const NO_ROOM = 'Nothing was added: this phone has no room left for album lists. Take some photos out of a big album first.';
/** How many more album photos fit while leaving room for what you do by hand. A browser or phone app keeps about 5 million letters for these
 *  lists and an album photo takes about 450; albums that fill themselves stop well before that (review 12/12). */
const ROOM = 5200000, BY_HAND = 1600000, PER_PHOTO = 480;
export function roomFor() {
  let n = 0;
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } } catch (e) { return 0; }
  return Math.max(0, Math.floor((ROOM - BY_HAND - n) / PER_PHOTO));
}
/** An album made a moment ago that could not be filled: gone again, as if it was never made. */
export function dropNew(id) { albums = albums.filter((a) => a.id !== id); saveAlbums(); }
/** 0.20.0 the same, giving back the photos that were NOT in it before (Undo takes out exactly these). Thousands at once are saved one time;
 *  when this phone has no room left for the lists, nothing is changed and it gives back none. */
export function addNewToAlbum(id, items) {
  wasFull = false;
  const a = albums.find((x) => x.id === id); if (!a) return [];
  const was = { members: a.members.slice(), at: { ...a.at }, meta: { ...a.meta }, sha: { ...a.sha }, cloud: { ...a.cloud }, cmeta: { ...a.cmeta } };
  const now = latest(a), inn = new Set(a.members), shas = new Set(a.members.map((k) => a.sha[k]).filter(Boolean)), put = [], snapped = [];
  for (const i of items) {
    if (i.cloud) {
      if ((a.cloud[i.sha256] || 0) > 0 || shas.has(i.sha256)) continue;
      a.cloud[i.sha256] = now(i.sha256); a.cmeta[i.sha256] = a.cmeta[i.sha256] || metaOf(i); put.push(i); continue;
    }
    const s = sigOf(i);
    if (inn.has(s)) continue;
    a.members.push(s); inn.add(s); a.meta[s] = metaOf(i); a.at[s] = now(s, a.sha[s] || i.sha256); put.push(i);
    if (!i.web) { if (!snaps[s]) snapped.push(s); snaps[s] = snapOf(i); }
    if (i.sha256 && !a.sha[s]) a.sha[s] = i.sha256;
  }
  if (!put.length) return put;
  if ((snapped.length && !save(SNAPS, snaps)) || !save(ALBUMS, albums)) {   // no room: this add is taken back, everything else stays as it is
    Object.assign(a, was); for (const s of snapped) delete snaps[s]; save(SNAPS, snaps); wasFull = true;
    try { globalThis.dispatchEvent(new Event('photohub:albums-full')); } catch (e) { /* no window (tests) */ }
    return [];
  }
  saveAlbums();
  return put;
}
/** 0.28.1 What this album holds of this photo (every number, its cloud copy) -> fn() puts exactly that back (the Move to album sheet's way back). */
export function holding(id, i) {
  const a = albums.find((x) => x.id === id); if (!a || !isIn(a, i)) return () => {};
  const s = i.cloud ? '' : sigOf(i), sha = i.cloud ? i.sha256 : a.sha[s] || i.sha256;
  const keys = a.members.filter((k) => k === s || (sha && a.sha[k] === sha)), cloud = !!sha && (a.cloud[sha] || 0) > 0, cm = a.cmeta[sha];
  return () => {
    const b = albums.find((x) => x.id === id); if (!b) return;
    const now = latest(b);
    for (const k of keys) if (!b.members.includes(k)) { b.members.push(k); b.at[k] = now(k, sha); }
    if (cloud && !((b.cloud[sha] || 0) > 0)) { b.cloud[sha] = now(sha); if (cm) b.cmeta[sha] = b.cmeta[sha] || cm; }
    saveAlbums();
  };
}
/** 0.6.0 select many: takes these photos out of the album (the photos themselves are never touched). Returns how many.
 *  0.28.1 (Scott 12/15: "it should disappear from the album it came from"): a photo leaves in EVERY form the album has it - its number on this
 *  phone, an older number of the same photo, its cloud copy. Before, the form that was left still showed it there.
 *  twins false (Delete, the Organizer's Undo): another file on this phone with the very same content keeps its place.
 *  at (0.29.0 leaveSince): the moment this was asked for, when that was earlier than now. */
export function removeManyFromAlbum(id, items, { twins = true, at = 0 } = {}) {
  const a = albums.find((x) => x.id === id); if (!a) return 0;
  const inn = new Set(a.members), shas = new Set(a.members.map((k) => a.sha[k]).filter(Boolean)), now = at ? () => at : latest(a);
  const hit = items.filter((i) => (i.cloud ? (a.cloud[i.sha256] || 0) > 0 || shas.has(i.sha256) : inn.has(sigOf(i))));
  if (!hit.length) return 0;
  const keys = new Set(), all = new Set(), clouds = new Set();   // all: every number of this content goes
  for (const i of hit) {
    const s = i.cloud ? '' : sigOf(i), sha = i.cloud ? i.sha256 : a.sha[s] || i.sha256;
    if (s) keys.add(s);
    if (sha) { clouds.add(sha); if (i.cloud || twins) all.add(sha); }
  }
  for (const k of a.members) if (a.sha[k] && all.has(a.sha[k])) keys.add(k);
  a.members = a.members.filter((k) => !keys.has(k));
  for (const k of keys) a.at[k] = now(k, a.sha[k]);
  for (const sha of clouds) if ((a.cloud[sha] || 0) > 0) a.cloud[sha] = -now(sha);
  saveAlbums();
  return hit.length;
}

/** 0.29.0 A move made earlier (lib/moves.js): these leave the album, but not one that was put in again after that. It is written down with the time
 *  it was made: when somebody put the photo back on another device since, that comes in at the next sync and counts. */
export function leaveSince(id, items, t) {
  const a = albums.find((x) => x.id === id); if (!a) return 0;
  const put = (i) => { const k = i.cloud ? '' : sigOf(i), s = i.sha256 || (k && a.sha[k]) || ''; let n = k ? a.at[k] || 0 : 0; if (s) { n = Math.max(n, a.cloud[s] || 0); for (const m of a.members) if (a.sha[m] === s) n = Math.max(n, a.at[m] || 0); } return n; };
  return removeManyFromAlbum(id, items.filter((i) => put(i) <= t), { at: t });
}
/** 0.29.0 The album photos the cloud's albums don't have yet because they are not backed up: they go up first, and the phone tells the cloud about them
 *  with Photo Hub closed too. sent(key) -> true when its cloud name is known. -> { albumId: { n, nt, c, m: [[key, when, day, video, name]] } } */
export function unsentMembers(sent = () => false) {
  const out = {};
  for (const a of albums) {
    const m = [];
    for (const k of a.members) { if (a.sha[k] || sent(k)) continue; const x = a.meta[k], s = x ? null : snaps[k]; m.push([k, a.at[k] || a.created || 1, x ? x.d : s ? Number(s.date) || 0 : 0, (x ? x.v : s && s.type === 'video') ? 1 : 0, x ? x.n : s ? s.name || '' : '']); }
    if (m.length) out[a.id] = { n: a.name, nt: a.nameAt, c: a.created, m };
  }
  return out;
}
/** 0.29.0 An album's name as the cloud keeps it: { n, nt, c }, or null. */
export function albumHead(id) { const a = albums.find((x) => x.id === id); return a ? { n: a.name, nt: a.nameAt, c: a.created } : null; }

/** 0.28.2 fn(sha256) -> the photo in the cloud's own list, or null (native/media-library.js hands it in). A photo that came into an album from a folder
 *  made on the PC brought the day it was copied; the cloud's list knows the day it was taken. */
let listed = () => null;
export function setListed(fn) { listed = fn; }
let renamed = () => '';   // 0.39.0 what a renamed photo is called now (lib/names.js hands it over - it can't be imported here: that import loops)
export function setRenamed(fn) { renamed = fn; }
/** Album photos that are only in the cloud (not on this phone / not picked this visit), as items the screens can show.
 *  present(key) says whether a member key is on hand here; a member that is not, but whose cloud name is known, shows from the cloud. */
export function cloudItems(id, present = () => true) {
  const a = albums.find((x) => x.id === id); if (!a) return [];
  const out = new Map(), dayIn = (sha) => { const c = listed(sha); return c && c.date > 0 ? c.date : 0; };
  const add = (sha, m) => { if (!out.has(sha)) out.set(sha, { id: 'c:' + sha, cloud: true, sha256: sha, type: m && m.v ? 'video' : 'image', mime: '',
    name: renamed(sha) || (m && m.n) || '', date: dayIn(sha) || (m && m.d) || 0, dateModified: 0, size: 0, favorite: false, bucketId: 'cloud', bucketName: 'In the cloud' }); };
  for (const [sha, t] of Object.entries(a.cloud)) if (t > 0) add(sha, a.cmeta[sha]);
  // 11/25 review: members from before 11/22 have no meta - their kept snapshot still knows the date, name and photo / video
  const fromSnap = (x) => (x ? { d: Number(x.date) || 0, v: x.type === 'video' ? 1 : 0, n: x.name || '' } : null);
  for (const k of a.members) if (!present(k) && a.sha[k]) add(a.sha[k], a.meta[k] || fromSnap(snaps[k]));
  return [...out.values()];
}
/** Phone app: an album's photos (snapshots + cloud-only ones), newest first.
 *  11/25: onPhone(key) - when given - says which members are still on the phone; one that is not (Clean Up freed it, or it was deleted)
 *  shows from the cloud when its backup is known, and is left out when it is not. */
export function albumItems(id, onPhone = null) {
  const a = albums.find((x) => x.id === id); if (!a) return [];
  const local = snapItems(a.members).filter((x) => !onPhone || onPhone(`n:${x.id}`));
  const have = new Set(local.map((x) => `n:${x.id}`));
  return local.concat(cloudItems(id, (k) => have.has(k))).sort(newest);
}

// ---------- album-sync only ----------
/** The albums + deletions as they are (album-sync reads them, then hands back a changed copy with replaceAlbums). */
export function albumState() { return { albums: JSON.parse(JSON.stringify(albums)), gone: { ...gone } }; }
/** Saves albums that came back from the cloud. Not a change made here, so it does not send anything back. */
export function replaceAlbums(list, goneMap) {
  const next = list.map(fixAlbum).sort((x, y) => y.created - x.created);
  if (JSON.stringify(next) === JSON.stringify(albums) && JSON.stringify(goneMap) === JSON.stringify(gone)) return false;   // nothing new: screens stay put
  albums = next;
  gone = { ...goneMap };
  saveAlbums(false);
  return true;
}
/** A photo's snapshot (phone app) - album-sync uses it for the file details it sends with an album photo. */
export function snapFor(key) { return snaps[key] || null; }

/** true when this key is hearted (web version: name|size|date). */
export function heartSig(s) { return hearts.has(s); }
/** 11/25 Duplicates: every photo you hearted or put in an album (their keys) - the copy that stays. */
export function keptKeys() { const k = new Set(hearts); for (const a of albums) for (const m of a.members) k.add(m); return [...k]; }
/** 11/25 Free Up Phone Space: only hearted photos ("Keep on phone") stay - album photos may go once safe in the cloud. */
export function heartKeys() { return [...hearts]; }
/** 0.19.0: [[from key, to key]]: the heart goes along when a photo's cloud copy takes over (lib/library.js). */
export function moveHearts(list) {
  let n = 0;
  for (const [from, to] of list) if (hearts.delete(from)) { hearts.add(to); n++; }
  byNumber = null; if (n) save(HEARTS, [...hearts]);
}
/** 11/25 ...EXCEPT an album photo whose cloud copy the album does not know yet (album sync has not put its SHA-256 in): it stays on the
 *  phone, so an album can never lose a photo it could not show from the cloud. */
/** 12/05 Phone only: a phone photo's cloud name, learned right before its phone copy goes - every album holding it then shows the cloud
 *  copy instead of losing the photo. Returns how many albums learned it. */
export function noteSha(item, sha) {
  const s = sigOf(item);
  let n = 0;
  for (const a of albums) if (a.members.includes(s) && !a.sha[s]) { a.sha[s] = sha; n++; }
  if (n) saveAlbums();
  return n;
}
export function albumKeysWithoutCloud() { const k = new Set(); for (const a of albums) for (const m of a.members) if (!a.sha[m]) k.add(m); return [...k]; }
