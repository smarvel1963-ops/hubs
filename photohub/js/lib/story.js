// story.js - C:\MarvelApps\photohub\www\js\lib\story.js
// 0.26.0 LIFE STORY (Scott 12/12, step 4 item 9): a chapter for every year there are photos from, the oldest first, with that year's best photos.
// Worked out from the photos' own dates (and the rough ones you gave old scans, lib/rough.js) - no AI, nothing sent anywhere. A title and a few
// words of your own for a year are kept on this phone only: 'photohub.story' = { '1985': { t: title, w: words } }.

import { dayNumbers, dayText } from './timeline.js';   // 0.32.0

const KEY = 'photohub.story';
const clean = (s, n) => String(s || '').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } };
let own = read();
export const ownOf = (key) => { const o = own[key]; return { t: clean(o && o.t, 80), w: clean(o && o.w, 2000) }; };
export function setOwn(key, { t, w }) {
  const was = own, o = { t: clean(t, 80), w: clean(w, 2000) };
  own = { ...own }; if (o.t || o.w) own[key] = o; else delete own[key];
  try { localStorage.setItem(KEY, JSON.stringify(own)); return true; } catch (e) { own = was; return false; }
}

const DAY = 86400000;
/** A clock that was never set: January 1 of 1970 or 1980 (a day around it for time zones), or a year that has not come yet. */
export function unset(ms) {
  if (!(ms > 0)) return true;
  if (ms < 2 * DAY) return true;
  const d = new Date(ms), y = d.getFullYear();
  return (y === 1980 && d.getMonth() === 0 && d.getDate() === 1) || (y === 1979 && d.getMonth() === 11 && d.getDate() === 31) || y > new Date().getFullYear();
}
/** The chapter of a photo: '1985', '1980s' (only the decade is known) or '' (no date to go by). */
export function chapterOf(it) {
  if (it.rough) return it.rough.dec ? `${it.rough.y}s` : String(it.rough.y);
  return unset(it.date) ? '' : String(new Date(it.date).getFullYear());
}
/** "The 1980s" comes before 1980; else by the year. */
const order = (a, b) => parseInt(a, 10) - parseInt(b, 10) || (b.endsWith('s') ? 1 : 0) - (a.endsWith('s') ? 1 : 0);
/** -> { list: [{ key, photos, videos, items }] the oldest first, none: how many photos have no date to go by } */
export function chapters(items) {
  const by = new Map(), days = dayNumbers(items); let none = 0, last = 0, year = '';
  for (let i = 0; i < items.length; i++) {
    const it = items[i], n = days[i];
    if (n !== last) { last = n; year = n ? chapterOf(it) : ''; }   // 0.32.0 the photos of one day are in one chapter: asked once a day
    const k = n ? year : chapterOf(it); if (!k) { none++; continue; }
    let c = by.get(k); if (!c) { c = { key: k, photos: 0, videos: 0, items: [] }; by.set(k, c); }
    if (it.type === 'video') c.videos++; else c.photos++;
    c.items.push(it);
  }
  return { list: [...by.values()].sort((a, b) => order(a.key, b.key)), none };
}

// not a picture of your life: a screenshot, or something tiny
const NOT = /screen[ _-]?shot|screen[ _-]?record|screenshots/i;
const shots = new Map();   // 0.32.0 a folder's name is looked at once, not once for every photo in it
const isShots = (b) => { if (!b) return false; let v = shots.get(b); if (v === undefined) { if (shots.size > 2000) shots.clear(); v = NOT.test(b); shots.set(b, v); } return v; };
export const pictured = (it) => it.type !== 'video' && !isShots(it.bucketName) && !(it.width > 0 && it.height > 0 && it.width * it.height < 160000) && !NOT.test(it.name || '');
/**
 * Up to n photos that show the year: hearted ones first, then days with a name and days with many photos, spread over the months. Of a day the
 * photo from its middle (the first one is often a test). Always the same ones for the same photos, the oldest first.
 * loved(it), not(it) -> true / false (not = papers: only with a heart); named = Set of 'YYYY-MM-DD'.
 */
export function highlights(items, n = 24, { loved = () => false, not = () => false, named = new Set() } = {}) {
  const days = new Map(), num = dayNumbers(items);
  for (let i = 0; i < items.length; i++) {
    const it = items[i]; if (!pictured(it) || (not(it) && !loved(it))) continue;
    const id = num[i] || (it.rough ? `r${it.rough.label}` : '');   // 0.32.0 a day by its number; its text only once a day
    let g = days.get(id); if (!g) { g = { k: num[i] ? dayText(num[i]) : id, m: num[i] ? Math.floor(num[i] / 100) % 100 - 1 : new Date(it.date).getMonth() || 0, items: [] }; days.set(id, g); }
    g.items.push(it);
  }
  const months = Array.from({ length: 12 }, () => []);
  for (const g of days.values()) {
    g.items.sort((a, b) => a.date - b.date || (String(a.id) < String(b.id) ? -1 : 1));
    const hearts = g.items.filter(loved), rest = g.items.filter((x) => !hearts.includes(x)), l = rest.length;
    // the middle, then a quarter and three quarters, then everything else in order
    const first = [...new Set([l >> 1, l >> 2, (l * 3) >> 2].filter((i) => i < l))];
    g.pick = [...hearts, ...first.map((i) => rest[i]), ...rest.filter((x, i) => !first.includes(i))];
    g.score = (hearts.length ? 1e6 : 0) + (named.has(g.k) ? 1e5 : 0) + g.items.length;
    months[g.m].push(g);
  }
  for (const m of months) m.sort((a, b) => b.score - a.score || (a.k < b.k ? -1 : 1));
  const line = [];
  for (let i = 0, more = true; more; i++) { more = false; for (const m of months) if (m[i]) { line.push(m[i]); more = true; } }
  const out = [];
  for (let r = 0, more = true; more && out.length < n; r++) { more = false; for (const g of line) if (g.pick[r] && out.length < n) { out.push(g.pick[r]); more = true; } }
  return out.sort((a, b) => a.date - b.date || (String(a.id) < String(b.id) ? -1 : 1));
}
