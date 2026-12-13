// photo-fix.js - C:\MarvelApps\photohub\www\js\native\photo-fix.js
// 0.16.0 FIX (AI Projects f91198ed) - where the picture for Fix comes from and where the fixed copy goes. The math is lib/fix.js.
//   Phone app: the PhotoFix plugin (android/.../PhotoFixPlugin.java) hands over a small upright copy (longest side 1280) - the full photo
//     is never loaded into the screen for this - and later runs the SAME tables / turn / sharpen once on the full-size photo, saving a
//     NEW photo next to the original (Android 10+). The original is only read. The copy is a normal new photo: the backup takes it.
//   Web version: a photo picked full size this visit is fixed in the browser (up to 16 MP - bigger ones are saved at 16 MP), its
//     date / place (EXIF) kept, and added to the picked photos like a new pick (so Back up takes it too). Download saves the file.
//   0.22.0 (Scott 12/12): a photo that is ONLY IN THE CLOUD can be fixed too - your own photo comes in from your backup to this phone (or
//     this browser) first. The phone checks it is exactly the backed-up one; the copy is a new photo on the phone / with your picks.
// Nothing here sends a photo anywhere.

import { isNative, getItems } from './media-library.js';
import * as web from './web-library.js';
import * as F from '../lib/fix.js';
import * as T from '../lib/touch.js';   // 0.27.0 the last steps: red eyes, a look, the size, words
import { cloudFullUrl } from '../lib/cloud-images.js';
import { cloudBase } from '../backup/cloud-target.js';

const WEB_TYPES = /^image\/(jpeg|png|webp)$/i;

function plugin() {
  const c = globalThis.Capacitor;
  return isNative() && c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('PhotoFix') ? c.registerPlugin('PhotoFix') : null;
}
function err(code, message) { const e = new Error(message); e.code = code; return e; }

let infoP = null, infoNow = null;
/** Phone app: { supported } (Android 10+), null without the plugin (web version, or an older phone app). */
export function info() {
  if (!infoP) {
    const p = plugin();
    infoP = (p ? p.info().catch(() => ({ supported: false })) : Promise.resolve(null)).then((r) => { infoNow = r; return r; });
  }
  return infoP;
}

/** true when the photo viewer shows Fix for this photo: a photo (not a video or an animated GIF) on this phone, or picked full size.
 *  Review 12/09: not on Android 7-9, where the phone side cannot save the copy (known a moment after the app opens - asked below). */
export function canFix(item) {
  if (!item || item.type !== 'image' || /gif/i.test(item.mime || '') || (item.cloud && !item.sha256)) return false;
  if (isNative()) { if (!plugin()) return false; info(); return !(infoNow && (infoNow.supported === false || (item.cloud && !infoNow.cloud))); }   // cloud: an older phone app can't
  if (item.cloud) return WEB_TYPES.test(item.mime || '') || (!item.mime && /\.(jpe?g|png|webp)$/i.test(item.name || ''));
  return !!item.web && web.hasFile(item) && WEB_TYPES.test(item.mime || '');
}

/** Fix closed: the small preview copy in the phone's app cache is deleted (it is a copy of a photo - it should not stay there). */
export function release() {
  cloudFile = null;
  const p = plugin();
  if (p && typeof p.clear === 'function') p.clear().catch(() => {});
}
// ask the phone once as the app opens, so canFix already knows (Android 7-9: no Fix button) before a photo is opened
try { if (isNative()) info(); } catch (e) { /* asked again when a photo opens */ }

function loadImg(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(err('UNREADABLE', 'This picture could not be opened'));
    img.src = url;
  });
}
function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// web version: the full photo of a cloud-only one, kept while its Fix is open (saving needs the same file)
let cloudFile = null;
async function fileOf(item) {
  if (!item.cloud) return web.fileFor(item.id);
  if (cloudFile && cloudFile.sha === item.sha256) return cloudFile.file;
  const url = await cloudFullUrl(item);
  try { const b = await (await fetch(url)).blob(); cloudFile = { sha: item.sha256, file: new File([b], item.name || 'photo.jpg', { type: b.type && b.type !== 'application/octet-stream' ? b.type : item.mime || 'image/jpeg' }) }; } finally { URL.revokeObjectURL(url); }
  return cloudFile.file;
}
/** How the phone side finds the photo: its number, or its name in the cloud. */
const which = (item) => (item.cloud ? { sha256: item.sha256, name: item.name || '', date: Number(item.fileDate ?? item.date) || 0, size: Number(item.size) || 0, cloudUrl: cloudBase() } : { id: String(item.id) });

/** 0.25.0 BEFORE & AFTER: can this photo go on the one picture? On the phone, or only in the cloud; a picked photo of the web version. */
export const canPair = (item) => canFix(item);
/** Both photos on ONE new picture (a new photo; the two stay as they are). layout = lib/pairs.js sheet. -> { saved, name, folder, item, file } */
export async function savePair(before, after, layout) {
  const size = (pv) => ({ w: pv.fullWidth, h: pv.fullHeight });
  if (isNative()) {
    const p = plugin(), inf = await info();
    if (!p || !inf || !inf.pair) throw err('NO_PLUGIN', 'Update Photo Hub to save it as one picture');
    try {
    const a = await p.preview({ ...which(before), max: 256 }), b = await p.preview({ ...which(after), max: 256 });   // the upright sizes (and a cloud photo comes in)
    const s = layout({ w: Number(a.width), h: Number(a.height) }, { w: Number(b.width), h: Number(b.height) });
    if (!s) throw err('UNREADABLE', 'One of these photos could not be read');
    const r = await p.pair({ a: which(before), b: which(after), width: s.width, height: s.height, label: s.label, parts: s.parts });
    const [copy] = r && r.id ? await getItems([String(r.id)]) : [];
    return { ...r, item: copy || null };
    } finally { release(); }   // the small copies, and a photo that came in from the cloud
  }
  const imgs = [];
  for (const it of [before, after]) {
    const f = await fileOf(it); if (!f) throw err('NOFILE', 'Pick both photos again first');
    const url = URL.createObjectURL(f); try { imgs.push(await loadImg(url)); } finally { URL.revokeObjectURL(url); }
  }
  const s = layout({ w: imgs[0].naturalWidth, h: imgs[0].naturalHeight }, { w: imgs[1].naturalWidth, h: imgs[1].naturalHeight });
  if (!s) throw err('UNREADABLE', 'One of these photos could not be read');
  const c = canvasOf(s.width, s.height), x = ctxOf(c);
  x.fillStyle = '#fff'; x.fillRect(0, 0, s.width, s.height); x.imageSmoothingQuality = 'high';
  s.parts.forEach((p, i) => {
    x.drawImage(imgs[i], p.x, p.y, p.w, p.h);
    const t = i ? 'After' : 'Before', u = s.label; x.font = `700 ${u}px sans-serif`; x.textBaseline = 'middle';
    const w = x.measureText(t).width + u * 1.2, m = Math.round(u * 0.6);
    x.fillStyle = 'rgba(0,0,0,0.6)'; x.beginPath(); if (x.roundRect) x.roundRect(p.x + m, p.y + m, w, u * 1.7, u * 0.4); else x.rect(p.x + m, p.y + m, w, u * 1.7); x.fill();
    x.fillStyle = '#fff'; x.fillText(t, p.x + m + u * 0.6, p.y + m + u * 0.88);
  });
  const blob = await new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(err('FAILED', 'Could not make the picture'))), 'image/jpeg', 0.92));
  const name = F.pairName(after.name), file = new File([blob], name, { type: 'image/jpeg', lastModified: Number(after.fileDate ?? after.date) || Date.now() });
  c.width = c.height = 1; release();
  await web.addFiles([file]);
  const all = (await web.listMedia({ offset: 0, limit: 100000 })).items || [];
  return { saved: true, name, folder: '', item: all.find((i) => i.name === name && i.size === file.size && i.lastModified === file.lastModified) || null, file };
}

/** The small upright copy the fix is worked out on. -> { canvas, data (ImageData), fullWidth, fullHeight, name, modified } */
export async function loadPreview(item) {
  let url, revoke = false, fullW = 0, fullH = 0, name = item.name || '', modified = Number(item.dateModified) || 0;
  if (isNative()) {
    const p = plugin();
    const inf = await info();
    if (!p || !inf || !inf.supported) throw err('OLD_ANDROID', 'Fix needs Android 10 or newer on this phone');
    const r = await p.preview({ ...which(item), max: F.PREVIEW_MAX });
    url = globalThis.Capacitor.convertFileSrc(r.path);
    fullW = Number(r.width) || 0; fullH = Number(r.height) || 0; name = r.name || name; modified = Number(r.modified) || modified;
  } else {
    const f = await fileOf(item);
    if (!f) throw err('NOFILE', 'Pick this photo again to fix it');
    url = URL.createObjectURL(f); revoke = true;
  }
  try {
    const img = await loadImg(url);
    const W = img.naturalWidth, H = img.naturalHeight;
    if (!W || !H) throw err('UNREADABLE', 'This picture could not be opened');
    if (!fullW) { fullW = W; fullH = H; }
    const k = Math.min(1, F.PREVIEW_MAX / Math.max(W, H));
    const c = canvasOf(Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k)));
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return { canvas: c, data: ctx.getImageData(0, 0, c.width, c.height), fullWidth: fullW, fullHeight: fullH, name, modified };
  } finally {
    if (revoke) URL.revokeObjectURL(url);
  }
}

/** 0.27.0 the last steps, for a finished picture of w x h: { eyes (shares of it), look (its numbers), max, words } */
function touchOf(s, pv) {
  const W = pv && pv.canvas ? pv.canvas.width : 0, H = pv && pv.canvas ? pv.canvas.height : 0, look = T.lookOf(s.look);
  return { eyes: W && s.eyes && s.eyes.length ? T.toFinal(s.eyes, W, H, F.finish(W, H, s.quarter, s.angle, s.crop), (s.quarter || 0) + s.angle) : [], look: look ? look.m : null, max: s.max || 0, words: s.words || null };
}
/** Saves the fixed copy. s = lib/fix.js settingsFor(...); pv = what loadPreview gave.
 *  -> { saved, name, width, height, smaller, sameFolder, folder, item (the copy, to open), file (web version: for Download) } */
export async function save(item, s, pv) {
  if (isNative()) {
    const p = plugin();
    if (!p) throw err('NO_PLUGIN', 'Update Photo Hub to save fixed copies');
    const t = touchOf(s, pv), fin = F.finish(Number(pv.fullWidth) || pv.canvas.width, Number(pv.fullHeight) || pv.canvas.height, s.quarter, s.angle, s.crop), size = T.sizeFor(fin.width, fin.height, t.max), words = T.wordsPng(t.words, size.width, size.height);
    const r = await p.save({ ...(t.eyes.length ? { eyes: t.eyes } : {}), ...(t.look ? { look: t.look } : {}), ...(t.max ? { maxSide: t.max } : {}), ...(words ? { words } : {}), ...which(item), modified: Number(pv && pv.modified) || 0, angle: s.angle, sharpen: s.sharpen,
      quarter: s.quarter || 0, ...(s.crop ? { crop: s.crop.map((v) => Math.round(v * 1e5) / 1e5) } : {}), sat: s.sat || 1, grain: !!s.grain, noise: Number(s.noise) || 0, reach: s.reach || 1, spots: s.spots || [], previewWidth: pv && pv.canvas ? pv.canvas.width : 0, previewHeight: pv && pv.canvas ? pv.canvas.height : 0,
      previewLong: previewLongOf(pv), luts: { r: Array.from(s.luts[0]), g: Array.from(s.luts[1]), b: Array.from(s.luts[2]) } });
    const [copy] = r && r.id ? await getItems([String(r.id)]) : [];
    return { ...r, item: copy || null };
  }
  return saveWeb(item, s, pv);
}

// the long side of the preview the person judged the fix on (the sharpen box on the full photo is sized from it)
function previewLongOf(pv) { return pv && pv.canvas ? Math.max(pv.canvas.width, pv.canvas.height) : F.PREVIEW_MAX; }
// a canvas the browser has no memory for gives no drawing context (iPhone Safari has a canvas memory limit) - say so plainly
function ctxOf(c) {
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) throw err('TOO_BIG', 'This photo is too big to fix in this browser - try it in the Photo Hub app');
  return x;
}

async function saveWeb(item, s, pv) {
  const f = await fileOf(item);
  if (!f) throw err('NOFILE', 'Pick this photo again to fix it');
  const url = URL.createObjectURL(f);
  let out, w, h, smaller;
  try {
    let img = await loadImg(url);
    const W = img.naturalWidth, H = img.naturalHeight;
    const k = Math.min(1, Math.sqrt(F.WEB_MAX_PIXELS / (W * H)));
    smaller = k < 1;
    w = Math.max(1, Math.round(W * k)); h = Math.max(1, Math.round(H * k));
    const c = canvasOf(w, h);
    const ctx = ctxOf(c);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    img.src = ''; img = null;   // review 12/09: let the browser drop the decoded photo before the next big picture
    let px = ctx.getImageData(0, 0, w, h);
    F.repairAll(px, s, pv && pv.canvas ? pv.canvas : { width: F.PREVIEW_MAX, height: F.PREVIEW_MAX });
    ctx.putImageData(px, 0, 0);
    px = null;
    out = c;
    if (s.angle || s.quarter || s.crop) {
      const o = F.finish(w, h, s.quarter, s.angle, s.crop);
      out = canvasOf(o.width, o.height);
      const x = ctxOf(out);
      x.imageSmoothingQuality = 'high';
      x.translate(o.W / 2 - o.x, o.H / 2 - o.y);
      x.rotate(((s.quarter + s.angle) * Math.PI) / 180);
      x.drawImage(c, -w / 2, -h / 2);
      c.width = c.height = 1;   // let the browser drop the big picture
    }
    const t = touchOf(s, pv);
    if (smaller && t.max) { const whole = F.finish(W, H, s.quarter || 0, s.angle || 0, s.crop), want = T.sizeFor(whole.width, whole.height, t.max); smaller = Math.max(out.width, out.height) < Math.max(want.width, want.height); }   // the size you picked is not "made smaller"
    if (!T.nothing(t)) out = T.finishCanvas(out, t, (tw, th) => { const n = canvasOf(tw, th); ctxOf(n); return n; });
  } finally {
    URL.revokeObjectURL(url);
  }
  const blob = await new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(err('FAILED', 'Could not make the fixed picture'))), 'image/jpeg', 0.92));
  const head = /jpe?g/i.test(f.type) ? new Uint8Array(await f.slice(0, 256 * 1024).arrayBuffer()) : null;
  const bytes = F.withExif(new Uint8Array(await blob.arrayBuffer()), head);
  const name = F.fixedName(item.name);
  // no EXIF date in the copy (a PNG, a screenshot): the file's own time puts it on the original's day
  const file = new File([bytes], name, { type: 'image/jpeg', lastModified: Number(item.fileDate ?? item.date) || Date.now() });
  const width = out.width, height = out.height;
  out.width = out.height = 1;
  await web.addFiles([file]);
  const all = (await web.listMedia({ offset: 0, limit: 100000 })).items || [];
  const copy = all.find((i) => i.name === name && i.size === file.size && i.lastModified === file.lastModified) || null;
  return { saved: true, name, width, height, smaller, sameFolder: true, folder: '', item: copy, file };
}
