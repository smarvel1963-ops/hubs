// albums.js - C:\MarvelApps\photohub\www\js\screens\albums.js
// Albums: All Photos / Favorites / Videos plus the phone's REAL folders (Camera, Screenshots, WhatsApp...) from
// MediaStore, each opening the timeline. Places (0.7.0) sorts photos by town. 11/24 (Scott: "Start with steps 1 + 2"): People / Pets / Events stay hidden until built.
// 11/25 (plan step 6): Trips and Events (your big days, lib/events.js) join Places; Pets the same night (phone app, Scott "yes build
// pets"); People still waits (his call). 12/06 People (0.14.0, Scott "SFace + consent"): on the phone, only after its consent screen.
// 0.17.0 NEW LOOK (Scott 12/11 "Yes, build them", from his 11/25 design): an On Phone / Cloud switch over your albums, "Albums (N)" with
// + (New album), sort (name / newest / most photos) and grid / list, and a small phone / cloud badge on each album (lib/album-view.js).
// The switch, sort and grid are a VIEW kept on this phone - they never change an album, a photo or the cloud. Album covers stay.
// 0.35.0 in the window another app opened to pick photos (lib/attach.js): your albums, All Photos / Favorites / Videos and the phone folders
// only - no New album, no Private Vault, no Folders, no smart albums. Every one opens a grid that picks for that app.

import { icons } from '../icons.js';
import { esc, comingLater, askForPhotoAccess, openSheet } from '../ui.js';
import { canRead, isNative, listAlbums, getLibrarySummary, listMedia, thumbnailUrl, myAlbums, albumPhoneCounts } from '../native/media-library.js';
import { createAlbum, HOME_FOLDERS, isHomeFolder } from '../lib/mine.js';
import { askText } from '../ui.js';
import { formatCount } from '../lib/timeline.js';
import { loadView, saveView, sortAlbums, countFor, subFor, SORTS } from '../lib/album-view.js';
import * as pets from '../native/pets.js';
import * as faces from '../native/faces.js';   // 0.14.0 People (phone app)
import * as groups from '../lib/groups.js';     // 0.20.0 groups that fill themselves (phone app)
import * as attach from '../lib/attach.js';     // 0.35.0 picking for another app

const WB_PHONE = `<i class="wb-p" title="On this phone">${icons.phone}</i>`, WB_CLOUD = `<i class="wb-c" title="In the cloud">${icons.cloud}</i>`;

// wb (0.17.0): 'p' = a phone badge (a phone folder, All Photos...), '' = none (smart albums gather from everywhere)
function card({ key = '', name, icon, sub, hash = '', later = '', wb = '' }) {
  return `<button class="album-card ${later ? 'later' : ''} ${wb ? 'has-wb' : ''}" ${hash ? `data-go="${esc(hash)}"` : ''} ${later ? `data-later="${esc(later)}"` : ''} data-card="${esc(key)}">
    <span class="ph">${icons[icon] || icons.folder}</span>
    <span class="meta"><b>${esc(name)}</b><span data-sub>${esc(sub)}</span></span>${wb === 'p' ? `<span class="wb">${WB_PHONE}</span>` : ''}</button>`;
}

// 0.17.0 one of your albums for the picked side of the switch: its count there, a badge for where its photos are, dimmed when it has none there
function mineCard(a, where, web) {
  const badge = `${a.phone ? WB_PHONE : ''}${a.cloud ? WB_CLOUD : ''}`;
  const away = !countFor(a, where) && countFor(a, where === 'cloud' ? 'phone' : 'cloud');   // review 12/11: an empty album is not dimmed
  return `<button class="album-card ${away ? 'away' : ''} ${badge ? 'has-wb' : ''} ${a.phone && a.cloud ? 'wb2' : ''}" data-go="${esc(`#photos?type=all&album=${encodeURIComponent(a.id)}`)}" data-card="m-${esc(a.id)}">
    <span class="ph">${icons[a.icon] || icons.image}</span>
    <span class="meta"><b>${esc(a.name)}</b><span data-sub>${esc(subFor(a, where, web))}</span></span>${badge ? `<span class="wb">${badge}</span>` : ''}</button>`;
}

// 11/27 (Scott: "the folders on home page also should show up on folder file list so can move it there as well"): Family, Personal Info
// and Cool Stuff always head Your albums with Home's symbols - even before a photo went in (they are made on first use) - then your own.
function albumList() {
  const mine = myAlbums();
  const home = HOME_FOLDERS.map((f) => ({ count: 0, total: 0, cover: null, phone: 0, cloud: 0, created: 0, ...(mine.find((a) => a.id === f.id) || {}), id: f.id, name: f.name, icon: f.icon }));
  return [...home, ...mine.filter((a) => !isHomeFolder(a.id))];
}

export async function render(root, params, ctx) {
  let alive = true;
  const readable = canRead(ctx.access);
  // 11/22 album sync: the web version shows your albums even before you pick anything - their photos come from the cloud
  const showMine = readable || (ctx.access.web && myAlbums().length > 0);
  const web = !!ctx.access.web;
  // 0.17.0 the view (kept on this phone): nothing picked yet on the web version -> start on Cloud, where its albums are
  const view = loadView(readable ? 'phone' : 'cloud');
  const forApp = attach.on();   // 0.35.0

  root.innerHTML = `<div class="screen">
    <div class="subbar"><h1>${forApp ? esc(`Pick for ${attach.app()}`) : 'Albums'}</h1></div>
    ${forApp ? '' : `<div class="section-title">Folders</div>
    <div class="album-grid">${card({ key: 'folders', name: 'Folders', icon: 'folder', sub: 'The same as your PC', hash: '#folders' })}</div>`}
    ${readable ? '' : `<div class="empty"><div class="ico">${icons.image}</div><b>Your albums show up here</b>
      ${ctx.access.web ? 'Pick photos from your phone and Photo Hub sorts them into albums by month.' : ctx.access.state === 'unavailable' ? 'Open Photo Hub on your Android phone.' : 'Allow photo access to see your phone\'s albums.'}
      ${ctx.access.state === 'unavailable' ? '' : `<button class="primary-btn" id="ask">${ctx.access.web ? 'Pick photos' : 'Allow photo access'}</button>`}</div>`}
    ${showMine ? `<div class="seg" id="where" role="group" aria-label="Albums on this phone or in the cloud">
      <button data-where="phone">${icons.phone}<span>On Phone</span></button><button data-where="cloud">${icons.cloud}<span>Cloud</span></button></div>
    <div class="alb-head"><h2>Albums (<span id="albN">--</span>)</h2>
      <button class="icon-btn" id="albNew" aria-label="New album">${icons.plus}</button>
      <button class="icon-btn" id="albSort" aria-label="Sort albums">${icons.sort}</button>
      <button class="icon-btn" id="albList" aria-label="Show as a list">${icons.list}</button></div>
    <div class="album-grid" id="mine"></div>` : ''}
    <div class="section-title">${ctx.access.web ? 'Your picks' : 'On this phone'}</div>
    <div class="album-grid" id="top">
      ${card({ key: 'all', name: 'All Photos', icon: 'image', sub: '--', hash: '#photos?type=all&title=All%20Photos', wb: 'p' })}
      ${card({ key: 'fav', name: 'Favorites', icon: 'heart', sub: '--', hash: '#photos?type=all&fav=1&title=Favorites', wb: 'p' })}
      ${attach.kind() === 'image' ? '' : card({ key: 'video', name: 'Videos', icon: 'play', sub: '--', hash: '#videos', wb: 'p' })}
    </div>
    <div class="section-title">${ctx.access.web ? 'By month' : 'Phone folders'}</div>
    <div class="album-grid" id="folders">${readable ? '<div class="loading">Reading albums...</div>' : '<div class="note">--</div>'}</div>
    ${forApp ? '' : `<div class="section-title">Smart albums</div>
    <div class="album-grid">${card({ key: 'places', name: 'Places', icon: 'pin', sub: 'By town', hash: '#places' })}
      ${card({ key: 'trips', name: 'Trips', icon: 'plane', sub: 'Away from home', hash: '#trips' })}
      ${card({ key: 'story', name: 'Life Story', icon: 'calHeart', sub: 'A chapter for every year', hash: '#story' })}
      ${card({ key: 'pairs', name: 'Before & after', icon: 'copies', sub: 'Two photos, one slider', hash: '#pairs' })}
      ${card({ key: 'events', name: 'Events', icon: 'cake', sub: 'Your big days', hash: '#events' })}
      ${faces.available() ? card({ key: 'people', name: 'People', icon: 'people', sub: 'Faces, on your phone', hash: '#people' }) : ''}
      ${pets.available() ? card({ key: 'pets', name: 'Pets', icon: 'paw', sub: 'Dogs, cats and more', hash: '#pets' }) : ''}</div>
    <div id="groups"></div>`}
  </div>`;

  const plainAlbum = async () => {
    const n = await askText({ title: 'New album', label: 'Give it a name - like "Grandkids", "Beach 2026" or "Recipes". Then open a photo and tap "Add to album".', ok: 'Make album' });
    if (n) { createAlbum(n); ctx.rerender(); }
  };
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'newAlbum') { plainAlbum(); return; }
    if (b.id === 'albNew') {   // 0.20.0 the + offers both kinds of album
      openSheet({ icon: 'image', title: 'New album', body: 'Make one and put photos in it yourself - or type what should be in it, and Photo Hub finds them.',
        actions: [{ label: 'New album', primary: true, onClick: plainAlbum }, { label: 'New album that fills itself', onClick: () => ctx.go('#fill') }, { label: 'Private Vault', onClick: () => ctx.go('#vault') }, { label: 'Cancel' }] });
      return;
    }
    // 0.17.0 the view: On Phone / Cloud, sort, grid or list - redraws Your albums only
    if (b.dataset.where) { if (b.dataset.where !== view.where) { view.where = b.dataset.where; saveView(view); renderMine(); } return; }
    if (b.id === 'albList') { view.list = !view.list; saveView(view); renderMine(); return; }
    if (b.id === 'albSort') {
      openSheet({ icon: 'sort', title: 'Sort albums', body: 'Family, Personal Info and Cool Stuff always stay first.',
        actions: SORTS.map((s) => ({ label: `${view.sort === s.id ? '\u2713 ' : ''}${s.label}`, primary: view.sort === s.id,
          onClick: () => { view.sort = s.id; saveView(view); renderMine(); } })).concat([{ label: 'Cancel' }]) });
      return;
    }
    if (b.id === 'ask') {
      const a = await askForPhotoAccess(ctx.access);
      ctx.setAccess(a);
      if (canRead(a)) ctx.rerender();
    } else if (b.dataset.later) comingLater(b.dataset.later);
    else if (b.dataset.go) ctx.go(b.dataset.go);
  });

  // 11/22 album sync: albums that change on another phone (or the web) show up here without leaving the screen
  const onAlbums = () => { if (alive && !document.querySelector('.sheet-backdrop')) ctx.rerender(); };
  globalThis.addEventListener('photohub:albums', onAlbums);
  const stop = () => { alive = false; globalThis.removeEventListener('photohub:albums', onAlbums); };

  const addCover = async (cardEl, item) => {
    const url = await thumbnailUrl(item);
    if (!(alive && url && cardEl && cardEl.isConnected && !cardEl.querySelector('img'))) return;
    cardEl.insertAdjacentHTML('afterbegin', `<img alt="" src="${esc(url)}">`);
    const im = cardEl.querySelector('img');   // 0.17.0: a cover that can't load (offline, gone from the cloud) leaves the album's own icon
    if (im) im.addEventListener('error', () => im.remove(), { once: true });
  };

  // 0.20.0 groups that fill themselves, from what the phone read in your photos (lib/groups.js) - a view: nothing is copied or moved
  if (!forApp && groups.available()) groups.list().then((l) => {
    const box = root.querySelector('#groups');
    if (!alive || !box || !l.length) return;
    box.innerHTML = `<div class="section-title">Groups that fill themselves</div><p class="note">From what Photo Hub sees in your photos. A photo can be in more than one, and it stays where it is.</p>
      <div class="album-grid">${l.map((g) => card({ key: `g-${g.id}`, name: g.name, icon: g.icon, sub: `${formatCount(g.n)}${g.ask ? ` - ${formatCount(g.ask)} to check` : ''}`, hash: `#photos?type=all&group=${g.id}` })).join('')}</div>`;
    for (const g of l) if (g.cover) addCover(box.querySelector(`[data-card="g-${g.id}"]`), g.cover);
  }).catch(() => {});

  // 0.17.0 Your albums, drawn for the picked view: New album first, then (0.34.0, Scott 12/16: "vault is not on list") the Private Vault - it says
  // nothing about what is in it -, then Family / Personal Info / Cool Stuff, then yours in the picked order
  const phoneNow = new Map();   // phone app: album id -> photos the phone itself says it still has (albumPhoneCounts)
  function renderMine() {
    const box = root.querySelector('#mine');
    if (!box || !alive) return;
    const list = sortAlbums(albumList().map((a) => (phoneNow.has(a.id) ? { ...a, phone: phoneNow.get(a.id) } : a)), view.sort, view.where, isHomeFolder);
    box.classList.toggle('one-a-row', view.list);
    box.innerHTML = `${forApp ? '' : `<button class="album-card new-album" id="newAlbum"><span class="ph">+</span><span class="meta"><b>New album</b><span>Make your own</span></span></button>
      ${card({ key: 'vault', name: 'Private Vault', icon: 'lock', sub: 'Opens with your code', hash: '#vault' })}`}
      ${list.map((a) => mineCard(a, view.where, web)).join('')}`;
    root.querySelector('#albN').textContent = formatCount(list.length);
    for (const s of root.querySelectorAll('#where [data-where]')) { const on = s.dataset.where === view.where; s.classList.toggle('on', on); s.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    const lb = root.querySelector('#albList');
    lb.innerHTML = view.list ? icons.grid : icons.list;
    lb.setAttribute('aria-label', view.list ? 'Show as pictures' : 'Show as a list');
    for (const a of list) if (a.cover) addCover(box.querySelector(`[data-card="m-${CSS.escape(a.id)}"]`), a.cover);
  }
  // phone app: ask the phone which album photos it still has (a photo Clean Up freed is in the cloud only), then redraw if any count moved
  async function askPhone() {   // review 12/11: one look at the phone for every album
    const counts = await albumPhoneCounts().catch(() => null);
    if (!alive || !counts) return;
    let moved = false;
    for (const a of myAlbums()) {
      const n = counts.get(a.id);
      if (n !== undefined && n !== a.phone) { phoneNow.set(a.id, n); moved = true; }
    }
    if (moved) renderMine();
  }
  if (showMine) {
    renderMine();
    if (readable && isNative()) askPhone();
  }
  if (!readable) return stop;

  getLibrarySummary().then((s) => {
    if (!alive) return;
    const sub = (k, v) => { const n = root.querySelector(`[data-card="${k}"] [data-sub]`); if (n) n.textContent = v; };
    const all = s.photos.count + s.videos.count;
    sub('all', `${formatCount(all)} ${all === 1 ? 'item' : 'items'}`);
    sub('video', `${formatCount(s.videos.count)} ${s.videos.count === 1 ? 'video' : 'videos'}`);
    sub('fav', s.favorites === null || s.favorites === undefined ? 'Needs Android 11+' : `${formatCount(s.favorites)} items`);
  }).catch(() => {});
  for (const [key, q] of [['all', { type: 'all' }], ['fav', { type: 'all', favoritesOnly: true }], ['video', { type: 'video' }]]) {
    listMedia({ ...q, limit: 1, offset: 0 }).then((r) => r.items[0] && addCover(root.querySelector(`[data-card="${key}"]`), r.items[0])).catch(() => {});
  }

  try {
    const { albums } = await listAlbums();
    if (!alive) return stop;
    const box = root.querySelector('#folders');
    if (!albums.length) {
      box.innerHTML = '<div class="note">No folders with photos yet.</div>';
    } else {
      box.innerHTML = albums.map((a) => card({
        key: `b-${a.bucketId}`,
        name: a.name,
        icon: 'folder',
        sub: `${formatCount(a.count)} ${a.count === 1 ? 'item' : 'items'}`,
        hash: `#photos?type=all&bucket=${encodeURIComponent(a.bucketId)}&title=${encodeURIComponent(a.name)}`,
        wb: 'p',
      })).join('');
      for (const a of albums) if (a.cover) addCover(box.querySelector(`[data-card="b-${CSS.escape(a.bucketId)}"]`), a.cover);
    }
  } catch (e) {
    root.querySelector('#folders').innerHTML = `<div class="note">Could not read albums: ${esc(e.message || e)}</div>`;
  }
  return stop;
}
