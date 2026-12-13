// fill.js - C:\MarvelApps\photohub\www\js\screens\fill.js
// NEW ALBUM THAT FILLS ITSELF (#fill, 0.20.0, Scott 12/12: "would be cool if you hold a button down then a screen pops up for you to type in
// what stuff you want in there like name of vaction or car or whatever"). Opened by holding the round + (or Albums > + ). Type what you want;
// the photos that fit - phone and cloud - show as you type, with what was understood as chips (screens/askbar.js). The ones Photo Hub is
// sure of are ticked, the others are not. Save makes an ordinary album with the ticked ones; "Keep adding new ones" lets later photos go in
// (lib/fill.js). #fill?album=<id> changes the sentence of an album made this way. Nothing is copied, moved or deleted.

import { icons } from '../icons.js';
import { esc } from '../ui.js';
import { thumbnailUrl } from '../native/media-library.js';
import { lazyThumbs } from '../lib/lazy-thumbs.js';
import { formatCount } from '../lib/timeline.js';
import { ask, stepsOf } from '../lib/ask.js';
import { chipsHtml, notesHtml, noneHtml, paintFaces, listen as listenAsk } from './askbar.js';
import * as fill from '../lib/fill.js';
import { dayOf } from '../lib/rough.js';
import * as library from '../lib/library.js';
import { createAlbum, renameAlbum, albumList, albumName, addManyToAlbum, inAlbums, lastAddFull, dropNew, NO_ROOM } from '../lib/mine.js';
import { note } from './photos.js';

const EXAMPLES = ['Our last vacation', 'My Mustang', 'Dad', 'Christmas'];
const PAGE = 240;
const sizeOf = (id) => { const a = albumList().find((x) => x.id === id); return a ? a.members.length + Object.values(a.cloud).filter((t) => t > 0).length : 0; };
const SAID = 'photohub.fillPeople';   // the line about albums named after a person was shown

export async function render(root, params, ctx) {
  let wantKeep = true, alive = true, r = null, off = [], before = [], named = false, seq = 0, t = null, shown = { sure: PAGE, maybe: PAGE };
  const hand = new Map();   // photo id -> true / false: ticked or unticked by hand; that holds when the sentence changes
  const seen = new Set();   // "not sure" photos that really were on the screen, for this sentence
  let typed = '';           // the sentence the photos below belong to
  const asked = params.album || params.to || '';   // to = an album made by hand that should fill itself from now on
  const old = asked && albumName(asked) ? asked : '';
  const rule = old ? fill.get(old) : null;
  root.innerHTML = `<div class="screen fillp">
    <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>${old ? esc(albumName(old)) : 'Album that fills itself'}</h1></div>
    <label class="fill-ask" for="what"><b>What do you want in here?</b></label>
    <input class="text-in" id="what" type="text" enterkeyhint="search" autocomplete="off" placeholder="A vacation, a car, a person, a holiday...">
    <div class="ask-chips" id="tryEx"><span class="try-lbl">Like</span>${EXAMPLES.map((x) => `<button class="chip" data-ex="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <div id="askbar"></div>
    <div id="fillList"></div>
    <div class="fill-save" id="fillSave" hidden>
      <label class="fill-name">Name<input class="text-in" id="fillName" type="text" maxlength="40" autocomplete="off"></label>
      <label class="row"><span class="ico">${icons.refresh}</span><span class="txt"><b>Keep adding new ones</b><span id="keepNote"></span></span><span class="switch"><input type="checkbox" id="fillKeep" checked><i></i></span></label>
      <p class="note" id="personNote" hidden>An album is kept in your cloud backup like any other, with its name - also one named after a person. Who is in a photo (People) stays on this phone.</p>
      <p class="note" id="fillMax" hidden></p>
      <button class="primary-btn" id="fillGo"></button>
    </div>
  </div>`;
  const $ = (s) => root.querySelector(s), q = $('#what'), name = $('#fillName'), keep = $('#fillKeep'), listEl = $('#fillList');
  $('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#albums')));
  const whole = () => [...before, q.value.trim()].filter(Boolean).join('\n');
  const inn = old ? inAlbums([old]) : () => false;   // changing an album: what is in it already is not shown again

  const thumbs = lazyThumbs({ ask: thumbnailUrl, paint: (c, url) => { const img = c.querySelector('img'); if (img) { img.src = url; img.classList.add('ready'); } } });
  let parts = { sure: [], maybe: [] };
  const ticked = (it, part) => (hand.has(String(it.id)) ? hand.get(String(it.id)) : part === 'sure');
  const eye = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { const it = parts.maybe[+e.target.dataset.i]; if (it) seen.add(String(it.id)); eye.unobserve(e.target); } }, { threshold: 0.5 });
  const room = old ? Math.max(0, fill.MAX_ALBUM - sizeOf(old)) : fill.MAX_ALBUM;
  const chosen = () => [...parts.sure.filter((it) => ticked(it, 'sure')), ...parts.maybe.filter((it) => ticked(it, 'maybe'))];
  const cell = (it, part, i) => `<button class="cell tick ${ticked(it, part) ? 'on' : ''}" data-p="${part}" data-i="${i}" aria-pressed="${ticked(it, part)}" aria-label="${esc(dayOf(it))}"><img alt="">${it.type === 'video' ? `<span class="dur">${icons.play}</span>` : ''}${it.cloud ? '<span class="incloud" title="In the cloud">&#9729;</span>' : ''}<i class="tk">${icons.check}</i></button>`;
  function paintCount() {
    const all = chosen().length, n = Math.min(all, room), go = $('#fillGo');
    go.disabled = false;
    go.textContent = old ? (n ? `Save and add ${formatCount(n)}` : 'Save') : n ? `Make album with ${formatCount(n)} ${n === 1 ? 'photo' : 'photos'}` : 'Make an empty album';
    $('#fillMax').hidden = all <= room; $('#fillMax').textContent = `An album that fills itself holds up to ${formatCount(fill.MAX_ALBUM)} photos. ${formatCount(all - n)} of these ${formatCount(all)} stay out - say more about what you want, like a year.`;
  }
  function paintKeep() {
    const moves = r ? r.moves : '';
    keep.disabled = !!moves;
    keep.checked = moves ? false : wantKeep;
    $('#keepNote').textContent = moves ? `Off, because "${moves}" will mean other photos later on.` : 'New photos go in by themselves when Photo Hub is sure. The others wait for your OK in the Organizer. One you take out never comes back by itself.';
    let said = false; try { said = localStorage.getItem(SAID) === '1'; } catch (e) { /* shown again */ }
    $('#personNote').hidden = said || !(r && r.parts.some((p) => ['person', 'me', 'family'].includes(p.kind)));
  }
  function drawList() {
    if (!r || fill.tooWide(r)) { listEl.innerHTML = ''; return; }
    const sect = (part, head, sub) => { const l = parts[part]; if (!l.length) return '';
      const some = l.slice(0, shown[part]);
      return `<div class="day sort-h"><span class="sort-t"><b>${head}</b><i>${sub}</i></span><span class="sort-n">${formatCount(l.length)}</span><button class="pill-btn" data-allof="${part}">${l.every((it) => ticked(it, part)) ? 'Untick all' : 'Tick all'}</button></div>
        <div class="grid">${some.map((it, i) => cell(it, part, i)).join('')}</div>${l.length > some.length ? `<button class="ghost-btn" data-more="${part}">Show more (${formatCount(l.length - some.length)} left)</button>` : ''}`; };
    thumbs.reset(); eye.disconnect();
    listEl.innerHTML = sect('sure', 'These fit', 'Tap one to leave it out') + sect('maybe', 'Not sure about these', 'Tap the ones that belong');
    listEl.querySelectorAll('.cell').forEach((c) => { thumbs.watch(c, parts[c.dataset.p][+c.dataset.i]); if (c.dataset.p === 'maybe') eye.observe(c); });
  }
  async function look() {
    const text = whole(), my = ++seq;
    $('#tryEx').hidden = !!text;
    if (!text) { r = null; typed = ''; parts = { sure: [], maybe: [] }; $('#askbar').innerHTML = ''; listEl.innerHTML = ''; $('#fillSave').hidden = true; return; }
    const got = await ask(text, { off }).catch(() => null);
    if (!alive || my !== seq) return;
    if (!got) { paintCount(); return; }
    const key = `${text}#${off.join('|')}`; if (key !== typed) { seen.clear(); typed = key; }
    r = got; shown = { sure: PAGE, maybe: PAGE };
    const wide = fill.tooWide(r), l = wide ? [] : r.list.filter((it) => !inn(it)), no = new Set(rule ? rule.no : []);
    parts = { sure: l.filter((it) => r.sure(it) && !no.has(fill.nameOf(it))), maybe: l.filter((it) => !r.sure(it) || no.has(fill.nameOf(it))) };
    const bar = $('#askbar');
    bar.innerHTML = (wide && r.chips.some((c) => c.off) ? chipsHtml(r, { inside: false }) : '') + (wide ? '<p class="note">Type what should be in the album - a place, a person, a thing, a day.</p>'
      : chipsHtml(r, { inside: true }) + (r.list.length ? notesHtml(r) : `${noneHtml(r)}<p class="note">You can make the album anyway: save it, then tap the photos that belong in it.</p>`)
        + (r.list.length ? `<p class="note ask-note"><b>${formatCount(l.length)} ${l.length === 1 ? 'photo fits' : 'photos fit'}</b>${old ? ' and not in the album yet' : ''}${parts.maybe.length ? ` - ${formatCount(parts.maybe.length)} Photo Hub is not sure about` : ''}</p>` : ''));
    paintFaces(bar);
    $('#fillSave').hidden = wide;
    if (!named && !old) name.value = fill.nameFor(r.parts, r.trips) || '';
    drawList(); paintKeep(); paintCount();
  }
  const draw = () => { clearTimeout(t); $('#fillGo').disabled = true; t = setTimeout(look, 250); };   // no Save with the photos of the sentence before
  listenAsk($('#askbar'), () => ({ r, text: whole(), off }), (text, o) => { const l = text.split('\n'); q.value = l.pop() || ''; before = l.filter(Boolean); off = o; look(); },
    () => { before = whole().split('\n'); q.value = ''; q.placeholder = 'What else should be true?'; q.focus(); look(); });
  q.addEventListener('input', draw);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { q.blur(); look(); } });
  name.addEventListener('input', () => { named = !!name.value.trim(); });
  $('#tryEx').addEventListener('click', (e) => { const b = e.target.closest('[data-ex]'); if (b) { q.value = b.dataset.ex; look(); } });
  listEl.addEventListener('click', (e) => {
    const c = e.target.closest('.cell');
    if (c) { const it = parts[c.dataset.p][+c.dataset.i], on = !ticked(it, c.dataset.p); hand.set(String(it.id), on); c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); paintCount(); return; }
    const m = e.target.closest('[data-more]'); if (m) { shown[m.dataset.more] += PAGE; drawList(); return; }
    const a = e.target.closest('[data-allof]');
    if (a) { const p = a.dataset.allof, l = parts[p], on = l.every((it) => ticked(it, p)); for (const it of l) hand.set(String(it.id), !on); drawList(); paintCount(); }
  });
  $('#fillGo').addEventListener('click', () => {
    if (!r || $('#fillGo').disabled) return;
    const take = chosen().slice(0, room);
    const label = name.value.trim() || fill.nameFor(r.parts, r.trips) || 'My album';
    const id = old || createAlbum(label);
    if (old && label !== albumName(old)) renameAlbum(old, label);
    const n = take.length ? addManyToAlbum(id, take) : 0;
    if (take.length && lastAddFull()) { if (!old) dropNew(id); note(NO_ROOM); return; }
    if (!fill.set(id, { text: whole(), bd: fill.birthdaysIn(r.parts), off, keep: keep.checked })) note('This phone has no room left to remember what goes in this album. The photos are in it, but new ones will not go in by themselves.');
    // what you left out on purpose stays out: unticked ones, and the "not sure" ones you saw and did not tick
    const inNow = new Set(take.map((it) => String(it.id)));
    fill.never(id, [...parts.sure.filter((it) => !ticked(it, 'sure')), ...parts.maybe.filter((it) => !inNow.has(String(it.id)) && !ticked(it, 'maybe') && (seen.has(String(it.id)) || hand.has(String(it.id))))]);
    if (!$('#personNote').hidden) { try { localStorage.setItem(SAID, '1'); } catch (e) { /* shown again */ } }
    note(n ? `${formatCount(n)} in ${albumName(id)}` : `${albumName(id)} is ready`);
    ctx.go(n || old ? `#photos?type=all&album=${encodeURIComponent(id)}` : `#photos?type=all&into=${encodeURIComponent(id)}`);
  });
  if (rule) { const l = stepsOf(rule.text); q.value = l.pop() || ''; before = l; off = rule.off.slice(); wantKeep = rule.keep; keep.checked = rule.keep; name.value = albumName(old); named = true; }
  else if (old) { name.value = albumName(old); named = true; q.value = params.q || ''; }
  else if (params.q) q.value = params.q;
  if (whole()) look(); else { paintCount(); setTimeout(() => { if (alive) q.focus(); }, 80); }
  keep.addEventListener('change', () => { wantKeep = keep.checked; });
  const stopLib = library.onChange(() => { if (whole() && !hand.size) draw(); });   // the cloud's list came in
  return () => { alive = false; clearTimeout(t); stopLib(); thumbs.stop(); eye.disconnect(); };
}
