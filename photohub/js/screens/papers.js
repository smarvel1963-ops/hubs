// papers.js - C:\MarvelApps\photohub\www\js\screens\papers.js
// PAPERS AND FILES (#papers, 0.21.0, Scott 12/12), opened from the Organizer. The person picks ONE folder with Android's own picker; Photo Hub
// looks at the files lying loose in it, suggests a folder for each from its name, its kind and the words in it (lib/paper-rules.js, read on
// the phone), and says why. NOTHING moves until OK, Undo puts the last OK back, and nothing is ever deleted or sent anywhere.

import { icons } from '../icons.js';
import { esc, askText, openSheet } from '../ui.js';
import { formatBytes, formatCount } from '../lib/timeline.js';
import * as papers from '../native/papers.js';
import { suggest, FOLDERS, extOf, norm } from '../lib/paper-rules.js';
import { note } from './photos.js';

const BATCH = 2, SHOW = 60;
const files = (n) => `${formatCount(n)} ${n === 1 ? 'file' : 'files'}`;

export async function render(root, params, ctx) {
  let alive = true, busy = false, st = { uri: '', name: '', ok: false }, all = [], folders = [], more = false, reading = 0, find = '', turn = 0;   // turn: only the newest look at the folder goes on
  const tick = new Map(), place = new Map(), shown = new Map();   // file id -> ticked by hand / a folder picked by hand; group -> how many are drawn
  root.innerHTML = `<div class="screen papers">
    <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>Papers &amp; Files</h1></div>
    <div id="undoBar"></div><div id="body"><div class="loading">Looking...</div></div></div>`;
  const $ = (s) => root.querySelector(s);
  $('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#organize')));

  // the last OK, as the phone remembers it (it is still there after the app was closed)
  const paintUndo = () => { const u = st.undo || { count: 0, folders: [] }; $('#undoBar').innerHTML = u.count ? `<div class="banner org-undo"><span style="flex:1">${esc(`${files(u.count)} put in ${u.folders.length > 2 ? `${u.folders.length} folders` : u.folders.join(' and ')}.`)}</span><button data-undo ${busy ? 'disabled' : ''}>Undo</button></div>` : ''; };
  /** One thing at a time: a second tap on OK or Undo does nothing while files are on their way, and the reading stops first. */
  async function only(job) { if (busy) return; busy = true; turn++; for (const b of root.querySelectorAll('[data-ok], #okAll, [data-undo], #other, #bring, #letGo')) b.disabled = true; try { await job(); } finally { busy = false; } if (alive) await refresh(); }
  function start() {
    $('#body').innerHTML = `<section class="card pp-start"><div class="ico">${icons.doc || icons.folder}</div><b>${st.uri ? 'Pick the folder again' : 'Sort your papers, PDFs and downloads'}</b>
      <p>${st.uri ? `Android no longer lets Photo Hub see "${esc(st.name)}".` : 'Pick the folder they are in. Photo Hub suggests a folder for each one - receipts, bills, medical, car, home - and you say OK.'}</p>
      <button class="primary-btn" id="pick">Pick a folder</button></section>
      <p class="note">Photo Hub sees only the folder you pick, no other files on your phone. They are read on your phone, what it reads is never sent anywhere, and nothing is deleted. Pictures and videos in the folder are backed up like your others when backup is on; PDFs and other files are not.</p>
      <p class="note">Android does not let an app have your whole Download folder. Pick your Documents folder (or make one), then bring files in from Downloads.</p>`;
  }
  /** The files by the folder they would go to; those with no idea come last. */
  function groups() {
    const by = new Map(), words = norm(find).split(' ').filter(Boolean);
    for (const f of all) {
      if (words.length && !words.every((w) => f.hay.includes(w))) continue;
      const own = place.get(f.id), s = own ? { folder: own, sure: true, why: 'You picked this folder' } : f.s;
      const key = s ? s.folder : '';
      if (!by.has(key)) by.set(key, []);
      by.get(key).push({ ...f, s });
    }
    return [...by.entries()].map(([folder, l]) => ({ folder, l })).sort((a, b) => (!a.folder) - (!b.folder) || b.l.length - a.l.length || a.folder.localeCompare(b.folder));
  }
  const on = (f) => !!f.s && !f.stays && (tick.has(f.id) ? tick.get(f.id) : f.s.sure);
  function draw() {
    if (!st.ok) { start(); return; }
    const gs = groups(), ticked = gs.reduce((a, g) => a + g.l.filter(on).length, 0), known = new Set(folders.map((x) => x.toLowerCase()));
    const focus = document.activeElement && document.activeElement.id === 'ppFind' ? document.activeElement.selectionStart : -1;
    $('#body').innerHTML = `<section class="card org-top"><b>${all.length ? `${files(all.length)} to sort in "${esc(st.name)}"` : `No loose files in "${esc(st.name)}"`}</b>
        <span>${reading ? `Reading them on your phone... ${formatCount(reading)} left` : all.length ? 'Nothing moves until you tap OK, and you can undo it.' : 'Files that are in a folder already are left alone.'}</span>
        <div class="org-links"><button class="pill-btn" id="bring">Bring files in</button><button class="pill-btn" id="other">Other folder</button></div></section>
      ${all.length > 3 || find ? `<input class="text-in" id="ppFind" type="search" placeholder="Find a paper: a name or a word in it" value="${esc(find)}" autocomplete="off">` : ''}
      ${ticked ? `<div class="org-all"><button class="primary-btn" id="okAll">OK for the ${files(ticked)} ticked</button></div>` : ''}
      ${gs.map((g) => { const n = shown.get(g.folder) || SHOW, some = g.l.slice(0, n), t = g.l.filter(on).length;
        return `<section class="card pp-group" data-f="${esc(g.folder)}"><div class="org-h"><span class="ico">${g.folder ? icons.folder : icons.info}</span><span class="txt"><b>${g.folder ? esc(g.folder) : 'No idea yet'}</b><span>${files(g.l.length)}${g.folder && !known.has(g.folder.toLowerCase()) ? ' · a new folder' : ''}</span></span>
          ${g.folder ? `<button class="pill-btn" data-ok ${t ? '' : 'disabled'}>${t ? `OK (${formatCount(t)})` : 'OK'}</button>` : ''}</div>
          ${some.map((f) => `<div class="pp-file ${on(f) ? 'on' : ''}" data-id="${esc(f.id)}">${f.s && !f.stays ? `<button class="org-tick" data-tick aria-pressed="${on(f)}" aria-label="Tick ${esc(f.name)}">${icons.check}</button>` : '<span class="org-tick none"></span>'}
            <button class="pp-name" data-open><b>${esc(f.name)}</b><span>${esc([(extOf(f.name) || 'file').toUpperCase(), formatBytes(f.size), f.stays ? 'This place does not let files be moved' : f.s ? f.s.why : f.text === null && !reading ? 'It could not be read yet, and its name says too little' : 'Its name and words say too little'].join(' · '))}</span></button>
            ${f.stays ? '' : `<button class="icon-btn" data-else aria-label="Another folder for ${esc(f.name)}">${icons.edit || icons.folder}</button>`}</div>`).join('')}
          ${g.l.length > n ? `<button class="ghost-btn" data-more>Show more (${formatCount(g.l.length - n)} left)</button>` : ''}</section>`; }).join('')}
      ${find && !gs.length ? '<p class="note">No paper here has those words.</p>' : ''}${more ? '<p class="note">Only the first 2,000 files are shown. The others come up after you sort these.</p>' : ''}
      <button class="ghost-btn" id="letGo">Stop using this folder</button>`;
    const i = $('#ppFind'); if (i && focus >= 0) { i.focus(); i.setSelectionRange(focus, focus); }
  }
  const judge = (f) => { f.s = suggest({ name: f.name, text: f.text || '' }); f.hay = norm(`${f.name} ${f.text || ''}`); return f; };
  async function load() {
    const my = ++turn, r = await papers.list(), going = () => alive && my === turn && st.ok;
    if (!going()) return;
    all = r.files.map(judge); folders = r.folders; more = r.more;
    st = await papers.status(); if (!going()) return; paintUndo();      // files that were still on their way when this screen opened are in now
    const todo = all.filter((f) => f.text === null || f.text === undefined);
    reading = todo.length; draw();
    for (let i = 0; i < todo.length && going(); i += BATCH) {
      const some = todo.slice(i, i + BATCH), t = await papers.read(some.map((f) => f.id)).catch(() => ({}));
      for (const f of some) { f.text = typeof t[f.id] === 'string' ? t[f.id] : null; judge(f); }
      if (!going()) return;
      reading = Math.max(0, todo.length - i - BATCH);
      draw();
    }
  }
  async function refresh() {
    st = await papers.status();
    if (!alive) return;
    paintUndo();
    if (!st.ok) { draw(); return; }
    await load().catch((e) => { if (!alive) return; if (e && e.code === 'NO_ACCESS') { st.ok = false; draw(); } else $('#body').innerHTML = `<p class="note">Could not look in this folder: ${esc(e && e.message)}</p><button class="ghost-btn" id="other">Other folder</button> <button class="ghost-btn" id="letGo">Stop using this folder</button>`; });
  }
  const putAll = (list) => list.length && only(async () => {
    const r = await papers.move(list.map((f) => ({ id: f.id, folder: f.s.folder }))).catch((e) => ({ moved: [], failed: list.map((f) => ({ id: f.id, why: e && e.message })) }));
    if (r.failed.length) note(`${files(r.failed.length)} stayed where ${r.failed.length === 1 ? 'it was' : 'they were'}: ${r.failed[0].why || 'Android said no'}`);
    window.scrollTo(0, 0);
  });
  /** Another folder for one file: the suggested ones and the ones that are there, or a new name. */
  function elsewhere(f) {
    const l = [...new Set([...folders, ...FOLDERS])].sort((a, b) => a.localeCompare(b));
    const close = openSheet({ icon: 'folder', title: 'Put it in', body: f.name, actions: [{ label: 'A new folder', primary: true, onClick: () => askText({ title: 'Name the folder', ok: 'Use it', maxLength: 40 }).then((x) => { if (x && x.trim()) { place.set(f.id, x.trim()); tick.set(f.id, true); draw(); } }) }, { label: 'Close' }] });
    const box = document.querySelector('.sheet'); if (!box) return;
    const d = document.createElement('div'); d.className = 'pp-pick';
    d.innerHTML = l.map((x) => `<button class="chip" data-f="${esc(x)}">${esc(x)}</button>`).join('');
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (!b) return; place.set(f.id, b.dataset.f); tick.set(f.id, true); close(); draw(); });
    box.insertBefore(d, box.querySelector('.actions'));
  }
  root.addEventListener('input', (e) => { if (e.target.id === 'ppFind') { find = e.target.value; draw(); } });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-undo')) { only(async () => { const r = await papers.back().catch((x) => ({ moved: [], failed: [{ why: x && x.message }] })); note(r.failed.length ? `${files(r.failed.length)} could not be put back: ${r.failed[0].why || 'Android said no'}` : `Undone - everything is back where it was${(r.moved || []).some((m) => m.now && m.now !== m.name) ? '. A file with the same name is there now, so one got a number in its name' : ''}`); }); return; }
    if (b.id === 'pick' || b.id === 'other') { only(async () => { const r = await papers.pick().catch((x) => { note(x && x.message); return null; }); if (r && !r.cancelled) { find = ''; tick.clear(); place.clear(); } }); return; }
    if (b.id === 'bring') { only(async () => { const r = await papers.bring().catch((x) => { note(x && x.message); return null; }); if (r && !r.cancelled) { note(`${files(r.added)} brought in - the originals stay where they are${r.failed ? `. ${files(r.failed)} could not be read` : ''}`); } }); return; }
    if (b.id === 'letGo') { openSheet({ icon: 'folder', title: `Stop using "${st.name}"?`, body: 'Your files stay as they are. Photo Hub forgets the folder and what it read in it.', actions: [{ label: 'Stop using it', primary: true, onClick: () => only(async () => { find = ''; tick.clear(); place.clear(); await papers.forget(); }) }, { label: 'Keep' }] }); return; }
    if (b.id === 'okAll') { b.disabled = true; putAll(groups().flatMap((g) => g.l.filter(on))); return; }
    const g = e.target.closest('.pp-group'); if (!g) return;
    if (b.hasAttribute('data-ok')) { b.disabled = true; putAll(groups().find((x) => x.folder === g.dataset.f).l.filter(on)); return; }
    if (b.hasAttribute('data-more')) { shown.set(g.dataset.f, (shown.get(g.dataset.f) || SHOW) + SHOW); draw(); return; }
    const row = e.target.closest('.pp-file'), f = row && groups().flatMap((x) => x.l).find((x) => x.id === row.dataset.id); if (!f) return;
    if (b.hasAttribute('data-tick')) { tick.set(f.id, !on(f)); draw(); return; }
    if (b.hasAttribute('data-open')) { papers.open(f.id).catch((x) => note(x && x.message)); return; }
    if (b.hasAttribute('data-else')) elsewhere(f);
  });
  if (!papers.available()) { $('#body').innerHTML = '<p class="note">Papers &amp; Files is in the Photo Hub phone app (0.21.0 or newer). A browser can\'t sort files on your phone.</p>'; return () => { alive = false; }; }
  refresh();
  return () => { alive = false; };
}
