// fix-video.js - C:\MarvelApps\photohub\www\js\screens\fix-video.js
// 0.22.0 FIX A VIDEO (Scott 12/12: "light, color, turn / straighten on the phone, saved as a NEW copy"). Opens over the viewer:
//   - three still pictures of the video show the fix, Before / After, like a photo. One fix for the whole video, worked out on all three.
//   - Light & contrast, Color, Faded color (the same tables as a photo, lib/fix.js), Turn (a quarter at a time) and Straighten.
//   - Make copy: the phone draws the whole video again (androidx.media3). It says first how long and how much space, shows how far it is, and
//     can be stopped. Up to 10 minutes of video. The original never changes.
//   - a video whose end is missing: says how much of it can be read and offers to save that part. One that can't be read at all: says so plainly.
// No steadying: the phone's video tools have no real one, and a fake one would only crop and blur (12/12).
// 0.38.2 (Scott 12/27: "Videos need repair button too"): a video that is only in the cloud comes to the phone first - right away on Wi-Fi, after
//   a tap on mobile data (it says how big it is) - then the same Fix. A file that is only zeros says so (there is no video in it to fix).

import { icons } from '../icons.js';
import { esc } from '../ui.js';
import * as F from '../lib/fix.js';
import * as VF from '../native/video-fix.js';
import * as rough from '../lib/rough.js';
import { getNetwork } from '../native/network.js';
import * as cloudList from '../lib/cloud-list.js';

export const canFixVideo = VF.canFixVideo;
const long = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? `${s} second${s === 1 ? '' : 's'}` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} sec` : ''}`; };
const mb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
const WHY = {
  TOO_LONG: ['This video is too long', 'Photo Hub can fix videos up to 10 minutes. A longer one would keep your phone busy and hot for a long time.'],
  TOO_BIG: ['This video is too big', 'Photo Hub can fix videos up to 4K.'],
  PHONE_FULL: ['Your phone is nearly full', 'The fixed video is a new copy, so it needs room. Free up some space first (Cloud page, Clean Up).'],
  EMPTY: ['There is no video in this file', 'This file is only zeros - the video itself never got copied into it, so there is nothing here to fix. It has to be copied in again from where it came from.'],
  CLOUD_UNREADABLE: ['This video can\'t be read', 'A camera writes the list of where everything is at the very end. When a recording was cut off before that - a dead battery, a full card - no app on the phone can play it. The copy in your cloud backup is exactly the file that was saved.'],
  OFFLINE: ['You are offline', 'This video is in your cloud backup. Connect to the internet, then tap Fix again.'],
  UNREADABLE: ['This video can\'t be read', 'A camera writes the list of where everything is at the very end. When a recording was cut off before that - a dead battery, a full card - no app on the phone can play it. The Restore Lab on Home can often put it back together: send this video there with the "Send to" button.'],
};
const img = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('This video could not be shown')); i.src = url; });

/** opts: { openCopy(item), onSaved(result) } */
export function openFixVideo(item, opts = {}) {
  const o = document.createElement('div');
  o.className = 'fixer'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Fix this video');
  o.innerHTML = `<div class="fx-top"><button class="icon-btn" data-x aria-label="Close">${icons.close}</button><h2>${icons.wand} Fix</h2><span class="fx-sp"></span><button class="fx-save" data-save disabled>Make copy</button></div>
    <div class="fx-stage" data-stage><div class="loading">Looking at your video...</div></div><div class="fx-panel" data-panel hidden></div>`;
  document.body.appendChild(o);
  const stage = o.querySelector('[data-stage]'), panel = o.querySelector('[data-panel]'), saveBtn = o.querySelector('[data-save]'), view = document.createElement('canvas');
  view.className = 'fx-canvas';
  let alive = true, seen = null, frames = [], at = 1, state = null, before = false, working = false, done = false, part = 0;
  const onKey = (e) => { if (!o.isConnected) { document.removeEventListener('keydown', onKey); return; } if (e.key === 'Escape' && !working) { e.preventDefault(); e.stopPropagation(); close(); } };
  const close = () => { alive = false; o.remove(); document.removeEventListener('keydown', onKey); VF.release(); };
  document.addEventListener('keydown', onKey);
  o.querySelector('[data-x]').addEventListener('click', () => { if (!working) close(); });
  const sorry = (k, extra = '') => { const [h, t] = WHY[k] || ['Could not fix this video', '']; stage.innerHTML = `<div class="empty"><b>${h}</b>${esc(extra || t)}</div>`; };

  // 0.38.2 a cloud video: it comes in first. On mobile data only after a tap, with how big it is.
  const bigOf = () => Number(item.size) || Number((cloudList.find && cloudList.find(item.sha256) || {}).size) || 0;
  async function bringIn() {
    if (!item.cloud) return true;
    const big = bigOf(), n = await getNetwork().catch(() => ({ connected: true, type: 'unknown' }));
    if (away()) return false;
    if (n.type === 'none') { sorry('OFFLINE'); return false; }   // not known (the check failed): it asks, below
    if (n.type !== 'wifi') {
      stage.innerHTML = `<div class="empty fx-in"><b>This video is in your cloud backup</b>It comes to this phone first${big ? ` - ${esc(mb(big))}` : ''}. You are not on Wi-Fi, so that uses your phone's data.<button class="pill-btn" data-in>${icons.cloud} Bring it in</button></div>`;
      await new Promise((ok) => stage.querySelector('[data-in]').addEventListener('click', ok, { once: true }));
      if (away()) return false;
    }
    stage.innerHTML = `<div class="loading" data-inw>Getting your video from your cloud backup${big ? ` (${esc(mb(big))})` : ''}...</div>`;
    return true;
  }
  const away = () => { if (alive && !o.isConnected) { close(); return true; } return !alive; };   // review 12/27: the page was taken away (another screen opened) - same as Close
  const coming = (got, total) => { if (away()) return; const w = stage.querySelector('[data-inw]'); if (w) w.textContent = total > 0 ? `Getting your video from your cloud backup... ${Math.min(99, Math.floor((got * 100) / total))}% (${mb(got)} of ${mb(total)})` : `Getting your video from your cloud backup... ${mb(got)}`; };

  (async () => {
    try {
      if (!(await bringIn())) return;
      const r = await VF.look(item, coming); if (away()) return;
      seen = r;
      if (r.refuse || !r.frames.length) { sorry(item.cloud && (r.refuse || 'UNREADABLE') === 'UNREADABLE' ? 'CLOUD_UNREADABLE' : r.refuse || 'UNREADABLE'); return; }
      const pics = await Promise.all(r.frames.map(img)); if (!alive) return;
      frames = pics.map((i) => { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); return { c, data: x.getImageData(0, 0, c.width, c.height) }; });
      at = Math.min(1, frames.length - 1);
      // one fix for the whole video: worked out on its stills side by side
      const w = Math.min(...frames.map((f) => f.c.width)), h = Math.min(...frames.map((f) => f.c.height)), all = document.createElement('canvas'); all.width = w * frames.length; all.height = h;
      const x = all.getContext('2d', { willReadFrequently: true }); frames.forEach((f, i) => x.drawImage(f.c, i * w, 0, w, h));
      const plan = F.analyze(x.getImageData(0, 0, all.width, all.height));
      part = r.readableMs < r.durationMs ? r.readableMs : 0;
      state = { plan, on: { light: plan.light.needed, color: plan.color.needed, fade: false, tilt: false, sharpen: false, grain: false, dust: false }, brightness: 0, angle: 0, turn: 0 };
      stage.innerHTML = ''; stage.appendChild(view); stage.insertAdjacentHTML('beforeend', '<span class="fx-tag" data-tag>After</span>');
      panel.hidden = false; draw(); paint();
    } catch (e) { if (alive) { const k = e && e.code; if (k === 'EMPTY' || k === 'TOO_LONG' || k === 'PHONE_FULL') sorry(k); else sorry('', (e && e.message) || String(e)); } }
  })();

  const settings = () => { const s = F.settingsFor(state); return { luts: s.luts, sat: s.sat, angle: s.angle, turn: state.turn, endMs: part }; };
  const nothing = (s) => F.isIdentity(s.luts) && !(s.sat > 1) && !s.angle && !s.turn && !s.endMs;
  // only turned (or only cut short): the same pictures, so the same size. Anything else is drawn again, at the size the phone's video writer uses
  const again = (s) => !F.isIdentity(s.luts) || s.sat > 1 || !!s.angle;
  const bytes = (s) => (again(s) && seen.redrawn ? seen.redrawn : seen.size) * (part ? part / seen.durationMs : 1);
  function paint() {
    if (!state || !alive) return;
    const f = frames[at], s = settings(), tag = stage.querySelector('[data-tag]');
    let src = f.c;
    if (!before) {
      const im = new ImageData(new Uint8ClampedArray(f.data.data), f.c.width, f.c.height);
      F.repairAll(im, { ...s, sharpen: 0, grain: false, spots: [] }, f.c);
      src = document.createElement('canvas'); src.width = f.c.width; src.height = f.c.height; src.getContext('2d').putImageData(im, 0, 0);
    }
    const turn = before ? 0 : s.turn, angle = before ? 0 : s.angle, side = turn % 180 !== 0, W = side ? src.height : src.width, H = side ? src.width : src.height, os = angle ? F.outputSize(W, H, angle) : { width: W, height: H };
    view.width = os.width; view.height = os.height;
    const x = view.getContext('2d'); x.save(); x.translate(os.width / 2, os.height / 2); x.rotate(((angle + turn) * Math.PI) / 180); x.drawImage(src, -src.width / 2, -src.height / 2); x.restore();
    if (tag) tag.textContent = before ? 'Before' : 'After';
    const sz = panel.querySelector('[data-size]'); if (sz) sz.textContent = mb(bytes(s));
    if (!done && !working) saveBtn.disabled = nothing(s);
    for (const b of panel.querySelectorAll('[data-ba]')) { const on = (b.dataset.ba === '1') === before; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    for (const b of panel.querySelectorAll('[data-at]')) { const on = Number(b.dataset.at) === at; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  }
  const chip = (k, label, sub, on) => `<button class="fx-chip ${on ? 'on' : ''}" data-t="${k}" aria-pressed="${on}"><span class="fx-box">${on ? icons.check : ''}</span><span class="fx-l">${esc(label)}<small>${esc(sub)}</small></span></button>`;
  function draw() {
    const p = state.plan, on = state.on, ms = part || seen.durationMs, names = ['Start', 'Middle', 'End'];
    panel.innerHTML = `${part ? `<p class="fx-part"><b>The end of this video is missing.</b> It should be ${long(seen.durationMs)}, but only the first ${long(part)} can be read - the recording was cut off. The copy will have that part; the rest can't be brought back.</p>` : ''}
      <div class="fx-ba" role="group" aria-label="Compare"><button data-ba="0">After</button><button data-ba="1">Before</button><span class="fx-sp"></span>${frames.length > 1 ? frames.map((f, i) => `<button data-at="${i}">${names[i]}</button>`).join('') : ''}</div>
      <div class="fx-err" data-err hidden></div>
      <div class="fx-chips">${chip('light', 'Light & contrast', p.light.needed ? p.light.words : 'Looks fine', on.light)}${chip('color', 'Color', p.color.needed ? p.color.words : 'Looks fine', on.color)}${chip('fade', 'Faded color', p.fade.words, on.fade)}<button class="fx-chip ${state.turn ? 'on' : ''}" data-quarter><span class="fx-box">${icons.refresh}</span><span class="fx-l">Turn<small>${state.turn ? `${state.turn}°` : 'A quarter at a time'}</small></span></button></div>
      <label class="fx-slider"><span>Brightness</span><input type="range" min="-100" max="100" step="5" value="${Math.round(state.brightness * 100)}" data-s="bright" aria-label="Brightness"></label>
      <label class="fx-slider"><span>Straighten</span><input type="range" min="${-F.MAX_ANGLE * 10}" max="${F.MAX_ANGLE * 10}" step="1" value="${Math.round(state.angle * 10)}" data-s="angle" aria-label="Straighten"><b data-angle>${state.angle.toFixed(1)}°</b></label>
      <p class="fx-note">A new video of ${long(ms)} - about <span data-size></span>. Making it can take about as long as it plays, sometimes longer. It uses battery and the phone gets warm, so plug it in for a long one and keep Photo Hub open.${seen.hdr ? ' This is an HDR video: with a light or color fix the copy has normal colors.' : ''}</p>
      <p class="fx-note">Made right here on your phone - nothing is uploaded to fix it. Your original stays exactly as it is.${item.cloud ? ' It came in from your cloud backup; the fixed copy is a new video on this phone.' : ''}</p>`;
  }
  panel.addEventListener('click', (e) => {
    if (!state || working || done) return;
    const b = e.target.closest('[data-ba]'), a = e.target.closest('[data-at]'), t = e.target.closest('[data-t]');
    if (b) { before = b.dataset.ba === '1'; paint(); return; }
    if (a) { at = Number(a.dataset.at); paint(); return; }
    if (e.target.closest('[data-quarter]')) { state.turn = (state.turn + 90) % 360; before = false; draw(); paint(); return; }
    if (t) { const k = t.dataset.t, on = state.on; on[k] = !on[k]; if (k === 'fade' && on.fade) { on.light = false; on.color = false; } if (k !== 'fade' && on[k]) on.fade = false; if (!on.light && !on.fade) state.brightness = 0; before = false; draw(); paint(); }
  });
  panel.addEventListener('input', (e) => {
    const s = e.target.closest('[data-s]'); if (!s || !state || working || done) return;
    if (s.dataset.s === 'bright') { state.brightness = Number(s.value) / 100; if (!state.on.light && !state.on.fade) { state.on.light = true; const c = panel.querySelector('[data-t="light"]'); c.classList.add('on'); c.setAttribute('aria-pressed', 'true'); c.querySelector('.fx-box').innerHTML = icons.check; } } else { state.angle = Number(s.value) / 10; state.on.tilt = !!state.angle; panel.querySelector('[data-angle]').textContent = `${state.angle.toFixed(1)}°`; }
    before = false; paint();
  });
  saveBtn.addEventListener('click', async () => {
    if (!state || working || done) return;
    const s = settings(); if (nothing(s)) return;
    working = true; saveBtn.disabled = true; before = false; paint();
    const was = panel.innerHTML;
    panel.innerHTML = `<div class="fx-going"><b data-pct>Starting...</b><div class="bar"><i data-bar style="width:0%"></i></div><p class="fx-note">Keep Photo Hub open. Your original is not touched.</p><button class="pill-btn" data-stop>Stop</button></div>`;
    panel.querySelector('[data-stop]').addEventListener('click', (e) => { e.currentTarget.disabled = true; e.currentTarget.textContent = 'Stopping...'; VF.stop(); });
    try {
      const r = await VF.make(item, s, seen, (p) => { const b = panel.querySelector('[data-bar]'); if (b) { b.style.width = `${p}%`; panel.querySelector('[data-pct]').textContent = `${p}% done`; } });
      rough.copyTo(item, r.item); working = false; done = true; if (!alive) return;
      saveBtn.hidden = true;
      // a phone that can't write a video as big as this one makes a smaller copy: say so
      const tall = (s.turn % 180 !== 0) !== (seen.height > seen.width), sz = (a, b) => `${tall ? Math.min(a, b) : Math.max(a, b)} x ${tall ? Math.max(a, b) : Math.min(a, b)}`;
      const want = s.angle ? F.outputSize(seen.width, seen.height, s.angle) : { width: seen.width, height: seen.height }, less = r.width > 0 && r.height > 0 && Math.max(r.width, r.height) < Math.max(want.width, want.height) * 0.95;
      panel.innerHTML = `<div class="fx-done"><div class="ico">${icons.check}</div><b>Fixed copy saved</b><p>${esc(r.name || '')} - ${r.sameFolder ? 'It is next to the original.' : `It is in ${esc(String(r.folder || '').replace(/\/$/, '').split('/').join(' › '))}.`} Your original has not changed.</p>${less ? `<p class="fx-note" data-less>This phone can't write a video as big as the original, so the copy is ${sz(r.width, r.height)} (the original is ${sz(seen.width, seen.height)}).</p>` : ''}
        <div class="fx-acts">${r.item && opts.openCopy ? '<button class="pill-btn" data-see>See the copy</button>' : ''}<button class="pill-btn" data-done>Done</button></div></div>`;
      panel.querySelector('[data-done]').addEventListener('click', close);
      const see = panel.querySelector('[data-see]'); if (see) see.addEventListener('click', () => { close(); opts.openCopy(r.item); });
      import('../backup/runner.js').then((m) => m.kick()).catch(() => {});   // the copy backs up like any new video
      if (opts.onSaved) opts.onSaved(r);
    } catch (e) {
      working = false; if (!alive) return;
      panel.innerHTML = was; draw(); paint();
      const el = panel.querySelector('[data-err]'); el.textContent = e && e.code === 'CANCELLED' ? 'Stopped. Nothing was saved.' : `Not saved: ${(e && e.message) || e}`; el.hidden = false;
    }
  });
  return { close };
}
