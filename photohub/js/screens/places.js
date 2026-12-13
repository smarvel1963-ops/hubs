// places.js - C:\MarvelApps\photohub\www\js\screens\places.js
// PLACES SCREEN (0.7.0, Scott 11/22: "Yes, build Places"): your photos grouped by the town they were taken in, the town with the most
// photos first. Each card opens that town's photos. The first visit reads every photo's location (shown as "checked N of M");
// after that only new photos are read. Locations are read on the phone and never sent anywhere (lib/places.js).
// 0.24.0 (Scott 12/12): a map on top, drawn on the phone (lib/town-map.js) - drag it, pinch or + / - to zoom, tap a dot for its photos; and
// the towns of the photos that are only in the cloud are in the list too.

import { icons } from '../icons.js';
import { esc, askForPhotoAccess, openSheet } from '../ui.js';
import { canRead, thumbnailUrl, isNative, openAppSettings } from '../native/media-library.js';
import * as places from '../lib/places.js';
import { formatCount } from '../lib/timeline.js';
import * as tm from '../lib/town-map.js';
import * as account from '../lib/account.js';

export async function render(root, params, ctx) {
  let alive = true;
  const readable = canRead(ctx.access);
  try { await account.init(); } catch (e) { /* no sign-in on this build */ }
  const signedIn = account.available() && !!account.current();   // then your cloud photos have their towns here, even with nothing picked (like Trips)
  root.innerHTML = `<div class="screen">
    <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>Places</h1><span class="count" id="pcount"></span></div>
    <div class="note" id="pline"></div>
    <div class="tmap" id="tmap" hidden><canvas role="img" aria-label="A map with a dot for each of your places. The list below has the same places."></canvas>
      <div class="tmap-z"><button class="icon-btn" data-z="1.8" aria-label="Zoom in">+</button><button class="icon-btn" data-z="0.55" aria-label="Zoom out">&minus;</button><button class="icon-btn" data-z="0" aria-label="Show all places">${icons.pin}</button></div></div>
    <div class="album-grid" id="pgrid"></div>
    <p class="small-note" style="margin-top:18px">Where each photo was taken is read right here and never sent anywhere. The map is drawn right here too. Town names: GeoNames (CC BY 4.0). Map shapes: Natural Earth.</p>
  </div>`;
  root.querySelector('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#albums')));
  const line = root.querySelector('#pline');
  const grid = root.querySelector('#pgrid');

  const ask = () => { const b = root.querySelector('#ask'); if (b) b.addEventListener('click', async () => { const a = await askForPhotoAccess(ctx.access); ctx.setAccess(a); if (canRead(a)) ctx.rerender(); }); };
  if (!readable && !signedIn) {
    line.innerHTML = `<div class="empty"><div class="ico">${icons.pin}</div><b>Your places show up here</b>
      ${ctx.access.web ? 'Pick photos and Photo Hub sorts them by the town they were taken in.' : 'Allow photo access and Photo Hub sorts your photos by the town they were taken in.'}
      ${ctx.access.state === 'unavailable' ? '' : `<button class="primary-btn" id="ask">${ctx.access.web ? 'Pick photos' : 'Allow photo access'}</button>`}</div>`;
    ask();
    return () => { alive = false; };
  }

  const map = townMap(root.querySelector('#tmap'), ctx);
  let shown = '', there = [], turn = 0;   // there = the ones only in the cloud: they come a little later, the phone's do not wait for them
  async function drawGrid() {
    const my = ++turn, here = readable ? await places.locatedItems().catch(() => []) : [];
    if (!alive || my !== turn) return;
    const every = [...here, ...there], list = tm.townList(every);
    const sig = list.map((p) => `${p.key}:${p.count}`).join(',');
    if (sig === shown) return;
    shown = sig;
    map.show(tm.dots(every));
    root.querySelector('#pcount').textContent = list.length ? `${formatCount(list.length)} ${list.length === 1 ? 'place' : 'places'}` : '';
    grid.innerHTML = list.map((p, i) => `<button class="album-card" data-i="${i}" data-place="${esc(p.key)}">
      <span class="ph">${icons.pin}</span><span class="meta"><b>${esc(p.label)}</b><span>${formatCount(p.count)} ${p.count === 1 ? 'item' : 'items'}</span></span></button>`).join('');
    list.forEach((p, i) => thumbnailUrl(p.cover).then((url) => {
      const c = grid.querySelector(`[data-i="${i}"]`);
      if (alive && url && c && !c.querySelector('img')) c.insertAdjacentHTML('afterbegin', `<img alt="" src="${esc(url)}">`);
    }).catch(() => {}));
  }

  function drawLine(s) {
    if (s.needsPermission) {
      line.innerHTML = `<div class="banner"><span style="flex:1">Photo Hub needs your OK to see where your photos were taken.</span><button id="allow">Allow</button></div>`;
      root.querySelector('#allow').addEventListener('click', async () => {
        const a = await places.allowLocations();
        if (a && a.location === 'denied') {
          line.innerHTML = `<div class="banner"><span style="flex:1">Photo locations are turned off for Photo Hub. Turn on "Photos and videos" with location in its settings.</span><button id="sett">Settings</button></div>`;
          root.querySelector('#sett').addEventListener('click', () => openAppSettings());
        }
      });
      return;
    }
    if (s.error) { line.textContent = `Could not finish finding places: ${s.error}`; return; }
    if (s.running) { line.textContent = s.total ? `Finding places... ${formatCount(s.checked)} of ${formatCount(s.total)} photos checked.` : 'Finding places...'; return; }
    if (s.done && !s.withPlace) {
      line.innerHTML = isNative()
        ? 'None of your photos have a location yet. Turn on <b>Location tags</b> in your camera\'s settings and new photos will be sorted by town here.'
        : 'None of the photos picked here have a location. Phones often remove it when a photo is picked in a browser - the Photo Hub phone app reads it from the original.';
      return;
    }
    line.textContent = s.done ? `${formatCount(s.withPlace)} of your ${formatCount(s.total)} photos have a location.` : '';
  }

  let t = null;
  const stop = places.onChange((s) => {
    if (!readable) return;
    drawLine(s);
    if (!s.running) { clearTimeout(t); t = null; drawGrid(); }   // finished: show the result right away
    else if (!t) t = setTimeout(() => { t = null; drawGrid(); }, 1500);   // while reading: refresh the cards now and then
  });
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-place]');
    if (b) ctx.go(`#photos?type=all&place=${encodeURIComponent(b.dataset.place)}`);
  });
  const cloudToo = () => { if (signedIn) tm.cloudOnes().then((l) => { if (!alive) return; there = l; if (!readable && !l.length) line.querySelector('b').textContent = 'No places from your cloud photos yet'; drawGrid(); }).catch(() => {}); };
  if (readable) { drawLine(places.status()); places.scan(); } else {
    line.innerHTML = `<div class="banner"><span style="flex:1"><b>These are the places of your cloud photos</b></span>${ctx.access.state === 'unavailable' ? '' : `<button id="ask">${ctx.access.web ? 'Pick photos' : 'Allow photo access'}</button>`}</div>`;
    ask();
  }
  drawGrid(); cloudToo();
  return () => { alive = false; stop(); clearTimeout(t); map.stop(); };
}

/** The map: drag = move, pinch / wheel / + and - = zoom, tap a dot = its photos (a dot of several towns zooms in, or lists them when they are too close). */
function townMap(box, ctx) {
  const cv = box.querySelector('canvas'), g = cv.getContext('2d');
  let ds = [], sh = null, v = null, marks = [], raf = 0, w = 0, h = 0, on = true, mine = false;   // mine = you moved the map: it stays where you put it
  const css = (n, d) => getComputedStyle(box).getPropertyValue(n).trim() || d;
  const size = () => { const r = box.getBoundingClientRect(), d = Math.min(3, window.devicePixelRatio || 1); w = Math.round(r.width); h = Math.round(r.height); cv.width = w * d; cv.height = h * d; cv.style.width = `${w}px`; cv.style.height = `${h}px`; g.setTransform(d, 0, 0, d, 0, 0); };
  const paint = () => { raf = 0; if (!on || !sh || !v || !w) return; marks = tm.merge(ds, v, w, h); tm.draw(g, w, h, v, sh, marks, { sea: css('--map-sea', '#dfe9ff'), land: css('--map-land', '#ffffff'), border: css('--map-border', '#b9c4e6'), line: css('--map-line', '#d4dbf0'), dot: css('--map-dot', '#2f6bff'), ring: '#ffffff', text: css('--map-text', '#26304f') }); box.dataset.dots = String(marks.length); };
  const soon = () => { if (!raf) raf = requestAnimationFrame(paint); };
  const onSize = () => { if (!on || box.hidden) return; size(); if (v) v = tm.clampView(v, w, h); soon(); };
  window.addEventListener('resize', onSize);
  const pts = new Map(); let moved = false, start = null;
  const at = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cv.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, at(e)); if (pts.size === 1) { moved = false; start = at(e); } else moved = true; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* a made-up event */ } });
  cv.addEventListener('pointermove', (e) => {
    const was = pts.get(e.pointerId); if (!was || !v) return;
    const p = at(e); if (Math.hypot(p.x - start.x, p.y - start.y) > 8) moved = true;
    if (pts.size === 1) { if (moved) { mine = true; v = tm.clampView({ k: v.k, x: v.x - (p.x - was.x) / v.k, y: v.y - (p.y - was.y) / v.k }, w, h); } } else if (pts.size === 2) {
      const o = [...pts.entries()].find(([id]) => id !== e.pointerId)[1], d0 = Math.hypot(was.x - o.x, was.y - o.y), d1 = Math.hypot(p.x - o.x, p.y - o.y);
      if (d0 > 10 && d1 > 10) { mine = true; v = tm.zoomAt(v, d1 / d0, (p.x + o.x) / 2, (p.y + o.y) / 2, w, h); }
    }
    pts.set(e.pointerId, p); soon();
  });
  const up = (e) => { const had = pts.delete(e.pointerId); if (had && e.type === 'pointerup' && !moved && !pts.size) tap(at(e)); };
  for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, up);
  cv.addEventListener('wheel', (e) => { if (!v) return; e.preventDefault(); mine = true; const p = at(e); v = tm.zoomAt(v, e.deltaY < 0 ? 1.25 : 0.8, p.x, p.y, w, h); soon(); }, { passive: false });
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-z]'); if (!b || !v) return; const f = Number(b.dataset.z); mine = !!f; v = f ? tm.zoomAt(v, f, w / 2, h / 2, w, h) : tm.fit(ds, w, h); soon(); });
  const open = (d) => ctx.go(`#photos?type=all&place=${encodeURIComponent(d.key)}`);
  function tap(p) {
    const m = marks.map((x) => ({ x, d: Math.hypot(x.x - p.x, x.y - p.y) - x.r })).filter((x) => x.d < 14).sort((a, b) => a.d - b.d)[0];
    if (!m) return;
    const t = m.x.towns;
    if (t.length === 1) { open(t[0]); return; }
    const z = tm.fit(t, w, h);
    if (z.k > v.k * 1.3 && tm.merge(t, z, w, h).length > 1) { mine = true; v = z; soon(); return; }
    openSheet({ icon: 'pin', title: 'Which place?', actions: [...t.slice(0, 8).map((d) => ({ label: `${d.label} (${formatCount(d.count)})`, onClick: () => open(d) })), { label: 'Cancel' }] });
  }
  return {
    async show(list) {
      ds = list; box.hidden = !ds.length; if (!ds.length) return;
      if (!sh) { try { sh = await tm.shapes(); } catch (e) { box.hidden = true; return; } if (!on) return; }
      if (!w) size(); if (!mine || !v) v = tm.fit(ds, w, h); soon();
    },
    stop() { on = false; cancelAnimationFrame(raf); window.removeEventListener('resize', onSize); },
  };
}
