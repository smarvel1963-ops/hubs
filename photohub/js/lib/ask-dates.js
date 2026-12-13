// ask-dates.js - C:\MarvelApps\photohub\www\js\lib\ask-dates.js
// DATES IN A SENTENCE (0.19.0, Scott 12/12): "2015", "last five years", "Christmas", "summer 2019", "the 90s", "July 4", "between 2010 and
// 2015", "since 2018", "older than five years". Plain rules, worked out on the phone. readDate(words, i, now) looks at words[i] and gives
// { used: how many words, label, from, to } (ms, to not included), or a date that comes back every year: { md: 'christmas' } / { months: [7] }.
// Days are the phone's own calendar days. (No DOM: tested in Node.)

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const NAMES = MONTHS.map((m) => m[0].toUpperCase() + m.slice(1));
const SHORT = { jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const NUM = { a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, few: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30 };
const UNIT = { day: 'day', days: 'day', week: 'week', weeks: 'week', month: 'month', months: 'month', year: 'year', years: 'year', decade: 'decade', decades: 'decade' };
const DECADES = { sixties: 1960, seventies: 1970, eighties: 1980, nineties: 1990 };
const SEASONS = { spring: [3, 4, 5], summer: [6, 7, 8], fall: [9, 10, 11], autumn: [9, 10, 11], winter: [12, 1, 2] };
const at = (y, m, d = 1) => new Date(y, m - 1, d).getTime();

export const numberOf = (w) => (/^\d{1,3}$/.test(w || '') ? Number(w) : NUM[w] || 0);
const monthOf = (w) => MONTHS.indexOf(w) + 1 || SHORT[w] || 0;
const yearOf = (w, now) => (/^(19|20)\d\d$/.test(w || '') && Number(w) <= new Date(now).getFullYear() + 1 ? Number(w) : 0);
const dayOf = (w) => { const m = /^(\d{1,2})(st|nd|rd|th)?$/.exec(w || ''); return m && Number(m[1]) >= 1 && Number(m[1]) <= 31 ? Number(m[1]) : 0; };

// ---------------------------------------------------------------- holidays (US days)
const nth = (y, m, wd, n) => { const f = new Date(y, m - 1, 1).getDay(); return 1 + ((wd - f + 7) % 7) + (n - 1) * 7; };
const lastWd = (y, m, wd) => { const l = new Date(y, m, 0); return l.getDate() - ((l.getDay() - wd + 7) % 7); };
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return [Math.floor(n / 31), (n % 31) + 1];
}
/** key -> { name, days(year) -> [[month, day], ...], labels (the reader's), words, names (albums, folders, tags) }. */
export const HOLIDAYS = {
  christmas: { name: 'Christmas', days: () => [[12, 24], [12, 25]], labels: ['christmas', 'santa claus'], words: ['christmas'] },
  thanksgiving: { name: 'Thanksgiving', days: (y) => [[11, nth(y, 11, 4, 4)]], labels: ['thanksgiving'], words: ['thanksgiving'] },
  halloween: { name: 'Halloween', days: () => [[10, 31]], labels: ['halloween'], words: ['halloween'] },
  easter: { name: 'Easter', days: (y) => [easter(y)], labels: ['easter'], words: ['easter'] },
  july4: { name: 'Fourth of July', days: () => [[7, 4]], labels: [], words: [], names: ['fourth of july', '4th of july', 'july 4'] },
  newyear: { name: "New Year's", days: () => [[12, 31], [1, 1]], labels: [], words: ['happy new year'], names: ['new year', 'new years'] },
  valentine: { name: "Valentine's Day", days: () => [[2, 14]], labels: [], words: ['valentine'], names: ['valentine'] },
  mothers: { name: "Mother's Day", days: (y) => [[5, nth(y, 5, 0, 2)]], labels: [], words: [], names: ['mother s day', 'mothers day'] },
  fathers: { name: "Father's Day", days: (y) => [[6, nth(y, 6, 0, 3)]], labels: [], words: [], names: ['father s day', 'fathers day'] },
  stpatrick: { name: "St. Patrick's Day", days: () => [[3, 17]], labels: [], words: [], names: ['st patrick'] },
  memorial: { name: 'Memorial Day', days: (y) => [[5, lastWd(y, 5, 1)]], labels: [], words: [], names: ['memorial day'] },
  labor: { name: 'Labor Day', days: (y) => [[9, nth(y, 9, 1, 1)]], labels: [], words: [], names: ['labor day'] },
  hanukkah: { name: 'Hanukkah', days: () => [], labels: ['hanukkah'], words: ['hanukkah'] },
};
const HOLI = [['christmas eve', 'christmas'], ['christmas day', 'christmas'], ['christmases', 'christmas'], ['christmas', 'christmas'], ['xmas', 'christmas'], ['thanksgiving day', 'thanksgiving'], ['thanksgiving', 'thanksgiving'], ['halloween', 'halloween'],
  ['easter', 'easter'], ['fourth of july', 'july4'], ['4th of july', 'july4'], ['july 4th', 'july4'], ['july 4', 'july4'], ['july fourth', 'july4'], ['independence day', 'july4'],
  ['new year s eve', 'newyear'], ['new years eve', 'newyear'], ['new year s day', 'newyear'], ['new year s', 'newyear'], ['new years', 'newyear'], ['valentine s day', 'valentine'], ['valentines day', 'valentine'], ['valentine s', 'valentine'], ['valentines', 'valentine'],
  ['mother s day', 'mothers'], ['mothers day', 'mothers'], ['father s day', 'fathers'], ['fathers day', 'fathers'], ['st patrick s day', 'stpatrick'], ['st patricks day', 'stpatrick'],
  ['memorial day', 'memorial'], ['labor day', 'labor'], ['hanukkah', 'hanukkah'], ['chanukah', 'hanukkah']];

const phraseAt = (w, i, phrase) => { let s = '', n = 0; while (i + n < w.length && s.length < phrase.length) { s += (n ? ' ' : '') + w[i + n]; n++; } return s === phrase ? n : 0; };
function holidayAt(w, i) { for (const [p, key] of HOLI) { const n = phraseAt(w, i, p); if (n) return { key, used: n, eve: key === 'newyear' && / eve$/.test(p) }; } return null; }
const nameFor = (h) => (h.eve ? "New Year's Eve" : HOLIDAYS[h.key].name);
/** The days of a holiday in one year as [from, to) times. */
function holidayRange({ key, eve }, y) {
  if (key === 'newyear') return eve ? [at(y, 12, 31), at(y + 1, 1, 2)] : [at(y - 1, 12, 31), at(y, 1, 2)];   // New Year's Eve and the day after it; "New Year's 2024" belongs to 2024
  const ds = HOLIDAYS[key].days(y); if (!ds.length) return null; const s = ds.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), z = s[s.length - 1]; return [at(y, s[0][0], s[0][1]), at(y, z[0], z[1] + 1)]; }

/** Is this time on that holiday (any year)? */
export function onHoliday(key, ms) {
  if (!(ms > 0)) return false;
  const d = new Date(ms), y = d.getFullYear(), m = d.getMonth() + 1, dd = d.getDate();
  return daysOf(key, y).some(([a, b]) => a === m && b === dd);
}
const dayCache = new Map();
function daysOf(key, y) { const k = key + y; if (!dayCache.has(k)) dayCache.set(k, HOLIDAYS[key].days(y)); return dayCache.get(k); }

// ---------------------------------------------------------------- one date with a start and an end
const R = (used, label, from, to) => ({ used, label, from, to });
function back(now, n, unit) {
  const d = new Date(now);
  if (unit === 'decade') d.setFullYear(d.getFullYear() - 10 * n);
  else if (unit === 'year') d.setFullYear(d.getFullYear() - n);
  else if (unit === 'month') d.setMonth(d.getMonth() - n);
  else d.setDate(d.getDate() - n * (unit === 'week' ? 7 : 1));
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
/** "2015" | "july 2015" | "july 4 2015" | "7 4 2015" (from 7/4/2015) | "2015 07 04" */
function exact(w, i, now) {
  const m = monthOf(w[i]);
  if (m) {
    const d = dayOf(w[i + 1]);
    if (d) { const y = yearOf(w[i + 2], now); if (y) return R(3, `${NAMES[m - 1]} ${d}, ${y}`, at(y, m, d), at(y, m, d + 1)); }
    const k = w[i + 1] === 'of' ? 1 : 0, y = yearOf(w[i + 1 + k], now);
    if (y) return R(2 + k, `${NAMES[m - 1]} ${y}`, at(y, m), at(y, m + 1));
    return null;
  }
  const y = yearOf(w[i], now);
  if (y) {
    if (/^\d\d$/.test(w[i + 1] || '') && /^\d\d$/.test(w[i + 2] || '') && Number(w[i + 1]) <= 12 && dayOf(w[i + 2])) return R(3, `${NAMES[Number(w[i + 1]) - 1]} ${Number(w[i + 2])}, ${y}`, at(y, Number(w[i + 1]), Number(w[i + 2])), at(y, Number(w[i + 1]), Number(w[i + 2]) + 1));
    return R(1, String(y), at(y, 1), at(y + 1, 1));
  }
  if (/^\d{1,2}$/.test(w[i] || '') && /^\d{1,2}$/.test(w[i + 1] || '') && Number(w[i]) >= 1 && Number(w[i]) <= 12 && dayOf(w[i + 1])) {
    const y2 = yearOf(w[i + 2], now) || (/^\d\d$/.test(w[i + 2] || '') ? (Number(w[i + 2]) > (new Date(now).getFullYear() % 100) + 1 ? 1900 : 2000) + Number(w[i + 2]) : 0);
    if (y2) return R(3, `${NAMES[Number(w[i]) - 1]} ${Number(w[i + 1])}, ${y2}`, at(y2, Number(w[i]), Number(w[i + 1])), at(y2, Number(w[i]), Number(w[i + 1]) + 1));
  }
  return null;
}
function season(name, y) { return name === 'winter' ? [at(y, 12), at(y + 1, 3)] : [at(y, SEASONS[name][0]), at(y, SEASONS[name][2] + 1)]; }
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** "(before) Christmas", "(since) Thanksgiving 2019": that holiday's days, without a year the last one that is over. */
function holidayGone(w, i, now) {
  const h = holidayAt(w, i), given = h && yearOf(w[i + h.used], now);
  if (!h) return null;
  for (let y = given || new Date(now).getFullYear(), k = 0; k < 2; y--, k++) { const r = holidayRange(h, y); if (r && (given || r[1] <= now)) return R(h.used + (given ? 1 : 0), `${nameFor(h)} ${y}`, r[0], r[1]); }
  return null;
}
/** The date that starts at word i, or null. words: cleaned, lower-case words. */
export function readDate(w, i, now = Date.now()) {
  const a = w[i], b = w[i + 1], nowD = new Date(now), Y = nowD.getFullYear(), tomorrow = new Date(Y, nowD.getMonth(), nowD.getDate() + 1).getTime();
  // "older than five years", "over 5 years old", "more than ten years ago"
  if ((a === 'older' || a === 'over' || (a === 'more' && b === 'than')) ) {
    let k = i + 1; if (w[k] === 'than') k++;
    const n = numberOf(w[k]), u = UNIT[w[k + 1]];
    if (n && u) { let used = k + 2 - i; if (w[i + used] === 'old' || w[i + used] === 'ago') used++; return R(used, `Over ${n} ${u}${n === 1 ? '' : 's'} old`, 0, back(now, n, u)); }
  }
  // "last five years", "past 3 months", "the last year or so"
  if (a === 'last' || a === 'past' || a === 'previous') {
    let k = i + 1; if (w[k] === 'a') k++;
    const n = numberOf(w[k]); let j = k + (n ? 1 : 0); if (n && w[j] === 'of') j++;
    const u = UNIT[w[j]];
    if (n && u) return R(j + 1 - i, `Last ${n} ${u}${n === 1 ? '' : 's'}`, back(now, n, u), tomorrow);
    if (b === 'year') return a === 'past' ? R(2, 'Last 12 months', back(now, 1, 'year'), tomorrow) : R(2, `Last year (${Y - 1})`, at(Y - 1, 1), at(Y, 1));
    if (a === 'past' && (b === 'week' || b === 'month')) return R(2, b === 'week' ? 'Last 7 days' : 'The past month', back(now, 1, b), tomorrow);
    if (b === 'month') { const f = at(Y, nowD.getMonth()), t = at(Y, nowD.getMonth() + 1); return R(2, `Last month (${NAMES[new Date(f).getMonth()]})`, f, t); }
    if (b === 'week') { const mon = new Date(Y, nowD.getMonth(), nowD.getDate() - ((nowD.getDay() + 6) % 7)).getTime(); return R(2, 'Last week', back(mon, 7, 'day'), mon); }
    if (SEASONS[b]) { for (let y = Y; y > Y - 3; y--) { const [f, t] = season(b, y); if (t <= now) return R(2, `${cap(b)} ${y}`, f, t); } }
    const m = monthOf(b);
    if (m) { const y = m < nowD.getMonth() + 1 ? Y : Y - 1; return R(2, `${NAMES[m - 1]} ${y}`, at(y, m), at(y, m + 1)); }
    const h = holidayAt(w, i + 1);
    if (h) for (let y = Y; y > Y - 2; y--) { const r = holidayRange(h, y); if (r && r[1] <= now) return { ...R(1 + h.used, `${nameFor(h)} ${y}`, r[0], r[1]), holiday: true }; }
  }
  if (a === 'this') {
    if (b === 'year') return R(2, `This year (${Y})`, at(Y, 1), at(Y + 1, 1));
    if (b === 'month') return R(2, `This month (${NAMES[nowD.getMonth()]})`, at(Y, nowD.getMonth() + 1), at(Y, nowD.getMonth() + 2));
    if (b === 'week') { const mon = new Date(Y, nowD.getMonth(), nowD.getDate() - ((nowD.getDay() + 6) % 7)).getTime(); return R(2, 'This week', mon, tomorrow); }
    if (SEASONS[b]) { const y = b === 'winter' && nowD.getMonth() < 3 ? Y - 1 : Y; const [f, t] = season(b, y); return R(2, `${cap(b)} ${y}`, f, t); }
  }
  if (a === 'today') return R(1, 'Today', tomorrow - 86400000, tomorrow);
  if (a === 'yesterday') return R(1, 'Yesterday', back(now, 1, 'day'), tomorrow - 86400000);
  // "five years ago" = that year, "two months ago" = that month
  { const n = numberOf(a), u = UNIT[b]; if (n && u && w[i + 2] === 'ago') { const d = new Date(back(now, n, u));
    if (u === 'year' || u === 'decade') return R(3, String(d.getFullYear()), at(d.getFullYear(), 1), at(d.getFullYear() + 1, 1));
    if (u === 'month') return R(3, `${NAMES[d.getMonth()]} ${d.getFullYear()}`, at(d.getFullYear(), d.getMonth() + 1), at(d.getFullYear(), d.getMonth() + 2));
    return R(3, d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), d.getTime(), d.getTime() + 86400000 * (u === 'week' ? 7 : 1)); } }
  // "the 90s", "1990s", "nineties"
  { const m = /^(?:(19|20))?(\d)0s$/.exec(a || ''); const y = DECADES[a] || (m ? (m[1] ? Number(m[1] + m[2] + '0') : (Number(m[2]) >= 3 ? 1900 : 2000) + Number(m[2]) * 10) : 0);
    if (y) return R(1, `The ${y}s`, at(y, 1), at(y + 10, 1)); }
  // "since 2018", "after 2015", "before 2010", "until july 2012"
  if (['since', 'after', 'before', 'until', 'till'].includes(a)) {
    const x = exact(w, i + 1, now) || holidayGone(w, i + 1, now);
    if (x) return a === 'since' ? R(1 + x.used, `Since ${x.label}`, x.from, tomorrow) : a === 'after' ? R(1 + x.used, `After ${x.label}`, x.to, tomorrow) : a === 'before' ? R(1 + x.used, `Before ${x.label}`, 0, x.from) : R(1 + x.used, `Until ${x.label}`, 0, x.to);
  }
  // "between 2010 and 2015", "from 2010 to 2015", "2010 to 2015" (and 2010-2015)
  { const k = a === 'between' || a === 'from' ? 1 : 0, x = exact(w, i + k, now);
    if (x) {
      const j = i + k + x.used, joiner = ['to', 'through', 'thru'].includes(w[j]) || (a === 'between' && w[j] === 'and');
      const y = exact(w, joiner ? j + 1 : j, now);
      if (y && y.to > x.from && (joiner || (x.used === 1 && y.used === 1 && y.from > x.from))) return R(k + x.used + (joiner ? 1 : 0) + y.used, `${x.label} to ${y.label}`, x.from, y.to);
      if (!k) return x;
    } }
  // "summer 2019", "summer of 2019", "summer"
  if (SEASONS[a] && !(a === 'fall' && b === 'in')) {
    const k = b === 'of' ? 1 : 0, y = yearOf(w[i + 1 + k], now);
    if (y) { const [f, t] = season(a, y); return R(2 + k, a === 'winter' ? `Winter ${y} (Dec ${y} - Feb ${y + 1})` : `${cap(a)} ${y}`, f, t); }
    return { used: 1, label: cap(a), months: SEASONS[a] };
  }
  const h = holidayAt(w, i);
  if (h && h.key === 'newyear') { const y = yearOf(w[i + h.used], now); if (y) { const r = holidayRange(h, y); return { ...R(h.used + 1, `${nameFor(h)} ${y}`, r[0], r[1]), holiday: true }; } }
  if (h) return { used: h.used, label: nameFor(h), md: h.key, holiday: true };
  // "july", "july 14" (any year). "may" / "march" as plain words ("I may ...") are not months
  const m = monthOf(a);
  if (m && !(a === 'may' && ['be', 'have', 'i', 'not'].includes(b))) {
    const d = dayOf(b);
    return d ? { used: 2, label: `${NAMES[m - 1]} ${d}`, day: [m, d] } : { used: 1, label: NAMES[m - 1], months: [m] };
  }
  return null;
}

/** Is this photo's time in that date? (d: what readDate gave) */
export function inDate(d, ms) {
  if (!(ms > 0)) return false;
  if (d.to !== undefined) return ms >= d.from && ms < d.to;
  if (d.md) return onHoliday(d.md, ms);
  const x = new Date(ms);
  if (d.day) return x.getMonth() + 1 === d.day[0] && x.getDate() === d.day[1];
  return d.months.includes(x.getMonth() + 1);
}
