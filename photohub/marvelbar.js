/* SAVE AS: marvelbar.js · LOCATION: C:/MarvelApps/hubs/photohub/marvelbar.js (the same file as C:/MarvelApps/scotthub/marvelbar.js - change both)
 * THE MARVEL BAR FOR APPS THAT ARE NOT HUBS ON THE SHARED ENGINE (Scott 12/13: "it gave me hints i like that all our aps should do that").
 * The same box as in the Hubs (C:/MarvelApps/dayhub/marvelbar.js), able to stand alone: one line, "What would you like to do?", at the top;
 * tap it, type or talk, and hints show as you type; tap one to go there. First used by Scott Hub; Photo Hub and the CMMG app get a copy.
 *
 * ON THE PHONE ONLY: rules, no AI, no network, nothing sent; what is typed is never kept. "Last used" keeps only which page or thing it was
 * (localStorage <id>.mb = {used: [[id, day]]}), with Clear.
 *
 * TO USE IT: load this file, then the app's own table file, which ends with MarvelBar.start({ ... }):
 *   id      the app's storage name                 name   the app's name in words
 *   color   its colour (on = the words on it)      dark   () => true for the dark box
 *   before  () => the element the line goes in front of. Left out = no line: the app's own box calls MarvelBar.open() (Photo Hub's Home)
 *   stick   false = the line scrolls away with the page (for an app with its own bar that stays on top). Left out = it stays on top
 *   here    () => false where the line must not show (a set-up screen)
 *   go      () => rows of pages and tools          find   () => rows of the person's own things
 *   links   () => rows that open another app       add    (text, Q) => rows that add something ({ sure: true } puts it first; { look: true } only looks, so Enter runs it)
 *   now     hour => ids to suggest in an empty box (a few go ids)
 *   foot    the small line under the suggestions
 * A row: { id, ic, t, y, sub, run, m, w, g, say }. ic = emoji (or svg = the app's own drawing), t = title, y = other words for it, sub = small line, run = open it, m = more words
 * to match (never shown), w = a small push up or down, g = its kind (at most 4 of one kind show), say = the word on its button.
 * The matcher (part 1) is the Hubs' own, word for word: change both together.
 */
(function () {
  "use strict";
  if (window.MarvelBar) return;
  let C = null;
  const SAY = "What would you like to do?", MAX = 6;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tryIt = (f, or) => { try { const r = f(); return r === undefined ? or : r; } catch (e) { return or; } };
  const dayNow = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  // ------------------------------------------------------------ 1. THE MATCHER (the Hubs' own)
  const mbNorm = s => String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").replace(/[^\p{L}\p{N}$]+/gu, " ").trim();
  const MB_FILL = new Set("a an the my me i is are was to of for in on at with and please can could would you do does did show find open go get see look take bring up where wheres what whats when whens how hows much many about our your it that this there any some want need lets let".split(" "));
  const mbWords = n => n ? n.split(" ") : [];
  function mbPrep(c) {
    c.T = mbNorm(c.t); c.W = mbWords(c.T); c.Y = (Array.isArray(c.y) ? c.y : String(c.y || "").split(",")).map(mbNorm).filter(Boolean); c.YW = c.Y.join(" ").split(" ").filter(Boolean); c.M = mbWords(mbNorm(c.m)); return c;
  }
  function mbQuery(text) {
    const full = mbNorm(text), all = mbWords(full); let words = all.filter(w => !MB_FILL.has(w)); if (!words.length) words = all;
    return { full, all, words, core: words.join(" ") };
  }
  // Off by one letter (two in a long word), so "calender" still finds its page
  function mbNear(a, b) {
    const max = a.length >= 8 ? 2 : a.length >= 5 ? 1 : 0; if (!max || Math.abs(a.length - b.length) > max || a[0] !== b[0]) return false;
    let p2 = null, p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const r = [i]; let low = i;
      for (let j = 1; j <= b.length; j++) { const same = a[i - 1] === b[j - 1];
        r[j] = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (same ? 0 : 1)); if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) r[j] = Math.min(r[j], p2[j - 2] + 1);
        if (r[j] < low) low = r[j]; }
      if (low > max) return false; p2 = p; p = r; }
    return p[b.length] <= max;
  }
  const mbHit = (w, L, full, part) => { let s = 0; for (const x of L) { if (x === w) return full; if (w.length >= 2 && x.startsWith(w)) s = Math.max(s, part); else if (x.length >= 4 && w.length > x.length && w.startsWith(x) && w.length - x.length <= 2) s = Math.max(s, part - .05); } return s; };
  function mbScore(Q, c, loose) {
    if (!Q.core || !c.T) return 0;
    if (c.T === Q.core || c.T === Q.full) return 100 + (c.w || 0);
    if (c.Y.includes(Q.core) || c.Y.includes(Q.full)) return 95 + (c.w || 0);
    let sum = 0, miss = 0;
    for (const w of Q.words) {
      let s = mbHit(w, c.W, 1, .9); if (s < .86) s = Math.max(s, mbHit(w, c.YW, .86, .76)); if (s < .7) s = Math.max(s, mbHit(w, c.M, .7, .6));
      if (!s && w.length >= 3 && c.T.includes(w)) s = .5;
      if (!s && loose && (c.W.some(x => mbNear(w, x)) || c.YW.some(x => mbNear(w, x)))) s = .55;
      if (!s) miss++; sum += s;
    }
    if (c.k === "find" ? miss : miss > (Q.words.length >= 3 ? 1 : 0)) return 0;                   // their own things: every word has to fit
    const avg = sum / Q.words.length; if (avg < .45) return 0;
    return avg * 80 + (c.T.startsWith(Q.core) ? 8 : 0) + Math.min(8, 8 * Q.words.length / Math.max(1, c.W.length)) + (c.w || 0);
  }

  // ------------------------------------------------------------ 2. THE ANSWERS
  const B = { list: [], rows: [], q: "", at: -1, hist: 0, skip: 0, then: null, then_t: 0 };
  const read = () => tryIt(() => { const x = JSON.parse(localStorage.getItem(C.id + ".mb") || "{}"); return x && typeof x === "object" && !Array.isArray(x) ? x : {}; }, {});
  const write = x => tryIt(() => localStorage.setItem(C.id + ".mb", JSON.stringify(x)));
  const kind = (k, L) => (Array.isArray(L) ? L : []).filter(r => r && r.t).map(r => mbPrep({ ...r, k, id: `${k}:${r.id}`, t: String(r.t).trim().slice(0, 110) }));
  function collect() { B.list = kind("go", tryIt(() => C.go(), [])).concat(kind("find", tryIt(() => C.find && C.find(), [])), kind("link", tryIt(() => C.links && C.links(), []))); return B.list; }
  function answers(text) {
    const Q = mbQuery(text); if (!Q.full) return empty();
    if (/^[a-z]$/.test(Q.full)) {                                              // one letter so far: pages, then their own things, that start with it
      const at = k => B.list.filter(c => c.k === k && c.T.startsWith(Q.full)), L = at("go").slice(0, 4).concat(at("link"), at("find")).slice(0, MAX);
      return L.length ? L : empty(); }
    let hits = [];
    for (const c of B.list) { const s = mbScore(Q, c, false); if (s >= 38) hits.push([s, c]); }
    if (hits.length < 2 || Math.max(...hits.map(h => h[0])) < 60) { const have = new Set(hits.map(h => h[1])); for (const c of B.list) if (!have.has(c)) { const s = mbScore(Q, c, true) - 6; if (s >= 38) hits.push([s, c]); } }
    hits.sort((a, b) => b[0] - a[0]); const best = hits.length ? hits[0][0] : 0;
    const add = (tryIt(() => (C.add ? C.add(String(text).trim(), Q, best) : []), []) || []).filter(Boolean).map((r, i) => ({ ...r, k: "add", id: "add:" + i })), sure = add.some(r => r.sure);
    const picked = [], seen = {}, room = Math.max(1, MAX - add.length);
    for (const [, c] of hits) { if (picked.length >= room) break; const g = c.k + (c.g || ""); if (c.k !== "go" && (seen[g] = (seen[g] || 0) + 1) > (c.k === "link" ? 3 : 4)) continue; picked.push(c); }
    const rows = (sure ? add.concat(picked) : picked.concat(add)).slice(0, MAX); rows.none = !hits.length && !sure; return rows;
  }
  function empty() {                                                           // an empty box: what fits the moment, then the last things used
    const by = new Map(B.list.map(c => [c.id, c])), used = (read().used || []).map(u => by.get(u && u[0])).filter(Boolean).slice(0, 3), tips = [];
    (tryIt(() => C.now(new Date().getHours()), []) || []).forEach(id => { const c = by.get("go:" + id); if (c && tips.length < 3 && !tips.includes(c) && !used.includes(c)) tips.push(c); });
    const rows = tips.map(c => ({ ...c, tip: 1 })).concat(used.map(c => ({ ...c, last: 1 }))); rows.empty = true; return rows;
  }
  function remember(c) { if (c.k === "add") return; const x = read(); x.used = [[c.id, dayNow()]].concat((x.used || []).filter(u => u && u[0] !== c.id)).slice(0, 8); write(x); }

  // ------------------------------------------------------------ 3. ON SCREEN
  const panel = () => document.getElementById("mbPanel"), isOpen = () => { const el = panel(); return !!el && !el.classList.contains("hidden"); };
  const MAG = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>`, MIC = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>`;
  const CSS = `
#mbBar { position: sticky; top: 0; z-index: 8; display: flex; padding: calc(env(safe-area-inset-top, 0px) + 6px) 14px 4px; margin-bottom: calc(-1 * env(safe-area-inset-top, 0px)); pointer-events: none; }
#mbBar.mb-flow { position: relative; }
.mb-pill { pointer-events: auto; flex: 1; min-width: 0; max-width: 640px; margin: 0 auto; display: flex; align-items: center; height: 42px; border-radius: 21px; background: #fff; color: #2b2840; border: 1.5px solid var(--mba); box-shadow: 0 3px 12px rgba(6, 10, 30, .22); overflow: hidden; }
.mb-pill button { height: 100%; margin: 0; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; touch-action: manipulation; }
.mb-pill svg { flex: none; width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.mb-pill .mb-say { flex: 1; min-width: 0; display: flex; align-items: center; gap: 9px; padding: 0 4px 0 14px; font-size: 16px; font-weight: 600; text-align: left; }
.mb-say span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mb-pill .mb-mic { flex: none; width: 46px; display: grid; place-items: center; padding: 0; }
.mb-pill button:focus-visible { outline: 3px solid var(--mba); outline-offset: -3px; border-radius: 21px; }
#mbPanel { --mbg: #f7f7fb; --mcard: #fff; --mtx: #1d1b2e; --mdim: #5d5a70; --mline: #e0deea; --mbtn: #efeef5; position: fixed; inset: 0; z-index: 9300; display: flex; justify-content: center; background: rgba(8, 10, 24, .5); font-family: Inter, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: var(--mtx); text-align: left; }
#mbPanel.dark { --mbg: #0d1428; --mcard: #18213c; --mtx: #eef2ff; --mdim: #a9b5d6; --mline: #2c3860; --mbtn: #26325a; }
#mbPanel.hidden { display: none; }
body.mb-open { overflow: hidden; }
.mb-sheet { width: 100%; max-width: 560px; height: 100%; display: flex; flex-direction: column; background: var(--mbg); box-sizing: border-box; padding-top: env(safe-area-inset-top, 0px); }
.mb-head { display: flex; align-items: center; gap: 6px; padding: 8px 10px 8px 4px; background: var(--mcard); border-bottom: 2px solid var(--mba); }
.mb-back { flex: none; width: 44px; height: 44px; border: 0; background: transparent; color: inherit; font: inherit; font-size: 22px; cursor: pointer; border-radius: 12px; }
#mbPanel .mb-in { flex: 1; min-width: 0; width: auto; height: 46px; margin: 0; padding: 0 12px; border: 1.5px solid var(--mline); border-radius: 23px; background: var(--mcard); color: var(--mtx); font: inherit; font-size: 17px; box-shadow: none; outline: none; -webkit-appearance: none; appearance: none; }
#mbPanel .mb-in::placeholder { color: var(--mdim); opacity: 1; }
#mbPanel .mb-in:focus { border-color: var(--mba); }
#mbPanel .mb-in::-webkit-search-cancel-button { display: none; }
.mb-list { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 8px 10px calc(16px + env(safe-area-inset-bottom, 0px)); }
.mb-lab { display: flex; align-items: center; justify-content: space-between; min-height: 32px; margin: 4px 6px 2px; font-size: 13px; font-weight: 800; color: var(--mdim); }
.mb-lab button { min-height: 40px; padding: 4px 10px; border: 0; background: transparent; color: var(--mtx); font: inherit; font-size: 14px; font-weight: 700; text-decoration: underline; cursor: pointer; }
.mb-none { margin: 10px 6px 8px; font-size: 16px; line-height: 1.4; overflow-wrap: anywhere; }
.mb-row { width: 100%; min-height: 54px; display: flex; align-items: center; gap: 10px; margin: 0 0 6px; padding: 7px 10px; border: 1.5px solid var(--mline); border-radius: 14px; background: var(--mcard); color: var(--mtx); font: inherit; text-align: left; cursor: pointer; box-sizing: border-box; touch-action: manipulation; }
.mb-row.on, .mb-row:focus-visible { border-color: var(--mba); outline: none; }
.mb-ic { flex: none; width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px; background: var(--mbtn); font-size: 19px; line-height: 1; }
.mb-ic svg { width: 20px; height: 20px; }
.mb-tx { flex: 1; min-width: 0; } .mb-tx b { font-size: 16px; font-weight: 700; line-height: 1.25; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
.mb-tx small { display: block; margin-top: 1px; font-size: 13px; line-height: 1.3; color: var(--mdim); overflow-wrap: anywhere; }
.mb-do { flex: none; padding: 6px 10px; border-radius: 10px; font-size: 14px; font-weight: 800; background: var(--mbtn); }
.mb-row.add .mb-do { background: var(--mba); color: var(--mbon); }
.mb-foot { margin: 10px 6px 0; font-size: 13px; line-height: 1.4; color: var(--mdim); }
#mbToast { position: fixed; left: 50%; bottom: calc(22px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 9400; box-sizing: border-box; width: max-content; max-width: calc(100vw - 32px); padding: 11px 16px; border-radius: 14px; background: #101522; color: #fff; font: 600 15px/1.35 Inter, system-ui, sans-serif; box-shadow: 0 8px 26px rgba(0, 0, 0, .4); border: 1px solid rgba(255, 255, 255, .18); }
@media (min-width: 700px) { .mb-sheet { height: auto; max-height: 80vh; align-self: flex-start; margin-top: 24px; border-radius: 20px; overflow: hidden; box-shadow: 0 24px 60px rgba(0, 0, 0, .4); } }
@media print { #mbBar, #mbPanel, #mbToast { display: none !important; } }`;
  function slot() {                                                            // the one line at the top; asked again whenever the app redraws
    if (!C) return; const on = tryIt(() => (C.here ? C.here() : true), true), at = tryIt(() => C.before && C.before(), null); let el = document.getElementById("mbBar");
    if (!on || !at) { if (el) el.remove(); return; } if (el) return;
    el = document.createElement("div"); el.id = "mbBar"; if (C.stick === false) el.className = "mb-flow"; el.style.setProperty("--mba", C.color);   // stick false: it scrolls away with the page (the app has its own top bar)
    el.innerHTML = `<div class="mb-pill"><button type="button" class="mb-say" data-mbopen="1">${MAG}<span>${SAY}</span></button><button type="button" class="mb-mic" data-mbopen="mic" aria-label="Say what you'd like to do">${MIC}</button></div>`;
    at.before(el); el.addEventListener("click", e => { const b = e.target.closest("[data-mbopen]"); if (b) open(b.dataset.mbopen === "mic"); });
  }
  function open(talk) {
    if (isOpen() || !C) return;
    let el = panel(); if (!el) { el = document.createElement("div"); el.id = "mbPanel"; el.className = "hidden"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", SAY); document.body.appendChild(el); wire(el); }
    B.q = ""; B.at = -1; collect(); el.style.setProperty("--mba", C.color); el.style.setProperty("--mbon", C.on || "#1a1408"); el.classList.toggle("dark", !!tryIt(() => C.dark && C.dark(), false));
    el.innerHTML = `<div class="mb-sheet"><form class="mb-head"><button type="button" class="mb-back" data-mbx="1" aria-label="Close">←</button><input class="mb-in" type="search" name="mb" placeholder="${SAY}" aria-label="${SAY}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" maxlength="400"></form><div class="mb-list" id="mbList"></div></div>`;
    el.classList.remove("hidden"); document.body.classList.add("mb-open"); tryIt(() => { history.pushState({ mb: 1 }, ""); B.hist = 1; });   // the phone's Back closes it
    draw(); const i = el.querySelector(".mb-in"); i.focus({ preventScroll: true });
    if (talk) setTimeout(() => { if (!i.isConnected) return; const r = i.getBoundingClientRect(); i.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, clientX: r.right - 14, clientY: r.top + r.height / 2 })); }, 80);   // voicefill.js's own mic, at the right end of the box
  }
  function close(fromPop, then) {
    const el = panel(); if (!el || el.classList.contains("hidden")) { if (then) then(); return; }
    if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
    el.classList.add("hidden"); el.innerHTML = ""; document.body.classList.remove("mb-open"); B.list = []; B.rows = []; B.q = ""; B.then = then || null;   // what was typed goes with it
    if (!fromPop && B.hist) { B.hist = 0; B.skip = 1; B.then_t = setTimeout(() => { B.skip = 0; after(); }, 1200); try { history.back(); } catch (e) { B.skip = 0; after(); } }   // our own Back step first, then the page
    else { B.hist = 0; after(); }
  }
  function after() { clearTimeout(B.then_t); const f = B.then; B.then = null; if (f) try { f(); } catch (e) { toast("That isn't here any more"); } }
  window.addEventListener("popstate", e => { if (B.skip) { B.skip = 0; e.stopImmediatePropagation(); setTimeout(after, 0); } else if (isOpen()) { e.stopImmediatePropagation(); B.hist = 0; close(true); } }, true);
  const DO = { go: "Open", find: "Open", link: "Open ↗", add: "Add" };
  const rowHtml = (c, i) => `<button type="button" class="mb-row ${c.k}${i === B.at ? " on" : ""}" data-mbi="${i}"><span class="mb-ic" aria-hidden="true">${c.svg || esc(c.ic || "•")}</span><span class="mb-tx"><b>${esc(c.t)}</b>${c.sub ? `<small>${esc(c.sub)}</small>` : ""}</span><span class="mb-do" aria-hidden="true">${esc(c.say || DO[c.k])}</span></button>`;
  function draw() {
    const box = document.getElementById("mbList"); if (!box) return; const R = B.rows = answers(B.q); let h;
    if (R.empty) { const part = (k, head) => { const L = R.filter(c => c[k]); return L.length ? `<div class="mb-lab"><span>${head}</span>${k === "last" ? `<button type="button" data-mbclear="1">Clear</button>` : ""}</div>` + L.map(c => rowHtml(c, R.indexOf(c))).join("") : ""; };
      h = part("tip", "Try one of these") + part("last", "Last used") + `<p class="mb-foot">${esc(C.foot || "Find your things or open a page. It all stays on this phone.")}</p>`; }
    else h = (R.none ? `<p class="mb-none">Nothing in ${esc(C.name)} matches that.</p>` : "") + R.map(rowHtml).join("");
    box.innerHTML = h;
  }
  function refresh() { if (isOpen()) { collect(); draw(); } }                  // the app's own lists came in while the box is open
  function pick(i) { const c = B.rows[i]; if (!c) return; remember(c); close(false, c.run); }
  function wire(el) {
    el.addEventListener("click", e => { e.stopPropagation(); const b = e.target.closest("button"); if (!b) { if (e.target === el) close(); return; }
      const d = b.dataset; if (d.mbx) close(); else if (d.mbi !== undefined) pick(Number(d.mbi)); else if (d.mbclear) { const x = read(); delete x.used; write(x); draw(); } });
    el.addEventListener("input", e => { if (!e.target.classList.contains("mb-in")) return; e.stopPropagation(); B.q = e.target.value; B.at = -1; draw(); });
    el.addEventListener("submit", e => { e.preventDefault(); e.stopPropagation(); const i = B.at >= 0 ? B.at : 0, c = B.rows[i]; if (!c || (B.rows.empty && B.at < 0)) return;
      if (c.k !== "add" || c.look) return pick(i); const b = el.querySelector(`[data-mbi="${i}"]`); if (b) { B.at = i; b.classList.add("on"); b.focus(); } });   // adding always takes a tap on Add, or a second Enter
    el.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return close(); }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") { if (e.key === "Enter") e.stopPropagation(); return; } const n = B.rows.length; if (!n) return; e.preventDefault();
      B.at = (B.at + (e.key === "ArrowDown" ? 1 : B.at < 0 ? 0 : -1) + n) % n; el.querySelectorAll(".mb-row").forEach(b => { const on = Number(b.dataset.mbi) === B.at; b.classList.toggle("on", on); if (on) b.scrollIntoView({ block: "nearest" }); }); });
  }
  let toast_t = 0;
  function toast(text) { let t = document.getElementById("mbToast"); if (!t) { t = document.createElement("div"); t.id = "mbToast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = text; clearTimeout(toast_t); toast_t = setTimeout(() => t.remove(), 3500); }
  // Press one of the app's own buttons the way a finger does: the app's click listener on the document does the rest
  function tap(attrs) { const b = document.createElement("button"); b.type = "button"; b.hidden = true; Object.assign(b.dataset, attrs); document.body.appendChild(b); try { b.click(); } finally { b.remove(); } }
  function start(cfg) { C = cfg; if (!document.getElementById("mbCss")) { const st = document.createElement("style"); st.id = "mbCss"; st.textContent = CSS; document.head.appendChild(st); } slot(); }
  window.MarvelBar = { start, slot, open, close, isOpen, toast, tap, refresh, norm: mbNorm, answers: text => { if (!B.list.length) collect(); return answers(text); } };
})();
