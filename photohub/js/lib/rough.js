// rough.js - C:\MarvelApps\photohub\www\js\lib\rough.js
// 0.26.0 A ROUGH DATE FOR AN OLD PHOTO (Scott 12/12, step 4): a scan of a 1985 print says the day it was scanned. Here the person says "about 1985",
// "about June 1985" or "the 1980s". Only the photo's key and those few letters are kept, on this phone; the photo's file is never changed and
// nothing is sent. The library (lib/library.js) then puts the photo in that year. A rough date is never used as a real day: On This Day, Events,
// birthdays and holidays leave these photos out, and the search only finds them for a stretch of time that covers all of it.
//   'photohub.rough' = { photo key (lib/mine.js sigOf): '1985' | '1985-06' | '1980s' }

import { sigOf } from './mine.js';
import { formatDayLabel, newest } from './timeline.js';

const KEY = 'photohub.rough', MAX = 20000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const thisYear = () => new Date().getFullYear();

/** '1985' -> { y: 1985, m: 0, dec: false }, '1985-06', '1980s'; null when it is none of these. */
export function parse(v) {
  const x = /^(\d{4})(?:-(\d\d)|(s))?$/.exec(String(v || '')); if (!x) return null;
  const y = Number(x[1]), m = Number(x[2] || 0);
  if (y < 1840 || y > thisYear() || m > 12 || (x[2] && !m) || (x[3] && y % 10)) return null;
  return { y, m, dec: !!x[3] };
}
export const codeOf = (r) => (r.dec ? `${r.y - (r.y % 10)}s` : r.m ? `${r.y}-${String(r.m).padStart(2, '0')}` : String(r.y));
export const labelOf = (r) => (r.dec ? `The ${r.y}s` : `About ${r.m ? `${MONTHS[r.m - 1]} ` : ''}${r.y}`);
/** The time it could be from: [from, to). */
export const spanOf = (r) => (r.dec ? [new Date(r.y, 0, 1).getTime(), new Date(r.y + 10, 0, 1).getTime()] : r.m ? [new Date(r.y, r.m - 1, 1).getTime(), new Date(r.y, r.m, 1).getTime()] : [new Date(r.y, 0, 1).getTime(), new Date(r.y + 1, 0, 1).getTime()]);
/** Where it goes in the line of photos: the middle of that time, never later than this morning (this month, this year): the same all day, so a list does not look changed. */
export const dateOf = (r) => { const [a, b] = spanOf(r); return Math.max(a, Math.min(new Date().setHours(0, 0, 0, 0), Math.round((a + b) / 2))); };
export { hasDate, newest } from './timeline.js';   // 0.28.2 the one order of every list of photos

const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return new Map(Object.entries(v && typeof v === 'object' ? v : {}).filter(([, c]) => parse(c))); } catch (e) { return new Map(); } };
let map = read(), n = 0;
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
/** Goes up with every change (lib/library.js makes its list again). */
export const version = () => n;
function store() {
  try { if (map.size) localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(map))); else localStorage.removeItem(KEY); } catch (e) { return false; }
  n++; for (const f of listeners) { try { f(); } catch (e) { /* a screen that left */ } }
  return true;
}
export const count = () => map.size;
export const roughKeys = () => [...map.keys()];
/** 0.28.2 A photo that is on this phone and in the cloud is one photo: opened from a cloud folder it has the year it was given on the phone, and the
 *  other way round. fn(sha256) -> the keys of the phone photos it is (lib/library.js knows). */
let phoneKeys = () => [];
export function setPhoneKeys(fn) { phoneKeys = fn; }
/** The key a photo's year is kept under. */
function keyOf(it) {
  const k = sigOf(it);
  return !it.cloud || !map.size || map.has(k) ? k : phoneKeys(it.sha256).find((x) => map.has(x)) || k;
}
/** The rough date of a photo, or null. */
export function roughOf(it) { if (!it || !map.size) return null; const c = map.get(keyOf(it)); return c ? parse(c) : null; }
/** "About 1985", or the day like everywhere else. */
export const dayOf = (it) => { const r = roughOf(it); return r ? labelOf(r) : formatDayLabel(fileDate(it)); };
/** The date the photo's own file says (also when the library shows it under a rough one). */
export const fileDate = (it) => Number(it.fileDate ?? it.date) || 0;

/** Photos with a rough date as copies that stand in that year ({ date, fileDate, rough }); the others as they are. (Copies made before are fine too.) */
export function apply(items) {
  if (!map.size && !items.some((it) => it.rough)) return items;
  return items.map((it) => {
    const r = roughOf(it); if (r) return { ...it, fileDate: fileDate(it), date: dateOf(r), rough: { ...r, label: labelOf(r) } };
    if (!it.rough) return it;
    const { rough, fileDate: own, ...x } = it; return { ...x, date: own };   // the rough date was taken off since
  });
}
/** The same for a list that did not come from the library (an album, a folder, a person): in the order of their years. */
export const inYears = (items) => (items.some((it) => it.rough || roughOf(it)) ? apply(items).sort(newest) : items);
let many = false;
/** Why set() kept nothing, in plain words. */
export const whyNot = () => (many ? `Photo Hub can keep ${MAX.toLocaleString('en-US')} rough dates, and this would be more.` : 'Your phone could not keep it - is its storage full?');
/** r = { y, m, dec } or null (take it off). -> undo(), or null when nothing was kept (whyNot() says why). */
export function set(items, r) {
  many = false;
  const code = r ? codeOf(r) : ''; if (r && !parse(code)) return null;
  const was = new Map(map), keys = [...new Set((items || []).filter(Boolean).map(keyOf))]; if (!keys.length) return null;
  for (const k of keys) { movedTo.delete(k); if (code) map.set(k, code); else map.delete(k); }
  many = !!code && map.size > MAX;
  if (many || !store()) { map = was; return null; }
  return () => { const now = new Map(map); for (const k of keys) { let at = k; while (movedTo.has(at)) at = movedTo.get(at); if (was.has(k)) map.set(at, was.get(k)); else map.delete(at); } if (!store()) map = now; };
}
/** A new copy of a photo (Fix) belongs in the same year. */
export function copyTo(from, to) { const r = to && roughOf(from); if (r) set([to], r); }
/** [[from key, to key]]: goes along when a photo's cloud copy takes over, and back (lib/library.js). */
export function moveRough(moves) { let c = 0; for (const [a, b] of moves) if (a !== b && map.has(a)) { const v = map.get(a); map.delete(a); if (!map.has(b)) map.set(b, v); movedTo.delete(b); movedTo.set(a, b); c++; } if (c) store(); }
const movedTo = new Map();   // 0.28.2 where a year went this visit: Undo finds it there

/** Can a search date (lib/ask-dates.js) be about this rough date? Only when it covers all of it: "1985" and "before 1990" yes, "June 3" no. */
export function inDate(d, r) {
  if (d.to !== undefined) { const [a, b] = spanOf(r); return (!d.from || d.from <= a) && d.to >= b; }   // from 0 = "before 1990": from the beginning, also before 1970
  return !!(r.m && !d.md && !d.day && d.months && d.months.includes(r.m));
}

// ---------------------------------------------------------------- a year in a name
// words a camera, a phone or a scanner puts in front of its own numbers: "IMG_1985" is picture 1,985
const MACHINE = /^(img|image|images|dsc|dscn|dscf|dsci|pxl|mvi|mov|vid|video|photo|photos|pic|pict|pics|picture|scan|scans|scanned|scanner|screenshot|screen|shot|received|resized|copy|edited|fixed|before|after|file|snapchat|fb|dji|gopr|gopro|sam|sany|hpim|kodak|canon|nikon|sony|samsung|jpeg|jpg|png|heic|whatsapp|signal|collage|panorama|pano|burst|wp|untitled|new|folder|page|doc|document|temp|thumb|thumbnail|original)$/;
/** A year in the name of an album, a folder or (file = true) the photo itself -> { y, m: 0, dec } or null. Two different years = null. */
export function yearIn(name, { file = false } = {}) {
  const s = ` ${String(name || '').replace(/\.[a-z0-9]{2,5}$/i, (x) => (file ? ' ' : x))} `;
  if (file && !(s.match(/[a-z]{3,}/gi) || []).some((w) => !MACHINE.test(w.toLowerCase()))) return null;
  const decs = new Set(), years = new Set();
  for (const x of s.matchAll(/(?:^|[^a-z0-9])(?:(1[89]\d|20\d)0|'?([3-9])0)'?s(?![a-z0-9])/gi)) decs.add(x[1] ? Number(x[1]) * 10 : 1900 + Number(x[2]) * 10);
  for (const x of s.matchAll(/(?:^|[^a-z0-9])(1[89]\d\d|20\d\d)(?![a-z0-9])/gi)) years.add(Number(x[1]));
  const ok = (y) => y >= 1840 && y <= thisYear();
  if (years.size === 1 && !decs.size) { const [y] = years; return ok(y) ? { y, m: 0, dec: false } : null; }
  if (decs.size === 1 && [...years].every((y) => y - (y % 10) === [...decs][0])) { const [y] = decs; return ok(y) ? { y, m: 0, dec: true } : null; }
  if (years.size > 1 && !decs.size) { const d = new Set([...years].map((y) => y - (y % 10))); if (d.size === 1 && ok([...d][0])) return { y: [...d][0], m: 0, dec: true }; }
  return null;
}
/** Is the date in the file clearly later than that (a scan), or is there no date at all? */
export function tooNew(it, r) { const d = fileDate(it); return !(d > 0) || new Date(d).getFullYear() >= (r.dec ? r.y + 10 : r.y) + 2; }
const NO = 'photohub.roughNo';   // names the person said no to
const noes = () => { try { const v = JSON.parse(localStorage.getItem(NO)); return new Set(Array.isArray(v) ? v : []); } catch (e) { return new Set(); } };
export function sayNo(key) { const s = noes(); s.add(key); try { localStorage.setItem(NO, JSON.stringify([...s].slice(-500))); } catch (e) { /* asked again next time */ } }
/**
 * Photos that stand under a much later year than a name of theirs says: [{ key, name, r, items }], the biggest group first.
 * namesOf(it) -> [album / folder names]. Nothing is changed here: the person says yes or no to each group.
 */
export function guesses(items, namesOf) {
  const no = noes(), by = new Map(), memo = new Map();
  const yearOf = (nm) => { if (!memo.has(nm)) memo.set(nm, yearIn(nm)); return memo.get(nm); };
  for (const it of items) {
    if (it.rough || roughOf(it)) continue;
    let name = '', r = null;
    for (const nm of namesOf(it) || []) { const y = yearOf(nm); if (y && tooNew(it, y)) { name = nm; r = y; break; } }
    if (!r) { const y = /\d{4}|\d0'?s/.test(it.name || '') ? yearIn(it.name, { file: true }) : null; if (y && tooNew(it, y)) { name = `Photos with ${y.dec ? `${y.y}s` : y.y} in their name`; r = y; } }
    if (!r) continue;
    const key = `${name}|${codeOf(r)}`; if (no.has(key)) continue;
    let g = by.get(key); if (!g) { g = { key, name, r, items: [] }; by.set(key, g); }
    g.items.push(it);
  }
  return [...by.values()].sort((a, b) => b.items.length - a.items.length || (a.key < b.key ? -1 : 1));
}
