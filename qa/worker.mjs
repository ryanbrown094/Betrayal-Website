// The real Worker class (worker/src/index.js), driven directly with an in-memory storage: PIN limits, games kept across deploys,
// stale-build writes, the settings rule; the morning's IndexNow call; and how long browsers keep images. Usage: node qa/worker.mjs
import worker, { GameState, Registry } from "../worker/src/index.js";
import { indexNow, INDEXNOW_KEY, INDEXNOW_AT } from "../worker/src/indexnow.js";
import { MEDIA } from "../worker/src/media.gen.js";
import { readFileSync, existsSync } from "node:fs";
import { shownPass, passKey } from "../worker/src/codes.js";
import { NEEDS } from "../worker/src/modern.js";
let ok = true;
const check = (name, cond, extra) => { console.log((cond ? "PASS " : "FAIL ") + name + (cond || extra === undefined ? "" : "  -> " + JSON.stringify(extra))); ok = ok && !!cond };
// in-memory storage with what the room uses; a Table exists only once the Registry has opened it (/_init), so each
// test room is opened the same way first (on storage it shares with an earlier room, that's a no-op)
const store = (mem) => ({ async get(k) { return mem.get(k) }, async put(k, v) { if (typeof k === "object") for (const [a, b] of Object.entries(k)) mem.set(a, b); else mem.set(k, v) }, async delete(k) { for (const x of [].concat(k)) mem.delete(x) },
  async list({ prefix = "", reverse, limit } = {}) { let e = [...mem].filter(([k]) => k.startsWith(prefix)).sort((a, b) => a[0] < b[0] ? -1 : 1); if (reverse) e.reverse(); if (limit) e = e.slice(0, limit); return new Map(e) },
  async setAlarm() {}, async deleteAll() { mem.clear() } });
const mk = async (build, mem = new Map()) => { const DO = new GameState({ storage: store(mem) }, { BUILD: build }); await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "TESTRM", expires: Date.now() + 48 * 3600e3 }) })); return { mem, DO } };
const req = (DO, method, path, headers, body) => DO.fetch(new Request("http://x" + path, { method, headers: { "Content-Type": "application/json", ...(headers || {}) }, body: body ? JSON.stringify(body) : undefined }));
const nap0 = () => new Promise((r) => setTimeout(r, 10));
const PIN = "4821", game = { hostPin: PIN, gid: "g", ver: 1, v: 8, phase: "lobby", players: [] };

// PIN guessing
{
  const { DO } = await mk("1"); await req(DO, "PUT", "/api/state", { "X-Build": "1" }, { state: game });
  const guess = async (pin, ip) => (await req(DO, "GET", "/api/state", { "X-Pin": pin, "CF-Connecting-IP": ip })).status;
  const one = []; for (let i = 0; i < 10; i++) one.push(await guess(String(i).padStart(4, "0"), "203.0.113.5"));
  check("one address is stopped after 8 wrong PINs", one.slice(0, 8).every(s => s === 200) && one.slice(8).every(s => s === 429), one);
  let found = null, n = 0;
  for (let i = 0; i < 400 && !found; i++) { const r = await req(DO, "GET", "/api/state", { "X-Pin": String(i).padStart(4, "0"), "CF-Connecting-IP": "2001:db8:1:2::" + Math.floor(i / 8).toString(16) }); if (r.status === 429) n++; else if ((await r.json()).auth) found = i }
  check("hopping addresses inside one IPv6 /64 doesn't reset the limit", n > 380, { n429: n });
  const { DO: D2 } = await mk("1"); await req(D2, "PUT", "/api/state", { "X-Build": "1" }, { state: game });
  const many = []; for (let i = 0; i < 40; i++) many.push((await req(D2, "GET", "/api/state", { "X-Pin": "0000", "CF-Connecting-IP": "198.51.100." + i })).status);
  check("wrong PINs from many addresses hit the overall limit", many.slice(0, 30).every(s => s === 200) && many.slice(30).every(s => s === 429), many);
  const host = await req(D2, "GET", "/api/state", { "X-Pin": PIN, "CF-Connecting-IP": "198.51.100.77" });
  check("the host's correct PIN still works while guessers are blocked", host.status === 200 && (await host.json()).auth === true);
}
// deploys don't wipe games (HANDOVER §6.1): the game survives, and only pages on the old build are turned away
{
  const { mem, DO } = await mk("A");
  await req(DO, "PUT", "/api/state", { "X-Build": "A" }, { state: game });
  await req(DO, "PUT", "/api/settings", { "X-Build": "A", "X-Pin": PIN }, { settings: { off: { LIKELY: [1] } } });
  const { DO: B } = await mk("B", mem);
  const after = await (await req(B, "GET", "/api/state")).json(), set = await (await req(B, "GET", "/api/settings")).json();
  check("a new build keeps the saved game", after.state && after.state.gid === "g", after);
  check("…and keeps the question-bank switches", JSON.stringify(set.settings.off) === '{"LIKELY":[1]}', set);
  check("a page on the old build can't write its game back", (await req(B, "PUT", "/api/state", { "X-Build": "A" }, { state: game })).status === 426);
  check("a page on the new build carries the game on", (await req(B, "PUT", "/api/state", { "X-Build": "B", "X-Pin": PIN }, { state: { ...game, ver: 2 } })).status === 200);
  check("settings need the PIN during a game", (await req(B, "PUT", "/api/settings", { "X-Build": "B", "X-Pin": "0000" }, { settings: { off: {} } })).status === 403);
}
// two phones, stale phones, wiped games, the poll tag
{
  const { DO } = await mk("1"); const H = { "X-Build": "1", "X-Pin": PIN };
  const put = async st => { const r = await req(DO, "PUT", "/api/state", H, { state: st }); return { status: r.status, body: r.status === 200 || r.status === 409 || r.status === 410 ? await r.json() : null } };
  const v1 = { ...game, gid: "G", ver: 1, vid: "a" };
  check("a new game is saved", (await put(v1)).status === 200);
  check("the next save, made from the saved one, is taken", (await put({ ...v1, ver: 2, vid: "b", pvid: "a" })).status === 200);
  const lost = await put({ ...v1, ver: 3, vid: "c", pvid: "a" });
  check("a save made from an older copy is refused (409) and sent the newer game", lost.status === 409 && lost.body.state.vid === "b", lost);
  check("a stale phone's higher version number doesn't beat a save it never saw", (await put({ ...v1, ver: 99, vid: "d", pvid: "a" })).status === 409);
  check("a save from another game is refused, whatever its version", (await put({ ...v1, gid: "OTHER", ver: 50, vid: "e", pvid: "b" })).status === 409);
  check("an old-style save with no parent id still needs a higher version", (await put({ ...v1, ver: 2, vid: "f" })).status === 409 && (await put({ ...v1, ver: 3, vid: "f" })).status === 200);
  const t1 = await (await req(DO, "GET", "/api/state", { "X-Pin": PIN })).json();
  const same = await (await req(DO, "GET", "/api/state", { "X-Pin": PIN, "X-Have": t1.tag })).json();
  check("the poll answers 'same' when nothing changed", same.same === true && !same.state, same);
  const pub = await (await req(DO, "GET", "/api/state", { "X-Have": t1.tag })).json();
  check("the TV's tag is not the host's tag (no full state leaks through 'same')", !pub.same && pub.auth === false && pub.state && !pub.state.hostPin, pub);
  await req(DO, "DELETE", "/api/state", H);
  const back = await put({ ...v1, ver: 10, vid: "g", pvid: "f" });
  check("a phone that missed the wipe can't bring the wiped game back (410)", back.status === 410 && back.body.gone === true, back);
  check("…but a brand-new game can start", (await put({ ...game, gid: "NEW", ver: 1, vid: "h" })).status === 200);
  const { mem, DO: A } = await mk("A"); await req(A, "PUT", "/api/state", { "X-Build": "A" }, { state: { ...game, gid: "OLD", vid: "x" } });
  const { DO: B } = await mk("B", mem);
  check("after a deploy, the game's next save is taken (nothing was wiped)", (await req(B, "PUT", "/api/state", { "X-Build": "B", "X-Pin": PIN }, { state: { ...game, gid: "OLD", ver: 5, vid: "y", pvid: "x" } })).status === 200);
}
// requests at the same moment (the stress test's finds): a Durable Object only runs one request at a time until it awaits
// something other than its storage, such as another object
{
  const nap = (ms) => new Promise((r) => setTimeout(r, ms)), opened = [];
  const GAME = { idFromName: (n) => n, get: (id) => ({ fetch: async () => { opened.push(id); await nap(20); return new Response("{}") } }) };
  const reg = new Registry({ storage: store(new Map()) }, { GAME, PASS_HOURS: "48" });
  const [key] = await reg.mint(1, "", "test"), code = shownPass(key);
  const redeem = (i) => reg.fetch(new Request("https://registry/redeem", { method: "POST", headers: { "CF-Connecting-IP": "203.0.113." + i }, body: JSON.stringify({ pass: code }) })).then((r) => r.json());
  const got = await Promise.all([...Array(10)].map((_, i) => redeem(i)));
  check("one booking code redeemed ten times at once opens one Table, and all ten get it", new Set(got.map((g) => g.room)).size === 1 && opened.length === 1 && got.filter((g) => g.again).length === 9, { rooms: [...new Set(got.map((g) => g.room))], opened: opened.length });
}
// a one-party booking's Table is for one game: the Registry marks it, and its game carries the mark
{
  const inits = [], GAME = { idFromName: (n) => n, get: () => ({ fetch: async (u, init) => { inits.push(JSON.parse(init.body)); return new Response("{}") } }) };
  const reg = new Registry({ storage: store(new Map()) }, { GAME, PASS_HOURS: "48" });
  const [key] = await reg.mint(1, "", "test");
  await reg.fetch(new Request("https://registry/redeem", { method: "POST", headers: { "CF-Connecting-IP": "203.0.113.9" }, body: JSON.stringify({ pass: shownPass(key) }) }));
  const mem = new Map(), DO = new GameState({ storage: store(mem) }, {});
  await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "ONEGM1", expires: Date.now() + 3600000, ...inits[0], pass: null }) }));
  await req(DO, "POST", "/api/m/create", {}, { name: "Ann" });
  check("a one-party Table is made for one game, and its game knows it", inits.length === 1 && inits[0].once === true && mem.get("meta").once === true && mem.get("modern").opts.once === true, inits);
}
{
  const mem = new Map(), DO = new GameState({ storage: store(mem) }, {});
  await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "TESTRM", expires: Date.now() + 3600000, pass: "MASTER" }) }));
  const res = await Promise.all(["Ann", "Ben", "Cat", "Dan", "Eve", "Fay"].map((name) => req(DO, "POST", "/api/m/create", {}, { name })));
  const st = mem.get("modern");
  check("six set-ups of one Modern Table at once: one host, the rest told it's set up", res.filter((r) => r.status === 200).length === 1 && res.filter((r) => r.status === 409).length === 5 && st.players.length === 1 && st.director === st.players[0].id, { codes: res.map((r) => r.status), players: st.players.length });
}
{
  const calls = []; const env = { GAME: { idFromName: (n) => n, get: () => ({ fetch: async () => { calls.push(1); return new Response("{}") } }) } };
  const r = await worker.fetch(new Request("http://x/api/g/TESTRM/m/act", { method: "POST", headers: { "Content-Type": "application/json", "Content-Length": "70000" }, body: "x".repeat(70000) }), env);
  check("an oversized Modern request is refused with 413 before it reaches the Table", r.status === 413 && calls.length === 0, { status: r.status, calls: calls.length });
}
{
  const logged = [], REGISTRY = { idFromName: () => 1, get: () => ({ fetch: async (u, init) => { if (String(u).endsWith("/err")) logged.push(JSON.parse(init.body)); return new Response("{}") } }) };
  const mem = new Map(), DO = new GameState({ storage: store(mem) }, { REGISTRY });
  await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "TESTRM", expires: Date.now() + 3600000, pass: "MASTER" }) }));
  for (let i = 0; i < 6; i++) await req(DO, "POST", "/api/events", {}, { device: "tv" + i, events: [...Array(10)].map((_, j) => ({ k: "error", m: "boom " + i + "." + j })) });
  await nap0();
  check("a room's devices put at most 30 errors an hour in the master log (the rest stay in the room's trail)", logged.length === 30 && mem.get("evN") === 6, { logged: logged.length, batches: mem.get("evN") });
}
// IndexNow: the pages dated since the last morning that got through, up to yesterday's, with the key its file holds; a
// refusal tries the next endpoint, and a morning turned away everywhere is made up the next
{
  const xml = '<url><loc>https://thebetrayal.co.uk/</loc><lastmod>2026-10-26</lastmod></url>\n<url><loc>https://thebetrayal.co.uk/rules</loc><lastmod>2026-10-27</lastmod></url>\n<url><loc>https://thebetrayal.co.uk/tour</loc><lastmod>2026-10-26</lastmod></url>\n<url><loc>https://thebetrayal.co.uk/faq</loc><lastmod>2026-10-01</lastmod></url>';
  const env = { SITE_HOST: "thebetrayal.co.uk", ASSETS: { fetch: async () => new Response(xml) } }, real = globalThis.fetch; let calls = [], reply = () => 200;
  globalThis.fetch = async (u, init) => { calls.push({ u: String(u), body: JSON.parse(init.body) }); const s = reply(String(u)); if (s instanceof Error) throw s; return new Response("", { status: s, headers: s === 429 ? { "Retry-After": "3600" } : {} }); };
  const urls = () => JSON.stringify(calls[0].body.urlList), at = Date.parse("2026-10-27T07:00:00Z");
  let r = await indexNow(env, at, "2026-10-25"), c = calls[0];
  check("IndexNow: the pages dated after the last good day up to yesterday, sent once", r.sent === 2 && r.through === "2026-10-26" && calls.length === 1 && c.u === INDEXNOW_AT[0] && urls() === JSON.stringify(["https://thebetrayal.co.uk/", "https://thebetrayal.co.uk/tour"]), calls);
  check("…with the host, the key and where its file is", c.body.host === "thebetrayal.co.uk" && c.body.key === INDEXNOW_KEY && c.body.keyLocation === "https://thebetrayal.co.uk/" + INDEXNOW_KEY + ".txt");
  const file = new URL("../worker/public/" + INDEXNOW_KEY + ".txt", import.meta.url);
  check("…and that file is published, holding the key", existsSync(file) && readFileSync(file, "utf8").trim() === INDEXNOW_KEY);
  calls = []; r = await indexNow(env, Date.parse("2026-10-30T07:00:00Z"), "2026-10-28");
  check("a morning with nothing new sends nothing, and moves the day on", r.sent === 0 && r.through === "2026-10-29" && calls.length === 0);
  check("today's pages wait for tomorrow", (await indexNow(env, Date.parse("2026-10-26T07:00:00Z"), "2026-10-24")).sent === 0 && calls.length === 0);
  calls = []; r = await indexNow(env, Date.parse("2026-10-29T07:00:00Z"), "2026-10-25");
  check("after a morning turned away, the next sends what it missed as well", r.sent === 3 && JSON.stringify(calls[0].body.urlList) === JSON.stringify(["https://thebetrayal.co.uk/", "https://thebetrayal.co.uk/rules", "https://thebetrayal.co.uk/tour"]), calls);
  calls = []; r = await indexNow(env, Date.parse("2026-10-27T07:00:00Z"), null);
  check("with no last good day, it goes back 14 days (not further)", r.sent === 2 && !urls().includes("/faq"), calls);
  check("another site's address (a staging host) sends nothing", (await indexNow({ ...env, SITE_HOST: "staging.example" }, at, "2026-10-25")).sent === 0);
  calls = []; reply = (u) => (u === INDEXNOW_AT[0] ? 429 : 200); r = await indexNow(env, at, "2026-10-25");
  check("a 429 from one endpoint tries the next, which takes them", r.sent === 2 && r.via === "www.bing.com" && calls.length === 2 && calls[1].u === INDEXNOW_AT[1], calls.map((x) => x.u));
  calls = []; reply = (u) => (u === INDEXNOW_AT[2] ? new Error("network down") : 429); let err = null; try { await indexNow(env, at, "2026-10-25"); } catch (e) { err = e.message; }
  check("refused everywhere is an error naming each (the morning job logs it and keeps the last good day)", calls.length === 3 && /2 pages: api\.indexnow\.org 429 \(retry after 3600\), www\.bing\.com 429 \(retry after 3600\), yandex\.com network down/.test(err || ""), err);
  globalThis.fetch = real;
}
// a website Table waits for its game; its 48 hours start when the host starts it (Modern) or the game leaves the lobby
// (Classic), and the Registry hears when, once; extra hours given while it waits go to the game
{
  const told = [], REG = { idFromName: () => 1, get: () => ({ fetch: async (u, i) => { told.push([new URL(u).pathname, JSON.parse(i.body)]); return new Response("{}"); } }) };
  const open = async () => { const mem = new Map(), DO = new GameState({ storage: store(mem) }, { BUILD: "1", REGISTRY: REG }), until = Date.now() + 30 * 86400e3;
    await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "WAITRM", expires: until, startHours: 48 }) })); return { mem, DO, until }; };
  let { mem, DO, until } = await open();
  const ann = await (await req(DO, "POST", "/api/m/create", {}, { name: "Ann" })).json();
  for (const n of ["Ben", "Cat", "Dan", "Eve", "Fay", "Gus", "Hal"]) await req(DO, "POST", "/api/m/join", {}, { name: n });
  const v0 = await (await req(DO, "GET", "/api/m", { "X-Tok": ann.tok })).json();
  check("a waiting Modern Table: open for 30 days, its phones told it's waiting, with 48 hours to come", mem.get("meta").expires === until && v0.room.waiting === true && v0.room.hours === 48 && !told.length, v0.room);
  const go = await (await req(DO, "POST", "/api/m/act", { "X-Tok": ann.tok }, { a: "start" })).json();
  const t0 = Date.now(); await req(DO, "GET", "/api/m", { "X-Tok": ann.tok }); await req(DO, "GET", "/api/m", { "X-Tok": ann.tok });
  const m1 = mem.get("meta"), v1 = await (await req(DO, "GET", "/api/m", { "X-Tok": ann.tok })).json();
  check("…the host starts it: it closes 48 hours from then, and the Registry is told once", m1.started >= t0 - 2000 && m1.expires === m1.started + 48 * 3600e3 && !m1.startHours && !v1.room.waiting && told.filter(([p]) => p === "/room-started").length === 1 && told[0][1].expires === m1.expires, [m1, told, go.error]);
  ({ mem, DO } = await open()); told.length = 0;
  await req(DO, "POST", "/_extend", {}, { addHours: 24 });
  check("extra hours given while a Table waits go to its game", mem.get("meta").startHours === 72 && mem.get("meta").expires > Date.now() + 29 * 86400e3);
  await req(DO, "PUT", "/api/state", { "X-Build": "1" }, { state: game });
  check("a Classic game set up in its lobby doesn't start the clock", !mem.get("meta").started && !told.length);
  await req(DO, "PUT", "/api/state", { "X-Build": "1", "X-Pin": PIN }, { state: { ...game, ver: 2, phase: "day" } });
  const m2 = mem.get("meta");
  check("…its first save past the lobby does, with the extra hours", m2.started > 0 && m2.expires === m2.started + 72 * 3600e3 && told.length === 1, [m2, told]);
  const { mem: m3, DO: old } = await mk("1"); await req(old, "PUT", "/api/state", { "X-Build": "1" }, { state: { ...game, phase: "day" } });
  check("an older Table (48 hours from opening) is left as it was", !m3.get("meta").started && !m3.get("meta").startHours);
}
// a room deleted after it closed leaves the Registry a summary of its game, with no names; phones that opened the join
// page and never joined are counted
{
  const told = [], REG = { idFromName: () => 1, get: () => ({ fetch: async (u, i) => { told.push([new URL(u).pathname, JSON.parse(i.body)]); return new Response("{}"); } }) };
  const mem = new Map(), DO = new GameState({ storage: store(mem) }, { BUILD: "1", REGISTRY: REG });
  await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "SUMMRY", expires: Date.now() + 48 * 3600e3 }) }));
  const ann = await (await req(DO, "POST", "/api/m/create", {}, { name: "Annabel" })).json();
  for (const n of ["Benedict", "Cat"]) await req(DO, "POST", "/api/m/join", {}, { name: n });
  const ev = (device, list, host) => req(DO, "POST", "/api/events", {}, { device, host: !!host, events: list.map(([k, m]) => ({ t: Date.now(), k, m })) });
  await ev("hostphone", [["view", "create"], ["who", "host p1 · Annabel"]], true);
  await ev("joiner", [["view", "join"], ["who", "player p2 · Benedict"]]);
  await ev("bouncer", [["open", "phone"], ["view", "join"], ["vis", "hidden"]]);
  await ev("tv", [["view", "tv lobby"]]);
  const live = await (await req(DO, "GET", "/_admin/summary")).json();
  check("a room's summary: Modern, 3 players, still in the lobby, 1 of 4 screens opened the join page and never joined", live.mode === "modern" && live.players === 3 && live.phase === "lobby" && live.joinOnly === 1 && live.devices === 4 && !live.done, live);
  mem.set("meta", { ...mem.get("meta"), expires: Date.now() - 8 * 86400e3 }); // (closed more than KEEP_DAYS ago: its deletion is due)
  await DO.alarm();
  const sent = told.find(([p]) => p === "/room-summary");
  check("…sent to the Registry when the room is deleted, with nobody's name in it", sent && sent[1].room === "SUMMRY" && sent[1].summary.players === 3 && !/Annabel|Benedict|Cat"/.test(JSON.stringify(sent[1])) && mem.size === 0, sent);
}
// the app's prompts (a name to type; what the server just told that phone) stay in the room's trail, out of the error log
{
  const logged = [], REG = { idFromName: () => 1, get: () => ({ fetch: async (u, i) => { if (new URL(u).pathname === "/err") logged.push(JSON.parse(i.body)); return new Response("{}"); } }) };
  const mem = new Map(), DO = new GameState({ storage: store(mem) }, { BUILD: "1", REGISTRY: REG });
  await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "PROMPT", expires: Date.now() + 48 * 3600e3 }) }));
  await req(DO, "POST", "/api/m/create", {}, { name: "Ann" });
  const told = await (await req(DO, "POST", "/api/m/act", { "X-Tok": "nobody" }, { a: "start" })).json();
  const ev = (app, list) => req(DO, "POST", "/api/events", {}, { device: app ? "appphone" : "web", app, role: "player", events: list.map(([k, m, stack]) => ({ t: Date.now(), k, m, ...(stack ? { stack } : {}) })) });
  await ev(true, [["error", "Type your name."], ["error", "Type an answer first."], ["error", told.error], ["error", "Couldn’t reach the server"], ["crash", "crash · exception 10"], ["error", "Type your name.", "at x (y:1)"]]);
  await ev(false, [["error", "Type your name."]]);
  const msgs = logged.map((e) => e.src + ": " + e.msg);
  check("app prompts (a Type… prompt, what the server just told it) stay out of the error log; real errors, crashes, stacks and browsers' don't", logged.length === 4 && msgs.includes("app: Couldn’t reach the server") && msgs.includes("app crash: crash · exception 10") && msgs.filter((m) => m === "app: Type your name.").length === 1 && msgs.includes("browser: Type your name.") && !msgs.some((m) => m.includes(told.error)), [told.error, msgs]);
  const batches = [...mem].filter(([k]) => k.startsWith("ev:")).flatMap(([, v]) => v.list.map((x) => x.m));
  check("…but they're all still in the room's own trail", batches.includes("Type an answer first.") && batches.includes(told.error));
}
// what a browser put on the page itself (Brave's scripts, extensions) stays in the room's trail, out of the error log: an
// error at line 1 of the page (the doctype, so never ours), an opaque "Script error.", or a global only they define
{
  const logged = [], REG = { idFromName: () => 1, get: () => ({ fetch: async (u, i) => { if (new URL(u).pathname === "/err") logged.push(JSON.parse(i.body)); return new Response("{}"); } }) };
  const mem = new Map(), DO = new GameState({ storage: store(mem) }, { BUILD: "1", REGISTRY: REG });
  await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "E5RZ58", expires: Date.now() + 48 * 3600e3 }) }));
  const pg = "https://thebetrayal.co.uk/m/E5RZ58";
  await req(DO, "POST", "/api/events", {}, { device: "brave", host: true, events: [
    { k: "error", m: "TypeError: undefined is not an object (evaluating 'window.__firefox__.reader')", stack: "global code@" + pg + ":1:19", src: pg + ":1:19" },
    { k: "error", m: "TypeError: undefined is not an object (evaluating 'window.ethereum.selectedAddress = undefined')", stack: "global code@" + pg + ":1:16", src: pg + ":1:16" },
    { k: "error", m: "ReferenceError: Can't find variable: DarkReader", src: pg + ":1:11" }, { k: "error", m: "Script error.", src: ":0:0" },
    { k: "error", m: "ReferenceError: Can't find variable: whatever", stack: "global code@" + pg + ":1:4", src: pg + ":1:4" },
    { k: "error", m: "TypeError: V.trial is null", stack: "draw@https://thebetrayal.co.uk/m/E5RZ58:1402:31", src: pg + ":1402:31" }] });
  check("injected scripts' errors (line 1 of the page, Script error., __firefox__, ethereum, DarkReader) stay out of the error log; ours don't", logged.length === 1 && logged[0].msg === "TypeError: V.trial is null", logged.map((e) => e.msg));
  check("…but they're all still in the room's own trail", [...mem].filter(([k]) => k.startsWith("ev:")).flatMap(([, v]) => v.list).length === 6);
}
// Classic: a table that shares the Keeper's link and PIN has every role on every phone. Each phone open as the Keeper
// is told how many there are, once there's more than one; the TV (no PIN) and a wrong PIN don't count
{
  const { DO } = await mk("1"); await req(DO, "PUT", "/api/state", { "X-Build": "1" }, { state: game });
  const get = async (h) => (await req(DO, "GET", "/api/state", h)).json(), pin = game.hostPin;
  const one = await get({ "X-Pin": pin, "X-Device": "keeper1" }), tv = await get({ "X-Device": "tv1" }), bad = await get({ "X-Pin": "0000", "X-Device": "guessr" });
  const two = await get({ "X-Pin": pin, "X-Device": "guest01" }), same = await get({ "X-Pin": pin, "X-Device": "keeper1", "X-Have": two.tag });
  check("Classic: one Keeper phone is told nothing; a second with the PIN and both are told there are 2 (the TV and a wrong PIN aren't counted)", one.keepers === undefined && tv.keepers === undefined && bad.keepers === undefined && two.keepers === 2 && same.same === true && same.keepers === 2, [one.keepers, tv.keepers, two.keepers, same]);
}
// the end screen's 1 to 5: each rating tells the Registry how many have rated and the average, for the admin and the digest
{
  const told = [], REG = { idFromName: () => 1, get: () => ({ fetch: async (u, i) => { told.push([new URL(u).pathname, JSON.parse(i.body)]); return new Response("{}"); } }) };
  const mem = new Map(), DO = new GameState({ storage: store(mem) }, { BUILD: "1", REGISTRY: REG });
  await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "RATEME", expires: Date.now() + 48 * 3600e3 }) }));
  const a = await (await req(DO, "POST", "/api/m/create", {}, { name: "Ann" })).json(), b = await (await req(DO, "POST", "/api/m/join", {}, { name: "Bob" })).json();
  const st = mem.get("modern"); st.phase = "end"; st.result = { winner: "loyal", to: [], awards: [], prize: "", won: 0 }; mem.set("modern", st);
  await req(DO, "POST", "/api/m/act", { "X-Tok": a.tok }, { a: "rate", v: 5 }); await req(DO, "POST", "/api/m/act", { "X-Tok": b.tok }, { a: "rate", v: 4 });
  const again = await req(DO, "POST", "/api/m/act", { "X-Tok": b.tok }, { a: "rate", v: 1 }), rt = told.filter(([p]) => p === "/room-rated");
  check("ratings: each one tells the Registry the count and the average (a second from one phone doesn't)", rt.length === 2 && rt[1][1].room === "RATEME" && rt[1][1].rated === 2 && rt[1][1].rating === 4.5 && again.status === 409, rt);
}
// the host on another browser (the Google app's, then Safari's): their booking code puts them back in as host, once the
// old phone has gone quiet; while it's still open they're told to close it; someone without the code can't
{
  const mem = new Map(), DO = new GameState({ storage: store(mem) }, { BUILD: "1" }), PASS = "OATH-HJKM-NPQR", real = Date.now; let skew = 0; Date.now = () => real() + skew;
  await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "HOSTRM", expires: Date.now() + 48 * 3600e3, pass: passKey(PASS) }) }));
  const first = await (await req(DO, "POST", "/api/m/create", {}, { name: "Jo", pass: PASS })).json();
  await req(DO, "POST", "/api/m/join", {}, { name: "Jen" });
  const [b1, j1] = await req(DO, "POST", "/api/m/create", {}, { name: "Jo", pass: PASS }).then(async (r) => [r.status, await r.json()]);
  check("the host's code on a second browser while the first is still open: told to close it there", b1 === 409 && j1.busy === true && /still open on another phone/.test(j1.error), [b1, j1]);
  skew = 25000;
  const [n1] = await req(DO, "POST", "/api/m/create", {}, { name: "Jo", pass: "OATH-ZZZZ-ZZZZ" }).then(async (r) => [r.status]);
  const [b2, j2] = await req(DO, "POST", "/api/m/create", {}, { name: "Whoever", pass: PASS }).then(async (r) => [r.status, await r.json()]);
  const old = await (await req(DO, "GET", "/api/m", { "X-Tok": first.tok })).json(), now2 = await (await req(DO, "GET", "/api/m", { "X-Tok": j2.tok })).json();
  check("…once it's quiet, the booking code puts them back in as the host, as Jo, on the new browser; the old one has lost its place", b2 === 200 && j2.back === true && now2.view.me && now2.view.me.director === true && now2.view.me.name === "Jo" && !(old.view && old.view.me) && n1 === 403, [b2, j2.error, old.view && old.view.me, n1]);
  check("…one host, still two players", mem.get("modern").players.length === 2 && mem.get("modern").log[0].m === "Jo (the host) came back on a new phone");
  // the host role handed on: the booking code brings Jo back to Jo's own seat, never the new host's
  const jen = mem.get("modern").players.find((p) => p.name === "Jen"), st = mem.get("modern"); st.director = jen.id; mem.set("modern", st);
  skew = 60000;
  const [b3, j3] = await req(DO, "POST", "/api/m/create", {}, { name: "Jo", pass: PASS }).then(async (r) => [r.status, await r.json()]);
  const me3 = j3.view && j3.view.me;
  check("…with the host role handed on, the booking code gives back Jo's own seat (a player now), not the new host's", b3 === 200 && me3 && me3.name === "Jo" && me3.director === false && mem.get("modern").log[0].m === "Jo (who booked the Table) came back on a new phone", [b3, me3, mem.get("modern").log[0]]);
  Date.now = real;
}
// Modern's lobby: a phone that lost its place (a closed tab, the QR code's own browser) carries on under its own name once
// the old phone has been quiet 20 seconds and it says it's them; otherwise the name stays taken
{
  const { DO } = await mk("1"), real = Date.now; let skew = 0; Date.now = () => real() + skew;
  const post = async (path, body, tok) => { const r = await req(DO, "POST", "/api/m/" + path, tok ? { "X-Tok": tok } : null, body); return [r.status, await r.json()]; };
  const [, host] = await post("create", { name: "Ann" }), [, sam] = await post("join", { name: "Sam" });
  const [s1, now1] = await post("join", { name: "sam" });
  check("Modern lobby: a name whose phone is still there is taken, with no offer to carry on as them", s1 === 400 && /Add an initial/.test(now1.error) && !now1.reclaim, now1);
  skew = 25000; await req(DO, "GET", "/api/m", { "X-Tok": host.tok }); // the host's phone keeps polling
  const [s2, offer] = await post("join", { name: "Sam" }), [s3, hostName] = await post("join", { name: "Ann" });
  check("…once Sam's phone has been quiet 20 seconds, a new phone asking for Sam is offered the place; not the host's, still polling", s2 === 400 && offer.reclaim === "Sam" && s3 === 400 && !hostName.reclaim, [offer, hostName]);
  const [s4, took] = await post("join", { name: "Sam", reclaim: true }), old = await (await req(DO, "GET", "/api/m", { "X-Tok": sam.tok })).json();
  check("…and takes it when it says it's them: still one Sam, on the new phone, and the old phone has lost its place", s4 === 200 && !!took.tok && took.tok !== sam.tok && took.view.me.name === "Sam" && took.view.players.length === 2 && !old.view.me, [s4, took.error]);
  Date.now = real;
}
// a phone whose place went elsewhere is told so on every reply (lost, and moved when another phone has it), so it never
// waits on "Connecting…"; a phone taken off the lobby's list is told it's lost too. The room's code isn't a name
{
  const { mem, DO } = await mk("1"), real = Date.now; let skew = 0; Date.now = () => real() + skew;
  const post = async (path, body, tok) => { const r = await req(DO, "POST", "/api/m/" + path, tok ? { "X-Tok": tok } : null, body); return [r.status, await r.json()]; };
  const get = async (tok, q) => (await req(DO, "GET", "/api/m" + (q || ""), { "X-Tok": tok })).json();
  const [, host] = await post("create", { name: "Ann" }), [, sam] = await post("join", { name: "Sam" }), [, tia] = await post("join", { name: "Tia" });
  const [sc, code] = await post("join", { name: "testrm" });
  check("Modern: the room's code as a name is refused, and says why", sc === 400 && /Table code/.test(code.error) && mem.get("modern").players.length === 3, code);
  const [tc, tv] = await post("join", { name: "The TV" });
  check("…and 'The TV', pointing at the TV page", tc === 400 && /\/t\/TESTRM/.test(tv.error), tv);
  const before = await get(sam.tok);
  skew = 25000; await get(host.tok);
  await post("join", { name: "Sam", reclaim: true });
  const full = await get(sam.tok), same = await get(sam.tok, "?v=" + mem.get("modern").ver + "&me="), act = await post("act", { a: "opts", opts: {} }, sam.tok);
  check("…a phone whose place moved to another phone is told so, in a full reply, a 'nothing new' one and an action's", !before.lost && full.lost === true && full.moved === true && !full.view.me && same.lost === true && same.moved === true && act[0] === 403 && act[1].lost === true && act[1].moved === true, [full.lost, full.moved, same, act]);
  await post("act", { a: "tool", v: "remove", who: mem.get("modern").players.find((p) => p.name === "Tia").id }, host.tok);
  const gone = await get(tia.tok), hostv = await get(host.tok), tvv = await (await req(DO, "GET", "/api/m")).json();
  check("…one taken off the lobby's list is lost, not moved; the host's phone and the TV are neither", gone.lost === true && !gone.moved && !hostv.lost && !tvv.lost, [gone.lost, gone.moved, hostv.lost, tvv.lost]);
  // the device trail: Modern's page says whether it's the host's phone, a player's or the TV (it used to say host for every phone)
  for (const [device, host, role] of [["h", true, "host"], ["p", false, "player"], ["t", false, "tv"]]) await req(DO, "POST", "/api/events", {}, { device, host, role, events: [{ t: Date.now(), k: "view", m: "lobby" }] });
  const rows = (await (await req(DO, "GET", "/_admin/events")).json()).events, by = (d) => rows.find((x) => x.device === d) || {};
  check("…the device trail keeps each phone's role: the host's, a player's, the TV", by("h").host === true && by("h").role === "host" && by("p").host === false && by("p").role === "player" && by("t").role === "tv" && !by("t").app, rows.slice(-3));
  Date.now = real;
}
// a Table that closes mid-game stands still: reads don't move its clocks on (a quiz once played itself out), and every
// reply says it has closed. A website booking's room says its booker has an email with a link to add time (mail)
{
  const go = async (close) => {
    const mem = new Map(), DO = new GameState({ storage: store(mem) }, { BUILD: "1" });
    await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "CLOSRM", expires: Date.now() + 48 * 3600e3, pass: passKey("OATH-HJKM-NPQR") }) }));
    const host = await (await req(DO, "POST", "/api/m/create", {}, { name: "Ann", pass: "OATH-HJKM-NPQR" })).json();
    for (const n of ["Ben", "Cat", "Dan", "Eve", "Fay", "Gus", "Hal"]) await req(DO, "POST", "/api/m/join", {}, { name: n });
    const st = mem.get("modern"); st.phase = "talk"; st.vote = { stage: "talk", talkEnd: Date.now() - 1000, ballots: {}, calls: {}, round: 1 }; st.players.forEach((p, i) => (p.role = i < 2 ? "f" : "l")); mem.set("modern", st);
    if (close) mem.set("meta", { ...mem.get("meta"), expires: Date.now() - 1 });
    const r = await (await req(DO, "GET", "/api/m", { "X-Tok": host.tok })).json();
    return { phase: mem.get("modern").phase, room: r.room };
  };
  const open = await go(false), shut = await go(true);
  check("Modern: an open Table's clocks run on with each read (the talk ends, the vote opens)", open.phase === "vote" && open.room.expired === false && open.room.mail === true, open);
  check("…a closed one stands still where it was, and says it has closed", shut.phase === "talk" && shut.room.expired === true, shut);
  const { DO: free } = await mk("1"); await req(free, "POST", "/api/m/create", {}, { name: "Ann" });
  check("…a room with no booking (master code, open access) has no booker's email to point to", !(await (await req(free, "GET", "/api/m")).json()).room.mail);
}
// the host is told whose phone has been quiet a minute (it would hold every clock), in every reply, "nothing new" too;
// nobody else is told, and not before the room has been awake a minute (it hasn't heard from the phones yet)
{
  const { mem, DO } = await mk("1"), real = Date.now; let skew = 0; Date.now = () => real() + skew;
  const post = async (path, body) => (await req(DO, "POST", "/api/m/" + path, null, body)).json();
  const get = async (D, tok, q) => (await req(D, "GET", "/api/m" + (q || ""), { "X-Tok": tok })).json();
  const host = await post("create", { name: "Ann" }), bo = await post("join", { name: "Bo" }), cy = await post("join", { name: "Cy" });
  skew = 61000; await get(DO, cy.tok); // Cy's phone is still polling; Bo's hasn't asked since it joined
  const full = await get(DO, host.tok), same = await get(DO, host.tok, "?v=" + full.view.ver + "&me=" + full.view.me.id), cys = await get(DO, cy.tok);
  check("Modern: the host is told Bo's phone has been quiet a minute, in a full reply and a 'nothing new' one; not Cy's, and nobody else is told", JSON.stringify(full.away) === JSON.stringify([bo.view.me.id]) && same.same === true && JSON.stringify(same.away) === JSON.stringify([bo.view.me.id]) && !cys.away, [full.away, same, cys.away]);
  const { DO: woke } = await mk("1", mem);
  check("…but not from a room that has just woken", !(await get(woke, host.tok)).away);
  Date.now = real;
}
// an image a page asks for by this build's fingerprint (/media/NAME?v=HASH, build.sh) is kept a year, immutable; with
// another build's fingerprint or none it keeps public/_headers' week, and pages keep no-cache
{
  const [name, v] = Object.entries(MEDIA).find(([n]) => n.endsWith(".webp")), week = "public, max-age=604800";
  const ASSETS = { fetch: async (r) => { const p = new URL(r.url).pathname; return new Response("x", { status: p === "/media/nope.jpg" ? 404 : 200, headers: { "Cache-Control": p.startsWith("/media/") ? week : "no-cache, must-revalidate" } }); } };
  const cc = async (path) => { const r = await worker.fetch(new Request("https://thebetrayal.co.uk" + path), { SITE_HOST: "thebetrayal.co.uk", ASSETS }); return r.status + " " + r.headers.get("Cache-Control"); };
  const got = { now: await cc(`/media/${name}?v=${v}`), old: await cc(`/media/${name}?v=0000beef`), none: await cc(`/media/${name}`), other: await cc(`/media/nope.jpg?v=${v}`), page: await cc("/tour"), home: await cc("/") };
  check("a fingerprinted image is kept a year, immutable", got.now === "200 public, max-age=31536000, immutable", got);
  check("…not with another build's fingerprint, none, or another file's", got.old === "200 " + week && got.none === "200 " + week && !/immutable/.test(got.other), got);
  check("…and pages stay no-cache", got.page === "200 no-cache, must-revalidate" && got.home === "200 no-cache, must-revalidate", got);
}
// "nothing new" by what a phone sees: a phone that sends back its reply's tag (?t=) is told so when the game moved on
// without changing its screen (the host's own settings), and gets the view when its screen changed; a phone that sends
// no tag (the iPhone app) is answered as before
{
  const { DO } = await mk("1"), real = Date.now; let skew = 0; Date.now = () => real() + skew;
  const post = async (path, body, tok) => (await req(DO, "POST", "/api/m/" + path, tok ? { "X-Tok": tok } : null, body)).json();
  const get = async (tok, q) => (await req(DO, "GET", "/api/m" + (q || ""), tok ? { "X-Tok": tok } : null)).json();
  const host = await post("create", { name: "Ann" }), bo = await post("join", { name: "Bo" });
  const v1 = await get(bo.tok); skew += 1500; const v1b = await get(bo.tok), tv1 = await get(null);
  check("Modern: a whole reply carries a tag of what it shows, unchanged as the clock moves on", typeof v1.tag === "string" && v1.tag.length > 4 && v1b.tag === v1.tag && v1b.view.now > v1.view.now && tv1.tag && tv1.tag !== v1.tag, [v1.tag, v1b.tag, tv1.tag]);
  await post("act", { a: "opts", opts: { prize: "A big cake" } }, host.tok); // only the host's phone shows the prize
  const at = (ver, t) => "?v=" + ver + "&me=" + v1.view.me.id + (t ? "&t=" + t : "");
  const s1 = await get(bo.tok, at(v1.view.ver, v1.tag)), tvs = await get(null, "?v=" + tv1.view.ver + "&me=&t=" + tv1.tag);
  check("…the game moved on but Bo's screen and the TV's didn't: 'nothing new', with the new version", s1.same === true && !s1.view && s1.ver === v1.view.ver + 1 && tvs.same === true && tvs.ver === s1.ver, [s1, tvs]);
  const s2 = await get(bo.tok, at(s1.ver, v1.tag));
  check("…and at that version, 'nothing new' as before", s2.same === true && !s2.view, s2);
  const app = await get(bo.tok, at(v1.view.ver));
  check("…a phone that sends no tag (the iPhone app) gets the whole view, as before", !!app.view && app.view.ver === v1.view.ver + 1, app);
  await post("act", { a: "opts", opts: { title: "Party Night" } }, host.tok);
  const f1 = await get(bo.tok, at(s1.ver, v1.tag));
  check("…a change Bo can see: the whole view, with a new tag", !!f1.view && f1.view.title === "Party Night" && !!f1.tag && f1.tag !== v1.tag, f1);
  const act = await post("act", { a: "opts", opts: { twists: false } }, host.tok), hs = await get(host.tok, "?v=" + (act.view.ver - 1) + "&me=" + act.view.me.id + "&t=" + act.tag);
  check("…an action's reply carries its view's tag too, so the next poll with it is 'nothing new'", !!act.tag && hs.same === true, [act.tag, hs]);
  Date.now = real;
}
// Snap's symbols move on with the clock, not the game's version: between symbols a phone with its tag is told "nothing
// new" (it polls three times a second), and gets the view as the next symbol shows
{
  const mem = new Map(), DO = new GameState({ storage: store(mem) }, {}), real = Date.now; let skew = 0; Date.now = () => real() + skew;
  await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "SNAPRM", expires: Date.now() + 3600000, pass: "MASTER" }) }));
  const post = async (path, body, tok) => (await req(DO, "POST", "/api/m/" + path, tok ? { "X-Tok": tok } : null, body)).json();
  const get = async (tok, q) => (await req(DO, "GET", "/api/m" + (q || ""), tok ? { "X-Tok": tok } : null)).json();
  const host = await post("create", { name: "Ann", plan: ["snap"] }), bo = await post("join", { name: "Bo" });
  for (const n of ["Cy", "Di", "Ed", "Flo", "Gus", "Hal"]) await post("join", { name: n });
  for (const a of [{ a: "start" }, { a: "tool", v: "deal" }, { a: "tool", v: "begin" }]) await post("act", a, host.tok);
  await get(host.tok); await post("act", { a: "tool", v: "skipStep" }, host.tok); await post("act", { a: "next" }, host.tok); // past Most Likely To, to Snap
  const go = await post("act", { a: "cont" }, host.tok), it = go.view.trial && go.view.trial.item;
  skew = it.start - real() + 500; const a = await get(bo.tok), q = (v) => "?v=" + v.view.ver + "&me=" + v.view.me.id + "&t=" + v.tag;
  skew += 1500; const b = await get(bo.tok, q(a)); skew += 1500; const c = await get(bo.tok, q(a));
  check("Snap: between symbols, 'nothing new'; at the next symbol, the view with it", it.k === "snap" && a.view.trial.item.seq.length === 1 && b.same === true && !!c.view && c.view.trial.item.seq.length === 2, [it.k, a.view && a.view.trial.item.seq.length, b, c.view && c.view.trial.item.seq.length]);
  Date.now = real;
}
// Classic: a save's reply names the version it made (its poll tag), so the Keeper's next poll is "same" instead of the
// whole game it just sent; the game isn't echoed back
{
  const { DO } = await mk("1"), H = { "X-Build": "1", "X-Pin": PIN };
  const r1 = await (await req(DO, "PUT", "/api/state", H, { state: { ...game, gid: "T", ver: 1, vid: "a" } })).json();
  const same = await (await req(DO, "GET", "/api/state", { "X-Pin": PIN, "X-Have": r1.tag })).json();
  check("Classic: a save's reply carries the poll tag of what was saved, not the game, and the next poll with it is 'same'", r1.auth === true && typeof r1.tag === "string" && !("state" in r1) && same.same === true, [r1, same]);
  await req(DO, "PUT", "/api/state", H, { state: { ...game, gid: "T", ver: 2, vid: "b", pvid: "a" } }); // another Keeper phone moves on
  const full = await (await req(DO, "GET", "/api/state", { "X-Pin": PIN, "X-Have": r1.tag })).json();
  check("…and once another phone has saved, that tag brings the newer game", full.state && full.state.vid === "b" && full.auth === true, full);
}
// safe deploys (HANDOVER §4.5): every Modern reply carries the page build the Worker serves, "nothing new" ones too; each
// player keeps what their phone last reported (the page's X-Build, or the iPhone app's version, known from its
// User-Agent and its trail); a recruiting night whose chosen player can't show the offer stays an ordinary poisoning
{
  const BUILD = "20261201120000", { mem, DO } = await mk(BUILD);
  const PAGE = { "X-Build": BUILD, "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1" };
  const OLDP = { "User-Agent": PAGE["User-Agent"] }; // a page from before builds were reported
  const APP = (n) => ({ "User-Agent": "TheBetrayal/" + n + " CFNetwork/1568.100.1 Darwin/24.0.0" });
  const post = async (path, body, h) => { const r = await req(DO, "POST", "/api/m/" + path, h, body); return [r.status, await r.json()]; };
  const get = async (q, h) => (await req(DO, "GET", "/api/m" + (q || ""), h)).json();
  const [, host] = await post("create", { name: "Ann" }, PAGE);
  const names = ["Bo", "Cy", "Di", "Ed", "Flo", "Gus", "Hal", "Ivy"], toks = {};
  for (const n of names) toks[n] = (await post("join", { name: n }, PAGE))[1].tok;
  const H = (tok, h) => ({ "X-Tok": tok, ...h });
  const whole = await get("", H(host.tok, PAGE));
  const same = await get("?v=" + whole.view.ver + "&me=" + whole.view.me.id, H(host.tok, PAGE));
  const sameT = await get("?t=" + whole.tag, H(host.tok, PAGE));
  const acted = (await post("act", { a: "opts", opts: { title: "Safe" } }, H(host.tok, PAGE)))[1], refused = (await post("act", { a: "pick", v: "x" }, H(host.tok, PAGE)))[1];
  check("safe deploys: a whole reply carries the Worker's page build", whole.view && whole.build === BUILD, whole.build);
  check("…and both kinds of 'nothing new' do", same.same === true && same.build === BUILD && sameT.same === true && sameT.build === BUILD, [same, sameT]);
  check("…and an action's reply, and a refused action's", acted.view && acted.build === BUILD && refused.error && refused.build === BUILD, [acted.build, refused]);
  const { DO: noB } = await mk(""); const nb = await (await req(noB, "POST", "/api/m/create", {}, { name: "Zed" })).json();
  check("…with no BUILD and no build.txt to read, none is said", nb.tok && !("build" in nb), nb);
  const gitDO = new GameState({ storage: store(new Map()) }, { ASSETS: { fetch: async (u) => new Response(new URL(u).pathname === "/build.txt" ? "20261202080000\n" : "", { status: new URL(u).pathname === "/build.txt" ? 200 : 404 }) } });
  await gitDO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: "GITRMX", expires: Date.now() + 48 * 3600e3 }) }));
  const gb = await (await req(gitDO, "POST", "/api/m/create", {}, { name: "Zed" })).json();
  check("…a deploy that sets no BUILD (Git's) says the deployed build.txt's", gb.tok && gb.build === "20261202080000", gb.build);
  const st = () => mem.get("modern"), pl = (n) => st().players.find((p) => p.name === n);
  check("…each phone's page build is kept on its player, from X-Build", pl("Ann").cl && pl("Ann").cl.b === BUILD, pl("Ann").cl);
  await get("?b=20261130000001", H(toks.Bo, { "User-Agent": PAGE["User-Agent"] }));
  await get("", H(toks.Cy, OLDP));
  check("…or the b= query parameter; a page that reports none is kept as old", pl("Bo").cl.b === "20261130000001" && pl("Cy").cl.b === "", [pl("Bo").cl, pl("Cy").cl]);
  // the app: no build, but iOS's User-Agent; its trail says which version that is
  await get("", H(toks.Di, APP(17))); await get("", H(toks.Ed, APP(9)));
  check("the app: known by its User-Agent, and old until its version is known", "a" in pl("Di").cl && pl("Di").cl.a === "" && pl("Ed").cl.a === "", [pl("Di").cl, pl("Ed").cl]);
  await req(DO, "POST", "/api/events", APP(17), { app: true, role: "player", device: "d1", build: "1.6 (17)", events: [{ t: 1, k: "open", m: "app 1.6 (17)" }] });
  await req(DO, "POST", "/api/events", APP(9), { app: true, role: "player", device: "d2", build: "1.5 (9)", events: [{ t: 1, k: "open", m: "app 1.5 (9)" }] });
  await get("", H(toks.Di, APP(17))); await get("", H(toks.Ed, APP(9)));
  check("…its trail ('1.6 (17)') names the version for that User-Agent, kept for the room", pl("Di").cl.a === "1.6" && pl("Ed").cl.a === "1.5" && mem.get("appua")[APP(17)["User-Agent"]] === "1.6", [pl("Di").cl, pl("Ed").cl]);
  await get("", H(toks.Flo, { ...APP(30), "X-App-Version": "1.7" }));
  check("…and a later app may say its version itself (X-App-Version)", pl("Flo").cl.a === "1.7", pl("Flo").cl);
  // a recruiting night, set up directly: Ann is the one Forsworn; the Whisper's target is chosen through the Worker
  const s = st(), now = Date.now();
  for (const p of s.players) { p.alive = true; p.role = p.name === "Ann" ? "f" : "l"; p.acked = true; }
  Object.assign(s, { phase: "night", round: 1, total: 6, finalAt: 4, recruit: { dealt: 2, n: 0, due: 0, early: 1, lone: 1, next: null, offers: [] }, night: { picks: {}, slept: {}, kills: 1, end: now + 120000, mode: "convert", target: null, answer: null } });
  s.opts.twists = true;
  const pick = async (n) => (await post("act", { a: "pick", v: pl(n).id }, H(host.tok, PAGE)))[1];
  const v1 = await pick("Cy");
  check("old page: the Forsworn choose a player whose page reported no build: no offer, an ordinary night, and they're told why", !st().night.mode && !st().night.target && v1.view.me.fell === "Cy" && !v1.view.me.recruit && st().recruit.due === 1, [st().night, v1.view && v1.view.me]);
  const cyV = (await get("", H(toks.Cy, OLDP))).view;
  check("…the chosen player's phone shows nothing different", !cyV.me.offer && !cyV.me.fell);
  // the next recruiting night: the app 1.5 phone, then the app 1.6 phone
  Object.assign(st().night, { picks: {}, slept: {}, mode: "convert", target: null, answer: null, fell: undefined });
  const v2 = await pick("Ed");
  check("the app below 1.6: the same, an ordinary night", !st().night.mode && v2.view.me.fell === "Ed", st().night);
  Object.assign(st().night, { picks: {}, slept: {}, mode: "convert", target: null, answer: null, fell: undefined });
  const v3 = await pick("Di"), diV = (await get("", H(toks.Di, APP(17)))).view;
  check("…the app on 1.6: the Whisper reaches it", st().night.mode === "convert" && st().night.target === pl("Di").id && diV.me.offer && diV.me.offer.mode === "convert" && v3.view.me.recruit.target === "Di", [st().night, diV.me]);
  Object.assign(st().night, { picks: {}, slept: {}, mode: "convert", target: null, answer: null });
  await pick("Bo");
  check("…and so does a page from the offer's build (" + NEEDS.offer.page + ") on", st().night.target === pl("Bo").id, st().night);
}
// the end: the question after the rating goes to the Registry with its rating and the table's size, never a name; and a
// finished game nobody touches for END_CLOSE_HOURS closes its Table by itself (an alarm, pushed back by each action)
{
  const told = [], alarms = [], REG = { idFromName: () => 1, get: () => ({ fetch: async (u, i) => { told.push([new URL(u).pathname, JSON.parse(i.body)]); return new Response("{}"); } }) };
  const room = async (code, env = {}) => {
    const mem = new Map(), st = { ...store(mem), async setAlarm(t) { alarms.push([code, t]); mem.set("#alarm", t); } };
    const DO = new GameState({ storage: st }, { BUILD: "1", REGISTRY: REG, KEEP_DAYS: "7", ...env });
    await DO.fetch(new Request("http://x/_init", { method: "POST", body: JSON.stringify({ room: code, expires: Date.now() + 48 * 3600e3 }) }));
    return { mem, DO };
  };
  const names = ["Annabel", "Benedict", "Cat", "Dora", "Ed", "Fen", "Gus", "Hal"];
  const modern = async (code, env) => {
    const r = await room(code, env), tok = {};
    tok.Annabel = (await (await req(r.DO, "POST", "/api/m/create", {}, { name: "Annabel" })).json()).tok;
    for (const n of names.slice(1)) tok[n] = (await (await req(r.DO, "POST", "/api/m/join", {}, { name: n })).json()).tok;
    const act = (who, b) => req(r.DO, "POST", "/api/m/act", { "X-Tok": tok[who] }, b);
    const poll = (who) => req(r.DO, "GET", "/api/m", who ? { "X-Tok": tok[who] } : {});
    return { ...r, tok, act, poll };
  };
  const H2 = 2 * 3600e3, near = (a, b) => Math.abs(a - b) < 3000;
  const g = await modern("ENDRM1");
  await g.act("Annabel", { a: "start" }); await g.act("Annabel", { a: "tool", v: "deal" }); await g.act("Annabel", { a: "tool", v: "begin" });
  for (let i = 0; i < 3; i++) await g.poll("Cat");
  check("auto-close: nothing is set in the lobby or mid-game", !g.mem.get("meta").endClose && !told.some(([p]) => p === "/room-ended"), g.mem.get("meta"));
  check("…and the room's one alarm is still its deletion (KEEP_DAYS after it closes)", near(g.mem.get("#alarm"), g.mem.get("meta").expires + 7 * 86400e3));
  await g.act("Annabel", { a: "tool", v: "end" }); const tEnd = Date.now();
  let m = g.mem.get("meta");
  check("the game reaches its end: the close is set two hours on, as the room's alarm, and the Registry is told when it ended", g.DO.mstate.phase === "end" && near(m.endClose, tEnd + H2) && g.mem.get("#alarm") === m.endClose
    && told.some(([p, b]) => p === "/room-ended" && b.room === "ENDRM1" && near(b.at, tEnd)), [m, told.map(([p]) => p)]);
  // a phone left open: polls, its device trail and the TV don't count
  m.endClose -= 3600e3; g.mem.set("meta", m); const was = m.endClose;
  for (let i = 0; i < 3; i++) { await g.poll("Cat"); await g.poll(); }
  await req(g.DO, "POST", "/api/events", {}, { device: "d1", events: [{ t: Date.now(), k: "view", m: "end" }] });
  check("…a phone or the TV merely open (polls, the device trail) doesn't push it back", g.mem.get("meta").endClose === was);
  const rated = await g.act("Cat", { a: "rate", v: 5 });
  check("…a player's tap (a rating) pushes it back to two hours from then", rated.status === 200 && near(g.mem.get("meta").endClose, Date.now() + H2) && g.mem.get("#alarm") === g.mem.get("meta").endClose);
  told.length = 0;
  const said = await g.act("Cat", { a: "comment", v: "The <script>alert(1)</script> vote!\nBrilliant" });
  const sent = told.find(([p]) => p === "/room-rated");
  check("the question after the rating: sent to the Registry with its rating and the table's size, no name", said.status === 200 && sent && sent[1].room === "ENDRM1" && sent[1].comment.r === 5 && sent[1].comment.n === 8
    && sent[1].comment.t === "The <script>alert(1)</script> vote! Brilliant" && !names.some((n) => JSON.stringify(sent[1]).includes(n)), sent);
  told.length = 0; await g.act("Dora", { a: "rate", v: 2 }); await g.act("Dora", { a: "comment", v: "" });
  check("…a Skip sends nothing", !told.some(([p, b]) => p === "/room-rated" && b.comment));
  check("…a second answer is refused (409)", (await g.act("Cat", { a: "comment", v: "more" })).status === 409);
  const pushed = g.mem.get("meta").endClose; await g.act("Ed", { a: "nonsense" });
  check("…a refused tap doesn't push it back", g.mem.get("meta").endClose === pushed);
  // the alarm before its time (pushed back since): it sets itself again, and closes nothing
  await g.DO.alarm();
  check("an alarm that comes before the close (pushed back since it was set) sets itself again and closes nothing", g.mem.get("meta").expires > Date.now() && g.mem.get("#alarm") === g.mem.get("meta").endClose && g.mem.size > 3);
  // two hours on with nobody tapping: closed, as expiry closes it
  m = g.mem.get("meta"); m.endClose = Date.now() - 1; g.mem.set("meta", m); told.length = 0;
  await g.DO.alarm(); const tClose = Date.now(); m = g.mem.get("meta");
  check("two hours with nobody tapping: the alarm closes the Table now (expires), keeps the game, and sets its deletion KEEP_DAYS on", near(m.expires, tClose) && m.endClosed && !m.endClose && g.mem.get("modern") && near(g.mem.get("#alarm"), m.expires + 7 * 86400e3), m);
  check("…the Registry is told, so the admin, reminders and booking agree", told.some(([p, b]) => p === "/room-closed" && b.room === "ENDRM1" && near(b.at, tClose)), told);
  await nap0(); const after = await g.act("Cat", { a: "rate", v: 3 }), pv = await (await g.poll("Cat")).json(), tv = await (await g.poll()).json();
  check("…a tap then gets 423, and the phones and the TV are told the Table has closed", after.status === 423 && pv.room.expired === true && tv.room.expired === true, [after.status, pv.room, tv.room]);
  check("…and nothing re-arms it", (await g.poll("Cat")) && !g.mem.get("meta").endClose);
  // an extension (the admin's Extend) reopens it: it stays open to the new time
  await req(g.DO, "POST", "/_extend", {}, { expires: Date.now() + 24 * 3600e3 }); await g.poll("Cat"); await g.act("Cat", { a: "rate", v: 4 });
  check("an extension after it closed: it stays open to its new time (no close set again)", g.mem.get("meta").expires > Date.now() + 23 * 3600e3 && !g.mem.get("meta").endClose && g.mem.get("meta").endHold);

  // Play again: back in the lobby, nothing set; and END_CLOSE_HOURS
  const g2 = await modern("ENDRM2", { END_CLOSE_HOURS: "0.5" });
  await g2.act("Annabel", { a: "start" }); await g2.act("Annabel", { a: "tool", v: "deal" }); await g2.act("Annabel", { a: "tool", v: "begin" }); await g2.act("Annabel", { a: "tool", v: "end" });
  check("END_CLOSE_HOURS sets how long (half an hour here)", near(g2.mem.get("meta").endClose, Date.now() + 1800e3));
  await g2.act("Annabel", { a: "again" });
  check("Play again: the lobby clears the close, and the alarm is the deletion again", g2.DO.mstate.phase === "lobby" && !g2.mem.get("meta").endClose && near(g2.mem.get("#alarm"), g2.mem.get("meta").expires + 7 * 86400e3));
  const m2 = g2.mem.get("meta"); m2.endClose = Date.now() - 1; g2.mem.set("meta", { ...m2, endClose: undefined }); await g2.DO.alarm();
  check("…and an alarm then (a stale one) neither closes nor deletes a Table in its lobby", g2.mem.get("meta") && g2.mem.get("meta").expires > Date.now() + 40 * 3600e3);

  // Classic: its final screen
  const c = await room("ENDRM3"), cput = (st) => req(c.DO, "PUT", "/api/state", { "X-Pin": PIN }, { state: st });
  await cput({ ...game, gid: "C", ver: 1 }); await cput({ ...game, gid: "C", ver: 2, phase: "day" });
  check("Classic: nothing set before its final screen", !c.mem.get("meta").endClose);
  await cput({ ...game, gid: "C", ver: 3, phase: "final", winner: "candles" });
  check("…its final screen sets the close", near(c.mem.get("meta").endClose, Date.now() + H2) && c.mem.get("#alarm") === c.mem.get("meta").endClose);
  const cm = c.mem.get("meta"); cm.endClose -= 3600e3; c.mem.set("meta", cm);
  await req(c.DO, "GET", "/api/state"); await req(c.DO, "GET", "/api/state", { "X-Pin": PIN });
  check("…the TV's and Keeper's polls don't push it back", c.mem.get("meta").endClose === cm.endClose);
  await cput({ ...game, gid: "C", ver: 4, phase: "final", winner: "candles", awardShown: 1 });
  check("…a Keeper's save does", near(c.mem.get("meta").endClose, Date.now() + H2));
  const cm2 = c.mem.get("meta"); cm2.endClose = Date.now() - 1; c.mem.set("meta", cm2); await c.DO.alarm(); await nap0();
  check("…and two quiet hours close it: a save then gets 423", (await cput({ ...game, gid: "C", ver: 5, phase: "final", winner: "candles" })).status === 423);
}
// the Registry's side: comments listed newest first (no names or emails), in the morning summary; a Table closed by
// itself closes there too, with no reminder and no closed-unplayed email
{
  const mem = new Map(), REGM = new Registry({ storage: store(mem) }, { GAME: { idFromName: (n) => n, get: () => ({ fetch: async () => new Response("{}") }) } }), R = async (path, b) => (await REGM.fetch(new Request("https://registry" + path, { method: "POST", body: JSON.stringify(b || {}) }))).json();
  const t = Date.now();
  mem.set("pass:ABCDEFGH", { created: t - 30 * 3600e3, source: "stripe", paid: t - 30 * 3600e3, email: "buyer@example.com", room: "ROOMAA", expires: t + 20 * 3600e3 });
  mem.set("room:ROOMAA", { pass: "ABCDEFGH", created: t - 30 * 3600e3, started: t - 28 * 3600e3, expires: t + 20 * 3600e3 });
  mem.set("room:ROOMBB", { pass: "MASTER", created: t - 3600e3, expires: t + 47 * 3600e3 });
  await R("/room-rated", { room: "ROOMAA", rated: 2, rating: 4.5, comment: { r: 5, t: "The <b>vote</b> & the night", at: t - 5000, n: 9 } });
  await R("/room-rated", { room: "ROOMAA", comment: { r: 5, t: "The <b>vote</b> & the night", at: t - 5000, n: 9 } });
  await R("/room-rated", { room: "ROOMBB", comment: { r: 2, t: "Too long", at: t - 1000, n: 12 } });
  await R("/room-rated", { room: "ROOMBB", comment: { r: 9, t: "bad rating", at: t - 900, n: 12 } });
  const list = (await R("/comments")).comments;
  check("Feedback: every answer, newest first, with rating, room, date and table size, each once", list.length === 2 && list[0].room === "ROOMBB" && list[0].r === 2 && list[0].n === 12 && list[1].t === "The <b>vote</b> & the night" && list[1].at === t - 5000, list);
  check("…with no names or email addresses", !/buyer@|ABCDEFGH|email|name/i.test(JSON.stringify(list)), list);
  const ad = await (await worker.fetch(new Request("https://x/api/admin/comments", { headers: { Authorization: "Bearer adm" } }), { ADMIN_TOKEN: "adm", REGISTRY: { idFromName: () => 1, get: () => ({ fetch: (u, i) => REGM.fetch(new Request(u, i)) }) } })).json();
  check("…at /api/admin/comments", ad.comments && ad.comments.length === 2, ad);
  const dg = await R("/digest");
  check("the morning summary lists the new answers", dg.body.includes("Said after rating it:") && dg.body.includes("ROOMAA (5 out of 5, 9 players): “The <b>vote</b> & the night”") && dg.body.includes("ROOMBB (2 out of 5, 12 players): “Too long”"), dg.body);
  const adminPage = readFileSync(new URL("../site/pages/admin.html", import.meta.url), "utf8"), fn = adminPage.slice(adminPage.indexOf("function renderComments"), adminPage.indexOf("function renderFeedback"));
  check("the admin draws them as text (its h(), never innerHTML)", fn.includes("h(\"div.msgcol\", {}, c.t)") && !/innerHTML/.test(fn), fn.slice(0, 200));
  await R("/room-ended", { room: "ROOMAA", at: t - 3 * 3600e3 });
  const closed = await R("/room-closed", { room: "ROOMAA", at: t - 1000 }), r = mem.get("room:ROOMAA");
  check("a Table closed by itself: the Registry's record and the booking close then too", closed.ok && r.expires === t - 1000 && r.endClosed === t - 1000 && r.ended === t - 3 * 3600e3 && mem.get("pass:ABCDEFGH").expires === t - 1000, r);
  check("…marked so neither the day-old reminder nor the closed-unplayed email goes", r.reminded && r.remindSkip === "finished" && r.closedSkip === "played");
}
// every page in site/pages is served at /NAME (the page regex in index.js, since html_handling is "none"), and each
// indexable one's /NAME.html redirects there; an unknown name isn't served as a page
{
  const { readdirSync } = await import("node:fs");
  const names = readdirSync(new URL("../site/pages/", import.meta.url)).filter((f) => f.endsWith(".html") && f !== "404.html").map((f) => f.slice(0, -5));
  const served = []; const ASSETS = { fetch: async (r) => { served.push(new URL(r.url).pathname); return new Response("x", { headers: { "Cache-Control": "no-cache, must-revalidate" } }); } };
  const go = (path) => worker.fetch(new Request("https://thebetrayal.co.uk" + path), { SITE_HOST: "thebetrayal.co.uk", ASSETS });
  const missed = [], noRedirect = [];
  for (const n of names) {
    served.length = 0; const r = await go("/" + n);
    if (r.status !== 200 || served[0] !== "/" + n + ".html") missed.push(n);
    if (!["admin", "seal", "survey", "extend"].includes(n)) { const d = await go("/" + n + ".html"); if (d.status !== 301 || !d.headers.get("Location").endsWith("/" + n)) noRedirect.push(n); }
  }
  check("pages: every page in site/pages is served at its own address (" + names.length + ")", !missed.length, missed);
  check("…and every indexable one's .html address redirects there", !noRedirect.length, noRedirect);
  served.length = 0; await go("/no-such-guide");
  check("…and a name that isn't a page isn't served as one", !served.includes("/no-such-guide.html"), served);
}
console.log("RESULT:", ok ? "CLEAN" : "PROBLEMS"); process.exit(ok ? 0 : 1);
