// search.js - C:\MarvelApps\photohub\www\js\native\search.js
// JS side of PHOTO SEARCH (android/.../SearchPlugin.java + SearchWorker.java + SearchCore.java) - 12/06, Scott: "Photo search first".
// The phone app reads each photo on the phone - the things in it (Google's on-phone image labels: "dog", "beach", "car") and the words
// written in it (signs, receipts, papers, screenshots) - and the Gallery's search box asks it. Nothing leaves the phone. The web version
// has no reader: its search stays dates, names, tags, "video" and "favorite".

import { isNative } from './media-library.js';

const cap = () => globalThis.Capacitor;
function plugin() {
  const c = cap();
  return isNative() && c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('Search') ? c.registerPlugin('Search') : null;
}

/** true when this phone app has the photo reader (0.13.0+). */
export const available = () => !!plugin();

const NONE = { total: 0, read: 0, running: false, lastRun: 0, textOk: false };
export async function status() { const p = plugin(); if (!p) return NONE; try { return { ...NONE, ...(await p.status()) }; } catch (e) { return NONE; } }
/** 0.19.0 the photos that are only in your cloud: { total, read, missing, running, today, cap, off, uid, stamp, settle, lastRun, stop }; null when this
 *  phone app does not read them (an older one, or the web). lib/cloud-read.js hands the list over. */
export async function cloudStatus() { const p = plugin(); if (!p) return null; try { const s = await p.cloudStatus(); return s && Number.isFinite(s.total) ? s : null; } catch (e) { return null; } }
export async function cloudSend(part) { const p = plugin(); return p ? p.cloudList(part) : null; }
export async function cloudOff(off) { const p = plugin(); if (p) await p.cloudOff({ off: !!off }); things.clear(); cache.clear(); topCache = { at: 0, list: [] }; }
export async function cloudForget() { const p = plugin(); if (p) { try { await p.cloudForget(); } catch (e) { /* an older phone app has none */ } } things.clear(); cache.clear(); topCache = { at: 0, list: [] }; }
let started = false;
/** Ask for a reading run now (once per visit; the rest goes on while the phone charges). */
export async function start() { const p = plugin(); if (!p || started) return; started = true; try { await p.start(); } catch (e) { started = false; } }

/** Clean text exactly like SearchCore.norm on the phone: lower case, accents off, anything not a letter or digit -> one space. */
export function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
/** A search word -> the start of a word to look for, so a plural finds the single: "dogs" -> "dog", "beaches" -> "beach". */
export function stem(w) {
  if (w.length > 4 && /(ches|shes|sses|xes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

const cache = new Map();   // stem -> { at, ids: Set }
/** For each cleaned word, the Set of photo ids whose things or words start with it (an empty Set for a 1-letter word); null without a reader. */
export async function findEach(words) {
  const p = plugin();
  if (!p) return null;
  const stems = words.map(stem), need = [...new Set(stems.filter((s) => s.length >= 2 && !(cache.has(s) && Date.now() - cache.get(s).at < 15000)))];
  // 12/06 (review): the phone answers 12 words a call (SearchPlugin.MAX_WORDS), so more go in turns - never a word quietly left out
  for (let at = 0; at < need.length; at += 12) {
    const part = need.slice(at, at + 12);
    try {
      const r = await p.find({ words: part });
      (r.each || []).forEach((ids, i) => cache.set(part[i], { at: Date.now(), ids: new Set((ids || []).map(String)) }));
    } catch (e) { return null; }
  }
  return stems.map((s) => (s.length >= 2 && cache.has(s) ? cache.get(s).ids : new Set()));
}

const things = new Map();   // what was asked -> { at, ids: Set }
/**
 * 0.19.0 search with plain sentences: for each thing, the Set of photo ids. A thing = { labels: ['dog', 'cairn terrier'] (the reader's own
 * labels, whole), not: ['hot dog'], words: ['receipt'] (written in the photo, whole), two: at least two of these words, many: at least this
 * many words, noScreens: not a screenshot } - the photo fits when a label, a word, the two or the many do. Empty Sets without a reader.
 */
export async function findThings(list) { return (await findThingsSure(list)).map((x) => x.ids); }
/** 0.20.0 the same with the ones the reader is SURE of: [{ ids: Set, sure: Set }] (SearchCore.Thing.sure). */
export async function findThingsSure(list) {
  const p = plugin();
  if (!p) return list.map(() => ({ ids: new Set(), sure: new Set() }));
  const ask = list.map((t) => ({ labels: t.labels || [], not: t.not || [], words: t.words || [], two: t.two || [], many: t.many || 0, noScreens: !!t.noScreens, vague: !!t.vague }));
  const keys = ask.map((t) => JSON.stringify(t)), need = keys.map((k, i) => (things.has(k) && Date.now() - things.get(k).at < 15000 ? -1 : i)).filter((i) => i >= 0);
  for (let at = 0; at < need.length; at += 12) {
    const part = need.slice(at, at + 12);
    let r = null;
    try { r = await p.findThings({ things: part.map((i) => ask[i]) }); } catch (e) { r = null; }   // an older phone app has no findThings
    const each = r && r.each, sure = (r && r.sure) || [];
    for (const [n, i] of part.entries()) things.set(keys[i], { at: Date.now(), ids: each ? new Set((each[n] || []).map(String)) : await byWords(ask[i]), sure: new Set((sure[n] || []).map(String)) });
  }
  return keys.map((k) => { const x = things.get(k); return { ids: x.ids, sure: x.sure }; });
}
/** The same from an older phone app, which only finds words (a little looser: it can't leave "hot dog" out). */
async function byWords(t) {
  const out = new Set();
  const every = async (phrase) => { const each = await findEach(norm(phrase).split(' ').filter((w) => w.length >= 2)); if (!each || !each.length) return []; return [...each[0]].filter((id) => each.every((s) => s.has(id))); };
  for (const l of [...t.labels, ...t.words]) for (const id of await every(l)) out.add(id);
  if (t.two.length) { const n = new Map(); for (const w of t.two) for (const id of await every(w)) n.set(id, (n.get(id) || 0) + 1); for (const [id, c] of n) if (c >= 2) out.add(id); }
  return out;
}

/** 12/06 look-alike duplicates from the picture fingerprints read so far -> { groups: [{ ids: [...], d }], compared } (null without a reader). */
export async function lookalikes() {
  const p = plugin();
  if (!p || typeof p.lookalikes !== 'function') return null;
  try { const r = await p.lookalikes({ maxDist: 4 }); return { groups: r.groups || [], compared: r.compared || 0 }; } catch (e) { return null; }
}

/** 0.27.0 the best shot of 2-12 photos that look alike -> { best: id or '', eyes: true when there are faces, shots: [{ id, open, faces }] } or null. */
export async function bestShot(ids) {
  const p = plugin(); if (!p) return null;
  try { return await p.bestShot({ ids: ids.map(String) }); } catch (e) { return null; }
}

/** 12/06 what the phone read in these photos -> Map id -> { labels: [words], words: count } (unread photos missing; empty Map without a reader). */
export async function about(ids) {
  const p = plugin(), out = new Map();
  if (!p || typeof p.about !== 'function' || !ids || !ids.length) return out;
  try {
    const r = await p.about({ ids: ids.slice(0, 5000).map(String) });
    for (const [id, a] of Object.entries(r.about || {})) out.set(String(id), { labels: String((a && a.labels) || '').trim().split(' ').filter(Boolean), words: Number(a && a.words) || 0 });
  } catch (e) { /* no suggestions this time */ }
  return out;
}

/** The things found most often (for the "Try" chips): [{ label, n }]. */
let topCache = { at: 0, list: [] };
export async function top(n = 12) {
  const p = plugin();
  if (!p) return [];
  if (Date.now() - topCache.at < 60000) return topCache.list.slice(0, n);
  try { topCache = { at: Date.now(), list: (await p.top({ n: 24 })).labels || [] }; } catch (e) { return []; }
  return topCache.list.slice(0, n);
}
