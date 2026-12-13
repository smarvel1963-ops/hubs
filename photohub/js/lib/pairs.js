// pairs.js - C:\MarvelApps\photohub\www\js\lib\pairs.js
// 0.25.0 BEFORE & AFTER (Scott 12/12, step 4 item 6): two photos of yours that belong together - the yard, a car, a kitchen - with one slider
// between them (screens/pairs.js). Only the two photos' keys and the name are kept, on this phone; the photos stay where they are and are never
// changed. A photo in a pair counts as kept: Clean Up lists and Duplicate Cleanup leave it alone.
//   'photohub.pairs' = [{ id, a: before, b: after, fa, fb, name, at }]   a / b = the photo's key (lib/mine.js sigOf), fa / fb = its size and name:
//   a photo picked in a browser that is only in the cloud later on is still found

import { sigOf } from './mine.js';

const KEY = 'photohub.pairs', MAX = 300;
const ok = (p) => p && typeof p.id === 'string' && typeof p.a === 'string' && typeof p.b === 'string' && p.a !== p.b;
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v.filter(ok) : []; } catch (e) { return []; } };
let pairs = read(), cut = '';
function save() { try { localStorage.setItem(KEY, JSON.stringify(pairs)); return true; } catch (e) { return false; } }
const fileOf = (it) => (it.size > 0 && it.name ? `${it.size}|${it.name}` : '');
export const clean = (n) => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 60);

export const list = () => [...pairs].sort((x, y) => y.at - x.at);
export const get = (id) => pairs.find((p) => p.id === id) || null;
/** Why the last add gave nothing: 'same' (one photo twice), 'full', 'video', '' */
export const why = () => cut;
/** Two photos -> a new pair, the older one first. The same two again = the pair that is there. */
export function add(x, y, name = '') {
  cut = '';
  if (!x || !y || x.type === 'video' || y.type === 'video') { cut = 'video'; return null; }
  const [a, b] = (Number(x.date) || 0) <= (Number(y.date) || 0) ? [x, y] : [y, x], ka = sigOf(a), kb = sigOf(b);
  if (ka === kb) { cut = 'same'; return null; }
  const had = pairs.find((p) => (p.a === ka && p.b === kb) || (p.a === kb && p.b === ka));
  if (had) return had;
  if (pairs.length >= MAX) { cut = 'full'; return null; }
  let id; do { id = `p${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`; } while (get(id));
  const p = { id, a: ka, b: kb, fa: fileOf(a), fb: fileOf(b), name: clean(name), at: Date.now() };
  pairs.push(p);
  if (!save()) { pairs.pop(); cut = 'full'; return null; }
  return p;
}
const turned = (p) => { [p.a, p.b, p.fa, p.fb] = [p.b, p.a, p.fb, p.fa]; };
/** swap, rename: null = the phone could not keep it, and then nothing changed. */
export function swap(id) { const p = get(id); if (!p) return null; turned(p); if (!save()) { turned(p); return null; } return p; }
export function rename(id, name) { const p = get(id); if (!p) return null; const was = p.name; p.name = clean(name); if (!save()) { p.name = was; return null; } return p; }
/** Takes the pair apart (the photos stay). -> undo(), or null when the phone could not keep that */
export function drop(id) { const p = get(id); if (!p) return () => {}; const was = pairs; pairs = pairs.filter((x) => x !== p); if (!save()) { pairs = was; return null; } return () => { if (!get(id)) { pairs.push(p); save(); } }; }
/** Every photo in a pair (their keys): kept, like one in an album. */
export function pairKeys() { return [...new Set(pairs.flatMap((p) => [p.a, p.b]))]; }
/** [[from key, to key]]: a pair goes along when a photo's cloud copy takes over, and back (lib/library.js). */
export function movePairs(moves) {
  const to = new Map(moves); let n = 0;
  for (const p of pairs) for (const k of ['a', 'b']) if (to.has(p[k])) { p[k] = to.get(p[k]); n++; }
  if (n) { pairs = pairs.filter((p) => p.a !== p.b); save(); }
}
/** Photos by their key. rows = what the backup knows ([phone id, version, sha256]): a pair made with a cloud photo still works once that photo is
 *  back on the phone, or was picked here too. find(sha256) = the cloud's own list: the library leaves a cloud photo out when the same file is here. */
export function index(items, rows = [], find = null) {
  const m = new Map(items.map((it) => [sigOf(it), it])), byId = new Map(items.map((it) => [String(it.id), it]));
  for (const it of items) { const f = fileOf(it); if (f && !m.has(`f:${f}`)) m.set(`f:${f}`, it); }
  for (const [id, , sha] of rows) { const it = byId.get(String(id)); if (it && !m.has(`c:${sha}`)) m.set(`c:${sha}`, it); }
  if (find) for (const k of pairKeys()) if (k.startsWith('c:') && !m.has(k)) { const it = find(k.slice(2)); if (it) m.set(k, it); }
  return m;
}
/** The two photos of a pair among them. */
export function both(p, have) { const one = (k, f) => have.get(k) || (f && have.get(`f:${f}`)) || null; return { a: one(p.a, p.fa), b: one(p.b, p.fb) }; }

/**
 * One picture with both photos, nothing cut off: side by side, or one above the other when both are wider than they are tall.
 * a / b = { w, h } upright. -> { width, height, label, parts: [{ x, y, w, h }, { x, y, w, h }] } in whole pixels.
 */
export function sheet(a, b, { common = 2000, longest = 4000 } = {}) {
  const good = (s) => s && s.w > 0 && s.h > 0;
  if (!good(a) || !good(b)) return null;
  const stacked = a.w > a.h && b.w > b.h;
  let c = Math.min(common, stacked ? Math.max(a.w, b.w) : Math.max(a.h, b.h));
  const size = (n) => { const g = Math.max(4, Math.round(n * 0.012)); const s = [a, b].map((p) => (stacked ? { w: n, h: Math.max(1, Math.round((n * p.h) / p.w)) } : { w: Math.max(1, Math.round((n * p.w) / p.h)), h: n })); return { g, s, long: Math.max(n, (stacked ? s[0].h + s[1].h : s[0].w + s[1].w) + g) }; };
  let z = size(c);
  if (z.long > longest) { c = Math.max(1, Math.floor((c * longest) / z.long)); z = size(c); }
  const [p, q] = z.s;
  return { width: stacked ? c : p.w + z.g + q.w, height: stacked ? p.h + z.g + q.h : c, label: Math.max(12, Math.round(c * 0.035)),
    parts: [{ x: 0, y: 0, ...p }, stacked ? { x: 0, y: p.h + z.g, ...q } : { x: p.w + z.g, y: 0, ...q }] };
}

/** "about 3 months apart" - the time between two photos, in plain words. */
export function apart(a, b) {
  if (a && b && (a.rough || b.rough)) {   // 0.26.0 "about 1985" has no day: only years, and not for a decade
    const yr = (x) => (x.rough ? (x.rough.dec ? NaN : x.rough.y) : x.date > 0 ? new Date(x.date).getFullYear() : NaN), n = Math.abs(yr(a) - yr(b));
    return n > 0 ? `about ${n} ${n === 1 ? 'year' : 'years'} apart` : '';
  }
  const ms = Math.abs((Number(a && a.date) || 0) - (Number(b && b.date) || 0)); if (!(a && b && a.date > 0 && b.date > 0)) return '';
  const d = ms / 86400000, say = (n, w) => `${n} ${w}${n === 1 ? '' : 's'} apart`;
  if (d < 1) { const h = Math.round(ms / 3600000); return h < 1 ? 'a few minutes apart' : say(Math.min(h, 23), 'hour'); }
  if (d < 14) return say(Math.round(d), 'day');
  if (d < 60) return say(Math.round(d / 7), 'week');
  if (d < 700) return `about ${say(Math.round(d / 30.44), 'month')}`;
  return `about ${say(Math.round(d / 365.25), 'year')}`;
}
