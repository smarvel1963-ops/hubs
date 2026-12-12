// sw.js - C:\MarvelApps\photohub\www\sw.js
// Photo Hub WEB VERSION (11/22): lets the site open offline and be added to the home screen like the Hubs. Network first (a new copy
// always wins when online), the saved copy only when offline. Only the app's own files are kept - never a photo (picked photos never
// leave the page). Registered by index.html only on the website, never inside the Android app.
// 11/22 cloud backup talks to another address (the backup service), which this file never touches - only same-site files are kept.
const CACHE = 'photohub-web-v40';   // v40 12/12: 0.18.0 small copies of cloud photos (quick grids), tour, Help, Share / Rate / Send feedback, the phone's Back button; v39 12/11: 0.17.0 new look - Night look pick, Home status cards, Albums On Phone / Cloud + badges + sort + list, the round + in the bar; v38 12/09: 0.16.0 Fix (one-tap picture repair on the phone / in the browser, saved as a new copy); v37 12/06: 0.15.0 Clean Up lists (screenshots, downloaded, big videos, blurry - phone app); v36 12/06: 0.14.0 People (faces grouped on the phone, after a consent screen - phone app); v35 12/06: 0.13.0 photo search (things + words in photos, phone app); v34 12/06: 0.12.3 the vault stays open until Photo Hub closes (fingerprint in the phone app); v33 12/06: 0.12.2 the Private Vault's size on Storage & Plan; v32 12/05: 0.12.1 the Private Vault kept in the cloud (same code); v31 12/05: 0.12.0 Backup Center + the backed-up check, Get My Photos Back, Delete -> Phone only; v30 11/29: 0.11.0 Delete, moves leave the old album / folder, pick many in Folders; v29 11/28: 0.10.0 Folders (the same as the PC's D: drive, both ways); v28 11/28: 0.9.0 pick many in the Gallery + the picked-photos strip; v27 11/27: 0.8.9 no prices in the Play app (Play rule); v26 11/27: 0.8.8 home folders in every folder list; v25 11/27: 0.8.7 Storage & Plan; v24 11/27: 0.8.6 Send to places ranked by use; v23 11/27: 0.8.5 Send to row in the photo viewer, no lost tap after a fast swipe; v22 11/26: 0.8.4 Send to on the select bar (many to the vault), vault open once a session; v21 11/25: 0.8.3 Link a PC for importing (add-only code); v20 11/25: 0.8.2 Trips from the cloud; v19 11/25: 0.8.1 Photo Inbox + Unsorted Photos, Clean Up may free album photos (they show from the cloud); v18 11/25: 0.8.0 Home folders (Family, Personal Info, Cool Stuff), hold-to-send menu, To Sort; v17 11/25: 0.7.11 the Hubs' green Update ready bar; v16 11/25: 0.7.10 'a newer Photo Hub is ready - Reload' bar; v15 11/25: 0.7.9 finger swipe fix + pinch / double-tap zoom, honest delete wording; v14 11/25: 0.7.8 Pets (phone app); v13 11/25: 0.7.7 swipe between photos; v12 11/25: 0.7.6 Notifications, Clean Up, Duplicates, Events; v11 11/24: 0.7.5 Share; v10 Trips;   // v10 11/24: 0.7.4 Trips; v9 Tags;   // v9 11/24: 0.7.3 Tags;   // v8 11/24: 0.7.2 - unbuilt tiles hidden, old wording fixed; v7: voicefill.js
self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
    return r;
  }).catch(() => caches.match(req).then((m) => m || caches.match('./index.html'))));
});
