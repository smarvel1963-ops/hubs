// storage.js - C:\MarvelApps\photohub\www\js\screens\storage.js
// CLOUD (plan section 4 + 19): Google sign-in, Auto Backup, Wi-Fi only, keep favorites on this phone, storage numbers.
// 11/22 cloud is REAL (Scott: "Yes, build it"): backups go to Photo Hub's service on Cloudflare -> Backblaze B2 (US East), each person in
// their own folder. Every number here is real: the backup engine's own counts and what the cloud says it holds. Nothing on this screen
// deletes anything. 11/24 (Scott: "Start with steps 1 + 2"): the greyed-out Device Cleanup card is hidden until Clean Up is built, after
// the never-lose-a-photo checks (docs/UNFINISHED_PAGES_2026-11-24.md). 11/25 (plan steps 5 + 6): built - the phone app (0.7.6+) shows
// Device Cleanup (#cleanup, every photo checked against the cloud first) and Duplicate Cleanup (#copies, exact copies only). The web
// version never shows them: a browser can't remove photos from a phone.
//   Phone app: Auto Backup reads the phone library and backs up what is not in the cloud yet - while Photo Hub is open, and since
//   0.4.0 also in the background about every hour on Wi-Fi (android BackupWorker), with the last background run shown here.
//   Web version (PC / iPhone / Android browser): backs up the photos picked this visit (automatically, or "Back up now").
// 12/06 PAUSE BACKUP: Pause backup (1 hour / 1 day / until I resume) and Resume backup in the Backup card (backup/runner.js pause()).

import { icons } from '../icons.js';
import { esc, askForPhotoAccess, openSheet } from '../ui.js';
import * as viewed from '../lib/viewed.js';
import { canRead, getLibrarySummary, listMedia, thumbnailUrl } from '../native/media-library.js';
import * as vs from '../lib/vault-store.js';
import { rememberedStats, forgetAll } from '../native/web-library.js';
import * as hearts from '../lib/hearts.js';   // 0.27.0 the suggested favorites you said no to
import { getNetwork, onNetworkChange, describeNetwork } from '../native/network.js';
import { loadSettings, saveSettings } from '../lib/settings.js';
import { formatBytes, formatCount } from '../lib/timeline.js';
import * as account from '../lib/account.js';
import * as cloudRead from '../lib/cloud-read.js';   // 0.19.0
import * as runner from '../backup/runner.js';
import { moves } from '../lib/moves.js';   // 0.29.0 moves that wait for their photo
import { cachedUsage, showPrices, usedBytes } from './plan.js';           // 11/27 Storage & Plan (no prices in the Play app)
import { warnLevel, GB, sizeText, priceText, bytesText } from '../lib/plans.js';
import { cloudCall } from '../backup/cloud-target.js';
import * as albumSync from '../lib/album-sync.js';
import { PRIVACY_URL } from './more.js';
import * as cleanup from '../native/cleanup.js';
import { KINDS as REVIEW } from './review.js';   // 12/06 0.15.0 Clean Up lists

export async function render(root, params, ctx) {
  let alive = true;
  let settings = loadSettings();
  let network = await getNetwork();
  let bgInfo = null;                       // 0.4.0: the last background run (null = this app build has no background backup)
  const web = !!ctx.access.web || !(globalThis.Capacitor && globalThis.Capacitor.isNativePlatform && globalThis.Capacitor.isNativePlatform());
  await account.init();

  root.innerHTML = `<div class="screen cloud2">
    <div class="subbar"><h1>Cloud</h1></div>

    <section class="card c2-backup">
      <div class="c2-orb" id="orb">${icons.cloud}</div>
      <div class="c2-txt"><b>Backup</b>
        <span class="c2-pill" id="pill">Not set up yet</span>
        <p id="why"></p>
        <button class="pill-btn" id="useData" hidden>Use mobile data too</button>
        <div class="c2-acct" id="acct"></div>
        ${web ? `<button class="primary-btn" id="now" hidden>${icons.cloudUp || icons.cloud} Back up now</button>` : ''}
        <button class="ghost-btn" id="pause" hidden>${icons.pause} Pause backup</button>
        <button class="primary-btn" id="resume" hidden>${icons.play} Resume backup</button>
        <p class="note" id="extra"></p></div>
    </section>
    ${web ? `<p class="note">On an iPhone or any phone's browser: tap <b>Pick photos</b>, choose your photos (on iPhone you can drag
      across them to choose many), then <b>Back up now</b>. The Photo Hub app backs up the whole phone by itself.</p>` : ''}

    <section class="card mv-card" id="mvCard" hidden>
      <div class="card-head">${icons.folder}<h2>Moves on their way</h2></div>
      <p class="note" id="mvLine"></p><button class="ghost-btn" id="mvStop" hidden>Leave them where they are</button>
      <p class="note" id="mvNote" hidden></p><button class="ghost-btn" id="mvOk" hidden>OK</button>
    </section>

    <section class="card">
      <div class="card-head">${icons.database}<h2>Storage</h2><span class="c2-amt" id="cloudLine">Cloud: not signed in</span></div>
      <div class="stats" style="margin-top:12px">
          <div class="stat"><span>Photos ${web ? 'picked' : 'on phone'}</span><b id="phPhotos">--</b></div>
          <div class="stat"><span>Videos ${web ? 'picked' : 'on phone'}</span><b id="phVideos">--</b></div>
          <div class="stat"><span>Favorites (stay on phone)</span><b id="phFav">--</b></div>
      </div>
      ${web ? '<p class="note" id="remLine"></p><button class="ghost-btn" id="forget" hidden>Forget my photos</button>' : ''}
      <p class="note" id="libNote">${canRead(ctx.access) ? '' : 'Phone numbers show once you allow photo access.'}</p>
      ${canRead(ctx.access) || ctx.access.state === 'unavailable' ? '' : `<button class="primary-btn" id="ask">${web ? 'Pick photos' : 'Allow photo access'}</button>`}
    </section>

    <section class="card c2-clean" id="bcCard">
      <span class="c2-ico">${icons.cloudUp || icons.cloud}</span><div class="c2-txt"><b>Backup Center</b><span>What is backed up, what is waiting and why</span></div>
      <button class="pill-btn" data-go="#backup">Open ${icons.chevron}</button>
    </section>

    <section class="card c2-clean" id="rsCard">
      <span class="c2-ico">${web ? icons.folder : icons.phone}</span><div class="c2-txt"><b>Get My Photos Back</b><span>${web ? 'Everything or one album, into a folder on this computer' : 'Everything or one album, back onto this phone'}</span></div>
      <button class="pill-btn" data-go="#restore">Open ${icons.chevron}</button>
    </section>

    <section class="card c2-clean" id="planCard">
      <span class="c2-ico">${icons.database}</span><div class="c2-txt"><b>Storage &amp; Plan</b><span id="planLine">${showPrices(false) ? 'Space used and monthly prices' : 'Space used in your cloud'}</span></div>
      <button class="pill-btn" data-go="#plan">Open ${icons.chevron}</button>
    </section>

    <section class="card" id="pcCard" hidden>
      <div class="card-head">${icons.database}<h2>Keep a copy on my PC</h2></div>
      <p class="note">Your cloud backups can also be copied to your own computer's drive, automatically, by the Photo Hub PC helper.
        Link the PC once with a code - the code can only read your backups, never change or delete them.</p>
      <div id="pcList"></div>
      <button class="primary-btn" id="pcLink">Link a PC</button>
      <!-- 11/25 (Scott: bring Dropbox / Google / OneDrive in "so we can close them"): an IMPORT code lets the PC import tool ADD the photos
           and videos copied from other clouds - it can never delete anything -->
      <button class="ghost-btn" id="pcImport">Link a PC for importing</button>
      <div id="pcCode" hidden>
        <p class="note"><b id="pcCodeTitle">Your PC code</b> - copy it now (it is shown only once):</p>
        <input class="text-in" id="pcCodeBox" readonly style="width:100%;font-family:monospace;font-size:13px">
        <button class="ghost-btn" id="pcCopy">Copy code</button>
        <p class="note" id="pcCodeNote">On the PC: open the Photo Hub PC helper, open its page, and paste the code under <b>Copy from the cloud</b>.
          New photos then land in your PC's photo folder every 10 minutes while the helper is open.</p>
      </div>
      <p class="note" id="pcMsg"></p>
    </section>

    ${cleanup.available() ? `<section class="card sp-card" id="spaceCard" hidden></section>
    <section class="card c2-clean">
      <span class="c2-ico">${icons.broom}</span><div class="c2-txt"><b>Device Cleanup</b><span>Free up phone space - only photos checked in your cloud</span></div>
      <button class="pill-btn" data-go="#cleanup">Clean Up ${icons.chevron}</button>
    </section>
    <section class="card c2-clean">
      <span class="c2-ico">${icons.copies}</span><div class="c2-txt"><b>Duplicate Cleanup</b><span>The same photo saved twice</span></div>
      <button class="pill-btn" data-go="#copies">Find ${icons.chevron}</button>
    </section>
    <p class="note">Device Cleanup never touches favorites, photos you hearted or tagged, or the last 30 days (an album photo can go once it is safe
      in the cloud - the album then shows it from there) - and Android asks you first. Removed photos sit in the phone's trash about 30 days.</p>
    <section class="card rv-card">
      <div class="card-head">${icons.broom}<h2>Clean Up lists</h2></div>
      <p class="note">Look through each list and tick what goes - nothing is ticked for you. These lists can include new photos and photos
        not backed up yet, so look before you move them. Favorites and photos you hearted, put in an album or tagged are never listed.</p>
      ${cleanup.REVIEW_KINDS.map((k) => `<button class="row rv-row" data-go="#review?kind=${k}"><span class="ico">${icons[REVIEW[k].icon]}</span>
        <span class="txt"><b>${esc(REVIEW[k].title)}</b><span id="rv-${k}">...</span></span>${icons.chevron}</button>`).join('')}
    </section>` : ''}

    <div class="c2-two">
      <button class="card c2-fav" data-go="#photos?type=all&fav=1&title=Favorites"><span class="c2-ico rose">${icons.heart}</span><b>Favorites</b><span>Saved on your phone</span><span class="c2-pics" id="favPics"></span></button>
      <button class="card c2-vault" data-go="#vault"><span class="c2-ico violet">${icons.lock}</span><b>Private Vault</b><span id="vaultLine">Locked &amp; private</span><span class="c2-lockart">${icons.lock}</span></button>
    </div>

    <section class="card">
      <div class="card-head">${icons.settings}<h2>Backup settings</h2></div>
      ${toggle('backupEnabled', 'cloudUp', 'Auto Backup', web ? 'Backs up the photos you pick, as soon as you pick them' : runner.hasBackground() ? 'Backs up new photos and videos - in the background too, about every hour' : 'Backs up new photos and videos while Photo Hub is open')}
      ${web ? '' : `<div class="row net-row"><span class="ico">${icons.wifi}</span><span class="txt"><b id="netL">Back up photos and videos on</b><span id="netSub"></span></span></div>
      <div class="seg net-seg" role="group" aria-labelledby="netL"><button data-net="wifi">Wi-Fi only</button><button data-net="all">Wi-Fi + mobile data</button></div>`}
      ${toggle('keepFavoritesOnDevice', 'heart', 'Keep favorites on this phone', 'Hearted photos are backed up AND always stay on the phone')}
      <label class="row" id="cloudReadRow" hidden><span class="ico">${icons.search}</span><span class="txt"><b>Read my cloud photos on this phone</b><span id="cloudReadLine"></span></span>
        <span class="switch"><input type="checkbox" id="cloudReadOn"><i></i></span></label>
      <div class="row"><span class="ico">${icons.wifi}</span><span class="txt"><b>Right now</b><span id="netLine">${esc(describeNetwork(network))}</span></span></div>
    </section>
    <p class="note">Your backups go to Photo Hub's own cloud storage in the USA (Virginia), in a folder only your sign-in can open. Deleted
      backups are kept 30 days in case of a mistake, then removed.</p>
  </div>`;

  function toggle(key, icon, title, sub) {
    return `<label class="row"><span class="ico">${icons[icon] || icons.cloud}</span><span class="txt"><b>${esc(title)}</b><span>${esc(sub)}</span></span>
      <span class="switch"><input type="checkbox" data-key="${key}" ${settings[key] ? 'checked' : ''}><i></i></span></label>`;
  }

  // ---------- backup card: sign-in + live status ----------
  function statusText(s) {
    const sum = s.summary || { total: 0, backedUp: 0, queued: 0, failed: 0, needsAttention: 0, uploading: 0 };
    const left = sum.queued + sum.failed + sum.uploading;
    switch (s.phase) {
      case 'off': return web ? 'Auto Backup is off - tap Back up now, or turn Auto Backup on below.' : 'Auto Backup is off. Turn it on below to back up this phone.';
      case 'no_signin': return 'Sign-in comes with the next Photo Hub app update. Your photos stay on this phone until then.';
      case 'signed_out': return 'Sign in with Google to back up your photos.';
      case 'waiting': return s.reason === 'waiting_for_wifi' ? 'On mobile data - backup waits for Wi-Fi.' : 'Offline - backup waits for a connection.';
      case 'paused': return `Backup is paused ${pauseWhen()} - tap Resume backup to start again.`;
      case 'not_allowed': return s.reason || 'Cloud backup is not open to this account yet.';
      case 'unreachable': return 'Could not reach the cloud right now - Photo Hub will try again.';
      case 'scanning': return 'Checking which photos still need a backup...';
      case 'uploading': return `Backing up... ${formatCount(sum.backedUp)} of ${formatCount(sum.total)} done.`;
      case 'done':
        if (!sum.total) return web ? 'Pick photos to back them up.' : 'Nothing to back up yet.';
        if (!left) return `All ${formatCount(sum.backedUp)} ${web ? 'picked ' : ''}photos are backed up and checked.`;
        return `${formatCount(sum.backedUp)} backed up and checked. ${formatCount(left)} will be tried again${sum.needsAttention ? ` (${formatCount(sum.needsAttention)} need a look)` : ''}.`;
      default: return settings.backupEnabled ? 'Starting backup...' : '';
    }
  }

  /** 12/06 Pause backup: "until 3:45 PM" / "until Sun 3:45 PM" / "until you resume". */
  function pauseWhen() {
    const until = runner.pausedUntil();
    if (!until || until >= runner.PAUSE_FOREVER) return 'until you resume';
    const d = new Date(until), sameDay = d.toDateString() === new Date().toDateString();
    return 'until ' + d.toLocaleString([], sameDay ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  }

  let planAsked = false, planMe = null;   // 11/27 Storage & Plan line
  function paint(s = runner.status()) {
    if (!alive) return;
    const u = account.current();
    const okPhases = ['scanning', 'uploading', 'done', 'waiting'];
    const connected = !!u && okPhases.includes(s.phase);
    root.querySelector('#orb').classList.toggle('ok', connected);
    const pill = root.querySelector('#pill');
    pill.classList.toggle('ok', connected);
    pill.innerHTML = connected ? `${icons.check} Connected` : u ? 'Signed in' : 'Not set up yet';
    root.querySelector('#why').textContent = statusText(s);
    const acct = root.querySelector('#acct');
    if (!account.available()) acct.innerHTML = '';
    else if (u) acct.innerHTML = `<span class="note">Signed in as <b>${esc(u.email || u.name || 'you')}</b></span> <button class="ghost-btn" id="out">Sign out</button>
      <button class="ghost-btn" id="delacct">Delete my account and backups</button>`;
    else acct.innerHTML = `<button class="primary-btn" id="in">Sign in with Google</button>`;
    const extra = [];
    if (s.bigLeft) extra.push(`${formatCount(s.bigLeft)} big video${s.bigLeft === 1 ? '' : 's'} (over 95 MB) ${s.bigLeft === 1 ? 'goes' : 'go'} up in parts in the background.`);   // 12/26
    if (s.tooBig) extra.push(runner.hasBackground() ? `${formatCount(s.tooBig)} video${s.tooBig === 1 ? ' is' : 's are'} over 16 GB - too big for the cloud.` : `${formatCount(s.tooBig)} video${s.tooBig === 1 ? '' : 's'} over 95 MB can't go up from a browser - the Photo Hub app on your phone sends them.`);
    if (!web && settings.backupEnabled && u) {
      if (!runner.hasBackground()) extra.push('Backs up while Photo Hub is open.');
      else {
        let t = `Also backs up in the background about every hour${settings.wifiOnly ? ' on Wi-Fi' : ''}, even with Photo Hub closed.`;
        const b = bgInfo;
        if (b && b.lastRun) {
          const when = new Date(b.lastRun).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
          const why = { 'signed out': 'it needs you signed in', 'no photo access': 'it needs photo access', 'not allowed': 'this account is not open for backup' }[b.lastStop] || (b.lastStop ? b.lastStop : '');
          t += ` Last background run ${when}: ${formatCount(b.lastUploaded)} backed up${b.lastLeft ? `, ${formatCount(b.lastLeft)} still to go` : ''}${b.lastFailed ? `, ${formatCount(b.lastFailed)} to retry` : ''}${why ? ' - ' + why : ''}.`;
        } else t += ' First background run within the hour.';
        extra.push(t);
      }
    }
    if (s.summary && s.summary.rechecking) extra.push(`Keeping where your photos were taken: checking ${formatCount(s.summary.rechecking)} backed-up photos once more - only the ones that had a location go up again, as the true original.`);
    if (u) {   // 11/22 album sync
      const al = albumSync.status();
      if (al.error) extra.push(`Albums: not saved to the cloud yet - ${al.error}.`);
      else if (al.last) extra.push(`Your albums are kept in the cloud too (saved ${new Date(al.last).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}) - they show on the web version, a new phone and your PC copy.`);
    }
    root.querySelector('#extra').textContent = extra.join(' ');
    const paused = runner.isPaused();
    const now = root.querySelector('#now');
    if (now) { now.hidden = !u || paused; now.disabled = s.phase === 'uploading' || s.phase === 'scanning'; }
    // 12/06 Pause / Resume: signed in, Auto Backup on and the cloud open to this account
    const canPause = !!u && settings.backupEnabled && !['no_signin', 'signed_out', 'not_allowed', 'off'].includes(s.phase);
    root.querySelector('#pause').hidden = !canPause || paused;
    root.querySelector('#resume').hidden = !canPause || !paused;
    if (paused && s.phase === 'paused') { pill.classList.remove('ok'); pill.innerHTML = `${icons.pause} Paused`; }
    const line = root.querySelector('#cloudLine');
    // 11/27: the full count from Storage & Plan when there is one (the quick answer stops at 30,000 files - "+" says there is more)
    const full = u ? cachedUsage(u.uid) : null;
    const cn = full ? full.count : s.me ? s.me.photos : 0, cb = full ? full.bytes : s.me ? s.me.bytes : 0, more = !full && s.me && s.me.partial ? '+' : '';
    if ((s.me || full) && u) line.textContent = `Cloud: ${formatCount(cn)}${more} photo${cn === 1 ? '' : 's'} · ${formatBytes(cb)}${more}`;
    else line.textContent = u ? 'Cloud: checking...' : 'Cloud: not signed in';
    if (u && !(s.me && s.me.plan) && !planAsked) {   // 11/27: the web version may not have run a backup pass - ask once
      planAsked = true;
      cloudCall(account, '/v1/me').then((j) => { planMe = j; if (alive) paint(); }).catch(() => null);
    }
    const pl = root.querySelector('#planLine'), plan = (s.me && s.me.plan) || (planMe && planMe.plan);
    if (pl && plan) {
      const used = full ? usedBytes(full) : cb;   // 12/06 the Private Vault's files take space too
      const lvl = warnLevel(used, plan.limitBytes || 0);
      pl.textContent = plan.id === 'owner' ? `Owner - no limit · ${bytesText(used)}${more} used`
        : plan.id === 'none' ? (showPrices(false) ? 'Space used and monthly prices' : `${bytesText(used)}${more} used in your cloud`)
        : lvl ? (lvl >= 1 ? `${plan.name} is full - new backups pause until you move up` : `${plan.name} is ${Math.min(99, Math.floor((used / plan.limitBytes) * 100))}% full`)
        : `${plan.name} · ${sizeText((plan.limitBytes || 0) / GB)}${showPrices(false) ? ` · ${priceText(plan.price)} a month` : ''}`;
      root.querySelector('#planCard').classList.toggle('warn', lvl >= 0.8);
    }
    root.querySelector('#netLine').textContent = `${describeNetwork(network)}${!web && settings.wifiOnly && network.connected && network.type !== 'wifi' ? ' - photos and videos wait for Wi-Fi' : ''}`;
    if (!web) {   // 0.29.0 the choice for phones with unlimited data (Scott 12/15)
      for (const b of root.querySelectorAll('[data-net]')) { const on = (b.dataset.net === 'wifi') === !!settings.wifiOnly; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
      root.querySelector('#netSub').textContent = settings.wifiOnly ? 'Photos and videos wait for Wi-Fi, also the ones you moved. Only small lists (a move of photos your cloud already has is one) and the pictures you look at use mobile data.' : 'Nothing waits for Wi-Fi. Good with unlimited data - on other plans, photos and videos use it up fast.';
    }
    root.querySelector('#useData').hidden = !(s.phase === 'waiting' && s.reason === 'waiting_for_wifi');
    paintMoves();
    // 11/22 Keep a copy on my PC: only for someone signed in whose cloud backup is open
    const pcOk = !!u && !['not_allowed', 'no_signin', 'signed_out', 'unreachable'].includes(s.phase);
    const pc = root.querySelector('#pcCard');
    if (pc.hidden === pcOk) { pc.hidden = !pcOk; if (pcOk) loadPcs(); }
  }

  // 0.29.0 photos that were moved to a folder before they were backed up: where they go, when, and the way to stop it
  function paintMoves() {
    const v = moves.view(), card = root.querySelector('#mvCard'), to = v.to.filter((x) => x.name);
    card.hidden = !v.n && !v.note;
    root.querySelector('#mvLine').hidden = root.querySelector('#mvStop').hidden = !v.n;
    root.querySelector('#mvLine').textContent = v.n ? `${to.length ? `${to.slice(0, 4).map((x) => `${formatCount(x.n)} to "${x.name}"`).join(', ')}${to.length > 4 ? ' and more' : ''}` : formatCount(v.n)} - ${runner.waitWords(v.n === 1, v.ready)}. ${v.ready ? '' : `${v.n === 1 ? 'It is' : 'They are'} first in line. `}Until then ${v.n === 1 ? 'it stays where it is' : 'they stay where they are'}.${v.ready && v.error && !/fetch|network|load failed/i.test(v.error) ? ` Last try: ${v.error}.` : ''}` : '';
    root.querySelector('#mvNote').hidden = root.querySelector('#mvOk').hidden = !v.note;
    root.querySelector('#mvNote').textContent = v.note;
  }
  const stopMoves = moves.onChange(() => { if (alive) paintMoves(); });

  // ---------- Keep a copy on my PC (PC links) ----------
  async function loadPcs() {
    const box = root.querySelector('#pcList');
    try {
      const { devices } = await cloudCall(account, '/v1/devices');
      if (!alive) return;
      box.innerHTML = devices.length ? devices.map((d) => `<div class="row"><span class="ico">${icons.database}</span><span class="txt"><b>${esc(d.name)}</b>
        <span>${d.can === 'import' ? 'Import - adds photos, never deletes · ' : ''}Linked ${esc(new Date(d.created).toLocaleDateString())}${d.last ? ' · last used ' + esc(new Date(d.last).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) : ' · not used yet'}</span></span>
        <button class="ghost-btn" data-pcrm="${esc(d.id)}">Remove</button></div>`).join('') : '';
    } catch (e) { if (alive) box.innerHTML = `<p class="note">${esc(e.message || String(e))}</p>`; }
  }

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-go]');
    if (b) { ctx.go(b.dataset.go); return; }
    if (e.target.closest('#in')) {
      const btn = e.target.closest('#in');
      btn.disabled = true;
      try { await account.signIn(); runner.kick(); } catch (err) { root.querySelector('#why').textContent = err.message || String(err); }
      btn.disabled = false;
      paint();
      return;
    }
    if (e.target.closest('#delacct')) {   // 11/23 Play: account deletion must be reachable in the app - opens the privacy page's steps
      window.open(web ? './privacy.html#delete' : PRIVACY_URL + '#delete', '_blank', 'noopener');
      return;
    }
    if (e.target.closest('#out')) {
      if (!confirm('Sign out of cloud backup on this ' + (web ? 'browser' : 'phone') + '? Nothing is deleted - your backups stay in the cloud.')) return;
      await account.signOut();
      runner.reset();
      paint();
      return;
    }
    if (e.target.closest('#now')) { runner.kick({ now: true }); paint(); }
    const net = e.target.closest('[data-net]') || e.target.closest('#useData');   // 0.29.0 Wi-Fi only, or mobile data too
    if (net) { settings = saveSettings({ wifiOnly: net.dataset.net === 'wifi' }); runner.settingsChanged(); paint(); paintRead(); return; }
    if (e.target.closest('#mvStop')) { moves.cancel(); runner.moved(); return; }
    if (e.target.closest('#mvOk')) { moves.clearNote(); return; }
    if (e.target.closest('#pause')) {   // 12/06 Pause backup
      const go = (ms) => { runner.pause(ms); paint(); };
      openSheet({
        icon: 'pause', title: 'Pause backup',
        body: 'Backup of your photos and videos stops while it is paused - one going up right now still finishes. It starts again by itself when the time is up. (Photos you put in the Private Vault still save their locked copy.)',
        actions: [
          { label: 'For 1 hour', primary: true, onClick: () => go(60 * 60 * 1000) },
          { label: 'For 1 day', onClick: () => go(24 * 60 * 60 * 1000) },
          { label: 'Until I resume', onClick: () => go(Infinity) },
          { label: 'Cancel' },
        ],
      });
      return;
    }
    if (e.target.closest('#resume')) { runner.resume(); paint(); return; }
    if (e.target.closest('#pcLink')) {
      const btn = e.target.closest('#pcLink'), msg = root.querySelector('#pcMsg');
      btn.disabled = true; msg.textContent = '';
      try {
        const name = (prompt('A name for this PC (so you can tell it apart later):', 'My PC') || 'My PC').slice(0, 40);
        const r = await cloudCall(account, '/v1/devices', { method: 'POST', body: JSON.stringify({ name }) });
        root.querySelector('#pcCodeBox').value = r.code;
        root.querySelector('#pcCode').hidden = false;
        loadPcs();
      } catch (err) { msg.textContent = err.message || String(err); }
      btn.disabled = false;
      return;
    }
    if (e.target.closest('#pcImport')) {   // 11/25 an add-only code for the PC import tool (pc-helper/photohub_import.py)
      const btn = e.target.closest('#pcImport'), msg = root.querySelector('#pcMsg');
      btn.disabled = true; msg.textContent = '';
      try {
        const r = await cloudCall(account, '/v1/devices', { method: 'POST', body: JSON.stringify({ name: 'My PC (import)', import: true }) });
        root.querySelector('#pcCodeBox').value = r.code;
        root.querySelector('#pcCodeTitle').textContent = 'Your import code';
        root.querySelector('#pcCodeNote').textContent = 'Paste it when the Photo Hub import on your PC asks for it. It can only ADD photos and videos to your cloud - never delete or change anything. Remove it here when the import is done.';
        root.querySelector('#pcCode').hidden = false;
        loadPcs();
      } catch (err) { msg.textContent = err.message || String(err); }
      btn.disabled = false;
      return;
    }
    if (e.target.closest('#pcCopy')) {
      const box = root.querySelector('#pcCodeBox');
      try { await navigator.clipboard.writeText(box.value); } catch (err) { box.select(); document.execCommand('copy'); }
      root.querySelector('#pcMsg').textContent = 'Code copied - paste it into the PC helper.';
      return;
    }
    const rm = e.target.closest('[data-pcrm]');
    if (rm) {
      if (!confirm('Remove this PC link? The PC stops copying new photos. Photos already on it stay there.')) return;
      try { await cloudCall(account, '/v1/devices/' + rm.dataset.pcrm, { method: 'DELETE' }); root.querySelector('#pcCode').hidden = true; loadPcs(); }
      catch (err) { root.querySelector('#pcMsg').textContent = err.message || String(err); }
    }
  });

  // 11/22 remembered picks: how many small copies this phone keeps, and Forget my photos
  if (web) rememberedStats().then((r) => {
    const line = root.querySelector('#remLine'), btn = root.querySelector('#forget');
    if (!alive || !line) return;
    line.textContent = r.count ? `Remembered on this phone: ${formatCount(r.count)} small ${r.count === 1 ? 'copy' : 'copies'} · ${formatBytes(r.bytes)}. Full size comes back when you pick a photo again.` : 'Photos you pick are remembered here as small copies, so they are waiting next time.';
    if (r.count) { btn.hidden = false; btn.onclick = async () => { if (!confirm('Forget the photos Photo Hub remembers on this phone? Your hearts, albums, tags, before & after pairs, the dates and words you typed, your vault and cloud backups stay.')) return; await forgetAll(); await viewed.forget(); hearts.forget(); ctx.setAccess(await ctx.refreshAccess()); ctx.rerender(); }; }
  }).catch(() => {});
  vs.hasCode().then((h) => { const n = root.querySelector('#vaultLine'); if (alive && n) n.textContent = !h ? 'Set your code' : vs.isOpen() ? 'Open now - Lock is inside' : 'Locked & private'; }).catch(() => {});   // 11/26 once a session
  if (canRead(ctx.access)) listMedia({ type: 'all', favoritesOnly: true, limit: 3, offset: 0 }).then(async (f) => {
    const box = root.querySelector('#favPics');
    for (const it of f.items) { const url = await thumbnailUrl(it); if (alive && url && box) box.insertAdjacentHTML('beforeend', `<img alt="" src="${esc(url)}">`); }
  }).catch(() => {});
  root.addEventListener('change', (e) => {
    const input = e.target.closest('input[data-key]');
    if (!input) return;
    settings = saveSettings({ [input.dataset.key]: input.checked });
    if (input.dataset.key === 'backupEnabled') runner.settingsChanged();
    paint();
  });
  // 0.19.0 the phone reads photos that are only in the cloud (search, Pets, People): how far it got, and the switch
  const crRow = root.querySelector('#cloudReadRow'), crOn = root.querySelector('#cloudReadOn');
  const paintRead = async () => {
    const st = await cloudRead.status();
    if (!alive) return;
    crRow.hidden = !st;
    if (!st) return;
    crOn.checked = !st.off;
    root.querySelector('#cloudReadLine').textContent = (st.off ? 'Off. ' : st.total ? `${formatCount(st.read)} of ${formatCount(st.total)} read. ` : '')
      + 'So search, Pets and People find photos that are only in your cloud. Read on this phone from small copies, only while it ' + cloudRead.whenWords() + '.';
  };
  crOn.addEventListener('change', () => {
    if (crOn.checked) { cloudRead.turn(true).catch(() => null).then(paintRead); return; }
    crOn.checked = true;   // it stays on until "Stop and erase"
    openSheet({
      icon: 'search', title: 'Stop reading cloud photos?',
      body: 'What Photo Hub read from the photos that are only in your cloud is erased from this phone: search, Pets and People then cover only the photos on this phone. Your photos stay just as they are.',
      actions: [{ label: 'Stop and erase', primary: true, onClick: () => cloudRead.turn(false).catch(() => null).then(paintRead) }, { label: 'Keep it on' }],
    });
  });
  paintRead();
  const ask = root.querySelector('#ask');
  if (ask) ask.addEventListener('click', async () => {
    const a = await askForPhotoAccess(ctx.access);
    ctx.setAccess(a);
    if (canRead(a)) { runner.kick(); ctx.rerender(); }
  });

  // 12/06 0.15.0 Clean Up lists: how many each list holds and the space it would free
  // review 12/06: no photo access, or the count failed - each row says to open it instead of "..." forever
  const rvOpen = () => { for (const k of cleanup.REVIEW_KINDS) { const el = root.querySelector(`#rv-${k}`); if (el) el.textContent = 'Open to look'; } };
  if (cleanup.available() && !canRead(ctx.access)) rvOpen();
  if (canRead(ctx.access) && cleanup.available()) cleanup.reviewCounts().then((c) => {
    if (!alive) return;
    for (const k of cleanup.REVIEW_KINDS) {
      const el = root.querySelector(`#rv-${k}`);
      if (!el) continue;
      const o = c[k] || {};
      const n = Number(o.n) || 0;
      el.textContent = n ? `${formatCount(n)} · ${formatBytes(Number(o.bytes) || 0)}`
        : k === 'blurry' && Number(c.checked) < Number(c.images) ? 'Photo Hub checks your photos, mostly while the phone charges' : 'None right now';
    }
  }).catch(() => { if (alive) rvOpen(); });
  // 0.25.0 ONE NUMBER (Scott 12/12): all the space that can come back, every photo counted once. No card when there is nothing, or no way to move it
  if (canRead(ctx.access) && cleanup.available()) cleanup.spaceBack().then((s) => {
    const box = root.querySelector('#spaceCard');
    if (!alive || !box || !s || !s.trashSupported || !(Number(s.n) > 0)) return;
    const part = (k, go, title) => { const o = s[k] || {}, n = Number(o.n) || 0; return n ? `<button class="row sp-row" ${go}><span class="txt"><b>${title}</b><span>${formatCount(n)} · ${esc(formatBytes(Number(o.bytes) || 0))}</span></span>${icons.chevron}</button>` : ''; };
    box.innerHTML = `<div class="sp-big"><span>Space you can get back</span><b>about ${esc(formatBytes(Number(s.bytes) || 0))}</b></div>
      ${part('safe', 'data-go="#cleanup"', 'Backed up - checked again before anything goes')}${part('copies', 'data-go="#copies"', 'The same photo saved twice')}${part('look', 'data-look', 'Worth a look: the lists below')}
      <p class="note">Each photo is counted once. Some of these may not be backed up yet - the lists say which. Nothing goes until you pick it, and Android asks first. What you move sits in the phone's trash for about 30 days, and the space is really free when that empties.${s.needsLocation ? ' Open Device Cleanup once, and the photos that are safe in your cloud are counted too.' : ''}</p>`;
    box.hidden = false;
    const look = box.querySelector('[data-look]');
    if (look) look.addEventListener('click', () => { const c = root.querySelector('.rv-card'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }).catch(() => {});

  if (canRead(ctx.access)) {
    getLibrarySummary().then((s) => {
      if (!alive) return;
      root.querySelector('#phPhotos').textContent = `${formatCount(s.photos.count)} · ${formatBytes(s.photos.bytes)}`;
      root.querySelector('#phVideos').textContent = `${formatCount(s.videos.count)} · ${formatBytes(s.videos.bytes)}`;
      root.querySelector('#phFav').textContent = s.favorites === null || s.favorites === undefined ? '-- (Android 11+)' : formatCount(s.favorites);
      root.querySelector('#libNote').textContent = s.access === 'limited' || s.access === 'web' ? 'Counting only the photos you picked for Photo Hub.' : '';
    }).catch((e) => {
      if (alive) root.querySelector('#libNote').textContent = `Could not read the phone library: ${e.message || e}`;
    });
  }

  paint();
  const loadBg = () => runner.backgroundStatus().then((b) => { bgInfo = b; if (alive) paint(); }).catch(() => {});
  loadBg();
  const bgTimer = setInterval(loadBg, 60000);
  const stopStatus = runner.onStatus((st2) => { paint(st2); });
  const stopAcct = account.onChange(() => { paint(); paintRead(); });
  const stopNet = await onNetworkChange((n) => { network = n; paint(); });
  runner.kick();
  return () => { alive = false; clearInterval(bgTimer); stopStatus(); stopAcct(); stopNet(); stopMoves(); };
}
