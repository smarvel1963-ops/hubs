// repair.js - C:\MarvelApps\photohub\www\js\lib\repair.js
// 0.22.0 REPAIR for old or damaged pictures (Scott 12/12): faded color, noise and grain, soft blur, dust and small scratches. Pure math, no
// screen, no AI service: worked out on the phone (or in the browser), and android/.../RepairCore.java runs the SAME steps on the full photo.
//   look(img)        -> { fade, grain, soft } (dust is looked for when the person asks: findDust) - for each: needed (Photo Hub is sure enough to turn it on; fade is only ever offered: maybe) + plain words + its numbers
//   order (lib/fix.js repairAll): dust first, then the grain, then the tables (makeLuts, with fade.chan), then the color strength, then sharpen
// WHOLE-PICTURE repair only. Nothing is invented: a speck is filled from the pixels right around it, and a face is never redrawn. Spots are
// never taken out by themselves - the person turns it on, sees a ring around each one, and can keep any of them (a mole, a star, an earring).
// img = { data: RGBA bytes, width, height }

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
export function grey(img) { const { data: d, width: w, height: h } = img, g = new Float32Array(w * h); for (let i = 0, p = 0; p < g.length; i += 4, p++) g[p] = lum(d, i); return g; }

// ---------------------------------------------------------------- noise and grain
/** How strong the grain is (0 = none), as a spread in grey steps: what is left of each pixel after its neighbours explain it, in the middle
 *  of the range (edges and texture are the few big ones, so the median does not see them). */
export const MAX_NOISE = 60;   // = RepairCore.MAX_NOISE (the dots of a newspaper picture measure far more)
export function noiseOf(g, w, h) {
  const hist = new Uint32Array(2049); let n = 0;
  const step = Math.max(1, Math.round(Math.sqrt((w * h) / 400000)));
  for (let y = 1; y < h - 1; y += step) for (let x = 1; x < w - 1; x += step) {
    const p = y * w + x; if (g[p] < 8 || g[p] > 247) continue;
    const v = g[p - w - 1] - 2 * g[p - w] + g[p - w + 1] - 2 * g[p - 1] + 4 * g[p] - 2 * g[p + 1] + g[p + w - 1] - 2 * g[p + w] + g[p + w + 1];
    hist[Math.min(2048, Math.round(Math.abs(v)))]++; n++;
  }
  if (!n) return 0;
  let run = 0, i = 0; for (; i < 2049; i++) { run += hist[i]; if (run >= n / 2) break; }
  return i / (0.6745 * 6);
}
/** The average of the (2r+1) x (2r+1) box around every pixel (edges repeat the edge pixel). */
function box(src, w, h, r, out) {
  const tmp = new Float32Array(w * h), k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) { const o = y * w; let t = 0; for (let q = -r; q <= r; q++) t += src[o + clamp(q, 0, w - 1)];
    for (let x = 0; x < w; x++) { tmp[o + x] = t * k; t += src[o + Math.min(w - 1, x + 1 + r)] - src[o + Math.max(0, x - r)]; } }
  const col = new Float64Array(w);
  for (let q = -r; q <= r; q++) { const o = clamp(q, 0, h - 1) * w; for (let x = 0; x < w; x++) col[x] += tmp[o + x]; }
  for (let y = 0; y < h; y++) { const o = y * w, a = Math.min(h - 1, y + 1 + r) * w, b = Math.max(0, y - r) * w; for (let x = 0; x < w; x++) { out[o + x] = col[x] * k; col[x] += tmp[a + x] - tmp[b + x]; } }
  return out;
}
/** Smooths the grain and leaves the edges (a guided filter, each color guided by itself): where the picture changes less than the grain does,
 *  a pixel becomes the average around it; at an edge it stays. noise = noiseOf, strength 0..1. In place. */
export function denoise(img, noise, strength = 1, radius = 2) {
  const { data: d, width: w, height: h } = img, N = w * h, eps = (noise * (0.8 + 1.4 * strength)) ** 2;
  if (!(noise > 0) || !(strength > 0)) return img;
  const I = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N), m = new Float32Array(N), c = new Float32Array(N);
  for (let ch = 0; ch < 3; ch++) {
    for (let p = 0, i = ch; p < N; p++, i += 4) { I[p] = d[i]; A[p] = d[i] * d[i]; }
    box(I, w, h, radius, m); box(A, w, h, radius, c);
    for (let p = 0; p < N; p++) { const v = Math.max(0, c[p] - m[p] * m[p]), a = v / (v + eps); A[p] = a; B[p] = m[p] * (1 - a); }
    box(A, w, h, radius, m); box(B, w, h, radius, c);
    for (let p = 0, i = ch; p < N; p++, i += 4) d[i] = clamp(Math.round(m[p] * I[p] + c[p]), 0, 255);
  }
  return img;
}

/** denoise() on a big picture a band of rows at a time (the web version's 16 megapixels), the same answer. = RepairCore.denoiseAll */
export function denoiseBig(img, noise, strength = 1, radius = 2, band = 256) {
  const { data: d, width: w, height: h } = img, m = 2 * radius, row = w * 4;
  if (h <= band * 2) return denoise(img, noise, strength, radius);
  let above = null;   // the last m rows of the band before, as they were
  for (let y0 = 0; y0 < h; y0 += band) {
    const a = Math.max(0, y0 - m), b = Math.min(h, y0 + band + m), part = new Uint8ClampedArray(d.subarray(a * row, b * row));
    if (above) part.set(above, 0);
    const end = Math.min(h, y0 + band); above = part.slice((end - Math.min(m, end) - a) * row, (end - a) * row);
    denoise({ data: part, width: w, height: b - a }, noise, strength, radius);
    d.set(part.subarray((y0 - a) * row, (end - a) * row), y0 * row);
  }
  return img;
}

// ---------------------------------------------------------------- faded color
/** Old prints lose each color by a different amount: every color gets its own black and white point back, then some of its strength. A
 *  black-and-white or sepia picture keeps its tone: there all three move together. -> { maybe, chan: [{lo, hi}] * 3, sat, words } */
export function fadeOf(img) {
  const { data: d, width: w, height: h } = img, step = Math.max(1, Math.floor(Math.sqrt((w * h) / 250000)));
  const H = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)]; let n = 0;
  let sy = 0, syy = 0, sc = [0, 0], scy = [0, 0], scc = [0, 0];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const i = (y * w + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2], Y = lum(d, i);
    H[0][r]++; H[1][g]++; H[2][b]++; n++;
    const u = r - g, v = b - g; sy += Y; syy += Y * Y;
    [u, v].forEach((c, k) => { sc[k] += c; scy[k] += c * Y; scc[k] += c * c; });
  }
  // how much of the color is NOT simply "darker or lighter": near 0 = one tone (black-and-white, sepia)
  const vy = syy / n - (sy / n) ** 2; let left = 0;
  for (let k = 0; k < 2; k++) { const cv = scy[k] / n - (sc[k] / n) * (sy / n), vc = scc[k] / n - (sc[k] / n) ** 2; left += Math.max(0, vc - (vy > 1 ? (cv * cv) / vy : 0)); }
  const oneTone = Math.sqrt(left) < 5;
  const at = (hist, f) => { let run = 0; for (let i = 0; i < 256; i++) { run += hist[i]; if (run >= n * f) return i; } return 255; };
  let chan = H.map((x) => ({ lo: at(x, 0.004), hi: at(x, 0.996) }));
  const lifted = Math.min(...chan.map((c) => c.lo)), top = Math.max(...chan.map((c) => c.hi)), span = Math.max(...chan.map((c) => c.hi - c.lo)), uneven = Math.max(...chan.map((c) => c.lo)) - lifted + (top - Math.min(...chan.map((c) => c.hi)));
  if (oneTone) { const lo = lifted, hi = top; chan = chan.map((c) => ({ lo: Math.min(c.lo, lo + 12), hi: Math.max(c.hi, hi - 12) })); }
  // most of the way, and never more than 2.2 times the contrast
  chan = chan.map((c) => { let lo = Math.round(c.lo * 0.85), hi = Math.round(255 - (255 - c.hi) * 0.85); const min = 116; if (hi - lo < min) { const m = (lo + hi) / 2; lo = Math.round(clamp(m - min / 2, 0, 255 - min)); hi = lo + min; } return { lo, hi }; });
  let chroma = 0;
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) { const i = (y * w + x) * 4, v = chan.map((c, k) => clamp(((d[i + k] - c.lo) * 255) / (c.hi - c.lo), 0, 255)); chroma += Math.max(...v) - Math.min(...v); }
  const meanC = chroma / n;
  const sat = oneTone ? 1 : Math.round(clamp(52 / Math.max(1, meanC), 1, 1.45) * 100) / 100;
  // Never turned on by itself: a hazy sunset or fog has the same numbers as a faded print, and only the person knows which it is.
  const maybe = (lifted >= 28 && span <= 190) || (lifted >= 18 && uneven >= 60 && span <= 215);
  return { maybe, chan, sat, oneTone, words: maybe ? 'Might be faded' : 'For an old print' };
}
/** Stronger (or the same) color, in place: each color moves away from the grey of its pixel. */
export function saturate(img, s) {
  if (!(s > 0) || s === 1) return img;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) { const y = lum(d, i); for (let c = 0; c < 3; c++) d[i + c] = clamp(Math.round(y + s * (d[i + c] - y)), 0, 255); }
  return img;
}

// ---------------------------------------------------------------- soft blur
/** How wide the picture's edges are, in pixels of this copy (1280 on the long side): about 2 = sharp, 4+ = soft, 8+ = very blurred. */
export function edgeWidth(g, w, h) {
  const W = [], R = 6; let cut = 0;
  const gx = (p) => g[p + 1] - g[p - 1], gy = (p) => g[p + w] - g[p - w];
  const hist = new Uint32Array(512); let n = 0;
  for (let y = R + 1; y < h - R - 1; y += 2) for (let x = R + 1; x < w - R - 1; x += 2) { const p = y * w + x; hist[Math.min(511, Math.round(Math.abs(gx(p)) + Math.abs(gy(p))))]++; n++; }
  let run = 0; for (cut = 511; cut > 0; cut--) { run += hist[cut]; if (run >= n * 0.03) break; }
  cut = Math.max(10, cut);
  for (let y = R + 1; y < h - R - 1; y += 2) for (let x = R + 1; x < w - R - 1; x += 2) {
    const p = y * w + x, ax = Math.abs(gx(p)), ay = Math.abs(gy(p)); if (ax + ay < cut) continue;
    const across = ax >= ay, s = across ? 1 : w, m = across ? ax : ay, dir = (across ? gx(p) : gy(p)) > 0 ? 1 : -1;
    if (m < 2 * Math.min(ax, ay)) continue;
    // the steepest pixel of this edge only; then walk both ways while it keeps going the same way
    if (Math.abs(g[p + 2 * s] - g[p]) > m || Math.abs(g[p] - g[p - 2 * s]) > m) continue;
    let a = 0, b = 0; while (a < R && (g[p + (a + 1) * s] - g[p + a * s]) * dir > 0.5) a++; while (b < R && (g[p - b * s] - g[p - (b + 1) * s]) * dir > 0.5) b++;
    const c = Math.abs(g[p + a * s] - g[p - b * s]); if (c < 24) continue;
    W.push(c / (m / 2));   // contrast of the whole edge / its steepest step = its width
  }
  if (W.length < 60) return 0;
  W.sort((a, b) => a - b); return Math.round(W[W.length >> 1] * 10) / 10;
}

// ---------------------------------------------------------------- dust and small scratches
const RING = [[-5, 0], [5, 0], [0, -5], [0, 5], [-4, -4], [4, 4], [-4, 4], [4, -4]];
const MAXW = 4;   // a speck or scratch is at most this wide here (preview pixels)
function minmax(src, w, h, r, big) {   // the biggest (or smallest) value in the box around each pixel
  const pick = big ? Math.max : Math.min, t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = src[y * w + x]; for (let q = 1; q <= r; q++) { v = pick(v, src[y * w + Math.max(0, x - q)], src[y * w + Math.min(w - 1, x + q)]); } t[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = t[y * w + x]; for (let q = 1; q <= r; q++) { v = pick(v, t[Math.max(0, y - q) * w + x], t[Math.min(h - 1, y + q) * w + x]); } o[y * w + x] = v; }
  return o;
}
/** Small bright or dark spots and thin scratches that stand out from SMOOTH surroundings. Strict on purpose: an eye, a mole, text or a leaf
 *  has color or busy surroundings and is left alone. eye = it could be one (a dark spot, or a bright speck on something that is not bright): those are
 *  shown but only taken out when the person says so. -> [{ x, y, w, h, px: [pixel numbers], line, eye }] (preview pixels) */
export function findDust(img, noise = 0) {
  const { width: w, height: h, data: d } = img, g = grey(img), r = MAXW >> 1, T = Math.max(34, noise * 7);
  const open = minmax(minmax(g, w, h, r, false), w, h, r, true), close = minmax(minmax(g, w, h, r, true), w, h, r, false);
  const mark = new Uint8Array(w * h), hit = new Uint8Array(w * h);
  for (let p = 0; p < g.length; p++) { if (g[p] - open[p] > T) hit[p] = 1; else if (close[p] - g[p] > T * 1.3) hit[p] = 2; }
  const out = [], stack = [];
  for (let p0 = 0; p0 < g.length; p0++) {
    if (!hit[p0] || mark[p0]) continue;
    const kind = hit[p0], px = []; let x0 = w, x1 = 0, y0 = h, y1 = 0; stack.push(p0); mark[p0] = 1;
    while (stack.length) { const p = stack.pop(), x = p % w, y = (p / w) | 0; px.push(p); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) { const q = yy * w + xx; if (!mark[q] && hit[q] === kind) { mark[q] = 1; stack.push(q); } } }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, long = Math.max(bw, bh), line = long >= 24 && px.length <= long * (MAXW + 1);
    if (px.length < 2 || (!line && (long > 9 || px.length > 50))) continue;
    if (x0 < 1 || y0 < 1 || x1 > w - 2 || y1 > h - 2) continue;
    // what it is made of: near white or near black, hardly any color of its own
    let sr = 0, sg = 0, sb = 0; for (const p of px) { sr += d[p * 4]; sg += d[p * 4 + 1]; sb += d[p * 4 + 2]; }
    const n = px.length, mx = Math.max(sr, sg, sb) / n, mn = Math.min(sr, sg, sb) / n;
    // what is around it must be smooth: 4 to 5 pixels out, for a scratch piece by piece (the picture changes along it)
    const inn = new Set(px), axis = bh >= bw ? (p) => (p / w) | 0 : (p) => p % w, pieces = new Map();
    for (const p of px) { const k = line ? Math.floor(axis(p) / 10) : 0; if (!pieces.has(k)) pieces.set(k, []); pieces.get(k).push(p); }
    let c = 0, cr = 0, cg = 0, cb = 0, smooth = 0;
    for (const l of pieces.values()) {
      // each side on its own for a scratch: it may run along the edge between two smooth things
      const K = [0, 0], S = [0, 0], Q = [0, 0], seen = new Set();
      for (const p of l) { const x = p % w, y = (p / w) | 0; for (const [u, v] of RING) { const xx = x + u, yy = y + v; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (inn.has(q) || seen.has(q)) continue; seen.add(q); const e = line && (bh >= bw ? u : v) > 0 ? 1 : 0; K[e]++; S[e] += g[q]; Q[e] += g[q] * g[q]; c++; cr += d[q * 4]; cg += d[q * 4 + 1]; cb += d[q * 4 + 2]; } }
      const calm = (e) => K[e] < 5 || Math.sqrt(Math.max(0, Q[e] / K[e] - (S[e] / K[e]) ** 2)) <= 7 + noise * 1.5;
      if (K[0] + K[1] >= 8 && calm(0) && calm(1)) smooth++;
    }
    if (smooth < pieces.size * (line ? 0.5 : 1)) continue;
    if (line) {   // straight, and bright: a dark line is far more often a wire, a rope or a hair
      if (kind !== 1) continue;
      const along = (p) => (bh >= bw ? (p / w) | 0 : p % w), side = (p) => (bh >= bw ? p % w : (p / w) | 0); let sa = 0, sb2 = 0, saa = 0, sab = 0;
      for (const p of px) { const u = along(p), v = side(p); sa += u; sb2 += v; saa += u * u; sab += u * v; }
      const k = (sab - (sa * sb2) / n) / Math.max(1, saa - (sa * sa) / n), m = (sb2 - k * sa) / n;
      if (px.some((p) => Math.abs(side(p) - k * along(p) - m) > MAXW + 1)) continue;
    }
    const tint = Math.max(cr, cg, cb) / c - Math.min(cr, cg, cb) / c;
    if (kind === 1 ? mx - mn > Math.max(34, tint) || mx < 150 : mx > 80 || mx - mn > 30) continue;
    const around = (0.299 * cr + 0.587 * cg + 0.114 * cb) / c;
    const eye = !line && (kind === 2 || around < 150);   // a light iris is about 110-135; white dust on skin or sky lies on something brighter
    out.push({ x: x0, y: y0, w: bw, h: bh, px, line, eye });
  }
  // dust lies here and there; sparkling water, leaves or stars are many spots close together
  const near = (a) => { let k = 0; for (const b of out) if (b !== a && !b.line && Math.abs(a.x - b.x) < 60 && Math.abs(a.y - b.y) < 60) k++; return k; };
  const keep = out.length > 400 ? out.filter((s) => s.line) : out.filter((s) => s.line || near(s) < 3);
  return keep.filter((s) => s.line).length > 200 ? keep.filter((s) => !s.line || Math.max(s.w, s.h) >= 60).slice(0, 400) : keep;
}
/** A spot as a small box + which of its pixels belong to it, so the full photo can fill the same place. sw = the width it was found on. */
export function boxOf(s, sw) { const bits = new Array(s.w * s.h).fill(0); for (const p of s.px) bits[(((p / sw) | 0) - s.y) * s.w + (p % sw) - s.x] = 1; return { x: s.x, y: s.y, w: s.w, h: s.h, bits: bits.join('') }; }
/** The same for saving: a long scratch in short pieces (a long slanted one would be one huge box). The pieces overlap, so each is filled from good
 *  pixels, not from the next piece of the scratch. */
const PIECE = 80, LAP = 10;
export function boxesOf(s, sw) {
  if (Math.max(s.w, s.h) <= PIECE + LAP) return [boxOf(s, sw)];
  const down = s.h >= s.w, pos = (p) => (down ? ((p / sw) | 0) - s.y : (p % sw) - s.x), out = [];
  for (let a = 0; a < Math.max(s.w, s.h); a += PIECE) {
    const px = s.px.filter((p) => pos(p) >= a - LAP && pos(p) < a + PIECE + LAP); if (!px.length) continue;
    let x0 = sw, x1 = 0, y0 = Infinity, y1 = 0; for (const p of px) { const x = p % sw, y = (p / sw) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    out.push(boxOf({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, px }, sw));
  }
  return out;
}
/** Fills spots found on a sw x sh copy, on this picture (the same size or bigger). = RepairCore.fillSpot */
export function fillSpots(img, sw, sh, spots) {
  const { width: W, height: H, data: d } = img, kx = W / sw, ky = H / sh, edge = Math.ceil(2 * Math.max(kx, ky)) + 2;
  for (const s of spots) {
    const x0 = Math.max(0, Math.floor((s.x - 1) * kx) - edge), y0 = Math.max(0, Math.floor((s.y - 1) * ky) - edge), x1 = Math.min(W, Math.ceil((s.x + s.w + 1) * kx) + edge), y1 = Math.min(H, Math.ceil((s.y + s.h + 1) * ky) + edge);
    const bw = x1 - x0, bh = y1 - y0; if (bw <= 0 || bh <= 0) continue;
    const m = new Uint8Array(bw * bh), put = [];
    for (let yy = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++) {
      const sx = Math.floor((x0 + xx + 0.5) / kx) - s.x, sy = Math.floor((y0 + yy + 0.5) / ky) - s.y;
      for (let v = Math.max(0, sy - 1); v <= Math.min(s.h - 1, sy + 1) && !m[yy * bw + xx]; v++) for (let u = Math.max(0, sx - 1); u <= Math.min(s.w - 1, sx + 1); u++) if (s.bits[v * s.w + u] === '1') { m[yy * bw + xx] = 1; break; }
    }
    for (let yy = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++) {
      if (!m[yy * bw + xx]) continue;
      let t = 0, r = 0, g = 0, b = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let k = 1, u = xx + dx, v = yy + dy; while (u >= 0 && v >= 0 && u < bw && v < bh && m[v * bw + u]) { k++; u += dx; v += dy; }
        if (u < 0 || v < 0 || u >= bw || v >= bh) continue;
        const q = ((y0 + v) * W + x0 + u) * 4, wt = 1 / (k * k); t += wt; r += d[q] * wt; g += d[q + 1] * wt; b += d[q + 2] * wt;
      }
      if (t) put.push(((y0 + yy) * W + x0 + xx) * 4, Math.round(r / t), Math.round(g / t), Math.round(b / t));
    }
    for (let i = 0; i < put.length; i += 4) { d[put[i]] = put[i + 1]; d[put[i] + 1] = put[i + 2]; d[put[i] + 2] = put[i + 3]; }
  }
  return img;
}
/** Fills the spots from the nearest good pixels left, right, above and below (nearer counts more). In place. grow = extra pixels around. */
export function fillDust(img, spots, grow = 1) {
  const { width: w, height: h, data: d } = img, m = new Uint8Array(w * h);
  for (const s of spots) for (const p of s.px) { const x = p % w, y = (p / w) | 0; for (let yy = Math.max(0, y - grow); yy <= Math.min(h - 1, y + grow); yy++) for (let xx = Math.max(0, x - grow); xx <= Math.min(w - 1, x + grow); xx++) m[yy * w + xx] = 1; }
  return fillMask(img, m);
}
const REACH = 40;
export function fillMask(img, m) {
  const { width: w, height: h, data: d } = img, put = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!m[y * w + x]) continue;
    let t = 0, r = 0, g = 0, b = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let k = 1, xx = x + dx, yy = y + dy; while (k <= REACH && xx >= 0 && yy >= 0 && xx < w && yy < h && m[yy * w + xx]) { k++; xx += dx; yy += dy; }
      if (k > REACH || xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const q = (yy * w + xx) * 4, wt = 1 / (k * k); t += wt; r += d[q] * wt; g += d[q + 1] * wt; b += d[q + 2] * wt;
    }
    if (t) put.push((y * w + x) * 4, Math.round(r / t), Math.round(g / t), Math.round(b / t));
  }
  for (let i = 0; i < put.length; i += 4) { d[put[i]] = put[i + 1]; d[put[i] + 1] = put[i + 2]; d[put[i] + 2] = put[i + 3]; }
  return img;
}

// ---------------------------------------------------------------- everything at once
export function look(img) {
  const g = grey(img), w = img.width, h = img.height, noise = Math.round(noiseOf(g, w, h) * 10) / 10, width = edgeWidth(g, w, h);
  return {
    fade: fadeOf(img),
    grain: { needed: noise >= 5, noise, words: noise >= 5 ? (noise >= 11 ? 'A lot of grain' : 'Some grain') : '' },
    soft: { needed: width >= 4.8, width, words: width >= 7.5 ? 'Very soft - this helps only a little' : width >= 4.8 ? 'A little soft' : '' },
  };
}
