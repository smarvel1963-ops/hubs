// hearts.js - C:\MarvelApps\photohub\www\js\lib\hearts.js
// 0.27.0 SUGGESTED FAVORITES (Scott 12/12, step 4, the last one): photos you may want to put a heart on. Only from what this phone already knows, and
// at least two things have to say so: you opened the photo, it shows somebody you named, it is in an album of yours, it is from a big day. Nothing gets
// a heart until you tap it, and "Not these" is remembered. Nothing is sent anywhere.

import { sigOf, inAlbums, albumList } from './mine.js';
import * as library from './library.js';
import * as viewed from './viewed.js';
import * as events from './events.js';
import * as faces from '../native/faces.js';
import * as cleanup from '../native/cleanup.js';
import { pictured } from './story.js';
import { isFixedCopy } from './fix.js';

const NO = 'photohub.heartNo', MAX_NO = 3000, PRIVATE = 'hf-personal';   // the Personal Info folder (IDs, cards): never offered
export const SHOW = 12, NEED = 4;
const soon = (p, ms, d) => Promise.race([Promise.resolve(p).catch(() => d), new Promise((ok) => setTimeout(() => ok(d), ms))]);
const noes = () => { try { return new Set(JSON.parse(localStorage.getItem(NO)) || []); } catch (e) { return new Set(); } };
export function notThese(items) { const s = noes(); for (const it of items) s.add(sigOf(it)); try { localStorage.setItem(NO, JSON.stringify([...s].slice(-MAX_NO))); } catch (e) { /* asked again next time */ } }
export function forget() { try { localStorage.removeItem(NO); } catch (e) { /* nothing kept */ } }

const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
/**
 * knows = { opened(it) -> ms or 0, person(it), album(it), bigDay(it), loved(it), bad(it) } -> up to n photos, the surest first, one of a day.
 * Two points each for opened, a person, an album of yours; one for a big day. Four points = at least two things say so.
 */
export function suggest(items, knows, n = SHOW, no = new Set()) {
  const best = new Map();
  for (const it of items) {
    // 0.32.0 the points first: hardly any photo has enough of them, so the rest of a big library is passed over quickly
    const at = knows.opened(it) || 0, two = (at ? 2 : 0) + (knows.person(it) ? 2 : 0) + (knows.album(it) ? 2 : 0);
    if (two + 1 < NEED) continue;
    const score = two + (knows.bigDay(it) ? 1 : 0);
    if (score < NEED) continue;
    if (!pictured(it) || isFixedCopy(it.name) || knows.loved(it) || no.has(sigOf(it)) || knows.bad(it)) continue;
    const k = it.rough ? `r${it.rough.label}` : dayOf(it.date), b = best.get(k);
    if (!b || score > b.score || (score === b.score && at > b.at)) best.set(k, { it, score, at });
  }
  return [...best.values()].sort((a, b) => b.score - a.score || b.at - a.at || b.it.date - a.it.date).slice(0, n).map((x) => x.it);
}

/** What this phone knows right now -> the suggestions. */
export async function list(n = SHOW) {
  const [lib, opened, days, people, dull] = await Promise.all([library.load(), viewed.reader(), soon(events.list(), 4000, []), soon(faces.people(), 4000, []),
    cleanup.available() ? soon(cleanup.review('blurry', { peek: true }), 4000, null) : null]);
  const named = (people || []).filter((p) => p.name && !p.hidden).slice(0, 12), sets = await Promise.all(named.map((p) => soon(faces.photoIds(p.id), 4000, new Set())));
  const big = new Set(days.map((d) => d.id)), bad = new Set(((dull && dull.items) || []).map((x) => String(x.id))), inA = inAlbums(albumList().map((a) => a.id).filter((id) => id !== PRIVATE)), papers = inAlbums([PRIVATE]);
  const key = (it) => { const d = new Date(it.date); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const who = new Set(); for (const s of sets) for (const id of s) who.add(String(id));
  return suggest(lib.list, { opened, person: (it) => who.has(String(it.id)), album: inA, bigDay: (it) => !it.rough && big.has(key(it)),
    loved: (it) => library.isFav(it) || it.favorite === true, bad: (it) => bad.has(String(it.id)) || papers(it) }, n, noes());
}
