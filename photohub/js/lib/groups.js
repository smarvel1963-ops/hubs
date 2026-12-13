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
let mem = null, memAt = 0, busy = null;
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function changed() { mem = null; for (const f of listeners) { try { f(); } catch (e) { /* a screen that left */ } } }
export function forget() { mem = null; }
account.onChange(() => changed());   // another account has its own cloud photos
/** An answer given before the photo was backed up is kept under its content too, as soon as that is known. */
function learnNames(list) {
  let n = 0;
  for (const g of GROUPS) for (const l of [of(g.id).yes, of(g.id).no]) { const s = new Set(l); if (!s.size) continue; for (const it of list) if (!it.cloud && s.has(sigOf(it))) { const x = nameOf(it); if (!s.has(x)) { s.add(x); l.push(x); n++; } } }
  if (n) save();
}

async function work() {
  if (mem && Date.now() - memAt < 60000) return mem;
  if (busy) return busy;
  busy = (async () => {
    const asks = [], at = [];
    for (const g of GROUPS) for (const k of g.of) { at.push(g.id); asks.push(typeof k === 'string' ? THINGS[k] : k); }
    const [lib, found, petIds] = await Promise.all([library.load(), search.findThingsSure(asks), pets.available() ? pets.ids('all').catch(() => null) : null]);
    learnNames(lib.list);
    const out = new Map(GROUPS.map((g) => [g.id, { sure: new Set(), maybe: new Set() }]));
    found.forEach((f, i) => { const o = out.get(at[i]); for (const id of f.ids) (f.sure.has(id) ? o.sure : o.maybe).add(id); });
    if (petIds) for (const id of petIds) out.get('pets').sure.add(id);
    const m = new Map();
    for (const g of GROUPS) {
      const { sure, maybe } = out.get(g.id), a = of(g.id), yes = test(a.yes), no = test(a.no), files = g.of.map((k) => (typeof k === 'string' && THINGS[k].file) || []).flat();
      const inn = [], wait = [];
      for (const it of lib.list) {
        if (it.type !== 'image') continue;
        const id = String(it.id);
        if (no(it)) continue;
        if (sure.has(id) || yes(it) || (files.length && files.some((f) => `${it.cloud ? '' : it.bucketName || ''} ${it.name || ''}`.toLowerCase().includes(f)))) inn.push(it);
        else if (maybe.has(id)) wait.push(it);
      }
      m.set(g.id, { items: inn, waiting: wait });
    }
    mem = m; memAt = Date.now();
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
