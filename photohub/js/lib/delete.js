// delete.js - C:\MarvelApps\photohub\www\js\lib\delete.js
// DELETE (Scott 11/29: "not easy to delete one"): one photo from the viewer, or every picked photo from a select bar - always after
// this sheet says what happens, and never more than what was picked.
//   - On this phone: it goes to the phone's trash. Android asks first, and Clean Up -> Recently cleaned brings it back for 30 days.
//   - In your cloud backup: its copy is removed too (the cloud keeps it 30 days, then it is gone for good).
//   - It leaves every album and the folder you are in (other folders show it until the PC helper's next pass).
//   - Photos picked from a computer (the web version) stay on that computer; only their cloud copy can go.
// If Android's question is answered No, nothing is removed anywhere.

import { openSheet } from '../ui.js';
import * as account from './account.js';
import { cloudCall } from '../backup/cloud-target.js';
import { shaOf } from './album-sync.js';
import * as mine from './mine.js';
import * as cleanup from '../native/cleanup.js';
import * as F from './folders.js';
import { formatCount } from './timeline.js';

const SHA = /^[0-9a-f]{64}$/;
const onPhone = (i) => !!i && !i.cloud && !i.web;

/** Shows the sheet; resolves { phone, cloud, gone: [items] } once deleted, or null when kept / Android said No.
 *  folder = { id, p } when deleting from inside a folder (the photos leave it). */
export function askDelete(items, { folder = null } = {}) {
  items = (items || []).filter(Boolean);
  if (!items.length) return Promise.resolve(null);
  const phone = items.filter(onPhone), web = items.filter((i) => i.web);
  const signedIn = account.available() && !!account.current();
  const shas = signedIn ? [...new Set(items.map((i) => shaOf(i)).filter((s) => SHA.test(s || '')))] : [];
  const n = items.length, one = n === 1;
  const list = [
    phone.length ? (cleanup.available() ? `On this phone ${one ? 'it goes' : `${formatCount(phone.length)} go`} to the trash. Android asks you first, and Clean Up › Recently cleaned brings ${one ? 'it' : 'them'} back for 30 days.`
      : 'This copy of Photo Hub can\'t take photos off the phone yet - update Photo Hub from Google Play.') : '',
    shas.length ? `${one ? 'Its cloud backup copy is' : `${formatCount(shas.length)} cloud backup ${shas.length === 1 ? 'copy is' : 'copies are'}`} removed too - kept 30 days, then gone for good.` : '',
    `${one ? 'It leaves' : 'They leave'} your albums${folder ? ` and "${folder.p.split('/').pop()}"` : ''}.`,
    web.length ? `${one ? 'A photo' : 'Photos'} picked from this computer stay on the computer.` : '',
  ].filter(Boolean);
  const blocked = phone.length && !cleanup.available();
  return new Promise((done) => {
    openSheet({ icon: 'trash', title: one ? 'Delete this photo?' : `Delete ${formatCount(n)} photos?`, list,
      actions: blocked ? [{ label: 'OK', primary: true, onClick: () => done(null) }]
        : [{ label: one ? 'Delete' : `Delete ${formatCount(n)}`, primary: true, onClick: async () => done(await run(items, phone, shas, folder)) }, { label: 'Keep', onClick: () => done(null) }] });
    // a tap outside the sheet keeps the photos (openSheet just closes): resolve null when the sheet goes away without an answer
    const all = document.querySelectorAll('.sheet-backdrop'), back = all[all.length - 1];
    if (back) back.addEventListener('click', (e) => { if (e.target === back) done(null); });
  });
}

async function run(items, phone, shas, folder) {
  try {
    if (phone.length) {
      for (let i = 0; i < phone.length; i += 500) {   // the phone takes at most 500 in one question
        const r = await cleanup.trashChosen(phone.slice(i, i + 500).map((x) => String(x.id)));
        if (!r || !r.moved) { if (i === 0) return null; break; }   // Android was told No: nothing else is removed
      }
    }
    let cloud = 0;
    for (const s of shas) {
      try { await cloudCall(account, '/v1/photos/' + s, { method: 'DELETE' }); cloud++; } catch (e) { /* counted below */ }
    }
    for (const a of mine.albumList()) mine.removeManyFromAlbum(a.id, items);
    if (folder && folder.id && shas.length) await F.remove(folder.id, folder.p, shas).catch(() => null);
    const note = shas.length && cloud < shas.length ? ` (${formatCount(shas.length - cloud)} cloud ${shas.length - cloud === 1 ? 'copy' : 'copies'} couldn't be reached - try again later)` : '';
    toast(`${items.length === 1 ? 'Deleted' : `${formatCount(items.length)} deleted`}${note}`);
    return { phone: phone.length, cloud, gone: items };
  } catch (e) {
    toast(`Not deleted: ${e.message || e}`);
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
