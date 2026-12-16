// story.js - C:\MarvelApps\photohub\www\js\screens\story.js
// 0.26.0 LIFE STORY (#story): a chapter for every year there are photos from, the oldest first (lib/story.js). #story?y=1985 = one chapter: your own
// title and words, its best photos, the big days, trips, birthdays and people of that year, and Play. #story?old=1 = old photos that stand
// under the day they were scanned: their album or file name says a much earlier year, and the person says yes or no to each group.
// Worked out on this phone; the titles and words are kept on this phone only.

import { icons } from '../icons.js';
import { esc, el, askForPhotoAccess, toast } from '../ui.js';
import { canRead, thumbnailUrl } from '../native/media-library.js';
import * as library from '../lib/library.js';
import * as story from '../lib/story.js';
import * as rough from '../lib/rough.js';
import * as dayNames from '../lib/day-names.js';
import * as special from '../lib/special-days.js';
import * as events from '../lib/events.js';
import * as trips from '../lib/trips.js';
import * as faces from '../native/faces.js';
import * as folderIndex from '../lib/folder-index.js';
import { albumList, inAlbums } from '../lib/mine.js';
import { shaOf } from '../lib/album-sync.js';
import { meId } from '../lib/ask.js';
import { formatCount } from '../lib/timeline.js';
import { breather } from '../lib/breathe.js';
import { openSlideshow } from './slideshow.js';
import { openViewer } from './photos.js';
import { openRough } from './rough.js';

const PICKS = 24, EACH = 6, SHOW_MAX = 400;
const nameOfKey = (k) => (k.endsWith('s') ? `The ${k}` : k);
const inLine = (k) => nameOfKey(k).replace(/^The /, 'the ');   // in the middle of a sentence
const words = (c) => [c.photos ? `${formatCount(c.photos)} ${c.photos === 1 ? 'photo' : 'photos'}` : '', c.videos ? `${formatCount(c.videos)} ${c.videos === 1 ? 'video' : 'videos'}` : ''].filter(Boolean).join(' · ');
const opts = () => ({ loved: (it) => library.isFav(it) || it.favorite === true, not: inAlbums(['hf-personal']), named: new Set(dayNames.all().map((d) => d.day)) });
const soon = (p, ms, d) => Promise.race([Promise.resolve(p).catch(() => d), new Promise((ok) => setTimeout(() => ok(d), ms))]);
/** "You turned 27": only when you told Photo Hub which face is yours and your birthday has a year. */
function ageIn(key) { const id = meId(), b = id && special.birthdays().find((x) => x.person === id), y = Number(key); const n = b && b.y && y ? y - b.y : 0; return n > 0 ? `You turned ${n}` : b && b.y && n === 0 && y ? 'The year you were born' : ''; }

/** The albums and folders a photo is in (a phone folder, your albums, the folders of your PC). */
async function namer() {
  const idx = await soon(folderIndex.load(), 4000, folderIndex.peek()), by = new Map();
  for (const f of (idx && idx.folders ? [...idx.folders.values()] : [])) {
    const nm = f.p.split('/').reverse().find((x) => rough.yearIn(x));   // the deepest folder that says a year: "1980s/1985 Reno"
    if (nm) for (const s of f.shas) { if (!by.has(s)) by.set(s, []); by.get(s).push(nm); }
  }
  const years = albumList().filter((a) => rough.yearIn(a.name)).map((a) => ({ name: a.name, has: inAlbums([a.id]) }));   // each album looked through once, not once a photo
  return (it) => [...years.filter((a) => a.has(it)).map((a) => a.name), ...(by.size ? by.get(shaOf(it) || '') || [] : []), ...(it.cloud || !it.bucketName ? [] : [it.bucketName])];
}

export async function render(root, params, ctx) {
  let alive = true; const stops = [];
  const leave = () => { alive = false; stops.forEach((f) => f()); document.querySelectorAll('.viewer').forEach((n) => n.remove()); };
  const key = /^\d{4}s?$/.test(params.y || '') ? params.y : '', old = params.old === '1';
  root.innerHTML = `<div class="screen story">
    <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>${old ? 'Old photos' : key ? esc(nameOfKey(key)) : 'Life Story'}</h1><span class="count" id="n"></span></div>
    <div id="body"><div class="loading">Putting your years together...</div></div></div>`;
  const body = root.querySelector('#body');
  root.querySelector('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go(old || key ? '#story' : '#albums')));
  const lib = await library.load().catch(() => ({ list: [] }));
  if (!alive) return null;
  const paint = (box, items) => items.forEach((it, i) => it && thumbnailUrl(it).then((url) => {
    const c = box.querySelector(`[data-i="${i}"]`); if (!alive || !url || !c) return;
    const img = c.querySelector('img'); if (img) { img.src = url; img.classList.add('ready'); } else c.insertAdjacentHTML('afterbegin', `<img alt="" src="${esc(url)}">`);
  }).catch(() => {}));
  if (!lib.list.length) {
    const no = !canRead(ctx.access);
    body.innerHTML = `<div class="empty"><div class="ico">${icons.calHeart}</div><b>Your years show up here</b>${ctx.access.web ? 'Pick photos and Photo Hub puts them in chapters, a year at a time.' : no ? 'Allow photo access and Photo Hub puts your photos in chapters, a year at a time.' : 'There are no photos yet.'}
      ${!no || ctx.access.state === 'unavailable' ? '' : `<button class="primary-btn" id="ask">${ctx.access.web ? 'Pick photos' : 'Allow photo access'}</button>`}</div>`;
    const ask = body.querySelector('#ask');
    if (ask) ask.addEventListener('click', async () => { const a = await askForPhotoAccess(ctx.access); ctx.setAccess(a); if (canRead(a)) ctx.rerender(); });
    if (no) stops.push(library.onChange(() => library.load().then((l) => { if (alive && l.list.length) ctx.rerender(); }).catch(() => {})));
    return leave;
  }

  // ---------------------------------------------------------------- old photos under a wrong date
  if (old) {
    const named = await namer(); if (!alive) return null;
    const all = rough.guesses(lib.list, named), list = all.slice(0, 60);
    root.querySelector('#n').textContent = list.length ? formatCount(all.reduce((k, g) => k + g.items.length, 0)) : '';
    if (!list.length) { body.innerHTML = `<div class="empty"><div class="ico">${icons.check}</div><b>Nothing left to ask</b>You can give any photo a rough date: open it and tap "About when". For many photos, pick them and use Send to.</div>`; return leave; }
    const about = (g) => `${formatCount(g.items.length)} ${g.items.length === 1 ? 'photo' : 'photos'} · now ${span(g.items)}`;
    body.innerHTML = `<p class="note" style="margin-top:0">These stand under the day they were scanned or saved, but a name says an older year. Say yes and they move to that year in Photo Hub. The files stay as they are.</p>
      ${list.map((g, i) => `<section class="card og" data-g="${i}"><div class="card-head">${icons.folder}<h2>${esc(g.name)}</h2></div>
        <p class="note">${esc(about(g))}</p>
        <div class="grid og-grid">${g.items.slice(0, 4).map((it, j) => `<button class="cell" data-i="${j}" aria-label="Open this photo"><img alt=""></button>`).join('')}</div>
        <div class="row-btns"><button class="pill-btn strong" data-yes>${esc(rough.labelOf(g.r))}</button><button class="pill-btn" data-other>Another year</button><button class="pill-btn" data-no>The dates are right</button></div></section>`).join('')}`;
    const cards = [...body.querySelectorAll('.og')], gone1 = new Set();
    // a photo deleted or given its own year in the viewer is not in its group any more
    const recount = (c, g) => {
      g.items = g.items.filter((it) => !gone1.has(it) && !rough.roughOf(it)); if (!g.items.length) { gone(c); return; }
      c.querySelector('.note').textContent = about(g); c.querySelectorAll('.og-grid .cell').forEach((b, i) => { b.hidden = i >= g.items.length; }); paint(c, g.items.slice(0, 4));
    };
    /** The answer instead of the question, with its Undo. */
    const said = (c, g, label, undo) => { const t = el(`<div class="card og-done"><span>${esc(g.name)}: ${esc(label)}</span><button class="pill-btn">Undo</button></div>`); c.replaceWith(t); t.querySelector('button').addEventListener('click', () => { undo(); t.replaceWith(c); }); };
    cards.forEach((c, i) => paint(c, list[i].items.slice(0, 4)));
    const gone = (c) => { c.remove(); if (!body.querySelector('.og, .og-done')) ctx.rerender(); };   // an Undo on the page stays
    body.addEventListener('click', async (e) => {
      const c = e.target.closest('.og'); if (!c) return;
      const g = list[+c.dataset.g], cell = e.target.closest('.cell');
      if (cell) { openViewer(g.items[+cell.dataset.i], { items: () => g.items, drop: (it) => gone1.add(it), closed: () => { if (alive && c.isConnected) recount(c, g); } }); return; }
      if (e.target.closest('[data-yes]')) {
        const undo = rough.set(g.items, g.r); if (!undo) { toast(rough.whyNot()); return; }
        said(c, g, rough.labelOf(g.r), undo); return;
      }
      if (e.target.closest('[data-other]')) { const r = await openRough(g.items, { start: g.r, quiet: true }); if (r && alive) said(c, g, r.label, r.undo); return; }
      if (e.target.closest('[data-no]')) { rough.sayNo(g.key); gone(c); }
    });
    return leave;
  }

  const { list, none } = story.chapters(lib.list), o = opts();

  // ---------------------------------------------------------------- one chapter
  if (key) {
    const c = list.find((x) => x.key === key), at = list.indexOf(c);
    if (!c) { body.innerHTML = `<div class="empty"><div class="ico">${icons.calHeart}</div><b>No photos from ${esc(inLine(key))} now</b><button class="primary-btn" data-go="#story">Life Story</button></div>`; body.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) ctx.go(b.dataset.go); }); return leave; }
    const picks = story.highlights(c.items, PICKS, o), near = (x) => (x ? `<button class="pill-btn" data-go="#story?y=${x.key}">${esc(nameOfKey(x.key))}</button>` : '<span></span>');
    root.querySelector('#n').textContent = words(c);
    const draw = () => {
      const m = story.ownOf(key), age = ageIn(key);
      body.innerHTML = `<div class="st-head">${m.t ? `<h2>${esc(m.t)}</h2>` : ''}${age ? `<p class="note">${esc(age)}</p>` : ''}${m.w ? `<p class="st-words">${esc(m.w)}</p>` : ''}
          <div class="row-btns">${picks.length > 1 ? `<button class="pill-btn strong" data-play>${icons.play} Play this ${c.key.endsWith('s') ? 'decade' : 'year'}</button>` : ''}<button class="pill-btn" data-write>${m.t || m.w ? 'Change your words' : 'Add your own words'}</button></div></div>
        ${picks.length ? `<div class="grid" id="picks">${picks.map((it, i) => `<button class="cell" data-i="${i}" aria-label="${esc(rough.dayOf(it))}"><img alt="">${library.isFav(it) ? `<span class="fav">${icons.heart}</span>` : ''}</button>`).join('')}</div>` : ''}
        <button class="ghost-btn" data-go="#photos?type=all&chapter=${c.key}&title=${encodeURIComponent(nameOfKey(c.key))}">See all of ${esc(inLine(c.key))}</button>
        <div id="what"></div><div class="st-near">${near(list[at - 1])}${near(list[at + 1])}</div>`;
      if (picks.length) paint(body.querySelector('#picks'), picks);
      what();
    };
    let found = null;
    async function what() {   // the year's days, trips and people: each is looked up with a short wait, the page is there already
      if (!found) {
        const y = Number(c.key), [ev, sp, tr, pe] = c.key.endsWith('s') ? [[], [], [], []] : await Promise.all([soon(events.list(), 4000, []), soon(special.list(), 4000, []), soon(trips.list(), 6000, []), soon(peopleOf(c), 6000, [])]);
        const days = ev.filter((e) => e.id.startsWith(`${c.key}-`)).sort((a, b) => (a.id < b.id ? -1 : 1));
        const titles = new Set(days.map((e) => e.special).filter(Boolean));   // a big day that IS Christmas is said once
        found = { days: days.map((e) => ({ go: `#photos?type=all&event=${e.id}`, icon: 'calHeart', name: e.own || e.special || e.name, sub: `${formatCount(e.count)}` })),
          more: sp.filter((d) => d.years.includes(y)).map((d) => ({ go: `#photos?type=all&day=${encodeURIComponent(d.key)}&year=${y}`, icon: d.icon, name: d.name, sub: '', full: d.key })).filter((d) => ![...titles].some((t) => t.startsWith(d.name.replace(/ birthday$/, '')))),
          trips: tr.filter((t) => new Date(t.start).getFullYear() === y).sort((a, b) => a.start - b.start).map((t) => ({ go: `#photos?type=all&trip=${encodeURIComponent(t.id)}`, icon: 'plane', name: t.name, sub: t.when })), people: pe };
      }
      const box = body.querySelector('#what'); if (!alive || !box) return;
      const part = (title, l) => (l.length ? `<h2 class="section-title">${title}</h2><div class="chips st-chips">${l.map((x) => `<button class="chip" data-go="${esc(x.go)}">${icons[x.icon]} ${esc(x.name)}${x.sub ? ` <small>${esc(x.sub)}</small>` : ''}</button>`).join('')}</div>` : '');
      box.innerHTML = part('Big days', [...found.days, ...found.more].slice(0, 30)) + part('Trips', found.trips) + part('People', found.people);
    }
    draw();
    body.addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]'); if (go) { ctx.go(go.dataset.go); return; }
      if (e.target.closest('[data-play]')) { openSlideshow(picks, { title: story.ownOf(key).t || nameOfKey(key) }); return; }
      if (e.target.closest('[data-write]')) { write(key, () => { if (alive) draw(); }); return; }
      const cell = e.target.closest('#picks .cell'), was = rough.version(); let less = false;
      if (cell) openViewer(picks[+cell.dataset.i], { items: () => picks, drop: () => { less = true; }, closed: () => { if (alive && (less || rough.version() !== was)) ctx.rerender(); } });   // deleted, or in another year now
    });
    return leave;
  }

  // ---------------------------------------------------------------- every chapter
  const covers = [], rest = breather();
  for (const c of list) { covers.push(story.highlights(c.items, 1, o)[0] || c.items.find((x) => x.type !== 'video') || c.items[0]); const p = rest(); if (p) { await p; if (!alive) return null; } }   // 0.32.0 a big library: the screen goes on between two years
  root.querySelector('#n').textContent = list.length ? `${list.length} ${list.length === 1 ? 'chapter' : 'chapters'}` : '';
  const first = list[0], last = list[list.length - 1];
  body.innerHTML = `${list.length ? `<p class="note" style="margin-top:0">${first === last ? `All of it from ${esc(inLine(first.key))} so far.` : `From ${esc(inLine(first.key))} to ${esc(inLine(last.key))}.`} Open a year to see its best photos and to add a few words of your own.</p>
      <div class="row-btns"><button class="pill-btn strong" data-play>${icons.play} Play my story</button></div>` : ''}<div id="oldCard"></div>
    <div class="album-grid" id="years">${list.map((c, i) => { const m = story.ownOf(c.key); return `<button class="album-card" data-i="${i}" data-go="#story?y=${c.key}"><span class="ph">${icons.calHeart}</span><span class="meta"><b>${esc(nameOfKey(c.key))}</b><span>${m.t ? `${esc(m.t)} · ` : ''}${words(c)}</span></span></button>`; }).join('')}</div>
    ${none ? `<p class="small-note">${formatCount(none)} ${none === 1 ? 'photo has' : 'photos have'} no date to go by. Open one and tap "About when" to put it in its year.</p>` : ''}`;
  paint(body.querySelector('#years'), covers);
  body.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]'); if (go) { ctx.go(go.dataset.go); return; }
    if (e.target.closest('[data-play]')) {
      const each = Math.max(1, Math.min(EACH, Math.floor(SHOW_MAX / list.length)));
      openSlideshow(list.flatMap((c) => story.highlights(c.items, each, o)), { title: 'My story' });
    }
  });
  namer().then((named) => {
    const n = alive ? rough.guesses(lib.list, named).reduce((k, g) => k + g.items.length, 0) : 0, box = body.querySelector('#oldCard');
    if (alive && n && box) box.innerHTML = `<button class="banner st-old" data-go="#story?old=1"><span style="flex:1">${formatCount(n)} old ${n === 1 ? 'photo stands' : 'photos stand'} under the day ${n === 1 ? 'it was' : 'they were'} scanned. Put ${n === 1 ? 'it' : 'them'} in the right year.</span>${icons.chevron}</button>`;
  }).catch(() => {});
  return leave;
}

/** "Mar 2014", "2014 - 2016", "no date": where these photos stand now. */
function span(items) {
  const y = items.map(rough.fileDate).filter((d) => d > 0).map((d) => new Date(d).getFullYear());
  if (!y.length) return 'with no date';
  const a = Math.min(...y), b = Math.max(...y); return a === b ? `under ${a}` : `under ${a} - ${b}`;
}
/** The people seen most in a chapter (phone app, People on): the ones with a name first. */
async function peopleOf(c) {
  if (!faces.available() || !(await faces.status()).on) return [];
  const ids = new Set(c.items.map((x) => String(x.id))), l = (await faces.people()).filter((p) => !p.hidden && p.name).slice(0, 20);
  const n = await Promise.all(l.map(async (p) => { const s = await faces.photoIds(p.id).catch(() => new Set()); let k = 0; for (const id of s) if (ids.has(String(id))) k++; return { p, k }; }));
  return n.filter((x) => x.k).sort((a, b) => b.k - a.k).slice(0, 8).map(({ p, k }) => ({ go: `#person?id=${encodeURIComponent(p.id)}`, icon: 'user', name: p.name, sub: `${formatCount(k)}` }));
}
function write(key, then) {
  const m = story.ownOf(key);
  const s = el(`<div class="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Your own words"><div class="sheet"><div class="grab"></div><h2>${esc(nameOfKey(key))}</h2>
    <label class="f"><span>A title</span><input class="text-in" data-t maxlength="80" value="${esc(m.t)}" placeholder="The year we moved"></label>
    <label class="f"><span>What happened</span><textarea class="text-in" data-w maxlength="2000" rows="5">${esc(m.w)}</textarea></label>
    <p class="small-note">Kept on this phone only.</p><p class="warn" data-e hidden></p><div class="actions"><button class="primary-btn" data-ok>Save</button><button class="ghost-btn" data-no>Cancel</button></div></div></div>`);
  const q = (x) => s.querySelector(x);
  q('[data-ok]').addEventListener('click', () => { if (story.setOwn(key, { t: q('[data-t]').value, w: q('[data-w]').value })) { s.remove(); then(); } else { q('[data-e]').textContent = 'Your phone could not keep it - is its storage full?'; q('[data-e]').hidden = false; } });
  q('[data-no]').addEventListener('click', () => s.remove());
  let asked = 0;   // Back, or a tap beside it: words that are not saved yet are asked about once
  s.addEventListener('click', (e) => {
    if (e.target !== s) return;
    if ((m.t === q('[data-t]').value && m.w === q('[data-w]').value) || (asked && Date.now() - asked > 700)) { s.remove(); return; }
    if (!asked) asked = Date.now();
    q('[data-e]').textContent = 'Your words are not saved yet. Tap Save to keep them, or go back once more to throw them away.'; q('[data-e]').hidden = false;
  });
  s.addEventListener('input', () => { asked = 0; q('[data-e]').hidden = true; });
  document.body.appendChild(s); q('[data-t]').focus();
}
