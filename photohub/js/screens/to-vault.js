// to-vault.js - C:\MarvelApps\photohub\www\js\screens\to-vault.js
// PRIVATE VAULT, THE ONE WAY IN (0.34.0, Scott 12/16: "in alot of places you can choose new alblum but vault is not on list"). Every place
// where you pick an album for a photo shows the Private Vault too, and they all use this file: vaultRow() draws the line, toVault() takes the
// photos there. Before, the line was left out for photos kept only in the cloud, which is most of a big library. Now it is always there:
//   - a photo on this phone (or picked here) goes in as before
//   - a photo kept only in your cloud is fetched from there while it is locked (native/media-library.js fileForVault)
//   - what can't go in (a small copy that is not backed up) is told when you tap it, never hidden
// The vault itself is as it was: it asks for the code or the fingerprint, and the photo you sent stays where it is until you delete it there.
// tests/album-pickers.test.js fails when a screen offers "New album" without this.

import { icons } from '../icons.js';
import { hasFullFile } from '../native/media-library.js';
import { shaOf } from '../lib/album-sync.js';
import * as account from '../lib/account.js';
import { noteSend } from '../lib/send-use.js';
import { letIn } from './vault.js';

const inCloud = (it) => !!(shaOf(it) && account.available() && account.current());
/** Can this one go in right now? */
export const canVault = (it) => !!it && (hasFullFile(it) || inCloud(it));

/** The line for a list of places. Some of them can't go in = "(2 of 3)"; none can = still there, a tap says why. */
export function vaultRow(items, { cls = 'sm-row', role = ' role="menuitem"' } = {}) {
  const n = items.filter(canVault).length;
  return `<button class="${cls}"${role} data-vault>${icons.lock}<span>Private Vault${n && n < items.length ? ` (${n} of ${items.length})` : ''}</span></button>`;
}

function say(text) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 4200);
}

/** Takes these photos to the vault. before(going) = just before it opens (close a viewer, stop picking). locked(went) = later, when the code was
 *  given: the ones that are really locked in. -> the ones that are on their way; none = it said why. */
export function toVault(items, { before = null, locked = null } = {}) {
  const all = (items || []).filter(Boolean), going = all.filter(canVault), one = all.length === 1;
  if (!going.length) {
    say(all.some((it) => it.cloud) ? `Sign in on the Cloud page first: ${one ? 'this one is' : 'these are'} kept only in your cloud`
      : `Only a small copy is here. Pick ${one ? 'it' : 'them'} again first, then ${one ? 'it' : 'they'} can go in the vault`);
    return going;
  }
  noteSend('vault');
  const not = all.filter((it) => !canVault(it));
  letIn(going, { out: not.filter((it) => it.cloud), small: not.filter((it) => !it.cloud), locked });
  if (before) before(going);
  location.hash = '#vault';
  return going;
}
