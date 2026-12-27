// library.js - C:\MarvelApps\photohub\www\js\lib\library.js
// ONE LIBRARY (0.19.0, Scott 12/12): the photos on this phone (web version: the ones you picked) and the ones that are only in your cloud
// backup, together, newest first, each photo ONCE. All Photos, the timeline, months, search, Events and Unsorted read this.
// Which cloud photo IS a phone photo (so it is shown once, as the phone's):
//   1. the backup's own list says so (that version of the photo went up with that SHA-256);
//   2. an older version of a photo that is still here: same phone photo, same file name (the edited one shows);
//   3. not backed up from this phone yet, but the cloud has a file with the same name and exactly the same number of bytes (the same
//      photo copied to a computer and sent from there). This only decides what is SHOWN - nothing is ever deleted because of it.
// The list is kept in memory and only read again when the phone's photos or the cloud list changed. A photo with no date is at the end.

import { isNative, libraryIndex, libraryStamp, listMedia, getAccess, canRead } from '../native/media-library.js';
import * as web from '../native/web-library.js';
import * as cloudList from './cloud-list.js';
import * as marks from './backup-marks.js';
import { isHearted, heartKeys, moveHearts, sigOf } from './mine.js';
import { taggedKeys, moveTags } from './tags.js';
import { pairKeys, movePairs } from './pairs.js';   // 0.25.0
import { forgottenByCloud } from './cloud-images.js';
import { chapterOf } from './story.js';
import * as rough from './rough.js';   // 0.26.0 the year you gave an old photo
import { dayNumbers, zoneNow } from './timeline.js';   // 0.32.0

const CHECK_MS = 4000;      // looked at the phone this short ago: not asked again
const NONE = { list: [], byId: new Map(), phone: 0, cloud: 0 };
let kept = null, keptKey = '', checkedAt = 0, loading = null;
let cloudV = 0, marksN = -1;
let phoneList = null, phoneStamp = '';   // the phone's photos as they were read last: the same stamp = the same photos
const listeners = new Set();

/** fn() when the cloud part of the library changed (its list came in, photos left it). -> stop() */
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
// the screens hear about it at once, then at most once a second (deleting 100 photos changes the list 100 times)
let toldAt = 0, tellT = null;
function tellScreens() {
  if (tellT) return;
  tellT = setTimeout(() => { tellT = null; toldAt = Date.now(); for (const fn of listeners) { try { fn(); } catch (e) { /* a screen that is gone */ } } }, Math.max(0, toldAt + 1000 - Date.now()));
}
cloudList.onChange((what) => { if (what === 'busy') return; cloudV++; checkedAt = 0; tellScreens(); });
forgottenByCloud((shas, back) => (back ? cloudList.back(shas) : cloudList.removed(shas)));   // deleted here, or the cloud said it is not there any more
marks.onChange(() => { const n = marks.known(); if (n !== marksN) { marksN = n; checkedAt = 0; } });
rough.onChange(() => { checkedAt = 0; tellScreens(); });
// 0.28.2 which phone photos a cloud photo is, for the year given to an old print (lib/rough.js)
let twins = new Map(), twinsN = -2;
rough.setPhoneKeys((sha) => {
  if (twinsN !== marksN) { twins = new Map(); for (const [id, sec, s] of marks.rows()) { const l = twins.get(s); if (l) l.push([String(id), sec]); else twins.set(s, [[String(id), sec]]); } twinsN = marksN; }
  const out = [], c = cloudList.find(sha);   // the same test as merge(): that version, or the same name - a phone gives an old number to a new photo now and then
  for (const [id, sec] of twins.get(sha) || []) { const it = kept && kept.byId.get(id); if (it && !it.cloud && (Math.round((Number(it.dateModified) || 0) / 1000) === sec || (c && sameName(c, it.name)))) out.push(sigOf(it)); }
  return out;
});
/** Something on this phone just changed (a delete, new picks): look again on the next load. */
export function changed() { lookAgain(); keptKey = ''; phoneStamp = ''; }
/** 0.32.0 Photos left this phone, or came to it (Delete, Phone only): what is being read right now is already old. The next load asks the phone again,
 *  and one that is on its way does too before it answers - with a big library a deleted photo came back on the page. */
export function lookAgain() { asks++; checkedAt = 0; }
let asks = 0, loadingOf = -1;

async function phonePhotos() {
  if (!isNative()) return (await web.listMedia({ type: 'all', offset: 0, limit: 1e6 })).items || [];
  const quick = await libraryIndex();          // 0.19.0+: the whole list in a few answers
  if (quick) return quick;
  const all = [];                              // an older phone app: 500 at a time
  for (let off = 0, i = 0; i < 400; i++) {
    const r = await listMedia({ type: 'all', offset: off, limit: 500 });
    const got = r.items || [];
    all.push(...got); off += got.length;
    if (!r.hasMore || !got.length) break;
  }
  return all;
}

export const newest = rough.newest;
/** 0.39.0 a cloud photo goes by this name: the one it shows (maybe renamed) or the one it was backed up with. */
const sameName = (c, n) => !!n && (c.name === n || (c.cname !== undefined && c.cname === n));
/** The two lists put together. rows: what the backup knows - [phone id, version (seconds), sha256]. (Plain function, tested in Node.) */
export function merge(phone, cloud, rows = []) { return together(phone, cloud, rows).list; }
/** 0.32.0 -> { list, byId }. find(sha) = the cloud photo, when the caller can look it up already. */
function together(phone, cloud, rows, find = null) {
  const p = phone.slice().sort(newest), byId = new Map();
  for (const it of p) byId.set(String(it.id), it);
  if (!cloud.length) return { list: p, byId };
  if (!find) { const bySha = new Map(cloud.map((it) => [it.sha256, it])); find = (sha) => bySha.get(sha); }
  const same = new Set();
  for (const [id, sec, sha] of rows) {
    const it = byId.get(String(id)), c = it && find(sha);
    if (!c) continue;
    if (Math.round((Number(it.dateModified) || 0) / 1000) === sec || sameName(c, it.name)) same.add(sha);
  }
  // the phone's files by their size: one name, or a Set of them (a text made of size and name for every photo took longer than all the rest)
  const files = new Map();
  for (const it of p) {
    if (!(it.size > 0) || !it.name) continue;
    const l = files.get(it.size);
    if (l === undefined) files.set(it.size, it.name); else if (typeof l === 'string') { if (l !== it.name) files.set(it.size, new Set([l, it.name])); } else l.add(it.name);
  }
  const onPhone = (c) => { const l = c.size > 0 ? files.get(c.size) : undefined; return l !== undefined && (typeof l === 'string' ? sameName(c, l) : l.has(c.name) || (c.cname !== undefined && l.has(c.cname))); };
  const only = cloud.filter((c) => !same.has(c.sha256) && !onPhone(c)).sort(newest);
  const out = new Array(p.length + only.length);
  for (let i = 0, j = 0, k = 0; k < out.length; k++) out[k] = j >= only.length || (i < p.length && newest(p[i], only[j]) <= 0) ? p[i++] : only[j++];
  for (const it of only) byId.set(String(it.id), it);
  return { list: out, byId };
}

/** -> { list (newest first), byId (id -> item), phone (how many), cloud (how many are only in the cloud) }. */
export async function load({ fresh = false } = {}) {
  for (let i = 0; ; i++) { const was = asks, r = await once(fresh); if (was === asks || i > 1) return r; }
}
async function once(fresh) {
  while (loading && loadingOf !== asks) await loading.catch(() => null);
  if (!fresh && kept && Date.now() - checkedAt < CHECK_MS) return kept;
  if (loading) return loading;
  loadingOf = asks;
  loading = (async () => {
    const acc = await getAccess().catch(() => null);
    const may = canRead(acc), v0 = cloudV;   // the cloud part changed while this was worked out: the next load looks again
    const [stamp, cloud] = await Promise.all([may ? libraryStamp() : 'off', cloudList.get().catch(() => [])]);
    const zone = zoneNow(), key = stamp ? `${stamp}|${cloudV}|${marksN}|${cloud.length}|${rough.version()}|${zone}` : '';   // 0.32.0 another time zone = other days
    if (!fresh && kept && key && key === keptKey) { checkedAt = loadingOf === asks ? Date.now() : 0; return kept; }
    const same = !fresh && may && stamp && stamp === phoneStamp && phoneList;
    const phone = !may ? [] : same ? phoneList : await phonePhotos();
    phoneList = phone; phoneStamp = may && stamp ? stamp : '';
    if (cloud.length && !marks.ready()) await marks.refresh().catch(() => null);
    // photos that just left this phone but are safe in the cloud (Phone only, Clean Up, another gallery app): their cloud copy takes over
    if (kept && may && cloudList.ready()) {
      const here = new Set(phone.map((it) => String(it.id))), left = new Map();
      for (const it of kept.list) if (!it.cloud && !here.has(String(it.id))) left.set(String(it.id), it);
      if (left.size) {
        const safe = [];
        for (const [id, sec, sha] of marks.rows()) { const it = left.get(String(id)); if (it && Math.round((Number(it.dateModified) || 0) / 1000) === sec) safe.push({ sha256: sha, date: rough.fileDate(it), name: it.name, type: it.mime || (it.type === 'video' ? 'video/mp4' : 'image/jpeg'), size: it.size }); }
        cloudList.added(safe);
      }
    }
    const now = cloudList.ready() ? await cloudList.get().catch(() => cloud) : cloud, v = cloudV, n = marksN;
    const rv = rough.version(), { list, byId } = together(rough.apply(phone), rough.apply(now), marks.rows(), cloudList.ready() ? cloudList.find : null);
    for (const it of list) it.favorite = it.androidFav === true || isHearted(it);   // 0.26.0 a heart set on a copy that stood in its rough year is not on the next copy
    kept = { list, byId, phone: phone.length, cloud: list.length - phone.length };
    keptKey = stamp ? `${stamp}|${v}|${n}|${now.length}|${rv}|${zone}` : ''; checkedAt = v0 === cloudV && loadingOf === asks ? Date.now() : 0;
    if (isNative() && acc.state === 'granted' && marks.ready() && cloudList.ready()) carry(kept.byId);
    return kept;
  })().catch((e) => { if (kept) return kept; throw e; }).finally(() => { loading = null; });
  return loading;
}
/** 0.32.0 THE FIRST SCREEN: the phone's newest photos in the library's own order, while a big library is still being put together (a list of 100,000
 *  photos takes the phone a few seconds, its newest 120 are there at once). null = the library is here already, or there is nothing to show yet. */
export async function firstOnes(type = 'all', n = 120) {
  if (!isNative()) return null;
  const whole = load().then(() => null, () => null), wait = new Promise((ok) => setTimeout(() => ok(true), 120));
  if (!(await Promise.race([whole, wait]))) return null;
  const phone = (async () => {
    if (!canRead(await getAccess())) return null;
    const r = await listMedia({ type, offset: 0, limit: n }), l = rough.apply((r.items || []).slice()).filter((it) => !it.rough).sort(newest);
    if (r.hasMore && l.length) { const end = l[l.length - 1].date; while (l.length && l[l.length - 1].date === end) l.pop(); }   // a burst cut in two: its order is known when all of it is here
    return l.length >= 12 ? l : null;
  })().catch(() => null);
  return Promise.race([whole, phone]);
}
// Review 12/12: a heart and tags are kept under the phone photo's own key. When the photo leaves this phone and its cloud copy takes over,
// they move to the cloud copy - and back, when the photo comes back to the phone (Recently cleaned).
const CARRIED = 'photohub.carried';   // phone photo id -> the SHA-256 its heart and tags went to
function carry(have) {
  let was = {};
  try { was = JSON.parse(localStorage.getItem(CARRIED)) || {}; } catch (e) { /* none yet */ }
  const moves = [], left = new Set(), best = new Map();
  for (const [id, sha] of Object.entries(was)) if (have.has(id)) { moves.push([`c:${sha}`, `n:${id}`]); delete was[id]; }
  for (const k of [...heartKeys(), ...taggedKeys(), ...pairKeys(), ...rough.roughKeys()]) if (k.startsWith('n:') && !have.has(k.slice(2))) left.add(k.slice(2));
  // 0.26.0 review: a photo that was only in the cloud and came to this phone (Get My Photos Back) has a phone id now
  const inCloud = new Set([...heartKeys(), ...taggedKeys(), ...pairKeys(), ...rough.roughKeys()].filter((k) => k.startsWith('c:')));
  if (inCloud.size) for (const [id, sec, sha] of marks.rows()) {
    const k = `c:${sha}`, it = inCloud.has(k) && have.get(String(id)); if (!it || it.cloud || Math.round((Number(it.dateModified) || 0) / 1000) !== sec) continue;
    if (!moves.some(([a]) => a === k)) moves.push([k, `n:${id}`]);
    inCloud.delete(k);
  }
  if (left.size) for (const [id, sec, sha] of marks.rows()) { const i = String(id); if (left.has(i) && cloudList.find(sha) && !(best.has(i) && best.get(i)[0] >= sec)) best.set(i, [sec, sha]); }
  for (const [id, [, sha]] of best) { moves.push([`n:${id}`, `c:${sha}`]); was[id] = sha; }
  if (!moves.length) return;
  moveHearts(moves); moveTags(moves); movePairs(moves); rough.moveRough(moves);
  try { localStorage.setItem(CARRIED, JSON.stringify(was)); } catch (e) { /* private mode */ }
}
/** What is in memory now (never waits): for screens that only want to know if an item is still there. */
export const peek = () => kept || NONE;

const p2 = (n) => String(n).padStart(2, '0');
export const monthOf = (ms) => { if (!(ms > 0)) return ''; const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`; };
export const isFav = (it) => it.androidFav === true || isHearted(it) || (it.web === true && it.favorite === true);

/** The month a photo is under: 'YYYY-MM', 0.26.0 '1985' or '1980s' when only that is known, 'none'. */
const monthKey = (it) => (it.rough ? `${it.rough.y}${it.rough.m ? `-${p2(it.rough.m)}` : it.rough.dec ? 's' : ''}` : monthOf(it.date) || 'none');
/** A part of the list: type 'all' | 'image' | 'video', fav, month (monthKey), chapter (a year of Life Story: '1985', '1980s'). */
export function pick(list, { type = 'all', fav = false, month = '', chapter = '' } = {}) {
  if (type === 'all' && !fav && !month && !chapter) return list;
  return list.filter((it) => (type === 'all' || it.type === type) && (!fav || isFav(it)) && (!month || monthKey(it) === month) && (!chapter || chapterOf(it) === chapter));
}
/** Every month with photos, newest first: [{ key, count, photos, videos, cover }]. */
export function months(list) {
  const by = new Map(), days = dayNumbers(list); let last = 0, text = '';   // 0.32.0 one text for a whole month, not one for every photo
  for (let i = 0; i < list.length; i++) {
    const it = list[i], n = it.date > 0 ? Math.floor(days[i] / 100) : 0;
    if (n && n !== last) { last = n; text = `${Math.floor(n / 100)}-${p2(n % 100)}`; }
    const k = n ? text : monthKey(it);
    let m = by.get(k);
    if (!m) { m = { key: k, count: 0, photos: 0, videos: 0, cover: null }; by.set(k, m); }
    m.count++;
    if (it.type === 'video') m.videos++; else { m.photos++; if (!m.cover) m.cover = it; }
    if (!m.cover && it.type === 'video') m.late = m.late || it;
  }
  return [...by.values()].map((m) => ({ key: m.key, count: m.count, photos: m.photos, videos: m.videos, cover: m.cover || m.late || null })).sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.key < b.key ? 1 : -1));
}
