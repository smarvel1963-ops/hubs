// suggest.js - C:\MarvelApps\photohub\www\js\lib\suggest.js
// FOLDER SUGGESTIONS (12/06, Scott: "we need a semi inteligent file folders") for the Photo Inbox and Unsorted Photos (screens/sort.js).
// Each group (a day + a town) may get ONE suggested folder or album with the reason in plain words. Nothing moves on its own: the person
// taps OK (or ignores it). In order, the first that fits wins:
//   1. SAME DAY  - you already put 2 or more other photos from that day in an album -> that album ("You put 3 other photos from this day
//                  in Beach 2026"). Works on the web version too.
//   2. LIKE THE PHOTOS IN AN ALBUM (phone app) - the things the phone read in these photos match what is in one of your albums (at least
//                  3 photos): a thing in MORE than half of these photos that is in half of that album's photos or more.
//   3. BUILT-IN (phone app) - more than half of the photos have writing in them (12+ words: papers, receipts, screens) -> Personal Info;
//                  people in more than half of them -> Family.
// Your own albums only (the three home folders count; the Private Vault never - it is never suggested).

import { albumList, albumName, HOME_FOLDERS } from './mine.js';
import * as search from '../native/search.js';

export const SAME_DAY_MIN = 2;
export const ALBUM_MIN = 3;
export const TEXT_WORDS = 12;
export const PROFILE_MAX = 300;   // album photos looked at per album, at most
const PEOPLE = new Set(['smile', 'selfie', 'crowd', 'team', 'baby', 'child', 'bride', 'groom', 'wedding', 'party', 'person', 'people', 'family', 'dance', 'event']);
const PERSONAL = 'hf-personal', FAMILY = 'hf-family';

const dayKey = (ms) => { const d = new Date(Number(ms) || 0); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const nameOf = (id) => albumName(id) || (HOME_FOLDERS.find((f) => f.id === id) || {}).name || '';
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** 12/06 (review): an album's photos counted by day ONCE (members as a Set; meta can hold photos taken out of the album), so a big
 *  Unsorted list with hundreds of groups and a 2,000-photo album doesn't freeze the screen. -> { members: Set, byDay: Map day -> n } */
function indexOf(a, index) {
  if (index && index.has(a)) return index.get(a);
  const members = new Set(a.members || []), byDay = new Map();
  for (const [k, m] of Object.entries(a.meta || {})) if (members.has(k) && m) { const d = dayKey(m.d); byDay.set(d, (byDay.get(d) || 0) + 1); }
  for (const [sha, m] of Object.entries(a.cmeta || {})) if ((a.cloud || {})[sha] > 0 && m) { const d = dayKey(m.d); byDay.set(d, (byDay.get(d) || 0) + 1); }
  const r = { members, byDay };
  if (index) index.set(a, r);
  return r;
}

/** Rule 1: the album holding the most OTHER photos taken on one of these photos' days (at least SAME_DAY_MIN). index: a Map kept across
 *  the groups of one screen (suggestAll) so each album is counted once. */
export function sameDay(items, albums = albumList(), index = null) {
  const days = new Set(items.map((it) => dayKey(it.fileDate ?? it.date)));   // albums know a photo by the date of its file
  let best = null;
  for (const a of albums) {
    const ix = indexOf(a, index);
    let n = 0;
    for (const d of days) n += ix.byDay.get(d) || 0;
    // these photos themselves don't count (one already in this album, on one of these days)
    for (const it of items) {
      if (it.cloud) { const m = (a.cmeta || {})[it.sha256]; if ((a.cloud || {})[it.sha256] > 0 && m && days.has(dayKey(m.d))) n--; continue; }
      const k = `n:${it.id}`, m = (a.meta || {})[k]; if (ix.members.has(k) && m && days.has(dayKey(m.d))) n--;
    }
    if (n >= SAME_DAY_MIN && (!best || n > best.n)) best = { id: a.id, name: a.name || nameOf(a.id), n };
  }
  return best ? { id: best.id, name: best.name, why: `You put ${plural(best.n, 'other photo', 'other photos')} from this day in ${best.name}` } : null;
}

/** How often each thing shows up in these photos (0-1), from what the phone read (about: Map id -> { labels, words }). */
export function thingsIn(ids, about) {
  const read = ids.map((id) => about.get(String(id))).filter(Boolean);
  const count = new Map();
  for (const a of read) for (const l of new Set(a.labels)) count.set(l, (count.get(l) || 0) + 1);
  const share = new Map();
  for (const [l, n] of count) share.set(l, n / read.length);
  return { share, read };
}

/** Rule 2: the album whose photos have the same things as these (in more than half of these, half or more of the album's). profiles: Map albumId -> share Map. */
export function likeAlbum(groupShare, profiles) {
  let best = null;
  for (const [id, prof] of profiles) {
    let score = 0; const why = [];
    for (const [l, gs] of groupShare) {
      const ps = prof.get(l) || 0;
      if (gs > 0.5 && ps >= 0.5) { score += gs * ps; why.push(l); }
    }
    if (why.length && (!best || score > best.score)) best = { id, score, why };
  }
  return best ? { id: best.id, name: nameOf(best.id), why: `Like the photos in ${nameOf(best.id)}: ${best.why.slice(0, 3).join(', ')}` } : null;
}

/** Rule 3: writing in more than half of them -> Personal Info; people in more than half -> Family. read: [{ labels, words }]. */
export function builtIn(read) {
  if (!read.length) return null;
  const half = read.length / 2;
  if (read.filter((a) => a.words >= TEXT_WORDS).length > half) return { id: PERSONAL, name: nameOf(PERSONAL), why: 'They have writing in them - papers, receipts or screens' };
  if (read.filter((a) => a.labels.some((l) => PEOPLE.has(l))).length > half) return { id: FAMILY, name: nameOf(FAMILY), why: 'There are people in them' };
  return null;
}

/** groups: [{ key, items }] -> Map key -> { id, name, why }. */
export async function suggestAll(groups) {
  const out = new Map();
  const albums = albumList();
  const left = [];
  const index = new Map();
  for (const g of groups) { const s = sameDay(g.items, albums, index); if (s) out.set(g.key, s); else left.push(g); }
  if (!left.length || !search.available()) return out;
  // what the phone read in these photos and in up to PROFILE_MAX photos of every album with ALBUM_MIN or more phone photos
  // 0.19.0: the ones only in the cloud too (the phone reads their small copies)
  const phoneIds = (a) => [...Object.entries(a.cloud || {}).filter(([, t]) => t > 0).map(([sha]) => 'c:' + sha), ...(a.members || []).filter((k) => k.startsWith('n:')).map((k) => k.slice(2))];
  const big = albums.filter((a) => phoneIds(a).length >= ALBUM_MIN);
  const ids = [...new Set([...left.flatMap((g) => g.items.map((it) => String(it.id))), ...big.flatMap((a) => phoneIds(a).slice(-PROFILE_MAX))])];
  const about = await search.about(ids);
  if (!about.size) return out;
  const profiles = new Map();
  for (const a of big) { const t = thingsIn(phoneIds(a).slice(-PROFILE_MAX), about); if (t.read.length >= ALBUM_MIN) profiles.set(a.id, t.share); }
  for (const g of left) {
    const t = thingsIn(g.items.map((it) => it.id), about);
    if (!t.read.length) continue;
    const s = likeAlbum(t.share, profiles) || builtIn(t.read);
    if (s) out.set(g.key, s);
  }
  return out;
}
