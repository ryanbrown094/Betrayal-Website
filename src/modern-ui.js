/* ===================== The Betrayal, Modern: every phone, the director, and the optional TV =====================
   The server runs the game (worker/src/modern.js). This page joins, polls what this phone may see, and sends taps.
   /join                 enter the Table code and your name
   /m/CODE               a player's phone (#create: the host sets up the game from the home page)
   /t/CODE  or  #tv      the TV: codes, questions, answers, the Reckoning, and never a secret */
let PATH = location.pathname, CODE = ((PATH.match(/^\/[mt]\/([A-Za-z0-9]{6})/) || [])[1] || "").toUpperCase();
const TOKKEY = "bt-m-" + CODE, REQKEY = "bt-mreq-" + CODE;
const store = { get(k) { try { return localStorage.getItem(k) } catch (e) { return null } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch (e) {} } };
let SITE = location.host, tools = 0, peekList = null, narr = false, saidKey = "", saidBits = [], replaying = false, lastKey = "", tok = CODE ? store.get(TOKKEY) : null, V = null, off = 0, last = "", busy = false, toast = "", toastT = 0, rejoin = [], hostGone = false, away = [], myrole = 0, online = true, pollT = 0, vtag = "", ROOM = null, lostAs = "", lostWhy = "", pollBusy = false, pollAt = 0;
const TESTGAME = location.hash === "#create-bots" || (() => { try { return sessionStorage.getItem("bt-test-" + CODE) === "1"; } catch (e) { return false; } })();
let screen = /^#replay-/.test(location.hash) ? "replay" : !CODE ? "join" : /^#create/.test(location.hash) ? "create" : location.hash === "#tv" || (PATH.startsWith("/t/") && !tok && innerWidth >= 700) ? "tv" : PATH.startsWith("/t/") && !tok ? "choose" : tok ? "play" : "join";
const isTV = () => screen === "tv" || (screen === "replay" && location.hash === "#replay-tv");
const $ = (s) => document.querySelector(s), app = () => $(isTV() ? "#tvapp" : "#app");
const now = () => Date.now() + off;
const tnow = () => (V && V.paused ? V.paused : now()); // the game's clock, which stands still while the host has paused
const P = (id) => (V && V.players.find((p) => p.id === id)) || { name: "?", color: "#ae6249" };
const N = (id) => esc(P(id).name);
const seal = (id) => ART.seal(P(id));
const alive = () => V.players.filter((p) => p.alive);
const ico = (n) => ART.icon(n);
const andList = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
const plural = (n, w, ws) => n + " " + (n === 1 ? w : ws || w + "s");
// the prize at the end: with the default prize, the Purse in chocolate coins (one per 100 points, worked out by the server)
const prizeText = (r) => (r.coins == null ? r.prize : r.coins ? plural(r.coins, "chocolate coin") : r.winner === "forsworn" ? "The glory, not the coins" : "No chocolate coins");
const clock = (end, from) => `<span class="clock" data-end="${end}"></span>` + (from ? `<div class="bar"><i data-from="${from}" data-end="${end}"></i></div>` : "");
const btn = (label, a, v, cls, extra) => `<button class="btn ${cls || ""}" data-a="${a}"${v != null ? ` data-v="${esc(v)}"` : ""}${extra || ""}>${label}</button>`;

// ---------------------------------------------------------------------------------------------------------------
// what this phone or TV saw, for /admin: each screen, what was tapped (button labels, never anything typed), connection
// trouble and errors, sent to the Table's log every 30 seconds (an error at once; and when the page is hidden or closed),
// since a room keeps EVMAX batches and a 24-player evening sent every 15 seconds used most of them; and Report a problem
const DEVICE = (() => { const d = store.get("bt-device") || Math.random().toString(36).slice(2, 10); store.set("bt-device", d); return d; })();
const BUILDV = (document.querySelector('meta[name="build"]') || {}).content || "";
const crumbs = [], evQ = []; let evT = 0, whoSent = "", reporting = 0, reportSnap = "", reportId = "", gameHtml = "", tapAt = 0;
function crumb(k, m, extra) {
  if (screen === "replay" || !CODE) return;
  const e = { t: Date.now(), k, m: String(m == null ? "" : m).slice(0, 400), ...(extra || {}) };
  crumbs.push(e); if (crumbs.length > 300) crumbs.shift();
  evQ.push(e); if (evQ.length > 500) evQ.shift();
  if (k === "error") flushEv(); else if (!evT) evT = setTimeout(flushEv, 30000);
}
function flushEv(beacon) {
  clearTimeout(evT); evT = 0;
  if (!CODE || !evQ.length || !/^https?:$/.test(location.protocol)) return;
  const url = "/api/g/" + CODE + "/events", body = JSON.stringify({ device: DEVICE, host: !isTV() && !!(V && V.me && V.me.director), role: isTV() ? "tv" : V && V.me ? (V.me.director ? "host" : "player") : "phone", build: BUILDV, events: evQ.splice(0, 80) }); // well under the server's 32 KB a batch
  if (evQ.length) evT = setTimeout(flushEv, 1000);
  if (beacon && navigator.sendBeacon) { navigator.sendBeacon(url, new Blob([body], { type: "application/json" })); return; }
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
}
if (screen !== "replay") {
  addEventListener("error", (e) => crumb("error", e.message || "error", { stack: e.error && e.error.stack ? String(e.error.stack) : "", src: (e.filename || "") + ":" + (e.lineno || 0) + ":" + (e.colno || 0) }));
  addEventListener("unhandledrejection", (e) => { const r = e.reason; crumb("error", "Unhandled promise: " + ((r && r.message) || r), { stack: r && r.stack ? String(r.stack) : "" }); });
  document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("button,a,summary,[data-a]"); if (b) crumb("tap", (b.getAttribute("aria-label") || b.textContent || "").trim().replace(/\s+/g, " ").slice(0, 90)); }, true);
  addEventListener("pagehide", () => flushEv(true));
  document.addEventListener("visibilitychange", () => { crumb("vis", document.visibilityState); if (document.visibilityState === "hidden") flushEv(true); });
  addEventListener("online", () => crumb("net", "online")); addEventListener("offline", () => crumb("net", "offline"));
}
async function gzB64(str) {
  if (!window.CompressionStream) return "";
  const cs = new CompressionStream("gzip"), w = cs.writable.getWriter(); w.write(new TextEncoder().encode(str)); w.close();
  const u = new Uint8Array(await new Response(cs.readable).arrayBuffer()); let b = ""; for (let i = 0; i < u.length; i += 32768) b += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
  return btoa(b);
}
// the game's screen as it was before Tools or the report opened: the page's HTML and styles without its scripts
function snapshot() {
  const d = document.documentElement.cloneNode(true);
  d.querySelectorAll("script").forEach((x) => x.remove());
  const a = d.querySelector("#app"); if (a && gameHtml) a.innerHTML = gameHtml;
  return "<!doctype html>" + d.outerHTML.replace("<head>", '<head><base href="' + location.origin + '/">');
}
function reportScreen() {
  if (reporting === 2) return `<h2>Thank you</h2><p class="sub">Your report has been sent. Its reference is <b>${esc(reportId)}</b>, in case you write to us about it. If you left your email, we’ll reply within 24 hours.</p>${btn("Back to the game", "report0", null, "big")}`;
  return `<h2>Report a problem</h2><p class="sub">Tell us what went wrong. We’ll get a picture of the screen you were on and a record of what happened in this game, so you don’t need to describe everything.</p>
  <label class="l" for="rpwhat">What happened?</label><textarea class="f" id="rpwhat" rows="4"></textarea>
  <label class="l" for="rpexp">If you like, tell us what you expected to happen</label><textarea class="f" id="rpexp" rows="2"></textarea>
  <label class="l" for="rpmail">Your email, if you’d like a reply (optional)</label><input class="f" id="rpmail" type="email" autocomplete="email" spellcheck="false">
  <div style="height:12px"></div><div class="row">${btn("Send report", "report2")}${btn("Cancel", "report0", null, "ghost")}</div>${msg()}`;
}
async function sendReport() {
  const val = (id) => String(($("#" + id) || {}).value || "").trim(), what = val("rpwhat");
  if (!what) return say("Tell us what went wrong first.", true);
  say("Sending…"); flushEv();
  try {
    const body = { room: CODE, device: DEVICE, host: !!(V && V.me && V.me.director), build: BUILDV + " modern", ua: navigator.userAgent, url: location.pathname, what, expected: val("rpexp"), email: val("rpmail"),
      phase: V ? V.phase + " · round " + V.round : screen, ver: V ? V.ver : 0, screen: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio || 1 }, crumbs: crumbs.slice(-200), snap: reportSnap ? await gzB64(reportSnap) : "" };
    const r = await fetch("/api/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "The report didn’t send (error " + r.status + ")");
    crumb("report", "sent " + j.id); reportId = j.id; reporting = 2; say("");
  } catch (e) { say((e.message || "The report didn’t send") + ". Check this phone is online, then try again.", true); }
}

// ---------------------------------------------------------------------------------------------------------------
// every request gives up after eight seconds: one that stalls (a phone between networks) would otherwise hold up every
// later tap (send waits on it) or stop the polling, and the screen would freeze. Nothing is sent again by itself
const TIMEOUT = 8000;
async function api(path, body) {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null, to = ctl ? setTimeout(() => ctl.abort(), TIMEOUT) : 0;
  try {
    const r = await fetch("/api/g/" + (CODE || body.code) + "/" + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(tok ? { "X-Tok": tok } : {}), ...(BUILDV ? { "X-Build": BUILDV } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: "no-store", ...(ctl ? { signal: ctl.signal } : {}) });
    const j = await r.json().catch(() => ({ error: "The game’s server didn’t answer properly. Try again in a moment." }));
    return { ok: r.ok, status: r.status, j };
  } catch (e) { if (e && e.name === "AbortError") { const t = new Error("no answer in " + TIMEOUT / 1000 + "s"); t.slow = true; throw t; } throw e; }
  finally { clearTimeout(to); }
}
function take(j) {
  if (j.now) off = j.now - Date.now();
  if (j.room) ROOM = j.room;
  // the reply's tag names exactly this view (none: send no tag); "nothing new" at a newer version moves V on to it
  if (j.view) { V = j.view; off = V.now - Date.now(); vtag = j.tag || ""; }
  else if (j.same && j.ver && V) V.ver = j.ver;
  if (j.rejoin) rejoin = j.rejoin; else if (j.view) rejoin = [];
  // the host's phone quiet two minutes (anyone may take over), and for the host, whose phones are quiet: both come with
  // every reply, "nothing new" included, since a game stalled on a dead phone changes nothing
  if (j.view || j.same) { hostGone = !!j.hostGone; away = j.away || []; }
  if (j.peek) peekList = j.peek;
  if (j.build) updSeen(j.build);
  const me = V && V.me, who = me ? (me.director ? "host " : "player ") + me.id : "";
  if (who && who !== whoSent) { whoSent = who; crumb("who", who + " · " + me.name); }
}
// this phone's place went to another phone (or the host took it off the lobby's list): the server says so (lost), or
// its view has no "me". Say so plainly and offer to come back in by name, rather than "Connecting…" for ever
function lostPlace(j) {
  if (V && V.me) lostAs = V.me.name;
  lostStarted = !!V && V.phase !== "lobby";
  lostWhy = j && j.moved ? "moved" : "gone"; crumb("net", "lost its place" + (lostWhy === "moved" ? " to another phone" : ""));
  tok = null; store.set(TOKKEY, null); V = null; vtag = ""; reclaim = ""; toast = ""; screen = "join";
}
async function poll() {
  clearTimeout(pollT);
  if (pollBusy) return; // one at a time: the one on its way sets the next
  if (screen === "play" || screen === "tv" || screen === "wait") {
    pollBusy = true; pollAt = Date.now();
    try {
      if (screen === "wait") {
        const r = await api("m/join", { req: store.get(REQKEY) });
        if (r.j.tok) { tok = r.j.tok; store.set(TOKKEY, tok); lostWhy = ""; store.set(REQKEY, null); screen = "play"; }
        else if (r.j.gone) { store.set(REQKEY, null); screen = "join"; say(r.j.error, true); }
      } else {
        // (once the Table has closed, a "nothing new" needs the tag, which covers the room: time added reopens it)
        const r = await api("m?v=" + (V && !closed() ? V.ver : "") + "&me=" + (V && V.me ? V.me.id : "") + (V && vtag ? "&t=" + vtag : ""));
        if (r.j.none) { if (r.j.classic) return (location.href = "/t/" + CODE); V = null; screen = screen === "tv" ? "tv" : "nogame"; }
        else if (screen === "play" && tok && (r.j.lost || (r.j.view && !r.j.view.me))) lostPlace(r.j);
        else take(r.j);
      }
      if (!online) crumb("net", "reconnected");
      online = true;
    } catch (e) { if (online) crumb("net", "lost the game: " + (e.message || e)); online = false; }
    finally { pollBusy = false; pollAt = Date.now(); }
    draw();
  }
  const it = V && V.trial && V.trial.item, fast = it && it.k === "snap" && it.stage === "open";
  pollT = setTimeout(poll, fast ? 350 : document.hidden ? 4000 : 1200);
}
// and if the polling ever stops (a redraw that threw before the next was set), it starts again
setInterval(() => { if ((screen === "play" || screen === "tv" || screen === "wait") && !pollBusy && Date.now() - pollAt > 15000) poll(); }, 5000);
async function send(a) {
  if (busy) return; busy = true; document.body.classList.add("busy"); pressing(true);
  try {
    const r = await api("m/act", a);
    if (r.j.lost) lostPlace(r.j);
    else { take(r.j); if (r.j.error) { crumb("act", (a.a || "") + (a.a === "tool" ? " " + a.v : "") + ": " + r.j.error); say(r.j.error, true); } }
  } catch (e) {
    // (not sent again: it may have arrived, and the next poll shows whether it did)
    if (e && e.slow) { crumb("net", (a.a || "") + " had no answer in time"); say("The game didn’t answer in time. Your tap may still have counted, so check the screen before you tap again.", true); }
    else { crumb("net", (a.a || "") + " didn’t reach the game"); say("This phone can’t reach the game. Check it’s online, then try again.", true); }
    setTimeout(poll, 0);
  }
  busy = false; document.body.classList.remove("busy"); pressing(false); draw();
}
// ---------------------------------------------------------------------------------------------------------------
// a deploy (HANDOVER §4.5, §6.1): every reply says the page build the server has now. When it isn't this page's, the page
// reloads itself at a safe moment, keeping its place (the token is in localStorage): a phone once it owes nothing and
// nothing is typed or open (safeNow), the TV at the next change of phase. Never safe within 10 minutes: a Reload button.
// A page that reloaded and still isn't the new build (a cache) doesn't try again by itself.
const UPDWAIT = 600000, UPDKEY = "bt-upd";
let upd = "", updAt = 0, updPhase = "", updGo = 0, updAuto = true;
function updSeen(b) {
  if (!BUILDV || b === BUILDV || screen === "replay" || upd === b) return;
  upd = b; updAt = Date.now(); updPhase = V ? V.phase : ""; crumb("update", BUILDV + " to " + b);
  try { updAuto = sessionStorage.getItem(UPDKEY) !== b; } catch (e) {}
}
// something typed and not yet sent (a field changed from what it was drawn with), or a field in use
function typing() {
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
  return [...document.querySelectorAll("input,textarea")].some((x) => x.type !== "hidden" && x.value.trim() && x.value !== x.defaultValue);
}
// a moment when reloading loses nothing: this phone owes no answer (no clock it must beat, no vote, night pick, offer,
// Trust or Doubt, Honour or Betray, role to see or Oath to answer), has no Trial question open, nothing typed, no tap on
// its way, and no Tools, report or role panel open
function safeNow() {
  if (busy || tools || reporting || peekList || myrole || peek || typing()) return false;
  if (screen === "wait") return true; // (the request to come back in is kept, in localStorage)
  if (screen !== "play" || !online) return false;
  if (!V || !V.me) return true;
  const me = V.me, it = V.trial && V.trial.item;
  if (me.left || V.paused) return true; // (paused: every clock has stopped)
  if (owedEnd()) return false;
  if (V.phase === "oath" && !me.optIn) return false;
  if (V.phase === "roles" && !me.acked) return false;
  if (me.alive && ["vote", "night", "trust"].includes(V.phase)) return false;
  if (V.phase === "honour" && me.role === "f" && me.alive) return false;
  if (me.offer && !me.offer.answer) return false;
  if (it && ["open", "prep", "study", "blank"].includes(it.stage)) return false;
  if (me.words === "" && V.phase === "reveal") return false; // last words may still be typed
  return true;
}
function updTick() {
  if (!upd || updGo || screen === "replay") return;
  const tv = isTV(), ok = tv ? !!V && V.phase !== updPhase && online : safeNow();
  if (updAuto && ok) {
    updGo = 1; updBox("go");
    setTimeout(() => { if (!tv && !safeNow()) { updGo = 0; return updBox(Date.now() - updAt > UPDWAIT ? "ask" : ""); } updReload(); }, 1500);
    return;
  }
  updBox(Date.now() - updAt > UPDWAIT ? "ask" : "");
}
function updReload() {
  try { sessionStorage.setItem(UPDKEY, upd); } catch (e) {}
  crumb("update", "reloading"); flushEv(true);
  if (isTV() && location.hash !== "#tv") history.replaceState(null, "", location.pathname + "#tv"); // (it comes back as the TV)
  try { if (isTV()) sessionStorage.setItem("bt-tvfx", JSON.stringify({ narr, snd: typeof AC !== "undefined" && !!AC && !muted })); } catch (e) {}
  location.reload();
}
// the notice, outside the game's screen so a redraw leaves it alone: "go" (reloading now), "ask" (a Reload button), or none
let updShown = "";
function updBox(k) {
  if (k === updShown) return; updShown = k;
  let b = document.getElementById("upd");
  if (!k) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement("div"); b.id = "upd"; b.className = "upd"; b.setAttribute("role", "status"); document.body.appendChild(b); }
  b.innerHTML = k === "go" ? `<p><b>An update is ready. Reloading…</b><br><span class="small">You keep your place in the game.</span></p>`
    : `<p>An update to the game is ready. Tap Reload when you have a moment. You keep your place in the game.</p><button class="btn sm" data-a="updnow">Reload</button>`;
}
setInterval(updTick, 1000);

function say(t, err) { toast = t ? (err ? "!" : "") + t : ""; clearTimeout(toastT); if (t) toastT = setTimeout(() => { toast = ""; draw(); }, 5000); draw(); }

// ---------------------------------------------------------------------------------------------------------------
// drawing: the screen is rebuilt only when it changes, keeping whatever is being typed and where
function draw() {
  const root = app(); if (!root) return;
  const html = isTV() ? tvScreen() : phone();
  if (html === last) return clocks();
  const keep = {}; root.querySelectorAll("input[id],textarea[id],select[id]").forEach((x) => (keep[x.id] = x.value));
  const focus = document.activeElement && document.activeElement.id, sel = focus && document.activeElement.selectionStart;
  root.innerHTML = html; last = html;
  // a new screen fades in; the same screen with a new count or clock doesn't
  const k = root.querySelector("[data-k]"), key = screen + (k ? k.dataset.k : "");
  if (k && key !== lastKey) { k.classList.add("fade"); if (key && lastKey) cue(); }
  if (key !== lastKey) crumb("view", key + (V ? " · round " + V.round : ""));
  lastKey = key;
  if (!isTV() && !tools && !reporting && !peekList && !myrole) gameHtml = html;
  if (isTV() && narr) speak();
  for (const [id, v] of Object.entries(keep)) { const x = document.getElementById(id); if (x && v) x.value = v; }
  if (focus) { const x = document.getElementById(focus); if (x) { x.focus(); try { x.setSelectionRange(sel, sel); } catch (e) {} } }
  else { const a = root.querySelector("[autofocus]"); if (a && matchMedia("(pointer:fine)").matches) a.focus(); }
  document.body.classList.toggle("night", !!V && V.phase === "night");
  clocks(); buzzNew(); moments(root);
}
// ---------------------------------------------------------------------------------------------------------------
// a phone put down on the table: it stays awake, and buzzes (where the phone can) when something needs its player
let wake = null, buzzed = "", buzzEnd = "";
async function keepAwake() { try { if (navigator.wakeLock && !wake && !document.hidden) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } } catch (e) {} }
document.addEventListener("pointerdown", keepAwake);
const vib = (p) => { try { if (navigator.vibrate && screen === "play" && !isTV()) navigator.vibrate(p); } catch (e) {} };
function needsMe() {
  if (!V || !V.me || V.paused || V.me.left) return "";
  const me = V.me, t = V.trial, it = t && t.item;
  if (V.phase === "roles" && !me.acked) return "roles";
  if (me.victim) return "victim";
  if (!me.alive) return "";
  if (t && t.stage === "intro") return "trial" + V.round + t.key;
  if (it && it.stage === "prep" && it.k === "truths" && it.teller === me.id) return "turn" + t.i;
  if (it && it.stage === "open" && it.k === "actor" && it.actor === me.id) return "turn" + t.i;
  if (V.phase === "vote") return "vote" + V.round + (V.vote.second ? "b" : "") + (V.vote.tie ? "t" : "");
  if (V.phase === "night") return "night" + V.round + (me.offer ? "o" : ""); // (and once more when an offer reaches this phone)
  if (V.phase === "trust") return "trust" + V.round;
  if (V.phase === "honour" && me.role === "f") return "honour";
  return "";
}
function buzzNew() { const k = needsMe(); if (k && k !== buzzed) { if (buzzed || k !== "roles") vib([70, 50, 70]); buzzed = k; } }
// what waits on the host's tap alone (Begin, Start the Trial, Continue after a result, an exile, the dawn or Trust or
// Doubt): the host's phone buzzes when one comes up by itself, not straight after their own tap, and again if it's
// still waiting a minute later; a Ghost host's too
let hostK = "", hostAt = 0, nudged = "";
function hostWait() {
  if (!V || !V.me || !V.me.director || V.me.left || V.paused || screen !== "play") return "";
  const t = V.trial, d = V.dawn;
  if (V.phase === "day") return "day" + V.round + "." + V.roundTrials;
  if (t && t.stage === "intro") return "intro" + V.round + t.key;
  if (t && t.stage === "done") return "done" + V.round + t.key;
  if (V.phase === "reveal" && V.reveal && (V.reveal.role || V.reveal.secret)) return "exile" + V.reveal.id;
  if (V.phase === "dawn" && d && (!d.revealed || !d.lastEnd || tnow() >= d.lastEnd)) return "dawn" + V.round + (d.revealed ? "b" : "a");
  if (V.phase === "trust" && V.trust && V.trust.result) return "trust" + V.round;
  return "";
}
function nudgeHost() {
  const k = hostWait();
  if (k !== hostK) { hostK = k; hostAt = now(); nudged = ""; if (k && now() - tapAt > 3000) vib([70, 50, 70]); return; }
  if (k && !nudged && now() - hostAt > 60000) { nudged = k; vib([70, 50, 70, 50, 70]); }
}
// when this phone still owes an answer: the clock it has to beat
function owedEnd() {
  if (!V || !V.me || !V.me.alive || V.paused) return 0;
  const me = V.me, it = V.trial && V.trial.item;
  if (it && it.stage === "open" && it.mine == null && (["text", "number", "hilo", "vote", "word", "recall", "cell", "tempt"].includes(it.k) || (it.k === "rps" && it.vs) || (it.k === "truths" && it.teller !== me.id))) return it.end;
  if (V.phase === "vote" && !V.vote.mine) return V.vote.voteEnd;
  if (V.phase === "night" && V.night && !V.night.done) return V.night.end;
  return 0;
}
function buzzLate() { const e = owedEnd(); if (!e) return; const r = Math.ceil((e - now()) / 1000); if (r > 0 && r <= 10 && buzzEnd !== String(e)) { buzzEnd = String(e); vib(160); } }
function clocks() {
  const t = tnow();
  document.querySelectorAll("[data-end].clock").forEach((c) => { const s = Math.max(0, Math.ceil((+c.dataset.end - t) / 1000)); c.textContent = s >= 60 ? Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") : s + "s"; c.classList.toggle("low", s <= 5); });
  document.querySelectorAll("i[data-from]").forEach((b) => { const a = +b.dataset.from, e = +b.dataset.end; b.style.transform = "scaleX(" + Math.max(0, Math.min(1, (e - t) / Math.max(1, e - a))) + ")"; });
}
setInterval(() => { const it = V && V.trial && V.trial.item; if (it && it.k === "snap" && it.stage === "open") draw(); else clocks(); tickSound(); buzzLate(); nudgeHost(); if (typeof AC !== "undefined" && AC && V) MUSIC.setScene(sceneOf()); }, 200);

// ---------------------------------------------------------------------------------------------------------------
// the moments: a role turned over, the votes and an exile's seal, the Purse growing, night and dawn, a Ghost, the
// winners. The page redraws whenever anything changes, so each plays when it happens and never again on a redraw: an
// element marked data-fx="key" plays its entrance (.fx-in, in modern.css) when its key wasn't on the screen before, and
// a redraw in the middle of one carries it on from where it was. The sky, a Ghost's chill and the winners' light and
// embers are a layer behind the page (.fx), moved by classes on <body>. Reduced motion: the CSS stills it all, and the
// Purse jumps to its new sum.
let fxAt = new Map(), pressed = null, potShown = null, potFill = 0, potFrom = 0, potTo = 0, potT0 = 0, potDur = 0, potGo = 0;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const fxLayer = () => `<div class="fx" aria-hidden="true"><i class="fx-night"></i><i class="fx-dawn"></i><i class="fx-ghost"></i><i class="fx-glow"></i><div class="fx-embers">${Array.from({ length: 18 }, (_, i) => `<i style="--x:${3 + ((i * 53) % 94)}%;--s:${3 + ((i * 5) % 4)}px;--d:${(6 + ((i * 7) % 5) * 0.8).toFixed(1)}s;--w:${((i * 0.67) % 6).toFixed(2)}s;--dx:${((i * 29) % 70) - 35}px"></i>`).join("")}</div></div>`;
function moments(root) {
  const t = performance.now(), next = new Map();
  root.querySelectorAll("[data-fx]").forEach((el) => {
    const k = el.dataset.fx, at = fxAt.has(k) ? fxAt.get(k) : t; next.set(k, at);
    if (t - at > 4000) return; // long since played: shown as it ended
    el.classList.add("fx-in");
    if (at < t && el.getAnimations) el.getAnimations({ subtree: true }).forEach((a) => { a.currentTime = t - at; }); // redrawn mid-way: carry on
  });
  fxAt = next;
  // what goes on and on (the waiting crest's breath, a low clock's pulse) keeps its beat across redraws instead of starting over
  if (root.getAnimations) root.getAnimations({ subtree: true }).forEach((a) => { const tm = a.effect && a.effect.getTiming(); if (tm && tm.iterations === Infinity) a.startTime = 0; });
  // the sky and the rest behind the page. A Ghost's chill never shows before the table is told (the poisoned learn first)
  const ph = V ? V.phase : "", me = V && V.me, B = document.body.classList, r = ph === "end" && V.result;
  B.toggle("dawn", ph === "dawn");
  B.toggle("ghostly", !!me && !me.alive && !me.left && !["lobby", "end"].includes(ph) && !(ph === "dawn" && !(V.dawn && V.dawn.revealed)));
  B.toggle("won", !!r && (isTV() || !!(me && me.won))); B.toggle("fw", !!r && r.winner === "forsworn");
  // the Purse counts up (or down) to its new sum, a moment after the screen arrives, in the 50s it moves in
  if (!V) { potShown = null; return; }
  if (potShown == null || still()) { potShown = potFill = potTo = V.pot; if (potGo) cancelAnimationFrame(potGo); potGo = 0; }
  else if (V.pot !== potTo) { potFrom = potShown; potTo = V.pot; potT0 = t + 250; potDur = Math.min(1600, 400 + (70 * Math.abs(potTo - potFrom)) / 50); if (!potGo) potGo = requestAnimationFrame(potStep); }
  if (potGo) paintPot(root);
}
// the button tapped shows it's being heard until the game answers; for a secret choice (the Oath, PURSE or SELF, Trust or
// Doubt, Honour or Betray) every option shows it alike, so a glance at the phone never tells which was chosen
function pressing(on) {
  if (!on) { document.querySelectorAll(".pressing").forEach((x) => x.classList.remove("pressing")); pressed = null; return; }
  if (!pressed || !pressed.isConnected || now() - tapAt > 1000) return;
  const a = pressed.dataset.a, secret = ["optin", "trust", "honour"].includes(a) || (a === "ans" && /^(purse|self)$/.test(pressed.dataset.v || ""));
  (secret ? pressed.parentNode.querySelectorAll("[data-a]") : [pressed]).forEach((x) => x.classList.add("pressing"));
}
function potStep() {
  const e = Math.max(0, Math.min(1, (performance.now() - potT0) / potDur)), k = 1 - Math.pow(1 - e, 3), d = potTo - potFrom;
  potFill = potFrom + d * k; potShown = e >= 1 ? potTo : potFrom + Math.round((d * k) / 50) * 50;
  potGo = e < 1 ? requestAnimationFrame(potStep) : 0;
  paintPot(app());
}
function paintPot(root) {
  if (!root || !V) return;
  root.querySelectorAll(".pot.num").forEach((el) => { if (/^Purse -?\d+$/.test(el.textContent)) el.textContent = "Purse " + potShown; });
  root.querySelectorAll(".meter").forEach((m) => { const i = m.querySelector("i"), s = m.querySelector("span"); if (i) i.style.transform = "scaleX(" + Math.max(0, Math.min(1, potFill / Math.max(1, V.potCap))) + ")"; if (s) s.textContent = potShown + " / " + V.potCap; });
}

// ---------------------------------------------------------------------------------------------------------------
// before the game: join, create, choose
const brand = (m) => `<div class="brand">${ART.crest()}<div class="t">The Betrayal</div><div class="m">${m || "modern"}</div></div>`;
// a phone that lost its place (lostPlace): what happened, and the way back in by name
const lostHead = () => (lostWhy === "moved" ? `<h2>Your place moved to another phone</h2><p class="sub">Your place in this game${lostAs ? ", as <b>" + esc(lostAs) + "</b>," : ""} is now on another phone or browser, so this phone has stopped. If that wasn’t you, or you’d rather play here, come back in with your name.${lostStarted ? " The host will be asked to let you in." : ""}</p>`
  : `<h2>This phone isn’t in the game any more</h2><p class="sub">The host may have taken you off the list, or your place moved to another phone. You can come back in with your name.</p>`);
let lostStarted = false;
function joinScreen() {
  return `${brand()}<div class="card fade">${lostWhy ? lostHead() : `<h2>Join a game</h2><p class="sub">Everyone plays on their own phone. Your secret role is only ever shown on your own screen.</p>`}
  <div class="stack">${CODE ? `<p>Table <b class="num">${CODE}</b></p>` : `<div><label class="l" for="code">Table code</label><input class="f code" id="code" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC123" enterkeyhint="next"></div>`}
  <div><label class="l" for="name">Your name</label><input class="f" id="name" maxlength="14" autocomplete="given-name" placeholder="What your friends call you" enterkeyhint="go"${lostAs ? ` value="${esc(lostAs)}"` : ""}${CODE ? " autofocus" : ""}></div>
  ${btn(lostWhy ? "Come back in" : "Join", "join", null, "big")}${reclaim ? `<p class="small">If you’re ${esc(reclaim)} and joined before on another phone or browser, you can carry on from where you were.</p>${btn("That’s me. Carry on as " + esc(reclaim), "reclaim", null, "dark")}` : ""}</div>${msg()}</div>`;
}
let reclaim = ""; // the name this phone was told is taken by a phone that has gone quiet: it may be this person's own
function createScreen() {
  if (TESTGAME) return `${brand("test game")}<div class="card fade"><h2>A test game against bots</h2>
  <p class="sub">This is Table ${CODE}, and you’re the host. The bots play by themselves: they take the Oath, vote, choose at night and answer Trust or Doubt. Trials give everyone a random score, and every clock is ten seconds at most.</p>
  <label class="l" for="name">Your name</label><input class="f" id="name" maxlength="14" autocomplete="given-name" autofocus enterkeyhint="go">
  <div style="height:10px"></div><label class="l" for="nbots">Players, you included</label><select class="f" id="nbots">${Array.from({ length: 17 }, (_, i) => i + 8).map((n) => `<option${n === 8 ? " selected" : ""}>${n}</option>`).join("")}</select>
  <div style="height:12px"></div>${btn("Start the test game", "create", null, "big")}${msg()}</div>`;
  return `${brand()}<div class="card fade"><h2>You’re the host</h2>
  <p class="sub">This is Table ${CODE}. You play like everyone else, with a secret role of your own. Your phone also has the buttons that move the evening on, like starting each Trial when everyone is ready, or calling a short break. You never see anyone else’s role.</p>
  <label class="l" for="name">Your name</label><input class="f" id="name" maxlength="14" autocomplete="given-name" autofocus enterkeyhint="go">
  <div style="height:12px"></div>${btn("Open the Table", "create", null, "big")}${msg()}</div>`;
}
function chooseScreen() {
  return `${brand()}<div class="card fade"><h2>Table ${CODE}</h2><p class="sub">This Table is playing Modern, so everyone plays on their own phone. A TV is optional.</p><div class="stack">${btn("Join as a player", "goplay", null, "big")}${btn("Use this screen as the TV", "gotv", null, "ghost")}</div></div>`;
}
const msg = () => `<p class="msg${toast[0] === "!" ? " err" : ""}" role="status">${esc(toast.replace(/^!/, ""))}</p>`;

// ---------------------------------------------------------------------------------------------------------------
// a player's phone
function phone() {
  if (screen === "join") return joinScreen();
  if (screen === "create") return createScreen();
  if (screen === "choose") return chooseScreen();
  if (screen === "wait") return `${brand()}<div class="card fade center"><h2>Asking the host…</h2><p class="sub">The game has already started, so the host needs to let you back in. Their phone is asking them now. This screen will carry on by itself.</p></div>`;
  if (screen === "nogame") return `${brand()}<div class="card fade center"><h2>Not open yet</h2><p class="sub">Table ${CODE} hasn’t been opened yet. The host needs to open it first. Then you can join.</p></div>`;
  if (!V || !V.me) return `${brand()}<p class="center sub">Connecting…</p>`;
  const me = V.me;
  if (me.left) return `${brand()}<div class="card fade center"><h2>You’ve left the game</h2><p class="sub">The host has taken you out of this game. Thanks for playing. Please keep what you know to yourself, so the game stays fair.</p></div>`;
  if (screen === "replay") return phone0(me, phase(me));
  if (reporting) return topBar(me) + reportScreen();
  if (peekList) return topBar(me) + peekScreen();
  if (tools && me.director) return topBar(me) + toolScreen(me);
  if (myrole && !["lobby", "oath", "roles"].includes(V.phase)) return topBar(me) + rolePanel(me);
  return phone0(me, phase(me) + quick(me));
}
// the host's moves for this moment, on their own screen; the rest wait in Tools
function quick(me) {
  if (!me.director || V.paused) return "";
  const it = V.trial && V.trial.item, b = [];
  if (it && ["open", "study", "prep"].includes(it.stage) && it.k !== "snap") b.push(btn("Close this question", "tool", "skip", "dark sm"));
  if (V.phase === "talk") b.push(btn("Open the vote now", "tool", "voteNow", "sm"), btn("+1 minute", "tool", "more", "dark sm"));
  if (V.phase === "vote") b.push(btn("Close the vote", "tool", "closeVote", "dark sm"), btn("+1 minute", "tool", "more", "dark sm"));
  if (V.phase === "night") b.push(btn("End the night", "tool", "dawnNow", "dark sm"));
  return b.length ? dirCard(`<div class="row">${b.join("")}</div>`) : "";
}
const topBar = (me) => `<div class="top"><span class="me">${seal(me.id)}<span class="nm">${esc(me.name)}</span>${me.director ? `<i class="hosttag">host</i>` : ""}</span><span class="row" style="flex:none;gap:12px"><span class="pot num">${["lobby", "oath", "roles"].includes(V.phase) ? "Table " + CODE : "Purse " + V.pot}</span>${me.director && screen !== "replay" && !V.paused && !["lobby", "end"].includes(V.phase) ? `<button class="btn ghost sm tbtn" data-a="pause" aria-label="Pause the game"><span class="pz" aria-hidden="true"><i></i><i></i></span><span class="lbl">Pause</span></button>` : ""}${me.director && screen !== "replay" ? `<button class="btn ghost sm tbtn" data-a="tools" aria-label="Host tools">${tools ? "Close" : "Tools"}</button>` : ""}</span></div>`;
function phone0(me, body) {
  return `${topBar(me)}
  ${closeCard(me)}${rejoinCard()}${takeOverCard()}${awayCard(me)}${!me.alive && !["lobby", "oath", "roles", "end", "dawn", "reveal"].includes(V.phase) && !(V.trial && V.trial.key === "statue") ? `<div class="banner ghost">${ico("ghost")}<span>You’re a Ghost: out of the game, but still watching. You can say who you think should go, and play most Trials for the Ghosts’ own score.</span></div>` : ""}
  ${holdings(me)}${["lobby", "oath", "roles", "end"].includes(V.phase) ? "" : `<div class="row" style="justify-content:flex-end;margin:-4px 0 10px">${btn("Your role", "myrole1", null, "ghost sm")}</div>`}
  ${toast ? `<div class="banner" role="status"><span>${esc(toast.replace(/^!/, ""))}</span></div>` : ""}
  <div data-k="${V.phase}.${V.trial ? V.trial.stage + V.trial.i + (V.trial.item ? V.trial.item.stage : "") : ""}">${body}</div>${online ? "" : `<div class="live">Reconnecting…</div>`}${pauseBox(me)}`;
}
// what this player holds, as small chips (tap for the full wording); left off the Trial result, which announces a win itself
function holdings(me) {
  if (V.phase === "trial" && V.trial && V.trial.stage === "done") return "";
  const c = [];
  if (me.shield) c.push(["sanct", "shield", "Sanctuary tonight", "You’re safe tonight: the Forsworn can’t poison you." + (P(me.id).shield ? "" : " Nobody else knows, so keep it to yourself.")]);
  if (me.cast) c.push(["", "scales", "The Casting Vote", "If a vote at the Reckoning ties, and you voted for one of the tied players, your vote decides who goes. It works once. Nobody knows you have it."]);
  if (me.crown && !["talk", "vote"].includes(V.phase)) c.push(["", "crown", "The Crown", "Once, at any Reckoning, you can lay it down so nobody can vote you out that time."]);
  if (me.confess) c.push(["ghost", "eye", me.confess === "self" ? "The Confessor: it’s just you" : "A Forsworn: " + esc(me.confess), me.confess === "self" ? "You won the Confessor’s secret. There are no other Forsworn left in the game. It’s just you." : "You won the Confessor’s secret. " + esc(me.confess) + " is one of the Forsworn. Only you know."]);
  return c.length ? `<div class="chips">${c.map(([cls, i, t, why]) => `<details class="chip ${cls}"><summary>${ico(i)}<span>${t}</span></summary><p>${why}</p></details>`).join("")}</div>` : "";
}
// the host's phone names anyone at the table whose phone has been quiet a minute, before the game deals them in or
// waits on them: once it's going, every vote, night and question would wait for them to its clock
function awayCard(me) {
  if (!me.director || !["lobby", "oath", "roles", "day"].includes(V.phase)) return "";
  const gone = V.players.filter((p) => away.includes(p.id) && p.alive);
  if (!gone.length) return "";
  const lobby = V.phase === "lobby";
  return `<div class="card hot"><p>The game hasn’t heard from ${gone.length > 1 ? `the phones of <b>${esc(andList(gone.map((p) => p.name)))}</b>` : `<b>${esc(gone[0].name)}</b>’s phone`} for a minute. ${lobby ? "If they’ve left, take them off the list. They can always join again." : "If they’ve left, take them out of the game. Otherwise every vote and every night will wait for them until its clock runs out."}</p><div class="row">${gone.map((p) => btn(lobby ? "Remove " + esc(p.name) : "Take " + esc(p.name) + " out", "tool", "remove", "ghost sm", ` data-who="${p.id}"`)).join("")}</div></div>`;
}
const takeOverCard = () => (hostGone ? `<div class="card hot"><p><b>${esc(V.director ? V.director.name : "The host")}</b>’s phone has gone quiet, and they’re the host. If they can’t get back in, you can take over as host, so the game can carry on.</p>${btn("Take over as host", "takeover", null, "sm")}</div>` : "");
function rejoinCard() {
  if (!rejoin.length) return ""; // the server sends requests only to phones that may answer them
  return rejoin.map((r) => `<div class="card hot"><p><b>${esc(r.name)}</b> is asking to come back in on a new phone. Only let them in if it’s really them.</p><div class="row">${btn("Let them in", "letin", r.id, "sm")}${btn("Keep them out", "keepout", r.id, "ghost sm")}</div></div>`).join("");
}
// when the Table closes (room.expires, from the server): the game stops there and nobody can answer. The host sees the
// time in the lobby and in Tools, and everyone sees it in the last six hours, with how to add time where there's a way:
// a website booking's booker is emailed a day into the game with a link to add 24 hours (room.mail)
const closed = () => !!ROOM && (ROOM.expired || (!!ROOM.expires && now() > ROOM.expires));
const whenText = (t) => { const d = new Date(t); return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) + " on " + d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }); };
const leftText = (ms) => (ms < 3600000 ? plural(Math.max(1, Math.round(ms / 60000)), "minute") : "about " + plural(Math.round(ms / 3600000), "hour"));
function closeCard(me) {
  if (!ROOM || !ROOM.expires || screen === "replay" || (V && V.phase === "end")) return "";
  const lobby = V && V.phase === "lobby";
  if (closed()) return `<div class="card hot"><p><b>This Table has closed</b>, so the game has stopped where it was. Nobody can answer or vote any more.${ROOM.mail ? lobby ? " The person who booked it will get an email from us, with a link to ask for a new day to play." : " The person who booked it can add 24 hours for free, once. The link is in the email we sent them a day into the game." : ""}</p></div>`;
  const left = ROOM.expires - now();
  if (left > 6 * 3600000 || (lobby && ROOM.waiting && !(me && me.director))) return "";
  if (lobby && ROOM.waiting) return `<div class="card hot"><p>Start the game within ${leftText(left)}, before ${esc(whenText(ROOM.expires))}. Otherwise this Table closes.</p></div>`;
  return `<div class="card hot"><p>This Table closes in ${leftText(left)}, at ${esc(whenText(ROOM.expires))}. Then the game stops, and nobody can answer or vote.${me && me.director && ROOM.mail ? " To add 24 hours for free, the person who booked it can use the link in the email we sent them a day into the game." : ""}</p></div>`;
}
// the host's line about time, in the lobby and in Tools
function closesLine() {
  if (!ROOM || !ROOM.expires || closed()) return "";
  if (ROOM.waiting && V.phase === "lobby") return `<p class="small">Once you start, you have ${plural(ROOM.hours || 48, "hour")} to finish the game. Start before ${esc(whenText(ROOM.expires))}, or this Table closes.</p>`;
  return `<p class="small">This Table closes at ${esc(whenText(ROOM.expires))}. Then the game stops where it is.</p>`;
}
// the host stopped the clocks: everything waits, and nothing can be answered, until they carry on
const pauseBox = (me) => (!V.paused ? "" : `<div class="pausebox" role="dialog" aria-label="Paused"><div>${closeCard(me)}<h1>The game is paused</h1><p class="sub">${me && me.director ? "Every clock has stopped, and nobody can answer until you carry on. Tap Carry on when everyone is ready." : "Every clock has stopped, so nobody runs out of time. " + esc(V.director ? V.director.name : "The host") + " will start the game again soon."}</p>${me && me.director && screen !== "replay" ? btn("Carry on", "pause", "off", "big") + `<div style="height:10px"></div>` + btn("Host tools", "tools", null, "ghost sm") : ""}${me && !["lobby", "oath", "roles", "end"].includes(V.phase) ? `<div style="height:10px"></div>` + btn("Your role", "myrole1", null, "ghost sm") : ""}${me && screen !== "replay" ? `<div style="text-align:left;margin-top:16px">${rejoinCard()}</div>` : ""}</div></div>`); // requests to come back in are answered here too: a lost host may be let back in while paused // the same on every phone: a Forsworn's chat is behind it, as at any other time
const dirCard = (inner) => (V.me.director ? `<div class="card dir">${inner}</div>` : "");
const LINES = ["Watch who talks the most.", "Someone here swore the Oath and didn’t mean it.", "A quiet player is a careful player.", "Nobody here is as calm as they look.", "Who looked away just then?"];
const waitHost = () => (V.me.director ? "" : `<div class="waiting">${ART.crest()}<p>Waiting for ${esc(V.director ? V.director.name : "the host")}</p><em>${LINES[(V.round + V.phase.length) % LINES.length]}</em></div>`);
function people(list, mark) { return `<ul class="people">${list.map((p) => `<li class="${p.alive ? "" : "dead"} ${mark ? (mark(p) ? "ok" : "wait") : ""}">${ART.seal(p)}<b>${esc(p.name)}</b>${mark && mark(p) ? `<i data-fx="ok${p.id}">✓</i>` : ""}${p.bot ? `<span class="small">bot</span>` : ""}</li>`).join("")}</ul>`; }
const tally = (mark, w) => { const n = V.players.filter(mark).length; return `<p class="small tick" data-fx="n${n}" style="margin-top:10px">${n} of ${V.players.length} ${w}</p>`; };

function phase(me) {
  switch (V.phase) {
    case "lobby": return lobby(me);
    case "oath": return me.optIn ? `<h2>Sworn</h2><p class="sub">Your answer is in. Now everyone else answers the Oath, and then the roles are given out.</p>${people(V.players, (p) => p.optedIn)}${tally((p) => p.optedIn, "have answered")}${V.me.director ? `<p class="small">Is someone stuck? You can deal the roles now from Tools. Anyone who hasn’t answered counts as “either way”.</p>` : ""}`
      : `<div class="eyebrow">the oath</div><h2>Would you like to be Forsworn?</h2><p class="sub">The Forsworn are the secret traitors. They pretend to be Loyal like everyone else, secretly choose someone to poison each night, and try to win the prize for themselves. Nobody sees your answer. The game tries to give everyone what they ask for, but it can’t promise.</p>
        <div class="stack">${btn("Yes, make me Forsworn", "optin", "yes")}${btn("I’d rather be Loyal", "optin", "no", "ghost")}${btn("Either way", "optin", "any", "dark")}</div>`;
    case "roles": return roleCard(me);
    case "day": return day(me);
    case "trial": return trial(me);
    case "break": return `<div class="eyebrow">a break</div><h1>${esc(V.brk.name)}</h1><p class="bigclock">${clock(V.brk.end)}</p><p class="sub">Time to eat, drink and plot quietly. When the clock runs out, the host will carry on.</p>${dirCard(`<div class="row">${btn("+5 minutes", "brkMore", null, "dark sm")}${btn("End the break", "brkEnd", null, "sm")}</div>`)}`;
    case "talk": return `<div class="eyebrow">the reckoning${V.vote.second ? (V.final ? " · another vote" : " · a second vote") : ""}</div><h1>Make your accusations</h1><p class="bigclock">${clock(V.vote.talkEnd)}</p><p class="sub">${V.final ? "This is the Reckoning, in the final. " : V.vote.second ? "The table is big, so a second person goes out today. " : "This is the Reckoning. "}Talk about who you think is Forsworn, and why. When the time is up, everyone votes in secret on their phone. The person with the most votes is exiled, which means they’re out.</p>${crownCard(me)}`;
    case "vote": return vote(me);
    case "reveal": return reveal(me);
    case "night": return night(me);
    case "dawn": return dawn(me);
    case "trust": return trust(me);
    case "unmask": return `<div class="eyebrow">the unmasking</div><h1>Who were they?</h1><p class="sub">One by one, the role of everyone still in the game is shown.</p>${unmaskList()}`;
    case "honour": return honour(me);
    case "end": return end(me);
  }
  return "";
}
function lobby(me) {
  const n = V.players.length, url = SITE + "/join";
  let h = `<h2>You’re in</h2><p class="sub">Friends can join by scanning this code with their phone camera, or by going to <b>${esc(url)}</b> and typing the Table code <b class="num">${CODE}</b>.</p>
  <div class="lobbyqr">${qr()}<div>${btn("Share the link", "share", null, "dark sm")}<p class="small">Send it to anyone still on their way.</p></div></div>${people(V.players)}<p class="small" style="margin-top:10px">${plural(n, "player")} so far. The game needs 8 to 24.</p>`;
  if (!me.director) return h + waitHost() + reportLink();
  const o = V.opts || {};
  if (V.test) h += `<div class="banner">Test game. The bots play by themselves, Trials give random scores, and every clock is ten seconds at most.</div><div class="row" style="margin-bottom:14px">${btn("Add a bot", "bots", String(n + 1), "dark sm")}</div>`;
  const two = (k, a, b) => `<div class="grid2">${[a, b].map(([v, t]) => `<button class="btn ${o[k] === v ? "on" : "dark"} sm" data-a="opt" data-k="${k}" data-v="${v}">${t}</button>`).join("")}</div>`; // v may be true/false
  h += `<div class="card dir"><h2 class="sec">Before you start</h2>
  <label class="l">Sanctuary</label>${two("shield", ["secret", "Secret"], ["public", "Public"])}
  <p class="small">Sanctuary is the usual prize for winning a Trial. Whoever holds it can’t be poisoned that night. ${o.shield === "public" ? "Public: everyone is told who won it." : "Secret: only the winner knows they have it. If one of the Forsworn wins it, they get nothing, and only they know that."}</p>
  <label class="l" for="prize">The prize</label><input class="f" id="prize" maxlength="80" value="${esc(o.prize || "")}" data-opt="prize"><p class="small">${o.coins ? "The Trials fill the Purse, a shared prize pot. Every 100 points in the Purse is one chocolate coin. To play for something else, type it here." : "The winners get this at the end. Clear the box to go back to chocolate coins."}</p>
  <details class="more"${(o.prizes || []).length ? " open" : ""}><summary>Better prizes for a fuller Purse</summary><p class="small">You can leave these empty. If the Loyal win, a fuller Purse wins them a better prize. If the Forsworn win, it works the other way round: the emptier the Purse, the better their prize. Nobody sees these prizes until the end.</p>
  <label class="l" for="tier1">At a half-full Purse</label><input class="f" id="tier1" maxlength="80" placeholder="e.g. a big box of chocolates" value="${esc(((o.prizes || []).find((x) => x.at === 0.5) || {}).what || "")}" data-tier="1">
  <div style="height:8px"></div><label class="l" for="tier2">At a full Purse</label><input class="f" id="tier2" maxlength="80" placeholder="e.g. dinner out" value="${esc(((o.prizes || []).find((x) => x.at === 1) || {}).what || "")}" data-tier="1"></details>
  <label class="l" style="margin-top:12px">Talking time</label><div class="grid3">${[["short", "Short"], ["normal", "Normal"], ["long", "Long"]].map(([v, t]) => `<button class="btn ${(o.talk || "normal") === v ? "on" : "dark"} sm" data-a="opt" data-k="talk" data-v="${v}">${t}</button>`).join("")}</div>
  <p class="small">Before each vote, the table talks about who to vote out for ${{ short: "20 seconds a player, and three minutes at most", long: "45 seconds a player, and six minutes at most", normal: "30 seconds a player, and four minutes at most" }[o.talk || "normal"]}.</p>
  <label class="l" style="margin-top:12px">Twists</label>${two("twists", [true, "On"], [false, "Off"])}
  <p class="small">${o.twists ? "Twists are surprises that each come once in the evening: the Casting Vote, the Temptation, the Crown, and the Confessor in the final. " + (o.recruit ? "If the Forsworn are losing badly, they may also get the Whisper, a secret offer to one of the Loyal to change sides. " : "") + "Each phone explains them when they happen." : "No twists, for a simpler game. This is good for a first game."}</p>
  ${closesLine()}<div style="height:12px"></div>${btn(n < 8 ? `Waiting for ${plural(8 - n, "more player")}` : `Start with ${n} players`, "start", null, "big", n < 8 ? " disabled" : "")}
  <p class="small center">A TV is optional. To use one, open <b>${esc(SITE)}/t/${CODE}</b> on a laptop connected to the TV, or cast it from there.</p></div>`;
  return h + reportLink();
}
let peek = false;
function roleCard(me) {
  if (me.acked) return `<div class="done">${ico("handshake")}<div>Your role is hidden again. Waiting for everyone else to see theirs…</div></div><div style="height:12px"></div>${people(V.players, (p) => p.acked)}${tally((p) => p.acked, "are ready")}`;
  if (!peek) return `<div class="veil" data-a="peek"><div><div class="eyebrow">your role</div><h2>Hold your phone close</h2><p class="sub">Your secret role is about to appear. Tap here when nobody else can see your screen.</p></div></div>`;
  const f = me.role === "f";
  return `<div class="card role ${f ? "f" : "l"}" data-fx="role"><div class="sigil">${ART.bigSeal(f ? "t" : "good", f ? "blade" : "candle")}</div><h1>${f ? "Forsworn" : "Loyal"}</h1>
  <p class="sub">${f ? "You’re one of the secret traitors. Each night, you secretly choose someone to poison. By day, pretend to be Loyal and vote with everyone else. If any Forsworn are still in at the end, you win. The Trials fill a shared prize pot called the Purse. If you win, you take whatever it falls short of its target, so quietly keep it low." : "You’re on the honest side. A few players are secretly Forsworn, the traitors. Find them, and vote them out at the Reckoning before they poison you. Do well in the Trials to fill the Purse, the shared prize pot. If the Loyal win, you share it."}</p>
  ${f ? (me.allies && me.allies.length ? `<p>The other Forsworn ${me.allies.length > 1 ? "are" : "is"} <b>${esc(andList(me.allies.map((a) => a.name)))}</b>. They know you’re Forsworn too.</p>` : `<p>You’re the only Forsworn. Trust nobody.</p>`) : ""}
  ${btn("Got it. Hide my role", "ack")}</div>`;
}
function day(me) {
  let h = `${V.final ? "" : `<div class="eyebrow">round ${V.round}</div>`}<h1>${V.final ? "The final" : V.roundTrials ? "Back at the table" : "A new day"}</h1>
  <p class="sub">${V.final ? `This is the final, with ${["", "one", "two", "three", "four", "five", "six", "seven"][alive().length] || alive().length} players left. There are no more nights. When someone is voted out now, their role stays hidden until the end. The game ends when everyone left chooses Trust, or when only two players remain.` : "Talk among yourselves, and watch each other closely. Who seems to be hiding something?"}</p>${people(V.players)}`;
  h += `<p class="small" style="margin-top:12px">Next: <b>${esc(V.next || "")}</b></p>${V.tiers ? `<p class="small">The prize depends on how full the Purse is.</p>` : ""}`;
  if (!me.director) return h + waitHost();
  return h + `<div class="card dir"><div class="stack">${btn("Begin: " + esc(V.next || "next"), "next", null, "big")}${btn("Take a 10-minute break first", "break", "interval", "ghost sm")}</div></div>`;
}
// ---- the host's tools: for when something goes wrong. Each asks first; the roles ask three times, and everyone is told
// at the end that the host looked.
function toolScreen(me) {
  const it = V.trial && V.trial.item, t = V.trial, list = [];
  const add = (label, v, why, cls) => list.push(`<div class="tool"><div><b>${label}</b><br><span class="small">${why}</span></div>${btn("Do it", "tool", v, "dark sm" + (cls ? " " + cls : ""))}</div>`);
  if (V.phase === "oath") add("Deal the roles now", "deal", "Anyone who hasn’t answered the Oath yet counts as “either way”.");
  if (V.phase === "roles") add("Begin the game", "begin", "Starts the game as if everyone had tapped “Got it” on their role.");
  if (V.phase === "day" && me.canSkip) add("Skip “" + esc(V.next) + "”", "skipStep", "Leave it out and go straight to the next part of the evening.");
  if (t && t.stage === "intro") add("Start the Trial now", "skip", "Skips the rest of the introduction.");
  if (it && ["open", "study", "prep", "blank"].includes(it.stage)) add("Close this question now", "skip", "Answers already sent still count.");
  if (t && t.stage !== "done") add("End this Trial now", "endTrial", "The questions that have finished still count, but the one that’s open now doesn’t.");
  if (V.phase === "talk") add("Open the vote now", "voteNow", "Ends the talking early and opens the vote on every phone.");
  if (V.phase === "vote") add("Close the vote now", "closeVote", "Counts the votes already in. Nobody else can vote after this.");
  if (V.phase === "night") add("End the night now", "dawnNow", "Morning comes straight away. If nobody has been chosen yet, the game chooses.");
  if ((it && ["open", "study", "prep"].includes(it.stage) && it.end && it.k !== "snap") || ["talk", "vote", "night", "honour"].includes(V.phase) || (V.phase === "dawn" && V.dawn.lastEnd) || (V.phase === "trust" && !V.trust.result)) add("Add a minute", "more", "Adds a minute to the clock that’s running now.");
  if (!["lobby", "end"].includes(V.phase)) add("End the game now", "end", "Shows everyone’s role and scores the game as it stands, so if any Forsworn are still in, they win. If something has gone wrong, you can then play again with the same people.");
  const others = V.players.filter((p) => p.id !== me.id);
  const people2 = (a) => `<div class="pick ${pickCls()}">${others.map((p) => `<button data-a="tool" data-v="${a}" data-who="${p.id}">${ART.seal(p)}<span class="nm">${esc(p.name)}</span></button>`).join("")}</div>`;
  return `<h2>Host tools</h2><p class="sub">Use these if something goes wrong. None of them shows you anyone’s role, except the very last one.</p>${closesLine()}
  <div class="stack">${list.join("") || `<p class="small">There’s nothing to fix right now.</p>`}</div>
  <details class="more"><summary>Take someone out of the game</summary><p class="small">Use this if someone is ill or has to go home. They leave the game for good, and nobody is told their role.</p>${people2("remove")}</details>
  <details class="more"><summary>Make someone else the host</summary><p class="small">Their phone gets these controls, and yours loses them.</p>${people2("host")}</details>
  <details class="more"><summary>Report a problem</summary><p class="small">Tell us what went wrong. We’ll get a picture of the game’s screen and a record of what happened.</p>${btn("Report a problem", "report1", null, "dark sm")}</details>
  <details class="more"><summary>Music on this phone</summary><p class="small">If there’s no TV, this phone can play the music and sounds.</p>${btn(typeof AC !== "undefined" && AC ? (muted ? "Sound on" : "Sound off") : "Play music here", "sound", null, "dark sm")}</details>
  <div class="card" style="margin-top:18px;border-color:#6a2733"><p class="small"><b style="color:var(--blood2)">The last resort.</b> Use this only if the game can’t carry on any other way, for example if a phone died and nobody remembers who was Forsworn.</p>${btn("Show me the roles…", "peek1", null, "ghost sm")}</div>`;
}
function peekScreen() {
  return `<h2>Everyone’s role</h2><p class="sub">Put this away as soon as you can. Everyone will be told at the end that you looked.</p>
  <ul class="score">${peekList.map((p) => `<li>${esc(p.name)}${p.alive ? "" : " · out"}<span class="n" style="color:${p.role === "f" ? "var(--blood2)" : "#bfe0d3"}">${p.role === "f" ? "Forsworn" : "Loyal"}</span></li>`).join("")}</ul>
  <div style="height:14px"></div>${btn("Hide them", "unpeek", null, "big")}`;
}
// ---- the Trials
// the label over a Trial's introduction, on the phone and the TV: what it's played for
// Most Likely To's end: who the table picked most over all its prompts (t.tally), never a winner or the Purse
const likelyTop = (t) => { const x = t.tally || []; return { ids: x.filter((e) => e[1] === (x[0] || [])[1]).map((e) => e[0]), n: x.length ? x[0][1] : 0 }; };
const likelyHead = (t) => { const k = likelyTop(t); return !k.ids.length ? "Nobody voted" : k.ids.length === 1 ? N(k.ids[0]) + " got the most votes" : andList(k.ids.map(N)) + " tied for the most votes"; };
const LIKELY_NOTE = "That was just a warm-up to get everyone talking. It doesn’t change the Purse, and nobody wins Sanctuary.";
const trialBrow = (t) => (t.key === "tempt" ? "a twist" : t.key === "likely" ? "the icebreaker" : "a trial" + (t.special === "cast" ? " for the Casting Vote" : t.special === "crown" ? " for the Crown" : t.special === "secret" ? " for a secret prize" : t.prize ? " for Sanctuary" : ""));
function trial(me) {
  const t = V.trial, it = t.item;
  if (t.stage === "intro") return `<div class="eyebrow">${trialBrow(t)}</div><h1>${esc(t.title)}</h1><p>${esc(t.rules)}</p>${t.prize && !t.special ? `<p class="small">The winner gets Sanctuary, so the Forsworn can’t poison them tonight.</p>` : ""}${V.final && t.key !== "tempt" ? `<p class="small">This is the last Trial. If everyone plays well, it can fill the Purse right to the top.</p>` : ""}
    ${me.role === "f" && me.alive && t.key !== "tempt" && t.key !== "likely" ? `<div class="banner">You’re Forsworn, so you want the Purse to stay low.${["quiz", "change", "snap"].includes(t.key) ? " Each wrong answer you give can take 50 out of it" + (t.key === "quiz" ? ", except on the brutal questions." : ".") : ""}${["rps", "oneleg", "statue"].includes(t.key) ? "" : " Play badly on purpose, but quietly, so nobody notices."}</div>` : ""}
    ${t.introEnd ? `<p class="sub">Starts in ${clock(t.introEnd)}</p>` : me.director ? dirCard(`${btn("Start the Trial", "cont", null, "big")}<p class="small center">Tap this when everyone has heard the rules.</p>`) : waitHost()}`;
  if (t.stage === "done") return trialDone(me);
  if (!it) return "";
  const head = `<div class="ihead"><div class="eyebrow">${esc(t.title)} · ${it.part ? esc(it.part) + " · " : ""}${it.stage === "reveal" ? t.i : t.i + 1}</div>${it.stage === "open" || it.stage === "study" || it.stage === "prep" ? clock(it.end) : ""}</div>${["open", "study", "prep", "blank"].includes(it.stage) && it.end && it.from ? `<div class="bar sticky"><i data-from="${it.from}" data-end="${it.end}"></i></div>` : ""}`;
  const watching = !me.alive && !it.ghostPlay && !(it.k === "survive" && t.key === "statue");
  if (!me.alive && it.k === "survive" && t.key === "statue" && it.stage === "open") return head + `<p class="q">You’re a Ghost, so it’s your turn to haunt them.</p><p class="sub">Try to make the statues move or laugh. You can do anything except touch them. Still standing: ${esc(andList(alive().filter((p) => !it.out.includes(p.id)).map((p) => p.name)))}.</p>`;
  return head + (it.ghostPlay && it.stage !== "reveal" ? `<p class="small ghostline">${ico("ghost")} You’re playing for the Ghosts’ score. It doesn’t change the Purse.</p>` : "") + (it.stage === "reveal" ? itemReveal(me, it) : watching ? tvItem(it, true) : itemPlay(me, it));
}
function sent(v) { return `<div class="done">${ico("handshake")}<div>${v != null && v !== "" ? `Your answer is locked in: <b>${esc(v)}</b>.` : "Your answer is locked in."}<br><span class="small tick" data-fx="a${it().answered}">${it().answered} of ${it().of || "?"} have answered</span></div></div>`; }
const it = () => V.trial.item;
const form = (id, type, ph, label, extra) => `<div class="row"><input class="f" id="${id}" type="${type}" aria-label="${esc(ph)}" ${type === "number" ? 'inputmode="decimal"' : ""} placeholder="${esc(ph)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" autofocus${extra || ""}></div><div style="height:10px"></div>${btn(label || "Send", "ansf", id, "big")}`;
function itemPlay(me, x) {
  switch (x.k) {
    case "text": return `<p class="q">${esc(x.q)}</p>` + (x.mine != null ? sent(x.mine) : form("a" + V.trial.i, "text", "Your answer", "Send"));
    case "number": return `<p class="q">${esc(x.q)}</p>` + (x.mine != null ? sent(x.mine) : form("a" + V.trial.i, "number", "A number", "Guess"));
    case "hilo": return `<p class="q">${esc(x.q)}</p><p>Is it higher or lower than <b class="ans num">${x.ref}</b>?</p>` + (x.mine ? sent(x.mine) : `<div class="grid2">${btn("Higher", "ans", "higher", "big")}${btn("Lower", "ans", "lower", "big")}</div>`);
    case "vote": return `<p class="q">${esc(x.q)}</p>` + (x.mine ? sent(P(x.mine).name) : `<div class="pick ${pickCls()}">${alive().map((p) => `<button data-a="ans" data-v="${p.id}">${ART.seal(p)}<span class="nm">${esc(p.name)}</span></button>`).join("")}</div>`);
    case "word": return `<p class="sub">Make the longest real word you can from these letters. You can change it until time runs out.</p><div class="letters">${[...x.letters].map((c) => `<span>${c}</span>`).join("")}</div>` + (x.mine ? `<div class="done">${ico("scroll")}<div>Your word: <b>${esc(String(x.mine).toUpperCase())}</b></div></div><div style="height:10px"></div>` : "") + form("w" + V.trial.i, "text", "Your word", x.mine ? "Change it" : "Send", '');
    case "recall":
      if (x.stage === "study") return `<p class="sub">Remember as many of these words as you can. They’ll disappear in a moment.</p><div class="words">${x.words.map((w) => `<span>${esc(w)}</span>`).join("")}</div>`;
      return `<p class="sub">Type every word you remember, separated by commas or new lines. You can send again to add more.</p><textarea class="f" id="r${V.trial.i}" aria-label="The words you remember" autofocus autocapitalize="off" spellcheck="false">${esc(x.mine || "")}</textarea><div style="height:10px"></div>${btn(x.mine ? "Update my list" : "Send my list", "ansf", "r" + V.trial.i, "big")}`;
    case "cell":
      if (x.stage === "study") return `<p class="sub">Study the grid carefully. Something in it is about to change.</p>${cells(x.grid)}`;
      if (x.stage === "blank") return `<p class="sub">Something is changing…</p><div class="cells blank">${"<span></span>".repeat(12)}</div>`;
      return `<p class="sub">Tap a symbol that changed or moved. The first right answer scores double.</p>` + (x.mine != null ? cells(x.grid, null, +x.mine) + sent() : cells(x.grid, true));
    case "snap": {
      const i = Math.floor((tnow() - x.start) / x.step), sym = i < 0 ? null : x.syms[x.seq[Math.min(i, x.seq.length - 1)]];
      const prev = i > 0 ? x.syms[x.seq[Math.min(i - 1, x.seq.length - 1)]] : null;
      return `<div class="snapsym">${sym ? ico(sym) : `<p class="sub">Get ready… ${clock(x.start)}</p>`}</div>${prev ? `<p class="small center snapprev">The one before: ${ico(prev)}</p>` : ""}${btn("SNAP", "ans", null, "big blood snapbtn")}<p class="small center">Tap only when the symbol is the same as the one before. A wrong tap loses you a point.${x.myTaps ? " You’ve tapped " + plural(x.myTaps, "time") + "." : ""}</p>`;
    }
    case "rps":
      if (x.vs) return `<p class="q">You’re playing <b>${N(x.vs)}</b></p><p class="sub">Choose rock, paper or scissors.</p>` + (x.mine ? sent(x.mine) : `<div class="grid3">${["rock", "paper", "scissors"].map((v) => btn(v[0].toUpperCase() + v.slice(1), "ans", v, "big")).join("")}</div>`);
      return x.bye === me.id ? `<p class="q">You sit this round out.</p><p class="sub">There’s an odd number of players, so you go through to the next round without playing.</p>` : `<p class="q">You’re out.</p><p class="sub">Watch the rest battle it out.</p>`;
    case "survive": {
      const out = x.out.includes(me.id);
      return `<p class="q">${V.trial.key === "statue" ? "Freeze." : "On one leg."}</p><p class="sub">${out ? "You’re out. Watch the rest." : (V.trial.key === "statue" ? "If you move or laugh, " : "If your other foot touches the floor, ") + "tap “I’m out” straight away, and be honest. The last one standing wins."}</p>${out ? "" : btn("I’m out", "out", null, "big blood")}
        <p class="small">Still in: ${alive().filter((p) => !x.out.includes(p.id)).map((p) => esc(p.name)).join(", ")}</p>
        ${V.me.director ? `<details class="more"><summary>Mark someone as out</summary><div class="pick ${pickCls()}">${alive().filter((p) => !x.out.includes(p.id)).map((p) => `<button data-a="out" data-who="${p.id}">${ART.seal(p)}<span class="nm">${esc(p.name)}</span></button>`).join("")}</div></details>` : ""}`;
    }
    case "actor":
      if (x.actor !== me.id) return `<p class="q">It’s ${N(x.actor)}’s turn.</p><p class="sub">${V.trial.key === "hum" ? "They’re humming a song. Shout out its name." : V.trial.key === "draw" ? "They’re drawing something. Shout out what it is." : "They’re acting something out. Shout out what it is."} When someone gets it, ${N(x.actor)} taps their name, and both of them score a point.</p>`;
      return `<div class="card hot center"><div class="eyebrow">only you can see this</div><p class="ans">${esc(x.word)}</p></div><p class="sub">${V.trial.key === "hum" ? "Hum it, without singing the words." : V.trial.key === "draw" ? "Draw it, without writing any letters or numbers." : "Act it out, without any words or sounds."} When someone gets it, tap their name.</p>
        <div class="pick ${pickCls()}">${alive().filter((p) => p.id !== me.id).map((p) => `<button data-a="guess" data-v="${p.id}">${ART.seal(p)}<span class="nm">${esc(p.name)}</span></button>`).join("")}</div><div style="height:10px"></div>
        <div class="row">${btn("Nobody got it", "guess", "none", "ghost sm")}${x.skips < 2 ? btn("Give me a different one", "reword", null, "dark sm") : ""}</div>`;
    case "truths":
      if (x.teller === me.id) {
        if (x.stage === "prep") return `<p class="q">It’s your turn for two truths and a lie.</p><p class="sub">Think of three things about yourself, and make one of them untrue. Tap its number below, so the game knows which is the lie. Then tell all three to everyone, and tap “All told”.</p><div class="grid3">${[1, 2, 3].map((n) => btn("No. " + n, "lie", n, x.lie === n ? "on" : "dark")).join("")}</div><div style="height:10px"></div>${btn("All told. Start the vote", "told", null, "big", x.lie ? "" : " disabled")}${x.lie ? "" : `<p class="small center">Choose which one is the lie first.</p>`}`;
        return `<p class="q">Everyone is voting on which one was your lie.</p><p class="sub">${x.answered} of ${x.of} have voted.</p>`;
      }
      if (x.stage === "prep") return `<p class="q">${N(x.teller)} is telling you three things.</p><p class="sub">Listen closely. One of them is a lie, and you’ll vote on which.</p>`;
      return `<p class="q">Which was ${N(x.teller)}’s lie?</p>` + (x.mine ? sent("No. " + x.mine) : `<div class="grid3">${[1, 2, 3].map((n) => btn("No. " + n, "ans", n, "big")).join("")}</div>`);
    case "tempt":
      return `<p class="q">PURSE or SELF?</p><p class="sub">Choose in secret. If exactly one person picks SELF, they get Sanctuary tonight and the Purse grows by ${V.trial.offer}. If nobody picks SELF, the Purse grows by ${V.trial.offer * 2}. If two or more do, nobody gets Sanctuary and the Purse loses ${V.trial.offer}.</p>` + (x.mine ? sent(x.mine.toUpperCase()) : `<div class="grid2">${btn("PURSE", "ans", "purse", "big verd")}${btn("SELF", "ans", "self", "big blood")}</div>`);
  }
  return "";
}
function cells(grid, tap, mine, hit) { return `<div class="cells">${grid.map((c, i) => (tap ? `<button data-a="ans" data-v="${i}" aria-label="${c}">${ico(c)}</button>` : `<span class="${hit && hit.includes(i) ? "hit" : ""} ${mine === i ? "mine" : ""}">${ico(c)}</span>`)).join("")}</div>`; }
function itemReveal(me, x) {
  const r = x.res || {}, pts = r.pts || {}, mine = pts[me.id];
  const said = x.mine != null && x.mine !== "" ? " You said “" + esc(String(x.mine).slice(0, 40)) + "”." : "";
  const you = !me.alive ? (!x.ghostPlay ? "" : x.gpts > 0 ? `<p class="you good">+${x.gpts} to your Ghost score</p>` : x.gpts < 0 ? `<p class="you bad">${x.gpts} to your Ghost score</p>` : x.mine != null && x.mine !== "" ? `<p class="you">Not this time.${said}</p>` : "") : mine > 0 ? `<p class="you good">+${mine} for you</p>` : mine < 0 ? `<p class="you bad">${mine} for you</p>` : ["text", "number", "hilo", "cell", "word", "recall"].includes(x.k) ? `<p class="you">${x.mine != null ? "Not this time." + said : "You didn’t answer in time."}</p>` : "";
  const names = (ids) => (ids && ids.length ? andList(ids.map((id) => esc(P(id).name))) : "nobody");
  switch (x.k) {
    case "text": return `<p class="q">${esc(x.q)}</p><p class="ans">${esc(x.a)}</p><p>Right: ${names(r.right)}.${r.first ? ` ${N(r.first)} was fastest.` : ""}</p>${you}` +
      (V.me.director && x.wrong && x.wrong.length ? `<details class="more"><summary>Mark a near miss right</summary>${x.wrong.filter(([, v]) => String(v).trim()).map(([id, v]) => `<div class="row" style="margin:6px 0"><span>${N(id)}: “${esc(v)}”</span>${btn("Accept", "accept", id, "ghost sm")}</div>`).join("") || `<p class="small">No wrong answers to accept.</p>`}</details>` : "");
    case "number": return `<p class="q">${esc(x.q)}</p><p class="ans num">${x.a}</p><p>Closest: ${names(r.closest)}.</p>${you}`;
    case "hilo": return `<p class="q">${esc(x.q)}</p><p class="ans num">${x.a}</p><p>It was ${r.truth === "higher" ? "higher" : "lower"} than ${x.ref}. Right: ${names(r.right)}.</p>${you}`;
    case "vote": return `<p class="q">${esc(x.q)}</p><p class="ans">${names(r.top)}</p><p class="sub">${(r.counts || []).map(([id, n]) => N(id) + " " + n).join(" · ")}</p>`;
    case "word": return `<div class="letters">${[...x.letters].map((c) => `<span>${c}</span>`).join("")}</div><ul class="score">${(r.words || []).sort((a, b) => b[1].length - a[1].length).map(([id, w, ok]) => `<li>${seal(id)}${N(id)}<span class="n">${esc(w)}${ok ? "" : " ✗"}</span></li>`).join("")}</ul>${you}`;
    case "recall": return `<div class="words">${(x.words || []).map((w) => `<span>${esc(w)}</span>`).join("")}</div><div style="height:10px"></div>${you}`;
    case "cell": return `<p class="sub">Here’s what changed:</p>${cells(x.grid, false, x.mine != null ? +x.mine : null, x.changed)}<p>Right: ${names(r.right)}.</p>${you}`;
    case "snap": return `<p class="q">Snap!</p><p>Who scored: ${names(r.hits)}.</p>${you}`;
    case "rps": { const mb = (r.bouts || []).find((q) => q[0] === me.id || q[2] === me.id);
      return `<ul class="score rps">${(r.bouts || []).map(([a, x1, b, y, w]) => `<li><span>${N(a)} <i>${x1}</i></span><span class="v">v</span><span><i>${y}</i> ${N(b)}</span><em>${w ? N(w) + " goes through" : "A draw, so both go through"}</em></li>`).join("")}</ul>${mb ? `<p class="you ${!mb[4] || mb[4] === me.id ? "good" : "bad"}">${!mb[4] ? "A draw, so you go through." : mb[4] === me.id ? "You go through." : "You’re out."}</p>` : ""}`; }
    case "survive": return `<p class="q">Last one standing: ${names(r.still)}</p>`;
    case "actor": return `<p class="sub">${N(r.actor)}’s ${V.trial.key === "hum" ? "song" : "word"} was</p><p class="ans">${esc(r.word)}</p><p>${r.guess && r.guess !== "none" ? N(r.guess) + " got it." : "Nobody got it."}</p>${you}`;
    case "truths": return `<p class="q">${N(r.teller)}’s lie was No. ${r.lie}</p><p>Right: ${names(r.right)}. ${N(r.teller)} fooled ${plural(r.fooled, "person", "people")}.</p>${you}`;
    case "tempt": return `<p class="q">${r.self === 1 ? "One person chose SELF." : r.self ? r.self + " people chose SELF." : "Nobody chose SELF."}</p><p class="sub">${r.self === 1 ? "They get Sanctuary tonight, and the Purse grows." : r.self ? "Too greedy. Nobody gets Sanctuary, and the Purse shrinks." : "Everyone chose PURSE, so the Purse grows by double."}</p>`;
  }
  return "";
}
const temptHead = (t) => (!t.last || !t.last.self ? "The table held" : t.last.self === 1 ? "Someone took it" : "Greed cost the table");
function trialDone(me) {
  const t = V.trial, sc = Object.entries(t.scores || {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const w = t.winners && t.winners[0];
  if (t.key === "likely") { const k = likelyTop(t); return `<div class="eyebrow">${esc(t.title)} · the table’s verdict</div><h1>${likelyHead(t)}</h1>${k.n ? `<p class="sub">${plural(k.n, "vote")}${k.ids.length > 1 ? " each" : ""}, over all the questions.</p>` : ""}${(t.tally || []).length ? `<ul class="score">${t.tally.map(([id, n]) => `<li class="${id === me.id ? "me" : ""}">${seal(id)}${N(id)}<span class="n">${n}</span></li>`).join("")}</ul>` : ""}<p class="small">${LIKELY_NOTE}</p>` + dirCard(btn("Back to the table", "cont")) + waitHost(); }
  let h = `<div class="eyebrow">${esc(t.title)} · the result</div><h1>${t.key === "tempt" ? temptHead(t) : t.special === "cast" ? "The Casting Vote is taken" : w ? esc(P(w).name) + " wins" : "No winner"}</h1>${t.special === "cast" ? `<p class="sub">Whoever won has it now, and only they know it’s them.</p>` : ""}${w && t.byLot && t.key !== "tempt" ? `<p class="small">There was a tie for first place, so the game picked the winner at random.</p>` : ""}
  <p class="ans num">${t.points >= 0 ? "+" + t.points : "−" + -t.points} <span class="small">to the Purse</span></p>${purse(V.pot)}${t.wrongF ? `<p class="small">The Forsworn gave ${plural(t.wrongF, "wrong answer")}, which took points out of the Purse.</p>` : ""}`;
  if (t.sanctPublic) h += `<div class="banner sanct">${N(t.sanctPublic)} wins Sanctuary, so they can’t be poisoned tonight.</div>`;
  if (me.wonSanct === "yes") h += `<div class="banner sanct">${ico("shield")}<span>You won Sanctuary. That means the Forsworn can’t poison you tonight.${t.sanctPublic ? "" : " Only you know."}</span></div>`;
  if (me.wonSanct === "wasted") h += `<div class="banner"><span>You won, but Sanctuary only protects the Loyal, so you get nothing. Nobody else knows.</span></div>`;
  if (t.gave) h += `<div class="banner">${ico("crown")}<span>${t.gave === me.id ? "You win the Crown. It keeps you safe from poison tonight. And once, at any Reckoning, you can lay it down so nobody can vote you out." : N(t.gave) + " wins the Crown. It keeps them safe from poison tonight."}</span></div>`;
  if (me.gave === "cast") h += `<div class="banner">${ico("scales")}<span>You won the Casting Vote. If a vote at the Reckoning ties, and you voted for one of the tied players, your vote decides who goes. It works once, and only you know you have it.</span></div>`;
  if (me.gave === "confess") h += `<div class="banner ghost">${ico("eye")}<span>You won the Confessor’s prize, a secret. ${me.confess === "self" ? "There are no other Forsworn left in the game. It’s just you." : "<b>" + esc(me.confess || "") + "</b> is one of the Forsworn. Keep it to yourself."}</span></div>`;
  if (sc.length && t.key !== "tempt" && t.key !== "likely") h += `<ul class="score">${sc.map(([id, n]) => `<li class="${id === me.id ? "me" : ""}">${seal(id)}${N(id)}<span class="n">${n}</span></li>`).join("")}</ul>`;
  if (t.ghostBest) h += `<div class="banner ghost">${ico("ghost")}<span>${t.ghostBest.ids.length > 1 ? "The best Ghosts this time were" : "The best Ghost this time was"} ${esc(andList(t.ghostBest.ids.map((id) => P(id).name)))}, with ${plural(t.ghostBest.pts, "point")}.${me.ghostPts != null ? " Your Ghost score so far is " + me.ghostPts + "." : ""}</span></div>`;
  else if (me.ghostPts) h += `<div class="banner ghost">${ico("ghost")}<span>Your Ghost score so far is ${me.ghostPts}.</span></div>`;
  return h + dirCard(btn("Back to the table", "cont")) + waitHost();
}
// ---- the Reckoning
function vote(me) {
  const v = V.vote, cands = alive().filter((p) => p.id !== me.id && p.id !== v.immune && (!v.revote || v.revote.includes(p.id))).sort((a, b) => a.name.localeCompare(b.name));
  const head = `<div class="eyebrow">the reckoning${v.tie ? " · a tie" : ""}</div><h1>${me.alive ? "Who do you want to exile?" : "Call it, Ghost"}</h1>
  <p class="sub">${v.revote ? "It’s a tie between " + esc(andList(v.revote.map((id) => P(id).name))) + ", so vote again, just between them. " : ""}${me.alive ? "Tap the person you want to vote out. Nobody sees who you voted for." : "You’re a Ghost, so your vote doesn’t count. But tap who you think will go. If you’re right, the table will hear that you called it."} <span class="tick" data-fx="v${v.voted}">${v.voted} of ${v.of} have voted.</span></p>${v.voteEnd ? `<div class="ihead"><span class="small">Closes in</span>${clock(v.voteEnd)}</div>` : ""}${crownCard(me)}`;
  if (v.mine) return head + `<div class="done">${ico("scales")}<div>${me.alive ? "You voted for" : "You called"} <b>${N(v.mine)}</b>.<br><span class="small">You can change your mind until everyone has voted.</span></div></div><div style="height:12px"></div>` + pickList(cands, "ballot", v.mine);
  return head + pickList(cands, "ballot");
}
function crownCard(me) {
  const v = V.vote;
  if (v.immune) return `<div class="banner">${ico("crown")}<span>${v.immune === me.id ? "You laid down the Crown, so nobody can vote you out at this Reckoning." : N(v.immune) + " laid down the Crown, so nobody can vote them out this time."}</span></div>`;
  return me.crown ? `<div class="card hot"><p>${ico("crown")} You have the Crown. If you lay it down now, nobody can vote you out at this Reckoning. You can only do this once.</p>${btn("Lay down the Crown", "crown", null, "dark")}</div>` : "";
}
// a table with long names gets one column of buttons, so no name is broken mid-word
const pickCls = () => (V.players.some((p) => p.name.length > 11) ? "one" : "");
const pickList = (list, a, on, badge) => `<div class="pick ${pickCls()}">${list.map((p) => `<button data-a="${a}" data-v="${p.id}" class="${on === p.id || (Array.isArray(on) && on.includes(p.id)) ? "on" : ""}">${ART.seal(p)}<span class="nm">${esc(p.name)}</span>${badge ? badge(p) : ""}</button>`).join("")}</div>`;
function reveal(me) {
  const r = V.reveal;
  let h = `<h1>${esc(r.name)} is exiled</h1><p class="sub tallies" data-fx="votes">${tallies(r)}</p>${r.cast ? `<p class="small">It was a tie, and the Casting Vote decided it.</p>` : r.byLot ? `<p class="small">It was a tie, so the game picked at random.</p>` : ""}`;
  if (r.secret) h += `<p>In the final, nobody’s role is shown when they’re exiled. Everyone finds out at the end.</p>`;
  else if (!r.role) h += `<div class="verdict wait">${ART.bigSeal("steel", "scales")}<div>They were… ${clock(r.roleAt)}</div></div>`;
  else h += `<div class="verdict ${r.role === "f" ? "f" : "l"}" data-fx="seal">${ART.bigSeal(r.role === "f" ? "t" : "good", r.role === "f" ? "blade" : "candle")}<div>${r.role === "f" ? "Forsworn" : "Loyal"}</div></div>${r.called && r.called.length ? `<p class="small center">Ghosts who called it right: ${esc(andList(r.called))}</p>` : ""}`;
  if (r.words) h += lastWords(r.name, r.words);
  if (me.id === r.id) h += `<div class="banner ghost">${ico("ghost")}<span>You’ve been voted out, so you’re a Ghost now. Please stay at the table. You can still watch, say who you think should go, and play some Trials.</span></div>` + wordsForm(me);
  return h + (r.role || r.secret ? dirCard(btn("Continue", "cont")) : "");
}
// an exile's votes, each name its own span so they can come in one at a time (the words are the same)
const tallies = (r, more) => (r.counts || []).map(([id, n], i) => `<span>${i ? " · " : ""}${N(id)} ${n}</span>`).join("") + (more ? `<span>${more}</span>` : "");
const lastWords = (name, w) => `<blockquote class="lastw say">“${esc(w)}”<cite>${esc(name)}’s last words</cite></blockquote>`;
const wordsForm = (me) => (me.words == null ? "" : me.words ? "" : `<div class="card"><label class="l" for="lw">Any last words? Type one line, up to 140 characters, for everyone to see. You can skip this.</label><input class="f" id="lw" maxlength="140" autocomplete="off" enterkeyhint="send" placeholder="One line for the table"><div style="height:10px"></div>${btn("Say it", "wordsf", "lw", "dark")}</div>`);
// each victim in turn: what the table once voted them most likely to do
const epitaphs = (d) => (d.victims || []).map((n) => { const q = (d.likely || []).find((x) => x[0] === n); return q ? `<p class="epitaph say">The table voted ${esc(n)} ${esc(q[1].replace(/^most/i, "most"))}. Now we’ll never find out.</p>` : ""; }).join("");
const nb = (n) => esc(n).replace(/ /g, "&nbsp;"); // a name never breaks across lines
function night(me) {
  const n = V.night;
  let h = `<div class="eyebrow">the night</div><h1>Heads down</h1><p class="sub">It’s night. The Forsworn are secretly choosing someone to poison. Everyone taps a name on their phone, so nobody can tell who is choosing. Keep your screen hidden.</p>`;
  if (!me.alive) return `<div class="eyebrow">the night</div><h1>Heads down</h1><p class="sub">It’s night, and the Forsworn are secretly choosing someone to poison. You’re a Ghost, so just watch quietly.</p>`;
  if (me.role === "f") {
    const votes = {}; for (const ps of Object.values(me.picks || {})) for (const nm of ps) votes[nm] = (votes[nm] || 0) + 1;
    const rc = me.recruit, wh = me.chat ? `<details class="more whisp"${me.chat.length ? " open" : ""}><summary>Talk to the Forsworn${me.chat.length ? " · " + me.chat.length : ""}</summary>${chatBox(me)}</details>` : "";
    if (rc && rc.target) return h + offerSent(rc) + pickList(me.targets.map(P), "pick", me.mine) + wh; // the offer is on its way, and the choice can't change now (the list stays, so the phone looks as on any night)
    if (me.fell) h += `<div class="banner">Your offer couldn’t reach ${esc(me.fell)}. Their phone needs updating first. So tonight is an ordinary night: choose who to poison. You can make an offer on a later night.</div>`;
    h += `${me.split ? `<div class="banner">You haven’t all chosen the same yet. The night waits until you agree. ${rc ? (rc.mode === "convert" ? "If time runs out first, nobody is asked tonight." : "If time runs out first, whoever was chosen most is poisoned, with no chance to answer.") : "If time runs out first, whoever was chosen most is the target."}</div>` : ""}<div class="card hot"><p>${rc ? recruitAsk(rc, me) : n.kills > 1 ? "Choose " + n.kills + " people to poison tonight. All the Forsworn must choose the same " + n.kills + "." : "Choose who is poisoned tonight. All the Forsworn must choose the same person."}${!rc && me.sanct && me.sanct.length ? ` <b>${esc(andList(me.sanct))}</b> ${me.sanct.length > 1 ? "have" : "has"} Sanctuary, so poison won’t work on them.` : ""}</p>
    ${Object.entries(me.picks || {}).filter(([nm]) => nm !== me.name).map(([nm, ps]) => `<p class="small">${ps.length ? esc(nm) + " chose " + esc(andList(ps)) + "." : esc(nm) + " hasn’t chosen yet."}</p>`).join("")}<p class="small">You’ve chosen ${(me.mine || []).length} of ${n.kills}.</p></div>`;
    return h + pickList(me.targets.map(P), "pick", me.mine, (p) => (votes[p.name] ? `<b class="tag">${votes[p.name]}</b>` : "") + ((me.sanct || []).includes(p.name) ? `<b class="tag sanct">Sanctuary</b>` : "")) + (me.mine && me.mine.length >= n.kills ? `<p class="small center" style="margin-top:10px">${me.split ? "Change yours to match, or persuade them to change theirs." : rc ? "Chosen. You can still change it until all the Forsworn agree. Then it goes to their phone." : "Chosen. You can still change it until everyone is done."}</p>` : "") + wh;
  }
  h += `<p>Tap the person you suspect most. Nothing happens to them. Tapping just keeps the Forsworn hidden.</p>`;
  // the one the Forsworn chose for the Whisper or the Last Offer: the same screen as everyone's, with their offer behind a tap
  const tapped = me.offer ? me.offer.slept : n.done;
  return h + (tapped ? `<div class="done">${ico("moon")}<div>Done. Keep your head down until morning.</div></div>` : pickList(alive().filter((p) => p.id !== me.id), "sleep")) + (me.offer ? offerCard(me.offer) : "");
}
// the Forsworn's task on a recruiting night (the Whisper, or the Last Offer after a refusal)
function recruitAsk(rc, me) {
  const sa = me.sanct && me.sanct.length ? ` <b>${esc(andList(me.sanct))}</b> ${me.sanct.length > 1 ? "have" : "has"} Sanctuary. If they refuse, it still protects them.` : "";
  return rc.mode === "convert"
    ? "Tonight there’s no poison. Instead, it’s a Whisper. Choose one of the Loyal to invite onto your side. All the Forsworn must choose the same person. Their phone asks them in secret. If they accept, they become Forsworn. If they refuse, they stay Loyal, and you’ll know they said no."
    : "Tonight is the Last Offer. Choose one of the Loyal. They must join you, or be poisoned. All the Forsworn must choose the same person. Their phone asks them in secret. If they refuse, or don’t answer in time, they’re poisoned at dawn." + sa;
}
// what the Forsworn see once their offer has gone, and the answer when it comes
function offerSent(rc) {
  const nm = `<b>${esc(rc.target)}</b>`, what = rc.mode === "convert" ? "Whisper" : "Last Offer";
  const said = !rc.answer ? `Waiting for their answer… If they don’t answer before the clock runs out, that counts as no.${rc.mode === "bargain" ? " Then the poison reaches them at dawn." : ""}`
    : rc.answer === "accept" ? `${nm} accepted. They’re Forsworn from dawn, and they’ll see who you are.`
    : rc.mode === "convert" ? `${nm} refused. They stay Loyal, and they know the Forsworn wanted them. On a later night, you’ll make a Last Offer: someone must join you, or be poisoned.`
    : `${nm} refused. The poison reaches them at dawn, unless Sanctuary protects them.`;
  return `<div class="card hot"><p>Your ${what} has gone to ${nm}’s phone.</p><p>${said}</p>${clock(V.night.end)}</div>`;
}
// the chosen player's offer: behind a tap, like the role, so a glance at their phone shows an ordinary night
let offerOpen = "";
function offerCard(o) {
  const k = "o" + V.round;
  if (offerOpen !== k) return `<div style="height:14px"></div><div class="veil still" data-a="offer1"><div><div class="eyebrow">the night</div><h2>Hold your phone close</h2><p class="sub">There’s something for you. Tap here when nobody else can see your screen.</p></div></div>`;
  const hide = `<div style="height:10px"></div>${btn("Hide this", "offer0", null, "ghost sm")}`;
  if (o.answer) return `<div style="height:14px"></div><div class="card hot"><p>${o.answer === "accept" ? "You’ve joined the Forsworn. Keep your head down. At dawn, tap Your role to see who the others are." : o.mode === "convert" ? "You refused. You stay Loyal. The Forsworn will know you said no." : o.sanct ? "You refused. You hold Sanctuary tonight, so it protects you from the poison." : "You refused. You stay Loyal, and the poison will reach you at dawn."}</p>${hide}</div>`;
  return `<div style="height:14px"></div><div class="card hot"><div class="eyebrow">${o.mode === "convert" ? "a whisper" : "the last offer"}</div><p>${o.mode === "convert"
    ? "The Forsworn want you on their side. If you accept, you’re Forsworn from now on, and you win only if a Forsworn survives. If you refuse, you stay Loyal, and they’ll know you said no."
    : "The Forsworn have chosen you. Join them, or be poisoned tonight. If you accept, you’re Forsworn from now on, and you win only if a Forsworn survives. If you refuse, you’re poisoned at dawn as one of the Loyal." + (o.sanct ? " You hold Sanctuary tonight, so if you refuse, it protects you." : "")}</p>
  <p class="small">If you don’t answer before the clock runs out, that counts as no. ${clock(o.end)}</p><div class="grid2">${btn("Accept", "offer", "accept", "big blood")}${btn("Refuse", "offer", "refuse", "big verd")}</div>${hide}</div>`;
}
// the Forsworn's conversation: what's been said, the set phrases, and a line to type (the night's panel, and Your role)
function chatBox(me) {
  const c = me.chat || [];
  return `${c.length ? `<ul class="whispers">${c.slice(-20).map(([n, m]) => `<li><b>${esc(n)}</b> ${esc(m)}</li>`).join("")}</ul>` : `<p class="small">Only the Forsworn still in the game can see these messages.</p>`}<div class="wh">${(me.whisperSay || []).map((m, i) => btn(esc(m), "whisper", i, "dark sm")).join("")}</div>
  <div class="row" style="margin-top:8px"><input class="f" id="chatin" maxlength="140" placeholder="A message to the Forsworn" autocomplete="off">${btn("Send", "chatf", "chatin", "sm")}</div>`;
}
// Your role, the same button on every phone: inside, the role, and for the Forsworn their allies and their chat, so a
// glance at a phone gives nothing away
function rolePanel(me) {
  if (myrole === 1) return `<div class="veil" data-a="myrole2"><div><div class="eyebrow">your role</div><h2>Hold your phone close</h2><p class="sub">Your secret role is about to appear. Tap here when nobody else can see your screen.</p></div></div><div style="height:12px"></div>${btn("Back to the game", "myrole0", null, "ghost sm")}`;
  const f = me.role === "f";
  return `<div class="card role ${f ? "f" : "l"}" data-fx="role"><div class="sigil">${ART.bigSeal(f ? "t" : "good", f ? "blade" : "candle")}</div><h1>${f ? "Forsworn" : "Loyal"}</h1>${f ? (me.allies && me.allies.length ? `<p>The other Forsworn ${me.allies.length > 1 ? "are" : "is"} <b>${esc(andList(me.allies.map((a) => a.name)))}</b>.${me.allies.some((a) => !a.alive) ? " " + esc(andList(me.allies.filter((a) => !a.alive).map((a) => a.name))) + (me.allies.filter((a) => !a.alive).length > 1 ? " are" : " is") + " out of the game." : ""}</p>` : `<p>You’re the only Forsworn. Trust nobody.</p>`) : `<p class="sub">You’re Loyal, on the honest side. Find the Forsworn, the secret traitors, and vote them out.</p>`}${f && me.joined ? `<p class="small">You joined the Forsworn on night ${me.joined}. You win only if a Forsworn survives.</p>` : ""}${f && me.offers && me.offers.length ? `<ul class="small">${me.offers.map((x) => `<li>Night ${x.round}: ${x.mode === "convert" ? "a Whisper" : "the Last Offer"} to ${esc(x.name)}, who ${x.answer === "accept" ? "joined the Forsworn" : x.answer === "refuse" ? "refused" : "didn’t answer"}.</li>`).join("")}</ul>` : ""}</div>
  ${me.chat ? `<h2 class="sec">Talk to the Forsworn</h2>${chatBox(me)}` : ""}<div style="height:14px"></div>${btn("Hide my role", "myrole0", null, "big")}`;
}
function dawn(me) {
  const d = V.dawn;
  if (!d.revealed) {
    if (me.victim) return `<div class="card hot center"><h1>You were poisoned</h1><p class="sub">The Forsworn chose you in the night. Don’t say anything yet. When the host reveals the night to everyone, you’ll have time for some last words.</p></div>` + dirCard(btn("Reveal the night", "cont"));
    return `<div class="eyebrow">dawn</div><h1>Heads up</h1><p class="sub">It’s morning. Who made it through the night?</p>` + dirCard(btn("Reveal the night", "cont")) + waitHost();
  }
  const v = d.victims || [];
  if (v.includes(me.name) && d.lastEnd) return `<div class="card hot center"><h1>Your last words</h1><p class="sub">Stand up and tell everyone you were poisoned. Then say anything you like before the time runs out. After that, you’re a Ghost: out of the game, but still watching.</p><p class="bigclock">${clock(d.lastEnd)}</p></div>` + dirCard(btn("On to the next round", "cont"));
  return `<div class="eyebrow">dawn</div><h1 class="slow" data-fx="dawn">${v.length ? andList(v.map(nb)) + (v.length > 1 ? " were" : " was") + " poisoned" : "Nobody was poisoned"}</h1>
  <p class="sub">${v.length ? "The Forsworn poisoned them in the night." + (d.lastEnd ? " Time for last words: " + clock(d.lastEnd) : "") : d.unsure ? "Nobody was poisoned last night. Sanctuary may have protected the one the Forsworn chose. Or something else happened in the dark." : d.saved ? "The Forsworn chose someone, but Sanctuary protected them." : "The night passed quietly."}</p>${v.includes(me.name) ? `<div class="banner ghost">${ico("ghost")}<span>You were poisoned, so you’re a Ghost now. You can still watch and play some Trials.</span></div>` : ""}${epitaphs(d)}` + dirCard(btn("On to the next round", "cont")) + waitHost();
}
function trust(me) {
  const t = V.trust;
  if (t.result) return `<h1 class="slow" data-fx="trust">${t.result === "trust" ? "The table trusts" : "Doubt"}</h1><p class="sub">${t.result === "trust" ? "Everyone chose Trust. Now every role will be shown." : (t.count === 1 ? "One player" : t.count + " players") + " chose Doubt or didn’t answer, so there’s another Reckoning and another vote."}</p>` + dirCard(btn("Continue", "cont")) + waitHost();
  if (!me.alive) return `<div class="eyebrow">trust or doubt</div><h1>The survivors decide</h1><p class="sub">The players still in are deciding whether they trust each other. ${t.voted} of ${t.of} have chosen.</p>`;
  return `<div class="eyebrow">trust or doubt</div><h1>Do you trust everyone left?</h1><p class="sub">Choose Trust if you think every Forsworn is gone. Choose Doubt if you think one is still here. The game only ends if everyone chooses Trust. If anyone chooses Doubt, or doesn’t answer in time, there’s another vote.</p>${t.end ? `<p>${clock(t.end)}</p>` : ""}` +
    (t.mine ? `<div class="done">${ico("handshake")}<div>You chose <b>${t.mine.toUpperCase()}</b>.<br><span class="small">${t.voted} of ${t.of} have chosen.</span></div></div>` : `<div class="grid2">${btn("Trust", "trust", "trust", "big verd")}${btn("Doubt", "trust", "doubt", "big blood")}</div>`);
}
function unmaskList() { const u = V.unmask; return `<ul class="score">${u.order.map((id, i) => `<li>${seal(id)}${N(id)}<span class="n"${i < u.shown ? ` data-fx="um${id}"` : ""} style="${i < u.shown ? "color:" + (P(id).role === "f" ? "var(--blood2)" : "#9ed3c0") : ""}">${i < u.shown ? (P(id).role === "f" ? "Forsworn" : "Loyal") : "…"}</span></li>`).join("")}</ul>`; }
function honour(me) {
  const h = V.honour;
  if (me.role !== "f" || !me.alive) return `<div class="eyebrow">the last betrayal</div><h1>The Forsworn decide</h1><p class="sub">More than one Forsworn made it to the end. Now each of them chooses in secret: share the prize, or betray the others and take it all.</p>`;
  return `<div class="eyebrow">the last betrayal</div><h1>Honour or betray?</h1><p class="sub">Choose Honour to share the prize with the other Forsworn. Choose Betray to try to take it all. If only one of you betrays, they get everything. If two or more betray, nobody gets anything. If you don’t choose in time, you honour.</p>${h.end ? `<p>${clock(h.end)}</p>` : ""}` +
    (h.mine ? `<div class="done">${ico("blade")}<div>You chose <b>${h.mine.toUpperCase()}</b>.</div></div>` : `<div class="grid2">${btn("Honour", "honour", "honour", "big verd")}${btn("Betray", "honour", "betray", "big blood")}</div>`);
}
function end(me) {
  const r = V.result, fw = r.winner === "forsworn";
  return `<h1 class="disp" data-fx="end">${fw ? "The Forsworn win" : "The Loyal win"}</h1>${r.early ? `<p class="small">The host ended the game early, so it was scored as it stood.</p>` : ""}
  <p class="sub">${r.how === "betrayed" ? andList(r.to.map(esc)) + " betrayed the other Forsworn at the very end, and takes everything." : r.how === "nobody" ? "More than one Forsworn chose to betray, so nobody gets the prize." : r.to.length ? "The prize goes to " + andList(r.to.map(esc)) + "." : ""}</p>
  <div class="card center prize" data-fx="endp"><div class="eyebrow">the prize${r.tier ? " · " + (fw ? (r.pot <= 0 ? "an empty" : "a half-empty") : r.pot >= r.cap ? "a full" : "a half-full") + " Purse" : ""}</div><p class="ans">${esc(prizeText(r))}</p><p class="small">${fw ? (r.won ? "The Loyal filled the Purse to " + r.pot + " out of " + r.cap + ". The Forsworn take what was missing, which is " + r.won + "." : "The Loyal filled the Purse, so there was nothing left for the Forsworn to take.") : "The Loyal filled the Purse to " + r.pot + " out of " + r.cap + "."}${r.coins != null ? " That’s one chocolate coin for every 100 points." : ""}</p></div>
  ${me.won ? `<div class="banner sanct">${ico("crown")}<span>You won.</span></div>` : ""}
  ${rateCard(me)}
  ${r.peeked && r.peeked.length ? `<p class="small">The host used the emergency tool to look at everyone’s role in round ${r.peeked.join(", ")}.</p>` : ""}
  <h2 class="sec">Who was who</h2><ul class="roster">${V.players.slice().sort((a, b) => (a.role === "f" ? 0 : 1) - (b.role === "f" ? 0 : 1)).map((p) => `<li class="${p.role === "f" ? "f" : "l"}">${ART.seal(p)}<span>${esc(p.name)}${p.alive ? "" : ` <i>out</i>`}${p.joined ? ` <i>joined the Forsworn on night ${p.joined}</i>` : ""}</span><em>${p.role === "f" ? "Forsworn" : "Loyal"}</em></li>`).join("")}</ul>
  ${r.awards && r.awards.length ? `<h2 class="sec">The awards</h2><ul class="score awards">${r.awards.map((a) => `<li>${seal(a.id)}<div><b>${esc(a.title)}</b><br><span class="small">${esc(a.name)} ${esc(a.why)}</span></div></li>`).join("")}</ul>` : ""}
  ${dirCard(r.once && !r.early ? `<p>This Table was for one game, and you’ve played it. To play again, book another Table.</p><a class="btn dark" href="/buy">Book another Table</a><p class="small">This Table closes two hours after the last tap.</p>` : `${r.once ? `<p class="small">You ended this game early, so it doesn’t count as your Table’s one game. You can play again with the same people.</p>` : ""}${btn("Play again with the same people", "again", null, "dark")}<p class="small">This Table closes two hours after the last tap, unless you play again.</p>`)}${reportLink()}`;
}
// one tap: how the game was (kept in the game's log, for /admin)
// then one question, which they can skip: what they loved (4 or 5) or what we should change (1 to 3), once, sent with the
// rating to the people who make the game (never shown to the table)
const rateCard = (me) => (me.rated ? (me.commented ? `<p class="small center">Thanks for rating it ${me.rated} out of 5.</p>` : noteCard(me)) : `<div class="card hot rate"><h2>How was the game?</h2><p class="sub">Tap a number from 1 to 5. It helps us make the game better.</p><div class="grid5" role="group" aria-label="Rate the game from 1 to 5">${[1, 2, 3, 4, 5].map((n) => `<button class="btn dark" data-a="rate" data-v="${n}" aria-label="${n} out of 5">${n}</button>`).join("")}</div><p class="small ratekey"><span>poor</span><span>brilliant</span></p></div>`);
const noteCard = (me) => `<div class="card hot rate note"><p class="small">Thanks for rating it ${me.rated} out of 5.</p><label class="l" for="note">${me.rated >= 4 ? "What did you love most?" : "What should we change?"}</label><p class="sub">Type a line or two, up to 280 characters. Only the people who make the game will read it. You can skip this.</p><textarea class="f" id="note" maxlength="280" rows="3" autocomplete="off" aria-label="${me.rated >= 4 ? "What did you love most?" : "What should we change?"}"></textarea><div style="height:10px"></div><div class="grid2">${btn("Send", "notef", "note", "dark")}${btn("Skip", "noteskip", null, "ghost")}</div></div>`;
const reportLink = () => `<div class="row" style="justify-content:center;margin-top:18px">${btn("Report a problem", "report1", null, "ghost sm")}</div>`;

// ---------------------------------------------------------------------------------------------------------------
// the TV: never a secret
function tvScreen() {
  if (!V) return `<div class="tvmain">${brand("modern")}<p class="sub">${screen === "tv" && CODE ? "Table " + CODE + " hasn’t been opened yet." : "Connecting…"}</p></div>`;
  const url = esc(SITE) + "/join";
  const top = (V.test ? `<div class="tvtop" style="justify-content:center;color:var(--blood2)">test game · bots</div>` : "") + `<div class="tvtop"><span>${esc(V.title || "The Betrayal")} · ${V.final ? "the final" : V.round ? "round " + V.round : "table " + CODE}</span><span class="pot num">${V.phase === "lobby" ? "" : "Purse " + V.pot}</span></div>`;
  const btns = screen === "replay" ? "" : `<div class="tvbtns">${btn(typeof AC !== "undefined" && AC && !muted ? "Mute" : "Turn on sound", "sndtv", null, "ghost sm")}${"speechSynthesis" in window ? btn(narr ? "Narrator: on" : "Narrator: off", "narr", null, "ghost sm") : ""}</div>`;
  return top + btns + pauseBox(null) + (closed() && screen !== "replay" ? `<div class="tvtop" style="justify-content:center;color:var(--blood2)">This Table has closed, so the game has stopped</div>` : "") + `<div class="tvmain" data-k="${V.phase}.${V.trial ? V.trial.stage + V.trial.i + (V.trial.item ? V.trial.item.stage : "") : ""}">${tvBody(url)}</div>`;
}
function tvPeople(mark, roles, cls) { const n = V.players.length, per = Math.ceil(n / (n > 16 ? 3 : n > 8 ? 2 : 1)); return `<div class="tvpeople ${n > 16 ? "many" : ""} ${cls || ""}" style="--per:${per}">${V.players.map((p) => `<div class="p ${p.alive ? "" : "dead"} ${mark && mark(p) ? "ok" : ""} ${roles && p.role === "f" ? "f" : ""}"${mark && mark(p) ? ` data-fx="ok${p.id}"` : ""}>${ART.seal(p)}<span>${esc(p.name)}</span>${roles && p.role ? `<em class="${p.role === "f" ? "" : "l"}"${V.phase === "unmask" ? ` data-fx="um${p.id}"` : ""}>${p.role === "f" ? "forsworn" : "loyal"}</em>` : ""}</div>`).join("")}</div>`; }
// the Purse as a meter, with the prize tiers marked
const purse = (pot) => `<div class="meter" role="img" aria-label="Purse ${pot} of ${V.potCap}"><i style="--p:${Math.max(0, Math.min(1, pot / Math.max(1, V.potCap))).toFixed(4)}"></i>${V.tiers ? `<b style="left:50%"></b>` : ""}<span>${pot} / ${V.potCap}</span></div>`;
function tvBody(url) {
  switch (V.phase) {
    case "lobby": return `<div class="tvcode">${qr()}<div><div class="c num">${CODE}</div><div class="u">Scan to join, or go to <b>${url}</b></div></div></div>${tvPeople()}<p class="tvcount">${plural(V.players.length, "player")} · 8 to 24 can play</p>`;
    case "oath": return `<div class="eyebrow">the oath</div><h1>Swear on your phones</h1><p class="sub">Would you like to be Forsworn, one of the secret traitors? Answer on your phone. Nobody sees your answer.</p>${tvPeople((p) => p.optedIn)}`;
    case "roles": return `<h1>Look at your role</h1><p class="sub">Hold your phone close, so nobody else can see it. Tell no one.</p>${tvPeople((p) => p.acked)}`;
    case "day": return `<h1>${V.final ? "The final" : "Day " + V.round}</h1>${purse(V.pot)}${tvPeople(null, true)}<p class="tvcount">next: ${esc(V.next || "")}${V.tiers ? " · the Purse decides the prize" : ""}</p>`;
    case "break": return `<div class="eyebrow">a break</div><h1>${esc(V.brk.name)}</h1><p>${clock(V.brk.end)}</p>`;
    case "trial": {
      const t = V.trial, x = t.item;
      if (t.stage === "intro") return `<div class="eyebrow">${trialBrow(t)}</div><h1 class="disp">${esc(t.title)}</h1><p class="sub">${esc(t.rules)}</p>${t.introEnd ? `<p>${clock(t.introEnd)}</p>` : ""}`;
      if (t.stage === "done" && t.key === "likely") { const k = likelyTop(t), x = t.tally || []; return `<div class="eyebrow">${esc(t.title)} · the table’s verdict</div><h1>${likelyHead(t)}</h1>${k.n ? `<p class="tvcount">${plural(k.n, "vote")}${k.ids.length > 1 ? " each" : ""}</p>` : ""}<p class="sub">That was just for fun. The Purse hasn’t changed.</p>${x.length ? `<ul class="tvscore">${x.map(([id, n]) => `<li class="${k.ids.includes(id) ? "win" : ""}">${seal(id)}${N(id)}<b>${n}</b></li>`).join("")}</ul>` : ""}`; }
      if (t.stage === "done") { const w = t.winners && t.winners[0], sc = Object.entries(t.scores || {}).sort((a, b) => (b[0] === w) - (a[0] === w) || b[1] - a[1]).slice(0, 10); return `<div class="eyebrow">${esc(t.title)}</div><h1>${t.key === "tempt" ? temptHead(t) : t.special === "cast" ? "The Casting Vote is taken" : w ? esc(P(w).name) + " wins" : "No winner"}</h1>${w && t.byLot && t.key !== "tempt" ? `<p class="tvcount">a tie for first, settled at random</p>` : ""}<p class="ans num">${t.points >= 0 ? "+" + t.points : "−" + -t.points} to the Purse</p>${purse(V.pot)}${t.gave ? `<p class="sub">${N(t.gave)} wins the Crown.</p>` : t.special === "cast" ? `<p class="sub">Whoever won it is keeping it secret.</p>` : t.special === "secret" && w ? `<p class="sub">The special prize is on their phone.</p>` : t.sanctPublic ? `<p class="sub">${N(t.sanctPublic)} wins Sanctuary for tonight.</p>` : t.prize && w ? `<p class="sub">Did they win Sanctuary? Only they know.</p>` : ""}${sc.length && !["tempt", "likely"].includes(t.key) ? `<ul class="tvscore">${sc.map(([id, n]) => `<li class="${id === w ? "win" : ""}">${seal(id)}${N(id)}<b>${n}</b></li>`).join("")}</ul>` : ""}${t.ghostBest ? `<p class="tvcount">best Ghost: ${esc(andList(t.ghostBest.ids.map((id) => P(id).name)))}, ${plural(t.ghostBest.pts, "point")}</p>` : ""}`; }
      return x ? `<div class="eyebrow">${esc(t.title)} · ${x.stage === "reveal" ? t.i : t.i + 1}</div>` + (x.stage === "reveal" ? tvReveal(x) : tvItem(x)) : "";
    }
    case "talk": return `<div class="eyebrow">the reckoning</div><h1>Make your accusations</h1><p class="sub">Who is Forsworn? Talk it over, then vote on your phones.</p><p>${clock(V.vote.talkEnd)}</p>${tvPeople()}`;
    case "vote": return `<div class="eyebrow">the reckoning${V.vote.tie ? " · a tie" : ""}</div><h1>${V.vote.tie ? "Vote again" : "Vote on your phones"}</h1>${V.vote.revote ? `<p class="sub">Between ${esc(andList(V.vote.revote.map((id) => P(id).name)))}</p>` : ""}<p class="tvcount tick" data-fx="v${V.vote.voted}">${V.vote.voted} of ${V.vote.of} voted · ${clock(V.vote.voteEnd)}</p>${V.vote.immune ? `<p class="sub">${N(V.vote.immune)} laid down the Crown, so nobody can vote them out this time.</p>` : ""}${tvPeople(V.vote.revote ? (p) => V.vote.revote.includes(p.id) : null)}`;
    case "reveal": { const r = V.reveal; return `<h1>${esc(r.name)} is exiled</h1><p class="sub tallies" data-fx="votes">${tallies(r, r.cast ? " · settled by the Casting Vote" : "")}</p>${r.secret ? `<p class="sub">In the final, roles stay hidden until the end.</p>` : r.role ? `<div class="verdict ${r.role === "f" ? "f" : "l"}" data-fx="seal">${ART.bigSeal(r.role === "f" ? "t" : "good", r.role === "f" ? "blade" : "candle")}<div>${r.role === "f" ? "Forsworn" : "Loyal"}</div></div>${r.called && r.called.length ? `<p class="sub">Ghosts who called it: ${esc(andList(r.called))}</p>` : ""}${r.words ? lastWords(r.name, r.words) : ""}` : `<div class="verdict wait">${ART.bigSeal("steel", "scales")}<div>They were…</div></div>`}`; }
    case "night": return `<div class="eyebrow">the night</div><h1>Heads down</h1><p class="sub">Everyone, tap a name on your phone. The Forsworn are secretly choosing who to poison.</p>`;
    case "dawn": { const d = V.dawn; return d.revealed ? `<div class="eyebrow">dawn</div><h1 class="slow" data-fx="dawn">${d.victims.length ? andList(d.victims.map(nb)) + (d.victims.length > 1 ? " were" : " was") + " poisoned" : "Nobody was poisoned"}</h1>${d.lastEnd ? `<p class="sub">Last words: ${clock(d.lastEnd)}</p>` : d.unsure ? `<p class="sub">Nobody was poisoned last night.</p>` : d.saved ? `<p class="sub">Sanctuary saved the one they chose.</p>` : ""}${epitaphs(d) || tvPeople()}` : `<div class="eyebrow">dawn</div><h1>Heads up</h1><p class="sub">It’s morning. Who made it through the night?</p>`; }
    case "trust": return `<h1${V.trust.result ? ` class="slow" data-fx="trust"` : ""}>${V.trust.result ? (V.trust.result === "trust" ? "The table trusts" : "Doubt") : "Do you trust everyone left?"}</h1><p class="sub">${V.trust.result ? (V.trust.result === "trust" ? "Now every role will be shown." : "Someone doubted, so there’s another vote.") : "Choose Trust if every Forsworn is gone, or Doubt if not."}</p><p class="tvcount tick" data-fx="t${V.trust.voted}">${V.trust.result ? "" : V.trust.voted + " of " + V.trust.of + " chosen" + (V.trust.end ? " · " + clock(V.trust.end) : "")}</p>`;
    case "unmask": { const keep = V.players; V.players = V.unmask.order.map(P); const h = `<div class="eyebrow">the unmasking</div><h1>Who were they?</h1>${tvPeople(null, true)}`; V.players = keep; return h; }
    case "honour": return `<div class="eyebrow">the last betrayal</div><h1>Honour or betray?</h1><p class="sub">The Forsworn left choose in secret: share the prize, or take it all.</p><p class="tvcount tick" data-fx="h${V.honour.made}">${V.honour.made} of ${V.honour.of} chosen${V.honour.end ? " · " + clock(V.honour.end) : ""}</p>`;
    case "end": { const r = V.result, fw = r.winner === "forsworn";
      return `<div class="endgrid"><div class="endl"><h1 class="disp ${fw ? "blood" : ""}" data-fx="end">${fw ? "The Forsworn win" : "The Loyal win"}</h1>${r.early ? `<p class="sub">The host ended the game early.</p>` : ""}<div class="prizecard" data-fx="endp"><span>the prize</span><h2>${esc(prizeText(r))}</h2><p class="sub">${r.to.length ? "Won by " + esc(andList(r.to)) : "Nobody wins it"}. ${fw ? "The Purse fell " + r.won + " short." : "The Purse reached " + r.pot + "."}</p></div>${r.peeked && r.peeked.length ? `<p class="tvcount">the host looked at the roles in round ${r.peeked.join(", ")}</p>` : ""}<p class="tvcount">How was it? Rate the game from 1 to 5 on your phone.</p></div>
      <div class="endr">${tvPeople(null, true, "end")}${r.awards && r.awards.length ? `<ul class="tvawards">${r.awards.slice(0, V.players.length > 16 ? 2 : 4).map((a) => `<li>${seal(a.id)}<span><b>${esc(a.title)}</b>${esc(a.name)} ${esc(a.why)}</span></li>`).join("")}</ul>` : ""}</div></div>`; }
  }
  return "";
}
let QRTO = ""; // a replay may point the QR code elsewhere: the marketing pictures' leads to the broken seal (/seal)
const joinURL = () => QRTO || (SITE === location.host ? location.origin : "https://" + SITE) + "/m/" + CODE;
// encoded once per link: the lobby is drawn after every poll, and encoding costs a cheap phone several milliseconds
let qrFor = "", qrSvg = "";
function qr() { try { const u = joinURL(); if (u !== qrFor) { qrSvg = QR.svg(u, "#150b17", "#efe0d4"); qrFor = u; } return `<div class="qrbox">${qrSvg}</div>`; } catch (e) { return ""; } }
// the narrator: the TV reads each new screen's heading aloud (the browser's own voice; the button is the tap it needs)
function speak() {
  const m = document.querySelector("#tvapp .tvmain"); if (!m || !("speechSynthesis" in window)) return;
  const tx = (x) => x.textContent.trim().replace(/\s+/g, " "), key = m.dataset.k || "";
  const bits = [...m.querySelectorAll(".eyebrow, h1, h2, .sub, .ans")].map(tx).filter(Boolean).slice(0, 4).concat([...m.querySelectorAll(".say")].map(tx));
  const fresh = key === saidKey ? bits.filter((b) => !saidBits.includes(b)) : bits, text = fresh.join(". ");
  saidKey = key; saidBits = bits; if (!text) return;
  try { if (fresh === bits) speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text), v = speechSynthesis.getVoices().find((x) => /en-GB/i.test(x.lang)); if (v) u.voice = v; u.rate = 0.95; speechSynthesis.speak(u); } catch (e) {}
}
// music follows the scene; a few moments get a sound (on the TV, or the host's phone when there's no TV)
const sceneOf = () => !V ? "lobby" : ({ lobby: "lobby", oath: "lobby", roles: "lobby", day: "day", trial: "mission", break: "mingle", talk: "table", vote: "table", reveal: "table", trust: "table", night: "night", dawn: "morning", unmask: "final", honour: "final", end: "final" })[V.phase] || "day";
let lastPh = "", beat = "";
function cue() {
  if (typeof AC === "undefined" || !AC || !V) return;
  MUSIC.setScene(sceneOf());
  const it = V.trial && V.trial.item, key = V.phase + (V.trial ? V.trial.stage + (it ? it.stage : "") : "") + (V.reveal && V.reveal.role ? "r" : "") + (V.dawn && V.dawn.revealed ? "d" : "");
  if (key === lastPh) return; lastPh = key;
  if (V.phase === "trial" && V.trial.stage === "intro") sfx("drum");
  else if (it && it.stage === "reveal") sfx("chime");
  else if (V.phase === "trial" && V.trial.stage === "done") sfx("gold");
  else if (V.phase === "talk" || V.phase === "vote") sfx("beat");
  else if (V.phase === "reveal") sfx(V.reveal.role ? "reveal" : "seal");
  else if (V.phase === "night") sfx("snuff");
  else if (V.phase === "dawn" && V.dawn.revealed) { sfx("dawn"); if (V.dawn.victims && V.dawn.victims.length) setTimeout(() => sfx("poison"), 1200); }
  else if (V.phase === "end") sfx("win");
}
function tickSound() {
  if (typeof AC === "undefined" || !AC) return;
  const c = document.querySelector(".clock[data-end]"); if (!c) return;
  if (V && V.paused) return;
  const r = Math.ceil((+c.dataset.end - now()) / 1000), k = c.dataset.end + ":" + r;
  if (r > 0 && r <= 5 && k !== beat) { beat = k; sfx("alarm", r); } else if (r === 0 && beat !== c.dataset.end) { beat = c.dataset.end; sfx("chime"); }
}
// the question as everyone sees it (the TV, and a Ghost's phone)
function tvItem(x, small) {
  const cnt = x.of ? (small ? `<p class="tvcount tick" data-fx="a${x.answered}">${x.answered} of ${x.of} answered</p>` : tvPeople((p) => (x.who || []).includes(p.id), false, "answered")) : "", c = x.end && x.stage !== "reveal" ? `<p>${clock(x.end)}</p>${!small && x.from ? `<div class="bar tvbar"><i data-from="${x.from}" data-end="${x.end}"></i></div>` : ""}` : "";
  switch (x.k) {
    case "text": case "number": case "vote": return `<h2 class="${small ? "q" : ""}">${esc(x.q)}</h2>${c}${cnt}`;
    case "hilo": return `<h2>${esc(x.q)}</h2><p class="ans num">Higher or lower than ${x.ref}?</p>${c}${cnt}`;
    case "word": return `<div class="${small ? "letters" : "tvletters"}">${[...x.letters].map((l) => `<span>${l}</span>`).join("")}</div>${c}${cnt}`;
    case "recall": return x.stage === "study" ? `<div class="${small ? "words" : "tvwords"}">${x.words.map((w) => `<span>${esc(w)}</span>`).join("")}</div>${c}` : `<h2>Type every word you remember</h2>${c}${cnt}`;
    case "cell": return x.grid ? (small ? cells(x.grid) : `<div class="tvgrid">${x.grid.map((g) => `<span>${ico(g)}</span>`).join("")}</div>`) + c : `<h2>Something is changing…</h2>`;
    case "snap": { const i = Math.floor((tnow() - x.start) / x.step), sym = i < 0 ? null : x.syms[x.seq[Math.min(i, x.seq.length - 1)]]; return `<div class="${small ? "snapsym" : "tvsnap"}">${sym ? ico(sym) : "<h2>Get ready</h2>"}</div>`; }
    case "rps": return `<h2>Rock, paper, scissors</h2><div class="tvpairs">${x.pairs.map(([a, b]) => `<span>${N(a)} <i>v</i> ${N(b)}</span>`).join("")}${x.bye ? `<span>${N(x.bye)} sits this one out</span>` : ""}</div>${c}<p class="tvcount tick" data-fx="a${x.answered}">${x.answered} of ${x.of} chosen</p>`;
    case "survive": return `<h2>Still standing</h2><p class="sub">${alive().filter((p) => !x.out.includes(p.id)).map((p) => esc(p.name)).join(", ")}</p>`;
    case "actor": return `<h2>It’s ${N(x.actor)}’s turn</h2>${c}`;
    case "truths": return `<h2>${N(x.teller)}’s two truths and a lie</h2>${x.stage === "open" ? `<p class="sub">Which one was the lie? Vote on your phones.</p>${cnt}` : ""}${c}`;
    case "tempt": return `<h2>PURSE or SELF?</h2><p class="sub">Choose on your phones, in secret.</p>${c}${cnt}`;
  }
  return "";
}
function tvReveal(x) {
  const r = x.res || {}, names = (ids) => (ids && ids.length ? andList(ids.map((id) => esc(P(id).name))) : "nobody");
  switch (x.k) {
    case "text": return `<h2>${esc(x.q)}</h2><p class="ans">${esc(x.a)}</p><p class="sub">Right: ${names(r.right)}</p>`;
    case "number": case "hilo": return `<h2>${esc(x.q)}</h2><p class="ans num">${x.a}</p><p class="sub">${x.k === "number" ? "Closest" : "Right"}: ${names(x.k === "number" ? r.closest : r.right)}</p>`;
    case "vote": return `<h2>${esc(x.q)}</h2><p class="ans">${names(r.top)}</p>`;
    case "word": { const best = (r.words || []).filter((w) => w[2]).sort((a, b) => b[1].length - a[1].length)[0]; return `<div class="tvletters">${[...x.letters].map((l) => `<span>${l}</span>`).join("")}</div><p class="ans">${best ? esc(best[1]) : "No real words"}</p><p class="sub">${best ? N(best[0]) : ""}</p>`; }
    case "recall": return `<div class="tvwords">${(x.words || []).map((w) => `<span>${esc(w)}</span>`).join("")}</div>`;
    case "cell": return `<div class="tvgrid">${x.grid.map((g, i) => `<span class="${(x.changed || []).includes(i) ? "hit" : ""}">${ico(g)}</span>`).join("")}</div><p class="sub">Right: ${names(r.right)}</p>`;
    case "snap": return `<h2>Snap!</h2><p class="sub">${names(r.hits)}</p>`;
    case "rps": return `<h2>${(r.bouts || []).map(([a, , b, , w]) => (w ? N(w) + " beats " + N(w === a ? b : a) : N(a) + " and " + N(b) + " draw")).join(" · ")}</h2>`;
    case "survive": return `<h2>Last one standing: ${names(r.still)}</h2>`;
    case "actor": return `<p class="ans">${esc(r.word)}</p><p class="sub">${r.guess && r.guess !== "none" ? N(r.guess) + " got it" : "Nobody got it"}</p>`;
    case "truths": return `<h2>The lie was No. ${r.lie}</h2><p class="sub">Right: ${names(r.right)}. ${N(r.teller)} fooled ${plural(r.fooled, "person", "people")}.</p>`;
    case "tempt": return `<h2>${r.self === 1 ? "One person chose SELF" : r.self ? r.self + " people chose SELF" : "Nobody chose SELF"}</h2><p class="sub">${r.self === 1 ? "They get Sanctuary, and the Purse grows." : r.self ? "Too greedy. Nobody gets Sanctuary, and the Purse shrinks." : "Everyone chose PURSE, so the Purse grows by double."}</p>`;
  }
  return "";
}

// ---------------------------------------------------------------------------------------------------------------
// taps
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-a]"); if (!b || b.disabled) return;
  const a = b.dataset.a, v = b.dataset.v; tapAt = now(); pressed = b;
  if (a === "share") { const url = joinURL(); try { if (navigator.share) await navigator.share({ title: "The Betrayal", text: "Join our game of The Betrayal. The Table code is " + CODE + ".", url }); else { await navigator.clipboard.writeText(url); say("Link copied: " + url); } } catch (err) { if (!navigator.share) say(url); } return; }
  if (a === "report1") { reportSnap = (() => { try { return snapshot(); } catch (err) { return ""; } })(); tools = 0; peekList = null; reporting = 1; toast = ""; crumb("report", "opened the report form"); return draw(); }
  if (a === "report0") { reporting = 0; toast = ""; return draw(); }
  if (a === "report2") return sendReport();
  if (a === "updnow") return updReload();
  if (a === "reclaim") return doJoin(true);
  if (a === "peek") { peek = true; return draw(); }
  if (a === "myrole0" || a === "myrole1" || a === "myrole2") { myrole = +a.slice(-1); return draw(); }
  if (a === "offer1" || a === "offer0") { offerOpen = a === "offer1" ? "o" + V.round : ""; return draw(); }
  if (a === "offer" && !confirm(v === "accept" ? "Join the Forsworn? You can’t change your mind." : "Refuse the Forsworn? You can’t change your mind.")) return;
  if (a === "chatf") { const x = document.getElementById(v); if (!x || !x.value.trim()) return; const val = x.value.trim(); x.value = ""; return send({ a: "chat", v: val }); }
  if (a === "tools") { tools = tools ? 0 : 1; peekList = null; return draw(); }
  if (a === "unpeek") { peekList = null; tools = 0; return draw(); }
  if (a === "sound") { if (typeof AC !== "undefined" && AC) toggleMute(); else enableSound(); last = ""; return draw(); }
  if (a === "sndtv") { if (AC) toggleMute(); else enableSound(); last = ""; return draw(); }
  if (a === "narr") { narr = !narr; saidKey = ""; saidBits = []; try { speechSynthesis.cancel(); } catch (e) {} if (narr) speak(); last = ""; return draw(); }
  if (a === "peek1") {
    if (!confirm("See every player’s role? This spoils the game for you. Only do it if the game can’t carry on any other way.")) return;
    if (!confirm("Everyone will be told at the end of the game that the host looked at the roles. Carry on?")) return;
    const typed = prompt("Last check. Type SHOW THE ROLES to see them."); if (typed == null) return;
    return send({ a: "tool", v: "roles", sure: typed.trim().toUpperCase() });
  }
  if (a === "tool") {
    const who = b.dataset.who, nm = who ? P(who).name : "";
    const ask = { remove: V.phase === "lobby" ? "Take " + nm + " off the list? They can join again." : "Take " + nm + " out of the game? They can’t come back.", host: "Make " + nm + " the host? Your phone loses these controls.", endTrial: "End this Trial now? Questions that have finished still count.", end: "End the game now? Everyone’s role will be shown, and the game is scored as it stands.", closeVote: "Close the vote now? Only the votes already in will count.", dawnNow: "End the night now?", deal: "Deal the roles now? Anyone who hasn’t answered counts as “either way”.", skipStep: "Skip this part of the evening?" }[v];
    if (ask && !confirm(ask)) return;
    tools = 0; return send({ a: "tool", v, who });
  }
  if (a === "crown" && !confirm("Lay down the Crown? Nobody can vote you out at this Reckoning, but you can’t use it again.")) return;
  if (a === "goplay") { location.href = "/m/" + CODE; return; }
  if (a === "gotv") { screen = "tv"; boot(); return; }
  if (a === "join") return doJoin();
  if (a === "create") return doCreate();
  if (a === "opt") return send({ a: "opts", opts: { [b.dataset.k]: v === "true" ? true : v === "false" ? false : v } });
  if (a === "letin" || a === "keepout") { rejoin = rejoin.filter((r) => r.id !== v); return send({ a, v }); }
  if (a === "notef") { const x = document.getElementById(v); if (!x || !x.value.trim()) return say("Type something first, or tap Skip.", true); const val = x.value.trim().slice(0, 280); x.value = ""; return send({ a: "comment", v: val }); }
  if (a === "noteskip") { const x = document.getElementById("note"); if (x) x.value = ""; return send({ a: "comment", v: "" }); }
  if (a === "wordsf") { const x = document.getElementById(v); if (!x || !x.value.trim()) return say("Type something first.", true); const val = x.value.trim(); x.value = ""; return send({ a: "words", v: val }); }
  if (a === "pause" && v !== "off" && !confirm("Pause the game? Every clock stops until you carry on.")) return;
  if (a === "ansf") { const x = document.getElementById(v); if (!x || !x.value.trim()) return say("Type an answer first.", true); const val = x.value.trim(); x.value = ""; return send({ a: "ans", v: val }); }
  if (a === "out") return send({ a, who: b.dataset.who });
  if (a === "ack") peek = false;
  if (a === "start" && !confirm("Start the game? Nobody else can join after this." + (ROOM && ROOM.waiting ? " You then have " + plural(ROOM.hours || 48, "hour") + " to finish it." : ""))) return;
  if (a === "again" && !confirm("Start a new game with the same players?")) return;
  if (a === "takeover" && !confirm("Take over as host? Your phone will get the buttons that move the game on.")) return;
  if (a === "sleep") return send({ a: "sleep" });
  send(v != null ? { a, v } : { a });
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.shiftKey) return; const t = e.target; if (!t.id) return;
  if (t.id === "name" || t.id === "code") { e.preventDefault(); return screen === "create" ? doCreate() : doJoin(); }
  if (t.tagName === "INPUT") { const b = document.querySelector(`[data-a="ansf"][data-v="${t.id}"],[data-a="chatf"][data-v="${t.id}"],[data-a="wordsf"][data-v="${t.id}"]`); if (b) { e.preventDefault(); b.click(); } }
});
document.addEventListener("change", (e) => {
  const t = e.target; if (!t.dataset) return;
  if (t.dataset.opt) send({ a: "opts", opts: { [t.dataset.opt]: t.value } });
  if (t.dataset.tier) { const a = ($("#tier1") || {}).value || "", b = ($("#tier2") || {}).value || ""; send({ a: "opts", opts: { prizes: [a.trim() && { at: 0.5, what: a.trim() }, b.trim() && { at: 1, what: b.trim() }].filter(Boolean) } }); }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) { poll(); keepAwake(); } });

async function doJoin(mine) {
  const name = ($("#name") || {}).value || "", code = CODE || String(($("#code") || {}).value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 6) return say("A Table code has six letters and numbers.", true);
  if (!name.trim()) return say("Type your name.", true);
  if (!CODE) { try { sessionStorage.setItem("bt-name", name.trim()); } catch (e) {} location.href = "/m/" + code; return; }
  say("Joining…");
  // this tab entered the Table's booking code (the home page): the host, back on another phone or browser, carries on as host
  let pass = ""; try { pass = sessionStorage.getItem("bt-pass-" + CODE) || ""; } catch (e) {}
  if (pass) try {
    const h = await api("m/create", { name, pass });
    if (h.j.tok) { tok = h.j.tok; store.set(TOKKEY, tok); lostWhy = ""; take(h.j); screen = "play"; toast = ""; draw(); return poll(); }
    if (h.j.busy) return hostBusy(h.j.error, () => doJoin(mine));
  } catch (e) {}
  try {
    const r = await api("m/join", mine === true ? { name, reclaim: true } : { name });
    reclaim = (r.j.error && r.j.reclaim) || "";
    if (r.j.none) { if (r.j.classic) { location.href = "/t/" + CODE; return; } return say("This Table hasn’t been opened yet. The host needs to open it first.", true); }
    if (r.j.tok) { tok = r.j.tok; store.set(TOKKEY, tok); lostWhy = ""; take(r.j); screen = "play"; toast = ""; draw(); return poll(); }
    if (r.j.req) { store.set(REQKEY, r.j.req); screen = "wait"; toast = ""; draw(); return poll(); }
    say(r.status === 404 ? "There’s no Table with that code. Check it and try again." : r.j.error || "That didn’t work. Please try again.", true);
  } catch (e) { say("This phone can’t reach the game. Check it’s online, then try again.", true); }
}
// the host's game is still open on another phone (or the room has only just woken, so it can't tell yet): say so, and try
// again every four seconds for two and a half minutes while this phone is still waiting to get in (often enough to keep the
// room awake, so it can tell once the old phone has been quiet 20 seconds)
let busyT = 0, busyN = 0;
function hostBusy(err, again) {
  say(busyN < 38 ? err : "Your game is still open on another phone or browser. Close it there, then tap Join again.", true); clearTimeout(busyT); // (said again each time, so it stays up)
  if (busyN++ < 38) busyT = setTimeout(() => { if (!tok && (screen === "join" || screen === "create")) again(); }, 4000);
}
async function doCreate() {
  const name = ($("#name") || {}).value || ""; if (!name.trim()) return say("Type your name.", true);
  let pass = ""; try { pass = sessionStorage.getItem("bt-pass-" + CODE) || ""; } catch (e) {}
  say("Opening…");
  try {
    const r = await api("m/create", TESTGAME ? { name, pass, test: true, bots: +(($("#nbots") || {}).value || 8) } : { name, pass });
    if (r.j.tok) { tok = r.j.tok; store.set(TOKKEY, tok); lostWhy = ""; take(r.j); screen = "play"; toast = ""; history.replaceState(null, "", "/m/" + CODE); draw(); return poll(); }
    if (r.j.busy) return hostBusy(r.j.error, doCreate); // the host's game is still open elsewhere: tried again here in a moment
    if (r.j.mode === "modern") { history.replaceState(null, "", "/m/" + CODE); screen = tok ? "play" : "join"; draw(); return tok ? poll() : say(r.j.error, true); }
    say(r.j.error || "That didn’t work. Please try again.", true);
  } catch (e) { say("This phone can’t reach the game. Check it’s online, then try again.", true); }
}
// the admin's replay: the page is shown a recorded moment instead of polling
window.replayShow = (rec) => { if (rec && rec.code) CODE = rec.code; if (rec && rec.site) SITE = rec.site; QRTO = (rec && rec.qr) || ""; V = rec ? (location.hash === "#replay-tv" ? rec.tv : rec.host) : null; if (V && V.now) off = V.now - Date.now(); last = ""; draw(); };
function boot() {
  document.body.innerHTML = (isTV() ? `<div id="tvapp"></div>` : `<div id="app"></div>`) + ART.defs() + fxLayer();
  document.body.classList.toggle("tv", isTV());
  keepAwake();
  if (screen === "replay") return draw();
  if (screen === "join" && CODE) { try { const n = sessionStorage.getItem("bt-name"); if (n) { sessionStorage.removeItem("bt-name"); draw(); $("#name").value = n; return doJoin(); } } catch (e) {} }
  if (screen === "wait" || (CODE && store.get(REQKEY) && !tok)) screen = "wait";
  if (isTV()) try { const fx = JSON.parse(sessionStorage.getItem("bt-tvfx") || "null"); sessionStorage.removeItem("bt-tvfx"); if (fx) { narr = !!fx.narr; if (fx.snd) { enableSound(); if (AC && AC.state === "suspended") { const go = () => { AC.resume(); removeEventListener("pointerdown", go); removeEventListener("keydown", go); }; addEventListener("pointerdown", go); addEventListener("keydown", go); } } } } catch (e) {} // (after an update: the narrator and sound as they were; a browser may hold the sound until something is tapped)
  crumb("open", (isTV() ? "TV" : "phone") + " · " + innerWidth + "×" + innerHeight + " @" + (devicePixelRatio || 1) + " · " + navigator.userAgent);
  draw(); poll();
}
boot();
