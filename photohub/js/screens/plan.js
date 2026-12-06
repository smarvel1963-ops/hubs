// plan.js - C:\MarvelApps\photohub\www\js\screens\plan.js
// STORAGE & PLAN (#plan) - 11/27, Scott: "we also need button for storage use and prices monthly when it goes up if you go over your
// budgeted amounts make us make money on charge of what they pay vs what it cost us"; prices confirmed 11/27 ("Yes, use them").
//   - Space used in the cloud (every photo and video, counted a chunk at a time - /v1/usage) against your plan, with a meter.
//   - Notes on the way up: 80% full, 95% full, full (new backups will pause until you move up - nothing in the cloud is ever touched).
//   - Your plan, the plan that fits what you store, the next step up and its monthly price, and every price.
//   - The owner (Scott) also sees what his cloud costs us at Backblaze and, per plan, what we keep after Google Play and storage.
// Paying for a plan comes with Google Play subscriptions (Play Console products first); until then this page shows, it never charges.
// 12/06 Scott: "show vault size on Storage & Plan" - the Private Vault's files in the cloud are counted too (/v1/usage?part=vault) and
//   shown on their own line; they take space like any photo, so Space used, the meter and the plan that fits include them. A vault kept
//   only on this phone shows as that.

import { icons } from '../icons.js';
import { esc } from '../ui.js';
import * as account from '../lib/account.js';
import { isNative } from '../native/media-library.js';
import { cloudCall } from '../backup/cloud-target.js';
import { formatCount } from '../lib/timeline.js';
import { GB, PLANS, EXTRA, planFor, nextStep, storageCost, planMoney, warnLevel, sizeText, priceText, bytesText, COST_PER_TB } from '../lib/plans.js';

const KEY = 'photohub.usage';
const FRESH_MS = 6 * 3600 * 1000;   // a full count is kept 6 hours (Count again any time)
// 11/27 PLAY RULE (every Hub: the Play app never shows a price until Google Play's own subscriptions sell it - Play's payments policy;
// Photo Hub goes to Google's review next): in the phone app nobody but the owner sees a price or a plan offer - only the space used.
// The web version shows the plans. When Play subscriptions exist, PLAY_BILLING turns the prices on in the app too.
const PLAY_BILLING = false;
export const showPrices = (owner) => owner || !isNative() || PLAY_BILLING;

export function cachedUsage(uid) {
  try { const u = JSON.parse(localStorage.getItem(KEY) || 'null'); return u && u.uid === uid ? u : null; } catch (e) { return null; }
}
function saveUsage(u) { try { localStorage.setItem(KEY, JSON.stringify(u)); } catch (e) { /* storage full - counted again next time */ } }

/** Counts every photo and video in the cloud, a chunk at a time, then the Private Vault's files. onStep({ count, bytes }) after each
 *  photo chunk. Answers { uid, count, bytes (photos + videos), vault: { count, bytes } | null, at }. */
export async function countUsage(onStep) {
  const uid = (account.current() || {}).uid;   // review 12/06: one account for the whole count
  let count = 0, bytes = 0, next = '';
  for (let i = 0; i < 400; i++) {
    const r = await cloudCall(account, '/v1/usage' + (next ? '?cursor=' + encodeURIComponent(next) : ''));
    count += r.count || 0; bytes += r.bytes || 0; next = r.next || '';
    if (onStep) onStep({ count, bytes, done: false });   // the vault is counted next, so the total is not final yet
    if (!next) break;
  }
  const u = { uid, count, bytes, vault: await countVault(), at: Date.now() };
  if ((account.current() || {}).uid !== uid) throw new Error('You switched accounts while it was counting - tap Count again.');
  saveUsage(u);
  return u;
}

/** 12/06 the Private Vault's files in the cloud: { count, bytes }, or null when the cloud doesn't count them (yet) or didn't answer. */
async function countVault() {
  try {
    let count = 0, bytes = 0, next = '';
    for (let i = 0; i < 100; i++) {
      const r = await cloudCall(account, '/v1/usage?part=vault' + (next ? '&cursor=' + encodeURIComponent(next) : ''));
      if (r.part !== 'vault') return null;   // a cloud from before 12/06 answers with the photos again - never count those twice
      count += r.count || 0; bytes += r.bytes || 0; next = r.next || '';
      if (!next) return { count, bytes };
    }
  } catch (e) { /* the vault line waits for the next count */ }
  return null;
}

/** Space used: the photos and videos, plus the Private Vault's files when they were counted. */
export const usedBytes = (u) => (u ? (u.bytes || 0) + (u.vault ? u.vault.bytes || 0 : 0) : 0);

/** The vault on THIS phone (no code needed - only how many and how big): { count, bytes, bound } (bound = the account whose cloud
 *  keeps it, '' = none), or null when there is no vault here. */
async function phoneVault() {
  try {
    const vs = await import('../lib/vault-store.js');
    if (!(await vs.hasCode())) return null;
    const s = await vs.sizes();
    let bound = '';
    try { bound = (JSON.parse(localStorage.getItem(vs.LS_CLOUD) || 'null') || {}).uid || ''; } catch (e) { bound = ''; }
    return { ...s, bound };
  } catch (e) { return null; }
}

export async function render(root, params, ctx) {
  let alive = true;
  root.innerHTML = `<div class="screen plan">
    <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>Storage &amp; Plan</h1></div>
    <div id="pbody"><div class="loading">Looking at your cloud...</div></div>
  </div>`;
  root.querySelector('#back').addEventListener('click', () => (history.length > 1 ? history.back() : ctx.go('#storage')));
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) ctx.go(b.dataset.go); });
  const body = root.querySelector('#pbody');
  await account.init().catch(() => null);   // the sign-in may still be loading when the page opens
  if (!alive) return () => {};
  const me = account.current();
  if (!me) {
    body.innerHTML = `<section class="card"><p class="note">Sign in on the Cloud page to see your cloud storage and plan.</p>
      <button class="primary-btn" data-go="#storage">Go to Cloud</button></section>${showPrices(false) ? pricesCard(null, null) : ''}`;
    return () => { alive = false; };
  }

  let info = null;
  try { info = await cloudCall(account, '/v1/me'); } catch (e) { info = { error: e.message }; }
  if (!alive) return () => {};
  const plans = (info && info.plans) || PLANS, extra = (info && info.extra) || EXTRA;
  const plan = (info && info.plan) || { id: 'none', name: 'No plan yet', limitBytes: 0 };
  let u = cachedUsage(me.uid), local = null, busy = false;
  const paint = (counting) => {
    const photoBytes = u ? u.bytes : (info && info.bytes) || 0, n = u ? u.count : (info && info.photos) || 0;
    const vault = u && u.vault ? u.vault : null;   // 12/06 the vault's files in the cloud (null = not counted)
    const used = photoBytes + (vault ? vault.bytes : 0);
    const partial = !u && info && info.partial;
    const limit = plan.limitBytes || 0;
    const fits = planFor(used, plans, extra);
    const pct = limit ? (used >= limit ? 100 : Math.min(99, Math.floor((used / limit) * 100))) : 0;   // never "100%" until it is full
    const lvl = warnLevel(used, limit);
    const step = nextStep(plan.id === 'none' ? null : plan, plans, extra);
    const owner = plan.id === 'owner', money = showPrices(owner);
    body.innerHTML = `
      ${info && info.error ? `<section class="card"><p class="note">The cloud did not answer: ${esc(info.error)}</p></section>` : ''}
      <section class="card pl-use">
        <div class="card-head">${icons.cloud}<h2>Space used</h2></div>
        <div class="pl-big"><b>${bytesText(used)}${partial ? '+' : ''}</b><span>${limit ? `of ${sizeText(limit / GB)}` : owner ? 'no limit (owner)' : 'in your cloud'}</span></div>
        ${limit ? `<div class="pl-bar ${lvl >= 1 ? 'full' : lvl >= 0.95 ? 'red' : lvl >= 0.8 ? 'amber' : ''}" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div><p class="pl-pct">${pct}% full</p>` : ''}
        <div class="pl-split">
          <div><span>Photos and videos</span><b>${formatCount(n)}${partial ? '+' : ''} · ${bytesText(photoBytes)}${partial ? '+' : ''}</b></div>
          ${vaultLine(vault, local)}
        </div>
        <p class="note">${counting ? 'Counting everything...' : u ? `Counted ${ago(u.at)}.` : ''}</p>
        <button class="ghost-btn" id="recount" ${counting ? 'disabled' : ''}>${counting ? 'Counting...' : 'Count again'}</button>
      </section>
      ${lvl ? `<section class="card pl-warn ${lvl >= 1 ? 'full' : lvl >= 0.95 ? 'red' : 'amber'}">
        <b>${lvl >= 1 ? 'Your cloud is full' : `Your cloud is ${pct}% full`}</b>
        <p>${lvl >= 1 ? 'New backups pause until you move up - nothing already in your cloud is touched.' : 'You are close to your plan.'}
          ${money ? `Next: <b>${esc(step.name)}</b> (${sizeText(step.gb)}) for <b>${priceText(step.price)} a month</b>.` : ''}</p></section>` : ''}
      ${money ? `<section class="card">
        <div class="card-head">${icons.database}<h2>Your plan</h2></div>
        <p class="pl-plan"><b>${esc(plan.name)}</b>${plan.price ? ` - ${priceText(plan.price)} a month` : ''}</p>
        <p class="note">${owner ? `What you store would be <b>${esc(fits.name)}${fits.extra ? ` + ${sizeText(fits.extra * extra.gb)}` : ''}</b> (${priceText(fits.price)} a month) for a customer.`
          : plan.id === 'none' ? `What you store fits <b>${esc(fits.name)}${fits.extra ? ` + ${sizeText(fits.extra * extra.gb)}` : ''}</b> - ${priceText(fits.price)} a month.`
          : `Going over? The next step is <b>${esc(step.name)}</b> (${sizeText(step.gb)}) for ${priceText(step.price)} a month.`}</p>
      </section>
      ${pricesCard(plans, extra, fits)}` : ''}
      ${owner ? ownerCard(used, plans, extra) : ''}`;
    const rc = body.querySelector('#recount');
    if (rc) rc.addEventListener('click', () => count());
  };
  async function count() {
    busy = true; paint(true);
    try {
      u = await countUsage((s) => { if (alive) { const nb = body.querySelector('.pl-big b'); if (nb) nb.textContent = bytesText(s.bytes) + (s.done ? '' : '...'); } });
    } catch (e) { info = { ...(info || {}), error: e.message }; }
    busy = false;
    if (alive) paint(false);
  }
  paint(false);
  // counted by a version before 12/06 (no vault in it), or the cloud didn't count the vault 30+ min ago: count again
  const stale = !u || Date.now() - u.at > FRESH_MS || u.vault === undefined || (u.vault === null && Date.now() - u.at > 30 * 60 * 1000);
  if (stale) count();
  // the phone's own vault, read after the page shows (review 12/06: the page never waits on it). When this phone holds more than the
  // last count saw in a vault this account's cloud keeps, only the vault is counted again (one request) - never "not in your cloud"
  // for photos that went up since.
  phoneVault().then(async (l) => {
    if (!alive) return;
    local = l;
    if (!busy) paint(false);
    if (!stale && !busy && u && u.vault && l && l.bound === me.uid && l.count > u.vault.count) {
      const v = await countVault();
      if (!alive || busy || !v || (account.current() || {}).uid !== me.uid) return;
      u = { ...u, vault: v };
      saveUsage(u);
      paint(false);
    }
  });
  return () => { alive = false; };
}

// 12/06 the Private Vault's line: what is in the cloud (it counts in your space); else what is kept only on this phone; else empty.
function vaultLine(vault, local) {
  const amount = (x) => `${formatCount(x.count)} · ${bytesText(x.bytes)}`;
  if (vault && vault.count) {
    return `<div class="pl-vault"><span>Private Vault</span><b>${amount(vault)}</b>
      <small>Scrambled with your code - it counts in your space like any photo.</small></div>`;
  }
  if (local && local.count) {
    return `<div class="pl-vault"><span>Private Vault</span><b>${amount(local)}</b>
      <small>${vault ? 'Kept only on this phone - not in your cloud.' : 'On this phone.'}</small></div>`;
  }
  return vault || local ? '<div class="pl-vault"><span>Private Vault</span><b>Empty</b></div>' : '';
}

function pricesCard(plans, extra, fits) {
  plans = plans || PLANS; extra = extra || EXTRA;
  const row = (id) => `<div class="pl-row ${fits && fits.id === id && !fits.extra ? 'fit' : fits && fits.id === id && id === 'max' ? 'fit' : ''}">
      <b>${esc(plans[id].name)}</b><span>${sizeText(plans[id].gb)}</span><span>${priceText(plans[id].price)} / month</span>${fits && fits.id === id ? '<i>Fits you</i>' : ''}</div>`;
  return `<section class="card">
    <div class="card-head">${icons.sparkles}<h2>Plans</h2></div>
    <div class="pl-rows">${row('base')}${row('plus')}${row('max')}
      <div class="pl-row"><b>More</b><span>+${sizeText(extra.gb)}</span><span>+${priceText(extra.price)} / month each</span></div></div>
    <p class="note">Paid through Google Play when plans open in a coming update. You always see the new price and OK it before anything
      changes - never a surprise charge. Cancel any time; your photos stay readable.</p>
  </section>`;
}

// For the owner only: what the cloud costs Marvel Corp and what each plan keeps after Google Play and Backblaze, even when it is full.
function ownerCard(used, plans, extra) {
  const m = (id) => planMoney(plans[id].price, plans[id].gb);
  const line = (label, x) => `<div class="pl-row"><b>${label}</b><span>-${priceText(x.play)} Play, -${priceText(x.cost)} storage</span><span>${priceText(x.price)}</span><i class="keep">keep ${priceText(x.keep)}</i></div>`;
  const ex = planMoney(extra.price, extra.gb);
  return `<section class="card pl-owner">
    <div class="card-head">${icons.info}<h2>Owner: what it costs us</h2></div>
    <p class="note">Backblaze charges ${priceText(COST_PER_TB)} per TB a month. Your ${bytesText(used)} costs about <b>${priceText(storageCost(used))} a month</b>.</p>
    <p class="note">Each plan when the customer fills it completely (most don't):</p>
    <div class="pl-rows">${line('Base', m('base'))}${line('Plus', m('plus'))}${line('Max', m('max'))}${line('+500 GB', ex)}</div>
    <p class="note">Cloudflare is free today; its $5 a month plan covers every customer once they start.</p>
  </section>`;
}

function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}
