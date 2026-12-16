// update-rules.js - C:\MarvelApps\photohub\www\js\lib\update-rules.js
// WHEN THE PHONE APP ASKS GOOGLE PLAY for a newer Photo Hub (0.31.0): when it opens and when you come back to it, about once an hour at most.

export const HOUR = 60 * 60 * 1000;
export const SOON = 10 * 60 * 1000;   // no answer (no internet): ask again a little sooner

const DAY = 24 * HOUR;

/** last: { at, ok, there } from the time before - at = when, ok = Google Play answered, there = it had a newer one. opening = the app just opened. */
export function mayAsk(now, last, opening = false) {
  if (!last || !(last.at > 0) || last.at > now) return true;   // never asked, or the phone's clock was set back
  if (opening && last.there) return true;                      // there was one: the button must be back after you close and open the app
  return now - last.at >= (last.ok ? HOUR : SOON);
}

/** May an update that was left half done go on by itself (nobody tapped)? Once a day at most, and not on a day the person went back out of it
 *  (last.out) - Google's screen must never be a trap. The bar is there all the time: "Finish now". */
export const mayGoOn = (now, last) => [last && last.auto, last && last.out].every((t) => !(t > 0) || t > now || now - t >= DAY);
