// sendto.js - C:\MarvelApps\photohub\www\js\screens\sendto.js
// 11/26 MANY TO THE VAULT (Scott: "When you have a lot of bunch of pictures and you highlight them it doesn't give you drop downs to send
// them all to a particular place like the vault"): the select bar's "Send to" opens this menu for every picked photo, and "Private Vault"
// now takes all of them (it used to show for one photo only). Photos kept only in the cloud or only as a small copy can't go in; the
// row says how many can, and the vault says how many were left out.
// SEND TO (11/25, Scott: "when you hold your finger on a pic a small drop down pops up for where you can send that pick"). Hold a photo
// anywhere (Photos, Gallery, Memories, Photo Inbox, Unsorted Photos) and a small menu opens right by your finger: Family, Personal Info, Cool Stuff (the home
// folders), then every album you made, "+ New album", "Private Vault" and - where you can pick several - "Select more" (what holding a
// photo did before). "Send" puts the photo in that album; the photo itself stays where it is on the phone, and the album follows you to
// the cloud, the web and your PC when Cloud Backup is on. The Inbox's and Unsorted Photos' "Send all" use the same menu for a whole group.

import { icons } from '../icons.js';
import { esc, askText } from '../ui.js';
import { myAlbums, hasFullFile } from '../native/media-library.js';
import { HOME_FOLDERS, ensureAlbum, addManyToAlbum, albumName, createAlbum, isHomeFolder, albumsWith, lastAddFull, NO_ROOM, dropNew } from '../lib/mine.js';
import { pending as vaultPending } from './vault.js';
import { noteSend, rank } from '../lib/send-use.js';   // 11/27 places ranked by how often you send to them (Scott)
import { shaOf } from '../lib/album-sync.js';
import * as account from '../lib/account.js';
import * as pairs from '../lib/pairs.js';   // 0.25.0 before & after
import { openRough } from './rough.js';   // 0.26.0 about when was this?

function toast(text) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

export function closeSendMenu() { document.querySelectorAll('.send-back').forEach((n) => n.remove()); }

/**
 * Opens the menu by the point (x, y).
 * opts: { onSelectMore() - adds "Select more"; done(albumId, sent) - after photos went into an album, or into a folder (albumId null, sent =
 *        { folder: {id, p}, items: the ones that went in } - 0.28.1, so a photo can leave where it came from); onVault() - just before going to
 *        the vault with them; title - header text; exclude - path of the folder they are in now, not offered }
 */
export function sendMenu(items, at, opts = {}) {
  items = (items || []).filter(Boolean);
  if (!items.length) return null;
  closeSendMenu();
  const one = items.length === 1 ? items[0] : null;
  const inn = one ? new Set(albumsWith(one)) : new Set();
  const mine = myAlbums().filter((a) => !isHomeFolder(a.id));
  const toVault = items.filter((it) => !it.cloud && hasFullFile(it));
  const row = (id, icon, name, extra = '') => `<button class="sm-row" role="menuitem" data-a="${esc(id)}">${icons[icon] || icons.image}
      <span>${esc(name)}</span>${inn.has(id) ? `<i class="sm-in">${icons.check}</i>` : extra}</button>`;
  const back = document.createElement('div');
  back.className = 'send-back';
  back.innerHTML = `<div class="send-menu" role="menu" aria-label="Send to">
      <div class="sm-h">${esc(opts.title || (one ? 'Send to' : `Send ${items.length} to`))}</div>
      ${rank([...HOME_FOLDERS.map((f) => ({ id: f.id, icon: f.icon, name: f.name })), ...mine.map((a) => ({ id: a.id, icon: 'image', name: a.name }))])
        .map((p) => row(p.id, p.icon, p.name)).join('')}
      <div class="sm-sep"></div>
      <button class="sm-row" role="menuitem" data-new>${icons.plus}<span>New album</span></button>
      ${account.available() && account.current() ? `<button class="sm-row" role="menuitem" data-folder>${icons.folder}<span>Folder...</span></button>` : ''}
      ${toVault.length ? `<button class="sm-row" role="menuitem" data-vault>${icons.lock}<span>Private Vault${toVault.length < items.length ? ` (${toVault.length} of ${items.length})` : ''}</span></button>` : ''}
      ${items.length === 2 && !items.some((x) => x.type === 'video') ? `<button class="sm-row" role="menuitem" data-pair>${icons.copies}<span>Before &amp; after</span></button>` : ''}
      <button class="sm-row" role="menuitem" data-when>${icons.clock}<span>About when...</span></button>
      ${opts.onSelectMore ? `<button class="sm-row" role="menuitem" data-sel>${icons.check}<span>Select more</span></button>` : ''}
    </div>`;
  document.body.appendChild(back);
  const menu = back.firstElementChild;
  // right by the finger, never off the screen
  const w = menu.offsetWidth, h = menu.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
  const x = at && Number.isFinite(at.x) ? at.x : vw / 2, y = at && Number.isFinite(at.y) ? at.y : vh / 2;
  menu.style.left = `${Math.max(8, Math.min(vw - w - 8, x - w / 2))}px`;
  menu.style.top = `${y + 14 + h < vh - 8 ? y + 14 : Math.max(8, y - h - 14)}px`;

  const done = () => { back.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') done(); };
  document.addEventListener('keydown', onKey);
  const put = (id) => {
    if (isHomeFolder(id)) ensureAlbum(id);
    const n = addManyToAlbum(id, items);
    if (n) noteSend(id);
    done();
    if (lastAddFull()) { toast(NO_ROOM); return; }   // nothing was saved: the photos stay where they are
    toast(n ? (one ? `Sent to ${albumName(id)}` : `${n} sent to ${albumName(id)}`) : `Already in ${albumName(id)}`);
    if (opts.done) opts.done(id);
  };
  back.addEventListener('click', async (e) => {
    if (e.target === back) { done(); return; }
    const a = e.target.closest('[data-a]');
    if (a) { put(a.dataset.a); return; }
    if (e.target.closest('[data-new]')) {
      done();
      const n = await askText({ title: 'New album', label: 'Give it a name - like "Grandkids", "Beach 2026" or "Recipes".', ok: 'Make album' });
      if (n) { const id = createAlbum(n); const k = addManyToAlbum(id, items); if (lastAddFull()) { dropNew(id); toast(NO_ROOM); return; } if (k) noteSend(id); toast(k ? (one ? `Sent to ${albumName(id)}` : `${k} sent to ${albumName(id)}`) : `Already in ${albumName(id)}`); if (opts.done) opts.done(id); }
      return;
    }
    if (e.target.closest('[data-vault]')) {
      done();
      noteSend('vault');
      vaultPending.items = toVault; vaultPending.skipped = items.length - toVault.length;
      if (opts.onVault) opts.onVault();
      location.hash = '#vault';
      return;
    }
    if (e.target.closest('[data-folder]')) {   // 11/28 Folders - the same as the PC's D: drive (Scott: "phone and d drive")
      done();
      const sent = items.filter((it) => shaOf(it)), backed = sent.map((it) => ({ ...it, sha256: shaOf(it) }));
      if (!backed.length) { toast('A photo goes in a folder once it is backed up to your cloud - turn on Cloud Backup first'); return; }
      const F = await import('../lib/folders.js');
      const { pickFolder } = await import('./folders.js');
      try {
        const to = await pickFolder(await F.list(true), { title: one ? 'Send to which folder?' : `Send ${backed.length} to which folder?`, exclude: opts.exclude || '' });
        if (!to) return;
        const n = await F.add(to.id, to.p, backed);
        toast(`${n} sent to "${to.p.split('/').pop()}"${backed.length < items.length ? ` - ${items.length - backed.length} not backed up yet` : ''}`);
        if (opts.done) opts.done(null, { folder: to, items: sent });
      } catch (er) { toast(er.message || String(er)); }
      return;
    }
    if (e.target.closest('[data-when]')) { done(); openRough(items); return; }   // 0.26.0 a rough date for old prints
    if (e.target.closest('[data-pair]')) {   // 0.25.0 these two, with a slider between them
      done(); const p = pairs.add(items[0], items[1]);
      if (p) location.hash = `#pairs?id=${encodeURIComponent(p.id)}`; else toast(pairs.why() === 'full' ? 'No room for another pair - take one apart first' : 'Pick two different photos');
      return;
    }
    if (e.target.closest('[data-sel]')) { done(); opts.onSelectMore(); }
  });
  back.addEventListener('contextmenu', (e) => e.preventDefault());
  return back;
}

/**
 * Hold-to-send for a grid of photo cells (Gallery, Memories): hold ~0.45 s (or right-click on a PC) and the menu opens; the tap that
 * ends the hold does not open the photo. opts.onSelectMore(cell) adds "Select more"; opts.onHold(cell) -> true takes the hold instead.
 */
export function holdToSend(container, selector, itemOf, opts = {}) {
  let t = null, at = null, fired = false;
  const cancel = () => { clearTimeout(t); t = null; };
  const fire = (cell, x, y) => {
    fired = true;
    try { navigator.vibrate && navigator.vibrate(15); } catch (e) { /* no buzz */ }
    // 0.9.0: a grid that picks several (Gallery) - while picking, holding picks (opts.onHold returns true); "Select more" knows the photo
    if (opts.onHold && opts.onHold(cell)) return;
    sendMenu([itemOf(cell)], { x, y }, { ...opts, onSelectMore: opts.onSelectMore ? () => opts.onSelectMore(cell) : undefined });
  };
  container.addEventListener('pointerdown', (e) => {
    const cell = e.target.closest(selector);
    if (!cell || (e.pointerType === 'mouse' && e.button !== 0)) return;
    fired = false; at = [e.clientX, e.clientY];
    cancel();
    t = setTimeout(() => { t = null; fire(cell, at[0], at[1]); }, 450);
  });
  container.addEventListener('pointermove', (e) => { if (t && at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 10) cancel(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) container.addEventListener(ev, cancel);
  container.addEventListener('contextmenu', (e) => {
    const cell = e.target.closest(selector);
    if (!cell) return;
    e.preventDefault();
    if (t) { cancel(); fire(cell, e.clientX, e.clientY); } else if (!fired) fire(cell, e.clientX, e.clientY);
  });
  // capture: runs before the grid's own click (which would open the photo)
  container.addEventListener('click', (e) => { if (fired && e.target.closest(selector)) { fired = false; e.stopPropagation(); e.preventDefault(); } }, true);
}
