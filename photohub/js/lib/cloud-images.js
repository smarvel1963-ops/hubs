// cloud-images.js - C:\MarvelApps\photohub\www\js\lib\cloud-images.js
// SHOWS PHOTOS THAT ARE ONLY IN THE CLOUD (11/22 album sync: an album made on the phone shows on the web version / a new phone; 11/28
// Folders). The photo comes from the backup service with the person's sign-in.
// 0.18.0 FAST GRIDS (Scott 12/12: "speed of thumbnails from server"). Before: the grid downloaded every FULL photo (about 1.2 MB each),
// shrank it here, three at a time, and forgot it when the app closed. Now:
//   1. The SMALL COPY (about 65 KB) is asked for - first the one kept on this phone (lib/thumb-store.js), then the cloud's
//      (GET /v1/thumbs/<sha256>). Videos have one too.
//   2. No small copy in the cloud yet: the full photo is fetched like before, shown, and the small copy made from it is saved to the cloud
//      and on the phone, so the next look is quick everywhere. (A video without one keeps its play badge - the whole video is never
//      downloaded for a picture.)
//   3. What is on the screen loads first (rank - lib/lazy-thumbs.js), SMALL_AT_ONCE at a time; a photo scrolled away before its turn is
//      dropped, and a full download for one scrolled away is stopped.
//   The viewer's full photo never waits behind the grid.
// Small copies are plain pictures: no place, date or camera details inside. A photo in the Private Vault never gets one here (the vault has
// its own scrambled place in the cloud - lib/vault-cloud.js). forget() is called when a photo is deleted: no small copy is sent after that.

import * as account from './account.js';
import { cloudBase } from '../backup/cloud-target.js';
import * as store from './thumb-store.js';

// the small copy: the short side 640, a long panorama at most 1920 wide, about 65 KB (measured 12/12 on 396 photos; 320 = 25 KB, but the
// phone's own photo reader needs about 480 x 360 and faces of 100 pixels, and it will read cloud-only photos from these)
export const SHORT_SIDE = 640, LONG_SIDE = 1920, QUALITY = 0.75;
export const SMALL_AT_ONCE = 8, FULL_AT_ONCE = 3, SEND_AT_ONCE = 2;
const KEEP_URLS = 1500;         // pictures held ready in memory; older ones come from the phone's store again
const SMALL_MAX = 2 * 1000 * 1000;
const BUSY_MS = 60 * 1000;      // the cloud said "too many requests": leave it alone for a minute
const STALL_MS = 30 * 1000, SEND_MS = 60 * 1000;   // no bytes for this long = stalled: its place in the line goes to the next (a slow one that keeps coming is left alone)
const DELETE_WAIT_MS = 8 * 1000;   // a delete waits this long for a small copy on its way, then stops it

const urls = new Map();         // sha256 -> blob: address of the small picture (oldest first)
const nothing = new Set();      // no picture to show this visit (a video with no small copy yet, a kind of photo this browser can't read)
const viewing = new Map();      // sha256 -> the full photo the viewer is fetching right now (a promise of its Blob, or null)
const gone = new Set();         // deleted: never send or show a small copy again
const jobs = new Map();         // sha256 -> the job everyone who asked is waiting on
const lanes = { small: { busy: 0, max: SMALL_AT_ONCE, wait: [] }, full: { busy: 0, max: FULL_AT_ONCE, wait: [] } };
let quietUntil = 0;
let epoch = 0;                  // goes up on sign-out / another account: answers from before are thrown away

/** What the loader did this visit (tests and the numbers in the docs): small copies and full photos fetched, kept ones used, sent, dropped. */
export const tally = { kept: 0, small: 0, full: 0, sent: 0, dropped: 0, bytes: 0 };

// ---------- whose pictures ----------
let watching = null;
/** Called once by app.js, and by anything here that needs to know who is signed in. Signing out (or coming back signed out) wipes the kept
 *  small copies; another account starts with none. The web version without internet can't tell yet: nothing is wiped or shown then. */
export function ready() {
  if (!watching) watching = (async () => {
    account.onChange((u) => { epoch++; forgetAll(); watching = store.owner(u ? u.uid : '', { wipe: !u }).catch(() => null); });
    await account.init().catch(() => null);
    const u = account.current();
    await store.owner(u ? u.uid : '', { wipe: !u && !account.mayBeSignedIn() }).catch(() => null);
  })();
  return watching;
}
function forgetAll() {
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear(); nothing.clear(); viewing.clear(); gone.clear();
  for (const l of Object.values(lanes)) for (const j of l.wait.splice(0)) finish(j, null);
}

async function call(path, init = {}, again = false) {
  const tok = await account.token(again).catch(() => '');
  if (!tok) throw new Error('Sign in to see photos kept in the cloud');
  const r = await globalThis.fetch(cloudBase() + path, { ...init, headers: { ...(init.headers || {}), Authorization: 'Bearer ' + tok } });
  if (r.status === 401 && !again) return call(path, init, true);
  if (r.status === 429) quietUntil = Date.now() + BUSY_MS;
  return r;
}

/** Fetches a picture and gives up only when nothing arrives for STALL_MS. -> { status, b: its Blob when it was found }. c = its stop button. */
async function picture(path, c, init = {}, max = 0) {   // max: more than this many bytes is not fetched (code 'big')
  let t = 0;
  const alive = () => { clearTimeout(t); t = setTimeout(() => c.abort(), STALL_MS); };
  try {
    alive();
    const r = await call(path, { ...init, signal: c.signal });
    if (!r.ok) return { status: r.status, b: null };
    const stop = (n) => { if (max && n > max) { c.abort(); throw Object.assign(new Error('too big'), { code: 'big' }); } };
    stop(Number(r.headers.get('Content-Length')) || 0);
    if (!r.body || !r.body.getReader) return { status: r.status, b: await r.blob() };
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; alive(); stop(n += value.length); parts.push(value); }
    return { status: r.status, b: new Blob(parts, { type: r.headers.get('Content-Type') || '' }) };
  } finally { clearTimeout(t); }
}

// ---------- making a small copy ----------
/** Any picture this browser can read -> a small JPEG (Blob). Throws when it can't read it. Nothing but the picture is kept in it. */
export async function shrinkPicture(blob) {
  const bmp = await createImageBitmap(blob);
  try { return await drawSmall(bmp, bmp.width, bmp.height); } finally { if (bmp.close) bmp.close(); }
}
/** The same from anything a canvas can draw (a video's frame). */
export async function drawSmall(src, w, h) {
  if (!w || !h) throw new Error('empty picture');
  const k = Math.min(1, SHORT_SIDE / Math.min(w, h), LONG_SIDE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // a see-through PNG gets white, not black
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  const small = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', QUALITY));
  if (!small || !small.size) throw new Error('could not make a small copy');
  return small;
}

// ---------- sending a small copy to the cloud ----------
let sending = 0;
const sendWait = [];
const onItsWay = new Map();   // sha256 -> the sends going out now, each { p, stop } (a delete waits for them, so none can land after it)
async function sha1Hex(buf) { return [...new Uint8Array(await crypto.subtle.digest('SHA-1', buf))].map((b) => b.toString(16).padStart(2, '0')).join(''); }
/** Saves a photo's small copy next to it in the cloud. -> true when it is there. Never throws. */
export function sendSmall(sha, blob) {
  const me = { stop: new AbortController() };
  if (!onItsWay.has(sha)) onItsWay.set(sha, new Set());
  onItsWay.get(sha).add(me);
  me.p = send(sha, blob, me.stop).finally(() => { const s = onItsWay.get(sha); if (s) { s.delete(me); if (!s.size) onItsWay.delete(sha); } });
  return me.p;
}
async function send(sha, blob, stop) {
  if (gone.has(sha) || !blob || !blob.size || blob.size > SMALL_MAX || Date.now() < quietUntil) return false;
  const was = epoch;           // whose picture it is, before waiting for a place: never sent with the next person's sign-in
  if (sending >= SEND_AT_ONCE) await new Promise((ok) => sendWait.push(ok)); else sending++;
  const t = setTimeout(() => stop.abort(), SEND_MS);
  try {
    const body = await blob.arrayBuffer();
    const sha1 = await sha1Hex(body);
    if (gone.has(sha) || was !== epoch) return false;   // deleted or signed out while it waited
    const r = await call('/v1/thumbs/' + sha, { method: 'PUT', body, signal: stop.signal, headers: { 'Content-Type': 'image/jpeg', 'X-PH-SHA1': sha1 } });
    if (!r.ok) return false;
    tally.sent++;
    nothing.delete(sha);
    return true;
  } catch (e) { return false; } finally { clearTimeout(t); const next = sendWait.shift(); if (next) next(); else sending--; }
}

/** A photo was backed up (again): it may have a small copy. */
export function back(sha) { gone.delete(sha); nothing.delete(sha); tellLost([sha], true); }
/** These photos were deleted: their small copies go from this phone and none is sent any more. Call it before the cloud delete. */
export async function forget(shas) {
  const l = [].concat(shas || []).filter(Boolean);
  for (const s of l) { gone.add(s); const u = urls.get(s); if (u) { URL.revokeObjectURL(u); urls.delete(s); } }
  if (l.length) tellLost(l);
  const going = l.flatMap((s) => [...(onItsWay.get(s) || [])]);
  if (going.length) {
    await Promise.race([Promise.all(going.map((x) => x.p)), new Promise((ok) => setTimeout(ok, DELETE_WAIT_MS))]).catch(() => null);
    for (const x of going) x.stop.abort();   // a stalled one never lands
  }
  await ready();
  await store.drop(l);
}

// ---------- the line: what is on the screen goes first ----------
const rankOf = (job) => { let best = Infinity; for (const f of job.ranks) { let r; try { r = f(); } catch (e) { r = Infinity; } if (r < best) best = r; } return best; };
const MIDDLE = () => 400;   // a cover or a tile that did not say where it is: after what is on the screen, before what is far below

function pump(name) {
  const lane = lanes[name];
  while (lane.busy < lane.max && lane.wait.length) {
    let at = -1, best = Infinity;
    const away = [];
    lane.wait.forEach((j, i) => { const r = rankOf(j); if (r === Infinity) away.push(j); else if (r < best) { best = r; at = i; } });
    const next = at >= 0 ? lane.wait[at] : null;
    if (away.length) { lane.wait = lane.wait.filter((j) => !away.includes(j)); for (const j of away) { tally.dropped++; finish(j, null); } }
    if (!next) return;
    lane.wait.splice(lane.wait.indexOf(next), 1);
    lane.busy++;
    (name === 'small' ? runSmall(next) : runFull(next)).catch(() => finish(next, '')).finally(() => { lane.busy--; pump(name); });
  }
}
let pumpT = null;
function soon() { if (!pumpT) pumpT = setTimeout(() => { pumpT = null; pump('small'); }, 10); }   // a whole screen asks at once: the first pick knows them all
function finish(job, url) {
  if (jobs.get(job.sha) === job) jobs.delete(job.sha);
  for (const ok of job.waiters.splice(0)) ok(url);
}
function show(job, blob) {
  if (job.epoch !== epoch || gone.has(job.sha)) return finish(job, '');
  const old = urls.get(job.sha);
  const url = old || URL.createObjectURL(blob);
  urls.set(job.sha, url);
  if (urls.size > KEEP_URLS) { const [s, u] = urls.entries().next().value; urls.delete(s); setTimeout(() => URL.revokeObjectURL(u), 5000); }
  finish(job, url);
}

async function runSmall(job) {
  if (Date.now() < quietUntil) return finish(job, '');
  const { status, b } = await picture('/v1/thumbs/' + job.sha, new AbortController(), { cache: 'no-store' });   // kept by thumb-store.js, which sign-out wipes - not by the browser
  if (b) {
    if (b.size && b.size <= SMALL_MAX) {
      tally.small++; tally.bytes += b.size;
      const pic = /^image\//.test(b.type) ? b : new Blob([b], { type: 'image/jpeg' });
      if (job.epoch === epoch && !gone.has(job.sha)) store.put(job.sha, pic);
      return show(job, pic);
    }
  } else if (status !== 404) return finish(job, '');   // busy or offline: asked again next time
  if (job.video) { nothing.add(job.sha); return finish(job, ''); }
  if (job.smallOnly) {           // the viewer is getting the full photo itself (cloudFullUrl): the small copy is made from that, not a 2nd download
    finish(job, '');
    const full = viewing.get(job.sha);
    if (full) full.then((b) => b && smallFrom(job, b)).catch(() => null);   // not waited for here: the line goes on
    return;
  }
  lanes.full.wait.push(job);
  pump('full');
}

async function runFull(job) {
  const stop = new AbortController();
  let away = false;
  const look = setInterval(() => { if (rankOf(job) === Infinity) { away = true; stop.abort(); } }, 300);   // scrolled far away: stop the big download
  let blob;
  try {
    const r = await picture('/v1/photos/' + job.sha, stop);
    if (r.status === 404) lost(job.sha);
    if (!r.b) return finish(job, '');
    blob = r.b;
  } catch (e) {
    if (away) { tally.dropped++; return finish(job, null); }
    throw e;
  } finally { clearInterval(look); }
  tally.full++; tally.bytes += blob.size;
  return smallFrom(job, blob);
}
/** The full photo is here: its small copy is shown, kept on the phone and saved to the cloud. */
async function smallFrom(job, blob) {
  let small;
  try { small = await shrinkPicture(blob); } catch (e) { nothing.add(job.sha); return finish(job, ''); }   // a kind this browser can't read
  if (job.epoch !== epoch || gone.has(job.sha)) return finish(job, '');
  store.put(job.sha, small);
  show(job, small);
  sendSmall(job.sha, small);   // the next look - here, on the web, on a new phone - is quick
}

/** The cloud does not have this photo any more (deleted on another phone): nothing to ask for again, and the kept small copy goes. */
const lostTo = new Set();
/** 0.19.0 fn([sha256], back) when a photo is gone from the cloud: deleted here, or the cloud answered that it is not there (lib/library.js).
 *  back = true: it is there after all (the delete did not go through). */
export function forgottenByCloud(fn) { lostTo.add(fn); }
function tellLost(shas, isBack = false) { for (const fn of lostTo) { try { fn(shas, isBack); } catch (e) { /* never in the way */ } } }
function lost(sha) { tellLost([sha]); nothing.add(sha); const u = urls.get(sha); urls.delete(sha); if (u) setTimeout(() => URL.revokeObjectURL(u), 5000); store.drop([sha]); }

/** The address when the picture is ready in memory right now, else ''. */
export function readyThumb(item) { return (item && item.cloud && urls.get(item.sha256)) || ''; }

/** A small picture for a photo or video kept in the cloud.
 *  -> its address, '' when there is none to show, or null when it was dropped (scrolled away before its turn - ask again when it is back).
 *  rank() = how far from the screen it is right now (0 = on it, Infinity = not wanted any more). smallOnly = never fetch the full photo for it
 *  (the viewer is doing that already). */
export async function cloudThumbUrl(item, { rank = MIDDLE, smallOnly = false } = {}) {
  const sha = item && item.cloud ? item.sha256 : '';
  if (!sha || gone.has(sha)) return '';
  const u = urls.get(sha);
  if (u) { urls.delete(sha); urls.set(sha, u); return u; }   // used again: last in line to go
  await ready();
  const kept = await store.get(sha);
  if (urls.has(sha)) return urls.get(sha);
  if (kept && !gone.has(sha)) { tally.kept++; const j = { sha, epoch, waiters: [], ranks: [] }; return new Promise((ok) => { j.waiters.push(ok); show(j, kept); }); }
  if (nothing.has(sha) || gone.has(sha)) return '';
  return new Promise((ok) => {
    const job = jobs.get(sha);
    if (job) { job.waiters.push(ok); job.ranks.push(rank); if (!smallOnly) job.smallOnly = false; return; }
    const j = { sha, video: item.type === 'video', smallOnly, epoch, waiters: [ok], ranks: [rank] };
    jobs.set(sha, j);
    lanes.small.wait.push(j);
    soon();
  });
}

/** The full photo / video from the cloud, for the viewer (its own way in - never waits behind the grid). The caller revokes the URL.
 *  signal = stops the download when the person swipes on. */
export async function cloudFullUrl(item, { signal } = {}) {
  const sha = item.sha256, p = fullBlob(sha, signal);
  if (item.type !== 'video') {
    const kept = p.catch(() => null);
    viewing.set(sha, kept);
    kept.then(() => setTimeout(() => { if (viewing.get(sha) === kept) viewing.delete(sha); }, 10000));
  }
  return URL.createObjectURL(await p);
}
/** 0.34.0 The full photo / video as a Blob, for the vault: a photo kept only in the cloud can be locked too. Gives up when nothing arrives any more. */
export async function cloudFile(sha, max = 0) {
  const r = await picture('/v1/photos/' + sha, new AbortController(), {}, max);
  if (r.status === 404) { lost(sha); throw Object.assign(new Error('This photo is no longer in the cloud'), { code: 'gone' }); }
  if (!r.b) throw new Error(`The cloud answered ${r.status}`);
  return r.b;
}
/** 0.39.1 (Scott 12/27 "large vid transfers" -> the vault) A big cloud file AS IT ARRIVES, never whole in memory: -> { size, type, pieces } -
 *  pieces is an async iterable of Uint8Array; nothing arriving for STALL_MS stops it (code 'net'), and leaving the loop early stops the download.
 *  Not there any more = code 'gone'. */
export async function cloudStream(sha) {
  const c = new AbortController();
  let t = 0, done = false;
  const alive = () => { clearTimeout(t); t = setTimeout(() => c.abort(), STALL_MS); };
  const net = (m) => Object.assign(new Error(m), { code: 'net' });
  alive();
  let r;
  try { r = await call('/v1/photos/' + sha, { signal: c.signal }); } catch (e) { clearTimeout(t); throw e && e.name === 'AbortError' ? net('The cloud stopped answering') : e; }
  if (r.status === 404) { clearTimeout(t); lost(sha); throw Object.assign(new Error('This photo is no longer in the cloud'), { code: 'gone' }); }
  clearTimeout(t);   // review: the answer is here; the count starts again with each read
  if (!r.ok || !r.body || !r.body.getReader) throw net(`The cloud answered ${r.status}`);
  const rd = r.body.getReader();
  async function* pieces() {
    try {
      for (;;) {
        let x;
        alive();   // review: the 30 s count runs only while we wait for the cloud - not while the vault scrambles / stores what came
        try { x = await rd.read(); } catch (e) { throw net('The download stopped - check your internet'); } finally { clearTimeout(t); }
        if (x.done) { done = true; return; }
        yield x.value;
      }
    } finally { clearTimeout(t); if (!done) { try { c.abort(); } catch (e) { /* already stopped */ } } }
  }
  // cancel() = stop the download even when its pieces were never read (a generator that never started does not run its finally)
  return { size: Number(r.headers.get('Content-Length')) || 0, type: r.headers.get('Content-Type') || '', pieces: pieces(),
    cancel: () => { clearTimeout(t); if (!done) { try { c.abort(); } catch (e) { /* already stopped */ } } } };
}
async function fullBlob(sha, signal) {
  const r = await call('/v1/photos/' + sha, { signal });
  if (r.status === 404) lost(sha);
  if (!r.ok) throw new Error(r.status === 404 ? 'This photo is no longer in the cloud' : `The cloud answered ${r.status}`);
  return r.blob();
}
