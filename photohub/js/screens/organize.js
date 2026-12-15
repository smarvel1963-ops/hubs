// organize.js - C:\MarvelApps\photohub\www\js\screens\organize.js
// THE ORGANIZER (#organize, 0.20.0, Scott 12/12): one screen on top of what is already there. How many photos are not organized yet (Photo
// Inbox + Unsorted Photos); groups of them with a suggested place and the reason - tick, then OK for one group or for everything ticked;
// and photos Photo Hub is not sure about, for the groups and albums that fill themselves. NOTHING moves until OK is tapped, and Undo takes
// the last OK back. Nothing is ever deleted. Suggestions are lib/suggest.js, groups lib/groups.js, self-filling albums lib/fill.js.

import { icons } from '../icons.js';
import { esc } from '../ui.js';
import { thumbnailUrl } from '../native/media-library.js';
import { formatCount } from '../lib/timeline.js';
import * as sorting from '../lib/sort.js';
import { suggestAll } from '../lib/suggest.js';
import * as papers from '../native/papers.js';
import * as groups from '../lib/groups.js';
import * as fill from '../lib/fill.js';
import * as library from '../lib/library.js';
import * as alike from '../lib/alike.js';   // 0.24.0 things you named: "My Mustang"
import * as looks from '../native/looks.js';
import * as search from '../native/search.js';
import { ensureAlbum, addNewToAlbum, removeManyFromAlbum, isHomeFolder, albumName, lastAddFull, NO_ROOM } from '../lib/mine.js';
import { noteSend } from '../lib/send-use.js';
import { lazyThumbs } from '../lib/lazy-thumbs.js';
import { openViewer, note } from './photos.js';
import { sendMenu } from './sendto.js';

const LOOK = 3000;        // photos looked at for suggestions at one time
const CARDS = 30;         // suggestion cards drawn at one time
const ASK = 24;           // "not sure" photos shown per group at one time
const photos = (n) => `${formatCount(n)} ${n === 1 ? 'photo' : 'photos'}`;
let last = null;          // the last OK: { text, undo() } - kept while Photo Hub is open, also when you leave this screen

export async function render(root, params, ctx) {
  let alive = true, named = [], cards = [], asks = [], from = 0, total = 0, drawn = CARDS, page = new Set();   // page: the unsorted photos looked at now
  const unticked = new Set(), gone = new Set(), picks = new Map();   // picks: ask key -> Set of ticked photo ids
  root.innerHTML = `<div class="screen organize">
    <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>Organizer</h1></div>
    <div id="undoBar"></div>
    <section class="card org-top"><b id="orgN">Counting...</b><span id="orgSub">Nothing moves until you tap OK, and you can undo it.</span>
      <div class="org-links"><button class="pill-btn" data-go="#inbox">${icons.inbox}<span>Photo Inbox</span> <i id="inN"></i></button><button class="pill-btn" data-go="#sort">${icons.inbox}<span>Unsorted Photos</span> <i id="unN"></i></button>${papers.available() ? `<button class="pill-btn" data-go="#papers">${icons.doc}<span>Papers &amp; Files</span></button>` : ''}</div></section>
    <div id="sugg"><div class="loading">Looking for places...</div></div>
    <div id="asks"></div>
  </div>`;
  const $ = (s) => root.querySelector(s);
  $('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#home')));
  const thumbs = lazyThumbs({ ask: thumbnailUrl, paint: (c, url) => { const img = c.querySelector('img'); if (img) { img.src = url; img.classList.add('ready'); } } });

  function paintUndo() { $('#undoBar').innerHTML = last ? `<div class="banner org-undo"><span style="flex:1">${esc(last.text)}</span><button data-undo>Undo</button></div>` : ''; }
  async function paintCount() {
    sorting.forgetCount();
    const [i, u] = await Promise.all([sorting.inboxCount().catch(() => ({ n: 0 })), sorting.count().catch(() => ({ n: 0 }))]);
    if (!alive) return;
    const n = i.n + u.n;
    $('#orgN').textContent = n ? `${photos(n)} not organized yet` : 'Everything is organized';
    $('#inN').textContent = formatCount(i.n); $('#unN').textContent = formatCount(u.n);
  }
  const open = () => cards.filter((c) => !gone.has(c.key));
  function drawSugg() {
    const l = open(), some = l.slice(0, drawn), on = l.filter((c) => !unticked.has(c.key)), n = on.reduce((a, c) => a + c.items.length, 0);
    const more = total > from + LOOK;
    $('#sugg').innerHTML = !l.length ? `<div class="section-title">Suggested places</div><p class="note">${cards.length ? 'That was all of these.' : 'No suggestions right now.'} ${more ? '' : 'Photo Hub suggests a place when photos look like the ones in one of your albums, or were taken the same day.'}</p>${more ? `<button class="ghost-btn" id="orgMore">Look at the next ${formatCount(Math.min(LOOK, total - from - LOOK))} photos</button>` : ''}`
      : `<div class="section-title">Suggested places</div>
      <div class="org-all"><button class="primary-btn" id="okAll" ${on.length ? '' : 'disabled'}>${on.length ? `OK for ${on.length === 1 ? '1 group' : `${formatCount(on.length)} groups`} (${photos(n)})` : 'Tick a group first'}</button><button class="pill-btn" id="tickAll">${on.length === l.length ? 'Untick all' : 'Tick all'}</button></div>
      ${some.map((c) => `<section class="card org-card ${unticked.has(c.key) ? '' : 'on'}" data-k="${esc(c.key)}">
        <div class="org-h"><button class="org-tick" data-tick aria-pressed="${!unticked.has(c.key)}" aria-label="Tick this group">${icons.check}</button><span class="txt"><b>${esc(c.day)}</b><span>${photos(c.items.length)}${c.place ? ` · ${esc(c.place)}` : ''}</span></span></div>
        <div class="org-pics">${c.items.slice(0, 4).map((it, i) => `<button class="cell" data-i="${i}"><img alt="">${i === 3 && c.items.length > 4 ? `<i class="more">+${formatCount(c.items.length - 4)}</i>` : ''}</button>`).join('')}</div>
        <div class="org-to"><span>${icons.sparkles} <b>${esc(c.to.name)}</b><small>${esc(c.to.why)}</small></span></div>
        <div class="org-btns"><button class="pill-btn" data-ok>OK</button><button class="pill-btn" data-else>Another place</button><button class="pill-btn" data-no>Not now</button></div></section>`).join('')}
      ${l.length > some.length ? `<button class="ghost-btn" id="cardMore">Show more groups (${formatCount(l.length - some.length)} left)</button>` : more ? `<button class="ghost-btn" id="orgMore">Look at the next ${formatCount(Math.min(LOOK, total - from - LOOK))} photos</button>` : ''}`;
    watch();
  }
  function drawAsks() {
    const stop = fill.isFull() ? '<p class="note">This phone\'s room for album lists is nearly used up, so albums do not fill by themselves right now. Take some photos out of a big album first.</p>' : '';
    $('#asks').innerHTML = stop + (asks.length ? `<div class="section-title">Do these belong?</div><p class="note">Photo Hub is not sure about these. Tap a photo to tick or untick it, then tap Yes.</p>${asks.map((a) => { const some = a.items.slice(0, ASK), p = picks.get(a.key), n = some.filter((it) => p.has(String(it.id))).length;
      return `<section class="card org-ask" data-k="${esc(a.key)}"><div class="org-h"><span class="ico">${icons[a.icon] || icons.image}</span><span class="txt"><b>${esc(a.name)}?</b><span>${a.items.length > some.length ? `${formatCount(some.length)} of ${formatCount(a.items.length)}` : photos(a.items.length)}${a.why ? ` · ${esc(a.why)}` : ''}</span></span></div>
        <div class="grid">${some.map((it, i) => `<button class="cell tick ${p.has(String(it.id)) ? 'on' : ''}" data-i="${i}" aria-pressed="${p.has(String(it.id))}"><img alt=""><i class="tk">${icons.check}</i></button>`).join('')}</div>
        <div class="org-btns"><button class="pill-btn" data-yes>${n ? `Yes, these ${formatCount(n)}` : 'None of these'}</button><button class="pill-btn" data-later>Not now</button>${a.key[0] === 'n' ? '<button class="pill-btn" data-drop>Stop asking</button>' : ''}</div></section>`; }).join('')}` : '');
    watch();
  }
  function watch() {
    thumbs.reset();
    root.querySelectorAll('.org-card').forEach((s) => { const c = cards.find((x) => x.key === s.dataset.k); s.querySelectorAll('.cell').forEach((b) => thumbs.watch(b, c.items[+b.dataset.i])); });
    root.querySelectorAll('.org-ask').forEach((s) => { const a = asks.find((x) => x.key === s.dataset.k); s.querySelectorAll('.cell').forEach((b) => thumbs.watch(b, a.items[+b.dataset.i])); });
  }
  async function loadSugg() {
    const inbox = from === 0 ? (await sorting.inboxItems()).items : [], un = await sorting.untouchedItems(LOOK, from);
    if (!alive) return;
    total = un.total; page = new Set(un.items.map((it) => String(it.id)));
    const gs = await sorting.groups([...inbox, ...un.items]);
    const m = await suggestAll(gs).catch(() => new Map());
    if (!alive) return;
    cards = gs.filter((g) => m.get(g.key)).map((g) => ({ key: g.key, day: g.day, place: g.place, items: g.items, to: m.get(g.key) }));
    drawSugg();
  }
  /** The next ones to look at: past the ones of this page that are still unsorted (the list got shorter by what was put away). */
  async function nextPage() { const un = await sorting.untouchedItems(LOOK, from); from += un.items.filter((it) => page.has(String(it.id))).length; await loadSugg(); }
  async function loadAsks() {
    const [own, gl] = await Promise.all([fill.waiting().catch(() => []), groups.list().catch(() => [])]), out = [];
    for (const w of own) out.push({ key: `f:${w.id}`, id: w.id, name: w.name, icon: 'sparkles', why: 'fills itself', items: w.items });
    for (const g of gl) if (g.ask) out.push({ key: `g:${g.id}`, id: g.id, name: g.name, icon: g.icon, why: '', items: await groups.waiting(g.id) });
    if (!alive) return;
    const ids = (a) => a.items.slice(0, ASK).map((it) => String(it.id)), was = new Map(asks.map((a) => [a.key, ids(a).join()]));
    asks = [...out, ...named].filter((a) => !gone.has(a.key) && a.items.length);
    for (const a of asks) if (a.key[0] !== 'n' && !(picks.has(a.key) && was.get(a.key) === ids(a).join())) picks.set(a.key, new Set(ids(a)));   // the same question: what you took off stays off
    drawAsks();
  }
  /** 0.24.0 The things you named: photos that look like them. Nothing is ticked - looking alike is not the same thing, only you know. */
  async function loadNamed(only = '') {
    const l = !looks.available() ? [] : only ? alike.named().filter((n) => n.tag === only) : alike.turn(6); if (!l.length) return;
    const pics = (await library.load()).list.filter((it) => !it.cloud && it.type !== 'video'), about = await search.about([...new Set([...l.flatMap((n) => n.like.slice(-1)), ...pics.slice(0, 4900).map((it) => String(it.id))])]);
    for (const n of l) {
      const key = `n:${n.tag}`, there = () => asks.some((a) => a.key === key); if (there()) continue;   // that question is on the screen: it stays as it is
      const items = alive ? await alike.maybe(n.tag, pics, { about, looks, go: () => alive }).catch(() => []) : []; if (!alive) return;
      if (!items.length || gone.has(key) || there()) continue;
      const a = { key, id: n.tag, name: n.tag, icon: 'tag', why: 'tap the ones that show it', items }; named.push(a); asks.push(a);
      picks.set(key, new Set()); drawAsks();
    }
  }
  /** Puts groups in their places. -> remembered as the last OK, so Undo takes exactly these out again. */
  function putAll(list) {
    const did = []; let full = false;
    for (const c of list) {
      if (isHomeFolder(c.to.id)) ensureAlbum(c.to.id);
      const now = addNewToAlbum(c.to.id, c.items);
      if (lastAddFull()) { full = true; break; }   // this one and the rest stay on the screen
      if (now.length) { did.push([c.to.id, now]); noteSend(c.to.id); }
      gone.add(c.key);
    }
    const n = did.reduce((a, [, l]) => a + l.length, 0), to = [...new Set(did.map(([id]) => albumName(id)))];
    if (n) last = { text: `${photos(n)} put in ${to.length > 2 ? `${to.length} places` : to.join(' and ')}.`, undo: () => { for (const [id, l] of did) { fill.forgive(id, l); removeManyFromAlbum(id, l, { twins: false }); } for (const c of list) gone.delete(c.key); } };
    if (full) note(NO_ROOM);
    paintUndo(); drawSugg(); paintCount();
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.go) { ctx.go(b.dataset.go); return; }
    if (b.hasAttribute('data-undo')) { const l = last; last = null; if (l) { l.undo(); note('Undone - everything is back where it was'); } paintUndo(); paintCount(); loadSugg(); loadAsks().then(() => (l && l.tag ? loadNamed(l.tag) : null)).catch(() => {}); return; }
    if (b.id === 'okAll') { putAll(open().filter((c) => !unticked.has(c.key))); window.scrollTo(0, 0); return; }
    if (b.id === 'tickAll') { const l = open(), all = l.every((c) => !unticked.has(c.key)); for (const c of l) if (all) unticked.add(c.key); else unticked.delete(c.key); drawSugg(); return; }
    if (b.id === 'cardMore') { drawn += CARDS; drawSugg(); return; }
    if (b.id === 'orgMore') { drawn = CARDS; b.disabled = true; b.textContent = 'Looking...'; nextPage(); return; }
    const card = e.target.closest('.org-card'), askEl = e.target.closest('.org-ask');
    if (card) {
      const c = cards.find((x) => x.key === card.dataset.k); if (!c) return;
      if (b.hasAttribute('data-tick')) { if (unticked.has(c.key)) unticked.delete(c.key); else unticked.add(c.key); drawSugg(); return; }
      if (b.hasAttribute('data-ok')) { putAll([c]); return; }
      if (b.hasAttribute('data-no')) { gone.add(c.key); drawSugg(); return; }
      if (b.hasAttribute('data-else')) { const r = b.getBoundingClientRect(); sendMenu(c.items, { x: r.left + r.width / 2, y: r.bottom }, { title: `Send ${c.items.length} to`, done: () => { gone.add(c.key); drawSugg(); paintCount(); } }); return; }
      if (b.classList.contains('cell')) openViewer(c.items[+b.dataset.i], { items: () => c.items });
      return;
    }
    if (askEl) {
      const a = asks.find((x) => x.key === askEl.dataset.k); if (!a) return;
      const p = picks.get(a.key);
      if (b.classList.contains('cell')) { const id = String(a.items[+b.dataset.i].id); if (p.has(id)) p.delete(id); else p.add(id); drawAsks(); return; }
      if (b.hasAttribute('data-later')) { gone.add(a.key); asks = asks.filter((x) => x !== a); drawAsks(); return; }
      if (b.hasAttribute('data-drop')) { alike.drop(a.id); named = named.filter((x) => x.key !== a.key); asks = asks.filter((x) => x !== a); drawAsks(); note(`Photo Hub stops looking for "${a.name}". The name stays on your photos.`); return; }
      if (b.hasAttribute('data-yes')) {
        const some = a.items.slice(0, ASK), yes = some.filter((it) => p.has(String(it.id))), no = some.filter((it) => !p.has(String(it.id)));
        const back = []; let inn = yes.length;
        if (a.key[0] === 'n') { back.push(alike.answer(a.id, yes, no)); named = named.filter((x) => x.key !== a.key); } else if (a.key[0] === 'g') { if (yes.length) back.push(groups.answer(a.id, yes, true)); if (no.length) back.push(groups.answer(a.id, no, false)); }
        else { const now = addNewToAlbum(a.id, yes); if (lastAddFull()) { note(NO_ROOM); return; } inn = now.length; if (now.length) back.push(() => { fill.forgive(a.id, now); removeManyFromAlbum(a.id, now, { twins: false }); }); if (no.length) back.push(fill.never(a.id, no)); }
        if (back.length) last = { tag: a.key[0] === 'n' ? a.id : '', text: `${a.name}: ${inn ? `${photos(inn)} in` : 'none in'}${no.length ? `, ${formatCount(no.length)} left out` : ''}.`, undo: () => { for (const f of back.reverse()) f(); if (a.key[0] === 'n') { named = named.filter((x) => x.key !== a.key); asks = asks.filter((x) => x.key !== a.key); } } };
        paintUndo(); paintCount(); if (a.key[0] === 'n') { asks = asks.filter((x) => x !== a); drawAsks(); loadNamed(a.id).catch(() => {}); } else loadAsks();
      }
    }
  });
  paintUndo(); paintCount(); loadSugg().catch(() => { if (alive) $('#sugg').innerHTML = '<p class="note">Could not look right now.</p>'; }); loadAsks().catch(() => {}).then(loadNamed).catch(() => {});
  const stopLib = library.onChange(() => { paintCount(); });
  return () => { alive = false; stopLib(); thumbs.stop(); document.querySelectorAll('.viewer, .send-back').forEach((x) => x.remove()); };
}
