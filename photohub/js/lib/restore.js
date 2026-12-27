// restore.js - C:\MarvelApps\photohub\www\js\lib\restore.js
// GET MY PHOTOS BACK (12/05, Scott "Yes, build them" - the blueprint's "Restore entire library or specific albums to a phone or computer").
// The screen (screens/restore.js) picks WHAT (everything in the cloud, or one album) and this file brings it back:
//   phone app  -> into the phone's gallery, Pictures/Photo Hub/<album> (or .../Restored), one photo at a time (native/restore.js)
//   web version -> into a folder you pick on the computer (Chrome / Edge), Photo Hub/<album> or Photo Hub/<year-month>; a browser that
//                  can't write a folder downloads up to 50 photos one by one
// Every photo is checked before it counts: its SHA-256 must equal its cloud name (the cloud names each photo by its SHA-256, checked
// when it was backed up). A photo already on the phone / already in that folder (same bytes) is skipped, so running it again picks up
// where it stopped. Nothing is ever deleted - not on the phone, not in the folder, not in the cloud.
// REQUESTS (Cloudflare's free plan is 100,000 a day for the whole account): the list is 1 request per 1,000 photos; the photos come
// straight from storage with a 6-hour read-only pass (GET /v1/restore) - no Cloudflare request per photo. Only when there is no pass
// (an older cloud, or the browser can't read storage directly) do photos come through the service, at most 2,000 in one go.

import * as account from './account.js';
import * as mine from './mine.js';
import { cloudBase, cloudCall } from '../backup/cloud-target.js';
import { sha256Hex } from '../backup/sha256.js';
import * as phone from '../native/restore.js';
import * as runner from '../backup/runner.js';
import * as going from './going.js';
import { nameFor } from './names.js';   // 0.39.0 a renamed photo comes back under its new name

export const WORKER_CAP = 2000;          // photos through the service in one go when there is no storage pass
export const ONE_BY_ONE_MAX = 50;        // a browser without folder saving downloads at most this many, one by one
export const BROWSER_MAX = 1024 * 1024 * 1024;   // a browser holds each photo in memory to check it: over 1 GB comes back with the phone app
const HEX64 = /^[0-9a-f]{64}$/;

/** Every photo in the cloud: [{ sha256, size, date, name, type }] - 1 request per 1,000. */
export async function cloudPhotos(onCount = () => {}) {
  const out = [];
  let cursor = '';
  for (let i = 0; i < 500; i++) {
    const j = await cloudCall(account, '/v1/photos' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
    for (const it of j.items || []) {
      if (HEX64.test(it.sha256 || '')) out.push({ sha256: it.sha256, size: Number(it.size) || 0, date: Number(it.date) || 0, name: nameFor(it.sha256) || it.name || '', type: it.type || '' });
    }
    onCount(out.length);
    if (!j.next) break;
    cursor = j.next;
  }
  return out;
}

/** Albums that have photos in the cloud: [{ id, name, shas }]. */
export function cloudAlbums() {
  return mine.albumList().map((a) => ({
    id: a.id, name: mine.albumName(a.id) || a.name || 'Album',
    shas: [...new Set(mine.cloudItems(a.id, () => false).map((x) => x.sha256).filter((s) => HEX64.test(s || '')))],
  })).filter((a) => a.shas.length);
}

/** A read-only pass to download straight from storage, or null (older cloud / storage refused). */
export async function getPass() {
  try {
    const j = await cloudCall(account, '/v1/restore');
    // ttl (seconds) counts from now on THIS device, so a phone or computer whose clock is off still renews the pass in time
    const until = Number(j && j.ttl) > 0 ? Date.now() + Number(j.ttl) * 1000 : Number(j && j.until) || 0;
    return j && j.base && j.auth ? { base: String(j.base), auth: String(j.auth), until } : null;
  } catch (e) { return null; }
}

// ---------- names (the same rules as android RestoreCore.java) ----------
const EXT = { 'image/png': 'png', 'image/heic': 'heic', 'image/heif': 'heif', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4',
  'video/quicktime': 'mov', 'video/3gpp': '3gp', 'video/webm': 'webm', 'video/x-matroska': 'mkv' };
const extOf = (n) => { const m = /\.([A-Za-z0-9]{1,5})$/.exec(n || ''); return m ? m[1].toLowerCase() : ''; };
function clean(s, max) {
  let out = String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[/\\:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
  if (out.length > max) { const e = extOf(out); out = e ? out.slice(0, max - e.length - 1).trim() + '.' + e : out.slice(0, max).trim(); }
  return out;
}
/** A file name safe on a phone or a computer: the photo's own name, cleaned, with an extension; none -> "Photo <first 8 of SHA>". */
export function safeName(name, sha, type) {
  let n = clean(name, 120).replace(/^\.+/, '').trim();
  if (!n) n = 'Photo ' + String(sha || '').slice(0, 8);
  if (!extOf(n)) n += '.' + (EXT[type] || (String(type).startsWith('video/') ? 'mp4' : 'jpg'));
  return n;
}
/** An album name as a folder; empty -> "Restored". */
export function safeFolder(f) {
  const s = clean(f, 60).replace(/^\.+/, '').replace(/\.+$/, '').trim();
  return s || 'Restored';
}
/** "2025-11" for the computer's everything-folders ("No date" when the cloud does not know). */
export function monthFolder(date) {
  if (!date) return 'No date';
  const d = new Date(Number(date));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function nextName(n) {
  const e = extOf(n), stem = e ? n.slice(0, -(e.length + 1)) : n;
  const m = / \((\d+)\)$/.exec(stem);
  const base = m ? stem.slice(0, -m[0].length) : stem;
  return `${base} (${m ? Number(m[1]) + 1 : 2})${e ? '.' + e : ''}`;
}
const codeErr = (code, msg) => { const e = new Error(msg); e.code = code; return e; };

/** Reasons in plain words, for the list of photos that did not come back. */
export function whyOf(e) {
  const c = e && e.code;
  if (c === 'NOT_IN_CLOUD') return 'It is no longer in your cloud';
  if (c === 'DAMAGED') return 'It arrived damaged - try again';
  if (c === 'CLOUD') return 'The cloud did not answer - try again';
  if (c === 'TOO_BIG') return 'Over 1 GB - too big for a browser; get it back with the Photo Hub app on your phone';
  if (c === 'NAMES') return 'That folder already has too many files with this name';
  return (e && e.message) || String(e);
}

/**
 * Starts bringing photos back. Returns a job: { promise, stop() }; promise -> { total, saved, already, failed: [{ name, why }], stopped }.
 * o.items      [{ sha256, size, date, name, type, folder }]
 * o.to         'phone' | 'computer'
 * o.onPhone    sha256 -> true when that photo is already on this phone (phone)
 * o.dir        a folder (File System Access) to save into, or null: download one by one (computer, at most ONE_BY_ONE_MAX)
 * o.onProgress ({ done, total, saved, already, failed }) after every photo
 * stopped: '' finished | 'stopped' (Stop) | 'phone_full' | 'signed_out' | 'old_android' | 'cap' (2,000 through the service) | 'no_plugin'
 */
export function start(o) {
  const job = { stopping: false, stop() { this.stopping = true; } };
  going.start('restore', 'Your photos are still coming back from the cloud. If you leave, that stops. The ones already saved stay, and you can carry on later.');
  job.promise = run(o, job).finally(() => going.end('restore'));
  return job;
}

async function run(o, job) {
  const items = o.items.slice();
  const res = { total: items.length, saved: 0, already: 0, failed: [], stopped: '' };
  const onProgress = o.onProgress || (() => {});
  let pass = null, usePass = true, passTries = 0, viaService = 0, next = 0, done = 0;
  let directOk = false;            // storage answered once: a later network hiccup is that photo's, not "this browser can't read storage"
  const reserved = new Set();      // computer: names given out this run (two photos called IMG_0001.jpg never land on one file)
  const folders = new Map();       // computer: folder handles

  let asking = null;   // both downloads in flight wait for the same new pass (never two requests for one)
  async function freshPass() {
    if (pass && pass.until > Date.now() + 60000) return pass;
    if (asking) return asking;
    if (passTries >= 3) { usePass = false; return null; }
    passTries++;
    asking = getPass().then((x) => { pass = x; if (!x) usePass = false; return x; }).finally(() => { asking = null; });
    return asking;
  }
  function countService() {
    viaService++;
    if (viaService > WORKER_CAP) throw codeErr('CAP', 'cap');
  }
  async function bytesFor(it) {
    const used = usePass ? await freshPass() : null;
    if (used) {
      try {
        const r = await globalThis.fetch(used.base + it.sha256 + '?Authorization=' + encodeURIComponent(used.auth));
        if (r.ok) { const b = new Uint8Array(await r.arrayBuffer()); directOk = true; return b; }
        if (r.status === 404) throw codeErr('NOT_IN_CLOUD', 'gone');
        if (pass && pass.auth === used.auth) pass = null;   // ran out / refused: a new pass next time (at most 3), else through the service
      } catch (e) {
        if (e.code) throw e;
        if (!directOk) usePass = false;   // the browser can't read storage directly (no CORS on the bucket): through the service from now on
      }
    }
    countService();
    const tok = await account.token().catch(() => '');
    if (!tok) throw codeErr('SIGNED_OUT', 'signed out');
    const r = await globalThis.fetch(`${cloudBase()}/v1/photos/${it.sha256}`, { headers: { Authorization: 'Bearer ' + tok } });
    if (r.status === 404) throw codeErr('NOT_IN_CLOUD', 'gone');
    if (r.status === 401) throw codeErr('SIGNED_OUT', 'signed out');
    if (!r.ok) throw codeErr('CLOUD', `The cloud answered ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  }

  async function folderOf(name) {
    if (!folders.has(name)) folders.set(name, o.dir.getDirectoryHandle(name, { create: true }));
    return folders.get(name);
  }
  async function exists(dir, name) { try { return await dir.getFileHandle(name); } catch (e) { return null; } }

  async function toComputer(it) {
    const name0 = safeName(it.name, it.sha256, it.type);
    if (Number(it.size) > BROWSER_MAX) throw codeErr('TOO_BIG', 'too big');
    if (!o.dir) {   // one by one through the browser's own downloads
      const bytes = await bytesFor(it);
      if (await sha256Hex(bytes) !== it.sha256) throw codeErr('DAMAGED', 'damaged');
      const url = URL.createObjectURL(new Blob([bytes], { type: it.type || 'application/octet-stream' }));
      const a = document.createElement('a'); a.href = url; a.download = name0; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      await new Promise((r) => setTimeout(r, 350));
      return 'saved';
    }
    const dir = await folderOf(it.folder || 'Restored');
    let name = name0, free = false;
    for (let i = 0; i < 999 && !free; i++) {
      const key = (it.folder || '') + '/' + name.toLowerCase();
      const h = await exists(dir, name);
      if (h) {   // the folder has this name: the same photo -> already there; a different one -> never written over
        const f = await h.getFile();
        if ((!it.size || f.size === it.size) && f.size <= BROWSER_MAX && await sha256Hex(new Uint8Array(await f.arrayBuffer())) === it.sha256) return 'already';
        name = nextName(name);
      } else if (reserved.has(key)) name = nextName(name);   // the other download in flight is about to write this name
      else { reserved.add(key); free = true; }   // taken right after the check, with no wait between, so the other download never picks it
    }
    if (!free) throw codeErr('NAMES', 'names');
    const bytes = await bytesFor(it);
    if (await sha256Hex(bytes) !== it.sha256) throw codeErr('DAMAGED', 'damaged');
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    try { await w.write(bytes); await w.close(); } catch (e) { try { await w.abort(); } catch (x) { /* nothing written */ } throw e; }
    return 'saved';
  }

  async function toPhone(it) {
    if (o.onPhone && o.onPhone(it.sha256)) return 'already';
    for (let attempt = 0; attempt < 4; attempt++) {
      const p = usePass ? await freshPass() : null;
      if (!p) countService();
      try {
        const r = await phone.save({ sha256: it.sha256, name: it.name, mime: it.type, size: it.size, date: it.date, folder: it.folder, pass: p });
        if (r && r.saved) {
          runner.noteRestored({ id: r.id, dateModified: Number(r.modified) * 1000, size: Number(r.size) || it.size, mime: r.mime || it.type, name: r.name, date: it.date || 0 }, it.sha256);
          return 'saved';
        }
        return 'already';
      } catch (e) {
        if (e && e.code === 'PASS_REFUSED' && p) { if (pass && pass.auth === p.auth) pass = null; continue; }   // a new pass (at most 3), then through the service
        throw e;
      }
    }
    throw codeErr('CLOUD', 'The download pass kept being refused');
  }

  const STOPS = { PHONE_FULL: 'phone_full', SIGNED_OUT: 'signed_out', OLD_ANDROID: 'old_android', CAP: 'cap', NO_PLUGIN: 'no_plugin' };
  async function worker() {
    while (!job.stopping && !res.stopped && next < items.length) {
      const it = items[next++];
      try {
        const r = o.to === 'phone' ? await toPhone(it) : await toComputer(it);
        if (r === 'saved') res.saved++; else res.already++;
      } catch (e) {
        const stop = STOPS[e && e.code];
        if (stop) { res.stopped = res.stopped || stop; break; }   // not this photo's fault: it is not counted as failed
        res.failed.push({ name: it.name || safeName('', it.sha256, it.type), why: whyOf(e) });
      }
      done++;
      onProgress({ done, total: items.length, saved: res.saved, already: res.already, failed: res.failed.length });
    }
  }
  await Promise.all([worker(), worker()]);
  if (job.stopping && !res.stopped && done < items.length) res.stopped = 'stopped';
  return res;
}
