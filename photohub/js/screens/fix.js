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
//   - 0.22.0 (Scott 12/12) old and damaged pictures: Faded color, Grain and a stronger Sharpen for a soft picture come on by themselves only
//     when the photo clearly needs them. Dust & scratches never does: the person turns it on, every spot gets a ring, a tap keeps that spot.
//     A photo that is only in the cloud can be fixed too: it is fetched to look at it, and the copy is saved here.
//   - 0.23.0 (Scott 12/12) Crop and Turn: a box over the picture with four corners to drag (or drag the box), shapes to pick, and quarter turns.
// Whole-picture repair only: faces are never redrawn and nothing is invented (a speck is filled from the pixels right around it).

import { icons } from '../icons.js';
import { esc, openSheet } from '../ui.js';
import * as F from '../lib/fix.js';
import * as R from '../lib/repair.js';
import * as PF from '../native/photo-fix.js';
import { isNative } from '../native/media-library.js';
import * as rough from '../lib/rough.js';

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
  let alive = true, pv = null, state = null, before = false, saving = false, done = false, workKey = '', baseKey = '', base = null, raf = 0, rings = true, cropping = false, touched = false;
  // review 12/09: Fix has its own Escape (the viewer under it no longer sees the keys), and closing it deletes the preview copy
  const onKey = (e) => {
    if (!o.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (e.key === 'Escape' && !saving) { e.preventDefault(); e.stopPropagation(); leave(); }
  };
  const close = () => {
    alive = false; if (raf) cancelAnimationFrame(raf); o.remove();
    document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onSize);
    PF.release();
  };
  /** X, Back and Escape: what you set yourself is not thrown away without asking. */
  const leave = () => {
    if (saving || document.querySelector('.sheet-backdrop')) return;
    if (done || !touched || !state || F.changesNothing(F.settingsFor(state))) { close(); return; }
    openSheet({ icon: 'wand', title: 'Leave without saving?', body: 'Your changes to this photo are not saved yet. The original stays as it is either way.',
      actions: [{ label: 'Keep working', primary: true }, { label: 'Leave', onClick: close }] });
  };
  document.addEventListener('keydown', onKey);
  o.querySelector('[data-x]').addEventListener('click', leave);

  function suggested() {
    const p = state.plan;
    state.on = { light: p.light.needed, color: p.color.needed, tilt: p.tilt.needed, sharpen: p.soft.needed, fade: false, grain: p.grain.needed, dust: false };
    state.brightness = 0;
    state.angle = p.tilt.angle;
    state.quarter = 0; state.crop = null; state.shape = ''; cropping = false;   // the whole picture, the way it is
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
    const W = pv.canvas.width, H = pv.canvas.height;   // the small copy, upright
    const tag = stage.querySelector('[data-tag]');
    if (before) {
      view.width = W; view.height = H;
      view.getContext('2d').drawImage(pv.canvas, 0, 0);
      if (tag) tag.textContent = 'Before';
      paintRings(0); paintCrop();
      return;
    }
    const s = F.settingsFor(state);
    const bk = `${s.grain}#${s.spots.map((x) => `${x.x},${x.y}`).join('|')}`;
    if (bk !== baseKey) {    // dust and grain (the slowest steps) are kept apart, so the Brightness slider stays quick
      base = s.grain || s.spots.length ? F.repairAll(new ImageData(new Uint8ClampedArray(pv.data.data), W, H), s, pv.canvas, { second: false }) : pv.data;
      baseKey = bk; workKey = '';
    }
    const key = `${s.luts.map((t) => t.join(',')).join('|')}#${s.sharpen}#${s.reach}#${s.sat}`;
    if (key !== workKey) {   // the slow part (every pixel) only when light / color / sharpen changed - turning just redraws
      const img = new ImageData(new Uint8ClampedArray(base.data), W, H);
      F.repairAll(img, s, pv.canvas, { first: false });
      work.width = W; work.height = H;
      work.getContext('2d').putImageData(img, 0, 0);
      workKey = key;
    }
    const fin = F.finish(W, H, s.quarter, s.angle, cropping ? null : s.crop);   // while the box is open the whole picture shows under it
    if (s.angle || s.quarter || fin.width !== W || fin.height !== H) {
      view.width = fin.width; view.height = fin.height;
      const x = view.getContext('2d');
      x.save();
      x.translate(fin.W / 2 - fin.x, fin.H / 2 - fin.y);
      x.rotate(((s.quarter + s.angle) * Math.PI) / 180);
      x.drawImage(work, -W / 2, -H / 2);
      x.restore();
    } else {
      view.width = W; view.height = H;
      view.getContext('2d').drawImage(work, 0, 0);
    }
    if (tag) tag.textContent = 'After';
    paintRings(s.quarter + s.angle, fin); paintCrop();
    if (!done) saveBtn.disabled = saving || F.changesNothing(s);
  }
  // a ring around every spot: tap = keep that spot (a mole, a star, an earring), tap again = take it out
  function paintRings(angle, fin = null) {
    let box = stage.querySelector('[data-rings]');
    if (!state || !state.on.dust || before || done || cropping || !rings || !(state.spots || []).length) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.className = 'fx-rings'; box.dataset.rings = ''; stage.appendChild(box); }
    const v = view.getBoundingClientRect(), o2 = stage.getBoundingClientRect(), k = v.width / view.width, a = (angle * Math.PI) / 180, W = pv.canvas.width, H = pv.canvas.height;
    box.innerHTML = state.spots.map((s, i) => {
      const x = s.box.x + s.box.w / 2 - W / 2, y = s.box.y + s.box.h / 2 - H / 2, cx = fin.W / 2 - fin.x + x * Math.cos(a) - y * Math.sin(a), cy = fin.H / 2 - fin.y + x * Math.sin(a) + y * Math.cos(a);
      if (cx < 0 || cy < 0 || cx > view.width || cy > view.height) return '';
      const d = Math.max(26, (Math.max(s.box.w, s.box.h) + 8) * k);
      return `<button class="fx-ring ${s.keep ? 'keep' : ''}" data-i="${i}" aria-pressed="${!s.keep}" aria-label="Spot ${i + 1}: ${s.keep ? 'kept' : 'taken out'}" style="left:${(v.left - o2.left + cx * k - d / 2).toFixed(1)}px;top:${(v.top - o2.top + cy * k - d / 2).toFixed(1)}px;width:${d.toFixed(1)}px;height:${d.toFixed(1)}px"></button>`;
    }).join('');
  }
  // ---- the crop box (0.23.0): shares of the turned and straightened picture; drag a corner, or the box itself
  const SHAPES = [['', 'Any shape'], ['1', 'Square'], ['0.8', '4:5'], ['0.6667', '2:3'], ['1.5', '3:2'], ['1.3333', '4:3'], ['1.7778', '16:9']];
  function paintCrop() {
    let box = stage.querySelector('[data-crop]');
    if (!cropping || before || done) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.className = 'fx-crop'; box.dataset.crop = ''; box.innerHTML = '<div class="fx-cropbox" data-c="move"><i></i><i></i><i></i><i></i><b data-c="lt" tabindex="0" role="button" aria-label="Top left corner of the crop. Arrow keys move it."></b><b data-c="rt" tabindex="0" role="button" aria-label="Top right corner of the crop. Arrow keys move it."></b><b data-c="lb" tabindex="0" role="button" aria-label="Bottom left corner of the crop. Arrow keys move it."></b><b data-c="rb" tabindex="0" role="button" aria-label="Bottom right corner of the crop. Arrow keys move it."></b></div>'; stage.appendChild(box); }
    const v = view.getBoundingClientRect(), o2 = stage.getBoundingClientRect(), c = state.crop || [0, 0, 1, 1], b = box.firstElementChild;
    box.style.cssText = `left:${v.left - o2.left}px;top:${v.top - o2.top}px;width:${v.width}px;height:${v.height}px`;
    b.style.cssText = `left:${c[0] * 100}%;top:${c[1] * 100}%;width:${(c[2] - c[0]) * 100}%;height:${(c[3] - c[1]) * 100}%`;
  }
  let drag = null;
  /** The shape to keep, as shares of the picture (dragCrop). */
  const share = () => (Number(state.shape) || 0) * view.height / view.width;
  const cropTo = (c) => { state.crop = c; touched = true; paintCrop(); saveBtn.disabled = F.changesNothing(F.settingsFor(state)); };
  stage.addEventListener('keydown', (e) => {   // a corner with the arrow keys
    const b = cropping && !saving && !done && e.target.closest('b[data-c]'), go = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
    if (b && go) { e.preventDefault(); cropTo(F.dragCrop(state.crop || [0, 0, 1, 1], b.dataset.c, go[0], go[1], share())); }
  });
  stage.addEventListener('pointerdown', (e) => {
    const p = cropping && !saving && e.target.closest('[data-c]'); if (!p) return;
    e.preventDefault(); e.stopPropagation();
    drag = { part: p.dataset.c, x: e.clientX, y: e.clientY, from: state.crop || [0, 0, 1, 1], id: e.pointerId };
    try { stage.setPointerCapture(e.pointerId); } catch (x) { /* a made-up event */ }
  }, true);
  stage.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id || saving || done) return;
    const v = view.getBoundingClientRect();
    cropTo(F.dragCrop(drag.from, drag.part, (e.clientX - drag.x) / v.width, (e.clientY - drag.y) / v.height, share()));
  });
  for (const ev of ['pointerup', 'pointercancel']) stage.addEventListener(ev, () => { drag = null; });
  const cropWords = () => (F.wholeCrop(state.crop) ? 'The whole picture' : `${Math.round((state.crop[2] - state.crop[0]) * 100)}% x ${Math.round((state.crop[3] - state.crop[1]) * 100)}%`);
  const onSize = () => { if (!o.isConnected) { window.removeEventListener('resize', onSize); return; } if (pv && state) redraw(); };
  window.addEventListener('resize', onSize);
  function lookForDust() {
    if (!state.spots) state.spots = R.findDust(pv.data, state.plan.grain.noise).map((s) => ({ box: R.boxOf(s, pv.canvas.width), boxes: R.boxesOf(s, pv.canvas.width), keep: !!s.eye }));   // what could be an eye starts as kept
    return state.spots;
  }
  const dustWords = () => { const l = state.spots; if (!l) return 'Look for spots'; const n = l.filter((s) => !s.keep).length; return !l.length ? 'None found' : `${n} of ${l.length} taken out`; };
  stage.addEventListener('click', (e) => {
    const r = e.target.closest('.fx-ring'); if (!r || saving || done) return;
    const s = state.spots[Number(r.dataset.i)]; s.keep = !s.keep; redraw();
    const sub = panel.querySelector('[data-t="dust"] small'); if (sub) sub.textContent = dustWords();
  });
  // hold the picture = the original
  const holdOn = (e) => { if (!pv || done || cropping || e.target.closest('.fx-ring')) return; e.preventDefault(); before = true; paint(); paintBA(); };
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
    const found = [p.light.needed && 'light', p.color.needed && 'color', p.grain.needed && 'grain', p.soft.needed && 'a soft picture', p.tilt.needed && 'a tilt'].filter(Boolean);
    panel.innerHTML = `<div class="fx-ba" role="group" aria-label="Compare">
        <button data-ba="0">After</button><button data-ba="1">Before</button><span class="fx-hint">or hold the picture</span></div>
      <p class="fx-found">${found.length ? `Photo Hub fixed the ${listWords(found)}. Turn any fix off or on:` : 'This photo already looks good. Try a fix below if you like:'}${p.fade.maybe && !on.fade ? ' <span data-maybe>If this is an old, faded print, turn on <b>Faded color</b>.</span>' : ''}</p>
      <div class="fx-err" data-err hidden></div>
      <div class="fx-chips">
        ${chip('light', 'Light & contrast', p.light.needed ? p.light.words : 'Looks fine', on.light)}
        ${chip('color', 'Color', p.color.needed ? p.color.words : 'Looks fine', on.color)}
        ${chip('tilt', 'Straighten', on.tilt ? fmtAngle(state.angle) : p.tilt.needed ? fmtAngle(p.tilt.angle) : p.tilt.guess ? 'Might be tilted' : 'Looks level', on.tilt)}
        ${chip('sharpen', 'Sharpen', p.soft.needed ? p.soft.words : 'A little crisper', on.sharpen)}
        <button class="fx-chip ${cropping || !F.wholeCrop(state.crop) ? 'on' : ''}" data-cropsw aria-pressed="${cropping}"><span class="fx-box">${icons.crop}</span><span class="fx-l">Crop<small>${cropping ? 'Drag the corners' : cropWords()}</small></span></button>
        <button class="fx-chip ${state.quarter ? 'on' : ''}" data-quarter><span class="fx-box">${icons.refresh}</span><span class="fx-l">Rotate<small>${state.quarter ? `${state.quarter}°` : 'A quarter at a time'}</small></span></button>
      </div>
      ${cropping ? `<div class="fx-shapes">${SHAPES.map(([v, l]) => `<button class="chip ${String(state.shape) === v ? 'on' : ''}" data-shape="${v}">${l}</button>`).join('')}<button class="chip" data-size="0.9">Smaller</button><button class="chip" data-size="1.12">Bigger</button><button class="chip" data-cropoff>Whole picture</button><button class="pill-btn" data-cropok>Done</button></div>` : ''}
      <p class="fx-old">For old or damaged photos</p>
      <div class="fx-chips">
        ${chip('fade', 'Faded color', p.fade.words, on.fade)}
        ${chip('grain', 'Grain', p.grain.needed ? p.grain.words : 'Looks clean', on.grain)}
        ${chip('dust', 'Dust & scratches', dustWords(), on.dust)}
      </div>
      ${on.dust && state.spots ? (state.spots.length ? `<p class="fx-dust">A green ring = taken out. ${state.spots.some((s) => s.keep) ? 'A dashed ring = left alone. ' : ''}Tap a ring to change it - keep an eye, a mole, a star, an earring, or a white wire or plane trail in the sky. <button class="fx-link" data-ringsw>${rings ? 'Hide the rings' : 'Show the rings'}</button></p>` : '<p class="fx-dust">No dust or scratches found that Photo Hub is sure about.</p>') : ''}
      <label class="fx-slider"><span>Brightness</span><input type="range" min="-100" max="100" step="5" value="${Math.round(state.brightness * 100)}" data-s="bright" aria-label="Brightness"></label>
      <label class="fx-slider" data-turnrow ${on.tilt ? '' : 'hidden'}><span>Turn</span><input type="range" min="${-F.MAX_ANGLE * 10}" max="${F.MAX_ANGLE * 10}" step="1" value="${Math.round(state.angle * 10)}" data-s="angle" aria-label="Turn"><b data-angle>${fmtAngle(state.angle)}</b></label>
      <div class="fx-row"><button class="pill-btn" data-auto>${icons.sparkles} Auto</button></div>
      <p class="fx-note">${isNative() ? 'Fixed right here on your phone - nothing is uploaded to fix it.' : 'Fixed right here in your browser - nothing is uploaded to fix it.'} Your original stays exactly as it is: Save copy ${item.cloud && isNative() ? 'puts the fixed photo on this phone, in Pictures › Photo Hub › Fixed' : 'puts the fixed photo next to it'}, and it backs up like any photo.</p>`;
    paintBA();
  }
  panel.addEventListener('click', (e) => {
    if (!state || saving || done) return;
    const ba = e.target.closest('[data-ba]');
    if (ba) { before = ba.dataset.ba === '1'; paint(); paintBA(); return; }
    const t = e.target.closest('[data-t]');
    if (t) {
      const k = t.dataset.t; touched = true;
      state.on[k] = !state.on[k];
      if (k === 'fade' && state.on.fade) { state.on.light = false; state.on.color = false; }   // Faded color does both of those itself
      if ((k === 'light' || k === 'color') && state.on[k]) state.on.fade = false;
      if (k === 'fade' && !state.on.fade) state.brightness = 0;
      if (k === 'dust' && state.on.dust) { lookForDust(); rings = true; }
      if (k === 'tilt' && state.on.tilt && !state.angle) state.angle = state.plan.tilt.guess || 0;   // its best guess; the Turn slider for the rest
      if (k === 'light' && !state.on.light) state.brightness = 0;
      before = false;
      drawPanel(); redraw();
      return;
    }
    if (e.target.closest('[data-cropsw]') || e.target.closest('[data-cropok]')) { cropping = !cropping; before = false; stage.classList.toggle('cropping', cropping); drawPanel(); paint(); return; }
    const big = e.target.closest('[data-size]');
    if (big) { cropTo(F.sizeCrop(state.crop, Number(big.dataset.size))); return; }
    if (e.target.closest('[data-cropoff]')) { state.crop = null; state.shape = ''; before = false; drawPanel(); paint(); return; }
    const sh = e.target.closest('[data-shape]');
    if (sh) { state.shape = sh.dataset.shape; before = false; touched = true;   // (Before shows the picture as it was, so its size is not asked)
      if (state.shape) { const f = F.finish(pv.canvas.width, pv.canvas.height, state.quarter, F.settingsFor(state).angle); state.crop = F.cropFor(Number(state.shape), f.W, f.H, state.crop); } drawPanel(); paint(); return; }
    if (e.target.closest('[data-quarter]')) { touched = true; state.quarter = (state.quarter + 90) % 360; state.crop = F.turnCrop(state.crop); if (Number(state.shape)) state.shape = ''; before = false; drawPanel(); paint(); return; }
    if (e.target.closest('[data-ringsw]')) { rings = !rings; before = false; drawPanel(); redraw(); return; }
    if (e.target.closest('[data-auto]')) { suggested(); touched = false; stage.classList.remove('cropping'); before = false; drawPanel(); redraw(); }
  });
  panel.addEventListener('input', (e) => {
    if (!state || saving || done) return;
    const s = e.target.closest('[data-s]');
    if (!s) return;
    touched = true;
    if (s.dataset.s === 'bright') {
      state.brightness = Number(s.value) / 100;
      if (!state.on.light && !state.on.fade && state.brightness) {   // the slider is part of Light & contrast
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
    saving = true; drag = null; rings = false; if (cropping) { cropping = false; stage.classList.remove('cropping'); drawPanel(); paint(); } paintRings(0);
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
    panel.classList.add('busy');
    const errEl = panel.querySelector('[data-err]');
    if (errEl) errEl.hidden = true;
    try {
      const r = await PF.save(item, s, pv);
      rough.copyTo(item, r.item);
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
      : item.cloud ? `It is on this phone now, in ${esc(String(r.folder || '').replace(/\/$/, '').split('/').join(' › '))}.`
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
