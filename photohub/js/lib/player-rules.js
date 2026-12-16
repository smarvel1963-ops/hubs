// player-rules.js - C:\MarvelApps\photohub\www\js\lib\player-rules.js
// The video player's small rules (lib/player.js), apart from the screen so tests/player.test.js can ask them.

export const STEP = 10;                    // seconds back / ahead
export const SPEEDS = [0.5, 1, 1.5, 2];

/** 75 -> "1:15", 3675 -> "1:01:15" */
export function clock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** For a screen reader: where the video is. */
export function spoken(t, d) {
  const w = (sec) => { const s = Math.max(0, Math.floor(Number(sec) || 0)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, n = (x, u) => (x ? `${x} ${u}${x === 1 ? '' : 's'}` : ''); return [n(h, 'hour'), n(m, 'minute'), n(s % 60, 'second')].filter(Boolean).join(' ') || 'the start'; };
  return d ? `${w(t)} of ${w(d)}` : w(t);
}

/** Where on the picture a tap was (0 = the left edge, 1 = the right): -1 = back, 1 = ahead, 0 = the middle. */
export const side = (part) => (part < 0.34 ? -1 : part > 0.66 ? 1 : 0);

/** A video that is wider than it is tall. */
export const wide = ([w, h]) => w > 0 && h > 0 && w > h;

/** A phone, not a tablet or a computer: it has no room for a video and everything around it when it is held sideways. */
export function small(win = globalThis) {
  const s = win.screen || {}, touch = !!(win.matchMedia && win.matchMedia('(pointer: coarse)').matches);
  return touch && Math.min(s.width || 0, s.height || 0) > 0 && Math.min(s.width, s.height) < 600;
}

/** Is the screen sideways? Asked from the screen itself: a keyboard that opens makes the window flat too. */
export function flat(win = globalThis) {
  const o = win.screen && win.screen.orientation;
  if (o && o.type) return o.type.startsWith('landscape');
  if (typeof win.orientation === 'number') return Math.abs(win.orientation) === 90;
  return !!(win.matchMedia && win.matchMedia('(orientation: landscape)').matches);
}
