// people.js - C:\MarvelApps\photohub\www\js\screens\people.js
// PEOPLE (#people) - 12/06, Scott: "Faces on the phone, free", then "SFace + consent". OFF until the person reads the consent screen below and
// taps "Turn on People" (the phone records when, and which consent text - native/faces.js CONSENT_VERSION). Then the phone app finds the
// faces in the photos (mostly while the phone charges) and puts photos of the same person together: a card per person (their face, the name you
// give, how many photos) opening the person's page (#person?id=). "Turn off People" erases every face record and name on the phone.
// Face data never leaves the phone (FacesWorker). Phone app only; the web version says so.
// 0.36.0 ADD A PERSON (Scott 12/24: "Do we have on photo hub people page need to be able to add people"): a button at the top. Type the name,
// then tap their face if the phone found them without a name (they get the name and keep filling by themselves), or "Pick their photos"
// - a person added by hand (lib/own-people.js): no face is read, just the photos you pick; on this phone only, erased with Turn off People.

import { icons } from '../icons.js';
import { esc, askForPhotoAccess, openSheet, askText, el } from '../ui.js';
import { canRead, thumbnailUrl, getItems } from '../native/media-library.js';
import * as own from '../lib/own-people.js';   // 0.36.0 people added by hand
import * as faces from '../native/faces.js';
import * as cloudRead from '../lib/cloud-read.js';
import { formatCount } from '../lib/timeline.js';
import * as special from '../lib/special-days.js';
import { setMe } from '../lib/ask.js';

const LATER = 'photohub.peopleCloudLater';   // "Not now" to reading cloud photos (the consent version it was said to)
const day = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** The consent screen's words (CONSENT_VERSION 2, 0.19.0: also the photos that are only in the person's cloud). Change them = bump faces.CONSENT_VERSION. */
export const CONSENT = {
  title: 'Find the people in your photos?',
  intro: 'Photo Hub can find the faces in your photos and put the photos of each person together, so you can give them a name and find "Mom" or "Jake" in a tap.',
  points: [
    ['Stays on this phone', 'Photo Hub reads the faces on your phone, mostly while it charges. Face records are never uploaded - not to your Photo Hub cloud, not to us, not to anyone - and they are not in your phone\'s backup or copied to a new phone.'],
    ['Which photos', 'The photos on this phone and, when you are signed in to cloud backup, the photos that are only in your own cloud. For those, a small copy comes to your phone, is read there and is not kept.'],
    ['What it keeps', 'For each face: a set of numbers that describes it (a face template), where it is in the photo, a small picture of the face to show on People, and any name you give. Your photos are not changed.'],
    ['How long', 'Until you turn People off - that erases all of it from this phone right away. Removing Photo Hub from the phone erases it too. Signing out of cloud backup erases what was read from your cloud photos.'],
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
  // 0.19.0: agreed to the words from before cloud photos were read - asked again once; until then only this phone's photos are read
  const cr = await cloudRead.status();
  if (!alive) return stop;
  const older = (s.consentVersion || 1) < faces.CONSENT_VERSION && !!cr && !cr.off;
  if (older && params.agree === '1') { consent(s, true); return stop; }
  const saidNo = () => { try { return localStorage.getItem(LATER) === String(faces.CONSENT_VERSION); } catch (e) { return false; } };
  let all = params.all === '1', showHidden = params.hidden === '1';
  body.innerHTML = `${older && !saidNo() ? `<section class="card" id="askCloud"><b>People can read your cloud photos too</b>
      <p class="note">Right now it only looks at the photos on this phone. The words you agreed to have changed, so please read them once.</p>
      <button class="primary-btn" id="readNew">Read and decide</button> <button class="ghost-btn" id="noCloud">Not now</button></section>` : ''}
    <div class="note" id="pline"></div>
    <button class="primary-btn people-add" id="addBtn">${icons.plus}Add a person</button>
    <div class="people-grid" id="pgrid"></div>
    <div class="chips" style="margin-top:14px">
      <button class="chip ${all ? 'on' : ''}" id="allBtn">Also people in 1-2 photos</button>
      <button class="chip ${showHidden ? 'on' : ''}" id="hidBtn">Hidden people</button>
    </div>
    <p class="small-note" style="margin-top:18px">People is on since ${esc(day(s.consentAt || Date.now()))}. Faces are read on this phone, mostly while it charges,
      and never leave it. A photo of someone can land in the wrong group - open the person and tap "Not this person".</p>
    ${older ? '<button class="ghost-btn" id="readNew2" style="margin-top:8px" hidden>Read my cloud photos too</button>' : ''}
    <button class="ghost-btn" id="offBtn" style="margin-top:8px">Turn off People</button>`;
  if (older) {
    const again = body.querySelector('#readNew2');
    again.hidden = !saidNo();
    for (const b of body.querySelectorAll('#readNew, #readNew2')) b.addEventListener('click', () => ctx.go('#people?agree=1'));
    const no = body.querySelector('#noCloud');
    if (no) no.addEventListener('click', () => { try { localStorage.setItem(LATER, String(faces.CONSENT_VERSION)); } catch (e) { /* asked again next time */ } body.querySelector('#askCloud').remove(); again.hidden = false; });
  }
  const line = body.querySelector('#pline'), grid = body.querySelector('#pgrid');
  const covers = new Map();   // 0.36.0 review: a person added by hand's card picture, asked for once (not on every redraw)
  const ownCover = (p) => {
    const k = `${p.id}:${p.photos}`;
    if (!covers.has(k)) covers.set(k, own.cover(p.id, (ids) => getItems(ids).catch(() => [])).then((it) => (it ? thumbnailUrl(it) : '')).catch(() => ''));
    return covers.get(k);
  };
  faces.start();
  let shown = '';
  async function draw() {
    s = await faces.status();
    if (!alive) return;
    if (!s.on) { ctx.rerender(); return; }
    const c = s.cloud ? await cloudRead.status() : null;
    if (!alive) return;
    line.textContent = s.error && !s.read ? 'People could not start on this phone yet - it tries again by itself.'
      : !s.lastRun || (!s.modelOk && !s.read) ? 'Getting ready - the first faces show up here in a few minutes. Keep your phone charging to go faster.'
      : s.total && s.read < s.total ? `Looking... ${formatCount(s.read)} of ${formatCount(s.total)} photos checked - this keeps going while your phone charges.`
      : c && !c.off && c.read < c.total ? `This phone's photos are done. ${formatCount(c.read)} of ${formatCount(c.total)} cloud photos read so far - this goes on while your phone ${cloudRead.whenWords()}.`
      : '';
    const list = (await faces.people({ all }).catch(() => own.list())).filter((p) => (showHidden ? p.hidden : !p.hidden));   // 0.36.0 with the people added by hand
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
    grid.innerHTML = list.map((p) => `<button class="person-card${p.own ? ' own' : ''}" data-person="${esc(p.id)}"><span class="face">${icons.people}</span>
      <b>${p.name ? esc(p.name) : '<i>Add a name</i>'}</b><span>${formatCount(p.photos)} ${p.photos === 1 ? 'photo' : 'photos'}</span></button>`).join('');
    for (const p of list) {
      (p.own ? ownCover(p) : faces.faceUrl(p.cover)).then((url) => {   // added by hand: the last photo added
        const c = grid.querySelector(`[data-person="${p.id}"] .face`);
        if (alive && url && c) c.innerHTML = `<img alt="" src="${esc(url)}">`;
      }).catch(() => {});
    }
  }
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-person]');
    if (b) ctx.go(`#person?id=${encodeURIComponent(b.dataset.person)}`);
  });
  body.querySelector('#addBtn').addEventListener('click', () => addPerson());
  body.querySelector('#allBtn').addEventListener('click', () => ctx.go(`#people?all=${all ? '0' : '1'}&hidden=${showHidden ? '1' : '0'}`));
  body.querySelector('#hidBtn').addEventListener('click', () => ctx.go(`#people?all=${all ? '1' : '0'}&hidden=${showHidden ? '0' : '1'}`));
  body.querySelector('#offBtn').addEventListener('click', () => {
    openSheet({
      icon: 'people', title: 'Turn off People?',
      body: `This erases every face record, face picture and name from this phone right now, and the people you added yourself. Your photos stay just as they are${special.birthdays().length ? ', and so do the birthdays you typed in (on Events)' : ''}. You can turn People on again later - it starts over.`,
      actions: [
        { label: 'Turn off and erase', primary: true, onClick: async () => { clearInterval(timer); body.innerHTML = '<div class="loading">Erasing...</div>'; special.unlink(); setMe(''); await faces.disable().catch(() => null); if (alive) ctx.rerender(); } },
        { label: 'Keep People on' },
      ],
    });
  });
  await draw();
  timer = setInterval(() => { if (document.visibilityState === 'visible') draw(); }, 5000);
  return stop;

  // ---------------------------------------------------------------- 0.36.0 add a person
  async function addPerson() {
    const name = await askText({ title: 'Add a person', label: 'Their name. It shows on People, and the Gallery search finds their photos by it. It stays on this phone.', ok: 'Next', maxLength: 60 });
    if (!name || !alive) return;
    const every = await faces.people({ all: true }).catch(() => own.list());
    if (!alive) return;
    const same = every.find((p) => p.name && p.name.toLowerCase() === name.toLowerCase());
    if (!same) { whoIs(name, every); return; }
    openSheet({
      icon: 'people', title: `${same.name} is already on People`,
      body: 'Open them to see their photos (and add more), or add another person with the same name.',
      actions: [{ label: `Open ${same.name}`, primary: true, onClick: () => ctx.go(`#person?id=${encodeURIComponent(same.id)}`) },
        { label: 'Add another', onClick: () => whoIs(name, every) }, { label: 'Cancel' }],
    });
  }
  /** Is it someone the phone found without a name? Tapping them gives them the name; else their photos are picked by hand. */
  function whoIs(name, every) {
    const found = every.filter((p) => !p.own && !p.name && !p.hidden);
    if (!found.length) { byHand(name); return; }
    const sheet = el(`<div class="sheet-backdrop" role="dialog" aria-modal="true"><div class="sheet"><div class="grab"></div>
      <h2>Is one of these ${esc(name)}?</h2><p>Tap their face if Photo Hub found them already - then new photos of them come by themselves. If not, pick their photos.</p>
      <div class="people-grid small">${found.map((p) => `<button class="person-card" data-person="${esc(p.id)}"><span class="face">${icons.people}</span>
        <b><i>No name</i></b><span>${formatCount(p.photos)} ${p.photos === 1 ? 'photo' : 'photos'}</span></button>`).join('')}</div>
      <div class="actions"><button class="primary-btn" data-hand>Pick their photos</button><button class="ghost-btn" data-no>Cancel</button></div></div></div>`);
    const close = () => sheet.remove();
    sheet.querySelector('[data-no]').addEventListener('click', close);
    sheet.querySelector('[data-hand]').addEventListener('click', () => { close(); byHand(name); });
    sheet.addEventListener('click', async (e) => {
      if (e.target === sheet) { close(); return; }
      const b = e.target.closest('[data-person]');
      if (!b) return;
      close();
      try { await faces.rename(b.dataset.person, name); } catch (err) { openSheet({ icon: 'info', title: 'That did not save', body: 'People could not make that change just now. Please try again in a moment.' }); return; }
      if (alive) ctx.go(`#person?id=${encodeURIComponent(b.dataset.person)}`);
    });
    document.body.appendChild(sheet);
    for (const p of found) faces.faceUrl(p.cover).then((url) => { const c = sheet.querySelector(`[data-person="${p.id}"] .face`); if (url && c) c.innerHTML = `<img alt="" src="${esc(url)}">`; }).catch(() => {});
  }
  function byHand(name) {
    const p = own.add(name);
    if (!p) { openSheet({ icon: 'info', title: 'That did not save', body: 'This phone has no room left for lists. Take some photos out of a big album, then try again.' }); return; }
    if (alive) ctx.go(`#photos?type=all&into=${encodeURIComponent(p.id)}&new=1`);
  }

  // ---------------------------------------------------------------- the consent screen (People is off)
  // (again = People is on, and only the new words are agreed to: nothing is erased, "Not now" leaves it as it is)
  function consent(st, again = false) {
    body.innerHTML = `<div class="consent">
      <div class="consent-ico">${icons.people}</div>
      <h2>${esc(CONSENT.title)}</h2>
      <p>${esc(CONSENT.intro)}</p>
      <ul>${CONSENT.points.map(([h, t]) => `<li><b>${esc(h)}.</b> ${esc(t)}</li>`).join('')}</ul>
      ${again ? '<p><b>New:</b> People can also read the photos that are only in your cloud. Nothing you have now changes.</p>' : ''}
      <button class="primary-btn" id="turnOn">${again ? 'Yes, read my cloud photos too' : 'Turn on People'}</button>
      <button class="ghost-btn" id="notNow">Not now</button>
      <p class="small-note">${esc(again ? CONSENT.agree.replace('"Turn on People"', '"Yes, read my cloud photos too"') : CONSENT.agree)}${!again && st.erasedAt ? ` People was turned off and its face data erased on ${esc(day(st.erasedAt))}.` : ''}</p>
    </div>`;
    body.querySelector('#notNow').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#albums')));
    body.querySelector('#turnOn').addEventListener('click', async (e) => {
      const btn = e.currentTarget;   // (currentTarget is gone once the click is over - after the await)
      btn.disabled = true;
      try { if (again) await faces.agree(); else await faces.enable(); } catch (err) { btn.disabled = false; openSheet({ icon: 'info', title: again ? 'That did not save' : 'People did not turn on', body: String((err && err.message) || err) }); return; }
      if (!alive) return;
      if (again) history.length > 1 ? history.back() : ctx.go('#people'); else ctx.rerender();
    });
  }
}
