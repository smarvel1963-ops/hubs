// town-map.js - C:\MarvelApps\photohub\www\js\lib\town-map.js
// THE MAP ON PLACES (0.24.0, Scott 12/12, step 4 item 4): a map that is drawn right here from shapes that come with the app (www/places/map.json,
// Natural Earth, public domain) - no map company, no map pictures fetched, nothing sent. A dot per town, put on the town's photos rounded to about
// 10 km, never on the exact spot of a photo; bigger = more photos. Towns that sit on top of each other at this zoom share one dot.
//   everywhere()                  -> every photo with a place: this phone's and, signed in, the ones only in the cloud [{ item, p, l, ll }]
//   cloudOnes()                   -> just the ones only in the cloud (Places draws the phone's first and these when they come)
//   dots(list)                    -> [{ key, label, count, la, lo }]        merge(dots, view, gap) -> [{ x, y, r, count, towns }]
//   shapes()                      -> { lands: [Float32Array x,y ...], lines }   in map units (x 0..1, y 0..1, Mercator)
//   fit(points, w, h) / zoomAt(view, f, x, y) / clampView(view, w, h)      view = { x, y, k }: map units at the top left, pixels per map unit
//   draw(ctx, w, h, view, shapes, marks, colors)
// (No DOM but the canvas it is given: the math is tested in Node.)

import * as places from './places.js';
import * as placeSync from './place-sync.js';
import * as library from './library.js';

const MAXLAT = 83;
export const toX = (lo) => (lo + 180) / 360;
export const toY = (la) => { const s = Math.sin((Math.max(-MAXLAT, Math.min(MAXLAT, la)) * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
const near = (v) => Math.round(v * 10) / 10;   // a tenth of a degree, about 10 km

/** The ones the one library shows as cloud photos: not the copies of photos that are here too, and not one that was just deleted. (Plain, tested in Node.) */
export const onlyCloud = (list, byId) => list.filter((x) => { const it = byId.get(String(x.item.id)); return !!it && it.cloud === true; });
let asking = null;
export function cloudOnes() {
  if (!asking) asking = (async () => { const l = await placeSync.cloudLocated(); return l.length ? onlyCloud(l, (await library.load()).byId) : []; })().finally(() => { asking = null; });
  return asking;
}
export async function everywhere() {
  const [here, cloud] = await Promise.all([places.locatedItems().catch(() => []), Promise.race([cloudOnes().catch(() => []), new Promise((r) => { setTimeout(() => r([]), 6000); })])]);
  return [...here, ...cloud];
}
/** Same shape as places.list(), from any list of { item, p, l }. */
export function townList(list) {
  const by = new Map();
  for (const { item, p, l } of list) {
    let g = by.get(p); if (!g) { g = { key: p, label: l, count: 0, cover: item, latest: 0 }; by.set(p, g); }
    g.count++; if ((item.date || 0) > g.latest) { g.latest = item.date || 0; g.cover = item; }
  }
  return [...by.values()].sort((a, b) => b.count - a.count || b.latest - a.latest);
}
export function dots(list) {
  const by = new Map();
  for (const { p, l, ll } of list) {
    if (!ll || !Number.isFinite(Number(ll[0])) || !Number.isFinite(Number(ll[1]))) continue;
    let g = by.get(p); if (!g) { g = { key: p, label: l, count: 0, la: 0, lo: 0 }; by.set(p, g); }
    g.count++; g.la += Number(ll[0]); g.lo += Number(ll[1]);
  }
  return [...by.values()].map((g) => ({ ...g, la: near(g.la / g.count), lo: near(g.lo / g.count) })).sort((a, b) => b.count - a.count);
}

let shapesP = null;
export function shapes() {
  if (!shapesP) {
    shapesP = (async () => {
      const r = await fetch('./places/map.json'); if (!r.ok) throw new Error('the map did not load');
      const j = await r.json(), open = (d) => { const o = new Float32Array(d.length); let x = 0, y = 0; for (let i = 0; i < d.length; i += 2) { x += d[i]; y += d[i + 1]; o[i] = toX(x / 100); o[i + 1] = toY(y / 100); } return o; };
      const box = (a) => { let x0 = 2, y0 = 2, x1 = -1, y1 = -1; for (let i = 0; i < a.length; i += 2) { if (a[i] < x0) x0 = a[i]; if (a[i] > x1) x1 = a[i]; if (a[i + 1] < y0) y0 = a[i + 1]; if (a[i + 1] > y1) y1 = a[i + 1]; } return { a, x0, y0, x1, y1 }; };
      return { lands: Object.values(j.c).flat().map(open).map(box), lines: j.s.map(open).map(box) };
    })().catch((e) => { shapesP = null; throw e; });
  }
  return shapesP;
}

const MINK = 320, MAXK = 60000;   // the whole world about a phone wide ... a state about a phone wide
export function clampView(v, w, h) {
  const k = Math.max(Math.min(MINK, Math.max(w, 1)), Math.min(MAXK, v.k)), sw = w / k, sh = h / k;
  return { k, x: sw >= 1 ? (1 - sw) / 2 : Math.max(0, Math.min(1 - sw, v.x)), y: sh >= 1 ? (1 - sh) / 2 : Math.max(0, Math.min(1 - sh, v.y)) };
}
/** All the dots in view, with some room around them; one town alone = its part of the country. */
export function fit(pts, w, h) {
  if (!pts.length) return clampView({ x: 0, y: 0, k: MINK }, w, h);
  const xs = pts.map((p) => toX(p.lo)), ys = pts.map((p) => toY(p.la)), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min(9000, (w * 0.8) / Math.max(1e-6, x1 - x0), (h * 0.75) / Math.max(1e-6, y1 - y0)), kk = Math.max(Math.min(MINK, w), Math.min(MAXK, k));
  return clampView({ k: kk, x: (x0 + x1) / 2 - w / kk / 2, y: (y0 + y1) / 2 - h / kk / 2 }, w, h);
}
/** Zoom by f with the map under pixel x, y staying under it. */
export function zoomAt(v, f, x, y, w, h) { const k = Math.max(Math.min(MINK, w), Math.min(MAXK, v.k * f)); return clampView({ k, x: v.x + x / v.k - x / k, y: v.y + y / v.k - y / k }, w, h); }

/** The dots as they are drawn at this zoom: towns closer than `gap` pixels share one (the one with the most photos keeps the spot). */
export function merge(ds, v, w, h, gap = 26) {
  const out = [];
  for (const d of ds) {
    const x = (toX(d.lo) - v.x) * v.k, y = (toY(d.la) - v.y) * v.k;
    const at = out.find((o) => (o.x - x) ** 2 + (o.y - y) ** 2 < gap * gap);
    if (at) { at.count += d.count; at.towns.push(d); } else out.push({ x, y, count: d.count, towns: [d] });
  }
  for (const o of out) o.r = Math.min(24, 8 + 3.2 * Math.log10(o.count + 1) * 2);
  return out.filter((o) => o.x > -30 && o.y > -30 && o.x < w + 30 && o.y < h + 30);
}

export function draw(g, w, h, v, sh, marks, c) {
  g.fillStyle = c.sea; g.fillRect(0, 0, w, h);
  const x1 = v.x + w / v.k, y1 = v.y + h / v.k, seen = (b) => b.x1 >= v.x && b.x0 <= x1 && b.y1 >= v.y && b.y0 <= y1;
  const path = (a) => { let px = NaN, py = NaN; for (let i = 0; i < a.length; i += 2) { const x = (a[i] - v.x) * v.k, y = (a[i + 1] - v.y) * v.k; if (i === 0) { g.moveTo(x, y); px = x; py = y; } else if (Math.abs(x - px) + Math.abs(y - py) >= 0.8 || i === a.length - 2) { g.lineTo(x, y); px = x; py = y; } } };
  g.beginPath(); for (const b of sh.lands) if (seen(b)) { path(b.a); g.closePath(); }
  g.fillStyle = c.land; g.fill('evenodd'); g.strokeStyle = c.border; g.lineWidth = 1; g.stroke();
  if (v.k > 900) { g.beginPath(); for (const b of sh.lines) if (seen(b)) path(b.a); g.strokeStyle = c.line; g.lineWidth = 0.8; g.stroke(); }
  g.textAlign = 'center';
  for (const m of [...marks].sort((a, b) => a.count - b.count)) {
    g.beginPath(); g.arc(m.x, m.y, m.r, 0, 7); g.fillStyle = c.dot; g.fill(); g.lineWidth = 2; g.strokeStyle = c.ring; g.stroke();
    const t = m.count > 999 ? `${Math.round(m.count / 100) / 10}k` : String(m.count);
    g.fillStyle = c.ring; g.textBaseline = 'middle'; g.font = `700 ${Math.max(9, Math.min(13, m.r * 0.8))}px system-ui, sans-serif`; g.fillText(t, m.x, m.y + 0.5);
  }
  g.textBaseline = 'top'; g.font = '600 12px system-ui, sans-serif'; const used = [];   // names, the biggest first, only where there is room
  for (const m of marks) {
    const t = m.towns[0].label.split(',')[0], tw = g.measureText(t).width / 2 + 4, b = [m.x - tw, m.y + m.r + 2, m.x + tw, m.y + m.r + 17];
    if (used.some((u) => u[0] < b[2] && u[2] > b[0] && u[1] < b[3] && u[3] > b[1]) || marks.some((o) => o !== m && o.x + o.r > b[0] && o.x - o.r < b[2] && o.y + o.r > b[1] && o.y - o.r < b[3])) continue;
    used.push(b); g.lineWidth = 3; g.strokeStyle = c.land; g.strokeText(t, m.x, b[1] + 2); g.fillStyle = c.text; g.fillText(t, m.x, b[1] + 2);
  }
}
