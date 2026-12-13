// rough.js - C:\MarvelApps\photohub\www\js\screens\rough.js
// 0.26.0 the sheet that asks "About when was this?" for one photo or many (lib/rough.js). openRough(items) -> Promise<{ label, undo } | false>.
// quiet = no toast (the page says it itself), undone() = called after a tap on the toast's Undo.

import { esc, el, toast, toastUndo } from '../ui.js';
import * as rough from '../lib/rough.js';
import { formatDayLabel } from '../lib/timeline.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function openRough(items, { start = null, quiet = false, undone = null } = {}) {
  items = (items || []).filter(Boolean);
  if (!items.length) return Promise.resolve(false);
  return new Promise((resolve) => {
    const has = items.filter((x) => rough.roughOf(x)).length, now = start || (items.length === 1 ? rough.roughOf(items[0]) : null), says = rough.fileDate(items[0]);
    const s = el(`<div class="sheet-backdrop" role="dialog" aria-modal="true" aria-label="About when"><div class="sheet"><div class="grab"></div>
      <h2>${items.length === 1 ? 'About when was this?' : `About when were these ${items.length}?`}</h2>
      <p>For old prints you scanned: the file only knows the day of the scan${items.length === 1 && says > 0 ? ` (${esc(formatDayLabel(says))})` : ''}. Photo Hub puts ${items.length === 1 ? 'it' : 'them'} in the year you say. The file stays as it is.</p>
      <div class="bday-row two"><label class="f"><span>Year</span><input class="text-in" data-y inputmode="numeric" maxlength="5" value="${now ? `${now.y}${now.dec ? 's' : ''}` : ''}" placeholder="1985"></label>
      <label class="f"><span>Month, if known</span><select class="text-in" data-m><option value="0">Not sure</option>${MONTHS.map((m, i) => `<option value="${i + 1}" ${now && now.m === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div>
      <p class="small-note">Only know the decade? Type 1980s.</p><p class="warn" data-e hidden></p>
      <div class="actions"><button class="primary-btn" data-ok>Save</button>${has ? `<button class="ghost-btn" data-off>Use the file's own date again</button>` : ''}<button class="ghost-btn" data-no>Cancel</button></div></div></div>`);
    const q = (x) => s.querySelector(x), done = (v) => { s.remove(); resolve(v); };
    const say = (t) => { q('[data-e]').textContent = t; q('[data-e]').hidden = false; };
    const keep = (r, word) => {
      const undo = rough.set(items, r);
      if (!undo) { say(rough.whyNot()); return; }
      done({ label: word, undo });
      if (!quiet) toastUndo(word, () => { undo(); toast('Put back'); if (undone) undone(); });
    };
    q('[data-ok]').addEventListener('click', () => {
      const v = q('[data-y]').value.trim().toLowerCase().replace(/'/g, ''), m = Number(q('[data-m]').value);
      const r = rough.parse(/s$/.test(v) ? v : m ? `${v}-${String(m).padStart(2, '0')}` : v);
      if (!r) { say(/s$/.test(v) ? 'Type a decade like 1980s.' : 'Type a year like 1985, or a decade like 1980s.'); return; }
      if (rough.spanOf(r)[0] > Date.now()) { say('That month has not come yet.'); return; }
      keep(r, rough.labelOf(r));
    });
    if (has) q('[data-off]').addEventListener('click', () => keep(null, 'Back to the date in the file'));
    q('[data-no]').addEventListener('click', () => done(false));
    s.addEventListener('click', (e) => { if (e.target === s) done(false); });
    document.body.appendChild(s);
    q('[data-y]').focus();
  });
}
