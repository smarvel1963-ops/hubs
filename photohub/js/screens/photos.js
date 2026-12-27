// photos.js - C:\MarvelApps\photohub\www\js\screens\photos.js
// Photos timeline: the phone's REAL photos and videos, newest first, grouped by day. Pages of 120 from
// MediaStore; thumbnails load only for cells on (or near) the screen. Tap = full-size view (read from the phone).
// Params: type=all|image|video, bucket=<album id>, fav=1, title=<header text>, album=<your album>, place=<town>, tag=<one of your tags>.
// 11/24 TAGS (plan step 3): the viewer's Tags button, Tag / Remove tag on many at once, and a list per tag (lib/tags.js).
// 12/06 find=<words>: every photo a search finds (Gallery's "See all"). 0.19.0: a plain sentence (lib/ask.js), one line per "Search inside
//   these"; off=<chips taken off>.
// 0.20.0 group=<id>: a group that fills itself (lib/groups.js); into=<album>: pick photos for that album, find= narrows them.
// 0.36.0 into=own-...: pick photos of a person added by hand on People (lib/own-people.js); new=1 = just added there, so Done opens their page.
// 0.19.0 ONE LIBRARY (Scott 12/12): All Photos, Videos and Favorites show the phone's photos and the ones only in your cloud together,
//   each photo once (lib/library.js); month=YYYY-MM = one month of it. Only the part of the list near the screen is kept as pictures -
//   the rest is an empty space of the same height - so 100,000 photos scroll like 1,000.
// 0.35.0 PICKING FOR ANOTHER APP (lib/attach.js, Scott 12/17): in the window another app opened, every grid picks - one tap sends a photo to
//   that app (or, when it takes several, tap them and then "Send to ..."). Only photos / only videos when that is all the app takes. No
//   Select, Share, Tag, Delete, Send to or slideshow there, and a tap never opens the photo.

import { icons } from '../icons.js';
import { esc, askForPhotoAccess } from '../ui.js';
import { canRead, listMedia, thumbnailUrl, fullImageUrl, heart, myAlbums, hasFullFile, canShare, shareItems } from '../native/media-library.js';
import { canVault, toVault, vaultRow } from './to-vault.js';   // 0.34.0 the one way into the Private Vault
import { albumName, albumsWith, toggleInAlbum, createAlbum, renameAlbum, deleteAlbum, removeManyFromAlbum, addManyToAlbum, lastAddFull, NO_ROOM } from '../lib/mine.js';
import { cloudFullUrl, cloudThumbUrl } from '../lib/cloud-images.js';
import { lazyThumbs } from '../lib/lazy-thumbs.js';   // 0.18.0 fast grids: what is on the screen loads first
import * as library from '../lib/library.js';   // 0.19.0 the phone's photos and the cloud's, each once
import { tagsOf, addTags, removeTag, tagMany, allTags, parseTags, taggedSnapItems } from '../lib/tags.js';
import * as places from '../lib/places.js';
import * as trips from '../lib/trips.js';
import * as events from '../lib/events.js';
import * as pets from '../native/pets.js';
import { everywhere } from '../lib/town-map.js';
import * as special from '../lib/special-days.js';
import { openBirthday } from './birthday.js';
import * as faces from '../native/faces.js';   // 0.14.0 People: one person's photos (phone app)
import * as ownPeople from '../lib/own-people.js';   // 0.36.0 people added by hand
import { replaced } from '../lib/back.js';   // 0.36.0 a screen swapped in place (Done on a new person, Make the pair)
import { askText, openSheet as sheet } from '../ui.js';
import { groupByDay, formatDayLabel, formatBytes, formatDuration, formatCount } from '../lib/timeline.js';
import { attachSwipe } from '../lib/swipe.js';
import { videoHtml } from '../lib/player.js';   // 0.30.0 one player for every video
import { sendMenu } from './sendto.js';
import { isHomeFolder, HOME_FOLDERS, ensureAlbum, inAlbum, inAlbums, holding } from '../lib/mine.js';
import { noteSend, rank } from '../lib/send-use.js';
import { paintStrip } from '../lib/select-strip.js';
import { askDelete } from '../lib/delete.js';   // 11/29 Delete (Scott: "not easy to delete one")
import * as marks from '../lib/backup-marks.js';   // 12/05 Backup Center: the backed-up mark on each photo
import { shaOf } from '../lib/album-sync.js';
import * as F from '../lib/folders.js';
import { moves } from '../lib/moves.js';   // 0.29.0 moves that wait until their photo is backed up
import * as runner from '../backup/runner.js';
import { ask, stepsOf } from '../lib/ask.js';   // 12/06 Photo search: every result (Gallery's "See all"); 0.19.0 plain sentences
import { chipsHtml, notesHtml, noneHtml, paintFaces, listen as listenAsk } from './askbar.js';
import * as viewed from '../lib/viewed.js';
import * as groups from '../lib/groups.js';   // 0.20.0 groups that fill themselves
import * as fill from '../lib/fill.js';       // 0.20.0 albums that fill themselves
import { canFixVideo, openFixVideo } from './fix-video.js';   // 0.22.0 Fix for a video: light, color, turn - a new copy; 0.38.2 also one only in the cloud
import * as looks from '../native/looks.js';   // 0.24.0 photos like this one
import * as pairs from '../lib/pairs.js';   // 0.25.0 before & after
import { openSlideshow } from './slideshow.js';   // 0.25.0
import * as rough from '../lib/rough.js';   // 0.26.0 "about 1985"
import { openRough } from './rough.js';
import * as dayNames from '../lib/day-names.js';
import * as hearts from '../lib/hearts.js';   // 0.27.0 suggested favorites
let heartsDone = false;   // 0.27.0 the suggested favorites were answered: not again until the app is opened again
import { canFix, openFix } from './fix.js';   // 0.16.0 Fix: one-tap picture repairs, saved as a new copy (screens/fix.js)
import * as attach from '../lib/attach.js';   // 0.35.0 picking for another app
import { canRename, renameItem } from '../lib/rename.js';   // 0.39.0 Rename a photo or video, everywhere
import { shownName } from '../lib/names.js';

const PAGE = 120;
const BLOCK = 48;           // cells in one block (12 rows of 4)
const SHOW_MAX = 2000;      // 0.25.0 photos in one slideshow
const KEEP_PX = 2500;       // a block this far from the screen is emptied (its height stays)

export async function render(root, params, ctx) {
  marks.refresh();   // 12/05 the backed-up mark (painted on every grid once known - lib/backup-marks.js)
  let alive = true;
  const forApp = attach.on();   // 0.35.0 this window was opened by another app to pick photos
  const type = attach.typeFor(['all', 'image', 'video'].includes(params.type) ? params.type : 'all');
  const bucketId = params.bucket || null;
  const fav = params.fav === '1';
  const albumId = params.album || null;   // one of your own albums (11/22)
  const placeKey = params.place || null;  // 0.7.0: one town from Places
  const tagKey = params.tag || null;      // 11/24: one of your tags
  const tripId = params.trip || null;     // 11/24: one trip (lib/trips.js)
  const eventId = params.event || null;   // 11/25: one big day (lib/events.js)
  const petKind = params.pet || null;     // 11/25: dogs / cats / other pets (native/pets.js, phone app)
  const personId = params.person || null; // 0.14.0: one person from People (native/faces.js, phone app)
  const dayIs = params.day && special.titleOf(params.day) ? params.day : null, dayYear = /^\d{4}$/.test(params.year || '') ? Number(params.year) : 0;   // 0.23.0 a birthday or a holiday, every year or one
  const findText = (params.find || '').trim() || null;   // 12/06: every search result (Gallery's "See all" - lib/ask.js)
  const chapter = /^\d{4}s?$/.test(params.chapter || '') ? params.chapter : '';   // 0.26.0 a year of Life Story
  const month = /^(\d{4}(-\d\d|s)?|none)$/.test(params.month || '') ? params.month : '';   // 0.19.0 one month
  const group = groups.groupOf(params.group);   // 0.20.0
  const intoOwn = params.into && ownPeople.isOwn(params.into) && ownPeople.get(params.into) ? params.into : null;   // 0.36.0 photos of a person added by hand
  const into = (params.into && albumName(params.into) ? params.into : null) || intoOwn;   // 0.20.0 picking photos for this album
  const intoName = intoOwn ? ownPeople.get(intoOwn).name : into ? albumName(into) : '';
  if (params.day && !dayIs) {   // an old link, or the birthday was taken off
    root.innerHTML = `<div class="empty"><div class="ico">${icons.cake}</div><b>This day is not here any more</b>The birthday may have been taken off.<button class="primary-btn" data-go="#events">Events</button></div>`;
    return () => {};
  }
  const pairing = params.pair === '1';   // 0.25.0 picking the two photos of a before & after pair
  const whole = !bucketId && !albumId && !placeKey && !tagKey && !tripId && !eventId && !petKind && !personId && !dayIs && !group && !findText;   // 0.19.0 the one library
  const title = (into && (intoOwn ? `Pick photos of ${intoName}` : `Pick photos for ${intoName}`)) || (group && group.name) || (albumId && albumName(albumId)) || (dayIs && special.titleOf(dayIs)) || params.title || (tagKey ? '#' + tagKey : '') || (findText ? `Results for "${stepsOf(findText).join(' + ')}"` : '') || (type === 'video' ? 'Videos' : 'All Photos');
  const access = ctx.access;

  root.innerHTML = `<div class="screen">
    <div class="subbar">
      <button class="icon-btn" id="back" aria-label="Back">${icons.back}</button>
      <h1>${esc(title)}</h1><span class="count" id="count"></span><button class="icon-btn" id="show" aria-label="Slideshow" hidden>${icons.play}</button>${eventId ? '<button class="pill-btn" id="dayName">Name</button>' : ''}<button class="pill-btn" id="selBtn">Select</button>${albumId && !isHomeFolder(albumId) ? `<button class="pill-btn" id="albumEdit">Edit</button>` : ''}${dayIs && dayIs.startsWith('b:') ? '<button class="pill-btn" id="bdayEdit">Edit</button>' : ''}
    </div>
    ${into ? `<input class="text-in" id="intoFind" type="text" enterkeyhint="search" autocomplete="off" placeholder="Narrow them - a place, a day, a thing" value="${esc(findText ? findText.split('\n').join(' ') : '')}">` : ''}
    ${dayIs ? '<div class="chips" id="years"></div>' : ''}${bucketId || albumId || placeKey || tagKey || tripId || dayIs || findText || month || chapter || group || into || pairing ? '' : `<div class="chips">
      ${attach.kind() === 'all' ? `<button class="chip ${type === 'all' && !fav ? 'on' : ''}" data-go="#photos?type=all&title=All%20Photos">All</button>` : ''}
      ${attach.kind() !== 'video' ? `<button class="chip ${type === 'image' && !fav ? 'on' : ''}" data-go="#photos?type=image&title=Photos">Photos</button>` : ''}
      ${attach.kind() !== 'image' ? `<button class="chip ${type === 'video' && !fav ? 'on' : ''}" data-go="#videos">Videos</button>` : ''}
      ${access.favoritesSupported ? `<button class="chip ${fav ? 'on' : ''}" data-go="#photos?type=all&fav=1&title=Favorites">Favorites</button>` : ''}
    </div>`}
    <div id="banner"></div>
    <div id="askbar"></div>
    <div id="suggest"></div>${albumId ? '<p class="note" id="mvHere" hidden></p>' : ''}
    <div id="list"></div>
    <div class="sentinel" id="sentinel"></div>
    <div id="status"></div>
    <div class="selbar" id="selbar" hidden><div class="selstrip" id="selStrip" hidden></div><button class="icon-btn" id="selX" aria-label="Stop selecting">${icons.close}</button>
      <b id="selN">Tap photos to pick them</b><span style="flex:1"></span><button class="pill-btn" id="selAll">All</button>
      ${albumId ? '<button class="pill-btn" id="selOut">Take out</button>' : group ? '<button class="pill-btn" id="selNot">Does not belong</button>' : tagKey ? '<button class="pill-btn" id="selUntag">Remove tag</button>' : ''}<button class="pill-btn" id="selShare">Share</button><button class="pill-btn" id="selTag">Tag</button><button class="pill-btn" id="selDel">${icons.trash} Delete</button><button class="primary-btn" id="selSend">${forApp ? esc(`Send to ${attach.app()}`) : pairing ? 'Make the pair' : into ? 'Add' : 'Send to'}</button></div>
  </div>`;

  const list = root.querySelector('#list');
  // 0.7.0 Places: one town's photos (remembered by lib/places.js), a page at a time like every other list
  let town = null;   // 0.24.0 worked out once a visit, the ones only in the cloud too (a list that changes between two pages shows a photo twice)
  const hearts2 = (l) => { for (const i of l) i.favorite = library.isFav(i); return l; };   // 0.32.0 Places and Trips keep their list: the heart is the one it has now
  async function placePage(off) {
    if (!town || off === 0) { const l = (await everywhere()).filter((x) => x.p === placeKey && (x.item.cloud || canRead(access))); town = hearts2(rough.apply(l.map((x) => x.item))).sort(library.newest); const h = root.querySelector('.subbar h1'); if (alive && l.length && l[0].l && h) h.textContent = l[0].l; }
    const all = town;
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  // 11/24 one tag's photos
  // 0.19.0: from the one library, so a tagged cloud photo shows too (and remembered ones this phone won't list: "selected photos only")
  async function tagPage(off) {
    const { list: every, byId: have } = await library.load();
    const all = every.filter((i) => tagsOf(i).includes(tagKey));
    if (!access.web && access.state !== 'granted') { all.push(...taggedSnapItems(tagKey).filter((i) => !have.has(String(i.id)))); all.sort(library.newest); }
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  async function tripPage(off) {
    const t = await trips.find(tripId); const all = hearts2(t ? t.items.filter((i) => i.cloud || canRead(access)) : []);
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  async function personPage(off) {
    const all = rough.inYears(await faces.items(personId));
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  async function dayPage(off) {   // 0.23.0
    const every = await special.items(dayIs), all = dayYear ? await special.items(dayIs, dayYear) : every;
    const ys = off === 0 && alive ? (await special.years(dayIs)) : null, bar = root.querySelector('#years');
    if (ys && bar && alive) bar.innerHTML = ys.length > 1 ? [0, ...ys].map((y) => `<button class="chip ${y === dayYear ? 'on' : ''}" data-go="#photos?type=all&day=${encodeURIComponent(dayIs)}${y ? `&year=${y}` : ''}">${y || 'Every year'}</button>`).join('') : '';
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  async function groupPage(off) {
    const all = rough.inYears(await groups.items(group.id));
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  async function petPage(off) {
    const all = rough.inYears(await pets.items(petKind));
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  let found = null;   // 12/06 the search's results, worked out once per visit
  const offKeys = String(params.off || '').split('\n').filter(Boolean);   // 0.19.0 chips the person took off
  async function findPage(off) {
    if (!found) {
      const r = await ask(findText, { off: offKeys, keep: (it) => (type === 'all' || it.type === type) && (!fav || library.isFav(it) || it.favorite) });
      found = r.list;
      const bar = root.querySelector('#askbar');
      if (alive && bar) {
        bar.innerHTML = chipsHtml(r) + (found.length ? notesHtml(r) : noneHtml(r));
        paintFaces(bar);
        listenAsk(bar, () => ({ r, text: findText, off: offKeys }), (text, o) => { history.replaceState(null, '', `#photos?${new URLSearchParams({ ...params, find: text, off: o.join('\n') })}`); replaced(); ctx.rerender(); });
      }
    }
    const page = found.slice(off, off + PAGE);
    return { items: page, offset: off, total: found.length, hasMore: off + page.length < found.length };
  }
  // 0.19.0 the one library, worked out once per visit (and again when the cloud's list comes in - below)
  // 0.32.0 a big library takes a moment when the app has just opened: the phone's newest photos show at once (library.firstOnes), and the whole list
  // takes over from them when it is here (takeOver below)
  let lib = null, early = null, earlyDone = fav || !!month || !!chapter || !!into || pairing || !canRead(access);
  const pickLib = async () => library.pick((await library.load()).list, { type, fav, month, chapter });
  async function libPage(off) {
    if (!lib && !earlyDone && off === 0) {
      earlyDone = true;
      early = await library.firstOnes(type, PAGE);
      if (early) { setTimeout(takeOver, 0); return { items: early, offset: 0, total: null, hasMore: true }; }
    }
    if (!lib) lib = await pickLib();
    if (early && off === offset && order.length) { const i = lib.findIndex((x) => x.id === order[order.length - 1].id); if (i >= 0) off = i + 1; }   // goes on after the last photo that is on the page
    const page = lib.slice(off, off + PAGE);
    return { items: page, offset: off, total: lib.length, hasMore: off + page.length < lib.length };
  }
  // 0.26.0 a phone folder or an album with photos under a rough year in it: the whole list in hand, so they stand in that year here too
  // 0.28.2 an album always: its line can change while it is open (the cloud's list comes in), and pages cut from two different lines would skip some photos and show others twice
  let years = null;
  async function ownPage(off) {
    if (years === null || off === 0) {
      years = false;
      if (albumId) {
        await F.ready();   // its cloud photos stand on the day the cloud's list says
        if (rough.count()) await library.load().catch(() => null);
        years = rough.inYears((await listMedia({ type, albumId, offset: 0, limit: 1e6 })).items || []);
      }
      const has = bucketId && rough.count() ? (await library.load().catch(() => ({ list: [] }))).list.some((it) => it.rough && it.bucketId === bucketId) : false;
      if (has) {
        const all = [];
        for (let o = 0; alive;) { const r = await listMedia({ type, bucketId, favoritesOnly: fav, offset: o, limit: 500 }), got = r.items || []; all.push(...got); o += got.length; if (!r.hasMore || !got.length) break; }
        years = rough.apply(all).sort(library.newest);
      }
    }
    if (!years) return listMedia({ type, bucketId, favoritesOnly: fav, offset: off, limit: PAGE });
    const page = years.slice(off, off + PAGE);
    return { items: page, offset: off, total: years.length, hasMore: off + page.length < years.length };
  }
  async function eventPage(off) {
    const ev = await events.find(eventId); const all = ev ? ev.items : [];
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  if (eventId) events.find(eventId).then((ev) => { const h = root.querySelector('.subbar h1'); if (alive && ev && h) h.textContent = ev.own || ev.special || ev.name; });
  const dn = root.querySelector('#dayName');   // 0.26.0 a name for a big day
  if (dn) dn.addEventListener('click', async () => {
    const ev = await events.find(eventId), was = dayNames.nameFor(eventId);
    const s = await askText({ title: 'Name this day', label: `${ev ? ev.name : eventId} - like "Jake's graduation". It stays on this phone. Empty = no name.`, value: was, allowEmpty: true, maxLength: 60 });
    if (s === null || s === undefined || s === was || !alive) return;
    if (!dayNames.setName(eventId, s)) { note('Your phone could not keep it - is its storage full?'); return; }
    const h = root.querySelector('.subbar h1'); if (h) h.textContent = dayNames.nameFor(eventId) || (ev && (ev.special || ev.name)) || '';
  });
  if (tripId) trips.find(tripId).then((t) => { const h = root.querySelector('.subbar h1'); if (alive && t && h) h.textContent = `${t.name} · ${t.when}`; });
  if (placeKey) places.label(placeKey).then((l) => { const h = root.querySelector('.subbar h1'); if (alive && l && h) h.textContent = l; });
  const status = root.querySelector('#status');
  const be = root.querySelector('#bdayEdit');
  if (be) be.addEventListener('click', async () => { const r = await openBirthday({ b: special.birthdays().find((b) => `b:${b.id}` === dayIs) }); if (r === 'gone') { if (alive) ctx.go('#events'); } else if (r && alive) ctx.rerender(); });
  const ae = root.querySelector('#albumEdit');
  if (ae) ae.addEventListener('click', () => sheet({ icon: 'image', title, body: 'Rename this album, or delete it. Deleting an album never deletes a photo.',
    actions: [...(fill.get(albumId) ? [{ label: 'Change what goes in', primary: true, onClick: () => ctx.go(`#fill?album=${encodeURIComponent(albumId)}`) }] : [{ label: 'Fill it by itself...', onClick: () => ctx.go(`#fill?to=${encodeURIComponent(albumId)}`) }]),
      { label: 'Rename', primary: !fill.get(albumId), onClick: async () => { const n = await askText({ title: 'Rename album', value: title }); if (n) { renameAlbum(albumId, n); ctx.rerender(); } } },
      { label: 'Delete album', onClick: () => { fill.drop(albumId); deleteAlbum(albumId); ctx.go('#albums'); } }, { label: 'Cancel' }] }));
  root.querySelector('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#home')));
  if (forApp && location.hash === attach.home()) root.querySelector('#back').hidden = true;   // the first page of the pick window: Cancel is at the bottom
  root.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-go]');
    if (chip) ctx.go(chip.dataset.go);
  });

  // ---------- no access yet ----------  (11/22: the web version opens one of your albums anyway - its photos come from the cloud)
  // 0.19.0 one library: without photo access (or before picking on the web) the photos in your cloud still show, with a line on top that asks
  // 0.24.0 review: also a town, a big day, a birthday or holiday, a trip and a tag (the map and the lists show the cloud's photos, so their links have to open)
  const cloudOnly = !canRead(access) && (whole || findText || placeKey || eventId || dayIs || tripId || tagKey) ? (await library.load().catch(() => ({ list: [] }))).list.length > 0 : false;
  if (!alive) return null;
  if (!canRead(access) && !cloudOnly && !((albumId || tripId) && access.web)) {   // 11/25: a trip too (Trips from the cloud)
    const unavailable = access.state === 'unavailable';
    list.innerHTML = `<div class="empty"><div class="ico">${icons.image}</div>
      <b>${unavailable ? 'Your photos show up in the phone app' : 'See your photos here'}</b>
      ${access.web ? 'Pick photos and videos from your phone. They stay on your phone - nothing is uploaded.' : unavailable ? 'This page is running outside the Android app, so there is no photo library to read.' : 'Photo Hub needs your OK to read your photos and videos. It never changes them, and never deletes one unless you choose to.'}
      ${unavailable ? '' : `<button class="primary-btn" id="ask">${access.web ? 'Pick photos' : access.state === 'denied' ? 'Turn on photo access' : 'Allow photo access'}</button>`}</div>`;
    const ask = root.querySelector('#ask');
    if (ask) ask.addEventListener('click', async () => {
      const a = await askForPhotoAccess(ctx.access);
      ctx.setAccess(a);
      if (canRead(a)) ctx.rerender();
    });
    const stopWait = whole || findText ? library.onChange(() => library.load().then((l) => { if (alive && l.list.length) ctx.rerender(); }).catch(() => {})) : null;   // the cloud's list came in
    return () => { alive = false; if (stopWait) stopWait(); };
  }

  if (cloudOnly && access.state !== 'unavailable') {
    root.querySelector('#banner').innerHTML = `<div class="banner"><span style="flex:1">${access.web ? 'These are in your cloud backup. Pick photos from this device to see them here too.' : 'These are in your cloud backup. Allow photo access to see the ones on this phone too.'}</span><button id="more">${access.web ? 'Pick photos' : 'Allow'}</button></div>`;
    root.querySelector('#more').addEventListener('click', async () => { const a = await askForPhotoAccess(ctx.access); ctx.setAccess(a); if (canRead(a)) ctx.rerender(); });
  }
  if (access.state === 'limited') {
    root.querySelector('#banner').innerHTML = `<div class="banner"><span style="flex:1">Photo Hub can see only the photos you picked.</span><button id="more">Choose more</button></div>`;
    root.querySelector('#more').addEventListener('click', async () => {
      const a = await askForPhotoAccess(ctx.access);
      ctx.setAccess(a);
      ctx.rerender();
    });
  }

  // ---------- timeline ----------
  const picked = new Set();       // ids picked with Select (0.6.0)
  const held = new Map();         // 0.35.0 (second review) the pick window: each picked photo itself, so a redraw (Show) never drops one
  const byId = new Map();
  let order = [];                 // 0.19.0 every photo loaded so far, in screen order (the pictures of far ones are not on the page)
  const blocks = new Map();       // block element -> { items, off } (off = emptied, only its height is left)
  let offset = 0;
  let hasMore = true;
  let loading = false;
  let lastDay = null;
  let lastGrid = null;
  let lastDayCount = null;
  let lastDayN = 0;

  const thumbs = lazyThumbs({ ask: thumbnailUrl, paint: (cell, url) => {
    const img = cell.querySelector('img');
    if (!img) return;
    img.onload = () => img.classList.add('ready');
    img.src = url;
  } });

  function cellHtml(it) {
    return `<button class="cell" data-id="${esc(it.id)}" data-m="${esc(it.dateModified || '')}" aria-label="${esc(it.type)} ${esc(rough.dayOf(it))}">
      <img alt="">
      ${it.favorite ? `<span class="fav">${icons.heart}</span>` : ''}
      ${it.type === 'video' ? `<span class="dur">${icons.play}${esc(formatDuration(it.durationMs))}</span>` : ''}
      ${it.cloud ? '<span class="incloud" title="In the cloud">&#9729;</span>' : marks.isSafe(it) ? marks.BADGE : ''}
    </button>`;
  }

  // 0.19.0 a day is one or more blocks of BLOCK cells. A block far from the screen gives up its cells and keeps its height; it gets them
  // back when it comes near again.
  const blockIO = new IntersectionObserver((entries) => {
    const w = list.clientWidth;   // measured before anything changes, so the page is not laid out again for every block
    for (const en of entries) { if (en.isIntersecting) fillBlock(en.target); else emptyBlock(en.target, en.boundingClientRect.height, w); }
  }, { rootMargin: `${KEEP_PX}px 0px` });
  function putCells(grid, items) {
    grid.insertAdjacentHTML('beforeend', items.map(cellHtml).join(''));
    const cells = grid.children, from = cells.length - items.length;
    items.forEach((it, i) => { const c = cells[from + i]; if (picked.has(String(it.id))) c.classList.add('sel'); thumbs.watch(c, it); });
  }
  function emptyBlock(grid, high, w) {
    const b = blocks.get(grid);
    if (!b || b.off || !b.items.length || !high) return;
    if (grid.contains(document.activeElement)) return;
    grid.style.height = `${high}px`;
    for (const c of grid.children) thumbs.drop(c);
    grid.replaceChildren(); b.off = true; b.w = w;
  }
  function fillBlock(grid) {
    const b = blocks.get(grid);
    if (!b || !b.off) return;
    b.off = false; grid.style.height = '';
    putCells(grid, b.items);
  }
  // the phone was turned: an emptied block's height goes by the new width
  const onResize = () => { const w = list.clientWidth; for (const [grid, b] of blocks) if (b.off) { const rows = Math.ceil(b.items.length / 4); if (w && w !== b.w) { b.w = w; grid.style.height = `${rows * ((w - 9) / 4) + (rows - 1) * 3}px`; } } };
  window.addEventListener('resize', onResize);
  function newBlock(after) {
    after.insertAdjacentHTML('afterend', '<div class="grid"></div>');
    const grid = after.nextElementSibling;
    blocks.set(grid, { items: [], off: false }); blockIO.observe(grid);
    return grid;
  }
  function appendItems(items) {
    const now = Date.now();
    for (const g of groupByDay(items, now)) {
      if (g.key === lastDay && lastGrid) lastDayN += g.items.length;
      else {
        list.insertAdjacentHTML('beforeend', `<h3 class="day">${esc(g.label)}<span></span></h3>`);
        lastDayCount = list.lastElementChild.querySelector('span');
        lastGrid = newBlock(list.lastElementChild);
        lastDay = g.key;
        lastDayN = g.items.length;
      }
      lastDayCount.textContent = `${lastDayN}`;
      for (let i = 0; i < g.items.length;) {
        let b = blocks.get(lastGrid);
        if (b.items.length >= BLOCK) { lastGrid = newBlock(lastGrid); b = blocks.get(lastGrid); }
        const part = g.items.slice(i, i + BLOCK - b.items.length);
        fillBlock(lastGrid);
        b.items.push(...part); putCells(lastGrid, part);
        i += part.length;
      }
      for (const it of g.items) { byId.set(String(it.id), it); order.push(it); }
    }
  }
  /** 0.32.0 The whole library is here. The photos on the page are its first ones: it just goes on from there. Others belong between them (photos that
   *  are only in the cloud): the list is drawn again with the photo you are looking at in its place - never while you are picking or looking at one. */
  async function takeOver() {
    if (!alive || !early) return;
    if (loading) { setTimeout(takeOver, 60); return; }
    let now; try { now = await pickLib(); } catch (e) { setTimeout(takeOver, 3000); return; }
    if (!alive || !early) return;
    if (loading) { setTimeout(takeOver, 60); return; }
    if (order.length && order.every((x, i) => now[i] && now[i].id === x.id)) {
      lib = now; early = null;
      order.forEach((x, i) => { order[i] = now[i]; byId.set(String(now[i].id), now[i]); });
      for (const b of blocks.values()) b.items = b.items.map((x) => byId.get(String(x.id)) || x);   // a cell that is drawn again later knows its heart
      offset = order.length; hasMore = offset < lib.length; howMany = lib.length; tellCount(); status.innerHTML = '';
      if (hasMore) { pageObserver.unobserve(sentinel); pageObserver.observe(sentinel); }
      return;
    }
    if ((selecting && (!forApp || picked.size)) || document.querySelector('.viewer, .sheet-backdrop, .send-back')) { setTimeout(takeOver, 400); return; }   // 0.35.0 picking for an app with nothing picked yet: the list may change
    const at = window.scrollY > 20 ? [...list.querySelectorAll('.cell')].find((c) => c.getBoundingClientRect().bottom > 60) : null, id = at && at.dataset.id, top = at && at.getBoundingClientRect().top;
    const last = id ? now.findIndex((x) => x.id === order[order.length - 1].id) : -1;
    if (last >= order.length && now.findIndex((x) => String(x.id) === id) > 25 * PAGE) {   // thousands stand before it: the page stays and goes on behind its last photo, a line on top offers them
      lib = now; early = null; behind = true; offset = last + 1; hasMore = offset < lib.length; howMany = lib.length; tellCount(); offerNew(offset - order.length);
      if (hasMore) { pageObserver.unobserve(sentinel); pageObserver.observe(sentinel); }
      return;
    }
    early = null; await startOver();
    for (let i = 0; id && alive && !byId.has(id) && hasMore && i < 25; i++) await loadMore();
    const there = id && alive && list.querySelector(`.cell[data-id="${CSS.escape(id)}"]`); if (there) window.scrollBy(0, there.getBoundingClientRect().top - top);
  }
  let behind = false;   // the page shows less than the library has: only "Show" draws it again
  /** A line on top that offers the newer list, so the photos never jump under your finger. */
  function offerNew(more) {
    const el = root.querySelector('#libNew') || document.createElement('div');
    el.id = 'libNew'; el.className = 'banner';
    el.innerHTML = `<span style="flex:1">${more > 0 ? `${formatCount(more)} more ${more === 1 ? 'photo is' : 'photos are'} here from your cloud.` : 'Your photos changed.'}</span><button>Show</button>`;
    el.querySelector('button').addEventListener('click', () => { el.remove(); if (!forApp) setSelecting(false); if (pairing) setSelecting(true); window.scrollTo(0, 0); startOver(); });   // the pick window keeps its picks
    root.querySelector('#banner').appendChild(el);
  }
  const tellCount = () => { root.querySelector('#count').textContent = `${formatCount(howMany)} ${howMany === 1 ? 'item' : 'items'}`; };
  /** Start the list again (the cloud's photos came in while nothing was going on here). */
  function startOver() {
    thumbs.reset(); blockIO.disconnect(); blocks.clear(); byId.clear(); order = []; list.innerHTML = ''; behind = false;
    offset = 0; hasMore = true; lastDay = null; lastGrid = null; lastDayCount = null; lastDayN = 0; lib = null;
    return loadMore();
  }

  const pageAt = (off) => (placeKey ? placePage(off) : tripId ? tripPage(off) : eventId ? eventPage(off) : petKind ? petPage(off) : personId ? personPage(off) : dayIs ? dayPage(off) : group ? groupPage(off) : tagKey ? tagPage(off) : findText ? findPage(off) : whole ? libPage(off) : ownPage(off));
  // 0.25.0 SLIDESHOW: this list's photos, up to SHOW_MAX of them (the newest, shown oldest first)
  async function everyItem() {
    if (early) return (await pickLib()).slice(0, SHOW_MAX);   // 0.32.0 only the phone's newest are on the page yet
    const out = order.slice();
    for (let off = offset, more = hasMore; more && out.length < SHOW_MAX && alive;) { const r = await pageAt(off).catch(() => null); if (!r) break; out.push(...r.items); off = r.offset + r.items.length; more = r.hasMore && r.items.length > 0; }
    return out.slice(0, SHOW_MAX);
  }
  root.querySelector('#show').addEventListener('click', () => { setSelecting(false); openSlideshow(everyItem(), { title: `${root.querySelector('.subbar h1').textContent}${howMany > SHOW_MAX ? ` - the newest ${formatCount(SHOW_MAX)}` : ''}` }); });
  let howMany = 0;

  let leftHere = 0;   // photos that left this album while it is open
  async function loadMore() {
    if (loading || !hasMore || !alive) return;
    loading = true;
    status.innerHTML = '<div class="loading">Loading photos...</div>';
    try {
      let r;
      for (;;) { const was = leftHere; r = await pageAt(offset); if (!alive) return; if (leftHere === was) break; }   // 0.28.1 a photo moved out while this page was coming: ask again from the new place, or one is skipped
      offset = r.offset + r.items.length;
      hasMore = r.hasMore;
      if (r.total !== null) { howMany = r.total; tellCount(); }   // null = only the first ones are here (0.32.0)
      const items = forApp && attach.kind() !== 'all' ? r.items.filter((i) => i && (i.type === 'video' ? 'video' : 'image') === attach.kind()) : r.items;   // 0.35.0 a safety net: the lists already ask for that kind
      if (findText && offset === 0 && !r.items.length) {
        list.innerHTML = '';   // 0.19.0 the bar above says which part had no match
      } else if ((offset === 0 && !r.items.length) || (forApp && !items.length && !order.length && !hasMore)) {
        list.innerHTML = `<div class="empty"><div class="ico">${icons.image}</div><b>Nothing here yet</b>${group ? 'Photo Hub has not found any yet.' : tagKey ? 'Open any photo and tap Tags to add this tag.' : albumId ? 'Hold any photo and send it here - or open it and tap "Add to album".' : fav ? (access.web ? 'Open a photo and tap the heart - it stays on your phone.' : 'Heart a photo in your phone\'s gallery and it shows up here.') : 'No photos or videos on this phone match.'}</div>`;
      } else if (items.length || !forApp) {
        appendItems(items);
        if (!into && !pairing && type !== 'video') root.querySelector('#show').hidden = order.filter((x) => x.type !== 'video').length < 2;
      }
      status.innerHTML = '';
    } catch (e) {
      status.innerHTML = `<div class="loading">Could not read your photos: ${esc(e.message || e)}</div>`;
      hasMore = false;
    } finally {
      loading = false;
    }
    // Re-observe: if the end marker is still near the screen after this page, the observer reports it again
    // (it only fires on changes, so without this the list could stop loading).
    if (alive && hasMore && pageObserver) {
      pageObserver.unobserve(sentinel);
      pageObserver.observe(sentinel);
    }
  }

  const sentinel = root.querySelector('#sentinel');
  const pageObserver = new IntersectionObserver((entries) => {
    if (entries.some((en) => en.isIntersecting)) loadMore();
  }, { rootMargin: '1200px 0px' });
  pageObserver.observe(sentinel);

  // ---------- 0.6.0 SELECT MANY: hold a photo (or tap Select) -> it highlights; tap more; then act on them all ----------
  let selecting = false, longFired = false, pressT = null, pressAt = null;
  const selbar = root.querySelector('#selbar');
  function paintSel() {
    root.querySelector('#selN').textContent = forApp ? (picked.size ? `${formatCount(picked.size)} picked` : attach.multiple() ? `Pick ${attach.exactWords()} for ${attach.app()}` : `Tap one to send it to ${attach.app()}`)
      : picked.size ? `${formatCount(picked.size)} selected` : 'Tap photos to pick them';
    root.querySelector('#selSend').disabled = pairing ? picked.size !== 2 : !picked.size || (forApp && attach.isBusy());
    for (const id of ['#selNot', '#selOut', '#selTag', '#selUntag', '#selShare', '#selDel']) { const b = root.querySelector(id); if (b) b.disabled = !picked.size; }
    // 0.9.0 (Scott 11/28 "be able to see what pics you have highlighted"): every picked photo in a strip above the bar; tap one to take it out
    paintStrip(root.querySelector('#selStrip'), selecting ? [...picked].map((id) => byId.get(id) || held.get(id)) : [], (id) => {
      picked.delete(id); held.delete(id);
      list.querySelector(`.cell[data-id="${CSS.escape(id)}"]`)?.classList.remove('sel');
      paintSel();
    });
  }
  function setSelecting(on) {
    selecting = on || forApp;   // 0.35.0 picking for another app never stops (a "stop" only lets go of the picked ones)
    selbar.hidden = !selecting;   // (review 12/17) by what is true now, so the Send bar never goes in the pick window
    root.classList.toggle('selecting', selecting);
    root.querySelector('#selBtn').textContent = selecting ? 'Done' : 'Select';
    if (!on) { picked.clear(); held.clear(); list.querySelectorAll('.cell.sel').forEach((c) => c.classList.remove('sel')); }
    paintSel();
  }
  function toggleCell(cell) {
    const id = cell.dataset.id;
    if (forApp && !picked.has(id) && !attach.fitsNow(byId.get(id))) { note(attach.words({ why: 'kind', n: 1 })); return; }   // 0.35.0
    if (picked.has(id)) { picked.delete(id); held.delete(id); } else { picked.add(id); if (forApp && byId.get(id)) held.set(id, byId.get(id)); }
    if (pairing && picked.size > 2) { const [first] = picked; picked.delete(first); list.querySelector(`.cell[data-id="${CSS.escape(first)}"]`)?.classList.remove('sel'); }   // a third takes the first one's place
    cell.classList.toggle('sel', picked.has(id));
    paintSel();
  }
  // 11/25 (Scott: "when you hold your finger on a pic a small drop down pops up for where you can send that pick"): holding a photo opens
  // the Send to menu by your finger; its "Select more" starts picking several (what holding did before). While picking, holding picks.
  function longPress(cell, x, y) {
    longFired = true;
    try { navigator.vibrate && navigator.vibrate(15); } catch (e) { /* no buzz */ }
    if (forApp && !attach.multiple()) { toApp([byId.get(cell.dataset.id)]); return; }   // 0.35.0 holding is the same as a tap there
    if (selecting) { if (!picked.has(cell.dataset.id)) toggleCell(cell); return; }
    const one = byId.get(cell.dataset.id);
    sendMenu([one], { x, y }, {
      from: albumId ? { album: albumId } : null,
      onSelectMore: () => { setSelecting(true); if (!picked.has(cell.dataset.id)) toggleCell(cell); },
      done: (to, sent) => { if (albumId) { leaveAlbum([one], to, sent); ctx.rerender(); } },
      onLocked: (went) => dropLocked(went),   // 0.36.0 review: you stay here, so a picked photo locked in leaves the page
    });
  }
  const cancelPress = () => { clearTimeout(pressT); pressT = null; };
  list.addEventListener('pointerdown', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell || (e.pointerType === 'mouse' && e.button !== 0)) return;
    longFired = false; pressAt = [e.clientX, e.clientY];
    cancelPress();
    pressT = setTimeout(() => { pressT = null; longPress(cell, pressAt[0], pressAt[1]); }, 450);
  });
  list.addEventListener('pointermove', (e) => { if (pressT && pressAt && Math.hypot(e.clientX - pressAt[0], e.clientY - pressAt[1]) > 10) cancelPress(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) list.addEventListener(ev, cancelPress);
  // a long press on a phone also sends 'contextmenu' (and right-click on a PC): the same Send to menu, never the browser's own
  list.addEventListener('contextmenu', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    e.preventDefault();
    if (pressT) { cancelPress(); longPress(cell, e.clientX, e.clientY); } else if (!longFired) longPress(cell, e.clientX, e.clientY);
  });
  list.addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    if (longFired) { longFired = false; return; }   // the finger that started the selection lifting off
    if (forApp && !attach.multiple()) { toApp([byId.get(cell.dataset.id)]); return; }   // 0.35.0 one tap = that photo goes to the app
    if (selecting) { toggleCell(cell); return; }
    // 11/25 swipe: left / right pages through this screen's photos, loading more at the end
    openViewer(byId.get(cell.dataset.id), { items: () => order, hasMore: () => hasMore, more: () => loadMore(),
      from: albumId ? { album: albumId } : null, drop: (it) => dropCell(it),
      closed: () => { if (alive && albumId) dropLeft(); } });
  });
  root.querySelector('#selBtn').addEventListener('click', () => setSelecting(!selecting));
  if (pairing) { setSelecting(true); for (const id of ['#selShare', '#selTag', '#selDel', '#selAll', '#selBtn']) root.querySelector(id).hidden = true; }
  // 0.35.0 picking for another app: the bar is up from the start; the photos go to the app, and this window closes (native/attach.js)
  async function toApp(items) {
    if (attach.isBusy()) return;
    const cloud = items.filter((i) => i && i.cloud).length;
    if (cloud) note(`Getting ${cloud === 1 ? 'it' : `${formatCount(cloud)} of them`} from your cloud...`);
    const sb = root.querySelector('#selSend'); if (sb) sb.disabled = true;
    const r = await attach.send(items);
    if (!alive) return;
    paintSel();
    if (!r.ok && attach.words(r)) note(attach.words(r));
  }
  if (forApp) setSelecting(true);
  root.querySelector('#selX').addEventListener('click', () => { if (pairing) { history.back(); return; } if (intoOwn) { ownDone(); return; }
    if (into) { ctx.go(`#photos?type=all&album=${encodeURIComponent(into)}`); return; } setSelecting(false); });
  root.querySelector('#selAll').addEventListener('click', () => {
    for (const it of order) picked.add(String(it.id));   // every photo loaded so far (as before 0.19.0), also the ones far from the screen
    list.querySelectorAll('.cell').forEach((c) => c.classList.add('sel'));
    paintSel();
  });
  const pickedItems = () => [...picked].map((id) => byId.get(id) || held.get(id)).filter(Boolean);   // held: the pick window's picks, also once redrawn
  // 11/29 (Scott: "anything that moves to another folder needs to leave current one"): from inside an album, sending photos to a
  // different album takes them out of this one - a move, not a copy. (A phone folder in the Gallery is the phone's own: a photo
  // there stays on the phone; only Photo Hub's albums and folders move.)
  // 0.28.1 sent = they went into a folder (sendto.js): the same move. 0.29.0 one that is not backed up yet follows by itself (lib/moves.js), and is here until then.
  function leaveAlbum(items, to, sent = null) {
    const went = sent ? sent.items : items;
    if (!albumId || (!to && !sent) || to === albumId || !went.length) return 0;
    const n = removeManyFromAlbum(albumId, went);
    if (!sent) moves.drop(albumId, went);
    if (n && !sent) note(`${formatCount(n)} moved to ${albumName(to)}`);   // (a folder: sendto.js says it)
    return n;
  }
  // 0.28.1 a photo taken out of this album while it was open full screen (its lit button tapped) is gone from the page behind it too
  function dropLeft() {
    const still = inAlbums([albumId]);
    for (const it of order.slice()) if (!still(it)) dropCell(it);
    if (!order.length) ctx.rerender();   // nothing left: the page says so
  }
  function dropCell(it) {
    if (!it) return;
    const id = String(it.id), had = order.length;
    list.querySelector(`.cell[data-id="${CSS.escape(id)}"]`)?.remove(); picked.delete(id); held.delete(id);
    order = order.filter((x) => x !== it && String(x.id) !== id);
    // 0.28.1 the album is one shorter: so is its count, and the next page starts one earlier (or a photo would be skipped). Not for "Phone only":
    // that photo is still in the album, as its cloud copy.
    if (albumId && order.length < had && !inAlbum(albumId, it)) {
      leftHere++; howMany = Math.max(0, howMany - 1);
      if (years) { const still = inAlbums([albumId]); years = years.filter((x, i) => String(x.id) !== id && (i < offset || still(x))); howMany = years.length; }   // 0.28.2 a second copy of it further down, not on the page yet, left too
      offset = Math.max(0, offset - 1);
      root.querySelector('#count').textContent = `${formatCount(howMany)} ${howMany === 1 ? 'item' : 'items'}`;
    }
    if (lib) { const at = lib.findIndex((x) => String(x.id) === id); if (at >= 0) { lib = lib.filter((x, i) => i !== at); if (at < offset) offset--; } }   // 0.19.0: or it looks like a change from outside
    for (const [grid, b] of blocks) { const i = b.items.findIndex((x) => String(x.id) === id); if (i >= 0) { b.items.splice(i, 1); dayLess(grid); break; } }
  }
  /** 0.36.0 picked photos (web version) locked in the vault: out of the page and its count. Not a redraw (review 2: that dropped new picks
   *  and jumped to the top). An album's count is dropCell's own. */
  function dropLocked(went) {
    const w = (went || []).filter((x) => x && x.web);
    if (!alive || !w.length) return;
    w.forEach(dropCell);
    if (!albumId) { howMany = Math.max(0, howMany - w.length); tellCount(); }
  }
  // 0.28.1 the day over it counts one less; a day with nothing left goes too
  function dayLess(grid) {
    let h = grid; while (h && !h.matches('.day')) h = h.previousElementSibling;
    if (!h) return;
    const grids = []; for (let g = h.nextElementSibling; g && blocks.has(g); g = g.nextElementSibling) grids.push(g);
    const n = grids.reduce((s, g) => s + blocks.get(g).items.length, 0), last = grids.includes(lastGrid);
    if (last) lastDayN = n;
    if (n) { h.querySelector('span').textContent = `${n}`; return; }
    for (const g of grids) { blockIO.unobserve(g); blocks.delete(g); g.remove(); }
    h.remove();
    if (last) { lastDay = null; lastGrid = null; lastDayCount = null; }
  }
  // 0.36.0 picking photos of a person added by hand (People -> Add a person -> Pick their photos, or their page's Add photos)
  function ownAdd({ quiet = false } = {}) {
    const items = pickedItems();
    if (!items.length) return true;
    const r = ownPeople.addPhotos(intoOwn, items);
    if (r.full) { note(NO_ROOM.replace('a big album', 'a big album or person')); return false; }
    const took = new Set(items.filter((x) => !x.cloud && !x.web).map((x) => String(x.id)));   // review: a photo only in the cloud was not added, so it is not marked
    for (const c of list.querySelectorAll('.cell.sel')) if (took.has(c.dataset.id)) c.classList.add('added');
    setSelecting(false); setSelecting(true);
    if (quiet && !r.added) return true;   // Done on a new person with nothing added: Done says it once
    const cloud = r.cloud ? ` - ${formatCount(r.cloud)} only in your cloud ${r.cloud === 1 ? 'was' : 'were'} not added (People uses the photos on this phone)` : '';
    note((r.added ? `${formatCount(r.added)} added to ${intoName}` : r.cloud ? 'Nothing added' : `Already with ${intoName}`) + cloud, cloud ? 6000 : undefined);
    return true;
  }
  /** Done (or the phone's Back): photos still picked go in first (review: they were dropped without a word). Just added on People and still
   *  no photo: nobody is added - back to People. Else to their page (in place of this picker, so Back from it goes to People). */
  function ownDone() {
    const had = picked.size > 0;
    if (had && !ownAdd({ quiet: params.new === '1' })) return;
    const p = ownPeople.get(intoOwn), id = encodeURIComponent(intoOwn);
    if (params.new === '1') {
      if (p && !p.ids.length) {
        ownPeople.remove(intoOwn);
        note(had ? `${intoName} was not added - only photos on this phone can go with them` : `${intoName} was not added - no photos were picked`, 4200);
        if (history.length > 1) history.back(); else ctx.go('#people');
        return;
      }
      history.replaceState(null, '', `#person?id=${id}`); replaced(); ctx.rerender(); return;
    }
    if (history.length > 1) history.back(); else ctx.go(`#person?id=${id}`);
  }
  // 11/26 (Scott: "doesn't give you drop downs to send them all to a particular place like the vault"): "Send to" opens the same menu
  // as holding a photo - Family, Personal Info, Cool Stuff, your albums, New album, Private Vault - for every picked photo at once.
  // It took the place of "Add to album" (its albums are all in this menu).
  root.querySelector('#selSend').addEventListener('click', (e) => {
    if (forApp) { toApp(pickedItems()); return; }   // 0.35.0
    if (pairing) { const [a, b] = pickedItems(), p = a && b ? pairs.add(a, b) : null; if (p) { history.replaceState(null, '', `#pairs?id=${encodeURIComponent(p.id)}`); replaced(); ctx.rerender(); } else note(pairs.why() === 'full' ? 'No room for another pair - take one apart first' : 'Pick two photos'); return; }
    if (intoOwn) { ownAdd(); return; }   // 0.36.0 with the person added by hand; stay here, so more can be found and added
    if (into) {   // 0.20.0 into the album being filled; stay here, so more can be found and added
      const n = addManyToAlbum(into, pickedItems());
      if (lastAddFull()) { note(NO_ROOM); return; }
      for (const c of list.querySelectorAll('.cell.sel')) c.classList.add('added');
      setSelecting(false); setSelecting(true);
      note(n ? `${formatCount(n)} added to ${albumName(into)}` : `Already in ${albumName(into)}`);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    sendMenu(pickedItems(), { x: r.left + r.width / 2, y: r.top - 6 }, {
      from: albumId ? { album: albumId } : null,
      done: (to, sent) => { const items = pickedItems(); setSelecting(false); if (albumId) { leaveAlbum(items, to, sent); ctx.rerender(); } },
      onVault: () => setSelecting(false),
      onLocked: (went) => dropLocked(went),   // 0.36.0 you stay here: picked photos (web version) locked in leave the picks, so this page too
    });
  });
  root.querySelector('#selShare').addEventListener('click', async () => { const items = pickedItems(), r = await shareItems(items); if (r === 'shared') setSelecting(false); shareNote(r, items); });
  root.querySelector('#selTag').addEventListener('click', async () => {
    const items = pickedItems();
    const text = await askText({ title: `Tag ${formatCount(items.length)} ${items.length === 1 ? 'photo' : 'photos'}`, label: 'A word or a few - like "beach" or "grandkids". Commas make more than one tag.', ok: 'Tag' });
    const list = parseTags(text); if (!list.length) return;
    let n = 0; for (const tg of list) n = Math.max(n, tagMany(items, tg));
    setSelecting(false);
    note(`Tagged ${list.map((x) => '#' + x).join(' ')}`);
  });
  const su = root.querySelector('#selUntag');
  if (su) su.addEventListener('click', () => {
    const items = pickedItems(); for (const it of items) removeTag(it, tagKey);
    setSelecting(false); note(`#${tagKey} taken off ${formatCount(items.length)} - the photos themselves stay where they are`); ctx.rerender();
  });
  root.querySelector('#selDel').addEventListener('click', async () => {
    const items = pickedItems();
    const r = await askDelete(items);
    if (!r) return;
    for (const it of (r.gone || items)) dropCell(it);   // 12/05 Phone only may leave some (the toast says why)
    setSelecting(false);
  });
  const sn = root.querySelector('#selNot');
  if (sn) sn.addEventListener('click', () => {   // 0.20.0 not in this group (it never comes back by itself); the photo itself stays where it is
    const items = pickedItems(); groups.answer(group.id, items, false);
    for (const it of items) dropCell(it);
    setSelecting(false); note(`${formatCount(items.length)} left out of ${group.name} - the photos themselves stay where they are`);
  });
  const so = root.querySelector('#selOut');
  if (so) so.addEventListener('click', () => {
    const n = removeManyFromAlbum(albumId, pickedItems());
    setSelecting(false);
    note(`${formatCount(n)} taken out of ${albumName(albumId)} - the photos themselves stay where they are`);
    ctx.rerender();
  });

  if (into) {
    setSelecting(true);
    const f = root.querySelector('#intoFind');
    f.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; const p = { ...params }; delete p.find; delete p.off; if (f.value.trim()) p.find = f.value.trim(); history.replaceState(null, '', `#photos?${new URLSearchParams(p)}`); replaced(); ctx.rerender(); });
    root.querySelector('#selX').textContent = 'Done'; root.querySelector('#selBtn').hidden = true;
  }
  // 0.20.0 what an album that fills itself is looking for, and how many wait for an answer
  const rule = albumId ? fill.get(albumId) : null;
  if (rule) root.querySelector('#askbar').innerHTML = `<p class="note fill-line">${icons.sparkles}<span>Fills itself with: <b>${esc(stepsOf(rule.text).join(' + '))}</b>${rule.keep ? '' : ' (not adding new ones)'}</span></p>`;
  const askN = (n) => { if (alive && n) root.querySelector('#askbar').insertAdjacentHTML('beforeend', `<button class="row" data-go="#organize?ask=1"><span class="ico">${icons.help}</span><span class="txt"><b>${formatCount(n)} to check</b><span>Photo Hub is not sure these belong</span></span>${icons.chevron}</button>`); };
  if (rule && rule.keep) fill.waiting().then((l) => { const w = l.find((x) => x.id === albumId); askN(w ? w.items.length : 0); }).catch(() => {});
  if (group) groups.waiting(group.id).then((l) => askN(l.length)).catch(() => {});

  // 0.27.0 SUGGESTED FAVORITES: photos that may deserve a heart (lib/hearts.js). One tap puts the heart on; nothing gets one by itself
  async function suggestHearts() {
    const box = root.querySelector('#suggest'), l = await hearts.list().catch(() => []);
    if (!alive || !box || l.length < 3) return;
    const on = new Set();
    box.innerHTML = `<section class="card hearts-card"><div class="card-head">${icons.heart}<h2>You may love these</h2></div>
      <p class="note">You opened them, they show people you named, or they are in an album of yours. Tap one to give it a heart.</p>
      <div class="hc-row">${l.map((it, i) => `<button class="hc" data-h="${i}" aria-pressed="false" aria-label="Heart ${esc(rough.dayOf(it))}"><img alt=""><span>${icons.heart}</span></button>`).join('')}</div>
      <button class="pill-btn" id="hcNo">Not these</button></section>`;
    l.forEach((it, i) => thumbnailUrl(it).then((url) => { const img = box.querySelector(`[data-h="${i}"] img`); if (alive && url && img) img.src = url; }).catch(() => {}));
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-h]'), no = e.target.closest('#hcNo');
      if (b) { const it = l[+b.dataset.h], now = heart(it); if (now) on.add(it); else on.delete(it); b.classList.toggle('on', now); b.setAttribute('aria-pressed', String(now)); library.changed(); box.querySelector('#hcNo').textContent = on.size ? 'Done' : 'Not these'; return; }
      if (no) { heartsDone = true; if (on.size) ctx.rerender(); else { hearts.notThese(l); box.innerHTML = ''; } }   // Done = enough for now, only "Not these" is a no
    });
  }
  if (fav && whole && type === 'all' && !month && !chapter && !heartsDone && !forApp) suggestHearts();   // (review 12/17) no hearts are given in the pick window

  // 0.29.0 photos of this album that go to a folder once they are backed up (lib/moves.js): said here, and gone from the page when they went
  function paintWaiting(went = true) {
    const el = root.querySelector('#mvHere'), v = albumId ? moves.view({ album: albumId }) : null; if (!el) return;
    el.hidden = !v.n;
    if (v.n) el.textContent = `${v.n === 1 ? '1 photo here goes' : `${formatCount(v.n)} photos here go`} to ${v.to.length === 1 ? `"${v.to[0].name}"` : 'your folders'} ${runner.waitWords(v.n === 1, v.ready)}.`;
    if (went && order.length && !document.querySelector('.viewer')) dropLeft();
  }
  const stopMoves = albumId ? moves.onChange(() => { if (alive) paintWaiting(); }) : null;
  paintWaiting(false);

  await loadMore();

  // 0.19.0 the cloud's list came in (or changed) while this screen is open: at the top with nothing going on it just shows; otherwise a line
  // on top offers it, so the photos never jump under your finger
  let waitT = null;
  const stopLib = whole ? library.onChange(() => {
    clearTimeout(waitT);
    waitT = setTimeout(async () => {
      const now = library.pick((await library.load().catch(() => ({ list: lib || [] }))).list, { type, fav, month, chapter });
      if (!alive || !lib) return;
      if (!behind && now.length === lib.length && now.every((x, i) => x.id === lib[i].id && x.date === lib[i].date && (x.rough || {}).label === (lib[i].rough || {}).label)) { root.querySelector('#libNew')?.remove(); return; }
      if (window.scrollY < 200 && !(forApp ? picked.size : selecting) && !document.querySelector('.viewer, .sheet-backdrop, .send-back')) { startOver(); return; }
      offerNew(now.length - lib.length);
    }, 300);
  }) : null;

  return () => {
    alive = false;
    clearTimeout(waitT);
    if (intoOwn && params.new === '1' && !location.hash.includes(`into=${encodeURIComponent(intoOwn)}`)) {   // review 2: left by the bar or Home with no photo
      const o = ownPeople.get(intoOwn); if (o && !o.ids.length) ownPeople.remove(intoOwn);   // (not when this picker only redraws, e.g. "Narrow them")
    }
    if (stopLib) stopLib();
    if (stopMoves) stopMoves();
    window.removeEventListener('resize', onResize);
    blockIO.disconnect();
    thumbs.stop();
    pageObserver.disconnect();
    document.querySelector('.viewer')?.remove();
  };
}

/** Opens a photo full screen. nav (11/25 swipe, Scott: "pan left to right and back ... like normal galleries work"):
 *  { items(): the photos in screen order, hasMore(): more to load, more(): loads them, closed(): the viewer went away } - drag left / right pages through them. */
export function openViewer(item, nav = null) {
  if (!item) return;
  const v = document.createElement('div');
  v.className = 'viewer';
  v.innerHTML = '<div class="vbody"></div>';
  const body = v.firstElementChild;
  let cur = item, cloudUrl = '', stopFull = null;   // 0.18.0 stopFull: the full photo still coming from the cloud (stopped when you swipe on)
  const gone = new Set();   // 11/29 moved away or deleted while the viewer is open: no longer in the swipe order
  const keyOf = (x) => `${x.cloud ? 'c' : 'p'}${x.id}`;   // 0.28.1 by name: a folder read again behind the photo has new copies of the same list
  const list = () => (nav && nav.items ? nav.items().filter((x) => x && !gone.has(keyOf(x))) : [cur]);
  // 11/27 ranked: the Send to row's order is set when the photo opens and stays put while you swipe (buttons never jump under your thumb)
  const places = sendPlaces();
  const at = () => { const l = list(); const i = l.indexOf(cur); return i >= 0 ? i : l.findIndex((x) => x.id === cur.id && !!x.cloud === !!cur.cloud); };
  const close = () => { const was = v.isConnected; v.remove(); if (stopFull) { stopFull.abort(); stopFull = null; } if (cloudUrl) URL.revokeObjectURL(cloudUrl); cloudUrl = ''; if (was && nav && nav.closed) nav.closed(); };

  function draw(it) {
    if (cloudUrl) { URL.revokeObjectURL(cloudUrl); cloudUrl = ''; }
    if (stopFull) { stopFull.abort(); stopFull = null; }
    cur = it;
    viewed.note(it);   // 0.19.0 "photos I haven't looked at" (kept on this phone)
    const isVideo = it.type === 'video';
    const when = new Date(rough.fileDate(it));
    const dims = it.width && it.height ? `${it.width} x ${it.height}` : '';
    // 11/22: a picked photo (web version) can go into the Private Vault; picked videos play right here.
    // 11/22 album sync: an album photo kept only in the cloud (put in on another phone) is fetched from the cloud to show it.
    const cloud = !!it.cloud;
    body.innerHTML = `<div class="top"><button class="icon-btn" id="vclose" aria-label="Close">${icons.close}</button><button class="icon-btn vdel" id="vdel" aria-label="Delete this photo">${icons.trash}</button><span style="flex:1"></span>${cloud ? `<button class="pill-btn" id="toalbum">${icons.image} ${nav && nav.from ? 'Move to album' : 'Add to album'}</button><button class="pill-btn" id="totags">${icons.tag} Tags</button>${canFix(it) || canFixVideo(it) ? `<button class="pill-btn fix-btn" id="tofix">${icons.wand} Fix</button>` : ''}` : `<button class="pill-btn heart-btn ${it.favorite ? 'on' : ''}" id="heart" aria-label="Keep on phone">${icons.heart} <span>${it.favorite ? 'On your phone' : 'Keep on phone'}</span></button><button class="pill-btn" id="toalbum">${icons.image} ${nav && nav.from ? 'Move to album' : 'Add to album'}</button><button class="pill-btn" id="totags">${icons.tag} Tags</button>${canFix(it) || canFixVideo(it) ? `<button class="pill-btn fix-btn" id="tofix">${icons.wand} Fix</button>` : ''}${canShare(it) ? `<button class="pill-btn" id="toshare">${icons.share} Share</button>` : ''}`}${canVault(it) ? `<button class="pill-btn" id="tovault">${icons.lock} Put in Vault</button>` : ''}</div>
      <div class="stage">${cloud ? (isVideo ? videoHtml({ wait: 'Loading the video...' }) : '<div class="loading">Loading from the cloud...</div>') : isVideo ? (hasFullFile(it) ? videoHtml({ src: fullImageUrl(it), size: it.size }) : it.web ? `<img alt="" draggable="false" src="${esc(fullImageUrl(it))}">` : `<div class="empty"><div class="ico">${icons.video}</div><b>Video</b>Playing videos comes in a later step.</div>`) : `<img alt="" draggable="false" src="${esc(fullImageUrl(it))}">`}</div>
      ${cloud ? '<div class="small-note">Kept in your cloud backup - shown from the cloud (it is not on this phone or picked here).</div>' : !hasFullFile(it) ? `<div class="small-note">Small copy - pick this photo again to see it full size${it.type === 'video' ? ' and play it' : ''}${canVault(it) ? '' : ' or put it in the vault'}.</div>` : ''}
      ${sendRow(it, places)}
      <div class="info"><b>${esc(rough.dayOf(it))}</b>${rough.roughOf(it) ? '' : ` &middot; ${esc(when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}`} <button class="linkish" id="aboutWhen">About when</button>${it.favorite ? ' &middot; Favorite' : ''}${nav ? `<span class="vpos">${at() + 1} of ${formatCount(list().length)}${nav.hasMore && nav.hasMore() ? '+' : ''}</span>` : ''}<br>
        ${esc(shownName(it))}${canRename(it) ? ' <button class="linkish" id="vren">Rename</button>' : ''}<br>${esc([formatBytes(it.size), dims, it.bucketName, isVideo ? formatDuration(it.durationMs) : ''].filter(Boolean).join(' · '))}</div>
      <div class="vtags" id="vtags"></div>`;
    body.querySelector('#vclose').addEventListener('click', close);
    body.querySelector('#aboutWhen').addEventListener('click', async () => { const again = () => { if (cur === it && v.isConnected) draw(it); }; if (await openRough([it], { undone: again })) again(); });   // 0.26.0 an old print: the year, the file stays as it is
    const ren = body.querySelector('#vren');   // 0.39.0 (Scott 12/27: "Needs renaming as well" -> the new name everywhere)
    if (ren) ren.addEventListener('click', async () => { if (await renameItem(it) && cur === it && v.isConnected) draw(it); });
    body.querySelector('#vdel').addEventListener('click', async () => {   // 11/29 Delete (Scott: "not easy to delete one")
      const r = await askDelete([it], { folder: nav && nav.from && nav.from.folder });
      if (r && cur === it) leave(it, 0);
    });
    const here = () => v.isConnected && cur === it, pl = () => body.querySelector('ph-video');   // 0.30.0 pl: the player (lib/player.js), one for every video
    if (isVideo && !cloud && hasFullFile(it)) thumbnailUrl(it).then((url) => { if (url && here() && pl()) pl().poster(url); }).catch(() => {});
    if (cloud) {
      // 0.18.0: the small copy shows right away, the full photo takes its place when it is here
      const st = body.querySelector('.stage');
      const stop = stopFull = new AbortController();
      let full = false;
      cloudThumbUrl(it, { smallOnly: true, rank: () => (here() && !full ? -1 : Infinity) }).then((url) => {
        if (!url || !here() || full || st.querySelector('.empty')) return;
        if (isVideo) { pl().poster(url); return; }
        st.innerHTML = `<img alt="" draggable="false" class="vsmall" src="${esc(url)}"><div class="vwait">Loading the full photo...</div>`;
      }).catch(() => {});
      cloudFullUrl(it, { signal: stop.signal }).then(async (url) => {
        if (!here()) { URL.revokeObjectURL(url); return; }
        cloudUrl = url;
        if (isVideo) { full = true; pl().load(url); return; }
        const img = new Image();
        img.alt = ''; img.draggable = false; img.src = url;
        await img.decode().catch(() => null);   // ready to draw before it takes the small copy's place (no black flash)
        if (!here()) return;
        full = true;
        const was = st.querySelector('.vsmall');
        if (was) img.style.transform = was.style.transform;   // zoomed in or being dragged already: it stays where it is
        st.replaceChildren(img);
      }).catch((e) => {
        if (!here() || stop.signal.aborted) return;
        if (isVideo) { pl().say(`The video could not load (${e.message || e})`); return; }
        const w = st.querySelector('.vwait');
        if (w) w.textContent = `This is the small copy - the full one could not load (${e.message || e})`;
        else st.innerHTML = `<div class="empty"><b>Could not load it</b>${esc(e.message || e)}</div>`;
      });
    }
    const tv = body.querySelector('#tovault');
    if (tv) tv.addEventListener('click', () => vaultTap(it));
    // 11/27 SEND TO ROW (Scott: "click pic ... you get choices where it needs to go like cloud or vault or different folder"; his Day Hub
    // list 11/25: "when you highlight a pic, pick a symbol that matches a folder on the home page"): the home folders' own symbols, one tap
    // each - tap again to take it back out (the photo itself never moves) - plus the Private Vault and More (your albums, New album).
    const vs = body.querySelector('.vsend');
    if (vs) vs.addEventListener('click', (e) => {
      if (gone.has(keyOf(it))) return;   // 0.28.1 a quick second tap: it is on its way already (it would come out of the new album too)
      const f = e.target.closest('[data-hf]');
      if (f) {
        const id = isHomeFolder(f.dataset.hf) ? ensureAlbum(f.dataset.hf) : f.dataset.hf;
        if (!id || !albumName(id)) return;
        // 0.28.1 inside an album or a folder a tap is a move, also when the photo is in that place already (it was in both): it leaves this one
        const fr = nav && nav.from, move = !!fr && (fr.album ? fr.album !== id && inAlbum(fr.album, it) : !!fr.folder);
        const on = (move && inAlbum(id, it)) || toggleInAlbum(id, it);
        if (on) noteSend(id);   // 11/27 ranked by use (taking it back out is not a send)
        f.classList.toggle('on', on);
        f.setAttribute('aria-pressed', on ? 'true' : 'false');
        const moved = on && leaveFrom(it, id);   // 11/29: from an album or a folder it leaves that one (a move)
        note(on ? `${moved ? 'Moved' : 'Sent'} to ${albumName(id)}` : `Taken out of ${albumName(id)} - the photo itself stays where it is`);
        if (nav && nav.changed) nav.changed();
        if (moved) leave(it, 450); else if (on) moveOn(it);   // 11/27 Scott: "when you send a pic to another folder it should auto advance to next pic"
        return;
      }
      if (e.target.closest('[data-vault]')) { vaultTap(it); return; }
      const m = e.target.closest('[data-more]');
      if (m) {
        const r = m.getBoundingClientRect();
        sendMenu([it], { x: r.left + r.width / 2, y: r.top - 6 }, {
          title: 'Send to', exclude: nav && nav.from && nav.from.folder ? nav.from.folder.p : '', from: (nav && nav.from) || null,
          done: (to, sent) => { for (const b of vs.querySelectorAll('[data-hf]')) { const on = inAlbum(b.dataset.hf, it); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); } if (nav && nav.changed) nav.changed();
            if (leaveFrom(it, to, sent)) { note(`Moved to ${sent ? `"${sent.folder.p.split('/').pop()}"` : albumName(to)}`); leave(it, 450); } else moveOn(it); },
          onVault: () => close(), onVaultSent: () => vaultWay(it).sent(), onLocked: (went) => vaultWay(it).locked(went), vaultHas: (x) => vaultWay(it).already(x),   // 0.36.0 the vault: you stay, the next one slides in
        });
      }
    });
    const ta = body.querySelector('#toalbum');
    if (ta) ta.addEventListener('click', () => !gone.has(keyOf(it)) && albumPicker(it, { from: nav && nav.from, leaveFrom: (to) => leaveFrom(it, to), onVault: close, vault: vaultWay(it), closed: (left) => { repaintRow(); if (left) leave(it, 0); } }));
    const repaintRow = () => { for (const b of body.querySelectorAll('.vsend [data-hf]')) { const on = inAlbum(b.dataset.hf, it); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); } if (nav && nav.changed) nav.changed(); };
    const paintTags = () => { const el = body.querySelector('#vtags'); if (el) el.innerHTML = tagsOf(it).map((x) => `<span>#${esc(x)}</span>`).join('') + (!cloud && !isVideo && looks.available() ? `<button class="vlike" data-like>${icons.search} Photos like this one</button>` : ''); };
    body.querySelector('#vtags').addEventListener('click', (e) => { if (e.target.closest('[data-like]')) { close(); location.hash = `#alike?id=${encodeURIComponent(it.id)}`; } });
    paintTags();
    const sh = body.querySelector('#toshare');
    if (sh) sh.addEventListener('click', async () => shareNote(await shareItems([it])));
    const tg = body.querySelector('#totags');
    if (tg) tg.addEventListener('click', () => tagSheet(it, paintTags));
    // 0.16.0 FIX (AI Projects f91198ed): light, color, straighten, sharpen - worked out on the phone, saved as a NEW copy next to the
    // original (the original never changes). "See the copy" opens it on top of this photo; closing it comes back here.
    const fx = body.querySelector('#tofix');
    if (fx) fx.addEventListener('click', () => (it.type === 'video' ? openFixVideo : openFix)(it, { openCopy: (copy) => { close(); openViewer(copy); } }));
    const hb = body.querySelector('#heart');
    if (hb) hb.addEventListener('click', () => {
      const on = heart(it), one = library.peek().byId.get(String(it.id));
      if (one) one.favorite = library.isFav(one);   // 0.32.0 the library's own copy of this photo knows it too (Events, All Photos)
      hb.classList.toggle('on', on);
      hb.querySelector('span').textContent = on ? 'On your phone' : 'Keep on phone';
      const cell = document.querySelector(`.cell[data-id="${CSS.escape(it.id)}"]`);
      if (cell) { cell.querySelector('.fav')?.remove(); if (on) cell.insertAdjacentHTML('beforeend', `<span class="fav">${icons.heart}</span>`); }
    });
  }

  // 0.36.0 THE VAULT, AND YOU STAY (Scott 12/24: "when you send to vault and you unlock it should just pan pictures not open vault every time"):
  // the code is asked over the photo only if the vault is locked (screens/to-vault.js), the photo is locked in and the next one slides in, like
  // a send to a folder. A picked photo (web version) leaves the picks once it is locked in: it leaves this list too. Only the first time (no
  // code yet) still opens the vault - before: close. A second tap on the same photo sends nothing again.
  const inVault = new Set();   // really locked in (review: not before - one that did not go in can be sent again)
  const vaultTap = (it) => { if (inVault.has(keyOf(it))) note('Already in your vault'); else toVault([it], vaultWay(it)); };
  function vaultWay(it) {
    return {
      before: close,
      sent: () => moveOn(it),
      already: (x) => inVault.has(keyOf(x)),   // review 2: every way into the vault from here knows it (More, Add to album)
      locked: (went) => { for (const x of went) inVault.add(keyOf(x)); for (const x of went) if (x.web) { if (v.isConnected && cur === x) leave(x, 0); else if (!gone.has(keyOf(x))) { gone.add(keyOf(x)); if (nav && nav.drop) nav.drop(x); } } },
    };
  }
  // 11/27 AUTO ADVANCE (Scott: "when you send a pic to another folder it should auto advance to next pic"): a moment after a photo is sent
  // (long enough to see its button light up) the next photo slides in, like a swipe. Taking a photo back out stays put; so does the last one.
  let sw = null;
  function moveOn(sent) { setTimeout(() => { if (v.isConnected && cur === sent && sw && nav) sw.next(); }, 450); }
  // 11/29 MOVE (Scott: "anything that moves to another folder needs to leave current one"): opened from an album or a folder, a photo
  // sent somewhere else leaves that album / folder. -> true when it left.
  function leaveFrom(it, to, sent = null) {   // 0.28.1 sent: it went into a folder (sendto.js)
    const fr = nav && nav.from;
    if (!fr || (!to && !sent) || (sent && !sent.items.length)) return false;   // 0.29.0 it waits for its backup: it is here until then
    if (fr.album) { if (fr.album === to) return false; if (!sent) moves.drop(fr.album, [it]); return removeManyFromAlbum(fr.album, [it]) > 0; }
    if (fr.folder && fr.folder.id) { if (sent && sent.folder.id === fr.folder.id) return false; const s = shaOf(it) || it.sha256; if (!s) return false; F.remove(fr.folder.id, fr.folder.p, [s]).catch((e) => (F.noNet(e) && moves.add({ to: null, from: fr, items: [{ ...it, sha256: s }] }) ? runner.moved() : note(`Not taken out of the folder: ${e.message || e}`))); return true; }
    return false;
  }
  // a photo that left this list (moved / deleted): the next one slides in (the one before at the end; the viewer closes when none are left)
  function leave(it, wait) {
    const l = list(), i = l.findIndex((x) => keyOf(x) === keyOf(it)), off = [it];
    if (nav && nav.from && nav.from.album) { const still = inAlbums([nav.from.album]); for (const x of l) if (x !== it && !still(x)) off.push(x); }   // 0.28.1 the same photo a second time left with it
    for (const x of off) gone.add(keyOf(x));
    const ok = (x) => !gone.has(keyOf(x)), before = i > 0 ? l.slice(0, i).filter(ok).pop() : null;
    let nx = i >= 0 ? l.slice(i + 1).find(ok) : null;
    if (nav && nav.drop) for (const x of off) nav.drop(x);
    const here = () => v.isConnected && cur === it;
    setTimeout(async () => {
      if (!here()) return;
      if (!nx && i >= 0 && nav) { if (nav.more && nav.hasMore && nav.hasMore()) await nav.more(); const r = list(); nx = r[before ? r.findIndex((x) => keyOf(x) === keyOf(before)) + 1 : 0]; if (!here()) return; }   // 0.28.1 it was the last one loaded: the next page has the next one
      if (nx || before) draw(nx || before); else close();
    }, wait);
  }

  draw(item);
  // 11/25: swipe left / right when there is a list; pinch / double-tap zoom on every photo, even one opened on its own
  sw = attachSwipe(v, {
    canPrev: () => !!nav && at() > 0,
    canNext: () => { if (!nav) return false; const i = at(); return i >= 0 && (i < list().length - 1 || !!(nav.hasMore && nav.hasMore())); },
    prev: async () => { const i = at(); if (nav && i > 0) draw(list()[i - 1]); },
    next: async () => {
      if (!nav) return;
      let l = list(); const i = at();
      if (i === l.length - 1 && nav.more && nav.hasMore && nav.hasMore()) { await nav.more(); l = list(); }
      if (i >= 0 && i < l.length - 1) draw(l[i + 1]);
    },
    close,
  });
  document.body.appendChild(v);
}

// 11/27 the viewer's Send to row: places with their symbols (home folders = Home's own; your albums = a picture), lit when the photo is
// in it, the Private Vault (0.34.0 always, also for a photo kept only in the cloud) and More. Lives under the photo, where a thumb reaches.
// 11/27 RANKED (Scott: "most used moves to far left least used goes to more button"): the 4 places you send to most, most used on the
// left; everything else is under More (which lists every place, in the same order). A new phone: Family, Personal Info, Cool Stuff, Vault.
const ROW_SLOTS = 4;
function sendPlaces() {
  return rank([
    ...HOME_FOLDERS.map((f) => ({ id: f.id, name: f.name, icon: f.icon })),
    { id: 'vault', name: 'Vault', icon: 'lock' },
    ...myAlbums().filter((a) => !isHomeFolder(a.id)).map((a) => ({ id: a.id, name: a.name, icon: 'image' })),
  ]);
}
function sendRow(it, places) {
  const show = places.slice(0, ROW_SLOTS);
  return `<div class="vsend" role="group" aria-label="Send to">
    <span class="vs-h">Send to</span>
    ${show.map((p) => {
      if (p.id === 'vault') return `<button class="vs-b" data-vault>${icons.lock}<span>Vault</span></button>`;
      const on = inAlbum(p.id, it);
      return `<button class="vs-b ${on ? 'on' : ''}" data-hf="${esc(p.id)}" aria-pressed="${on}">${icons[p.icon] || icons.image}<span>${esc(p.name)}</span></button>`;
    }).join('')}
    <button class="vs-b" data-more>${icons.plus}<span>More</span></button>
  </div>`;
}

// (0.6.0's "Add N to an album" sheet for picked photos was here; 11/26 the select bar's "Send to" menu does it - sendto.js)
// 11/24 TAGS: this photo's tags (tap one to take it off), your other tags to add with one tap, and a box for new ones.
function tagSheet(item, done) {
  const back = document.createElement('div');
  back.className = 'sheet-backdrop';
  const draw = () => {
    const mine = tagsOf(item), others = allTags().filter((x) => !mine.includes(x.tag)).slice(0, 12);
    back.innerHTML = `<div class="sheet tag-sheet"><div class="grab"></div><h2>Tags</h2>
      <p>Your own words for this photo - like "beach" or "grandkids". Kept on this phone.</p>
      <div class="chips wrap">${mine.length ? mine.map((x) => `<button class="chip on" data-off="${esc(x)}" aria-label="Take off #${esc(x)}">#${esc(x)} &#10005;</button>`).join('') : '<span class="note">No tags yet.</span>'}</div>
      ${others.length ? `<div class="section-title">Your tags</div><div class="chips wrap">${others.map((x) => `<button class="chip" data-on="${esc(x.tag)}">+ #${esc(x.tag)}</button>`).join('')}</div>` : ''}
      <input class="text-in" maxlength="80" placeholder="Add tags - commas for more than one" aria-label="New tags">
      <div class="actions"><button class="primary-btn" data-add>Add</button><button class="ghost-btn" data-done>Done</button></div></div>`;
    const input = back.querySelector('input');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { addTags(item, parseTags(input.value)); done(); draw(); } });
  };
  back.addEventListener('click', (e) => {
    if (e.target === back || e.target.closest('[data-done]')) { back.remove(); return; }
    const off = e.target.closest('[data-off]'); if (off) { removeTag(item, off.dataset.off); done(); draw(); return; }
    const on = e.target.closest('[data-on]'); if (on) { addTags(item, [on.dataset.on]); done(); draw(); return; }
    if (e.target.closest('[data-add]')) { const input = back.querySelector('input'); const list = parseTags(input.value); if (list.length) { addTags(item, list); done(); draw(); } }
  });
  draw();
  document.body.appendChild(back);
}
// 11/24 Share: what to say when the share menu could not open (nothing to say when it did or was closed)
export function shareNote(r, items = []) {
  const left = items.filter((i) => i && i.cloud).length;   // 0.19.0 cloud photos are in the same lists now
  if (r === 'cloud') note(`${left === 1 ? 'This photo is' : 'These photos are'} only in your cloud - not shared. Only photos on this phone can be shared from here.`);
  else if (r === 'shared' && left) note(`Shared without ${left === 1 ? 'one photo that is' : `${formatCount(left)} photos that are`} only in your cloud`);
  else if (r === 'nofile') note('Pick this photo again to share it full size');
  else if (r === 'unsupported') note("This browser can't share photos - share it from your phone's gallery");
  else if (r === 'failed') note('Could not open the share menu - try again');
}
export function note(text, ms = 2600) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms || 2600);
}

// YOUR OWN ALBUMS (11/22): tick the albums this photo goes in; "New album" makes one and puts the photo in it.
// 0.28.1 MOVE (Scott 12/15: "When you move a photo to another album, it should disappear from the album it came from"): opened from an album or
// a folder, the first tick takes the photo out of that one - its own tick goes off right there. Tick it again and it is in both; take the new
// tick off again and the photo is back where it was. 0.34.0 the Private Vault is here too (Scott 12/16: "vault is not on list").
// opts: { from: {album} | {folder}, leaveFrom(to) -> true when it left, closed(left), onVault() just before the vault opens (the first time),
//         vault: { sent(), locked(went) } 0.36.0 it went to the vault and you stay (the viewer's vaultWay) }
function albumPicker(item, { from = null, leaveFrom = () => false, closed = () => {}, onVault = null, vault = null } = {}) {
  const back = document.createElement('div');
  back.className = 'sheet-backdrop';
  const home = from && from.album && inAlbum(from.album, item) ? from.album : '', folder = !home && from && from.folder ? from.folder : null;
  const put = [];              // albums ticked on this sheet
  let moved = false, stay = false, putBack = null;
  const ticked = (id) => {     // a new tick: the photo leaves where it was opened from, once
    noteSend(id); put.push(id);
    if (!stay && home && id !== home && inAlbum(home, item)) { putBack = holding(home, item); moved = leaveFrom(id); }
  };
  const unticked = (id) => {   // the only new tick is off again: back where it was
    if (put.includes(id)) put.splice(put.indexOf(id), 1);
    if (moved && !put.length && home && !inAlbum(home, item)) { putBack(); moved = false; }
  };
  const end = () => {
    back.remove();
    const to = put.filter((id) => inAlbum(id, item)).pop();
    if (folder && to) moved = leaveFrom(to);
    const left = folder ? moved && !!to : !!home && !inAlbum(home, item);
    if (left) note(to ? `Moved to ${albumName(to)}` : `Taken out of ${albumName(home)} - the photo itself stays where it is`);
    closed(left);
  };
  const draw = () => {
    // 11/27: the 3 home folders always first (made on first use), then your own albums
    const all = myAlbums(), inn = new Set(albumsWith(item));
    const mine = [...HOME_FOLDERS.map((f) => ({ total: 0, ...(all.find((a) => a.id === f.id) || {}), id: f.id, name: f.name })), ...all.filter((a) => !isHomeFolder(a.id))];
    back.innerHTML = `<div class="sheet"><div class="grab"></div><h2>${home || folder ? 'Move to album' : 'Add to album'}</h2>
      ${home || folder ? `<p class="pick-note">It leaves ${home ? esc(albumName(home)) : `the folder "${esc(folder.p.split('/').pop())}"`} when you pick another album.${home ? ' To keep it in both, tick that one again.' : ''}</p>` : ''}
      <div class="album-pick">${mine.length ? mine.map((a) => `<button data-a="${esc(a.id)}" class="${inn.has(a.id) ? 'on' : ''}"><span class="box">${inn.has(a.id) ? icons.check : ''}</span><span class="nm">${esc(a.name)}</span><span class="ct">${a.total}</span></button>`).join('') : '<p class="note">No albums yet - make your first one.</p>'}</div>
      <div class="actions"><button class="primary-btn" data-new>+ New album</button>${vaultRow([item], { cls: 'ghost-btn pick-vault', role: '' })}<button class="ghost-btn" data-done>Done</button></div></div>`;
  };
  draw();
  back.addEventListener('click', async (e) => {
    if (e.target === back || e.target.closest('[data-done]')) { end(); return; }
    if (e.target.closest('[data-vault]')) {   // what was ticked here counts
      toVault([item], { before: () => { end(); if (onVault) onVault(); }, sent: () => { end(); if (vault) vault.sent(); }, locked: vault ? vault.locked : null });
      return;
    }
    const a = e.target.closest('[data-a]');
    if (a) {
      const id = isHomeFolder(a.dataset.a) ? ensureAlbum(a.dataset.a) : a.dataset.a;
      if (id) { const on = toggleInAlbum(id, item); if (id === home) { stay = on; moved = false; } else if (on) ticked(id); else unticked(id); }   // 11/27 a tick counts toward the ranked order
      draw(); return;
    }
    if (e.target.closest('[data-new]')) {
      back.remove();
      const n = await askText({ title: 'New album', label: 'Give it a name - like "Grandkids", "Beach 2026" or "Recipes".', ok: 'Make album' });
      if (n) { const id = createAlbum(n); if (toggleInAlbum(id, item)) ticked(id); }
      document.body.appendChild(back); draw();
    }
  });
  document.body.appendChild(back);
}
