// photos.js - C:\MarvelApps\photohub\www\js\screens\photos.js
// Photos timeline: the phone's REAL photos and videos, newest first, grouped by day. Pages of 120 from
// MediaStore; thumbnails load only for cells on (or near) the screen. Tap = full-size view (read from the phone).
// Params: type=all|image|video, bucket=<album id>, fav=1, title=<header text>, album=<your album>, place=<town>, tag=<one of your tags>.
// 11/24 TAGS (plan step 3): the viewer's Tags button, Tag / Remove tag on many at once, and a list per tag (lib/tags.js).
// 12/06 find=<words>: every photo a search finds (Gallery's "See all" - lib/find.js).

import { icons } from '../icons.js';
import { esc, askForPhotoAccess } from '../ui.js';
import { canRead, listMedia, thumbnailUrl, fullImageUrl, heart, myAlbums, hasFullFile, canShare, shareItems } from '../native/media-library.js';
import { pending as vaultPending } from './vault.js';
import { albumName, albumsWith, toggleInAlbum, createAlbum, renameAlbum, deleteAlbum, removeManyFromAlbum } from '../lib/mine.js';
import { cloudFullUrl, cloudThumbUrl } from '../lib/cloud-images.js';
import { lazyThumbs } from '../lib/lazy-thumbs.js';   // 0.18.0 fast grids: what is on the screen loads first
import { tagsOf, addTags, removeTag, tagMany, allTags, parseTags, taggedSnapItems } from '../lib/tags.js';
import * as places from '../lib/places.js';
import * as trips from '../lib/trips.js';
import * as events from '../lib/events.js';
import * as pets from '../native/pets.js';
import * as faces from '../native/faces.js';   // 0.14.0 People: one person's photos (phone app)
import { askText, openSheet as sheet } from '../ui.js';
import { groupByDay, formatDayLabel, formatBytes, formatDuration, formatCount } from '../lib/timeline.js';
import { attachSwipe } from '../lib/swipe.js';
import { sendMenu } from './sendto.js';
import { isHomeFolder, HOME_FOLDERS, ensureAlbum, inAlbum } from '../lib/mine.js';
import { noteSend, rank } from '../lib/send-use.js';
import { paintStrip } from '../lib/select-strip.js';
import { askDelete } from '../lib/delete.js';   // 11/29 Delete (Scott: "not easy to delete one")
import * as marks from '../lib/backup-marks.js';   // 12/05 Backup Center: the backed-up mark on each photo
import { shaOf } from '../lib/album-sync.js';
import * as F from '../lib/folders.js';
import { findItems } from '../lib/find.js';   // 12/06 Photo search: every result (Gallery's "See all")
import { canFix, openFix } from './fix.js';   // 0.16.0 Fix: one-tap picture repairs, saved as a new copy (screens/fix.js)

const PAGE = 120;

export async function render(root, params, ctx) {
  marks.refresh();   // 12/05 the backed-up mark (painted on every grid once known - lib/backup-marks.js)
  let alive = true;
  const type = ['all', 'image', 'video'].includes(params.type) ? params.type : 'all';
  const bucketId = params.bucket || null;
  const fav = params.fav === '1';
  const albumId = params.album || null;   // one of your own albums (11/22)
  const placeKey = params.place || null;  // 0.7.0: one town from Places
  const tagKey = params.tag || null;      // 11/24: one of your tags
  const tripId = params.trip || null;     // 11/24: one trip (lib/trips.js)
  const eventId = params.event || null;   // 11/25: one big day (lib/events.js)
  const petKind = params.pet || null;     // 11/25: dogs / cats / other pets (native/pets.js, phone app)
  const personId = params.person || null; // 0.14.0: one person from People (native/faces.js, phone app)
  const findText = (params.find || '').trim() || null;   // 12/06: every search result (Gallery's "See all" - lib/find.js)
  const title = (albumId && albumName(albumId)) || params.title || (tagKey ? '#' + tagKey : '') || (findText ? `Results for "${findText}"` : '') || (type === 'video' ? 'Videos' : 'All Photos');
  const access = ctx.access;

  root.innerHTML = `<div class="screen">
    <div class="subbar">
      <button class="icon-btn" id="back" aria-label="Back">${icons.back}</button>
      <h1>${esc(title)}</h1><span class="count" id="count"></span><button class="pill-btn" id="selBtn">Select</button>${albumId && !isHomeFolder(albumId) ? `<button class="pill-btn" id="albumEdit">Edit</button>` : ''}
    </div>
    ${bucketId || albumId || placeKey || tagKey || tripId || findText ? '' : `<div class="chips">
      <button class="chip ${type === 'all' && !fav ? 'on' : ''}" data-go="#photos?type=all&title=All%20Photos">All</button>
      <button class="chip ${type === 'image' && !fav ? 'on' : ''}" data-go="#photos?type=image&title=Photos">Photos</button>
      <button class="chip ${type === 'video' ? 'on' : ''}" data-go="#videos">Videos</button>
      ${access.favoritesSupported ? `<button class="chip ${fav ? 'on' : ''}" data-go="#photos?type=all&fav=1&title=Favorites">Favorites</button>` : ''}
    </div>`}
    <div id="banner"></div>
    <div id="list"></div>
    <div class="sentinel" id="sentinel"></div>
    <div id="status"></div>
    <div class="selbar" id="selbar" hidden><div class="selstrip" id="selStrip" hidden></div><button class="icon-btn" id="selX" aria-label="Stop selecting">${icons.close}</button>
      <b id="selN">Tap photos to pick them</b><span style="flex:1"></span><button class="pill-btn" id="selAll">All</button>
      ${albumId ? '<button class="pill-btn" id="selOut">Take out</button>' : tagKey ? '<button class="pill-btn" id="selUntag">Remove tag</button>' : ''}<button class="pill-btn" id="selShare">Share</button><button class="pill-btn" id="selTag">Tag</button><button class="pill-btn" id="selDel">${icons.trash} Delete</button><button class="primary-btn" id="selSend">Send to</button></div>
  </div>`;

  const list = root.querySelector('#list');
  // 0.7.0 Places: one town's photos (remembered by lib/places.js), a page at a time like every other list
  async function placePage(off) {
    const all = await places.items(placeKey);
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  // 11/24 one tag's photos: the phone app reads its kept snapshots; the web version looks among the photos picked this visit
  async function tagPage(off) {
    let all = [];
    if (access.web) {
      for (let o = 0, more = true; more && o < 100000; ) { const r = await listMedia({ type: 'all', offset: o, limit: 500 }); all = all.concat((r.items || []).filter((i) => tagsOf(i).includes(tagKey))); o = r.offset + (r.items || []).length; more = r.hasMore && (r.items || []).length > 0; }
    } else all = taggedSnapItems(tagKey);
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  async function tripPage(off) {
    const t = await trips.find(tripId); const all = t ? t.items : [];
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  async function personPage(off) {
    const all = await faces.items(personId);
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  async function petPage(off) {
    const all = await pets.items(petKind);
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  let found = null;   // 12/06 the search's results, worked out once per visit
  async function findPage(off) {
    if (!found) {
      const r = await listMedia({ type: 'all', limit: 5000, offset: 0 }).catch(() => ({ items: [] }));
      found = (await findItems(r.items || [], findText, { keep: (it) => (type === 'all' || it.type === type) && (!fav || it.favorite) })).list;
    }
    const page = found.slice(off, off + PAGE);
    return { items: page, offset: off, total: found.length, hasMore: off + page.length < found.length };
  }
  async function eventPage(off) {
    const ev = await events.find(eventId); const all = ev ? ev.items : [];
    const page = all.slice(off, off + PAGE);
    return { items: page, offset: off, total: all.length, hasMore: off + page.length < all.length };
  }
  if (eventId) events.find(eventId).then((ev) => { const h = root.querySelector('.subbar h1'); if (alive && ev && h) h.textContent = ev.name; });
  if (tripId) trips.find(tripId).then((t) => { const h = root.querySelector('.subbar h1'); if (alive && t && h) h.textContent = `${t.name} · ${t.when}`; });
  if (placeKey) places.label(placeKey).then((l) => { const h = root.querySelector('.subbar h1'); if (alive && l && h) h.textContent = l; });
  const status = root.querySelector('#status');
  const ae = root.querySelector('#albumEdit');
  if (ae) ae.addEventListener('click', () => sheet({ icon: 'image', title, body: 'Rename this album, or delete it. Deleting an album never deletes a photo.',
    actions: [{ label: 'Rename', primary: true, onClick: async () => { const n = await askText({ title: 'Rename album', value: title }); if (n) { renameAlbum(albumId, n); ctx.rerender(); } } },
      { label: 'Delete album', onClick: () => { deleteAlbum(albumId); ctx.go('#albums'); } }, { label: 'Cancel' }] }));
  root.querySelector('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#home')));
  root.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-go]');
    if (chip) ctx.go(chip.dataset.go);
  });

  // ---------- no access yet ----------  (11/22: the web version opens one of your albums anyway - its photos come from the cloud)
  if (!canRead(access) && !((albumId || tripId) && access.web)) {   // 11/25: a trip too (Trips from the cloud)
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
    return () => { alive = false; };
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
  const byId = new Map();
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
    return `<button class="cell" data-id="${esc(it.id)}" data-m="${esc(it.dateModified || '')}" aria-label="${esc(it.type)} ${esc(formatDayLabel(it.date))}">
      <img alt="">
      ${it.favorite ? `<span class="fav">${icons.heart}</span>` : ''}
      ${it.type === 'video' ? `<span class="dur">${icons.play}${esc(formatDuration(it.durationMs))}</span>` : ''}
      ${it.cloud ? '<span class="incloud" title="In the cloud">&#9729;</span>' : marks.isSafe(it) ? marks.BADGE : ''}
    </button>`;
  }

  function appendItems(items) {
    const now = Date.now();
    for (const g of groupByDay(items, now)) {
      let grid;
      if (g.key === lastDay && lastGrid) {
        grid = lastGrid;
        lastDayN += g.items.length;
      } else {
        list.insertAdjacentHTML('beforeend', `<h3 class="day">${esc(g.label)}<span></span></h3><div class="grid"></div>`);
        grid = list.lastElementChild;
        lastDayCount = grid.previousElementSibling.querySelector('span');
        lastDay = g.key;
        lastGrid = grid;
        lastDayN = g.items.length;
      }
      lastDayCount.textContent = `${lastDayN}`;
      grid.insertAdjacentHTML('beforeend', g.items.map(cellHtml).join(''));
      for (const it of g.items) {
        byId.set(it.id, it);
        thumbs.watch(grid.querySelector(`[data-id="${CSS.escape(it.id)}"]`), it);
      }
    }
  }

  async function loadMore() {
    if (loading || !hasMore || !alive) return;
    loading = true;
    status.innerHTML = '<div class="loading">Loading photos...</div>';
    try {
      const r = placeKey ? await placePage(offset) : tripId ? await tripPage(offset) : eventId ? await eventPage(offset) : petKind ? await petPage(offset) : personId ? await personPage(offset) : tagKey ? await tagPage(offset) : findText ? await findPage(offset) : await listMedia({ type, bucketId, favoritesOnly: fav, albumId, offset, limit: PAGE });
      if (!alive) return;
      offset = r.offset + r.items.length;
      hasMore = r.hasMore;
      root.querySelector('#count').textContent = `${formatCount(r.total)} ${r.total === 1 ? 'item' : 'items'}`;
      if (offset === 0 && !r.items.length) {
        list.innerHTML = `<div class="empty"><div class="ico">${icons.image}</div><b>Nothing here yet</b>${tagKey ? 'Open any photo and tap Tags to add this tag.' : albumId ? 'Hold any photo and send it here - or open it and tap "Add to album".' : fav ? (access.web ? 'Open a photo and tap the heart - it stays on your phone.' : 'Heart a photo in your phone\'s gallery and it shows up here.') : 'No photos or videos on this phone match.'}</div>`;
      } else {
        appendItems(r.items);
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
  const picked = new Set();
  const selbar = root.querySelector('#selbar');
  function paintSel() {
    root.querySelector('#selN').textContent = picked.size ? `${formatCount(picked.size)} selected` : 'Tap photos to pick them';
    root.querySelector('#selSend').disabled = !picked.size;
    for (const id of ['#selOut', '#selTag', '#selUntag', '#selShare', '#selDel']) { const b = root.querySelector(id); if (b) b.disabled = !picked.size; }
    // 0.9.0 (Scott 11/28 "be able to see what pics you have highlighted"): every picked photo in a strip above the bar; tap one to take it out
    paintStrip(root.querySelector('#selStrip'), selecting ? [...picked].map((id) => byId.get(id)) : [], (id) => {
      picked.delete(id);
      list.querySelector(`.cell[data-id="${CSS.escape(id)}"]`)?.classList.remove('sel');
      paintSel();
    });
  }
  function setSelecting(on) {
    selecting = on;
    selbar.hidden = !on;
    root.classList.toggle('selecting', on);
    root.querySelector('#selBtn').textContent = on ? 'Done' : 'Select';
    if (!on) { picked.clear(); list.querySelectorAll('.cell.sel').forEach((c) => c.classList.remove('sel')); }
    paintSel();
  }
  function toggleCell(cell) {
    const id = cell.dataset.id;
    if (picked.has(id)) picked.delete(id); else picked.add(id);
    cell.classList.toggle('sel', picked.has(id));
    paintSel();
  }
  // 11/25 (Scott: "when you hold your finger on a pic a small drop down pops up for where you can send that pick"): holding a photo opens
  // the Send to menu by your finger; its "Select more" starts picking several (what holding did before). While picking, holding picks.
  function longPress(cell, x, y) {
    longFired = true;
    try { navigator.vibrate && navigator.vibrate(15); } catch (e) { /* no buzz */ }
    if (selecting) { if (!picked.has(cell.dataset.id)) toggleCell(cell); return; }
    const one = byId.get(cell.dataset.id);
    sendMenu([one], { x, y }, {
      onSelectMore: () => { setSelecting(true); if (!picked.has(cell.dataset.id)) toggleCell(cell); },
      done: (to) => { if (albumId) { leaveAlbum([one], to); ctx.rerender(); } },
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
    if (selecting) { toggleCell(cell); return; }
    // 11/25 swipe: left / right pages through this screen's photos, loading more at the end
    openViewer(byId.get(cell.dataset.id), { items: () => [...list.querySelectorAll('.cell')].map((c) => byId.get(c.dataset.id)), hasMore: () => hasMore, more: () => loadMore(),
      from: albumId ? { album: albumId } : null, drop: (it) => dropCell(it) });
  });
  root.querySelector('#selBtn').addEventListener('click', () => setSelecting(!selecting));
  root.querySelector('#selX').addEventListener('click', () => setSelecting(false));
  root.querySelector('#selAll').addEventListener('click', () => {
    list.querySelectorAll('.cell').forEach((c) => { picked.add(c.dataset.id); c.classList.add('sel'); });
    paintSel();
  });
  const pickedItems = () => [...picked].map((id) => byId.get(id)).filter(Boolean);
  // 11/29 (Scott: "anything that moves to another folder needs to leave current one"): from inside an album, sending photos to a
  // different album takes them out of this one - a move, not a copy. (A phone folder in the Gallery is the phone's own: a photo
  // there stays on the phone; only Photo Hub's albums and folders move.)
  function leaveAlbum(items, to) {
    if (!albumId || !to || to === albumId || !items.length) return 0;
    const n = removeManyFromAlbum(albumId, items);
    if (n) note(`${formatCount(n)} moved to ${albumName(to)}`);
    return n;
  }
  function dropCell(it) { if (!it) return; list.querySelector(`.cell[data-id="${CSS.escape(String(it.id))}"]`)?.remove(); picked.delete(String(it.id)); }
  // 11/26 (Scott: "doesn't give you drop downs to send them all to a particular place like the vault"): "Send to" opens the same menu
  // as holding a photo - Family, Personal Info, Cool Stuff, your albums, New album, Private Vault - for every picked photo at once.
  // It took the place of "Add to album" (its albums are all in this menu).
  root.querySelector('#selSend').addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    sendMenu(pickedItems(), { x: r.left + r.width / 2, y: r.top - 6 }, {
      done: (to) => { const items = pickedItems(); setSelecting(false); if (albumId) { leaveAlbum(items, to); ctx.rerender(); } },
      onVault: () => setSelecting(false),
    });
  });
  root.querySelector('#selShare').addEventListener('click', async () => { const r = await shareItems(pickedItems()); if (r === 'shared') setSelecting(false); shareNote(r); });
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
  const so = root.querySelector('#selOut');
  if (so) so.addEventListener('click', () => {
    const n = removeManyFromAlbum(albumId, pickedItems());
    setSelecting(false);
    note(`${formatCount(n)} taken out of ${albumName(albumId)} - the photos themselves stay where they are`);
    ctx.rerender();
  });

  await loadMore();

  return () => {
    alive = false;
    thumbs.stop();
    pageObserver.disconnect();
    document.querySelector('.viewer')?.remove();
  };
}

/** Opens a photo full screen. nav (11/25 swipe, Scott: "pan left to right and back ... like normal galleries work"):
 *  { items(): the photos in screen order, hasMore(): more to load, more(): loads them } - drag left / right pages through them. */
export function openViewer(item, nav = null) {
  if (!item) return;
  const v = document.createElement('div');
  v.className = 'viewer';
  v.innerHTML = '<div class="vbody"></div>';
  const body = v.firstElementChild;
  let cur = item, cloudUrl = '', stopFull = null;   // 0.18.0 stopFull: the full photo still coming from the cloud (stopped when you swipe on)
  const gone = new Set();   // 11/29 moved away or deleted while the viewer is open: no longer in the swipe order
  const list = () => (nav && nav.items ? nav.items().filter((x) => x && !gone.has(x)) : [cur]);
  // 11/27 ranked: the Send to row's order is set when the photo opens and stays put while you swipe (buttons never jump under your thumb)
  const places = sendPlaces();
  const at = () => { const l = list(); const i = l.indexOf(cur); return i >= 0 ? i : l.findIndex((x) => x.id === cur.id && !!x.cloud === !!cur.cloud); };
  const close = () => { v.remove(); if (stopFull) { stopFull.abort(); stopFull = null; } if (cloudUrl) URL.revokeObjectURL(cloudUrl); cloudUrl = ''; };

  function draw(it) {
    if (cloudUrl) { URL.revokeObjectURL(cloudUrl); cloudUrl = ''; }
    if (stopFull) { stopFull.abort(); stopFull = null; }
    cur = it;
    const isVideo = it.type === 'video';
    const when = new Date(it.date);
    const dims = it.width && it.height ? `${it.width} x ${it.height}` : '';
    // 11/22: a picked photo (web version) can go into the Private Vault; picked videos play right here.
    // 11/22 album sync: an album photo kept only in the cloud (put in on another phone) is fetched from the cloud to show it.
    const cloud = !!it.cloud;
    body.innerHTML = `<div class="top"><button class="icon-btn" id="vclose" aria-label="Close">${icons.close}</button><button class="icon-btn vdel" id="vdel" aria-label="Delete this photo">${icons.trash}</button><span style="flex:1"></span>${cloud ? `<button class="pill-btn" id="toalbum">${icons.image} Albums</button>` : `<button class="pill-btn heart-btn ${it.favorite ? 'on' : ''}" id="heart" aria-label="Keep on phone">${icons.heart} <span>${it.favorite ? 'On your phone' : 'Keep on phone'}</span></button><button class="pill-btn" id="toalbum">${icons.image} Add to album</button><button class="pill-btn" id="totags">${icons.tag} Tags</button>${canFix(it) ? `<button class="pill-btn fix-btn" id="tofix">${icons.wand} Fix</button>` : ''}${canShare(it) ? `<button class="pill-btn" id="toshare">${icons.share} Share</button>` : ''}${hasFullFile(it) ? `<button class="pill-btn" id="tovault">${icons.lock} Put in Vault</button>` : ''}`}</div>
      <div class="stage">${cloud ? '<div class="loading">Loading from the cloud...</div>' : isVideo ? (hasFullFile(it) ? `<video src="${esc(fullImageUrl(it))}" controls playsinline style="max-width:100%;max-height:100%"></video>` : it.web ? `<img alt="" draggable="false" src="${esc(fullImageUrl(it))}">` : `<div class="empty"><div class="ico">${icons.video}</div><b>Video</b>Playing videos comes in a later step.</div>`) : `<img alt="" draggable="false" src="${esc(fullImageUrl(it))}">`}</div>
      ${cloud ? '<div class="small-note">Kept in your cloud backup - shown from the cloud (it is not on this phone or picked here).</div>' : !hasFullFile(it) ? `<div class="small-note">Small copy - pick this photo again to see it full size${it.type === 'video' ? ' and play it' : ''} or put it in the vault.</div>` : ''}
      ${sendRow(it, places)}
      <div class="info"><b>${esc(formatDayLabel(it.date))}</b> &middot; ${esc(when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}${it.favorite ? ' &middot; Favorite' : ''}${nav ? `<span class="vpos">${at() + 1} of ${formatCount(list().length)}${nav.hasMore && nav.hasMore() ? '+' : ''}</span>` : ''}<br>
        ${esc(it.name || '')}<br>${esc([formatBytes(it.size), dims, it.bucketName, isVideo ? formatDuration(it.durationMs) : ''].filter(Boolean).join(' · '))}</div>
      <div class="vtags" id="vtags"></div>`;
    body.querySelector('#vclose').addEventListener('click', close);
    body.querySelector('#vdel').addEventListener('click', async () => {   // 11/29 Delete (Scott: "not easy to delete one")
      const r = await askDelete([it], { folder: nav && nav.from && nav.from.folder });
      if (r && cur === it) leave(it, 0);
    });
    if (cloud) {
      // 0.18.0: the small copy shows right away, the full photo takes its place when it is here
      const here = () => v.isConnected && cur === it;
      const st = body.querySelector('.stage');
      const stop = stopFull = new AbortController();
      let full = false;
      cloudThumbUrl(it, { smallOnly: true, rank: () => (here() && !full ? -1 : Infinity) }).then((url) => {
        if (!url || !here() || full || st.querySelector('.empty')) return;
        st.innerHTML = `<img alt="" draggable="false" class="vsmall" src="${esc(url)}"><div class="vwait">${isVideo ? 'Loading the video...' : 'Loading the full photo...'}</div>`;
      }).catch(() => {});
      cloudFullUrl(it, { signal: stop.signal }).then(async (url) => {
        if (!here()) { URL.revokeObjectURL(url); return; }
        cloudUrl = url;
        if (isVideo) { full = true; st.innerHTML = `<video src="${esc(url)}" controls playsinline style="max-width:100%;max-height:100%"></video>`; return; }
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
        const w = st.querySelector('.vwait');
        if (w) w.textContent = `This is the small copy - the full one could not load (${e.message || e})`;
        else st.innerHTML = `<div class="empty"><b>Could not load it</b>${esc(e.message || e)}</div>`;
      });
    }
    const tv = body.querySelector('#tovault');
    if (tv) tv.addEventListener('click', () => { vaultPending.items = [it]; vaultPending.skipped = 0; close(); location.hash = '#vault'; });
    // 11/27 SEND TO ROW (Scott: "click pic ... you get choices where it needs to go like cloud or vault or different folder"; his Day Hub
    // list 11/25: "when you highlight a pic, pick a symbol that matches a folder on the home page"): the home folders' own symbols, one tap
    // each - tap again to take it back out (the photo itself never moves) - plus the Private Vault and More (your albums, New album).
    const vs = body.querySelector('.vsend');
    if (vs) vs.addEventListener('click', (e) => {
      const f = e.target.closest('[data-hf]');
      if (f) {
        const id = isHomeFolder(f.dataset.hf) ? ensureAlbum(f.dataset.hf) : f.dataset.hf;
        if (!id || !albumName(id)) return;
        const on = toggleInAlbum(id, it);
        if (on) noteSend(id);   // 11/27 ranked by use (taking it back out is not a send)
        f.classList.toggle('on', on);
        f.setAttribute('aria-pressed', on ? 'true' : 'false');
        const moved = on && leaveFrom(it, id);   // 11/29: from an album or a folder it leaves that one (a move)
        note(on ? `${moved ? 'Moved' : 'Sent'} to ${albumName(id)}` : `Taken out of ${albumName(id)} - the photo itself stays where it is`);
        if (nav && nav.changed) nav.changed();
        if (moved) leave(it, 450); else if (on) moveOn(it);   // 11/27 Scott: "when you send a pic to another folder it should auto advance to next pic"
        return;
      }
      if (e.target.closest('[data-vault]')) { noteSend('vault'); vaultPending.items = [it]; vaultPending.skipped = 0; close(); location.hash = '#vault'; return; }
      const m = e.target.closest('[data-more]');
      if (m) {
        const r = m.getBoundingClientRect();
        sendMenu([it], { x: r.left + r.width / 2, y: r.top - 6 }, {
          title: 'Send to',
          done: (to) => { for (const b of vs.querySelectorAll('[data-hf]')) { const on = inAlbum(b.dataset.hf, it); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); } if (nav && nav.changed) nav.changed();
            if (leaveFrom(it, to)) { note(`Moved to ${albumName(to)}`); leave(it, 450); } else moveOn(it); },
          onVault: () => close(),
        });
      }
    });
    const ta = body.querySelector('#toalbum');
    if (ta) ta.addEventListener('click', () => albumPicker(it));
    const paintTags = () => { const el = body.querySelector('#vtags'); if (el) el.innerHTML = cloud ? '' : tagsOf(it).map((x) => `<span>#${esc(x)}</span>`).join(''); };
    paintTags();
    const sh = body.querySelector('#toshare');
    if (sh) sh.addEventListener('click', async () => shareNote(await shareItems([it])));
    const tg = body.querySelector('#totags');
    if (tg) tg.addEventListener('click', () => tagSheet(it, paintTags));
    // 0.16.0 FIX (AI Projects f91198ed): light, color, straighten, sharpen - worked out on the phone, saved as a NEW copy next to the
    // original (the original never changes). "See the copy" opens it on top of this photo; closing it comes back here.
    const fx = body.querySelector('#tofix');
    if (fx) fx.addEventListener('click', () => openFix(it, { openCopy: (copy) => { close(); openViewer(copy); } }));
    const hb = body.querySelector('#heart');
    if (hb) hb.addEventListener('click', () => {
      const on = heart(it);
      hb.classList.toggle('on', on);
      hb.querySelector('span').textContent = on ? 'On your phone' : 'Keep on phone';
      const cell = document.querySelector(`.cell[data-id="${CSS.escape(it.id)}"]`);
      if (cell) { cell.querySelector('.fav')?.remove(); if (on) cell.insertAdjacentHTML('beforeend', `<span class="fav">${icons.heart}</span>`); }
    });
  }

  // 11/27 AUTO ADVANCE (Scott: "when you send a pic to another folder it should auto advance to next pic"): a moment after a photo is sent
  // (long enough to see its button light up) the next photo slides in, like a swipe. Taking a photo back out stays put; so does the last one.
  let sw = null;
  function moveOn(sent) { setTimeout(() => { if (v.isConnected && cur === sent && sw && nav) sw.next(); }, 450); }
  // 11/29 MOVE (Scott: "anything that moves to another folder needs to leave current one"): opened from an album or a folder, a photo
  // sent somewhere else leaves that album / folder. -> true when it left.
  function leaveFrom(it, to) {
    const fr = nav && nav.from;
    if (!fr || !to) return false;
    if (fr.album) { if (fr.album === to) return false; return removeManyFromAlbum(fr.album, [it]) > 0; }
    if (fr.folder && fr.folder.id) { const s = shaOf(it) || it.sha256; if (!s) return false; F.remove(fr.folder.id, fr.folder.p, [s]).catch((e) => note(`Not taken out of the folder: ${e.message || e}`)); return true; }
    return false;
  }
  // a photo that left this list (moved / deleted): the next one slides in (the one before at the end; the viewer closes when none are left)
  function leave(it, wait) {
    const l = list(), i = l.indexOf(it), nx = i >= 0 ? (l[i + 1] || l[i - 1] || null) : null;
    gone.add(it);
    if (nav && nav.drop) nav.drop(it);
    setTimeout(() => { if (!v.isConnected || cur !== it) return; if (nx) draw(nx); else close(); }, wait);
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
// in it, the Private Vault (a photo picked full size; not one kept only in the cloud) and More. Lives under the photo, where a thumb reaches.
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
  const canVault = !it.cloud && hasFullFile(it);
  const show = places.filter((p) => p.id !== 'vault' || canVault).slice(0, ROW_SLOTS);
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
export function shareNote(r) {
  if (r === 'nofile') note('Pick this photo again to share it full size');
  else if (r === 'unsupported') note("This browser can't share photos - share it from your phone's gallery");
  else if (r === 'failed') note('Could not open the share menu - try again');
}
export function note(text) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

// YOUR OWN ALBUMS (11/22): tick the albums this photo goes in; "New album" makes one and puts the photo in it.
function albumPicker(item) {
  const back = document.createElement('div');
  back.className = 'sheet-backdrop';
  const draw = () => {
    // 11/27: the 3 home folders always first (made on first use), then your own albums
    const all = myAlbums(), inn = new Set(albumsWith(item));
    const mine = [...HOME_FOLDERS.map((f) => ({ total: 0, ...(all.find((a) => a.id === f.id) || {}), id: f.id, name: f.name })), ...all.filter((a) => !isHomeFolder(a.id))];
    back.innerHTML = `<div class="sheet"><div class="grab"></div><h2>Add to album</h2>
      <div class="album-pick">${mine.length ? mine.map((a) => `<button data-a="${esc(a.id)}" class="${inn.has(a.id) ? 'on' : ''}"><span class="box">${inn.has(a.id) ? icons.check : ''}</span><span class="nm">${esc(a.name)}</span><span class="ct">${a.total}</span></button>`).join('') : '<p class="note">No albums yet - make your first one.</p>'}</div>
      <div class="actions"><button class="primary-btn" data-new>+ New album</button><button class="ghost-btn" data-done>Done</button></div></div>`;
  };
  draw();
  back.addEventListener('click', async (e) => {
    if (e.target === back || e.target.closest('[data-done]')) { back.remove(); return; }
    const a = e.target.closest('[data-a]');
    if (a) { const id = isHomeFolder(a.dataset.a) ? ensureAlbum(a.dataset.a) : a.dataset.a; if (id && toggleInAlbum(id, item)) noteSend(id); draw(); return; }   // 11/27 counts toward the ranked order
    if (e.target.closest('[data-new]')) {
      back.remove();
      const n = await askText({ title: 'New album', label: 'Give it a name - like "Grandkids", "Beach 2026" or "Recipes".', ok: 'Make album' });
      if (n) { const id = createAlbum(n); toggleInAlbum(id, item); }
      document.body.appendChild(back); draw();
    }
  });
  document.body.appendChild(back);
}
