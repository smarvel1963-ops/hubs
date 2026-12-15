// lab.js - C:\MarvelApps\photohub\www\js\lib\lab.js
// RESTORE LAB (0.29.0, Scott 12/15: "a button that turns photo and video repair on, with a setting for how many to repair at a time ... everything that needs
// repair sits in its own folder, and he moves each one out once he's satisfied with it"; "Start with repairing damaged photos and corrupted videos").
//   - off until the person turns it on. Then Photo Hub looks through the photos and videos on the phone while it is open (a quick look at every file), and
//     again at the new ones each time it opens. While the Restore Lab page is open it also reads every photo to the end (slow): that finds the rest.
//   - the damaged ones are in the Lab. So many at a time are repaired ("How many at a time"); when those are all moved out, the next ones follow.
//   - "Looks good" = the repaired one is saved as a new photo or video next to the original and goes into the original's albums. "Leave it as it was" = nothing
//     is saved. The originals never change, and nothing is in the gallery before the person says so. All on the phone, nothing is sent.
// This file is the list and the order of the work (also tested without a phone, tests/lab.test.js). The phone side: native/lab.js. The page: screens/lab.js.

export const SIZES = [1, 5, 10, 25];
const KEY = 'photohub.lab', MOST_WAIT = 200, MOST_CANT = 200, MOST_SEEN = 3000, UNDO_MS = 9000;
const fresh = () => ({ on: false, batch: 10, open: 10, after: 0, deep: 0, had: 0, past: 0, end: false, deepEnd: false, list: '', scope: '', items: {}, seen: [] });   // after, deep = the newest number looked at (quickly, to the end); had = how many that were
const print = (i) => `${i.name}|${i.size}`;

/**
 * phone: what native/lab.js gives - count, next, repair, keep, drop, sweep (see LabPlugin.java). store: { get(), set(text) }. can(): may work now (the
 * app is on the screen and may see the photos). wait(ms). kept(item, r): after a repaired one was saved (albums, backup). scope(): 'granted' or 'limited' (only
 * the photos the person picked).
 */
export function createLab({ phone, store, can = () => true, wait = (ms) => new Promise((r) => setTimeout(r, ms)), kept = () => {}, scope = () => 'granted', now = () => Date.now() }) {
  let s = fresh(), running = false, again = false, opened = false, why = '', counted = -1e9, total = 0, seen = 0, deepSeen = 0, working = '', swept = false, said = [], first = true, known = false;
  const saving = new Set(), cbs = new Set(), gone = new Map();   // gone: left as it was a moment ago, Undo can bring it back
  try { const p = JSON.parse(store.get() || 'null'); if (p && typeof p === 'object') s = { ...fresh(), ...p, items: p.items && typeof p.items === 'object' ? p.items : {}, seen: Array.isArray(p.seen) ? p.seen : [] }; } catch (e) { /* a new list */ }
  const save = () => { try { store.set(JSON.stringify(s)); } catch (e) { /* no room left: kept until the app closes */ } };
  const tell = () => { for (const f of cbs) { try { f(); } catch (e) { /* a screen that is gone */ } } };
  const changed = () => { save(); tell(); };
  const all = () => Object.values(s.items), in_ = (st) => all().filter((i) => i.st === st).sort((a, b) => a.at - b.at || Number(a.id) - Number(b.id));
  const keyOf = (id, video) => `${video ? 'v' : 'i'}${id}`;
  function done(i) { const p = print(i); if (!s.seen.includes(p)) s.seen.push(p); if (s.seen.length > MOST_SEEN) s.seen.splice(0, s.seen.length - MOST_SEEN); }   // never found again
  const through = (i, r) => { done(i); if (r && r.name && r.size > 0) done(r); };   // "Looks good": the new one is not found as a damaged one later
  const out = (i) => { if (i.state || i.st === 'ready') done(i); delete s.items[i.key]; };   // one that was sent here by hand and not looked at yet can still be found later

  // A file that closes Photo Hub while it is looked at or repaired: the phone side writes down which one it was, and passes over it after the second time (LabCore.Watch). It says
  // stop when that happens too often: then the Lab turns itself off, so Photo Hub opens as before.

  const room = () => { if (!s.open && !in_('ready').length) { s.open = s.batch; save(); } return s.open > 0; };
  const nextOne = () => { const w = in_('wait'); return why === 'FULL' ? null : w.find((i) => i.asked) || (s.on && w.length && room() ? w[0] : null); };   // a full phone: they all wait, the ones sent by hand first in line

  function found(bad) {
    let n = 0; const have = new Set(all().map(print));
    for (const b of bad || []) {
      const i = { id: String(b.id), video: !!b.video, state: String(b.state || ''), name: String(b.name || ''), size: Number(b.size) || 0, modified: Number(b.modified) || 0, taken: Number(b.taken) || 0 }, k = keyOf(i.id, i.video);
      if (s.items[k] || have.has(print(i)) || s.seen.includes(print(i))) continue;
      s.items[k] = { ...i, key: k, st: 'wait', at: now() }; n++;
    }
    return n;
  }
  const restart = () => { s.after = 0; s.deep = 0; s.had = 0; s.past = 0; s.end = false; s.deepEnd = false; seen = 0; deepSeen = 0; };
  async function counting() {
    const sc = scope();   // other photos may be seen now than the last time (picked ones only: they can be other ones each time). The ones that are through are not found again
    if (s.scope && s.scope !== sc || sc === 'limited' && first) restart(); s.scope = sc; first = false;
    let c = await phone.count({ after: s.after, clear: s.clear || '' }); counted = now(); known = true; s.clear = '';
    if (c.list && s.list && c.list !== s.list) {   // Android made its list anew: every number can be another photo now. The repaired ones stay, the rest is looked for again
      for (const i of all()) if (i.st !== 'ready') delete s.items[i.key];
      restart(); s.list = c.list; save();
      const d = await phone.count({ after: 0, clear: `list ${c.list}` }); total = d.total; tell(); return;
    }
    if (c.list) s.list = c.list;
    if (c.seen > s.had) {   // older ones showed up behind us: a video that was still being made, or many (a memory card)
      if (c.seen - s.had > 20 || !c.back) restart(); else { s.after = c.back; s.deep = Math.min(s.deep, s.after); }
      c = await phone.count({ after: s.after });
    }
    s.had = c.seen; total = c.total; seen = c.seen; if (c.left > 0) { s.end = false; s.deepEnd = false; } else s.end = true;
    changed();
  }
  /** Photo Hub was closed by these files too often: the Lab turns itself off, also for the ones that were sent here by hand. */
  const halt = () => { s.on = false; s.stopped = true; for (const i of in_('wait')) i.asked = false; changed(); };
  async function look(deep) {
    const r = await phone.next({ after: deep ? s.deep : s.after, deep, ms: opened ? 1200 : 800 });
    if (r.stop) { halt(); return; }
    found(r.bad); s.past += r.past || 0;
    if (deep) { s.deep = r.last; deepSeen += r.checked; if (r.end) s.deepEnd = true; } else { s.after = r.last; seen += r.checked; s.had += r.checked; if (r.end) { s.end = true; if (!s.first) s.first = now(); } }
    changed();
  }
  const cant = (i, w) => { i.st = 'cant'; i.why = w; i.asked = false; const l = in_('cant'); for (const o of l.slice(0, Math.max(0, l.length - MOST_CANT))) { done(o); delete s.items[o.key]; } };
  async function mend(i) {
    working = i.key; changed();
    let r = null, code = '';
    try { r = await phone.repair({ id: i.id, video: i.video, key: i.key, skip: i.skip || 0, name: i.name, size: i.size, anew: i.anew || '' }); } catch (e) { code = (e && e.code) || 'FAILED'; }
    working = ''; if (r && r.stop) { halt(); return; } if (!(r && r.why === 'FULL')) delete i.anew;   // anew = the name of this request: the phone takes each one once, so a photo that closes Photo Hub can't do so at every start
    if (s.items[i.key] !== i) { changed(); return; }   // taken off the list meanwhile
    if (r && r.ok) { if (!i.asked && s.open > 0) s.open--; if (r.state) i.state = r.state; i.st = 'ready'; i.asked = false; i.tries = 0; i.r = { ...r, t: now() }; if (i.last) i.r.more = false; }
    else if (i.skip && (r || code !== 'GONE')) { i.skip = 0; i.last = true; }   // no other way to put it together: back to the first one
    else if (r && r.why === 'FINE') { if (i.asked) said.push({ name: i.name, video: i.video, sure: !!r.sure }); delete s.items[i.key]; }
    else if (r && r.why === 'FULL') why = 'FULL';
    else if (r) { if (r.state) i.state = r.state; cant(i, r.why || 'LITTLE'); }
    else if (code === 'GONE') delete s.items[i.key];
    else if (code === 'BIG') cant(i, 'BIG');
    else { i.tries = (i.tries || 0) + 1; if (i.tries > 1) cant(i, 'FAILED'); }
    changed();
  }
  /** One piece of work. -> how long to rest after it, or -1 when there is nothing to do now. */
  async function one() {
    if (!swept) {
      swept = true; const r = await phone.sweep({ keys: in_('ready').map((i) => i.key) }).catch(() => null);
      for (const g of (r && r.saved) || []) { const i = s.items[g.key]; if (!i || i.st !== 'ready' || saving.has(g.key)) continue; through(i, g); delete s.items[g.key]; changed(); try { await kept(i, g); } catch (e) { /* it is saved */ } }   // saved, and Photo Hub was closed before it heard so
    }
    const i = nextOne(); if (i) { await mend(i); return opened ? 50 : 700; }
    if (!s.on) return -1;
    if (now() - counted > 5 * 60000 || s.scope !== scope()) { await counting(); return 20; }
    if (in_('wait').length >= MOST_WAIT) return -1;   // enough for now: it goes on when these are through
    if (!s.end) { await look(false); return opened ? 60 : 900; }
    if (opened && !s.deepEnd && total) { if (!deepSeen) deepSeen = (await phone.count({ after: s.deep })).seen; await look(true); return 60; }
    return -1;
  }
  let going = Promise.resolve();
  const loop = () => { if (running) again = true; else { running = true; going = work(); } return going; };
  async function work() {
    try { let bad = 0; do { again = false; for (;;) { if (!can()) break; let t; try { t = await one(); bad = 0; } catch (e) { if (++bad > 2) break; t = 3000; } if (t < 0) break; if (t) await wait(t); } } while (again && bad < 3); } finally { running = false; tell(); }
  }

  const lab = {
    onChange(f) { cbs.add(f); return () => cbs.delete(f); },
    /** Everything the page needs. */
    view() {
      const ready = in_('ready'), waiting = in_('wait');
      const doing = !s.on ? '' : !s.end ? 'first' : !s.deepEnd && (total || !known) ? 'closer' : 'done';
      return { on: s.on, batch: s.batch, open: s.open, ready, wait: waiting, cant: in_('cant'), working, total, seen: Math.min(seen, total), deepSeen: Math.min(deepSeen, total), doing, known, past: Math.min(s.past, total), full: why === 'FULL', saving: [...saving], stopped: !!s.stopped, said: said.slice(), hold: s.on && waiting.length > 0 && !s.open && ready.length > 0 };
    },
    /** A short line for Home. '' = nothing to say yet. */
    line() {
      const v = lab.view(), n = v.ready.length, w = v.wait.length;
      if (n) return `${n} repaired - have a look`;
      if (!v.on) return w + v.cant.length ? `${w + v.cant.length} in the Lab` : 'Repairs damaged photos and videos';
      if (w) return `${w} to repair`;
      if (v.doing === 'first') return v.total ? `Looking through your photos: ${Math.round((100 * v.seen) / v.total)}%` : 'Looking through your photos';
      return v.cant.length ? `${v.cant.length} could not be repaired` : 'No damaged photos or videos found';
    },
    kick() { return loop(); },
    /** Back in Photo Hub: room may have been made in another app. */
    back() { if (why === 'FULL') why = ''; return loop(); },
    /** The page is open (or closed again): the work goes faster, and photos are read to the end. */
    page(on) { opened = on; if (on) { if (now() - counted > 20000) counted = -1e9; if (why === 'FULL') why = ''; loop(); } else said = []; },
    /** Off also stops the ones that were sent here by hand: they wait, until it is on again or they are taken off the list. */
    setOn(on) { s.on = !!on; if (!on) for (const i of in_('wait')) i.asked = false; s.stopped = false; why = ''; if (on) { counted = -1e9; s.clear = `on${now()}`; if (!s.open && !in_('ready').length) s.open = s.batch; } changed(); if (on) loop(); },
    setBatch(n) { if (!SIZES.includes(n)) return; s.batch = n; s.open = Math.max(0, n - in_('ready').length); changed(); loop(); },
    /** The next ones now, also when some are still in the Lab. */
    more() { s.open = s.batch; changed(); loop(); },
    /** From the Send to menu: look at these now and repair them if they are damaged - also when the Lab is off. -> how many are in the Lab now: 200 can wait at a time */
    add(items) {
      if (why === 'FULL') why = '';   // room may have been made
      let n = 0, free = Math.max(0, MOST_WAIT - in_('wait').length);
      for (const it of items || []) {
        if (!it || it.cloud || it.web || !it.id) continue;
        const k = keyOf(it.id, it.type === 'video'), old = s.items[k]; if (!(old && old.st !== 'cant') && free-- <= 0) break; n++;
        if (old) { if (old.st !== 'ready') { old.st = 'wait'; old.asked = true; old.tries = 0; old.anew = `a${now()}`; } continue; }
        s.items[k] = { id: String(it.id), key: k, video: it.type === 'video', state: '', name: it.name || '', size: Number(it.size) || 0, modified: Number(it.dateModified) || 0, taken: Number(it.dateTaken) || 0, st: 'wait', asked: true, at: now() + n / 1000 };
      }
      changed(); loop(); return n;
    },
    /** "Looks good": saved next to the original. Throws when the phone would not save it (it stays in the Lab then). */
    async keep(key) {
      const i = s.items[key]; if (!i || i.st !== 'ready' || saving.has(key)) return null;
      saving.add(key); tell(); let r; try { r = await phone.keep({ key, id: i.id, video: i.video, ext: i.r.ext, name: i.name, size: i.size, taken: i.taken, modified: i.modified }); }
      catch (e) { if (e && e.code === 'GONE' && s.items[key]) { i.st = 'wait'; i.asked = true; delete i.r; changed(); loop(); } throw e; } finally { saving.delete(key); tell(); }
      through(i, r); delete s.items[key]; changed(); try { await kept(i, r); } catch (e) { /* it is saved; only its albums are missing */ } loop(); return r;
    },
    /** "Leave it as it was": out of the Lab, nothing is saved. -> a function that brings it back (for a few seconds). */
    leave(key) {
      const i = s.items[key]; if (!i || saving.has(key)) return () => false;
      out(i); gone.set(key, i); changed();
      const t = setTimeout(() => { if (gone.delete(key) && i.st === 'ready' && !s.items[key]) phone.drop({ key }).catch(() => {}); }, UNDO_MS); if (t && t.unref) t.unref();
      loop();
      return () => { if (!gone.delete(key)) return false; clearTimeout(t); s.seen = s.seen.filter((x) => x !== print(i)); s.items[key] = i; changed(); return true; };
    },
    /** A video without its index can often be put together in more than one way. */
    otherWay(key) { const i = s.items[key]; if (!i || saving.has(key) || i.st !== 'ready' || !i.r || !i.r.more) return; i.st = 'wait'; i.asked = true; i.skip = (i.r.at || 0) + 1; delete i.r; changed(); loop(); },
    tryAgain(key) { const i = s.items[key]; if (!i || i.st !== 'cant') return; i.st = 'wait'; i.asked = true; i.tries = 0; i.skip = 0; i.last = false; i.anew = `a${now()}`; changed(); loop(); },
    /** Everything that still waits for repair, off the list. -> a function that brings it back */
    clearWait() { const l = in_('wait').filter((i) => i.key !== working); for (const i of l) { i.asked = false; out(i); } changed(); return () => { for (const i of l) if (!s.items[i.key]) { s.items[i.key] = i; s.seen = s.seen.filter((x) => x !== print(i)); } changed(); loop(); }; },
    clearCant() { for (const i of in_('cant')) { done(i); delete s.items[i.key]; } changed(); },
    /** Originals the person deleted leave the list by themselves. here: the numbers that are still on the phone. */
    prune(here) { const h = new Set(here.map(String)); let n = 0; for (const i of all()) if (i.st !== 'ready' && i.key !== working && !h.has(i.id)) { delete s.items[i.key]; n++; } if (n) changed(); },
    heard() { said = []; },
  };
  return lab;
}

const long = (ms) => { const t = Math.round(ms / 1000); return t < 60 ? `${t} second${t === 1 ? '' : 's'}` : `${Math.floor(t / 60)} min${t % 60 ? ` ${t % 60} sec` : ''}`; };
const pct = (k) => `${k >= 99.95 ? 100 : k >= 10 ? Math.min(99, Math.round(k)) : Math.max(1, Math.round(k))}%`;
/** What is wrong with it, in plain words. */
export function wrong(i) {
  const v = i.video;
  return { CUT: v ? 'The end of the video is missing' : 'A part at the end is missing', HOLE: 'It is broken in the middle', GAPS: 'It is broken in the middle', TINT: 'From one place on, the light or the colors are wrong', HEAD: 'The start of the file is broken', NOINDEX: 'The recording was never finished', EMPTY: 'The file is empty', KIND: v ? 'This phone can\'t play it' : 'This phone can\'t show it', NOT: 'Nothing in it can be read' }[i.state] || (v ? 'Asked to look at this video' : 'Asked to look at this photo');
}
/** What the repair did. */
export function did(i) {
  const r = i.r || {}, k = pct(Number(r.kept) || 0), sound = r.hadSound && !r.sound ? ' The sound could not be saved.' : '';
  if (i.video) {
    if (r.how === 'CUT') return `${r.wholeMs > r.ms + 900 ? `The first ${long(r.ms)} of ${long(r.wholeMs)} play again. The rest is not in the file.` : 'It plays to its end again.'}${sound}`;
    if (r.how === 'GAPS') return `${r.wholeMs > r.ms + 900 ? `The first ${long(r.ms)} of ${long(r.wholeMs)} play again. What comes after is broken.` : 'It plays again.'} The broken bits are jumped over, so the picture can stand still for a moment. ${k} of it could be read.${sound}`;
    return `It plays again, ${long(r.ms)} long${r.kept < 90 ? `, with about ${k} of what is in the file` : ''}. Photo Hub used another video on this phone as its guide, so please watch a bit of it first.${sound}`;
  }
  const less = r.outHeight && r.height && r.outHeight < r.height * 0.98;
  if (r.how === 'SMALL') return `Only the small picture inside the file could be saved (${r.outWidth} x ${r.outHeight}).`;
  if (r.how === 'ENDED') return 'The whole picture opens again. It can be a little less sharp in places, because the last part is not in the file.';
  if (r.how === 'LEVEL') return 'The light and the colors are put right again. Please compare Before and After.';
  if (r.how === 'START') return 'The whole picture is back. Only the first bytes of the file were broken.';
  if (r.how === 'OPENED') return 'The whole picture is back. The camera\'s notes in front of it (the day, the place, which side is up) were broken, so it can lie on its side.';
  if (r.how === 'BORROWED') return `${k} of the picture is back. Its start was gone, so Photo Hub used the settings of another photo. The colors and the shape are a best guess.`;
  if (less) return `The top ${pct((100 * r.outHeight) / r.height)} of the picture is back. The rest is not in the file, so the photo is shorter.`;
  return r.how === 'FILLED' ? `${k} of the picture could be read again. Where the file was broken you see a plain color. Please compare Before and After.` : `${k} of the picture could be read again. Please compare Before and After.`;
}
/** Why it could not be repaired. again: worth another try. */
export function sorry(i) {
  const v = i.video, two = ' If you have another copy of it, use that one.';
  return {
    EMPTY: { text: `The file is empty. There is nothing in it to repair.${two}` },
    NOT: { text: `There is nothing left in the file that can be read.${two}` },
    KIND: { text: v ? 'Photo Hub can\'t repair this kind of video yet.' : 'Photo Hub can\'t repair this kind of photo yet.' },
    HEAD: { text: `The start of the file is gone, and no other photo on this phone fits it.${two}`, again: true },
    LITTLE: { text: `Too little of it is left.${two}` },
    LIKE: { text: 'Photo Hub needs a good video from the same camera as a guide, and found none that fits. Record a few seconds with the same camera and the same settings, then try again.', again: true },
    ORDER: { text: `The camera saved the pictures of this video in an order that can't be put back together yet.${two}` },
    SAME: { text: `It is broken, but Photo Hub can't make it any better.${two}` },
    BIG: { text: 'It is too big for this phone to repair.' },
    FAILED: { text: 'Something went wrong with this one.', again: true },
  }[i.why] || { text: `It could not be repaired.${two}`, again: true };
}
