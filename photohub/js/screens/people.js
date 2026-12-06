// people.js - C:\MarvelApps\photohub\www\js\screens\people.js
// PEOPLE (#people) - 12/06, Scott: "Faces on the phone, free", then "SFace + consent". OFF until the person reads the consent screen below and
// taps "Turn on People" (the phone records when, and which consent text - native/faces.js CONSENT_VERSION). Then the phone app finds the
// faces in the photos (mostly while the phone charges) and puts photos of the same person together: a card per person (their face, the name you
// give, how many photos) opening the person's page (#person?id=). "Turn off People" erases every face record and name on the phone.
// Face data never leaves the phone (FacesWorker). Phone app only; the web version says so.

import { icons } from '../icons.js';
import { esc, askForPhotoAccess, openSheet } from '../ui.js';
import { canRead } from '../native/media-library.js';
import * as faces from '../native/faces.js';
import { formatCount } from '../lib/timeline.js';

const day = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** The consent screen's words (CONSENT_VERSION 1). Change them = bump faces.CONSENT_VERSION. */
export const CONSENT = {
  title: 'Find the people in your photos?',
  intro: 'Photo Hub can find the faces in your photos and put the photos of each person together, so you can give them a name and find "Mom" or "Jake" in a tap.',
  points: [
    ['Stays on this phone', 'Photo Hub reads the faces on your phone, mostly while it charges. Face records are never uploaded - not to your Photo Hub cloud, not to us, not to anyone - and they are not in your phone\'s backup or copied to a new phone.'],
    ['What it keeps', 'For each face: a set of numbers that describes it (a face template), where it is in the photo, a small picture of the face to show on People, and any name you give. Your photos are not changed.'],
    ['How long', 'Until you turn People off - that erases all of it from this phone right away. Removing Photo Hub from the phone erases it too.'],
    ['Other people', 'Your photos have family and friends in them. Their faces get grouped too, so turn this on only if they would be OK with it.'],
    ['Your choice', 'People stays off unless you turn it on, and everything else in Photo Hub works the same either way.'],
  ],
  agree: 'Tapping "Turn on People" means you agree to this. Photo Hub notes the date and time on this phone.',
};

export async function render(root, params, ctx) {
  let alive = true, timer = null;
  root.innerHTML = `<div class="screen people">
    <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>People</h1><span class="count" id="pcount"></span></div>
    <div id="pbody"></div>
  </div>`;
  root.querySelector('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#albums')));
  const body = root.querySelector('#pbody');
  const stop = () => { alive = false; clearInterval(timer); };

  if (!faces.available()) {
    body.innerHTML = `<div class="empty"><div class="ico">${icons.people}</div><b>People is in the Photo Hub phone app</b>
      On your Android phone, Photo Hub can put the photos of each person together - on the phone, and only if you turn it on.</div>`;
    return stop;
  }
  if (!canRead(ctx.access)) {
    body.innerHTML = `<div class="empty"><div class="ico">${icons.people}</div><b>The people in your photos show up here</b>Allow photo access first.
      ${ctx.access.state === 'unavailable' ? '' : '<button class="primary-btn" id="ask">Allow photo access</button>'}</div>`;
    const ask = root.querySelector('#ask');
    if (ask) ask.addEventListener('click', async () => { const a = await askForPhotoAccess(ctx.access); ctx.setAccess(a); if (canRead(a)) ctx.rerender(); });
    return stop;
  }

  let s = await faces.status();
  if (!alive) return stop;
  if (!s.on) { consent(s); return stop; }

  // ---------------------------------------------------------------- People is on
  let all = params.all === '1', showHidden = params.hidden === '1';
  body.innerHTML = `<div class="note" id="pline"></div>
    <div class="people-grid" id="pgrid"></div>
    <div class="chips" style="margin-top:14px">
      <button class="chip ${all ? 'on' : ''}" id="allBtn">Also people in 1-2 photos</button>
      <button class="chip ${showHidden ? 'on' : ''}" id="hidBtn">Hidden people</button>
    </div>
    <p class="small-note" style="margin-top:18px">People is on since ${esc(day(s.consentAt || Date.now()))}. Faces are read on this phone, mostly while it charges,
      and never leave it. A photo of someone can land in the wrong group - open the person and tap "Not this person".</p>
    <button class="ghost-btn" id="offBtn" style="margin-top:8px">Turn off People</button>`;
  const line = body.querySelector('#pline'), grid = body.querySelector('#pgrid');
  faces.start();
  let shown = '';
  async function draw() {
    s = await faces.status();
    if (!alive) return;
    if (!s.on) { ctx.rerender(); return; }
    line.textContent = s.error && !s.read ? 'People could not start on this phone yet - it tries again by itself.'
      : !s.lastRun || (!s.modelOk && !s.read) ? 'Getting ready - the first faces show up here in a few minutes. Keep your phone charging to go faster.'
      : s.total && s.read < s.total ? `Looking... ${formatCount(s.read)} of ${formatCount(s.total)} photos checked - this keeps going while your phone charges.`
      : '';
    const list = (await faces.people({ all }).catch(() => [])).filter((p) => (showHidden ? p.hidden : !p.hidden));
    if (!alive) return;
    root.querySelector('#pcount').textContent = list.length ? `${formatCount(list.length)} ${list.length === 1 ? 'person' : 'people'}` : '';
    const sig = list.map((p) => `${p.id}:${p.name}:${p.photos}:${p.cover}`).join('|');
    if (sig === shown) return;
    shown = sig;
    if (!list.length) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><div class="ico">${icons.people}</div>
        <b>${showHidden ? 'No hidden people' : s.lastRun && s.read >= s.total ? 'No people found yet' : 'Looking for people...'}</b>
        ${showHidden ? '' : 'A person shows up here once they are in a few of your photos.'}</div>`;
      return;
    }
    grid.innerHTML = list.map((p) => `<button class="person-card" data-person="${esc(p.id)}"><span class="face">${icons.people}</span>
      <b>${p.name ? esc(p.name) : '<i>Add a name</i>'}</b><span>${formatCount(p.photos)} ${p.photos === 1 ? 'photo' : 'photos'}</span></button>`).join('');
    for (const p of list) {
      faces.faceUrl(p.cover).then((url) => {
        const c = grid.querySelector(`[data-person="${p.id}"] .face`);
        if (alive && url && c) c.innerHTML = `<img alt="" src="${esc(url)}">`;
      }).catch(() => {});
    }
  }
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-person]');
    if (b) ctx.go(`#person?id=${encodeURIComponent(b.dataset.person)}`);
  });
  body.querySelector('#allBtn').addEventListener('click', () => ctx.go(`#people?all=${all ? '0' : '1'}&hidden=${showHidden ? '1' : '0'}`));
  body.querySelector('#hidBtn').addEventListener('click', () => ctx.go(`#people?all=${all ? '1' : '0'}&hidden=${showHidden ? '0' : '1'}`));
  body.querySelector('#offBtn').addEventListener('click', () => {
    openSheet({
      icon: 'people', title: 'Turn off People?',
      body: 'This erases every face record, face picture and name from this phone right now. Your photos stay just as they are. You can turn People on again later - it starts over.',
      actions: [
        { label: 'Turn off and erase', primary: true, onClick: async () => { clearInterval(timer); body.innerHTML = '<div class="loading">Erasing...</div>'; await faces.disable().catch(() => null); if (alive) ctx.rerender(); } },
        { label: 'Keep People on' },
      ],
    });
  });
  await draw();
  timer = setInterval(() => { if (document.visibilityState === 'visible') draw(); }, 5000);
  return stop;

  // ---------------------------------------------------------------- the consent screen (People is off)
  function consent(st) {
    body.innerHTML = `<div class="consent">
      <div class="consent-ico">${icons.people}</div>
      <h2>${esc(CONSENT.title)}</h2>
      <p>${esc(CONSENT.intro)}</p>
      <ul>${CONSENT.points.map(([h, t]) => `<li><b>${esc(h)}.</b> ${esc(t)}</li>`).join('')}</ul>
      <button class="primary-btn" id="turnOn">Turn on People</button>
      <button class="ghost-btn" id="notNow">Not now</button>
      <p class="small-note">${esc(CONSENT.agree)}${st.erasedAt ? ` People was turned off and its face data erased on ${esc(day(st.erasedAt))}.` : ''}</p>
    </div>`;
    body.querySelector('#notNow').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#albums')));
    body.querySelector('#turnOn').addEventListener('click', async (e) => {
      const btn = e.currentTarget;   // (currentTarget is gone once the click is over - after the await)
      btn.disabled = true;
      try { await faces.enable(); } catch (err) { btn.disabled = false; openSheet({ icon: 'info', title: 'People did not turn on', body: String((err && err.message) || err) }); return; }
      if (alive) ctx.rerender();
    });
  }
}
