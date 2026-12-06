// gallery.js - C:\MarvelApps\photohub\www\js\screens\gallery.js
// GALLERY & SEARCH, new look 11/22 (Scott's design "Gallery & Search"): a search box, filter chips (All, Photos, Videos, Favorites, Dates,
// Places), picture cards (Places, Calendar, Recently Added) and a timeline - This Week, Last Week, This Month, Earlier. Search looks at
// names, months, years, "video" and "favorite". 11/24 (Scott: "Start with steps 1 + 2"): People and Pets are hidden until they are
// built - no "coming" cards for reviewers to tap (Trips came back the same night, built - lib/trips.js). 11/24 TAGS (plan step 3): the Tags chip is back and real - your tags, each
// opening its photos - and search finds tags too (lib/tags.js).
// 12/06 PHOTO SEARCH (Scott: "Photo search first"): in the phone app the box also finds the things IN a photo ("dog", "beach", "car") and
// the words written in it (signs, receipts, papers) - read on the phone while it charges (native/search.js, lib/find.js). A line under the
// box says how far the reading has got; "Try" chips show things it found most; "See all" opens every result.

import { icons } from '../icons.js';
import * as search from '../native/search.js';
import { findItems } from '../lib/find.js';
import { esc, askForPhotoAccess } from '../ui.js';
import { allTags, tagMany, parseTags } from '../lib/tags.js';
import { canRead, listMedia, listAlbums, thumbnailUrl, shareItems } from '../native/media-library.js';
import { formatCount } from '../lib/timeline.js';
import { openViewer, note, shareNote } from './photos.js';
import { holdToSend, sendMenu } from './sendto.js';
import { askText } from '../ui.js';
import { paintStrip } from '../lib/select-strip.js';
import { askDelete } from '../lib/delete.js';   // 11/29 Delete
import * as pets from '../native/pets.js';
import * as faces from '../native/faces.js';   // 0.14.0 People (phone app)
import * as marks from '../lib/backup-marks.js';   // 12/05 Backup Center: the backed-up mark on each photo

const CARDS = [
  { key: 'places', label: 'Places', icon: 'pin', go: '#places', cls: 'g-ocean' },   // 0.7.0
  { key: 'trips', label: 'Trips', icon: 'plane', go: '#trips', cls: 'g-blue' },      // 11/24 (lib/trips.js)
  { key: 'people', label: 'People', icon: 'people', go: '#people', cls: 'g-teal', phone: 'faces' },   // 0.14.0 (native/faces.js - phone app only)
  { key: 'pets', label: 'Pets', icon: 'paw', go: '#pets', cls: 'g-gold', phone: true },   // 11/25 (native/pets.js - phone app only)
  { key: 'calendar', label: 'Calendar', icon: 'calendar', go: 'dates', cls: 'g-orange' },
  { key: 'recent', label: 'Recently Added', icon: 'image', go: '#photos?type=all&title=Recently%20Added', cls: 'g-violet' },
];

export async function render(root, params, ctx) {
  marks.refresh();   // 12/05 the backed-up mark (painted on every grid once known - lib/backup-marks.js)
  let alive = true;
  const readable = canRead(ctx.access);
  let mode = params.f || 'all';   // all | image | video | fav | dates
  let all = [];
  let shown = [];   // the timeline rows on screen, for tapping a picture

  root.innerHTML = `<div class="screen">
    <div class="subbar"><h1>Gallery</h1><span class="count" id="gcount"></span>${readable ? '<button class="pill-btn" id="selBtn">Select</button>' : ''}</div>
    <label class="search2 field">${icons.search}<input id="q" type="search" placeholder="Search your photos..." aria-label="Search your photos" value="${esc(params.q || '')}"></label>
    <div class="find-note" id="findNote" hidden></div>
    <div class="chips trychips" id="tryChips" hidden></div>
    <div class="chips" id="chips">
      ${[['all', 'All', 'grid'], ['image', 'Photos', 'image'], ['video', 'Videos', 'play'], ['fav', 'Favorites', 'heart'], ['dates', 'Dates', 'calendar'], ['places', 'Places', 'pin'], ['tags', 'Tags', 'tag']]
        .map(([k, l, ic]) => `<button class="chip ichip ${mode === k ? 'on' : ''}" data-f="${k}">${icons[ic]}${l}</button>`).join('')}
    </div>
    <div class="gcards">${CARDS.filter((c) => !c.phone || (c.phone === 'faces' ? faces.available() : pets.available())).map((c) => `<button class="gcard ${c.cls}" data-card="${c.key}" data-cgo="${esc(c.go)}">
        <span class="gpic"></span><span class="glbl">${icons[c.icon]}${esc(c.label)}</span>${icons.chevron}</button>`).join('')}</div>
    <div class="tl-head">${icons.clock}<h2 id="tlTitle">Timeline</h2></div>
    <div id="tl">${readable ? '<div class="loading">Loading photos...</div>' : `<div class="empty"><div class="ico">${icons.image}</div><b>Your photos show up here</b>
      ${ctx.access.web ? 'Pick photos and videos from your phone. They stay on your phone - nothing is uploaded.' : 'Allow photo access to see them.'}
      ${ctx.access.state === 'unavailable' ? '' : `<button class="primary-btn" id="ask">${ctx.access.web ? 'Pick photos' : 'Allow photo access'}</button>`}</div>`}</div>
    <div class="selbar" id="selbar" hidden><div class="selstrip" id="selStrip" hidden></div><button class="icon-btn" id="selX" aria-label="Stop selecting">${icons.close}</button>
      <b id="selN">Tap photos to pick them</b><span style="flex:1"></span><button class="pill-btn" id="selAll">All</button>
      <button class="pill-btn" id="selShare">Share</button><button class="pill-btn" id="selTag">Tag</button><button class="pill-btn" id="selDel">${icons.trash} Delete</button><button class="primary-btn" id="selSend">Send to</button></div>
  </div>`;

  const tl = root.querySelector('#tl');
  const itemOf = (c) => (shown[+c.dataset.b] || [])[+c.dataset.i];
  // ---------- 0.9.0 SELECT MANY IN THE GALLERY (Scott 11/28: "you need to be able to see what pics you have highlighted and be able to
  // transfer more than 1 at a time"). Tap Select (or hold a photo -> Select more), tap photos: each picked one gets a blue frame + check,
  // and the strip above the bar shows every picked photo (tap one there to take it out). Send to / Share / Tag act on all of them.
  let selecting = false;
  const picked = new Map();   // id -> item, in picking order
  const selbar = root.querySelector('#selbar');
  function paintSel() {
    root.querySelector('#selN').textContent = picked.size ? `${formatCount(picked.size)} selected` : 'Tap photos to pick them';
    for (const id of ['#selSend', '#selShare', '#selTag', '#selDel']) root.querySelector(id).disabled = !picked.size;
    paintStrip(root.querySelector('#selStrip'), selecting ? [...picked.values()] : [], (id) => { picked.delete(id); markPicked(); paintSel(); });
  }
  function markPicked() { tl.querySelectorAll('.tl-cell').forEach((c) => { const it = itemOf(c); c.classList.toggle('sel', !!it && picked.has(String(it.id))); }); }
  function setSelecting(on) {
    selecting = on;
    if (selbar) selbar.hidden = !on;
    root.classList.toggle('selecting', on);
    const sb = root.querySelector('#selBtn'); if (sb) sb.textContent = on ? 'Done' : 'Select';
    if (!on) picked.clear();
    markPicked(); paintSel();
  }
  function toggleCell(cell) {
    const it = itemOf(cell); if (!it) return;
    const id = String(it.id);
    if (picked.has(id)) picked.delete(id); else picked.set(id, it);
    cell.classList.toggle('sel', picked.has(id));
    paintSel();
  }
  // 11/25 hold a photo -> Send to (before the click below); 0.9.0 its "Select more" starts picking with that photo, and while picking a hold picks
  holdToSend(root, '.tl-cell', itemOf, {
    onHold: (cell) => { if (!selecting) return false; const it = itemOf(cell); if (it && !picked.has(String(it.id))) toggleCell(cell); return true; },
    onSelectMore: (cell) => { setSelecting(true); const it = itemOf(cell); if (it && !picked.has(String(it.id))) toggleCell(cell); },
  });
  if (selbar) {
    root.querySelector('#selBtn')?.addEventListener('click', (e) => { e.stopPropagation(); setSelecting(!selecting); });
    root.querySelector('#selX').addEventListener('click', (e) => { e.stopPropagation(); setSelecting(false); });
    root.querySelector('#selAll').addEventListener('click', (e) => {
      e.stopPropagation();
      tl.querySelectorAll('.tl-cell').forEach((c) => { const it = itemOf(c); if (it) picked.set(String(it.id), it); });
      markPicked(); paintSel();
    });
    root.querySelector('#selSend').addEventListener('click', (e) => {
      e.stopPropagation();
      const r = e.currentTarget.getBoundingClientRect();
      sendMenu([...picked.values()], { x: r.left + r.width / 2, y: r.top - 6 }, { done: () => setSelecting(false), onVault: () => setSelecting(false) });
    });
    root.querySelector('#selShare').addEventListener('click', async (e) => { e.stopPropagation(); const r = await shareItems([...picked.values()]); if (r === 'shared') setSelecting(false); shareNote(r); });
    root.querySelector('#selTag').addEventListener('click', async (e) => {
      e.stopPropagation();
      const items = [...picked.values()];
      const text = await askText({ title: `Tag ${formatCount(items.length)} ${items.length === 1 ? 'photo' : 'photos'}`, label: 'A word or a few - like "beach" or "grandkids". Commas make more than one tag.', ok: 'Tag' });
      const list = parseTags(text); if (!list.length) return;
      for (const tg of list) tagMany(items, tg);
      setSelecting(false);
      note(`Tagged ${list.map((x) => '#' + x).join(' ')}`);
    });
    root.querySelector('#selDel').addEventListener('click', async (e) => {   // 11/29 Delete every picked photo (Scott: "not easy to delete one")
      e.stopPropagation();
      const r = await askDelete([...picked.values()]);
      if (r) { setSelecting(false); ctx.rerender(); }
    });
  }
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (selecting && b.closest('.tl-cell')) { toggleCell(b.closest('.tl-cell')); return; }   // 0.9.0 picking: a tap picks / unpicks
    if (b.id === 'ask') { const a = await askForPhotoAccess(ctx.access); ctx.setAccess(a); if (canRead(a)) ctx.rerender(); return; }
    if (b.dataset.try) { q.value = b.dataset.try; paintTry(); draw(); return; }   // 12/06 a "Try" chip
    if (b.dataset.f) {
      if (b.dataset.f === 'places') { ctx.go('#places'); return; }
      mode = b.dataset.f;
      root.querySelectorAll('#chips .chip').forEach((c) => c.classList.toggle('on', c.dataset.f === mode));
      draw();
      return;
    }
    if (b.dataset.cgo === 'dates') { mode = 'dates'; root.querySelectorAll('#chips .chip').forEach((c) => c.classList.toggle('on', c.dataset.f === 'dates')); draw(); return; }
    if (b.dataset.cgo) { ctx.go(b.dataset.cgo); return; }
    if (b.dataset.seeall) { ctx.go(b.dataset.seeall); return; }
    if (b.dataset.tag) { ctx.go(`#photos?tag=${encodeURIComponent(b.dataset.tag)}&title=${encodeURIComponent('#' + b.dataset.tag)}`); return; }
    if (b.dataset.month) { ctx.go(`#photos?type=all&bucket=${encodeURIComponent(b.dataset.month)}&title=${encodeURIComponent(b.dataset.mname)}`); return; }
    const cell = b.closest('.tl-cell');
    if (cell) { const it = (shown[+cell.dataset.b] || [])[+cell.dataset.i]; if (it) openViewer(it, { items: () => shown.flat(), drop: (x) => { tl.querySelectorAll('.tl-cell').forEach((c) => { if (itemOf(c) === x) c.style.display = 'none'; }); } }); }   // 11/25 swipe through what is on screen
  });
  const q = root.querySelector('#q');
  // 12/06 the phone app's reader: a short wait after each key (it asks the phone), the reading line + "Try" chips while the box is in use
  let typeT = null;
  q.addEventListener('input', () => { clearTimeout(typeT); paintTry(); typeT = setTimeout(() => draw(), search.available() ? 250 : 0); });
  const findNote = root.querySelector('#findNote'), tryChips = root.querySelector('#tryChips');
  let tryList = [];
  function paintTry() {
    const show = readable && search.available() && !q.value.trim() && tryList.length > 0;
    tryChips.hidden = !show;
    if (show) tryChips.innerHTML = `<span class="try-lbl">Try</span>${tryList.map((t) => `<button class="chip" data-try="${esc(t.label)}">${esc(t.label)}</button>`).join('')}`;
  }
  async function showReader() {
    if (!readable || !search.available()) return;
    search.start();
    const s = await search.status();
    if (!alive) return;
    findNote.hidden = false;
    findNote.textContent = !s.total && !s.read ? 'Photo Hub is starting to read your photos, so you can search for things in them ("dog", "beach") and words written in them. It reads while your phone charges.'
      : s.read < s.total ? `Photo Hub has read ${formatCount(s.read)} of ${formatCount(s.total)} photos so far - it reads the rest while your phone charges.`
      : 'Search finds things in your photos ("dog", "beach", "car") and words written in them (signs, receipts, papers).';
    tryList = (await search.top(10)).filter((t) => t && t.label);
    if (alive) paintTry();
  }
  q.addEventListener('focus', () => { showReader(); });
  if (params.focus) setTimeout(() => { if (alive) q.focus(); }, 60);   // 12/06 Home's search box opens the Gallery ready to type

  if (!readable) return () => { alive = false; };

  const r = await listMedia({ type: 'all', limit: 5000, offset: 0 }).catch(() => ({ items: [] }));
  if (!alive) return null;
  all = r.items || [];
  root.querySelector('#gcount').textContent = `${formatCount(all.length)} items`;
  // card pictures: Calendar = an older photo, Recently Added = the newest
  const setCard = async (key, item) => { if (!item) return; const url = await thumbnailUrl(item); const el = root.querySelector(`[data-card="${key}"] .gpic`); if (alive && url && el) el.style.backgroundImage = `url("${url}")`; };
  const imgs = all.filter((i) => i.type === 'image');
  setCard('recent', imgs[0]); setCard('calendar', imgs[imgs.length - 1]);
  if (pets.available()) pets.items('all').then((l) => setCard('pets', l[0])).catch(() => {});
  // 0.14.0 People's card: the face of the person in the most photos (only when People is on - never reads anything before)
  if (faces.available()) faces.status().then((st) => (st.on ? faces.people() : [])).then((l) => (l[0] ? faces.faceUrl(l[0].cover) : '')).then((url) => {
    const pic = root.querySelector('[data-card="people"] .gpic');
    if (alive && url && pic) pic.style.backgroundImage = `url("${url}")`;
  }).catch(() => {});

  const inMode = (it) => mode === 'all' || mode === 'dates' || mode === 'tags' || (mode === 'fav' ? it.favorite : it.type === mode);
  let drawN = 0;   // 12/06 only the newest search paints (an older, slower answer is dropped)

  async function draw() {
    const text = q.value.trim();
    const n = ++drawN;
    if (mode === 'dates' && !text) return drawMonths(n);
    if (mode === 'tags' && !text) return drawTags();
    const list = text ? (await findItems(all, text, { keep: inMode })).list : all.filter(inMode);   // 12/06 lib/find.js (names, dates, tags + what the phone read)
    if (!alive || n !== drawN) return;
    root.querySelector('#tlTitle').textContent = text ? `Results for "${text}"` : 'Timeline';
    if (!list.length) { tl.innerHTML = `<div class="empty"><div class="ico">${icons.search}</div><b>Nothing found</b>${text ? (search.available() ? 'Try a thing like "dog" or "car", a word from a sign or receipt, a month, a year or a tag.' : 'Try a month, a year, a tag, "video" or "favorite".') : 'No photos here yet.'}</div>`; return; }
    const now = Date.now(), startOfDay = new Date(new Date().toDateString()).getTime();
    const weekStart = startOfDay - ((new Date().getDay() + 6) % 7) * 86400000;
    const lastWeek = weekStart - 7 * 86400000;
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
    const buckets = text ? [['Matches', list]] : [
      ['This Week', list.filter((i) => i.date >= weekStart && i.date <= now + 86400000)],
      ['Last Week', list.filter((i) => i.date >= lastWeek && i.date < weekStart)],
      ['This Month', list.filter((i) => i.date >= monthStart && i.date < lastWeek)],
      ['Earlier', list.filter((i) => i.date < Math.min(monthStart, lastWeek))],
    ].filter(([, l]) => l.length);
    shown = buckets.map(([, l]) => l);
    tl.innerHTML = buckets.map(([name, l], bi) => `<div class="tl-row"><div class="tl-label"><i></i><span>${esc(name)}</span><small>${formatCount(l.length)}</small></div>
      <div class="tl-pics">${l.slice(0, text ? 60 : 10).map((it, i) => `<button class="tl-cell" data-b="${bi}" data-i="${i}" ${it.cloud ? '' : `data-id="${esc(it.id)}" data-m="${esc(it.dateModified || '')}"`}><img alt="">${it.type === 'video' ? `<span class="dur">${icons.play}</span>` : ''}${!it.cloud && marks.isSafe(it) ? marks.BADGE : ''}${it.favorite ? `<span class="fav">${icons.heart}</span>` : ''}</button>`).join('')}
      ${!text && l.length > 10 ? `<button class="tl-more" data-seeall="#photos?type=${mode === 'video' ? 'video' : mode === 'image' ? 'image' : 'all'}${mode === 'fav' ? '&fav=1' : ''}&title=All%20Photos">See all ${formatCount(l.length)}</button>` : ''}
      ${text && l.length > 60 ? `<button class="tl-more" data-seeall="#photos?find=${encodeURIComponent(text)}&type=${mode === 'video' ? 'video' : mode === 'image' ? 'image' : 'all'}${mode === 'fav' ? '&fav=1' : ''}">See all ${formatCount(l.length)}</button>` : ''}</div></div>`).join('');
    markPicked();   // 0.9.0 a search or a filter redraws the timeline - picked photos stay picked and framed
    for (const [bi, [, l]] of buckets.entries()) {
      l.slice(0, text ? 60 : 10).forEach((it, i) => thumbnailUrl(it).then((url) => {
        const img = tl.querySelector(`[data-b="${bi}"][data-i="${i}"] img`);
        if (alive && url && img) { img.src = url; img.classList.add('ready'); }
      }));
    }
  }

  function drawTags() {
    root.querySelector('#tlTitle').textContent = 'Your tags';
    const ts = allTags();
    if (!ts.length) { tl.innerHTML = `<div class="empty"><div class="ico">${icons.tag}</div><b>No tags yet</b>Open a photo and tap Tags to add your own words - like "beach" or "grandkids". Then find them here.</div>`; return; }
    tl.innerHTML = `<div class="album-grid">${ts.map((x) => `<button class="album-card" data-tag="${esc(x.tag)}"><span class="ph">${icons.tag}</span><span class="meta"><b>#${esc(x.tag)}</b><span>${formatCount(x.n)} ${x.n === 1 ? 'photo' : 'photos'}</span></span></button>`).join('')}</div>`;
  }

  async function drawMonths(n) {
    root.querySelector('#tlTitle').textContent = 'By month';
    const { albums } = await listAlbums().catch(() => ({ albums: [] }));
    if (!alive || (n && n !== drawN)) return;
    if (!albums.length) { tl.innerHTML = '<div class="empty"><b>No dates yet</b></div>'; return; }
    tl.innerHTML = `<div class="album-grid">${albums.map((a) => `<button class="album-card" data-month="${esc(a.bucketId)}" data-mname="${esc(a.name)}"><span class="ph">${icons.calendar}</span><span class="meta"><b>${esc(a.name)}</b><span>${formatCount(a.count)} ${a.count === 1 ? 'item' : 'items'}</span></span></button>`).join('')}</div>`;
    for (const a of albums) {
      if (!a.cover) continue;
      thumbnailUrl(a.cover).then((url) => { const c = tl.querySelector(`[data-month="${CSS.escape(a.bucketId)}"]`); if (alive && url && c) c.insertAdjacentHTML('afterbegin', `<img alt="" src="${esc(url)}">`); });
    }
  }

  draw();
  return () => { alive = false; };
}
