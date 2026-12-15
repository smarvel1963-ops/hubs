// lab.js - C:\MarvelApps\photohub\www\js\screens\lab.js
// RESTORE LAB (#lab, 0.29.0, Scott 12/15): the switch, how many at a time, the repaired ones with Before and After, what waits and what could not be repaired.
// "Looks good" saves the repaired one next to the original, "Leave it as it was" saves nothing. The rules and the order of the work: lib/lab.js.

import { icons } from '../icons.js';
import { esc, toast, toastUndo, askForPhotoAccess } from '../ui.js';
import { formatCount, formatBytes } from '../lib/timeline.js';
import { canRead } from '../native/media-library.js';
import * as phone from '../native/lab.js';
import { SIZES, wrong, did, sorry } from '../lib/lab.js';

const SHOW = 12;
const things = (l) => { const v = l.filter((i) => i.video).length, p = l.length - v, w = (n, o) => `${formatCount(n)} ${o}${n === 1 ? '' : 's'}`; return [p ? w(p, 'photo') : '', v ? w(v, 'video') : ''].filter(Boolean).join(' and '); };
const day = (i) => { const t = i.taken || i.modified; return t ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''; };

export async function render(root, params, ctx) {
  root.innerHTML = `<div class="screen labp"><div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>Restore Lab</h1></div><div id="top"></div><div id="ready"></div><div id="rest"></div><div id="foot"></div></div>`;
  const $ = (q) => root.querySelector(q), say = (t) => { $('#top').innerHTML = `<section class="card lab-about"><div class="ico">${icons.wand}</div><b>Repairs damaged photos and broken videos</b><p>${t}</p></section>`; };
  $('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#home')));
  if (!phone.exists()) { say('The Restore Lab is in the Android app. A browser can\'t look through your photos or save a repaired one next to the original.'); return null; }
  if (!(await phone.supported())) { say('The Restore Lab needs Android 10 or newer. This phone has an older one.'); return null; }
  if (!canRead(ctx.access)) {
    say('Photo Hub needs to see your photos to find the damaged ones.');
    $('#top').insertAdjacentHTML('beforeend', '<button class="primary-btn" id="allow">Allow photo access</button>'); $('#allow').addEventListener('click', () => askForPhotoAccess(ctx.access)); return null;
  }
  const lab = phone.lab(), open = new Set(); let alive = true, moreWait = SHOW, moreCant = SHOW;

  function top(v) {
    const pc = (n) => `${Math.min(100, Math.round((100 * n) / Math.max(1, v.total)))}%`, bar = (n) => `<div class="bar"><i style="width:${pc(n)}"></i></div>`;
    const going = v.working ? '<b>Repairing one now...</b>'
      : v.full ? '<b>Your phone is nearly full.</b><span>A repaired photo or video needs room. Free some up on the Cloud page, then come back here.</span>'
        : v.hold ? `<b>${esc(things(v.wait))} more to repair.</b><span>The next ones start when you have looked at these.</span><button class="pill-btn" data-more>Repair more now</button>`
          : v.doing === 'first' ? `<b>Looking through your photos and videos...</b><span>${formatCount(v.seen)} of ${formatCount(v.total)}. It goes on while Photo Hub is open.</span>${bar(v.seen)}`
            : v.doing === 'closer' ? `<b>Looking closer...</b><span>${formatCount(v.deepSeen)} of ${formatCount(v.total)}. This finds damage the quick look can't see. It is slow, and goes on only while this page is open.</span>${bar(v.deepSeen)}`
              : v.doing !== 'done' ? '' : !v.known ? '<b>Looking...</b>' : !v.total ? '<b>There are no photos or videos to look at.</b><span>New ones are looked at by themselves.</span>'
                : `<b>${v.wait.length + v.ready.length + v.cant.length ? 'Photo Hub has looked through everything.' : 'No damaged photos or videos found.'}</b><span>${formatCount(v.total - v.past)} looked at${v.past ? `, ${formatCount(v.past)} could not be looked at (too big for this phone, or they would not open)` : ''}. New ones are looked at by themselves.</span>`;
    const t = $('#top');
    if (!t.firstChild) {
      t.innerHTML = `<label class="row lab-on"><span class="ico">${icons.wand}</span><span class="txt"><b>Repair photos and videos</b><span>Photo Hub looks for damaged ones and repairs a copy. Your originals never change.</span></span><span class="switch"><input type="checkbox" id="on"><i></i></span></label>
        <section class="card lab-set" hidden><b id="szL">How many at a time</b><div class="seg lab-seg" role="group" aria-labelledby="szL">${SIZES.map((n) => `<button data-size="${n}">${n}</button>`).join('')}</div><p class="note">So many are repaired and wait here for you. When you have moved them all out, the next ones follow.</p></section>
        <div id="going" role="status"></div><div id="said"></div>`;
      $('#on').addEventListener('change', (e) => lab.setOn(e.target.checked));
    }
    $('#on').checked = v.on; $('.lab-set').hidden = !v.on;
    for (const b of t.querySelectorAll('[data-size]')) { const on = Number(b.dataset.size) === v.batch; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    const g = $('#going'), h = v.on || v.working || v.full ? `<section class="card lab-going">${going}</section>` : v.stopped ? '<div class="banner">The Restore Lab turned itself off, because Photo Hub closed a few times while it was looking. You can turn it on again.</div>' : '';
    if (g.dataset.h !== h) { g.dataset.h = h; g.innerHTML = h; }
    const s = v.said.slice(-3).map((x) => `<div class="banner lab-said"><span>${icons.check}</span><span style="flex:1">${x.sure ? `<b>${esc(x.name || (x.video ? 'This video' : 'This photo'))}</b> is not damaged.` : `Nothing broken was found in <b>${esc(x.name || (x.video ? 'this video' : 'this photo'))}</b>.`} If you want it to look better, open it and tap Fix.</span></div>`).join('');
    if ($('#said').dataset.h !== s) { $('#said').dataset.h = s; $('#said').innerHTML = s; }
  }

  /** One repaired photo or video. Built once, so a video that plays is not stopped when something else in the Lab changes. */
  function card(i) {
    const n = document.createElement('section'), r = i.r; n.className = 'card lab-card'; n.dataset.key = i.key; n.dataset.t = r.t;
    const pic = (b) => { const p = b ? r.before : r.after; return p ? `<img src="${esc(phone.src(p, r.t))}" alt="${b ? 'Before' : 'After'}">` : `<div class="lab-none">${icons.image}<span>${i.video ? 'It did not play' : 'It could not be shown'}</span></div>`; };
    n.innerHTML = `<div class="lab-pic" data-pic>${pic(false)}<span class="lab-tag" data-tag>After</span></div>
      <div class="seg lab-ba" role="group" aria-label="Compare"><button data-ba="1" aria-pressed="false">Before</button><button data-ba="0" class="on" aria-pressed="true">After</button></div>
      <div class="lab-words"><b>${esc(i.name || (i.video ? 'Video' : 'Photo'))}</b><small>${esc([day(i), formatBytes(i.size)].filter(Boolean).join(' · '))}</small><p><span>${esc(wrong(i))}.</span> ${esc(did(i))}</p></div>
      <div class="lab-btns">${i.video ? `<button class="pill-btn" data-play>${icons.play} Play it</button>` : ''}${r.more ? '<button class="pill-btn" data-other>Looks wrong? Try another way</button>' : ''}</div>
      <div class="lab-btns"><button class="primary-btn" data-ok>Looks good</button><button class="ghost-btn" data-no>Leave it as it was</button></div>`;
    const show = (b) => { n.querySelector('[data-pic]').innerHTML = `${pic(b)}<span class="lab-tag">${b ? 'Before' : 'After'}</span>`; for (const x of n.querySelectorAll('[data-ba]')) { const on = (x.dataset.ba === '1') === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); } };
    n.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-ba]'); if (b) { show(b.dataset.ba === '1'); return; }
      if (e.target.closest('[data-play]')) {
        show(false); const v = document.createElement('video'); v.controls = true; v.playsInline = true; v.src = phone.src(r.file, r.t); if (r.after) v.poster = phone.src(r.after, r.t); n.querySelector('[data-pic]').replaceChildren(v);
        v.addEventListener('error', () => toast('This phone can\'t play it. "Leave it as it was" keeps everything as before.')); v.play().catch(() => {}); return;
      }
      if (e.target.closest('[data-other]')) { lab.otherWay(i.key); return; }
      if (e.target.closest('[data-no]')) { const undo = lab.leave(i.key); toastUndo('Left as it was', () => { undo(); }); return; }
      const ok = e.target.closest('[data-ok]'); if (!ok || ok.disabled) return;
      try { const x = await lab.keep(i.key); if (x) toast(x.sameFolder ? 'Saved next to the original' : `Saved in ${String(x.folder || '').replace(/\/$/, '')}`); }
      catch (err) { toast(err && err.code === 'GONE' ? 'It has to be repaired again. That happens by itself now.' : `Not saved: ${(err && err.message) || err}`); }
    });
    return n;
  }
  /** While it is being saved (also when the page was left and opened again) nothing else can be done with it. */
  function busy(n, on) { if ((n.dataset.busy === '1') === on) return; n.dataset.busy = on ? '1' : ''; for (const x of n.querySelectorAll('button')) x.disabled = on; n.querySelector('[data-ok]').textContent = on ? 'Saving...' : 'Looks good'; }
  function ready(v) {
    const r = $('#ready'); let h = r.querySelector('.section-title');
    if (!v.ready.length) { r.replaceChildren(); return; }
    if (!h) { h = document.createElement('div'); h.className = 'section-title'; r.prepend(h); }
    h.textContent = `Repaired - have a look (${v.ready.length})`;
    const want = new Map(v.ready.map((i) => [i.key, i]));
    for (const n of r.querySelectorAll('.lab-card')) if (!want.has(n.dataset.key) || String(want.get(n.dataset.key).r.t) !== n.dataset.t) n.remove();
    let at = h; for (const i of v.ready) { const n = [...r.querySelectorAll('.lab-card')].find((x) => x.dataset.key === i.key) || card(i); if (at.nextSibling !== n) at.after(n); at = n; busy(n, v.saving.includes(i.key)); }
  }
  function rest(v) {
    const w = v.wait.filter((i) => i.key !== v.working), list = (l, n, f) => l.slice(0, n).map(f).join(''), more = (l, n, k) => (l.length > n ? `<button class="ghost-btn" data-show="${k}">Show more (${formatCount(l.length - n)} left)</button>` : '');
    const line = (i, text, btn) => `<div class="lab-line" data-key="${esc(i.key)}"><span class="ico">${icons[i.video ? 'play' : 'image']}</span><span class="txt"><b>${esc(i.name || (i.video ? 'Video' : 'Photo'))}</b><span>${esc(text)}</span></span>${btn}</div>`;
    const html = (w.length ? `<div class="section-title">Waiting for repair (${formatCount(w.length)}${w.length >= 200 ? '+' : ''})</div><section class="card lab-list">${list(w, moreWait, (i) => line(i, [wrong(i), day(i)].filter(Boolean).join(' · '), `<button class="icon-btn" data-off aria-label="Leave ${esc(i.name)} as it is">${icons.close}</button>`))}${more(w, moreWait, 'w')}<button class="ghost-btn" data-clearw>Clear this list</button></section>` : '')
      + (v.cant.length ? `<div class="section-title">Could not be repaired (${formatCount(v.cant.length)})</div><section class="card lab-list">${list(v.cant, moreCant, (i) => { const s = sorry(i); return line(i, s.text, s.again ? '<button class="pill-btn" data-again>Try again</button>' : ''); })}${more(v.cant, moreCant, 'c')}<button class="ghost-btn" data-clear>Clear this list</button></section>` : '');
    const r = $('#rest'); if (r.dataset.h === html) return; r.dataset.h = html; r.innerHTML = html;
  }
  let due = 0;
  const draw = () => { due = 0; if (!alive) return; const v = lab.view(); top(v); ready(v); rest(v); };
  const soon = () => { if (!due && alive) due = setTimeout(draw, 80); };
  $('#rest').addEventListener('click', (e) => {
    const l = e.target.closest('.lab-line'), m = e.target.closest('[data-show]');
    if (m) { if (m.dataset.show === 'w') moreWait += 50; else moreCant += 50; draw(); return; }
    if (e.target.closest('[data-clear]')) { lab.clearCant(); return; }
    if (e.target.closest('[data-clearw]')) { const undo = lab.clearWait(); toastUndo('Nothing waits any more', () => { undo(); }); return; }
    if (l && e.target.closest('[data-again]')) { lab.tryAgain(l.dataset.key); return; }
    if (l && e.target.closest('[data-off]')) { const undo = lab.leave(l.dataset.key); toastUndo('Left as it is', () => { undo(); }); }
  });
  root.addEventListener('click', (e) => { const z = e.target.closest('[data-size]'); if (z) lab.setBatch(Number(z.dataset.size)); if (e.target.closest('[data-more]')) lab.more(); });
  $('#foot').innerHTML = '<p class="note">What it can do: bring back the part of a photo that is still in the file, close broken spots, and make a cut-off or unfinished video play again. What is not in the file any more can\'t come back, and Photo Hub never makes anything up.</p><p class="note">"Looks good" saves the repaired one as a new photo or video next to the original. Nothing is saved before that. It all happens on your phone, and nothing is sent anywhere.</p>';
  const off = lab.onChange(soon);
  draw(); phone.wake(ctx.access); lab.page(true); phone.prune().catch(() => {});
  return () => { alive = false; off(); lab.page(false); };
}
