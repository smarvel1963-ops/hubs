// media-library.js - C:\MarvelApps\photohub\www\js\native\media-library.js
// JS side of the local MediaLibrary plugin (android/.../MediaLibraryPlugin.java): read-only access to the phone's
// photos + videos. Outside the Android app (a browser - the WEB VERSION, 11/22) the person picks their own photos and
// web-library.js answers the same calls from those picked files (never fake photos, nothing uploaded).

import * as web from './web-library.js';
import { cloudThumbUrl, cloudStream } from '../lib/cloud-images.js';
import { Sha256 } from '../lib/sha256-stream.js';   // 0.39.1 a big cloud video is checked as it streams in
import { IN_PARTS } from '../lib/vault-store.js';
import { sha256Hex } from '../backup/sha256.js';
import * as mine from '../lib/mine.js';
import { newest } from '../lib/timeline.js';   // 0.28.2
import { find as cloudFind } from '../lib/cloud-list.js';   // 0.19.0 one library: a photo that is only in the cloud
import { whereCounts } from '../lib/album-view.js';   // 0.17.0 the Albums page's phone / cloud badges
mine.setListed((sha) => cloudFind(sha));   // 0.28.2 an album's cloud photos stand on the day the cloud's list says

const cap = () => globalThis.Capacitor;

export function isNative() {
  const c = cap();
  return !!(c && typeof c.isNativePlatform === 'function' && c.isNativePlatform());
}

let plugin = null;
function lib() {
  if (!plugin) plugin = cap().registerPlugin('MediaLibrary');
  return plugin;
}

/** -> { state: 'granted' | 'limited' | 'prompt' | 'denied' | 'unavailable', favoritesSupported, location (phone app 0.6.0+) } */
export async function getAccess() {
  if (!isNative()) return web.getAccess();
  const a = await lib().getAccess();
  // 0.6.0: a phone that already gave photo access is asked ONCE for photo locations - without it Android blanks out where each
  // photo was taken when Photo Hub reads it, and the backup copies lost the location (Scott's D: copies, 11/22)
  if (canRead(a) && a.location === 'prompt' && typeof lib().requestLocation === 'function' && !locationAsked()) {
    try { localStorage.setItem(LOC_ASKED, '1'); } catch (e) { /* private mode */ }
    try { return await lib().requestLocation(); } catch (e) { return a; }
  }
  return a;
}
const LOC_ASKED = 'photohub.locationAsked';
function locationAsked() { try { return localStorage.getItem(LOC_ASKED) === '1'; } catch (e) { return true; } }

/** 0.7.0 Places: ask (again) for photo locations - from a tap on the Places screen. -> the same as getAccess() */
export async function requestLocation() {
  if (!isNative()) return { location: 'granted' };   // the browser hands over whatever the picked file holds
  return typeof lib().requestLocation === 'function' ? lib().requestLocation() : lib().getAccess();
}

export async function requestAccess() {
  if (!isNative()) return web.requestAccess();   // opens the phone's picker - call straight from a tap
  return lib().requestAccess();
}

export function canRead(access) {
  return !!access && (access.state === 'granted' || access.state === 'limited');
}

// 11/25 (Clean Up may now free album photos - Scott: albums "availbe for easy access but not all stored in phone"): an album's photo that is
// no longer on the phone shows from the cloud. Asks the phone which of the album's photos it still has (getItems, 0.7.8+); a phone app
// that can't say keeps the old behaviour (every remembered photo counts as here).
async function albumOnPhoneOrCloud(albumId) {
  const snap = mine.albumItems(albumId);
  const ids = snap.filter((i) => !i.cloud).map((i) => String(i.id));
  if (!ids.length || typeof lib().getItems !== 'function') return snap;
  // 11/25 review: with "selected photos only" access the phone only answers for the picked ones - keep the remembered photos then
  const acc = await getAccess().catch(() => null);
  if (!acc || acc.state !== 'granted') return snap;
  const here = new Set();
  try {
    for (let i = 0; i < ids.length; i += 500) for (const it of (await lib().getItems({ ids: ids.slice(i, i + 500) })).items || []) here.add(String(it.id));
  } catch (e) { return snap; }
  return mine.albumItems(albumId, (k) => here.has(k.slice(2)));
}

/** 0.29.0 Phone app: these photos as they are on the phone now (the ones that are gone are left out). */
export async function itemsByIds(ids) { return isNative() && typeof lib().getItems === 'function' && ids.length ? (await lib().getItems({ ids: ids.slice(0, 500).map(String) })).items || [] : []; }

/** 0.17.0 Albums page (phone app): how many of EACH album's photos are still on the phone - the same check as opening an album, so a photo
 *  Clean Up freed counts as cloud only. One look at the phone for every album (review 12/11). -> Map(album id -> count), or null on the
 *  web version / with "selected photos only" access / when the phone can't say (the remembered counts stay then). */
export async function albumPhoneCounts() {
  if (!isNative() || typeof lib().getItems !== 'function') return null;
  const acc = await getAccess().catch(() => null);
  if (!acc || acc.state !== 'granted') return null;
  const albums = mine.albumList(), ids = new Set();
  for (const a of albums) for (const i of mine.albumItems(a.id)) if (!i.cloud) ids.add(String(i.id));
  const list = [...ids], here = new Set();
  try {
    for (let i = 0; i < list.length; i += 500) for (const it of (await lib().getItems({ ids: list.slice(i, i + 500) })).items || []) here.add(String(it.id));
  } catch (e) { return null; }
  const out = new Map();
  for (const a of albums) out.set(a.id, mine.albumItems(a.id, (k) => here.has(k.slice(2))).filter((i) => !i.cloud).length);
  return out;
}

/** opts: { offset, limit, type: 'all'|'image'|'video', bucketId, favoritesOnly } */
export async function listMedia(opts = {}) {
  if (!isNative()) return web.listMedia(opts);
  const offset = opts.offset || 0, limit = opts.limit || 120;
  // phone app 0.2.0: your own albums + Favorites (Android's favorites AND Photo Hub hearts) come from kept snapshots
  if (opts.albumId || opts.favoritesOnly) {
    let all = opts.albumId ? await albumOnPhoneOrCloud(opts.albumId) : await nativeFavorites();
    if (opts.type && opts.type !== 'all') all = all.filter((i) => i.type === opts.type);
    const page = all.slice(offset, offset + limit);
    return { items: page, offset, total: all.length, hasMore: offset + page.length < all.length };
  }
  // the phone hands out at most 500 at a time - ask again until the screen has what it asked for
  const want = { ...opts, favoritesOnly: false };
  let items = [], at = offset, total = 0, hasMore = true;
  while (items.length < limit && hasMore) {
    const r = await lib().listMedia({ ...want, offset: at, limit: Math.min(500, limit - items.length) });
    const got = r.items || [];
    items = items.concat(got); total = r.total; hasMore = !!r.hasMore && got.length > 0; at += got.length;
  }
  for (const it of items) { it.androidFav = it.favorite === true; it.favorite = it.androidFav || mine.isHearted(it); }
  return { items, offset, total, hasMore };
}

/** Phone app: Android's own favorites + photos hearted in Photo Hub, newest first, no doubles. */
async function nativeFavorites() {
  const byId = new Map();
  try {
    let at = 0, more = true;
    while (more && at < 5000) {
      const r = await lib().listMedia({ type: 'all', favoritesOnly: true, offset: at, limit: 500 });
      for (const it of r.items || []) { it.androidFav = true; it.favorite = true; byId.set(it.id, it); }
      more = !!r.hasMore && (r.items || []).length > 0; at += (r.items || []).length;
    }
  } catch (e) { /* older Android: no favorites flag */ }
  for (const it of mine.heartedItems()) if (!byId.has(it.id)) byId.set(it.id, { ...it, favorite: true });
  return [...byId.values()].sort(newest);
}

/** Turns a photo's heart on / off (both versions). */
export function heart(item) { return isNative() ? mine.toggleHeart(item) : web.toggleHeart(item); }
/** Your own albums with counts + a cover (both versions). */
export function myAlbums() {
  if (!isNative()) return web.listMyAlbums();
  // 0.17.0: phone = the album's remembered phone photos (the Albums page then asks the phone - albumPhoneCounts), cloud = lib/album-view.js
  return mine.albumList().map((a) => { const its = mine.albumItems(a.id); return { id: a.id, name: a.name, created: a.created, total: a.members.length, count: its.length, cover: its[0] || null,
    phone: its.filter((i) => !i.cloud).length, cloud: whereCounts(a).cloud }; });
}
/** true when the full-size photo is on hand (phone app: always; web: picked this visit). */
/** 11/25 Pets: full items for these phone ids (phone app only; up to 500 at a time). */
export async function getItems(ids) {
  if (!isNative() || !ids || !ids.length) return [];
  // 0.19.0 one library: "c:<sha>" = a photo that is only in the cloud (the phone read its small copy)
  const cloud = ids.filter((id) => String(id).startsWith('c:')).map((id) => cloudFind(String(id).slice(2))).filter(Boolean);
  const here = ids.filter((id) => !String(id).startsWith('c:'));
  if (!here.length || typeof lib().getItems !== 'function') return cloud;
  try { const got = (await lib().getItems({ ids: here.map(String) })).items || []; return cloud.length ? got.concat(cloud) : got; } catch (e) { return cloud; }
}

export function hasFullFile(item) { return item && item.cloud ? false : isNative() ? true : web.hasFile(item); }
/** The full photo / video as a File, for the vault. Phone app: read from the phone (never uploaded). 0.34.0 sha = its name in the cloud: a photo
 *  that is not here (only in the cloud, or a small copy in this browser) is fetched from there.
 *  0.39.1 (Scott 12/27: "photo still not allowing large vid transfers this is a must" -> "vault"): a BIG one (over the vault's IN_PARTS) is no
 *  longer read whole into memory, and the 200 MB limit for cloud videos is gone. It comes back as PIECES instead - { name, type, expect,
 *  pieces, check } for vault-store.addParts: read from the phone, or downloaded from your cloud as it arrives and checked against its cloud
 *  name (its SHA-256) at the end. A picked file in a browser stays a File (vault-store.add reads it in pieces itself). */
export const BIG_FOR_VAULT = IN_PARTS;   // over this: in pieces (it used to be a refusal at 200 MB)
const vaultKind = (item, t) => [item.mime, t].find((x) => /^(image|video)\//.test(x || '')) || (item.type === 'video' ? 'video/mp4' : 'image/jpeg');
async function* readerPieces(rd) {
  let done = false;
  try { for (;;) { const x = await rd.read(); if (x.done) { done = true; return; } yield x.value; } }
  finally { if (!done) try { await rd.cancel(); } catch (e) { /* already closed */ } }
}
export async function fileForVault(item, sha = '') {
  if (!hasFullFile(item)) {
    if (!sha) return null;
    const size = item.size || (cloudFind(sha) || {}).size || 0;   // an album's or a folder's cloud photo brings no size: the cloud's list knows it
    // 0.39.1 it comes as it arrives; past BIG_FOR_VAULT (by its size, or by what came so far when the size is not known) it goes in PIECES,
    // checked against its cloud name as the pieces pass. Smaller: one File as before, checked the same way.
    const s = await cloudStream(sha), it = s.pieces[Symbol.asyncIterator](), head = [];
    let got = 0, end = false;
    const big = () => Math.max(s.size || size || 0, got) > BIG_FOR_VAULT;   // review: what came counts too (no size from the cloud, a wrong one here)
    try {
      while (!big()) { const x = await it.next(); if (x.done) { end = true; break; } head.push(x.value); got += x.value.length; }
    } catch (e) { try { await it.return(); } catch (e2) { /* stopped */ } s.cancel(); throw e; }
    if (!end) {
      const h = new Sha256();
      const pieces = (async function* () {
        let fin = false;
        try {
          for (const v of head.splice(0)) { h.update(v); yield v; }
          for (;;) { const x = await it.next(); if (x.done) { fin = true; return; } h.update(x.value); yield x.value; }
        } finally { if (!fin) try { await it.return(); } catch (e) { /* stopped */ } }
      })();
      return { name: item.name || 'video', type: vaultKind(item, s.type), expect: s.size, pieces, check: async () => h.hex() === sha, cancel: s.cancel };
    }
    const b = new Blob(head, { type: s.type });
    if (await sha256Hex(await b.arrayBuffer()) !== sha) throw new Error('It came damaged');   // the vault never gets half a photo
    const kind = vaultKind(item, b.type);
    return new File([b], item.name || 'photo', { type: kind, lastModified: item.dateModified || item.date || Date.now() });
  }
  if (!isNative()) return web.fileFor(item.id);
  if (Number(item.size) > BIG_FOR_VAULT) {   // 0.39.1 a big one on this phone: read a piece at a time as it is locked in
    const r = await fetch(fullImageUrl(item));
    if (r.status === 404) throw new Error('It is not on this phone any more');
    if (!r.ok || !r.body || !r.body.getReader) throw new Error(`The phone would not open it (${r.status})`);
    const rd = r.body.getReader();
    return { name: item.name || 'video', type: vaultKind(item, r.headers.get('Content-Type')), expect: 0, pieces: readerPieces(rd), cancel: () => rd.cancel().catch(() => null) };
  }
  const r = await fetch(fullImageUrl(item)), blob = await r.blob();
  if (r.status === 404 || !blob.size) throw new Error('It is not on this phone any more');   // deleted while it waited for the code: never an empty thing in the vault
  return new File([blob], item.name || 'photo', { type: item.mime || blob.type, lastModified: item.dateModified || Date.now() });
}

export async function getLibrarySummary() {
  if (!isNative()) return web.getLibrarySummary();
  const s = await lib().getLibrarySummary();
  s.favorites = (await nativeFavorites()).length;   // Android's favorites + Photo Hub hearts
  return s;
}

export async function listAlbums() {
  if (!isNative()) return web.listAlbums();
  return lib().listAlbums();
}

// ---------- 0.19.0 ONE LIBRARY: the phone's whole photo list in a few answers (lib/library.js) ----------
/** Changes whenever a photo on the phone does (Android's own change counter). '' = this app can't say. */
export async function libraryStamp() {
  if (!isNative()) return `web ${web.count()} ${web.version()}`;
  if (typeof lib().libraryStamp !== 'function') return '';
  try { return String((await lib().libraryStamp()).stamp || ''); } catch (e) { return ''; }
}
/** Every photo and video on the phone, newest first, as the same items listMedia gives. null = this app is older (ask 500 at a time). */
let reading = Promise.resolve();
export function libraryIndex() {
  if (!isNative() || typeof lib().libraryIndex !== 'function') return Promise.resolve(null);
  const mine = reading.then(readIndex);   // 0.32.0 two who ask at the same time: one after the other (the phone keeps one list for it, and each gets the photos of NOW)
  reading = mine.catch(() => null);
  return mine;
}
async function readIndex() {
  const out = [];
  try {
    for (let off = 0, i = 0; i < 1000; i++) {
      const r = await lib().libraryIndex({ offset: off, limit: 5000 });
      if (!r || typeof r.ids !== 'string') return null;
      const got = fromColumns(r);
      for (const it of got) out.push(it);
      off += got.length;
      if (!r.hasMore || !got.length) break;
    }
  } catch (e) { return null; }
  return out;
}
/** The phone's columns -> items. Numbers come as comma lists, names one per line: far less to send than 100,000 small objects. */
export function fromColumns(r) {
  if (!r.ids) return [];
  const ids = r.ids.split(','), num = (k) => String(r[k] || '').split(','), names = String(r.names || '').split('\n');
  const t = num('types'), d = num('dates'), k = num('taken'), a = num('added'), m = num('modified'), s = num('sizes'), w = num('widths'), h = num('heights'), o = num('turns'), u = num('lengths'), f = num('favs'), b = num('folders'), q = num('kinds');
  const buckets = r.buckets || [], mimes = r.mimes || [];
  return ids.map((id, i) => {
    const video = t[i] === '1', fav = f[i] === '1', bk = buckets[Number(b[i])] || ['', ''];
    const it = { id, type: video ? 'video' : 'image', mime: mimes[Number(q[i])] || '', size: Number(s[i]) || 0, width: Number(w[i]) || 0, height: Number(h[i]) || 0, orientation: Number(o[i]) || 0,
      dateTaken: Number(k[i]) || 0, dateAdded: (Number(a[i]) || 0) * 1000, dateModified: (Number(m[i]) || 0) * 1000, date: Number(d[i]) || 0, name: names[i] || '', bucketId: bk[0], bucketName: bk[1],
      durationMs: video ? Number(u[i]) || 0 : 0, uri: String(video ? r.videoUri : r.imageUri).replace('{id}', id), androidFav: fav };
    it.favorite = fav || mine.isHearted(it);
    return it;
  });
}

export async function openAppSettings() {
  if (isNative()) await lib().openAppSettings();
}

/** Full-size image through Capacitor's content:// bridge (served from the phone, never uploaded). */
export function fullImageUrl(item) {
  if (item && item.cloud) return '';   // the viewer fetches cloud photos itself (lib/cloud-images.js)
  if (item && item.web) return web.fullUrl(item);
  return item && item.uri ? cap().convertFileSrc(item.uri) : '';
}

// ---------- thumbnails ----------
// 0.32.0 (Scott 12/12: "speed of thumbnails"): what is on the screen goes first, a few small sets at the same time. Before, every picture you
// flung past was made first, 40 in one answer, and the ones you were looking at waited for all of them.

const thumbCache = new Map(); // "id:dateModified" -> webview URL
const line = new Map();       // the same key -> { item, key, waiters, ranks, busy }: asked for, not here yet
const slow = new Set(), never = new Set();   // keys the phone did not answer in time: once, twice
let pumpT = null, flying = 0;
const SET = 6, SETS_AT_ONCE = 4;   // the phone makes four sets side by side (MediaLibraryPlugin.thumbWorker)
const SIZE = 256;
const MIDDLE = () => 400;          // a cover or a tile that did not say where it is: after what is on the screen, before what is far below

function cacheKey(item) {
  return `${item.id}:${item.dateModified || 0}`;
}

/** Resolves to a URL the <img> can show, or '' when the phone has no thumbnail for it. opts.rank() (0.18.0): how far from the screen the
 *  picture is right now (0 = on it, Infinity = scrolled far away); null = dropped, ask again when it is back. */
export function thumbnailUrl(item, opts) {
  if (item && item.cloud) return cloudThumbUrl(item, opts);   // 11/22: an album photo kept only in the cloud
  if (item && item.web) return web.thumbUrl(item);
  const key = cacheKey(item), rank = (opts && opts.rank) || MIDDLE;
  if (thumbCache.has(key)) return Promise.resolve(thumbCache.get(key));
  if (never.has(key)) return Promise.resolve('');   // asked twice, no answer: not again this visit, each try holds up the others
  return new Promise((ok) => {
    const job = line.get(key);
    if (job) { job.waiters.push(ok); job.ranks.push(rank); return; }
    line.set(key, { item, key, waiters: [ok], ranks: [rank], busy: false });
    if (!pumpT) pumpT = setTimeout(pump, 15);   // a whole screen asks at once: the first pick knows them all
  });
}
const rankOf = (job) => { let best = Infinity; for (const f of job.ranks) { let r; try { r = f(); } catch (e) { r = Infinity; } if (r < best) best = r; } return best; };
function finish(job, url) { line.delete(job.key); for (const ok of job.waiters.splice(0)) ok(url); }
function pump() {
  pumpT = null;
  if (flying >= SETS_AT_ONCE) return;
  const next = [], alone = [];
  for (const job of [...line.values()]) { if (job.busy) continue; const r = rankOf(job); if (r === Infinity) finish(job, null); else (slow.has(job.key) ? alone : next).push([r, job]); }
  next.sort((a, b) => a[0] - b[0]);
  for (let i = 0; flying < SETS_AT_ONCE && i < next.length; i += SET) make(next.slice(i, i + SET).map((x) => x[1]));
  for (const [, job] of alone) { if (flying >= SETS_AT_ONCE) break; make([job]); }   // from a set that never came back: one at a time, after the others
}
const LATE_MS = 8000;
async function make(set) {
  flying++;
  let mine = true;   // this set's place in the air; given back once, also when the phone never answers (a broken video)
  const back = () => { if (mine) { mine = false; flying--; } };
  // no answer: its pictures go back in line, each by itself. The one that keeps the phone busy again stays empty, the good ones around it come
  const late = setTimeout(() => { back(); for (const job of set) { if (line.get(job.key) !== job) continue; if (slow.has(job.key)) { never.add(job.key); finish(job, ''); } else { slow.add(job.key); job.busy = false; } } pump(); }, LATE_MS);
  for (const job of set) job.busy = true;
  const items = set.map(({ item }) => ({ id: item.id, type: item.type, dateModified: item.dateModified || 0, orientation: item.orientation || 0 }));
  let map = {};
  try { map = (await lib().getThumbnails({ items, size: SIZE })).thumbnails || {}; } catch (e) { map = {}; }
  clearTimeout(late); const inTime = mine; back();
  for (const job of set) {
    const path = map[job.item.id], url = path ? cap().convertFileSrc(path) : '';
    if (path) { thumbCache.set(job.key, url); never.delete(job.key); slow.delete(job.key); }
    if (line.get(job.key) === job && (path || inTime)) finish(job, url);   // a late answer still counts when it has the picture
  }
  if (line.size) pump();
}

/** 0.18.0: the small picture that goes to the cloud next to a backed-up photo or video (a JPEG Blob: the picture only - no place, date or
 *  camera details), made on the phone. null when this phone / browser can't make one. */
export async function smallCopyOf(item) {
  if (!item || item.cloud) return null;
  if (item.web) return web.smallCopyOf(item);
  const p = lib();
  if (typeof p.smallCopy !== 'function') return null;
  const r = await p.smallCopy({ id: String(item.id), type: item.type, orientation: item.orientation || 0 });
  if (!r || !r.data) return null;
  const bin = atob(r.data), b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return new Blob([b], { type: 'image/jpeg' });
}

/** 0.25.0 One phone photo as a 1,024 px picture made by the phone ('' = it can't): for kinds of photos the app can't open itself, and for very big ones. */
export async function bigThumbUrl(item) {
  if (!item || item.cloud || item.web) return '';
  try {
    const map = (await lib().getThumbnails({ items: [{ id: item.id, type: item.type, dateModified: item.dateModified || 0, orientation: item.orientation || 0 }], size: 1024 })).thumbnails || {};
    return map[item.id] ? cap().convertFileSrc(map[item.id]) : '';
  } catch (e) { return ''; }
}

/** Web version only: true when Photo Hub runs in a browser (the person picks photos). */
export function isWebVersion() { return !isNative(); }
// 11/24 SHARE (plan step 3, Scott "he will finish photo app"): the phone's own share menu - text, email, Facebook... Phone app: the
// MediaLibrary plugin hands Android the original photos (nothing copied or sent by Photo Hub). Web version: the browser's share menu with
// the picked files (only the ones picked this visit - a remembered small copy needs picking again).
//   -> 'shared' | 'cancel' | 'cloud' (only in the cloud) | 'nofile' (web: pick it again) | 'unsupported' (this browser can't share files) | 'failed'
export function canShare(item) {
  if (!item || item.cloud) return false;
  return isNative() || (web.hasFile(item) && typeof navigator !== 'undefined' && typeof navigator.share === 'function');
}
export async function shareItems(items) {
  const list = (items || []).filter((i) => i && !i.cloud);
  if (!list.length) return (items || []).some((i) => i && i.cloud) ? 'cloud' : 'nofile';
  if (isNative()) {
    try { await lib().share({ items: list.map((i) => ({ id: String(i.id), type: i.type })) }); return 'shared'; } catch (e) { return 'failed'; }
  }
  const files = list.map((i) => web.fileFor(i.id)).filter(Boolean);
  if (!files.length) return 'nofile';
  if (typeof navigator.share !== 'function' || (navigator.canShare && !navigator.canShare({ files }))) return 'unsupported';
  try { await navigator.share({ files }); return 'shared'; } catch (e) { return e && e.name === 'AbortError' ? 'cancel' : 'failed'; }
}
