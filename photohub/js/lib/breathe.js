// breathe.js - C:\MarvelApps\photohub\www\js\lib\breathe.js
// LONG WORK IN SMALL PIECES (0.32.0, "speed of thumbnails"): going through 100,000 photos in one go froze the screen for seconds - no scrolling,
// no taps, no pictures coming in. A loop over the whole library asks rest() now and then: after a few milliseconds of work it lets the screen go first.
//   const rest = breather();
//   for (let i = 0; i < list.length; i++) { if ((i & 255) === 0) { const p = rest(); if (p) await p; } ... }

const now = () => (globalThis.performance ? performance.now() : Date.now());
/** -> rest(): nothing while there is time left, else a promise that comes back after the screen had its turn. */
export function breather(ms = 12) {
  let from = now();
  return () => (now() - from < ms ? null : new Promise((ok) => setTimeout(() => { from = now(); ok(); }, 0)));
}
