// sort.js - C:\MarvelApps\photohub\www\js\screens\sort.js
// PHOTO INBOX (#inbox) + UNSORTED PHOTOS (#sort) - 11/25, Scott: "if a pic is left untouched it sould got to sorting folder", "maybe grouped
// by date and locations", "all photos when taken or arrive through texts should go to are called photo inbox ... unless assigned", "should
// also have warning if in box is going to empty to cloud on such and such date", "the folder on cloud everything non sorted goes to should
// be unsorted photos label". lib/sort.js decides which photo is where:
//   Photo Inbox     - photos that came to the phone in the last week (camera, texts, downloads) and are not in any folder or album yet.
//                     A warning says when the next ones leave for Unsorted Photos; each group says the day it leaves.
//   Unsorted Photos - the ones left unsorted after a week (kept in the cloud when Cloud Backup is on).
// Both are grouped by day and town. Hold a photo for the Send to menu, or tap "Send all" for a group; a sent photo leaves the list at once.
// Tap a photo to see it full size (swipe works). Nothing is moved or deleted on the phone.
// 12/06 FOLDER SUGGESTIONS (Scott: "we need a semi inteligent file folders"): a group may show "Suggested: Family - There are people in
// them" with OK (puts the whole group there) and x (not now). Nothing moves until OK is tapped. The rules are in lib/suggest.js.
// 0.34.0 (Scott 12/16: "one more box where you can choose new or different album"): Different album = the Send to list for that group.

import { icons } from '../icons.js';
import { esc, askForPhotoAccess } from '../ui.js';
import { canRead, thumbnailUrl } from '../native/media-library.js';
import { formatCount } from '../lib/timeline.js';
import * as sorting from '../lib/sort.js';
import * as account from '../lib/account.js';
import { openViewer, note } from './photos.js';
import { sendMenu, holdToSend } from './sendto.js';
import { suggestAll } from '../lib/suggest.js';
import { ensureAlbum, addManyToAlbum, isHomeFolder, albumName, lastAddFull, NO_ROOM } from '../lib/mine.js';
import { noteSend } from '../lib/send-use.js';
import { lazyThumbs } from '../lib/lazy-thumbs.js';   // 0.19.0 only the pictures near the screen are asked for
import * as library from '../lib/library.js';

const MODES = {
  inbox: {
    title: 'Photo Inbox', icon: 'inbox', load: () => sorting.inboxItems(), keep: (it) => sorting.inInbox(it),
    note: 'New photos land here - from your camera, texts and downloads - until you put them in a folder or album. Hold a photo, or tap <b>Send all</b>, to send it. After a week, unsorted ones move to <b>Unsorted Photos</b>.',
    empty: '<b>Your Inbox is empty</b>New photos from your camera, texts and downloads show up here until you sort them.',
  },
  sort: {
    title: 'Unsorted Photos', icon: 'inbox', load: () => sorting.untouchedItems(), keep: (it) => sorting.untouched(it),
    note: 'Photos left in the Inbox for more than a week, by day and place. Hold a photo - or tap <b>Send all</b> - to put it in Family, Personal Info, Cool Stuff or any album. Photos that are only in your cloud backup are here too (&#9729;). Nothing is moved or deleted on your phone.',
    empty: `<b>All sorted</b>Every photo older than a week is in an album or folder, hearted or tagged.`,
  },
};

export function screen(mode) {
  const M = MODES[mode];
  return async function render(root, params, ctx) {
    let alive = true;
    root.innerHTML = `<div class="screen sort ${mode}">
      <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>${M.title}</h1><span class="count" id="scount"></span></div>
      <p class="note" style="margin-top:0">${M.note}</p>
      <div id="sortWarn"></div>
      <div id="sortList"><div class="loading">Looking...</div></div>
      ${mode === 'inbox' ? `<button class="row" id="toUnsorted"><span class="ico">${icons.inbox}</span><span class="txt"><b>Unsorted Photos</b><span id="unsortedN">Photos left unsorted after a week</span></span>${icons.chevron}</button>` : ''}
    </div>`;
    root.querySelector('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#home')));
    const tu = root.querySelector('#toUnsorted');
    if (tu) tu.addEventListener('click', () => ctx.go('#sort'));
    const box = root.querySelector('#sortList');
    // 0.19.0 the cloud's photos can be sorted without photo access too
    const cloudToo = mode === 'sort' && !canRead(ctx.access) && (await library.load().catch(() => ({ list: [] }))).list.length > 0;
    if (!alive) return null;
    if (!canRead(ctx.access) && !cloudToo) {
      box.innerHTML = `<div class="empty"><div class="ico">${icons.inbox}</div><b>Your photos show up here</b>${ctx.access.web ? 'Pick photos from your phone to try it.' : 'Allow photo access to see them.'}
        ${ctx.access.state === 'unavailable' ? '' : `<button class="primary-btn" id="ask">${ctx.access.web ? 'Pick photos' : 'Allow photo access'}</button>`}</div>`;
      const ask = root.querySelector('#ask');
      if (ask) ask.addEventListener('click', async () => { const a = await askForPhotoAccess(ctx.access); ctx.setAccess(a); if (canRead(a)) ctx.rerender(); });
      return () => { alive = false; };
    }
    if (mode === 'inbox') sorting.count().then((c) => { const n = root.querySelector('#unsortedN'); if (alive && n) n.textContent = c.n ? `${formatCount(c.n)}${c.more ? '+' : ''} photos left unsorted after a week` : 'Nothing left unsorted'; }).catch(() => {});

    const { items, more, total } = await M.load();
    if (!alive) return null;
    let gs = await sorting.groups(items);
    if (!alive) return null;
    const toCloud = !!(account.current && account.current());
    const keyOf = (g) => g.key;   // day + town (lib/sort.js groups)
    let sugg = new Map();          // group key -> { id, name, why } (lib/suggest.js)
    const notNow = new Set();      // groups whose suggestion was waved off this visit

    const thumbs = lazyThumbs({ ask: thumbnailUrl, paint: (c, url) => { const img = c.querySelector('img'); if (img) { img.src = url; img.classList.add('ready'); } } });

    /** "Suggested: Family" over a group, or nothing. */
    const suggHtml = (g, gi) => { const s = notNow.has(keyOf(g)) ? null : sugg.get(keyOf(g)); return s ? `<div class="sugg" data-sg="${gi}">${icons.sparkles}<span class="sugg-t">Suggested: <b>${esc(s.name)}</b><small>${esc(s.why)}</small></span>
          <button class="icon-btn sugg-no" data-no="${gi}" aria-label="Not now">${icons.close}</button>
          <span class="sugg-b"><button class="pill-btn sugg-ok" data-ok="${gi}">OK</button><button class="pill-btn" data-other="${gi}">Different album</button></span></div>` : ''; };
    let drawn = 0;   // which drawing this is: an older one that is still adding groups stops
    function draw() {
      gs = gs.map((g) => ({ ...g, items: g.items.filter((it) => M.keep(it)) })).filter((g) => g.items.length);
      const all = gs.flatMap((g) => g.items);
      const left = total - items.length + all.length;   // the ones past the newest 3,000 count too; they come up as these get sorted
      root.querySelector('#scount').textContent = all.length ? `${formatCount(left)}${more ? ` - newest ${formatCount(all.length)} shown` : ''}` : '';
      const warn = root.querySelector('#sortWarn');
      const next = mode === 'inbox' ? sorting.nextLeave(all) : null;
      warn.innerHTML = next ? `<div class="banner inbox-warn">${icons.calHeart}<span style="flex:1">${esc(sorting.leaveText(next, toCloud))}.</span></div>` : '';
      if (!gs.length) { box.innerHTML = `<div class="empty"><div class="ico">${icons.check}</div>${M.empty}</div>`; return; }
      const turn = ++drawn, html = (g, gi) => `<section class="mem-group sort-g"><div class="day sort-h"><span class="sort-t"><b>${esc(g.day)}</b>${g.place ? `<i>${icons.pin} ${esc(g.place)}</i>` : ''}
          ${mode === 'inbox' ? `<em class="sort-leave">Leaves ${esc(sorting.shortDay(g.items.reduce((a, i) => Math.min(a, sorting.leavesOn(i)), Infinity)))}</em>` : ''}</span>
          <span class="sort-n">${g.items.length} ${g.items.length === 1 ? 'photo' : 'photos'}</span><button class="pill-btn" data-all="${gi}">Send all</button></div>
        ${suggHtml(g, gi)}
        <div class="grid">${g.items.map((it, i) => `<button class="cell" data-g="${gi}" data-i="${i}"><img alt="">${it.type === 'video' ? `<span class="dur">${icons.play}</span>` : ''}${it.cloud ? '<span class="incloud" title="In the cloud">&#9729;</span>' : ''}</button>`).join('')}</div></section>`;
      thumbs.reset(); box.innerHTML = '';
      // 0.32.0 the first time: the groups on the screen at once, the rest a few hundred photos at a time while you look. Drawn again (something was
      // sent away) = all at once, so the page stays where you are.
      const some = turn === 1 ? 240 : Infinity;
      const part = (from) => {
        if (!alive || turn !== drawn) return;
        let to = from; for (let n = 0; to < gs.length && n < some; to++) n += gs[to].items.length;
        box.insertAdjacentHTML('beforeend', gs.slice(from, to).map((g, k) => html(g, from + k)).join(''));
        for (let sec = box.children[from]; sec; sec = sec.nextElementSibling) sec.querySelectorAll('.cell').forEach((c) => thumbs.watch(c, gs[+c.dataset.g].items[+c.dataset.i]));
        if (to < gs.length) setTimeout(() => part(to), 0);
      };
      part(0);
    }
    const after = () => { sorting.forgetCount(); draw(); };
    box.addEventListener('click', (e) => {
      const ok = e.target.closest('[data-ok]'), no = e.target.closest('[data-no]');
      if (ok || no) {   // 12/06 a folder suggestion: OK puts the group there; x = not now
        const g = gs[+(ok || no).dataset[ok ? 'ok' : 'no']]; if (!g) return;
        const s = sugg.get(keyOf(g));
        if (no || !s) { notNow.add(keyOf(g)); draw(); return; }
        if (isHomeFolder(s.id)) ensureAlbum(s.id);
        const n = addManyToAlbum(s.id, g.items);
        if (n) noteSend(s.id);
        if (lastAddFull()) { note(NO_ROOM); return; }
        note(n ? `${n} sent to ${albumName(s.id) || s.name}` : `Already in ${albumName(s.id) || s.name}`);
        after();
        return;
      }
      const other = e.target.closest('[data-other]');
      if (other) {   // 0.34.0 the guess is wrong: another album, a new one, or the vault
        const g = gs[+other.dataset.other], r = other.getBoundingClientRect(), s = g && sugg.get(keyOf(g));
        if (g) sendMenu(g.items, { x: r.left + r.width / 2, y: r.bottom }, { title: `Send ${g.items.length} to`, placesOnly: true, notAlbum: s && s.id, done: after });
        return;
      }
      const btn = e.target.closest('[data-all]');
      if (btn) {
        const g = gs[+btn.dataset.all], r = btn.getBoundingClientRect();
        if (g) sendMenu(g.items, { x: r.left + r.width / 2, y: r.bottom }, { title: `Send ${g.items.length} to`, done: after });
        return;
      }
      const c = e.target.closest('.cell'); if (!c) return;
      const flat = gs.flatMap((g) => g.items);
      openViewer(gs[+c.dataset.g].items[+c.dataset.i], { items: () => flat });
    });
    holdToSend(box, '.cell', (c) => gs[+c.dataset.g].items[+c.dataset.i], { done: after });
    draw();
    // 0.32.0 the suggestions are put over their groups: before, all 3,000 photos were drawn a second time for them
    suggestAll(gs.map((g) => ({ key: keyOf(g), items: g.items }))).then((m) => {
      sugg = m; if (!alive || !m.size) return;
      box.querySelectorAll('.sort-g').forEach((sec, gi) => { const h = gs[gi] && !sec.querySelector('.sugg') && suggHtml(gs[gi], gi); if (h) sec.querySelector('.sort-h').insertAdjacentHTML('afterend', h); });
    }).catch(() => {});
    return () => { alive = false; thumbs.stop(); document.querySelectorAll('.viewer, .send-back').forEach((x) => x.remove()); };
  };
}

export const render = screen('sort');
