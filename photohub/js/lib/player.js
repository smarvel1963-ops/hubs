// player.js - C:\MarvelApps\photohub\www\js\lib\player.js
// THE VIDEO PLAYER (0.30.0, Scott 12/15: "ohto app videos should always be able to full screen zoom in and out ff and rewind"). One player for
// every video in Photo Hub: the photo viewer (on the phone, picked, only in the cloud), the Private Vault and the Restore Lab.
//   - 10 seconds back / ahead: the two big buttons, or a double tap on the left / right side (keep tapping: 20, 30 ...). A bar to drag to any
//     spot. Speed 0.5x 1x 1.5x 2x. Sound on / off.
//   - zoom: pinch, the zoom button, or a double tap in the middle; drag to look around. The fingers are read by lib/swipe.js, the same as on a
//     photo, so a drag on a zoomed video moves it and never opens the next one.
//   - full screen: the button, or turn the phone sideways. The viewer itself fills the screen (class vfull), so it is the same player. The phone
//     app's window can't use the browser's own full screen (Capacitor switches it off at once), so native/shell.js fullScreen() hides the
//     phone's bars there; a browser's own full screen is used where there is one. Back leaves full screen first, then the video.
// <ph-video src poster size wait cant>: size = bytes of the file, wait = what it says until there is something to play, cant = when it can't play.
// The screen never leaves this element behind: taken off the page, it stops, gives the phone's video decoder back and leaves full screen.

import { icons } from '../icons.js';
import { esc } from '../ui.js';
import { attachSwipe } from './swipe.js';
import { fullScreen, keepOn, isPhoneApp } from '../native/shell.js';
import { STEP, SPEEDS, clock, side, spoken, wide, small, flat } from './player-rules.js';

const HIDE = 3000, SLOW = 15000, TWICE = 300, MORE = 700;   // the buttons go away while it plays (later for a screen reader or keys); two taps; more taps after a double tap
const WHOLE = 300 * 1024 * 1024;              // a video that can't be skipped through is read whole up to this size

/** The player as text, for a viewer that is drawn as text. */
export const videoHtml = (o = {}) => `<ph-video ${['src', 'poster', 'size', 'wait', 'cant'].filter((k) => o[k]).map((k) => `${k}="${esc(String(o[k]))}"`).join(' ')}></ph-video>`;

// ---------------------------------------------------------------- full screen (one at a time; it stays on from one video to the next)
let full = null;   // { host, ends: turned upright again it ends by itself, api: the browser's own full screen is on }
let left = null;   // the viewer where full screen was left with the phone still sideways: the next video there does not fill it again
const top = () => [...document.querySelectorAll('.viewer ph-video')].pop() || null;
const covered = () => !!document.querySelector('.sheet-backdrop, .send-back, .fixer, .slideshow, .tour, #mbPanel:not(.hidden)');
const behind = (el) => !!el.closest('#app');   // the photo in the page behind that opened this still has the focus: Space is not for that one now
const focused = (el) => { try { return !!el.querySelector(':focus-visible'); } catch (e) { return false; } };   // an old browser does not know the word
const paintFull = () => document.querySelectorAll('ph-video').forEach((p) => p.paint && p.paint());

function fill(p, why) {
  const host = p && p.closest('.viewer');
  if (!host || full) return;
  const sideways = why === 'button' && wide(p.shape()) && !flat();   // the phone app turns the screen by itself
  full = { host, ends: why === 'turn' || wide(p.shape()), api: false }; left = null;
  host.classList.add('vfull');
  fullScreen(true, sideways).then((api) => { if (full && full.host === host) full.api = full.api || api; else if (api) fullScreen(false); });
  paintFull();
}
/** -> true when a video was filling the screen. person: somebody wanted out (not: a photo came next, or the viewer is gone). */
export function leaveFull(person = true) {
  if (!full) return false;
  full.host.classList.remove('vfull'); left = person && flat() ? full.host : null; full = null;
  fullScreen(false); paintFull();
  return true;
}
/** The phone was turned: sideways fills the screen, upright again brings the rest back (not for a tall video you made full screen yourself). */
let was = flat();
function turned() {
  const now = flat();
  if (now === was) return;
  was = now;
  if (!now) { if (full && full.ends) leaveFull(); left = null; return; }
  if (small() && !full && !covered()) fill(top(), 'turn');
}
if (globalThis.screen && screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', turned);
if (typeof addEventListener === 'function') addEventListener('resize', turned);
if (typeof document !== 'undefined') for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, () => { if (!full) return; if (document.fullscreenElement || document.webkitFullscreenElement) full.api = true; else if (full.api) leaveFull(); });

// ---------------------------------------------------------------- the player
const Base = globalThis.HTMLElement || class {};
class Player extends Base {
  connectedCallback() {
    if (this.v) return;
    this.classList.add('vp', 'on');
    const b = (a, name, inner, cls = '') => `<button type="button" data-a="${a}" class="${cls}" aria-label="${name}" title="${name}">${inner}</button>`;
    this.innerHTML = `<video playsinline preload="metadata"></video>
      <div class="vp-jump l" aria-hidden="true"></div><div class="vp-jump r" aria-hidden="true"></div>
      <button type="button" class="vp-go" data-a="play" aria-label="Play">${icons.playOn}</button>
      <button type="button" class="vp-show" data-a="show">Show the buttons</button>
      <div class="vp-spin" aria-hidden="true"></div><div class="vwait" role="status" hidden></div>
      <div class="vp-ctl" data-ctl>
        <div class="vp-speeds" role="group" aria-label="Speed" hidden>${SPEEDS.map((s) => `<button type="button" data-s="${s}">${s}x</button>`).join('')}</div>
        <div class="vp-line"><span data-now>0:00</span><input type="range" min="0" max="1000" step="any" value="0" aria-label="Go to any spot"><span data-all></span></div>
        <div class="vp-btns"><div>${b('speed', 'Speed', '1x')}${b('sound', 'Sound off', icons.sound)}</div>
          <div>${b('back', `${STEP} seconds back`, icons.back10, 'big')}${b('play', 'Play', icons.playOn, 'big')}${b('ahead', `${STEP} seconds ahead`, icons.ahead10, 'big')}</div>
          <div>${b('zoom', 'Zoom', icons.zoom)}${b('full', 'Full screen', icons.full)}</div></div>
      </div>`;
    const q = (x) => this.querySelector(x), v = this.v = q('video');
    this.bar = q('input'); this.now = q('[data-now]'); this.all = q('[data-all]'); this.words = q('.vwait'); this.speeds = q('.vp-speeds');
    this.size = Number(this.getAttribute('size')) || 0; this.waitWords = this.getAttribute('wait') || ''; this.cant = this.getAttribute('cant') || 'This video can\'t play here.';
    this.addEventListener('click', (e) => { this.slow = !e.detail; this.press(e); });   // no finger behind it: a screen reader or a key
    this.addEventListener('focusin', () => this.wake());
    this.bar.addEventListener('input', () => this.drag());
    this.bar.addEventListener('change', () => this.drop());
    for (const n of ['pointercancel', 'touchcancel']) this.bar.addEventListener(n, () => { if (this.held) this.drop(); });   // a call came in between
    this.bar.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); this.jump(d * STEP); } });
    const on = (n, f) => v.addEventListener(n, f);
    on('loadedmetadata', () => { if (v.duration === Infinity) this.measure(); this.paint(); });
    for (const n of ['durationchange', 'timeupdate', 'volumechange', 'ratechange']) on(n, () => this.paint());
    on('play', () => { this.classList.add('started'); this.light(true); this.wake(); this.paint(); });
    on('pause', () => { this.light(false); this.wake(); this.paint(); });
    on('ended', () => { this.classList.remove('started', 'busy'); this.wake(); this.paint(); });
    on('waiting', () => this.classList.add('busy'));
    for (const n of ['playing', 'seeked', 'canplay', 'pause']) on(n, () => { this.classList.remove('busy'); if (n === 'seeked' && this.next != null) { const t = this.next; this.next = null; this.to(t); } });
    on('error', () => { if (this.v.getAttribute('src')) this.failed(); });
    this.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.wake(); });
    this.keys = (e) => this.key(e); document.addEventListener('keydown', this.keys, true);
    this.hid = () => { if (document.visibilityState !== 'hidden') return; if (this.held) this.drop(); if (isPhoneApp()) v.pause(); }; document.addEventListener('visibilitychange', this.hid);   // never sound from a phone in your pocket
    if (this.getAttribute('poster')) this.poster(this.getAttribute('poster'));
    this.load(this.getAttribute('src') || '');
    if (full && full.host === this.closest('.viewer')) this.paint(); else if (small() && flat() && !covered() && left !== this.closest('.viewer')) fill(this, 'turn');   // opened with the phone sideways already
  }

  disconnectedCallback() {
    const v = this.v; if (!v) return;
    this.off = true; clearTimeout(this.hideT); clearTimeout(this.tapT); clearTimeout(this.sayT);
    document.removeEventListener('keydown', this.keys, true); document.removeEventListener('visibilitychange', this.hid);
    if (this.reading) this.reading.abort();
    this.light(false); v.pause(); v.removeAttribute('src'); v.load();
    if (this.own) URL.revokeObjectURL(this.own);
    // the next video of a swipe is in the same viewer by now: full screen stays; a photo, or no viewer any more: it ends
    if (full) setTimeout(() => { if (full && !(full.host.isConnected && full.host.querySelector('ph-video'))) leaveFull(false); }, 0);
  }

  /** The screen stays on while it plays. Remembered here: a file that is swapped stops without saying 'pause'. */
  light(on) { if (on !== !!this.lit) { this.lit = on; keepOn(on); } }

  // -------------------------------------------------------------- what it plays
  /** A new address: '' = not there yet (it shows its picture and what it waits for). */
  load(src) {
    const v = this.v; if (!v || this.off) return;
    this.src = src; this.tried = false; this.broken = false; this.next = null; this.waits = null;
    if (src) { this.light(false); v.src = src; }
    this.say(src ? '' : this.waitWords); this.paint();
  }
  poster(url) { if (this.v && url) this.v.poster = url; }
  /** Words over the picture. long = they stay. */
  say(text, long = true) {
    if (!this.words) return;
    clearTimeout(this.sayT); this.words.textContent = text || ''; this.words.hidden = !text;
    if (text && !long) this.sayT = setTimeout(() => this.say(''), 4000);
  }
  ready() { return !!this.src && !this.broken; }
  shape() { return [this.v.videoWidth, this.v.videoHeight]; }
  /** How long it is, in seconds (0 = not known yet). */
  long() { const d = this.v.duration; return Number.isFinite(d) ? d : 0; }
  /** Some recordings don't say how long they are: a look at the end tells. */
  measure() {
    const v = this.v; let done = false;
    const end = () => { if (done || !Number.isFinite(v.duration)) return; done = true; v.removeEventListener('durationchange', end); v.currentTime = 0; };
    v.addEventListener('durationchange', end); v.currentTime = 1e7;
  }
  /** Can it go to any spot? (Not when a phone hands a video over only from the start.) */
  anySpot() { const s = this.v.seekable; return s.length > 0 && s.end(s.length - 1) > 0; }
  /** The whole video read into the app first: then every spot is there. at: go on there. -> true when that is tried. */
  whole(at) {
    if (this.reading) { this.waits = at; return true; }   // (on its way)
    if (this.tried || !this.src || this.src.startsWith('blob:') || this.size > WHOLE) return false;
    this.tried = true; this.waits = at;
    const stop = this.reading = new AbortController(), v = this.v;
    this.say('Getting the video ready...');
    fetch(this.src, { signal: stop.signal }).then((r) => { if (!r.ok || Number(r.headers.get('Content-Length')) > WHOLE) { stop.abort(); throw new Error('no'); } return r.blob(); }).then((b) => {
      this.reading = null; if (this.off) return;
      const go = !v.paused || !!this.went, speed = v.playbackRate;   // asked now: it may have been paused meanwhile
      this.light(false); this.own = URL.createObjectURL(b); v.src = this.own; v.defaultPlaybackRate = v.playbackRate = speed; this.say('');
      v.addEventListener('loadedmetadata', () => { const t = this.waits; this.waits = null; if (t) this.to(t); if (go && !this.held) this.start(); }, { once: true });
    }).catch(() => { this.reading = null; if (!this.off) { this.waits = null; if (v.error) this.failed(); else this.say('This video can only play from the start here.', false); } });
    return true;
  }
  failed() {
    if (this.reading) return;
    const e = this.v.error, kind = e && (e.code === 3 || /NO_SUPPORTED|DECODE/i.test(e.message || ''));   // the kind of video is the trouble, not the way to it
    if (isPhoneApp() && !kind && this.whole(this.v.currentTime || 0)) return;   // the phone's own copy, read in one go, may still play
    this.light(false); this.broken = true; this.say(this.cant); this.paint(); this.dispatchEvent(new CustomEvent('cant'));
  }

  // -------------------------------------------------------------- play, go to a spot
  start() { if (isPhoneApp() && document.visibilityState === 'hidden') return; const p = this.v.play(); if (p && p.catch) p.catch(() => {}); }   // a video that can't play says so by itself ('error')
  toggle() { if (!this.ready()) return; if (this.v.paused || this.v.ended) this.start(); else this.v.pause(); }
  to(t) {
    const d = this.long(), v = this.v; if (!this.ready()) return;
    t = Math.max(0, d ? Math.min(t, d) : t);
    if (this.waits != null) { this.waits = t; this.paint(); return; }   // the file is being read: it goes on there
    if (v.readyState > 0 && d && !this.anySpot()) { if (!this.whole(t)) { if (t < 0.5) v.currentTime = 0; else this.say('This video can only play from the start here.', false); } return; }
    if (v.seeking && this.held) { this.next = t; return; }   // the finger is faster than the video: the last spot counts
    v.currentTime = t; this.paint();
  }
  /** Where it is, or is on its way to. */
  spotNow() { return this.next != null ? this.next : this.waits != null ? this.waits : this.v.currentTime; }
  jump(sec) { const again = this.v.ended && sec < 0; this.to(this.spotNow() + sec); if (again) this.start(); this.wake(); }
  drag() {
    if (!this.held) { this.held = true; this.went = !this.v.paused && !this.v.ended; if (this.went) this.v.pause(); }
    this.spot = (Number(this.bar.value) / 1000) * this.long(); this.to(this.spot); this.paint(); this.wake();
  }
  drop() { if (!this.held) this.drag(); this.held = false; this.next = null; this.to(this.spot); if (this.went) this.start(); this.went = false; this.paint(); this.wake(); }

  // -------------------------------------------------------------- taps, buttons, keys
  /** A tap on the picture (lib/swipe.js): two on a side = 10 seconds, two in the middle = zoom, one = the buttons (a mouse: play / pause). */
  tap(x, y, mouse, zoom) {
    const r = this.getBoundingClientRect(), at = side((x - r.left) / Math.max(1, r.width)), t = Date.now(), l = this.last, run = this.run;
    if (run && run.at === at && t - run.t < MORE) { run.t = t; run.n++; this.skip(run); return; }
    if (l && t - l.t < TWICE && Math.hypot(x - l.x, y - l.y) < 40) {
      this.last = null; clearTimeout(this.tapT);
      if (at && this.ready()) { this.run = { at, t, n: 1 }; this.skip(this.run); } else zoom(x, y);
      return;
    }
    this.last = { t, x, y }; this.run = null; clearTimeout(this.tapT);
    this.tapT = setTimeout(() => { this.last = null; if (mouse) this.toggle(); else if (this.classList.contains('on')) this.hide(); else this.wake(); }, TWICE);
  }
  skip({ at, n }) {
    this.jump(at * STEP);
    const el = this.querySelector(at < 0 ? '.vp-jump.l' : '.vp-jump.r');
    el.textContent = `${n * STEP} seconds`; el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
  }
  press(e) {
    const s = e.target.closest('[data-s]'), b = e.target.closest('[data-a]'), v = this.v;
    if (s) { v.defaultPlaybackRate = v.playbackRate = Number(s.dataset.s); this.speeds.hidden = true; this.paint(); this.wake(); return; }
    if (!b) return;
    const a = b.dataset.a;
    if (a !== 'speed') this.speeds.hidden = true;
    if (a === 'play') this.toggle();
    else if (a === 'back' || a === 'ahead') this.jump(a === 'back' ? -STEP : STEP);
    else if (a === 'speed') this.speeds.hidden = !this.speeds.hidden;
    else if (a === 'sound') v.muted = !v.muted;
    else if (a === 'zoom') this.dispatchEvent(new CustomEvent('vp-zoom', { bubbles: true }));
    else if (a === 'full' && !leaveFull()) fill(this, 'button');
    this.wake();
  }
  key(e) {
    if (top() !== this || covered() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { if (leaveFull()) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
    const t = e.target, typing = t && /^(TEXTAREA|SELECT)$/.test(t.tagName) || (t && t.tagName === 'INPUT' && t !== this.bar), k = e.key.toLowerCase();
    if (typing || e.repeat && 'fmk '.includes(k) || (k === ' ' && t && t.tagName === 'BUTTON' && !behind(t))) return;
    if (k === ' ' || k === 'k') this.toggle(); else if (k === 'j') this.jump(-STEP); else if (k === 'l') this.jump(STEP);
    else if (k === 'm') this.v.muted = !this.v.muted; else if (k === 'f') { if (!leaveFull()) fill(this, 'button'); } else return;
    if (t && t.tagName === 'BUTTON' && behind(t)) t.blur();
    e.preventDefault(); this.wake();
  }

  // -------------------------------------------------------------- what you see
  /** The buttons show, and go away again while it plays. */
  wake() {
    this.classList.add('on'); clearTimeout(this.hideT);
    if (!this.v.paused && !this.held) this.hideT = setTimeout(() => { if (this.speeds.hidden && !focused(this)) this.hide(); else this.wake(); }, this.slow ? SLOW : HIDE);
  }
  hide() { clearTimeout(this.hideT); this.speeds.hidden = true; this.classList.remove('on'); }
  paint() {
    const v = this.v; if (!v || this.off) return;
    const d = this.long(), t = this.held ? this.spot || 0 : this.spotNow(), c = this.classList, going = (!v.paused && !v.ended) || !!this.went;
    c.toggle('playing', going); c.toggle('ready', this.ready());
    const full = !!this.closest('.vfull');
    this.now.textContent = clock(t); this.all.textContent = d ? clock(d) : '';
    if (!this.held) this.bar.value = d ? (t / d) * 1000 : 0;
    this.bar.disabled = !d; this.bar.style.setProperty('--p', `${d ? Math.min(100, (t / d) * 100) : 0}%`); this.bar.setAttribute('aria-valuetext', spoken(t, d));
    const set = (a, name, inner) => this.querySelectorAll(`[data-a="${a}"]`).forEach((b) => { if (b.dataset.is === name) return; b.dataset.is = name; b.setAttribute('aria-label', name); if (b.title) b.title = name; b.innerHTML = inner; });
    set('play', going ? 'Pause' : 'Play', going ? icons.pauseOn : icons.playOn);
    set('sound', v.muted ? 'Sound on' : 'Sound off', v.muted ? icons.mute : icons.sound);
    set('full', full ? 'Leave full screen' : 'Full screen', full ? icons.unfull : icons.full);
    const s = `${v.playbackRate}x`, b = this.querySelector('[data-a="speed"]');
    if (b.textContent !== s) b.textContent = s;
    for (const x of this.speeds.children) { const on = Number(x.dataset.s) === v.playbackRate; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }
  }
}
if (globalThis.customElements && !customElements.get('ph-video')) customElements.define('ph-video', Player);

/** A video on its own, over the screen (the Restore Lab). It plays right away: a tap opened it. -> the player */
export function openVideo({ src, poster = '', size = 0, name = '', text = '', cant = '', onCant = null }) {
  const n = document.createElement('div');
  n.className = 'viewer';
  n.innerHTML = `<div class="vbody"><div class="top"><button class="icon-btn" id="vclose" aria-label="Close">${icons.close}</button><span style="flex:1"></span></div>
    <div class="stage">${videoHtml({ src, poster, size, cant })}</div><div class="info"><b>${esc(name)}</b>${text ? `<br>${esc(text)}` : ''}</div></div>`;
  const close = () => n.remove(), p = n.querySelector('ph-video');
  n.querySelector('#vclose').addEventListener('click', close);
  attachSwipe(n, { canPrev: () => false, canNext: () => false, prev: () => {}, next: () => {}, close });
  if (onCant) p.addEventListener('cant', onCant);
  document.body.appendChild(n);
  p.start();
  return p;
}
