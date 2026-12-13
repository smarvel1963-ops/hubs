// fix.js - C:\MarvelApps\photohub\www\js\lib\fix.js
// 0.16.0 FIX - one-tap picture repairs (AI Projects f91198ed "AI picture and video repairs", 12/09: "run projects need through the nite").
// Everything is worked out ON THE PHONE (or in the browser for the web version): no paid AI service, nothing is uploaded to fix a photo.
// Pure math, no screen (screens/fix.js shows it, native/photo-fix.js saves it):
//   analyze(img)          -> what the photo needs: light & contrast (black / white points + midtone), a color cast (white balance),
//                            a tilt to straighten. Each part says whether it is worth doing (needed) and in plain words what it does.
//   0.22.0 (Scott 12/12) also for old or damaged pictures (lib/repair.js): faded color, grain, a stronger sharpen for a soft picture, and
//   dust and small scratches; repairAll(img, s) runs all the steps in one order, the same one as the phone's PhotoFixPlugin.saveAt.
//   makeLuts(plan)        -> three 256-step tables (red, green, blue) that do the light + color fix in one look-up per pixel. The phone
//                            app's FixCore.java runs THESE SAME TABLES at full size, so the saved copy matches the preview.
//   applyLuts / sharpen   -> the same steps FixCore.lutRow / sharpenRow run (tables first, then a light 3 x 3 sharpen)
//   cropScale/outputSize  -> straighten = turn the picture, then keep the biggest centred box of the same shape with no empty corners
//   fixedName             -> "IMG_1234.jpg" -> "IMG_1234_fixed.jpg" (the copy is always a JPEG)
//   withExif              -> web version: the original's EXIF (date taken, place, camera) put into the fixed JPEG, marked upright
// Only whole-picture changes: brightness, contrast, color balance, turning, sharpness. Nothing is added, removed, moved or retouched -
// faces and the people in a photo are never changed. img = { data: RGBA bytes, width, height } (an ImageData or the same shape).

import * as R from './repair.js';

export const PREVIEW_MAX = 1280;        // longest side of the picture the fixes are worked out on (and shown)
export const MAX_ANGLE = 10;            // the Turn slider: -10 .. +10 degrees
export const MAX_AUTO_ANGLE = 6;        // Auto only offers small tilts it is sure about
export const SHARPEN = 0.6;             // how strong the Sharpen switch is (FixCore.MAX_SHARPEN caps what the phone accepts)
export const SOFT = { amount: 1, reach: 2 };   // 0.22.0 Sharpen on a soft picture: stronger, and over a box twice as wide
export const WEB_MAX_PIXELS = 16000000; // web version: a bigger photo is saved at 16 MP (phone browsers cannot hold bigger pictures)

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const round3 = (v) => Math.round(v * 1000) / 1000;

/** The value below which `frac` of a 256-step histogram lies. */
export function percentile(hist, frac) {
  let total = 0;
  for (let i = 0; i < 256; i++) total += hist[i];
  if (!total) return 0;
  const want = total * frac;
  let run = 0;
  for (let i = 0; i < 256; i++) { run += hist[i]; if (run >= want) return i; }
  return 255;
}

/**
 * What this photo needs. -> {
 *   light:  { needed, lo, hi, gamma, words }   lo / hi = the grey that becomes black / white; gamma < 1 brightens the middle
 *   color:  { needed, gains: [r, g, b], words } multiply each channel (white balance); 1 = no change
 *   tilt:   { needed, angle, words }            degrees to turn (clockwise +, like canvas rotate) to make lines level
 * }
 */
export function analyze(img) {
  const { data, width: w, height: h } = img;
  const n = w * h;
  const step = Math.max(1, Math.floor(Math.sqrt(n / 250000)));   // ~250,000 samples at most
  // 1. COLOR CAST, worked out two ways that must AGREE before anything changes (a blue sky, the sea or a sunset fools either one alone):
  //    (a) the near-grey middle tones should average grey - strongly coloured things, deep shadows and blown highlights are left out,
  //        and the greyer a pixel the more it counts; (b) the brightest near-grey things (white walls, clouds, paper) should be white.
  //    Each channel moves only when both say the same way, and only by the smaller of the two.
  let sr = 0, sg = 0, sb = 0, sw = 0, used = 0, total = 0;
  const yh = new Uint32Array(256);
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
      total++;
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const Y = 0.299 * r + 0.587 * g + 0.114 * b;
      if (Y < 30 || Y > 235 || mx >= 250) continue;
      const sat = (mx - mn) / mx;
      if (sat > 0.5) continue;
      const wt = 1 - sat / 0.5;
      sr += r * wt; sg += g * wt; sb += b * wt; sw += wt; used++;
      if (sat < 0.35) yh[Math.round(Y)]++;
    }
  }
  const yThr = percentile(yh, 0.97);
  let br = 0, bgr = 0, bb = 0, bn = 0;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const Y = 0.299 * r + 0.587 * g + 0.114 * b;
      if (Y < yThr || Y > 235 || mx >= 250 || (mx - mn) / mx >= 0.35) continue;
      br += r; bgr += g; bb += b; bn++;
    }
  }
  const gainsOf = (r, g, b) => { const a = (r + g + b) / 3; return [a / r, a / g, a / b].map((v) => clamp(v, 0.7, 1.43)); };
  let gains = [1, 1, 1], castWords = '', colorNeeded = false;
  if (sw > 0 && used >= total * 0.08 && bn >= Math.max(30, total * 0.003)) {
    const gw = gainsOf(sr / sw, sg / sw, sb / sw), wp = gainsOf(br / bn, bgr / bn, bb / bn);
    let g0 = gw.map((v, c) => { const a = v - 1, b = wp[c] - 1; return a * b > 0 ? 1 + (Math.abs(a) < Math.abs(b) ? a : b) : 1; });
    const k = 0.299 * g0[0] + 0.587 * g0[1] + 0.114 * g0[2];   // keep the overall brightness where it was
    g0 = g0.map((v) => v / k);
    if (Math.max(...g0.map((v) => Math.abs(v - 1))) >= 0.08) {   // a small tint (a blue night, a warm lamp) is left as it is
      colorNeeded = true;
      gains = g0.map((v) => round3(clamp(1 + (v - 1) * 0.8, 0.75, 1.33)));   // most of the way: a warm evening keeps some glow
      const dRB = gains[2] - gains[0], dG = gains[1] - (gains[0] + gains[2]) / 2;
      castWords = Math.abs(dRB) >= Math.abs(dG) ? (dRB > 0 ? 'Less yellow' : 'Less blue') : (dG < 0 ? 'Less green' : 'Less pink');
    }
  }
  // 2. LIGHT & CONTRAST, on the color-fixed grey levels, gently (most photos are fine and a fix must never make one worse):
  //    - no real black (darkest 0.5% brighter than 12) or no real white (brightest 0.5% darker than 235): most of the way to black /
  //      white, never more than 1.6 times the contrast (1.3 for a dark scene - a night sky stays a night sky);
  //    - a dark middle is lifted toward 40% grey (a little for a dark scene); a bright scene (snow, a beach) is not darkened.
  //    Worth doing only when the pixels move by 10+ steps (of 255) on average - a good photo is left alone.
  const hist = new Uint32Array(256);
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      const r = Math.min(255, data[i] * gains[0]), g = Math.min(255, data[i + 1] * gains[1]), b = Math.min(255, data[i + 2] * gains[2]);
      hist[Math.round(0.299 * r + 0.587 * g + 0.114 * b)]++;
    }
  }
  const rawLo = percentile(hist, 0.005), rawHi = percentile(hist, 0.995), med = percentile(hist, 0.5);
  const dark = med < 50;
  let lo = rawLo < 12 ? 0 : Math.min(Math.round(rawLo * 0.7), med >= 160 ? 16 : 48);   // a bright scene keeps its brightness
  let hi = rawHi > 235 ? 255 : Math.round(255 - (255 - rawHi) * 0.7);
  const minSpan = Math.round(255 / (dark ? 1.3 : 1.6));
  if (hi - lo < minSpan) {   // too much: keep the middle where it falls, widen to the limit
    const c = (lo + hi) / 2;
    lo = Math.round(clamp(c - minSpan / 2, 0, 255 - minSpan)); hi = lo + minSpan;
  }
  const x = clamp((med - lo) / (hi - lo), 0.01, 0.99);
  let gamma = 1;
  if (x < 0.33) gamma = clamp(Math.log(0.4) / Math.log(x), dark ? 0.85 : 0.75, 1);
  if (Math.abs(gamma - 1) < 0.04) gamma = 1;
  gamma = round3(gamma);
  let moved = 0, cnt = 0;
  for (let v = 0; v < 256; v++) {
    if (!hist[v]) continue;
    const t = clamp((v - lo) / (hi - lo), 0, 1);
    moved += hist[v] * Math.abs(Math.pow(t, gamma) * 255 - v); cnt += hist[v];
  }
  moved = cnt ? Math.round((moved / cnt) * 10) / 10 : 0;
  const lightNeeded = moved >= 10;
  const lightWords = gamma < 1 || (lo === 0 && hi < 255) ? 'Brighter' : lo > 0 && hi === 255 ? 'Less washed out' : 'More contrast';
  // 3. TILT
  const tilt = detectTilt(img);
  return {
    light: { needed: lightNeeded, lo, hi, gamma, moved, words: lightNeeded ? lightWords : '' },
    color: { needed: colorNeeded, gains, words: castWords },
    tilt,
    ...R.look(img),   // 0.22.0 fade, grain, soft
  };
}

/**
 * How many degrees to turn so the photo's long straight lines (a horizon, a doorway, a building) are level / upright.
 * The edges of a small grey copy are found (Sobel); edges that run nearly across are tested as horizontal lines, edges that run
 * nearly up and down as vertical ones. For each angle from -10 to +10 degrees (0.25 steps) the edge points are turned and stacked
 * into rows (or columns): when the angle is right, a straight line falls into ONE row, so the sum of squared row counts peaks.
 * -> { needed, angle, guess, words } - needed only when sure (see below) and at most 6 degrees; guess = the likeliest turn when not sure.
 */
export function detectTilt(img) {
  const { data, width: W, height: H } = img;
  const none = { needed: false, angle: 0, guess: 0, words: '' };
  const k = Math.max(1, Math.ceil(Math.max(W, H) / 400));
  const w = Math.floor(W / k), h = Math.floor(H / k);
  if (w < 32 || h < 32) return none;
  const g = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let yy = 0; yy < k; yy++) {
        let i = ((y * k + yy) * W + x * k) * 4;
        for (let xx = 0; xx < k; xx++, i += 4) s += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      }
      g[y * w + x] = s / (k * k);
    }
  }
  // edge strength + direction (Sobel), skipping a 2-pixel frame (picture borders are not lines in the scene)
  const mags = new Float32Array(w * h), gxs = new Float32Array(w * h), gys = new Float32Array(w * h);
  const mh = new Uint32Array(1024);
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      const gx = (g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1]) - (g[i - w - 1] + 2 * g[i - 1] + g[i + w - 1]);
      const gy = (g[i + w - 1] + 2 * g[i + w] + g[i + w + 1]) - (g[i - w - 1] + 2 * g[i - w] + g[i - w + 1]);
      const m = Math.abs(gx) + Math.abs(gy);
      mags[i] = m; gxs[i] = gx; gys[i] = gy;
      mh[Math.min(1023, m >> 1)]++;
    }
  }
  // the strongest 10% of edges, and never faint ones
  let cnt = 0, total = 0;
  for (let i = 0; i < 1024; i++) total += mh[i];
  let cut = 1023;
  for (; cut > 0; cut--) { cnt += mh[cut]; if (cnt >= total * 0.1) break; }
  const thr = Math.max(80, cut * 2);
  const hx = [], hy = [], vx = [], vy = [];
  const cx = w / 2, cy = h / 2;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (mags[i] < thr) continue;
      const ax = Math.abs(gxs[i]), ay = Math.abs(gys[i]);
      if (ay > 3 * ax) { hx.push(x - cx); hy.push(y - cy); }        // the edge runs across: a (nearly) horizontal line
      else if (ax > 3 * ay) { vx.push(x - cx); vy.push(y - cy); }   // the edge runs up and down: a (nearly) vertical line
    }
  }
  if (hx.length + vx.length < 200) return none;
  const D = Math.ceil(Math.hypot(w, h) / 2) + 2;
  const bins = new Uint32Array(2 * D + 1);
  const steps = [];
  for (let a = -MAX_ANGLE * 4; a <= MAX_ANGLE * 4; a++) steps.push(a / 4);
  // one score curve per set of lines: across lines (horizon, table, roof) and up-and-down lines (door, pole, wall)
  const curve = (px, py, across) => steps.map((deg) => {
    const t = (deg * Math.PI) / 180, s = Math.sin(t), c = Math.cos(t);
    let score = 0;
    bins.fill(0);
    for (let j = 0; j < px.length; j++) {
      const b = Math.round(across ? px[j] * s + py[j] * c : px[j] * c - py[j] * s) + D;
      score += 2 * bins[b] + 1; bins[b]++;
    }
    return score;
  });
  const peak = (sc) => {
    let bi = 0;
    for (let i = 1; i < sc.length; i++) if (sc[i] > sc[bi]) bi = i;
    let a = steps[bi];
    if (bi > 0 && bi < sc.length - 1) {   // between the 0.25 steps: the top of the curve through the best three
      const p = sc[bi - 1], q = sc[bi], r = sc[bi + 1], den = p - 2 * q + r;
      if (den < 0) a += (0.25 * (p - r)) / (2 * den);
    }
    const s0 = sc[steps.indexOf(0)] || 1, md = [...sc].sort((p, q) => p - q)[sc.length >> 1] || 1;
    return { angle: Math.round(a * 10) / 10, ratio: sc[bi] / s0, sharp: sc[bi] / md };
  };
  const Hs = hx.length >= 80 ? peak(curve(hx, hy, true)) : null;
  const Vs = vx.length >= 80 ? peak(curve(vx, vy, false)) : null;
  // A camera held crooked tips the across lines AND the up-and-down lines by the same angle; a hillside, a roof or a road seen from
  // the side tips only one set while the other stays level. So when both sets show clear lines, Auto turns the photo only when they
  // agree (within 1 degree). When only one set has clear lines it must be one very clear straight line (a sea horizon), tipped at
  // most 4 degrees. Anything less sure is only offered: a guess for the Straighten button, which the person turns on (or not).
  const clear = (q) => q && q.sharp >= 1.2;
  let angle = 0, needed = false;
  if (clear(Hs) && clear(Vs)) {
    if (Math.abs(Hs.angle - Vs.angle) <= 1 && Hs.ratio >= 1.05 && Vs.ratio >= 1.05 && (Hs.ratio + Vs.ratio) / 2 >= 1.15) {
      const wh = Hs.ratio - 1, wv = Vs.ratio - 1;
      angle = (Hs.angle * wh + Vs.angle * wv) / (wh + wv); needed = true;
    }
  } else if (clear(Hs) || clear(Vs)) {
    const one = clear(Hs) ? Hs : Vs;
    if (one.ratio >= 1.8 && one.sharp >= 2.4 && Math.abs(one.angle) <= 4) { angle = one.angle; needed = true; }
  }
  angle = Math.round(angle * 10) / 10;
  if (Math.abs(angle) < 0.4 || Math.abs(angle) > MAX_AUTO_ANGLE) needed = false;
  let guess = needed ? angle : 0;
  if (!needed) {
    const best = [Hs, Vs].filter((q) => q && q.ratio >= 1.15 && Math.abs(q.angle) >= 0.4 && Math.abs(q.angle) <= MAX_AUTO_ANGLE)
      .sort((p, q) => q.ratio - p.ratio)[0];
    if (best) guess = best.angle;
  }
  return { needed, angle: needed ? angle : 0, guess, words: needed ? `${Math.abs(angle).toFixed(1)}°` : '' };
}

/**
 * The three tables. plan = { light: { lo, hi, gamma } | null, gains: [r, g, b] | null, brightness: -1 .. 1 } -> [Uint8Array(256) x 3]
 * Order per channel: white balance gain, then the black / white points, then the midtone (gamma, moved by the Brightness slider).
 */
export function makeLuts({ light = null, gains = null, brightness = 0, chan = null } = {}) {
  const out = [new Uint8Array(256), new Uint8Array(256), new Uint8Array(256)];
  const lo1 = light ? light.lo : 0, hi1 = light && light.hi > light.lo ? light.hi : 255;
  const gam = (light ? light.gamma || 1 : 1) * Math.pow(2, -clamp(Number(brightness) || 0, -1, 1) * 0.8);
  for (let c = 0; c < 3; c++) {
    const gain = gains ? gains[c] : 1, lo = chan ? chan[c].lo : lo1, hi = chan ? chan[c].hi : hi1;   // chan: a faded picture, each color its own black and white
    for (let v = 0; v < 256; v++) {
      let x = (v * gain - lo) / (hi - lo);
      x = x <= 0 ? 0 : x >= 1 ? 1 : x;
      if (gam !== 1) x = Math.pow(x, gam);
      out[c][v] = Math.round(x * 255);
    }
  }
  return out;
}

/** true when the tables change nothing. */
export function isIdentity(luts) {
  for (let c = 0; c < 3; c++) for (let v = 0; v < 256; v++) if (luts[c][v] !== v) return false;
  return true;
}

/** The tables on every pixel, in place. */
export function applyLuts(img, luts) {
  const d = img.data, [lr, lg, lb] = luts;
  for (let i = 0; i < d.length; i += 4) { d[i] = lr[d[i]]; d[i + 1] = lg[d[i + 1]]; d[i + 2] = lb[d[i + 2]]; }
  return img;
}

/** The box the sharpen averages over, for a picture whose long side is longSide when the person judged it on a preview whose long side is
 *  previewLong: 1 (3 x 3) on the preview itself; on the full photo one step per preview pixel, so the saved copy looks as sharp as the
 *  preview did (review 12/09: a 3 x 3 box on a 4000-pixel photo is 3 times finer than what was shown). = FixCore.sharpenRadius */
export function sharpenRadius(longSide, previewLong) {
  if (!(previewLong > 0) || !(longSide > 0)) return 1;
  return Math.max(1, Math.min(16, Math.round(longSide / previewLong)));
}

/**
 * Sharpen, in place: each color moves away from the average of the (2r + 1) x (2r + 1) box around it by `amount` (edges repeat the edge
 * pixels). r = 1 is the 3 x 3 box. A row at a time, keeping only 2r + 2 rows (a 16 MP picture never needs a second copy). = FixCore.sharpenAll
 */
export function sharpen(img, amount, radius = 1) {
  if (!(amount > 0)) return img;
  const { data: d, width: w, height: h } = img;
  const r = Math.max(1, Math.min(16, Math.round(Number(radius) || 1)));
  const n = 2 * r + 2, rowLen = w * 4, area = (2 * r + 1) * (2 * r + 1);
  const px = [], hs = [], key = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) { px.push(new Uint8ClampedArray(rowLen)); hs.push(new Int32Array(3 * w)); }
  const cl = (v, hi) => (v < 0 ? 0 : v > hi ? hi : v);
  const ensure = (j) => {   // row j as it was before sharpening + its sums across (each color, the 2r + 1 pixels around each x)
    const k = j % n;
    if (key[k] !== j) {
      const p = px[k], s = hs[k];
      p.set(d.subarray(j * rowLen, (j + 1) * rowLen));
      for (let c = 0; c < 3; c++) {
        let t = 0;
        for (let q = -r; q <= r; q++) t += p[cl(q, w - 1) * 4 + c];
        for (let x = 0; x < w; x++) {
          s[x * 3 + c] = t;
          t += p[cl(x + 1 + r, w - 1) * 4 + c] - p[cl(x - r, w - 1) * 4 + c];
        }
      }
      key[k] = j;
    }
    return k;
  };
  const col = new Float64Array(3 * w);
  const addRow = (j, sign) => { const s = hs[ensure(j)]; for (let i = 0; i < 3 * w; i++) col[i] += sign * s[i]; };
  for (let q = -r; q <= r; q++) addRow(cl(q, h - 1), 1);
  for (let y = 0; y < h; y++) {
    if (y > 0) { addRow(cl(y - 1 - r, h - 1), -1); addRow(cl(y + r, h - 1), 1); }
    const p = px[ensure(y)], o = y * rowLen;
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        const v0 = p[x * 4 + c], v = Math.round(v0 + amount * (v0 - col[x * 3 + c] / area));
        d[o + x * 4 + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  }
  return img;
}

/** Straighten: how much of each side stays after turning w x h by deg (the biggest centred box of the same shape with no empty corners). */
export function cropScale(w, h, deg) {
  const a = (Math.abs(Number(deg) || 0) * Math.PI) / 180;
  if (!a) return 1;
  const c = Math.cos(a), s = Math.sin(a);
  return Math.min(w / (w * c + h * s), h / (w * s + h * c));
}
/** The size of the fixed copy (whole pixels, never past the turned picture's edge; a turned copy loses one more pixel on each side so no
 *  corner pixel is half empty). FixCore.outputSize is the same. */
export function outputSize(w, h, deg) {
  const k = cropScale(w, h, deg), m = Number(deg) ? 2 : 0;
  return { width: Math.max(1, Math.floor(w * k) - m), height: Math.max(1, Math.floor(h * k) - m) };
}

/** 0.23.0 crop and turn: after a quarter turn and the straighten, the part crop = [left, top, right, bottom] (shares) that stays. W, H = the picture
 *  before the crop; x, y, width, height = what stays of it. FixCore.finish is the same. */
export const MIN_CROP = 0.05;
export function finish(w, h, quarter = 0, deg = 0, crop = null) {
  const side = quarter % 180 !== 0, os = outputSize(side ? h : w, side ? w : h, deg), W = os.width, H = os.height;
  if (!crop) return { W, H, x: 0, y: 0, width: W, height: H };
  const x = Math.min(W - 1, Math.round(crop[0] * W)), y = Math.min(H - 1, Math.round(crop[1] * H));
  return { W, H, x, y, width: Math.max(1, Math.min(W - x, Math.round((crop[2] - crop[0]) * W))), height: Math.max(1, Math.min(H - y, Math.round((crop[3] - crop[1]) * H))) };
}
/** The biggest box of a shape (width / height) in a picture of W x H, around the middle of the box that is there now. ratio 0 = the whole picture. */
export function cropFor(ratio, W, H, now = null) {
  if (!(ratio > 0)) return [0, 0, 1, 1];
  const pic = W / H, bw = ratio >= pic ? 1 : ratio / pic, bh = ratio >= pic ? pic / ratio : 1, cx = now ? (now[0] + now[2]) / 2 : 0.5, cy = now ? (now[1] + now[3]) / 2 : 0.5;
  const l = clamp(cx - bw / 2, 0, 1 - bw), t = clamp(cy - bh / 2, 0, 1 - bh);
  return [l, t, l + bw, t + bh];
}
/** A finger moved by dx, dy (shares of the picture): part 'move', or a corner 'lt' | 'rt' | 'lb' | 'rb'. ratio = the shape to keep (width / height in
 *  shares of this picture: ratio * H / W), 0 = any. -> the new box, always inside the picture. */
export function dragCrop(c, part, dx, dy, share = 0) {
  let [l, t, r, b] = c;
  if (part === 'move') { const w = r - l, h = b - t; l = clamp(l + dx, 0, 1 - w); t = clamp(t + dy, 0, 1 - h); return [l, t, l + w, t + h]; }
  const left = part[0] === 'l', top = part[1] === 't', ax = left ? r : l, ay = top ? b : t;   // the corner across stays where it is
  let w = clamp(left ? r - (l + dx) : r + dx - l, MIN_CROP, left ? r : 1 - l), h = clamp(top ? b - (t + dy) : b + dy - t, MIN_CROP, top ? b : 1 - t);
  if (share > 0) {
    if (Math.abs(h - (b - t)) * share > Math.abs(w - (r - l))) w = h * share;   // the way the finger went the most decides
    const maxW = left ? ax : 1 - ax, maxH = top ? ay : 1 - ay, least = Math.max(MIN_CROP, MIN_CROP * share);
    w = Math.min(Math.max(w, least), maxW, maxH * share); h = w / share;
    if (w < least - 1e-9) return c;
  }
  return [left ? ax - w : ax, top ? ay - h : ay, left ? ax : ax + w, top ? ay : ay + h];
}
/** The box made smaller (k < 1) or bigger around its middle, the same shape (the Smaller and Bigger buttons). */
export function sizeCrop(c, k) {
  const [l, t, r, b] = c || [0, 0, 1, 1], s = Math.min(Math.max(k, MIN_CROP / (r - l), MIN_CROP / (b - t)), 1 / (r - l), 1 / (b - t)), w = (r - l) * s, h = (b - t) * s;
  if (k < 1 && s > 1) return [l, t, r, b];
  const x = clamp((l + r) / 2 - w / 2, 0, 1 - w), y = clamp((t + b) / 2 - h / 2, 0, 1 - h);
  return [x, y, x + w, y + h];
}
/** The same part of the picture after one more quarter turn clockwise. */
export const turnCrop = (c) => (c ? [1 - c[3], c[0], 1 - c[1], c[2]] : null);
export const wholeCrop = (c) => !c || (c[0] < 0.002 && c[1] < 0.002 && c[2] > 0.998 && c[3] > 0.998);

/** "IMG_1234.jpg" -> "IMG_1234_fixed.jpg". FixCore.fixedName is the same rule. */
export function fixedName(name) {
  let base = String(name || '').replace(/\.[A-Za-z0-9]{1,5}$/, '');
  base = base.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 80).trim();
  return (base || 'photo') + '_fixed.jpg';
}
/** 0.25.0 the one picture of a before & after pair: "IMG_1234.jpg" -> "IMG_1234_before_after.jpg" (= FixCore.pairName). */
export const pairName = (name) => fixedName(name).replace(/_fixed\.jpg$/, '_before_after.jpg');
/** A copy Photo Hub fixed (IMG_1234_fixed.jpg, or Android's IMG_1234_fixed (1).jpg) - Duplicate Cleanup never ticks one for you. */
export function isFixedCopy(name) { return /_fixed(?: \(\d+\))?\.jpe?g$/i.test(String(name || '')); }

/** Everything the screen can switch, turned into what gets saved. state = { plan, on: { light, color, tilt, sharpen }, brightness, angle } */
export function settingsFor(state) {
  const { plan, on, brightness = 0, angle = 0 } = state;
  const fade = on.fade && plan.fade ? plan.fade : null, soft = on.sharpen && plan.soft && plan.soft.needed;   // Faded color does the light and the color itself
  const luts = makeLuts(fade ? { chan: fade.chan, brightness } : { light: on.light ? plan.light : null, gains: on.color ? plan.color.gains : null, brightness: on.light ? brightness : 0 });
  return { luts, angle: on.tilt ? clamp(Math.round((Number(angle) || 0) * 10) / 10, -MAX_ANGLE, MAX_ANGLE) : 0,
    sharpen: on.sharpen ? (soft ? SOFT.amount : SHARPEN) : 0, reach: soft ? SOFT.reach : 1, sat: fade ? fade.sat : 1, grain: !!on.grain && !!plan.grain && plan.grain.noise > 0, noise: on.grain && plan.grain ? Math.min(R.MAX_NOISE, plan.grain.noise) : 0,
    spots: on.dust && state.spots ? state.spots.filter((x) => !x.keep).flatMap((x) => x.boxes || [x.box]) : [], quarter: state.quarter || 0, crop: wholeCrop(state.crop) ? null : state.crop,
    // 0.27.0 the last steps (lib/touch.js): eyes = circles in pixels of the small copy
    look: state.look || '', eyes: state.eyes || [], max: state.max || 0, words: state.words && String(state.words.t || '').trim() ? state.words : null };
}
/** true when the settings would save a copy that is the same as the original. */
export function changesNothing(s) { return isIdentity(s.luts) && !s.angle && !s.quarter && !s.crop && !s.sharpen && !(s.sat > 1) && !s.grain && !(s.spots && s.spots.length) && !s.look && !(s.eyes && s.eyes.length) && !s.max && !s.words; }

/** Every step but the turn, in place, on the small copy or the full photo. small = { width, height } of the copy the person judged it on.
 *  first = only the slow steps that don't depend on light and color (dust, grain); second = the rest. = PhotoFixPlugin.saveAt */
export function repairAll(img, s, small, { first = true, second = true } = {}) {
  const k = sharpenRadius(Math.max(img.width, img.height), Math.max(small.width, small.height));
  if (first) {
    if (s.spots && s.spots.length) R.fillSpots(img, small.width, small.height, s.spots);
    if (s.grain) R.denoiseBig(img, Math.min(R.MAX_NOISE, Math.max(Number(s.noise) || 0, R.noiseOf(R.grey(img), img.width, img.height))), 1, Math.min(16, 2 * k));
  }
  if (second) {
    if (!isIdentity(s.luts)) applyLuts(img, s.luts);
    if (s.sat > 1) R.saturate(img, s.sat);
    if (s.sharpen) sharpen(img, s.sharpen, Math.min(16, (s.reach || 1) * k));
  }
  return img;
}

// ---------- web version: keep the original's EXIF in the fixed JPEG ----------

/** The original JPEG's EXIF block (the APP1 "Exif" segment, marker included), or null. */
export function exifSegment(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let p = 2;
  while (p + 4 <= b.length && b[p] === 0xff) {
    const m = b[p + 1];
    if (m === 0xda || m === 0xd9) break;   // the picture data starts: no more headers
    const len = (b[p + 2] << 8) | b[p + 3];
    if (len < 2 || p + 2 + len > b.length) break;
    if (m === 0xe1 && len >= 8 && b[p + 4] === 0x45 && b[p + 5] === 0x78 && b[p + 6] === 0x69 && b[p + 7] === 0x66 && b[p + 8] === 0 && b[p + 9] === 0) {
      return b.slice(p, p + 2 + len);
    }
    p += 2 + len;
  }
  return null;
}

/** In an EXIF segment (from exifSegment): orientation -> 1 (upright - the fixed copy is already turned), and the old small preview
 *  (the thumbnail in IFD1, which still shows the unfixed photo) unlinked. Changes the bytes in place; returns them. */
export function uprightExif(seg) {
  const t = 10;   // the TIFF header after FF E1 <len> "Exif\0\0"
  if (seg.length < t + 8) return seg;
  const le = seg[t] === 0x49 && seg[t + 1] === 0x49;
  if (!le && !(seg[t] === 0x4d && seg[t + 1] === 0x4d)) return seg;
  const u16 = (o) => (le ? seg[o] | (seg[o + 1] << 8) : (seg[o] << 8) | seg[o + 1]);
  const u32 = (o) => (le ? (seg[o] | (seg[o + 1] << 8) | (seg[o + 2] << 16) | (seg[o + 3] << 24)) >>> 0 : ((seg[o] << 24) | (seg[o + 1] << 16) | (seg[o + 2] << 8) | seg[o + 3]) >>> 0);
  const ifd0 = t + u32(t + 4);
  if (ifd0 + 2 > seg.length) return seg;
  const count = u16(ifd0);
  for (let e = 0; e < count; e++) {
    const o = ifd0 + 2 + e * 12;
    if (o + 12 > seg.length) return seg;
    if (u16(o) === 0x0112 && u16(o + 2) === 3) { if (le) { seg[o + 8] = 1; seg[o + 9] = 0; } else { seg[o + 8] = 0; seg[o + 9] = 1; } }
  }
  const nextAt = ifd0 + 2 + count * 12;
  if (nextAt + 4 <= seg.length) seg.fill(0, nextAt, nextAt + 4);   // no IFD1 (the old thumbnail)
  return seg;
}

/** The fixed JPEG (from a canvas) with the original's EXIF put back, upright. No EXIF in the original -> the fixed JPEG as it is. */
export function withExif(fixedBytes, originalBytes) {
  const out = fixedBytes instanceof Uint8Array ? fixedBytes : new Uint8Array(fixedBytes);
  const seg0 = originalBytes ? exifSegment(originalBytes) : null;
  if (!seg0 || out[0] !== 0xff || out[1] !== 0xd8) return out;
  const seg = uprightExif(seg0);
  let p = 2;   // a canvas JPEG starts with a JFIF header; EXIF takes its place right after the start marker
  if (out[2] === 0xff && out[3] === 0xe0) p = 4 + ((out[4] << 8) | out[5]);
  const res = new Uint8Array(2 + seg.length + (out.length - p));
  res[0] = 0xff; res[1] = 0xd8;
  res.set(seg, 2);
  res.set(out.subarray(p), 2 + seg.length);
  return res;
}
