// Modern's rules engine on its own (no server, no browser): whole games played by simulated phones, every Trial,
// the Oath, ties, nights, Sanctuary, the final, Honour or Betray, and what each phone may see. node qa/modern-engine.mjs
import { newGame, join, act, tick, viewFor, TRIALS, marks, forswornFor, addBots, BASE_TRIALS, SOLO_OFF, trialKeys, hiloRef, roundsFor, finalFor, notAName, RECRUIT, canShow, NEEDS, NOTEMAX } from "../worker/src/modern.js";
import { QUIZ_E, QUIZ_M, QUIZ_H, LIKELY, ESTIMATE, CHARADES, XMAS_E, XMAS_M, XMAS_H, XMAS_LIKELY } from "../worker/src/content.gen.js";
let fails = 0; const check = (name, cond, extra) => { console.log((cond ? "PASS " : "FAIL ") + name + (!cond && extra !== undefined ? " — " + JSON.stringify(extra).slice(0, 300) : "")); if (!cond) fails++; };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const dict = { has: (w) => w.length >= 3 };
const ctx = { rnd, dict };
const NAMES = ["Annie", "Ryan", "Tom", "Sophie", "Marcus", "Priya", "Jess", "Oliver", "Hannah", "Dev", "Kate", "Liam", "Maya", "Noah", "Olga", "Pete", "Quin", "Rosa", "Sam", "Tara", "Uma", "Vic", "Wes", "Xena"];

function setup(n, opts, optins) {
  let now = 1e12; const s = newGame(now, rnd, opts), ids = [];
  for (let i = 0; i < n; i++) ids.push(join(s, NAMES[i], now, rnd).id);
  return { s, ids, now, dir: ids[0] };
}
function run(g, ms, step = 500) { for (let t = 0; t < ms; t += step) { g.now += step; tick(g.s, g.now, ctx); } }
const A = (g, pid, a) => act(g.s, pid, a, g.now, ctx);
const alive = (s) => s.players.filter((p) => p.alive);
// every phone answers whatever is open, the Forsworn answering a little worse
function answerAll(g) {
  const s = g.s, it = s.trial && s.trial.item; if (!it || it.stage !== "open") return;
  for (const p of alive(s)) {
    const f = p.role === "f", r = rnd();
    if (it.k === "text") A(g, p.id, { a: "ans", v: r < (f ? .3 : .6) ? it.a : "no idea" });
    if (it.k === "number") A(g, p.id, { a: "ans", v: String(Math.round(it.a * (0.5 + r))) });
    if (it.k === "hilo") A(g, p.id, { a: "ans", v: r < .5 ? "higher" : "lower" });
    if (it.k === "vote") A(g, p.id, { a: "ans", v: alive(s)[Math.floor(r * alive(s).length)].id });
    if (it.k === "word") A(g, p.id, { a: "ans", v: it.letters.slice(0, 3 + Math.floor(r * 4)) });
    if (it.k === "recall") A(g, p.id, { a: "ans", v: (it.words || []).slice(0, Math.floor(r * 12)).join(", ") });
    if (it.k === "cell") A(g, p.id, { a: "ans", v: String(Math.floor(r * 12)) });
    if (it.k === "rps") A(g, p.id, { a: "ans", v: ["rock", "paper", "scissors"][Math.floor(r * 3)] });
    if (it.k === "tempt") A(g, p.id, { a: "ans", v: r < .2 ? "self" : "purse" });
    if (it.k === "truths" && p.id !== it.teller) A(g, p.id, { a: "ans", v: 1 + Math.floor(r * 3) });
  }
  if (it.k === "actor") A(g, it.actor, { a: "guess", v: rnd() < .8 ? alive(s).find((p) => p.id !== it.actor).id : "none" });
  if (it.k === "survive") for (const p of alive(s).slice(1)) A(g, p.id, { a: "out" });
  if (it.k === "snap") { for (let k = 0; k < 30; k++) { g.now += 900; tick(s, g.now, ctx); if (!s.trial.item || s.trial.item.k !== "snap" || s.trial.item.stage !== "open") break; A(g, alive(s)[k % alive(s).length].id, { a: "ans" }); } }
}
// the rules engine picks the Trials; to test one by name, it's put at the front of today's plan
function setStep(g, st) { g.s.steps = [st, { k: "reckon" }]; g.s.stepAt = 0; }
function finishCurrentTrial(g) {
  let guard = 0;
  while (g.s.phase === "trial" && g.s.trial.stage !== "done" && guard++ < 2000) {
    if (g.s.trial.stage === "intro") A(g, g.dir, { a: "cont" }); // the host starts it
    const it = g.s.trial.item;
    if (it && it.k === "truths" && it.stage === "prep") { A(g, it.teller, { a: "lie", v: 2 }); A(g, it.teller, { a: "told" }); }
    answerAll(g); g.now += 1000; tick(g.s, g.now, ctx);
  }
  return guard >= 2000 ? { error: "trial stuck" } : null;
}
function playTrial(g, key) { setStep(g, key === "tempt" ? { k: "tempt" } : { k: "trial", key }); const r = A(g, g.dir, { a: "next" }); return r || finishCurrentTrial(g); }
function vote(g, pickFor) {
  const s = g.s; if (s.phase === "talk") A(g, g.dir, { a: "tool", v: "voteNow" });
  for (const p of s.players) if (!p.left) A(g, p.id, { a: "ballot", v: pickFor(p).id });
  run(g, 1000);
  if (s.phase === "vote") { for (const p of alive(s)) A(g, p.id, { a: "ballot", v: s.vote.revote[0] === p.id ? s.vote.revote[1] : s.vote.revote[0] }); run(g, 1000); }
}
function night(g) {
  const s = g.s; for (const p of alive(s)) { if (p.role === "f") { const t = alive(s).filter((q) => q.role !== "f"); for (let i = 0; i < s.night.kills; i++) A(g, p.id, { a: "pick", v: t[i].id }); } else A(g, p.id, { a: "sleep" }); }
  run(g, 1000);
}
function begin(n, opts) { const g = setup(n, opts); A(g, g.dir, { a: "start" }); A(g, g.dir, { a: "tool", v: "deal" }); A(g, g.dir, { a: "tool", v: "begin" }); tick(g.s, g.now, ctx); return g; }

check("dinner is optional: courses are off unless the host switches them on", newGame(1, rnd, {}).opts.courses === false && !begin(8).s.steps.some((x) => x.k === "break"));
// 1. the lobby, the Oath, the deal
{
  const g = setup(7); check("seven players can't start", !!A(g, g.dir, { a: "start" }).error);
  join(g.s, "Oliver", g.now, rnd); check("a duplicate name is refused", !!join(g.s, "oliver", g.now, rnd).error);
  check("only the director starts", !!A(g, g.ids[1], { a: "start" }).error && A(g, g.dir, { a: "start" }) === null && g.s.phase === "oath");
  check("nobody can join once started", !!join(g.s, "Late", g.now, rnd).error);
  const ids = g.s.players.map((p) => p.id);
  A(g, ids[0], { a: "optin", v: "no" }); A(g, ids[1], { a: "optin", v: "yes" }); A(g, ids[2], { a: "optin", v: "no" }); A(g, ids[3], { a: "optin", v: "no" }); A(g, ids[4], { a: "optin", v: "no" });
  check("the Oath waits for everyone", g.s.phase === "oath" && viewFor(g.s, null, g.now).players.filter((p) => p.optedIn).length === 5);
  A(g, ids[5], { a: "optin", v: "no" }); A(g, ids[6], { a: "optin", v: "no" }); A(g, ids[7], { a: "optin", v: "any" });
  check("…then deals: the volunteer is Forsworn", g.s.phase === "roles" && g.s.players[1].role === "f" && g.s.players.filter((p) => p.role === "f").length === forswornFor(8));
  const v0 = viewFor(g.s, ids[0], g.now), v1 = viewFor(g.s, ids[1], g.now), tv = viewFor(g.s, null, g.now);
  check("each phone sees only its own role (the host's included)", v0.me.role === "l" && v1.me.role === "f" && v0.players.every((p) => p.role === null) && tv.players.every((p) => p.role === null) && !tv.me);
  check("no token leaks into any view", !JSON.stringify(tv).includes(g.s.players[0].tok) && !JSON.stringify(v1).includes(g.s.players[0].tok));
  for (const id of ids) A(g, id, { a: "ack" }); tick(g.s, g.now, ctx);
  check("everyone seen their role: day one, with a plan", g.s.phase === "day" && g.s.round === 1 && g.s.steps.length >= 2 && viewFor(g.s, ids[0], g.now).next);
}
// 2. the host only moves the evening on: no choosing Trials, no Temptation, no Reckoning out of turn
{
  const g = begin(10);
  for (const a of [{ a: "trial", v: "quiz" }, { a: "trial", v: "tempt" }, { a: "reckon" }, { a: "break", v: "starter" }, { a: "voteNow" }, { a: "dawnNow" }, { a: "skip" }, { a: "endTrial" }])
    check(`the host can't ${JSON.stringify(a)}`, !!A(g, g.dir, a).error);
  check("…a player can't press next", !!A(g, g.ids[1], { a: "next" }).error);
  check("…nor use the host's tools", !!A(g, g.ids[1], { a: "tool", v: "roles", sure: "SHOW THE ROLES" }).error);
  const plan = g.s.steps.map((x) => x.k + (x.key ? ":" + x.key : "") + (x.special ? ":" + x.special : "")).join(" ");
  check("round one: a warm-up, a Trial, then the Reckoning, in order (" + plan + ")", g.s.steps[0].key === "likely" && g.s.steps[g.s.steps.length - 1].k === "reckon");
  let seen = []; while (g.s.phase === "day" || g.s.phase === "trial") { if (g.s.phase === "day") { A(g, g.dir, { a: "next" }); seen.push(g.s.phase === "trial" ? g.s.trial.key : g.s.phase); } if (g.s.phase === "trial") { finishCurrentTrial(g); A(g, g.dir, { a: "cont" }); } }
  check("…next, next, next walks the plan (" + seen.join(", ") + ")", seen[0] === "likely" && seen[seen.length - 1] === "talk");
  check("a short break is still the host's to call", (() => { const h = begin(8); return A(h, h.dir, { a: "break", v: "interval" }) === null && h.s.phase === "break" && A(h, h.dir, { a: "brkEnd" }) === null && h.s.phase === "day"; })());
  // the plans for tables of every size, with courses and twists
  for (const n of [8, 12, 16, 24]) {
    const h = begin(n, { courses: true }), days = []; let r = 0;
    while (r++ < 12 && !h.s.final) { days.push(h.s.steps.map((x) => x.k === "break" ? x.v : x.k === "trial" ? (x.key || "T") + (x.special ? "+" + x.special : "") : x.k).join(",")); h.s.round++; if (h.s.round >= h.s.total) h.s.final = true; h.s.steps = []; h.s.stepAt = 0; for (const p of h.s.players) p.shield = null; tick(h.s, h.now, ctx); act(h.s, h.dir, { a: "next" }, h.now, ctx); h.s.phase = "day"; h.s.trial = null; h.s.brk = null; }
    const all = days.join(" | ");
    check(`${n} players: the evening's plan has the courses, the Temptation, the Casting Vote and the Crown (${all})`, /starter/.test(all) && /tempt/.test(all) && /\+cast/.test(all) && (n < 10 || /\+crown/.test(all)), all);
  }
  { // twists off: no Temptation, no Casting Vote, no Crown
    const h = begin(12, { twists: false }), days = []; let r = 0;
    while (r++ < 12 && !h.s.final) { days.push(h.s.steps.map((x) => x.k === "break" ? x.v : x.k === "trial" ? (x.key || "T") + (x.special ? "+" + x.special : "") : x.k).join(",")); h.s.round++; if (h.s.round >= h.s.total) h.s.final = true; h.s.steps = []; h.s.stepAt = 0; for (const p of h.s.players) p.shield = null; tick(h.s, h.now, ctx); act(h.s, h.dir, { a: "next" }, h.now, ctx); h.s.phase = "day"; h.s.trial = null; h.s.brk = null; }
    const all = days.join(" | ");
    check(`twists off: no Temptation, Casting Vote or Crown in the plan (${all})`, !/tempt|\+cast|\+crown|\+confess/.test(all), all);
  }
}
// 3. every Trial, played to the end, with a winner, a Purse change, and Sanctuary for a Loyal winner
{
  const g = begin(10);
  for (const key of Object.keys(TRIALS).filter((k) => k !== "statue")) {
    const err = playTrial(g, key), t = g.s.trial;
    check(`${key}: plays through to its result`, !err && t && t.stage === "done", err);
    const v = viewFor(g.s, g.ids[3], g.now);
    check(`${key}: the result shows (points ${t.points})`, v.trial.stage === "done" && typeof v.trial.points === "number" && g.s.pot >= 0);
    if (TRIALS[key].prize && t.winners.length && t.sanct) { const w = g.s.players.find((p) => p.id === t.sanct); check(`${key}: Sanctuary goes to the winner, told only on their phone`, (w.role === "f" ? viewFor(g.s, w.id, g.now).me.wonSanct === "wasted" : viewFor(g.s, w.id, g.now).me.shield) && !viewFor(g.s, g.ids.find((id) => id !== w.id), g.now).players.find((p) => p.id === w.id).shield); }
    A(g, g.dir, { a: "cont" }); for (const p of g.s.players) p.shield = null;
    check(`${key}: back to the day`, g.s.phase === "day");
  }
  g.s.players[9].alive = false; const err = playTrial(g, "statue"); check("statue: plays with a Ghost at the table", !err && g.s.trial.stage === "done"); A(g, g.dir, { a: "cont" });
  for (const p of g.s.players) p.shield = null;
  playTrial(g, "tempt"); check("the Temptation: PURSE or SELF resolves", g.s.trial.stage === "done" && typeof g.s.trial.points === "number"); A(g, g.dir, { a: "cont" });
}
// 4. the twists
{
  // the Casting Vote: its Trial gives it instead of Sanctuary, told only to the winner; it settles a tie
  const g = begin(10); setStep(g, { k: "trial", key: "quiz", special: "cast" }); A(g, g.dir, { a: "next" });
  check("a Casting Vote Trial says so in its rules", /Casting Vote/.test(g.s.trial.rules)); finishCurrentTrial(g);
  const holder = g.s.cast && g.s.cast.id;
  check("the Casting Vote goes to the winner, not Sanctuary", holder && g.s.trial.winners[0] === holder && !g.s.trial.sanct);
  check("…only their phone knows", viewFor(g.s, holder, g.now).me.cast === true && !JSON.stringify(viewFor(g.s, g.ids.find((id) => id !== holder), g.now)).includes('"cast":true') && !viewFor(g.s, null, g.now).trial.gave);
  A(g, g.dir, { a: "cont" }); setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" });
  const others = alive(g.s).filter((p) => p.id !== holder), [x, y] = others;
  // a 4-4 tie between x and y (holder votes x): the Casting Vote exiles x without a revote
  const rest = alive(g.s).filter((p) => ![holder, x.id, y.id].includes(p.id)), half = Math.ceil(rest.length / 2) + (rest.length % 2 ? 0 : 1);
  vote(g, (p) => p.id === holder ? x : p.id === x.id ? y : p.id === y.id ? x : rest.indexOf(p) < half ? y : x); // x: holder + y + the rest's second part; y: x + the first part — level
  check("a tie the holder voted in is settled by the Casting Vote, and everyone sees it was", g.s.phase === "reveal" && g.s.reveal.id === x.id && viewFor(g.s, null, g.now).reveal.cast && g.s.cast.used, [g.s.phase, g.s.vote && g.s.vote.counts]);
  check("…never whose", !JSON.stringify(viewFor(g.s, null, g.now).reveal).includes(holder));

  // the Crown: named on the TV, Sanctuary tonight, and laid down once to be safe from an exile
  const h = begin(10); setStep(h, { k: "trial", key: "hilo", special: "crown" }); A(h, h.dir, { a: "next" }); finishCurrentTrial(h);
  const king = h.s.crown && h.s.crown.id;
  check("the Crown goes to the winner, is named, and carries Sanctuary", king && viewFor(h.s, null, h.now).trial.gave === king && h.s.players.find((p) => p.id === king).shield);
  A(h, h.dir, { a: "cont" }); setStep(h, { k: "reckon" }); A(h, h.dir, { a: "next" }); A(h, h.dir, { a: "tool", v: "voteNow" });
  for (const p of h.s.players) if (p.id !== king) A(h, p.id, { a: "ballot", v: king });
  check("the Crown's phone offers it", viewFor(h.s, king, h.now).me.crown === true);
  check("laying it down voids the votes against them", A(h, king, { a: "crown" }) === null && h.s.vote.immune === king && !Object.values(h.s.vote.ballots).includes(king));
  check("…and nobody can vote for them now", !!A(h, h.ids.find((id) => id !== king), { a: "ballot", v: king }).error);
  check("…and it's once only", !!A(h, king, { a: "crown" }).error);
  vote(h, (p) => alive(h.s).find((q) => q.id !== p.id && q.id !== king));
  check("…the exile falls elsewhere", h.s.phase === "reveal" && h.s.reveal.id !== king);

  // the Confessor: at five with one Forsworn left, the final's Trial names that Forsworn to a Loyal winner (ten players,
  // whose final is at five; eight players' is at four, below)
  const c = begin(10); const F = c.s.players.filter((p) => p.role === "f"), L = c.s.players.filter((p) => p.role === "l");
  for (const p of [F[1], L[0], L[1], L[2], L[3]]) p.alive = false; c.s.final = true; c.s.round = 3; c.s.phase = "day"; c.s.steps = []; c.s.done.dessert = true; tick(c.s, c.now, ctx); A(c, c.dir, { a: "next" });
  check("the final: five left, one Forsworn: its Trial carries the Confessor", c.s.trial && c.s.trial.special === "confess" && /special prize/.test(c.s.trial.rules), c.s.trial);
  for (const [id] of Object.entries(c.s.trial.scores)) delete c.s.trial.scores[id];
  const cw = alive(c.s).find((p) => p.role === "l"); c.s.trial.scores[cw.id] = 5; A(c, c.dir, { a: "tool", v: "endTrial" });
  check("…a Loyal winner learns the Forsworn's name, privately", viewFor(c.s, cw.id, c.now).me.confess === F[0].name && !viewFor(c.s, F[0].id, c.now).me.confess && !JSON.stringify(viewFor(c.s, null, c.now)).includes('"confess"'));
  // …but not with no Forsworn left to name (a final reached by exiling every one of them), and no Sanctuary in the final
  const c2 = begin(10); const F2 = c2.s.players.filter((p) => p.role === "f"), L2 = c2.s.players.filter((p) => p.role === "l");
  F2.forEach((p) => (p.alive = false)); for (const p of L2.slice(0, 3)) p.alive = false; c2.s.final = true; c2.s.round = 3; c2.s.phase = "day"; c2.s.steps = []; c2.s.done.dessert = true; tick(c2.s, c2.now, ctx); A(c2, c2.dir, { a: "next" });
  check("the final: five left, no Forsworn: no Confessor", alive(c2.s).length === 5 && c2.s.trial && c2.s.trial.special !== "confess", c2.s.trial && c2.s.trial.special);
  check("…and the final's Trial doesn't promise Sanctuary, to the phones or the TV", viewFor(c2.s, null, c2.now).trial.prize === false && viewFor(c2.s, c2.dir, c2.now).trial.prize === false);
  // eight players: the final is at four, so the Confessor comes with four left
  const c3 = begin(8); const F3 = c3.s.players.filter((p) => p.role === "f"), L3 = c3.s.players.filter((p) => p.role === "l");
  for (const p of [F3[1], L3[0], L3[1], L3[2]]) p.alive = false; c3.s.final = true; c3.s.round = 3; c3.s.phase = "day"; c3.s.steps = []; c3.s.done.dessert = true; tick(c3.s, c3.now, ctx); A(c3, c3.dir, { a: "next" });
  check("eight players: the final is at four, and its Trial carries the Confessor there", c3.s.finalAt === 4 && alive(c3.s).length === 4 && c3.s.trial && c3.s.trial.special === "confess", [c3.s.finalAt, c3.s.trial && c3.s.trial.special]);

  // twists off
  const o = begin(12, { twists: false }); const all = []; for (let r = 1; r < o.s.total; r++) { o.s.round = r; o.s.steps = []; o.s.phase = "day"; o.s.trial = null; A(o, o.dir, { a: "next" }); all.push(JSON.stringify(o.s.steps)); }
  check("twists off: no Casting Vote, Crown or Confessor", !/cast|crown|confess/.test(all.join()), all.join());
}
// 5. the host's tools
{
  const g = begin(10);
  check("showing the roles needs the phrase", !!A(g, g.dir, { a: "tool", v: "roles" }).error && !!A(g, g.dir, { a: "tool", v: "roles", sure: "yes" }).error && !g.s.peeked.length);
  const r = A(g, g.dir, { a: "tool", v: "roles", sure: "SHOW THE ROLES" });
  check("…then shows them to the host, once, and it is noted", r && Array.isArray(r.peek) && r.peek.length === 10 && r.peek.filter((x) => x.role === "f").length === forswornFor(10) && g.s.peeked.length === 1);
  check("…but never puts them in the host's view", viewFor(g.s, g.dir, g.now).players.every((p) => p.role === null));
  const gone = g.s.players[4];
  check("remove a player who has left: gone from the table", A(g, g.dir, { a: "tool", v: "remove", who: gone.id }) === null && !viewFor(g.s, null, g.now).players.some((p) => p.id === gone.id));
  check("hand the host role to someone else", A(g, g.dir, { a: "tool", v: "host", who: g.ids[2] }) === null && g.s.director === g.ids[2] && !!A(g, g.ids[0], { a: "next" }).error);
  g.dir = g.ids[2];
  A(g, g.dir, { a: "next" }); check("skip a stuck question", g.s.phase === "trial" && A(g, g.dir, { a: "tool", v: "skip" }) === null);
  check("end a Trial early", A(g, g.dir, { a: "tool", v: "endTrial" }) === null && g.s.trial.stage === "done");
}
// 6. whole games: until someone wins
for (const [n, fw] of [[9, 0], [8, 1], [13, 0], [17, 1], [24, 0], [11, 1], [16, 1]]) {
  const g = setup(n, { courses: n % 2 === 1 }); A(g, g.dir, { a: "start" }); for (const id of g.ids) A(g, id, { a: "optin", v: "any" }); for (const id of g.ids) A(g, id, { a: "ack" }); tick(g.s, g.now, ctx);
  let guard = 0, sawNight = false, sawTrust = false; const target = (p) => alive(g.s).find((q) => q.id !== p.id && q.role === (fw ? "l" : "f")) || alive(g.s).find((q) => q.id !== p.id);
  while (g.s.phase !== "end" && guard++ < 200) {
    const s = g.s;
    if (s.phase === "day") { A(g, g.dir, { a: "next" }); continue; }
    if (s.phase === "break") { A(g, g.dir, { a: "brkEnd" }); continue; }
    if (s.phase === "trial") { finishCurrentTrial(g); A(g, g.dir, { a: "cont" }); continue; }
    if (s.phase === "talk" || s.phase === "vote") { vote(g, target); continue; }
    if (s.phase === "night") { sawNight = true; const f = s.players.find((p) => p.role === "f" && p.alive); if (f) { const v = viewFor(s, f.id, g.now); check(`${n}p night ${s.round}: a Forsworn phone sees targets and allies`, v.me.targets && v.me.targets.length && Array.isArray(v.me.allies)); } night(g); continue; }
    if (s.phase === "dawn") { const vic = s.dawn.victims; if (vic.length) check(`${n}p dawn: the victim is told first, in secret`, viewFor(s, vic[0], g.now).me.victim && !viewFor(s, null, g.now).dawn.victims); A(g, g.dir, { a: "cont" }); A(g, g.dir, { a: "cont" }); continue; }
    if (s.phase === "reveal") { run(g, 6000); A(g, g.dir, { a: "cont" }); continue; }
    if (s.phase === "trust") {
      for (const p of alive(s)) A(g, p.id, { a: "trust", v: fw || p.role === "f" ? "trust" : rnd() < .5 ? "trust" : "doubt" }); run(g, 8000);
      if (!sawTrust && s.trust.result) { sawTrust = true; check(`${n}p Trust or Doubt: the result waits for the host`, s.phase === "trust"); }
      A(g, g.dir, { a: "cont" }); continue;
    }
    if (s.phase === "unmask" || s.phase === "honour") { if (s.phase === "honour") for (const p of alive(s).filter((p) => p.role === "f")) A(g, p.id, { a: "honour", v: "betray" }); run(g, 5000); continue; }
    run(g, 2000);
  }
  const r = g.s.result;
  if (fw) check(`${n} players: the Forsworn can win, and Honour or Betray settles it (${r && r.how})`, r && r.winner === "forsworn" && (g.s.players.filter((p) => p.role === "f" && p.alive).length < 2 || r.how === "betrayed" || r.how === "nobody"));
  check(`${n} players: a whole game ends (${r && r.winner}, ${g.s.round} rounds, ${r && r.awards.length} awards, Purse ${g.s.pot})`, g.s.phase === "end" && r && r.awards.length <= 6 && (n < 8 || sawNight), { phase: g.s.phase, guard });
  check(`${n} players: ${g.s.opts.courses ? "dinner in courses was served" : "no courses, as chosen"}`, g.s.opts.courses ? g.s.done.starter && g.s.done.dessert : !g.s.done.starter && !g.s.done.main && !g.s.done.dessert);
  check(`${n} players: the prize is chocolate coins, one for every 100 points won (${r && r.coins} for ${r && r.won})`, r && r.prize === "chocolate coins" && r.coins === Math.floor(r.won / 100));
  const v = viewFor(g.s, g.ids[2], g.now); check(`${n} players: at the end every role is shown`, v.players.every((p) => p.role));
  const ag = A(g, g.dir, { a: "again" }); check(`${n} players: again? the same players, new roles`, ag === null && g.s.phase === "lobby" && g.s.players.length === n && g.s.players.every((p) => !p.role));
}
// the second night at eight: the final at four (8 → 7 → 6 → 5 → 4), so two poisonings; ten keep the final at five
for (const [n, fin, nights, old] of [[8, 4, 2], [10, 5, 2], [8, 5, 1, true]]) {
  const g = begin(n); let guard = 0; const nightsAt = new Set(); let finalAlive = null;
  if (old) delete g.s.finalAt; // a game dealt before the change: the final at five
  while (g.s.phase !== "end" && guard++ < 300) {
    const st = g.s;
    if (st.final && finalAlive === null) finalAlive = alive(st).length;
    if (st.phase === "day") { A(g, g.dir, { a: "next" }); continue; }
    if (st.phase === "break") { A(g, g.dir, { a: "brkEnd" }); continue; }
    if (st.phase === "trial") { finishCurrentTrial(g); A(g, g.dir, { a: "cont" }); continue; }
    if (st.phase === "talk" || st.phase === "vote") { vote(g, (p) => alive(st).find((q) => q.id !== p.id && q.role === "l") || alive(st).find((q) => q.id !== p.id)); continue; } // the Loyal go: the Forsworn last to the final
    if (st.phase === "night") { nightsAt.add(st.round); night(g); continue; }
    if (st.phase === "dawn") { A(g, g.dir, { a: "cont" }); A(g, g.dir, { a: "cont" }); continue; }
    if (st.phase === "reveal") { run(g, 6000); A(g, g.dir, { a: "cont" }); continue; }
    if (st.phase === "trust") { for (const p of alive(st)) A(g, p.id, { a: "trust", v: "trust" }); run(g, 8000); A(g, g.dir, { a: "cont" }); continue; }
    run(g, 3000);
  }
  check(`${n} players${old ? ", dealt before the change" : ""}: the final starts at ${fin} or fewer, after ${nights} night${nights > 1 ? "s" : ""}`, (g.s.finalAt || 5) === fin && finalAlive !== null && finalAlive <= fin && finalAlive > fin - 2 && nightsAt.size === nights && g.s.phase === "end", { finalAt: g.s.finalAt, finalAlive, nights: [...nightsAt], phase: g.s.phase, guard });
}
check("rounds planned: 8 players still three (the extra night is in round two)", roundsFor(8) === 3 && roundsFor(8, 5) === 3 && roundsFor(10) === roundsFor(10, 5));

// the Ghosts' Trials: a Ghost answers along with the living, for the Ghosts' score and an award; never the Purse, the
// Trial's winner or Sanctuary, and the living never wait for them
{
  const g = begin(10), ghost = g.s.players.find((p) => p.role === "l" && p.id !== g.dir), ghost2 = g.s.players.find((p) => p.role === "l" && p.id !== g.dir && p.id !== ghost.id);
  ghost.alive = false; ghost.died = 1; ghost2.alive = false; ghost2.died = 1;
  setStep(g, { k: "trial", key: "quiz" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" }); run(g, 6000);
  const it = g.s.trial.item, liveIds = alive(g.s).map((p) => p.id);
  const gv = viewFor(g.s, ghost.id, g.now).trial.item;
  check("Ghosts' Trials: a Ghost's phone is offered the question (to play for the Ghosts)", it && it.k === "text" && gv.ghostPlay === true && gv.mine === undefined, gv);
  check("…and answers it", A(g, ghost.id, { a: "ans", v: it.a }) === null && g.s.trial.item.ghost[ghost.id].v === it.a);
  A(g, ghost2.id, { a: "ans", v: "no idea" });
  check("…once", !!A(g, ghost.id, { a: "ans", v: it.a }).error);
  const lv = viewFor(g.s, liveIds[0], g.now).trial.item;
  check("…the living don't see a Ghost's answer, nor count it as theirs", !lv.who.includes(ghost.id) && lv.answered === 0 && !lv.ghostPlay);
  for (const id of liveIds) A(g, id, { a: "ans", v: "wrong" });
  run(g, 1000);
  const done1 = g.s.trial.item || g.s.trial.results.length;
  check("…the item closes when the living are in (the Ghosts don't hold it open)", g.s.trial.item.stage === "reveal" || g.s.trial.i === 1, g.s.trial.item && g.s.trial.item.stage);
  const r1 = g.s.trial.results[0], gr = viewFor(g.s, ghost.id, g.now).trial.item;
  check("…the Ghost scores for the Ghosts (+2, first right), the wrong Ghost nothing; the living's result is untouched", g.s.stats.ghostPts[ghost.id] === 2 && !g.s.stats.ghostPts[ghost2.id] && !(r1.right || []).includes(ghost.id) && !(ghost.id in g.s.trial.scores) && gr.gpts === 2, [g.s.stats.ghostPts, r1.right]);
  // the rest of the quiz: only the Ghost gets anything right
  let guard = 0; while (g.s.trial.stage !== "done" && guard++ < 400) { const x = g.s.trial.item; if (x && x.stage === "open") { if (!(ghost.id in (x.ghost || {}))) A(g, ghost.id, { a: "ans", v: x.a }); for (const id of liveIds) if (!(id in x.inputs)) A(g, id, { a: "ans", v: "wrong" }); } g.now += 1000; tick(g.s, g.now, ctx); }
  const t = g.s.trial;
  check("…the Trial: no living winner from the Ghost's answers, no Sanctuary for a Ghost, and the Purse only from the living", t.stage === "done" && !(t.winners || []).includes(ghost.id) && !ghost.shield && t.points <= 0, { winners: t.winners, points: t.points });
  check("…the Trial names the best Ghost, on every phone and the TV", t.ghostBest && t.ghostBest.ids[0] === ghost.id && viewFor(g.s, null, g.now).trial.ghostBest.pts === t.ghostBest.pts && viewFor(g.s, ghost.id, g.now).me.ghostPts === g.s.stats.ghostPts[ghost.id]);
  A(g, g.dir, { a: "cont" });
  // a Trial a Ghost can't play: Most Likely To, the knockouts, the acting ones
  setStep(g, { k: "trial", key: "likely" }); g.s.done.likely = false; A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" }); run(g, 6000);
  const lk = g.s.trial.item;
  check("…not Most Likely To: a Ghost watches", lk && lk.k === "vote" && !viewFor(g.s, ghost.id, g.now).trial.item.ghostPlay && !!A(g, ghost.id, { a: "ans", v: liveIds[0] }).error);
  finishCurrentTrial(g); A(g, g.dir, { a: "cont" });
  // Snap: a Ghost's taps count for the Ghosts, not against the living's snaps
  setStep(g, { k: "trial", key: "snap" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" }); run(g, 6000);
  const sn = g.s.trial.item; g.now = sn.start + sn.step * (sn.seq.findIndex((v, i) => i > 0 && v === sn.seq[i - 1])) + 50; tick(g.s, g.now, ctx);
  if (sn.seq.some((v, i) => i > 0 && v === sn.seq[i - 1])) { A(g, ghost.id, { a: "ans" }); check("…Snap: a Ghost's tap is kept apart from the living's", (sn.gtaps || []).length === 1 && !sn.taps.some((x) => x.id === ghost.id)); }
  finishCurrentTrial(g); A(g, g.dir, { a: "cont" });
  // the end: the Restless Ghost
  A(g, g.dir, { a: "tool", v: "end" });
  const aw = (g.s.result && g.s.result.awards) || [];
  check("the end: the Ghost with the most points takes The Restless Ghost", aw.some((x) => x.title === "The Restless Ghost" && x.id === ghost.id), aw.map((x) => x.title));
  // a pause moves a Ghost's answer times with the rest
  const g2 = begin(10), gh = g2.s.players.find((p) => p.role === "l" && p.id !== g2.dir); gh.alive = false;
  setStep(g2, { k: "trial", key: "estimate" }); A(g2, g2.dir, { a: "next" }); A(g2, g2.dir, { a: "cont" }); run(g2, 6000);
  A(g2, gh.id, { a: "ans", v: "5" }); const t0 = g2.s.trial.item.ghost[gh.id].t;
  A(g2, g2.dir, { a: "pause" }); g2.now += 60000; A(g2, g2.dir, { a: "pause", v: "off" });
  check("…a pause moves a Ghost's answer time on with every clock", !g2.s.paused && g2.s.trial.item.ghost[gh.id].t === t0 + 60000, [t0, g2.s.trial.item.ghost[gh.id].t]);
}

{ // the prize in the lobby: chocolate coins by default, and the lobby explains them; a prize the host types has no coins
  const g = setup(8), o = () => viewFor(g.s, g.dir, g.now).opts;
  check("lobby: no kill option, and the default prize is chocolate coins", o().kill === undefined && o().prize === "chocolate coins" && o().coins === true && viewFor(g.s, g.ids[1], g.now).opts.coins === undefined);
  A(g, g.dir, { a: "opts", opts: { prize: "a bottle of wine", kill: "murder" } });
  check("…a prize of the host's own: no coins, and a kill option is ignored", o().prize === "a bottle of wine" && o().coins === false && g.s.opts.kill === undefined);
  A(g, g.dir, { a: "opts", opts: { prize: "  " } }); check("…cleared, it goes back to chocolate coins", o().prize === "chocolate coins" && o().coins === true);
}
// 7. a test game: one person against bots; Trials score at random, every clock is ten seconds at most
for (const n of [9, 16]) {
  let now = 1e12; const s = newGame(now, rnd, {}); s.test = true; const me = join(s, "Ryan", now, rnd).id; addBots(s, n, now, rnd);
  const g = { s, now, dir: me, ids: s.players.map((p) => p.id) };
  check(`test game: ${n - 1} bots join`, s.players.length === n && s.players.filter((p) => p.bot).length === n - 1);
  A(g, me, { a: "start" }); A(g, me, { a: "optin", v: "any" }); run(g, 1000);
  check("…the bots swear and the roles are dealt", s.phase === "roles");
  A(g, me, { a: "ack" }); run(g, 1000);
  let guard = 0, maxClock = 0; const clk = (end) => { if (end) maxClock = Math.max(maxClock, end - g.now); };
  while (s.phase !== "end" && guard++ < 400) {
    const I = s.players.find((p) => p.id === me);
    if (s.phase === "day") A(g, me, { a: "next" });
    else if (s.phase === "break") { clk(s.brk.end); run(g, 11000, 1000); }
    else if (s.phase === "trial") { clk(s.trial.introEnd); if (s.trial.item) clk(s.trial.item.end); if (s.trial.item && s.trial.item.k === "tempt" && I.alive) A(g, me, { a: "ans", v: "purse" }); if (s.trial.stage === "done") A(g, me, { a: "cont" }); else run(g, 1000); }
    else if (s.phase === "talk") { clk(s.vote.talkEnd); run(g, 11000, 1000); }
    else if (s.phase === "vote") { clk(s.vote.voteEnd); if (I.alive) A(g, me, { a: "ballot", v: alive(s).find((q) => q.id !== me && (!s.vote.revote || s.vote.revote.includes(q.id))).id }); run(g, 1000); }
    else if (s.phase === "reveal") { run(g, 6000, 1000); A(g, me, { a: "cont" }); }
    else if (s.phase === "night") { clk(s.night.end); if (I.alive) A(g, me, I.role === "f" ? { a: "pick", v: alive(s).find((q) => q.role !== "f").id } : { a: "sleep" }); run(g, 1000); }
    else if (s.phase === "dawn") { A(g, me, { a: "cont" }); if (s.dawn && s.dawn.lastEnd) clk(s.dawn.lastEnd); A(g, me, { a: "cont" }); }
    else if (s.phase === "trust") { clk(s.trust.end); if (I.alive) A(g, me, { a: "trust", v: "trust" }); run(g, 8000, 1000); if (s.trust && s.trust.result) A(g, me, { a: "cont" }); }
    else if (s.phase === "honour") { if (I.alive && I.role === "f") A(g, me, { a: "honour", v: "honour" }); run(g, 2000, 1000); }
    else run(g, 2000, 1000);
  }
  check(`test game, ${n} players: finishes with only the host tapping (${s.result && s.result.winner}, ${s.round} rounds)`, s.phase === "end", [s.phase, guard]);
  check(`…no countdown longer than ten seconds (longest ${Math.round(maxClock / 1000)}s)`, maxClock <= 10000);
  check("…Trials scored at random", s.stats && Object.keys(s.stats.wins).length > 0);
}
// 8. the host pauses; last words; the Forsworn whisper; the dawn remembers Most Likely To; someone is taken out
const roles = (g, fs) => g.s.players.forEach((p, i) => (p.role = fs.includes(i) ? "f" : "l"));
const exile = (g, i) => { if (g.s.phase === "day") { setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" }); } const X = g.s.players[i]; vote(g, (p) => (p === X ? g.s.players.find((q) => q !== X && q.alive) : X)); return X; };
{
  const g = begin(10), s = g.s;
  setStep(g, { k: "trial", key: "quiz" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" }); const end0 = s.trial.item.end;
  check("pause: only the host can", !!A(g, g.ids[1], { a: "pause" }).error && A(g, g.dir, { a: "pause" }) === null && !!s.paused);
  run(g, 60000);
  check("…every clock stands still", s.trial.stage === "play" && s.trial.item.stage === "open" && viewFor(s, g.ids[1], g.now).paused === s.paused.at);
  check("…and nothing can be answered or moved on", !!A(g, g.ids[1], { a: "ans", v: "x" }).error && !!A(g, g.dir, { a: "next" }).error);
  A(g, g.dir, { a: "pause", v: "off" });
  check("carry on: every deadline moves on by the pause", !s.paused && s.trial.item.end === end0 + 60000);
  check("…and the game plays on", !finishCurrentTrial(g) && s.trial.stage === "done");
  check("Most Likely To: the table's verdict is kept for the dawn", playTrial((A(g, g.dir, { a: "cont" }), g), "likely") === null && Object.values(s.stats.likely || {}).every((q) => /^Most likely to /.test(q)) && Object.keys(s.stats.likely || {}).length > 0, s.stats.likely);
}
{
  // the icebreaker: no winner and nothing for the Purse, just who the table picked most over all five prompts
  const g = begin(10), s = g.s, pot0 = s.pot;
  playTrial(g, "likely"); const t = s.trial, tv = viewFor(s, g.ids[1], g.now).trial;
  const sum = {}; for (const r of t.results) for (const [id, n] of r.counts || []) sum[id] = (sum[id] || 0) + n;
  const most = Math.max(0, ...Object.values(sum));
  check("Most Likely To: no winner, no Sanctuary and the Purse untouched", t.key === "likely" && t.stage === "done" && !t.winners.length && t.points === 0 && s.pot === pot0 && !s.players.some((p) => p.shield), { winners: t.winners, points: t.points });
  check("…the phones get the table's tally over all its prompts, most votes first", Array.isArray(tv.tally) && tv.tally.length > 0 && tv.tally.length <= 5 && tv.tally[0][1] === most && tv.tally.every(([id, n], i) => sum[id] === n && (i === 0 || n <= tv.tally[i - 1][1])), tv.tally);
  check("…and no other Trial carries one", (playTrial((A(g, g.dir, { a: "cont" }), g), "quiz"), viewFor(s, g.ids[1], g.now).trial.tally === undefined));
}
{
  const g = begin(10, { kill: "murder" }), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" }); // an older room saved with kill "murder" plays as poison
  const X = exile(g, 6);
  check("last words: the exiled may type one line", s.phase === "reveal" && viewFor(s, X.id, g.now).me.words === "" && viewFor(s, g.ids[1], g.now).me.words === undefined);
  check("…nobody else may", !!A(g, g.ids[1], { a: "words", v: "not me" }).error);
  check("…once, and the table sees it", A(g, X.id, { a: "words", v: "  I was   Loyal, you fools " }) === null && !!A(g, X.id, { a: "words", v: "again" }).error && viewFor(s, null, g.now).reveal.words === "I was Loyal, you fools");
  run(g, 6000); A(g, g.dir, { a: "cont" });
  check("night: the Forsworn may whisper set phrases", s.phase === "night" && A(g, s.players[3].id, { a: "whisper", v: 3 }) === null && !!A(g, s.players[3].id, { a: "whisper", v: 99 }).error);
  check("…the Loyal may not, and never see them", !!A(g, g.ids[1], { a: "whisper", v: 0 }).error && viewFor(s, g.ids[1], g.now).me.whispers === undefined && !JSON.stringify(viewFor(s, null, g.now)).includes("Vote with me"));
  check("…the other Forsworn sees it", JSON.stringify(viewFor(s, s.players[4].id, g.now).me.whispers) === JSON.stringify([["Annie" === s.players[3].name ? "Annie" : s.players[3].name, "Vote with me tomorrow"]]));
  const V1 = s.players[7]; s.stats.likely = { [V1.id]: "Most likely to cry at a wedding" };
  for (const p of alive(s)) A(g, p.id, p.role === "f" ? { a: "pick", v: V1.id } : { a: "sleep" }); run(g, 1000);
  check("dawn: the poisoned can't speak before the night is revealed, and learn it on their phone", s.phase === "dawn" && !!A(g, V1.id, { a: "words", v: "x" }).error && viewFor(s, V1.id, g.now).me.victim === true);
  A(g, g.dir, { a: "cont" });
  const dv = viewFor(s, null, g.now).dawn;
  check("…then the table's verdict on them is read out", JSON.stringify(dv.likely) === JSON.stringify([[V1.name, "Most likely to cry at a wedding"]]));
  check("…and an old kill \"murder\" plays as poison: spoken last words on a clock, none typed", !!dv.lastEnd && !!A(g, V1.id, { a: "words", v: "Tell my cat" }).error && viewFor(s, null, g.now).dawn.words === undefined && viewFor(s, null, g.now).kill === undefined);
}
{
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  const X = exile(g, 6); run(g, 6000); A(g, g.dir, { a: "cont" });
  for (const p of alive(s)) A(g, p.id, p.role === "f" ? { a: "pick", v: s.players[7].id } : { a: "sleep" }); run(g, 1000); A(g, g.dir, { a: "cont" });
  check("poison: last words are spoken, not typed", s.phase === "dawn" && !!A(g, s.players[7].id, { a: "words", v: "x" }).error);
  check("…and the exiled can't come back to type", !!A(g, X.id, { a: "words", v: "late" }).error);
}
{
  const g = begin(10), s = g.s; roles(g, [3, 4]);
  check("take someone out: only the host", !!A(g, g.ids[1], { a: "tool", v: "remove", who: g.ids[2] }).error);
  A(g, g.dir, { a: "tool", v: "remove", who: s.players[3].id });
  check("…they're gone from every screen, and their phone says so", !viewFor(s, null, g.now).players.some((p) => p.id === s.players[3].id) && viewFor(s, s.players[3].id, g.now).me.left === true && !!A(g, s.players[3].id, { a: "sleep" }).error);
  check("…a Forsworn still at the table: the game goes on", s.phase === "day" && !s.final);
  A(g, g.dir, { a: "tool", v: "remove", who: s.players[4].id });
  check("…no Forsworn left: nothing says so, and the round goes on", !s.final && s.phase === "day" && !viewFor(s, g.ids[1], g.now).final);
}
{
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  exile(g, 6); run(g, 6000); A(g, g.dir, { a: "cont" });
  const before = alive(s).length;
  A(g, g.dir, { a: "tool", v: "remove", who: s.players[3].id }); A(g, g.dir, { a: "tool", v: "remove", who: s.players[4].id });
  check("…at night too: the night goes on, and with no Forsworn to choose, the house poisons in their place", s.phase === "night" && !s.final && alive(s).length === before - 2);
  for (const p of alive(s)) A(g, p.id, { a: "sleep" }); run(g, 1000);
  check("…someone is poisoned at dawn, as on any night", s.phase === "dawn" && s.dawn.victims.length === s.night.kills && s.dawn.victims.every((id) => s.players.find((p) => p.id === id).role === "l"), s.dawn);
}
{
  const g = setup(9); A(g, g.dir, { a: "start" }); for (const id of g.ids.slice(0, 8)) A(g, id, { a: "optin", v: "any" });
  A(g, g.dir, { a: "tool", v: "remove", who: g.ids[8] });
  check("…at the Oath: once the rest have sworn, the roles are dealt", g.s.phase === "roles" && g.s.players.filter((p) => p.role === "f").length === forswornFor(8));
}
// 9. the QA sweep's fixes: Most Likely To at every size, removals mid-Trial and mid-revote, tools while paused
check("every table opens with Most Likely To (8 and 9 players included)", [8, 9, 10, 12, 16].every((n) => begin(n).s.steps[0].key === "likely"));
{
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "tool", v: "voteNow" });
  const [x, y] = [s.players[6], s.players[7]]; for (const p of s.players) A(g, p.id, { a: "ballot", v: p === x ? y.id : p === y ? x.id : s.players.indexOf(p) % 2 ? x.id : y.id }); run(g, 1000);
  const tied = s.vote && s.vote.revote && s.vote.revote.length === 2;
  if (tied) { A(g, g.dir, { a: "tool", v: "remove", who: s.vote.revote[0] }); A(g, g.dir, { a: "tool", v: "remove", who: s.vote.revote[1] }); A(g, g.dir, { a: "tool", v: "closeVote" }); }
  check("a revote whose candidates were both taken out exiles someone else, and the game goes on", tied && s.phase === "reveal" && !s.final, [s.phase, tied]);
}
{
  const g = begin(10), s = g.s; setStep(g, { k: "trial", key: "rps" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" }); run(g, 1000);
  const gone = s.trial.item.pairs.flat().find((id) => id !== g.dir); A(g, g.dir, { a: "tool", v: "remove", who: gone }); // (the host can't take themselves out)
  check("someone taken out mid-Trial drops out of it, and the Trial still has a winner", !finishCurrentTrial(g) && !(s.trial.results.slice(1).some((r) => JSON.stringify(r).includes(gone))) && (s.trial.winners || []).length === 1 && s.trial.winners[0] !== gone, s.trial.winners);
}
{
  const g = begin(10), s = g.s; setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" });
  A(g, g.dir, { a: "pause" }); g.now += 300000; A(g, g.dir, { a: "tool", v: "voteNow" }); g.now += 5000; A(g, g.dir, { a: "pause", v: "off" });
  check("a host tool used while paused acts from the moment of the pause", s.phase === "vote" && s.vote.voteEnd - g.now === 120000, s.vote.voteEnd - g.now);
}
// 10. the app's free games (opts.content "base", worker/src/tiers.js): eight Trials and the first half of each question
// bank, all evening; a pass unlocks the rest; the website's games are as they were
{
  const BANKS = { qe: QUIZ_E, qm: QUIZ_M, qh: QUIZ_H, lk: LIKELY, est: ESTIMATE, charades: CHARADES };
  const playWhole = (n, opts) => {
    const g = setup(n, opts); A(g, g.dir, { a: "start" }); for (const id of g.ids) A(g, id, { a: "optin", v: "any" }); for (const id of g.ids) A(g, id, { a: "ack" }); tick(g.s, g.now, ctx);
    const keys = new Set(); let guard = 0;
    const target = (p) => alive(g.s).find((q) => q.id !== p.id);
    while (g.s.phase !== "end" && guard++ < 200) {
      const s = g.s;
      if (s.phase === "day") { A(g, g.dir, { a: "next" }); continue; }
      if (s.phase === "break") { A(g, g.dir, { a: "brkEnd" }); continue; }
      if (s.phase === "trial") { if (s.trial.key !== "tempt") keys.add(s.trial.key); finishCurrentTrial(g); A(g, g.dir, { a: "cont" }); continue; }
      if (s.phase === "talk" || s.phase === "vote") { vote(g, target); continue; }
      if (s.phase === "night") { night(g); continue; }
      if (s.phase === "dawn") { A(g, g.dir, { a: "cont" }); A(g, g.dir, { a: "cont" }); continue; }
      if (s.phase === "reveal") { run(g, 6000); A(g, g.dir, { a: "cont" }); continue; }
      if (s.phase === "trust") { for (const p of alive(s)) A(g, p.id, { a: "trust", v: "trust" }); run(g, 8000); A(g, g.dir, { a: "cont" }); continue; }
      if (s.phase === "unmask" || s.phase === "honour") { run(g, 5000); continue; }
      run(g, 2000);
    }
    return { g, keys };
  };
  const free = [10, 16, 24].map((n) => playWhole(n, { content: "base" }));
  check("free games: every Trial played is one of the eight", free.every(({ keys }) => [...keys].every((k) => BASE_TRIALS.includes(k))), free.map(({ keys }) => [...keys]));
  check("…and whole games still end", free.every(({ g }) => g.s.phase === "end"));
  check("…every question from the first half of its bank", free.every(({ g }) => Object.entries(g.s.used || {}).every(([k, u]) => !BANKS[k] || u.every((i) => i < Math.ceil(BANKS[k].length / 2)))), free.map(({ g }) => g.s.used));
  const web = [16, 24].map((n) => playWhole(n, {}));
  check("the website's games still play the other Trials", web.some(({ keys }) => [...keys].some((k) => !BASE_TRIALS.includes(k))), web.map(({ keys }) => [...keys]));
  const g = setup(10, { content: "base" });
  check("a free game's phones are told what a pass would add", (viewFor(g.s, g.dir, g.now).locked || []).length === Object.keys(TRIALS).length - BASE_TRIALS.length && !viewFor(setup(10, {}).s, null, g.now).locked);
  g.s.opts.content = "all";
  check("a pass on a free game unlocks every Trial", trialKeys(g.s).length === Object.keys(TRIALS).length - 1 && !viewFor(g.s, g.dir, g.now).locked); // The Statue waits for Ghosts
}
// 11. the app's practice game: one person and the bots, who play everything, Trials included, at its free tier
{
  let now = 1e12; const s = newGame(now, rnd, { content: "base" }); s.practice = true;
  const me = join(s, "Robin", now, rnd).id; addBots(s, 10, now, rnd);
  const g = { s, now, dir: me, ids: s.players.map((p) => p.id) };
  A(g, me, { a: "start" }); A(g, me, { a: "optin", v: "any" }); run(g, 2000); A(g, me, { a: "ack" }); run(g, 2000);
  const keys = new Set(), mine = () => alive(s).some((p) => p.id === me);
  let botAnswers = 0, items = 0, guard = 0, seen = null;
  while (s.phase !== "end" && guard++ < 4000) {
    if (s.phase === "day") { A(g, me, { a: "next" }); continue; }
    if (s.phase === "break") { A(g, me, { a: "brkEnd" }); continue; }
    if (s.phase === "trial") {
      const t = s.trial, it = t.item;
      if (t.key !== "tempt") keys.add(t.key);
      if (it && it.stage === "open") {
        if (seen !== it) { seen = it; items++; }
        if (mine() && !(me in it.inputs) && ["text", "number", "hilo", "vote", "word", "recall", "cell"].includes(it.k)) A(g, me, { a: "ans", v: it.k === "vote" ? alive(s).find((p) => p.id !== me).id : it.k === "hilo" ? "higher" : it.k === "cell" ? "3" : it.k === "number" ? "100" : "a" });
        if (it.k === "rps" && (it.pairs || []).flat().includes(me) && !(me in it.inputs)) A(g, me, { a: "ans", v: "rock" });
        if (it.k === "snap" && rnd() < 0.2) A(g, me, { a: "ans" });
        botAnswers += Object.keys(it.inputs).filter((id) => id !== me).length;
      }
      if (t.stage === "done" || t.stage === "intro") A(g, me, { a: "cont" });
      run(g, 1000); continue;
    }
    if (s.phase === "talk") { A(g, me, { a: "tool", v: "voteNow" }); run(g, 1000); continue; }
    if (s.phase === "vote") { if (mine() && !(me in s.vote.ballots)) { const c = alive(s).filter((q) => q.id !== me && q.id !== s.vote.immune && (!s.vote.revote || s.vote.revote.includes(q.id))); if (c.length) A(g, me, { a: "ballot", v: c[0].id }); } run(g, 1000); continue; }
    if (s.phase === "night") { if (mine()) { const p = s.players.find((q) => q.id === me); if (p.role === "f") { const t = alive(s).filter((q) => q.role !== "f"); for (let i = 0; i < s.night.kills; i++) A(g, me, { a: "pick", v: t[i].id }); } else A(g, me, { a: "sleep" }); } run(g, 1000); continue; }
    if (s.phase === "dawn") { A(g, me, { a: "cont" }); A(g, me, { a: "cont" }); run(g, 1000); continue; }
    if (s.phase === "reveal") { run(g, 6000); A(g, me, { a: "cont" }); continue; }
    if (s.phase === "trust") { if (mine()) A(g, me, { a: "trust", v: "trust" }); run(g, 8000); A(g, me, { a: "cont" }); continue; }
    run(g, 2000);
  }
  check(`a practice game (one person, nine bots) plays to the end (${s.result && s.result.winner}, ${s.round} rounds)`, s.phase === "end", { phase: s.phase, guard });
  check("…its Trials are played, not skipped: the bots answer the questions", items > 10 && botAnswers > items * 3, { items, botAnswers });
  check("…and only the Trials one person can play, at the free tier", [...keys].every((k) => BASE_TRIALS.includes(k) && !SOLO_OFF.includes(k)), [...keys]);
  check("…the phones are told it's a practice game", viewFor(s, me, g.now).practice === true && !viewFor(setup(10, {}).s, null, g.now).practice);
  const pr = newGame(1e12, rnd, { content: "base" }); pr.practice = true; const solo = join(pr, "Solo", 1e12, rnd).id; pr.director = solo; addBots(pr, 10, 1e12, rnd);
  for (let i = 0; i < 12; i++) act(pr, solo, { a: "bots", v: String(pr.players.length + 1) }, 1e12, ctx);
  check("…and in its lobby, Add a bot stops at sixteen, as the app's practice set-up does", pr.players.length === 16, pr.players.length);
}
// 11. the host moves the evening on: a Trial starts when the host says, the Reckoning talks thirty seconds a player,
// fifteen quiz questions, a minute more on the clock, and the end of the game whenever the host calls it
{
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  setStep(g, { k: "trial", key: "quiz" }); A(g, g.dir, { a: "next" }); run(g, 60000);
  check("a Trial waits for the host: no countdown, and a minute on it's still the introduction", s.trial.stage === "intro" && s.trial.introEnd === null && viewFor(s, null, g.now).trial.introEnd === null);
  check("…only the host starts it", !!A(g, g.ids[1], { a: "cont" }).error && A(g, g.dir, { a: "cont" }) === null && s.trial.stage === "play" && s.trial.item.stage === "open");
  const parts = []; let guard = 0;
  while (s.trial.stage !== "done" && guard++ < 3000) { const it = s.trial.item; if (it && it.stage === "open" && parts.length === s.trial.i) parts.push(it.part); answerAll(g); g.now += 1000; tick(s, g.now, ctx); }
  const count = (p) => parts.filter((x) => x === p).length;
  check(`Rapid Quiz: fifteen questions, five easy, five medium, five brutal (${parts.length}: ${count("easy")}/${count("medium")}/${count("brutal")})`, s.trial.i === 15 && count("easy") === 5 && count("medium") === 5 && count("brutal") === 5 && parts.slice(0, 5).every((p) => p === "easy") && parts.slice(10).every((p) => p === "brutal"));
  A(g, g.dir, { a: "cont" }); setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" });
  check(`the Reckoning: thirty seconds of talk for each of the ${alive(s).length} players still in, four minutes at most`, s.phase === "talk" && s.vote.talkEnd - g.now === Math.min(240000, 30000 * alive(s).length));
  const t0 = s.vote.talkEnd;
  check("a minute more: only the host", !!A(g, g.ids[1], { a: "tool", v: "more" }).error && A(g, g.dir, { a: "tool", v: "more" }) === null && s.vote.talkEnd === t0 + 60000);
  A(g, g.dir, { a: "tool", v: "voteNow" }); const v0 = s.vote.voteEnd; A(g, g.dir, { a: "tool", v: "more" });
  check("…on the vote's clock too", s.phase === "vote" && s.vote.voteEnd === v0 + 60000);
  const X = s.players[6]; vote(g, (p) => (p === X ? s.players.find((q) => q !== X && q.alive) : X)); run(g, 6000);
  check("…and none when no clock is running (an exile's reveal)", s.phase === "reveal" && !!A(g, g.dir, { a: "tool", v: "more" }).error);
  check("end the game: only the host, and not from the lobby", !!A(g, g.ids[1], { a: "tool", v: "end" }).error && !!A(setup(8), setup(8).dir, { a: "tool", v: "end" }).error);
  A(g, g.dir, { a: "pause" }); const r = A(g, g.dir, { a: "tool", v: "end" });
  const v = viewFor(s, g.ids[5], g.now);
  check(`…from the middle of the game, paused: every role shown, scored as it stands (${s.result && s.result.winner})`, r === null && s.phase === "end" && !s.paused && s.result.early === true && s.result.winner === "forsworn" && !s.honour && v.result.early === true && v.players.every((p) => p.role) && !v.reveal);
  check("…and play again from there", A(g, g.dir, { a: "again" }) === null && s.phase === "lobby");
  // a one-party Table (opts.once): one game played to the end; a game its host ended early doesn't count
  const go = (x) => { A(x, x.dir, { a: "start" }); A(x, x.dir, { a: "tool", v: "deal" }); A(x, x.dir, { a: "tool", v: "begin" }); A(x, x.dir, { a: "tool", v: "end" }); return x; };
  const o = go(setup(8, { once: true }));
  check("one game a Table: a game ended early can be played again, and the Table stays one-game", viewFor(o.s, o.dir, o.now).result.once === true && A(o, o.dir, { a: "again" }) === null && o.s.phase === "lobby" && o.s.opts.once === true);
  o.s.phase = "end"; o.s.result = { ...(o.s.result || {}), winner: "loyal", to: [], awards: [], early: undefined };
  const no = A(o, o.dir, { a: "again" });
  check("…but not one played to the end, and the host is told why", !!no && /one game/.test(no.error) && o.s.phase === "end");
  const p = go(setup(8)); p.s.result.early = undefined;
  check("…while any other Table plays again after a finished game", !viewFor(p.s, p.dir, p.now).result.once && A(p, p.dir, { a: "again" }) === null);
}
{ // a game saved before talkEach (its opts said talk: 240, the whole time) talks thirty seconds a player, not two hours
  const g = begin(10), s = g.s; delete s.opts.talkEach; s.opts.talk = 240; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" });
  check("a game from before: thirty seconds a player, four minutes at most", s.vote.talkEnd - g.now === Math.min(240000, 30000 * alive(s).length));
}
{ // the host's talking time (opts.talk, set in the lobby like the other options): short, normal or long
  const talkFor = (talk, n) => { const g = begin(n, talk ? { talk } : {}), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" }); setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" }); return s.vote.talkEnd - g.now; };
  check("talking time: short is 20 seconds a player (8 players: 160s), at most 3 minutes (24: 180s)", talkFor("short", 8) === 160000 && talkFor("short", 24) === 180000);
  check("…normal, and a game without the option, 30 seconds a player, at most 4 minutes", talkFor("normal", 8) === 240000 && talkFor(null, 10) === 240000 && talkFor(null, 7 + 1) === 240000 && talkFor("normal", 24) === 240000);
  check("…long, 45 seconds a player, at most 6 minutes", talkFor("long", 8) === 360000 && talkFor("long", 24) === 360000 && talkFor("long", 6 + 2) === 360000);
  const L = setup(8), v0 = viewFor(L.s, L.dir, L.now);
  check("…the lobby's view says normal until the host chooses", v0.opts.talk === "normal");
  check("…the host sets it with {a: 'opts', opts: {talk}}", A(L, L.dir, { a: "opts", opts: { talk: "short" } }) === null && L.s.opts.talk === "short" && viewFor(L.s, L.ids[3], L.now).opts.talk === "short");
  check("…anything else is ignored, and only the host may set it", A(L, L.dir, { a: "opts", opts: { talk: "forever" } }) === null && L.s.opts.talk === "short" && !!A(L, L.ids[1], { a: "opts", opts: { talk: "long" } }).error && L.s.opts.talk === "short");
  const O = setup(8); O.s.opts.talk = 240; check("…a game from before it (opts.talk a number) reads as normal", viewFor(O.s, O.dir, O.now).opts.talk === "normal");
}
{ // a late answer is told what closed, not "That can't be done right now"
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" });
  check("a ballot before the vote opens: the talking isn't over", /talking time/.test((A(g, g.ids[5], { a: "ballot", v: g.ids[6] }) || {}).error));
  const X = s.players[6]; vote(g, (p) => (p === X ? s.players.find((q) => q !== X && q.alive) : X));
  const late = A(g, g.ids[5], { a: "ballot", v: g.ids[7] });
  check("a ballot just after the vote closed: 'The vote has closed.'", s.phase !== "vote" && late && late.error === "The vote has closed.", late);
  check("…and the host's Close the vote, tapped twice", A(g, g.dir, { a: "tool", v: "closeVote" }).error === "The vote has closed.");
  run(g, 6000); A(g, g.dir, { a: "cont" });
  while (s.phase !== "night" && s.phase !== "end") { if (s.phase === "day") { setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" }); } else if (s.phase === "talk" || s.phase === "vote") { const Y = alive(s).find((p) => p.role !== "f" && p.id !== g.dir); vote(g, (p) => (p === Y ? alive(s).find((q) => q !== Y) : Y)); } else { run(g, 6000); A(g, g.dir, { a: "cont" }); } }
  if (s.phase === "night") { night(g); const F = s.players.find((p) => p.role === "f" && p.alive), T = alive(s).find((p) => p.role !== "f"); check("a Forsworn's pick after the night: 'The night is over.'", s.phase !== "night" && A(g, F.id, { a: "pick", v: T.id }).error === "The night is over."); }
  const h = begin(10), hs = h.s; setStep(h, { k: "trial", key: "quiz" }); A(h, h.dir, { a: "next" }); A(h, h.dir, { a: "cont" });
  const it = hs.trial.item; for (const p of alive(hs)) A(h, p.id, { a: "ans", v: "x" }); run(h, 1000);
  const r = A(h, h.ids[2], { a: "ans", v: "y" });
  check("an answer after its question closed: 'Too late. That question has closed.'", it.stage !== "open" && r && r.error === "Too late. That question has closed.", r);
  const t = begin(8), ts = t.s; ts.phase = "trust"; ts.trust = { votes: {}, end: t.now + 60000, result: "doubt" };
  check("Trust or Doubt after it closed: 'The vote has closed.'", A(t, t.ids[2], { a: "trust", v: "trust" }).error === "The vote has closed.");
  check("the Oath after the roles are dealt: it says so", /Oath has closed/.test(A(t, t.ids[2], { a: "optin", v: "yes" }).error));
}
{ // names that aren't names: the room's code, a booking code, the host, the TV
  const s = newGame(1e12, rnd, {}); join(s, "Annie", 1e12, rnd, false, "QW7RTZ");
  const no = (n) => join(s, n, 1e12, rnd, false, "QW7RTZ").error || "";
  check("the room's code as a name is refused, in any case and spacing", /Table code/.test(no("QW7RTZ")) && /Table code/.test(no("qw7rtz")) && /Table code/.test(no("QW7 RTZ")));
  check("…a booking code too", /booking code/.test(no("OATH-K7QM-3XRP")) && /booking code/.test(no("oath k7qm 3xrp")) && /booking code/.test(no("OATH-")) && /booking code/.test(no("CNDLK7QM3XRP")));
  check("…and host, TV, the TV (any case)", ["host", "HOST", "TV", "tv", "the TV", "The tv"].every((n) => /own name/.test(no(n))) && /\/t\/QW7RTZ/.test(no("TV")));
  check("…while real names that contain them are fine", ["Hosta", "Tavi", "Theo", "Oathy", "Tom TV"].every((n) => !no(n)) && s.players.length === 6);
  check("…and a bot or the app's create with no code still joins", !notAName("Agnes") && !notAName("QW7RTZ"));
}
{ // the Christmas banks run until noon (UTC) on New Year's Day, so a New Year's Eve game keeps them past midnight
  const xq = new Set([...XMAS_E, ...XMAS_M, ...XMAS_H].map((q) => q[0]));
  const firstQ = (at) => { const g = begin(10); g.now = at; setStep(g, { k: "trial", key: "quiz" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" }); return g.s.trial.item.q; };
  check("New Year's Eve, 23:30 UTC: a Christmas question", xq.has(firstQ(Date.UTC(2026, 11, 31, 23, 30))));
  check("…New Year's Day at 00:30 and 11:59 UTC: still Christmas questions", xq.has(firstQ(Date.UTC(2027, 0, 1, 0, 30))) && xq.has(firstQ(Date.UTC(2027, 0, 1, 11, 59))));
  check("…from noon on New Year's Day, and on 2 January, the usual questions", !xq.has(firstQ(Date.UTC(2027, 0, 1, 12, 0))) && !xq.has(firstQ(Date.UTC(2027, 0, 2, 9))));
}
{ // every Forsworn exiled before the final: nothing says so; the game plays on to its usual final, and the Loyal win
  const g = begin(12), s = g.s; roles(g, [3]); A(g, g.dir, { a: "cont" });
  exile(g, 3); run(g, 6000); A(g, g.dir, { a: "cont" });
  check("the last Forsworn exiled: no early final, and the night falls as usual", s.phase === "night" && !s.final);
  let guard = 0, finalAt = null;
  while (s.phase !== "end" && guard++ < 300) {
    if (s.final && finalAt === null) finalAt = alive(s).length;
    if (s.phase === "night") { for (const p of alive(s)) A(g, p.id, { a: "sleep" }); run(g, 1000); }
    else if (s.phase === "dawn") { A(g, g.dir, { a: "cont" }); A(g, g.dir, { a: "cont" }); }
    else if (s.phase === "day") A(g, g.dir, { a: "next" });
    else if (s.phase === "break") A(g, g.dir, { a: "brkEnd" });
    else if (s.phase === "trial") { finishCurrentTrial(g); A(g, g.dir, { a: "cont" }); }
    else if (s.phase === "talk" || s.phase === "vote") vote(g, (p) => alive(s).find((q) => q.id !== p.id));
    else if (s.phase === "reveal") { run(g, 6000); A(g, g.dir, { a: "cont" }); }
    else if (s.phase === "trust") { for (const p of alive(s)) A(g, p.id, { a: "trust", v: "trust" }); run(g, 1000); A(g, g.dir, { a: "cont" }); }
    else run(g, 4000);
  }
  check(`…the final comes at five or fewer (${finalAt} left), and the Loyal win`, finalAt !== null && finalAt <= 5 && s.phase === "end" && s.result.winner === "loyal" && !s.honour, [s.phase, finalAt, guard]);
}
// 12. from the owner's playtest: a practice game talks as long as a real one; ending a Trial counts what finished; the
// Forsworn must agree on the night's victim; the Forsworn's chat
{
  let now = 1e12; const s = newGame(now, rnd, {}); s.practice = true; const me = join(s, "Ryan", now, rnd).id; addBots(s, 10, now, rnd);
  const g = { s, now, dir: me, ids: s.players.map((p) => p.id) };
  A(g, me, { a: "start" }); A(g, me, { a: "optin", v: "any" }); run(g, 1000); A(g, me, { a: "ack" }); run(g, 1000);
  setStep(g, { k: "reckon" }); A(g, me, { a: "next" });
  check(`a practice game's talk is thirty seconds a player too, not its thirty-second cap (${Math.round((s.vote.talkEnd - g.now) / 1000)}s)`, s.phase === "talk" && s.vote.talkEnd - g.now === Math.min(240000, 30000 * alive(s).length));
}
{
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  setStep(g, { k: "trial", key: "quiz" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" });
  const right = g.ids[5]; A(g, right, { a: "ans", v: s.trial.item.a }); A(g, g.ids[6], { a: "ans", v: s.trial.item.a });
  check("end a Trial during its first question: that question doesn't count, so nobody has won", A(g, g.dir, { a: "tool", v: "endTrial" }) === null && s.trial.stage === "done" && s.trial.winners.length === 0 && s.trial.points === 0, [s.trial.scores, s.trial.winners]);
  A(g, g.dir, { a: "cont" });
  setStep(g, { k: "trial", key: "quiz" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" });
  A(g, right, { a: "ans", v: s.trial.item.a }); A(g, g.dir, { a: "tool", v: "skip" }); run(g, 1000); // the first question finishes, with one right answer
  run(g, 6000); const second = s.trial.item;
  for (const id of g.ids.slice(1, 6)) A(g, id, { a: "ans", v: second.a }); // half the table answers the second, right
  A(g, g.dir, { a: "tool", v: "endTrial" });
  check("…during a later one: only what finished counts (the first question's winner wins)", s.trial.stage === "done" && s.trial.winners.length === 1 && s.trial.winners[0] === right && Object.keys(s.trial.scores).length === 1, s.trial.scores);
  A(g, g.dir, { a: "cont" });
  setStep(g, { k: "trial", key: "rps" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" }); run(g, 1000);
  A(g, g.dir, { a: "tool", v: "endTrial" });
  check("…a knockout ended mid-bout: everyone still in shares the lead, and one wins by lot", s.trial.stage === "done" && s.trial.winners.length === 1 && s.trial.byLot === true, [s.trial.winners, s.trial.byLot]);
}
{
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  const [F1, F2] = [s.players[3], s.players[4]], L = s.players.filter((p) => p.role === "l");
  exile(g, 9); run(g, 6000); A(g, g.dir, { a: "cont" });
  check("the night falls after an exile", s.phase === "night");
  A(g, F1.id, { a: "pick", v: L[0].id }); A(g, F2.id, { a: "pick", v: L[1].id }); for (const p of alive(s)) if (p.role === "l") A(g, p.id, { a: "sleep" }); run(g, 2000);
  check("the Forsworn choose differently: the night waits, and their phones say they don't agree", s.phase === "night" && viewFor(s, F1.id, g.now).me.split === true && viewFor(s, L[2].id, g.now).me.split === undefined && !JSON.stringify(viewFor(s, null, g.now)).includes("split"));
  A(g, F2.id, { a: "pick", v: L[0].id }); run(g, 1000);
  check("…once they agree, dawn, and their choice is poisoned", s.phase === "dawn" && s.dawn.victims.length === 1 && s.dawn.victims[0] === L[0].id, s.dawn);
}
{
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  const [F1, F2] = [s.players[3], s.players[4]], L = s.players.filter((p) => p.role === "l");
  exile(g, 9); run(g, 6000); A(g, g.dir, { a: "cont" });
  A(g, F1.id, { a: "pick", v: L[0].id }); A(g, F2.id, { a: "pick", v: L[1].id }); for (const p of alive(s)) if (p.role === "l") A(g, p.id, { a: "sleep" });
  run(g, 125000, 1000);
  check("…if they never agree, at the night's end one of their choices is poisoned, by lot", s.phase === "dawn" && s.dawn.victims.length === 1 && [L[0].id, L[1].id].includes(s.dawn.victims[0]), s.dawn);
}
{
  const g = begin(10), s = g.s; roles(g, [3, 4]); s.players[4].bot = true; s.practice = true; A(g, g.dir, { a: "cont" });
  const L = s.players.filter((p) => p.role === "l");
  exile(g, 9); run(g, 6000); A(g, g.dir, { a: "cont" });
  A(g, s.players[3].id, { a: "pick", v: L[2].id }); for (const p of alive(s)) if (p.role === "l") A(g, p.id, { a: "sleep" }); run(g, 2000);
  check("a practice bot that's Forsworn follows the person's choice", s.phase === "dawn" && s.dawn.victims[0] === L[2].id, s.dawn);
}
{
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  const [F1, F2] = [s.players[3], s.players[4]], loyal = g.ids[1];
  check("chat: a Forsworn can write to the others at any time of day", A(g, F1.id, { a: "chat", v: "  Vote   Sophie tonight  " }) === null && A(g, F2.id, { a: "whisper", v: 0 }) === null);
  const seen = viewFor(s, F2.id, g.now).me.chat;
  check("…both see the conversation, typed and set phrases, each named", JSON.stringify(seen) === JSON.stringify([[F1.name, "Vote Sophie tonight"], ["You", "Agreed"]]), seen);
  check("…a Loyal can't write, and never sees it; nor does the TV", !!A(g, loyal, { a: "chat", v: "hello" }).error && viewFor(s, loyal, g.now).me.chat === undefined && !JSON.stringify(viewFor(s, null, g.now)).includes("Sophie tonight"));
  check("…nothing empty, a double tap counts once, and nothing typed reaches the game's log", !!A(g, F1.id, { a: "chat", v: "   " }).error && A(g, F1.id, { a: "chat", v: "x" }) === null && s.chat.length === 2 && !JSON.stringify(s.log).includes("Sophie tonight"));
  A(g, g.dir, { a: "pause" }); g.now += 2000;
  check("…it carries on while the game is paused", A(g, F1.id, { a: "chat", v: "Paused, quick" }) === null && s.chat.length === 3);
  A(g, g.dir, { a: "pause", v: "off" });
  const X = exile(g, 3); run(g, 6000);
  check("…an exiled Forsworn leaves the conversation, and with one left there's nobody to talk to", !!A(g, F1.id, { a: "chat", v: "still here?" }).error && viewFor(s, F2.id, g.now).me.chat === undefined && X === F1);
}
// 13. from the paying customers' games (October 2026): the talk stops at four minutes; a knockout fills half its offer; a
// brutal quiz question's wrong answers cost nothing; one tap rates the game; a big table's votes are logged in full
// (the host told whose phone has gone quiet is the Worker's: qa/worker.mjs)
{
  const g = begin(21), s = g.s; roles(g, [3, 4, 5, 6]); A(g, g.dir, { a: "cont" });
  s.players.forEach((p, i) => (p.name = (p.name + " Longname").slice(0, 13) + String.fromCharCode(97 + i)));
  setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" });
  check(`21 players: four minutes of talk, not ten and a half (${(s.vote.talkEnd - g.now) / 1000}s)`, s.phase === "talk" && s.vote.talkEnd - g.now === 240000);
  const X = s.players[7]; vote(g, (p) => (p === X ? s.players[8] : X));
  const line = (s.log.find((x) => x.m.startsWith("Votes:")) || {}).m || "";
  check(`…and its votes are logged whole (${line.length} characters, every voter named)`, line.length > 300 && s.players.every((p) => line.includes(p.name + " →")), line.slice(-80));
}
{
  const g = begin(8), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" });
  check("8 players: thirty seconds each, four minutes", s.vote.talkEnd - g.now === 240000);
}
for (const key of ["rps", "oneleg"]) {
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  const r = playTrial(g, key), half = Math.round(s.trial.offer / 2 / 50) * 50;
  check(`${TRIALS[key].title} fills half its offer (${s.trial.points} of ${s.trial.offer}), not next to nothing`, !r && s.trial.stage === "done" && s.trial.points === half && s.pot === half);
}
{
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  setStep(g, { k: "trial", key: "quiz" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" });
  const F = [s.players[3].id, s.players[4].id]; let guard = 0;
  while (s.trial.stage !== "done" && guard++ < 3000) {
    const it = s.trial.item;
    if (it && it.stage === "open" && !Object.keys(it.inputs).length) for (const p of alive(s)) A(g, p.id, { a: "ans", v: F.includes(p.id) ? "wrong" : it.a });
    g.now += 1000; tick(s, g.now, ctx);
  }
  check(`Rapid Quiz: the Forsworn's wrong answers count on the easy and medium questions only (${s.trial.wrongF} of 30)`, s.trial.stage === "done" && s.trial.wrongF === 20);
}
{
  const g = begin(8), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  check("a rating only at the end", !!A(g, g.ids[2], { a: "rate", v: 5 }).error);
  A(g, g.dir, { a: "tool", v: "end" });
  check("…one tap each, 1 to 5, kept in the log and shown back to that phone", A(g, g.ids[2], { a: "rate", v: "4" }) === null && !!A(g, g.ids[2], { a: "rate", v: 5 }).error && !!A(g, g.ids[3], { a: "rate", v: 9 }).error
    && s.log[0].m === s.players[2].name + " rated the game 4 out of 5" && viewFor(s, g.ids[2], g.now).me.rated === 4 && viewFor(s, g.ids[3], g.now).me.rated === 0);
  // then one question (what they loved, or what to change), once each, kept with their rating and no name
  check("the question after the rating: not before rating", !!A(g, g.ids[3], { a: "comment", v: "lovely" }).error && !viewFor(s, g.ids[3], g.now).me.commented);
  const long = "<b>Loved</b> the\nnight\u0000\u2028 " + "x".repeat(400);
  check("…an answer is kept once, with the rating, cleaned and cut to " + NOTEMAX + " characters", A(g, g.ids[2], { a: "comment", v: long }) === null
    && s.notes[g.ids[2]].r === 4 && s.notes[g.ids[2]].t.startsWith("<b>Loved</b> the night x") && s.notes[g.ids[2]].t.length === NOTEMAX && !/[\n\u0000\u2028]/.test(s.notes[g.ids[2]].t) && s.notes[g.ids[2]].n === 8 && s.notes[g.ids[2]].at === g.now, s.notes);
  check("…a second answer is refused, and the phone is told it's done", !!A(g, g.ids[2], { a: "comment", v: "again" }).error && s.notes[g.ids[2]].t.startsWith("<b>") && viewFor(s, g.ids[2], g.now).me.commented === true);
  check("…the log says who answered, never what they typed; nobody's name is in the answer", !JSON.stringify(s.log).includes("Loved") && s.log[0].m === s.players[2].name + " answered the question after the rating" && !JSON.stringify(s.notes).includes(s.players[2].name));
  A(g, g.ids[3], { a: "rate", v: 2 });
  check("…Skip (nothing typed) counts as the answer, once", A(g, g.ids[3], { a: "comment", v: "" }) === null && s.notes[g.ids[3]].t === "" && s.notes[g.ids[3]].r === 2 && viewFor(s, g.ids[3], g.now).me.commented === true && !!A(g, g.ids[3], { a: "comment", v: "now I'll say" }).error);
  check("…nothing for the other phones or the TV", viewFor(s, g.ids[4], g.now).me.commented === undefined && !JSON.stringify(viewFor(s, null, g.now)).includes("Loved") && !JSON.stringify(viewFor(s, g.ids[4], g.now)).includes("Loved"));
  check("…and a new game starts unrated", A(g, g.dir, { a: "again" }) === null && !s.ratings && !s.notes);
}
// 13. from the owner: in a game against bots, most votes go one way, so the vote rarely ties
{
  let reckonings = 0, ties = 0, herd = 0, likelyItems = 0, likelyTies = 0, leak = false;
  for (let k = 0; k < 40; k++) {
    const g = begin(10), s = g.s; s.practice = true; for (const p of s.players.slice(1)) p.bot = true;
    s.steps = [{ k: "reckon" }]; s.stepAt = 0; A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "tool", v: "voteNow" });
    if (s.phase !== "vote") continue;
    run(g, 1000); reckonings++;
    leak = leak || JSON.stringify(viewFor(s, g.dir, g.now)).includes("lead") || JSON.stringify(viewFor(s, g.dir, g.now)).includes("alt\"");
    const c = {}; for (const tg of Object.values(s.vote.ballots)) c[tg] = (c[tg] || 0) + 1;
    if (Math.max(...Object.values(c)) >= 5) herd++;
    A(g, g.dir, { a: "ballot", v: alive(s).find((q) => q.id !== g.dir).id }); run(g, 1000);
    if (s.vote.tie || (s.reveal && s.reveal.byLot)) ties++;
  }
  check(`against nine bots, most of the votes go to one player (${herd} of ${reckonings} Reckonings)`, reckonings === 40 && herd >= 34, { herd, reckonings });
  check(`…so a Reckoning rarely ties (${ties} of ${reckonings})`, ties <= 4, { ties });
  check("…and no phone is told who the bots are leaning towards", !leak);
  for (let k = 0; k < 20; k++) {
    const g = begin(10), s = g.s; s.practice = true; for (const p of s.players.slice(1)) p.bot = true;
    setStep(g, { k: "trial", key: "likely" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" });
    for (let t = 0; t < 40 && s.phase === "trial" && s.trial.stage !== "done"; t++) {
      const it = s.trial.item;
      if (it && it.stage === "open" && !(g.dir in it.inputs)) A(g, g.dir, { a: "ans", v: alive(s).find((q) => q.id !== g.dir).id });
      if (it && it.stage === "reveal" && it.res && it.res !== it.seen) { it.seen = it.res; likelyItems++; if ((it.res.top || []).length > 1) likelyTies++; }
      g.now += 1000; tick(s, g.now, ctx);
    }
  }
  check(`Most Likely To against bots: few prompts tie (${likelyTies} of ${likelyItems})`, likelyItems >= 40 && likelyTies <= likelyItems * 0.15, { likelyItems, likelyTies });
}
// 14. from the owner: Higher or Lower's numbers are believable (a factor put the first iPhone in 2443, the BBC in 2744)
{
  const now = Date.UTC(2026, 10, 5), year = 2026, bad = [];
  for (const [q, ans] of ESTIMATE) {
    const a = +ans, isYear = /^Year\b/i.test(q);
    for (let k = 0; k < 60; k++) {
      const r = hiloRef(q, a, now, rnd);
      if (r === a) bad.push(["the answer itself", q, r]);
      else if (isYear && (r > year || Math.abs(r - a) > 40 || Math.abs(r - a) < 2)) bad.push(["a year too far, or to come", q, a, r]);
      else if (!isYear && (Number.isInteger(a) && Math.abs(a) < 10 ? Math.abs(r - a) > Math.max(3, Math.ceil(Math.abs(a) * 0.9)) : r / a < 0.5 || r / a > 1.9)) bad.push(["too far off", q, a, r]);
      else if (a < 0 && r < -273) bad.push(["below absolute zero", q, a, r]);
    }
  }
  check(`Higher or Lower: every question, sixty draws each, a believable number to call against (${ESTIMATE.length} questions)`, !bad.length, bad.slice(0, 5));
  const iphone = ESTIMATE.find(([q]) => /first iPhone/.test(q)), bbc = ESTIMATE.find(([q]) => /BBC/.test(q));
  const refs = (x) => Array.from({ length: 200 }, () => hiloRef(x[0], +x[1], now, rnd));
  check("…the first iPhone (2007) between 2002 and 2012, the BBC (" + (bbc ? bbc[1] : "?") + ") within 26 years and never to come",
    !!iphone && refs(iphone).every((r) => r >= 2002 && r <= 2012) && (!bbc || refs(bbc).every((r) => Math.abs(r - bbc[1]) <= 26 && r <= year)));
}
// 15. from simulating thousands of games (qa/modern-sim.mjs, November 2026): sixteen players get three Forsworn; the
// last call on a vote, Trust or Doubt and the night; the final's Trial offers everything the Purse still lacks
{
  check("sixteen players: three Forsworn, as fifteen; seventeen to twenty-two: four", [15, 16, 17, 22, 23].map(forswornFor).join() === "3,3,4,4,5");
  const g = begin(16); check("…and a game of sixteen deals three", g.s.players.filter((p) => p.role === "f").length === 3 && g.s.phase === "day");
}
{ // the Reckoning: two still to vote, the clock runs on; one, thirty seconds; the host's minute more holds; the vote counts
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "tool", v: "voteNow" });
  const L = alive(s), X = L[6], last = L[9];
  for (const p of L.slice(0, 8)) A(g, p.id, { a: "ballot", v: (p === X ? L[0] : X).id }); tick(s, g.now, ctx);
  check("the vote: two still to vote, and the two minutes run on", s.phase === "vote" && s.vote.voteEnd - g.now === 120000);
  A(g, L[8].id, { a: "ballot", v: X.id }); run(g, 500);
  const left = s.vote.voteEnd - g.now;
  check(`…one left: the last call, thirty seconds (${left / 1000}s), on every phone's clock`, s.phase === "vote" && left === 30000 && viewFor(s, last.id, g.now).vote.voteEnd === s.vote.voteEnd && viewFor(s, null, g.now).vote.voteEnd === s.vote.voteEnd);
  A(g, g.dir, { a: "tool", v: "more" }); run(g, 2000);
  check("…the host's minute more still holds after it", s.phase === "vote" && s.vote.voteEnd - g.now === 88000);
  A(g, last.id, { a: "ballot", v: X.id }); run(g, 500);
  check("…and the last vote counts", s.phase === "reveal" && s.reveal.id === X.id && s.stats.votes[s.stats.votes.length - 1].ballots[last.id] === X.id);
}
{ // a slow last voter: the vote closes thirty seconds after the last but one, without them
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "tool", v: "voteNow" });
  const L = alive(s), X = L[6]; run(g, 20000);
  for (const p of L.slice(0, 9)) A(g, p.id, { a: "ballot", v: (p === X ? L[0] : X).id }); run(g, 29500);
  check("a slow last voter: still open at twenty-nine and a half seconds", s.phase === "vote");
  run(g, 1000);
  check("…closed at thirty, a minute and a half before the old clock, without them", s.phase === "reveal" && s.reveal.id === X.id && !(L[9].id in s.stats.votes[s.stats.votes.length - 1].ballots));
}
{ // a tie's revote has its own last call; the Crown laid down during one gives its voters time to vote again
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  setStep(g, { k: "reckon" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "tool", v: "voteNow" });
  const L = alive(s), x = L[5], y = L[6];
  for (const p of L) A(g, p.id, { a: "ballot", v: (L.indexOf(p) % 2 ? y : x).id }); run(g, 500);
  check("a five-five tie: a revote of ninety seconds", s.phase === "vote" && s.vote.revote && s.vote.revote.length === 2 && s.vote.voteEnd - g.now === 90000 && !s.vote.lastCall);
  for (const p of L.slice(0, 9)) A(g, p.id, { a: "ballot", v: (p === x ? y : x).id }); run(g, 500);
  check("…its own last call", s.phase === "vote" && s.vote.voteEnd - g.now === 30000);
  const h = begin(10), t = h.s; roles(h, [3, 4]); A(h, h.dir, { a: "cont" });
  const M = alive(t), Z = M[2], W = M[7]; t.crown = { id: Z.id, used: false, round: t.round };
  setStep(h, { k: "reckon" }); A(h, h.dir, { a: "next" }); A(h, h.dir, { a: "tool", v: "voteNow" });
  for (const p of M.slice(0, 9)) A(h, p.id, { a: "ballot", v: (p === Z ? W : Z).id }); run(h, 25000);
  check("the Crown's holder, most voted for, with five seconds of the last call left", t.phase === "vote" && t.vote.voteEnd - h.now === 5500);
  A(h, Z.id, { a: "crown" });
  check("…lays it down: their voters have thirty seconds again", t.phase === "vote" && t.vote.immune === Z.id && t.vote.voteEnd - h.now === 30000 && !t.vote.lastCall && Object.keys(t.vote.ballots).length === 1);
  for (const p of M.filter((q) => q !== Z && q !== W)) A(h, p.id, { a: "ballot", v: W.id }); run(h, 500); // (all but W)
  check("…and when one is left again, the last call again", t.phase === "vote" && t.vote.voteEnd - h.now <= 30000 && t.vote.lastCall);
}
{ // Trust or Doubt: three of four in, the last has thirty seconds
  const g = begin(8), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" });
  for (const p of s.players.slice(4)) p.alive = false; s.final = true; s.phase = "trust"; s.trust = { votes: {}, end: g.now + 120000 };
  for (const p of alive(s).slice(0, 3)) A(g, p.id, { a: "trust", v: "trust" }); run(g, 500);
  check("Trust or Doubt: three of four chosen, the last call", s.phase === "trust" && !s.trust.result && s.trust.end - g.now === 30000 && viewFor(s, null, g.now).trust.end === s.trust.end);
  run(g, 30000);
  check("…then it's settled without them (no answer is a doubt)", s.trust.result === "doubt" && s.trust.count === 1);
}
{ // the night: while the Forsworn disagree the clock runs on; once they agree, the last of the Loyal to tap has thirty seconds
  const g = begin(10), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" }); exile(g, 6); run(g, 6000); A(g, g.dir, { a: "cont" });
  const F = alive(s).filter((p) => p.role === "f"), Lo = alive(s).filter((p) => p.role !== "f");
  for (const p of Lo.slice(0, -1)) A(g, p.id, { a: "sleep" });
  A(g, F[0].id, { a: "pick", v: Lo[0].id }); A(g, F[1].id, { a: "pick", v: Lo[1].id }); run(g, 500);
  check("the night: the Forsworn split, one of the Loyal still to tap: the two minutes run on", s.phase === "night" && s.night.end - g.now > 100000 && !s.night.lastCall);
  A(g, F[1].id, { a: "pick", v: Lo[0].id }); run(g, 500);
  check("…they agree: the last of the Loyal has thirty seconds (a buzz at ten, on their phone)", s.phase === "night" && s.night.end - g.now === 30000);
  run(g, 30500);
  check("…then dawn, with the Forsworn's choice", s.phase === "dawn" && s.dawn.victims.join() === Lo[0].id);
  const h = begin(10), t = h.s; roles(h, [3, 4]); A(h, h.dir, { a: "cont" }); exile(h, 6); run(h, 6000); A(h, h.dir, { a: "cont" });
  const G = alive(t).filter((p) => p.role === "f"), Lh = alive(t).filter((p) => p.role !== "f");
  for (const p of Lh) A(h, p.id, { a: "sleep" }); A(h, G[0].id, { a: "pick", v: Lh[0].id }); run(h, 500);
  check("…but the Forsworn are never hurried: one has chosen, the other hasn't, and the clock runs on", t.phase === "night" && t.night.end - h.now > 100000);
}
{ // the Purse: before the final a Trial offers a share of what's left; the final's offers it all, and a perfect final fills it
  const g = begin(8), s = g.s; roles(g, [3, 4]); A(g, g.dir, { a: "cont" }); s.pot = 1300;
  setStep(g, { k: "trial", key: "quiz" }); A(g, g.dir, { a: "next" }); const before = s.trial.offer;
  A(g, g.dir, { a: "tool", v: "endTrial" }); A(g, g.dir, { a: "cont" });
  check(`before the final, a Trial offers a share of the 700 still to win (${before})`, before > 0 && before < 700);
  for (const p of s.players.slice(5)) p.alive = false; s.final = true; s.pot = 1300;
  setStep(g, { k: "trial", key: "quiz" }); A(g, g.dir, { a: "next" });
  check(`the final's Trial offers all 700 (${s.trial.offer})`, s.trial.offer === 700 && viewFor(s, null, g.now).trial.offer === 700);
  A(g, g.dir, { a: "cont" }); let guard = 0;
  while (s.trial.stage !== "done" && guard++ < 500) { const it = s.trial.item; if (it && it.stage === "open") for (const p of alive(s)) A(g, p.id, { a: "ans", v: it.a }); g.now += 1000; tick(s, g.now, ctx); }
  check(`…and a perfect final fills the Purse (${s.pot} of 2000)`, s.trial.stage === "done" && s.trial.points === 700 && s.pot === 2000);
}
{
  // Longest Word: a word can be changed until time's up, so everyone having sent one doesn't end it early
  const g = begin(10), s = g.s;
  setStep(g, { k: "trial", key: "countdown" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" });
  const it = s.trial.item, L = [].concat(it.letters).join("");
  for (const p of alive(s)) A(g, p.id, { a: "ans", v: L.slice(0, 3) });
  run(g, 3000);
  check("Longest Word: everyone has sent a word, and it's still open", s.trial.item === it && it.stage === "open", it.stage);
  const p = alive(s)[1];
  check("…a word can still be changed", A(g, p.id, { a: "ans", v: L.slice(0, 5) }) === null && it.inputs[p.id].v === L.slice(0, 5));
  run(g, it.end - g.now + 1000);
  check("…and it ends when time's up", it.stage === "reveal" || s.trial.item !== it, it.stage);
}
{
  // December: the Christmas Quiz (the App Store's in-app event) — all fifteen questions, and Most Likely To's prompts, festive
  const g = begin(10), s = g.s; g.now = Date.UTC(2026, 11, 5, 20);
  const xq = new Set([...XMAS_E, ...XMAS_M, ...XMAS_H].map((q) => q[0])), asked = [];
  setStep(g, { k: "trial", key: "quiz" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" });
  for (let guard = 0; s.trial.stage !== "done" && guard < 3000; guard++) { const it = s.trial.item; if (it && it.stage === "open" && !asked.includes(it.q)) asked.push(it.q); answerAll(g); g.now += 1000; tick(s, g.now, ctx); }
  check(`Christmas Quiz: in December all fifteen questions are Christmas ones (${asked.filter((q) => xq.has(q)).length} of ${asked.length})`, asked.length === 15 && asked.every((q) => xq.has(q)), asked.filter((q) => !xq.has(q)));
  A(g, g.dir, { a: "cont" }); const lq = [];
  setStep(g, { k: "trial", key: "likely" }); A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "cont" });
  for (let guard = 0; s.trial.stage !== "done" && guard < 3000; guard++) { const it = s.trial.item; if (it && it.stage === "open" && !lq.includes(it.q)) lq.push(it.q); answerAll(g); g.now += 1000; tick(s, g.now, ctx); }
  check("…and Most Likely To's prompts are Christmas ones", lq.length === 5 && lq.every((q) => XMAS_LIKELY.includes(q)), lq);
  const h = begin(10), hs = h.s, plain = [];
  setStep(h, { k: "trial", key: "quiz" }); A(h, h.dir, { a: "next" }); A(h, h.dir, { a: "cont" });
  for (let guard = 0; hs.trial.stage !== "done" && guard < 3000; guard++) { const it = hs.trial.item; if (it && it.stage === "open" && !plain.includes(it.q)) plain.push(it.q); answerAll(h); h.now += 1000; tick(hs, h.now, ctx); }
  check("…and out of December, none are", plain.length === 15 && !plain.some((q) => xq.has(q)));
  const all = [...XMAS_E, ...XMAS_M, ...XMAS_H];
  check(`…every Christmas answer is marked right as written (${all.length} questions, no repeats)`, all.every(([, a]) => marks(a, a)) && xq.size === all.length && new Set(XMAS_LIKELY).size === XMAS_LIKELY.length && XMAS_LIKELY.every((q) => /^Most likely to /.test(q)));
  check("…and as people would type them", marks("kermit", "Kermit the Frog") && marks("dickens", "Charles Dickens") && marks("10", "Ten") && marks("nakatomi", "Nakatomi Plaza") && marks("george v", "George V") && marks("pear tree", "A pear tree"));
}

// Recruiting (a twist): the Whisper and the Last Offer. Each trigger, the answers, Sanctuary, the dawn, and what each
// phone and the TV may see.
{
  // the triggers are tested at the owner's design (max 2, ratio 3, loneLoyal 4, the early trigger from three dealt); the
  // shipped numbers (the early trigger from two dealt as well) are tested at the end
  const SHIP = { ...RECRUIT }; Object.assign(RECRUIT, { max: 2, earlyFrom: 3, early: 0.5, ratio: 3, loneLoyal: 4, loneRounds: 2 });
  const F = (s) => alive(s).filter((p) => p.role === "f"), L = (s) => alive(s).filter((p) => p.role !== "f");
  // the table votes someone out at the Reckoning, the role is shown, and the host moves on (to the night)
  const exile = (g, who) => {
    const s = g.s; s.phase = "day"; s.steps = [{ k: "reckon" }]; s.stepAt = 0; A(g, g.dir, { a: "next" }); A(g, g.dir, { a: "tool", v: "voteNow" });
    for (const p of alive(s)) A(g, p.id, { a: "ballot", v: p.id === who ? alive(s).find((q) => q.id !== who).id : who });
    run(g, 7000); A(g, g.dir, { a: "cont" });
  };
  // the Forsworn all choose `target`; everyone else taps a name (the chosen player too, unless `noTap`)
  const choose = (g, target, noTap) => { const s = g.s; for (const p of F(s)) A(g, p.id, { a: "pick", v: target }); for (const p of L(s)) if (!(noTap && p.id === target)) A(g, p.id, { a: "sleep" }); run(g, 1000); };
  const dawnOn = (g) => { A(g, g.dir, { a: "cont" }); run(g, 500); }; // reveal the night
  const morning = (g) => { run(g, 60000); A(g, g.dir, { a: "cont" }); }; // on to the next round
  const fresh = (n, opts) => { const g = begin(n, opts); return g; };
  const shapeOf = (v) => JSON.stringify(v, (k, x) => (["now", "ver", "end", "tag"].includes(k) ? undefined : x));
  const SECRET = /convert|bargain|"offer"|"recruit"|Whisper|Last Offer/;
  // the nights from here on, to the final, are all ordinary poisonings
  const recruitNone = (g) => { const s = g.s; let ok = true; for (let i = 0; i < 8 && !s.final && s.phase !== "end"; i++) { dawnOn(g); morning(g); if (s.final) break; exile(g, (F(s).length > 1 ? F(s) : L(s))[0].id); if (s.phase !== "night") break; ok = ok && !s.night.mode; choose(g, L(s)[0].id); run(g, 1000); } return ok; };

  // early: dealt 3 at 12, one exiled in round 1 → 2 left with 9 Loyal: a Whisper tonight
  {
    const g = fresh(12), s = g.s;
    check("recruiting: twelve are dealt three Forsworn, and the game remembers it", s.recruit && s.recruit.dealt === 3 && F(s).length === 3);
    const quiet = viewFor(s, L(s)[0].id, g.now);
    exile(g, F(s)[0].id);
    check("early: three Forsworn fall to two in round one, with nine Loyal: tonight is a Whisper", s.phase === "night" && s.night.mode === "convert" && s.recruit.early === 1, { phase: s.phase, night: s.night, rc: s.recruit });
    // what everyone else sees: nothing different
    const tvN = viewFor(s, null, g.now), loy = L(s), [t, other] = [loy[0], loy[1]];
    check("…the TV's night says nothing about it", !SECRET.test(JSON.stringify(tvN)) && tvN.night.kills === s.night.kills && !tvN.night.mode);
    check("…the Forsworn are told it's a Whisper, and choose one name", viewFor(s, F(s)[0].id, g.now).me.recruit.mode === "convert" && viewFor(s, F(s)[0].id, g.now).night.kills === 1);
    choose(g, t.id, true);
    check("…once the Forsworn agree, the offer goes to the chosen player's phone, with time to answer", s.night.target === t.id && s.night.end - g.now >= RECRUIT.answer - 1000);
    const vt = viewFor(s, t.id, g.now), vo = viewFor(s, other.id, g.now), vo2 = viewFor(s, loy[2].id, g.now);
    check("…only their phone carries it", vt.me.offer && vt.me.offer.mode === "convert" && !vt.me.offer.answer && !vo.me.offer && !SECRET.test(JSON.stringify(vo)) && !SECRET.test(JSON.stringify(tvN)));
    check("…two other Loyal phones look exactly alike", shapeOf({ ...vo, me: { ...vo.me, id: 0, name: 0 } }) === shapeOf({ ...vo2, me: { ...vo2.me, id: 0, name: 0 } }));
    check("…the chosen player's night isn't done until they answer", vt.night.done === false && !s.dawn);
    check("…the Forsworn can't change their choice once it has gone", !!A(g, F(s)[0].id, { a: "pick", v: other.id }).error && s.night.target === t.id);
    check("…nobody else can answer it", !!A(g, other.id, { a: "offer", v: "accept" }).error);
    check("…they accept", A(g, t.id, { a: "offer", v: "accept" }) === null && !!A(g, t.id, { a: "offer", v: "refuse" }).error);
    check("…the Forsworn are told at once", viewFor(s, F(s)[0].id, g.now).me.recruit.answer === "accept" && viewFor(s, F(s)[0].id, g.now).me.recruit.target === t.name);
    check("…but they stay Loyal until the night ends, so their screen stays ordinary", t.role === "l" && viewFor(s, t.id, g.now).me.role === "l");
    run(g, 1000);
    check("…the night ends once everyone is done; nobody is poisoned", s.phase === "dawn" && !s.dawn.victims.length && s.players.every((p) => !p.dying));
    dawnOn(g);
    const d = viewFor(s, other.id, g.now).dawn, tvd = viewFor(s, null, g.now).dawn;
    check("…the dawn says only that nobody was poisoned (as a night Sanctuary held would)", d.victims.length === 0 && d.unsure === true && d.saved === 0 && tvd.unsure === true && !SECRET.test(JSON.stringify(viewFor(s, null, g.now))));
    check("…they're Forsworn now: three alive again", t.role === "f" && t.turned === 1 && F(s).length === 3 && s.recruit.n === 1);
    const vr = viewFor(s, t.id, g.now);
    check("…their phone shows the others, the night they joined and the Forsworn's chat", vr.me.role === "f" && vr.me.allies.length === 3 && vr.me.joined === 1 && Array.isArray(vr.me.chat));
    check("…and the others see them", viewFor(s, F(s).find((p) => p.id !== t.id).id, g.now).me.allies.some((a) => a.name === t.name && a.joined === 1));
    check("…the recruit can talk to the Forsworn", A(g, t.id, { a: "chat", v: "hello team" }) === null && viewFor(s, F(s).find((p) => p.id !== t.id).id, g.now).me.chat.some((x) => x[1] === "hello team"));
    check("…the log (the admin's only) has it", s.log.some((x) => /accepted the Whisper/.test(x.m)) && s.log.some((x) => /joined the Forsworn/.test(x.m)));
    morning(g); exile(g, other.id);
    check("…and the next night is an ordinary poisoning", s.phase === "night" && !s.night.mode);
    // the end: Forsworn everywhere it matters, and the Turncoat
    A(g, g.dir, { a: "tool", v: "end" });
    const end = viewFor(s, null, g.now);
    check("…at the end, the who-was-who marks the recruit, and they're a winner if the Forsworn win", end.players.find((p) => p.id === t.id).joined === 1 && end.players.find((p) => p.id === t.id).role === "f" && s.result.winner === "forsworn" && s.result.to.includes(t.id));
    check("…The Turncoat goes to them", s.result.awards.some((a) => a.title === "The Turncoat" && a.id === t.id && /night 1/.test(a.why)) && s.result.awards.length <= 6, s.result.awards);
    check("…the views never showed the recruit's joining before the end", quiet.players.every((p) => p.joined === undefined));
  }
  // a refusal, then the Last Offer
  {
    const g = fresh(12), s = g.s; exile(g, F(s)[0].id);
    const t = L(s)[2]; choose(g, t.id);
    check("refusal: they refuse the Whisper", A(g, t.id, { a: "offer", v: "refuse" }) === null);
    check("…the Forsworn are told they refused", viewFor(s, F(s)[0].id, g.now).me.recruit.answer === "refuse");
    run(g, 1000);
    check("…they stay Loyal, nobody dies, and a Last Offer is due", s.phase === "dawn" && t.role === "l" && !s.dawn.victims.length && s.recruit.next === "bargain" && (t.refused || []).length === 1);
    dawnOn(g); morning(g); exile(g, L(s)[0].id);
    check("…the next night is the Last Offer", s.phase === "night" && s.night.mode === "bargain" && viewFor(s, F(s)[0].id, g.now).me.recruit.mode === "bargain");
    check("…and its TV and Loyal phones still look like any night", !SECRET.test(JSON.stringify(viewFor(s, null, g.now))) && !SECRET.test(JSON.stringify(viewFor(s, L(s)[0].id, g.now))));
    const u = L(s)[1]; choose(g, u.id);
    check("…the Last Offer reaches its player", viewFor(s, u.id, g.now).me.offer.mode === "bargain");
    A(g, u.id, { a: "offer", v: "refuse" }); run(g, 1000);
    check("…refused: poisoned at dawn as one of the Loyal", s.phase === "dawn" && s.dawn.victims[0] === u.id && u.role === "l");
    dawnOn(g);
    check("…the dawn names them like any victim", viewFor(s, null, g.now).dawn.victims[0] === u.name && !viewFor(s, null, g.now).dawn.unsure);
    morning(g); exile(g, L(s)[0].id);
    check("…then back to poisonings", s.phase === "night" && !s.night.mode && s.recruit.next === null);
    A(g, g.dir, { a: "tool", v: "end" });
    check("…Couldn’t Be Bought goes to a refuser", s.result.awards.some((a) => a.title === "Couldn’t Be Bought" && [t.id, u.id].includes(a.id)), s.result.awards);
  }
  // no answer counts as no; a Last Offer accepted; Sanctuary saves a refuser of the Last Offer
  {
    const g = fresh(12), s = g.s; exile(g, F(s)[0].id);
    const t = L(s)[0]; choose(g, t.id, true); run(g, s.night.end - g.now + 1000);
    check("no answer: the clock runs out, and it counts as refused", s.phase === "dawn" && t.role === "l" && s.recruit.next === "bargain" && s.recruit.offers[0].answer === null);
    dawnOn(g); morning(g); exile(g, L(s).find((p) => p.id !== t.id).id);
    const u = L(s)[3]; choose(g, u.id); A(g, u.id, { a: "offer", v: "accept" }); run(g, 1000);
    check("Last Offer accepted: they join, and nobody dies", s.phase === "dawn" && u.role === "f" && !s.dawn.victims.length && s.recruit.n === 1);
    const h = fresh(12), hs = h.s; exile(h, F(hs)[0].id);
    const a = L(hs)[0]; choose(h, a.id); A(h, a.id, { a: "offer", v: "refuse" }); run(h, 1000); dawnOn(h); morning(h);
    exile(h, L(hs).find((p) => p.id !== a.id).id);
    const b = L(hs)[1]; b.shield = { round: hs.round, secret: true };
    check("Sanctuary: the Forsworn may still choose its holder for the Last Offer", A(h, F(hs)[0].id, { a: "pick", v: b.id }) === null);
    choose(h, b.id);
    check("…whose phone tells them Sanctuary protects them if they refuse", viewFor(hs, b.id, h.now).me.offer.sanct === true);
    A(h, b.id, { a: "offer", v: "refuse" }); run(h, 1000);
    check("…refused with Sanctuary: nobody dies (Classic's rule)", hs.phase === "dawn" && !hs.dawn.victims.length && hs.dawn.saved === 1 && b.alive && b.role === "l");
    dawnOn(h);
    check("…and the dawn doesn't say whether Sanctuary held", viewFor(hs, null, h.now).dawn.saved === 0 && viewFor(hs, null, h.now).dawn.unsure === true);
  }
  // late: 3 → 2 in the second half gives no offer, and that trigger is spent
  {
    const g = fresh(12), s = g.s; s.round = Math.ceil(s.total / 2) + 1; exile(g, F(s)[0].id);
    check(`late: three fall to two in round ${s.round} of ${s.total}: no Whisper`, s.phase === "night" && !s.night.mode && s.recruit.early === s.round);
  }
  // too few Loyal for the early trigger (fewer than three for each Forsworn)
  {
    const g = fresh(12), s = g.s; for (const p of L(s).slice(0, 4)) p.alive = false; exile(g, F(s)[0].id);
    check(`early, but only ${L(s).length} Loyal for ${F(s).length} Forsworn: no Whisper`, s.phase === "night" && !s.night.mode);
  }
  // down to one: dealt 2 at 10, one exiled → one left, eight Loyal, rounds to go
  {
    const g = fresh(10), s = g.s; exile(g, F(s)[0].id);
    check("down to one: a lone Forsworn with eight Loyal and rounds to go: a Whisper", s.phase === "night" && s.night.mode === "convert" && s.recruit.lone === 1, s.recruit);
    choose(g, L(s)[0].id); A(g, L(s)[0].id, { a: "offer", v: "accept" }); run(g, 1000);
    check("…accepted: two Forsworn alive, and their chat opens", F(s).length === 2 && viewFor(s, F(s)[0].id, g.now).me.chat !== undefined);
  }
  // near the end: one Forsworn, but too few rounds before the final
  {
    const g = fresh(10), s = g.s; for (const p of L(s).slice(0, 3)) p.alive = false; exile(g, F(s)[0].id);
    check(`near the end: one Forsworn, ${L(s).length} Loyal, ${alive(s).length} alive: no Whisper`, s.phase === "night" && !s.night.mode && s.recruit.lone != null);
  }
  // twists off: never
  {
    const g = fresh(12, { twists: false }), s = g.s; exile(g, F(s)[0].id);
    check("twists off: no Whisper", s.phase === "night" && !s.night.mode);
    const h = fresh(10, { twists: false }); exile(h, F(h.s)[0].id);
    check("…nor for a lone Forsworn", h.s.phase === "night" && !h.s.night.mode);
  }
  // an app Table (opts.recruit false, until the app can show it): never; an older saved game (no such option): as usual
  {
    const g = fresh(12, { recruit: false }), s = g.s; exile(g, F(s)[0].id);
    check("app Tables: recruiting switched off (opts.recruit false): no Whisper", s.phase === "night" && !s.night.mode);
    const h = fresh(12), hs = h.s; delete hs.opts.recruit; exile(h, F(hs)[0].id);
    check("…a game saved before the option existed recruits as usual", hs.phase === "night" && hs.night.mode === "convert");
    const k = fresh(12, { recruit: false }); A(k, k.dir, { a: "tool", v: "end" }); A(k, k.dir, { a: "again" });
    check("…and playing again keeps the switch", k.s.opts.recruit === false);
  }
  // the cap: two recruits a game at most
  {
    const g = fresh(10), s = g.s; s.recruit.n = RECRUIT.max; exile(g, F(s)[0].id);
    check(`the cap: after ${RECRUIT.max} recruits, no more offers`, s.phase === "night" && !s.night.mode);
    const h = fresh(16), hs = h.s; exile(h, F(hs)[0].id); // 3 → 2 at 16
    for (let k = 0; k < 2 && hs.night && hs.night.mode; k++) {
      const t = L(hs)[0]; choose(h, t.id); A(h, t.id, { a: "offer", v: "accept" }); run(h, 1000); dawnOn(h); morning(h);
      while (F(hs).length > 1) { exile(h, F(hs)[0].id); if (hs.phase === "night" && hs.night.mode) break; if (hs.phase === "night") { choose(h, L(hs)[0].id); run(h, 1000); dawnOn(h); morning(h); } }
    }
    check("…a game can have two (one for each trigger)", hs.recruit.n === 2 && hs.players.filter((p) => p.turned).length === 2, hs.recruit);
  }
  // the Forsworn don't agree in time: a Whisper reaches nobody
  {
    const g = fresh(12), s = g.s; exile(g, F(s)[0].id);
    const [a, b] = F(s); A(g, a.id, { a: "pick", v: L(s)[0].id }); A(g, b.id, { a: "pick", v: L(s)[1].id }); run(g, 125000);
    check("split Forsworn: the Whisper reaches nobody, and no Last Offer follows", s.phase === "dawn" && !s.dawn.victims.length && s.recruit.next === null && !s.recruit.offers.length);
  }
  // bots: the chosen bot answers by itself
  {
    const g = fresh(12), s = g.s; s.test = true; for (const p of s.players) p.bot = true; // (a test game's bots, the host's seat too)
    exile(g, F(s)[0].id);
    const was = s.phase === "night" && s.night.mode;
    run(g, 20000);
    check("bots: they choose a target and the chosen bot answers", was === "convert" && s.recruit.offers.length === 1 && ["accept", "refuse"].includes(s.recruit.offers[0].answer), s.recruit);
  }
  // play again: nobody stays recruited
  {
    const g = fresh(10), s = g.s; exile(g, F(s)[0].id); const t = L(s)[0]; choose(g, t.id); A(g, t.id, { a: "offer", v: "accept" }); run(g, 1000);
    A(g, g.dir, { a: "tool", v: "end" }); A(g, g.dir, { a: "again" });
    check("play again: the recruit's mark is cleared", s.players.every((p) => !p.turned && !p.refused) && !s.recruit);
  }
  // safe deploys: a chosen player whose phone can't show the offer (an old page, or an app before 1.6): the night stays
  // an ordinary poisoning, the Forsworn are told why and choose again, and the Whisper is still owed for a later night
  {
    const g = fresh(12), s = g.s, P = (id) => s.players.find((p) => p.id === id);
    check("canShow: a player with no report (the engine alone, a bot) can be shown anything", canShow(s, L(s)[0].id, "offer") && canShow(s, L(s)[0].id, "no-such-thing"));
    const pl = L(s)[0], cs = (cl) => { pl.cl = cl; return canShow(s, pl.id, "offer"); };
    check("canShow: a page from the offer's build on, yes; an older page, or one that reported no build, no", cs({ b: NEEDS.offer.page }) && cs({ b: "20991231235959" }) && !cs({ b: "20261129235959" }) && !cs({ b: "" }) && !cs({ b: "junk" }));
    check("canShow: the app from 1.6, yes; 1.5, 1.10's elder 1.5.9, or a version not yet known, no", cs({ a: "1.6" }) && cs({ a: "1.6.1" }) && cs({ a: "1.10" }) && cs({ a: "2" }) && !cs({ a: "1.5" }) && !cs({ a: "1.5.9" }) && !cs({ a: "" }));
    delete pl.cl;
    exile(g, F(s)[0].id);
    const t = L(s)[1]; t.cl = { b: "20261101000000" }; const ok = L(s)[2]; ok.cl = { b: NEEDS.offer.page };
    check("old page: tonight is a Whisper", s.phase === "night" && s.night.mode === "convert");
    const due0 = s.recruit.due; for (const p of F(s)) A(g, p.id, { a: "pick", v: t.id }); run(g, 500);
    const vf = viewFor(s, F(s)[0].id, g.now);
    check("…the Forsworn choose a player whose phone is on an old page: no offer goes; it's an ordinary night now", !s.night.mode && !s.night.target && !viewFor(s, t.id, g.now).me.offer && Object.keys(s.night.picks).length === 0, s.night);
    check("…the Forsworn's phones say why, and ask who to poison", vf.me.fell === t.name && !vf.me.recruit && vf.night.kills === s.night.kills && vf.night.done === false);
    check("…every other phone, and the TV, still look like any night", !SECRET.test(JSON.stringify(viewFor(s, null, g.now))) && !viewFor(s, L(s)[0].id, g.now).me.fell && !SECRET.test(JSON.stringify(viewFor(s, t.id, g.now))));
    check("…the Whisper is still owed, and the log says what happened", s.recruit.due === due0 + 1 && s.log.some((x) => /can’t show the Whisper/.test(x.m)) && s.night.end - g.now >= RECRUIT.answer - 1000);
    choose(g, t.id);
    check("…their choice is poisoned at dawn, as on any night", s.phase === "dawn" && s.dawn.victims.includes(t.id) && !s.recruit.offers.length);
    dawnOn(g); morning(g); exile(g, L(s).find((p) => p.id !== ok.id).id);
    check("…the next night, the Whisper comes again", s.phase === "night" && s.night.mode === "convert");
    choose(g, ok.id, true);
    check("…and reaches a player whose page can show it", s.night.target === ok.id && viewFor(s, ok.id, g.now).me.offer.mode === "convert");
  }
  // an app below 1.6: the same, and a Last Offer stays next
  {
    const g = fresh(12), s = g.s; exile(g, F(s)[0].id);
    const t = L(s)[2]; choose(g, t.id); A(g, t.id, { a: "offer", v: "refuse" }); run(g, 1000); dawnOn(g); morning(g); exile(g, L(s)[0].id);
    const u = L(s)[0]; u.cl = { a: "1.5" };
    check("app 1.5: the Last Offer night", s.phase === "night" && s.night.mode === "bargain");
    for (const p of F(s)) A(g, p.id, { a: "pick", v: u.id }); run(g, 500);
    check("…chosen on an app below 1.6: an ordinary night, and the Last Offer stays next", !s.night.mode && s.recruit.next === "bargain" && viewFor(s, F(s)[0].id, g.now).me.fell === u.name);
    u.cl = { a: "1.6" }; choose(g, L(s)[1].id); dawnOn(g); morning(g); exile(g, L(s).find((p) => p.id !== u.id).id);
    if (s.phase === "night") { check("…the next night is the Last Offer again", s.night.mode === "bargain"); choose(g, u.id, true); check("…and an app on 1.6 is shown it", viewFor(s, u.id, g.now).me.offer && viewFor(s, u.id, g.now).me.offer.mode === "bargain"); }
  }
  // the shipped constants
  Object.assign(RECRUIT, SHIP);
  {
    check(`shipped: the owner's design, with the early trigger from two dealt (${JSON.stringify(RECRUIT)})`, RECRUIT.max === 2 && RECRUIT.ratio === 3 && RECRUIT.loneLoyal === 4 && RECRUIT.loneRounds === 2 && RECRUIT.earlyFrom === 2);
    const g = fresh(12); exile(g, F(g.s)[0].id);
    check("…at 12, three falling to two in round one: a Whisper", g.s.phase === "night" && g.s.night.mode === "convert");
    const k = fresh(10), ks = k.s; exile(k, F(ks)[0].id);
    check("…at 10, two falling to one in round one fires both triggers: a Whisper, with a second owed", ks.phase === "night" && ks.night.mode === "convert" && ks.recruit.early === 1 && ks.recruit.lone === 1 && ks.recruit.due === 1);
    const t = L(ks)[0]; choose(k, t.id); A(k, t.id, { a: "offer", v: "refuse" }); run(k, 1000); dawnOn(k); morning(k); exile(k, L(ks)[0].id);
    check("…refused: the Last Offer comes first", ks.phase === "night" && ks.night.mode === "bargain");
    const u = L(ks)[0]; choose(k, u.id); A(k, u.id, { a: "offer", v: "accept" }); run(k, 1000); dawnOn(k); morning(k);
    if (!ks.final) { exile(k, L(ks)[0].id); check("…then the owed Whisper", ks.phase !== "night" || ks.night.mode === "convert"); }
    const m = fresh(8); exile(m, F(m.s)[0].id);
    check("…at 8, a lone Forsworn in round one with six Loyal: a Whisper", m.s.phase === "night" && m.s.night.mode === "convert");
  }
}
check("quiz marking: 'six' = 6, a small slip, a surname", marks("six", "6") && marks("canbera", "Canberra") && marks("da vinci", "Leonardo da Vinci") && !marks("paris", "Rome") && !marks("", "x"));
console.log("RESULT: " + (fails ? "FAILED " + fails : "CLEAN")); process.exit(fails ? 1 : 0);
