// ask-parse.js - C:\MarvelApps\photohub\www\js\lib\ask-parse.js
// A PLAIN SENTENCE -> WHAT TO LOOK FOR (0.19.0, Scott 12/12: "Pictures of Dad from 2015", "All our cruise vacations", "Videos from our last
// vacation"). Rules only, worked out on the phone: no AI service, nothing sent. parse(text, vocab, now) -> { parts } in the order typed:
//   { kind, label, key, ... }  kind = date | birthday | person | me | family | place | thing | which | trip | type | fav | where | unseen | pair | color | word
// Every part is a chip the person can take off. Small words ("pictures of", "all our", "containing") are dropped. vocab says what this
// library knows: { people: [{ id, name }], places: [{ p: 'US|FL|Miami', l: 'Miami, FL' }], birthdays: [{ id, name, person }], me: the person that is you }. (No DOM: tested in Node.)

import { norm } from '../native/search.js';
import { readDate, numberOf } from './ask-dates.js';
import { thingFor, whichFor, nameOf, COLORS } from './things.js';

const FILLER = new Set(('a an the of from in at on all any every each my our mine ours i we us you your show find give get see pull bring up look looking search searching containing contains contain with have has had having that which who were was is are am be been '
  + 'taken took take shot by to and for some please want need stuff thing things ones one everything where when during while there this these those it its her his their them him she he they they re around near inside into out about like showing including include '
  + 'photo photos picture pictures pic pics image images snapshot snapshots shots media library album albums folder folders or also just only me can could would do did does s').split(' '));
const PHOTO = new Set(['photo', 'photos', 'picture', 'pictures', 'pic', 'pics', 'image', 'images']);
const VIDEO = new Set(['video', 'videos', 'clip', 'clips', 'movie', 'movies']);
const FAV = new Set(['favorite', 'favorites', 'favourite', 'favourites', 'hearted', 'hearts', 'loved']);
const TRIP = new Set(['vacation', 'vacations', 'trip', 'trips', 'getaway', 'getaways', 'travels', 'roadtrip']);
const IN = new Set(['in', 'at', 'to', 'near', 'around']);
const FAMILY = { dad: ['dad', 'daddy', 'father', 'pop'], mom: ['mom', 'mommy', 'mother', 'mama'], grandma: ['grandma', 'grandmother', 'granny', 'nana', 'mamaw'], grandpa: ['grandpa', 'grandfather', 'papaw', 'pawpaw', 'granddad'],
  wife: ['wife'], husband: ['husband'], son: ['son'], daughter: ['daughter'], brother: ['brother'], sister: ['sister'], uncle: ['uncle'], aunt: ['aunt'], cousin: ['cousin'], kids: ['kids', 'children', 'kid', 'child'], grandkids: ['grandkids', 'grandchildren', 'grandson', 'granddaughter'], family: ['family'] };
const FAMILY_OF = new Map(Object.entries(FAMILY).flatMap(([k, l]) => l.map((w) => [w, k])));
const STATES = { alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY',
  louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT', virginia: 'VA', washington: 'WA',
  'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY', 'puerto rico': 'PR' };
const ABBR = new Map(Object.entries(STATES).map(([n, a]) => [a, n]));
const cap = (s) => s.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
const qualifies = (p) => !p.not && (['thing', 'which', 'word', 'place', 'family', 'person', 'cruise', 'birthday'].includes(p.kind) || (p.kind === 'date' && !!p.date.md));   // "beach vacation", "Christmas trip"
const MAXP = 5;   // the longest name looked for ("salt lake city utah" ...)

/** The places this library knows, by the words people type: phrase -> [place key or start of keys]. */
export function placeWords(places) {
  const m = new Map(), add = (w, p) => { const k = norm(w); if (k.length < 2) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(p); };
  for (const { p, l } of places || []) {
    const [c, a, n] = String(p).split('|');
    add(n, p);
    if (c === 'US') { if (a) add(`${n} ${a}`, p); for (const w of ['usa', 'united states', 'america', 'the us']) add(w, 'US|'); } else { const country = String(l || '').split(', ').slice(1).join(', '); add(country, c + '|'); add(`${n} ${country}`, p); }
  }
  for (const [n, a] of Object.entries(STATES)) add(n, `US|${a}|`);
  return m;
}

/** The typed words: { raw (lower case), orig, n (cleaned; "walmart's" -> "walmart s"), c (one cleaned word) }. */
export function words(text) {
  const out = [];
  for (const orig of String(text || '').split(/\s+/).filter(Boolean)) {
    const raw = orig.toLowerCase().replace(/^[("'\u201c\u2018]+|[)"'\u201d\u2019?!,.;:]+$/g, ''), n = norm(raw);
    if (n) out.push({ raw, orig, n }); else if (raw) out.push({ raw, orig, n: '' });
  }
  return out;
}

/** text -> { parts: [...], filler: true when only small words were typed }. */
export function parse(text, vocab = {}, now = Date.now()) {
  const tk = words(text), parts = [], placeMap = vocab.placeWords || placeWords(vocab.places);
  // dates need one word each ("2010-2015", "7/4/2015", "mother's" -> more words); keep which typed word each came from
  const flat = [], from = [];
  tk.forEach((t, i) => { for (const p of t.n ? t.n.split(' ') : []) { flat.push(p); from.push(i); } });
  const startOf = tk.map((t, i) => from.indexOf(i));
  const placeLabel = new Map((vocab.places || []).map((x) => [x.p, x.l]));
  const people = (vocab.people || []).filter((p) => p.name).map((p) => ({ ...p, w: norm(p.name) })).filter((p) => p.w);
  const n = (i) => (tk[i] ? tk[i].n : '');
  const join = (i, k) => tk.slice(i, i + k).map((t) => t.n).join(' ');
  let neg = false, or = false, lastEnd = -1;   // lastEnd: the typed word right after the last part
  const add = (part, i, used) => {
    part.key = `${part.kind}:${part.id || part.label.toLowerCase()}`;
    if (neg) { part.not = true; part.key = '-' + part.key; neg = false; }
    part.i = i; part.end = i + used;
    const prev = parts[parts.length - 1];
    if (or && prev && !part.not && !prev.not) {
      const l = prev.kind === 'any' ? prev.any : [prev];
      parts[parts.length - 1] = { kind: 'any', any: [...l, part], label: [...l, part].map((x) => x.label).join(' or '), key: [...l, part].map((x) => x.key).join('|'), i: prev.i, end: part.end };
    } else if (!parts.some((x) => x.key === part.key)) parts.push(part);
    or = false; lastEnd = i + used;
    return used;
  };

  function at(i) {
    const w = n(i);
    // "haven't looked at (in five years)", "never opened"
    { let k = i, hit = false;
      if (['haven t', 'havent', 'hadn t'].includes(n(k))) { k++; hit = true; } else if (['have', 'has'].includes(n(k)) && n(k + 1) === 'not') { k += 2; hit = true; } else if (n(k) === 'never') { k++; hit = true; } else if (n(k) === 'not') { k++; hit = true; }
      if (hit) {
        while (['even', 'been', 'ever', 'really'].includes(n(k))) k++;
        if (['looked', 'seen', 'opened', 'viewed', 'watched'].includes(n(k))) {
          const word = n(k); k++; if (word === 'looked' && ['at', 'through', 'over'].includes(n(k))) k++;
          let j = k; while (['in', 'for', 'over', 'the', 'last', 'past', 'at', 'least'].includes(n(j))) j++;
          const num = numberOf(n(j)), u = /^(day|week|month|year|decade)s?$/.exec(n(j + 1));
          if (num && u) { const days = num * { day: 1, week: 7, month: 30.44, year: 365.25, decade: 3652.5 }[u[1]]; return add({ kind: 'unseen', days, num, unit: u[1], label: `Not looked at in ${num} ${u[1]}${num === 1 ? '' : 's'}` }, i, j + 2 - i); }
          return add({ kind: 'unseen', days: 0, label: 'Never looked at' }, i, k - i);
        }
      } }
    if (['without', 'except', 'excluding', 'not', 'minus'].includes(w)) { neg = true; return 1; }
    if (w === 'no' && i + 1 < tk.length) { neg = true; return 1; }
    if (w === 'or') { if (parts.length && lastEnd === i) or = true; return 1; }
    // "before and after"
    if ((w === 'before' && ['and', '&'].includes(tk[i + 1] && (tk[i + 1].n || tk[i + 1].raw)) && n(i + 2) === 'after')) return add({ kind: 'pair', label: 'Before and after' }, i, 3);
    // where the photo is
    if (join(i, 4) === 'only in the cloud' || join(i, 4) === 'only in my cloud') return add({ kind: 'where', id: 'cloud', label: 'Only in the cloud' }, i, 4);
    if (['on this phone', 'on my phone', 'on the phone'].includes(join(i, 3))) return add({ kind: 'where', id: 'phone', label: 'On this phone' }, i, 3);
    // a trip: "our last vacation", "last two trips"
    if (w === 'last' || w === 'latest' || w === 'newest' || (w === 'most' && n(i + 1) === 'recent') || w === 'first') {
      let k = i + (w === 'most' ? 2 : 1); const num = numberOf(n(k)); if (num) k++;
      const q = [];   // "last cruise vacation", "last Florida trip"
      while (k < tk.length && !TRIP.has(n(k)) && q.length < 3) q.push(k++);
      if (TRIP.has(n(k))) {
        const word = num > 1 || /s$/.test(n(k)) ? 'vacations' : 'vacation';
        const inner = q.length ? parse(tk.slice(q[0], k).map((t) => t.orig).join(' '), vocab, now).parts : [];
        return tripPart({ last: w === 'first' ? 0 : num || 1, first: w === 'first' ? num || 1 : 0, q: inner, word }, i, k + 1);
      }
    }
    if (TRIP.has(w)) {
      const q = []; let begin = i;
      while (parts.length && parts[parts.length - 1].end === begin && qualifies(parts[parts.length - 1]) && q.length < 3) { const x = parts.pop(); q.unshift(x); begin = x.i; }
      return tripPart({ q, word: /s$/.test(w) ? 'vacations' : 'vacation' }, begin, i + 1);
    }
    if (w === 'cruise' || w === 'cruises') return add({ kind: 'cruise', label: 'Cruise' }, i, 1);
    // "Mom's birthday", "my birthday": a birthday you typed in (0.23.0, lib/special-days.js) - with no such birthday the words are read as before
    { const b = birthdayAt(i); if (b) return add({ kind: 'birthday', id: b.ids.join('+'), ids: b.ids, age: b.age, label: b.label }, i, b.used); }
    // "Mother's Day", "Christmas Eve": a holiday of two words or more is the day, also when People has a Mom (review 12/12)
    { const d = dateAt(i); if (d && d.date.holiday && d.date.used >= 2) return add(d, i, d.n); }
    // people you named (a whole name, or one word of it) - before months and things, so "Rose" is a person when you have a Rose
    { const p = personAt(i); if (p) return add({ kind: 'person', ids: p.ids, label: p.label, w: p.w }, i, p.used); }
    if (w === 'me' || w === 'myself') {
      const pv = n(i - 1);
      if (w === 'myself' || ['of', 'and', 'with', '&', 'just', 'only'].includes(pv) || (tk[i - 1] && tk[i - 1].raw === '&') || (n(i + 1) === 'and' && !['show', 'give', 'find', 'get'].includes(pv)) || tk.length === 1) return add({ kind: 'me', label: 'Me' }, i, 1);
      return 1;
    }
    // a date
    { const d = dateAt(i); if (d) return add(d, i, d.n); }
    if (VIDEO.has(w)) return add({ kind: 'type', id: 'video', label: 'Videos' }, i, 1);
    if (FAV.has(w)) return add({ kind: 'fav', label: 'Favorites' }, i, 1);
    const place = placeAt(i);
    if (place && (IN.has(n(i - 1)) || place.strong)) return add({ kind: 'place', keys: place.keys, label: place.label, w: place.w }, i, place.used);
    for (let k = Math.min(3, tk.length - i); k > 0; k--) {
      const th = thingFor(join(i, k)); if (th) return add({ kind: 'thing', id: th, label: nameOf(th), w: join(i, k) }, i, k);
      const wh = whichFor(join(i, k)); if (wh) return add({ kind: 'which', of: wh, label: cap(join(i, k)), w: join(i, k) }, i, k);
    }
    if (place) return add({ kind: 'place', keys: place.keys, label: place.label, w: place.w }, i, place.used);
    if (FAMILY_OF.has(w)) return add({ kind: 'family', label: cap(w), w, id: w }, i, 1);
    if (COLORS.has(w) && i + 1 < tk.length) {   // "red car" - not "Red River"
      for (let k = Math.min(3, tk.length - i - 1); k > 0; k--) if (thingFor(join(i + 1, k)) || whichFor(join(i + 1, k))) return add({ kind: 'color', label: cap(w), w }, i, 1);
    }
    // "two dogs", "a few cars": the number says nothing the reader could check
    if (numberOf(w) && i + 1 < tk.length) for (let k = Math.min(3, tk.length - i - 1); k > 0; k--) if (thingFor(join(i + 1, k)) || whichFor(join(i + 1, k))) return 1;
    if (FILLER.has(w) || (!w && !/[a-z0-9]/i.test(tk[i].raw))) return 1;
    if (/ s$/.test(w) && w.split(' ').length === 2 && FILLER.has(w.split(' ')[0])) return 1;
    return add({ kind: 'word', label: tk[i].orig.replace(/^["'(]+|["'),.;:!?]+$/g, ''), raw: tk[i].raw, w }, i, 1);
  }

  /** The date that starts at typed word i, as a part; n = how many typed words (whole ones only). */
  function dateAt(i) {
    if (!(startOf[i] >= 0)) return null;
    const d = readDate(flat, startOf[i], now);
    if (!d) return null;
    const e = startOf[i] + d.used, last = from[e - 1];
    return last !== undefined && (e === flat.length || from[e] !== last) ? { kind: 'date', label: d.label, date: d, n: last + 1 - i } : null;
  }

  function tripPart(t, i, end) {
    // "vacation in Mexico", "trip to Florida"
    let e = end;
    if (['to', 'in', 'at', 'through'].includes(n(e))) { const pl = placeAt(e + 1); if (pl) { t.q.push({ kind: 'place', keys: pl.keys, label: pl.label, w: pl.w, key: 'place:' + pl.label }); e += 1 + pl.used; } }
    const what = t.q.map((x) => x.label).join(' '), word = t.word;
    const label = t.last ? (t.last > 1 ? `Last ${t.last} ${what ? what + ' ' : ''}vacations` : `Last ${what ? what + ' ' : ''}vacation`) : t.first ? (t.first > 1 ? `First ${t.first} vacations` : `First ${what ? what + ' ' : ''}vacation`) : what ? `${what} ${word}` : 'Vacations';
    add({ kind: 'trip', label: label[0].toUpperCase() + label.slice(1), last: t.last || 0, first: t.first || 0, q: t.q }, i, e - i);
    return e - (at.i0 || i);
  }

  function birthdayAt(i) {
    const list = (vocab.birthdays || []).map((b) => ({ ...b, w: norm(b.name) })).filter((b) => b.w);
    if (!list.length) return null;
    for (let k = Math.min(MAXP, tk.length - i - 1); k > 0; k--) {
      if (!/^birthdays?$/.test(n(i + k))) continue;
      const nth = k > 1 ? /^(\d{1,3})(st|nd|rd|th)$/.exec(n(i + k - 1)) : null, age = nth ? Number(nth[1]) : 0;   // "Mom's 64th birthday"
      const typed = join(i, nth ? k - 1 : k), mine = typed === 'my', words1 = [typed.replace(/ s$/, ''), typed.replace(/([^s ])s$/, '$1')];   // "mom's", "moms"
      let hit = mine ? list.filter((b) => b.w === 'me' || (vocab.me && String(b.person) === String(vocab.me))) : list.filter((b) => words1.includes(b.w));
      // one word of the name ("Grandma" of Grandma Rose) - but not "the" of "The Twins" or "my" of "My Love"
      if (!hit.length && !words1[0].split(' ').every((x) => FILLER.has(x))) hit = list.filter((b) => words1.some((x) => ` ${b.w} `.includes(` ${x} `)));
      const fam = !hit.length && words1.find((x) => FAMILY_OF.has(x));
      if (fam) hit = list.filter((b) => FAMILY[FAMILY_OF.get(fam)].some((a) => ` ${b.w} `.includes(` ${a} `)));
      const old = age ? `${nth[0]} ` : '';
      if (hit.length) return { used: k + 1, age, ids: hit.map((b) => b.id), label: mine ? `My ${old}birthday` : hit.length === 1 ? (hit[0].w === 'me' ? `My ${old}birthday` : `${hit[0].name}${/s$/i.test(hit[0].name) ? "'" : "'s"} ${old}birthday`) : `${cap(words1[0])} ${old}birthdays` };
    }
    return null;
  }

  function personAt(i) {
    if (!people.length || !n(i)) return null;
    const dateNext = /^\d/.test(n(i + 1)) || (n(i + 1) === 'of' && /^\d/.test(n(i + 2))), dateBefore = ['in', 'since', 'before', 'after', 'last', 'this', 'during', 'until'].includes(n(i - 1));
    for (let k = Math.min(MAXP, tk.length - i); k > 0; k--) {
      const phrase = join(i, k).replace(/ s$/, '');   // "dad's"
      if (k === 1 && phrase.length < 2) return null;
      const al = k === 1 ? FAMILY[FAMILY_OF.get(phrase)] || null : null;
      let hit = people.filter((p) => p.w === phrase);
      if (!hit.length) hit = people.filter((p) => ` ${p.w} `.includes(` ${phrase} `));
      if (!hit.length && al) hit = people.filter((p) => al.some((a) => ` ${p.w} `.includes(` ${a} `)));
      if (!hit.length) continue;
      if (k === 1 && (FILLER.has(phrase) || TRIP.has(phrase) || VIDEO.has(phrase))) return null;
      if (k === 1 && (dateNext || dateBefore) && readDate([phrase], 0, now)) return null;   // "in May", "April 2019" = the month
      if (k === 1 && IN.has(n(i - 1)) && placeMap.has(phrase)) return null;                   // "in Virginia" = the state
      return { used: k, ids: hit.map((p) => String(p.id)), label: hit.length === 1 ? hit[0].name : cap(phrase), w: phrase };
    }
    return null;
  }

  function placeAt(i) {
    if (!n(i)) return null;
    if (/^[A-Z]{2}$/.test(tk[i].orig.replace(/[,.?!]/g, '')) && /[a-z]/.test(text)) { const a = tk[i].orig.replace(/[,.?!]/g, ''), st = ABBR.get(a); if (st) return { used: 1, keys: [`US|${a}|`], label: cap(st), w: st, strong: true }; }
    for (let k = Math.min(MAXP, tk.length - i); k > 0; k--) {
      const ph = join(i, k), keys = placeMap.get(ph);
      if (!keys) continue;
      if (k === 1 && FILLER.has(ph)) return null;
      const state = STATES[ph];
      // "Miami, Florida": the town and its state together
      if (k === 1 || k === 2) { const nx = STATES[join(i + k, 2)] ? [join(i + k, 2), 2] : STATES[n(i + k)] ? [n(i + k), 1] : null;
        if (nx && !state) { const inState = [...keys].filter((x) => x.startsWith(`US|${STATES[nx[0]]}|`)); if (inState.length) return { used: k + nx[1], keys: inState, label: `${cap(ph)}, ${STATES[nx[0]]}`, w: ph, strong: true }; } }
      return { used: k, keys: [...keys], label: (keys.size === 1 && placeLabel.get([...keys][0])) || cap(ph), w: ph, strong: !!state || k > 1 };
    }
    return null;
  }

  for (let i = 0; i < tk.length;) { at.i0 = i; i += Math.max(1, at(i)); }
  const filler = !parts.length;
  if (filler && tk.length && tk.every((t) => !t.n || FILLER.has(t.n)) && tk.some((t) => PHOTO.has(t.n)) && tk.length === 1) parts.push({ kind: 'type', id: 'image', label: 'Photos', key: 'type:image', i: 0, end: 1 });
  return { parts, filler };
}
