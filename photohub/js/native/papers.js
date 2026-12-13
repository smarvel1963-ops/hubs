// papers.js - C:\MarvelApps\photohub\www\js\native\papers.js
// JS side of PAPERS AND FILES (android/.../PapersPlugin.java, 0.21.0): one folder the person picked with Android's own folder picker. Photo Hub
// sees nothing else on the phone, moves files only inside that folder, deletes nothing and sends nothing anywhere. Phone app only.

import { isNative } from './media-library.js';

const cap = () => globalThis.Capacitor;
function plugin() {
  const c = cap();
  return isNative() && c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('Papers') ? c.registerPlugin('Papers') : null;
}
export const available = () => !!plugin();
const NONE = { uri: '', name: '', ok: false, undo: { count: 0, folders: [] } };
export async function status() { const p = plugin(); if (!p) return NONE; try { return await p.status(); } catch (e) { return NONE; } }
export const pick = () => plugin().pick();
export const forget = () => plugin().forget();
export const bring = () => plugin().bring();
export const open = (id) => plugin().open({ id });
/** { files: [{ id, name, mime, size, modified, text (null = not read yet), stays }], folders: [{ name }], more } */
export async function list() { const r = await plugin().list(); return { files: r.files || [], folders: (r.folders || []).map((f) => f.name), more: r.more === true }; }
export async function read(ids) { return (await plugin().read({ ids })).texts || {}; }
/** [{ id, folder }] -> { moved: [{ id, from, name, folder }], failed: [{ id, why }] } */
export const move = (items) => plugin().move({ items });
/** Undo of the last OK (the phone remembers it, also after the app was closed). -> { moved, failed } */
export const back = () => plugin().back();
