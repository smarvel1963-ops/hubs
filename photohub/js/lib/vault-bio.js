// vault-bio.js - C:\MarvelApps\photohub\www\js\lib\vault-bio.js
// 12/06 OPEN THE PRIVATE VAULT WITH YOUR FINGERPRINT (Scott: "Vault fingerprint first"). Phone app only.
// Turned on after the code is typed: the phone keeps the code locked with the fingerprint (native/vault-guard.js - Android's Keystore,
// a key that works only right after a strong fingerprint). Opening asks the phone for the fingerprint, gets the code back and opens the
// vault with it exactly as if it had been typed, so everything that follows a typed code (the cloud copy too) works the same.
// A vault erased ("Forgot your code") forgets it. A vault that took another code (moved into the one in your cloud) turns it off until the
// new code is typed and it is turned on again; one that moved into a cloud vault with the SAME code keeps it (review 12/06: on does not
// depend on the lock - the kept code is checked against the vault every time it opens).
// The code still works every time. A fingerprint never counts toward the wrong-code wait.

import * as vg from '../native/vault-guard.js';
import * as vs from './vault-store.js';

export const LS_BIO = 'photohub.vault.bio';        // { lock: <the vault lock it was turned on for> } while it is on
export const LS_ASKED = 'photohub.vault.bioAsked';  // '1' = "Not now" was tapped - the open vault still has Turn on
export const LS_WAS = 'photohub.vault.bioWas';      // '1' = it turned ITSELF off (fingerprints or the code changed) - ask again once
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
const hex = (u8) => Array.from(u8 || [], (b) => b.toString(16).padStart(2, '0')).join('');

/** The vault's lock as a short id ('' = no vault) - vault.js compares it around a join. */
export async function lockId() { const m = await vs.lockMeta().catch(() => null); return m && m.salt ? hex(m.salt) : ''; }
function noted() { try { return JSON.parse(lsGet(LS_BIO) || 'null'); } catch (e) { return null; } }

/** { phone: 'ready' | 'none' | 'nohw' | 'unavailable' | 'app', on: bool (turned on and kept on the phone), was: bool (it was on and went
 *  off by itself - ask again once) } */
export async function state() {
  if (!vg.available()) return { phone: 'app', on: false, was: false };
  const st = await vg.status();
  const n = noted();
  const on = !!(n && st.saved && st.fingerprint === 'ready');
  return { phone: st.fingerprint, on, was: !on && (!!n || lsGet(LS_WAS) === '1') };
}

/** After a typed code: ask "Open with your fingerprint?" - once (Not now = never again; one that turned itself off asks again once). */
export async function shouldOffer() {
  const s = await state();
  return s.phone === 'ready' && !s.on && (s.was || lsGet(LS_ASKED) !== '1');
}
export function notNow() { lsSet(LS_ASKED, '1'); lsSet(LS_WAS, null); lsSet(LS_BIO, null); vg.forget(); }   // nothing stays kept

/** code = the vault's code, just checked. The phone asks for the fingerprint. -> 'ok' | 'canceled' | 'none' | 'error' */
export async function turnOn(code) {
  const id = await lockId();
  if (!id) return 'error';
  const k = await vs.keyFor(code, await vs.lockMeta());   // never keep a code that does not open this vault
  if (!k) return 'error';
  const r = await vg.save(code);
  if (r === 'ok') { lsSet(LS_BIO, JSON.stringify({ lock: id })); lsSet(LS_ASKED, null); lsSet(LS_WAS, null); }
  return r;
}

/** self = it turned itself off (fingerprints / the code changed), so the next typed code asks to turn it on again. */
export async function turnOff(self = false) { lsSet(LS_BIO, null); lsSet(LS_WAS, self ? '1' : null); await vg.forget(); }

/** The vault is gone (Forgot your code / erased on another phone): forget the kept code. */
export function forgetAll() { lsSet(LS_BIO, null); lsSet(LS_ASKED, null); lsSet(LS_WAS, null); vg.forget(); }

/** Opens the vault with the fingerprint. -> { ok: true, code } | { ok: false, why: 'canceled' | 'changed' | 'code_changed' | 'lockout' |
 *  'none' | 'error' | 'off' } - on 'changed' / 'code_changed' / 'none' it has turned itself off (the code opens it; Turn on again after). */
export async function open() {
  const s = await state();
  if (!s.on) return { ok: false, why: 'off' };
  const r = await vg.open();
  if (r.error) {
    if (r.error === 'changed' || r.error === 'none') await turnOff(true);
    return { ok: false, why: r.error };
  }
  if (await vs.unlockKnown(r.code)) {
    const id = await lockId();
    if (id && (noted() || {}).lock !== id) lsSet(LS_BIO, JSON.stringify({ lock: id }));   // the same code under a new lock: note the new one
    return { ok: true, code: r.code };
  }
  await turnOff(true);   // the kept code no longer opens this vault (it took another code) - type the new one
  return { ok: false, why: 'code_changed' };
}

/** The recent-apps picture of the vault screen stays blank (phone app). */
export const secure = (on) => vg.secure(on);
