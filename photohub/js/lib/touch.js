// touch.js - C:\MarvelApps\photohub\www\js\lib\touch.js
// 0.27.0 FIX, THE LAST STEPS (Scott 12/12, step 4 "filters / red-eye / resize / text on a copy"): what is done to a picture after the repairs, the turn
// and the crop, always on a NEW copy. In this order: red eyes, a look (black & white, warm, ...), the size, words. The phone app does the first three
// with the same numbers at full size (TouchCore.java); the words are drawn here as a see-through picture and laid on top, so they look the same.
// Red eyes: only where the person taps, and only red dots get their red taken down - nothing is drawn, no eye is moved or made up.

const gray = [0.299, 0.587, 0.114];
/** saturation k: 0 = gray, 1 = as it is, more = stronger */
const satM = (k) => [0, 1, 2].flatMap((r) => [...gray.map((g, c) => g * (1 - k) + (r === c ? k : 0)), 0]);
/** Three rows of [red, green, blue, plus]: each color of the new picture from the three of the old one. */
export const LOOKS = [
  { id: 'bw', name: 'Black & white', m: [0, 1, 2].flatMap(() => [...gray, 0]) },
  { id: 'old', name: 'Old photo', m: [0.393, 0.769, 0.189, 0, 0.349, 0.686, 0.168, 0, 0.272, 0.534, 0.131, 0] },
  { id: 'vivid', name: 'Vivid', m: satM(1.35) },
  { id: 'soft', name: 'Soft', m: satM(0.7).map((v, i) => (i % 4 === 3 ? 18 : v * 0.93)) },
  { id: 'warm', name: 'Warm', m: [1.08, 0, 0, 2, 0, 1.01, 0, 0, 0, 0, 0.9, 0] },
  { id: 'cool', name: 'Cool', m: [0.92, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1.08, 2] },
].map((l) => ({ ...l, m: l.m.map((v) => Math.round(v * 1e4) / 1e4) }));
export const lookOf = (id) => LOOKS.find((l) => l.id === id) || null;

/** A look on every pixel, in place. = TouchCore.matrixRow */
export function applyLook(d, m) {
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    for (let c = 0; c < 3; c++) { const v = Math.floor(r * m[c * 4] + g * m[c * 4 + 1] + b * m[c * 4 + 2] + m[c * 4 + 3] + 0.5); d[i + c] = v < 0 ? 0 : v > 255 ? 255 : v; }
  }
}

/** Red enough to be the flash in an eye: k times more red than green or blue. How much skin has depends on the skin, so k is worked out for every
 *  eye (redAt). = TouchCore.red */
export const isRed = (r, g, b, k = 1.5) => { const x = g > b ? g : b; return r - x > 40 && r > x * k; };
/**
 * The red dot under a finger: image data, the tap, how far to look -> { x, y, r (pixels), k (see isRed) }, or null when there is no red dot there.
 * It starts at the red spot nearest the finger and takes only what hangs together with it. Skin, lips or a red shirt are no dot: they are as red as
 * what is around them, long and thin, or run on past the finger. A very small or pale red eye can be missed; then nothing is changed.
 */
export function redAt(img, x, y, reach) {
  const { data: d, width: w, height: h } = img, R = Math.max(3, reach), m = Math.ceil(R * 3 + 6);
  const x0 = Math.max(0, Math.floor(x) - m), y0 = Math.max(0, Math.floor(y) - m), W = Math.min(w, Math.ceil(x) + m + 1) - x0, H = Math.min(h, Math.ceil(y) + m + 1) - y0; if (W < 3 || H < 3) return null;
  // how red every pixel around the finger is (0 = not), from it and the eight around it: a photo has grain
  const red = new Float32Array(W * H), K = [0, 1, 0, 1, 4, 1, 0, 1, 0];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let a = 0, b = 0, c = 0, n = 0;
    for (let q = 0; q < 9; q++) { const u = i + (q % 3) - 1, v = j + Math.floor(q / 3) - 1; if (u < 0 || v < 0 || u >= W || v >= H) continue; const p = ((v + y0) * w + u + x0) * 4, f = K[q]; a += d[p] * f; b += d[p + 1] * f; c += d[p + 2] * f; n += f; }
    const o = Math.max(b, c) / n; red[j * W + i] = a / n - o > 30 ? a / n / Math.max(16, o) : 0;
  }
  const tx = x - x0, ty = y - y0, near = []; let top = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const s = red[j * W + i], far = Math.hypot(i - tx, j - ty); if (s && far <= R) { if (s > top) top = s; near.push([far, i, j, s]); } }
  if (top < 1.6) return null;
  // the reddest spot of its own surroundings is where a dot starts; the one nearest the finger first
  const peaks = near.filter(([, i, j, s]) => { if (s < Math.max(1.6, top * 0.6)) return false; for (let v = Math.max(0, j - 2); v <= Math.min(H - 1, j + 2); v++) for (let u = Math.max(0, i - 2); u <= Math.min(W - 1, i + 2); u++) if (red[v * W + u] > s) return false; return true; }).sort((a, b) => a[0] - b[0]).slice(0, 12);
  const seen = new Uint8Array(W * H); let mark = 0;   // at most 60 rounds
  for (const [, si, sj, s] of peaks) for (const f of [0.35, 0.5, 0.6, 0.7, 0.8]) {
    // what hangs together with it, as long as it stays a dot
    const least = Math.max(1.45, s * f), q = [sj * W + si], all = []; mark++; let sx = 0, sy = 0, sum = 0, ran = false; seen[q[0]] = mark;
    while (q.length) {
      const p = q.pop(), i = p % W, j = (p - i) / W; all.push(p); sx += i; sy += j; sum += red[p];
      if (i === 0 || j === 0 || i === W - 1 || j === H - 1 || Math.hypot(i - si, j - sj) > R * 1.5) { ran = (i + x0 > 0 && i + x0 < w - 1 && j + y0 > 0 && j + y0 < h - 1) || all.length > 7 * R * R; if (ran) break; }
      if (i && seen[p - 1] !== mark && red[p - 1] >= least) { seen[p - 1] = mark; q.push(p - 1); } if (i < W - 1 && seen[p + 1] !== mark && red[p + 1] >= least) { seen[p + 1] = mark; q.push(p + 1); }
      if (j && seen[p - W] !== mark && red[p - W] >= least) { seen[p - W] = mark; q.push(p - W); } if (j < H - 1 && seen[p + W] !== mark && red[p + W] >= least) { seen[p + W] = mark; q.push(p + W); }
    }
    const n = all.length; if (ran || n < 4) continue;
    const cx = sx / n, cy = sy / n, r = Math.sqrt(n / Math.PI); let wide = 0; for (const p of all) wide = Math.max(wide, Math.hypot((p % W) - cx, Math.floor(p / W) - cy));
    if (n < 0.35 * Math.PI * (wide + 0.5) * (wide + 0.5)) continue;   // long and thin: a lip, an edge
    // what is around it: a ring that is not red (the dark of an eye), or skin that is a good deal less red than the dot
    const take = Math.max(2, r * 1.5 + 1), close = [], skin = [], inside = [], far = Math.max(take + 1.5, r * 2.4 + 3);
    for (let j = Math.max(0, Math.floor(cy - far)); j <= Math.min(H - 1, cy + far); j++) for (let i = Math.max(0, Math.floor(cx - far)); i <= Math.min(W - 1, cx + far); i++) {
      const e = Math.hypot(i - cx, j - cy), z = red[j * W + i] || 1; if (e > far || e < r * 1.25 + 1) continue;
      if (e <= r * 1.25 + 3) close.push(z); if (e >= r * 1.4 + 1.5) skin.push(z); if (e <= take + 1) inside.push(z);
    }
    const at = (l, f) => (l.length ? l.sort((a, b) => a - b)[Math.floor((l.length - 1) * f)] : 1), mean = sum / n, alone = at(close, 0.8) < mean * 0.72;
    if (mean < 1.6 || (!alone && mean < at(skin, 0.9) * 1.2)) continue;
    // the line between the two, drawn close to what must stay: only what the circle can reach counts
    return { x: cx + x0, y: cy + y0, r: take, k: Math.round(Math.min(5, Math.max(1.5, Math.min(at(inside, 0.9) * 1.08, alone ? mean * 0.55 : 9), at(inside, 0.5) + (mean - at(inside, 0.5)) * 0.25)) * 1000) / 1000 };
  }
  return null;
}
/** The red taken down in these circles (shares: x of the width, y of the height, r of the width; k = isRed), in place. = TouchCore.eye */
export function fixEyes(img, eyes) {
  const { data: d, width: w, height: h } = img;
  for (const e of eyes) {
    const cx = e.x * w, cy = e.y * h, r = e.r * w;
    for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(h - 1, Math.ceil(cy + r)); j++) {
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(w - 1, Math.ceil(cx + r)); i++) {
        const q = i + 0.5 - cx, t = j + 0.5 - cy; if (q * q + t * t > r * r) continue;
        const p = (j * w + i) * 4; if (isRed(d[p], d[p + 1], d[p + 2], e.k)) d[p] = (d[p + 1] + d[p + 2]) >> 1;
      }
    }
  }
}

/** Circles in pixels of the small copy -> shares of the finished picture (fin = lib/fix.js finish, deg = the whole turn); ones cut off are left out. */
export function toFinal(eyes, W, H, fin, deg) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return eyes.map((e) => { const x = e.x - W / 2, y = e.y - H / 2; return { x: (fin.W / 2 - fin.x + x * c - y * s) / fin.width, y: (fin.H / 2 - fin.y + x * s + y * c) / fin.height, r: Math.min(0.5, e.r / fin.width), k: e.k || 1.5 }; })
    .filter((e) => e.x > 0 && e.y > 0 && e.x < 1 && e.y < 1);
}
/** A tap on the finished picture (shares) -> pixels of the small copy. */
export function fromFinal(px, py, W, H, fin, deg) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), x = px * fin.width + fin.x - fin.W / 2, y = py * fin.height + fin.y - fin.H / 2;
  return { x: x * c + y * s + W / 2, y: -x * s + y * c + H / 2 };
}

/** The sizes to save in: the longest side in pixels (0 = as big as it is). */
export const SIZES = [[0, 'Full size'], [2048, 'Large'], [1280, 'Medium'], [800, 'Small']];
/** = TouchCore.sizeFor */
export function sizeFor(w, h, max) { const l = Math.max(w, h); if (!(max > 0) || l <= max) return { width: w, height: h }; return { width: Math.max(1, Math.round((w * max) / l)), height: Math.max(1, Math.round((h * max) / l)) }; }

// ---------------------------------------------------------------- words on the picture
export const WORD_SIZES = [['s', 'Small', 0.045], ['m', 'Medium', 0.07], ['l', 'Large', 0.11]];
export const WORD_COLORS = [['white', 'White', '#ffffff', '#000000'], ['black', 'Black', '#000000', '#ffffff'], ['yellow', 'Yellow', '#ffd84a', '#000000']];
/** The signs of a word: an emoji made of several parts stays in one piece. */
const signs = (t) => { try { return Array.from(new Intl.Segmenter().segment(t), (x) => x.segment); } catch (e) { return Array.from(t); } };
/** Where the lines go: words = { t, at: 'top' | 'middle' | 'bottom', size, color }; width(text, px) measures -> { px, lines: [{ t, y }], top, height }.
 *  Worked out on a picture whose short side is 1,000 and then scaled, so the lines break at the same words in the preview and in every size you save. */
export function layWords(words, W, H, width) {
  const k = Math.min(W, H) / 1000, l = layOut(words, W / k, H / k, width);
  return { px: l.px * k, top: l.top * k, height: l.height * k, lines: l.lines.map((x) => ({ t: x.t, y: x.y * k })) };
}
function layOut(words, W, H, width) {
  const size = (WORD_SIZES.find((x) => x[0] === words.size) || WORD_SIZES[1])[2], max = W * 0.92;
  let px = Math.round(Math.min(W, H) * size), lines = [];
  for (;;) {
    lines = [];
    for (const par of String(words.t || '').split('\n')) {
      let line = '';
      for (const w of par.split(/\s+/).filter(Boolean)) {
        let word = w;
        if (line && width(`${line} ${word}`, px) <= max) { line += ` ${word}`; continue; }
        if (line) lines.push(line);
        for (let s = signs(word); s.length > 1 && width(word, px) > max;) { let n = s.length - 1; while (n > 1 && width(s.slice(0, n).join(''), px) > max) n--; lines.push(s.slice(0, n).join('')); s = s.slice(n); word = s.join(''); }
        line = word;
      }
      lines.push(line);
    }
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    if (lines.length * px * 1.25 <= H * 0.9 || px <= 2) break;
    px = Math.max(2, Math.floor(px * 0.85));   // a long text gets smaller instead of running off the picture
  }
  const height = Math.ceil(lines.length * px * 1.25), pad = Math.round(Math.min(W, H) * 0.035);
  const top = words.at === 'top' ? pad : words.at === 'middle' ? Math.round((H - height) / 2) : H - height - pad;
  return { px, lines: lines.map((t, i) => ({ t, y: Math.round(top + (i + 0.5) * px * 1.25) })), top, height };
}
const font = (px) => `700 ${px}px "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;
/** Draws the words on a canvas of W x H (dy: drawn that much higher, for a strip of it). */
export function drawWords(x, words, W, H, dy = 0) {
  if (!words || !String(words.t || '').trim()) return null;
  const l = layWords(words, W, H, (t, px) => { x.font = font(px); return x.measureText(t).width; }), c = WORD_COLORS.find((k) => k[0] === words.color) || WORD_COLORS[0];
  x.save(); x.font = font(l.px); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  x.lineWidth = Math.max(2, l.px * 0.14); x.strokeStyle = c[3]; x.fillStyle = c[2];
  for (const n of l.lines) { x.globalAlpha = 0.75; x.strokeText(n.t, W / 2, n.y - dy); x.globalAlpha = 1; x.fillText(n.t, W / 2, n.y - dy); }
  x.restore();
  return l;
}
/** The words as a see-through picture for the phone app: { png (base64), x, y, w, h (shares of the finished picture) } */
export function wordsPng(words, W, H) {
  if (!words || !String(words.t || '').trim()) return null;
  const k = Math.min(1, 3000 / Math.max(W, H)), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
  const c = document.createElement('canvas'); c.width = 1; c.height = 1;
  const x0 = c.getContext('2d'), l = layWords(words, w, h, (t, px) => { x0.font = font(px); return x0.measureText(t).width; });
  const top = Math.max(0, Math.floor(l.top - l.px * 0.3)), bottom = Math.min(h, Math.ceil(l.top + l.height + l.px * 0.3));
  c.width = w; c.height = Math.max(1, bottom - top);
  drawWords(c.getContext('2d'), words, w, h, top);
  const url = c.toDataURL('image/png'); const r = { png: url.slice(url.indexOf(',') + 1), x: 0, y: top / h, w: 1, h: (bottom - top) / h };
  c.width = c.height = 1; return r;
}

/** Web version and the preview: every last step on a canvas -> the canvas to use (a smaller one when a size was picked). t = { eyes, look, max, words } */
export function finishCanvas(canvas, t, make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }) {
  let c = canvas, x = c.getContext('2d', { willReadFrequently: true });
  if ((t.eyes && t.eyes.length) || t.look) {
    const img = x.getImageData(0, 0, c.width, c.height);
    if (t.eyes && t.eyes.length) fixEyes(img, t.eyes);
    if (t.look) applyLook(img.data, t.look);
    x.putImageData(img, 0, 0);
  }
  const s = sizeFor(c.width, c.height, t.max || 0);
  while (c.width !== s.width || c.height !== s.height) {   // by halves: a small copy of a big picture stays smooth
    const n = make(Math.max(s.width, Math.ceil(c.width / 2)), Math.max(s.height, Math.ceil(c.height / 2))); x = n.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, n.width, n.height); if (c !== canvas) c.width = c.height = 1; c = n;
  }
  if (t.words) drawWords(x, t.words, c.width, c.height);
  return c;
}
export const nothing = (t) => !t || (!(t.eyes && t.eyes.length) && !t.look && !(t.max > 0) && !(t.words && String(t.words.t || '').trim()));
