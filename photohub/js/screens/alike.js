// alike.js - C:\MarvelApps\photohub\www\js\screens\alike.js
// PHOTOS LIKE THIS ONE (#alike?id=..., 0.24.0, Scott 12/12), from the big photo. The phone compares small copies of your photos with this one and
// shows the ones that look most like it, best first, while it goes on looking. "Name it": tap the ones that show the same car, boat or thing,
// and they all get that name (a tag) - then search and albums that fill themselves know it. Photo Hub never names a photo by itself.

import { icons } from '../icons.js';
import { esc, askText } from '../ui.js';
import { thumbnailUrl } from '../native/media-library.js';
import { formatCount } from '../lib/timeline.js';
import { dayOf } from '../lib/rough.js';   // 0.26.0
import { lazyThumbs } from '../lib/lazy-thumbs.js';
import * as library from '../lib/library.js';
import * as search from '../native/search.js';
import * as looks from '../native/looks.js';
import * as alike from '../lib/alike.js';
import { openViewer, note } from './photos.js';

const FIRST = 1200, MORE = 3000, SHOW = 120, LEAST = 0.68;
const photos = (n) => `${formatCount(n)} ${n === 1 ? 'photo' : 'photos'}`;

export async function render(root, params, ctx) {
  let alive = true, hits = [], list = [], upTo = 0, run = 0, left = 0, naming = '', drawnKey = '';
  const ticked = new Set(), ref = { it: null };
  root.innerHTML = `<div class="screen alike"><div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>Photos like this one</h1></div>
    <div id="body"><div class="loading">Looking...</div></div></div>`;
  const $ = (s) => root.querySelector(s);
  $('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#gallery')));
  const thumbs = lazyThumbs({ ask: thumbnailUrl, paint: (c, url) => { const img = c.querySelector('img'); if (img) { img.src = url; img.classList.add('ready'); } } });
  const done = () => { alive = false; thumbs.stop(); document.querySelectorAll('.viewer, .send-back').forEach((x) => x.remove()); };
  const say = (t) => { $('#body').innerHTML = `<p class="note">${t}</p>`; return done; };
  if (!looks.available()) return say('This is in the Photo Hub phone app (0.24.0 or newer). A browser can\'t compare the photos on your phone.');
  const lib = await library.load().catch(() => library.peek());
  if (!alive) return done;
  ref.it = lib.byId.get(String(params.id || ''));
  if (!ref.it || ref.it.cloud || ref.it.type === 'video') return say('Photo Hub can compare photos that are on this phone. This one is a video, or only in your cloud.');

  $('#body').innerHTML = `<section class="card alike-top"><span class="cell" id="refPic"><img alt=""></span><span class="txt"><b id="aN"></b><span id="aSub"></span></span></section>
    <div id="nameBar"></div><div class="grid" id="aGrid"></div><div id="aMore"></div>`;
  thumbs.watch($('#refPic'), ref.it);
  function paintTop() {
    $('#aN').textContent = hits.length ? `${photos(hits.length)} ${hits.length === 1 ? 'looks' : 'look'} like it` : left ? 'Looking through your photos...' : 'No photo on this phone looks like it';
    $('#aSub').textContent = left ? `Comparing them on your phone... ${formatCount(left)} left` : 'The best ones are first. They look alike - it may be another one of the same kind.';
    $('#nameBar').innerHTML = naming ? `<div class="banner"><span style="flex:1">Tap every photo that shows <b>${esc(naming)}</b></span><button data-save ${ticked.size ? '' : 'disabled'}>Name ${photos(ticked.size + 1)}</button><button data-stop>Cancel</button></div>`
      : hits.length ? `<div class="org-links"><button class="pill-btn" data-name>${icons.tag} Is it the same car, boat or thing? Name it</button></div>` : '';
    $('#aMore').innerHTML = !left && upTo < list.length ? `<button class="ghost-btn" id="more">Look at ${formatCount(Math.min(MORE, list.length - upTo))} more photos</button>` : '';
  }
  function paintGrid() {
    const key = `${naming}|${hits.map((h) => h.id).join()}`; if (key === drawnKey) return; drawnKey = key;
    thumbs.reset(); if ($('#refPic')) thumbs.watch($('#refPic'), ref.it);
    $('#aGrid').innerHTML = hits.map((h, i) => `<button class="cell ${naming ? 'tick' : ''} ${ticked.has(h.id) ? 'on' : ''}" data-i="${i}" aria-label="Photo, ${esc(dayOf(h.it))}" ${naming ? `aria-pressed="${ticked.has(h.id)}"` : ''}><img alt="">${naming ? `<i class="tk">${icons.check}</i>` : ''}</button>`).join('');
    $('#aGrid').querySelectorAll('.cell').forEach((b) => thumbs.watch(b, hits[+b.dataset.i].it));
  }
  async function show() {
    const r = await looks.rank([ref.it.id], list.slice(0, upTo).map((x) => x.id), { least: LEAST, max: SHOW });
    if (!alive) return null;
    // while you are ticking, the photos on the screen stay where they are: new ones come after them
    const now = r.hits.map((h) => ({ ...h, it: lib.byId.get(String(h.id)) })).filter((h) => h.it);
    if (naming) { const have = new Set(hits.map((h) => h.id)); hits = [...hits, ...now.filter((h) => !have.has(h.id))]; } else hits = now;
    return r;
  }
  async function look(to) {
    const my = ++run; upTo = Math.min(list.length, to); left = 1;
    let r = await show(); if (!r || my !== run) return;
    // the photo itself first, then the others, 8 at a time; the list on the screen grows after 5 calls, 12, 22, 36...: ranking goes over every look kept
    let calls = 0, next = 5;
    const todo = r.missing; left = todo.length; paintTop(); paintGrid();
    for (let i = 0; i < todo.length; i += looks.PART) {
      await looks.read(todo.slice(i, i + looks.PART));
      if (!alive || my !== run) return;
      left = Math.max(0, todo.length - i - looks.PART);
      if (!left || ++calls >= next) { next = Math.ceil(calls * 1.4) + 5; if (!(await show()) || my !== run) return; paintGrid(); }
      paintTop();
    }
    left = 0; paintTop(); paintGrid();
  }
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'more') { look(upTo + MORE).catch(fail); return; }
    if (b.hasAttribute('data-name')) { const n = await askText({ title: 'What is it?', label: 'A name for this one thing - like "My Mustang" or "The blue boat".', ok: 'Next', maxLength: 30 }); if (alive && n && n.trim()) { naming = n.trim(); ticked.clear(); drawnKey = ''; paintTop(); paintGrid(); } return; }
    if (b.hasAttribute('data-stop')) { naming = ''; ticked.clear(); drawnKey = ''; paintTop(); paintGrid(); return; }
    if (b.hasAttribute('data-save')) {
      const yes = [ref.it, ...hits.filter((h) => ticked.has(h.id)).map((h) => h.it)], n = alike.name(naming, yes);
      if (n < 0) { note('Use letters or numbers in the name'); return; }
      const said = naming; naming = ''; ticked.clear(); drawnKey = ''; paintTop(); paintGrid();
      note(`${photos(yes.length)} named "${said}". Search for it, or make an album that fills itself with it.`); return;
    }
    if (b.classList.contains('cell') && b.dataset.i !== undefined) {
      const h = hits[+b.dataset.i];
      if (!naming) { openViewer(h.it, { items: () => hits.map((x) => x.it), drop: (it) => { hits = hits.filter((x) => x.it !== it); list = list.filter((x) => x !== it); paintTop(); paintGrid(); } }); return; }
      if (ticked.has(h.id)) ticked.delete(h.id); else ticked.add(h.id);
      b.classList.toggle('on', ticked.has(h.id)); b.setAttribute('aria-pressed', ticked.has(h.id)); paintTop();
    }
  });
  const fail = (e) => { if (alive) { left = 0; if (!hits.length) $('#aN').textContent = 'That did not work this time'; $('#aSub').textContent = `Could not compare them: ${e && e.message || e}`; } };
  paintTop();
  (async () => {
    const pics = lib.list.filter((it) => !it.cloud && it.type !== 'video' && it !== ref.it);
    const about = await search.about([ref.it.id, ...pics.slice(0, 4999).map((it) => it.id)]);
    if (!alive) return;
    list = alike.order(ref.it, pics, about);
    await look(FIRST);
  })().catch(fail);
  return done;
}
