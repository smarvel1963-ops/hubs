// vault.js - C:\MarvelApps\photohub\www\js\screens\vault.js
// PRIVATE VAULT screen (Scott 11/22: "we also need private session that needs code to view for photo hub").
// First visit: set a 4-8 number code (typed twice). After that the vault opens only with the code. Inside: add photos / videos (they
// are scrambled with the code), tap one to see it, remove it, or save a copy back to the phone.
// 12/05 CLOUD COPY (Scott: "Yes, build them" -> "Same code"): signed in, the scrambled items are kept in the cloud too (lib/vault-cloud.js)
// and a new phone shows "Your vault is in your cloud" - the same code brings them down. A line in the open vault says where it is kept.
// "Forgot your code" erases the cloud copy too. A vault made apart with a different code can be moved into the cloud's one ("Move these
// into it", then that vault's code).
// 11/26 ONCE A SESSION (Scott: "You shouldn't have to enter the vault password over and over during the same session"): once the code is
// typed it stays open for this run of Photo Hub - leave the vault, come back, no code. 12/06 (Scott: "AND STAYS OPEN TILL APP CLOSES THEN
// RELOCKS"): it locks only when you tap Lock or when Photo Hub is closed - the 15-minute lock is gone (lib/vault-store.js).
// 12/06 FINGERPRINT (Scott: "Vault fingerprint first"; phone app, lib/vault-bio.js): after the code is typed it asks once "Open with your
// fingerprint?"; from then on the locked vault asks for the fingerprint by itself (Use code = the keypad), and the open vault has Turn on /
// Turn off. While this screen shows, the recent-apps picture is blank and screenshots are refused (Android FLAG_SECURE).
// Photos can be put in the vault from Photos ("Put in Vault" on one, or Select -> Send to -> Private Vault on many, 11/26 Scott: "doesn't
// give you drop downs to send them all to a particular place like the vault"): pending.items holds them until the vault is open.

import { icons } from '../icons.js';
import { esc, openSheet } from '../ui.js';
import * as vs from '../lib/vault-store.js';
import * as vc from '../lib/vault-cloud.js';
import * as bio from '../lib/vault-bio.js';
import * as account from '../lib/account.js';
import { isWebVersion, fileForVault } from '../native/media-library.js';
import * as web from '../native/web-library.js';
import { formatBytes, formatDayLabel, formatDuration } from '../lib/timeline.js';
import { attachSwipe } from '../lib/swipe.js';
import { videoHtml } from '../lib/player.js';   // 0.30.0 one player for every video
import { fileDate } from '../lib/rough.js';   // 0.26.0 the vault keeps the file's own date, never a rough one
import * as going from '../lib/going.js';

// photos waiting to go in (from the Photos viewer, the select bar's Send to, Send all) + how many of the picked ones could not go
export const pending = { items: [], skipped: 0 };

// 12/06 review: the recent-apps blanking belongs to the NEWEST vault screen - a slow one left behind (Back, then straight in again) must
// not switch it off under the new one when it finishes (the router runs a stale screen's cleanup late)
let secureOwner = 0;

function toast(text) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

export async function render(root, params, ctx) {
  let alive = true, urls = [];
  // 12/06 fingerprint: the locked vault asks by itself once per visit - not right after Lock was tapped here
  let skipAuto = false, autoDone = false;
  const me = ++secureOwner;
  bio.secure(true);   // 12/06 the recent-apps picture of this screen stays blank
  const forget = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };
  const lockNow = () => { skipAuto = true; vs.lock(); };   // the store tells every open screen (onLock below)
  const stopLock = vs.onLock(() => { forget(); document.querySelectorAll('.viewer').forEach((n) => n.remove()); if (alive) draw(); });
  // 12/05 the cloud copy's line in the open vault; items that came from / left on another phone redraw the grid
  const stopCloud = vc.onStatus((s) => {
    if (!alive) return;
    if (s.state === 'erased_elsewhere') { forget(); document.querySelectorAll('.viewer').forEach((n) => n.remove()); draw(); return; }
    const line = root.querySelector('#vcloud');
    if (line) line.innerHTML = cloudLine(s);
    if (s.state === 'ok' && (s.down || s.removed) && line && vs.isOpen() && !document.querySelector('.viewer')) draw();
  });
  const onRootClick = (e) => { if (e.target.closest('#vjoin') && vs.isOpen()) keypad('join'); };
  root.addEventListener('click', onRootClick);

  async function draw() {
    if (!alive) return;
    if (!(await vs.hasCode())) {
      await account.init().catch(() => null);   // the sign-in may still be loading
      if (!alive) return;
      if (account.current()) {   // a new phone: is the vault kept in the cloud?
        root.innerHTML = `<div class="screen vault"><div class="subbar"><button class="icon-btn" data-go="#home" aria-label="Back">${icons.back}</button><h1>Private Vault</h1></div>
          <p class="vault-note" id="vlook">Looking for your vault in your cloud...</p></div>`;
        root.querySelector('[data-go]').addEventListener('click', () => ctx.go('#home'));
        const cv = await vc.cloudVault();
        if (!alive) return;
        if (cv && !(await vs.hasCode())) return keypad('cloud', '', cv);
        if (await vs.hasCode()) return draw();
      }
      return keypad('set');
    }
    if (!vs.isOpen()) { keypad('open'); vc.sync(); return; }   // (a vault erased on another phone is erased here too - the screen redraws)
    return inside();
  }

  function cloudLine(s) {
    if (!account.current()) return 'Kept only on this phone. Sign in on the Cloud page to keep a scrambled copy in your cloud too.';
    switch (s.state) {
      case 'signed_out': return 'Kept only on this phone. Sign in on the Cloud page to keep a scrambled copy in your cloud too.';
      case 'other_account': return 'Kept on this phone. Its cloud copy is in another account - sign in with that one to keep it up to date.';
      case 'working':
        if (s.what === 'erase') return 'Erasing the old vault in your cloud...';
        if (s.what === 'join') return `Moving ${s.n} into the vault in your cloud...`;
        if (s.up && s.down) return `Saving ${s.up} to your cloud and bringing ${s.down} from it...`;
        if (s.up) return `Saving ${s.up} to your cloud...`;
        if (s.down) return `Bringing ${s.down} from your cloud...`;
        return 'Checking your cloud...';
      case 'ok': {
        const x = ['Also kept in your cloud, scrambled - only your code opens it.'];
        if (s.tooBig) x.push(`${s.tooBig} over 64 MB ${s.tooBig === 1 ? 'stays' : 'stay'} only on this phone.`);
        if (s.failed) x.push(`${s.failed} will be tried again.`);
        return x.join(' ');
      }
      case 'needs_code': return 'Your cloud holds another vault. Lock this one and open it again with your code to put the two together.';
      case 'different_code': return 'Your cloud already holds a vault with a different code, so this one stays only on this phone. <button class="link-btn" id="vjoin">Move these into it</button>';
      case 'join_too_big': return `${s.tooBig} ${s.tooBig === 1 ? 'video is' : 'videos are'} over 64 MB - too big for the cloud - so this vault stays only on this phone.`;
      case 'error': return 'Could not reach your cloud just now - it will try again.';
      default: return 'Checking your cloud...';
    }
  }

  // ---------- 12/06 fingerprint ----------
  // after a code was typed and checked: "Open with your fingerprint?" once (waits for any other note on the screen to close first)
  function offer(code) {
    const later = (n = 0) => setTimeout(async () => {
      if (!alive || !vs.isOpen()) return;
      if (document.querySelector('.sheet-backdrop')) return n < 240 ? later(n + 1) : undefined;   // never on top of another note
      let s = null;
      try { if (!(await bio.shouldOffer())) return; s = await bio.state(); } catch (e) { return; }
      if (!alive || !vs.isOpen()) return;
      openSheet({
        icon: 'fingerprint', title: s.was ? 'Turn your fingerprint on again?' : 'Open with your fingerprint?',
        body: s.was ? 'Your vault code or this phone\'s fingerprints changed, so the fingerprint was turned off. Turn it on again and your fingerprint opens the vault - your code still works too.'
          : 'Next time, your fingerprint opens the vault - no code to type. Your code still works too.',
        actions: [{ label: 'Turn on', primary: true, onClick: async () => turnedOn(await bio.turnOn(code)) },
          { label: 'Not now', onClick: () => bio.notNow() }],
      });
    }, 400);
    later();
  }
  function turnedOn(r) {
    if (r === 'ok') toast('Fingerprint is on - it opens your vault from now on.');
    else if (r === 'none') toast('Set up a fingerprint in your phone\'s Settings first.');
    else if (r === 'error') toast('Fingerprint could not be turned on on this phone.');
    paintBio();
  }
  // the locked vault: the phone asks for the fingerprint; Use code (or a miss) leaves the keypad
  async function tryFinger() {
    const fb = root.querySelector('#vfinger');
    if (fb) fb.disabled = true;
    const r = await bio.open();
    if (!alive) return;
    if (r.ok) { vc.afterCode(r.code); return draw(); }
    const btn = root.querySelector('#vfinger'), m = root.querySelector('#msg');
    if (btn) btn.disabled = false;
    const say = {
      changed: 'The fingerprints on this phone changed, so the fingerprint was turned off. Type your code - you can turn it on again.',
      code_changed: 'Your vault code changed. Type the new one - you can turn the fingerprint on again.',
      none: 'The fingerprint is off. Type your code - you can turn it on again.',
      lockout: 'Too many tries with the fingerprint. Type your code.',
      error: 'The fingerprint did not work this time. Type your code.',
    }[r.why];
    if (say && m) m.textContent = say;
    if (btn && (r.why === 'changed' || r.why === 'code_changed' || r.why === 'none' || r.why === 'off')) btn.remove();   // it turned itself off
  }
  // the open vault's line: Turn on / Turn off
  async function paintBio() {
    const line = root.querySelector('#vbio');
    if (!line) return;
    let s = null; try { s = await bio.state(); } catch (e) { s = null; }
    if (!alive || !root.contains(line)) return;
    if (!s || s.phone === 'app' || s.phone === 'nohw' || s.phone === 'unavailable') { line.hidden = true; return; }
    line.hidden = false;
    if (s.phone === 'none') { line.textContent = 'Want to open it with your fingerprint? Set one up in your phone\'s Settings first.'; return; }
    line.innerHTML = s.on ? 'Opens with your fingerprint. <button class="link-btn" id="vbiooff">Turn off</button>'
      : 'Open it with your fingerprint: <button class="link-btn" id="vbioon">Turn on</button>';
    const on = line.querySelector('#vbioon'), off = line.querySelector('#vbiooff');
    if (on) on.addEventListener('click', () => keypad('bio'));
    if (off) off.addEventListener('click', async () => { await bio.turnOff(); toast('Fingerprint is off - your code opens the vault.'); paintBio(); });
  }

  // ---------- the keypad: set a code (twice) or open ----------
  function keypad(mode, first = '', cv = null) {
    let code = '';
    const n = cv ? cv.count : 0;
    const title = mode === 'set' ? (first ? 'Type your code again' : 'Set your vault code')
      : mode === 'cloud' ? 'Your vault is in your cloud' : mode === 'join' ? 'Code of the vault in your cloud'
        : mode === 'bio' ? 'Type your code' : 'Enter your code';
    const sub = mode === 'set'
      ? (first ? 'The same 4 to 8 numbers.' : 'Pick 4 to 8 numbers. Photos in the vault open only with this code - and if you forget it, the vault can only be erased.')
      : mode === 'cloud' ? `Enter your vault code to bring its ${n} ${n === 1 ? 'item' : 'items'} to this phone.`
        : mode === 'join' ? 'Everything in this vault moves into the one in your cloud and opens with its code from now on.'
          : mode === 'bio' ? 'Then touch the sensor to turn on your fingerprint for the vault.'
            : 'Your Private Vault is locked.';
    root.innerHTML = `<div class="screen vault">
      <div class="subbar"><button class="icon-btn" data-go="#home" aria-label="Back">${icons.back}</button><h1>Private Vault</h1></div>
      <div class="vault-lock">
        <div class="vault-ico">${icons.lock}</div>
        <h2>${esc(title)}</h2><p>${esc(sub)}</p>
        <div class="dots" id="dots"></div>
        <p class="vault-msg" id="msg"></p>
        <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-k="${n}">${n}</button>`).join('')}
          <button data-k="del" aria-label="Delete">⌫</button><button data-k="0">0</button><button data-k="ok" class="ok" aria-label="Done">${icons.check}</button></div>
        ${mode === 'open' ? `<button class="ghost-btn fp-btn" id="vfinger" hidden>${icons.fingerprint} Use fingerprint</button>` : ''}
        ${mode === 'open' || mode === 'cloud' ? '<button class="ghost-btn" id="forgot">Forgot your code?</button>' : ''}
        ${mode === 'join' || mode === 'bio' ? '<button class="ghost-btn" id="vcancel">Cancel</button>' : ''}
      </div></div>`;
    const dots = root.querySelector('#dots'), msg = root.querySelector('#msg');
    const show = () => { dots.innerHTML = Array.from({ length: Math.max(4, code.length) }, (_, i) => `<i class="${i < code.length ? 'on' : ''}"></i>`).join(''); };
    show();
    const wait = vs.waitSeconds();
    if (mode !== 'set' && wait) msg.textContent = `Too many wrong codes. Try again in ${wait} seconds.`;
    if (mode === 'set' && !first && vc.lastStatus().state === 'erased_elsewhere') msg.textContent = 'Your vault was erased on another phone ("Forgot your code"). Set a new code to start again.';
    const refused = () => {
      const w = vs.waitSeconds();
      code = ''; show();
      msg.textContent = w ? `Too many wrong codes. Try again in ${w} seconds.` : 'Wrong code. Try again.';
      dots.classList.add('shake'); setTimeout(() => dots.classList.remove('shake'), 400);
    };
    const offline = () => { msg.textContent = 'Could not reach your cloud. Check the connection and try again.'; };
    root.querySelector('.keypad').addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const k = b.dataset.k;
      if (k === 'del') { code = code.slice(0, -1); show(); return; }
      if (k !== 'ok') { if (code.length < 8) code += k; show(); return; }   // numbers add; the check button submits
      if (code.length < 4) { msg.textContent = 'Use 4 to 8 numbers.'; return; }
      if (mode === 'set' && !first) return keypad('set', code);
      if (mode === 'set') {
        if (code !== first) { keypad('set'); root.querySelector('#msg').textContent = "Those didn't match - start again."; return; }
        msg.textContent = 'Locking your vault...';
        await vs.setCode(code); vc.afterCode(code); await draw(); return offer(code);
      }
      msg.textContent = 'Checking...';
      if (mode === 'cloud') {   // a new phone: the code opens the vault kept in the cloud and its items come down
        let ok = false;
        try { ok = await vc.openFromCloud(code); } catch (e) { return offline(); }
        if (!ok) return refused();
        await draw(); return offer(code);
      }
      if (mode === 'join') {   // this vault moves into the different one kept in the cloud
        let r = '';
        const before = await bio.lockId();
        try { r = await vc.joinWith(code); } catch (e) { return offline(); }
        if (r === 'wrong' || r === 'wait') return refused();
        if (r !== 'ok') return draw();   // nothing moved (too big / could not reach the cloud...) - the line says why
        // it now opens with the cloud vault's DIFFERENT code: a fingerprint kept for the old code goes off and asks again
        if ((await bio.lockId()) !== before && (await bio.state()).on) await bio.turnOff(true);
        await draw(); return offer(code);
      }
      if (mode === 'bio') {   // 12/06 the open vault's Turn on: the code first (a wrong one counts), then the fingerprint
        if (!vs.isOpen()) return draw();
        const k = await vs.tryKey(code, await vs.lockMeta());
        if (!k) return refused();
        const r = await bio.turnOn(code);
        await draw(); return turnedOn(r);
      }
      if (await vs.unlock(code)) { vc.afterCode(code); await draw(); return offer(code); }
      refused();
    });
    root.querySelector('[data-go]').addEventListener('click', () => ctx.go('#home'));
    const cancel = root.querySelector('#vcancel');
    if (cancel) cancel.addEventListener('click', () => draw());
    if (mode === 'open') {   // 12/06 fingerprint on: the button, and the phone asks by itself once per visit (not right after Lock)
      bio.state().then((s) => {
        const fb = root.querySelector('#vfinger');
        if (!alive || !fb || !s.on) return;
        fb.hidden = false;
        fb.addEventListener('click', () => tryFinger());
        if (!skipAuto && !autoDone) { autoDone = true; tryFinger(); }
      }).catch(() => { /* no fingerprint - the code as before */ });
    }
    const forgot = root.querySelector('#forgot');
    let inCloud = false; try { inCloud = !!localStorage.getItem(vs.LS_CLOUD); } catch (e) { inCloud = false; }
    if (forgot) forgot.addEventListener('click', () => openSheet({
      icon: 'lock', title: 'Forgot your code?',
      body: mode === 'cloud'
        ? 'Nobody can open the vault without the code. The only way back in is to erase the vault in your cloud and everything in it, then set a new code.'
        : `Nobody can open the vault without the code. The only way back in is to erase the vault and everything in it, then set a new code.${inCloud ? ' Its copy in your cloud is erased too.' : ''}`,
      actions: [{ label: 'Erase the vault', primary: true, onClick: async () => {
        if (mode === 'cloud') await vc.eraseCloud(); else await vs.eraseAll();
        draw();
      } }, { label: 'Keep trying' }],
    }));
  }

  // ---------- inside the open vault ----------
  async function inside() {
    // photos sent here (Put in Vault, Send to -> Private Vault) go in first, one at a time, with a count on the screen
    if (pending.items.length) {
      const its = pending.items.splice(0), skipped = pending.skipped || 0;
      pending.skipped = 0;
      root.innerHTML = `<div class="screen vault"><div class="subbar"><h1>Private Vault</h1></div>
        <p class="vault-note" id="vprog"></p></div>`;
      let n = 0, copies = 0, failed = 0;
      going.start('vault', 'Photos are still being locked into your vault. If you leave now, the rest do not go in.');
      for (const [i, it] of its.entries()) {
        if (!vs.isOpen()) { pending.items = its.slice(i); pending.skipped = skipped; break; }   // locked mid-way: the rest wait for the code
        const p = root.querySelector('#vprog');
        if (p) p.textContent = its.length > 1 ? `Locking ${i + 1} of ${its.length} into the vault...` : 'Locking it into the vault...';
        const f = await fileForVault(it).catch(() => null);
        if (!f) { failed++; continue; }
        try {
          const t = await web.makeThumbBlob(f); await vs.add(f, t.blob, { date: fileDate(it), durationMs: t.durationMs });
        } catch (e) { failed++; continue; }
        n++;
        if (it.web) web.removeItem(it.id); else copies++;
      }
      going.end('vault');
      if (pending.items.length) return draw();
      const lines = [];
      if (copies) lines.push(copies === 1 ? 'It is locked with your code now. The original is still in your phone\'s gallery - delete it there if you want it gone from the phone.'
        : `They are locked with your code now. The originals are still in your phone's gallery - delete them there if you want them gone from the phone.`);
      const why = [];
      if (skipped) why.push(`${skipped} kept only in the cloud or only a small copy here`);
      if (failed) why.push(`${failed} could not be read`);
      if (why.length) lines.push(`Not put in: ${why.join(', ')}.`);
      if (lines.length) {
        const title = copies === 1 && n === 1 ? 'A copy is in your vault' : copies ? `${copies} copies are in your vault` : n ? `${n} ${n === 1 ? 'photo is' : 'photos are'} in your vault` : 'Nothing went into the vault';
        setTimeout(() => openSheet({ icon: 'lock', title, body: lines.join(' ') }), 300);
      }
      if (n) vc.sync(true);   // the new ones go to the cloud copy
    }
    forget();
    const list = await vs.list();
    urls = list.map((i) => i.thumbUrl).filter(Boolean);
    if (!alive) return forget();
    const bytes = list.reduce((s, i) => s + (i.size || 0), 0);
    root.innerHTML = `<div class="screen vault">
      <div class="subbar"><button class="icon-btn" data-go="#home" aria-label="Back">${icons.back}</button><h1>Private Vault</h1>
        <button class="pill-btn" id="lock">${icons.lock} Lock</button></div>
      <p class="vault-note">${list.length} ${list.length === 1 ? 'item' : 'items'} · ${formatBytes(bytes)} · scrambled with your code</p>
      <p class="vault-note" id="vcloud">${cloudLine(vc.lastStatus())}</p>
      <p class="vault-note" id="vopen">Stays open until you tap Lock or close Photo Hub.</p>
      <p class="vault-note" id="vbio" hidden></p>
      <button class="primary-btn" id="add">${icons.image} Add photos</button>
      ${list.length ? `<div class="grid vault-grid">${list.map((i) => `<button class="cell" data-v="${esc(i.id)}">${i.thumbUrl ? `<img class="ready" alt="" src="${esc(i.thumbUrl)}">` : `<span class="ph">${icons[i.type === 'video' ? 'play' : 'image']}</span>`}${i.type === 'video' ? `<span class="dur">${icons.play}${esc(formatDuration(i.durationMs))}</span>` : ''}</button>`).join('')}</div>`
        : `<div class="empty"><div class="ico">${icons.lock}</div><b>Your vault is empty</b>Add photos and videos you want to keep private. ${isWebVersion() ? 'You can also open a photo in Photos and tap "Put in Vault".' : ''}</div>`}
    </div>`;
    const byId = new Map(list.map((i) => [i.id, i]));
    root.querySelector('[data-go]').addEventListener('click', () => ctx.go('#home'));
    root.querySelector('#lock').addEventListener('click', lockNow);
    root.querySelector('#add').addEventListener('click', () => addPhotos());
    root.querySelectorAll('[data-v]').forEach((c) => c.addEventListener('click', () => viewer(byId.get(c.dataset.v), list)));
    paintBio();   // 12/06 fingerprint Turn on / Turn off (phone app)
    vc.sync();   // anything new from another phone (at most every 20 seconds unless something changed here)
  }

  function addPhotos() {
    // the phone's picker opens straight from the tap; the picked files go into the vault (not into the regular picks)
    const input = document.createElement('input');
    input.type = 'file'; input.multiple = true; input.accept = 'image/*,video/*'; input.style.display = 'none';
    input.addEventListener('change', async () => {
      const picked = [...(input.files || [])]; input.remove();
      if (!picked.length || !vs.isOpen()) return;
      const note = root.querySelector('.vault-note'); if (note) note.textContent = `Locking ${picked.length} into the vault...`;
      let failed = 0;
      for (const f of picked) {
        if (!/^(image|video)\//.test(f.type)) continue;
        try {
          const t = await web.makeThumbBlob(f);
          let date = f.lastModified;
          if (/jpe?g/i.test(f.type)) { const d = await web.exifDate(f).catch(() => null); if (d) date = d; }
          await vs.add(f, t.blob, { date, durationMs: t.durationMs });
        } catch (e) { failed++; }
      }
      await draw();
      vc.sync(true);   // the new ones go to the cloud copy
      if (failed) openSheet({ icon: 'lock', title: `${failed} did not go in`, body: 'They could not be read, or the vault changed while they were going in. Add them again.' });
    });
    document.body.appendChild(input);
    input.click();
  }

  // 11/25 swipe (Scott: "pan left to right and back ... like normal galleries work"): left / right pages through the vault
  async function viewer(item, all = [item]) {
    if (!item || !vs.isOpen()) return;
    const v = document.createElement('div');
    v.className = 'viewer';
    v.innerHTML = '<div class="vbody"></div>';
    const body = v.firstElementChild;
    let cur = item, url = '';
    const close = () => { if (url) URL.revokeObjectURL(url); url = ''; v.remove(); };
    async function show(it) {
      const u = await vs.fullUrl(it).catch(() => '');   // 12/05: one that can't be opened still shows here, so it can be removed
      if (url) URL.revokeObjectURL(url);
      url = u; cur = it;
      body.innerHTML = `<div class="top"><button class="icon-btn" id="vx" aria-label="Close">${icons.close}</button><span style="flex:1"></span>
          <a class="pill-btn" id="vsave" href="${esc(url)}" download="${esc(it.name || 'photo')}">Save a copy</a>
          <button class="pill-btn danger" id="vdel">Remove</button></div>
        <div class="stage">${!url ? '<p class="vault-note">This one can\'t be opened with your code. Remove it if you like.</p>' : it.type === 'video' ? videoHtml({ src: url, poster: it.thumbUrl, size: it.size }) : `<img alt="" draggable="false" src="${esc(url)}">`}</div>
        <div class="info"><b>${esc(formatDayLabel(it.date))}</b> &middot; In your Private Vault${all.length > 1 ? `<span class="vpos">${all.indexOf(it) + 1} of ${all.length}</span>` : ''}<br>${esc(it.name)}<br>${esc(formatBytes(it.size))}</div>`;
      body.querySelector('#vx').addEventListener('click', close);
      body.querySelector('#vdel').addEventListener('click', () => openSheet({
        icon: 'lock', title: 'Remove from the vault?', body: 'It is deleted from the vault for good - on every phone, and from its cloud copy. Save a copy first if you want to keep it.',
        actions: [{ label: 'Remove', primary: true, onClick: async () => { await vs.remove(it.id); close(); await draw(); vc.sync(true); } }, { label: 'Cancel' }],
      }));
    }
    await show(item);
    attachSwipe(v, {   // 11/25: zoom works on one photo too; paging only when there is more than one
      canPrev: () => all.indexOf(cur) > 0,
      canNext: () => all.indexOf(cur) < all.length - 1,
      prev: () => (vs.isOpen() && all.indexOf(cur) > 0 ? show(all[all.indexOf(cur) - 1]) : null),
      next: () => (vs.isOpen() && all.indexOf(cur) < all.length - 1 ? show(all[all.indexOf(cur) + 1]) : null),
      close,
    });
    document.body.appendChild(v);
    const stop = () => { if (!vs.isOpen()) close(); };
    const t = setInterval(() => { if (!document.body.contains(v)) clearInterval(t); else stop(); }, 1000);
  }

  await draw();
  return () => {
    alive = false;
    if (secureOwner === me) bio.secure(false);   // 12/06 other screens show in recent apps again (unless a newer vault screen is up)
    stopLock(); stopCloud(); root.removeEventListener('click', onRootClick);   // 11/26: leaving the vault no longer locks it (once a session); the store locks on Lock / closing
    forget();
    document.querySelectorAll('.viewer').forEach((n) => n.remove());
  };
}
