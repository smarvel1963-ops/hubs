// lab.js - C:\MarvelApps\photohub\www\js\native\lab.js
// RESTORE LAB (0.29.0) - the phone side (android/.../LabPlugin.java) and the one Lab everything in Photo Hub uses: the page, Home, the Send to menu and the
// work itself, which goes on while Photo Hub is open. Phone app only: a browser may not read every photo or save one next to another. Nothing is sent.

import { isNative, getItems, canRead } from './media-library.js';
import { addManyToAlbum, albumsWith } from '../lib/mine.js';
import * as rough from '../lib/rough.js';
import { createLab } from '../lib/lab.js';

let plug = null, infoP = null, old = false, access = null, the = null;
function plugin() {
  const c = globalThis.Capacitor;
  if (!plug && isNative() && c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('Lab')) plug = c.registerPlugin('Lab');
  return plug;
}
export const exists = () => !!plugin();
/** The phone app, on a phone that can save the repaired one. */
export const available = () => !!plugin() && !old;
/** Saving the repaired one as a new photo needs Android 10. */
export function supported() { if (!infoP) { const p = plugin(); infoP = p ? p.info().then((r) => !!r.supported, () => false).then((ok) => { old = !ok; return ok; }) : Promise.resolve(false); } return infoP; }

try { if (isNative()) supported(); } catch (e) { /* asked again when the page opens */ }

const KEY = 'photohub.lab';
/** The repaired one goes into the albums of the original, has its "About when", and backs up like any new photo. */
async function kept(i, r) {
  const [copy] = r && r.id ? await getItems([String(r.id)]) : []; if (!copy) return;
  const was = { id: i.id, type: i.video ? 'video' : 'image' };
  for (const a of albumsWith(was)) addManyToAlbum(a, [copy]);
  rough.copyTo(was, copy);
  import('../backup/runner.js').then((m) => m.kick()).catch(() => {});
}
export function lab() {
  if (!the && plugin()) {
    const p = plugin();
    the = createLab({
      phone: { count: (o) => p.count(o), next: (o) => p.next(o), repair: (o) => p.repair(o), keep: (o) => p.keep(o), drop: (o) => p.drop(o), sweep: (o) => p.sweep(o) },
      store: { get: () => localStorage.getItem(KEY), set: (t) => localStorage.setItem(KEY, t) },
      can: () => document.visibilityState !== 'hidden' && canRead(access),
      scope: () => (access && access.state) || '',
      kept,
    });
  }
  return the;
}
/** A picture or video file of the Lab, as an address the app can show. t = when it was made (the same name is used again). */
export const src = (path, t) => (path ? `${globalThis.Capacitor.convertFileSrc(path)}?t=${t || 0}` : '');

/** app.js, once at the start and again when photo access changes. */
export async function start(acc, after = 9000) {
  access = acc; if (!plugin() || !(await supported())) return;
  const l = lab(); if (start.on) { l.kick(); return; } start.on = true;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'hidden') setTimeout(() => l.back(), 1500); });
  setTimeout(() => l.kick(), after);   // Home comes first
}
/** The page: work right away. */
export function wake(acc) { access = acc; start(acc, 0).catch(() => {}); }
/** Originals that are no longer on the phone leave the list. */
export async function prune() {
  const l = lab(); if (!l || !access || access.state !== 'granted') return;   // "selected photos only": a photo that is not answered can still be there
  const v = l.view(), ids = [...v.wait, ...v.cant].map((i) => i.id); if (!ids.length) return;
  const here = []; for (let k = 0; k < ids.length; k += 500) here.push(...(await getItems(ids.slice(k, k + 500))).map((x) => String(x.id)));
  if (here.length) l.prune(here);   // no answer at all: nothing is taken off
}
