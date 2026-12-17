// attach.js - C:\MarvelApps\photohub\www\js\lib\attach.js
// 0.35.0 PHOTO HUB AS THE PHOTO PICKER (Scott 12/17: "Photo app need to be default when people attach photos to other apps"). When another
// app asks for a photo or a video (Android's "pick a photo" / "attach"), Android can show Photo Hub. It opens in its own window for that app
// (android/.../PickActivity.java): All Photos and your albums, nothing else. Only the photos picked there go to that app - nothing is moved,
// copied into Photo Hub, uploaded or deleted. The Private Vault is never offered.
// This file holds what was asked and the plain rules (tests/attach.test.js); native/attach.js talks to the phone, app.js starts it.
//   the request from the phone: { mimes: ['image/*', 'video/mp4', ...] (what the app can take), multiple: true|false, app: 'Messages' }

const PHOTO_EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', bmp: 'image/bmp', dng: 'image/x-adobe-dng',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', '3gp': 'video/3gpp', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo' };

/** A photo's own kind of file: its mime, else from its name, else just "a photo" / "a video". */
export function mimeOf(item) {
  const m = String((item && item.mime) || '').toLowerCase();
  if (/^(image|video)\/[\w.+-]+$/.test(m)) return m;
  const ext = String((item && item.name) || '').toLowerCase().split('.').pop();
  return PHOTO_EXT[ext] || (item && item.type === 'video' ? 'video/*' : 'image/*');
}

/** What the app can take, as Photo Hub can answer it: 'image' (photos only), 'video', 'all', or 'none' (it wants something Photo Hub
 *  does not keep, like a PDF). */
export function kindOf(mimes) {
  const l = (mimes || []).map((m) => String(m).toLowerCase());
  const any = l.includes('*/*'), img = any || l.some((m) => m.startsWith('image/')), vid = any || l.some((m) => m.startsWith('video/'));
  return img && vid ? 'all' : img ? 'image' : vid ? 'video' : 'none';
}

/** Can this photo go to the app? image/* takes every photo; image/png only a PNG. A photo whose exact kind is not known (only in the
 *  cloud, no name) is not refused for an exact ask - the phone checks the file it gets. */
export function fits(item, mimes) {
  if (!item) return false;
  const kind = item.type === 'video' ? 'video' : 'image', m = mimeOf(item);
  return (mimes || []).some((p) => {
    p = String(p).toLowerCase();
    if (p === '*/*' || p === kind + '/*') return true;
    if (!p.startsWith(kind + '/')) return false;
    return m === p || m === kind + '/*';
  });
}

/** What the phone needs to hand one photo over: a photo on the phone by its number, one only in the cloud by its cloud name. null = it
 *  can not go (a cloud photo with no cloud name). */
export function wire(item) {
  if (!item) return null;
  const type = item.type === 'video' ? 'video' : 'image';
  if (item.cloud) return /^[0-9a-f]{64}$/.test(String(item.sha256 || '')) ? { cloud: true, sha: item.sha256, name: String(item.name || ''), mime: mimeOf(item), size: Number(item.size) || 0, type } : null;
  return /^\d+$/.test(String(item.id)) ? { id: String(item.id), type } : null;
}

// ---------- the one ask going on in this window ----------
let req = null, sender = null, busy = false;

/** app.js: this window was opened by another app (r from native/attach.js ask()); send(list) hands the photos to the phone. */
export function begin(r, send) {
  const mimes = Array.isArray(r && r.mimes) ? r.mimes.map(String) : ['image/*', 'video/*'];   // an empty list = it wants nothing Photo Hub keeps
  req = { mimes, multiple: !!(r && r.multiple), app: String((r && r.app) || '').trim().slice(0, 40) || 'the app' };
  sender = send;
  busy = false;
}
export function end() { req = null; sender = null; busy = false; }
export const on = () => !!req;
export const app = () => (req ? req.app : '');
export const multiple = () => !!(req && req.multiple);
export const kind = () => (req ? kindOf(req.mimes) : 'all');
export const isBusy = () => busy;
/** The photo list a screen shows: photos only / videos only when that is all the app takes, else what the screen asked for. */
export function typeFor(type) { const k = kind(); return k === 'image' || k === 'video' ? k : type; }
/** Where the window starts, and Back goes to before it closes. */
export function home() { const k = kind(); return k === 'video' ? '#videos' : k === 'image' ? '#photos?type=image&title=Photos' : '#photos?type=all&title=All%20Photos'; }
export const fitsNow = (item) => !req || fits(item, req.mimes);

/** Hand these photos to the app. -> { ok: true, n } (the window closes) or { ok: false, why, n, message }:
 *  why 'busy' | 'none' | 'kind' (n photos the app can not take) | 'nofile' (n can not be handed over) | the phone's code (SIGNED_OUT, NOT_IN_CLOUD, GONE, PHONE_FULL, DAMAGED, CLOUD, FAILED) */
export async function send(items) {
  if (!req || !sender) return { ok: false, why: 'none' };
  if (busy) return { ok: false, why: 'busy' };
  let list = (items || []).filter(Boolean);
  if (!list.length) return { ok: false, why: 'none' };
  if (!req.multiple) list = list.slice(0, 1);
  if (list.length > MAX) return { ok: false, why: 'many', n: list.length };   // (review 12/17) said, never cut without a word
  const wrong = list.filter((i) => !fits(i, req.mimes)).length;
  if (wrong) return { ok: false, why: 'kind', n: wrong };
  const out = list.map(wire), cant = out.filter((x) => !x).length;
  if (cant) return { ok: false, why: 'nofile', n: cant };
  busy = true;
  try {
    await sender(out);
    return { ok: true, n: out.length };
  } catch (e) {
    return { ok: false, why: (e && e.code) || 'FAILED', message: (e && e.message) || '' };
  } finally { busy = false; }
}

/** The most one pick hands over (PickCore.MAX_ITEMS). */
export const MAX = 100;
const KIND_WORDS = { image: 'photos', video: 'videos', all: 'photos and videos', none: 'files' };
/** What the person is told when it did not go. */
export function words(r) {
  const a = app(), n = (r && r.n) || 1;
  switch (r && r.why) {
    case 'kind': return `${a} takes ${exactWords()} only - ${n === 1 ? 'that one is' : `${n} of them are`} another kind`;
    case 'many': return `${a} can get up to ${MAX} at a time - you picked ${n}`;
    case 'nofile': return `${n === 1 ? 'That one is' : `${n} of them are`} not on this phone and not in your cloud`;
    case 'SIGNED_OUT': return 'That photo is only in your cloud. Open Photo Hub, sign in on the Cloud page, then try again';
    case 'NOT_IN_CLOUD': return 'That photo is no longer in your cloud';
    case 'GONE': return 'That photo is not on this phone any more';
    case 'PHONE_FULL': return 'Your phone is too full to get that from your cloud';
    case 'DAMAGED': return 'It came from your cloud damaged - try again';
    case 'CLOUD': case 'OFFLINE': return 'Your cloud could not be reached - check the internet and try again';
    case 'none': case 'busy': return '';
    default: return `Could not send it to ${a}${r && r.message ? ': ' + r.message : ''}`;
  }
}
/** "photos", "videos", "PNG photos"... for the note above. */
export function exactWords() {
  if (!req) return 'photos';
  const exact = req.mimes.filter((m) => !/\*$/.test(m)).map((m) => m.split('/')[1].replace(/^x-/, '').toUpperCase());
  return exact.length && kind() !== 'all' && !req.mimes.some((m) => /\/\*$/.test(m)) ? `${exact.join(' / ')} ${KIND_WORDS[kind()]}` : KIND_WORDS[kind()];
}
