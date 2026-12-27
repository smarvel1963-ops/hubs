// rename.js - C:\MarvelApps\photohub\www\js\native\rename.js
// 0.39.0 RENAME A PHOTO OR VIDEO - the phone side (android/.../RenamePlugin.java): the phone's real file gets the new name, after Android's
// own question for a photo another app made. Phone app on Android 11 or newer only; an older phone app has no plugin and shows no Rename
// for a photo on the phone (a photo only in the cloud can still be renamed - lib/names.js).

import { isNative } from './media-library.js';

let plug = null, infoNow = null, infoP = null;
function plugin() {
  const c = globalThis.Capacitor;
  if (!plug && isNative() && c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('PhotoRename')) plug = c.registerPlugin('PhotoRename');
  return plug;
}
function info() { if (!infoP) { const p = plugin(); infoP = (p ? p.info().catch(() => ({ supported: false })) : Promise.resolve(null)).then((r) => { infoNow = r; return r; }); } return infoP; }
try { if (isNative()) info(); } catch (e) { /* asked again when a photo opens */ }

/** true when this phone can rename its own photos (the plugin is there and Android is 11 or newer). */
export function canRenameOnPhone() {
  if (!plugin()) return false;
  info();
  return !(infoNow && infoNow.supported === false);
}
/** The phone's file of this item gets the name (its ending is kept). -> { renamed, name, same } - renamed false = Android was told No.
 *  Throws with a code: OLD_ANDROID, CHANGED, GONE, BAD_NAME, TAKEN, BUSY, NO_ASK, FAILED. */
export async function renameOnPhone(item, name) {
  const p = plugin();
  if (!p) { const e = new Error('This version of the phone app can not rename a photo on the phone - update Photo Hub'); e.code = 'OLD_APP'; throw e; }
  await info();
  return p.rename({ id: String(item.id), video: item.type === 'video', name: String(name || ''), size: Number(item.size) > 0 ? Number(item.size) : -1, modified: Number(item.dateModified) || 0 });
}
