// runner.js - C:\MarvelApps\photohub\www\js\backup\runner.js
// KEEPS CLOUD BACKUP GOING WHILE PHOTO HUB IS OPEN (11/22, Scott: "Yes, build it"). Glue between the screens, the sign-in
// (lib/account.js), the backup engine (backup-engine.js - verify before done, resume after a crash, upload once, never deletes) and the
// real cloud (cloud-target.js).
//   Phone app: Auto Backup ON + signed in -> reads the whole phone library, newest first, and backs up what is not in the cloud yet,
//              Wi-Fi only unless the person turns that off. Runs when the app opens, comes back to the front, every 5 minutes while
//              open, and when the switch or the sign-in changes. (Backup while the app is closed: android BackupWorker, 0.4.0 - see below.)
//   Web version (PC / iPhone / Android browser): backs up the photos picked this visit - automatically when Auto Backup is on, or with
//              the "Back up now" button. A browser can't tell Wi-Fi from mobile data, so Wi-Fi only does not apply there.
// Files over 95 MB (long videos): 12/26 (Scott: "photo hub still refuses to move large vids no good should move anything") the phone app's
// background backup sends them IN PARTS (android BackupCore, the cloud's /v1/large/*, up to 16 GB) - this pass leaves them to it and starts it.
// A browser, or a file over 16 GB, still leaves them out (counted, never silently skipped).
// 11/22 ALBUM SYNC (lib/album-sync.js): this file also tells the album sync which cloud photo each phone photo is (from the journal)
// and runs it after every pass, so a photo put in an album joins the cloud album once it is backed up.
// 12/06 PAUSE BACKUP (blueprint gap list): pause(ms) / resume() - for 1 hour, 1 day or until Resume. While paused no photo or video
// uploads, here or in the background (pausedUntil goes to BackgroundBackupPlugin.configure); it starts again by itself when the time is
// up. Album lists and places (no photos in them) still save.

import { BackupEngine, SKIP } from './backup-engine.js';
import { CloudTarget, cloudBase } from './cloud-target.js';
import { IndexedDBStateStore } from './idb-store.js';
import { MemoryStateStore } from './state-store.js';
import * as account from '../lib/account.js';
import { isNative, listMedia, itemsByIds, fullImageUrl, getAccess } from '../native/media-library.js';
import * as web from '../native/web-library.js';
import { getNetwork, onNetworkChange } from '../native/network.js';
import { loadSettings } from '../lib/settings.js';
import * as albumSync from '../lib/album-sync.js';
import * as placeSync from '../lib/place-sync.js';   // 11/25 Trips from the cloud
import * as places from '../lib/places.js';
import * as cloudList from '../lib/cloud-list.js';   // 0.19.0 the one kept list of your cloud photos
import * as names from '../lib/names.js';   // 0.39.0 renames: kept in the cloud too
import { sigOf, onAlbumsEdited, unsentMembers, albumHead } from '../lib/mine.js';
import { moves, setLookup as setMovesLookup } from '../lib/moves.js';   // 0.29.0 moves that wait for their photo to be backed up
import * as smallBackup from './small-backup.js';   // 0.18.0 a small copy next to every new backup
import { back as thumbBack } from '../lib/cloud-images.js';

export const SINGLE_MAX = 95 * 1024 * 1024;   // what this pass sends itself (one request, and the phone app holds the whole file in memory)
export const LARGE_MAX = 16 * 1024 ** 3;      // 12/26 the cloud's limit for a file the background sends in parts
/** 12/26 The biggest file that can be backed up from here: the phone app's background sends big ones in parts; a browser can't. */
export const maxBytes = () => (hasBackground() ? LARGE_MAX : SINGLE_MAX);
const bigOne = (it) => Number(it.size) > SINGLE_MAX;
const EVERY_MS = 5 * 60 * 1000;

const byId = new Map();
const keyToId = new Map();   // album key (web version: name|size|date) -> photo id, from the scan
let shaToIds = null;         // sha256 -> [photo id], from the journal on first use, kept current as photos back up
let engine = null, target = null;
let network = { connected: true, type: 'unknown' };
let running = null, again = false, nowOnce = false, started = false;
const listeners = new Set();
const st = { phase: 'idle', reason: '', summary: null, tooBig: 0, bigLeft: 0, me: null, lastDone: 0, current: 0 };
let tooBigIds = [];   // 12/05 Backup Center: the photos left out for being over maxBytes() at the last scan
let bigIds = [];      // 12/26 the big ones (over SINGLE_MAX) the background sends in parts

/** The latest backup state for the screens: { phase, reason, summary, tooBig, me, lastDone }. */
export function status() { return { ...st, summary: st.summary ? { ...st.summary } : null }; }
export function onStatus(cb) { listeners.add(cb); return () => listeners.delete(cb); }
/** 0.17.0 review: true while a backup pass is running (Home's refresh then only repaints - it never chains a pass onto it). */
export const busy = () => !!running;

let notifyT = null;
function notify(soon = false) {
  if (soon) { if (!notifyT) notifyT = setTimeout(() => { notifyT = null; notify(); }, 250); return; }
  for (const cb of listeners) { try { cb(status()); } catch (e) { /* a screen must never break a backup */ } }
}
function phase(p, reason = '') { st.phase = p; st.reason = reason; if (engine) st.summary = engine.summary(); notify(); }

function settings() {
  const s = loadSettings();
  return isNative() ? s : { ...s, wifiOnly: false };   // a browser can't tell Wi-Fi from mobile data
}

// ---------- 12/06 PAUSE BACKUP (the Cloud page): no uploads until a set time, or until Resume. Wins over everything, even Back up now ----------
const PAUSE_KEY = 'photohub.backupPausedUntil';
export const PAUSE_FOREVER = 4102444800000;   // 2100-01-01: "until I resume"
let resumeT = null;
/** When the pause ends (ms), or 0 when backup is not paused. */
export function pausedUntil() {
  let v = 0;
  try { v = Number(localStorage.getItem(PAUSE_KEY)) || 0; } catch (e) { /* private mode */ }
  return v > Date.now() ? v : 0;
}
export const isPaused = () => pausedUntil() > 0;
function wakeAtEnd() {
  clearTimeout(resumeT); resumeT = null;
  const left = pausedUntil() - Date.now();
  if (left > 0 && left < 2 ** 31 - 1) resumeT = setTimeout(() => { resumeT = null; kick(); }, left + 1000);   // backup starts again by itself
}
/** Pause backup for ms (Infinity = until Resume). A photo going up right now finishes; nothing new starts. */
export function pause(ms) {
  const until = ms === Infinity ? PAUSE_FOREVER : Date.now() + Math.max(60 * 1000, Number(ms) || 0);
  try { localStorage.setItem(PAUSE_KEY, String(until)); } catch (e) { /* private mode: lasts this visit via the phase */ }
  wakeAtEnd();
  bgConfigure();   // 12/06 (review): tell the background NOW - a pass going on could take a while, and Photo Hub may be swiped away first
  return kick();
}
/** Start backup again now. */
export function resume() {
  try { localStorage.removeItem(PAUSE_KEY); } catch (e) { /* private mode */ }
  wakeAtEnd();
  bgConfigure();
  return kick();
}

const source = {
  async read(photo) {
    if (!isNative()) {
      const f = web.fileFor(photo.id);
      if (!f) throw new Error('Pick this photo again to back it up');
      return new Uint8Array(await f.arrayBuffer());
    }
    const it = byId.get(String(photo.id));
    if (!it) throw new Error('This photo is no longer on the phone');
    const r = await fetch(fullImageUrl(it));
    if (!r.ok) throw new Error('The phone would not hand over the photo (' + r.status + ')');
    return new Uint8Array(await r.arrayBuffer());
  },
};

// 0.18.0 a small copy goes to the cloud next to every photo / video that just went up (backup/small-backup.js), so grids are quick
function smallFor({ id, uploaded }) {
  const r = engine && engine.record(id);
  if (!r || !r.sha256) return;
  thumbBack(r.sha256);
  if (uploaded) smallBackup.added(r.sha256, byId.get(String(id)));
}

function makeEngine() {
  target = new CloudTarget(account);
  engine = new BackupEngine({
    source, target,
    // phone app: a journal that lasts (IndexedDB); web version: this visit's picks only (picked files are gone after the visit)
    store: isNative() ? new IndexedDBStateStore(account.current() ? account.current().uid : 'nobody') : new MemoryStateStore(),
    getSettings: () => (isPaused() ? { ...settings(), backupEnabled: false } : nowOnce ? { ...settings(), backupEnabled: true } : settings()),
    getNetwork: () => network,
    getFirst: firstIds,
    onEvent: (type, data) => {
      if (type === 'backed_up' && data) { tellBackground(data.id); noteSha(data.id); smallFor(data); arrived(data.id); }
      if (type === 'backed_up' || type === 'failed') { st.summary = engine.summary(); notify(true); }
    },
  });
  return engine.init();
}

async function scan() {
  const all = [];
  if (isNative()) {
    let off = 0;
    for (let i = 0; i < 400; i++) {
      const r = await listMedia({ type: 'all', offset: off, limit: 500 });
      const got = r.items || [];
      for (const it of got) byId.set(String(it.id), it);
      all.push(...got);
      off += got.length;
      if (!r.hasMore || !got.length) break;
    }
  } else {
    const r = await web.listMedia({ type: 'all', offset: 0, limit: 100000 });
    for (const it of r.items || []) if (web.hasFile(it)) { all.push(it); byId.set(String(it.id), it); keyToId.set(sigOf(it), String(it.id)); }
  }
  const max = maxBytes(), fits = all.filter((it) => !bigOne(it));
  tooBigIds = all.filter((it) => Number(it.size) > max).map((it) => String(it.id));
  bigIds = all.filter((it) => bigOne(it) && !(Number(it.size) > max)).map((it) => String(it.id));
  st.tooBig = tooBigIds.length;
  await engine.addPhotos(fits);
  await bigCheck();
  firstKept = null; notHere = new Set([...firstIds()].filter((id) => !engine.record(id) && !tooBigIds.includes(id)));   // 0.29.0 not on this phone (any more): looking again finds nothing new
  // 0.29.0 a move of a photo that was deleted from the phone before it was backed up can't happen any more (only when Photo Hub sees every photo)
  if (isNative() && all.length) { const a = await getAccess().catch(() => null); if (a && a.state === 'granted') moves.prune((k) => (k.startsWith('n:') ? byId.has(k.slice(2)) : null)); }
}

// ---------- 0.6.0 ORIGINALS: once Photo Hub may read the original files, re-read every backed-up photo ONE time (per account) ----------
async function originalsOnce() {
  if (!isNative() || !engine || !account.current()) return;
  const key = 'photohub.originals.' + account.current().uid;
  try { if (localStorage.getItem(key) === '1') return; } catch (e) { return; }
  const a = await getAccess().catch(() => null);
  if (!a || a.location !== 'granted') return;   // older Android never hid it: 'granted' too; no answer yet: ask again next pass
  await engine.requeueForOriginals();
  try { localStorage.setItem(key, '1'); } catch (e) { /* private mode */ }
}

// ---------- 11/22 ALBUM SYNC: which cloud photo (SHA-256) a phone photo is, and the other way round ----------
function shaForKey(key, mod = 0) {
  const phone = String(key).startsWith('n:'), id = phone ? String(key).slice(2) : keyToId.get(key);
  if (id === undefined || id === null) return null;
  const r = engine && engine.record(id);
  if (r && r.status === 'backed_up' && r.sha256) return r.sha256;
  // 0.29.0 backed up with Photo Hub closed: the phone's own list knows it, also before the next pass here looked (on mobile data that can be hours)
  const m = phone && keptOk && account.current() ? mod || (byId.get(id) || {}).dateModified : 0;
  return m ? kept(id, m) || null : null;
}
let kept = () => null, keptOk = false;
/** 0.35.0 (second review 12/17) The window another app opened to pick photos reads only: no backups, and no waiting moves are carried out from
 *  there (the normal Photo Hub window does those - two windows doing them at once could do one twice). app.js startAttach calls quiet(). */
let quiet = false;
export function stayQuiet() { quiet = true; }
/** lib/backup-marks.js keeps the phone's list: fn(id, dateModified) -> the cloud name of that version, or null. */
export function setKept(fn) { kept = fn; }
/** ... and read it again: what it knows now can move now. */
export function keptChanged() { keptOk = true; firstKept = null; if (moves.count().ready && !quiet) nudge({ look: false }); }   // (no backup pass from here: the end of a pass brings this too)
function addSha(sha, id) { const l = shaToIds.get(sha) || []; if (!l.includes(String(id))) l.push(String(id)); shaToIds.set(sha, l); }
function itemsForSha(sha) {
  if (!engine) return [];
  if (!shaToIds) { shaToIds = new Map(); for (const r of engine.records()) if (r.status === 'backed_up' && r.sha256) addSha(r.sha256, r.id); }
  return (shaToIds.get(sha) || []).map((id) => byId.get(id)).filter(Boolean);
}
function noteSha(id) { if (!shaToIds || !engine) return; const r = engine.record(id); if (r && r.sha256) addSha(r.sha256, id); }

// ---------- 0.29.0 MOVED PHOTOS GO FIRST, AND THEIR MOVE FOLLOWS RIGHT AWAY (Scott 12/15: "it needs to happen soon as settings allow") ----------
let notHere = new Set();   // ids of moved photos the last look at the phone did not find
let firstKept = null;   // ids: photos whose move to a folder waits, then album photos that are not backed up yet
function firstIds() {
  if (!firstKept) {
    const out = new Set();
    for (const k of moves.keys()) { const id = idOfKey(k); if (id !== undefined) out.add(String(id)); }
    for (const a of Object.values(unsentMembers((k) => !!shaForKey(k)))) for (const m of a.m) { const id = idOfKey(m[0]); if (id !== undefined) out.add(String(id)); }
    firstKept = out;
  }
  return firstKept;
}
let movesT = null, movesDue = 0, movesAt = 0, albumT = null, albumAt = 0;
const MOVES_EVERY = 20000, ALBUMS_EVERY = 60000;   // while many go up: their folder / album is written this often, not once a photo
/** A photo just reached the cloud: its move is carried out, and the cloud's album gets it - not only when the whole backup is done. */
function arrived(id) {
  if (!firstIds().has(String(id))) return;
  firstKept.delete(String(id));
  const c = moves.count();
  if (c.ready) {
    const due = Date.now() + (c.ready >= c.n ? 300 : Math.max(1500, movesAt + MOVES_EVERY - Date.now()));
    if (!movesT || due < movesDue) { clearTimeout(movesT); movesDue = due; movesT = setTimeout(() => { movesT = null; movesAt = Date.now(); moves.run(); }, due - Date.now()); }   // sooner is fine, never later
  }
  if (!albumT) albumT = setTimeout(() => { albumT = null; albumAt = Date.now(); albumSync.sync(); }, Math.max(1500, albumAt + ALBUMS_EVERY - Date.now()));
}
/** Something was moved: what can go goes now, what still has to be backed up goes to the front of the line. */
let nudgeT = null, nudgeLook = false, nudgeMoved = false;
const idOfKey = (k) => (String(k).startsWith('n:') ? String(k).slice(2) : keyToId.get(k));
/** A photo that came to this phone after a running backup looked at it (just taken, then moved): the backup learns about it now. */
async function newOnes() {
  const miss = [...firstIds()].filter((id) => !engine.record(id) && !tooBigIds.includes(id) && !notHere.has(id)).slice(0, 500);
  if (!miss.length) return;
  const got = (await itemsByIds(miss).catch(() => [])).filter((it) => it && it.id !== undefined), big = got.filter(bigOne), max = maxBytes();
  for (const it of got) byId.set(String(it.id), it);
  tooBigIds.push(...big.filter((it) => Number(it.size) > max).map((it) => String(it.id)));
  const bg2 = big.filter((it) => !(Number(it.size) > max)).map((it) => String(it.id)).filter((id) => !bigIds.includes(id));
  if (bg2.length) { bigIds.push(...bg2); await bigCheck(); }
  if (engine && got.length > big.length) await engine.addPhotos(got.filter((it) => !big.includes(it)));
}
/** 12/26 How many big ones the background has not sent yet; while there are any, it is asked to run (it goes at the first moment the settings
 *  allow - on Wi-Fi only: when Wi-Fi is there; a run already going is left alone). */
async function bigCheck() {
  if (!bigIds.length) { st.bigLeft = 0; return; }
  const d = await doneList(), done = new Set(((d && d.ids) || []).map(String));
  const left = bigIds.filter((id) => !done.has(id));
  st.bigLeft = left.length;
  const p = bg();
  if (left.length && p && typeof p.runNow === 'function' && settings().backupEnabled && !isPaused()) Promise.resolve().then(() => p.runNow()).catch(() => null);
}
/** look: also start a backup when something moved still has to go up. moved: somebody moved something just now. */
function nudge({ look = true, moved = false } = {}) {
  if (quiet) return;   // 0.35.0 the pick window
  firstKept = null; nudgeLook = nudgeLook || look; nudgeMoved = nudgeMoved || moved;
  clearTimeout(nudgeT);
  nudgeT = setTimeout(async () => {
    nudgeT = null; const look = nudgeLook, fresh = nudgeMoved; nudgeLook = nudgeMoved = false;
    if (moves.count().ready) await moves.run();
    if (look && engine) {
      // a moved photo that did not go up before gets a new chance right now
      if (fresh) await engine.retry(moves.keys().map(idOfKey).filter((id) => { const r = id !== undefined && engine.record(id); return r && r.status === 'failed'; })).catch(() => 0);
      if (running && isNative()) await newOnes().catch(() => null);
      if (engine && !running && [...firstIds()].some((id) => { const r = engine.record(id); return r ? r.status === 'queued' : !tooBigIds.includes(id) && !bigIds.includes(id) && !notHere.has(id); })) kick();
      if ([...firstIds()].some((id) => bigIds.includes(id))) bigCheck().catch(() => null);   // 12/26 a big video moved: the background sends it now
    } else if (look && moves.count().n) kick();
    tellMoves();
  }, 1200);
}
/** Why waiting moves wait, in plain words: "... follow by themselves <this>". ready: the photos are in the cloud already, only the folder has to take them. */
export function waitWords(one = false, ready = false) {
  const s = settings(), they = one ? 'it is' : 'they are';
  if (!account.available() || !account.current()) return 'once you are signed in';
  if (!network.connected || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'as soon as you are online';
  if (ready) return `as soon as your cloud takes ${one ? 'it' : 'them'}`;
  if (!s.backupEnabled) return `once ${they} backed up (Auto Backup is off - the switch is on the Cloud page)`;
  if (isPaused()) return 'when backup starts again (it is paused now)';
  if (s.wifiOnly !== false && network.type !== 'wifi') return 'as soon as you are on Wi-Fi';
  return `as soon as ${they} backed up`;
}
/** Can this photo still be backed up from here? (not over the size limit; in a browser: its file was picked this visit) */
export const canBackUp = (it) => !!it && !it.cloud && (isNative() ? !(Number(it.size) > maxBytes()) : web.hasFile(it) && !bigOne(it));
let movesTold = '';
/** Hands the waiting moves to the phone, which carries them out with Photo Hub closed (android MovesCore.java). */
async function tellMoves(leaving = false) {
  const p = bg(), u = account.available() ? account.current() : null; if (!p || !u) return;
  const list = moves.forPhone(), albums = {};
  for (const [id, a] of Object.entries(unsentMembers((k) => !!shaForKey(k)))) { const m = a.m.filter((x) => x[0].startsWith('n:')).sort((x, y) => y[1] - x[1]).slice(0, 2000).map((x) => ({ id: Number(x[0].slice(2)) || 0, t: x[1], d: x[2], v: x[3], n: x[4] })); if (m.length) albums[id] = { n: a.n, nt: a.nt, c: a.c, m }; }
  for (const b of list) if (b.fa && !albums[b.fa]) { const h = albumHead(b.fa); if (h) albums[b.fa] = { ...h, m: [] }; }
  const any = list.length > 0 || Object.values(albums).some((a) => a.m.length), plan = JSON.stringify({ uid: u.uid, moves: list, albums: any ? albums : {} });
  try {
    if (plan !== movesTold) { await p.setMoves({ plan }); movesTold = plan; }
    if (leaving && any) await p.runNow();   // the phone starts it at the first moment the settings allow - on Wi-Fi only: when Wi-Fi is there
  } catch (e) { /* an older app build: they go when Photo Hub is open */ }
}

// ---------- 0.4.0 BACKGROUND BACKUP (android BackupWorker): keeps going about every hour with the app closed ----------
// The phone app tells the native side whether Auto Backup is on (and Wi-Fi only), and which photos it already backed up so the
// background never reads them again. Older app builds have no BackgroundBackup plugin: everything here quietly does nothing.
function bg() {
  const c = globalThis.Capacitor;
  return isNative() && c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('BackgroundBackup') ? c.registerPlugin('BackgroundBackup') : null;
}
export const hasBackground = () => !!bg();
let bgSent = '';
async function bgConfigure() {
  const p = bg(); if (!p) return;
  const s = settings();
  const want = { enabled: !!(s.backupEnabled && account.current() && st.phase !== 'not_allowed'), wifiOnly: s.wifiOnly !== false, cloudUrl: cloudBase(), pausedUntil: pausedUntil() };
  const key = JSON.stringify(want);
  if (key === bgSent) return;
  bgSent = key;   // before the answer: a switch that is tapped back meanwhile must be told too
  try { await p.configure(want); } catch (e) { if (bgSent === key) bgSent = ''; /* tried again next pass */ }
}
function tellBackground(id) {
  const p = bg(); if (!p || !engine) return;
  const r = engine.record(id);
  if (r && r.sha256) p.markDone({ items: [{ id: Number(id), modified: Number(r.photo.dateModified) || 0, sha256: r.sha256, size: r.size || 0 }] }).catch(() => null);
}
// ---------- 12/05 BACKUP CENTER (Scott "Yes, build them"): what is backed up, what waits and why ----------
/** Every photo the backup engine knows (this account; web version: this visit's picks), or [] before the first pass. */
export function records() { try { return engine ? engine.records() : []; } catch (e) { return []; } }
/** Failed photos back in the queue, then a pass right away. -> how many. */
/** 12/05 Get My Photos Back: a photo just saved onto the phone from the cloud (checked) - backed up already, nothing to send. */
export function noteRestored(photo, sha256) {
  if (!engine || !photo) return;
  byId.set(String(photo.id), photo);
  engine.markRestored(photo, sha256, Number(photo.size) || undefined).catch(() => null);
}
export async function retry(ids) { if (!engine) return 0; const n = await engine.retry(ids); if (n) kick({ now: true }); return n; }
/** Ids left out at the last scan for being over maxBytes(). */
export function tooBigList() { return tooBigIds.slice(); }
/** 12/26 Ids of the big ones the background sends in parts (some may be done: doneList() says which). */
export function bigList() { return bigIds.slice(); }
/** The phone's backup journal (app + background): { ids, mods (seconds) } or null (web version / older app builds). */
export async function doneList() { const p = bg(); if (!p || typeof p.doneList !== 'function') return null; try { return await p.doneList(); } catch (e) { return null; } }

/** The last background run (phone app 0.4.0+), or null. */
export async function backgroundStatus() { const p = bg(); if (!p) return null; try { return await p.status(); } catch (e) { return null; } }

async function pass() {
  await account.init();
  const s = settings();
  if (!account.available()) return phase('no_signin');
  if (!account.current()) return phase('signed_out');   // sign-in is the first step, whatever the switch says
  if (!s.backupEnabled && !nowOnce) return phase('off');
  if (isPaused()) return phase('paused');   // 12/06 Pause backup
  if (!engine) await makeEngine();
  smallBackup.owner(account.current() && account.current().uid);
  await originalsOnce();
  if (isNative()) network = await getNetwork();
  else network = { connected: typeof navigator === 'undefined' || navigator.onLine !== false, type: 'unknown' };
  const why = engine.whyNotRunning();
  if (why === SKIP.OFFLINE || why === SKIP.WAITING_FOR_WIFI) return phase('waiting', why);
  const t = await engine.checkTarget();
  if (!t.ready) return phase(t.notSetUp ? 'not_allowed' : 'unreachable', t.reason);
  st.me = target.me;
  phase('scanning');
  await scan();
  phase('uploading');
  for (let i = 0; i < 5; i++) {   // one pass handles everything due; photos that failed wait for their retry time (next pass)
    const rep = await engine.runOnce();
    if (rep.skipped || rep.stoppedEarly) {
      const r = rep.skipped || rep.stoppedEarly;
      if (isPaused()) return phase('paused');   // 12/06: paused in the middle of a pass (the photo going up finished)
      return phase(r === SKIP.CLOUD_NOT_SET_UP ? 'not_allowed' : r === SKIP.CLOUD_UNREACHABLE ? 'unreachable' : 'waiting', rep.reason || r);
    }
    if (!rep.attempted) break;
  }
  smallBackup.again((id) => byId.get(id));   // 0.18.0 small copies that did not make it earlier
  await target.ready().then((me) => { st.me = me; if (me && !me.partial) cloudList.expect(me.photos); }).catch(() => null);   // 0.19.0 one library: a different count = a fresh list
  st.lastDone = Date.now();
  phase('done');
}

/** Run a backup pass now (or right after the one already running). now: true backs up even with Auto Backup off (the button). */
export function kick({ now = false } = {}) {
  if (now) nowOnce = true;
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false;
      try { await pass(); } catch (e) { phase('unreachable', (e && e.message) || String(e)); }
      await bgConfigure();
      firstKept = null;
      await moves.run();        // 0.29.0 the folders get what was waiting (never throws)
      await albumSync.sync();   // never throws
      await tellMoves();
      placeSync.soon(1000);     // 11/25: places of newly backed-up photos go to the cloud (Trips from the cloud)
      names.soon(1200);         // 0.39.0 a phone photo renamed before its backup: its name goes up now
    } while (again);
  })().finally(() => { running = null; nowOnce = false; });
  return running;
}

/** 0.29.0 A move was put in the waiting list (screens/sendto.js, folders.js): start on it. */
export function moved() { nudge({ moved: true }); }
/** 0.29.0 Auto Backup or Wi-Fi only / mobile data was switched: the phone hears it NOW - a pass that is going on can take hours, and Photo Hub may be
 *  closed before it ends (the same as pause()). */
export function settingsChanged() { bgConfigure(); return kick(); }

/** Sign-out, or the Auto Backup switch turned off: forget this session's engine so the next sign-in starts clean. */
export function reset() {
  const p = bg(); if (p && p.setMoves) p.setMoves({ plan: '' }).catch(() => null);   // 0.29.0 nobody is signed in: nothing waits on the phone
  smallBackup.owner(null); engine = null; target = null; shaToIds = null; keyToId.clear(); firstKept = null; movesTold = ''; keptOk = false; notHere = new Set(); bigIds = []; tooBigIds = []; st.tooBig = 0; st.bigLeft = 0; st.summary = null; st.me = null; phase('idle'); }

/** Called once by app.js. */
export async function start() {
  if (started) return;
  started = true;
  albumSync.setLookups({ shaForKey, itemsForSha });
  albumSync.start();
  setMovesLookup(shaForKey);
  moves.onChange(() => { firstKept = null; });
  onAlbumsEdited(() => nudge());
  placeSync.setLookups({ shaForKey, itemsForSha });
  names.setLookups({ shaForKey, shaOfItem: albumSync.shaOf });   // 0.39.0
  names.soon(2500, { pull: true });   // what was renamed on other devices (the web, another phone)
  places.onChange((ps) => { if (ps.done && !ps.running) placeSync.soon(); });   // Places read new photos: send their places
  await account.init();
  let seen = account.current() ? account.current().uid : null;
  account.onChange((u) => { const id = u ? u.uid : null; if (id === seen) return; seen = id; reset(); kick(); });
  onNetworkChange((n) => { network = n; if (n.connected) kick(); }).catch(() => null);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { kick(); return; }
    albumSync.flush(); moves.run(); tellMoves(true);   // 0.29.0 Photo Hub is being left: what can go goes now, the phone does the rest
  });
  setInterval(() => { if (document.visibilityState === 'visible') kick(); }, EVERY_MS);
  wakeAtEnd();   // 12/06 a pause set on an earlier visit still ends on time
  kick();
}
