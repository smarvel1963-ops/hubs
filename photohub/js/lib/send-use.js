// send-use.js - C:\MarvelApps\photohub\www\js\lib\send-use.js
// RANKED BY USE (11/27, Scott: "on folder we send pics to it needs them to stay in order of ranked usage so easiest most used moves to far
// left least used goes to more button"). Counts every send to a place - a home folder, one of your albums or the Private Vault - once per
// send (one photo or fifty picked at once is one send; taking a photo back out is not a send). Kept on this phone.
// rank() orders places by how often they were used; a tie goes to the one used last, then to the usual order (Family, Personal Info,
// Cool Stuff, Vault, your albums), so a brand-new phone looks exactly like before.

const KEY = 'photohub.sendUse';
let use = {};
try { use = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { use = {}; }

/** One send to this place (an album id, or 'vault'). */
export function noteSend(id) {
  if (!id) return;
  const u = use[id] || { n: 0, t: 0 };
  use[id] = { n: u.n + 1, t: Date.now() };
  try { localStorage.setItem(KEY, JSON.stringify(use)); } catch (e) { /* storage full - the order just stays as it was */ }
}

/** How many sends this place has had. */
export function sendsTo(id) { return (use[id] && use[id].n) || 0; }

/** list of { id, ... } in the usual order -> a new list, most used first. */
export function rank(list) {
  return list.map((x, i) => ({ x, i, n: sendsTo(x.id), t: (use[x.id] && use[x.id].t) || 0 }))
    .sort((a, b) => b.n - a.n || b.t - a.t || a.i - b.i)
    .map((r) => r.x);
}
