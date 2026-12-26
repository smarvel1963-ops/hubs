// backup.js - C:\MarvelApps\photohub\www\js\screens\backup.js
// BACKUP CENTER (#backup) - 12/05, Scott "Yes, build them" (the blueprint's Phase 1: "Show exactly which photos have been securely backed
// up", "Display upload progress and remaining files", backup monitoring). One page that answers "is everything safe?":
//   - how many photos on this phone (web version: picked on this computer) are backed up, with the same live line as the Cloud page
//   - Needs a look: photos the backup gave up on after 5 tries - grouped by the reason it gave, with Try again
//   - Trying again soon: photos that failed and have another try coming (and when)
//   - Waiting: photos in the queue, and why they wait (Wi-Fi, Auto Backup off, signed out, offline)
//   - Big videos: 12/26 over 95 MB go up in parts from the phone's background backup (android BackupCore); Too big: over 16 GB, or over 95 MB
//     in a browser
//   - Not looked at yet: new photos the next backup pass picks up (every 5 minutes while Photo Hub is open, about hourly in the background)
// "Backed up" means the cloud said it holds the whole file - same size, same SHA-256 - when it was sent (backup-engine.js never marks a
// photo done before that). The green check on photos in the grids is the same thing (lib/backup-marks.js). Nothing here moves or
// deletes anything; tapping a photo opens it.

import { icons } from '../icons.js';
import { esc, askForPhotoAccess } from '../ui.js';
import { canRead, listMedia, thumbnailUrl, isNative } from '../native/media-library.js';
import * as web from '../native/web-library.js';
import * as runner from '../backup/runner.js';
import * as account from '../lib/account.js';
import * as marks from '../lib/backup-marks.js';
import { loadSettings } from '../lib/settings.js';
import { openViewer } from './photos.js';
import { formatCount, formatBytes } from '../lib/timeline.js';

const SHOW = 60;   // photos shown per group (the count says how many more)

/** Every photo this screen looks at: the whole phone library, or the web version's picks that are still here. */
async function library() {
  if (!isNative()) {
    const r = await web.listMedia({ type: 'all', offset: 0, limit: 100000 });
    return (r.items || []).filter((it) => web.hasFile(it));
  }
  const all = [];
  let off = 0;
  for (let i = 0; i < 400; i++) {
    const r = await listMedia({ type: 'all', offset: off, limit: 500 });
    const got = r.items || [];
    all.push(...got);
    off += got.length;
    if (!r.hasMore || !got.length) break;
  }
  return all;
}

/** A failure's reason in plain words (the engine keeps "code: message"). */
export function reasonOf(rec) {
  let s = String((rec && rec.lastError) || '').trim();
  if (!s) return 'No reason given';
  s = s.replace(/^(error|verify_failed|http_\d+|[a-z_]+):\s*/i, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const lowFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);

function waitWhy(st, web) {
  const s = loadSettings();
  if (!account.current()) return 'Sign in on the Cloud page to back them up.';
  if (!s.backupEnabled) return web ? 'Auto Backup is off - tap Back up now.' : 'Auto Backup is off - turn it on on the Cloud page, or tap Back up now.';
  if (runner.isPaused()) return 'Backup is paused - tap Resume backup.';   // 12/06 Pause backup
  if (st.phase === 'waiting') return st.reason === 'waiting_for_wifi' ? 'On mobile data - they wait for Wi-Fi.' : 'Offline - they wait for a connection.';
  if (st.phase === 'unreachable') return 'The cloud could not be reached - Photo Hub tries again by itself.';
  if (st.phase === 'not_allowed') return st.reason || 'Cloud backup is not open to this account yet.';
  if (st.phase === 'uploading' || st.phase === 'scanning') return 'Backing up now.';
  return 'Next backup pass: within 5 minutes while Photo Hub is open, about every hour in the background.';
}

function when(ms) {
  const m = Math.max(0, Math.round((ms - Date.now()) / 60000));
  return m < 1 ? 'in under a minute' : m === 1 ? 'in about a minute' : m < 60 ? `in about ${m} minutes` : `in about ${Math.round(m / 60)} hours`;
}

export async function render(root, params, ctx) {
  let alive = true;
  const webv = !isNative();
  root.innerHTML = `<div class="screen backupc">
    <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>Backup Center</h1></div>
    <section class="card bc-hero">
      <div class="bc-big" id="bcBig">Looking at your photos...</div>
      <div class="bc-meter"><i id="bcBar" style="width:0%"></i></div>
      <p class="note" id="bcLine"></p>
      <div class="bc-btns"><button class="primary-btn" id="bcNow" hidden>Back up now</button><button class="ghost-btn" id="bcSign" hidden>Sign in on the Cloud page</button></div>
    </section>
    <div id="bcGroups"></div>
    <section class="card c2-clean" style="margin-top:12px">
      <span class="c2-ico">${icons.phone}</span><div class="c2-txt"><b>Get My Photos Back</b><span>${webv ? 'Everything or one album, into a folder on this computer' : 'Everything or one album, back onto this phone'}</span></div>
      <button class="pill-btn" data-go="#restore">Open ${icons.chevron}</button>
    </section>
    <p class="small-note" style="margin-top:18px">A photo counts as backed up only after your cloud has said it holds the whole file - the same
      size and the same SHA-256 fingerprint. The green ${marks.BADGE.replace('class="bk"', 'class="bk inline"')} on a photo means exactly that.
      ${webv ? 'In a browser Photo Hub backs up the photos you pick on this computer.' : 'An edited photo is backed up again as a new version - the earlier copy stays in the cloud.'}
      Nothing on this page moves or deletes a photo.</p>
  </div>`;
  root.querySelector('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#storage')));
  root.querySelector('#bcSign').addEventListener('click', () => ctx.go('#storage'));
  root.querySelector('[data-go="#restore"]').addEventListener('click', () => ctx.go('#restore'));
  root.querySelector('#bcNow').addEventListener('click', (e) => {
    if (runner.isPaused()) runner.resume(); else runner.kick({ now: true });   // 12/06 Pause backup: Resume backup while paused
    e.currentTarget.textContent = 'Back up now';
    root.querySelector('#bcLine').textContent = 'Backing up now...';
  });
  const big = root.querySelector('#bcBig'), bar = root.querySelector('#bcBar'), line = root.querySelector('#bcLine'), box = root.querySelector('#bcGroups');

  if (!canRead(ctx.access)) {
    big.textContent = webv ? 'Pick photos to back them up' : 'Allow photo access first';
    box.innerHTML = ctx.access.state === 'unavailable' ? '' : `<button class="primary-btn" id="ask">${webv ? 'Pick photos' : 'Allow photo access'}</button>`;
    const ask = root.querySelector('#ask');
    if (ask) ask.addEventListener('click', async () => { const a = await askForPhotoAccess(ctx.access); ctx.setAccess(a); if (canRead(a)) ctx.rerender(); });
    return () => { alive = false; };
  }

  let groups = [];
  async function draw() {
    const [lib] = await Promise.all([library().catch(() => []), marks.refresh({ force: true }).catch(() => null)]);
    if (!alive) return;
    const st = runner.status();
    const recs = new Map(runner.records().map((r) => [String(r.id), r]));
    const tooBig = new Set(runner.tooBigList()), bigBg = new Set(runner.bigList());
    const out = { look: [], retry: [], wait: [], bigbg: [], bigv: [], fresh: [] };
    let safe = 0, safeBytes = 0;
    for (const it of lib) {
      if (marks.isSafe(it)) { safe++; safeBytes += Number(it.size) || 0; continue; }
      const r = recs.get(String(it.id));
      if (r && r.status === 'failed' && r.needsAttention) out.look.push({ it, r });
      else if (r && r.status === 'failed') out.retry.push({ it, r });
      else if (r && (r.status === 'queued' || r.status === 'uploading')) out.wait.push({ it, r });
      else if (bigBg.has(String(it.id)) || (Number(it.size) > runner.SINGLE_MAX && !(Number(it.size) > runner.maxBytes()))) out.bigbg.push({ it });   // before a pass looked: by its size
      else if (tooBig.has(String(it.id)) || Number(it.size) > runner.maxBytes()) out.bigv.push({ it });
      else out.fresh.push({ it, r });
    }
    const total = lib.length, pct = total ? Math.floor((safe / total) * 1000) / 10 : 0;
    big.innerHTML = total ? `<b>${formatCount(safe)}</b> of ${formatCount(total)} ${webv ? 'picked photos' : 'photos on this phone'} are backed up`
      : (webv ? 'Pick photos to back them up' : 'No photos on this phone yet');
    bar.style.width = `${total ? Math.max(safe ? 1 : 0, pct) : 0}%`;
    bar.parentElement.classList.toggle('all', !!total && safe === total);
    const left = total - safe;
    line.textContent = !total ? '' : !left ? `All of them are safe in your cloud (${formatBytes(safeBytes)}).` : `${formatCount(left)} not backed up yet - see why below. ${waitWhy(st, webv)}`;
    const signed = !!account.current();
    const bn = root.querySelector('#bcNow');
    bn.hidden = !signed || !left;
    bn.textContent = runner.isPaused() ? 'Resume backup' : 'Back up now';   // 12/06 while paused the button resumes it
    root.querySelector('#bcSign').hidden = signed || !account.available();

    // the reasons for "needs a look", grouped (the same reason once, with its photos)
    const byWhy = new Map();
    for (const x of out.look) { const k = reasonOf(x.r); if (!byWhy.has(k)) byWhy.set(k, []); byWhy.get(k).push(x); }
    groups = [
      ...[...byWhy.entries()].map(([why, l]) => ({ key: 'look', title: 'Needs a look', why: `${why}. Photo Hub tried 5 times.`, list: l, retry: true })),
      out.retry.length ? { key: 'retry', title: 'Trying again soon', why: `The last try failed - ${lowFirst(reasonOf(out.retry[0].r).replace(/\.$/, ''))}. Next try ${when(Math.min(...out.retry.map((x) => x.r.nextTryAt || Date.now())))}.`, list: out.retry, retry: true } : null,
      out.wait.length ? { key: 'wait', title: 'Waiting', why: waitWhy(st, webv), list: out.wait } : null,
      out.bigbg.length ? { key: 'bigbg', title: 'Big videos', why: `Videos over 95 MB go up in parts from the background backup${loadSettings().wifiOnly !== false ? ' on Wi-Fi' : ''}, a few minutes at a time - with Photo Hub closed too. They stay on the phone, untouched.`, list: out.bigbg } : null,
      out.bigv.length ? { key: 'bigv', title: 'Too big', why: runner.hasBackground() ? 'Over 16 GB - too big for the cloud. They stay on the phone, untouched.' : 'Videos over 95 MB can\'t go up from a browser - the Photo Hub app on your phone sends them. They stay where they are, untouched.', list: out.bigv } : null,
      out.fresh.length ? { key: 'fresh', title: 'Not looked at yet', why: webv ? 'Picked just now - Auto Backup or Back up now sends them.' : `New since the last backup pass. ${waitWhy(st, webv)}`, list: out.fresh } : null,
    ].filter(Boolean);
    box.innerHTML = groups.map((g, gi) => `<section class="card bc-group bc-${g.key}">
      <div class="card-head">${icons[g.key === 'look' ? 'info' : g.key === 'bigv' || g.key === 'bigbg' ? 'play' : 'cloud'] || icons.cloud}<h2>${esc(g.title)}</h2><span class="count">${formatCount(g.list.length)}</span></div>
      <p class="note">${esc(g.why)}</p>
      <div class="grid">${g.list.slice(0, SHOW).map((x, i) => `<button class="cell" data-g="${gi}" data-i="${i}" aria-label="${esc(x.it.name || 'photo')}"><img alt="">${x.it.type === 'video' ? `<span class="dur">${icons.play}</span>` : ''}</button>`).join('')}</div>
      ${g.list.length > SHOW ? `<p class="small-note">and ${formatCount(g.list.length - SHOW)} more</p>` : ''}
      ${g.retry && signed ? `<button class="ghost-btn" data-retry="${gi}">Try again now</button>` : ''}
    </section>`).join('') || (total ? `<div class="empty"><div class="ico">${icons.cloud}</div><b>Everything is backed up</b>Every photo ${webv ? 'you picked' : 'on this phone'} is safe in your cloud.</div>` : '');
    groups.forEach((g, gi) => g.list.slice(0, SHOW).forEach((x, i) => thumbnailUrl(x.it).then((url) => {
      const img = box.querySelector(`[data-g="${gi}"][data-i="${i}"] img`);
      if (alive && url && img) { img.src = url; img.classList.add('ready'); }
    }).catch(() => {})));
  }

  box.addEventListener('click', async (e) => {
    const c = e.target.closest('.cell[data-g]');
    if (c) { const g = groups[+c.dataset.g]; const flat = g.list.map((x) => x.it); openViewer(flat[+c.dataset.i], { items: () => flat }); return; }
    const rb = e.target.closest('[data-retry]');
    if (rb) {
      const g = groups[+rb.dataset.retry];
      rb.disabled = true; rb.textContent = 'Trying again...';
      const n = await runner.retry(g.list.map((x) => x.it.id));
      rb.textContent = n ? `${formatCount(n)} back in the queue` : 'Nothing to try again';
    }
  });
  let t = null;
  const off = runner.onStatus(() => { if (!t) t = setTimeout(() => { t = null; if (alive) draw().catch(() => null); }, 1500); });
  await draw().catch((e) => { big.textContent = `Could not read your photos: ${e.message || e}`; });
  return () => { alive = false; off(); clearTimeout(t); };
}
