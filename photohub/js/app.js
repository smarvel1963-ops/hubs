// app.js - C:\MarvelApps\photohub\www\js\app.js
// Photo Hub app shell: hash router, bottom bar (Home / Gallery / Albums / Cloud / More), shared photo-access state.
// Routes: #home  #gallery  #memories  #albums  #videos  #more  #storage  #places  #trips  #vault  #alerts  #cleanup  #copies  #review  #events  #backup
//         #folders?p=<path> (11/28 Folders - the same as the PC's D:\PhotoHub\Folders, both ways)
//         #photos?type=all|image|video&bucket=..&fav=1&title=..
// 11/24 (Scott: "Start with steps 1 + 2"): the old Tools page is gone - nothing linked to it and it called built things "Later".
// 11/25 (plan steps 4-6): #alerts (Notifications, the bell), #cleanup (Free Up Phone Space), #copies (Duplicate Cleanup), #events.
// A tapped phone notification opens the screen it names (native/alerts.js takeGo).

import { icons } from './icons.js';
import { getAccess } from './native/media-library.js';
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
import * as inboxScreen from './screens/inbox.js';
import * as foldersScreen from './screens/folders.js';   // 11/28 Folders - the same as the PC's D: drive, both ways
import * as backupScreen from './screens/backup.js';     // 12/05 Backup Center (Scott: "Yes, build them")
import * as restoreScreen from './screens/restore.js';   // 12/05 Get My Photos Back (same yes)
import * as alerts from './native/alerts.js';
import * as runner from './backup/runner.js';
import * as updates from './lib/updates.js';

export const APP_VERSION = '0.16.0';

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
  inbox: { mod: inboxScreen, tab: 'home' },       // 11/25 Photo Inbox - new photos (camera, texts, downloads) until you sort them
  folders: { mod: foldersScreen, tab: 'albums' },  // 11/28 Folders (Scott: "phone and d drive")
  backup: { mod: backupScreen, tab: 'cloud' },     // 12/05 Backup Center - what is backed up, what waits and why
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

function parseHash() {
  const raw = (location.hash || '#home').slice(1);
  const [name, query] = raw.split('?');
  const params = Object.fromEntries(new URLSearchParams(query || ''));
  return { name: ROUTES[name] ? name : 'home', params };
}

function renderNav(activeTab) {
  const nav = document.getElementById('nav');
  nav.innerHTML = TABS.map((t) => `<button data-hash="${t.hash}" class="${t.id === activeTab ? 'on' : ''}" aria-label="${t.label}">${icons[t.icon]}<span>${t.label}</span></button>`).join('');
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
  document.querySelectorAll('.viewer, .sheet-backdrop, .fixer').forEach((n) => n.remove());   // 0.16.0: Fix's screen too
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
  document.getElementById('nav').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-hash]');
    if (b) ctx.go(b.dataset.hash);
  });
  window.addEventListener('hashchange', render);
  // Coming back from Android settings (photo access may have changed): re-check and redraw.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    if (await openTapped()) return;
    const before = state.access.state;
    const now = (await ctx.refreshAccess()).state;
    if (now !== before) render();
  });
  await ctx.refreshAccess();
  if (!(await openTapped())) render();
  // 11/22 cloud backup: keeps going while Photo Hub is open (Auto Backup on + signed in); picked photos on the web version too
  window.addEventListener('photohub:picked', () => runner.kick());
  runner.start().catch(() => {});
}

start();
// 11/25 the Update ready bar, What's New and Check for updates - the same as every Hub app (lib/updates.js)
updates.start(APP_VERSION);
