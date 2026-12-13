// pairs.js - C:\MarvelApps\photohub\www\js\screens\pairs.js
// BEFORE & AFTER (#pairs, 0.25.0, Scott 12/12). #pairs = all of them and "New pair"; #pairs?id=... = one, with the slider: drag it and the before
// picture slides over the after one. "Save as one picture" makes a NEW photo with both (nothing cut off, "Before" and "After" on them); your two
// photos stay as they are. A photo in a pair may be on the phone or only in your cloud.

import { icons } from '../icons.js';
import { esc, askText, openSheet } from '../ui.js';
import { thumbnailUrl, fullImageUrl, hasFullFile, bigThumbUrl, canShare, shareItems } from '../native/media-library.js';
import { cloudFullUrl, cloudThumbUrl } from '../lib/cloud-images.js';
import { formatCount, formatDayLabel } from '../lib/timeline.js';
import * as library from '../lib/library.js';
import * as pairs from '../lib/pairs.js';
import * as marks from '../lib/backup-marks.js';
import * as cloudList from '../lib/cloud-list.js';
import { canPair, savePair } from '../native/photo-fix.js';
import { openViewer, note } from './photos.js';

const NO_ROOM = 'Your phone could not keep it - is its storage full?';

const PICK = '#photos?type=image&pair=1&title=Pick%20two%20photos';
const nameOf = (p, it) => p.name || (it.a && it.b ? pairs.apart(it.a, it.b) : '') || 'Before & after';

async function bigUrl(it) {   // the phone's own file, a picked file, or the cloud's small copy (the full one only if there is no small one)
  if (it.cloud) return (await cloudThumbUrl(it).catch(() => '')) || (await cloudFullUrl(it).catch(() => '')) || '';
  return (hasFullFile(it) && fullImageUrl(it)) || thumbnailUrl(it);
}

export async function render(root, params, ctx) {
  let alive = true;
  const done = () => { alive = false; document.querySelectorAll('.viewer, .send-back').forEach((x) => x.remove()); };
  const one = params.id ? pairs.get(params.id) : null;
  root.innerHTML = `<div class="screen pairs"><div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>Before &amp; after</h1></div>
    <div id="body"><div class="loading">Getting the photos...</div></div></div>`;
  const $ = (s) => root.querySelector(s);
  $('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go(one ? '#pairs' : '#albums')));
  const lib = await library.load().catch(() => library.peek());
  if (!alive) return done;
  const have = pairs.index(lib.list, marks.ready() ? marks.rows() : [], cloudList.find);
  if (params.id && !one) { $('#body').innerHTML = '<p class="note">That pair is not here any more. Your photos are.</p>'; return done; }
  if (one) { openOne(); return done; }

  const all = pairs.list();
  $('#body').innerHTML = `<p class="note">Two photos of the same thing, with a slider between them: the yard, a car, a room you painted.</p>
    <button class="primary-btn" id="new">${icons.plus} New pair</button>
    <div class="pair-list">${all.map((p, i) => { const it = pairs.both(p, have); return `<button class="row pair-row" data-i="${i}"><span class="pair-pics"><img alt="" data-s="a"><img alt="" data-s="b"></span>
      <span class="txt"><b>${esc(nameOf(p, it))}</b><span>${it.a && it.b ? esc(`${formatDayLabel(it.a.date)} - ${formatDayLabel(it.b.date)}`) : 'A photo of this pair is not here'}</span></span>${icons.chevron}</button>`; }).join('')}</div>
    ${all.length ? '' : '<div class="empty"><b>No pairs yet</b>Tap New pair and pick two photos.</div>'}`;
  $('#new').addEventListener('click', () => ctx.go(PICK));
  for (const b of root.querySelectorAll('.pair-row')) {
    const p = all[+b.dataset.i], it = pairs.both(p, have);
    b.addEventListener('click', () => ctx.go(`#pairs?id=${encodeURIComponent(p.id)}`));
    for (const s of ['a', 'b']) if (it[s]) thumbnailUrl(it[s]).then((u) => { const im = b.querySelector(`[data-s="${s}"]`); if (alive && u && im) { im.src = u; im.classList.add('ready'); } }).catch(() => {});
  }
  return done;

  async function openOne() {
    const it = pairs.both(one, have);
    $('.subbar h1').textContent = nameOf(one, it);
    const edit = `<div class="org-links"><button class="pill-btn" data-name>${icons.tag} Name</button>${it.a && it.b ? `<button class="pill-btn" data-swap>${icons.refresh} Swap</button>` : ''}<button class="pill-btn" data-drop>${icons.close} Take apart</button></div>`;
    if (!it.a || !it.b) { $('#body').innerHTML = `<p class="note">${it.a || it.b ? 'One of these two photos is' : 'These two photos are'} not on this phone or in your cloud now, so there is nothing to slide. If you bring the photo back, the pair works again.</p>${edit}`; listen(it); return; }
    const when = pairs.apart(it.a, it.b);
    $('#body').innerHTML = `<div class="ba" style="--at:50%"><img class="ba-after" alt="After"><img class="ba-before" alt="Before"><i class="ba-line"></i><span class="ba-l">Before</span><span class="ba-r">After</span>
        <input type="range" min="0" max="100" value="50" step="0.5" aria-label="Slide between before and after"></div>
      <p class="note ba-when">${esc(`${formatDayLabel(it.a.date)} - ${formatDayLabel(it.b.date)}${when ? ` (${when})` : ''}`)}</p>
      <div class="org-links"><button class="pill-btn" data-open="a">Open before</button><button class="pill-btn" data-open="b">Open after</button></div>${edit}
      ${canPair(it.a) && canPair(it.b) ? `<button class="primary-btn" data-save>Save as one picture</button><p class="note">A new photo with both on it, to send or print. Your two photos stay as they are.</p>` : ''}`;
    const box = $('.ba'), bar = box.querySelector('input');
    bar.addEventListener('input', () => box.style.setProperty('--at', `${bar.value}%`));
    listen(it);
    for (const s of ['a', 'b']) {
      const im = box.querySelector(s === 'a' ? '.ba-before' : '.ba-after'), small = await thumbnailUrl(it[s]).catch(() => '');
      if (!alive) return;
      if (small) im.src = small;   // something to look at while the big one comes
      bigUrl(it[s]).then((u) => { if (!alive || !u) return; const t = new Image(); let again = true; t.onerror = async () => { if (!again) return; again = false; const w = await bigThumbUrl(it[s]); if (alive && w) { u = w; t.src = w; } }; t.onload = () => { if (!alive) return; im.src = u; if (s === 'b') box.style.setProperty('--shape', Math.min(1.8, Math.max(0.62, t.naturalWidth / t.naturalHeight))); }; t.src = u; }).catch(() => {});
    }
  }
  function listen(it) {
    $('#body').addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.open) { openViewer(it[b.dataset.open], { items: () => [it.a, it.b] }); return; }
      if (b.hasAttribute('data-swap')) { if (pairs.swap(one.id)) ctx.rerender(); else note(NO_ROOM); return; }
      if (b.hasAttribute('data-name')) { const n = await askText({ title: 'Name this pair', label: 'Like "The yard" or "Kitchen".', value: one.name, allowEmpty: true, maxLength: 60 }); if (alive && n !== null && n !== undefined) { if (pairs.rename(one.id, n)) ctx.rerender(); else note(NO_ROOM); } return; }
      if (b.hasAttribute('data-drop')) {
        openSheet({ icon: 'image', title: 'Take this pair apart?', body: 'Both photos stay just where they are. Only the pair goes.', actions: [{ label: 'Take it apart', primary: true, onClick: () => { if (pairs.drop(one.id)) ctx.go('#pairs'); else note(NO_ROOM); } }, { label: 'Cancel' }] });
        return;
      }
      if (b.hasAttribute('data-save')) {
        b.disabled = true; b.textContent = 'Making the picture...';
        try {
          const r = await savePair(it.a, it.b, pairs.sheet);
          library.changed(); if (!alive) return;
          b.textContent = 'Saved';
          if (r.item && canShare(r.item)) b.insertAdjacentHTML('afterend', '<button class="ghost-btn" data-send>Send it to someone</button>');
          if (r.item) { const s = $('[data-send]'); if (s) s.addEventListener('click', (x) => { x.stopPropagation(); shareItems([r.item]); }); }
          if (r.file) { const a = document.createElement('a'); a.href = URL.createObjectURL(r.file); a.download = r.name; a.className = 'ghost-btn'; a.textContent = 'Download it'; b.after(a); }
          note(`Saved as a new photo${r.folder ? ` in ${r.folder.replace(/\/$/, '')}` : ''}`);
        } catch (er) { if (!alive) return; b.disabled = false; b.textContent = 'Save as one picture'; note(er.message || 'Could not make the picture'); }
      }
    });
  }
}
