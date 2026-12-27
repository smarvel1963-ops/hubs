// ask.js - C:\MarvelApps\photohub\www\js\lib\ask.js
// PHOTO SEARCH WITH PLAIN SENTENCES (0.19.0, Scott 12/12). The Gallery's box and its "See all" page share this. lib/ask-parse.js turns the
// sentence into parts (Dad / 2015 / Beach ...); here each part is looked up in what the phone and the app already know and the photos that
// fit EVERY part come back, newest first. Nothing is sent anywhere and no AI service is asked.
//   person   the photos of that person in People, plus albums / tags / folders with the name
//   thing    what the phone's reader saw (lib/things.js), the pet finder, plus albums / tags / folders / file names with the word
//   which    one kind of a thing the reader can't tell apart (a Mustang): only by name - and it says so when there is none
//   place    where the photo was taken (Places), plus albums / tags / folders with the name
//   trip     a trip from Trips, with every photo and video of its days - also the ones with no location
//   date, type, favorites, "only in the cloud", "not looked at in 5 years", and any other word (file name, album, tag, folder, words read)
// "Search inside these": each new sentence is a line of its own; the photos must fit all lines.

import * as search from '../native/search.js';
import * as faces from '../native/faces.js';
import * as pets from '../native/pets.js';
import { getItems } from '../native/media-library.js';
import { parse, placeWords } from './ask-parse.js';
import { inDate, HOLIDAYS } from './ask-dates.js';
import { THINGS, ONE_OF, nameOf, single } from './things.js';
import { tagsOf } from './tags.js';
import { albumList, inAlbums } from './mine.js';
import { shaOf } from './album-sync.js';
import * as folderIndex from './folder-index.js';
import * as places from './places.js';
import * as placeSync from './place-sync.js';
import * as trips from './trips.js';
import * as special from './special-days.js';
import * as viewed from './viewed.js';
import * as library from './library.js';
import * as pairs from './pairs.js';
import * as account from './account.js';
import * as rough from './rough.js';         // 0.26.0 "about 1985"
import * as dayNames from './day-names.js';   // 0.26.0 "Jake's graduation"
import { shownName } from './names.js';   // 0.39.0 a renamed photo is found by its new name

const { norm } = search;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const EXTRA_MAX = 3000;      // photos the reader found that the library list does not have (an older phone app), at most
const DAY = 86400000;
export const ME = 'photohub.me';   // which person in People is you (asked once, kept on this phone)

/** Which person in People is "me": the person's id, or ''. */
export const meId = () => { try { return localStorage.getItem(ME) || ''; } catch (e) { return ''; } };
export const setMe = (id) => { try { if (id) localStorage.setItem(ME, String(id)); else localStorage.removeItem(ME); } catch (e) { /* asked again next time */ } };

// ---------------------------------------------------------------- what this library knows (kept a minute)
const within = (p, ms, d) => Promise.race([Promise.resolve(p).catch(() => d), new Promise((ok) => setTimeout(() => ok(d), ms))]);
let know = null, knowAt = 0, knowing = null;
/** Forget what is remembered about people, places, folders and trips (something was renamed or moved). */
let gen = 0;   // 0.36.0 (review 2): a look-up already running when forget() is called does not keep its old answer
export function forget() { know = null; knowAt = 0; gen++; }
account.onChange(() => forget());   // another account has its own places and folders
try { globalThis.addEventListener('photohub:people', () => forget()); } catch (e) { /* no window (tests) */ }   // 0.36.0 a name added or changed on People counts at once
async function knowledge() {
  if (know && Date.now() - knowAt < 60000) return know;
  if (knowing) return knowing;
  const my = gen;
  knowing = (async () => {
    const peopleP = faces.available() ? faces.status().then((s) => (s.on ? faces.people({ all: true }) : [])) : [];
    // the cloud's part (places and folder names) gets a short wait; when it comes later the next search has it
    const [people, here, cloud, folders] = await Promise.all([within(peopleP, 3000, []), within(places.locatedItems(), 6000, []), within(placeSync.cloudLocated(), 4000, null), within(folderIndex.load(), 4000, null)]);
    const located = [...here, ...(cloud || [])], pl = new Map();
    for (const x of located) if (!pl.has(x.p)) pl.set(x.p, x.l);
    const v = { people: people.filter((p) => !p.hidden), located, at: new Map(located.map((x) => [String(x.item.id), x.p])), places: [...pl].map(([p, l]) => ({ p, l })), folders: [...(folders || folderIndex.peek()).folders.values()], trips: null, get birthdays() { return special.birthdays(); }, get me() { return meId(); } };
    v.placeWords = placeWords(v.places);
    if (my === gen) { know = v; knowAt = cloud && folders ? Date.now() : Date.now() - 50000; }   // something was slow: looked up again in 10 seconds
    return v;
  })().finally(() => { knowing = null; });
  return knowing;
}
async function tripList(k) {
  if (!k.trips) k.trips = (async () => (await trips.list().catch(() => [])).map((t) => ({ ...t, ids: new Set(t.items.map((i) => String(i.id))) })))();
  return k.trips;
}

// ---------------------------------------------------------------- names: albums, tags, folders (phone and cloud), file names
const ASCII = /^[\x00-\x7f]*$/;
const cleanText = (s) => { const l = String(s || '').toLowerCase(); return ASCII.test(l) ? ` ${l.replace(/[^a-z0-9]+/g, ' ').trim()} ` : ` ${norm(l)} `; };
const esc = (w) => w.replace(/[^a-z0-9 ]/g, '\\$&').replace(/ +/g, '[^a-z0-9]+');
/** fn(text) = true when one of these words (cleaned, also as a plural or the single) is in it, whole. One pattern, so 100,000 file names are quick. */
function wordTest(ws) {
  const all = [...new Set(ws.flatMap((w) => [w, `${w}s`, single(w)]))].filter(Boolean), plain = all.filter((w) => ASCII.test(w));
  const re = plain.length ? new RegExp(`(?:^|[^a-z0-9])(?:${plain.map(esc).join('|')})(?![a-z0-9])`) : null;
  return (t) => { const l = String(t || '').toLowerCase(); if (ASCII.test(l)) return !!re && re.test(l); const c = cleanText(l); return all.some((w) => c.includes(` ${w} `)); };
}
const onDays = (days) => (it) => { if (!(it.date > 0) || it.rough) return false; const x = new Date(it.date); return days.has(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`); };
/** 0.26.0 review: "Trip to the lake", "Class of 1985 reunion" - the name of a big day, typed as you wrote it (or two words of it and more). Those
 *  photos are found whatever else the words could mean. -> { names, on(item) } or null */
function dayCalled(s) {
  const plain = (t) => cleanText(String(t).replace(/['\u2019]/g, '')), w = plain(s), one = w.trim(); if (one.length < 3) return null;
  const l = dayNames.all().filter((d) => { const c = plain(d.name); return c === w || (one.includes(' ') && c.includes(w)); });
  return l.length ? { names: [...new Set(l.map((d) => d.name))], on: onDays(new Set(l.map((d) => d.day))) } : null;
}
/** -> fn(item) = true when an album, tag, folder or (files) the file's own name has one of these words. */
async function named(ws, k, { files = false } = {}) {
  ws = [...new Set(ws.map((w) => norm(w)).filter((w) => w.length >= 2))];
  if (!ws.length) return () => false;
  const hit = wordTest(ws);
  const inA = inAlbums(albumList().filter((a) => hit(a.name)).map((a) => a.id));
  const shas = new Set();
  for (const f of k.folders) if (hit(f.p)) for (const s of f.shas) shas.add(s);
  const days = new Set(dayNames.all().filter((d) => hit(d.name)).map((d) => d.day));   // 0.26.0 a big day you named
  const onDay = onDays(days);
  const buckets = new Map(), tagHit = new Map();
  const memo = (m, t) => { if (!m.has(t)) m.set(t, hit(t)); return m.get(t); };
  return (it) => (it.bucketName && !it.cloud && memo(buckets, it.bucketName)) || tagsOf(it).some((t) => memo(tagHit, t)) || (files && (hit(it.name) || (it.cloud ? false : hit(shownName(it)))))
    || (shas.size > 0 && shas.has(shaOf(it) || '')) || inA(it) || (days.size > 0 && onDay(it));
}
const idsTest = (...sets) => { const l = sets.filter((s) => s && s.size); return (it) => l.some((s) => s.has(String(it.id))); };
const setsOf = (...sets) => { const u = new Set(); for (const s of sets) for (const id of s || []) u.add(id); return u; };

/** The reader's photos for things: what it saw (labels), and words that mean the thing -> { ids, sure }. Empty without a reader. */
const readThing = async (t) => (await search.findThingsSure([t]))[0];
/** A phrase read in the photo (every word of it). */
async function readWords(phrase) {
  const ps = norm(phrase).split(' ').filter(Boolean);
  const each = ps.length ? await search.findEach(ps).catch(() => null) : null;
  if (!each) return new Set();
  const [a, ...rest] = each.slice().sort((x, y) => x.size - y.size);
  return new Set([...a].filter((id) => rest.every((s) => s.has(id))));
}

// ---------------------------------------------------------------- one part -> { test(item), ids (what the reader gave), soft, note }
// 0.20.0 sure(item): of the photos that pass the test, the ones it is sure of (no sure = all of them): a date, a place, a person or a name is
// sure; a word read in the photo, one weak label or a bit of a file name is not.
async function resolve(part, k, all) {
  if (part.kind === 'any') {
    const rs = await Promise.all(part.any.map((p) => resolve(p, k, all)));
    const hard = rs.filter((r) => !r.soft);
    return { test: (it) => hard.some((r) => r.test(it)), sure: (it) => hard.some((r) => r.test(it) && sureOf(r, it)), ids: setsOf(...hard.map((r) => r.ids)), soft: !hard.length, note: rs.map((r) => r.note).find(Boolean) };
  }
  const r = await one(part, k, all);
  if (!part.not || r.soft) return r;
  // "not Dad", "not a screenshot": a photo nobody looked at yet would pass too, so that is never sure. "Not 2015" or "not a video" is a fact.
  const fact = (part.kind === 'date' && !part.date.md) || ['type', 'fav', 'where'].includes(part.kind);
  return { ...r, test: (it) => !r.test(it), sure: fact ? null : () => false, ids: null };
}
const sureOf = (r, it) => !r.sure || r.sure(it);
async function one(part, k, all) {
  switch (part.kind) {
    case 'date': {
      const onDate = (it) => (it.rough ? rough.inDate(part.date, it.rough) : inDate(part.date, it.date));
      if (!part.date.md) return { test: onDate };
      const h = HOLIDAYS[part.date.md];   // the days themselves, and photos that show or say it ("Christmas" tree, card, album)
      const [seen, byName] = await Promise.all([readThing({ labels: h.labels, words: h.words }), named([...(h.names || []), ...h.words], k, { files: true })]);
      const t = idsTest(seen.ids), s = idsTest(seen.sure);
      return { test: (it) => onDate(it) || t(it) || byName(it), sure: (it) => onDate(it) || s(it) || byName(it), ids: seen.ids };
    }
    case 'type': return { test: (it) => it.type === part.id };
    case 'fav': return { test: (it) => library.isFav(it) || it.favorite === true };
    case 'where': return { test: (it) => (part.id === 'cloud') === !!it.cloud };
    case 'color': return { soft: true, test: () => true, note: `Photo Hub can't search by color yet, so "${part.label}" was left out.` };
    case 'pair': return { soft: true, test: () => true, note: `${pairs.list().length ? 'Your before & after pairs are in Albums, under Before & after.' : 'To put a before and an after photo side by side, open Albums, then Before & after.'} These are the photos for the rest of what you typed.` };
    case 'unseen': {
      const at = await viewed.reader(), since = viewed.since(), cut = Date.now() - part.days * DAY;
      const day = new Date(since).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
      const known = since <= cut;
      return { test: (it) => (part.days ? rough.hasDate(it) && it.date < cut && at(it) < cut && (known || !at(it)) : !at(it)),
        note: known ? '' : `Photo Hub started noting which photos you open on ${day}. These are ${part.days ? `photos from over ${part.num} ${part.unit}${part.num === 1 ? '' : 's'} ago` : 'the photos'} you have not opened since then - it can't know about before that.` };
    }
    case 'me': {
      const id = meId(), who = id && k.people.find((p) => String(p.id) === id);
      if (who) return person([id], [], k);
      return { soft: true, test: () => true, askMe: k.people.length > 0, note: k.people.length ? '' : "Photo Hub doesn't know which person is you yet. Turn on People, then it can ask you - so \"me\" was left out." };
    }
    case 'person': return person(part.ids, [part.w, part.label], k);
    case 'birthday': {   // 0.23.0 the day itself, every year (or the year they turned that old), and what says so by name (an album "Mom's birthday party", like a holiday)
      const l = special.birthdays().filter((b) => part.ids.includes(b.id)), age = part.age || 0, known = l.filter((b) => b.y), use = age && known.length ? known : l;
      const byName = age ? () => false : await named(l.flatMap((b) => [`${b.name} birthday`, `${b.name} s birthday`]), k, { files: true });
      const onDay = (it) => { if (!(it.date > 0) || it.rough) return false; const x = new Date(it.date); return use.some((b) => special.onBirthday(b, x) && (!age || !b.y || x.getFullYear() === b.y + age)); };
      return { test: (it) => onDay(it) || byName(it), why: `No photos taken on ${use.map((b) => (age && b.y ? special.dayLabel({ ...b, y: b.y + age }) : `${special.dayLabel({ ...b, y: 0 })} in any year`)).join(' or ')}.`,
        note: age && !known.length ? `Photo Hub does not know the year ${l[0] ? l[0].name : 'they'} was born, so these are the birthdays of every year. Add the year on Events.` : '' };
    }
    case 'family': {
      const [f, words, byName] = await Promise.all([faces.findEach([part.w]).catch(() => null), readWords(part.w), named([part.w, single(part.w)], k, { files: true })]);
      const ids = setsOf(f && f[0], words), t = idsTest(ids);
      const s = idsTest(f && f[0]);
      return { test: (it) => t(it) || byName(it), sure: (it) => s(it) || byName(it), ids, why: `No one is named "${part.label}" in People yet, and no album, tag or folder has that name.` };
    }
    case 'place': {
      const at = k.at, keys = part.keys, byName = await named([part.w], k);
      const inPlace = (p) => !!p && keys.some((x) => p === x || (x.endsWith('|') && p.startsWith(x)));
      return { test: (it) => inPlace(at.get(String(it.id))) || byName(it), why: k.located.length ? `No photo has a location in ${part.label}.` : 'Photo Hub has not read where your photos were taken yet - open Places once.' };
    }
    case 'thing': return thing(part, k);
    case 'which': {
      const [words, byName] = await Promise.all([readWords(part.w), named([part.w], k, { files: true })]);
      const t = idsTest(words), [a, which] = ONE_OF[part.of] || ['it', 'which one'];
      return { test: (it) => t(it) || byName(it), sure: byName, ids: words, swap: { label: nameOf(part.of), say: part.of },
        why: `Photo Hub can see ${a}, but not ${which}. It looks for "${part.label}" in your albums, tags, folders and the words in a photo.`,
        note: `"${part.label}" was found by name (an album, tag, folder or words in the photo) - Photo Hub can see ${a}, but not ${which}.` };
    }
    case 'cruise': return cruise(k, all);
    case 'trip': return trip(part, k, all);
    default: return word(part, k);
  }
}

async function person(ids, names, k) {
  const sets = await Promise.all(ids.map((id) => faces.photoIds(id).catch(() => new Set())));
  const all = setsOf(...sets), t = idsTest(all), byName = await named(names, k);
  return { test: (it) => t(it) || byName(it), ids: all };
}
async function thing(part, k) {
  const t = THINGS[part.id];
  const [seen, petIds, byName] = await Promise.all([readThing(t), t.pets && pets.available() ? pets.ids(t.pets).catch(() => null) : null, named([part.w, ...t.say.slice(0, 1)], k, { files: true })]);
  let ids = setsOf(seen.ids, petIds), say = '';
  const strong = idsTest(seen.sure, petIds);
  // nothing seen: the word written in a photo ("dog" on a sign)
  if (!ids.size) { ids = await readWords(part.w); if (ids.size) say = `"${part.label}" was found as a word in these photos - Photo Hub did not see it as a thing yet.`; }
  const has = idsTest(ids), file = t.file, byFile = (it) => !!file && file.some((f) => `${it.cloud ? '' : it.bucketName || ''} ${it.name || ''}`.toLowerCase().includes(f));
  return { test: (it) => has(it) || byName(it) || byFile(it), sure: (it) => strong(it) || byName(it) || byFile(it),
    ids, note: say, why: search.available() ? `Photo Hub has not seen ${part.label.toLowerCase()} in your photos${(await stillReading()) ? ' so far - it is still reading them' : ''}.` : 'Finding things in photos works in the Photo Hub phone app. Here, search looks at names, dates, albums and tags.' };
}
async function stillReading() { const [s, c] = await Promise.all([search.status(), search.cloudStatus()]); return s.read < s.total || (!!c && !c.off && c.read < c.total); }

/** A cruise has no label of its own: albums, tags, folders and words that say "cruise" - and then the whole trip around them. */
async function cruise(k, all) {
  const [seen, byName] = await Promise.all([search.findThings([{ labels: [], words: ['cruise', 'carnival cruise', 'royal caribbean', 'norwegian cruise', 'cruise line'] }]), named(['cruise', 'cruises'], k, { files: true })]);
  const ids = seen[0], t = idsTest(ids), clue = (it) => t(it) || byName(it);
  const ts = await tripList(k), clues = all.filter(clue);
  const on = ts.filter((x) => clues.some((c) => !c.rough && c.date >= startOf(x.start) && c.date < endOf(x.end)));
  const inTrips = tripTest(on, k), named1 = clues.filter(byName), sureTrips = tripTest(on.filter((x) => named1.some((c) => !c.rough && c.date >= startOf(x.start) && c.date < endOf(x.end))), k);
  return { test: (it) => clue(it) || inTrips(it), sure: (it) => byName(it) || sureTrips(it), ids, why: 'Photo Hub can\'t see a cruise by itself. Put one photo of it in an album or tag named "cruise" and the whole trip is found.',
    note: 'Photo Hub can\'t see a cruise by itself: these come from albums, tags, folders and words that say "cruise", with the whole trip around them.' };
}
const startOf = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const endOf = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); };
/** Every photo and video of these trips' days, except ones known to be taken somewhere else (at home the same day). */
function tripTest(list, k) {
  const days = list.map((t) => ({ a: startOf(t.start), b: endOf(t.end), ids: t.ids }));
  return (it) => days.some((t) => t.ids.has(String(it.id)) || (!it.rough && it.date >= t.a && it.date < t.b && !k.at.has(String(it.id))));
}
async function trip(part, k, all) {
  let ts = await tripList(k);
  let vague = false;   // a part of the trip that could not be checked
  const notes = [], got = ts.length;
  const why = got ? 'None of your trips fits that.' : 'Photo Hub finds trips from where your photos were taken, and it has not found one yet. Open Trips once so it can look.';
  let extra = null;
  for (const q of part.q || []) {
    if (q.kind === 'cruise') {
      const c = await cruise(k, all); notes.push(c.note); extra = c;
      ts = ts.filter((t) => all.some((it) => !it.rough && it.date >= startOf(t.start) && it.date < endOf(t.end) && c.test(it)));
      if (!part.last && !part.first) continue;
    } else {
      const r = await resolve(q, k, all);
      if (r.note) notes.push(r.note);
      if (r.soft) { vague = true; continue; }
      const inT = (t) => { const f = tripTest([t], k); return all.filter((it) => f(it) && r.test(it)).length; };
      const n = new Map(ts.map((t) => [t, inT(t)])), two = ts.filter((t) => n.get(t) >= 2);   // two beach photos make a beach vacation; one could be a chance, so only when no trip has two
      ts = two.length && q.kind !== 'place' && q.kind !== 'person' ? two : ts.filter((t) => n.get(t) > 0);
    }
  }
  if (part.last) ts = ts.slice(0, part.last); else if (part.first) ts = ts.slice(-part.first);
  const f = tripTest(ts, k), plain = extra && !part.last && !part.first && (part.q || []).length === 1;
  if (ts.length && (part.last || part.first || ts.length <= 3)) notes.unshift(`${ts.length === 1 ? 'That trip is' : 'Those trips are'} ${ts.map((t) => `${t.name} (${t.when})`).join(', ')}.`);
  return { test: (it) => f(it) || (!!plain && extra.test(it)), sure: vague ? () => false : extra ? (it) => sureOf(extra, it) : null, trips: ts, note: notes.filter(Boolean).join(' '), why: extra && !ts.length ? extra.why : why };
}

async function word(part, k) {
  const { raw, w } = part, pieces = w ? w.split(' ') : [];
  const [each, people, byName] = await Promise.all([pieces.length ? search.findEach(pieces).catch(() => null) : null, pieces.length ? faces.findEach(pieces).catch(() => null) : null, named([w], k)]);
  const hits = pieces.map((p, i) => setsOf(each && each[i], people && people[i]));
  const s0 = hits.slice().sort((a, b) => a.size - b.size);
  const ids = s0.length ? new Set([...s0[0]].filter((id) => s0.every((s) => s.has(id)))) : new Set();
  const st = w ? search.stem(w) : '', months = raw.length >= 3 ? MONTHS.map((m, i) => (m.startsWith(raw) ? i : -1)).filter((i) => i >= 0) : [];
  const starts = (t) => raw.length >= 3 && t.startsWith(raw);
  const inA = inAlbums(raw.length >= 2 ? albumList().filter((a) => a.name.toLowerCase().includes(raw)).map((a) => a.id) : []);
  const loose = [w, st].filter((x) => x && x !== raw && ASCII.test(x) && x.includes(' ')), re = loose.length ? new RegExp(loose.map(esc).join('|')) : null;
  const inText = (t) => {
    const l = String(t || '').toLowerCase();
    if (l.includes(raw) || (!!st && st !== raw && st.length >= 3 && l.includes(st)) || (w && l.includes(w))) return true;
    if (ASCII.test(l)) return !!re && re.test(l);
    const c = w ? cleanText(l) : ''; return !!c && (c.includes(w) || c.includes(st));
  };
  const who = people && people.length ? new Set([...people[0]].filter((id) => people.every((s) => s.has(id)))) : new Set();
  return { ids, sure: (it) => who.has(String(it.id)) || byName(it), test: (it) => ids.has(String(it.id)) || inText(it.name) || (!!it.bucketName && !it.cloud && inText(it.bucketName)) || (!!tagsOf(it).length && inText(tagsOf(it).join(' ')))
    || (months.length > 0 && it.date > 0 && months.includes(new Date(it.date).getMonth())) || (it.type === 'video' ? starts('videos') : starts('photos') || starts('pictures')) || (starts('favorites') && it.favorite === true)
    || inA(it) || byName(it) };
}

// ---------------------------------------------------------------- the whole search
/** "dog\nbeach" -> the sentences typed one after another ("Search inside these"). */
export const stepsOf = (text) => String(text || '').split('\n').map((s) => s.trim()).filter(Boolean);

// The same sentence read a little over a year from now: a date that is another one then ("last July", "before Christmas", "two months ago")
// moves; "2015", "Christmas" and "since 2018" do not.
const dayAfter = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); };
export function movesOn(text, k, gone = new Set(), now = Date.now()) {
  const later = now + 400 * DAY, flat = (parts) => parts.flatMap((p) => (p.kind === 'any' ? flat(p.any) : p.kind === 'trip' ? [p, ...flat(p.q || [])] : [p]));
  const read = (s, step, t) => flat(parse(s, k, t).parts.filter((p) => !gone.has(`${step}~${p.key}`))).map((p) => ({ p, end: p.date && p.date.to === dayAfter(t) }));
  for (const [step, s] of stepsOf(text).entries()) {
    const a = read(s, step, now), b = read(s, step, later);
    for (let i = 0; i < a.length; i++) {
      const { p, end } = a[i], q = b[i];
      if (p.kind === 'unseen' || (p.kind === 'trip' && p.last > 0)) return p.label;
      if (p.kind !== 'date' || p.date.to === undefined) continue;
      if (!q || q.p.kind !== 'date' || q.p.date.from !== p.date.from || (q.p.date.to !== p.date.to && !(end && q.end))) return p.label;
    }
  }
  return '';
}

/**
 * ask(text, { off, keep, items }) -> {
 *   list    the photos that fit, newest first
 *   chips   what it understood: [{ key, label, step, off, soft }]   (key goes in `off` to take it off)
 *   notes   what to know about this answer (how a trip was found, what it can't do)
 *   none    when nothing fits: { lines: which part had no match, drop: [{ key, label, n }] = what taking one off gives, swap: { key, label, text } }
 *   askMe   the people to choose from, when "me" was typed and Photo Hub does not know who that is yet
 *   read    true when the phone's reader helped;   plain  true when only small words were typed (all photos)
 *   sure(it) true for the photos of the list it is sure of (0.20.0) - never when a part was left out (a color, "me" without People);
 *   moves   the words that will mean other photos later on ("last vacation", "last summer", "five years ago"), or '';   parts = the parts still on;   trips = the trips it was about }
 */
export async function ask(text, { off = [], keep = () => true, items = null } = {}) {
  const steps = stepsOf(text), gone = new Set(off);
  const all = items || (await library.load()).list, k = await knowledge();
  const parts = [];
  steps.forEach((s, step) => { for (const p of parse(s, k).parts) { const key = `${step}~${p.key}`; if (!parts.some((x) => x.id === key)) parts.push({ id: key, step, part: p, off: gone.has(key) }); } });
  const on = parts.filter((p) => !p.off);
  const rs = await Promise.all(on.map(async (p) => ({ p, r: await resolve(p.part, k, all) })));
  const hard = rs.filter((x) => !x.r.soft);
  let pool = all;
  // photos the reader found that are not in the list on hand (an older phone app gives only the newest): fetched, then the same test
  const reader = hard.filter((x) => x.r.ids && x.r.ids.size);
  if (reader.length) {
    const have = items ? new Set(all.map((it) => String(it.id))) : library.peek().byId;
    const sets = reader.map((x) => x.r.ids).sort((a, b) => a.size - b.size);
    const extra = [...sets[0]].filter((id) => !have.has(id) && !id.startsWith('c:') && sets.every((s) => s.has(id))).sort((a, b) => Number(b) - Number(a)).slice(0, EXTRA_MAX);
    const more = extra.length ? await itemsFor(extra) : [];
    if (more.length) pool = all.concat(rough.apply(more)).sort(library.newest);
  }
  const called = steps.map((s, i) => (parts.some((p) => p.step === i && p.off) ? null : dayCalled(s))), onStep = (i, it) => !!called[i] && called[i].on(it);
  const bare = steps.map((s, i) => i).filter((i) => called[i] && !hard.some((x) => x.p.step === i));   // nothing else to go by in those words
  const fits = (skip) => pool.filter((it) => keep(it) && hard.every((x) => x === skip || x.r.test(it) || onStep(x.p.step, it)) && bare.every((i) => onStep(i, it)));
  const list = hard.length || keep ? fits(null) : pool;
  const named1 = called.filter((c) => c && list.some((it) => c.on(it))).flatMap((c) => c.names);
  const notes = [...new Set([...(named1.length ? [`${named1.slice(0, 3).map((n) => `"${n}"`).join(', ')} is a name you gave a big day, so its photos are here.`] : []), ...rs.filter((x) => !bare.includes(x.p.step)).map((x) => (x.r.soft || list.length ? x.r.note : '')).filter(Boolean)])];
  const out = { list, notes, sure: (it) => hard.length === rs.filter((x) => !bare.includes(x.p.step)).length && hard.every((x) => onStep(x.p.step, it) || (x.r.test(it) && sureOf(x.r, it))), moves: movesOn(text, k, gone), parts: on.map((p) => p.part), trips: rs.flatMap((x) => x.r.trips || []), read: search.available(), plain: !parts.length, none: null, askMe: rs.some((x) => x.r.askMe) ? k.people.filter((p) => p.name) : null,
    chips: parts.map((p) => ({ key: p.id, label: (p.part.not ? 'Not ' : '') + p.part.label, step: p.step, off: p.off, soft: rs.some((x) => x.p === p && x.r.soft) })) };
  if (!list.length && hard.length) {
    const lines = [], drop = [];
    let swap = null;
    for (const x of hard) {
      const aloneHas = pool.some((it) => keep(it) && x.r.test(it));
      if (!aloneHas) {
        lines.push({ label: x.p.part.label, why: x.r.why || '' });
        if (x.r.swap && !swap) swap = { key: x.p.id, label: x.r.swap.label, text: stepsOf(text).map((s, i) => (i === x.p.step ? swapWord(s, x.p.part, x.r.swap.say) : s)).join('\n') };
      }
    }
    if (hard.length > 1) for (const x of hard) { const n = fits(x).length; if (n) drop.push({ key: x.p.id, label: x.p.part.label, n }); }
    out.none = { lines, drop: drop.sort((a, b) => b.n - a.n).slice(0, 4), swap };
  }
  return out;
}
function swapWord(sentence, part, say) { const ws = sentence.split(/\s+/); ws.splice(part.i, part.end - part.i, say === 'livingroom' ? 'living room' : say); return ws.join(' '); }

// photos already fetched are kept a minute, so each pause in typing doesn't ask the phone for them all again
const itemCache = new Map();
let itemCacheAt = 0;
async function itemsFor(ids) {
  if (Date.now() - itemCacheAt > 60000) { itemCache.clear(); itemCacheAt = Date.now(); }
  const need = ids.filter((id) => !itemCache.has(id));
  for (let i = 0; i < need.length; i += 500) {
    const part = need.slice(i, i + 500), got = await getItems(part).catch(() => []);
    for (const id of part) itemCache.set(id, null);   // null = no longer on the phone
    for (const it of got) if (it) itemCache.set(String(it.id), it);
  }
  return ids.map((id) => itemCache.get(id)).filter(Boolean);
}
