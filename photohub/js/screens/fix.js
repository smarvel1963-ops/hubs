// fix.js - C:\MarvelApps\photohub\www\js\screens\fix.js
// 0.16.0 FIX - the photo viewer's Fix button (AI Projects f91198ed "AI picture and video repairs", 12/09: "run projects need through the
// nite"). Opens over the photo:
//   - Photo Hub looks at a small copy of the photo ON THE PHONE (lib/fix.js analyze - no paid AI service, nothing uploaded) and turns on
//     the fixes it thinks the photo needs: Light & contrast, Color (a yellow / blue / green cast), Straighten (a tilted horizon or
//     building, up to 6 degrees - turned on only when it is sure; when it only thinks so, its guess waits on the Straighten switch).
//     Sharpen is there to turn on.
//   - Before / After buttons, or hold the picture to see the original. Each fix is a switch; a Brightness slider, and a Turn slider
//     while Straighten is on. Auto puts back what Photo Hub suggested.
//   - Save copy: the same fix once on the full-size photo (native/photo-fix.js), saved as a NEW photo next to the original. The
//     original never changes. The copy is a normal photo, so the normal backup takes it.
// Whole-picture changes only: faces and the people in a photo are never changed (nothing is added, removed or retouched).

import { icons } from '../icons.js';
import { esc } from '../ui.js';
import * as F from '../lib/fix.js';
import * as PF from '../native/photo-fix.js';
import { isNative } from '../native/media-library.js';

export const canFix = PF.canFix;

const fmtAngle = (a) => `${a > 0 ? '+' : a < 0 ? '-' : ''}${Math.abs(a).toFixed(1)}°`;
function listWords(a) { return a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`; }

/** opts: { openCopy(item): opens the saved copy in the viewer, onSaved(result) } */
export function openFix(item, opts = {}) {
  const o = document.createElement('div');
  o.className = 'fixer';
  o.setAttribute('role', 'dialog');
  o.setAttribute('aria-label', 'Fix this photo');
  o.innerHTML = `<div class="fx-top">
      <button class="icon-btn" data-x aria-label="Close">${icons.close}</button><h2>${icons.wand} Fix</h2><span class="fx-sp"></span>
      <button class="fx-save" data-save disabled>Save copy</button></div>
    <div class="fx-stage" data-stage><div class="loading">Looking at your photo...</div></div>
    <div class="fx-panel" data-panel hidden></div>`;
  document.body.appendChild(o);
  const stage = o.querySelector('[data-stage]'), panel = o.querySelector('[data-panel]'), saveBtn = o.querySelector('[data-save]');
  const view = document.createElement('canvas');
  view.className = 'fx-canvas';
  const work = document.createElement('canvas');   // the fixed small copy, not turned yet
  let alive = true, pv = null, state = null, before = false, saving = false, done = false, workKey = '', raf = 0;
  // review 12/09: Fix has its own Escape (the viewer under it no longer sees the keys), and closing it deletes the preview copy
  const onKey = (e) => {
    if (!o.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (e.key === 'Escape' && !saving) { e.preventDefault(); e.stopPropagation(); close(); }
  };
  const close = () => {
    alive = false; if (raf) cancelAnimationFrame(raf); o.remove();
    document.removeEventListener('keydown', onKey);
    PF.release();
  };
  document.addEventListener('keydown', onKey);
  o.querySelector('[data-x]').addEventListener('click', () => { if (!saving) close(); });

  function suggested() {
    const p = state.plan;
    state.on = { light: p.light.needed, color: p.color.needed, tilt: p.tilt.needed, sharpen: false };
    state.brightness = 0;
    state.angle = p.tilt.angle;
  }

  PF.loadPreview(item).then((p) => {
    if (!alive) return;
    pv = p;
    state = { plan: F.analyze(p.data) };
    suggested();
    stage.innerHTML = '';
    stage.appendChild(view);
    stage.insertAdjacentHTML('beforeend', '<span class="fx-tag" data-tag>After</span>');
    panel.hidden = false;
    drawPanel();
    paint();
  }).catch((e) => {
    if (!alive) return;
    stage.innerHTML = `<div class="empty"><b>Could not fix this photo</b>${esc((e && e.message) || e)}</div>`;
  });

  // ---- the picture ----
  function redraw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }
  function paint() {
    if (!pv || !alive) return;
    const W = pv.canvas.width, H = pv.canvas.height;
    const tag = stage.querySelector('[data-tag]');
    if (before) {
      view.width = W; view.height = H;
      view.getContext('2d').drawImage(pv.canvas, 0, 0);
      if (tag) tag.textContent = 'Before';
      return;
    }
    const s = F.settingsFor(state);
    const key = `${s.luts.map((t) => t.join(',')).join('|')}#${s.sharpen}`;
    if (key !== workKey) {   // the slow part (every pixel) only when light / color / sharpen changed - turning just redraws
      const img = new ImageData(new Uint8ClampedArray(pv.data.data), W, H);
      F.applyLuts(img, s.luts);
      F.sharpen(img, s.sharpen);
      work.width = W; work.height = H;
      work.getContext('2d').putImageData(img, 0, 0);
      workKey = key;
    }
    if (s.angle) {
      const os = F.outputSize(W, H, s.angle);
      view.width = os.width; view.height = os.height;
      const x = view.getContext('2d');
      x.save();
      x.translate(os.width / 2, os.height / 2);
      x.rotate((s.angle * Math.PI) / 180);
      x.drawImage(work, -W / 2, -H / 2);
      x.restore();
    } else {
      view.width = W; view.height = H;
      view.getContext('2d').drawImage(work, 0, 0);
    }
    if (tag) tag.textContent = 'After';
    if (!done) saveBtn.disabled = saving || F.changesNothing(s);
  }
  // hold the picture = the original
  const holdOn = (e) => { if (!pv || done) return; e.preventDefault(); before = true; paint(); paintBA(); };
  const holdOff = () => { if (!before || !pv) return; before = false; paint(); paintBA(); };
  stage.addEventListener('pointerdown', holdOn);
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) stage.addEventListener(ev, holdOff);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---- the switches ----
  function chip(key, label, sub, on) {
    return `<button class="fx-chip ${on ? 'on' : ''}" data-t="${key}" aria-pressed="${on}"><span class="fx-box">${on ? icons.check : ''}</span><span class="fx-l">${esc(label)}<small>${esc(sub)}</small></span></button>`;
  }
  function paintBA() {
    for (const b of panel.querySelectorAll('[data-ba]')) { const on = (b.dataset.ba === '1') === before; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  }
  function drawPanel() {
    const p = state.plan, on = state.on;
    const found = [p.light.needed && 'light', p.color.needed && 'color', p.tilt.needed && 'a tilt'].filter(Boolean);
    panel.innerHTML = `<div class="fx-ba" role="group" aria-label="Compare">
        <button data-ba="0">After</button><button data-ba="1">Before</button><span class="fx-hint">or hold the picture</span></div>
      <p class="fx-found">${found.length ? `Photo Hub fixed the ${listWords(found)}. Turn any fix off or on:` : 'This photo already looks good. Try a fix below if you like:'}</p>
      <div class="fx-err" data-err hidden></div>
      <div class="fx-chips">
        ${chip('light', 'Light & contrast', p.light.needed ? p.light.words : 'Looks fine', on.light)}
        ${chip('color', 'Color', p.color.needed ? p.color.words : 'Looks fine', on.color)}
        ${chip('tilt', 'Straighten', on.tilt ? fmtAngle(state.angle) : p.tilt.needed ? fmtAngle(p.tilt.angle) : p.tilt.guess ? 'Might be tilted' : 'Looks level', on.tilt)}
        ${chip('sharpen', 'Sharpen', 'A little crisper', on.sharpen)}
      </div>
      <label class="fx-slider"><span>Brightness</span><input type="range" min="-100" max="100" step="5" value="${Math.round(state.brightness * 100)}" data-s="bright" aria-label="Brightness"></label>
      <label class="fx-slider" data-turnrow ${on.tilt ? '' : 'hidden'}><span>Turn</span><input type="range" min="${-F.MAX_ANGLE * 10}" max="${F.MAX_ANGLE * 10}" step="1" value="${Math.round(state.angle * 10)}" data-s="angle" aria-label="Turn"><b data-angle>${fmtAngle(state.angle)}</b></label>
      <div class="fx-row"><button class="pill-btn" data-auto>${icons.sparkles} Auto</button></div>
      <p class="fx-note">${isNative() ? 'Fixed right here on your phone - nothing is uploaded to fix it.' : 'Fixed right here in your browser - nothing is uploaded to fix it.'} Your original stays exactly as it is: Save copy puts the fixed photo next to it, and it backs up like any photo.</p>`;
    paintBA();
  }
  panel.addEventListener('click', (e) => {
    if (!state || saving || done) return;
    const ba = e.target.closest('[data-ba]');
    if (ba) { before = ba.dataset.ba === '1'; paint(); paintBA(); return; }
    const t = e.target.closest('[data-t]');
    if (t) {
      const k = t.dataset.t;
      state.on[k] = !state.on[k];
      if (k === 'tilt' && state.on.tilt && !state.angle) state.angle = state.plan.tilt.guess || 0;   // its best guess; the Turn slider for the rest
      if (k === 'light' && !state.on.light) state.brightness = 0;
      before = false;
      drawPanel(); redraw();
      return;
    }
    if (e.target.closest('[data-auto]')) { suggested(); before = false; drawPanel(); redraw(); }
  });
  panel.addEventListener('input', (e) => {
    if (!state || saving || done) return;
    const s = e.target.closest('[data-s]');
    if (!s) return;
    if (s.dataset.s === 'bright') {
      state.brightness = Number(s.value) / 100;
      if (!state.on.light && state.brightness) {   // the slider is part of Light & contrast
        state.on.light = true;
        const c = panel.querySelector('[data-t="light"]');
        if (c) { c.classList.add('on'); c.setAttribute('aria-pressed', 'true'); c.querySelector('.fx-box').innerHTML = icons.check; }
      }
    } else {
      state.angle = Number(s.value) / 10;
      const b = panel.querySelector('[data-angle]');
      if (b) b.textContent = fmtAngle(state.angle);
      const sub = panel.querySelector('[data-t="tilt"] small');
      if (sub) sub.textContent = fmtAngle(state.angle);
    }
    before = false;
    paintBA();
    redraw();
  });

  // ---- save ----
  saveBtn.addEventListener('click', async () => {
    if (!state || saving || done) return;
    const s = F.settingsFor(state);
    if (F.changesNothing(s)) return;
    saving = true;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
    panel.classList.add('busy');
    const errEl = panel.querySelector('[data-err]');
    if (errEl) errEl.hidden = true;
    try {
      const r = await PF.save(item, s, pv);
      if (!alive) return;
      done = true;
      saving = false;
      before = false;
      paint();
      saved(r);
      if (isNative()) import('../backup/runner.js').then((m) => m.kick()).catch(() => {});   // the copy backs up like any new photo
      if (opts.onSaved) opts.onSaved(r);
    } catch (e) {
      if (!alive) return;
      saving = false;
      saveBtn.textContent = 'Save copy';
      saveBtn.disabled = false;
      panel.classList.remove('busy');
      const el = panel.querySelector('[data-err]');
      if (el) { el.textContent = `Not saved: ${(e && e.message) || e}`; el.hidden = false; }
    }
  });

  function saved(r) {
    saveBtn.hidden = true;
    panel.classList.remove('busy');
    const where = !isNative() ? 'It is added to your photos here.'
      : r.sameFolder ? 'It is next to the original.'
      : `Android does not let apps add photos to the original's folder, so it is in ${esc(String(r.folder || '').replace(/\/$/, '').split('/').join(' › '))}.`;
    panel.innerHTML = `<div class="fx-done">
      <div class="ico">${icons.check}</div><b>Fixed copy saved</b>
      <p>${esc(r.name || '')} - ${where} Your original has not changed.</p>
      ${r.smaller ? `<p class="fx-note">This photo is very big for the memory free right now, so the copy is ${Number(r.width) || 0} x ${Number(r.height) || 0}.</p>` : ''}
      <div class="fx-acts">${r.item && opts.openCopy ? '<button class="pill-btn" data-see>See the copy</button>' : ''}${r.file ? `<button class="pill-btn" data-dl>${icons.share} Download</button>` : ''}<button class="pill-btn" data-done>Done</button></div></div>`;
    panel.querySelector('[data-done]').addEventListener('click', close);
    const see = panel.querySelector('[data-see]');
    if (see) see.addEventListener('click', () => { close(); opts.openCopy(r.item); });
    const dl = panel.querySelector('[data-dl]');
    if (dl) dl.addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(r.file);
      a.download = r.name || 'photo_fixed.jpg';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    });
  }
  return { close };
}
