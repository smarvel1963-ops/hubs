// vault-guard.js - C:\MarvelApps\photohub\www\js\native\vault-guard.js
// JS side of the Private Vault's fingerprint + hidden-from-recent-apps (android/.../VaultGuardPlugin.java) - 12/06, Scott: "Vault
// fingerprint first". The phone app only: the web version has no fingerprint here (available() is false) and the vault works with the
// code as before. lib/vault-bio.js decides when to use it; this file only talks to the phone.

import { isNative } from './media-library.js';

const cap = () => globalThis.Capacitor;
function plugin() {
  const c = cap();
  return isNative() && c && typeof c.isPluginAvailable === 'function' && c.isPluginAvailable('VaultGuard') ? c.registerPlugin('VaultGuard') : null;
}

/** true when this phone app has the vault fingerprint (0.12.3+). */
export const available = () => !!plugin();

/** { fingerprint: 'ready' | 'none' | 'nohw' | 'unavailable' | 'app' (no fingerprint in this version), saved: bool } */
export async function status() {
  const p = plugin();
  if (!p) return { fingerprint: 'app', saved: false };
  try { return await p.status(); } catch (e) { return { fingerprint: 'unavailable', saved: false }; }
}

// Capacitor hands a reject's code as e.code
const why = (e) => String((e && e.code) || 'ERROR').toLowerCase();

/** The phone asks for a fingerprint, then keeps the code locked with it. -> 'ok' | 'canceled' | 'none' | 'error' */
export async function save(code) {
  const p = plugin();
  if (!p) return 'error';
  try { await p.save({ code: String(code) }); return 'ok'; } catch (e) { return why(e); }
}

/** The phone asks for a fingerprint and gives the kept code back. -> { code } or { error: 'canceled' | 'none' | 'changed' | 'lockout' | 'error' } */
export async function open() {
  const p = plugin();
  if (!p) return { error: 'none' };
  try {
    const r = await p.open();
    return r && r.code ? { code: String(r.code) } : { error: 'error' };
  } catch (e) { return { error: why(e) }; }
}

/** The kept code and its key are deleted. */
export async function forget() {
  const p = plugin();
  if (p) { try { await p.forget(); } catch (e) { /* nothing kept */ } }
}

/** While the vault screen shows: the recent-apps picture is blank and screenshots are refused (Android FLAG_SECURE). */
export function secure(on) {
  const p = plugin();
  if (p) p.secure({ on: !!on }).catch(() => { /* the window is gone */ });
}
