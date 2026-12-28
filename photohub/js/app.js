// app.js - C:\MarvelApps\photohub\www\js\app.js
// Photo Hub app shell: hash router, bottom bar (Home / Gallery / Albums / Cloud / More), shared photo-access state.
// Routes: #home  #gallery  #memories  #albums  #videos  #more  #storage  #places  #trips  #vault  #alerts  #cleanup  #copies  #review  #events  #backup
//         #folders?p=<path> (11/28 Folders - the same as the PC's D:\PhotoHub\Folders, both ways)
//         #photos?type=all|image|video&bucket=..&fav=1&title=..
// 11/24 (Scott: "Start with steps 1 + 2"): the old Tools page is gone - nothing linked to it and it called built things "Later".
// 11/25 (plan steps 4-6): #alerts (Notifications, the bell), #cleanup (Free Up Phone Space), #copies (Duplicate Cleanup), #events.
// A tapped phone notification opens the screen it names (native/alerts.js takeGo).
// 0.17.0 NEW LOOK (Scott 12/11 "Yes, build them", from his 11/25 design): a big round + in the middle of the bottom bar opens Add photos
// (the same ask as Home's "Pick more photos" / "See your photos here"); all five tabs stay. The Night look is picked on More (lib/look.js).
// 0.35.0 (Scott 12/17: "Photo app need to be default when people attach photos to other apps"): when ANOTHER APP asks for a photo, Android
// opens Photo Hub in its own window (PickActivity) and this file starts the small version: Photos, Albums and Cancel at the bottom, every
// photo grid picks for that app (lib/attach.js). Nothing else runs in that window - no backup, no reading, no updates, no tour.

import { icons } from './icons.js';
import { getAccess, canRead, isNative } from './native/media-library.js';
import { askForPhotoAccess, askText, openSheet, toast } from './ui.js';
import { createAlbum } from './lib/mine.js';
import * as look from './lib/look.js';
import * as home from './screens/home.js';
import * as photos from './screens/photos.js';
import * as albums from './screens/albums.js';
import * as storage from './screens/storage.js';
import * as more from './screens/more.js';
import * as planScreen from './screens/plan.js';   // 11/27 Storage & Plan (Scott: storage use + monthly prices)
import * as vault from './screens/vault.js';
import * as gallery from './screens/gallery.js';
import * as memories from './screens/memories.js';
import * as placesScreen from './screens/places.js';
import * as tripsScreen from './screens/trips.js';
import * as alertsScreen from './screens/alerts.js';
import * as cleanupScreen from './screens/cleanup.js';
import * as copiesScreen from './screens/copies.js';
import * as reviewScreen from './screens/review.js';   // 0.15.0 Clean Up lists
import * as eventsScreen from './screens/events.js';
import * as petsScreen from './screens/pets.js';
import * as peopleScreen from './screens/people.js';   // 0.14.0 People (phone app, consent first)
import * as personScreen from './screens/person.js';
import * as sortScreen from './screens/sort.js';
import * as storyScreen from './screens/story.js';   // 0.26.0 Life Story
import * as pairsScreen from './screens/pairs.js';   // 0.25.0 before & after
import * as alikeScreen from './screens/alike.js';   // 0.24.0 photos like this one, name it once
import * as organizeScreen from './screens/organize.js';   // 0.20.0 the Organizer
import * as papersScreen from './screens/papers.js';   // 0.21.0 Papers & Files
import * as labScreen from './screens/lab.js';         // 0.29.0 Restore Lab
import * as labPhone from './native/lab.js';
import * as fillScreen from './screens/fill.js';           // 0.20.0 an album that fills itself
import * as fill from './lib/fill.js';
import * as inboxScreen from './screens/inbox.js';
import * as foldersScreen from './screens/folders.js';   // 11/28 Folders - the same as the PC's D: drive, both ways
import * as backupScreen from './screens/backup.js';     // 12/05 Backup Center (Scott: "Yes, build them")
import * as restoreScreen from './screens/restore.js';   // 12/05 Get My Photos Back (same yes)
import * as alerts from './native/alerts.js';
import * as runner from './backup/runner.js';
import * as updates from './lib/updates.js';
import * as going from './lib/going.js';
import * as cloudImages from './lib/cloud-images.js';
import * as cloudRead from './lib/cloud-read.js';       // 0.19.0 the phone reads cloud-only photos too
import * as viewed from './lib/viewed.js';
import * as back from './lib/back.js';                 // 0.18.0 the phone's Back button
import * as tour from './lib/tour.js';
import * as bar from './lib/bar.js';                   // 0.28.0 the Marvel Bar
import { sendFeedback, giveShare } from './native/shell.js';
import * as helpScreen from './screens/help.js';       // 0.18.0 Help (Testers Community)
import * as attach from './lib/attach.js';             // 0.35.0 picking photos for another app
import * as attachPhone from './native/attach.js';

export const APP_VERSION = '0.39.1';   // 0.39.1 big videos into the Private Vault, any size, a piece at a time (lib/vault-store.js addParts, native/media-library.js fileForVault, lib/cloud-images.js cloudStream, lib/sha256-stream.js); 0.39.0 Rename a photo or video, everywhere (lib/rename.js, lib/names.js, native/rename.js + RenamePlugin, the cloud's /v1/names, the PC helper); 0.38.2 Fix for a video that is only in the cloud (phone app: screens/fix-video.js, native/video-fix.js, VideoFixPlugin); 0.38.1 the Marvel Corp update shield on the Update bar (lib/updates.js); 0.38.0 big videos go up in parts from the background backup, so they move too (backup/runner.js, android BackupCore); 0.37.1 the look follows the phone (Phone / Midnight / Bright, lib/look.js); 0.37.0 Midnight Vault (css/night.css, screens/home.js)

// 11/22 new look: bottom bar Home / Gallery / Albums / Cloud / More (Scott: "your ideas are good")
const ROUTES = {
  home: { mod: home, tab: 'home' },
  gallery: { mod: gallery, tab: 'gallery' },
  memories: { mod: memories, tab: 'home' },
  albums: { mod: albums, tab: 'albums' },
  photos: { mod: photos, tab: 'gallery' },
  videos: { mod: photos, tab: 'gallery', params: { type: 'video', title: 'Videos' } },
  storage: { mod: storage, tab: 'cloud' },
  more: { mod: more, tab: 'more' },
  places: { mod: placesScreen, tab: 'albums' },   // 0.7.0 your photos by town
  trips: { mod: tripsScreen, tab: 'gallery' },    // 11/24 your trips, from where + when photos were taken
  vault: { mod: vault, tab: 'home' },   // Private Vault (11/22) - opens only with the code
  alerts: { mod: alertsScreen, tab: 'home' },     // 11/25 Notifications
  cleanup: { mod: cleanupScreen, tab: 'cloud' },  // 11/25 Free Up Phone Space (phone app)
  copies: { mod: copiesScreen, tab: 'cloud' },
  review: { mod: reviewScreen, tab: 'cloud' },     // 12/06 0.15.0 Clean Up lists: screenshots, downloaded, big videos, blurry (phone app)
  plan: { mod: planScreen, tab: 'cloud' },        // 11/27 Storage & Plan    // 11/25 Duplicate Cleanup (phone app)
  events: { mod: eventsScreen, tab: 'albums' },   // 11/25 Events - your big days
  pets: { mod: petsScreen, tab: 'albums' },       // 11/25 Pets - dogs, cats, other pets (phone app)
  people: { mod: peopleScreen, tab: 'albums' },   // 0.14.0 People - faces grouped on the phone, after the consent screen
  person: { mod: personScreen, tab: 'albums' },   // 0.14.0 one person: name, all photos, same person, not them, hide
  sort: { mod: sortScreen, tab: 'home' },         // 11/25 Unsorted Photos (was To Sort) - left unsorted after a week, by day + place
  lab: { mod: labScreen, tab: 'home' },        // 0.29.0 Restore Lab: damaged photos and videos, repaired on the phone
  papers: { mod: papersScreen, tab: 'home' },  // 0.21.0 one folder the person picks, sorted on the phone
  story: { mod: storyScreen, tab: 'albums' },   // 0.26.0
  pairs: { mod: pairsScreen, tab: 'albums' },   // 0.25.0
  alike: { mod: alikeScreen, tab: 'gallery' },   // 0.24.0
  organize: { mod: organizeScreen, tab: 'home' },  // 0.20.0 (Scott 12/12) suggested places, what Photo Hub is not sure about, Undo
  fill: { mod: fillScreen, tab: 'albums' },        // 0.20.0 hold the round + : type what you want, the album fills itself
  inbox: { mod: inboxScreen, tab: 'home' },       // 11/25 Photo Inbox - new photos (camera, texts, downloads) until you sort them
  folders: { mod: foldersScreen, tab: 'albums' },  // 11/28 Folders (Scott: "phone and d drive")
  backup: { mod: backupScreen, tab: 'cloud' },     // 12/05 Backup Center - what is backed up, what waits and why
  help: { mod: helpScreen, tab: 'more' },          // 0.18.0
  restore: { mod: restoreScreen, tab: 'cloud' },   // 12/05 Get My Photos Back - everything or one album, onto the phone / a computer
};

const TABS = [
  { id: 'home', label: 'Home', icon: 'home', hash: '#home' },
  { id: 'gallery', label: 'Gallery', icon: 'image', hash: '#gallery' },
  { id: 'albums', label: 'Albums', icon: 'layers', hash: '#albums' },
  { id: 'cloud', label: 'Cloud', icon: 'cloud', hash: '#storage' },
  { id: 'more', label: 'More', icon: 'grid', hash: '#more' },
];

const state = { access: { state: 'unknown' }, cleanup: null, renderId: 0 };

export const ctx = {
  version: APP_VERSION,
  go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  },
  get access() { return state.access; },
  async refreshAccess() {
    try { state.access = await getAccess(); } catch (e) { state.access = { state: 'unavailable' }; }
    return state.access;
  },
  setAccess(a) { if (a) state.access = a; },
  rerender: () => render(),
};

// 0.35.0 the only screens of the window another app opened: photo grids and Albums
const ATTACH_ROUTES = new Set(['photos', 'videos', 'albums']);

function parseHash() {
  const raw = (location.hash || (attach.on() ? attach.home() : '#home')).slice(1);
  const [name, query] = raw.split('?');
  const params = Object.fromEntries(new URLSearchParams(query || ''));
  if (attach.on() && !ATTACH_ROUTES.has(name)) {
    const [h, q] = attach.home().slice(1).split('?');
    return { name: h, params: Object.fromEntries(new URLSearchParams(q || '')) };
  }
  return { name: ROUTES[name] ? name : 'home', params };
}

function renderNav(activeTab) {
  const nav = document.getElementById('nav');
  if (attach.on()) {   // 0.35.0 picking for another app: Photos, Albums, Cancel
    const h = location.hash.split('?')[0];
    nav.innerHTML = `<button data-hash="${attach.home()}" class="${h !== '#albums' ? 'on' : ''}" aria-label="${attach.kind() === 'video' ? 'Videos' : 'Photos'}">${icons.image}<span>${attach.kind() === 'video' ? 'Videos' : 'Photos'}</span></button>`
      + `<button data-hash="#albums" class="${h === '#albums' ? 'on' : ''}" aria-label="Albums">${icons.layers}<span>Albums</span></button>`
      + `<button id="navCancel" aria-label="Cancel">${icons.close}<span>Cancel</span></button>`;
    return;
  }
  const tab = (t) => `<button data-hash="${t.hash}" class="${t.id === activeTab ? 'on' : ''}" aria-label="${t.label}">${icons[t.icon]}<span>${t.label}</span></button>`;
  // 0.17.0: the round + sits in the middle (after Gallery); it has no label under it, so the five tabs read the same as before
  nav.innerHTML = TABS.slice(0, 2).map(tab).join('') + `<button class="nav-add" id="navAdd" aria-label="Add photos">${icons.plus}</button>` + TABS.slice(2).map(tab).join('');
}

/** 0.17.0 the bar's +: Add photos. The web version and a phone that shares only some photos (or none yet) get the same ask as Home's
 *  "Pick more photos" / "See your photos here". A phone app that already reads the whole library has nothing to add - it says so and
 *  offers what you can make: a New album, or the Private Vault. */
async function addPhotos() {
  const acc = state.access || {};
  if (acc.state === 'unavailable') {
    openSheet({ icon: 'image', title: 'Add photos', body: 'Your photos show up in the Photo Hub app on your Android phone - or pick them on the web version.' });
    return;
  }
  if (acc.web || !isNative() || acc.state !== 'granted') {
    const a = await askForPhotoAccess(acc);
    ctx.setAccess(a);
    if (a && a !== acc && canRead(a)) render();   // review 12/11: new picks / a new answer - not "Not now" (same answer, no jump to the top)
    return;
  }
  openSheet({
    icon: 'image', title: 'Add photos',
    body: 'Every photo and video on this phone is already in Photo Hub - new ones from your camera show up by themselves.',
    actions: [
      { label: 'New album', primary: true, onClick: async () => {
        const n = await askText({ title: 'New album', label: 'Give it a name - like "Grandkids", "Beach 2026" or "Recipes". Then open a photo and tap "Add to album".', ok: 'Make album' });
        if (n) { createAlbum(n); ctx.go('#albums'); }
      } },
      { label: 'New album that fills itself', onClick: () => ctx.go('#fill') },
      { label: 'Private Vault', onClick: () => ctx.go('#vault') },
      { label: 'Close' },
    ],
  });
}

async function render() {
  const { name, params } = parseHash();
  const route = ROUTES[name];
  if (state.cleanup) { try { state.cleanup(); } catch (e) { /* ignore */ } state.cleanup = null; }
  const app = document.getElementById('app');
  app.innerHTML = '';
  // A fresh element per screen, so listeners a screen adds go away with it (no double handlers after re-renders).
  const view = document.createElement('div');
  app.appendChild(view);
  document.querySelectorAll('.viewer, .sheet-backdrop:not([data-stay]), .fixer').forEach((n) => n.remove());   // 0.16.0: Fix's screen too; 0.33.0 What's New stays until it is closed
  if (window.appSend) window.appSend.close();   // 0.33.0 the list of our apps belongs to More
  window.scrollTo(0, 0);
  const tab = route.tab;
  renderNav(tab);
  const my = ++state.renderId;
  const cleanup = (await route.mod.render(view, { ...(route.params || {}), ...params }, ctx)) || null;
  if (my !== state.renderId) { if (cleanup) cleanup(); return; } // the user already moved on to another screen
  state.cleanup = cleanup;
}

/** 11/25: a tapped phone notification ("On this day", "Backup finished") -> its screen. -> true when it moved there. */
async function openTapped() {
  const go = await alerts.takeGo();
  if (!go || !ROUTES[go.slice(1).split('?')[0]]) return false;
  ctx.go(go);
  return true;
}

async function start() {
  const first = tour.firstOpen();   // 0.18.0 asked before anything is saved
  look.apply();   // 0.17.0 the saved look (index.html put it on before the first paint; this also sets the bar color)
  look.follow();   // 0.37.1 Phone (the default): the phone switched to dark or light - the look changes with it
  const nav = document.getElementById('nav');
  // 0.20.0 (Scott 12/12: "hold a button down then a screen pops up for you to type in what stuff you want in there"): HOLD the round + = an
  // album that fills itself. A tap stays Add photos.
  let held = false, holdT = null, holdAt = null;
  const hold = () => { clearTimeout(holdT); holdT = null; held = true; try { navigator.vibrate && navigator.vibrate(15); } catch (e) { /* no buzz */ } if (location.hash.split('?')[0] !== '#fill') ctx.go('#fill'); };
  const noHold = () => { clearTimeout(holdT); holdT = null; };
  nav.addEventListener('pointerdown', (e) => { held = false; if (!e.target.closest('#navAdd') || (e.pointerType === 'mouse' && e.button !== 0)) return; holdAt = [e.clientX, e.clientY]; noHold(); holdT = setTimeout(hold, 450); });
  nav.addEventListener('pointermove', (e) => { if (holdT && Math.hypot(e.clientX - holdAt[0], e.clientY - holdAt[1]) > 12) noHold(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) nav.addEventListener(ev, noHold);
  nav.addEventListener('contextmenu', (e) => { if (!e.target.closest('#navAdd')) return; e.preventDefault(); if (!held) hold(); });   // a phone's own long press, or right-click on a PC
  nav.addEventListener('click', (e) => {
    if (e.target.closest('#navAdd')) { if (held) { held = false; return; } addPhotos(); return; }
    const b = e.target.closest('button[data-hash]');
    if (b) ctx.go(b.dataset.hash);
  });
  window.addEventListener('hashchange', render);
  back.start((h) => ctx.go(h));
  giveShare();   // 0.33.0
  bar.start(ctx, { add: addPhotos, feedback: () => sendFeedback(APP_VERSION) });
  // Coming back from Android settings (photo access may have changed): re-check and redraw.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    if (await openTapped()) return;
    const before = state.access.state;
    const now = (await ctx.refreshAccess()).state;
    if (now !== before) render();
  });
  await ctx.refreshAccess();
  const page = (await openTapped()) ? null : render();
  tour.maybe(first);
  // 11/22 cloud backup: keeps going while Photo Hub is open (Auto Backup on + signed in); picked photos on the web version too
  window.addEventListener('photohub:picked', () => runner.kick());
  viewed.since();            // 0.19.0 "photos I haven't looked at": counting starts the first time this version opens
  cloudRead.start();
  fill.start();              // 0.20.0 albums that fill themselves: new photos that fit go in
  window.addEventListener('photohub:albums-full', () => toast("This phone has no room left for album lists - the last change was not kept. Take some photos out of a big album first."));
  // 0.32.0 the page you see first, then the work behind it: both at once made the first pictures wait for the backup's lists
  await Promise.race([Promise.resolve(page).catch(() => null), new Promise((ok) => setTimeout(ok, 2500))]);
  runner.start().catch(() => {});
  labPhone.start(state.access).catch(() => {});   // 0.29.0 only when the person turned it on
  cloudImages.ready().catch(() => {});   // 0.18.0 small copies kept on this phone belong to whoever is signed in - signed out: wiped
}

/** 0.35.0 Another app asked for a photo: the small window. Everything the normal window starts in the background stays off. */
async function startAttach(req) {
  runner.stayQuiet();   // (second review) nothing in this window carries out backups or waiting moves
  attach.begin(req, (items) => attachPhone.give(items));
  document.body.classList.add('attaching');
  document.body.classList.toggle('attach-one', !attach.multiple());
  look.apply();
  look.follow();
  const nav = document.getElementById('nav');
  nav.addEventListener('click', (e) => {
    if (e.target.closest('#navCancel')) { attachPhone.cancel(); return; }
    const b = e.target.closest('button[data-hash]');
    if (b) ctx.go(b.dataset.hash);
  });
  window.addEventListener('hashchange', render);
  back.start((h) => ctx.go(h), { home: attach.home(), roots: ['#albums'], leave: () => attachPhone.cancel() });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    const before = state.access.state;
    if ((await ctx.refreshAccess()).state !== before) render();
  });
  await ctx.refreshAccess();
  if (attach.kind() === 'none') {   // it wants something Photo Hub does not keep (a PDF, a song...)
    renderNav('');
    openSheet({ icon: 'image', title: 'Nothing to pick here', body: `${attach.app()} asked for a kind of file Photo Hub does not keep. Photo Hub has photos and videos.`,
      actions: [{ label: 'Close', primary: true }], onClose: () => attachPhone.cancel() });   // Close, a tap beside it or Back: the window closes
    return;
  }
  if (!ATTACH_ROUTES.has((location.hash || '#').slice(1).split('?')[0])) history.replaceState(null, '', attach.home());
  render();
}

// 0.35.0 the normal window starts as before; the window another app opened (it has the Picker plugin) starts small
attachPhone.ask().then((req) => {
  if (req) { startAttach(req); return; }
  start();
  // 11/25 the Update ready bar, What's New and Check for updates - the same as every Hub app (lib/updates.js)
  updates.start(APP_VERSION, { words: going.words, busy: runner.busy });
});
