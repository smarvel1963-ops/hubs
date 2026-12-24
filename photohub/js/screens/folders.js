// folders.js - C:\MarvelApps\photohub\www\js\screens\folders.js
// FOLDERS (11/28, Scott: "the d drive needs to match cloud and both need matching folders as i fix all of them into right places" ->
// "phone and d drive"). The same folders as the PC's D:\PhotoHub\Folders - the old OneDrive / Google Photos / Dropbox folders came along
// with their names. Sort here or in File Explorer on the PC: the other follows (the PC helper, every 10 minutes while it runs).
//   #folders            the top folders            #folders?p=Trips/2018%20cruise   one folder: the folders inside it + its photos
// New folder / Rename / Delete folder; Select photos -> Move to... (another folder) or Take out. A folder is a list: taking a photo out or
// deleting a folder never deletes the photo (it stays in Photo Hub's cloud and in the PC's dated folders). Photos show from the cloud.
// 11/29 (Scott: "photo still cant highlite more than one at a time and do single command for all plus not east to delete one nd anything
// that more to another folder needs to leave current one"): hold a photo to start picking (or Select), All, the strip of picked photos,
// and one button for all of them - Send to (an album: it leaves this folder), Move to... (another folder), Take out, Delete. The viewer's
// Send to row moves too: a photo sent from a folder to an album leaves the folder. Delete = lib/delete.js (asks first).
// 0.36.0 (Scott 12/24: "You need to be able to rename folders in photo app and then file them where you want as well all is one batch just by
// clicking"): FOLDERS ARE PICKED TOO - hold a folder (or Select folders), tap more, All; then Rename (one sheet: every name, where to put them
// all, one Save) or Move to folder. Inside a folder: Rename (its name and where it goes, one sheet) and Move folder. Every folder inside a moved
// one follows, the same happens on the PC; a name that is there already is refused, never two folders made into one (lib/folder-plan.js).

import { icons } from '../icons.js';
import { esc, askText, openSheet } from '../ui.js';
import * as account from '../lib/account.js';
import * as F from '../lib/folders.js';
import * as rough from '../lib/rough.js';
import * as library from '../lib/library.js';
import { cloudThumbUrl, readyThumb } from '../lib/cloud-images.js';
import { lazyThumbs } from '../lib/lazy-thumbs.js';   // 0.18.0: pictures load where you are looking, not all 120 at once
import { openViewer } from './photos.js';
import { sendMenu, folderWords } from './sendto.js';
import { moves } from '../lib/moves.js';   // 0.29.0 moves that wait (no internet, or the photo is not backed up yet)
import * as runner from '../backup/runner.js';
import { albumName } from '../lib/mine.js';
import { askDelete } from '../lib/delete.js';
import { paintStrip } from '../lib/select-strip.js';

const PAGE = 120;
function toast(text) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}
const hashOf = (p) => '#folders' + (p ? '?p=' + encodeURIComponent(p) : '');
const count = (n) => `${n.toLocaleString()} ${n === 1 ? 'photo' : 'photos'}`;

/** A list of every folder to choose one (or make a new one). -> { id, p } or null. exclude = the folder you are in.
 *  0.36.0 places: true (moving FOLDERS): every place a folder can go - also a folder that only holds folders (id null) - and New folder only names
 *  the place (nothing is made until something goes in); top: true adds "Folders (the top)" -> { id: null, p: '' }; hide(p) leaves places out
 *  (the picked folders and what is inside them). */
export function pickFolder(all, { title = 'Move to which folder?', exclude = '', places = false, top = false, hide = null } = {}) {
  return new Promise((done) => {
    const back = document.createElement('div');
    back.className = 'sheet-backdrop';
    back.innerHTML = `<div class="sheet fpick-sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grab"></div><h2>${esc(title)}</h2>
      <input class="fpick-q" type="search" placeholder="Find a folder" aria-label="Find a folder">
      <div class="fpick" role="list"></div>
      <button class="primary-btn" data-new>${icons.plus} New folder</button><button class="ghost-btn" data-x>Cancel</button></div>`;
    document.body.appendChild(back);
    const box = back.querySelector('.fpick'), q = back.querySelector('.fpick-q');
    const byName = (a, b) => a.p.localeCompare(b.p, undefined, { numeric: true, sensitivity: 'base' });
    let L;
    if (places) {
      const seen = new Map();
      for (const f of all) {
        const segs = f.p.split('/');
        for (let i = 1; i <= segs.length; i++) { const p = segs.slice(0, i).join('/'), k = p.toLowerCase(); if (i === segs.length ? !(seen.get(k) || {}).id : !seen.has(k)) seen.set(k, { id: i === segs.length ? f.id : null, p }); }
      }
      L = [...seen.values()].filter((f) => f.p.toLowerCase() !== exclude.toLowerCase() && !(hide && hide(f.p))).sort(byName);
    } else L = all.filter((f) => f.p !== exclude).sort(byName);
    const atTop = top ? `<button class="sm-row" role="listitem" data-top>${icons.folder}<span>Folders (the top)</span></button>` : '';
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      const M = s ? L.filter((f) => f.p.toLowerCase().includes(s)) : L;
      box.innerHTML = (s ? '' : atTop) + M.slice(0, 300).map((f) => `<button class="sm-row" role="listitem" data-i="${L.indexOf(f)}">${icons.folder}<span>${esc(f.p.replace(/\//g, ' › '))}</span></button>`).join('')
        + (M.length > 300 ? `<div class="note">${(M.length - 300).toLocaleString()} more - type to find one</div>` : '') + (M.length || (!s && atTop) ? '' : '<div class="note">No folder has that in its name.</div>');
    };
    draw();
    q.addEventListener('input', draw);
    const end = (v) => { back.remove(); done(v); };
    back.addEventListener('click', async (e) => {
      if (e.target === back || e.target.closest('[data-x]')) return end(null);
      if (e.target.closest('[data-top]')) return end({ id: null, p: '' });
      const r = e.target.closest('[data-i]');
      if (r) return end(L[Number(r.dataset.i)] || null);
      if (e.target.closest('[data-new]')) {
        back.remove();
        const n = await askText({ title: 'New folder', label: 'Its name - like "Grandkids" or "Trips/Beach 2026" (a / makes it a folder inside another).', ok: 'Make folder', maxLength: 120 });
        if (!n) return done(null);
        if (places) {   // 0.36.0 only a place: the folders that go there make it (a name that is there already is that place)
          const p = F.cleanPath(n), had = L.find((f) => f.p.toLowerCase() === p.toLowerCase()) || all.find((f) => f.p.toLowerCase() === p.toLowerCase());
          return done(p ? (had ? { id: had.id || null, p: had.p } : { id: null, p }) : null);
        }
        // 0.28.1 a name that is there already is that folder (a second one of the same name hid what went in)
        try { const had = await F.find(n); done(had ? { id: had.id, p: had.p } : { id: await F.create(n), p: F.cleanPath(n) }); } catch (er) { toast(er.message || String(er)); done(null); }
      }
    });
    setTimeout(() => q.focus(), 50);
  });
}

// 0.36.0 words for what a batch of folders did (lib/folders.js moveMany -> moves [{ from, to }])
const lastOf = (p) => p.split('/').pop();
const upOf = (p) => p.split('/').slice(0, -1).join('/');
const placeName = (p) => (p ? `"${lastOf(p)}"` : 'Folders');
const within = (p, top) => { const a = p.toLowerCase(), b = top.toLowerCase(); return a === b || a.startsWith(b + '/'); };
export function movedWords(moves, to = null) {
  const n = moves.length;
  if (!n) return 'Nothing to change';
  const renamed = moves.filter((m) => lastOf(m.from) !== lastOf(m.to)).length, moved = moves.filter((m) => upOf(m.from).toLowerCase() !== upOf(m.to).toLowerCase()).length;
  const what = n === 1 ? `"${lastOf(moves[0].from)}"` : `${n} folders`, where = to == null ? '' : ` to ${placeName(to)}`;
  if (renamed && moved) return `Renamed and moved ${what}${where}`;
  if (moved) return `Moved ${what}${where}`;
  return n === 1 ? `Renamed "${lastOf(moves[0].from)}" to "${lastOf(moves[0].to)}"` : `Renamed ${n} folders`;
}

/** 0.36.0 One sheet for many folders: a box with each name (change any), where to put them all (or where they are now), one Save.
 *  folders = [{ name, path }]; here = the folder they are in now ('' = the top). Saves with lib/folders.js moveMany; a problem (a name that is there
 *  already...) shows in the sheet, with that folder's box marked, and nothing is changed. -> the result ({ moves, n, to, later }) or null (Cancel) */
export function renameSheet(folders, here = '') {
  return new Promise((done) => {
    const n = folders.length;
    const back = document.createElement('div');
    back.className = 'sheet-backdrop';
    back.innerHTML = `<div class="sheet fren-sheet" role="dialog" aria-modal="true" aria-label="${n === 1 ? 'Rename folder' : `Rename ${n} folders`}"><div class="grab"></div>
      <h2>${n === 1 ? 'Rename folder' : `Rename ${n} folders`}</h2>
      <p class="note">Change any name, and pick a place to file ${n === 1 ? 'it' : 'them all'}. One Save does it all - here, on the web and on your PC. The photos stay as they are.</p>
      <div class="fren-list">${folders.map((f, i) => `<label class="fren-row"><span>${esc(f.name)}</span><input class="text-in" data-i="${i}" maxlength="80" value="${esc(f.name)}" aria-label="New name for ${esc(f.name)}"></label>`).join('')}</div>
      <div class="fren-place"><span>Put ${n === 1 ? 'it' : 'them'} in: <b data-to>${esc(here ? lastOf(here) : 'Folders')} (where ${n === 1 ? 'it is' : 'they are'} now)</b></span><button class="pill-btn" data-place>Change</button></div>
      <p class="fren-err" role="alert" hidden></p>
      <div class="actions"><button class="primary-btn" data-ok>Save</button><button class="ghost-btn" data-no>Cancel</button></div></div>`;
    document.body.appendChild(back);
    const err = back.querySelector('.fren-err'), ok = back.querySelector('[data-ok]'), inputs = [...back.querySelectorAll('.fren-list input')];
    let to = null, busy = false;
    const say = (text, bad = '') => {
      err.hidden = !text; err.textContent = text || '';
      inputs.forEach((x, i) => x.classList.toggle('bad', !!bad && folders[i].path === bad));
      const b = inputs.find((x) => x.classList.contains('bad')); if (b) b.focus();
    };
    const end = (v) => { back.remove(); done(v); };
    const save = async () => {
      if (busy) return;
      const names = {};
      folders.forEach((f, i) => { names[f.path] = inputs[i].value; });
      busy = true; ok.disabled = true; ok.textContent = 'Saving...'; say('');
      try { const r = await F.moveMany(folders.map((f) => f.path), { to, names }); end({ ...r, to }); }
      catch (e) {
        if (e.later) { end({ moves: e.moves || [], n: 0, to, later: e.message }); return; }
        say(F.noNet(e) ? 'No internet - try again when it is back' : (e.message || String(e)), e.bad || '');
      } finally { busy = false; ok.disabled = false; ok.textContent = 'Save'; }
    };
    back.addEventListener('click', async (e) => {
      if (busy) return;
      if (e.target === back || e.target.closest('[data-no]')) return end(null);
      if (e.target.closest('[data-ok]')) return save();
      if (e.target.closest('[data-place]')) {
        let all;
        try { all = await F.list(true); } catch (er) { say(F.noNet(er) ? 'No internet - try again when it is back' : (er.message || String(er))); return; }
        const picks = folders.map((f) => f.path);
        const t = await pickFolder(all, { title: n === 1 ? 'Put it in which folder?' : `Put ${n} folders in which folder?`, places: true, top: true, hide: (p) => picks.some((q) => within(p, q)) });
        if (!t) return;
        to = picks.every((q) => upOf(q).toLowerCase() === t.p.toLowerCase()) ? null : t.p;   // where they are now = no move (big or small letters the same)
        back.querySelector('[data-to]').textContent = to == null ? `${here ? lastOf(here) : 'Folders'} (where ${n === 1 ? 'it is' : 'they are'} now)` : (to ? to.replace(/\//g, ' › ') : 'Folders (the top)');
        say('');
      }
    });
    back.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.fren-list input')) save(); });
    back.addEventListener('input', (e) => { if (e.target.matches('.fren-list input') && !err.hidden) { err.hidden = true; inputs.forEach((x) => x.classList.remove('bad')); } });   // typing a new name clears what was wrong
    setTimeout(() => { const f = inputs[0]; if (f) { f.focus(); try { f.select(); } catch (er) { /* fine */ } } }, 50);
  });
}

export async function render(root, params, ctx) {
  let alive = true, shown = PAGE, picking = false, fpicking = false, shownSubs = [];
  const path = F.cleanPath(params.p || '');
  const picked = new Set(), fpicked = new Set();   // 0.36.0 fpicked: the paths of the picked folders
  const name = path ? path.split('/').pop() : 'Folders';
  root.innerHTML = `<div class="screen folders">
    <div class="subbar">${path ? `<button class="icon-btn" data-go="${esc(hashOf(path.split('/').slice(0, -1).join('/')))}" aria-label="Up one folder">${icons.back}</button>` : ''}<h1>${esc(name)}</h1><span class="count" id="fcount"></span></div>
    ${path ? `<div class="crumbs">${['Folders', ...path.split('/')].map((s, i, a) => i === a.length - 1 ? `<b>${esc(s)}</b>` : `<button data-go="${esc(hashOf(a.slice(1, i + 1).join('/')))}">${esc(s)}</button>`).join(' › ')}</div>`
      : '<p class="note">The same folders as your PC\'s D:\\PhotoHub\\Folders. Sort here or in File Explorer on the PC - the other follows.</p>'}
    <div class="frow"><button class="pill-btn" id="fnew">${icons.plus} New folder</button>${path ? `<button class="pill-btn" id="fren">Rename</button><button class="pill-btn" id="fmv">Move folder</button><button class="pill-btn" id="fdel">Delete folder</button>` : ''}<button class="pill-btn" id="fpickf" hidden>${icons.check} Select folders</button><button class="pill-btn" id="fsel" hidden>${icons.check} Select</button></div>
    <p class="note" id="fwait" hidden></p>
    <div class="album-grid" id="subs"><div class="loading">Reading your folders...</div></div>
    <p class="note" id="fcoming" hidden></p>
    <div class="section-title" id="ptitle" hidden>Photos</div>
    <div class="grid" id="grid"></div>
    <button class="ghost-btn" id="fmore" hidden>Show more</button>
    <div class="selbar" id="selbar" hidden><div class="selstrip" id="selStrip" hidden></div><button class="icon-btn" id="fdone" aria-label="Stop selecting">${icons.close}</button>
      <b id="seln">Tap photos to pick them</b><span style="flex:1"></span><button class="pill-btn" id="fall">All</button><button class="pill-btn" id="fout">Take out</button>
      <button class="pill-btn" id="fpdel">${icons.trash} Delete</button><button class="pill-btn" id="fmove">Move to folder</button><button class="primary-btn" id="fsend">Send to</button></div>
    <div class="selbar" id="fselbar" hidden><button class="icon-btn" id="ffdone" aria-label="Stop picking folders">${icons.close}</button>
      <b id="ffseln">Tap folders to pick them</b><span style="flex:1"></span><button class="pill-btn" id="ffall">All</button><button class="pill-btn" id="ffmove">Move to folder</button>
      <button class="primary-btn" id="ffren">Rename</button></div>
  </div>`;
  const $ = (s) => root.querySelector(s);
  try { await account.init(); } catch (e) { /* no sign-in on this build */ }
  if (!account.available() || !account.current()) {
    $('#subs').innerHTML = `<div class="empty"><div class="ico">${icons.folder}</div><b>Sign in to see your folders</b>Your folders live in your cloud backup, so they are the same on every phone and on your PC.<button class="primary-btn" data-go="#storage">Go to Cloud</button></div>`;
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) ctx.go(b.dataset.go); });
    return () => { alive = false; };
  }

  let all = [], me = null, doc = null, items = [], late = false;
  async function load(fresh) {
    const known = path ? F.ready(1500, rough.count() ? library.load().then(() => setTimeout(lineUp)) : null) : null;   // 0.28.2 a year given to the photo on this phone counts here too
    all = await F.list(fresh);
    me = all.find((f) => f.p === path) || null;
    doc = me ? (await F.get(me.id)).doc : null;
    if (doc) await known;
    const was = new Map(items.map((x, i) => [x.sha256, i]));
    late = false; items = doc ? F.itemsOf(doc) : [];   // the newest first (0.28.2 lib/folders.js)
    if (was.size && document.querySelector('.viewer')) {   // an open photo keeps its place in the line; what is new waits at the end until it is closed
      items = items.filter((x) => was.has(x.sha256)).sort((a, b) => was.get(a.sha256) - was.get(b.sha256)).concat(items.filter((x) => !was.has(x.sha256))); late = true;
    }
  }
  function drawSubs() {
    const subs = F.children(all, path);
    shownSubs = subs;
    for (const p of [...fpicked]) if (!subs.some((s) => s.path === p)) fpicked.delete(p);   // 0.36.0 a picked folder that went away (moved on the PC...)
    $('#fpickf').hidden = !subs.length && !fpicking;
    $('#subs').innerHTML = subs.length ? subs.map((s) => `<button class="album-card${fpicked.has(s.path) ? ' sel' : ''}" data-fp="${esc(s.path)}" data-go="${esc(hashOf(s.path))}"><span class="ph">${icons.folder}</span>
      <span class="meta"><b>${esc(s.name)}</b><span>${[s.k ? count(s.k) : '', s.sub ? `${s.sub} ${s.sub === 1 ? 'folder' : 'folders'}` : ''].filter(Boolean).join(' · ') || 'Empty'}</span></span></button>`).join('')
      : path ? '' : `<div class="note">No folders yet. Make one here, or make one in D:\\PhotoHub\\Folders on your PC.</div>`;
  }
  const paintCell = (c, url) => { if (!c.querySelector('img')) c.insertAdjacentHTML('afterbegin', `<img alt="" class="ready" src="${esc(url)}">`); };
  const thumbs = lazyThumbs({ ask: cloudThumbUrl, paint: paintCell });
  // 0.29.0 photos that were moved here and are not backed up yet come in by themselves (lib/moves.js)
  function drawComing() { const w = me ? moves.view({ folder: me.id }) : { n: 0 }, el = $('#fcoming'); el.hidden = !w.n; if (w.n) el.textContent = `${w.n === 1 ? '1 more photo comes' : `${w.n.toLocaleString()} more photos come`} in here ${runner.waitWords(w.n === 1)}.`; }
  function drawGrid() {
    thumbs.reset();
    $('#fcount').textContent = items.length ? count(items.length) : '';
    drawComing();
    $('#ptitle').hidden = !items.length;
    $('#fsel').hidden = !items.length;
    const L = items.slice(0, shown);
    $('#grid').innerHTML = L.map((it) => `<button class="cell ${picked.has(it.sha256) ? 'sel' : ''}" data-sha="${it.sha256}" aria-label="${esc(it.name || 'Photo')}">${it.type === 'video' ? `<span class="dur">${icons.play}</span>` : ''}</button>`).join('');
    $('#fmore').hidden = items.length <= shown;
    $('#fmore').textContent = `Show more (${(items.length - shown).toLocaleString()} left)`;
    const cells = $('#grid').children;
    L.forEach((it, i) => { const url = readyThumb(it); if (url) paintCell(cells[i], url); else thumbs.watch(cells[i], it); });
  }
  function drawSel() {
    $('#selbar').hidden = !picking;
    root.querySelector('.screen').classList.toggle('selecting', picking);
    $('#seln').textContent = picked.size ? `${picked.size.toLocaleString()} picked` : 'Tap photos to pick them';
    $('#fsel').textContent = picking ? 'Done' : 'Select';
    for (const id of ['#fout', '#fpdel', '#fmove', '#fsend']) $(id).disabled = !picked.size;
    for (const c of root.querySelectorAll('.cell')) c.classList.toggle('sel', picked.has(c.dataset.sha));
    paintStrip($('#selStrip'), picking ? pickedItems() : [], (sha) => { picked.delete(sha); drawSel(); });
  }
  const pickedItems = () => items.filter((x) => picked.has(x.sha256));
  const stopPicking = () => { picking = false; picked.clear(); if (late) lineUp(); drawSel(); };
  // 0.36.0 picking FOLDERS (the folder cards): the same blue frame and circle as picked photos, its own bar
  function drawFSel() {
    $('#fselbar').hidden = !fpicking;
    root.querySelector('.screen').classList.toggle('fselecting', fpicking);
    const n = fpicked.size;
    $('#ffseln').textContent = n ? `${n.toLocaleString()} ${n === 1 ? 'folder' : 'folders'} picked` : 'Tap folders to pick them';
    $('#fpickf').innerHTML = fpicking ? 'Done' : `${icons.check} Select folders`;
    $('#fpickf').hidden = !shownSubs.length && !fpicking;
    for (const id of ['#ffmove', '#ffren']) $(id).disabled = !n;
    for (const c of root.querySelectorAll('.album-card[data-fp]')) c.classList.toggle('sel', fpicked.has(c.dataset.fp));
  }
  const startFPicking = () => { if (picking) stopPicking(); fpicking = true; drawFSel(); };
  const stopFPicking = () => { fpicking = false; fpicked.clear(); drawFSel(); };
  const pickedFolders = () => shownSubs.filter((s) => fpicked.has(s.path));
  function drawWait() {
    const n = F.waitingMoves(), x = F.stoppedMoves(), el = $('#fwait');
    el.hidden = !n && !x;
    if (n) el.textContent = `${n === 1 ? '1 folder still moves' : `${n.toLocaleString()} folders still move`} to ${n === 1 ? 'its' : 'their'} new place - by ${n === 1 ? 'itself' : 'themselves'} in a moment, or as soon as the internet works.`;
    else if (x) el.textContent = `${x === 1 ? '1 folder' : `${x.toLocaleString()} folders`} could not be moved to ${x === 1 ? 'its' : 'their'} new place (another device changed ${x === 1 ? 'it' : 'them'}, or the cloud said no). Look them over and move them again.`;
  }
  // a batch of folders that stopped halfway goes first; until it is done no new one starts (it would be worked out on a half-moved tree)
  async function readyToMove() {
    if (!F.waitingMoves()) return true;
    await F.finishMoves().catch(() => 0);
    if (!F.waitingMoves()) return true;
    toast('Some folders from before are still moving - try again when they are done'); drawWait();
    return false;
  }
  // a batch of folders done: say what happened, and show it
  async function afterMove(r, to) {
    if (!r) return;
    toast(r.later ? r.later : movedWords(r.moves, to));
    stopFPicking();
    if (alive) { drawWait(); await refresh(); }
    if (alive && path && !me && !F.children(all, path).length) ctx.go(hashOf(upOf(path)));   // it only held those folders: it is gone, so up one
  }
  // 0.28.2 a photo got another day (About when in the viewer, the cloud's list came in): the photos line up again - never behind an open photo or
  // while you are picking, then right after that
  function lineUp() {
    if (!alive || !doc || !items.length) return;
    if (picking || document.querySelector('.viewer')) { late = true; return; }
    late = false;
    const here = new Set(items.map((x) => x.sha256)), was = items;
    items = F.itemsOf(doc).filter((x) => here.has(x.sha256));
    if (items.some((x, i) => x.sha256 !== was[i].sha256)) drawGrid();
  }
  async function refresh(fresh = true) {
    try { await load(fresh); } catch (e) { $('#subs').innerHTML = `<div class="note">${esc(e.message || e)}</div>`; return; }
    if (!alive) return;
    if (path && !me && !F.children(all, path).length) { $('#subs').innerHTML = '<div class="note">This folder is not there any more.</div>'; $('#grid').innerHTML = ''; return; }
    drawSubs(); drawGrid(); drawSel(); drawFSel(); drawWait();
  }
  await refresh(false);
  F.finishMoves().catch(() => null);   // 0.36.0 a batch of folders that stopped halfway (no internet, the app closed) is finished first
  const ensureMe = async () => { if (!me) { const id = await F.create(path); me = { id, p: path }; } return me; };

  // 0.36.0 hold a folder to start picking folders (a tap opens it, as before)
  let fPressT = null, fPressAt = null, fLong = false;
  const subsEl = $('#subs');
  const cancelFPress = () => { clearTimeout(fPressT); fPressT = null; };
  subsEl.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.album-card[data-fp]');
    if (!card || (e.pointerType === 'mouse' && e.button !== 0)) return;
    fLong = false; fPressAt = [e.clientX, e.clientY]; cancelFPress();
    if (fpicking) return;
    fPressT = setTimeout(() => {
      fPressT = null; fLong = true;
      try { navigator.vibrate && navigator.vibrate(15); } catch (er) { /* no buzz */ }
      startFPicking(); fpicked.add(card.dataset.fp); drawFSel();
    }, 450);
  });
  subsEl.addEventListener('pointermove', (e) => { if (fPressT && fPressAt && Math.hypot(e.clientX - fPressAt[0], e.clientY - fPressAt[1]) > 10) cancelFPress(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) subsEl.addEventListener(ev, cancelFPress);
  subsEl.addEventListener('contextmenu', (e) => { if (e.target.closest('.album-card[data-fp]')) e.preventDefault(); });

  let pressT = null, pressAt = null, longFired = false;
  const grid = $('#grid');
  const cancelPress = () => { clearTimeout(pressT); pressT = null; };
  grid.addEventListener('pointerdown', (e) => {
    const cell = e.target.closest('.cell[data-sha]');
    if (!cell || (e.pointerType === 'mouse' && e.button !== 0)) return;
    longFired = false; pressAt = [e.clientX, e.clientY]; cancelPress();
    pressT = setTimeout(() => {
      pressT = null; longFired = true;
      try { navigator.vibrate && navigator.vibrate(15); } catch (er) { /* no buzz */ }
      if (fpicking) stopFPicking();
      picking = true; picked.add(cell.dataset.sha); drawSel();
    }, 450);
  });
  grid.addEventListener('pointermove', (e) => { if (pressT && pressAt && Math.hypot(e.clientX - pressAt[0], e.clientY - pressAt[1]) > 10) cancelPress(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) grid.addEventListener(ev, cancelPress);
  grid.addEventListener('contextmenu', (e) => { if (e.target.closest('.cell[data-sha]')) e.preventDefault(); });   // never the browser's own menu on a hold
  const dropItem = (x) => { items = items.filter((y) => y.sha256 !== x.sha256); picked.delete(x.sha256); root.querySelector(`.cell[data-sha="${x.sha256}"]`)?.remove(); $('#fcount').textContent = items.length ? count(items.length) : ''; };

  root.addEventListener('click', async (e) => {
    const card = e.target.closest('.album-card[data-fp]');   // 0.36.0 while picking folders a tap picks (or lets go of) the folder
    if (card && (fpicking || fLong)) {
      if (fLong) { fLong = false; return; }   // the finger that started picking lifting off
      const p = card.dataset.fp;
      fpicked.has(p) ? fpicked.delete(p) : fpicked.add(p); drawFSel(); return;
    }
    const go = e.target.closest('[data-go]');
    if (go) { ctx.go(go.dataset.go); return; }
    const cell = e.target.closest('.cell[data-sha]');
    if (cell) {
      if (longFired) { longFired = false; return; }   // the finger that started picking lifting off
      if (picking) { picked.has(cell.dataset.sha) ? picked.delete(cell.dataset.sha) : picked.add(cell.dataset.sha); drawSel(); return; }
      const it = items.find((x) => x.sha256 === cell.dataset.sha);
      openViewer(it, { items: () => items.slice(0, shown), hasMore: () => items.length > shown, more: () => { shown += PAGE; drawGrid(); },
        from: me ? { folder: { id: me.id, p: path } } : null, drop: dropItem, closed: () => { if (late) lineUp(); } });   // 11/29 sent to an album from here = it leaves this folder
      return;
    }
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.id === 'fmore') { shown += PAGE; drawGrid(); drawSel(); }
      else if (b.id === 'fsel') { if (picking) stopPicking(); else { if (fpicking) stopFPicking(); picking = true; drawSel(); } }
      // 0.36.0 picking folders
      else if (b.id === 'fpickf') { if (fpicking) stopFPicking(); else startFPicking(); }
      else if (b.id === 'ffdone') stopFPicking();
      else if (b.id === 'ffall') { for (const s of shownSubs) fpicked.add(s.path); drawFSel(); }
      else if (b.id === 'ffren' && fpicked.size) {
        if (!(await readyToMove())) return;
        const r = await renameSheet(pickedFolders(), path);
        if (r) await afterMove(r, r.to);
      } else if (b.id === 'ffmove' && fpicked.size) {
        if (!(await readyToMove())) return;
        const picks = pickedFolders().map((s) => s.path), n = picks.length;
        const to = await pickFolder(await F.list(true), { title: `Move ${n === 1 ? `"${lastOf(picks[0])}"` : `${n} folders`} to`, places: true, top: !!path, exclude: path, hide: (p) => picks.some((q) => within(p, q)) });
        if (!to) return;
        toast('Moving...');
        let r;
        try { r = await F.moveMany(picks, { to: to.p }); }
        catch (er) { if (!er.later) throw er; r = { moves: er.moves || [], later: er.message }; }
        await afterMove(r, to.p);
      } else if (b.id === 'fmv') {   // 0.36.0 the folder you are in goes somewhere else (with everything inside it)
        if (!(await readyToMove())) return;
        const to = await pickFolder(await F.list(true), { title: `Move "${name}" to`, places: true, top: !!upOf(path), exclude: upOf(path), hide: (p) => within(p, path) });
        if (!to) return;
        toast('Moving...');
        try { const r = await F.moveMany([path], { to: to.p }); toast(movedWords(r.moves, to.p)); ctx.go(hashOf(r.moves.length ? r.moves[0].to : path)); }
        catch (er) { if (!er.later) throw er; toast(er.message); ctx.go(hashOf(upOf(path))); }
      }
      else if (b.id === 'fdone') stopPicking();
      else if (b.id === 'fall') { for (const x of items.slice(0, shown)) picked.add(x.sha256); drawSel(); }
      else if (b.id === 'fpdel' && picked.size) {
        const r = await askDelete(pickedItems(), { folder: me ? { id: me.id, p: path } : null });
        if (r) { stopPicking(); await refresh(); }
      } else if (b.id === 'fsend' && picked.size) {
        const moving = pickedItems(), at = b.getBoundingClientRect();
        sendMenu(moving, { x: at.left + at.width / 2, y: at.top - 6 }, {
          title: `Send ${moving.length.toLocaleString()} to`, exclude: path, from: me ? { folder: { id: me.id, p: path } } : null,
          done: async (to, sent) => {   // into an album, or (0.28.1) another folder: they leave this folder (a move)
            const went = sent ? sent.items : moving, name = sent ? `"${sent.folder.p.split('/').pop()}"` : albumName(to);
            if (me && went.length && !(sent && sent.folder.id === me.id)) {
              try { await F.remove(me.id, path, went.map((x) => x.sha256)); if (!sent) toast(`${went.length.toLocaleString()} moved to ${name}`); }
              catch (er) {   // 0.29.0 no internet: they leave this folder when there is
                if (F.noNet(er) && moves.add({ to: null, from: { folder: { id: me.id, p: path } }, items: went })) { runner.moved(); toast(`${went.length.toLocaleString()} moved to ${name}. They leave this folder ${runner.waitWords()}`); }
                else toast(`Not taken out of this folder: ${er.message || er}`);
              }
            }
            stopPicking(); if (!(sent && !went.length)) await refresh();
          },
          onVault: () => stopPicking(),
        });
      }
      else if (b.id === 'fnew') {
        const n = await askText({ title: 'New folder', label: path ? `A folder inside "${name}".` : 'Its name - like "Grandkids" or "Beach 2026".', ok: 'Make folder' });
        if (n) { const p = path ? `${path}/${n}` : n, had = await F.find(p); if (had) toast(`"${had.p.split('/').pop()}" is there already`); else { await F.create(p); toast(`Made "${F.cleanPath(n)}"`); } await refresh(); }
      } else if (b.id === 'fren') {   // 0.36.0 one sheet: its name and where it goes (a folder with folders inside saves each of them)
        if (!(await readyToMove())) return;
        const r = await renameSheet([{ name, path }], upOf(path));
        if (r) {
          if (r.later) { toast(r.later); ctx.go(hashOf(upOf(path))); return; }
          if (r.moves.length) { toast(movedWords(r.moves, r.to)); ctx.go(hashOf(r.moves[0].to)); }
        }
      } else if (b.id === 'fdel') {
        const inside = all.filter((f) => f.p.startsWith(path + '/')).length;
        openSheet({ icon: 'folder', title: `Delete "${name}"?`, body: `${inside ? `It and the ${inside} ${inside === 1 ? 'folder' : 'folders'} inside it go away` : 'The folder goes away'} - here, on the web and on your PC. Every photo stays in Photo Hub and in your PC's dated folders.`,
          actions: [{ label: 'Delete folder', primary: true, onClick: async () => { const m = await ensureMe(); await F.removeFolder(m.id, path); toast(`Deleted "${name}" - the photos are still in Photo Hub`); ctx.go(hashOf(path.split('/').slice(0, -1).join('/'))); } }, { label: 'Keep it' }] });
      } else if (b.id === 'fout' && picked.size) {
        await F.remove(me.id, path, [...picked]);
        toast(`${picked.size} taken out of "${name}" - the photos stay in Photo Hub`);
        picked.clear(); picking = false; await refresh();
      } else if (b.id === 'fmove' && picked.size) {
        const to = await pickFolder(await F.choices(), { exclude: path });
        if (!to) return;
        if (to.id === me.id) { toast(`Already in "${name}"`); return; }   // 0.28.1 this folder's own name typed under New folder
        const moving = items.filter((x) => picked.has(x.sha256));
        toast('Moving...');
        try {
          await F.add(to.id, to.p, moving);
          await F.remove(me.id, path, moving.map((x) => x.sha256));
        } catch (er) {   // 0.29.0 no internet, or it went away halfway: the move is kept and finishes by itself
          if (!F.noNet(er) || !moves.add({ to, from: { folder: { id: me.id, p: path } }, items: moving })) throw er;
          runner.moved(); toast(folderWords(to.p.split('/').pop(), 0, moving.length)); stopPicking(); return;
        }
        toast(`${moving.length} moved to "${to.p.split('/').pop()}"`);
        picked.clear(); picking = false; await refresh();
      }
    } catch (er) { toast(F.noNet(er) ? 'No internet - try again when it is back' : (er.message || String(er))); }   // 0.36.0 never "Failed to fetch"
  });
  const stopF = F.onChange(() => { if (alive && !document.querySelector('.sheet-backdrop')) refresh(); });
  const stopR = rough.onChange(lineUp), stopL = F.onListed(lineUp), stopM = moves.onChange(() => { if (alive) drawComing(); });
  const stopW = F.onMovesChange(() => { if (alive) drawWait(); });   // 0.36.0
  return () => { alive = false; thumbs.stop(); stopF(); stopR(); stopL(); stopM(); stopW(); };
}
