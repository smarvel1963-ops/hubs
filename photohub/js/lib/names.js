// names.js - C:\MarvelApps\photohub\www\js\lib\names.js
// 0.39.0 RENAME A PHOTO OR VIDEO, EVERYWHERE (Scott 12/27: "Videos need repair button too", "Needs renaming as well" -> "1": the new name shows
// on the phone, the web, the folders and the PC copy). What each renamed photo is called now, kept on this phone and in the cloud
// (GET / POST /v1/names; the later rename wins, photo by photo - lib/name-merge.js, the same file the cloud runs).
//   - A photo is named by its SHA-256 (its cloud name), so the same photo has the same name on every phone, on the web and on the PC.
//   - A phone photo not backed up yet waits here by its own key; once the backup knows its SHA-256 (the runner's lookups) it goes up too.
//   - Signed out, renames are kept on this phone and go up when you sign in. Another account signing in starts with its own list.
//   - The cloud service from before 0.39.0 has no names list (404): renames stay here and are sent again later - nothing is lost.
// Nothing here moves, copies or deletes a photo. The phone file itself is renamed by lib/rename.js (Android asks first).

import * as account from './account.js';
import { cloudCall } from '../backup/cloud-target.js';
import { cleanNames, mergeNames, sameNames, pick, cleanName } from './name-merge.js';
import { setRenamed } from './mine.js';   // album photos only in the cloud show the new name too

const KEY = 'photohub.names';
const PULL_MS = 10 * 60 * 1000;   // the cloud's list is read again at most this often (and when the cloud list is fetched fresh)
const RETRY_MS = 10 * 60 * 1000;  // the cloud had no names list (an older service) or could not be reached: tried again after this
const SHA = /^[0-9a-f]{64}$/;

let lookups = { shaForKey: () => null, shaOfItem: () => null };
/** The backup runner says which cloud photo a phone photo is. */
export function setLookups(l) { lookups = { ...lookups, ...l }; }

// kept: { uid, names: { sha: { n, t } }, out: [sha] (renamed here, not in the cloud yet), wait: { key: { dm, n, t } }, at: read from the cloud }
function fresh(uid = '') { return { uid, names: {}, out: [], wait: {}, at: 0 }; }
function parse(text) {
  const j = JSON.parse(text || 'null');
  if (!j || typeof j !== 'object') return null;
  const w = {};
  for (const [k, v] of Object.entries(j.wait || {})) { const n = cleanName(v && v.n); if (n && v.t > 0) w[k] = { dm: Number(v.dm) || 0, n, t: Number(v.t) }; }
  return { uid: String(j.uid || ''), names: cleanNames(j.names), out: (j.out || []).filter((s) => SHA.test(s)), wait: w, at: Number(j.at) || 0 };
}
function load(key = KEY) { try { return parse(localStorage.getItem(key)); } catch (e) { return null; } }   // none yet, or private mode
let st = load() || fresh(), anyNow = Object.keys(st.names).length > 0;
function save() { anyNow = Object.keys(st.names).length > 0; try { localStorage.setItem(KEY, JSON.stringify(st)); return true; } catch (e) { return false; } }

const listeners = new Set();
/** fn(shas) when names changed (renamed here, or the cloud's list came in). -> stop() */
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function tell(shas) { for (const fn of listeners) { try { fn(shas); } catch (e) { /* a screen that is gone */ } } }

/** What this photo is called now ('' = it was never renamed). */
export const nameFor = (sha) => { const v = sha && st.names[sha]; return v ? v.n : ''; };
setRenamed(nameFor);
/** true when anything was ever renamed (the screens skip the look-up otherwise). */
export const any = () => anyNow;
/** The name to show for an item: a rename wins over the file's own name - also for a phone photo or a pick renamed on another device. */
export function shownName(item) {
  if (!item) return '';
  if (!any()) return item.name || '';
  const sha = item.cloud ? item.sha256 : lookups.shaOfItem(item);
  return nameFor(sha) || item.name || '';
}

/** Keeps a rename. to = { sha } (its cloud name is known) or { key, dm } (a phone photo not backed up yet). -> the kept { n, t }, or null. */
export function renamed(to, name) {
  const n = cleanName(name);
  if (!n || !to) return null;
  const v = { n, t: Date.now() };
  if (to.sha && SHA.test(to.sha)) {
    st.names[to.sha] = v;
    if (!st.out.includes(to.sha)) st.out.push(to.sha);
  } else if (to.key) st.wait[to.key] = { dm: Number(to.dm) || 0, n, t: v.t };
  else return null;
  save();
  if (to.sha) tell([to.sha]);
  soon(800);
  return v;
}

let busy = null, timer = null, triedAt = 0;
/** sync() a moment from now (never throws). pull: read the cloud's list too. */
export function soon(ms = 1500, { pull = false } = {}) {
  if (pull) { triedAt = 0; st.at = 0; }
  clearTimeout(timer);
  timer = setTimeout(() => { timer = null; sync().catch(() => null); }, ms);
}
async function who() { try { await account.init(); } catch (e) { /* this build has no sign-in */ } return account.available() && account.current() ? account.current().uid : ''; }

/** Sends this phone's renames and reads the cloud's. -> { sent, got } (never throws; signed out -> nothing). */
export function sync() {
  if (busy) return busy;
  busy = (async () => {
    const res = { sent: 0, got: 0 };
    const uid = await who();
    if (!uid) return res;
    if (st.uid !== uid) {
      // the first sign-in keeps what was renamed signed out. Another account: this one's list is put aside on this phone (what it renamed and
      // did not send yet goes up when it signs in again - review 12/27), and the other account's own list comes back if it was here before
      let kept;
      if (!st.uid) kept = { ...st, uid, at: 0 };
      else {
        try { localStorage.setItem(KEY + '.' + st.uid, JSON.stringify(st)); } catch (e) { /* no room: only its unsent renames are lost */ }
        kept = load(KEY + '.' + uid);
        kept = kept ? { ...kept, uid, at: 0 } : fresh(uid);
        try { localStorage.removeItem(KEY + '.' + uid); } catch (e) { /* private mode */ }
      }
      const was = new Set([...Object.keys(st.names), ...Object.keys(kept.names)]);
      st = kept; save(); triedAt = 0;   // the new account's list is read now, not after the wait an older cloud set
      if (was.size) tell([...was]);
    }
    const found = [];
    for (const [k, w] of Object.entries(st.wait)) {   // phone photos that are backed up by now
      const sha = lookups.shaForKey(k, w.dm);
      if (!sha || !SHA.test(sha)) continue;
      const v = pick(st.names[sha], { n: w.n, t: w.t });
      st.names[sha] = v; if (!st.out.includes(sha)) st.out.push(sha);
      delete st.wait[k]; found.push(sha);
    }
    save();
    if (found.length) tell(found);   // a cloud photo already on the screens shows the name now (review 12/27)
    if (Date.now() - triedAt < RETRY_MS && triedAt) return res;
    const changedHere = new Set();
    const take = (got) => {
      const before = st.names, merged = mergeNames(before, cleanNames(got, Date.now()));
      if (sameNames(merged, before)) return;
      for (const [sha, v] of Object.entries(merged)) if (!before[sha] || before[sha].n !== v.n || before[sha].t !== v.t) { changedHere.add(sha); res.got++; }
      st.names = merged;
    };
    try {
      if (st.out.length) {
        const sending = st.out.slice(0, 5000), body = {};
        for (const sha of sending) if (st.names[sha]) body[sha] = st.names[sha];
        const j = await cloudCall(account, '/v1/names', { method: 'POST', body: JSON.stringify({ names: body }) });
        if ((await who()) !== uid) return res;
        const got = cleanNames(j.names, Date.now());
        // (review 12/27) the cloud never keeps a time far ahead of its own clock: what it kept for a rename sent from here is taken as it is,
        // so a phone whose clock runs fast does not keep sending it, and does not win over renames made later on other devices
        for (const sha of Object.keys(body)) {
          const g = got[sha], sent = body[sha], cur = st.names[sha];
          if (g && cur && g.n === sent.n && cur.n === sent.n && cur.t === sent.t) st.names[sha] = g;
        }
        take(j.names);
        // gone from the waiting list only when the cloud holds that rename (or a later one) - a rename made while this was on its way stays
        st.out = st.out.filter((sha) => !(body[sha] && st.names[sha] && got[sha] && st.names[sha].t <= got[sha].t));
        res.sent = Object.keys(body).length;
        st.at = Date.now();
      } else if (!st.at || Date.now() - st.at > PULL_MS) {
        const j = await cloudCall(account, '/v1/names');
        if ((await who()) !== uid) return res;
        take(j.names);
        st.at = Date.now();
        // (review 12/27) a rename kept here that the cloud does not have (two devices saved at the same moment and one list won) goes up again
        const got = cleanNames(j.names, Date.now());
        for (const [sha, v] of Object.entries(st.names)) if ((!got[sha] || got[sha].t < v.t) && !st.out.includes(sha)) st.out.push(sha);
        if (st.out.length) setTimeout(() => soon(0), 0);
      }
      triedAt = 0;
    } catch (e) {
      triedAt = Date.now();   // 404 = an older cloud service without names, or no connection: kept here, tried again later
    }
    save();
    if (changedHere.size) tell([...changedHere]);
    return res;
  })().catch(() => ({ sent: 0, got: 0 })).finally(() => { busy = null; });
  return busy;
}
/** How many renames wait to go to the cloud (for the Cloud page / tests). */
export const waiting = () => st.out.length + Object.keys(st.wait).length;
