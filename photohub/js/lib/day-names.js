// day-names.js - C:\MarvelApps\photohub\www\js\lib\day-names.js
// 0.26.0 A NAME FOR A BIG DAY (Scott 12/12, step 4 "event names"): "Jake's graduation" instead of "Sat, Jun 14, 2025". Typed in by the person, kept
// on this phone only. The search and Life Story know it. (Family Hub and Day Hub keep their events inside Chrome, where this app cannot look
// without a new permission, so nothing is taken from there.)
//   'photohub.dayNames' = { 'YYYY-MM-DD': name }

const KEY = 'photohub.dayNames', DAY = /^\d{4}-\d\d-\d\d$/;
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60);
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return new Map(Object.entries(v && typeof v === 'object' ? v : {}).filter(([k, s]) => DAY.test(k) && clean(s))); } catch (e) { return new Map(); } };
let map = read();
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export const nameFor = (day) => map.get(day) || '';
export const all = () => [...map].map(([day, name]) => ({ day, name }));
/** An empty name takes it off. -> false when the phone could not keep it. */
export function setName(day, name) {
  if (!DAY.test(day)) return false;
  const was = new Map(map), s = clean(name);
  if (s) map.set(day, s); else map.delete(day);
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(map))); } catch (e) { map = was; return false; }
  for (const f of listeners) { try { f(); } catch (e) { /* a screen that left */ } }
  return true;
}
