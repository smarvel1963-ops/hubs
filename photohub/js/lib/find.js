// find.js - C:\MarvelApps\photohub\www\js\lib\find.js
// PHOTO SEARCH (12/06, Scott: "Photo search first") - the one search the Gallery box and its "See all" page share. A photo matches when
// EVERY word you typed is found in it, each word either way:
//   - what the app already knew (as before): the photo's name, month, year, "photo"/"video", "favorite", its folder and your tags;
//   - what the phone app read IN the photo (native/search.js): the things in it ("dog", "beach") and the words written in it;
//   - 0.14.0: the names you gave people in People (native/faces.js, phone app, only when People is on).
// In what the phone read, a word matches the start of a word ("rec" finds "receipt") and a plural finds the single ("dogs" -> "dog");
// "$12.99" finds a receipt that says 12.99. Newest first.

import * as search from '../native/search.js';
import * as faces from '../native/faces.js';   // 0.14.0 People: names you gave (phone app)
import { tagsOf } from './tags.js';
import { getItems } from '../native/media-library.js';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export const EXTRA_MAX = 3000;   // older photos (past the newest 5,000 the Gallery holds) the reader found, at most

/** What was typed, one entry per word: { raw (lower case, as typed), n (cleaned), parts (the cleaned pieces: "$12.99" -> 12, 99) }. */
export function tokensOf(text) {
  return String(text || '').toLowerCase().split(/\s+/).filter(Boolean).map((raw) => {
    const n = search.norm(raw);
    return { raw, n, parts: n ? n.split(' ') : [] };
  });
}

/** What the app knows about a photo without reading it (the Gallery's search before 0.13.0), lower case. */
export function knownOf(it) {
  const d = new Date(it.date);
  return `${it.name || ''} ${isNaN(d) ? '' : `${MONTHS[d.getMonth()]} ${d.getFullYear()}`} ${it.type === 'video' ? 'video videos' : 'photo photos picture pictures'} ${it.favorite ? 'favorite favorites heart' : ''} ${it.bucketName || ''} ${tagsOf(it).join(' ')}`.toLowerCase();
}

/** true when every typed word is in the photo: in what the app knows, or (every piece of it) in what the reader found - hits: piece -> Set of ids. */
export function matchesAll(it, tokens, hits) {
  if (!tokens.length) return true;
  const known = knownOf(it), clean = ' ' + search.norm(known) + ' ', id = String(it.id);
  return tokens.every((t) => known.includes(t.raw)
    || (!!t.n && (clean.includes(t.n) || clean.includes(search.stem(t.n))))
    || (!!hits && t.parts.length > 0 && t.parts.every((p) => { const s = hits.get(p); return !!s && s.has(id); })));
}

/**
 * Search `all` (the photos on hand, newest first) for `text`. With the phone's reader it also brings in older photos the reader found that
 * are not in `all` (at most EXTRA_MAX). Returns { list, read } - read = true when the reader's findings were used.
 */
export async function findItems(all, text, { keep = () => true } = {}) {
  const tokens = tokensOf(text);
  if (!tokens.length) return { list: all.filter(keep), read: false };
  const parts = [...new Set(tokens.flatMap((t) => t.parts))];
  // 0.14.0: a word also finds the photos of a person you named in People ("mom", "ann" -> Mary Ann) - phone app, People on
  const [each, named] = parts.length ? await Promise.all([search.findEach(parts).catch(() => null), faces.findEach(parts).catch(() => null)]) : [null, null];
  const hits = each || named ? new Map(parts.map((p, i) => [p, new Set([...((each && each[i]) || []), ...((named && named[i]) || [])])])) : null;
  const list = all.filter((it) => keep(it) && matchesAll(it, tokens, hits));
  if (!hits) return { list, read: false };
  // older photos: the ones the reader found for EVERY word it found anything for (12/06 review: was any one word - slow and could miss),
  // newest first (a higher id = added later), then the same test. A word the reader found nothing for (a year, a name) is checked by
  // that test on what the app knows.
  const have = new Set(all.map((it) => String(it.id)));
  const sets = tokens.map((t) => {
    if (!t.parts.length) return null;
    const ss = t.parts.map((p) => hits.get(p) || new Set());
    const [first, ...rest] = ss.sort((a, b) => a.size - b.size);
    return new Set([...first].filter((id) => rest.every((s) => s.has(id))));
  }).filter((s) => s && s.size).sort((a, b) => a.size - b.size);
  const extraIds = !sets.length ? [] : [...sets[0]].filter((id) => !have.has(id) && sets.every((s) => s.has(id))).sort((a, b) => Number(b) - Number(a)).slice(0, EXTRA_MAX);
  if (extraIds.length) {
    const more = await itemsFor(extraIds);
    for (const it of more) if (it && keep(it) && matchesAll(it, tokens, hits)) list.push(it);
    list.sort((a, b) => b.date - a.date);
  }
  return { list, read: true };
}

// 12/06 (review): older photos already fetched are kept a minute, so each pause in typing doesn't ask the phone for them all again
const itemCache = new Map();
let itemCacheAt = 0;
async function itemsFor(ids) {
  if (Date.now() - itemCacheAt > 60000) { itemCache.clear(); itemCacheAt = Date.now(); }
  const need = ids.filter((id) => !itemCache.has(id));
  for (let i = 0; i < need.length; i += 500) {
    const got = await getItems(need.slice(i, i + 500)).catch(() => []);
    const seen = new Set();
    for (const it of got) if (it) { itemCache.set(String(it.id), it); seen.add(String(it.id)); }
    for (const id of need.slice(i, i + 500)) if (!seen.has(id)) itemCache.set(id, null);   // no longer on the phone
  }
  return ids.map((id) => itemCache.get(id)).filter(Boolean);
}
