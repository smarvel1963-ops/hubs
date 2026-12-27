// rename.js - C:\MarvelApps\photohub\www\js\lib\rename.js
// 0.39.0 RENAME A PHOTO OR VIDEO, EVERYWHERE (Scott 12/27: "Videos need repair button too", "Needs renaming as well" -> asked "the new name
// everywhere, or only the fixed copy?" -> "1": everywhere - the phone, the web, the folders and the PC copy).
// The viewer's Rename (next to the name under the photo). One sheet: the name, its ending stays (a .jpg stays a .jpg). Then:
//   - a photo ON THIS PHONE: its real file is renamed (native/rename.js - Android asks first for a photo another app made; No = nothing
//     changes), and its cloud copy gets the name too (lib/names.js; a photo not backed up yet gets it with its backup);
//   - a photo ONLY IN YOUR CLOUD: the cloud's names list (lib/names.js) - every phone, the web version and the PC copy show it;
//   - a photo PICKED on the web version: its file is on that computer and keeps its name there; its cloud copy (once backed up) gets it.
// Renaming never copies, moves or deletes a photo, and never changes the picture.

import { askText, toast } from '../ui.js';
import * as account from './account.js';
import * as names from './names.js';
import { shaOf } from './album-sync.js';
import { sigOf } from './mine.js';
import { lookAgain } from './library.js';
import { splitExt, withEnding } from './name-merge.js';
import * as phone from '../native/rename.js';
import * as marks from './backup-marks.js';

const SHA = /^[0-9a-f]{64}$/;
const signedIn = () => { try { return account.available() && !!account.current(); } catch (e) { return false; } };

/** true when the viewer offers Rename for this item. */
export function canRename(item) {
  if (!item) return false;
  if (item.cloud) return SHA.test(String(item.sha256 || '')) && signedIn();
  if (item.web) return signedIn() && SHA.test(String(shaOf(item) || ''));   // a pick: only its cloud copy can take a new name
  return phone.canRenameOnPhone();
}

/** Asks for the new name and renames. -> the new name, or null (kept, or it could not be renamed - a line at the bottom says why). */
export async function renameItem(item) {
  if (!canRename(item)) return null;
  const was = names.shownName(item) || item.name || '';
  const [base, ext] = splitExt(was), what = item.type === 'video' ? 'video' : 'photo';
  const typed = await askText({ title: `Rename ${what}`, label: ext ? `Type the new name. The ending "${ext}" stays, so the ${what} still opens everywhere.` : 'Type the new name.',
    value: base, ok: 'Save', maxLength: 120 });
  if (typed == null) return null;
  const want = withEnding(typed, was);
  if (!want) { toast('Type a name first - nothing was changed'); return null; }
  if (want === was) return null;
  if (item.cloud || item.web) {
    const sha = item.cloud ? item.sha256 : shaOf(item);
    if (!names.renamed({ sha }, want)) { toast('Photo Hub could not keep that name - nothing was changed'); return null; }
    toast(item.web ? `Renamed to "${want}" in your cloud backup - the file on this computer keeps its own name`
      : `Renamed to "${want}" - your phones, the web version and your PC copy show it too`, 6000);
    return want;
  }
  let r;
  try { r = await phone.renameOnPhone(item, want); }
  catch (e) { toast((e && e.message) || 'Photo Hub could not rename it - nothing was changed', 6000); return null; }
  if (!r || !r.renamed) { toast(`The ${what} kept its name - nothing was changed`); return null; }
  const got = r.name || want;
  item.name = got;   // a phone photo is known by its number, never by its name - safe to show the new one right away
  if (Number(r.modified) > 0) item.dateModified = Number(r.modified);   // Android may stamp the file as changed: the backup then still knows it
  lookAgain();
  const sha = SHA.test(String(shaOf(item) || '')) ? shaOf(item) : '';
  names.renamed(sha ? { sha } : { key: sigOf(item), dm: item.dateModified }, got);
  // (review 12/27) earlier versions of this photo in the cloud (it was edited after a backup) take the name too: the library knows them as this
  // photo by its name, so with the old name they would show up again as separate photos in the cloud
  // (review 12/27) that list is read first; a version that is also another photo on this phone (a copy made before the edit) keeps its own name
  await marks.refresh().catch(() => null);
  const rows = [...marks.rows()], elsewhere = new Set(rows.filter(([id]) => String(id) !== String(item.id)).map(([, , s]) => s));
  for (const [id, , s] of rows) if (String(id) === String(item.id) && s !== sha && SHA.test(String(s)) && !elsewhere.has(s)) names.renamed({ sha: s }, got);
  const also = got !== want ? ` (another ${what} in that folder has "${want}")` : '';
  toast(signedIn() ? `Renamed to "${got}"${also} - on this phone, and your cloud, the web version and your PC copy follow`
    : `Renamed to "${got}"${also} on this phone`, 6000);
  return got;
}
