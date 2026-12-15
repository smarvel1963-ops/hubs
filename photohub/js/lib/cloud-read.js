// cloud-read.js - C:\MarvelApps\photohub\www\js\lib\cloud-read.js
// READING THE PHOTOS THAT ARE ONLY IN YOUR CLOUD (0.19.0, Scott 12/12: one library). Search, Pets and People read photos on the phone; a
// photo that is only in your cloud backup is read there too, from its small copy, while the phone charges on Wi-Fi (CloudReadWorker in the
// phone app). This file tells the phone app WHICH photos those are: whenever the library changed, the list (names only: SHA-256) goes over in
// parts. Signing out, or the switch on the Cloud tab, erases everything that was read from cloud photos. The web version has no reader.
//   start()   the app opened: hand the list over now and then, when it changed        status()  -> how far it got, null without this reader
//   turn(on)  the switch on the Cloud tab

import * as account from './account.js';
import * as library from './library.js';
import * as cloudList from './cloud-list.js';
import * as marks from './backup-marks.js';
import * as search from '../native/search.js';
import { getAccess } from '../native/media-library.js';
import { loadSettings } from './settings.js';

export const PART = 4000;
const FIRST_MS = 15000, SOON_MS = 45000, AGAIN_MS = 10 * 60 * 1000, OLD_MS = 5 * 60 * 1000;
const ASKED = 'photohub.cloudread.asked';   // the freed photos a fresh cloud list was already asked for

/** How far reading the cloud photos has got; null when nobody is signed in, when this phone app can't, or on the web. */
export async function status() {
  if (!search.available()) return null;
  try { await account.init(); } catch (e) { /* this build has no sign-in */ }
  return account.available() && account.current() ? search.cloudStatus() : null;
}

/** 0.29.0 When the phone reads them, in words (it follows "Wi-Fi only" / "Wi-Fi + mobile data" on the Cloud page). */
export const whenWords = () => (loadSettings().wifiOnly === false ? 'charges' : 'charges on Wi-Fi');

/** One short mark for a list: how many photos and the sum of their numbers (the order does not matter). */
export function stampOf(shas) {
  let a = 0, b = 0;
  for (const s of shas) { a = (a + parseInt(s.slice(0, 8), 16)) % 4294967291; b = (b + parseInt(s.slice(8, 16), 16)) % 4294967291; }
  return `${shas.length}:${a.toString(16)}:${b.toString(16)}`;
}

let busy = null, sentAt = 0, leaving = false;   // leaving: signing out - nothing more goes over
/** Hand the list over when it changed. -> 'same' | 'sent' | why not. */
export function sync({ now = false } = {}) {
  if (!busy) busy = go(now).catch((e) => 'error: ' + ((e && e.message) || e)).finally(() => { busy = null; });
  return busy;
}
async function go(now) {
  if (!search.available()) return 'no reader';
  const u = account.available() && account.current();
  if (!u) return 'signed out';
  if (!now && sentAt && Date.now() - sentAt < AGAIN_MS) { if (on) later(AGAIN_MS - (Date.now() - sentAt) + 1000); return 'later'; }
  const acc = await getAccess().catch(() => null);
  if (!acc || acc.state !== 'granted') return 'no photo access';   // "selected photos only" too: the photos it hides would look cloud-only
  const st = await status();
  if (!st) return 'no reader';
  if (st.off) return 'off';
  let lib = await library.load();
  if (!cloudList.ready() || !marks.ready() || cloudList.status().busy) return 'list not here yet';   // when it comes, library.onChange starts this again
  // Review 12/12: a photo that went up and left this phone since the kept list came would be forgotten (and a person's name with it), so a
  // fresh list is asked for first - once for the same photos (one deleted from the cloud too never comes back)
  const unknown = () => { const l = []; for (const [id, , sha] of marks.rows()) if (!lib.byId.has(String(id)) && !cloudList.find(sha)) l.push(sha); return l; };
  const gone = unknown();
  if (gone.length && Date.now() - cloudList.status().at > OLD_MS && asked() !== stampOf(gone)) {
    if (!(await cloudList.refresh({ force: true }))) return 'no fresh list';
    lib = await library.load();
    try { localStorage.setItem(ASKED, stampOf(unknown())); } catch (e) { /* asked again next time */ }
  }
  const shas = lib.list.filter((it) => it.cloud && it.type === 'image').map((it) => it.sha256);   // newest first
  const stamp = stampOf(shas);
  if (st.uid === u.uid && st.stamp === stamp && !st.settle) return 'same';
  if (!shas.length && !st.total && !st.settle) return 'none';
  let gen = 0;
  for (let at = 0; at === 0 || at < shas.length; at += PART) {
    if (leaving) return 'signed out';
    const r = await search.cloudSend({ uid: u.uid, stamp, at, gen, shas: shas.slice(at, at + PART), last: at + PART >= shas.length });
    gen = Number(r && r.gen) || -1;
    if (gen < 0) return 'stopped';   // turned off or signed out meanwhile
    await new Promise((ok) => setTimeout(ok, 30));   // the screen comes first
  }
  sentAt = Date.now();
  return 'sent';
}

const asked = () => { try { return localStorage.getItem(ASKED) || ''; } catch (e) { return ''; } };

/** The switch on the Cloud tab. off = everything read from cloud photos is erased on this phone. */
export async function turn(on) {
  await search.cloudOff(!on);
  if (on) { sentAt = 0; await sync({ now: true }); }
}

let timer = null, on = false;
const later = (ms) => { clearTimeout(timer); timer = setTimeout(() => { sync(); }, ms); };
export function start() {
  if (on || !search.available()) return;
  on = true;
  account.onSignOut(() => { leaving = true; sentAt = 0; return search.cloudForget(); });   // after the part that is on its way, if there is one
  account.onChange((u) => { leaving = false; if (u) { sentAt = 0; later(SOON_MS); } });
  library.onChange(() => later(SOON_MS));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') later(SOON_MS); });
  later(FIRST_MS);
}
