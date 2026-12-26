// more.js - C:\MarvelApps\photohub\www\js\screens\more.js
// More: photo access status (and a way to turn it on), Cloud Backup (with Google sign-in), the privacy policy, and what this build is.
// 11/23 (Play closed test, Scott: "Yes, start closed test"): the old "Sign in - Later" row and the "uploads nothing" note were out of
// date since Cloud Backup (0.3.0); the privacy policy is linked here and from the Cloud page.
// 0.17.0 (Scott 12/11 "Yes, build them", from his 11/25 design): Look - Bright (the default) or Night (dark with glowing blue edges),
// kept on this phone (lib/look.js). 0.37.1 (Scott 12/25 "Yes, both"): Phone (the default - light or dark as the phone is set), Midnight or Bright.
// 0.33.0 the last row: Send an app to someone, the list of all our apps (Scott 12/16: "a list of all our apps to be able to send to someopne
// else is requirement for all apps"). lib/appsend.js fills it, the same file as in every app. data-store: inside the Google Play app each app
// goes out with its own page.

import { icons } from '../icons.js';
import { askForPhotoAccess, openSheet } from '../ui.js';
import { canRead, isNative } from '../native/media-library.js';
import * as updates from '../lib/updates.js';
import * as look from '../lib/look.js';
import * as tour from '../lib/tour.js';
import * as shell from '../native/shell.js';
import { note } from './photos.js';

export const PRIVACY_URL = 'https://smarvel1963-ops.github.io/hubs/photohub/privacy.html';

const ACCESS_TEXT = {
  granted: 'Allowed - Photo Hub can read your photos and videos',
  limited: 'Only the photos you picked - tap to choose more',
  prompt: 'Not asked yet - tap to allow',
  denied: 'Turned off - tap to open Settings',
  unavailable: 'Only in the Android app',
  unknown: 'Checking...',
};

/** 0.18.0 Send feedback (More + Help): the email app, or the address when there is none. */
export async function feedback(version) {
  if (await shell.sendFeedback(version)) return;
  openSheet({ icon: 'mail', title: 'Send feedback', body: `There is no email app on this phone. Write to ${shell.CONTACT} from any email - tell us it is about Photo Hub ${version}.` });
}

export async function render(root, params, ctx) {
  const st = ctx.access.state || 'unknown';
  root.innerHTML = `<div class="screen">
    <div class="subbar"><h1>More</h1></div>
    <button class="row" id="access"><span class="ico">${icons.image}</span>
      <span class="txt"><b>Photo access</b><span>${ACCESS_TEXT[st] || st}</span></span>
      ${canRead(ctx.access) && st === 'granted' ? '<span class="badge ok">On</span>' : icons.chevron}</button>
    <button class="row" data-go="#storage"><span class="ico">${icons.cloudUp}</span>
      <span class="txt"><b>Cloud Backup</b><span>Google sign-in, backup settings and storage</span></span>${icons.chevron}</button>
    <button class="row" data-go="#backup"><span class="ico">${icons.cloud}</span>
      <span class="txt"><b>Backup Center</b><span>What is backed up, what is waiting and why</span></span>${icons.chevron}</button>
    <button class="row" data-go="#restore"><span class="ico">${icons.phone}</span>
      <span class="txt"><b>Get My Photos Back</b><span>Everything or one album, from your cloud</span></span>${icons.chevron}</button>
    <button class="row" data-go="#plan"><span class="ico">${icons.database}</span>
      <span class="txt"><b>Storage &amp; Plan</b><span>${isNative() ? 'Space used in your cloud' : 'Space used in your cloud and monthly prices'}</span></span>${icons.chevron}</button>
    <div class="row look-row"><span class="ico">${icons.moon}</span>
      <span class="txt"><b>Look</b><span>Phone: dark or light, the same as your phone's setting. Or keep one: Midnight is dark, Bright is light.</span></span></div>
    <div class="seg look-seg" id="lookSeg" role="group" aria-label="Look">${look.LOOKS.map((l) => `<button data-look="${l.id}" class="${look.pick() === l.id ? 'on' : ''}" aria-pressed="${look.pick() === l.id}">${icons[l.icon]}<span>${l.label}</span></button>`).join('')}</div>
    <div class="section-title">Help and sharing</div>
    <button class="row" id="tour"><span class="ico">${icons.play}</span>
      <span class="txt"><b>How Photo Hub works</b><span>A quick tour, 4 cards</span></span>${icons.chevron}</button>
    <button class="row" data-go="#help"><span class="ico">${icons.help}</span>
      <span class="txt"><b>Help</b><span>Short answers to common questions</span></span>${icons.chevron}</button>
    <button class="row" id="feedback"><span class="ico">${icons.mail}</span>
      <span class="txt"><b>Send feedback</b><span>Ask a question or tell us what to fix</span></span>${icons.chevron}</button>
    <button class="row" id="shareapp"><span class="ico">${icons.share}</span>
      <span class="txt"><b>Share this app</b><span>Send a friend the link</span></span>${icons.chevron}</button>
    ${shell.canRate() ? `<button class="row" id="rate"><span class="ico">${icons.star}</span>
      <span class="txt"><b>Rate this app</b><span>On Google Play</span></span>${icons.chevron}</button>` : ''}
    <div class="section-title">About</div>
    <button class="row" id="privacy"><span class="ico">${icons.lock}</span>
      <span class="txt"><b>Privacy policy</b><span>What stays on your phone and what doesn't</span></span>${icons.chevron}</button>
    <button class="row" id="about"><span class="ico">${icons.info}</span>
      <span class="txt"><b>About this build</b><span>Photo Hub ${ctx.version}</span></span>${icons.chevron}</button>
    ${updates.canCheck() ? `<button class="row" id="updcheck"><span class="ico">${icons.sparkles}</span>
      <span class="txt"><b>${updates.updateReady() ? 'Update now' : 'Check for updates'}</b><span>Version ${ctx.version}${updates.updateReady() ? ` - ${updates.updateReady()} is ready` : ''}</span></span>${icons.chevron}</button>` : ''}
    <div data-appsend="photohub"${isNative() ? ' data-store="1"' : ''}></div>
    <p class="note">Photo Hub by Marvel Corp. Your photos stay on your phone unless you turn on Cloud Backup or link your own PC.
      Photo Hub never deletes a photo on its own - only ones you choose to clean up, and Android asks you first.</p>
  </div>`;

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.look) {   // 0.37.1 Phone / Midnight / Bright - shows at once, no reload
      const now = look.set(b.dataset.look);
      for (const x of root.querySelectorAll('#lookSeg [data-look]')) { x.classList.toggle('on', x.dataset.look === now); x.setAttribute('aria-pressed', String(x.dataset.look === now)); }
      return;
    }
    if (b.id === 'access') {
      if (st === 'granted' || st === 'unavailable') return;
      const a = await askForPhotoAccess(ctx.access);
      ctx.setAccess(a);
      ctx.rerender();
    } else if (b.id === 'updcheck') {   // 11/25 like a Hub's Settings: Check for updates / Update now
      if (updates.updateReady()) updates.update();
      else { await updates.checkFromMenu(); if (root.isConnected && !document.querySelector('.sheet-backdrop, .viewer, .as-dlg')) ctx.rerender(); }   // Google Play may take a while: not over another page
    } else if (b.id === 'tour') tour.open();
    else if (b.id === 'feedback') feedback(ctx.version);
    else if (b.id === 'shareapp') {
      const r = await shell.shareApp();
      if (r === 'copied') note('Link copied - paste it in a text or an email');
      else if (r === 'failed') openSheet({ icon: 'share', title: 'Share Photo Hub', body: `Send your friend this link: ${shell.APP_URL}` });
    } else if (b.id === 'rate') {
      if (!(await shell.rateApp())) note('Could not open Google Play - try again');
    } else if (b.id === 'privacy') {
      window.open(isNative() ? PRIVACY_URL : './privacy.html', '_blank', 'noopener');
    } else if (b.id === 'about') {
      openSheet({
        icon: 'info',
        title: 'Photo Hub',
        body: `Version ${ctx.version}. By Marvel Corp. Town names in Places come from GeoNames (geonames.org), shared under CC BY 4.0.`,
        list: [
          // 11/25: was "read only - never changes, moves or deletes a photo" - no longer true since Free Up Phone Space + Duplicate Cleanup (0.7.6)
          'Your library: Photo Hub never changes a photo. It removes one only when you choose it in Free Up Phone Space or Duplicate Cleanup - Android asks you too, and it waits in your phone\'s trash for about 30 days.',
          'Cloud Backup (optional, Google sign-in): private, encrypted copies in the United States. Invite-only during testing.',
          'Albums, tags, Places, the Private Vault and hearts are kept on your phone.',
        ],
      });
    } else if (b.dataset.go) ctx.go(b.dataset.go);
  });
  return null;
}
