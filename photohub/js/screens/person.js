// person.js - C:\MarvelApps\photohub\www\js\screens\person.js
// ONE PERSON (#person?id=) in People - 12/06 (Scott: "SFace + consent"). Their faces, newest photo first (tap one to open the photo), and:
//   Name        - give or change the name (then the Gallery search finds them by it)
//   All photos  - the timeline of their photos (#photos?person=) - select many, swipe, send work there
//   Same person - put two groups of the same person together (the phone found them as two)
//   Not them    - pick faces that are someone else: they leave this person for good and go to whoever they look like, or on their own
//   Together    - 0.23.0 the photos with this person AND someone else (who is picked from the people they are in photos with)
//   Birthday    - 0.23.0 typed in here, kept on the phone; then their birthdays are on Events (lib/special-days.js)
//   Hide        - off the People page (Hidden people shows them again)
// Phone app, People on (screens/people.js has the consent screen).
// 0.36.0 a person ADDED BY HAND on People (id own-..., lib/own-people.js; Scott 12/24: "...need to be able to add people") gets its own page:
// their photos (not faces), Add photos, Take out, Change name, Birthday, All photos, Remove from People.

import { icons } from '../icons.js';
import { esc, askText, openSheet, el } from '../ui.js';
import * as faces from '../native/faces.js';
import { formatCount } from '../lib/timeline.js';
import { openViewer } from './photos.js';
import * as special from '../lib/special-days.js';
import { meId, setMe } from '../lib/ask.js';
import { openBirthday } from './birthday.js';
import * as own from '../lib/own-people.js';   // 0.36.0
import { thumbnailUrl } from '../native/media-library.js';

export async function render(root, params, ctx) {
  if (own.isOwn(params.id)) return ownPage(root, String(params.id), ctx);
  let alive = true;
  const id = String(params.id || '');
  const back = () => (history.length > 1 ? history.back() : ctx.go('#people'));
  root.innerHTML = `<div class="screen person"><div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button>
    <h1 id="pname">People</h1><span class="count" id="pcount"></span></div><div id="pbody"><div class="loading">Loading...</div></div></div>`;
  root.querySelector('#back').addEventListener('click', back);
  const body = root.querySelector('#pbody');
  const stop = () => { alive = false; };
  /** A change the phone could not save says so (12/06 review: it used to vanish without a word). true = saved. */
  const tryEdit = async (job) => {
    try { await job; return true; }
    catch (e) { openSheet({ icon: 'info', title: 'That did not save', body: 'People could not make that change just now. Please try again in a moment.' }); return false; }
  };

  const s = await faces.status();
  if (!alive) return stop;
  if (!faces.available() || !s.on) { ctx.go('#people'); return stop; }
  const everyone = await faces.people({ all: true }).catch(() => []);
  const me = everyone.find((p) => p.id === id);
  if (!alive) return stop;
  if (!me) { body.innerHTML = `<div class="empty"><div class="ico">${icons.people}</div><b>This person is not here any more</b>They may have been put together with someone else.</div>`; return stop; }
  const name = me.name || '';
  const label = name || 'This person';
  const bday = special.forPerson(id, name);
  root.querySelector('#pname').textContent = name || 'Add a name';
  root.querySelector('#pcount').textContent = `${formatCount(me.photos)} ${me.photos === 1 ? 'photo' : 'photos'}`;

  body.innerHTML = `<div class="chips person-acts">
      <button class="chip" id="nameBtn">${icons.tag}${name ? 'Change name' : 'Add a name'}</button>
      <button class="chip" id="allBtn">${icons.image}All photos</button>
      <button class="chip" id="twoBtn">${icons.people}Together with...</button>
      ${name ? `<button class="chip" id="bdayBtn">${icons.cake}${bday ? `Birthday: ${esc(special.dayLabel(bday))}` : 'Add a birthday'}</button>${bday ? '<button class="chip" id="bdaySee">Birthday photos</button>' : ''}` : ''}
      <button class="chip" id="sameBtn">${icons.people}Same person as...</button>
      <button class="chip" id="notBtn">${icons.close}Not ${esc(label)}...</button>
      <button class="chip" id="hideBtn">${me.hidden ? 'Show on People' : 'Hide'}</button>
    </div>
    <div class="note" id="selNote" hidden>Tap the faces that are NOT ${esc(label)}, then tap the button below.</div>
    <div class="face-grid" id="fgrid"></div>
    <div class="selbar" id="selbar" hidden><button class="icon-btn" id="selX" aria-label="Stop picking">${icons.close}</button>
      <b id="selN">Tap faces to pick them</b><span style="flex:1"></span><button class="primary-btn" id="selGo" disabled>Not ${esc(label)}</button></div>`;
  const grid = body.querySelector('#fgrid');

  const list = await faces.faces(id).catch(() => []);
  const items = await faces.items(id).catch(() => []);
  if (!alive) return stop;
  const byId = new Map(items.map((it) => [String(it.id), it]));
  const shownFaces = list.filter((f) => byId.has(f.photo));   // a photo deleted since it was read is left out
  grid.innerHTML = shownFaces.map((f) => `<button class="face-cell" data-fid="${esc(f.fid)}" data-photo="${esc(f.photo)}"><span class="face">${icons.people}</span><span class="tick">${icons.check}</span></button>`).join('')
    || `<div class="empty" style="grid-column:1/-1"><b>No photos of ${esc(label)} on this phone right now</b></div>`;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((ents) => {
    for (const e of ents) if (e.isIntersecting) { io.unobserve(e.target); paint(e.target); }
  }, { rootMargin: '300px' }) : null;
  const paint = (cell) => faces.faceUrl(cell.dataset.fid).then((url) => { if (alive && url) cell.querySelector('.face').innerHTML = `<img alt="" src="${esc(url)}">`; }).catch(() => {});
  grid.querySelectorAll('.face-cell').forEach((c) => (io ? io.observe(c) : paint(c)));

  // picking faces for "Not this person"
  let picking = false;
  const picked = new Set();
  const selbar = body.querySelector('#selbar'), selN = body.querySelector('#selN'), selGo = body.querySelector('#selGo');
  const setPicking = (on) => {
    picking = on; picked.clear();
    grid.classList.toggle('picking', on);
    grid.querySelectorAll('.face-cell.on').forEach((c) => c.classList.remove('on'));
    selbar.hidden = !on; body.querySelector('#selNote').hidden = !on;
    selN.textContent = 'Tap faces to pick them'; selGo.disabled = true;
  };
  grid.addEventListener('click', (e) => {
    const c = e.target.closest('.face-cell');
    if (!c) return;
    if (picking) {
      const f = c.dataset.fid;
      if (picked.has(f)) picked.delete(f); else picked.add(f);
      c.classList.toggle('on', picked.has(f));
      selN.textContent = picked.size ? `${picked.size} picked` : 'Tap faces to pick them';
      selGo.disabled = !picked.size;
      return;
    }
    const it = byId.get(c.dataset.photo);
    if (it) openViewer(it, { items: () => shownFaces.map((f) => byId.get(f.photo)).filter((x, i, a) => x && a.indexOf(x) === i), hasMore: () => false, more: async () => {} });
  });
  body.querySelector('#selX').addEventListener('click', () => setPicking(false));
  selGo.addEventListener('click', async () => {
    if (!picked.size) return;
    selGo.disabled = true;
    const ok = await tryEdit(faces.notThem(id, [...picked]));
    if (!alive) return;
    if (ok) ctx.rerender(); else selGo.disabled = false;
  });
  body.querySelector('#notBtn').addEventListener('click', () => setPicking(!picking));

  body.querySelector('#nameBtn').addEventListener('click', async () => {
    const n = await askText({
      title: name ? 'Change name' : 'Add a name',
      label: `The name shows on People and the Gallery search finds their photos by it. It stays on this phone.${name ? ' Leave it empty to remove the name.' : ''}`,
      value: name, ok: 'Save', allowEmpty: !!name, maxLength: 60,
    });
    if (n === null || n === name) return;
    if (!(await tryEdit(faces.rename(id, n)))) return;
    if (n && bday) special.save({ ...bday, person: id, name: n });
    if (alive) ctx.rerender();
  });
  body.querySelector('#allBtn').addEventListener('click', () => ctx.go(`#photos?type=all&person=${encodeURIComponent(id)}&title=${encodeURIComponent(name || 'Photos of this person')}`));
  body.querySelector('#hideBtn').addEventListener('click', async () => {
    if (await tryEdit(faces.hide(id, !me.hidden)) && alive) ctx.go('#people');
  });
  body.querySelector('#sameBtn').addEventListener('click', () => pickSame());
  body.querySelector('#twoBtn').addEventListener('click', () => pickTwo());
  if (name) body.querySelector('#bdayBtn').addEventListener('click', async () => { if (await openBirthday({ b: bday ? { ...bday, person: id } : null, person: id, name }) && alive) ctx.rerender(); });
  if (name && bday) body.querySelector('#bdaySee').addEventListener('click', () => ctx.go(`#photos?type=all&day=${encodeURIComponent(`b:${bday.id}`)}`));

  /** "Together with...": the people who are in photos with this person, the most photos first. */
  async function pickTwo() {
    const sheet = el(`<div class="sheet-backdrop" role="dialog" aria-modal="true"><div class="sheet"><div class="grab"></div>
      <h2>${esc(label)} together with...</h2><p data-p>Looking...</p><div class="people-grid small" data-g></div>
      <div class="actions"><button class="ghost-btn" data-no>Cancel</button></div></div></div>`);
    const close = () => sheet.remove();
    sheet.querySelector('[data-no]').addEventListener('click', close);
    let l = [];
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) { close(); return; }
      const b = e.target.closest('[data-person]'), o = b && l.find((p) => p.id === b.dataset.person);
      if (!o) return;
      close(); ctx.go(`#photos?type=all&person=${encodeURIComponent(`${id},${o.id}`)}&title=${encodeURIComponent(`${name || 'This person'} and ${o.name || 'someone'}`)}`);
    });
    document.body.appendChild(sheet);
    let failed = false;
    l = await faces.together(id).catch(() => { failed = true; return []; });
    if (!sheet.isConnected) return;
    if (failed) { sheet.querySelector('[data-p]').textContent = 'Photo Hub could not look just now. Close this and try again.'; return; }
    sheet.querySelector('[data-p]').textContent = l.length ? 'Tap a person to see the photos with both of them.' : `No photos with ${label === 'This person' ? 'this person' : label} and someone else yet.`;
    sheet.querySelector('[data-g]').innerHTML = l.map((p) => `<button class="person-card" data-person="${esc(p.id)}"><span class="face">${icons.people}</span><b>${p.name ? esc(p.name) : '<i>No name</i>'}</b><span>${formatCount(p.together)} together</span></button>`).join('');
    for (const p of l) faces.faceUrl(p.cover).then((url) => { const c = sheet.querySelector(`[data-person="${p.id}"] .face`); if (url && c) c.innerHTML = `<img alt="" src="${esc(url)}">`; }).catch(() => {});
  }

  /** "Same person as...": pick the other group of this person; it is put together with this one. */
  function pickSame() {
    const others = everyone.filter((p) => p.id !== id && !p.hidden && !p.own);   // 0.36.0 not someone added by hand: only faces can be put together
    const sheet = el(`<div class="sheet-backdrop" role="dialog" aria-modal="true"><div class="sheet"><div class="grab"></div>
      <h2>Same person as ${esc(label)}?</h2><p>Tap the group that is the same person. Its photos join ${esc(label)}.</p>
      <div class="people-grid small">${others.map((p) => `<button class="person-card" data-person="${esc(p.id)}"><span class="face">${icons.people}</span>
        <b>${p.name ? esc(p.name) : '<i>No name</i>'}</b><span>${formatCount(p.photos)} ${p.photos === 1 ? 'photo' : 'photos'}</span></button>`).join('') || '<p>Nobody else yet.</p>'}</div>
      <div class="actions"><button class="ghost-btn" data-no>Cancel</button></div></div></div>`);
    const close = () => sheet.remove();
    sheet.querySelector('[data-no]').addEventListener('click', close);
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) { close(); return; }
      const b = e.target.closest('[data-person]');
      if (!b) return;
      const other = others.find((p) => p.id === b.dataset.person);
      close();
      if (!other) return;
      openSheet({
        icon: 'people', title: 'Put them together?',
        body: `${other.name || 'That group'} (${formatCount(other.photos)} photos) joins ${label}.${name && other.name && other.name !== name ? ` The name stays "${name}".` : ''}`,
        actions: [{ label: 'Put together', primary: true, onClick: async () => { if (await tryEdit(faces.merge(id, [other.id]))) { special.join(other.id, id, name || other.name || ''); if (meId() === String(other.id)) setMe(id); if (alive) ctx.rerender(); } } }, { label: 'Cancel' }],
      });
    });
    document.body.appendChild(sheet);
    for (const p of others) faces.faceUrl(p.cover).then((url) => { const c = sheet.querySelector(`[data-person="${p.id}"] .face`); if (url && c) c.innerHTML = `<img alt="" src="${esc(url)}">`; }).catch(() => {});
  }

  return () => { alive = false; if (io) io.disconnect(); };
}

// ---------------------------------------------------------------- 0.36.0 a person added by hand
async function ownPage(root, id, ctx) {
  let alive = true;
  const back = () => (history.length > 1 ? history.back() : ctx.go('#people'));
  root.innerHTML = `<div class="screen person"><div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button>
    <h1 id="pname">People</h1><span class="count" id="pcount"></span></div><div id="pbody"><div class="loading">Loading...</div></div></div>`;
  root.querySelector('#back').addEventListener('click', back);
  const body = root.querySelector('#pbody');
  const s = await faces.status();
  if (!alive) return () => {};
  if (!faces.available() || !s.on) { ctx.go('#people'); return () => {}; }
  const me = own.get(id);
  if (!me) { body.innerHTML = `<div class="empty"><div class="ico">${icons.people}</div><b>This person is not here any more</b>They may have been taken off People.</div>`; return () => {}; }
  const name = me.name, bday = special.forPerson(id, name);
  const items = await faces.items(id).catch(() => []);
  if (!alive) return () => {};
  const keep = (text) => openSheet({ icon: 'info', title: 'That did not save', body: text || 'This phone has no room left for lists. Take some photos out of a big album, then try again.' });
  root.querySelector('#pname').textContent = name;
  root.querySelector('#pcount').textContent = `${formatCount(items.length)} ${items.length === 1 ? 'photo' : 'photos'}`;
  body.innerHTML = `<div class="chips person-acts">
      <button class="chip" id="addPh">${icons.plus}Add photos</button>
      ${items.length ? `<button class="chip" id="allBtn">${icons.image}All photos</button>` : ''}
      <button class="chip" id="nameBtn">${icons.tag}Change name</button>
      <button class="chip" id="bdayBtn">${icons.cake}${bday ? `Birthday: ${esc(special.dayLabel(bday))}` : 'Add a birthday'}</button>${bday ? '<button class="chip" id="bdaySee">Birthday photos</button>' : ''}
      ${items.length ? '<button class="chip" id="outBtn">' + icons.close + 'Take out...</button>' : ''}
      <button class="chip" id="offPeople">Remove from People</button>
    </div>
    <p class="small-note">You added ${esc(name)} yourself, so Photo Hub does not look for their face - the photos here are the ones you picked. Kept on this phone only.</p>
    <div class="note" id="selNote" hidden>Tap the photos to take away from ${esc(name)}, then tap the button below. The photos stay on your phone.</div>
    <div class="face-grid" id="fgrid">${items.map((it) => `<button class="face-cell" data-photo="${esc(String(it.id))}"><span class="face">${icons.image}</span><span class="tick">${icons.check}</span></button>`).join('')
      || `<div class="empty" style="grid-column:1/-1"><b>No photos of ${esc(name)} yet</b>Tap "Add photos" and pick them.</div>`}</div>
    <div class="selbar" id="selbar" hidden><button class="icon-btn" id="selX" aria-label="Stop picking">${icons.close}</button>
      <b id="selN">Tap photos to pick them</b><span style="flex:1"></span><button class="primary-btn" id="selGo" disabled>Take out</button></div>`;
  const grid = body.querySelector('#fgrid'), byId = new Map(items.map((it) => [String(it.id), it]));
  const paint = (cell) => { const it = byId.get(cell.dataset.photo); if (it) Promise.resolve(thumbnailUrl(it)).then((url) => { if (alive && url) cell.querySelector('.face').innerHTML = `<img alt="" src="${esc(url)}">`; }).catch(() => {}); };
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((ents) => {
    for (const e of ents) if (e.isIntersecting) { io.unobserve(e.target); paint(e.target); }
  }, { rootMargin: '300px' }) : null;
  grid.querySelectorAll('.face-cell').forEach((c) => (io ? io.observe(c) : paint(c)));

  let picking = false;
  const picked = new Set();
  const selbar = body.querySelector('#selbar'), selN = body.querySelector('#selN'), selGo = body.querySelector('#selGo');
  const setPicking = (on) => {
    picking = on; picked.clear();
    grid.classList.toggle('picking', on);
    grid.querySelectorAll('.face-cell.on').forEach((c) => c.classList.remove('on'));
    selbar.hidden = !on; body.querySelector('#selNote').hidden = !on;
    selN.textContent = 'Tap photos to pick them'; selGo.disabled = true;
  };
  grid.addEventListener('click', (e) => {
    const c = e.target.closest('.face-cell');
    if (!c) return;
    if (picking) {
      const f = c.dataset.photo;
      if (picked.has(f)) picked.delete(f); else picked.add(f);
      c.classList.toggle('on', picked.has(f));
      selN.textContent = picked.size ? `${picked.size} picked` : 'Tap photos to pick them';
      selGo.disabled = !picked.size;
      return;
    }
    const it = byId.get(c.dataset.photo);
    if (it) openViewer(it, { items: () => items, hasMore: () => false, more: async () => {} });
  });
  body.querySelector('#selX').addEventListener('click', () => setPicking(false));
  selGo.addEventListener('click', () => {
    if (!picked.size) return;
    if (!own.takeOut(id, [...picked])) { keep('That did not save. Please try again in a moment.'); return; }
    ctx.rerender();
  });
  const out = body.querySelector('#outBtn');
  if (out) out.addEventListener('click', () => setPicking(!picking));
  body.querySelector('#addPh').addEventListener('click', () => ctx.go(`#photos?type=all&into=${encodeURIComponent(id)}`));
  const all = body.querySelector('#allBtn');
  if (all) all.addEventListener('click', () => ctx.go(`#photos?type=all&person=${encodeURIComponent(id)}&title=${encodeURIComponent(name)}`));
  body.querySelector('#nameBtn').addEventListener('click', async () => {
    const n = await askText({ title: 'Change name', label: 'The name shows on People and the Gallery search finds their photos by it. It stays on this phone.', value: name, ok: 'Save', maxLength: 60 });
    if (!n || n === name) return;
    if (!own.rename(id, n)) { keep(); return; }
    if (bday) special.save({ ...bday, person: id, name: n });
    if (alive) ctx.rerender();
  });
  body.querySelector('#bdayBtn').addEventListener('click', async () => { if (await openBirthday({ b: bday ? { ...bday, person: id } : null, person: id, name }) && alive) ctx.rerender(); });
  if (bday) body.querySelector('#bdaySee').addEventListener('click', () => ctx.go(`#photos?type=all&day=${encodeURIComponent(`b:${bday.id}`)}`));
  body.querySelector('#offPeople').addEventListener('click', () => {
    openSheet({
      icon: 'people', title: `Remove ${name} from People?`,
      body: `${name} is no longer on People and the search no longer finds them by name. Their photos stay just as they are${bday ? ', and so does the birthday (on Events)' : ''}.`,
      actions: [{ label: 'Remove', primary: true, onClick: () => {
        if (!own.remove(id)) { keep('That did not save. Please try again in a moment.'); return; }
        if (bday && bday.person === id) special.save({ ...bday, person: '' });
        if (meId() === id) setMe('');
        back();   // to People (a step back, so Back from there does not land on this page again)
      } }, { label: 'Cancel' }],
    });
  });
  return () => { alive = false; if (io) io.disconnect(); };
}
