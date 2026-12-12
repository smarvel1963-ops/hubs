// small-backup.js - C:\MarvelApps\photohub\www\js\backup\small-backup.js
// A SMALL COPY FOR EVERY NEW BACKUP (0.18.0, Scott 12/12: "speed of thumbnails from server"). When a photo or video has just been backed up,
// its small picture is made here from the copy on the phone (or the file picked on the web version) and saved next to it in the cloud, so
// grids are quick everywhere from the first look. Background backup does the same on its own (android BackupWorker).
//   - Only after the photo itself is safely in the cloud, and never in its way: a small copy that could not be sent is put on a short list
//     (kept on this phone, at most LIST_MAX) and tried again after the next backup.
//   - Never for anything in the Private Vault - that has its own scrambled place (lib/vault-cloud.js) and does not come through here.

import { smallCopyOf } from '../native/media-library.js';
import { sendSmall } from '../lib/cloud-images.js';

const LIST = 'photohub.smallTodo.';   // + the account's id
const LIST_MAX = 1000, AT_ONCE = 2, TRIES = 3;

let uid = '';
let todo = new Map();   // sha256 -> { id, m: the photo's date changed, n: tries so far }
let busy = 0;
const line = [];

function load(id) {
  uid = id || ''; todo = new Map();
  if (!uid) return;
  try { for (const [sha, v] of JSON.parse(localStorage.getItem(LIST + uid) || '[]')) todo.set(sha, v); } catch (e) { /* starts empty */ }
}
function save() { if (!uid) return; try { if (todo.size) localStorage.setItem(LIST + uid, JSON.stringify([...todo].slice(-LIST_MAX))); else localStorage.removeItem(LIST + uid); } catch (e) { /* private mode */ } }

/** Who is signed in (null = nobody): whose list this is. */
export function owner(id) { if ((id || '') !== uid) { line.length = 0; load(id); } }

/** This photo was just backed up (its bytes are in the cloud). */
export function added(sha, item) {
  if (!uid || !sha || !item) return;
  todo.set(sha, { id: String(item.id), m: Number(item.dateModified) || 0, n: 0 });
  if (todo.size > LIST_MAX) todo.delete(todo.keys().next().value);
  save();
  line.push({ sha, item });
  work();
}

/** The ones that did not make it earlier. find(id) -> the photo on this phone, or undefined when it is gone from it. */
export function again(find) {
  const waiting = new Set(line.map((x) => x.sha));
  for (const [sha, v] of [...todo]) {
    if (waiting.has(sha)) continue;
    const item = find(v.id);
    if (!item || v.n >= TRIES || (Number(item.dateModified) || 0) !== v.m) { todo.delete(sha); continue; }   // gone, edited since (another picture now) or tried enough: it gets one the first time someone looks at it in the cloud instead
    line.push({ sha, item });
  }
  save(); work();
}

function work() {
  while (busy < AT_ONCE && line.length) {
    const x = line.shift(), who = uid;
    busy++;
    one(x).then((sent) => {
      if (who !== uid) return;
      const v = todo.get(x.sha);
      if (sent) todo.delete(x.sha); else if (v) v.n++;
      save();
    }).catch(() => {}).finally(() => { busy--; work(); });
  }
}
async function one({ sha, item }) {
  const who = uid;
  const small = await smallCopyOf(item).catch(() => null);
  return small && who === uid ? sendSmall(sha, small) : false;   // somebody else signed in meanwhile: not with their sign-in
}

/** How many still wait (tests + Backup Center). */
export function waiting() { return todo.size; }
