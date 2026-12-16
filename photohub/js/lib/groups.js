// groups.js - C:\MarvelApps\photohub\www\js\lib\groups.js
// GROUPS THAT FILL THEMSELVES (0.20.0, Scott 12/12: the free library helper). Vehicles, Food, Nature, Documents & receipts, Screenshots,
// Home, Hobbies, Pets, Celebrations - worked out from what the phone already read in each photo (native/search.js findThings, lib/things.js).
// A group is a VIEW: a photo can be in several, nothing is copied or moved, and no album changes. Photo Hub puts in the ones it is sure of;
// the others wait on the Organizer screen for "Yes" or "No". Your answers are kept on this phone ('photohub.groups') and always win.
//   list()           -> [{ id, name, icon, n, ask, cover }]   (n = in the group, ask = waiting for your answer)
//   items(id)        -> the photos in it, newest first      waiting(id) -> the ones to ask about
//   answer(id, items, yes) -> undo()

import { THINGS } from './things.js';
import * as search from '../native/search.js';
import * as pets from '../native/pets.js';
import * as library from './library.js';
import { sigOf } from './mine.js';
import { shaOf } from './album-sync.js';
import * as account from './account.js';
import { breather } from './breathe.js';

const HOLIDAYS = { labels: ['christmas', 'santa claus', 'halloween', 'thanksgiving', 'easter', 'hanukkah'] };
export const GROUPS = [
  { id: 'vehicles', name: 'Vehicles', icon: 'car', of: ['vehicles'] },
  { id: 'food', name: 'Food', icon: 'food', of: ['food', 'dessert', 'drinks'] },
  { id: 'nature', name: 'Nature', icon: 'leaf', of: ['nature', 'mountains', 'snow'] },
  { id: 'documents', name: 'Documents & receipts', icon: 'doc', of: ['receipts', 'documents', 'ids'] },
  { id: 'screenshots', name: 'Screenshots', icon: 'phone', of: ['screenshots'] },
  { id: 'home', name: 'Home', icon: 'home', of: ['house', 'kitchen', 'bathroom', 'bedroom', 'livingroom'] },
  { id: 'hobbies', name: 'Hobbies', icon: 'palette', of: ['hobbies', 'sports', 'music', 'camping'] },
  { id: 'pets', name: 'Pets', icon: 'paw', of: ['pets'] },
  { id: 'celebrations', name: 'Celebrations', icon: 'cake', of: ['birthday', 'party', 'wedding', 'graduation', 'fireworks', HOLIDAYS] },
];
const KEY = 'photohub.groups', MAX_ANSWERS = 8000;   // per group: the oldest answers go first
const byId = new Map(GROUPS.map((g) => [g.id, g]));
export const groupOf = (id) => byId.get(id) || null;

export const available = () => search.available();

// ---------- your answers ----------
let kept = null;
function answers() {
  if (kept) return kept;
  try { kept = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { kept = {}; }
  return kept;
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(kept)); return true; } catch (e) { return false; } };
const of = (id) => { const a = answers(); if (!a[id]) a[id] = { yes: [], no: [] }; return a[id]; };
/** The names an answer is kept under: the photo's content once it is backed up (so it holds when the phone copy is gone) AND its phone number
 *  (so it holds before the backup's list is in, or when you are signed out). */
const nameOf = (it) => { const s = shaOf(it); return s ? `c:${s}` : sigOf(it); };
const test = (list) => { const s = new Set(list); return (it) => s.size > 0 && (s.has(sigOf(it)) || s.has(nameOf(it))); };

/** yes = it belongs (stays in, or goes in); no = it does not (and never comes back by itself). -> a function that takes the answer back */
export function answer(id, items, yes) {
  const a = of(id), was = JSON.stringify(a), names = [...new Set(items.flatMap((it) => [sigOf(it), nameOf(it)]))], all = new Set(names);
  a.yes = a.yes.filter((x) => !all.has(x)); a.no = a.no.filter((x) => !all.has(x));
  const to = yes ? a.yes : a.no;
  to.push(...names);
  if (to.length > MAX_ANSWERS) to.splice(0, to.length - MAX_ANSWERS);
  save(); changed();
  return () => { answers()[id] = JSON.parse(was); save(); changed(); };
}

// ---------- what is in them ----------
let mem = null, memAt = 0, busy = null, edits = 0;
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function changed() { mem = null; edits++; for (const f of listeners) { try { f(); } catch (e) { /* a screen that left */ } } }
export function forget() { mem = null; }
let accounts = 0;
account.onChange(() => { accounts++; changed(); });   // another account has its own cloud photos
/** An answer given before the photo was backed up is kept under its content too, as soon as that is known. */
function learnNames(list) {
  let n = 0;
  for (const g of GROUPS) for (const l of [of(g.id).yes, of(g.id).no]) { const s = new Set(l); if (!s.size) continue; for (const it of list) if (!it.cloud && s.has(sigOf(it))) { const x = nameOf(it); if (!s.has(x)) { s.add(x); l.push(x); n++; } } }
  if (n) save();
}

let memOf = null;
/** What the readers have done so far, in a few numbers: the same = they found nothing new. */
async function state() {
  const [s, c, p] = await Promise.all([search.status(), search.cloudStatus(), pets.available() ? pets.status() : null]), of = (x, k) => (x ? k.map((n) => x[n]).join() : '');
  return `${of(s, ['total', 'read', 'lastRun'])}|${of(c, ['uid', 'stamp', 'total', 'read', 'off', 'lastRun'])}|${of(p, ['total', 'checked', 'dog', 'cat', 'other', 'lastRun'])}`;
}

async function work() {
  if (mem && Date.now() - memAt < 60000) return mem;
  if (busy) return busy;
  busy = (async () => {
    const whose = accounts;
    // 0.32.0 nothing new in the library and nothing new read: still right (for up to 10 minutes) - the phone's answer to this is the biggest one there is
    const seen = await state().catch(() => '');
    if (mem && seen && memOf && memOf.seen === seen && memOf.list === (await library.load()).list && Date.now() - memOf.at < 600000) { memAt = Date.now(); return mem; }
    const asks = [], at = [];
    for (const g of GROUPS) for (const k of g.of) { at.push(g.id); asks.push(typeof k === 'string' ? THINGS[k] : k); }
    const [lib, found, petIds] = await Promise.all([library.load(), search.findThingsSure(asks), pets.available() ? pets.ids('all').catch(() => null) : null]);
    learnNames(lib.list);
    // 0.32.0 Every photo's answers in one number (a bit for each group: sure, and above those: maybe), then ONE walk through the library, in small
    // pieces. Before: nine walks in one go - with 100,000 photos the Albums page stood still for seconds.
    const G = GROUPS.length, place = new Map(GROUPS.map((g, i) => [g.id, i])), bits = new Map(), rest = breather(), list = lib.list;
    let c = 0; const turn = () => ((++c & 1023) === 0 ? rest() : null);
    for (const [i, f] of found.entries()) {
      const b = 1 << place.get(at[i]);
      for (const id of f.ids) { const p = turn(); if (p) await p; bits.set(id, (bits.get(id) || 0) | (f.sure.has(id) ? b : b << G)); }
    }
    if (petIds) for (const id of petIds) { const k = String(id); bits.set(k, (bits.get(k) || 0) | (1 << place.get('pets'))); }
    const walk = async () => {
      const to = GROUPS.map((g) => ({ items: [], waiting: [] }));
      const yes = GROUPS.map((g) => test(of(g.id).yes)), no = GROUPS.map((g) => test(of(g.id).no)), asked = GROUPS.map((g) => of(g.id).yes.length > 0);
      const files = GROUPS.map((g) => g.of.map((k) => (typeof k === 'string' && THINGS[k].file) || []).flat()), byName = files.map((f) => f.length > 0), folder = new Map();
      const special = GROUPS.map((g, i) => i).filter((i) => asked[i] || byName[i]);   // groups a photo can be in without the reader's word
      const low = (b) => { let v = folder.get(b); if (v === undefined) { v = b.toLowerCase(); folder.set(b, v); } return v; };
      for (const it of list) {
        const p = turn(); if (p) await p;
        if (it.type !== 'image') continue;
        const b = bits.get(String(it.id)) || 0; if (!b && !special.length) continue;
        let name = '';
        for (let i = 0; i < G; i++) {
          const sure = (b >> i) & 1, maybe = (b >> (i + G)) & 1; if (!sure && !maybe && !asked[i] && !byName[i]) continue;
          if (no[i](it)) continue;
          let inn = sure || (asked[i] && yes[i](it));
          if (!inn && byName[i]) { if (!name) name = `${it.cloud ? '' : low(it.bucketName || '')} ${String(it.name || '').toLowerCase()}`; inn = files[i].some((f) => name.includes(f)); }
          if (inn) to[i].items.push(it); else if (maybe) to[i].waiting.push(it);
        }
      }
      return to;
    };
    let v = edits, to = await walk();
    for (let k = 0; v !== edits && k < 3; k++) { v = edits; to = await walk(); }   // you said yes or no meanwhile: once more, with your answer
    const m = new Map(GROUPS.map((g, i) => [g.id, to[i]]));
    if (whose === accounts) { mem = m; memAt = Date.now(); memOf = { seen, list, at: memAt }; }
    return m;
  })().finally(() => { busy = null; });
  return busy;
}
export async function items(id) { const g = (await work()).get(id); return g ? g.items : []; }
export async function waiting(id) { const g = (await work()).get(id); return g ? g.waiting : []; }
/** The groups with something in them. */
export async function list() {
  if (!available()) return [];
  const w = await work();
  return GROUPS.map((g) => { const x = w.get(g.id); return { id: g.id, name: g.name, icon: g.icon, n: x.items.length, ask: x.waiting.length, cover: x.items[0] || null }; }).filter((g) => g.n || g.ask);
}
