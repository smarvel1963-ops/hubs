// faces.js - C:\MarvelApps\photohub\www\js\native\faces.js
// JS side of PEOPLE (android/.../FacesPlugin.java + FacesWorker.java + FacesCore.java) - 12/06, Scott: "Faces on the phone, free", then
// "SFace + consent". People is OFF until the person reads the consent screen (screens/people.js) and taps Turn on; then the phone app
// finds the faces in the photos and groups the same person together, on the phone - face data never leaves it and is erased when People
// is turned off. The web version has no People (it says so).
// 0.36.0 (Scott 12/24: "...people page need to be able to add people"): people added BY HAND on People (lib/own-people.js, ids 'own-...')
// come through here too - people() (marked own: true, so the search, the Marvel Bar, suggested favorites and Life Story know them), photoIds(),
// items(), the Gallery search (findEach) - and Turn off People erases them with the rest. Face-only work (faces, merge, notThem, together)
// never gets one.

import { isNative, getItems } from './media-library.js';
import { newest } from '../lib/timeline.js';   // 0.28.2
import * as ownPeople from '../lib/own-people.js';   // 0.36.0 people added by hand

const cap = () => globalThis.Capacitor;
function plugin() {
  const c = cap();
  return isNative() && c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('Faces') ? c.registerPlugin('Faces') : null;
}

/** true when this phone app has People (0.14.0+). */
export const available = () => !!plugin();
/** The consent text's version - bumped if what the screen says changes, so the phone records which text was agreed to. */
export const CONSENT_VERSION = 2;   // 2 (0.19.0): also the photos that are only in your own cloud

const NONE = { on: false, consentAt: 0, total: 0, read: 0, faces: 0, people: 0, running: false, lastRun: 0, modelOk: false, error: '', erasedAt: 0, consentVersion: 1, cloud: false };
export async function status() { const p = plugin(); if (!p) return NONE; try { return { ...NONE, ...(await p.status()) }; } catch (e) { return NONE; } }
export async function start() { const p = plugin(); if (p) { try { await p.start(); } catch (e) { /* tried again next visit */ } } }

/** From the consent screen's "Turn on People" button only. */
export async function enable() { const p = plugin(); if (!p) throw new Error('People is in the Photo Hub phone app'); clear(); return p.enable({ consentVersion: CONSENT_VERSION }); }
/** 0.19.0: People is already on, and the person agreed to the newer words (cloud photos too). Nothing is erased. */
export async function agree() { const p = plugin(); if (!p) return null; clear(); return p.agree({ consentVersion: CONSENT_VERSION }); }
/** People off: every face record and face picture on this phone is deleted. */
export async function disable() { const p = plugin(); if (!p) return null; clear(); thumbs.clear(); ownPeople.clearAll(); return p.disable(); }

const cache = new Map();   // key -> { at, v }
const fresh = (k) => { const c = cache.get(k); return c && Date.now() - c.at < 15000 ? c.v : undefined; };
function clear() { cache.clear(); }

/** The people to show: [{ id, name, photos, cover, hidden }] - named first, then by how many photos. all = also people in 1-2 photos. */
export async function people({ all = false } = {}) {
  const p = plugin();
  if (!p) return [];
  const k = all ? 'people:all' : 'people';
  let v = fresh(k);
  if (!v) {
    try {
      v = ((await p.people({ all })).people || []).map((o) => ({ ...o, id: String(o.id), cover: o.cover ? String(o.cover) : '' }));
      cache.set(k, { at: Date.now(), v });
    } catch (e) { if (!ownPeople.list().length) throw e; v = []; }   // review: the phone's list failed - the people added by hand still show
  }
  const mine = ownPeople.list();   // 0.36.0 added by hand: read fresh every time (a change to them is not in the cache above)
  return mine.length ? [...mine.map((o) => ({ ...o, cover: '' })), ...v].sort((a, b) => (!!b.name - !!a.name) || (b.photos - a.photos)) : v;
}

/** 0.19.0 search: the Set of photo ids with this person. */
export async function photoIds(person) {
  if (ownPeople.isOwn(person)) { const o = ownPeople.get(person); return new Set(o ? o.ids : []); }   // 0.36.0
  const k = 'ids:' + person, f = fresh(k);
  if (f) return f;
  const p = plugin();
  const v = new Set(p ? ((await p.photos({ person: String(person) })).ids || []).map(String) : []);
  cache.set(k, { at: Date.now(), v });
  return v;
}

/** 0.23.0 who is in photos with this person: [{ id, name, cover, together }] the most photos together first. */
export async function together(person) {
  const p = plugin(); if (!p) return [];
  const n = new Map(((await p.together({ person: String(person) })).people || []).map((x) => [String(x.id), Number(x.n) || 0]));
  return (await people({ all: true })).filter((o) => !o.hidden && o.id !== String(person) && n.get(o.id) > 0).map((o) => ({ ...o, together: n.get(o.id) })).sort((a, b) => b.together - a.together);
}

/** One person's photos, newest first, as full items. 0.23.0 '3,8' = the photos with both of them. */
export async function items(person) {
  if (ownPeople.isOwn(person)) return ownPeople.items(person, (ids) => getItems(ids).catch(() => []));   // 0.36.0 added by hand
  const k = 'items:' + person;
  const f = fresh(k);
  if (f) return f;
  const p = plugin();
  if (!p) return [];
  const [first, ...more] = String(person).split(',').filter(Boolean), sets = await Promise.all(more.map((x) => photoIds(x)));
  const ids = ((await p.photos({ person: first || '' })).ids || []).map(String).filter((id) => sets.every((s) => s.has(id)));
  const out = [];
  for (let i = 0; i < ids.length; i += 500) out.push(...(await getItems(ids.slice(i, i + 500)).catch(() => [])));
  out.sort(newest);
  cache.set(k, { at: Date.now(), v: out });
  return out;
}

/** One person's faces: [{ fid, photo }] newest photo first. */
export async function faces(person) {
  const p = plugin();
  if (!p) return [];
  return ((await p.faces({ person: String(person) })).faces || []).map((o) => ({ fid: String(o.fid), photo: String(o.photo) }));
}

// face pictures: asked for in batches like the photo thumbnails
const thumbs = new Map();   // fid -> url ('' = none)
let pending = [], timer = null;
/** A URL the <img> can show for this face, or ''. */
export function faceUrl(fid) {
  fid = String(fid || '');
  if (!fid) return Promise.resolve('');
  if (thumbs.has(fid)) return Promise.resolve(thumbs.get(fid));
  return new Promise((resolve) => { pending.push({ fid, resolve }); if (!timer) timer = setTimeout(flush, 30); });
}
async function flush() {
  timer = null;
  const batch = pending.splice(0, 60);
  if (pending.length) timer = setTimeout(flush, 0);
  if (!batch.length) return;
  const p = plugin();
  let map = {};
  try { map = p ? ((await p.faceThumbs({ fids: [...new Set(batch.map((b) => b.fid))], size: 192 })).thumbs || {}) : {}; } catch (e) { map = {}; }
  for (const { fid, resolve } of batch) {
    const path = map[fid];
    const url = path ? cap().convertFileSrc(path) : '';
    if (path) thumbs.set(fid, url);
    resolve(url);
  }
}

async function edit(fn) {
  const p = plugin(); if (!p) return;
  clear(); await fn(p); clear();
  try { globalThis.dispatchEvent(new Event('photohub:people')); } catch (e) { /* no window */ }   // 0.36.0 the search reads names again (lib/ask.js)
}
export const rename = (person, name) => edit((p) => p.rename({ person: String(person), name: String(name || '') }));
export const hide = (person, hidden = true) => edit((p) => p.hide({ person: String(person), hidden: !!hidden }));
export const merge = (into, from) => edit((p) => p.merge({ into: String(into), from: from.map(String) }));
export const notThem = (person, fids) => edit((p) => p.notThem({ person: String(person), fids: fids.map(String) }));

/** Gallery search: for each cleaned word, the Set of photo ids of people whose name has a word starting with it; null without People.
 *  0.36.0 the people added by hand too. */
export async function findEach(words) {
  const p = plugin();
  if (!p || !words.length) return null;
  const mine = ownPeople.findEach(words);
  const out = [];
  for (let at = 0; at < words.length; at += 12) {
    const part = words.slice(at, at + 12);
    const k = 'find:' + part.join(' ');
    let each = fresh(k);
    if (!each) {
      try { each = (await p.find({ words: part })).each || []; } catch (e) { return mine.some((x) => x.size) ? mine : null; }   // review: the added people still found
      cache.set(k, { at: Date.now(), v: each });
    }
    part.forEach((w, i) => out.push(new Set([...(each[i] || []).map(String), ...mine[at + i]])));
  }
  return out;
}
