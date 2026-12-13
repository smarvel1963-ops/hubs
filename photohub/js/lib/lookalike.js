// lookalike.js - C:\MarvelApps\photohub\www\js\lib\lookalike.js
// LOOK-ALIKE DUPLICATES (12/06, Scott: "we need duplication button removal") - phone app with the photo reader (0.13.0). The reader
// (SearchWorker) keeps a picture fingerprint of every photo; SearchCore.lookalikes groups photos whose fingerprints are within 4 bits:
// the same picture saved again at another size or quality, or shots a moment apart. This file turns those groups into photos for
// Duplicate Cleanup (screens/copies.js):
//   - photos no longer on the phone and videos drop out; a photo of another shape (width : height more than 8% apart) never joins a group;
//   - an exact copy's extra copies are left to the exact-copy list above it (only the copy it keeps stays here);
//   - the photo that stays: a favorite or a photo you keep (hearted, in an album, tagged), else the most pixels, the biggest file, the oldest;
//   - SURE groups (every photo within 2 bits of the first) start with their SMALLER copies ticked (fewer pixels than the photo that
//     stays - a re-saved copy); same-size look-alikes (screenshots, receipts, burst shots) and every other group start with nothing
//     ticked, so the person picks (review 12/06). Favorites and photos you keep are never ticked, one photo of every group always stays;
//   - a photo edited since its fingerprint was read drops out until the reader reads it again (mods from SearchPlugin.lookalikes).

import * as search from '../native/search.js';
import { getItems } from '../native/media-library.js';
import { keptIds } from '../native/cleanup.js';
import { isFixedCopy } from './fix.js';   // 0.16.0: a copy made with Fix is never ticked for you

export const SURE = 2;
export const SHAPE = 0.08;

/** width : height, the long side over the short side (a photo turned on its side is the same shape). 0 = unknown. */
export function shapeOf(it) {
  const w = Number(it && it.width) || 0, h = Number(it && it.height) || 0;
  if (!w || !h) return 0;
  return w >= h ? w / h : h / w;
}
const pixels = (it) => (Number(it.width) || 0) * (Number(it.height) || 0);

/**
 * rawGroups: [{ ids, d }] from the phone; byId: id -> item (photos on the phone now); kept: Set of ids you keep; skip: Set of ids to leave
 * out (exact copies shown above). -> [{ items, keep, d, sure, ticked: [ids] }]
 */
export function shape(rawGroups, byId, kept = new Set(), skip = new Set()) {
  const out = [];
  for (const g of rawGroups || []) {
    // 12/06 (review): the edit each fingerprint was read from (seconds); a photo edited since (a crop...) drops out until it is read again
    const modOf = new Map((g.ids || []).map((id, i) => [String(id), Number((g.mods || [])[i]) || 0]));
    const fresh = (it) => { const m = modOf.get(String(it.id)); if (!m) return true; const dm = Number(it.dateModified) || 0; return !dm || Math.abs((dm > 1e11 ? Math.floor(dm / 1000) : dm) - m) <= 1; };
    let items = (g.ids || []).map(String).filter((id) => !skip.has(id)).map((id) => byId.get(id)).filter((it) => it && it.type !== 'video' && fresh(it));
    if (items.length < 2) continue;
    const s0 = shapeOf(items[0]);
    items = items.filter((it) => { const s = shapeOf(it); return !s0 || !s || Math.abs(s - s0) / s0 <= SHAPE; });
    if (items.length < 2) continue;
    for (const it of items) it.kept = kept.has(String(it.id));
    const mine = (it) => (it.favorite || it.kept ? 1 : 0);
    const fixedCopy = (it) => (isFixedCopy(it.name) ? 1 : 0);   // 0.16.0 (review 12/09): at the same size the ORIGINAL stays, never its Fix copy
    const keep = [...items].sort((a, b) => (mine(b) - mine(a)) || (pixels(b) - pixels(a)) || (fixedCopy(a) - fixedCopy(b)) || ((Number(b.size) || 0) - (Number(a.size) || 0)) || (a.date - b.date))[0];
    const d = Number(g.d) || 0, sure = d <= SURE;
    // 12/06 (review): only a SMALLER copy starts ticked (fewer pixels than the photo that stays - a real re-save). Screenshots of one
    // app, receipts or burst shots can look this alike at the same size and still be different photos: those start unticked
    const kp = pixels(keep);
    // 12/09 (0.16.0): a copy made with Fix (IMG_1234_fixed.jpg) looks like its original and a straightened one has fewer pixels - it is
    // the copy the person just chose to make, so it never starts ticked (it still shows in the group to pick by hand)
    const ticked = sure ? items.filter((it) => it !== keep && !it.favorite && !it.kept && !isFixedCopy(it.name) && kp > 0 && pixels(it) > 0 && pixels(it) < kp).map((it) => String(it.id)) : [];
    out.push({ items, keep: String(keep.id), d, sure, ticked });
  }
  return out;
}

/** 0.27.0 shots of the same thing, not copies: 2 to 12 photos of one size, none of them a smaller copy. Photo Hub can say which came out best. */
export const isBurst = (g) => g.items.length >= 2 && g.items.length <= 12 && !g.ticked.length && pixels(g.items[0]) > 0 && g.items.every((it) => pixels(it) === pixels(g.items[0]) && !isFixedCopy(it.name));
/** What the phone found, in words (r = search.bestShot). */
export function bestWords(r, g) {
  if (!r) return 'Could not look at these right now. Try again in a minute.';
  if (!r.best || !g.items.some((it) => String(it.id) === r.best)) return 'They came out about the same. Keep the one you like best.';
  const l = r.shots || [], s = l.find((x) => x.id === r.best) || {}, rest = l.filter((x) => x !== s), top = Math.max(0, ...l.map((x) => Number(x.sharp) || 0)), why = [];
  if (s.faces > 0 && s.open >= 0.5) why.push('the eyes are open');
  else if (s.faces > 0 && s.open >= 0 && rest.every((x) => s.open > x.open + 0.1)) why.push('the eyes are more open than in the others');
  if (top && s.sharp >= top) why.push('it is the sharpest'); else if (top && s.sharp >= top * 0.8) why.push('it is sharp');
  return `This one looks best${why.length ? `: ${why.join(' and ')}` : ''}. It is only a suggestion - have a look yourself.`;
}

/** The look-alike groups on this phone now -> { groups, compared } (null without the reader). skip: exact-copy extras to leave out. */
export async function find(skip = new Set()) {
  const r = await search.lookalikes();
  if (!r) return null;
  const ids = [...new Set(r.groups.flatMap((g) => (g.ids || []).map(String)))];
  const byId = new Map();
  for (let i = 0; i < ids.length; i += 500) for (const it of await getItems(ids.slice(i, i + 500)).catch(() => [])) byId.set(String(it.id), it);
  return { groups: shape(r.groups, byId, new Set(keptIds()), skip), compared: r.compared };
}

/** Right before Android asks: every group a ticked photo belongs to still has a photo that stays and is still on the phone. -> '' or why not. */
export async function stillSafe(groups, ids) {
  const pick = new Set(ids.map(String));
  const touched = groups.filter((g) => g.items.some((it) => pick.has(String(it.id))));
  const all = [...new Set(touched.flatMap((g) => g.items.map((it) => String(it.id))))];
  const here = new Set();
  for (let i = 0; i < all.length; i += 500) for (const it of await getItems(all.slice(i, i + 500)).catch(() => [])) here.add(String(it.id));
  for (const g of touched) if (!g.items.some((it) => !pick.has(String(it.id)) && here.has(String(it.id)))) return 'A photo that was going to stay is no longer on your phone';
  return '';
}
