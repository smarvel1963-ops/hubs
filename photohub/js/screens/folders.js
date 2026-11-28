// folders.js - C:\MarvelApps\photohub\www\js\screens\folders.js
// FOLDERS (11/28, Scott: "the d drive needs to match cloud and both need matching folders as i fix all of them into right places" ->
// "phone and d drive"). The same folders as the PC's D:\PhotoHub\Folders - the old OneDrive / Google Photos / Dropbox folders came along
// with their names. Sort here or in File Explorer on the PC: the other follows (the PC helper, every 10 minutes while it runs).
//   #folders            the top folders            #folders?p=Trips/2018%20cruise   one folder: the folders inside it + its photos
// New folder / Rename / Delete folder; Select photos -> Move to... (another folder) or Take out. A folder is a list: taking a photo out or
// deleting a folder never deletes the photo (it stays in Photo Hub's cloud and in the PC's dated folders). Photos show from the cloud.

import { icons } from '../icons.js';
import { esc, askText, openSheet } from '../ui.js';
import * as account from '../lib/account.js';
import * as F from '../lib/folders.js';
import { cloudThumbUrl } from '../lib/cloud-images.js';
import { openViewer } from './photos.js';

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

/** A list of every folder to choose one (or make a new one). -> { id, p } or null. exclude = the folder you are in. */
export function pickFolder(all, { title = 'Move to which folder?', exclude = '' } = {}) {
  return new Promise((done) => {
    const back = document.createElement('div');
    back.className = 'sheet-backdrop';
    back.innerHTML = `<div class="sheet fpick-sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grab"></div><h2>${esc(title)}</h2>
      <input class="fpick-q" type="search" placeholder="Find a folder" aria-label="Find a folder">
      <div class="fpick" role="list"></div>
      <button class="primary-btn" data-new>${icons.plus} New folder</button><button class="ghost-btn" data-x>Cancel</button></div>`;
    document.body.appendChild(back);
    const box = back.querySelector('.fpick'), q = back.querySelector('.fpick-q');
    const L = all.filter((f) => f.p !== exclude).sort((a, b) => a.p.localeCompare(b.p, undefined, { numeric: true, sensitivity: 'base' }));
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      const M = s ? L.filter((f) => f.p.toLowerCase().includes(s)) : L;
      box.innerHTML = M.slice(0, 300).map((f) => `<button class="sm-row" role="listitem" data-id="${esc(f.id)}">${icons.folder}<span>${esc(f.p.replace(/\//g, ' › '))}</span></button>`).join('')
        + (M.length > 300 ? `<div class="note">${(M.length - 300).toLocaleString()} more - type to find one</div>` : '') + (M.length ? '' : '<div class="note">No folder has that in its name.</div>');
    };
    draw();
    q.addEventListener('input', draw);
    const end = (v) => { back.remove(); done(v); };
    back.addEventListener('click', async (e) => {
      if (e.target === back || e.target.closest('[data-x]')) return end(null);
      const r = e.target.closest('[data-id]');
      if (r) return end(L.find((f) => f.id === r.dataset.id) || null);
      if (e.target.closest('[data-new]')) {
        back.remove();
        const n = await askText({ title: 'New folder', label: 'Its name - like "Grandkids" or "Trips/Beach 2026" (a / makes it a folder inside another).', ok: 'Make folder' });
        if (!n) return done(null);
        try { const id = await F.create(n); done({ id, p: F.cleanPath(n) }); } catch (er) { toast(er.message || String(er)); done(null); }
      }
    });
    setTimeout(() => q.focus(), 50);
  });
}

export async function render(root, params, ctx) {
  let alive = true, shown = PAGE, picking = false;
  const path = F.cleanPath(params.p || '');
  const picked = new Set();
  const name = path ? path.split('/').pop() : 'Folders';
  root.innerHTML = `<div class="screen folders">
    <div class="subbar">${path ? `<button class="icon-btn" data-go="${esc(hashOf(path.split('/').slice(0, -1).join('/')))}" aria-label="Up one folder">${icons.back}</button>` : ''}<h1>${esc(name)}</h1><span class="count" id="fcount"></span></div>
    ${path ? `<div class="crumbs">${['Folders', ...path.split('/')].map((s, i, a) => i === a.length - 1 ? `<b>${esc(s)}</b>` : `<button data-go="${esc(hashOf(a.slice(1, i + 1).join('/')))}">${esc(s)}</button>`).join(' › ')}</div>`
      : '<p class="note">The same folders as your PC\'s D:\\PhotoHub\\Folders. Sort here or in File Explorer on the PC - the other follows.</p>'}
    <div class="frow"><button class="pill-btn" id="fnew">${icons.plus} New folder</button>${path ? `<button class="pill-btn" id="fren">Rename</button><button class="pill-btn" id="fdel">Delete folder</button>` : ''}<button class="pill-btn" id="fsel" hidden>${icons.check} Select</button></div>
    <div class="album-grid" id="subs"><div class="loading">Reading your folders...</div></div>
    <div class="section-title" id="ptitle" hidden>Photos</div>
    <div class="grid" id="grid"></div>
    <button class="ghost-btn" id="fmore" hidden>Show more</button>
    <div class="selbar" id="selbar" hidden><b id="seln">0 picked</b><span style="flex:1"></span><button class="primary-btn" id="fmove">Move to...</button><button class="pill-btn" id="fout">Take out</button><button class="pill-btn" id="fdone">Done</button></div>
  </div>`;
  const $ = (s) => root.querySelector(s);
  try { await account.init(); } catch (e) { /* no sign-in on this build */ }
  if (!account.available() || !account.current()) {
    $('#subs').innerHTML = `<div class="empty"><div class="ico">${icons.folder}</div><b>Sign in to see your folders</b>Your folders live in your cloud backup, so they are the same on every phone and on your PC.<button class="primary-btn" data-go="#storage">Go to Cloud</button></div>`;
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) ctx.go(b.dataset.go); });
    return () => { alive = false; };
  }

  let all = [], me = null, doc = null, items = [];
  async function load(fresh) {
    all = await F.list(fresh);
    me = all.find((f) => f.p === path) || null;
    doc = me ? (await F.get(me.id)).doc : null;
    items = doc ? F.members(doc).map((sha) => { const m = doc.meta[sha] || {}; return { cloud: true, id: sha, sha256: sha, type: m.v ? 'video' : 'image', name: m.n || '', date: m.d || 0 }; })
      .sort((a, b) => (b.date || 0) - (a.date || 0)) : [];
  }
  function drawSubs() {
    const subs = F.children(all, path);
    $('#subs').innerHTML = subs.length ? subs.map((s) => `<button class="album-card" data-go="${esc(hashOf(s.path))}"><span class="ph">${icons.folder}</span>
      <span class="meta"><b>${esc(s.name)}</b><span>${[s.k ? count(s.k) : '', s.sub ? `${s.sub} ${s.sub === 1 ? 'folder' : 'folders'}` : ''].filter(Boolean).join(' · ') || 'Empty'}</span></span></button>`).join('')
      : path ? '' : `<div class="note">No folders yet. Make one here, or make one in D:\\PhotoHub\\Folders on your PC.</div>`;
  }
  function drawGrid() {
    $('#fcount').textContent = items.length ? count(items.length) : '';
    $('#ptitle').hidden = !items.length;
    $('#fsel').hidden = !items.length;
    const L = items.slice(0, shown);
    $('#grid').innerHTML = L.map((it) => `<button class="cell ${picked.has(it.sha256) ? 'sel' : ''}" data-sha="${it.sha256}" aria-label="${esc(it.name || 'Photo')}">${it.type === 'video' ? `<span class="dur">${icons.play}</span>` : ''}</button>`).join('');
    $('#fmore').hidden = items.length <= shown;
    $('#fmore').textContent = `Show more (${(items.length - shown).toLocaleString()} left)`;
    for (const it of L) cloudThumbUrl(it).then((url) => {
      const c = alive && url && root.querySelector(`.cell[data-sha="${it.sha256}"]`);
      if (c && !c.querySelector('img')) c.insertAdjacentHTML('afterbegin', `<img alt="" class="ready" src="${esc(url)}">`);
    });
  }
  function drawSel() {
    $('#selbar').hidden = !picking;
    $('#seln').textContent = `${picked.size} picked`;
    for (const c of root.querySelectorAll('.cell')) c.classList.toggle('sel', picked.has(c.dataset.sha));
  }
  async function refresh(fresh = true) {
    try { await load(fresh); } catch (e) { $('#subs').innerHTML = `<div class="note">${esc(e.message || e)}</div>`; return; }
    if (!alive) return;
    if (path && !me && !F.children(all, path).length) { $('#subs').innerHTML = '<div class="note">This folder is not there any more.</div>'; $('#grid').innerHTML = ''; return; }
    drawSubs(); drawGrid(); drawSel();
  }
  await refresh(false);
  const ensureMe = async () => { if (!me) { const id = await F.create(path); me = { id, p: path }; } return me; };

  root.addEventListener('click', async (e) => {
    const go = e.target.closest('[data-go]');
    if (go) { ctx.go(go.dataset.go); return; }
    const cell = e.target.closest('.cell[data-sha]');
    if (cell) {
      if (picking) { picked.has(cell.dataset.sha) ? picked.delete(cell.dataset.sha) : picked.add(cell.dataset.sha); drawSel(); return; }
      const it = items.find((x) => x.sha256 === cell.dataset.sha);
      openViewer(it, { items: () => items.slice(0, shown), hasMore: () => items.length > shown, more: () => { shown += PAGE; drawGrid(); } });
      return;
    }
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.id === 'fmore') { shown += PAGE; drawGrid(); drawSel(); }
      else if (b.id === 'fsel') { picking = true; drawSel(); }
      else if (b.id === 'fdone') { picking = false; picked.clear(); drawSel(); }
      else if (b.id === 'fnew') {
        const n = await askText({ title: 'New folder', label: path ? `A folder inside "${name}".` : 'Its name - like "Grandkids" or "Beach 2026".', ok: 'Make folder' });
        if (n) { await F.create(path ? `${path}/${n}` : n); toast(`Made "${F.cleanPath(n)}"`); await refresh(); }
      } else if (b.id === 'fren') {
        const n = await askText({ title: 'Rename folder', label: 'Its new name (the same change happens on your PC).', value: name, ok: 'Rename' });
        if (n && F.cleanPath(n) !== name) {
          toast('Renaming...');   // a folder with folders inside saves each of them
          const m = await ensureMe();
          const np = await F.rename(m.id, path, [...path.split('/').slice(0, -1), F.cleanPath(n)].join('/'));
          ctx.go(hashOf(np));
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
        const to = await pickFolder(await F.list(true), { exclude: path });
        if (!to) return;
        const moving = items.filter((x) => picked.has(x.sha256));
        toast('Moving...');
        await F.add(to.id, to.p, moving);
        await F.remove(me.id, path, moving.map((x) => x.sha256));
        toast(`${moving.length} moved to "${to.p.split('/').pop()}"`);
        picked.clear(); picking = false; await refresh();
      }
    } catch (er) { toast(er.message || String(er)); }
  });
  const stopF = F.onChange(() => { if (alive && !document.querySelector('.sheet-backdrop')) refresh(); });
  return () => { alive = false; stopF(); };
}
