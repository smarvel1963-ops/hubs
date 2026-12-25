// back.js - C:\MarvelApps\photohub\www\js\lib\back.js
// THE PHONE'S BACK BUTTON (0.18.0 - Testers Community 12/03: "Back on the first screen asking before it leaves"). Before, Back closed Photo
// Hub from any screen. MainActivity hands every Back press to window.phBack():
//   1. something on top closes first: the list of our apps, the tour, the Marvel Bar, a sheet, the Send to menu, Fix, full screen, an open photo
//   2. picking photos: stops picking
//   3. another screen: the one you came from; from Gallery / Albums / Cloud / More: Home
//   4. Home: "Leave Photo Hub?" - Back again there means Stay
// 0.35.0 the window another app opened to pick a photo (lib/attach.js): its first screen is the photos, Albums goes back there, and Back on
// the photos closes the window with nothing picked (no question - the app that asked is right behind it). Picking stays on there.

import { openSheet } from '../ui.js';
import { hasBackground, busy } from '../backup/runner.js';
import { leaveApp } from '../native/shell.js';
import * as going from './going.js';
import * as tour from './tour.js';
import { leaveFull } from './player.js';

let HOME = '#home', ROOTS = ['#home', '#gallery', '#albums', '#storage', '#more'], leave = null;   // 0.35.0 other ones while picking for another app
let trail = ['#home'];   // the screens on the way here, Home first

const here = () => location.hash || HOME;
/** app.js calls this on every screen change. */
export function moved() {
  const h = here();
  if (h === HOME) trail = [HOME];
  else if (trail[trail.length - 2] === h) trail.pop();      // went back to the one before
  else if (trail[trail.length - 1] !== h) trail.push(h);
  if (trail.length > 60) trail.splice(1, 20);
}
/** 0.36.0 (review): the screen was swapped with history.replaceState (no hashchange) - this one takes the last one's place on the trail. */
export function replaced() {
  const h = here();
  if (h === HOME) { trail = [HOME]; return; }
  if (trail.length < 2) { trail.push(h); return; }   // Home stays first
  if (trail[trail.length - 2] === h) trail.pop(); else trail[trail.length - 1] = h;
}

// what can be on top, and how each one closes (its own Close / a tap beside it, so it answers "nothing picked" as usual)
const LAYERS = [
  ['#mbPanel:not(.hidden)', () => window.MarvelBar.close()],   // 0.28.0
  ['.sheet-backdrop', (n) => n.click()],
  ['.send-back', (n) => n.click()],
  ['.slideshow', (n) => n.querySelector('[data-x]')?.click()],   // 0.25.0
  ['.fixer', (n) => (n.querySelector('[data-cropok]') || n.querySelector('[data-x]'))?.click()],   // 0.23.0 Back while cropping = done cropping
  ['.viewer.vfull', () => leaveFull()],   // 0.30.0 a video: out of full screen first, then back to the photos
  ['.viewer', (n) => n.querySelector('#vclose, #vx')?.click()],
];

/** One Back press. Always handled here (true). */
export function press(go) {
  if (window.appSend && window.appSend.isOpen()) { window.appSend.close(); return true; }   // 0.33.0 it lies over everything
  if (tour.isOpen()) { tour.back(); return true; }
  const top = [...document.body.children].reverse().find((n) => LAYERS.some(([s]) => n.matches(s)));   // opened last = on top
  if (top) { LAYERS.find(([s]) => top.matches(s))[1](top); return true; }
  const picking = leave ? null : [...document.querySelectorAll('.selbar:not([hidden]) #selX, .selbar:not([hidden]) #fdone, .selbar:not([hidden]) #ffdone')][0];   // 0.35.0 for another app picking never stops; 0.36.0 picked folders too
  if (picking) { picking.click(); return true; }
  const h = here();
  if (h !== HOME) {
    go(ROOTS.includes(h) ? HOME : trail[trail.length - 1] === h && trail.length > 1 ? trail[trail.length - 2] : HOME);
    return true;
  }
  if (leave) { leave(); return true; }   // 0.35.0 back to the app that asked, nothing picked
  openSheet({
    icon: 'home', title: 'Leave Photo Hub?',
    body: going.words() ? going.words() : !busy() ? 'Your photos stay just as they are.'
      : hasBackground() ? 'A backup is running. If you leave, it picks up again by itself in the background.' : 'A backup is running. It stops if you leave and goes on the next time you open Photo Hub.',
    actions: [{ label: 'Stay', primary: true }, { label: 'Leave', onClick: () => leaveApp() }],
  });
  return true;
}

/** opt (0.35.0, the window another app opened): { home, roots, leave } */
export function start(go, opt = null) {
  if (opt && opt.home) { HOME = opt.home; ROOTS = [HOME, ...(opt.roots || [])]; leave = opt.leave || null; trail = [HOME]; }
  moved();
  window.addEventListener('hashchange', moved);
  globalThis.phBack = () => { try { return press(go); } catch (e) { return false; } };   // false: the phone does its usual (MainActivity)
}
