// askbar.js - C:\MarvelApps\photohub\www\js\screens\askbar.js
// WHAT SEARCH UNDERSTOOD (0.19.0, Scott 12/12: "Show what it understood as chips the person can take off ... if a sentence finds nothing, say
// which part had no match"). The Gallery and its "See all" page share this: the chips, the lines under them, and what to do when nothing
// fits. lib/ask.js does the finding.
//   get() -> { r: ask()'s answer, text: the sentences (one per line), off: [chip keys taken off] };  go(text, off) searches again.

import { icons } from '../icons.js';
import { esc, askText } from '../ui.js';
import { formatCount } from '../lib/timeline.js';
import { setMe, stepsOf } from '../lib/ask.js';
import * as faces from '../native/faces.js';

const photos = (n) => `${formatCount(n)} ${n === 1 ? 'photo' : 'photos'}`;

/** The chips: tap one to take it off (or put it back). inside: also offer "Search inside these". */
export function chipsHtml(r, { inside = true } = {}) {
  if (!r.chips.length) return '';
  let step = 0, out = '';
  for (const c of r.chips) {
    if (c.step !== step) { out += '<span class="ask-in">inside these:</span>'; step = c.step; }
    out += `<button class="chip ask-chip ${c.off ? 'off' : c.soft ? 'soft' : 'on'}" data-chip="${esc(c.key)}" aria-label="${c.off ? 'Put back' : 'Take off'} ${esc(c.label)}">${esc(c.label)}<i>${c.off ? '+' : '&#10005;'}</i></button>`;
  }
  return `<div class="ask-chips" role="group" aria-label="What Photo Hub looked for">${out}${inside && r.list.length > 1 ? `<button class="chip ask-more" data-inside>${icons.search}Search inside these</button>` : ''}</div>`;
}
/** Lines to know about this answer, and "Which one is you?". */
export function notesHtml(r) {
  return r.notes.map((n) => `<p class="note ask-note">${esc(n)}</p>`).join('') + meHtml(r);
}
function meHtml(r) {
  if (!r.askMe) return '';
  return `<div class="ask-me"><b>Which one is you?</b><span>You said "me". Photo Hub remembers your answer on this phone only.</span>
    <div class="ask-chips">${r.askMe.slice(0, 24).map((p) => `<button class="chip" data-me="${esc(p.id)}"><img alt="" data-face="${esc(p.cover || '')}">${esc(p.name)}</button>`).join('') || '<span class="note">Name yourself in People first, then search again.</span>'}</div></div>`;
}
/** Nothing fits: which part had no match, and what taking one part off would give. */
export function noneHtml(r) {
  const n = r.none;
  if (!n) return `${r.notes.length || r.askMe ? notesHtml(r) : ''}<div class="empty"><div class="ico">${icons.search}</div><b>Nothing found</b></div>`;
  const lines = n.lines.map((l) => `<p><b>No match for "${esc(l.label)}".</b> ${esc(l.why)}</p>`).join('');
  return `<div class="empty ask-none"><div class="ico">${icons.search}</div><b>Nothing found</b>
    ${lines || '<p>Each part has photos, but no photo has all of them together.</p>'}
    ${n.swap ? `<button class="pill-btn" data-swap>Show ${esc(n.swap.label.toLowerCase())} instead</button>` : ''}
    ${n.drop.map((d) => `<button class="pill-btn" data-drop="${esc(d.key)}">Without "${esc(d.label)}": ${photos(d.n)}</button>`).join('')}</div>${meHtml(r)}`;
}

/** Takes a chip off or puts it back. A later sentence with every chip off goes away altogether. -> [text, off] */
export function toggle(text, off, key, chips) {
  let o = off.includes(key) ? off.filter((k) => k !== key) : [...off, key];
  const steps = stepsOf(text), step = Number(key.split('~')[0]);
  if (steps.length > 1 && chips.filter((c) => c.step === step).every((c) => o.includes(c.key))) {
    steps.splice(step, 1);
    o = o.filter((k) => Number(k.split('~')[0]) !== step).map((k) => { const i = Number(k.split('~')[0]); return i > step ? `${i - 1}~${k.slice(k.indexOf('~') + 1)}` : k; });
  }
  return [steps.join('\n'), o];
}

/** Puts the faces in "Which one is you?". */
export function paintFaces(el) {
  el.querySelectorAll('img[data-face]').forEach((img) => { if (!img.dataset.face) { img.remove(); return; } faces.faceUrl(img.dataset.face).then((u) => { if (u) img.src = u; else img.remove(); }).catch(() => img.remove()); });
}

/** One listener for everything above. inside() - the Gallery's own way to type the next sentence; without it a small box asks. */
export function listen(el, get, go, inside = null) {
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const { r, text, off } = get(); if (!r) return;
    if (b.dataset.chip) { go(...toggle(text, off, b.dataset.chip, r.chips)); return; }
    if (b.dataset.drop) { go(...toggle(text, off, b.dataset.drop, r.chips)); return; }
    if (b.hasAttribute('data-swap') && r.none && r.none.swap) { go(r.none.swap.text, off.filter((k) => k !== r.none.swap.key)); return; }
    if (b.dataset.me) { setMe(b.dataset.me); go(text, off); return; }
    if (b.hasAttribute('data-inside')) {
      if (inside) { inside(); return; }
      const t = await askText({ title: 'Search inside these', label: `What else should be true for these ${photos(r.list.length)}? Like "2019" or "with Dad".`, ok: 'Search' });
      if (t && t.trim()) go(`${text}\n${t.trim()}`, off);
    }
  });
}
