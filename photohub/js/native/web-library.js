// web-library.js - C:\MarvelApps\photohub\www\js\native\web-library.js
// WEB VERSION of the photo library (Scott 11/22: "been trying to do like all the rest all day" - Photo Hub in the browser like the Hubs,
// no install, no Play test). A web page can't read the whole phone library, so the person PICKS photos and videos (the phone's own
// picker - "Select all" works) and Photo Hub shows them its way: by day, albums by month, counts, sizes. The files stay on the phone:
// nothing is uploaded, nothing is changed. 11/22 ("yes build sounds cool"): a SMALL COPY of each picked photo (+ its date, name, size) is
// remembered on the phone (IndexedDB), so the next visit opens straight to them; full size needs the photo picked again. Same answers as the native
// MediaLibrary plugin (listMedia / getLibrarySummary / listAlbums), so every screen works unchanged.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
let items = [];                 // newest first
const files = new Map();        // id -> File
const thumbs = new Map();       // id -> object URL ('' = could not make one)
const fulls = new Map();        // id -> object URL
let nextId = 1;
// ---------- REMEMBERED PICKS (11/22) ----------
const PDB = 'photohub-picks';
const smallBlobs = new Map();   // id -> the remembered small copy (Blob), for photos not picked again this visit
let loaded = null;
function pdb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(PDB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('picks')) r.result.createObjectStore('picks', { keyPath: 'sig' }); };
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  });
}
async function pstore(mode, fn) {
  const d = await pdb();
  return new Promise((resolve, reject) => {
    const t = d.transaction('picks', mode); let out;
    const r = fn(t.objectStore('picks'));
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => { d.close(); resolve(out); }; t.onerror = () => { d.close(); reject(t.error); };
  });
}
/** Loads the remembered small copies once per visit. */
function loadRemembered() {
  if (!loaded) loaded = (async () => {
    let rows = [];
    try { rows = (await pstore('readonly', (s) => s.getAll())) || []; } catch (e) { rows = []; }
    const have = new Set(items.map(sigOf));
    for (const r of rows) {
      if (have.has(r.sig)) continue;
      const id = 'w' + nextId++;
      if (r.thumb) smallBlobs.set(id, r.thumb);
      items.push({ id, web: true, remembered: true, type: r.type, mime: r.mime, name: r.name, size: r.size, lastModified: r.lastModified, date: r.date,
        dateModified: r.lastModified, bucketId: r.bucketId, bucketName: r.bucketName, favorite: mine.heartSig(r.sig), durationMs: r.durationMs || null,
        width: r.width || 0, height: r.height || 0 });
    }
    items.sort(newest);
  })();
  return loaded;
}
let saving = Promise.resolve();
/** Saves a small copy of each newly picked photo, one after another in the background. */
function rememberNew(list) {
  saving = saving.then(async () => {
    for (const it of list) {
      try {
        const url = await thumbUrl(it);
        const thumb = url ? await (await fetch(url)).blob() : null;
        const rec = { sig: sigOf(it), type: it.type, mime: it.mime, name: it.name, size: it.size, lastModified: it.lastModified, date: it.date,
          bucketId: it.bucketId, bucketName: it.bucketName, durationMs: it.durationMs, width: it.width, height: it.height, thumb, added: Date.now() };
        await pstore('readwrite', (s) => s.put(rec));
      } catch (e) { /* storage full / private mode: this one is just not remembered */ }
    }
  });
  return saving;
}
/** Waits until every picked photo's small copy is saved (tests + the Forget button). */
export function rememberDone() { return saving; }
/** true when the full-size photo is here this visit (picked again), false for a remembered small copy only. */
export function hasFile(item) { return files.has(item.id); }
/** How many small copies are remembered on this phone, and how much space they take. */
export async function rememberedStats() {
  let rows = [];
  try { rows = (await pstore('readonly', (s) => s.getAll())) || []; } catch (e) { rows = []; }
  return { count: rows.length, bytes: rows.reduce((t, r) => t + (r.thumb ? r.thumb.size : 0), 0) };
}
/** Forget my photos: the remembered small copies and this visit's picks are cleared (hearts, albums and the vault stay). */
export async function forgetAll() {
  try { await pstore('readwrite', (s) => s.clear()); } catch (e) { /* nothing saved */ }
  for (const m of [thumbs, fulls]) { for (const u of m.values()) if (u) URL.revokeObjectURL(u); m.clear(); }
  items = []; files.clear(); smallBlobs.clear(); changes++;
}
// HEARTS + YOUR OWN ALBUMS (Scott 11/22) live in lib/mine.js now - shared with the phone app. Same keys on the phone as before.
import * as mine from '../lib/mine.js';
import { newest } from '../lib/timeline.js';   // 0.28.2
import { whereCounts } from '../lib/album-view.js';   // 0.17.0 the Albums page's phone / cloud badges
const sigOf = (i) => `${i.name}|${i.size}|${i.lastModified}`;
export function listMyAlbums() {
  const picked = new Set(items.map(sigOf));
  return mine.albumList().map((a) => {
    const m = items.filter((i) => a.members.includes(sigOf(i)));
    const c = mine.cloudItems(a.id, (k) => picked.has(k));   // 11/22: album photos kept in the cloud show from there
    const cloudOnly = Object.values(a.cloud).filter((t) => t > 0).length;
    // 0.17.0: phone = picked this visit (on this phone), cloud = backed up or put in on another phone (lib/album-view.js whereCounts)
    return { id: a.id, name: a.name, created: a.created, total: a.members.length + cloudOnly, count: m.length + c.length, cover: m[0] || c[0] || null,
      phone: m.length, cloud: whereCounts(a, () => false).cloud };
  });
}
export const createAlbum = mine.createAlbum, renameAlbum = mine.renameAlbum, deleteAlbum = mine.deleteAlbum, albumName = mine.albumName,
  albumsWith = mine.albumsWith, toggleInAlbum = mine.toggleInAlbum;
/** Turns the heart on / off. Returns the new state. */
export function toggleHeart(item) {
  const it = items.find((i) => i.id === item.id) || item;
  const on = mine.toggleHeart(it);
  item.favorite = it.favorite;
  return on;
}

export const isWeb = true;
export function count() { return items.length; }
let changes = 0;
/** 0.19.0 goes up when photos are picked or forgotten (lib/library.js). */
export const version = () => changes;

export async function getAccess() {
  await loadRemembered();
  return { state: items.length ? 'granted' : 'prompt', favoritesSupported: true, web: true };
}

/** Opens the phone's picker (call it straight from a tap). Resolves to the new access once files are picked (or the old on cancel). */
export function requestAccess() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/*,video/*';
    input.style.display = 'none';
    let done = false;
    const finish = async () => {
      if (done) return;
      done = true;
      const picked = [...(input.files || [])];
      input.remove();
      if (picked.length) await addFiles(picked);
      resolve(await getAccess());
    };
    input.addEventListener('change', finish);
    input.addEventListener('cancel', finish);
    document.body.appendChild(input);
    input.click();
  });
}

/** Adds picked files (skips the same file picked twice). Reads each JPEG's own "date taken" when it has one. */
export async function addFiles(list) {
  await loadRemembered();
  const bySig = new Map(items.map((i) => [sigOf(i), i]));
  const added = [];
  for (const f of list) {
    const type = /^video\//.test(f.type) ? 'video' : /^image\//.test(f.type) ? 'image' : null;
    if (!type) continue;
    const sig = `${f.name}|${f.size}|${f.lastModified}`;
    const had = bySig.get(sig);
    if (had) { if (!files.has(had.id)) { files.set(had.id, f); had.remembered = false; } continue; }   // picked again: full size is back
    bySig.set(sig, true);
    let date = f.lastModified || Date.now();
    if (type === 'image' && /jpe?g/i.test(f.type)) {
      const taken = await exifDate(f).catch(() => null);
      if (taken) date = taken;
    }
    const d = new Date(date);
    const id = 'w' + nextId++;
    files.set(id, f);
    items.push({ id, web: true, type, mime: f.type, name: f.name, size: f.size, lastModified: f.lastModified, date, dateModified: f.lastModified,
      bucketId: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, bucketName: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`,
      favorite: mine.heartSig(sig), durationMs: null, width: 0, height: 0 });
    added.push(items[items.length - 1]);
  }
  items.sort(newest);
  changes++;
  if (added.length) rememberNew(added);   // small copies saved in the background
  // 11/22 cloud: tell the backup runner new full-size photos are here (it backs them up when Auto Backup is on)
  try { globalThis.dispatchEvent(new Event('photohub:picked')); } catch (e) { /* no window (tests) */ }
}

function filtered({ type = 'all', bucketId = null, favoritesOnly = false, albumId = null } = {}) {
  const alb = albumId ? mine.albumList().find((a) => a.id === albumId) : null;
  const here = items.filter((i) => (type === 'all' || i.type === type) && (!bucketId || i.bucketId === bucketId) && (!favoritesOnly || i.favorite)
    && (!albumId || (alb && alb.members.includes(sigOf(i)))));
  if (!alb || bucketId || favoritesOnly) return here;
  // 11/22: an album's photos that are not picked this visit (or were put in on the phone) show from the cloud
  const picked = new Set(items.map(sigOf));
  const cloud = mine.cloudItems(albumId, (k) => picked.has(k)).filter((i) => type === 'all' || i.type === type);
  return here.concat(cloud).sort(newest);
}

export async function listMedia(opts = {}) {
  const all = filtered(opts);
  const offset = opts.offset || 0, limit = opts.limit || 60;
  const page = all.slice(offset, offset + limit);
  return { items: page, offset, total: all.length, hasMore: offset + page.length < all.length };
}

export async function getLibrarySummary() {
  const p = items.filter((i) => i.type === 'image'), v = items.filter((i) => i.type === 'video');
  const bytes = (l) => l.reduce((s, i) => s + (i.size || 0), 0);
  return { photos: { count: p.length, bytes: bytes(p) }, videos: { count: v.length, bytes: bytes(v) }, favorites: items.filter((i) => i.favorite).length, access: 'web' };
}

/** Albums = the months your picked photos were taken in, newest first. */
export async function listAlbums() {
  const by = new Map();
  for (const i of items) {
    let a = by.get(i.bucketId);
    if (!a) { a = { bucketId: i.bucketId, name: i.bucketName, count: 0, photos: 0, videos: 0, cover: i }; by.set(i.bucketId, a); }
    a.count++; if (i.type === 'video') a.videos++; else a.photos++;
  }
  return { albums: [...by.values()].sort((x, y) => (x.bucketId < y.bucketId ? 1 : -1)) };
}

export function fullUrl(item) {
  if (!fulls.has(item.id) && files.has(item.id)) fulls.set(item.id, URL.createObjectURL(files.get(item.id)));
  return fulls.get(item.id) || thumbs.get(item.id) || '';   // a remembered photo shows its small copy until it is picked again
}

const SIZE = 320;
/** A small copy for the grid, made on the phone (never uploaded). Videos get their first frame and their length. */
export async function thumbUrl(item) {
  if (thumbs.has(item.id)) return thumbs.get(item.id);
  const f = files.get(item.id);
  if (!f && smallBlobs.has(item.id)) { const u = URL.createObjectURL(smallBlobs.get(item.id)); thumbs.set(item.id, u); return u; }
  if (!f) return '';
  let url = '';
  try { url = item.type === 'video' ? await videoThumb(item, f) : await imageThumb(item, f); } catch (e) { url = ''; }
  thumbs.set(item.id, url);
  return url;
}

async function imageThumb(item, f) {
  const bmp = await createImageBitmap(f);
  item.width = bmp.width; item.height = bmp.height;
  const k = Math.min(1, SIZE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close && bmp.close();
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
  return blob ? URL.createObjectURL(blob) : '';
}

/** 0.18.0: the small picture for the cloud of a photo / video picked this visit (a JPEG Blob), or null. */
export async function smallCopyOf(item) {
  const f = files.get(item.id);
  if (!f) return null;
  const { shrinkPicture, drawSmall } = await import('../lib/cloud-images.js');
  if (item.type !== 'video') return shrinkPicture(f);
  let small = null;
  await videoThumb({}, f, async (v) => { small = await drawSmall(v, v.videoWidth, v.videoHeight); return ''; });
  return small;
}

/** draw (0.18.0): what to do with the frame instead of a grid picture - resolves to an address. */
function videoThumb(item, f, draw = null) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const src = URL.createObjectURL(f);
    let settled = false;
    const end = (url) => { if (settled) return; settled = true; URL.revokeObjectURL(src); v.removeAttribute('src'); resolve(url); };
    v.muted = true; v.playsInline = true; v.preload = 'metadata'; v.src = src;
    v.addEventListener('loadedmetadata', () => {
      item.durationMs = isFinite(v.duration) ? Math.round(v.duration * 1000) : null;
      item.width = v.videoWidth; item.height = v.videoHeight;
      try { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); } catch (e) { end(''); }
    });
    v.addEventListener('seeked', () => {
      try {
        if (draw) { draw(v).then(end, () => end('')); return; }
        const k = Math.min(1, SIZE / Math.max(v.videoWidth || 1, v.videoHeight || 1));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round((v.videoWidth || SIZE) * k)); c.height = Math.max(1, Math.round((v.videoHeight || SIZE) * k));
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        c.toBlob((b) => end(b ? URL.createObjectURL(b) : ''), 'image/jpeg', 0.8);
      } catch (e) { end(''); }
    });
    v.addEventListener('error', () => end(''));
    setTimeout(() => end(''), 8000);
  });
}

// ---------- for the Private Vault (vault.js) ----------
export function fileFor(id) { return files.get(id) || null; }

/** Takes a picked item out of the web list (it went into the vault). */
export function removeItem(id) {
  const gone = items.find((i) => i.id === id);
  if (gone) pstore('readwrite', (s) => s.delete(sigOf(gone))).catch(() => {});
  items = items.filter((i) => i.id !== id); changes++;
  files.delete(id);
  for (const m of [thumbs, fulls]) { const u = m.get(id); if (u) URL.revokeObjectURL(u); m.delete(id); }
}

/** A small JPEG Blob of any photo / video File (for the vault's grid), + a video's length. */
export async function makeThumbBlob(file) {
  const item = { type: /^video\//.test(file.type) ? 'video' : 'image' };
  let url = '';
  try { url = item.type === 'video' ? await videoThumb(item, file) : await imageThumb(item, file); } catch (e) { url = ''; }
  if (!url) return { blob: null, durationMs: item.durationMs || null };
  const blob = await (await fetch(url)).blob();
  URL.revokeObjectURL(url);
  return { blob, durationMs: item.durationMs || null };
}

/** The JPEG's own "date taken" (EXIF DateTimeOriginal), or null. Reads only the start of the file. */
export async function exifDate(file) {
  const buf = await file.slice(0, 256 * 1024).arrayBuffer();
  return exifDateFromBuffer(buf);
}

export function exifDateFromBuffer(buf) {
  const dv = new DataView(buf);
  if (dv.byteLength < 4 || dv.getUint16(0) !== 0xFFD8) return null;
  let p = 2;
  while (p + 4 <= dv.byteLength) {
    const marker = dv.getUint16(p), len = dv.getUint16(p + 2);
    if (marker === 0xFFE1 && p + 10 <= dv.byteLength && dv.getUint32(p + 4) === 0x45786966) return readTiff(dv, p + 10);
    if ((marker & 0xFF00) !== 0xFF00 || len < 2) return null;
    p += 2 + len;
  }
  return null;
}

function readTiff(dv, t) {
  if (t + 8 > dv.byteLength) return null;
  const le = dv.getUint16(t) === 0x4949;
  const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
  const ifd = (o) => { const out = {}; if (o + 2 > dv.byteLength) return out; const n = u16(o);
    for (let i = 0; i < n; i++) { const e = o + 2 + i * 12; if (e + 12 > dv.byteLength) break; out[u16(e)] = { type: u16(e + 2), count: u32(e + 4), at: e + 8 }; } return out; };
  const ascii = (ent) => { if (!ent) return null; const off = ent.count > 4 ? t + u32(ent.at) : ent.at; let s = '';
    for (let i = 0; i < ent.count - 1 && off + i < dv.byteLength; i++) s += String.fromCharCode(dv.getUint8(off + i)); return s; };
  const ifd0 = ifd(t + u32(t + 4));
  let s = null;
  if (ifd0[0x8769]) s = ascii(ifd(t + u32(ifd0[0x8769].at))[0x9003]);
  if (!s) s = ascii(ifd0[0x0132]);
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(s || '');
  if (!m || m[1] === '0000') return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
}
