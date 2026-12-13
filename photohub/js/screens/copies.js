// copies.js - C:\MarvelApps\photohub\www\js\screens\copies.js
// DUPLICATE CLEANUP (#copies) - 11/25, plan step 6 (Scott 11/24 via Desktop: "he will finish photo app"). Phone app only.
// Finds EXACT copies: photos / videos whose bytes are identical (same size, then the same SHA-256, read on the phone - CleanupCore).
// Look-alikes are NOT exact copies and never mix into that list: since 12/06 (0.13.0, Scott: "we need duplication button removal") they
// have their own list below it - lib/lookalike.js, from the photo reader's picture fingerprints. In each exact group one copy is kept (a favorite, else one you hearted /
// put in an album / tagged, else the oldest) and the extra copies are ticked; untick any. Android asks before anything moves, at least one
// copy of every group always stays, and the phone's trash keeps them about 30 days (Free Up Phone Space - Recently cleaned puts them back).
// Review 11/25: the plugin reads every copy again right before Android asks (and the copy that stays, byte for byte); anything changed
// since the search -> look again. Needs Android's OK to read photo locations (else two photos differing only in location look the same).

import { icons } from '../icons.js';
import { esc, openSheet } from '../ui.js';
import { thumbnailUrl, requestLocation, openAppSettings } from '../native/media-library.js';
import * as cleanup from '../native/cleanup.js';
import * as search from '../native/search.js';
import * as lookalike from '../lib/lookalike.js';   // 12/06 look-alike duplicates
import { formatBytes, formatCount, formatDayLabel } from '../lib/timeline.js';

const MAX_ROUND = 500;

export async function render(root, params, ctx) {
  let alive = true;
  root.innerHTML = `<div class="screen copies">
    <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>Duplicate Cleanup</h1></div>
    <div id="dbody"></div>
    <div id="abody"></div>
    <p class="small-note" style="margin-top:18px">Exact copies are the very same file saved twice. Look-alikes look the same but are not the same
      file - a re-saved or smaller copy, or shots a moment apart - so check them before you move them.
      Favorites and photos you hearted, put in an album or tagged are never moved, and one photo of every group always stays.</p>
  </div>`;
  root.querySelector('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#storage')));
  const body = root.querySelector('#dbody'), abody = root.querySelector('#abody');
  let exactExtras = new Set();   // the extra exact copies (left to the list above; the look-alike list keeps only the copy that stays)

  if (!cleanup.available()) {
    body.innerHTML = `<div class="empty"><div class="ico">${icons.copies}</div><b>Duplicate Cleanup is in the Photo Hub phone app</b>
      On your Android phone, open Photo Hub and go to Cloud - Duplicate Cleanup.</div>`;
    return () => { alive = false; };
  }

  let eRun = 0;   // 12/06 (review): a redraw makes the older draw's late thumbnails and answers stale
  async function look() {
    const run = ++eRun;
    body.innerHTML = `<section class="card"><div class="card-head">${icons.copies}<h2>Looking for copies...</h2></div>
      <p class="note">Photo Hub compares files of the same size, byte for byte. On a big phone this can take a minute.</p></section>`;
    let r;
    try { r = await cleanup.findCopies(); } catch (e) { if (run === eRun) body.innerHTML = `<div class="empty"><b>Could not look right now</b>${esc((e && e.message) || '')}</div>`; return; }
    if (!alive || run !== eRun) return;
    const groups = r.groups || [];
    exactExtras = new Set(groups.flatMap((g) => g.items.filter((it) => String(it.id) !== String(g.keep)).map((it) => String(it.id))));
    if (r.needsLocation) {
      body.innerHTML = `<section class="card"><div class="card-head">${icons.pin}<h2>One more OK first</h2></div>
        <p class="note">Duplicate Cleanup needs your OK for Photo Hub to read where each photo was taken. Without it Android hides the
        location, so two photos taken in different places could look like copies.</p>
        <button class="primary-btn" id="loc">Allow photo locations</button></section>`;
      body.querySelector('#loc').addEventListener('click', async () => {
        const a = await requestLocation().catch(() => null);
        if (a && a.location === 'denied') { openAppSettings(); return; }
        lookAll();
      });
      return;
    }
    if (!groups.length) {
      body.innerHTML = `<section class="card"><div class="card-head">${icons.check}<h2>No copies found</h2></div>
        <p class="note">Every photo and video on this phone is saved only once.</p></section>`;
      return;
    }
    if (!r.trashSupported) {
      body.innerHTML = `<div class="empty"><div class="ico">${icons.copies}</div><b>${formatCount(groups.length)} ${groups.length === 1 ? 'photo is' : 'photos are'} saved more than once</b>
        Removing copies needs Android 11 or newer (a trash Photo Hub can use safely). Your photos are untouched.</div>`;
      return;
    }
    const sel = new Set();
    for (const g of groups) for (const it of g.items) if (String(it.id) !== String(g.keep) && !it.favorite && !it.kept) sel.add(String(it.id));
    const extra = groups.reduce((n, g) => n + g.items.length - 1, 0);
    body.innerHTML = `<section class="card">
      <div class="card-head">${icons.copies}<h2>${formatCount(groups.length)} ${groups.length === 1 ? 'photo' : 'photos'} saved more than once</h2></div>
      <p class="note">${formatCount(extra)} extra ${extra === 1 ? 'copy' : 'copies'}. The kept copy is marked; tap any other to keep it too.</p>
      <button class="primary-btn" id="go"></button></section>
      <div id="glist">${groups.map((g, gi) => `<section class="mem-group"><div class="day">${esc(formatDayLabel(g.items[0].date))}
        <span>${g.items.length} copies · ${esc(formatBytes(g.size))} each</span></div>
        <div class="grid">${g.items.map((it, i) => `<button class="cell ${sel.has(String(it.id)) ? 'sel' : ''} ${String(it.id) === String(g.keep) ? 'keep' : ''}"
          data-g="${gi}" data-i="${i}" aria-label="${esc(it.bucketName || '')} ${esc(it.name || '')}"><img alt="">
          <span class="where">${String(it.id) === String(g.keep) ? 'Kept · ' : ''}${esc(it.bucketName || '')}</span></button>`).join('')}</div></section>`).join('')}</div>`;
    const go = body.querySelector('#go');
    const sizeOf = (id) => { for (const g of groups) for (const it of g.items) if (String(it.id) === id) return Number(it.size) || 0; return 0; };
    const paint = () => {
      const bytes = [...sel].reduce((n, id) => n + sizeOf(id), 0);
      go.disabled = !sel.size;
      go.innerHTML = `${icons.broom} Move ${formatCount(sel.size)} ${sel.size === 1 ? 'copy' : 'copies'} to the phone's trash (${esc(formatBytes(bytes))})`;
    };
    paint();
    groups.forEach((g, gi) => g.items.forEach((it, i) => thumbnailUrl(it).then((url) => {
      const img = body.querySelector(`[data-g="${gi}"][data-i="${i}"] img`);
      if (alive && run === eRun && url && img) { img.src = url; img.classList.add('ready'); }
    }).catch(() => {})));
    body.querySelector('#glist').addEventListener('click', (e) => {
      const c = e.target.closest('.cell'); if (!c) return;
      const g = groups[+c.dataset.g], it = g.items[+c.dataset.i], id = String(it.id);
      if (sel.has(id)) { sel.delete(id); c.classList.remove('sel'); paint(); return; }
      if (it.favorite || it.kept) { toast('A favorite or a photo you keep in Photo Hub always stays.'); return; }
      const left = g.items.filter((x) => !sel.has(String(x.id)) && String(x.id) !== id).length;
      if (left < 1) { toast('One copy always stays.'); return; }
      sel.add(id); c.classList.add('sel'); paint();
    });
    go.addEventListener('click', () => {
      if (!sel.size) return;
      const ids = [...sel].slice(0, MAX_ROUND);
      const bytes = ids.reduce((n, id) => n + sizeOf(id), 0);
      openSheet({
        icon: 'copies',
        title: `Move ${formatCount(ids.length)} ${ids.length === 1 ? 'copy' : 'copies'} to the phone's trash?`,
        body: `Each one is an exact copy of a photo that stays on your phone. This frees about ${formatBytes(bytes)}. Android asks you next; its trash keeps them about 30 days.`,
        actions: [
          { label: 'Move to trash', primary: true, onClick: async () => {
            try {
              const r = await cleanup.trash(ids, 'copies');
              if (r.moved) { toast(`Done - ${formatCount(r.count)} ${r.count === 1 ? 'copy' : 'copies'} moved to the phone's trash.`); lookAll(); }
            } catch (e) {
              toast(e && e.message ? `${e.message}. Nothing was moved.` : 'Nothing was moved.');
              if (e && (e.code === 'CHANGED' || e.code === 'NOT_CHECKED' || e.code === 'NOT_COPIES' || e.code === 'NEEDS_LOCATION')) lookAll();
            }
          } },
          { label: 'Cancel' },
        ],
      });
    });
  }

  // ---------- 12/06 LOOK-ALIKES (phone app with the photo reader) ----------
  let aRun = 0;
  async function lookAlikes() {
    if (!search.available()) { abody.innerHTML = ''; return; }
    const run = ++aRun;
    abody.innerHTML = `<section class="card"><div class="card-head">${icons.image}<h2>Looking for look-alikes...</h2></div></section>`;
    const [r, st] = await Promise.all([lookalike.find(exactExtras).catch(() => null), search.status()]);
    if (!alive || run !== aRun) return;
    if (!r) { abody.innerHTML = ''; return; }
    const groups = r.groups;
    const sofar = st.total && st.read < st.total ? `<p class="note">Photo Hub has compared ${formatCount(st.read)} of ${formatCount(st.total)} photos so far - more show up here as it reads the rest while your phone charges.</p>` : '';
    if (!groups.length) {
      abody.innerHTML = `<section class="card"><div class="card-head">${icons.check}<h2>No look-alikes found</h2></div>${sofar || '<p class="note">No two photos on this phone look the same.</p>'}</section>`;
      if (!st.total) search.start();
      return;
    }
    const sel = new Set(groups.flatMap((g) => g.ticked));
    const n = groups.reduce((k, g) => k + g.items.length, 0);
    abody.innerHTML = `<section class="card lookalikes">
      <div class="card-head">${icons.image}<h2>${formatCount(groups.length)} ${groups.length === 1 ? 'group' : 'groups'} of look-alike photos</h2></div>
      <p class="note">${formatCount(n)} photos that look the same but are not the very same file. The photo that stays is marked; tap a photo to
        move it or to keep it. Smaller copies of a photo start ticked - check the others yourself.</p>${sofar}
      <button class="primary-btn" id="ago"></button></section>
      <div id="alist">${groups.map((g, gi) => `<section class="mem-group"><div class="day">${esc(formatDayLabel(g.items[0].date))}
        <span>${g.items.length} look alike${g.ticked.length ? ' · smaller copies' : ''}</span>${lookalike.isBurst(g) ? `<button class="pill-btn best" data-best="${gi}">Best shot?</button>` : ''}</div><p class="small-note" data-said="${gi}" hidden></p>
        <div class="grid">${g.items.map((it, i) => `<button class="cell ${sel.has(String(it.id)) ? 'sel' : ''} ${String(it.id) === g.keep ? 'keep' : ''}"
          data-ag="${gi}" data-ai="${i}" data-id="${esc(it.id)}" aria-label="${esc(it.bucketName || '')} ${esc(it.name || '')}"><img alt="">
          <span class="where">${String(it.id) === g.keep ? 'Stays · ' : ''}${it.width && it.height ? `${esc(it.width)}×${esc(it.height)} · ` : ''}${esc(formatBytes(Number(it.size) || 0))}</span></button>`).join('')}</div></section>`).join('')}</div>`;
    const go = abody.querySelector('#ago');
    const sizeOf = (id) => { for (const g of groups) for (const it of g.items) if (String(it.id) === id) return Number(it.size) || 0; return 0; };
    const paint = () => {
      const bytes = [...sel].reduce((k, id) => k + sizeOf(id), 0);
      go.disabled = !sel.size;
      go.innerHTML = sel.size ? `${icons.broom} Move ${formatCount(sel.size)} look-alike ${sel.size === 1 ? 'photo' : 'photos'} to the phone's trash (${esc(formatBytes(bytes))})` : 'Tap the photos you want to move';
    };
    paint();
    groups.forEach((g, gi) => g.items.forEach((it, i) => thumbnailUrl(it).then((url) => {
      const img = abody.querySelector(`[data-ag="${gi}"][data-ai="${i}"] img`);
      if (alive && run === aRun && url && img) { img.src = url; img.classList.add('ready'); }   // 12/06 (review): never a picture from an older draw
    }).catch(() => {})));
    // 0.27.0 the best shot: the phone looks at the few photos of this group (open eyes, how sharp) and marks one. Nothing is ticked until you say so.
    async function bestOf(gi, btn) {
      const g = groups[gi], said = abody.querySelector(`[data-said="${gi}"]`), where = (id) => abody.querySelector(`[data-ag="${gi}"][data-id="${CSS.escape(id)}"]`);
      btn.disabled = true; btn.textContent = 'Looking...';
      const r = await search.bestShot(g.items.map((it) => it.id)); if (!alive || run !== aRun) return;
      const best = r && r.best && g.items.some((it) => String(it.id) === r.best) ? r.best : '', rest = best ? g.items.filter((it) => String(it.id) !== best && !it.favorite && !it.kept).map((it) => String(it.id)) : [];
      btn.remove(); said.hidden = false;
      said.innerHTML = `${esc(lookalike.bestWords(r, g))}${rest.length ? ` <button class="pill-btn" data-rest="${gi}">Keep it, tick the other ${rest.length === 1 ? 'one' : rest.length}</button>` : ''}`;
      if (!best) return;
      const old = where(g.keep), now = where(best), was = g.items.find((x) => String(x.id) === g.keep) || {}; g.keep = best;
      if (old && old !== now && !was.favorite && !was.kept) { old.classList.remove('keep'); const w = old.querySelector('.where'); w.textContent = w.textContent.replace(/^Stays · /, ''); }
      now.classList.add('keep'); const w = now.querySelector('.where'); w.textContent = `Best shot · ${w.textContent.replace(/^Stays · /, '')}`;
      if (sel.delete(best)) { now.classList.remove('sel'); paint(); }
    }
    abody.querySelector('#alist').addEventListener('click', (e) => {
      const b = e.target.closest('[data-best]'); if (b) { bestOf(+b.dataset.best, b); return; }
      const rest = e.target.closest('[data-rest]');
      if (rest) {
        const g = groups[+rest.dataset.rest]; sel.delete(g.keep);
        for (const it of g.items) { const id = String(it.id), c = abody.querySelector(`[data-ag="${rest.dataset.rest}"][data-id="${CSS.escape(id)}"]`); const on = id !== g.keep && !it.favorite && !it.kept; if (on) sel.add(id); c.classList.toggle('sel', sel.has(id)); }
        rest.remove(); paint(); return;
      }
      const c = e.target.closest('.cell'); if (!c) return;
      const g = groups[+c.dataset.ag], it = g.items[+c.dataset.ai], id = String(it.id);
      if (sel.has(id)) { sel.delete(id); c.classList.remove('sel'); paint(); return; }
      if (it.favorite || it.kept) { toast('A favorite or a photo you keep in Photo Hub always stays.'); return; }
      const left = g.items.filter((x) => !sel.has(String(x.id)) && String(x.id) !== id).length;
      if (left < 1) { toast('One photo of every group always stays.'); return; }
      sel.add(id); c.classList.add('sel'); paint();
    });
    go.addEventListener('click', () => {
      if (!sel.size) return;
      const ids = [...sel].slice(0, MAX_ROUND);
      const bytes = ids.reduce((k, id) => k + sizeOf(id), 0);
      openSheet({
        icon: 'copies',
        title: `Move ${formatCount(ids.length)} look-alike ${ids.length === 1 ? 'photo' : 'photos'} to the phone's trash?`,
        body: `Each one looks like a photo that stays on your phone, but it is not the very same file - check the ticked ones first. This frees about ${formatBytes(bytes)}. Android asks you next; its trash keeps them about 30 days.`,
        actions: [
          { label: 'Move to trash', primary: true, onClick: async () => {
            const why = await lookalike.stillSafe(groups, ids);
            if (why) { toast(`${why}. Nothing was moved - looking again.`); lookAll(); return; }
            try {
              const r2 = await cleanup.trashChosen(ids);
              if (r2.moved) { toast(`Done - ${formatCount(r2.count)} ${r2.count === 1 ? 'photo' : 'photos'} moved to the phone's trash.`); lookAll(); }
            } catch (e2) {
              toast(e2 && e2.message ? `${e2.message}. Nothing was moved.` : 'Nothing was moved.');
            }
          } },
          { label: 'Cancel' },
        ],
      });
    });
  }
  async function lookAll() { await look(); if (alive) await lookAlikes(); }

  function toast(text) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 4200);
  }

  lookAll();
  return () => { alive = false; };
}
