// delete.js - C:\MarvelApps\photohub\www\js\lib\delete.js
// DELETE (Scott 11/29: "not easy to delete one"): one photo from the viewer, or every picked photo from a select bar - always after
// this sheet says what happens, and never more than what was picked.
//   - On this phone: it goes to the phone's trash. Android asks first, and Clean Up -> Recently cleaned brings it back for 30 days.
//   - In your cloud backup: its copy is removed too (the cloud keeps it 30 days, then it is gone for good).
//   - It leaves every album and the folder you are in (other folders show it until the PC helper's next pass).
//   - Photos picked from a computer (the web version) stay on that computer; only their cloud copy can go.
// If Android's question is answered No, nothing is removed anywhere.
// 12/05 PHONE ONLY (Scott "Yes, build them" - the blueprint's "Delete Everywhere vs Remove Local Copy"): a second choice on the same sheet
// when you are signed in. The photo leaves THIS PHONE only - its cloud copy, its albums and folders stay - and only after Photo Hub has
// checked, right then, that it was backed up, the file is unchanged and the cloud holds the same size (CleanupCore.checkPhoneOnly). A photo
// that fails the check stays on the phone and the toast says why. Android asks first; Clean Up -> Recently cleaned brings it back 30 days.

import { openSheet } from '../ui.js';
import * as account from './account.js';
import { cloudCall } from '../backup/cloud-target.js';
import { forget, back as unforget } from './cloud-images.js';   // 0.18.0 the small copy kept on this phone goes too, and none is sent again
import { shaOf } from './album-sync.js';
import * as mine from './mine.js';
import * as cleanup from '../native/cleanup.js';
import * as F from './folders.js';
import { formatCount } from './timeline.js';
import * as marks from './backup-marks.js';
import * as cloudList from './cloud-list.js';
import { lookAgain } from './library.js';   // 0.32.0

const SHA = /^[0-9a-f]{64}$/;
const onPhone = (i) => !!i && !i.cloud && !i.web;
const told = async (p) => { const r = await p; if (r) lookAgain(); return r; };   // the library looks at the phone again

/** Shows the sheet; resolves { phone, cloud, gone: [items] } once deleted, or null when kept / Android said No.
 *  folder = { id, p } when deleting from inside a folder (the photos leave it). */
export function askDelete(items, { folder = null } = {}) {
  items = (items || []).filter(Boolean);
  if (!items.length) return Promise.resolve(null);
  const phone = items.filter(onPhone), web = items.filter((i) => i.web);
  const signedIn = account.available() && !!account.current();
  const own = new Map();   // a cloud copy's SHA-256 -> the phone photo it is of
  const shas = signedIn ? [...new Set(items.map((i) => { const s = shaOf(i); if (onPhone(i) && s) own.set(s, String(i.id)); return s; }).filter((s) => SHA.test(s || '')))] : [];
  const n = items.length, one = n === 1;
  // 0.19.0 (review 12/12): the cloud's photos are in the same list now, so a copy that would pop up after the delete is named here. The copy
  // the hourly backup sent goes too (the app's own backup may not know it yet), and so does a version from before the photo was edited. A
  // file that only looks the same (name and size) never does.
  const older = [], twins = [];
  if (signedIn && phone.length) {
    const ids = new Map(phone.map((i) => [String(i.id), i])), up = new Set(own.values());
    for (const [id, ver, sha] of marks.rows()) {
      const it = ids.get(String(id));
      if (!it || own.has(sha) || !SHA.test(sha)) continue;
      const there = cloudList.ready() ? cloudList.find(sha) : null, same = Math.round((Number(it.dateModified) || 0) / 1000) === ver;
      if (cloudList.ready() && !there) continue;
      // an earlier version only when the cloud's list says it has this photo's name: Android may give an old number to another photo one day
      if (!same && !(there && String(there.name || '').toLowerCase() === String(it.name || '').toLowerCase())) continue;
      up.add(String(id)); own.set(sha, String(id)); shas.push(sha);
      if (!same) older.push(sha);
    }
    const alike = new Set(phone.filter((i) => !up.has(String(i.id)) && i.size > 0 && i.name).map((i) => `${i.size}|${i.name}`));
    if (alike.size) for (const c of cloudList.peek()) if (alike.has(`${c.size}|${c.name}`) && !shas.includes(c.sha256)) twins.push(c);
  }
  const current = shas.length - older.length;
  const list = [
    phone.length ? (cleanup.available() ? `On this phone ${one ? 'it goes' : `${formatCount(phone.length)} go`} to the trash. Android asks you first, and Clean Up › Recently cleaned brings ${one ? 'it' : 'them'} back for 30 days.`
      : 'This copy of Photo Hub can\'t take photos off the phone yet - update Photo Hub from Google Play.') : '',
    current ? `${one ? 'Its cloud backup copy is' : `${formatCount(current)} cloud backup ${current === 1 ? 'copy is' : 'copies are'}`} removed too - kept 30 days, then gone for good.` : '',
    older.length ? `${older.length === 1 ? 'An earlier version (from before it was edited) is' : `${formatCount(older.length)} earlier versions (from before they were edited) are`} in your cloud too, and ${older.length === 1 ? 'goes' : 'go'} with ${one ? 'it' : 'them'}.` : '',
    twins.length ? `${twins.length === 1 ? 'A copy' : `${formatCount(twins.length)} copies`} with the same name and size, sent from another device, ${twins.length === 1 ? 'stays' : 'stay'} in your cloud. You can delete ${twins.length === 1 ? 'it' : 'them'} after this.` : '',
    `${one ? 'It leaves' : 'They leave'} your albums${folder ? ` and "${folder.p.split('/').pop()}"` : ''}.`,
    web.length ? `${one ? 'A photo' : 'Photos'} picked from this computer stay on the computer.` : '',
  ].filter(Boolean);
  const blocked = phone.length && !cleanup.available();
  const phoneOnly = !blocked && phone.length > 0 && signedIn && typeof cleanup.verifyPhoneOnly === 'function';
  if (phoneOnly) list.push(`Phone only: ${one ? 'it leaves' : 'they leave'} this phone but ${one ? 'stays' : 'stay'} in your cloud backup, albums and folders - once Photo Hub has checked the cloud holds the same photo.`);
  return new Promise((done) => {
    openSheet({ icon: 'trash', title: one ? 'Delete this photo?' : `Delete ${formatCount(n)} photos?`, list,
      actions: blocked ? [{ label: 'OK', primary: true, onClick: () => done(null) }]
        : [{ label: phoneOnly ? (one ? 'Delete everywhere' : `Delete ${formatCount(n)} everywhere`) : (one ? 'Delete' : `Delete ${formatCount(n)}`), primary: true, onClick: async () => done(await told(run(items, phone, shas, folder, own))) },
          ...(phoneOnly ? [{ label: one ? 'Phone only - keep it in the cloud' : `Phone only - keep ${phone.length === 1 ? 'it' : 'them'} in the cloud`, onClick: async () => done(await told(runPhoneOnly(phone))) }] : []),
          { label: 'Keep', onClick: () => done(null) }] });
    // a tap outside the sheet keeps the photos (openSheet just closes): resolve null when the sheet goes away without an answer
    const all = document.querySelectorAll('.sheet-backdrop'), back = all[all.length - 1];
    if (back) back.addEventListener('click', (e) => { if (e.target === back) done(null); });
  });
}

async function run(items, phone, shas, folder, own) {
  try {
    let kept = 0;
    if (phone.length) {
      let moved = 0;
      for (let i = 0; i < phone.length; i += 500) {   // the phone takes at most 500 in one question
        const batch = phone.slice(i, i + 500);
        const r = await cleanup.trashChosen(batch.map((x) => String(x.id)));
        if (!r || !r.moved) { if (i === 0) return null; break; }   // Android was told No: nothing else is removed
        moved += batch.length;
      }
      if (moved < phone.length) {   // told No part-way: only the photos that left the phone go on (cloud copy, albums); the rest keep everything
        const goneNow = phone.slice(0, moved);
        kept = items.length - goneNow.length;
        const went = new Set(goneNow.map((i) => String(i.id)));
        items = goneNow; shas = shas.filter((s) => went.has(own.get(s))); phone = goneNow;
      }
    }
    let cloud = 0;
    for (const s of shas) {
      await forget(s).catch(() => null);   // first, so a small copy on its way up can't land after the delete
      try { await cloudCall(account, '/v1/photos/' + s, { method: 'DELETE' }); cloud++; } catch (e) { unforget(s); /* counted below */ }
    }
    for (const a of mine.albumList()) mine.removeManyFromAlbum(a.id, items, { twins: false });
    if (folder && folder.id && shas.length) await F.remove(folder.id, folder.p, shas).catch(() => null);
    const note = shas.length && cloud < shas.length ? ` (${formatCount(shas.length - cloud)} cloud ${shas.length - cloud === 1 ? 'copy' : 'copies'} couldn't be reached - try again later)` : '';
    const keptNote = kept ? ` - ${formatCount(kept)} kept (Android was told No)` : '';
    toast(`${items.length === 1 ? 'Deleted' : `${formatCount(items.length)} deleted`}${note}${keptNote}`);
    return { phone: phone.length, cloud, gone: items };
  } catch (e) {
    toast(`Not deleted: ${e.message || e}`);
    return null;
  }
}

// 12/05 PHONE ONLY: check each picked phone photo against the cloud now, then the phone's trash for the ones that passed (Android asks).
const ALBUM_WHY = 'in an album that only has the phone copy';
const WHY_ORDER = ['not backed up yet', ALBUM_WHY, 'changed since the backup', 'not in the cloud', 'the cloud copy is a different size', 'could not check the cloud'];
async function runPhoneOnly(phone) {
  try {
    toast(`Checking ${phone.length === 1 ? 'it' : formatCount(phone.length)} with your cloud...`);
    const verdicts = await cleanup.verifyPhoneOnly(phone.map((x) => String(x.id)));
    // an album that knows a photo only by its phone copy would lose it: the album learns the cloud copy first, or the photo stays
    const albumOnly = new Set(mine.albumKeysWithoutCloud());
    const byId = new Map(phone.map((x) => [String(x.id), x]));
    for (const v of verdicts) {
      const x = v.ok ? byId.get(String(v.id)) : null;
      if (!x || !albumOnly.has(mine.sigOf(x))) continue;
      const s = shaOf(x);
      if (SHA.test(s || '')) mine.noteSha(x, s); else { v.ok = false; v.why = ALBUM_WHY; }
    }
    const okIds = new Set(verdicts.filter((v) => v.ok).map((v) => String(v.id)));
    const stay = verdicts.filter((v) => !v.ok);
    const why = stay.length ? (WHY_ORDER.find((w) => stay.some((v) => v.why === w)) || stay[0].why || 'not checked') : '';
    const stayNote = stay.length ? `${stay.length === 1 && phone.length === 1 ? 'It stays' : `${formatCount(stay.length)} stay`} on the phone - ${why}` : '';
    if (!okIds.size) { toast(stayNote || 'Nothing removed'); return null; }
    const go = phone.filter((x) => okIds.has(String(x.id)));
    const ids = go.map((x) => String(x.id));
    let moved = 0;
    for (let i = 0; i < ids.length; i += 500) {
      const r = await cleanup.trashPhoneOnly(ids.slice(i, i + 500));
      if (!r || !r.moved) { if (i === 0) { toast('Nothing removed'); return null; } break; }   // Android was told No
      moved += r.count || Math.min(500, ids.length - i);
    }
    const gone = go.slice(0, moved);
    toast(`${gone.length === 1 ? 'Off this phone' : `${formatCount(gone.length)} off this phone`} - still in your cloud backup${stayNote ? `. ${stayNote}` : ''}`);
    return { phone: gone.length, cloud: 0, gone, phoneOnly: true };
  } catch (e) {
    toast(`Not removed: ${e.message || e}`);
    return null;
  }
}

function toast(text) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}
