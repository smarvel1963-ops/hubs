// restore.js - C:\MarvelApps\photohub\www\js\native\restore.js
// JS side of GET MY PHOTOS BACK onto the phone (android/.../RestorePlugin.java, rules in RestoreCore.java) - 12/05, Scott "Yes, build
// them". Phone app only; the web version saves into a folder on the computer instead (lib/restore.js).

import { isNative } from './media-library.js';
import { cloudBase } from '../backup/cloud-target.js';

function plugin() {
  const c = globalThis.Capacitor;
  return isNative() && c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('Restore') ? c.registerPlugin('Restore') : null;
}

/** true when this phone app can save photos from the cloud (0.12.0+). */
export const available = () => !!plugin();

/** { supported (Android 10+), free (bytes) } or null. */
export async function info() { const p = plugin(); if (!p) return null; try { return await p.info(); } catch (e) { return null; } }

/** One photo from the cloud into Pictures/Photo Hub/<folder>. pass = { base, auth } (straight from storage) or null (through the service).
 *  -> { saved, id, modified, size, name, mime } | { skipped, id }; rejects with e.code (PHONE_FULL, PASS_REFUSED, NOT_IN_CLOUD, ...). */
export async function save({ sha256, name, mime, size, date, folder, pass }) {
  const p = plugin();
  if (!p) { const e = new Error('Update Photo Hub to get photos back onto this phone'); e.code = 'NO_PLUGIN'; throw e; }
  return p.save({ sha256, name: name || '', mime: mime || '', size: Number(size) || 0, date: Number(date) || 0, folder: folder || '',
    pass: pass ? { base: pass.base, auth: pass.auth } : null, cloudUrl: cloudBase() });
}
