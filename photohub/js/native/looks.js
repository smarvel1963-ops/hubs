// looks.js - C:\MarvelApps\photohub\www\js\native\looks.js
// JS side of PHOTOS LIKE THIS ONE (android/.../LooksPlugin.java, 0.24.0): small copies of photos are compared ON the phone. Phone app only;
// nothing is sent anywhere and nothing runs by itself.

import { isNative } from './media-library.js';

const cap = () => globalThis.Capacitor;
function plugin() {
  const c = cap();
  return isNative() && c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('Looks') ? c.registerPlugin('Looks') : null;
}
export const available = () => !!plugin();
export const PART = 8;       // photos looked at in one call
export const read = (ids) => plugin().read({ ids: ids.map(String) });
/** -> { hits: [{ id, score }] best first, missing: [ids not looked at yet] } */
export async function rank(like, ids, { least = 0.7, max = 200 } = {}) { const r = await plugin().rank({ like: like.map(String), ids: ids.map(String), least, max }); return { hits: r.hits || [], missing: r.missing || [] }; }
