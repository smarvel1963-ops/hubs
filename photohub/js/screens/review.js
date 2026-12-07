// review.js - C:\MarvelApps\photohub\www\js\screens\review.js
// 12/06 0.15.0 CLEAN UP LISTS (#review?kind=screens|downloads|bigvideos|blurry) - Scott: "Clean Up lists". Phone app only.
// Four lists of things people usually clear off a phone, each with how much space it holds:
//   screens    screenshots and screen recordings (CleanupCore.reviewKinds)
//   downloads  saved from the web or a chat app (a Download folder, WhatsApp / Telegram / Messenger ... folders)
//   bigvideos  videos of 50 MB or more, biggest first
//   blurry     photos that look clearly blurry, too dark or blank (SearchCore.look - measured on the phone by the photo reader)
// NOTHING starts ticked: the person taps what goes (or "Tick all shown"). Favorites and photos kept in Photo Hub (hearts, albums, tags) are
// never listed. A photo not backed up yet is marked, and the question before moving says how many are not in the cloud. The plugin takes
// only photos from the list it just made, unchanged and still not a favorite; Android asks before anything moves, and its trash keeps them
// about 30 days (Free Up Phone Space - Recently cleaned puts them back).

import { icons } from '../icons.js';
import { esc, openSheet } from '../ui.js';
import { thumbnailUrl } from '../native/media-library.js';
import * as cleanup from '../native/cleanup.js';
import * as search from '../native/search.js';
import { formatBytes, formatCount, formatDuration } from '../lib/timeline.js';

const MAX_ROUND = 500;   // Android's trash question takes at most 500 at a time (CleanupPlugin.MAX_TRASH)
const PAGE = 240;

export const KINDS = {
  screens: { title: 'Screenshots', icon: 'phone', one: 'screenshot', many: 'screenshots',
    note: 'Screenshots and screen recordings, newest first.', none: 'No screenshots or screen recordings' },
  downloads: { title: 'Downloaded & received', icon: 'inbox', one: 'picture', many: 'pictures',
    note: 'Pictures and videos saved from the web or from chat apps like WhatsApp, Telegram and Messenger, newest first.', none: 'Nothing downloaded or saved from chat apps' },
  bigvideos: { title: 'Big videos', icon: 'video', one: 'video', many: 'videos',
    note: 'Videos of 50 MB or more, biggest first.', none: 'No videos of 50 MB or more' },
  blurry: { title: 'Blurry & dark shots', icon: 'image', one: 'photo', many: 'photos',
    note: 'Photos that look clearly blurry, too dark or blank - often taken by accident. Photo Hub checks each photo on your phone; nothing is sent anywhere.', none: 'No blurry or dark photos found' },
};
const LOOK = { blurry: 'Blurry', dark: 'Too dark', blank: 'Blank' };

export async function render(root, params, ctx) {
  let alive = true;
  const kind = KINDS[params.kind] ? params.kind : 'screens';
  const K = KINDS[kind];
  root.innerHTML = `<div class="screen review">
    <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>${esc(K.title)}</h1></div>
    <div id="rbody"></div>
    <p class="note" style="margin-top:18px">Nothing is ticked until you tick it. Favorites and photos you hearted, put in an album or tagged
      are never listed. Android asks before anything moves, and its trash keeps them about 30 days (Free Up Phone Space - Recently cleaned puts them back).</p>
  </div>`;
  root.querySelector('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#storage')));
  const body = root.querySelector('#rbody');

  if (!cleanup.available()) {
    body.innerHTML = `<div class="empty"><div class="ico">${icons.broom}</div><b>Clean Up lists are in the Photo Hub phone app</b>
      On your Android phone, open Photo Hub and go to Cloud.</div>`;
    return () => { alive = false; };
  }

  let run = 0;   // a reload makes the older draw's late thumbnails and answers stale
  async function load() {
    const my = ++run;
    body.innerHTML = `<section class="card"><div class="card-head">${icons[K.icon]}<h2>Looking...</h2></div></section>`;
    let r;
    try { r = await cleanup.review(kind); } catch (e) { if (alive && my === run) body.innerHTML = `<div class="empty"><b>Could not look right now</b>${esc((e && e.message) || '')}</div>`; return; }
    if (!alive || my !== run) return;
    const items = r.items || [];
    const count = Number(r.count) || 0, total = Number(r.bytes) || 0, left = Number(r.leftOut) || 0;
    const leftNote = left ? `<p class="note">${formatCount(left)} ${left === 1 ? 'favorite or photo you keep is' : 'favorites and photos you keep are'} left out.</p>` : '';
    let sofar = '';
    if (kind === 'blurry') {
      const images = Number(r.images) || 0, checked = Number(r.checked) || 0;
      if (images && checked < images) sofar = `<p class="note">Photo Hub has checked ${formatCount(checked)} of ${formatCount(images)} photos so far - more show up here as it checks the rest, mostly while your phone charges.</p>`;
      if (checked < images) search.start();   // the photo reader measures each photo (once a session; it goes on while charging)
    }
    if (!count) {
      body.innerHTML = `<section class="card"><div class="card-head">${icons.check}<h2>${esc(K.none)}</h2></div>${leftNote}${sofar}</section>`;
      return;
    }
    if (!r.trashSupported) {
      body.innerHTML = `<div class="empty"><div class="ico">${icons[K.icon]}</div><b>${formatCount(count)} ${count === 1 ? K.one : K.many} · ${esc(formatBytes(total))}</b>
        Removing them from here needs Android 11 or newer (a trash Photo Hub can use safely). Your photos are untouched.</div>`;
      return;
    }
    const sel = new Set();
    const byId = new Map(items.map((it) => [String(it.id), it]));
    let shown = 0;
    body.innerHTML = `<section class="card">
      <div class="card-head">${icons[K.icon]}<h2>${formatCount(count)} ${count === 1 ? K.one : K.many} · ${esc(formatBytes(total))}</h2></div>
      <p class="note">${esc(K.note)}</p>${leftNote}${sofar}
      ${count > items.length ? `<p class="note">Showing the first ${formatCount(items.length)}. Move some, and the rest show up.</p>` : ''}
      <button class="primary-btn" id="go"></button><button class="ghost-btn" id="all"></button></section>
      <div class="grid" id="rlist"></div>
      <button class="ghost-btn" id="more" hidden>Show more</button>`;
    const go = body.querySelector('#go'), all = body.querySelector('#all'), list = body.querySelector('#rlist'), more = body.querySelector('#more');
    const sizeOf = (id) => Number((byId.get(id) || {}).size) || 0;
    const label = (it) => {
      const size = esc(formatBytes(Number(it.size) || 0));
      if (kind === 'blurry') return `${esc(LOOK[it.look] || 'Blurry')} · ${size}`;
      if (it.type === 'video' && Number(it.durationMs) > 0) return `${esc(formatDuration(Number(it.durationMs)))} · ${size}`;
      return size;
    };
    const cell = (it, i) => `<button class="cell" data-i="${i}" data-id="${esc(it.id)}" aria-label="${esc(it.name || '')}"><img alt="">
      ${it.backedUp ? '' : '<span class="nbk">Not backed up</span>'}<span class="where">${label(it)}</span></button>`;
    const allOn = () => sel.size > 0 && (sel.size >= MAX_ROUND || items.slice(0, shown).every((it) => sel.has(String(it.id))));
    const paint = () => {
      const bytes = [...sel].reduce((n, id) => n + sizeOf(id), 0);
      go.disabled = !sel.size;
      go.innerHTML = sel.size ? `${icons.broom} Move ${formatCount(sel.size)} to the phone's trash (${esc(formatBytes(bytes))})` : 'Tap the ones you want to move';
      all.textContent = allOn() ? 'Untick all' : 'Tick all shown';
    };
    function draw(to) {
      const from = shown;
      list.insertAdjacentHTML('beforeend', items.slice(from, to).map((it, k) => cell(it, from + k)).join(''));
      items.slice(from, to).forEach((it, k) => thumbnailUrl(it).then((url) => {
        const img = list.querySelector(`[data-i="${from + k}"] img`);
        if (alive && my === run && url && img) { img.src = url; img.classList.add('ready'); }   // never a picture from an older draw
      }).catch(() => {}));
      shown = to;
      more.hidden = shown >= items.length;
    }
    draw(Math.min(PAGE, items.length));
    paint();
    more.addEventListener('click', () => { draw(Math.min(items.length, shown + PAGE)); paint(); });
    list.addEventListener('click', (e) => {
      const c = e.target.closest('.cell'); if (!c) return;
      const id = String(items[+c.dataset.i].id);
      if (sel.has(id)) { sel.delete(id); c.classList.remove('sel'); }
      else {
        if (sel.size >= MAX_ROUND) { toast(`At most ${MAX_ROUND} at a time.`); return; }
        sel.add(id); c.classList.add('sel');
      }
      paint();
    });
    all.addEventListener('click', () => {
      if (allOn()) sel.clear();
      else {
        for (const it of items.slice(0, shown)) {
          if (sel.has(String(it.id))) continue;
          if (sel.size >= MAX_ROUND) { toast(`At most ${MAX_ROUND} at a time - the first ${MAX_ROUND} are ticked.`); break; }
          sel.add(String(it.id));
        }
      }
      list.querySelectorAll('.cell').forEach((c) => c.classList.toggle('sel', sel.has(String(items[+c.dataset.i].id))));
      paint();
    });
    go.addEventListener('click', () => {
      if (!sel.size) return;
      const ids = [...sel];
      const bytes = ids.reduce((n, id) => n + sizeOf(id), 0);
      const nb = ids.filter((id) => !(byId.get(id) || {}).backedUp).length;
      const warn = nb ? ` ${formatCount(nb)} of them ${nb === 1 ? 'is' : 'are'} not backed up to your cloud - once the phone's trash empties, ${nb === 1 ? 'it is' : 'they are'} gone for good.` : '';
      openSheet({
        icon: 'trash',
        title: `Move ${formatCount(ids.length)} to the phone's trash?`,
        body: `This frees about ${formatBytes(bytes)}. Android asks you next; its trash keeps them about 30 days.${warn}`,
        actions: [
          { label: 'Move to trash', primary: true, onClick: async () => {
            try {
              const r2 = await cleanup.trashReviewed(ids);
              if (r2.moved) { toast(`Done - ${formatCount(r2.count)} moved to the phone's trash.`); load(); }
            } catch (e2) {
              toast(e2 && e2.message ? `${e2.message}. Nothing was moved.` : 'Nothing was moved.');
              if (e2 && (e2.code === 'CHANGED' || e2.code === 'NOT_CHECKED')) load();
            }
          } },
          { label: 'Cancel' },
        ],
      });
    });
  }

  function toast(text) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 4200);
  }

  load();
  return () => { alive = false; };
}
