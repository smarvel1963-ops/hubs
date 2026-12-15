// moves.js - C:\MarvelApps\photohub\www\js\lib\moves.js
// MOVES THAT WAIT (0.29.0, Scott 12/15: "when ever photo is moved it needs to happen soon as settings allow").
// Moving a photo to another ALBUM happens on the spot. A cloud FOLDER (the PC's D:\PhotoHub\Folders) only takes a photo the cloud has, so a photo that
// was not backed up yet used to be left out, and you had to come back and do it again. And without internet a move to a folder just failed.
// Now such a move waits here: the photo goes to the front of the backup line (backup/runner.js), and the moment the cloud has it the move is carried
// out by itself - with Photo Hub closed too (android MovesCore.java, at the first moment the settings allow). Until then the photo stays where it was,
// so it is never nowhere. The move keeps the TIME YOU MADE IT: a later change on another device still wins.
//   createMoves(deps) - everything it needs is handed in, so tests/moves.test.js runs it on the PC. The app's own one is at the end of this file.
// Kept in localStorage 'photohub.moves' = { uid, seq, list: [{ i, t (when), to (folder id), p (its path), fa (from this album), ff ([id, path]: from
// this folder), its: [[key, sha, day, video, name, version]] }], note }. It belongs to one account.

import * as account from './account.js';
import * as F from './folders.js';
import { sigOf, leaveSince } from './mine.js';

const KEY = 'photohub.moves', MOST = 4000, OLD_MS = 120 * 86400000, SHA = /^[0-9a-f]{64}$/;
const rowOf = (i, shaFor) => { const k = sigOf(i), s = i.sha256 || shaFor(k, i.dateModified) || ''; return [k, SHA.test(s) ? s : '', Number(i.fileDate ?? i.date) || 0, i.type === 'video' ? 1 : 0, String(i.name || '').slice(0, 120), Number(i.dateModified) || 0]; };
/** The photo a key stands for, as far as an album needs to know it. */
export function itemOf(key, sha = '') {
  const k = String(key);
  if (k.startsWith('c:')) return { cloud: true, sha256: k.slice(2) };
  if (k.startsWith('n:')) return { id: k.slice(2), sha256: sha };
  const p = k.split('|'); return { web: true, lastModified: p.pop(), size: p.pop(), name: p.join('|'), sha256: sha };
}
const folderName = (p) => String(p || '').split('/').pop();

export function createMoves({ store, uid, shaFor, folders, leave, now = () => Date.now() }) {
  const listeners = new Set();
  let s = null, going = null, again = false, err = '', cut = 0;
  const blank = (u) => ({ uid: u, seq: 1, list: [], note: '' });
  function read() {
    const u = uid() || '';
    if (!s) { try { s = JSON.parse(store.getItem(KEY) || 'null'); } catch (e) { s = null; } if (!s || !Array.isArray(s.list)) s = blank(''); }
    if (u && s.uid !== u) { s = blank(u); err = ''; save(); }   // another account's moves are not yours
    return s;
  }
  function save() { try { if (s.list.length || s.note) store.setItem(KEY, JSON.stringify(s)); else store.removeItem(KEY); return true; } catch (e) { return false; } }
  const tell = () => { for (const f of listeners) { try { f(); } catch (e) { /* a screen that left */ } } };
  const mine = () => { const x = read(); return uid() ? x.list : []; };
  const srcOf = (b) => (b.fa ? `a:${b.fa}` : b.ff ? `f:${b.ff[0]}` : '');
  const tidy = () => { s.list = s.list.filter((b) => b.its.length); };

  return {
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    /** These photos go to that folder as soon as they can. from: { album: id } or { folder: { id, p } } = where they leave. -> how many wait now (cut() = how many there was
     *  no room for) */
    add({ to, from = null, items, at = now() }) {
      cut = 0; let same = 0;
      if (!uid() || !(to && to.id) && !(from && from.folder && from.folder.id)) return 0;   // to null: they only leave that folder
      read();
      const before = JSON.stringify(s.list);
      if (!to) to = { id: '', p: '' };
      const b = { i: s.seq++, t: at, to: to.id, p: to.p, fa: (from && from.album) || '', ff: from && from.folder && from.folder.id ? [from.folder.id, from.folder.p] : null, its: [] }, src = srcOf(b);
      if (b.ff && b.ff[0] === to.id) return 0;
      const keys = new Map(); for (const i of items) { const r = rowOf(i, shaFor); if (!String(r[0]).endsWith(':undefined')) keys.set(r[0], r); }
      for (const o of s.list) {
        const os = srcOf(o);
        if (o.to === to.id && os && !src) { for (const r of o.its) if (keys.delete(r[0])) same++; continue; }   // it goes there already, and leaves its album too
        if (os === src && (src || o.to === to.id) || (o.to === to.id && !os)) o.its = o.its.filter((r) => !keys.has(r[0]));   // the last word counts
      }
      tidy();
      const room = MOST - s.list.reduce((n, o) => n + o.its.length, 0);
      b.its = [...keys.values()].slice(0, Math.max(0, room));
      cut = keys.size - b.its.length;
      if (b.its.length) s.list.push(b);
      if (!save()) { cut = keys.size; s.list = JSON.parse(before); save(); tell(); return same; }   // this phone's room for lists is full: nothing waits, the photos stay where they are
      tell();
      return b.its.length + same;
    },
    cut: () => cut,
    /** Carries out every move whose photos the cloud has. Never throws: what could not go now stays. */
    run() {
      if (going) { again = true; return going; }
      going = (async () => {
        let n = 0;
        do { again = false; n += await pass(); } while (again);
        return n;
      })().finally(() => { going = null; });
      return going;
    },
    /** Is this photo waiting? / every photo that waits (they are backed up first) */
    has(key) { return mine().some((b) => b.its.some((r) => r[0] === key)); },
    keys() { return mine().flatMap((b) => b.its.map((r) => r[0])); },
    /** How many wait, and how many of them the cloud has (they go at the next run). */
    count() { let n = 0, ready = 0; for (const b of mine()) for (const r of b.its) { n++; if (r[1] || shaFor(r[0], r[5])) ready++; } return { n, ready }; },
    /** For the screens: [{ name, n }] - all of them, the ones that leave this album, or the ones that come into this folder. ready: the cloud has them
     *  all, only the folder still has to take them. */
    view({ album = '', folder = '' } = {}) {
      const m = new Map(); let ready = true;
      for (const b of mine()) if ((!album || b.fa === album) && (!folder || b.to === folder)) { m.set(b.p, (m.get(b.p) || 0) + b.its.length); ready = ready && b.its.every((r) => r[1] || shaFor(r[0], r[5])); }
      return { to: [...m].map(([p, n]) => ({ name: folderName(p), n })), n: [...m.values()].reduce((x, y) => x + y, 0), ready: ready && m.size > 0, error: err, note: uid() ? read().note : '' };
    },
    /** They don't move after all: they stay where they are. */
    cancel() { read(); s.list = []; s.note = ''; err = ''; save(); tell(); },
    clearNote() { read(); if (!s.note) return; s.note = ''; save(); tell(); },
    /** These were moved from that album to another album after all: their waiting move out of it is off. */
    drop(album, items) {
      read(); const keys = new Set(items.map((i) => sigOf(i))); let n = 0;
      for (const b of s.list) if (b.fa && b.fa === album) { const k = b.its.length; b.its = b.its.filter((r) => !keys.has(r[0])); n += k - b.its.length; }
      if (n) { tidy(); save(); tell(); }
      return n;
    },
    /** Photos that are not on this phone any more and never reached the cloud can't go anywhere. here(key) -> true / false / null (can't say) */
    prune(here) {
      read(); let n = 0, old = 0;
      for (const b of s.list) { const k = b.its.length, late = now() - b.t > OLD_MS; b.its = late ? [] : b.its.filter((r) => r[1] || shaFor(r[0], r[5]) || here(r[0]) !== false); n += k - b.its.length; if (late) old += k; }
      if (old) s.note = `${old === 1 ? '1 photo' : `${old} photos`} waited four months for a backup and ${old === 1 ? 'stays where it was' : 'stay where they were'}.`;
      if (n) { tidy(); save(); tell(); }
      return n;
    },
    /** What the phone needs to carry them out with Photo Hub closed (android MovesCore.java). Only photos of this phone or with a known cloud name. */
    forPhone() {
      return mine().map((b) => ({ t: b.t, to: b.to, p: b.p, fa: b.fa, ff: b.ff ? { id: b.ff[0], p: b.ff[1] } : null, its: b.its.map((r) => ({ id: r[0].startsWith('n:') ? Number(r[0].slice(2)) || 0 : 0, sha: r[1] || shaFor(r[0], r[5]) || '', d: r[2], v: r[3], n: r[4] })).filter((x) => x.id || x.sha) })).filter((b) => b.its.length);
    },
    heard: () => { s = null; },   // another tab wrote it
  };

  async function pass() {
    let n = 0; err = '';
    for (const b of mine().slice()) {
      const who = uid(), rows = b.its.map((r) => ({ key: r[0], sha: r[1] || shaFor(r[0], r[5]) || '', r })).filter((x) => SHA.test(x.sha));
      if (!rows.length) continue;
      let gone = false, went = rows;
      try {
        // only what is in the folder now may leave the place it came from: one that was taken out of it after this move, on another device, stays where it is
        if (b.to) { const inn = new Set(await folders.add(b.to, b.p, rows.map((x) => ({ sha256: x.sha, date: x.r[2], type: x.r[3] ? 'video' : 'image', name: x.r[4] })), { at: b.t })); went = rows.filter((x) => inn.has(x.sha)); }
        if (uid() !== who) return n;
        if (b.ff && went.length) await folders.remove(b.ff[0], b.ff[1], went.map((x) => x.sha), { at: b.t });
        if (uid() !== who) return n;
        if (b.fa && went.length) leave(b.fa, went.map((x) => itemOf(x.key, x.sha)), b.t);
      } catch (e) {
        if (uid() !== who) return n;
        if (!e || e.code !== 'GONE') { err = (e && e.message) || String(e); continue; }   // no internet, or the cloud is busy: at the next chance
        gone = true;
      }
      const done = new Set(rows.map((x) => x.key)), cur = read().list.find((x) => x.i === b.i);   // the list can have changed meanwhile
      if (cur) cur.its = cur.its.filter((r) => !done.has(r[0]));
      if (gone) s.note = `The folder "${folderName(b.p)}" was deleted, so ${rows.length === 1 ? '1 photo stays where it was' : `${rows.length} photos stay where they were`}.`;
      else n += went.length;
      const stay = gone ? 0 : rows.length - went.length;
      if (stay) s.note = `${stay === 1 ? '1 photo' : `${stay} photos`} did not go to "${folderName(b.p)}": ${stay === 1 ? 'it was' : 'they were'} moved again on another device after that, and the last move counts.`;
      tidy(); save(); tell();
    }
    if (err) tell();
    return n;
  }
}

let shaFor = () => null;
/** The backup runner knows which cloud photo a phone photo is. */
export function setLookup(f) { shaFor = f; }
const nothing = { getItem: () => null, setItem() {}, removeItem() {} };
const room = () => { try { return globalThis.localStorage || nothing; } catch (e) { return nothing; } };
/** The app's own list. */
export const moves = createMoves({
  store: { getItem: (k) => room().getItem(k), setItem: (k, v) => room().setItem(k, v), removeItem: (k) => room().removeItem(k) },
  uid: () => { try { const u = account.available() ? account.current() : null; return u ? u.uid : ''; } catch (e) { return ''; } },
  shaFor: (k, v) => (String(k).startsWith('c:') ? String(k).slice(2) : shaFor(k, v)),
  folders: F, leave: leaveSince,
});
try { globalThis.addEventListener('storage', (e) => { if (e.key === KEY) moves.heard(); }); } catch (e) { /* no window (tests) */ }
