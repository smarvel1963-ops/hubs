// timeline.js - C:\MarvelApps\photohub\www\js\lib\timeline.js
// Pure helpers for the Photos timeline and the storage numbers (no DOM, so the tests run them in Node).
// Days are the phone's LOCAL calendar days.

const MS_DAY = 24 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Is there a date to go by? (A year before 1970 is a number below 0; a photo without a date has 0. rough: lib/rough.js) */
export const hasDate = (it) => !!it.rough || it.date > 0;
const digit = (c) => c > 47 && c < 58;
/** Two names without their endings: small and big letters the same, a number in it as a number (9 before 10). (Written out: the browser's own way
 *  to do this took a phone seconds on a library where many photos have the same time.) */
function byName(x, y) {
  const ex = x.lastIndexOf('.') > 0 ? x.lastIndexOf('.') : x.length, ey = y.lastIndexOf('.') > 0 ? y.lastIndexOf('.') : y.length;
  let i = 0, j = 0;
  while (i < ex && j < ey) {
    let c = x.charCodeAt(i), d = y.charCodeAt(j);
    const nc = digit(c), nd = digit(d);
    if (nc && nd) {
      while (i < ex && x.charCodeAt(i) === 48) i++;
      while (j < ey && y.charCodeAt(j) === 48) j++;
      let a = i, b = j;
      while (i < ex && digit(x.charCodeAt(i))) i++;
      while (j < ey && digit(y.charCodeAt(j))) j++;
      if (i - a !== j - b) return (i - a) - (j - b);
      for (; a < i; a++, b++) { const n = x.charCodeAt(a) - y.charCodeAt(b); if (n) return n; }
      continue;
    }
    if (nc !== nd) return nc ? -1 : 1;
    if (c > 64 && c < 91) c += 32;
    if (d > 64 && d < 91) d += 32;
    if (c !== d) return c - d;
    i++; j++;
  }
  return (ex - i) - (ey - j) || (x < y ? -1 : x > y ? 1 : 0);   // "IMG_12" before "IMG_12 fixed"
}
/** 0.28.2 THE ORDER OF EVERY LIST OF PHOTOS (Scott 12/15: "from most recent to oldest", in every album and folder): the newest first, the ones
 *  without a date last. Photos of the very same moment - a burst, or files that were copied together and have only the copy's time - go by their
 *  name, the highest number first (a camera counts up: IMG_0012 was taken after IMG_0011). Before, those stood in no order at all. */
export function newest(a, b) {
  const x = hasDate(a), y = hasDate(b);
  return (x && y ? b.date - a.date : (y ? 1 : 0) - (x ? 1 : 0)) || byName(String(b.name || ''), String(a.name || '')) || byName(String(b.id ?? ''), String(a.id ?? ''));
}

/** 0.32.0 The day of every photo of a list as one number (20231225; 0 = no day: no date, or only a rough one), worked out once for each list. Home,
 *  Events, Memories, the holidays and Life Story all ask for it, and making a date out of 100,000 photos each time took a phone seconds.
 *  (Photos of one day stand next to each other, so most are answered by the day before them.) */
const dayLists = new WeakMap();
/** Which days the phone's clock makes now. (After a flight the phone has another time zone and the same photo can be on another day: library.js makes a new list then.) */
export const zoneNow = () => `${new Date().getTimezoneOffset()} ${new Date(2026, 0, 1).getTimezoneOffset()} ${new Date(2026, 6, 1).getTimezoneOffset()}`;
export function dayNumbers(list) {
  const had = dayLists.get(list); if (had && had.length === list.length) return had;
  const out = new Int32Array(list.length); let from = 1, to = 0, n = 0;
  for (let i = 0; i < list.length; i++) {
    const it = list[i], ms = it.date; if (it.rough || !ms || !Number.isFinite(ms)) continue;
    if (!(ms >= from && ms < to)) {
      const d = new Date(ms), y = d.getFullYear(), m = d.getMonth(), k = d.getDate(); if (!Number.isFinite(y)) continue;
      n = y * 10000 + (m + 1) * 100 + k; from = new Date(y, m, k).getTime(); to = new Date(y, m, k + 1).getTime();
    }
    out[i] = n;
  }
  dayLists.set(list, out);
  return out;
}

function pad(n) {
  return String(n).padStart(2, '0');
}
/** 20231225 -> '2023-12-25' */
export const dayText = (n) => `${Math.floor(n / 10000)}-${pad(Math.floor(n / 100) % 100)}-${pad(n % 100)}`;

export function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function startOfDay(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** "Today", "Yesterday", "Wed, Nov 18" (this year), "Mar 3, 2025" (other years). */
export function formatDayLabel(ms, nowMs = Date.now()) {
  if (!Number.isFinite(ms) || ms <= 0) return 'Unknown date';
  const diffDays = Math.round((startOfDay(nowMs) - startOfDay(ms)) / MS_DAY);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  const d = new Date(ms);
  if (d.getFullYear() === new Date(nowMs).getFullYear()) return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/**
 * Group items (each with .date in ms) into days, newest day first, newest item first inside a day.
 * Items with no usable date go in one "Unknown date" group at the end.
 */
export function groupByDay(items, nowMs = Date.now()) {
  const groups = new Map();
  const unknown = [];
  for (const it of items || []) {
    if (!it.rough && (!Number.isFinite(it.date) || it.date <= 0)) { unknown.push(it); continue; }   // "about 1951" is a number below 0
    // 0.26.0 a rough date (lib/rough.js) is no day: "About 1985" is a group of its own, in the middle of its time
    const key = it.rough ? `~${it.rough.label}` : dayKey(it.date);
    if (!groups.has(key)) groups.set(key, { key, label: it.rough ? it.rough.label : formatDayLabel(it.date, nowMs), start: startOfDay(it.date), items: [] });
    groups.get(key).items.push(it);
  }
  const out = [...groups.values()].sort((a, b) => b.start - a.start);
  for (const g of out) g.items.sort((a, b) => b.date - a.date);
  if (unknown.length) out.push({ key: 'unknown', label: 'Unknown date', start: 0, items: unknown });
  return out;
}

/** Append a new page of items to existing groups (keeps day headers unique while scrolling). */
export function mergeIntoGroups(groups, newItems, nowMs = Date.now()) {
  const all = [];
  for (const g of groups || []) all.push(...g.items);
  all.push(...(newItems || []));
  return groupByDay(all, nowMs);
}

/** 1536 -> "1.5 KB". null/undefined/NaN -> "--" (we never show a made-up number). */
export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '--';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

export function formatCount(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '--';
  return n.toLocaleString('en-US');
}

/** 65000 -> "1:05", 3725000 -> "1:02:05". */
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Share of a quota used, 0..1, or null when we have no real number yet. */
export function usedFraction(usedBytes, quotaBytes) {
  if (!Number.isFinite(usedBytes) || !Number.isFinite(quotaBytes) || quotaBytes <= 0) return null;
  return Math.min(1, Math.max(0, usedBytes / quotaBytes));
}
