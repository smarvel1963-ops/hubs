// birthday.js - C:\MarvelApps\photohub\www\js\screens\birthday.js
// 0.23.0 the little sheet that asks for a birthday: the name, the month and day, and the year if you know it. From Events, from a person's page
// and from a birthday's own photos. Kept on this phone only (lib/special-days.js).   openBirthday({ b, person, name }) -> Promise<id | 'gone' | ''>

import { esc, el } from '../ui.js';
import * as special from '../lib/special-days.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1)).join('');

export function openBirthday({ b = null, person = '', name = '' } = {}) {
  return new Promise((resolve) => {
    const now = b || { name, m: 0, d: 0, y: 0 };
    const sheet = el(`<div class="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Birthday"><div class="sheet bday"><div class="grab"></div>
      <h2>${b ? 'Change this birthday' : 'Add a birthday'}</h2><p>Photo Hub then finds the photos taken on that day, every year. It stays on this phone.</p>
      <label class="f"><span>Whose birthday</span><input class="text-in" data-n maxlength="60" value="${esc(now.name || '')}" placeholder="Mom"></label>
      <div class="bday-row"><label class="f"><span>Month</span><select class="text-in" data-m><option value="">Pick</option>${range(12, (i) => `<option value="${i}" ${i === now.m ? 'selected' : ''}>${MONTHS[i - 1]}</option>`)}</select></label>
      <label class="f"><span>Day</span><select class="text-in" data-d><option value="">Pick</option>${range(31, (i) => `<option value="${i}" ${i === now.d ? 'selected' : ''}>${i}</option>`)}</select></label>
      <label class="f"><span>Year, if you know it</span><input class="text-in" data-y inputmode="numeric" maxlength="4" value="${now.y || ''}" placeholder="1958"></label></div>
      <p class="warn" data-e hidden></p>
      <div class="actions"><button class="primary-btn" data-ok>Save</button>${b ? '<button class="ghost-btn" data-del>Take this birthday off</button>' : ''}<button class="ghost-btn" data-no>Cancel</button></div></div></div>`);
    const q = (s) => sheet.querySelector(s), done = (v) => { sheet.remove(); resolve(v); };
    const say = (t) => { q('[data-e]').textContent = t; q('[data-e]').hidden = false; };
    q('[data-ok]').addEventListener('click', () => {
      const n = q('[data-n]').value.trim(), m = Number(q('[data-m]').value), d = Number(q('[data-d]').value), ys = q('[data-y]').value.trim(), y = Number(ys) || 0;
      if (!n) { say('Type whose birthday it is.'); return; }
      if (!m || !d) { say('Pick the month and the day.'); return; }
      if (ys && !(y >= 1850 && y <= new Date().getFullYear())) { say('That year does not look right. You can leave it empty.'); return; }
      const id = special.save({ id: b ? b.id : '', person: b ? b.person : person, name: n, m, d, y });
      if (!id) { say(new Date(2024, m - 1, d).getMonth() !== m - 1 ? `${MONTHS[m - 1]} has no day ${d}.` : 'Your phone could not keep it - is its storage full?'); return; }
      done(id);
    });
    if (b) q('[data-del]').addEventListener('click', () => { special.remove(b.id); done('gone'); });
    q('[data-no]').addEventListener('click', () => done(''));
    sheet.addEventListener('click', (e) => { if (e.target === sheet) done(''); });
    document.body.appendChild(sheet);
    if (!now.name) q('[data-n]').focus();
  });
}
