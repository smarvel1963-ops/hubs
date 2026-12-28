// to-vault.js - C:\MarvelApps\photohub\www\js\screens\to-vault.js
// PRIVATE VAULT, THE ONE WAY IN (0.34.0, Scott 12/16: "in alot of places you can choose new alblum but vault is not on list"). Every place
// where you pick an album for a photo shows the Private Vault too, and they all use this file: vaultRow() draws the line, toVault() takes the
// photos there. Before, the line was left out for photos kept only in the cloud, which is most of a big library. Now it is always there:
//   - a photo on this phone (or picked here) goes in as before
//   - a photo kept only in your cloud is fetched from there while it is locked (native/media-library.js fileForVault)
//   - what can't go in (a small copy that is not backed up) is told when you tap it, never hidden
// The vault itself is as it was: it asks for the code or the fingerprint, and the photo you sent stays where it is until you delete it there.
// tests/album-pickers.test.js fails when a screen offers "New album" without this.
// 0.36.0 YOU STAY WHERE YOU ARE (Scott 12/24: "Photo app when you send to vault and you unlock it should just pan pictures not open vault
// every time"): a vault that has its code is no longer opened. Locked, it asks for the code (or the fingerprint) over the photo; open, it
// asks nothing. The photos are locked in while you keep going (an open photo moves on to the next one), and a short note says when they are
// in. Cancel = nothing is sent. Only the first time - no code yet, or a new phone whose vault is in your cloud - still opens the vault.

import { icons } from '../icons.js';
import { hasFullFile } from '../native/media-library.js';
import { shaOf } from '../lib/album-sync.js';
import * as account from '../lib/account.js';
import { noteSend } from '../lib/send-use.js';
import * as vs from '../lib/vault-store.js';
import { letIn, askCode, lockInNow } from './vault.js';

const inCloud = (it) => !!(shaOf(it) && account.available() && account.current());
/** Can this one go in right now? */
export const canVault = (it) => !!it && (hasFullFile(it) || inCloud(it));

/** The line for a list of places. Some of them can't go in = "(2 of 3)"; none can = still there, a tap says why. */
export function vaultRow(items, { cls = 'sm-row', role = ' role="menuitem"' } = {}) {
  const n = items.filter(canVault).length;
  return `<button class="${cls}"${role} data-vault>${icons.lock}<span>Private Vault${n && n < items.length ? ` (${n} of ${items.length})` : ''}</span></button>`;
}

function say(text, ms = 4200) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

/** Takes these photos to the vault. sent(going) = they are on their way and you stay here (0.36.0: move on to the next photo, stop picking).
 *  before(going) = only the first time, just before the vault opens to set its code (close a viewer, stop picking). locked(went) = later:
 *  the ones that are really locked in. -> (a promise of) the ones that are on their way; none = it said why, or Cancel on the code. */
const onWay = new Set();   // 0.36.0 review: photos between the tap and the vault - a second quick tap does not send them again
export async function toVault(items, { before = null, sent = null, locked = null, already = null } = {}) {
  const all = (items || []).filter(Boolean), going = all.filter(canVault), one = all.length === 1;
  if (!going.length) {
    say(all.some((it) => it.cloud) ? `Sign in on the Cloud page first: ${one ? 'this one is' : 'these are'} kept only in your cloud`
      : `Only a small copy is here. Pick ${one ? 'it' : 'them'} again first, then ${one ? 'it' : 'they'} can go in the vault`);
    return going;
  }
  const not = all.filter((it) => !canVault(it)), left = { out: not.filter((it) => it.cloud), small: not.filter((it) => !it.cloud) };
  const fresh = already ? going.filter((it) => { try { return !already(it); } catch (e) { return true; } }) : going;   // review 2: locked in already (an open photo knows)
  if (!fresh.length) { say('Already in your vault', 2600); return []; }
  const mine = fresh.filter((it) => !onWay.has(String(it.id)));
  if (!mine.length) { say(going.length === 1 ? 'Already on its way into your vault' : 'Already on their way into your vault', 2600); return []; }
  const keys = mine.map((it) => String(it.id));
  for (const k of keys) onWay.add(k);   // before the first wait, so a tap that comes meanwhile sees them
  const free = (ids = keys) => { for (const k of ids) onWay.delete(String(k)); };
  let has = vs.isOpen();
  if (!has) try { has = await vs.hasCode(); } catch (e) { has = false; }
  if (has) {   // 0.36.0 the code (only if locked), then they go in and you stay
    if (!(await askCode(mine.length))) { free(); return []; }   // Cancel: nothing is sent
    noteSend('vault');
    letIn(mine, { ...left,
      locked: (went) => { free(went.map((x) => x.id)); say(went.length === 1 && one ? 'Locked in your vault' : `${went.length} locked in your vault`, 2600); if (locked) locked(went); },
      missed: (ids) => free(ids) });   // not in (no internet, too big...): the vault's "Not everything went in" says why, and it can be sent again
    lockInNow().catch(() => { /* what did not go in is told by the vault */ });
    // 0.39.1 a big video takes a while (it goes in a piece at a time): say so now, not only when it is in
    if (mine.some((it) => Number(it.size) > vs.IN_PARTS)) say(`${one ? 'A big video' : 'Big videos'}: locked into your vault while you keep going. It can take a few minutes - a note says when ${one ? 'it is' : 'they are'} in.`, 6500);
    if (sent) try { sent(mine); } catch (e) { /* the screen's own step: never in the way of the vault */ }
    return mine;
  }
  free();   // the first time: the vault opens to set its code (or to bring it from your cloud), and they go in there
  noteSend('vault');
  letIn(going, { ...left, locked });
  if (before) before(going);
  location.hash = '#vault';
  return going;
}
