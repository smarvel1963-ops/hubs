// home.js - C:\MarvelApps\photohub\www\js\screens\home.js
// HOME, new look 11/22 (Scott's design "Home Dashboard" + "your ideas are good"): bright header with your newest photos, then big colorful
// tiles - Memories, Family Albums, Favorites, Private Vault, Cloud Backup. Tiles show YOUR photos once you have picked some (never a
// vault photo); before that, colors and icons only. No made-up numbers: counts are real. 11/24 (Scott: "Start with steps 1 + 2" after
// "photo app has lots unfinished pages"): the tiles not built yet (AI Editing) and the bell are hidden until they are (Vacation Trips came back the same night, built),
// and the person button opens the Cloud page, where Google sign-in lives. 11/25 (plan step 4): the bell is back - it opens Notifications
// (#alerts) and shows a dot when there is a new note or today's memory not seen yet.
// 12/06 (0.13.0, Scott: "we need duplication button removal"): a Remove duplicates button under the tiles (phone app) - Duplicate Cleanup.
// 0.17.0 (Scott 12/11 "Yes, build them", from his 11/25 design): two status cards under the search box - On This Phone (photos, videos,
// Offline Ready) and Cloud Sync (the cloud's own count, In Sync / not yet, and a refresh button that checks again). Real numbers only:
// the library summary and the backup engine's own status (lib/sync-state.js). The refresh runs the same check Photo Hub runs by itself
// every few minutes - with Auto Backup off it backs nothing up.

import { icons, logoSvg } from '../icons.js';
import { esc, askForPhotoAccess, openSheet } from '../ui.js';
import { canRead, listMedia, getLibrarySummary, thumbnailUrl, myAlbums } from '../native/media-library.js';
import { HOME_FOLDERS, ensureAlbum } from '../lib/mine.js';
import * as sorting from '../lib/sort.js';
import * as labPhone from '../native/lab.js';   // 0.29.0 Restore Lab
import * as account from '../lib/account.js';
import { formatCount } from '../lib/timeline.js';
import { onThisDay } from './memories.js';
import { hasNew } from './alerts.js';
import * as cleanup from '../native/cleanup.js';   // 12/06 the Remove duplicates button (phone app)
import * as runner from '../backup/runner.js';     // 0.17.0 the Cloud Sync card
import * as marks from '../lib/backup-marks.js';
import { cachedUsage } from './plan.js';
import { cloudSync, phoneLine } from '../lib/sync-state.js';
import { cloudCall } from '../backup/cloud-target.js';
import * as bar from '../lib/bar.js';

// 0.17.0 review 12/11: the Cloud Sync card between screens. settled = the last answer that was not "Checking..." (a pass re-checks every
// 5 minutes - the card keeps saying what it knew instead of flickering). me = the cloud's own count, asked at most every 10 minutes
// when no backup pass has asked (Auto Backup off, paused, waiting for Wi-Fi). lastKick = the refresh button, at most every 20 s.
const ME_MS = 10 * 60 * 1000, KICK_MS = 20 * 1000;
const cloudCard = { settled: null, me: null, asking: false, lastKick: 0, painters: new Set() };   // painters: every open Home's card
const UNAVAILABLE = 'Your photos show up in the Photo Hub app on your Android phone - or pick them on the web version.';

const TILES = [
  { key: 'memories', cls: 't-sunset', icon: 'calHeart', label: 'Memories', go: '#memories' },
  { key: 'family', cls: 't-teal', icon: 'image', label: 'All Albums', go: '#albums' },   // 11/25 was 'Family Albums' - Family is its own folder now (row above)
  { key: 'trips', cls: 't-ocean', icon: 'plane', label: 'Vacation Trips', go: '#trips' },   // 11/24 built (lib/trips.js)
  { key: 'fav', cls: 't-rose', icon: 'heart', label: 'Favorites', go: '#photos?type=all&fav=1&title=Favorites' },
  { key: 'vault', cls: 't-violet', icon: 'lock', label: 'Private Vault', go: '#vault' },
];

export async function render(root, params, ctx) {
  let alive = true;
  const access = ctx.access;
  const readable = canRead(access);

  root.innerHTML = `<div class="screen home2">
    <header class="hero2">
      <div class="hero2-bg" id="heroBg"></div>
      <div class="hero2-top">
        <button class="icon-btn" data-go="#more" aria-label="Menu">${icons.menu}</button>
        <div class="brand2">${logoSvg}<span>Photo Hub</span></div>
        <button class="icon-btn bell" id="bell" data-go="#alerts" aria-label="Notifications">${icons.bell}<i class="dot" hidden></i></button>
        <button class="icon-btn" data-go="#storage" aria-label="Account and Cloud Backup">${icons.user}</button>
      </div>
      <div class="hero2-text"><b>Your Photos, Safe &amp; Organized</b>
        <span class="counts"><span data-count="all">--</span> · <span data-count="video">--</span> · <span data-count="fav">--</span></span></div>
      <div class="collage">${[0, 1, 2].map(() => `<div class="frame"><div class="pic">${icons.image}</div></div>`).join('')}</div>
    </header>

    <div class="search2 askbox"><button id="askGo">${icons.search}<span>What would you like to do?</span></button><button id="askMic" aria-label="Say what you'd like to do">${icons.mic}</button></div>

    <div class="stat2" id="stat2">
      <button class="st-half" id="stPhone"><span class="st-ico">${icons.phone}</span><span class="st-txt"><b>On This Phone</b>
        <span id="stPhoneN">${readable ? '-- photos · -- videos' : access.web ? 'Pick photos to start' : access.state === 'unavailable' ? 'In the Android app' : 'Allow photo access'}</span>
        ${readable ? (access.web ? '<em class="off">In this browser</em>' : '<em class="ok"><i class="tick">&#10003;</i> Offline Ready</em>') : ''}</span></button>
      <i class="st-div"></i>
      <div class="st-cloud"><button class="st-half" id="stCloud" data-go="#storage"><span class="st-ico">${icons.cloud}</span><span class="st-txt"><b>Cloud Sync</b>
        <span id="stCloudN">--</span><em id="stCloudS" class="wait">Checking...</em></span></button>
        <button class="icon-btn st-refresh" id="stRefresh" aria-label="Check the cloud again">${icons.refresh}</button></div>
    </div>

    ${readable ? (access.web ? `<button class="row" id="grant">
        <span class="ico">${icons.image}</span>
        <span class="txt"><b>Pick more photos</b><span>Add more from your phone - they stay on your phone.</span></span>
        ${icons.chevron}</button>` : '') : `<button class="row" id="grant">
        <span class="ico">${icons.image}</span>
        <span class="txt"><b>See your photos here</b><span>${access.web ? 'Pick photos to try it - they stay on your phone.' : access.state === 'unavailable' ? 'Open Photo Hub on your Android phone to see your photos.' : 'Allow photo access to see them here.'}</span></span>
        ${icons.chevron}</button>`}

    <!-- 11/25 (Scott: "at that home page you need to add family, personal info and cool stuff so those have easy access"): the three home
         folders + the Photo Inbox (new photos until you sort them), one tap each -->
    <div class="hfolders">
      ${HOME_FOLDERS.map((f, i) => `<button class="hfolder hf${i}" data-folder="${esc(f.id)}"><span class="hf-ico">${icons[f.icon]}</span>
        <b>${esc(f.name)}</b><span class="hf-n" data-hfn="${esc(f.id)}"></span></button>`).join('')}
      <button class="hfolder hf-sort" data-go="#inbox"><span class="hf-ico">${icons.inbox}</span><b>Photo Inbox</b><span class="hf-n" id="sortN"></span></button>
    </div>
    <div id="inboxWarn"></div>
    ${readable ? `<button class="row org-row" data-go="#organize"><span class="ico">${icons.sparkles}</span>
        <span class="txt"><b>Organizer</b><span id="orgN">Photo Hub suggests a place - you say OK</span></span>${icons.chevron}</button>` : ''}
    ${readable && labPhone.available() ? `<button class="row org-row lab-row" data-go="#lab"><span class="ico">${icons.wand}</span>
        <span class="txt"><b>Restore Lab</b><span id="labN">${esc(labPhone.lab().line())}</span></span>${icons.chevron}</button>` : ''}

    <div id="memStrip"></div>

    <div class="tiles2">
      ${TILES.map((t) => `<button class="tile2 ${t.cls}" data-tile="${t.key}" data-go="${esc(t.go)}">
          <span class="t2-ico">${icons[t.icon]}</span><span class="t2-lbl">${esc(t.label)}</span>
          <span class="t2-pic"></span></button>`).join('')}
      <button class="tile2 wide t-green" data-tile="cloud" data-go="#storage">
        <span class="t2-ico">${icons.cloudUp}</span><span class="t2-lbl">Cloud Backup</span><span class="t2-sub">Back up your photos and albums</span><span class="t2-pics" id="cloudPics"></span></button>
    </div>
    ${readable && cleanup.available() ? `<button class="row dupes-row" data-go="#copies">
        <span class="ico">${icons.copies}</span>
        <span class="txt"><b>Remove duplicates</b><span>Exact copies and look-alike photos - you see them all first, and Android asks before anything moves.</span></span>
        ${icons.chevron}</button>` : ''}
  </div>`;

  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'askGo' || t.id === 'askMic') { bar.open(t.id === 'askMic'); return; }   // 0.28.0 the Marvel Bar
    if (t.id === 'stRefresh') { refreshCloud(); return; }
    if (t.id === 'stPhone') {   // 0.17.0 On This Phone: your photos, or the same ask as "See your photos here"
      if (readable) { ctx.go('#gallery'); return; }
      if (access.state === 'unavailable') { openSheet({ icon: 'image', title: 'On This Phone', body: UNAVAILABLE }); return; }
      const a = await askForPhotoAccess(ctx.access);
      ctx.setAccess(a);
      if (canRead(a)) ctx.rerender();
      return;
    }
    if (t.id === 'grant') {
      if (access.state === 'unavailable') return;
      const a = await askForPhotoAccess(ctx.access);
      ctx.setAccess(a);
      if (canRead(a)) ctx.rerender();
      return;
    }
    if (t.dataset.folder) {   // a home folder: made the first time it is opened, then its photos
      const f = HOME_FOLDERS.find((x) => x.id === t.dataset.folder);
      ensureAlbum(f.id);
      ctx.go(`#photos?type=all&album=${encodeURIComponent(f.id)}&title=${encodeURIComponent(f.name)}`);
      return;
    }
    if (t.dataset.go) ctx.go(t.dataset.go);
  });
  // how many photos are in each home folder (real counts; nothing shown for an empty one)
  for (const a of myAlbums()) { const n = root.querySelector(`[data-hfn="${CSS.escape(a.id)}"]`); if (n && a.total) n.textContent = formatCount(a.total); }

  // ---------- 0.17.0 Cloud Sync card: the backup engine's own status, kept current while Home is open ----------
  const askMe = (u, force = false) => {   // the cloud's own count when no backup pass has asked for it (a read - nothing changes)
    const m = cloudCard.me;
    if (cloudCard.asking || !account.available() || (!force && m && m.uid === u.uid && Date.now() - m.at < ME_MS)) return;
    cloudCard.asking = true;
    cloudCall(account, '/v1/me').then((j) => { cloudCard.me = { uid: u.uid, at: Date.now(), me: j }; })
      .catch(() => { cloudCard.me = { uid: u.uid, at: Date.now(), me: null }; })
      .finally(() => { cloudCard.asking = false; for (const p of [...cloudCard.painters]) p(); });
  };
  const paintCloud = (s = runner.status()) => {
    if (!alive) return;
    const u = account.current ? account.current() : null;
    const full = u ? cachedUsage(u.uid) : null;
    const kept = u && cloudCard.me && cloudCard.me.uid === u.uid ? cloudCard.me.me : null;
    const me = s.me || kept;
    if (u && !s.me && account.available()) askMe(u);
    let c = cloudSync({ user: u, phase: s.phase, reason: s.reason, summary: s.summary, tooBig: s.tooBig, me, full, counting: cloudCard.asking });
    const key = u ? u.uid : '';
    if (c.text === 'Checking...' && cloudCard.settled && cloudCard.settled.key === key) c = { ...c, text: cloudCard.settled.text, state: cloudCard.settled.state };
    else if (c.text !== 'Checking...') cloudCard.settled = { key, text: c.text, state: c.state };
    const n = root.querySelector('#stCloudN'), st = root.querySelector('#stCloudS');
    if (n) n.textContent = c.items;
    if (st) { st.className = c.state; st.innerHTML = c.state === 'ok' ? `<i class="tick">&#10003;</i> ${esc(c.text)}` : esc(c.text); }
  };
  async function refreshCloud() {
    const b = root.querySelector('#stRefresh');
    if (!b || b.classList.contains('spin')) return;
    b.classList.add('spin');
    const stopSpin = () => { b.classList.remove('spin'); paintCloud(); };
    const cap = setTimeout(stopSpin, 6000);   // a long backup keeps going - the card follows it, the spinner stops
    // review 12/11: a pass already running is only shown (a refresh never chains one onto it - "Back up now" stays a one-off), and a
    // tap within 20 s of the last only repaints, so a row of taps can't spend the cloud's free daily allowance of requests
    const quiet = runner.busy() || Date.now() - cloudCard.lastKick < KICK_MS;
    if (!quiet) cloudCard.lastKick = Date.now();
    await Promise.all([
      marks.refresh({ force: true }).catch(() => null),   // the phone's own backed-up list - no cloud call
      quiet ? new Promise((r) => setTimeout(r, 600)) : runner.kick().catch(() => null),
    ]);
    const u = account.current ? account.current() : null;
    if (!quiet && u && !runner.status().me) askMe(u, true);   // Auto Backup off / paused / waiting: still a fresh count
    clearTimeout(cap); stopSpin();
  }
  const paintNow = () => paintCloud();
  cloudCard.painters.add(paintNow);
  paintCloud();
  const offStatus = runner.onStatus(paintCloud);
  const offAcct = account.onChange(paintNow);
  const offLab = readable && labPhone.available() ? labPhone.lab().onChange(() => { const n = root.querySelector('#labN'); if (alive && n) n.textContent = labPhone.lab().line(); }) : () => {};   // 0.29.0
  const stop = () => { alive = false; offLab(); offStatus(); offAcct(); cloudCard.painters.delete(paintNow); };
  if (readable) getLibrarySummary().then((s) => { const n = root.querySelector('#stPhoneN'); if (alive && n) n.textContent = phoneLine(s); }).catch(() => {});

  const bellDot = (memToday) => hasNew(memToday).then((n) => { const d = root.querySelector('#bell .dot'); if (alive && d) d.hidden = !n; }).catch(() => {});
  if (!readable) { bellDot(false); return stop; }
  const setPic = async (sel, item, cls = '') => {
    if (!item) return;
    const url = await thumbnailUrl(item);
    const el = root.querySelector(sel);
    if (alive && url && el) el.innerHTML = `<img alt="" class="${cls}" src="${esc(url)}">`;
  };

  getLibrarySummary().then((s) => {
    if (!alive) return;
    const set = (k, v) => { const n = root.querySelector(`[data-count="${k}"]`); if (n) n.textContent = v; };
    set('all', `${formatCount(s.photos.count + s.videos.count)} items`);
    set('video', `${formatCount(s.videos.count)} videos`);
    set('fav', s.favorites === null || s.favorites === undefined ? 'Favorites: Android 11+' : `${formatCount(s.favorites)} favorite${Number(s.favorites) === 1 ? '' : 's'}`);
  }).catch(() => {});

  // newest photos: the header + the collage + the Cloud tile; an older one for Memories; hearts for Favorites
  const r = await listMedia({ type: 'image', limit: 60, offset: 0 }).catch(() => ({ items: [] }));
  if (!alive) return stop;
  const imgs = r.items || [];
  const frames = [...root.querySelectorAll('.collage .pic')], soon = (p) => Promise.race([p, new Promise((ok) => setTimeout(ok, 1500))]);
  await soon(Promise.all(imgs.slice(0, 3).map(async (it, i) => {   // 0.32.0 the three at once, not one after the other
    const url = await thumbnailUrl(it);
    if (alive && url) frames[i].innerHTML = `<img alt="" src="${esc(url)}">`;
    const bg = root.querySelector('#heroBg'); if (i === 0 && alive && url && bg) bg.style.backgroundImage = `url("${url}")`;
  })));
  if (!alive) return stop;
  // 0.32.0 after the first pictures: these go through the whole library
  // 11/25 Photo Inbox: how many new photos wait, and the warning for the next ones that leave for Unsorted Photos (Scott: "should also have
  // warning if in box is going to empty to cloud on such and such date")
  Promise.all([sorting.inboxCount(), sorting.count()]).then(([a, b]) => { const n = root.querySelector('#orgN'), x = a.n + b.n; if (alive && n) n.textContent = x ? `${formatCount(x)} ${x === 1 ? 'photo' : 'photos'} not organized yet` : 'Everything is organized'; }).catch(() => {});   // 0.20.0
  sorting.inboxCount().then((c) => {
    if (!alive) return;
    const n = root.querySelector('#sortN'); if (n && c.n) n.textContent = `${formatCount(c.n)}${c.more ? '+' : ''}`;
    const w = root.querySelector('#inboxWarn');
    if (w && c.next) w.innerHTML = `<button class="banner inbox-warn" data-go="#inbox">${icons.calHeart}<span style="flex:1">${esc(sorting.leaveText(c.next, !!(account.current && account.current())))} - sort them first?</span>${icons.chevron}</button>`;
  }).catch(() => {});

  setPic('[data-tile="memories"] .t2-pic', imgs[imgs.length - 1]);
  setPic('[data-tile="family"] .t2-pic', imgs[1] || imgs[0]);
  import('../lib/trips.js').then((m) => m.list()).then((ts) => { if (ts[0]) setPic('[data-tile="trips"] .t2-pic', ts[0].cover); }).catch(() => {});
  listMedia({ type: 'all', favoritesOnly: true, limit: 1, offset: 0 }).then((f) => setPic('[data-tile="fav"] .t2-pic', f.items[0])).catch(() => {});
  const cp = root.querySelector('#cloudPics');
  for (const it of imgs.slice(0, 3)) {
    const url = await thumbnailUrl(it);
    if (alive && url && cp) cp.insertAdjacentHTML('beforeend', `<img alt="" src="${esc(url)}">`);
  }

  // On this day (Scott 11/22: "one drive brings up memories on certain dates each day like 1 year 5 years")
  const mem = await onThisDay().catch(() => []);
  bellDot(mem.some((g) => g.exact));
  if (alive && mem.length) {
    const g = mem[0];
    const strip = root.querySelector('#memStrip');
    strip.innerHTML = `<button class="mem-strip" data-go="#memories"><span class="mem-k">${icons.calHeart} On this day</span>
      <b>${esc(g.label)}</b><span class="mem-pics"></span>${icons.chevron}</button>`;
    const pics = strip.querySelector('.mem-pics');
    for (const it of g.items.slice(0, 4)) {
      const url = await thumbnailUrl(it);
      if (alive && url) pics.insertAdjacentHTML('beforeend', `<img alt="" src="${esc(url)}">`);
    }
  }

  return stop;
}
