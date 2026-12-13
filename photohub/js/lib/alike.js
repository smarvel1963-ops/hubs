// alike.js - C:\MarvelApps\photohub\www\js\lib\alike.js
// PHOTOS LIKE THIS ONE + NAME IT ONCE (0.24.0, Scott 12/12): which photos to look at first, and the things you named ("My Mustang").
// The phone can say that two photos LOOK alike, never that it is the same car - so nothing is named by itself: you tap the ones that show it.
// A name is an ordinary tag (lib/tags.js), so search, chips and albums that fill themselves know it right away. What is kept here, on this
// phone only ('photohub.named'): which photos show it and which ones you said no to.
//   order(ref, items, about) -> items, the ones that share a thing with it first, newest first inside        named(), name(), no(), drop()
//   maybe(tag, photos, {...}) -> the ones that look most like what you named, for the Organizer to ask about      answer(tag, yes, no) -> undo()

import { cleanTag, tagsOf, tagMany, removeTag } from './tags.js';
import { sigOf } from './mine.js';

// words the reader puts on nearly every photo: sharing one of these says nothing
const DULL = new Set(['sky', 'room', 'event', 'fun', 'person', 'people', 'plant', 'tree', 'cool', 'font', 'smile', 'hair', 'hand', 'skin', 'leisure', 'flooring', 'pattern', 'photograph']);
/** about: Map id -> { labels: [...] } (native/search.js about). Without labels of its own, everything stays newest first. */
export function order(ref, items, about = new Map()) {
  const mine = new Set(((about.get(String(ref.id)) || {}).labels || []).filter((x) => !DULL.has(x)));
  const same = (it) => { let n = 0; for (const x of ((about.get(String(it.id)) || {}).labels || [])) if (mine.has(x)) n++; return n; };
  const rows = items.map((it, i) => ({ it, i, n: mine.size ? same(it) : 0 }));
  rows.sort((a, b) => (b.n > 0) - (a.n > 0) || b.n - a.n || a.i - b.i);
  return rows.map((r) => r.it);
}

const KEY = 'photohub.named', MAX_LIKE = 40, MAX_NO = 2000;
let kept = null;
const all = () => { if (!kept) { try { kept = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { kept = {}; } } return kept; };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(all())); return true; } catch (e) { return false; } };
/** [{ tag, like: [phone photo ids], no: Set of photo keys }] */
export const named = () => Object.entries(all()).map(([tag, r]) => ({ tag, like: [...r.like], no: new Set(r.no) }));
/** The next few names to ask about: the ones that waited longest, so every name gets its turn. */
export function turn(n) {
  const l = named().sort((a, b) => (all()[a.tag].at || 0) - (all()[b.tag].at || 0)).slice(0, n), now = Date.now();
  for (const x of l) all()[x.tag].at = now;
  if (l.length) save();
  return l;
}
export const isNamed = (tag) => !!all()[cleanTag(tag)];
/** These photos show it: they get the name. -> how many are new with that name (-1 = that name has no letters in it) */
export function name(tag, items) {
  const t = cleanTag(tag); if (!t) return -1;
  const r = all()[t] || (all()[t] = { like: [], no: [] }), keys = new Set(items.map(sigOf));
  const n = tagMany(items, t);
  r.like = [...new Set([...r.like, ...items.filter((it) => !it.cloud && it.type !== 'video').map((it) => String(it.id))])].slice(-MAX_LIKE);
  r.no = r.no.filter((k) => !keys.has(k));
  save(); return n;
}
/** These do not: never asked again for this name. */
export function no(tag, items) { const r = all()[cleanTag(tag)]; if (!r) return; r.no = [...new Set([...r.no, ...items.map(sigOf)])].slice(-MAX_NO); save(); }
/** Yes to some, no to the others. -> a function that takes the whole answer back */
export function answer(tag, yes, not) {
  const t = cleanTag(tag), was = JSON.stringify(all()[t] || null), fresh = yes.filter((it) => !tagsOf(it).includes(t));
  if (yes.length) name(t, yes);
  if (not.length) no(t, not);
  return () => { for (const it of fresh) removeTag(it, t); const w = JSON.parse(was); if (w) all()[t] = w; else delete all()[t]; save(); };
}
/** The photos on this phone that may show it, the ones that look most like it first. Each time a few that were never looked at are read too (read), so a
 *  big library is gone through bit by bit while the Organizer is open; nothing runs by itself. looks = native/looks.js, go() = is the screen still there. */
export async function maybe(tag, photos, { about = new Map(), looks, read = 40, max = 12, least = 0.74, go = () => true } = {}) {
  const r = all()[cleanTag(tag)]; if (!r) return [];
  const here = new Map(photos.map((it) => [String(it.id), it])), t = cleanTag(tag), like = r.like.filter((id) => here.has(id) && tagsOf(here.get(id)).includes(t)).slice(-12);   // a photo you took the name off is no example
   if (!like.length) return [];
  const list = order(here.get(like[like.length - 1]), open(tag, photos).slice(0, 5000), about).slice(0, 2000), ids = list.map((it) => String(it.id));
  let x = await looks.rank(like, ids, { least, max });
  const todo = x.missing.slice(0, read);
  for (let i = 0; i < todo.length; i += looks.PART) { if (!go()) return []; await looks.read(todo.slice(i, i + looks.PART)); }
  if (todo.length && go()) x = await looks.rank(like, ids, { least, max });
  return x.hits.map((h) => here.get(String(h.id))).filter(Boolean);
}
/** Not looked for any more (the tags stay on the photos). */
export function drop(tag) { delete all()[cleanTag(tag)]; save(); }
export function forget() { kept = null; }
/** The photos still worth asking about for a name: not named, not said no to. */
export function open(tag, items) { const r = all()[cleanTag(tag)]; if (!r) return []; const t = cleanTag(tag), n = new Set(r.no); return items.filter((it) => !n.has(sigOf(it)) && !tagsOf(it).includes(t)); }
