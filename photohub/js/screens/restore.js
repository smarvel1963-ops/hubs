// restore.js - C:\MarvelApps\photohub\www\js\screens\restore.js
// GET MY PHOTOS BACK (#restore) - 12/05, Scott "Yes, build them" (the blueprint's "Restore entire library or specific albums to a phone
// or computer"). Pick WHAT - everything in your cloud, or one album - and Photo Hub brings it back:
//   phone app   -> into this phone's gallery: Pictures / Photo Hub / <album> (everything: .../Restored)
//   web version -> into a folder you pick on this computer: Photo Hub / <album> (everything: one folder per month)
// Photos already on the phone / in that folder are skipped, every photo is checked against its cloud copy (SHA-256) before it counts,
// and nothing is ever deleted. The work itself is lib/restore.js.

import { icons } from '../icons.js';
import { esc } from '../ui.js';
import { listMedia, isNative, canRead } from '../native/media-library.js';
import * as phone from '../native/restore.js';
import * as runner from '../backup/runner.js';
import * as account from '../lib/account.js';
import * as restore from '../lib/restore.js';
import { formatCount, formatBytes } from '../lib/timeline.js';

let job = null;          // one restore at a time, and it keeps going if you leave the page
let last = null;         // its last progress / result, for when you come back

/** The SHA-256 of every photo on this phone that the backup knows (its own records + the background journal), for "already here". */
async function shasOnPhone(access) {
  const out = new Set();
  if (!isNative() || !canRead(access)) return out;
  const ids = new Map();   // phone id -> dateModified (ms) of the version on the phone now
  let off = 0;
  for (let i = 0; i < 400; i++) {
    const r = await listMedia({ type: 'all', offset: off, limit: 500 });
    const got = r.items || [];
    for (const it of got) ids.set(String(it.id), Number(it.dateModified) || 0);
    off += got.length;
    if (!r.hasMore || !got.length) break;
  }
  // only the version on the phone now counts: a photo edited since its backup is not that backed-up photo any more
  for (const r of runner.records()) {
    const k = r && String(r.id);
    if (r && r.status === 'backed_up' && r.sha256 && ids.has(k) && Number(r.photo && r.photo.dateModified) === ids.get(k)) out.add(r.sha256);
  }
  const d = await runner.doneList();
  if (d && Array.isArray(d.ids) && Array.isArray(d.shas)) d.ids.forEach((id, i) => {
    const k = String(id);
    if (ids.has(k) && d.shas[i] && Number((d.mods || [])[i]) === Math.round(ids.get(k) / 1000)) out.add(d.shas[i]);
  });
  return out;
}

const STOPPED = {
  stopped: 'Stopped. Tap Get them back to carry on - the photos already saved are skipped.',
  phone_full: 'Your phone is nearly full. Free up some space, then tap Get them back again - the photos already saved are skipped.',
  signed_out: 'You were signed out. Sign in again on the Cloud page, then tap Get them back again.',
  old_android: 'Getting photos back onto the phone needs Android 10 or newer. Use Photo Hub in Chrome or Edge on a computer instead.',
  cap: `${formatCount(restore.WORKER_CAP)} photos came through the cloud service in one go - tap Get them back again later for the rest (the ones saved are skipped).`,
  no_plugin: 'Update Photo Hub from the Play Store to get photos back onto this phone.',
};

export async function render(root, params, ctx) {
  let alive = true;
  const web = !isNative();
  const canFolder = web && typeof globalThis.showDirectoryPicker === 'function';
  root.innerHTML = `<div class="screen restore">
    <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>Get My Photos Back</h1></div>
    <section class="card">
      <p class="note" style="margin-top:0">${web ? 'Bring photos from your cloud back into a folder on this computer.' : 'Bring photos from your cloud back onto this phone.'}
        Photos already ${web ? 'in that folder' : 'on this phone'} are skipped, and nothing is ever deleted.</p>
      <div id="rsTop"></div>
    </section>
    <section class="card" id="rsWhatCard" hidden>
      <div class="card-head">${icons.cloud}<h2>What to get back</h2></div>
      <div id="rsWhat" class="rs-opts"></div>
    </section>
    <section class="card" id="rsWhereCard" hidden>
      <div class="card-head">${web ? icons.folder : icons.phone}<h2>Where it goes</h2></div>
      <p class="note" id="rsWhere"></p>
      <button class="primary-btn" id="rsGo" disabled>Get them back</button>
    </section>
    <section class="card" id="rsRun" hidden>
      <div class="bc-big" id="rsBig"></div>
      <div class="bc-meter"><i id="rsBar" style="width:0%"></i></div>
      <p class="note" id="rsLine"></p>
      <div class="bc-btns"><button class="ghost-btn" id="rsStop">Stop</button></div>
      <div id="rsFailed"></div>
    </section>
  </div>`;
  const $ = (s) => root.querySelector(s);
  $('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#backup')));
  const top = $('#rsTop');

  await account.init().catch(() => null);
  if (!account.current()) {
    top.innerHTML = `<p class="note"><b>Sign in first</b> - your photos come from your own cloud backup.</p>
      ${account.available() ? '<button class="primary-btn" id="rsSign">Sign in on the Cloud page</button>' : ''}`;
    const b = $('#rsSign'); if (b) b.addEventListener('click', () => ctx.go('#storage'));
    return () => { alive = false; };
  }
  let info = null;
  if (!web) {
    info = phone.available() ? await phone.info() : null;
    if (!info) { top.innerHTML = `<p class="note">${esc(STOPPED.no_plugin)}</p>`; return () => { alive = false; }; }
    if (!info.supported) { top.innerHTML = `<p class="note">${esc(STOPPED.old_android)}</p>`; return () => { alive = false; }; }
  }

  // ---------- the progress card (also when you come back while it runs) ----------
  function showRun(p, res) {
    $('#rsRun').hidden = false;
    const big = $('#rsBig'), bar = $('#rsBar'), line = $('#rsLine');
    const pct = p.total ? Math.floor((p.done / p.total) * 100) : 0;
    bar.style.width = `${res ? (res.stopped ? pct : 100) : pct}%`;
    bar.parentElement.classList.toggle('all', !!res && !res.stopped && !res.failed.length);
    const here = web ? 'already in the folder' : 'already on this phone';
    if (!res) {
      big.innerHTML = `Saving <b>${formatCount(Math.min(p.done + 1, p.total))}</b> of ${formatCount(p.total)}`;
      line.textContent = `${formatCount(p.saved)} saved - ${formatCount(p.already)} ${here}${p.failed ? ` - ${formatCount(p.failed)} did not come back` : ''}.`
        + (web ? ' Keep this page open until it finishes.' : ' Keep Photo Hub open until it finishes.');
      $('#rsStop').hidden = false;
      return;
    }
    $('#rsStop').hidden = true;
    big.innerHTML = res.stopped ? `<b>${formatCount(res.saved)}</b> saved so far` : `Done - <b>${formatCount(res.saved)}</b> saved`;
    line.textContent = [res.already ? `${formatCount(res.already)} were ${here}.` : '', res.failed.length ? `${formatCount(res.failed.length)} did not come back (below).` : '',
      res.stopped ? STOPPED[res.stopped] || '' : (web ? 'They are in the folder you picked, under Photo Hub.' : 'They are in your phone\'s gallery, in Pictures / Photo Hub.')].filter(Boolean).join(' ');
    $('#rsFailed').innerHTML = res.failed.length ? `<div class="rs-failed"><b>Did not come back</b>${res.failed.slice(0, 30).map((f) => `<div><span>${esc(f.name)}</span><small>${esc(f.why)}</small></div>`).join('')}${res.failed.length > 30 ? `<p class="small-note">and ${formatCount(res.failed.length - 30)} more - tap Get them back again to try them.</p>` : ''}</div>` : '';
  }
  $('#rsStop').addEventListener('click', () => { if (job) { job.stop(); $('#rsStop').textContent = 'Stopping...'; } });
  if (job || last) { if (last) showRun(last.p, last.res); }

  // ---------- what's in the cloud ----------
  top.innerHTML = '<p class="note" id="rsCount">Looking at your cloud...</p>';
  let list = [], onPhoneSet = new Set();
  try {
    [list, onPhoneSet] = await Promise.all([
      restore.cloudPhotos((n) => { const c = $('#rsCount'); if (alive && c) c.textContent = `Looking at your cloud... ${formatCount(n)} so far`; }),
      shasOnPhone(ctx.access).catch(() => new Set()),
    ]);
  } catch (e) {
    top.innerHTML = `<p class="note">Could not read your cloud: ${esc(e.message || e)}. Try again in a minute.</p>`;
    return () => { alive = false; };
  }
  if (!alive) return () => {};
  if (!list.length) { top.innerHTML = '<p class="note"><b>Nothing in your cloud yet.</b> Photos show here once they are backed up.</p>'; return () => { alive = false; }; }
  top.innerHTML = '';
  const bySha = new Map(list.map((x) => [x.sha256, x]));
  const albums = restore.cloudAlbums();
  const bytes = (l) => l.reduce((n, x) => n + (Number(x.size) || 0), 0);
  const choices = [{ key: 'all', title: 'Everything in your cloud', items: list, gone: 0 }].concat(albums.map((a) => {
    const items = a.shas.map((s) => bySha.get(s)).filter(Boolean);
    return { key: a.id, title: a.name, items, gone: a.shas.length - items.length };
  }).filter((c) => c.items.length));
  let pick = choices[0];
  $('#rsWhatCard').hidden = false; $('#rsWhereCard').hidden = false;
  $('#rsWhat').innerHTML = choices.map((c, i) => `<button class="rs-opt${i ? '' : ' on'}" data-i="${i}"><span class="rs-dot"></span><span class="txt"><b>${esc(c.title)}</b>
    <span>${formatCount(c.items.length)} ${c.items.length === 1 ? 'photo' : 'photos and videos'}${bytes(c.items) ? ` - ${formatBytes(bytes(c.items))}` : ''}${c.gone ? ` (${formatCount(c.gone)} no longer in your cloud)` : ''}</span></span></button>`).join('');

  function itemsOf(c) {
    const folder = c.key === 'all' ? null : restore.safeFolder(c.title);
    return c.items.map((x) => ({ ...x, folder: folder || (web ? restore.monthFolder(x.date) : 'Restored') }));
  }
  function where() {
    const c = pick, n = c.items.length;
    const have = web ? 0 : c.items.filter((x) => onPhoneSet.has(x.sha256)).length;
    const left = c.items.filter((x) => !onPhoneSet.has(x.sha256));
    const go = $('#rsGo');
    go.disabled = !!job || !n || (web && !canFolder && n > restore.ONE_BY_ONE_MAX);
    if (web) {
      $('#rsWhere').innerHTML = canFolder
        ? `Into a folder you pick on this computer, under <b>Photo Hub / ${c.key === 'all' ? 'one folder per month' : esc(restore.safeFolder(c.title))}</b>. Photos already in that folder are skipped.`
        : n <= restore.ONE_BY_ONE_MAX ? 'This browser can\'t save into a folder, so each photo downloads on its own into your Downloads.'
          : `This browser can't save into a folder. For ${formatCount(n)} photos use Chrome or Edge on a computer (or pick an album of ${restore.ONE_BY_ONE_MAX} or fewer).`;
      return;
    }
    const need = bytes(left), free = Number(info.free) || 0;
    $('#rsWhere').innerHTML = `Into this phone's gallery: <b>Pictures / Photo Hub / ${c.key === 'all' ? 'Restored' : esc(restore.safeFolder(c.title))}</b>.`
      + (have ? ` ${formatCount(have)} of them ${have === 1 ? 'is' : 'are'} already on this phone and ${have === 1 ? 'is' : 'are'} skipped.` : '')
      + (free && free < 9e15 ? ` Free on the phone: ${formatBytes(free)}${need ? ` (these need about ${formatBytes(need)})` : ''}.` : '')
      + (free && need && need + 300 * 1024 * 1024 > free ? ' <b>Not all of them will fit</b> - it stops when the phone is nearly full.' : '');
    if (n && have === n) { go.disabled = true; go.textContent = 'All of them are already on this phone'; } else go.textContent = 'Get them back';
  }
  $('#rsWhat').addEventListener('click', (e) => {
    const b = e.target.closest('.rs-opt'); if (!b) return;
    root.querySelectorAll('.rs-opt').forEach((x) => x.classList.toggle('on', x === b));
    pick = choices[+b.dataset.i]; where();
  });
  where();

  $('#rsGo').addEventListener('click', async () => {
    if (job) return;
    let dir = null;
    if (web && canFolder) {
      try {
        const chosen = await globalThis.showDirectoryPicker({ id: 'photohub-restore', mode: 'readwrite' });
        dir = await chosen.getDirectoryHandle('Photo Hub', { create: true });
      } catch (e) { return; }   // picked no folder
    }
    const items = itemsOf(pick);
    let lock = null;
    try { lock = navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; } catch (e) { lock = null; }
    last = { p: { done: 0, total: items.length, saved: 0, already: 0, failed: 0 }, res: null };
    $('#rsFailed').innerHTML = ''; $('#rsStop').textContent = 'Stop';
    if (alive) showRun(last.p, null);
    $('#rsGo').disabled = true;
    job = restore.start({ items, to: web ? 'computer' : 'phone', dir, onPhone: (s) => onPhoneSet.has(s),
      onProgress: (p) => { last.p = p; if (alive) showRun(p, null); } });
    const res = await job.promise.catch((e) => ({ total: items.length, saved: 0, already: 0, failed: [{ name: '', why: e.message || String(e) }], stopped: 'stopped' }));
    job = null; last.res = res;
    try { if (lock) await lock.release(); } catch (e) { /* already let go */ }
    if (!web) onPhoneSet = await shasOnPhone(ctx.access).catch(() => onPhoneSet);
    if (alive) { showRun(last.p, res); where(); }
  });
  return () => { alive = false; };
}
