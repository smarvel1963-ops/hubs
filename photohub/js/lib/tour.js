// tour.js - C:\MarvelApps\photohub\www\js\lib\tour.js
// HOW PHOTO HUB WORKS (0.18.0 - Testers Community 12/03: a short first-open tour): 4 cards, like every Hub's "How it works" (dayhub/tour.js).
// It opens by itself ONCE, the first time Photo Hub opens on a phone or in a browser (nothing of Photo Hub saved there yet); people who
// already use it never get it on their own. Anyone can open it again: More -> How Photo Hub works. Skip, Back, Next, the dots, a swipe, the
// arrow keys, Esc and the phone's Back button all work. No prices and no plan words.

import { icons } from '../icons.js';
import { esc } from '../ui.js';
import { isNative } from '../native/media-library.js';

const KEY = 'photohub.tour';
const AGAIN = 'Find this tour again: More › How Photo Hub works';
const cards = () => [
  [null, 'Welcome to Photo Hub', 'All your photos and videos in one place, sorted by day and by month.'],
  ['search', 'Find it, then sort it', isNative()
    ? 'Search by a date, a place or a thing like "beach" or "dog". Photo Inbox and Unsorted on Home help you put new photos in their folders.'
    : 'Search by a date, a name, a place or a tag, and put photos in albums and folders with one tap.'],
  ['lock', 'Keep them safe', 'Put a locked copy of a private photo in the vault - only your code opens it. Cloud Backup keeps your photos safe if you lose your phone, once you turn it on.'],
  ['phone', 'Yours, on your phone', 'Your photos stay on your phone. Nothing is uploaded until you sign in for Cloud Backup, and nothing is deleted unless you choose it.'],
];

let el = null, i = 0, before = null;

/** true on a phone / browser where nothing of Photo Hub has been saved yet. app.js asks before anything else writes. */
export function firstOpen() {
  try { for (let k = 0; k < localStorage.length; k++) if (/^photohub[.-]/.test(localStorage.key(k) || '')) return false; return true; } catch (e) { return false; }
}
export const isOpen = () => !!el;

function draw(dir = '') {
  const C = cards(), [ic, title, text] = C[i], last = i === C.length - 1;
  el.innerHTML = `<div class="tour-card">
    <div class="tour-top"><p>${i + 1} of ${C.length}</p><button class="tour-skip" data-t="skip">${last ? 'Close' : 'Skip'}</button></div>
    <section class="tour-slide ${dir}" aria-live="polite"><div class="tour-art">${ic ? icons[ic] : '<img src="icons/icon-192.png" alt="">'}</div>
      <h2 id="tourTitle">${esc(title)}</h2><p>${esc(text)}</p>${last ? `<small>${esc(AGAIN)}</small>` : ''}</section>
    <div class="tour-dots">${C.map((c, k) => `<button data-k="${k}" aria-label="Card ${k + 1} of ${C.length}"${k === i ? ' aria-current="step"' : ''}></button>`).join('')}</div>
    <div class="tour-nav"><button class="ghost-btn" data-t="back"${i ? '' : ' hidden'}>Back</button><button class="primary-btn" data-t="next">${last ? "Let's go" : 'Next'}</button></div></div>`;
  el.querySelector('[data-t="next"]').focus({ preventScroll: true });
}
function to(k) { const n = cards().length; k = Math.max(0, Math.min(n - 1, k)); if (k !== i) { const d = k > i ? 'in-r' : 'in-l'; i = k; draw(d); } }
export function close() { if (!el) return; el.remove(); el = null; document.removeEventListener('keydown', onKey, true); if (before && before.isConnected) before.focus({ preventScroll: true }); }
/** The phone's Back button: one card back, or out from the first. */
export function back() { if (i > 0) to(i - 1); else close(); }
const next = () => { if (i === cards().length - 1) close(); else to(i + 1); };
function onKey(e) {
  if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') to(i - 1); else return;
  e.preventDefault(); e.stopPropagation();
}

export function open() {
  if (el) return;
  try { localStorage.setItem(KEY, new Date().toISOString().slice(0, 10)); } catch (e) { /* private mode: it may show again */ }
  i = 0; before = document.activeElement;
  el = document.createElement('div');
  el.className = 'tour'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'tourTitle');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.k) to(Number(b.dataset.k)); else if (b.dataset.t === 'next') next(); else if (b.dataset.t === 'back') to(i - 1); else if (b.dataset.t === 'skip') close();
  });
  let x = null;
  el.addEventListener('pointerdown', (e) => { x = e.clientX; });
  el.addEventListener('pointerup', (e) => { if (x === null) return; const d = e.clientX - x; x = null; if (Math.abs(d) > 45) { if (d > 0) to(i - 1); else if (i < cards().length - 1) to(i + 1); } });
  document.body.appendChild(el);
  document.addEventListener('keydown', onKey, true);
  draw();
}

/** Called once by app.js after the first screen is up. first = firstOpen() from before anything was saved. A test robot only gets it when it
 *  asks (window.__TOUR), so the other checks stay still - the same rule as the Hubs' opening. */
export function maybe(first) { if (first && !(navigator.webdriver && !globalThis.__TOUR)) setTimeout(open, 450); }
