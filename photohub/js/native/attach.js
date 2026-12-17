// attach.js - C:\MarvelApps\photohub\www\js\native\attach.js
// 0.35.0 The phone side of "Photo Hub as the photo picker" (lib/attach.js): the Picker plugin is there only in the window Android opens when
// another app asks for a photo (android/.../PickActivity.java + PickerPlugin.java). The normal Photo Hub window does not have it, so it never
// waits here.
//   ask()        -> { pick: true, mimes: [...], multiple, app } | null (the normal window or the web version). (review 12/17) In the pick
//                   window it never answers null: no answer within 3 s = photos and videos, one at a time, so the whole of Photo Hub (the vault,
//                   Delete, backups) never opens there.
//   give(items)  -> the photos go to the app and this window closes; rejects with the phone's code (SIGNED_OUT, NOT_IN_CLOUD, GONE, ...)
//   cancel()     -> nothing goes to the app; this window closes

const cap = () => globalThis.Capacitor;
let plug = null;
function picker() {
  const c = cap();
  if (!(c && typeof c.isNativePlatform === 'function' && c.isNativePlatform() && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('Picker'))) return null;
  return plug || (plug = c.registerPlugin('Picker'));
}

export async function ask() {
  const p = picker();
  if (!p) return null;
  const plain = { pick: true, mimes: ['image/*', 'video/*'], multiple: false, app: '' };
  try {
    const r = await Promise.race([p.request(), new Promise((ok) => setTimeout(() => ok(null), 3000))]);
    return r && r.pick ? r : plain;
  } catch (e) { return plain; }
}

export async function give(items) {
  const p = picker();
  if (!p) throw Object.assign(new Error('Photo Hub was not opened by another app'), { code: 'FAILED' });
  return p.finish({ items });
}

export async function cancel() {
  const p = picker();
  if (p) { try { await p.cancel(); } catch (e) { /* the window is closing anyway */ } }
}
