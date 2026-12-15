// help.js - C:\MarvelApps\photohub\www\js\screens\help.js
// HELP (0.18.0 - Testers Community 12/03: "help"): the questions people ask, in plain words, each one tap to open. Then the tour again and
// Send feedback. Only what this copy of Photo Hub really does (the phone app and the web version differ a little).

import { icons } from '../icons.js';
import { esc } from '../ui.js';
import { isNative } from '../native/media-library.js';
import * as tour from '../lib/tour.js';
import { feedback } from './more.js';

const qa = () => {
  const app = isNative();
  return [
    ['Where are my photos kept?', 'On your phone, where they always were. Photo Hub shows them and sorts them. Albums, tags and hearts are kept on your phone too. Nothing is uploaded until you sign in for Cloud Backup or link your own PC.'],
    app ? ['Why does Photo Hub ask to see my photos?', 'So it can show them. Choose "Allow all" to see your whole library, or pick only some. You can change it any time in Android\'s settings: Apps, Photo Hub, Permissions.']
      : ['Why do I have to pick my photos?', 'A web page can only see the photos you pick for it. They stay on this phone or computer. The phone app reads your whole library.'],
    ['How do I find a photo?', app ? 'Tap the search box on Home or in Gallery. Type it the way you would say it: "Pictures of Dad from 2015", "Photos taken in Florida", "Pictures containing receipts". The small buttons show what Photo Hub understood - tap one to take it off. Things are found after the phone has had time to read your photos while it charges.'
      : 'Tap the search box on Home or in Gallery. Type it the way you would say it: "Christmas photos from the last five years", or a town, a file name or a tag you gave it. The small buttons show what Photo Hub understood - tap one to take it off. Finding people and things inside photos works in the phone app.'],
    ['What can search not find?', 'It can see a car, but not which car it is - put those in an album or tag them, then search that name. It can not tell a "before" from an "after", or very small print. "Photos I haven\'t looked at" counts from the day this version was first opened.'],
    ...(app ? [['Does search find photos that are only in my cloud?', 'Yes, once your phone has read them. It reads them by itself from small copies, only while it charges, newest first (and only on Wi-Fi, unless you chose Wi-Fi + mobile data on the Cloud page). A big library can take days or weeks. Cloud › Backup settings shows how far it is, and you can turn it off there. What is read stays on your phone.']] : []),
    ['I moved a photo. When is it in the other place?', app ? 'An album: right away. A folder (the ones your PC has too): right away when the photo is backed up. One that is not backed up yet goes to the front of the line and moves by itself as soon as your backup settings and your internet let it, also with Photo Hub closed. Until then it stays where it was. The Cloud page shows what is on its way. Your PC follows within about 10 minutes.'
      : 'An album: right away. A folder (the ones your PC has too): right away when the photo is backed up. One that is not backed up yet moves by itself once it is. Until then it stays where it was. Your PC follows within about 10 minutes.'],
    ...(app ? [['Can it back up on mobile data too?', 'Yes. On the Cloud page under Backup settings, tap Wi-Fi + mobile data. Then nothing waits for Wi-Fi. It is made for plans with unlimited data; photos and videos can use up a small plan fast. Wi-Fi only is how it starts.']] : []),
    ['What is the Organizer?', 'It shows how many photos are not organized yet and suggests a place for groups of them, with the reason. Tap OK for one group or for all the ticked ones. Nothing moves before that, Undo takes the last OK back, and nothing is ever deleted.'],
    ...(app ? [['Can it sort my papers and PDFs?', 'Yes. Open the Organizer, then Papers & Files, and pick the folder they are in. Photo Hub reads them on your phone and suggests a folder for each. You say OK, and Undo puts them back. It sees only the folder you pick. Android does not let an app have the whole Download folder, so use "Bring files in" for those. PDFs and other files are not in your cloud backup; pictures and videos in that folder are, like your others.']] : []),
    ['Does the map show exactly where I was?', 'No. A dot stands for a town, not for the spot of a photo. The map is drawn from shapes that come with Photo Hub, so no map company is told anything.'],
    ...(app ? [['Can Photo Hub learn which car is mine?', 'You can show it. Open a photo of your car and tap Photos like this one. Then tap Name it, tick the photos that show it, and give it a name. Photo Hub finds photos that look alike, but it can not tell two cars of the same kind apart, so it asks and you decide. The Organizer asks about other photos that look like it.']] : []),
    ['Can I make a photo black and white, or write on it?', 'Yes. Open the photo, tap Fix and look under Finishing touches: Look, Red eyes, Words and Size. Photo Hub saves a new copy; the original is not changed.'],
    ['How do I fix red eyes?', 'Open the photo, tap Fix, then Red eyes, and tap the red part of each eye. Only the red is taken down. Tap a ring to put it back. A very small or pale red eye may not be found.'],
    ['I took the same picture five times. Which one is best?', 'On the phone app open Duplicate Cleanup and tap Best shot? on that group. Photo Hub looks at open eyes and how sharp each one is, right on your phone, and marks the one that came out best. Nothing is ticked or moved until you say so.'],
    ['Why does Favorites suggest photos?', 'They are photos you opened, that show somebody you named, or that are in an album of yours. Tap one to give it a heart, or tap Not these and they stay away.'],
    ['What is Life Story?', 'Your photos in chapters, one for every year, the oldest first. Open Albums, then Life Story, and tap a year to see its best photos and to add a title and a few words of your own. Your words stay on this phone.'],
    ['My old scanned photos show the wrong year. Can I fix that?', 'Yes. Open the photo and tap About when, then type a year like 1985, a month if you know it, or a decade like 1980s. For many photos, pick them, tap Send to and then About when. Photo Hub puts them in that year; the files stay as they are.'],
    ['Can I name a day, like a wedding or a graduation?', 'Yes. Open Albums, then Events, open the day and tap Name. Search finds the day by that name.'],
    ['How do I make a before and after?', 'Open Albums, then Before & after, then New pair, and pick two photos. The older one is the before picture; tap Swap if it should be the other way. Drag the line to compare them. Save as one picture makes a new photo with both on it (in the phone app: Android 10 or newer).'],
    ['Can I play my photos as a slideshow?', 'Yes. Open an album, a place, a trip, a person or a search, and tap Slideshow. Tap the picture for Pause, faster and slower. Videos are left out, and a very long list shows its newest 2,000 photos. No music comes with it; Add a song plays one that is on your phone.'],
    ['How do I see every Christmas, or every birthday?', 'Open Albums, then Events. Holidays with a few photos show there by themselves, with every year together. Tap Add a birthday for the people you care about. Photo Hub goes by the day a photo was taken, so a Christmas photo taken on another day is not in it. Birthdays stay on this phone.'],
    ...(app ? [['Can I see the photos with two people in them?', 'Yes, with People on. Open one person, tap "Together with..." and pick the other one. Only photos where Photo Hub found both faces show.']] : []),
    ['Can it crop or rotate a photo?', 'Yes. Open the photo, tap Fix, then Crop or Rotate. The result is saved as a new copy and your original never changes.'],
    ['Can it fix an old or damaged photo?', 'Yes. Open the photo and tap Fix. Photo Hub looks for faded color, dull light, a color cast, grain and a tilt, and shows Before and After. Turn on Dust & scratches to take out small spots - each one gets a ring, and a tap on a ring keeps that spot or takes it out. A soft picture can be made clearer, but a badly blurred one can\'t be made sharp. A fixed copy is saved, your original never changes, and no face is ever redrawn.'],
    ...(app ? [['Can it fix a video?', 'Yes, up to 10 minutes long and 4K. Open the video and tap Fix: light, color, faded color, turn and straighten. Making the new video takes about as long as it plays, sometimes longer, and uses battery, so keep Photo Hub open. If a recording was cut off, the part that can be read can be saved. A video that no player can open may still be put back together in the Restore Lab, on Home. Photo Hub does not steady a shaky video.']] : []),
    ...(app ? [['What is the Restore Lab?', 'It is for files that are damaged: a photo that is half gray or won\'t open, a video that was cut off or won\'t play. Open Restore Lab on Home and turn it on. Photo Hub looks through your photos and videos while it is open and repairs a copy of each damaged one, as many at a time as you choose. They wait there until you say Looks good (a new copy is saved next to the original) or Leave it as it was. You can also send one there yourself with Send to. What is no longer in a file can\'t come back, and HEIC, WebP and GIF photos can\'t be repaired yet. Nothing is sent anywhere.']] : []),
    ['How do I make an album that fills itself?', 'Hold the round + at the bottom, or tap + on the Albums page. Type what should be in it, untick what does not belong, and save. With "Keep adding new ones" on, later photos that fit go in by themselves when Photo Hub is sure; the others wait in the Organizer. Take one out and it stays out.'],
    ['How do I sort photos into folders?', 'Open a photo and tap a folder in the "Send to" row. To do many, tap Select, pick them, then Send to. The photo file itself never moves or changes.'],
    ['What order are my photos in?', 'The newest first, in every album and folder, by the day the photo was taken. A photo that does not know that day goes by the day its file was made or came to your phone. If that is far off, as with an old print you scanned, open the photo and tap About when. The Photo Inbox goes by the day a photo came to this phone, and Life Story starts with your oldest year.'],
    ['Does a photo leave its old album when I move it?', 'Yes. Open the album or folder it is in and send it from there: it goes to the new place and is gone from the old one. Want it in both albums? Open it, tap Move to album, pick the new one, then tick the old one again. From All Photos, the Gallery and your phone\'s own folders (like Camera or Screenshots) it is only added: Photo Hub does not move the file on your phone.'],
    ['How do I turn on Cloud Backup?', 'Open Cloud and sign in with Google, then turn on Auto Backup. It is by invitation while we are testing. Each photo counts as backed up only after the cloud has checked it.'],
    ['How do I get my photos on a new phone?', 'Sign in with the same Google account on the new phone, then More › Get My Photos Back. Take everything or one album.'],
    app ? ['How do I free up space safely?', 'Cloud › Device Cleanup › Clean Up. It only offers photos that are in your cloud, checks each one again right then, and Android asks you before anything goes. They wait in your phone\'s trash for about 30 days.']
      : ['Can I free up space on my phone?', 'That is in the phone app. The web version never deletes anything on this phone or computer.'],
    ['What does the Private Vault do?', app ? 'Open a photo and tap Put in Vault. A copy is locked with your own code. The original stays in your phone\'s gallery until you delete it there. If you are signed in, a scrambled copy is kept in your cloud too, so your vault opens on a new phone with the same code.'
      : 'Photos you add are locked with your own code. The file you picked stays where it was. If you are signed in, a scrambled copy is kept in your cloud too, so your vault opens on another phone with the same code.'],
    ['I forgot my vault code', 'We never get your code and can not reset it. The only way back in is to erase the vault and set a new code: open the vault and tap "Forgot your code?".'],
    ['How do I delete my account?', 'Cloud › Delete my account and backups shows the steps. Your photos on the phone stay.'],
  ];
};

export async function render(root, params, ctx) {
  root.innerHTML = `<div class="screen help">
    <div class="subbar"><button class="icon-btn" id="back" aria-label="Back">${icons.back}</button><h1>Help</h1></div>
    ${qa().map(([q, a]) => `<details class="card help-q"><summary>${esc(q)}${icons.chevron}</summary><p>${esc(a)}</p></details>`).join('')}
    <button class="row" id="tour"><span class="ico">${icons.play}</span><span class="txt"><b>How Photo Hub works</b><span>The short tour again</span></span>${icons.chevron}</button>
    <button class="row" id="feedback"><span class="ico">${icons.mail}</span><span class="txt"><b>Send feedback</b><span>Ask a question or tell us what to fix</span></span>${icons.chevron}</button>
  </div>`;
  root.querySelector('#back').addEventListener('click', () => ctx.go('#more'));
  root.querySelector('#tour').addEventListener('click', () => tour.open());
  root.querySelector('#feedback').addEventListener('click', () => feedback(ctx.version));
  return null;
}
