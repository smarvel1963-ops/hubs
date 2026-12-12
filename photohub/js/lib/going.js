// going.js - C:\MarvelApps\photohub\www\js\lib\going.js
// WORK THAT STOPS IF PHOTO HUB IS CLOSED (0.18.0): photos coming back from the cloud, photos being locked into the vault. Whoever does the
// work says so here, and "Leave Photo Hub?" (lib/back.js) tells the person before they go.
const now = new Map();
export const start = (key, words) => { now.set(key, words); };
export const end = (key) => { now.delete(key); };
/** What would stop, in plain words ('' = nothing). */
export const words = () => [...now.values()].join(' ');
