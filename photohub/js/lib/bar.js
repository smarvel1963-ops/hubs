// bar.js - C:\MarvelApps\photohub\www\js\lib\bar.js
// THE MARVEL BAR in Photo Hub (0.28.0, Scott 12/13: "it gave me hints i like that all our aps should do that"). Home's search box asks "What
// would you like to do?": type or say a few letters and hints show - a page, one of your albums, a trip, a town, a person, a tag - and what
// you typed can always be looked up in your photos (Search, lib/ask.js). The box itself is www/marvelbar.js, the same file as in Scott Hub.
// On this phone only: it reads the lists Photo Hub already keeps, sends nothing and keeps no words. Nothing from the Private Vault is ever
// in it, and a person you hid in People isn't either.

import { icons } from '../icons.js';
import { askText, toast } from '../ui.js';
import { canRead, isNative } from '../native/media-library.js';
import * as faces from '../native/faces.js';
import * as pets from '../native/pets.js';
import * as papers from '../native/papers.js';
import * as lab from '../native/lab.js';
import * as cleanup from '../native/cleanup.js';
import * as shell from '../native/shell.js';
import { albumList, createAlbum, ensureAlbum, HOME_FOLDERS } from './mine.js';
import * as account from './account.js';
import { allTags } from './tags.js';
import { birthdays, dayLabel, own } from './special-days.js';
import * as dayNames from './day-names.js';
import * as trips from './trips.js';
import * as places from './places.js';
import * as look from './look.js';
import * as tour from './tour.js';
import * as updates from './updates.js';
import { formatCount } from './timeline.js';

let ctx = null, add = () => {}, feedback = () => {};
const slow = { trips: [], places: [], people: [], at: 0, busy: false, turn: 0 };   // these take a moment: read when the box opens, shown as they come
const q = encodeURIComponent, photos = (n) => (n ? `${formatCount(n)} ${n === 1 ? 'photo' : 'photos'}` : '');
const go = (hash) => () => ctx.go(hash);

// [id, icon, title, other words for it, where, shown only when, small line]
const PAGES = [
  ['gallery', 'image', 'Gallery', 'photos, pictures, all photos, my photos, timeline', '#gallery'],
  ['videos', 'play', 'Videos', 'movies, clips, recordings', '#videos'],
  ['favorites', 'heart', 'Favorites', 'hearts, loved, best photos', '#photos?type=all&fav=1&title=Favorites'],
  ['albums', 'layers', 'Albums', 'my albums, all albums', '#albums'],
  ['memories', 'calHeart', 'Memories', 'on this day, years ago, this day', '#memories'],
  ['trips', 'plane', 'Vacation Trips', 'trips, vacations, travel, holidays away', '#trips'],
  ['places', 'pin', 'Places', 'map, towns, cities, where was it taken, locations', '#places'],
  ['people', 'people', 'People', 'faces, family, friends, who', '#people', () => faces.available()],
  ['pets', 'paw', 'Pets', 'dogs, cats, dog, cat, animals', '#pets', () => pets.available()],
  ['events', 'calHeart', 'Events', 'birthdays, holidays, christmas, big days, add a birthday', '#events'],
  ['story', 'calHeart', 'Life Story', 'story, my life, chapters, years, old photos, scanned photos', '#story'],
  ['pairs', 'image', 'Before and after', 'compare two photos, side by side, pairs', '#pairs'],
  ['vault', 'lock', 'Private Vault', 'hidden photos, secret, locked, private, hide a photo', '#vault'],
  ['organize', 'sparkles', 'Organizer', 'organize, sort my photos, tidy, suggestions', '#organize'],
  ['sort', 'inbox', 'Unsorted Photos', 'unsorted, to sort, not in an album', '#sort'],
  ['inbox', 'inbox', 'Photo Inbox', 'new photos, latest, just added, downloads', '#inbox'],
  ['lab', 'wand', 'Restore Lab', 'repair, broken, damaged, corrupted, restore, fix a photo, fix a video, won\'t open, won\'t play, half gray', '#lab', () => lab.available()],   // 0.29.0
  ['papers', 'folder', 'Papers & Files', 'papers, receipts, bills, documents, manuals, files, scan', '#papers', () => papers.available()],
  ['folders', 'folder', 'Folders', 'my computer, pc, d drive, computer folders', '#folders'],
  ['cloud', 'cloud', 'Cloud Backup', 'cloud, back up, sync, sign in, google, storage, save my photos', '#storage'],
  ['backup', 'cloudUp', 'Backup Center', 'is it backed up, what is waiting, backup status', '#backup'],
  ['restore', 'phone', 'Get My Photos Back', 'restore, new phone, lost my phone, download my photos, recover', '#restore'],
  ['plan', 'database', 'Storage & Plan', 'space used, how much space, storage used', '#plan'],
  ['cleanup', 'phone', 'Free Up Phone Space', 'phone is full, clean up, make room, space, delete from phone', '#cleanup', () => cleanup.available()],
  ['copies', 'layers', 'Duplicate Cleanup', 'duplicates, same photo twice, copies, doubles, best shot', '#copies', () => cleanup.available()],
  ['screens', 'phone', 'Screenshots', 'clean up screenshots', '#review?kind=screens', () => cleanup.available()],
  ['bigvideos', 'play', 'Big videos', 'large videos, biggest files', '#review?kind=bigvideos', () => cleanup.available()],
  ['blurry', 'image', 'Blurry photos', 'bad photos, out of focus', '#review?kind=blurry', () => cleanup.available()],
  ['alerts', 'bell', 'Notifications', 'alerts, reminders, bell', '#alerts'],
  ['more', 'grid', 'More', 'settings, options, menu, photo access', '#more'],
  ['help', 'help', 'Help', 'questions, how do i, support', '#help'],
];
function pages() {
  const L = PAGES.filter((p) => !p[5] || p[5]()).map(([id, icon, t, y, hash]) => ({ id, svg: icons[icon] || icons.image, t, y, run: go(hash) }));
  L.push({ id: 'fill', svg: icons.sparkles, t: 'Album that fills itself', y: 'smart album, automatic album, auto album, self filling', run: go('#fill') });
  L.push({ id: 'new', svg: icons.plus, t: 'New album', y: 'make an album, create album, start an album', run: async () => { const n = await askText({ title: 'New album', label: 'Give it a name - like "Grandkids", "Beach 2026" or "Recipes".', ok: 'Make album' }); if (n) make(n); } });
  L.push({ id: 'add', svg: icons.plus, t: 'Add photos', y: 'pick photos, more photos, upload, import', run: () => add() });
  const night = look.current() === 'night';
  L.push({ id: 'look', svg: icons[night ? 'sun' : 'moon'] || icons.sparkles, t: night ? 'Bright look' : 'Midnight look', y: 'dark mode, light mode, theme, night mode, night look, midnight, colors', sub: 'Changes right away', run: () => { look.set(night ? 'bright' : 'night'); ctx.rerender(); } });
  // 0.37.1 a picked look stays whatever the phone says (More -> Look): the way back to following the phone, from the ask bar too
  if (look.pick() !== 'auto') L.push({ id: 'lookphone', svg: icons.phone || icons.sparkles, t: 'Phone look', y: 'follow my phone, match my phone, same as my phone, automatic look, system theme', sub: 'Dark or light, the same as your phone', run: () => { look.set('auto'); ctx.rerender(); } });
  L.push({ id: 'tour', svg: icons.play, t: 'How Photo Hub works', y: 'tour, tutorial, learn, show me around', run: () => tour.open() });
  L.push({ id: 'share', svg: icons.share, t: 'Share this app', y: 'tell a friend, send the app, recommend', run: async () => { if ((await shell.shareApp()) === 'copied') toast('Link copied - paste it in a text or an email'); } });
  if (window.appSend) L.push({ id: 'sendapp', svg: icons.share, t: 'Send an app to someone', y: 'all our apps, list of apps, other apps, more apps, tell a friend', run: () => {   // 0.33.0 the same list as the last row of More
    const row = document.createElement('div'); row.dataset.appsend = 'photohub'; if (isNative()) row.dataset.store = '1'; window.appSend.open(row);
  } });
  L.push({ id: 'feedback', svg: icons.mail, t: 'Send feedback', y: 'contact, something is wrong, report a problem, email you', run: () => feedback() });
  if (shell.canRate()) L.push({ id: 'rate', svg: icons.star, t: 'Rate this app', y: 'review, stars, google play', run: () => shell.rateApp() });
  if (updates.canCheck()) L.push({ id: 'update', svg: icons.sparkles, t: 'Check for updates', y: 'update, new version, version', run: () => updates.checkFromMenu() });
  return L;
}
const make = (name) => { createAlbum(name); ctx.go('#albums'); toast(`Album "${name}" made`); };

function things() {
  const out = [], put = (g, id, icon, t, sub, hash, o = {}) => { if (t) out.push({ id: `${g}-${id}`, g, svg: icons[icon] || icons.image, t, sub, run: go(hash), ...o }); };
  for (const a of albumList()) put('album', a.id, 'layers', a.name, 'Album', `#photos?type=all&album=${q(a.id)}&title=${q(a.name)}`, { y: 'album', w: 4 });
  const have = new Set(albumList().map((a) => a.id));   // Home's three folders are made the first time they are opened
  for (const f of HOME_FOLDERS) if (!have.has(f.id)) put('album', f.id, 'folder', f.name, 'Album', '', { y: 'album', run: () => { ensureAlbum(f.id); ctx.go(`#photos?type=all&album=${q(f.id)}&title=${q(f.name)}`); } });
  for (const t of allTags()) put('tag', t.tag, 'image', t.tag, ['Tag', photos(t.n)].filter(Boolean).join(' · '), `#photos?tag=${q(t.tag)}&title=${q(t.tag)}`, { y: 'tag', w: 1 });
  for (const t of slow.trips) put('trip', t.id, 'plane', t.name, ['Trip', t.when, photos(t.count)].filter(Boolean).join(' · '), `#photos?type=all&trip=${q(t.id)}&title=${q(t.name)}`, { y: 'trip, vacation', m: `${t.towns.join(' ')} ${t.when}`, w: 3 });
  for (const p of slow.places) put('place', p.key, 'pin', p.label, ['Place', photos(p.count)].filter(Boolean).join(' · '), `#photos?type=all&place=${q(p.key)}&title=${q(p.label)}`, { y: 'place, town', w: 2 });
  for (const p of slow.people) if (p.name && !p.hidden) put('person', p.id, 'people', p.name, ['Person', photos(p.photos)].filter(Boolean).join(' · '), `#person?id=${q(p.id)}`, { y: 'person', w: 5 });
  for (const b of birthdays()) put('day', b.id, 'calHeart', `${own(b.name)} birthday`, dayLabel(b), `#photos?type=all&day=${q(`b:${b.id}`)}`, { y: 'birthday' });
  for (const d of dayNames.all()) put('named', d.day, 'calHeart', d.name, 'A day you named', `#gallery?q=${q(d.name)}`, { y: 'day, event' });
  return out;
}
/** Trips, towns and people come from slower lists: read when the box opens (at most every 2 minutes) and put in as each one arrives. */
async function warm() {
  const my = slow.turn, take = (key, p) => Promise.resolve(p).then((l) => { if (my !== slow.turn) return; slow[key] = l || []; window.MarvelBar.refresh(); }).catch(() => {});
  take('people', faces.available() ? faces.status().then((s) => (s.on ? faces.people({ all: true }) : [])) : []);   // asked every time: People may have been turned off
  if (slow.busy || Date.now() - slow.at < 120000 || !canRead(ctx.access)) return;
  slow.busy = true; slow.at = Date.now();
  await Promise.all([take('trips', trips.list()), take('places', places.list())]);
  slow.busy = false;
}
const ALBUM = /^\s*(?:make|create|start|add|new)\s+(?:an?\s+|me\s+an?\s+)?(?:new\s+)?album\s*(?:called|named|for|:)?\s+(.{1,40})$/i;
const LOOK_FOR = /^\s*(?:please\s+)?(?:find|show|search|look)(?:\s+(?:me|for))*\s+(?:(?:all|my|the)\s+)*(?:(?:photos?|pictures?|pics?|videos?)\s+(?:of|from|with|in|at)\s+)?/i;
function extra(text, Q, best) {
  const a = text.match(ALBUM), what = text.replace(LOOK_FOR, '').trim() || text;
  if (a) return [{ svg: icons.plus, t: `New album "${a[1].trim()}"`, sub: 'Makes it, empty. Then pick photos for it.', say: 'Make', sure: true, run: () => make(a[1].trim()) }];
  if (best >= 95 && !/^\s*(find|show|search|look)\b/i.test(text)) return [];
  return [{ svg: icons.search, t: `Find photos: "${what}"`, sub: 'A thing, a person, a place, a year, a word in the picture', say: 'Search', look: true, sure: best < 78 || LOOK_FOR.test(text), run: () => ctx.go(`#gallery?q=${q(what)}`) }];
}
/** talk = start with the mic. The old way (the Gallery's own search) is there if the box could not load. */
export function open(talk = false) { if (!window.MarvelBar) { ctx.go('#gallery?focus=1'); return; } window.MarvelBar.open(talk); warm(); }
places.onChange((x) => { const st = x && 'running' in x ? x : places.status(); if (!st.running) slow.at = 0; });   // where photos were taken was read again (Places, Trips)
account.onChange(() => Object.assign(slow, { trips: [], places: [], at: 0, turn: slow.turn + 1 }));   // another account has its own places and trips
export function start(c, o = {}) {
  ctx = c; add = o.add || add; feedback = o.feedback || feedback;
  if (!window.MarvelBar) return;
  window.MarvelBar.start({
    id: 'photohub', name: 'Photo Hub', color: '#4a4fc4', on: '#fff', dark: () => look.current() === 'night',
    go: pages, find: things, add: extra,
    now: () => (canRead(ctx.access) ? ['memories', 'albums', 'fill', 'favorites'] : ['add', 'cloud', 'tour']),
    foot: 'Find your photos, albums, trips and people, or open a page. What you type stays on this phone.',
  });
}
