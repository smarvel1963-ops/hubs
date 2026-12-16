// sort.js - C:\MarvelApps\photohub\www\js\lib\sort.js
// PHOTO INBOX + TO SORT (11/25). Scott: "after a week any non labeld pic goes to proper album on cloud", "if a pic is left untouched it
// sould got to sorting folder along with all other albums availble", "maybe grouped by date and locations", then "all photos when taken or
// arrive through texts should go to are called photo inbox not just in any random folder unless assigned" and "should also have warning
// if in box is going to empty to cloud on such and such date".
//   UNASSIGNED = not in any album or home folder, not hearted, not tagged (wherever the phone put it - camera, texts, downloads).
//   PHOTO INBOX = unassigned photos from the last INBOX_DAYS (a week). Each one LEAVES the Inbox on leavesOn() = its date + a week.
//   UNSORTED PHOTOS (was "To Sort"; Scott: "the folder on cloud everything non sorted goes to should be unsorted photos label")
//               = unassigned photos older than that (kept in your cloud backup when Cloud Backup is on; Free Up Phone Space can then
//                 clear them from the phone - Android always asks first, nothing leaves the phone on its own).
// Grouped by day and town; one tap (hold a photo, or "Send all") puts them in Family, Personal Info, Cool Stuff or any album.
// Worked out here on the phone (or in the browser for the web version); nothing is sent anywhere.
// 0.19.0 ONE LIBRARY (Scott 12/12): Unsorted also has the photos that are only in your cloud backup and not in any album, folder, heart or
// tag (the Inbox stays this phone's new photos). A photo in one of your cloud folders (lib/folder-index.js) counts as sorted.

import * as library from './library.js';
import * as folderIndex from './folder-index.js';
import * as placeSync from './place-sync.js';
import { shaOf } from './album-sync.js';
import { isHearted, albumsWith, inAlbums, onAlbumsEdited, sigOf } from './mine.js';
import { tagsOf, taggedKeys } from './tags.js';
import { breather } from './breathe.js';
import * as places from './places.js';
import { formatDayLabel } from './timeline.js';
import { fileDate } from './rough.js';

export const SORT_AFTER_DAYS = 7;
export const INBOX_DAYS = SORT_AFTER_DAYS;
export const MAX_SHOWN = 3000;   // the newest 3,000 at a time (the rest come up as these get sorted)
const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** When the photo came to this phone - the camera, a text, a download (the phone's "date added"; the web version: the file's date).
 *  A photo texted to you today with an old "taken" date still arrives today, so it starts in the Inbox. */
export const arrived = (i) => Number(i && i.dateAdded) || (i && fileDate(i)) || 0;   // 0.26.0 the file's own date, not a rough one

/** Not put anywhere by you (album / folder / heart / tag). */
export function unassigned(i) {
  if (!i || (!i.cloud && !(fileDate(i) > 0))) return false;
  return !i.favorite && !isHearted(i) && !albumsWith(i).length && !tagsOf(i).length && !folderIndex.peek().all.has(shaOf(i) || '');
}
const isNew = (i, now) => !i.cloud && now - arrived(i) < INBOX_DAYS * DAY;
/** In the Photo Inbox: unassigned, on this phone and less than a week old. */
export function inInbox(i, now = Date.now()) { return isNew(i, now) && unassigned(i); }
/** In To Sort: unassigned and a week old or more (or only in the cloud). */
export function untouched(i, now = Date.now()) { return !isNew(i, now) && unassigned(i); }
/** When a photo leaves the Inbox for To Sort. */
export const leavesOn = (i) => arrived(i) + INBOX_DAYS * DAY;
/** "Wed, Dec 2" */
export function shortDay(ms) { const d = new Date(ms); return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`; }

const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

const within = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((ok) => setTimeout(() => ok(null), ms))]);
/** The whole library once (the same rules as unassigned() above, with the albums and folders worked out one time, not per photo). */
async function scan(inbox) {
  const now = Date.now(), { list } = await library.load();
  if (!inbox) await within(folderIndex.load(), 8000);   // which cloud photos are in a folder (kept on the phone; only changed ones are read)
  const inAlbum = inAlbums(), folders = folderIndex.peek().all, tagged = new Set(taggedKeys()), out = [], rest = breather();
  for (let n = 0; n < list.length; n++) {
    if ((n & 511) === 0) { const p = rest(); if (p) await p; }   // 0.32.0 in small pieces: Home counts these while you look
    const i = list[n];
    if (isNew(i, now) !== inbox || (!i.cloud && !(fileDate(i) > 0)) || i.favorite || isHearted(i) || inAlbum(i) || (tagged.size && tagged.has(sigOf(i)))) continue;
    if (folders.size && folders.has(shaOf(i) || '')) continue;
    out.push(i);
  }
  return out.sort((a, b) => arrived(b) - arrived(a));
}

/** To Sort, newest first: { items, more, total } (more = there are more than MAX_SHOWN). from (0.20.0): how many of the newest to pass over. */
export async function untouchedItems(max = MAX_SHOWN, from = 0) {
  const out = await scan(false);
  return { items: out.slice(from, from + max), more: out.length > from + max, total: out.length };
}
/** The Photo Inbox, newest arrival first: { items, more, total }. */
export async function inboxItems(max = MAX_SHOWN) {
  const out = await scan(true);
  return { items: out.slice(0, max), more: out.length > max, total: out.length };
}

/** The next time photos leave the Inbox: { at, n, total } - the earliest leaving day and how many leave that day (null when empty). */
export function nextLeave(items) {
  if (!items.length) return null;
  let first = Infinity; for (const i of items) { const t = leavesOn(i); if (t < first) first = t; }   // 0.32.0 not Math.min(...): that stops at about 125,000
  const k = dayKey(first);
  return { at: first, n: items.filter((i) => dayKey(leavesOn(i)) === k).length, total: items.length };
}
/** "3 photos leave your Inbox for Unsorted Photos in the cloud on Wed, Dec 2" (toCloud: Cloud Backup is on). */
export function leaveText(next, toCloud) {
  if (!next) return '';
  const when = dayKey(next.at) === dayKey(Date.now()) ? 'today' : dayKey(next.at) === dayKey(Date.now() + DAY) ? 'tomorrow' : `on ${shortDay(next.at)}`;
  return `${next.n} ${next.n === 1 ? 'photo leaves' : 'photos leave'} your Inbox for Unsorted Photos${toCloud ? ' in the cloud' : ''} ${when}`;
}

/** Groups by day and town: [{ key, day, place, label, start, items }], newest first. Photos with no location group by day alone. */
export async function groups(items) {
  const town = new Map();
  try { for (const x of await places.locatedItems()) town.set(String(x.item.id), x.l); } catch (e) { /* no places yet: by day only */ }
  if (items.some((i) => i.cloud)) for (const x of (await within(placeSync.cloudLocated(), 4000)) || []) town.set(String(x.item.id), x.l);
  const by = new Map();
  for (const it of items) {
    const place = town.get(String(it.id)) || '';
    const when = arrived(it);   // grouped by the day it came to the phone
    const key = `${dayKey(when)}|${place}`;
    let g = by.get(key);
    if (!g) { g = { key, day: formatDayLabel(when), place, start: when, items: [] }; by.set(key, g); }
    g.items.push(it);
    if (when > g.start) g.start = when;
  }
  return [...by.values()].sort((a, b) => b.start - a.start).map((g) => ({ ...g, label: g.place ? `${g.day} · ${g.place}` : g.day }));
}

const cache = {}; let forgot = 0;
async function cached(key, fn) {
  if (cache[key] && Date.now() - cache[key].at < 60000) return cache[key].v;
  const was = forgot, v = await fn();
  if (was === forgot) cache[key] = { at: Date.now(), v };   // 0.32.0 something went to an album while it counted: not kept, the next one counts again
  return v;
}
/** How many wait in To Sort (Home / the Inbox link) - counted at most once a minute. -> { n, more } (0.19.0: n is all of them) */
export function count() { return cached('sort', async () => ({ n: (await untouchedItems(0)).total, more: false })); }
/** The Photo Inbox for Home: { n, more, next } - counted at most once a minute. */
export function inboxCount() { return cached('inbox', async () => { const r = await inboxItems(Infinity); return { n: r.total, more: false, next: nextLeave(r.items) }; }); }
export function forgetCount() { forgot++; for (const k of Object.keys(cache)) delete cache[k]; }
onAlbumsEdited(forgetCount); library.onChange(forgetCount);   // 0.20.0: Home and the Organizer always say the same number
