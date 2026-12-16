// lazy-thumbs.js - C:\MarvelApps\photohub\www\js\lib\lazy-thumbs.js
// A GRID'S PICTURES, ONLY WHERE YOU ARE LOOKING (0.18.0, Scott 12/12: "speed of thumbnails from server"). Photos and Folders hand their
// cells to this: a cell asks for its picture when it comes near the screen, says how far away it is while it waits its turn (so the ones on
// the screen load first - lib/cloud-images.js), and a cell scrolled far away before its turn is dropped and asks again when it is back.

const MARGIN = 600;   // px above and below the screen that count as near
// 0.32.0 Where a cell is, read at most every READ_MS: asking makes the browser lay out the page again, and every picture that came in asked for all
// the ones still waiting (on Unsorted, with 3,000 photos, that was most of the time the page took).
const READ_MS = 80;
let readAt = 0, places = new Map();
function placeOf(cell) {
  const t = globalThis.performance ? performance.now() : Date.now();
  if (t - readAt > READ_MS) { places = new Map(); readAt = t; }
  let r = places.get(cell);
  if (!r) { const b = cell.getBoundingClientRect(); r = { top: b.top, bottom: b.bottom }; places.set(cell, r); }
  return r;
}

/** ask(item, { rank }) -> Promise of an address ('' = none, null = dropped); paint(cell, url) puts it in the cell.
 *  -> { watch(cell, item), drop(cell), reset(), stop() } */
export function lazyThumbs({ ask, paint, margin = MARGIN }) {
  let cells = new Map(), near = new Set(), busy = new Set(), alive = true;
  const rankFor = (cell) => () => {
    if (!alive || !near.has(cell) || !cell.isConnected) return Infinity;
    const r = placeOf(cell), h = globalThis.innerHeight || 800;
    if (r.bottom <= 0) return 1 - r.bottom;        // above the screen
    if (r.top >= h) return 1 + r.top - h;          // below it
    return Math.max(0, r.top) / (h + 1);           // on it: top rows first
  };
  async function want(cell) {
    if (busy.has(cell) || !cells.has(cell)) return;
    busy.add(cell);
    let url = '';
    try { url = await ask(cells.get(cell), { rank: rankFor(cell) }); } catch (e) { url = ''; }
    busy.delete(cell);
    if (!alive || !cells.has(cell)) return;
    if (url) { io.unobserve(cell); near.delete(cell); cells.delete(cell); paint(cell, url); }
    else if (url === null && near.has(cell) && cell.isConnected) want(cell);   // dropped, but it came back near the screen meanwhile
  }
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) { if (en.isIntersecting) { near.add(en.target); want(en.target); } else near.delete(en.target); }
  }, { rootMargin: `${margin}px 0px` });
  const reset = () => { io.disconnect(); cells = new Map(); near = new Set(); busy = new Set(); };
  return {
    watch(cell, item) { if (!cell || !alive) return; cells.set(cell, item); io.observe(cell); },
    drop(cell) { if (cells.delete(cell)) io.unobserve(cell); near.delete(cell); },   // 0.19.0 a cell that is taken away
    reset,
    stop() { alive = false; reset(); },
  };
}

/** 0.32.0 The same for a plain grid whose cells have an <img> waiting (Clean Up, Duplicates, Memories...): these asked for every picture at once. */
export const gridThumbs = (ask) => lazyThumbs({ ask, paint: (cell, url) => { const img = cell.querySelector('img'); if (img) { img.src = url; img.classList.add('ready'); } } });
/** 0.32.0 The same for the big cards (Events, Places, Trips): the picture goes behind the card's words. */
export const cardThumbs = (ask) => lazyThumbs({ ask, paint: (card, url) => { if (card.querySelector('img')) return; const img = document.createElement('img'); img.alt = ''; img.src = url; card.prepend(img); } });
