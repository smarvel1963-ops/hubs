// special-days.js - C:\MarvelApps\photohub\www\js\lib\special-days.js
// BIRTHDAYS AND HOLIDAYS BY NAME (0.23.0, Scott 12/12 "2 birthdays and holidays by name"). The holidays are worked out from the calendar
// (lib/ask-dates.js); a birthday is one you type in, on a person's page or on Events - kept on this phone only ('photohub.birthdays').
//   birthdays()                         -> [{ id, person (People's id or ''), name, m, d, y (0 = not said) }]
//   save({ id?, person, name, m, d, y }) / remove(id) / forPerson(id, name) / join(from, to, name) / unlink()
//   list()                              -> [{ key, name, icon, count, years: [2023, ...], cover }]   days with photos, the most photos first
//   items(key, year?)                   -> its photos, newest first         nameOf(ms) -> "Christmas 2023" | "Mom's birthday 2023" | ''
// A photo counts by its own date taken, nothing is guessed from what is in it. Nothing is sent anywhere.

import { newest, dayNumbers } from './timeline.js';   // 0.28.2
import { breather } from './breathe.js';
import * as library from './library.js';
import { HOLIDAYS, onHoliday } from './ask-dates.js';
import { norm } from '../native/search.js';

const KEY = 'photohub.birthdays', MIN = 3;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
let kept = null, edits = 0;
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const days = (m) => (m === 2 ? 29 : [4, 6, 9, 11].includes(m) ? 30 : 31);
const good = (b) => b && b.id && b.name && b.m >= 1 && b.m <= 12 && b.d >= 1 && b.d <= days(b.m);
export function birthdays() { if (!kept) { try { kept = (JSON.parse(localStorage.getItem(KEY)) || []).filter(good); } catch (e) { kept = []; } } return kept; }
function store() { cache = null; edits++; try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch (e) { return false; } for (const f of listeners) { try { f(); } catch (e) { /* a screen that left */ } } return true; }
/** -> its id, or '' when the day is not a day or the phone could not keep it. */
export function save({ id = '', person = '', name = '', m, d, y = 0 }) {
  const b = { id: id || `b${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, person: String(person || ''), name: String(name).trim().slice(0, 60), m: Number(m), d: Number(d), y: Number(y) >= 1850 && Number(y) <= new Date().getFullYear() ? Number(y) : 0 };
  if (!good(b)) return '';
  // the same birthday typed in twice (on Events and on their page) is one birthday
  if (!id) { const same = birthdays().find((x) => norm(x.name) === norm(b.name) && x.m === b.m && x.d === b.d && (!x.person || !b.person || x.person === b.person)); if (same) { b.id = same.id; b.person = b.person || same.person; b.y = b.y || same.y; } }
  const was = birthdays().slice();
  kept = [...was.filter((x) => x.id !== b.id), b].sort((a, c) => a.m - c.m || a.d - c.d);
  if (!store()) { kept = was; return ''; }
  return b.id;
}
export function remove(id) { kept = birthdays().filter((b) => b.id !== id); store(); }
/** The birthday of one of People's people: by its number there, or by the name (People turned off and on again starts over). */
export const forPerson = (person, name = '') => birthdays().find((b) => b.person && b.person === String(person)) || (name && birthdays().find((b) => !b.person && norm(b.name) === norm(name))) || null;
/** Two groups of one person were put together (from joins to, name = the name that stays). The one that stays keeps its own birthday; another
 *  day typed in for the other one stays on Events, without a person. */
export function join(from, to, name = '') {
  const theirs = birthdays().filter((b) => b.person === String(from)); if (!theirs.length) return;
  const own1 = kept.find((b) => b.person === String(to)) || forPerson(to, name);
  kept = kept.flatMap((b) => (b.person !== String(from) ? [b] : !own1 ? [{ ...b, person: String(to), name: name || b.name }] : b.m === own1.m && b.d === own1.d ? [] : [{ ...b, person: '' }]));
  store();
}
/** People was turned off: its numbers mean nothing any more, the birthdays you typed in stay. */
export function unlink() { if (!birthdays().some((b) => b.person)) return; kept = kept.map((b) => ({ ...b, person: '' })); store(); }
export const dayLabel = (b) => `${MONTHS[b.m - 1]} ${b.d}${b.y ? `, ${b.y}` : ''}`;
export const own = (name) => `${name}${/s$/i.test(name) ? "'" : "'s"}`;   // "Mom's", "James'"
/** Is this day that birthday? (Feb 29 is Feb 28 in a year without one) */
export function onBirthday(b, x) { const m = x.getMonth() + 1, d = x.getDate(); return (m === b.m && d === b.d) || (b.m === 2 && b.d === 29 && m === 2 && d === 28 && new Date(x.getFullYear(), 1, 29).getMonth() !== 1); }
const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
export function nameOf(ms) {
  if (!(ms > 0)) return '';
  const x = new Date(ms), y = x.getFullYear(), b = birthdays().filter((z) => onBirthday(z, x));
  if (b.length) { const age = b.length === 1 && b[0].y ? y - b[0].y : 0; return `${[...new Set(b.map((z) => own(z.name)))].join(' & ')} ${age > 0 ? `${nth(age)} ` : ''}birthday${age > 0 ? '' : ` ${y}`}`; }
  for (const [k, h] of Object.entries(HOLIDAYS)) if (onHoliday(k, ms)) return `${h.name} ${k === 'newyear' && x.getMonth() === 11 ? y + 1 : y}`;
  return '';
}

let cache = null;   // { list, edits, by }: worked out again as soon as the library or a birthday is another one
async function work() {
  const all = (await library.load()).list, now = edits;
  if (cache && cache.list === all && cache.edits === now) return cache.by;
  const by = new Map(), seen = new Map(), days = dayNumbers(all), rest = breather();
  const put = (k, it, y) => { if (!by.has(k)) by.set(k, []); by.get(k).push({ it, y }); };
  for (let i = 0; i < all.length; i++) {
    const it = all[i], k = days[i];
    if (!k || !(it.date > 0)) continue;   // 0.26.0 "about 1985" is no day
    if (!seen.has(k)) {
      const p = rest(); if (p) await p;   // 0.32.0
      const x = new Date(it.date), y = x.getFullYear();
      seen.set(k, [...Object.keys(HOLIDAYS).filter((h) => onHoliday(h, it.date)).map((h) => [h, h === 'newyear' && x.getMonth() === 11 ? y + 1 : y]), ...birthdays().filter((b) => onBirthday(b, x)).map((b) => [`b:${b.id}`, y])]);
    }
    for (const [h, yy] of seen.get(k)) put(h, it, yy);
  }
  cache = { list: all, edits: now, by };
  return by;
}
export async function items(key, year = 0) { return ((await work()).get(key) || []).filter((x) => !year || x.y === Number(year)).map((x) => x.it).sort(newest); }
/** The years there are photos from, the newest first (New Year's Eve counts for the new year). */
export async function years(key) { return [...new Set(((await work()).get(key) || []).map((x) => x.y))].sort((a, b) => b - a); }
export function titleOf(key) { if (HOLIDAYS[key]) return HOLIDAYS[key].name; const b = birthdays().find((x) => `b:${x.id}` === key); return b ? `${own(b.name)} birthday` : ''; }
/** Holidays with a few photos; every birthday you typed in, also without photos (so it can be changed or taken off). */
export async function list() {
  const by = await work(), one = (key, icon) => { const l = by.get(key) || []; return { key, name: titleOf(key), icon, count: l.length, years: [...new Set(l.map((x) => x.y))].sort((a, b) => b - a), cover: l.length ? l.reduce((a, b) => (b.it.type !== 'video' && b.it.date > (a && a.type !== 'video' ? a.date : 0) ? b.it : a), l[0].it) : null }; };
  return [...birthdays().map((b) => ({ ...one(`b:${b.id}`, 'cake'), birthday: b })), ...Object.keys(HOLIDAYS).map((k) => one(k, 'calendar')).filter((x) => x.count >= MIN).sort((a, b) => b.count - a.count)];
}
