// folder-plan.js - C:\MarvelApps\photohub\www\js\lib\folder-plan.js
// 0.36.0 RENAME AND FILE MANY FOLDERS AT ONCE (Scott 12/24: "You need to be able to rename folders in photo app and then file them where you want
// as well all is one batch just by clicking"). What one batch does, worked out BEFORE anything is saved: every folder that changes (the picked ones
// and every folder inside them) and its new place - or why it can not be done: a name that is there already (two folders would turn into one, on
// the PC too, where "Beach" and "beach" are the same folder), a folder put inside itself, two picked folders given the same name, too deep for the
// PC. Nothing here talks to the cloud: lib/folders.js moveMany() saves what this says.

import { cleanSeg, cleanPath, LIMITS } from './folder-merge.js';

const low = (s) => String(s).toLowerCase();
const parentOf = (p) => p.split('/').slice(0, -1).join('/');
const lastOf = (p) => p.split('/').pop();
/** p is top or inside it (big or small letters are the same, as on the PC) */
const within = (p, top) => { const a = low(p), b = low(top); return a === b || a.startsWith(b + '/'); };
const placeWords = (p) => (p ? `"${lastOf(p)}"` : 'Folders');
/** A name for one folder: one level (a / or \ becomes -), made safe for Windows like every folder name. */
export const cleanName = (n) => cleanSeg(String(n == null ? '' : n).replace(/[/\\]+/g, '-'));

/**
 * all   every folder from the cloud: [{ id, p }]
 * picks the paths of the picked folders (a folder that only holds folders has no id of its own - its path is enough)
 * to    null / undefined: each stays where it is; '' : the top (Folders); 'Trips/2026' : inside that folder
 * names { oldPath: 'new name' } - one that is missing keeps its name
 * -> { saves: [{ id, from, p }] (parents first), moves: [{ from, to }] (the picked ones that change), error: '' or why not, bad: the path it is about }
 */
export function planMoves(all, picks, { to = null, names = {} } = {}) {
  const out = (error, bad = '') => ({ saves: [], moves: [], error, bad });
  const folders = (all || []).filter((f) => f && f.id && f.p);
  // a place is spelt the way it is already (big or small letters): "trips/New" goes into "Trips" - never a second "trips" the app can't show
  const seg = new Map();
  for (const f of folders) { let k = ''; for (const x of f.p.split('/')) { k = k ? `${k}/${low(x)}` : low(x); if (!seg.has(k)) seg.set(k, x); } }
  const fit = (q) => { let k = ''; return q.split('/').map((x) => { k = k ? `${k}/${low(x)}` : low(x); return seg.get(k) || x; }).join('/'); };
  const P = [];
  for (const raw of picks || []) { const p = cleanPath(raw); if (p && !P.some((q) => low(q) === low(p))) P.push(p); }
  if (!P.length) return out('Pick a folder first');
  for (const p of P) { const top = P.find((q) => q !== p && within(p, q)); if (top) return out(`"${lastOf(p)}" is inside "${lastOf(top)}" - pick folders that sit side by side`, p); }
  // a picked folder that was deleted or moved on another device after the screen showed it
  for (const p of P) if (!folders.some((f) => within(f.p, p))) return out(`"${lastOf(p)}" isn't there any more - it was moved or deleted on another device`, p);
  const dest = to == null ? null : fit(cleanPath(to));
  if (dest) { const self = P.find((p) => within(dest, p)); if (self) return out(`"${lastOf(self)}" can't go inside itself`, self); }
  const nm = names || {};
  const want = [];
  for (const p of P) {
    const has = Object.prototype.hasOwnProperty.call(nm, p);
    const name = has ? cleanName(nm[p]) : lastOf(p);
    if (!name) return out(`Give "${lastOf(p)}" a name`, p);
    const parent = dest == null ? parentOf(p) : dest;
    want.push({ from: p, to: parent ? `${parent}/${name}` : name, name, parent });
  }
  const moving = want.filter((w) => w.to !== w.from);
  if (!moving.length) return { saves: [], moves: [], error: '', bad: '' };
  const seen = new Map();
  for (const w of moving) {
    const k = low(w.to);
    // a folder can't take the place of the folder it sits in (Windows can't put A\\B where A is while B is still inside it)
    if (low(w.from).startsWith(k + '/')) return out(`"${lastOf(w.from)}" sits inside a folder named "${w.name}" now - give it another name`, w.from);
    // a name another folder has NOW is taken - also one that moves away in this same step (a swap is two steps: the PC renames one folder at a
    // time, so it would meet the other one still there); a folder that only holds folders is taken too (the moved one would turn into it)
    const other = folders.find((f) => !within(f.p, w.from) && (low(f.p) === k || low(f.p).startsWith(k + '/')));
    if (other) return out(`${placeWords(w.parent)} has a folder named "${w.name}" already - give "${lastOf(w.from)}" another name`, w.from);
    if (seen.has(k)) return out(`"${lastOf(seen.get(k))}" and "${lastOf(w.from)}" would both be "${w.name}" - give one another name`, w.from);
    seen.set(k, w.from);
  }
  for (const a of moving) for (const b of moving) if (a !== b && low(b.to).startsWith(low(a.to) + '/')) return out(`"${lastOf(b.from)}" can't go inside "${lastOf(a.from)}" in the same step`, b.from);
  const saves = [];
  for (const w of moving) {
    const mine = folders.filter((f) => within(f.p, w.from)).map((f) => ({ id: f.id, from: f.p, p: w.to + f.p.slice(w.from.length) }));
    for (const s of [{ p: w.to }, ...mine]) {
      if (cleanPath(s.p) !== s.p) {
        return out(s.p.split('/').length > LIMITS.depth ? `"${lastOf(w.from)}" would be too deep there - your PC takes at most ${LIMITS.depth} folders inside each other`
          : `"${lastOf(w.from)}" would get too long a name there for your PC - pick a shorter name or another place`, w.from);
      }
    }
    mine.sort((x, y) => x.p.split('/').length - y.p.split('/').length);
    saves.push(...mine);
  }
  return { saves, moves: moving.map((w) => ({ from: w.from, to: w.to })), error: '', bad: '' };
}
