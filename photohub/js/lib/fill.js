// fill.js - C:\MarvelApps\photohub\www\js\lib\fill.js
// ALBUMS THAT FILL THEMSELVES (0.20.0, Scott 12/12: "hold a button down then a screen pops up for you to type in what stuff you want in
// there like name of vaction or car or whatever"). An album made that way keeps its sentence here ('photohub.fill', on this phone). With
// "Keep adding new ones" on, photos that fit it later go in by themselves when Photo Hub is SURE (a person you named, a place, a date, a thing
// the reader is sure of); the others wait on the Organizer screen. A photo you took out, or said no to, never comes back by itself.
// The album itself is an ordinary album (lib/mine.js): it syncs, and nothing is copied, moved or deleted.
//   rule = { text, bd: [the birthdays it meant when it was saved], off: [chips taken off], keep: true / false, no: [photo names], ok: [photo names taken out by Undo, not by hand], at }
//   run()      looks at every rule (at most every 10 minutes by itself) -> how many photos went in
//   waiting()  -> [{ id, name, text, items }] photos to ask about        set() / get() / drop() = the rule of an album

import * as mine from './mine.js';
import * as library from './library.js';
import { ask } from './ask.js';
import { shaOf } from './album-sync.js';
import * as account from './account.js';

const KEY = 'photohub.fill', MAX_NO = 8000, EVERY = 10 * 60 * 1000, SOON = 60 * 1000;
export const MAX_ALBUM = 5000;        // photos in one self-filling album
export const MAX_GO = 2000;           // photos that go in by themselves at one time
let rules = null;
const all = () => { if (!rules) { try { rules = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { rules = {}; } } return rules; };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(rules)); return true; } catch (e) { return false; } };

/** The answer is every photo there is (only small words, only "photos", or each part taken off): nothing to fill an album with. */
export const tooWide = (r) => r.plain || !r.chips.some((c) => !c.off && !c.soft) || r.parts.every((p) => p.kind === 'type' && p.id === 'image');
export const get = (id) => all()[id] || null;
/** -> false when this phone has no room to keep it. */
export function set(id, rule) { all()[id] = { text: '', off: [], keep: true, no: [], at: Date.now(), ...(all()[id] || {}), ...rule }; again(); return save(); }
export function drop(id) { if (all()[id]) { delete rules[id]; save(); again(); } }
/** The birthdays these parts of a sentence stand for (0.23.0). */
export const birthdaysIn = (parts) => (parts || []).flatMap((p) => (p.kind === 'birthday' ? p.ids : [...birthdaysIn(p.any), ...birthdaysIn(p.q)]));
export const nameOf = (it) => { const s = shaOf(it); return s ? `c:${s}` : mine.sigOf(it); };
const namesOf = (it) => { const a = mine.sigOf(it), b = nameOf(it); return a === b ? [a] : [a, b]; };
/** These never go into that album by themselves (until you put them in yourself). */
export function never(id, items) {
  const r = all()[id]; if (!r) return () => {};
  const was = r.no.slice(), have = new Set(r.no);
  for (const it of items) for (const n of namesOf(it)) if (!have.has(n)) { have.add(n); r.no.push(n); }
  if (r.no.length > MAX_NO) r.no.splice(0, r.no.length - MAX_NO);
  save(); again();
  return () => { const x = all()[id]; if (x) { x.no = was; save(); again(); } };
}
/** Undo is about to take these out of the album: that is not a "no", they may be asked about or go in again. */
export function forgive(id, items) { const r = all()[id]; if (r) { r.ok = [...new Set([...(r.ok || []), ...items.flatMap(namesOf)])].slice(-MAX_NO); save(); again(); } }
/** Photos taken out of the album by hand since the last look: remembered as "never". */
function learnTakenOut(id, r) {
  const a = mine.albumList().find((x) => x.id === id); if (!a) return;
  const inn = new Set(a.members), have = new Set(r.no), out = [];
  if (r.ok && r.ok.length) {   // taken out by Undo: not a no - until it is put in again
    const n = r.ok.length, shas = new Set(a.members.map((k) => a.sha[k])); r.ok = r.ok.filter((k) => !inn.has(k) && !(k.startsWith('c:') && (a.cloud[k.slice(2)] > 0 || shas.has(k.slice(2))))); if (r.ok.length !== n) save();
    for (const k of r.ok) { have.add(k); if (a.sha[k]) have.add(`c:${a.sha[k]}`); }
    for (const [k, s] of Object.entries(a.sha)) if (have.has(`c:${s}`) && !r.no.includes(`c:${s}`)) have.add(k);
  }
  const put = (n) => { if (n && !have.has(n)) { have.add(n); out.push(n); } };
  for (const k of Object.keys(a.at)) if (!inn.has(k)) { put(k); if (a.sha[k]) put(`c:${a.sha[k]}`); }
  for (const [sha, t] of Object.entries(a.cloud)) if (t < 0 && !(a.swap && a.swap[sha])) put(`c:${sha}`);
  if (out.length) { r.no.push(...out); if (r.no.length > MAX_NO) r.no.splice(0, r.no.length - MAX_NO); save(); }
}

let wait = new Map(), lastRun = 0, dirty = true, busy = null, full = false;
/** true when albums stopped filling themselves because this phone's room for album lists is nearly used up. */
export const isFull = () => full;
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const tell = () => { for (const f of listeners) { try { f(); } catch (e) { /* a screen that left */ } } };
const again = () => { dirty = true; };
/** A photo you said no to before it was backed up is remembered by its content too, as soon as that is known (so it holds when the phone copy goes). */
function learnNames(r, list) { const no = new Set(r.no), add = []; if (!no.size) return; for (const it of list) if (!it.cloud && no.has(mine.sigOf(it))) { const n = nameOf(it); if (!no.has(n)) { no.add(n); add.push(n); } } if (add.length) { r.no.push(...add); save(); } }

export function run({ now = false } = {}) {
  if (busy) return busy;
  if (!now && Date.now() - lastRun < (dirty ? SOON : EVERY)) return Promise.resolve(0);
  busy = (async () => {
    let went = 0, room = null;
    dirty = false; full = false;
    const lib = Object.keys(all()).length ? (await library.load().catch(() => library.peek())).list : [];
    const next = new Map();
    for (const [id, r] of Object.entries(all())) {
      const a = mine.albumList().find((x) => x.id === id);
      if (!a) { if (library.peek().list.length) { /* the album was deleted (here or on another phone) */ delete rules[id]; save(); } continue; }
      learnTakenOut(id, r); learnNames(r, lib);
      if (!r.keep || !r.text) continue;
      const res = await ask(r.text, { off: r.off });
      if (tooWide(res) || res.moves) continue;
      const inn = mine.inAlbums([id]), no = new Set(r.no), fresh = res.list.filter((it) => !inn(it) && !namesOf(it).some((n) => no.has(n)));
      const size = a.members.length + Object.values(a.cloud).filter((t) => t > 0).length;
      const other = birthdaysIn(res.parts).some((b) => !(r.bd || []).includes(b)), isSure = (it) => !other && res.sure(it);   // it means a birthday now that it did not mean then: you say
      let sure = fresh.filter(isSure).slice(0, Math.max(0, Math.min(MAX_GO, MAX_ALBUM - size)));
      if (all()[id] !== r || !r.keep) continue;   // changed meanwhile
      if (sure.length) {
        if (room === null) room = mine.roomFor();
        if (sure.length > room) { full = true; sure = sure.slice(0, room); }
        const n = sure.length ? mine.addManyToAlbum(id, sure) : 0; went += n; room -= n;
        if (mine.lastAddFull()) { full = true; room = 0; }
      }
      const ask2 = fresh.filter((it) => !isSure(it));
      if (ask2.length) next.set(id, { id, name: a.name, text: r.text, items: ask2 });
    }
    wait = next; lastRun = Date.now();
    tell();
    return went;
  })().catch(() => 0).finally(() => { busy = null; });
  return busy;
}
/** What to ask about, without the photos that were answered or put in since the last look. */
export async function waiting() {
  await run({ now: !lastRun || dirty });
  return [...wait.values()].filter((w) => all()[w.id]).map((w) => { const inn = mine.inAlbums([w.id]), no = new Set(all()[w.id].no); return { ...w, items: w.items.filter((it) => !inn(it) && !namesOf(it).some((n) => no.has(n))) }; }).filter((w) => w.items.length);
}
// another account: what is waiting may be photos of the account before (its cloud-only ones)
account.onChange(() => { wait = new Map(); lastRun = 0; dirty = true; });

let timer = null, on = false;
export function start() {
  if (on) return;
  on = true;
  // news (the cloud's list, a rule) is looked at within a minute or so; without news at most every 10 minutes
  const soon = (ms) => { if (!Object.keys(all()).length) return; clearTimeout(timer); timer = setTimeout(() => run(), Math.max(ms, lastRun + (dirty ? SOON : EVERY) - Date.now())); };
  library.onChange(() => { dirty = true; soon(20000); });
  try { document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(5000); }); } catch (e) { /* no screen (tests) */ }   // back in Photo Hub: there may be new photos
  mine.onAlbumsEdited(() => { for (const [id, r] of Object.entries(all())) learnTakenOut(id, r); });
  soon(8000);
}

// ---------------------------------------------------------------- the name already filled in
export function nameFor(parts, trips = []) {
  const what = parts.filter((p) => !p.not && !['type', 'fav', 'where', 'unseen', 'pair', 'color', 'date'].includes(p.kind));
  const when = parts.filter((p) => !p.not && p.kind === 'date').map((p) => p.label), video = parts.some((p) => p.kind === 'type' && p.id === 'video');
  let s = trips.length === 1 && what.length === 1 ? `${trips[0].name} ${trips[0].when}` : what.map((p) => p.label).join(' & ');
  if (when.length) s = s ? `${s} ${when.join(' ')}` : when.join(' ');
  if (video) s = s ? `${s} videos` : 'Videos';
  return s.slice(0, 40).trim();
}
