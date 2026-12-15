// slideshow.js - C:\MarvelApps\photohub\www\js\screens\slideshow.js
// 0.25.0 SLIDESHOW (Scott 12/12, step 4 item 7): any list of photos - an album, a trip, a person, a birthday, a search - one after the other, the
// oldest first, with a slow move and a soft change. Tap = the buttons (Pause, Back, Next, how long, a song, Close). No music comes with the app:
// "Add a song" opens the phone's own picker, the song plays while the slideshow is open and is not kept. Videos are left out. A photo that is only
// in the cloud shows its small copy. Nothing is sent anywhere and nothing is changed.

import { icons } from '../icons.js';
import { esc } from '../ui.js';
import { fullImageUrl, hasFullFile, thumbnailUrl, bigThumbUrl } from '../native/media-library.js';
import { keepOn } from '../native/shell.js';
import { cloudThumbUrl } from '../lib/cloud-images.js';
import { formatCount, newest } from '../lib/timeline.js';
import { dayOf, roughOf } from '../lib/rough.js';

const KEY = 'photohub.slideSeconds', TIMES = [3, 5, 8], BIG = 25e6;   // BIG = pixels
export const order = (items) => items.filter((it) => it && it.type !== 'video').slice().sort((a, b) => newest(b, a));   // the same order as the lists, backwards

/** items = a list, or a promise of one. */
export async function openSlideshow(items, { title = '' } = {}) {
  const o = document.createElement('div');
  o.className = 'slideshow'; o.tabIndex = -1;
  o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Slideshow');
  o.innerHTML = `<div class="sl-stage"></div><div class="sl-top"><button class="icon-btn" data-x aria-label="Close">${icons.close}</button><b>${esc(title)}</b><span data-n></span></div>
    <div class="sl-cap" data-cap></div>
    <div class="sl-bar"><button class="pill-btn" data-b aria-label="Back">${icons.back}</button><button class="pill-btn" data-p>Pause</button><button class="pill-btn" data-f aria-label="Next"><span class="sl-flip">${icons.back}</span></button>
      <button class="pill-btn" data-t></button><button class="pill-btn" data-s>Add a song</button><input type="file" accept="audio/*" hidden data-file></div>`;
  document.body.appendChild(o);
  const q = (s) => o.querySelector(s), stage = q('.sl-stage');
  let list = [], at = -1, want = -1, playing = true, timer = null, alive = true, turn = 0, song = null, songUrl = '', hide = null, broken = 0;
  let secs = Number(localStorage.getItem(KEY)); if (!TIMES.includes(secs)) secs = 5;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const words = () => { q('[data-t]').textContent = `${secs} seconds`; q('[data-p]').textContent = playing ? 'Pause' : 'Play'; };
  const close = () => { alive = false; clearTimeout(timer); clearTimeout(hide); keepOn(false); if (song) song.pause(); if (songUrl) URL.revokeObjectURL(songUrl); document.removeEventListener('keydown', onKey, true); document.removeEventListener('visibilitychange', onHide); window.removeEventListener('hashchange', close); o.remove(); };
  const controls = (on = true) => { o.classList.toggle('bare', !on); clearTimeout(hide); if (on && playing) hide = setTimeout(() => { if (alive && playing) o.classList.add('bare'); }, 3500); };
  const setPlaying = (on) => { playing = on; words(); keepOn(on); if (song) { if (on) song.play().catch(() => {}); else song.pause(); } clearTimeout(timer); if (on) timer = setTimeout(() => go(1), secs * 1000); controls(); };
  const onKey = (e) => {
    if (!['Escape', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) return;
    if (e.key === ' ' && e.target && e.target.closest && e.target.closest('.slideshow button')) return;   // that button, not Pause
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') close(); else if (e.key === ' ') setPlaying(!playing); else go(e.key === 'ArrowRight' ? 1 : -1);
  };
  const onHide = () => { if (document.visibilityState === 'hidden' && playing) setPlaying(false); };   // no song from a phone in a pocket

  async function urlOf(it) {
    if (it.cloud) return (await cloudThumbUrl(it, { smallOnly: false }).catch(() => '')) || '';
    if (it.width * it.height > BIG) return (await bigThumbUrl(it)) || (hasFullFile(it) && fullImageUrl(it)) || thumbnailUrl(it);   // two of these open at once are more than an old phone has room for
    return (hasFullFile(it) && fullImageUrl(it)) || thumbnailUrl(it);
  }
  async function opened(url) {
    if (!url) return null;
    const img = new Image(); img.alt = ''; img.draggable = false; img.src = url;
    try { await img.decode(); } catch (e) { return null; }
    return img;
  }
  async function ready(i) { const url = await urlOf(list[i]); return (await opened(url)) || opened(await bigThumbUrl(list[i])); }   // a kind of photo the app can't open (HEIC): the phone's own picture of it
  let next = null;   // the one after this is made ready while this one shows
  async function go(step) {
    if (!alive || !list.length) return;
    clearTimeout(timer);
    const t = ++turn, i = want = (want + step + list.length) % list.length;   // want: two quick taps on Next go two photos on
    const img = await (next && next.i === i ? next.img : ready(i));
    if (!alive || t !== turn) return;
    at = i;
    if (!img) { if (++broken < Math.min(list.length, 40)) go(step < 0 ? -1 : 1); else { stage.innerHTML = '<div class="empty"><b>These photos could not be shown</b></div>'; setPlaying(false); } return; }
    broken = 0;
    const old = [...stage.children];
    const f = document.createElement('div');
    f.className = `sl-pic ${still ? 'still' : `m${i % 4}`}`; f.style.setProperty('--t', `${secs + 1.5}s`); f.appendChild(img);
    stage.appendChild(f); void f.offsetWidth; f.classList.add('in');
    setTimeout(() => old.forEach((n) => n.remove()), still ? 0 : 900);
    q('[data-n]').textContent = `${formatCount(at + 1)} of ${formatCount(list.length)}`;
    q('[data-cap]').textContent = list[at].date > 0 || roughOf(list[at]) ? dayOf(list[at]) : '';
    const j = (at + 1) % list.length; next = { i: j, img: ready(j) };
    if (playing) timer = setTimeout(() => go(1), secs * 1000);
  }
  o.addEventListener('focusin', (e) => { if (e.target !== o) controls(); });   // with a keyboard: no buttons you can't see
  o.addEventListener('click', (e) => {
    if (e.target.closest('[data-x]')) { close(); return; }
    if (e.target.closest('[data-p]')) { setPlaying(!playing); return; }
    if (e.target.closest('[data-b]')) { go(-1); controls(); return; }
    if (e.target.closest('[data-f]')) { go(1); controls(); return; }
    if (e.target.closest('[data-t]')) { secs = TIMES[(TIMES.indexOf(secs) + 1) % TIMES.length]; try { localStorage.setItem(KEY, String(secs)); } catch (x) { /* only this time */ } words(); if (playing) setPlaying(true); return; }
    if (e.target.closest('[data-s]')) { if (song) { song.pause(); song = null; URL.revokeObjectURL(songUrl); songUrl = ''; q('[data-s]').textContent = 'Add a song'; } else q('[data-file]').click(); controls(); return; }
    if (!e.target.closest('.sl-bar, .sl-top')) controls(o.classList.contains('bare'));
  });
  q('[data-file]').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    songUrl = URL.createObjectURL(f); song = new Audio(songUrl); song.loop = true; q('[data-s]').textContent = 'Song off';
    song.addEventListener('error', () => { if (song) { song = null; URL.revokeObjectURL(songUrl); songUrl = ''; q('[data-s]').textContent = 'That song would not play'; setTimeout(() => { if (alive && !song) q('[data-s]').textContent = 'Add a song'; }, 3000); } });
    setPlaying(true);
  });
  document.addEventListener('keydown', onKey, true); document.addEventListener('visibilitychange', onHide); window.addEventListener('hashchange', close);
  words(); stage.innerHTML = '<div class="loading">Getting the photos ready...</div>'; o.focus();
  try { list = order(await items); } catch (e) { list = []; }
  if (!alive) return { close };
  if (!list.length) { stage.innerHTML = '<div class="empty"><b>No photos to show</b>A slideshow leaves videos out.</div>'; q('.sl-bar').hidden = true; return { close }; }
  stage.innerHTML = '';
  setPlaying(true); go(1);
  return { close };
}
