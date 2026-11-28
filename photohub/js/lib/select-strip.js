// select-strip.js - C:\MarvelApps\photohub\www\js\lib\select-strip.js
// 0.9.0 (11/28, Scott: "you need to be able to see what pics you have highlighted and be able to transfer more than 1 at a time"):
// while picking photos, a strip of every picked photo sits just above the select bar - including ones scrolled off the screen - so
// you always see what is picked before you Send / Share / Tag them all at once. Tap a photo in the strip to take it out.
// Used by the folder grid (screens/photos.js) and the Gallery tab (screens/gallery.js).
import { esc } from '../ui.js';
import { thumbnailUrl } from '../native/media-library.js';

const SHOW = 60;   // thumbnails drawn; past that the strip says "+N more" (the count in the bar is always the full number)

export function paintStrip(strip, items, onUnpick) {
  if (!strip) return;
  items = (items || []).filter(Boolean);
  strip.hidden = !items.length;
  if (!items.length) { strip.innerHTML = ''; return; }
  const keep = new Set(items.slice(0, SHOW).map((it) => String(it.id)));
  // keep the thumbnails already drawn (no flicker while picking), add the new ones in picking order, drop the unpicked
  strip.querySelectorAll('.ss-pic').forEach((b) => { if (!keep.has(b.dataset.id)) b.remove(); });
  strip.querySelector('.ss-more')?.remove();
  for (const it of items.slice(0, SHOW)) {
    const id = String(it.id);
    if (strip.querySelector(`.ss-pic[data-id="${CSS.escape(id)}"]`)) continue;
    const b = document.createElement('button');
    b.className = 'ss-pic';
    b.dataset.id = id;
    b.setAttribute('aria-label', 'Take this photo out of the picked ones');
    b.innerHTML = `<img alt="">${it.type === 'video' ? '<span class="ss-vid">&#9654;</span>' : ''}<i aria-hidden="true">&times;</i>`;
    strip.appendChild(b);
    thumbnailUrl(it).then((url) => { const img = b.querySelector('img'); if (url && img) { img.src = url; img.classList.add('ready'); } }).catch(() => {});
  }
  if (items.length > SHOW) strip.insertAdjacentHTML('beforeend', `<span class="ss-more">+${esc(String(items.length - SHOW))} more</span>`);
  strip.onclick = (e) => {
    const b = e.target.closest('.ss-pic');
    if (b) { e.stopPropagation(); onUnpick(b.dataset.id); }
  };
}
