/* SAVE AS: appsend.js · LOCATION: C:/MarvelApps/hubs/photohub/js/lib/appsend.js
 * COPY of C:/MarvelApps/dayhub/appsend.js (the shared original) - change that one, then copy it here again.
 * SEND AN APP - the last row of every app list: the list of ALL our apps, each one ready to send to anyone (Scott 11/24: "all apps at
 * bottom of app list need to be able to forward app install to anyone but sending them to app on whop"; 12/16: "a list of all our apps to be
 * able to send to someopne else is requirement for all apps").
 *
 * ONE file and ONE list of apps for every app:
 *   - every Hub (Hub family card + Settings -> Hub family): ui.js puts <div data-appsend="<this app>"></div> at the end of the list and
 *     loads this file;
 *   - any other page: put <div data-appsend="<this app id>"></div> where the row goes and <script src="/dayhub/appsend.js" defer></script>;
 *     an app on another address or a phone build keeps a COPY (Photo Hub www/js/lib, the CMMG app cmmgsite/js, UseMart web) - change this
 *     one, then copy it there again. docs/app_standard/check_apps.py fails when a copy is behind.
 * 1.1 (12/16): the row opens the whole list - icon, name, one line and Send for every app, this app first - and "Send the whole list" on
 * top sends one page with all of them. (1.0 hid the apps inside a small drop-down, and Collection Hub and the CMMG app weren't in it.)
 * Send: the phone's share menu (text, email, Messenger...) with the app's name, one line about it and its link; a phone with no share menu
 * copies the link instead.
 * THE LINK: the app's Whop page. An app with no Whop page yet goes to its own page. Inside a Google Play app (data-store="1", or the
 * page was opened by the Play app) it is ALWAYS the app's own page - Google's payments rule: no Whop link in a Play app - and the CMMG
 * sports app is not on the list there (Google's betting rules).
 * Nothing is stored or sent by this file.
 * A new app = one line in APPS (keep it the same as UseMart's api/src/apps.ts and Scott Hub's SH_APPS) + its card on the Hubs page.
 */
(function () {
  "use strict";
  if (window.appSend) return;
  const HUB = "https://smarvel1963-ops.github.io", WHOP = "https://whop.com/commander-marvel-por-picks";
  // [id, name, icon, one line, own page, Whop page ("" = none yet), picture ("" = its own icon-192.png), "web" = never inside a Google Play app]
  const APPS = [
    ["dayhub", "Day Hub", "☀️", "Your whole day on one screen - schedule, weather, to-dos and bills together.", HUB + "/dayhub/", WHOP + "/day-hub-pro"],
    ["cruisehub", "Cruise Hub", "🚢", "Every cruise, planned on your phone.", HUB + "/cruisehub/", WHOP + "/cruise-hub-pass"],
    ["triphub", "Trip Hub", "✈️", "Flights, hotels and road trips - sorted.", HUB + "/triphub/", WHOP + "/trip-hub-pass"],
    ["homehub", "Home Hub", "🏡", "Know your home. Fix it. Improve it. Protect it.", HUB + "/homehub/", ""],
    ["autohub", "Auto Hub", "🚗", "Every car you own, looked after - type the VIN and it fills itself in.", HUB + "/autohub/", WHOP + "/auto-hub-pro"],
    ["moneyhub", "Money Hub", "💰", "What you have, what's coming, what you can afford.", HUB + "/moneyhub/", WHOP + "/money-hub-pro"],
    ["healthhub", "Health Hub", "❤️", "Meds, readings, steps, sleep and appointments in one place.", HUB + "/healthhub/", ""],
    ["familyhub", "Family Hub", "👨‍👩‍👧", "Your whole family in one place - calendar, chores, lists, messages and photos.", HUB + "/familyhub/", WHOP + "/family-hub-a5"],
    ["pethub", "Pet Hub", "🐾", "Every pet's care and life story - birthdays, daily care, the vet, shots and memories.", HUB + "/pethub/", ""],
    ["cookinghub", "Cooking Hub", "🍳", "Tell it what you have and it finds dinner - recipes, cook along, meal plans and your family's cookbook.", HUB + "/cookinghub/", WHOP + "/cooking-hub-44"],
    ["jobhub", "Job Hub", "💼", "Your next job, found - today's openings matched to you, a resume studio and your applications in one place.", HUB + "/jobhub/", WHOP + "/job-hub-marvel"],
    ["collectionhub", "Collection Hub", "🪙", "Take a picture, see what it is and what it's worth, and keep track of your whole collection.", HUB + "/collectionhub/", ""],
    ["seniorhub", "Senior Hub", "🧓", "Big buttons and big words, one thing at a time: your plans, your people, your bills, your mail read to you, and a scam check.", HUB + "/seniorhub/", ""],
    ["granthub", "Grant Hub", "🌿", "Find federal grants for your small business, see which rules you meet, and keep every deadline, task and paper in one place.", HUB + "/granthub/", ""],
    ["legacyhub", "Legacy Hub", "🌳", "Your family tree, life story, memories, records and final wishes, organized for the people you love and kept on your phone.", HUB + "/legacyhub/", ""],
    ["toolhub", "Tool Hub", "🔧", "Every tool, every location: your tool inventory, storage spots, project kits, service and lending, kept on your phone.", HUB + "/toolhub/", ""],
    ["savingshub", "Savings Hub", "🏷️", "Compare what stores charge, keep coupons, lists, bills and goals in one place, and see what you really saved.", HUB + "/savingshub/", ""],
    ["emergencyhub", "Emergency Hub", "🚨", "Your household's emergency plan in one place: a checklist, who to reach, meeting places and supplies. An organizer, not an emergency service.", HUB + "/emergencyhub/", ""],
    ["repairhub", "Repair Hub", "🔧", "Diagnose problems, organize repairs, and keep parts, manuals, maintenance and costs for everything you own in one place.", HUB + "/repairhub/", ""],
    ["hubuniverse", "Hub Universe", "🌌", "Every Hub app on your phone, in one place.", HUB + "/hubuniverse/", ""],
    ["marvelmagic", "Marvel Magic", "📺", "One guide for everything you watch - your streaming services, live TV, free channels and sports.", HUB + "/marvelmagic/", WHOP + "/marvel-magic"],
    ["photohub", "Photo Hub", "📷", "Your photos and videos, safe and sorted - backup, albums, places and a private vault.", HUB + "/hubs/photohub/", "", HUB + "/hubs/photohub/icons/icon-192.png"],
    ["usemart", "UseMart", "🛒", "Buy and sell near you - local listings, bargains, stores and wanted posts.", "https://usemart.net/#getapp", "", "https://usemart.net/icon-192.png"],
    ["cmmg", "CMMG Sports Edge", "🎯", "Picks, live scores, and a record that shows every win and every loss.", "https://cmmgsports.com/app/", "", "https://cmmgsports.com/img/icon_192.png", "web"],
  ].map(([id, name, icon, line, page, whop, pic, only]) => ({ id, name, icon, line, page, whop, pic: pic || page + "icon-192.png", only: only || "" }));
  const ALL_PAGE = HUB + "/hubs/";   // one page with every app on it

  const css = document.createElement("style");
  css.id = "asStyle";
  css.textContent =
    ".as-row{display:flex;align-items:center;gap:10px;width:100%;margin-top:10px;padding:12px 2px 4px;border:0;border-top:1px solid rgba(127,127,127,.25);background:none;font:inherit;color:inherit;text-align:left;cursor:pointer}" +
    ".as-ic{font-size:20px;line-height:1;flex:none}.as-grow{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}" +
    ".as-grow small{opacity:.78;font-size:12.5px;line-height:1.3}" +
    ".as-go,.as-all{font:700 14px/1.2 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;border:0;border-radius:12px;min-height:44px;padding:9px 15px;background:#4c3fe0;color:#fff;cursor:pointer;flex:none;display:inline-grid;place-items:center}" +
    ".as-go:active,.as-all:active{transform:scale(.97)}" +
    ".as-dlg{position:fixed;inset:auto 0 0 0;margin:0 auto;width:min(560px,100vw);max-width:100vw;max-height:92vh;max-height:92dvh;box-sizing:border-box;padding:0;border:0;border-radius:24px 24px 0 0;background:#fff;color:#14172b;font:400 15px/1.35 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;box-shadow:0 -18px 60px rgba(0,0,0,.45);overflow:hidden}" +
    ".as-dlg[open]{display:flex;flex-direction:column}.as-dlg::backdrop{background:rgba(8,10,22,.62)}" +
    "@media (min-width:720px){.as-dlg{inset:4vh 0 auto 0;border-radius:24px}}" +
    ".as-top{display:flex;align-items:center;gap:12px;padding:18px 16px 10px 20px}.as-top h2{flex:1;margin:0;padding:0;font-family:inherit;font-size:21px;font-weight:800;line-height:1.15;color:inherit;letter-spacing:-.2px;text-transform:none;text-shadow:none;text-wrap:balance}" +
    ".as-x{width:44px;height:44px;border:0;border-radius:50%;background:#eceef7;color:#14172b;font-size:20px;line-height:1;cursor:pointer;flex:none}" +
    ".as-all{margin:0 16px 12px;min-height:54px;font-size:16px;background:#14172b}" +
    ".as-list{list-style:none;margin:0;padding:0 16px calc(20px + env(safe-area-inset-bottom,0px));overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}" +
    ".as-list li{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid #e3e6f1}.as-list li:first-child{border-top:0}" +
    ".as-pic{position:relative;width:46px;height:46px;border-radius:13px;background:#eceef7;display:grid;place-items:center;font-size:24px;flex:none;overflow:hidden}.as-pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}" +
    ".as-txt{flex:1;min-width:0}.as-txt b{display:block;font-size:16px;line-height:1.2}.as-txt span{display:block;margin-top:2px;font-size:13px;line-height:1.35;color:#4b5068}" +
    "@media (prefers-color-scheme:dark){.as-dlg{background:#161a2e;color:#f3f4fb}.as-x,.as-pic{background:#262b47;color:#f3f4fb}.as-list li{border-color:#2b3152}.as-txt span{color:#b7bdd6}.as-all{background:#f3f4fb;color:#14172b}}";
  (document.head || document.documentElement).appendChild(css);

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  function playApp(el) {
    if (el && el.dataset && el.dataset.store === "1") return true;
    try { return /[?&]src=play(&|$)/.test(location.search) || sessionStorage.getItem("hub.store") === "play"; }   // the Hubs' STORE_MODE flag (features.js)
    catch (e) { return false; }
  }
  function listFor(el) { const play = playApp(el), me = (el && el.dataset && el.dataset.appsend) || ""; return APPS.filter(a => !(play && a.only === "web")).sort((a, b) => (b.id === me) - (a.id === me)); }
  function linkFor(app, el) { return (!playApp(el) && app.whop) || app.page; }
  function fill(el) {
    if (el.__as) return;
    el.__as = true;
    el.innerHTML = `<button type="button" class="as-row" data-asopen="1"><span class="as-ic" aria-hidden="true">📤</span><span class="as-grow"><b>Send an app to someone</b>` +
      `<small>All ${listFor(el).length} of our apps. Pick one, or send the whole list.</small></span><span class="as-go">See the list</span></button>`;
  }
  let dlg = null;
  function open(el) {
    if (dlg) dlg.remove();
    dlg = document.createElement("dialog");
    dlg.className = "as-dlg"; dlg.setAttribute("aria-label", "Send an app to someone"); dlg.__el = el || null;
    dlg.innerHTML = `<div class="as-top"><h2>Send an app to someone</h2><button type="button" class="as-x" data-asclose="1" aria-label="Close">✕</button></div>` +
      `<button type="button" class="as-all" data-asall="1">📋 Send the whole list</button>` +
      `<ul class="as-list">${listFor(el).map(a => `<li data-app="${a.id}"><span class="as-pic" aria-hidden="true">${a.icon}</span><div class="as-txt"><b>${esc(a.name)}</b><span>${esc(a.line)}</span></div>` +
        `<button type="button" class="as-go" data-asgo="${a.id}" aria-label="Send ${esc(a.name)}">Send</button></li>`).join("")}</ul>`;
    document.body.appendChild(dlg);
    listFor(el).forEach(a => { const box = dlg.querySelector(`[data-app="${a.id}"] .as-pic`), im = new Image(); im.alt = ""; im.onload = () => box.appendChild(im); im.src = a.pic; });   // no picture (offline) = the emoji stays
    dlg.addEventListener("click", e => { if (e.target === dlg) close(); });
    dlg.addEventListener("close", () => { const d = dlg; dlg = null; if (d) d.remove(); });
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  function close() { if (!dlg) return false; const d = dlg; if (d.close && d.open) d.close(); else { dlg = null; d.remove(); } return true; }
  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches("[data-appsend]")) fill(root);
    root.querySelectorAll("[data-appsend]").forEach(fill);
  }
  let noteT = 0;
  function note(msg) {
    let t = document.getElementById("asNote");
    if (t) t.remove();
    t = document.createElement("div"); t.id = "asNote"; t.setAttribute("role", "status"); t.setAttribute("aria-live", "polite");
    t.style.cssText = "position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:2147483647;width:max-content;max-width:calc(100vw - 32px);box-sizing:border-box;" +
      "padding:11px 16px;border-radius:12px;background:rgba(20,22,34,.96);color:#fff;font:500 14px/1.35 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;pointer-events:none;overflow-wrap:anywhere";
    (dlg || document.body).appendChild(t);   // inside the open list, or the list would cover it
    t.textContent = msg;
    clearTimeout(noteT); noteT = setTimeout(() => t.remove(), 3200);
  }
  async function share(title, text, url) {
    try { if (navigator.share) { await navigator.share(url ? { title, text, url } : { title, text }); return "shared"; } }
    catch (e) { if (e && e.name === "AbortError") return "cancel"; }
    const all = url ? text + "\n" + url : text;
    try { await navigator.clipboard.writeText(all); note("📋 Copied. Paste it in a text, email or message."); return "copied"; }
    catch (e) { note(url || all); return "shown"; }
  }
  function send(id, el) { const a = APPS.find(x => x.id === id) || APPS[0]; return share(a.name, `${a.name} - ${a.line}`, linkFor(a, el)); }
  function sendAll(el) {
    if (playApp(el)) return share("Our apps", "Our apps:\n" + listFor(el).map(a => `${a.name}: ${a.page}`).join("\n"));   // the page with every app has buy buttons, so the Play app sends the names and links
    return share("Our apps", `All ${APPS.length} of our apps, on one page.`, ALL_PAGE);
  }
  document.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest("[data-asopen],[data-asgo],[data-asall],[data-asclose]"); if (!t) return;
    e.preventDefault(); e.stopPropagation();
    if (t.dataset.asopen) return open(t.closest("[data-appsend]"));
    if (!dlg || !dlg.contains(t)) return;
    if (t.dataset.asclose) return close();
    if (t.dataset.asall) return sendAll(dlg.__el);
    send(t.dataset.asgo, dlg.__el);
  }, true);

  window.appSend = { apps: APPS, linkFor, listFor, open, close, scan, isOpen: () => !!dlg, version: "1.1" };
  function boot() {
    scan(document.body);
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(scan))).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) boot(); else document.addEventListener("DOMContentLoaded", boot, { once: true });
})();
