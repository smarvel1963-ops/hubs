// album-view.js - C:\MarvelApps\photohub\www\js\lib\album-view.js
// 0.17.0 ALBUMS PAGE VIEW (Scott 12/11 "Yes, build them", from his 11/25 design): the On Phone / Cloud switch, "Albums (N)" sorted by
// name / newest / most photos, a picture grid or a list, and each album's phone / cloud badge.
// The view is kept on this phone only (localStorage). It is a way of LOOKING at the albums: it never changes an album, a photo or the cloud.

export const KEY = 'photohub.albumsView';
export const SORTS = [
  { id: 'name', label: 'Name (A to Z)' },
  { id: 'new', label: 'Newest first' },
  { id: 'most', label: 'Most photos' },
];
const WHERE = ['phone', 'cloud'];

/** { where: 'phone' | 'cloud', sort: 'name' | 'new' | 'most', list: true for the list }. where falls back to defWhere; sort to 'new'
 *  (newest made first - the order Your albums always had). */
export function loadView(defWhere = 'phone') {
  let v = null;
  try { v = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { v = null; }
  v = v && typeof v === 'object' ? v : {};
  return {
    where: WHERE.includes(v.where) ? v.where : (WHERE.includes(defWhere) ? defWhere : 'phone'),
    sort: SORTS.some((s) => s.id === v.sort) ? v.sort : 'new',
    list: v.list === true,
  };
}
export function saveView(v) {
  const clean = { where: WHERE.includes(v.where) ? v.where : 'phone', sort: SORTS.some((s) => s.id === v.sort) ? v.sort : 'new', list: v.list === true };
  try { localStorage.setItem(KEY, JSON.stringify(clean)); } catch (e) { /* private mode: this visit only */ }
  return clean;
}

/** How many of an album's photos are on this phone, and how many are kept in the cloud.
 *  a: an album as lib/mine.js keeps it ({ members, sha: {key: sha256}, cloud: {sha256: +when in / -when out} }).
 *  onPhone(key): true when that member is here (phone app: on the phone; web version: picked this visit).
 *  In the cloud = a member whose backup is known (its cloud name), or a photo put in the album on another phone / the web. Counted once each. */
export function whereCounts(a, onPhone = () => true) {
  if (!a) return { phone: 0, cloud: 0 };
  const members = Array.isArray(a.members) ? a.members : [];
  const sha = a.sha && typeof a.sha === 'object' ? a.sha : {};
  const cloud = a.cloud && typeof a.cloud === 'object' ? a.cloud : {};
  let phone = 0;
  const inCloud = new Set();
  for (const k of members) {
    if (onPhone(k)) phone++;
    if (sha[k]) inCloud.add(sha[k]);
  }
  for (const [s, t] of Object.entries(cloud)) if (Number(t) > 0) inCloud.add(s);
  return { phone, cloud: inCloud.size };
}

/** The album's count for the picked side of the switch. */
export const countFor = (a, where) => Math.max(0, Number(where === 'cloud' ? a.cloud : a.phone) || 0);

/** The albums in the picked order. The home folders (Family, Personal Info, Cool Stuff) always stay first, in their own order
 *  (Scott 11/27: they "always head Your albums"). Any other sort value keeps the order the albums came in. */
export function sortAlbums(list, sort, where = 'phone', isHome = () => false) {
  const home = list.filter((a) => isHome(a.id));
  const rest = list.filter((a) => !isHome(a.id));
  const byName = (x, y) => String(x.name || '').localeCompare(String(y.name || ''), undefined, { sensitivity: 'base', numeric: true });
  if (sort === 'name') rest.sort(byName);
  else if (sort === 'new') rest.sort((x, y) => (Number(y.created) || 0) - (Number(x.created) || 0) || byName(x, y));
  else if (sort === 'most') rest.sort((x, y) => countFor(y, where) - countFor(x, where) || byName(x, y));
  return [...home, ...rest];
}

/** The tile's small line for the picked side, e.g. "12 on this phone" / "Not in the cloud yet". web: the web version's phone side is
 *  the photos picked this visit (it can't see the rest of the phone), so it says so. */
export function subFor(a, where, web = false) {
  const n = countFor(a, where);
  const fmt = (x) => Number(x).toLocaleString('en-US');
  if (where === 'cloud') return n ? `${fmt(n)} in the cloud` : 'Not in the cloud yet';
  if (web) return n ? `${fmt(n)} picked` : 'None picked here';
  return n ? `${fmt(n)} on this phone` : 'None on this phone';
}
