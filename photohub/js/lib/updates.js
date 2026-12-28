// updates.js - C:\MarvelApps\photohub\www\js\lib\updates.js
// UPDATES - the same as every Hub app (Scott 11/25: "certain things we agreed that every app we have or build gets the same"; Day Hub's
// app.js checkUpdate / paintUpd / applyUpdate / updDone / verLine / What's New is the model):
//   - WEB VERSION: asks for the newest version number when it opens, when you come back to it (at most once a minute) and every 30 minutes.
//     A NEWER number (never an older one - an offline copy can be older) shows the big green bar. The whole bar is the button: it fetches
//     this app's own files fresh (a plain reload can reuse the browser's 10-minute copies, and then the bar just comes back), reloads, then
//     says it worked.
//   - PHONE APP (0.31.0, Scott 12/15: "all apps supposed to have big green update button at top to update"): the SAME green bar, but only
//     GOOGLE PLAY is asked (native/app-update.js) - never the website, which goes out first. When it opens and when you come back to it, about
//     once an hour at most (update-rules.js). One tap opens Google's own update screen. No answer = no bar and no error. An update that was
//     left half done goes on by itself (once a day at most, never while you are busy with something); the bar says "Finish now".
//   - THE BAR IS AT THE TOP of the screen since 0.31.0, above everything on the page: the page moves down by as much (--upd-h), so it covers
//     no button. An open photo or video, the slideshow, Fix and every sheet lie over it; the Vault's code screen does not show it (app.css).
//   - More -> "Check for updates" with the version number, like a Hub's Settings.
//   - WHAT'S NEW: after an update (the web version, or the phone app after Google Play updates it) the notes for the new versions show
//     once. A brand-new user sees none. Notes are Play-safe (no prices, no Pro). 0.33.0: "once" counts when the person closes it. Before, the
//     version was written down as seen before the sheet showed, and a page drawn a moment later took the sheet away (Scott's phone, 0.32.0).

import { openSheet } from '../ui.js';
import { rateApp as openPlay } from '../native/shell.js';   // Photo Hub's page in Google Play
import * as play from '../native/app-update.js';
import { mayAsk, mayGoOn } from './update-rules.js';

/** What changed, newest first. Keep each line short and plain. */
export const NOTES = {
  '0.39.1': ['Big videos go into the Private Vault now, any size - from your phone or from your cloud. They are locked in a piece at a time, with how far along it is, so a long video no longer stops on the way. Opening one shows how far along it is too.',
    'A video over 64 MB stays in the vault on this phone only (the vault\'s cloud copy keeps up to 64 MB each); the vault says so.'],
  '0.39.0': ['Rename a photo or video: open it and tap Rename next to its name. The ending (.jpg, .mp4) stays.',
    'The new name shows everywhere you are signed in: your phones, the web version, your folders and your PC copy. A photo on the phone (Android 11 or newer): the file itself gets the new name - Android may ask first.'],
  '0.38.2': ['Phone app: Fix works on videos that are only in your cloud backup too. Open the video and tap Fix - it comes to your phone first (on mobile data it asks first and says how big it is), then you fix it like any video. The fixed copy is a new video on your phone.',
    'Phone app: a video file with nothing in it (only zeros) now says so in Fix, instead of a puzzling error.'],
  '0.38.1': ['Updates have a new look: the green Update button at the top now shows the Marvel Corp update shield. Tap it like before and your photos stay.'],
  '0.38.0': ['Big videos move now. Videos over 95 MB go up to your cloud in parts from the background backup - with Photo Hub closed too - so they can go into a folder like any photo. Backup Center lists them under Big videos until they are there.'],
  '0.37.1': ['Photo Hub can follow your phone now: dark when your phone is set to dark, light when it is light - and it changes with it. More -> Look -> Phone (the new default). Or keep one look always: Midnight or Bright.',
    'Easier to read on light photos: the length of a video, the green backed-up tick, the Kept label and On this day.'],
  '0.37.0': ['A new look: Midnight Vault - dark and glowing, with your photos up front. Prefer the old bright look? More -> Look -> Bright.',
    'Home says good morning, shows your newest photo big, your folders as round bubbles and On this day as a big photo card.',
    'Gallery: each group starts with one big photo, then three across. Albums and Folders show big covers with the name and count under them.'],
  '0.36.0': ['Folders: pick many at once. Hold a folder, or tap Select folders, then tap the others.',
    'Rename shows every picked folder\'s name in one list. Change any of them, pick a place to put them all, and one Save does it. Move to folder files them without renaming.',
    'Inside a folder: Rename and Move folder. Every folder inside it goes along, and your PC follows.',
    'Private Vault: sending a photo there no longer opens the vault. If it is locked, type your code (or use your fingerprint) right over the photo, then keep swiping - the next photo slides in.',
    'People: Add a person, at the top. Type the name, then tap their face if Photo Hub found them, or pick their photos yourself. It all stays on your phone.'],
  '0.35.0': ['New: attach photos from Photo Hub. When another app asks for a photo and your phone lists Photo Hub, pick it: choose from All Photos or your albums. Only the photos you pick go to that app.',
    'To have it every time, tap Photo Hub and then Always where your phone asks which app to use. Help has the steps for phones that open their own photo picker first.'],
  '0.34.0': ['The Organizer\'s "Do these belong?" has a third answer: Different album. Pick another album or make a new one for the photos you ticked. Photo Hub does not ask about them for the old one again.',
    'Photo Inbox and Unsorted Photos: when the suggested place is wrong, tap Different album right there.',
    'The Private Vault is now in every list where you pick an album, and on the Albums page. Photos that are only in your cloud can go in too.'],
  '0.33.0': ['New: Send an app to someone, the last row of More. It is the list of all our apps. Pick one and send it by text, email or any way your phone shares, or send the whole list.',
    'What\'s New (this note) stays up until you close it. If Photo Hub closes too soon, it comes back the next time.'],
  '0.32.0': ['Faster with a lot of photos. The pictures you are looking at come first now, also when you stop after a fast scroll.',
    'Phone app: All Photos and the Gallery show your newest photos right away when you open them. The rest comes in behind.',
    'Albums, Events, Memories, Unsorted Photos and Life Story open quicker in a big library, and the screen no longer stands still while Photo Hub goes through it.'],
  '0.31.0': ['Phone app: a big green Update button at the top of the screen. It shows up when Google Play has a newer Photo Hub for your phone - one tap starts the update.',
    'In the web version the Update button is at the top of the screen now too.',
    'Phone app: More has "Check for updates", so you can look any time.'],
  '0.30.0': ['Every video has new big buttons: Play, 10 seconds back and 10 seconds ahead. You can also double tap the left or right side of the video, or drag the bar to any spot.',
    'Full screen: tap the corner button, or turn your phone sideways (with Auto rotate on). The same button brings the page back. In the phone app, Back does too.',
    'Zoom in on a video with two fingers or a double tap in the middle, and drag to look around. A double tap in the middle goes back.',
    'Play slower or faster: half speed, normal, one and a half, or double.'],
  '0.29.0': ['Phone app: the Restore Lab, on Home. Turn it on and Photo Hub looks for damaged photos and broken videos on your phone and repairs a copy of each - as many at a time as you like: 1, 5, 10 or 25.',
    'They wait in the Lab. You see Before and After and what came back. "Looks good" saves the repaired one next to the original. "Leave it as it was" saves nothing. Your originals never change.',
    'It can save the part of a photo that is still there, close broken spots, and make a cut-off or unfinished video play again. It never makes anything up, and it all happens on your phone.',
    'A photo you move to a folder before it is backed up now goes first in line and moves by itself, as soon as your settings let it - in the phone app even with Photo Hub closed. Without internet the move is kept too. You never have to do it twice.',
    'Unlimited data? On the Cloud page choose "Wi-Fi + mobile data", and backup and moves stop waiting for Wi-Fi.'],
  '0.28.2': ['Your albums, and the folders in your cloud, line up with the newest photo first, by the day it was taken. Photos with the very same time used to stand in a mixed order, most of all in folders that came from a computer. Now they go by the number in their name.'],
  '0.28.1': ['Moving a photo to another album or folder takes it out of the one it came from, every way you do it: Send to, Move to album, Folder, one photo or many. Want it in both? Tick the old album again.',
    'Repaired: a moved photo could stay in its old album, or come back later, when it was also in your cloud backup.'],
  '0.28.0': ['"What would you like to do?" on Home: type or say a few letters and Photo Hub shows hints - an album, a trip, a town, a person, or the page you need. One tap takes you there. It can look in your photos too: "find beach 2019". What you type stays on your phone.'],
  '0.27.0': ['Fix has finishing touches: looks like Black & white, Old photo and Warm, red eyes (tap them), words on the picture, and a smaller size to send. Always on a copy - your original stays as it is.',
    'Best shot? In Duplicate Cleanup, when you took the same picture a few times, Photo Hub can look at open eyes and sharpness and mark the one that came out best. You decide what goes.',
    'You may love these: the Favorites page suggests photos for a heart. One tap gives it.'],
  '0.26.0': ['Life Story: a chapter for every year you have photos from, the oldest first, with its best photos, big days, trips and people. Add a title and a few words of your own, or tap Play my story. It is on the Albums page.',
    'Old prints you scanned: tell Photo Hub about when they were taken - "1985", "June 1985" or "1980s" - and they go to the right year. When an album or a folder name says the year, Photo Hub asks you about the whole group. The photo files stay as they are.',
    'Give a big day a name, like "Jake\'s graduation". Search finds it by that name.'],
  '0.25.0': ['Before and after: pick two photos of the same thing - the yard, a car, a room you painted - and slide between them. You can also save both on one new picture to send. Your two photos stay as they are. It is on the Albums page.',
    'Slideshow: tap Slideshow on an album, a place, a trip or any other set of photos. Oldest first, as slow or as fast as you like. The screen stays on.',
    'Phone app: one number for the space you can get back, on the Cloud page. Every photo is counted once, and nothing goes until you pick it.'],
  '0.24.0': ['Places has a map now. A dot for every town, bigger where you took more photos. Drag it, zoom in, and tap a dot to see those photos. Photos that are only in your cloud are on it too.',
    'Phone app: Photos like this one. Open a photo and tap it, and the ones that look most like it show, best first.',
    'Phone app: name it once. Found your car, your boat or your house that way? Tap the photos that show it and give it a name. Search knows the name, an album can fill itself with it, and the Organizer asks about other photos that look like it.',
    'Repaired: the small notes under many lists were almost white on a light page, and two messages in the photo viewer were dark on black. You can read them now.',
    'Repaired: after you turned People off and on again, "me" in Search could be somebody else. It asks you again now.'],
  '0.23.0': ['Birthdays and holidays by name, on Events: Christmas, Thanksgiving, the Fourth of July and the others, each with every year together. Add a birthday and those days get their name too. Search knows them: "Mom\'s birthday 2022".',
    'Phone app: two people together. Open a person, tap "Together with..." and pick someone. You see the photos with both of them.',
    'Fix can crop and rotate. Drag the corners or pick a shape like Square or 4:5. A new copy is saved, your original never changes.',
    'Repaired: in Fix, a tall photo lay over some of the buttons. Now it stays above them.'],
  '0.22.0': ['Fix does more for old photos: faded color, grain, soft pictures, and dust and small scratches - you see a ring around each spot and can keep the ones that belong there.',
    'Fix works on photos that are only in your cloud backup. The fixed copy is saved on your phone.',
    'Phone app: Fix a video. Light, color, turn and straighten, up to 10 minutes of video, saved as a new copy. If the end of a recording is missing, Photo Hub can save the part that is there.',
    'Your originals are never changed, and faces are never redrawn.'],
  '0.21.0': ['Phone app: Papers & Files, in the Organizer. Pick the folder where your papers are. Photo Hub reads them on your phone and suggests a folder for each one - receipts, bills, medical, car, home, manuals - and says why.',
    'Nothing moves until you tap OK, and Undo puts it back. Photo Hub sees only the folder you pick, reads it on your phone and deletes nothing.',
    'Looking for one? While papers are still to sort, find one by a word that is in it.'],
  '0.20.0': ['New: the Organizer, on Home. It says how many photos are not organized yet and suggests a place for them, with the reason. Say OK to one group or to all the ticked ones. Nothing moves until you do, and Undo puts it back.',
    'Albums that fill themselves: hold the round + and type what you want in there - a vacation, a car, a person, a holiday. The photos that fit show as you type. Untick any, then save.',
    'Keep adding new ones: later photos that fit go into that album by themselves when Photo Hub is sure. The others wait for your OK. One you take out never comes back by itself.',
    'Phone app: groups that fill themselves, on the Albums page - vehicles, food, documents and receipts, home, pets and more. A photo can be in several, and it stays where it is.'],
  '0.19.0': ['One library: the photos on this phone and the ones that are only in your cloud now show together - in All Photos, by date, in search and in Unsorted Photos - each photo once.',
    'Search with a plain sentence: "pictures of Dad from 2015", "Christmas photos from the last five years", "videos from our last vacation". Photo Hub shows what it understood as small buttons - tap one to take it off.',
    'Search inside these: narrow down what you found with another sentence.',
    'Phone app: search, Pets and People can now find photos that are only in your cloud. Your phone reads them by itself from small copies, only while it charges on Wi-Fi. The switch is on the Cloud page.',
    'Big libraries open and scroll much faster.'],
  '0.18.0': ['Cloud photos show up much faster: Photo Hub now loads a small copy for your albums and folders, and the full photo when you open it. The small ones stay on your phone, so next time they are there right away.',
    'Photos and videos you back up from now on get their small copy on their own - videos from your cloud show a picture too.',
    'New under More: How Photo Hub works (a short tour), Help, Send feedback, and Share this app.',
    'Phone app: the Back button goes back one screen, and Photo Hub asks before it closes.'],
  '0.17.0': ['A new look: two cards on Home show what is on this phone and whether your cloud backup is in sync, with a button to check again.',
    'Albums: switch between On Phone and Cloud, see a phone or cloud badge on each album, sort them, and show them as pictures or as a list. Family, Personal Info and Cool Stuff always stay first.',
    'The big round + in the middle of the bottom bar adds photos. Night look: More > Look > Night - dark with glowing blue edges. Bright stays the default.'],
  '0.16.0': ['Fix: open a photo and tap Fix. Photo Hub fixes dull light and a color cast in one tap, and straightens a crooked photo - see Before and After, turn any fix off, or use the Brightness and Turn sliders.',
    'Save copy puts the fixed photo next to the original, and it backs up like any photo. Your original never changes.',
    'The fix is worked out on your phone (in the browser on the web version) - nothing is uploaded to fix it. Whole-picture fixes only: faces are never changed.'],
  '0.15.0': ['Phone app: Clean Up lists on the Cloud page - Screenshots, Downloaded & received, Big videos, and Blurry & dark shots, each with how much space it frees.',
    'Nothing is ticked for you: tap what goes, or Tick all shown. Favorites and photos you keep are never listed, and photos not backed up yet are marked.',
    'Blurry and dark shots are found on your phone, mostly while it charges; nothing is sent anywhere. Android asks before anything moves, and its trash keeps them about 30 days.'],
  '0.14.0': ['Phone app: People - Photo Hub can put the photos of each person together. It is off until you turn it on, and it shows you exactly what it does first.',
    'Faces are read on your phone, mostly while it charges, and never leave it - not to the cloud, not to anyone. Turning People off erases it all.',
    'Give a person a name and the Gallery search finds their photos by it. "Same person as..." puts two groups together; "Not this person" takes a wrong face out.'],
  '0.13.0': ['Phone app: search for what is IN your photos - type "dog", "beach" or "car" in the Gallery search box. Photo Hub reads your photos on your phone while it charges; nothing is sent anywhere.',
    'Phone app: search finds words written in your photos too - signs, receipts, papers, screenshots.',
    'Tap the search box on Home and you can type right away. "See all" shows every photo your search finds.',
    'Photo Inbox and Unsorted Photos now suggest a folder for each group - like the album where you put other photos from that day - with the reason. Tap OK to put them there; nothing moves until you do.',
    'Phone app: a Remove duplicates button on Home. Duplicate Cleanup now also finds look-alike photos (a re-saved or smaller copy, or shots a moment apart) - you see them all and choose, and Android asks before anything moves.',
    'Pause backup on the Cloud page - for an hour, a day or until you tap Resume. It starts again by itself when the time is up.'],
  '0.12.3': ['Phone app: open your Private Vault with your fingerprint. After you type your code, tap Turn on - your code still works too.',
    'Your Private Vault now stays open until you tap Lock or close Photo Hub - it no longer locks after 15 minutes.',
    'Phone app: the vault screen is hidden in your recent apps, and screenshots are blocked there.'],
  '0.12.2': ['Storage & Plan now shows your Private Vault: how many photos it holds and how much space they take in your cloud - they count in your space like any photo.'],
  '0.12.1': ['Your Private Vault is now kept in your cloud too when you are signed in - still scrambled with your code, so only your code opens it.',
    'On a new phone, open Private Vault and enter your same code: your vault comes back. Removing a photo on one phone removes it everywhere, and "Forgot your code" erases the cloud copy too.'],
  '0.12.0': ['New Backup Center (Cloud page and More): how many of your photos are backed up, and every one that is not yet - waiting for Wi-Fi, trying again, or needing a look - with the reason and a Try again button.',
    'A small green check on a photo means that exact photo is safe in your cloud.',
    'New Get My Photos Back: bring everything in your cloud, or one album, back onto your phone - or, on a computer, into a folder you pick. Photos already there are skipped and nothing is deleted.',
    'Delete now asks: Delete everywhere, or Phone only - keep it in the cloud. Phone only first checks that your cloud holds the very same photo.'],
  '0.11.0': ['Delete a photo: tap the trash can at the top of any photo. Or pick many and tap Delete once for all of them. On your phone it goes to the trash (Android asks first) and Clean Up › Recently cleaned brings it back for 30 days; its cloud copy goes too.',
    'Moving means moving: a photo you send from one album or folder to another now leaves the one it was in.',
    'Folders: hold a photo to start picking, tap All, see every picked photo in the strip, then Send to, Move to folder, Take out or Delete them all at once.'],
  '0.10.0': ['New: Folders (Albums, then Folders). Your old OneDrive, Google Photos and Dropbox folders are here with the same names, and they are the same as the folders on the D: drive of your PC. Sort them here or in File Explorer on the PC - the other follows.',
    'Open a folder to see the folders inside it and its photos; Select photos to Move them to another folder or Take them out. Hold a photo anywhere and choose Folder... to send it to one. Taking a photo out or deleting a folder never deletes the photo.'],
  '0.9.0': ['Pick many photos in the Gallery too: tap Select, or hold a photo and choose Select more. Then Send to, Share or Tag them all at once.',
    'You can see what you picked: each picked photo gets a blue frame and a check, and a strip above the buttons shows every one - tap one there to take it out.'],
  '0.8.9': ['Storage & Plan in the app shows how much space your cloud uses.'],
  '0.8.8': ['Family, Personal Info and Cool Stuff are always in your albums list and in Add to album - even before you put a photo in.'],
  '0.8.7': ['New Storage & Plan page (Cloud page and More): how much space your cloud uses, the monthly plans, and a heads-up at 80% and 95% full.'],
  '0.8.6': ['The Send to buttons under a photo line up by how often you use them: your most used on the left, the rest under More.'],
  '0.8.5': ['Tap a photo, then tap where it goes: Family, Personal Info and Cool Stuff have their own buttons under the photo, plus Vault and More. Tap again to take it back out.',
    'Swiping between photos and tapping right after works every time.'],
  '0.8.4': ['Pick many photos, tap Send to, and send them all at once - to Family, an album or your Private Vault.',
    'Your Private Vault stays open after you type your code - until you tap Lock, close Photo Hub or leave it 15 minutes.'],
  '0.8.2': ['Trips from the cloud: your trips show even after their photos leave the phone - and on the web version too.'],
  '0.8.1': ['Photo Inbox: new photos from your camera, texts and downloads wait there until you sort them - with a warning before they move on.',
    'Unsorted Photos: what is left unsorted after a week, kept in your cloud.',
    'Free Up Phone Space can now clear album photos that are safe in your cloud - your albums still show them. Hearted photos always stay on the phone.'],
  '0.8.0': ['Family, Personal Info and Cool Stuff right on Home - one tap each.', 'Hold your finger on a photo to send it to any folder or album.',
    'To Sort: photos you have not put anywhere for a week wait there, by day and place, ready to send.'],
  '0.7.11': ['A green "Update ready" bar (like our other apps) tells you when a new Photo Hub is out, and More has "Check for updates".'],
  '0.7.9': ['Slide between photos with your finger, both ways - even when your thumb curves.', 'Pinch or double-tap a photo to zoom in.'],
  '0.7.8': ['Pets: your dogs and cats, found right on your phone.'],
  '0.7.7': ['Swipe left and right between photos.'],
  '0.7.6': ['Notifications, Free Up Phone Space, Duplicate Cleanup and Events.'],
};

const UPD_KEY = 'photohub.updated', SEEN_KEY = 'photohub.seenVersion', PLAY_KEY = 'photohub.play';   // PLAY_KEY: when Google Play was asked, and what it said
const isNative = () => !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
const newer = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }) > 0;
let VERSION = '0', ready = null, busy = false, asked = 0;
let left = false, resumed = false, asking = null;   // left: Google Play has an update that was started and not finished
let shownAt = 0, touched = 0;                         // when the bar came up, and when something else was touched last
let work = { words: () => '', busy: () => false };    // app.js: what would stop if Photo Hub closed now

export function toast(text) {
  document.querySelectorAll('.upd-toast').forEach((n) => n.remove());
  const t = document.createElement('div');
  t.className = 'upd-toast'; t.setAttribute('role', 'status'); t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 4000);
}

const bar = () => document.getElementById('updBar');
const sees = typeof ResizeObserver === 'function' ? new ResizeObserver(() => room()) : null;

/** The page moves down by as much as the bar is high, so the bar lies on nothing. Further down on a page: what you look at stays where it is. */
function room() {
  const b = bar(), root = document.documentElement, h = b ? Math.ceil(b.getBoundingClientRect().height) : 0, was = parseFloat(root.style.getPropertyValue('--upd-h')) || 0;
  if (h === was) return;
  const far = window.scrollY > 0;
  root.style.setProperty('--upd-h', `${h}px`);
  root.classList.toggle('upd-on', h > 0);
  if (far) window.scrollBy(0, h - was);
}

// 0.38.1 (Scott 12/26: "this is for any app when we update app"): his animated Marvel Corp update shield stands where the sparkle was, on every
// state of the bar; the still picture when the phone asks for less motion. Pictures: icons/marvel_update*.webp (originals: docs/app_standard/assets).
const BADGE = '<picture class="upd-ic upd-badge" aria-hidden="true"><source srcset="icons/marvel_update_still.webp" media="(prefers-reduced-motion: reduce)">'
  + '<img src="icons/marvel_update.webp" alt="" width="40" height="40" decoding="async"></picture>';
function words() {
  if (busy) return ['badge', 'Updating...', isNative() ? 'Google Play does it. Your photos stay.' : 'One moment. Your photos stay.', ''];
  if (left) return ['badge', 'Update not finished', 'Google Play can go on. Your photos stay.', 'Finish now'];
  return ['badge', 'Update ready', isNative() ? 'From Google Play. Your photos stay.' : 'Takes a few seconds. Your photos stay.', 'Update now'];
}

function paint() {
  let b = bar();
  if (!ready) { if (b) { b.remove(); room(); } return; }
  if (!b) {
    b = document.createElement('button');
    b.type = 'button'; b.id = 'updBar'; b.className = 'upd-bar';
    // it lies where a finger may be on its way to something else (it just came up, or the second tap on the X of a photo): that tap is not for the bar
    b.addEventListener('click', () => { if (Date.now() - Math.max(shownAt, touched) > 600) update(); });
    document.body.prepend(b);
    shownAt = Date.now();
    if (sees) sees.observe(b);
  }
  const [ic, big, small, go] = words();
  b.classList.toggle('busy', busy);
  b.setAttribute('aria-label', busy ? 'Updating' : `${big}: ${left ? 'finish the update' : 'update Photo Hub now'}`);
  b.innerHTML = `${ic === 'badge' ? BADGE : `<span class="upd-ic" aria-hidden="true">${ic}</span>`}<span class="upd-t"><b>${big}</b><small>${small}</small></span>${go ? `<span class="upd-go">${go}</span>` : ''}`;
  room();
}

/** The whole bar, More -> Update now. quiet: nobody tapped. sure: told what stops, and said yes. */
export async function update(quiet = false, sure = false) {
  if (busy || !ready) return;
  const stops = quiet || sure ? '' : work.words();   // photos coming back from the cloud, photos being locked into the vault
  if (stops) {
    openSheet({ icon: 'info', title: 'Update now?', body: `${stops} The update closes Photo Hub for a moment.`, actions: [{ label: 'Not yet', primary: true }, { label: 'Update now', onClick: () => update(false, true) }] });
    return;
  }
  busy = true; paint();
  await (isNative() ? fromPlay(quiet) : fromWeb());
}

async function fromWeb() {
  const mine = [...new Set(performance.getEntriesByType('resource').map((e) => e.name)
    .concat([...document.querySelectorAll('script[src], link[rel=stylesheet]')].map((el) => el.src || el.href))
    .filter((u) => { try { const x = new URL(u); return x.origin === location.origin && /\.(js|css|html|json)$/.test(x.pathname); } catch (e) { return false; } }))];
  const fresh = Promise.all(mine.map((u) => fetch(u, { cache: 'reload' }).then((r) => r.ok).catch(() => false))).then((l) => l.every(Boolean));
  const got = await Promise.race([fresh, new Promise((r) => setTimeout(() => r(false), 8000))]);
  if (!got) { busy = false; paint(); toast('Weak signal - tap Update now again when it is better'); return; }   // half new, half old files could break it
  try { sessionStorage.setItem(UPD_KEY, ready); } catch (e) { /* private mode */ }
  location.reload();
}

/** Google's own update screen. When it works, Google Play closes this Photo Hub and opens the new one - nothing after it runs. */
let turn = 0;
async function fromPlay(quiet) {   // quiet: nobody tapped (an update goes on by itself) - then it says nothing when it can't
  resumed = true;
  if (quiet) keep({ auto: Date.now() });
  const my = ++turn, r = await play.begin();
  if (r === 'stopped') keep({ out: Date.now() });
  if (my !== turn) return;   // gave up waiting for it (stuck)
  if (r === 'done') { setTimeout(() => { if (my === turn) { busy = false; paint(); askPlay('menu'); } }, 30000); return; }
  busy = false;
  if (r === 'gone') { ready = null; left = false; keep({ at: Date.now(), ok: true, there: false }); if (!quiet) toast('Google Play has nothing newer right now'); }
  paint();
  if (r === 'stopped') askPlay('menu');   // started and left, or not started at all? The words on the bar follow
  if (!quiet && (r === 'failed' || r === 'no_answer')) {
    openSheet({
      icon: 'info', title: 'The update did not start',
      body: r === 'no_answer' ? 'Google Play did not answer. Check your internet and try again in a moment. Photo Hub and your photos are fine.'
        : 'Google Play could not start it just now - the phone may be short on space, or the internet is weak. Photo Hub and your photos are fine. Try again, or update on Photo Hub\'s page in Google Play.',
      actions: [{ label: 'Open Google Play', primary: true, onClick: async () => { if (!(await openPlay())) toast('Could not open Google Play - try again'); } }, { label: 'Not now' }],
    });
  }
}
/** Back on our own screen, and nobody said how it ended: the bar can be tapped again. Longer than Google Play gets to answer (UpdateCore.WAIT). */
function stuck() { const my = turn; setTimeout(() => { if (busy && my === turn && document.visibilityState === 'visible') { turn++; busy = false; paint(); askPlay('menu'); } }, 16000); }

function kept() { try { return JSON.parse(localStorage.getItem(PLAY_KEY) || 'null'); } catch (e) { return null; } }
function keep(v) { try { localStorage.setItem(PLAY_KEY, JSON.stringify({ ...kept(), ...v })); } catch (e) { /* asks again next time */ } }

// the person is only looking at a page: nothing open over it, not picking photos, not typing
const clear = () => document.visibilityState === 'visible' && !(document.activeElement && document.activeElement.matches('input, textarea, select, [contenteditable]'))
  && !document.querySelector('.viewer, .slideshow, .fixer, .sheet-backdrop, .send-back, .tour, .vault, .as-dlg, .selbar:not([hidden]), #mbPanel:not(.hidden)');
// nothing is going on that Google's screen would cut off: the same, and no backup and no photos coming back
const free = () => clear() && !work.words() && !work.busy();

/** Asks Google Play. how: 'open' | 'back' | 'menu' (always). -> true when it answered. */
async function askPlay(how) {
  if (busy) return false;
  if (how !== 'menu' && !mayAsk(Date.now(), kept(), how === 'open')) return false;
  if (!asking) asking = play.ask().finally(() => { asking = null; });
  const r = await asking;
  if (busy) return !!r;
  keep({ at: Date.now(), ok: !!r, ...(r ? { there: r.there } : {}) });   // no answer: what it said before still counts
  if (!r) return false;      // no internet, another Google account, not from Google Play: no bar - and one that is there already stays
  ready = r.there ? 'Google Play' : null; left = r.left; paint();
  if (left && !resumed && how !== 'menu' && mayGoOn(Date.now(), kept()) && free()) update(true);
  return true;
}

/** Asks for the newest version: the phone app Google Play, the web version the website. -> true when it got an answer (offline / blocked -> false). */
export async function checkNow() {
  if (isNative()) return askPlay('menu');
  asked = Date.now();
  try {
    const r = await fetch('./js/app.js', { cache: 'no-store' });
    if (!r.ok) return false;
    const m = (await r.text()).match(/APP_VERSION = '([\d.]+)'/);
    if (m && newer(m[1], VERSION)) { ready = m[1]; paint(); }
    return !!m;
  } catch (e) { return false; }
}
export const updateReady = () => (ready && isNative() ? 'a newer one' : ready);
export const canCheck = () => !isNative() || play.canAsk();

/** More -> "Check for updates". */
export async function checkFromMenu() {
  toast('Checking...');
  const ok = await checkNow();
  toast(ready ? 'Update ready: tap the green bar at the top' : !ok ? (isNative() ? 'Google Play did not answer: try again in a bit' : 'No connection: try again in a bit')
    : isNative() ? `Google Play has nothing newer for this phone (you have ${VERSION})` : `You have the newest Photo Hub (${VERSION})`);
}

const unseen = () => { const s = localStorage.getItem(SEEN_KEY); return !s || newer(VERSION, s); };   // another tab of the web version may have shown it meanwhile
const told = () => { try { if (unseen()) localStorage.setItem(SEEN_KEY, VERSION); } catch (e) { /* it shows again next time */ } };
function whatsNew() {
  let seen = null;
  try { seen = localStorage.getItem(SEEN_KEY); } catch (e) { return; }
  if (!seen) { told(); return; }            // a brand-new user: nothing is new
  if (!newer(VERSION, seen)) return;
  const vers = Object.keys(NOTES).filter((v) => newer(v, seen) && !newer(v, VERSION)).sort((a, b) => (newer(a, b) ? -1 : 1));
  const list = vers.flatMap((v) => NOTES[v]);
  if (!list.length) { told(); return; }
  // seen = closed by the person. The app closed before that, or with the sheet still open: it shows again the next time. A finger that was on its
  // way to something else (the bar at the bottom lies where Got it comes up) is not "seen" either: it comes when the screen had a second of rest
  const show = () => {
    try { if (!unseen()) return; } catch (e) { return; }
    if (!clear() || Date.now() - touched < 1000) { setTimeout(show, 1500); return; }
    const up = Date.now();
    openSheet({ icon: 'sparkles', title: `What's new in Photo Hub ${VERSION}`, list, actions: [{ label: 'Got it', primary: true }], stay: true, onClose: () => { if (Date.now() - up > 700) told(); } });
  };
  setTimeout(show, 1200);
}

export function start(version, o = {}) {
  VERSION = version; work = { ...work, ...o };
  document.addEventListener('pointerdown', (e) => { if (!(e.target.closest && e.target.closest('#updBar'))) touched = Date.now(); }, true);
  whatsNew();
  if (isNative()) {
    if (!play.canAsk()) return;
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (busy) stuck(); else askPlay('back'); } });
    setTimeout(() => askPlay('open'), 3000);
    return;
  }
  try {
    const was = sessionStorage.getItem(UPD_KEY);
    if (was !== null) { sessionStorage.removeItem(UPD_KEY); if (!newer(was, VERSION)) setTimeout(() => toast(`Updated: you have the newest Photo Hub (${VERSION})`), 800); }
  } catch (e) { /* private mode: no note */ }
  document.addEventListener('visibilitychange', () => {
    if (!ready && document.visibilityState === 'visible' && navigator.onLine && Date.now() - asked > (globalThis.PH_UPD_MIN_MS ?? 60000)) checkNow();
  });
  setInterval(() => { if (!ready && document.visibilityState === 'visible') checkNow(); }, 30 * 60 * 1000);
  setTimeout(() => { if (!ready) checkNow(); }, 3000);
}
