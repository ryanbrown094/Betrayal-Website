// The Betrayal — Modern. Everyone plays on their own phone: the server runs the game, deals the roles, collects every
// answer, vote and night choice, moves on by itself when everyone has answered or a clock runs out, and sends each phone
// only what that player may see. The room's creator is the director (the host): a player whose phone also moves the
// evening on (Trials, breaks, the Reckoning, dawn) and is shown no more secrets than anyone else's.
//
// Everything here is pure: (state, input, now) → state. The Durable Object (index.js) stores the state, calls tick()
// on every request so clocks move on, and answers each phone with viewFor().
import { QUIZ_E, QUIZ_M, QUIZ_H, LIKELY, ESTIMATE, MEMSETS, CHARADES, SONGS, SNAPSYM, PICTIONARY, COLORS, XMAS_E, XMAS_M, XMAS_H, XMAS_LIKELY } from "./content.gen.js";

// the default prize: chocolate coins, one for every 100 points the winners take from the Purse (coinsOf)
export const PRIZE0 = "chocolate coins";
const coinsOf = (prize, won) => (prize === PRIZE0 ? Math.floor(won / 100) : null);
export const MINP = 8, MAXP = 24, NAMEMAX = 14;
const CHSYM = ["moon", "sun", "blade", "crown", "shield", "table", "chalice", "scroll", "hourglass", "scales", "raven", "ghost", "key", "skull", "candle", "eye", "handshake"];
const TOKCH = "abcdefghjkmnpqrstuvwxyz23456789";
export const newTok = () => { const b = new Uint8Array(24); if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(b); else for (let i = 0; i < 24; i++) b[i] = Math.floor(Math.random() * 256); return Array.from(b, (x) => TOKCH[x % 31]).join(""); };
const pick = (a, rnd) => a[Math.floor(rnd() * a.length)];
const shuffle = (a, rnd) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fifty = (n) => Math.round(n / 50) * 50;
const clip = (v, n) => String(v == null ? "" : v).slice(0, n);
// (sixteen get three: with four, and one exile a Reckoning until seventeen, the Forsworn won 38% of simulated games
// at 16, against 12% at 15 and 24% at 17; with three, 15%. qa/modern-sim.mjs)
export const forswornFor = (n) => (n <= 7 ? 1 : n <= 10 ? 2 : n <= 16 ? 3 : n <= 22 ? 4 : 5);
const exilesAt = (a) => (a > 16 ? 2 : 1);
// The final begins with five or fewer at the table; at 8 players, four or fewer, so the game has a second night (8 → 7
// → 6 → 5 → 4, where five would leave one poisoning a game). Set when the roles are dealt (s.finalAt); a game dealt
// before keeps five. roundsFor and killsAt take it, so nobody is poisoned below it.
export const finalFor = (n) => (n === 8 ? 4 : 5);
const finalAt = (s) => s.finalAt || 5;
const killsAt = (a, fin = 5) => Math.max(0, Math.min(a >= 20 ? 3 : a >= 12 ? 2 : 1, a - fin));
export function roundsFor(n, fin = finalFor(n)) { let a = n, r = 1; while (a > fin) { a -= Math.min(exilesAt(a), a - fin); if (a > fin) a -= killsAt(a, fin); r++; } return r; }

// ---------------------------------------------------------------------------------------------------------------
// The Trials, as they are played on phones. kind: how the phones take part. prize: whether the winner takes Sanctuary.
export const TRIALS = {
  quiz: { title: "Rapid Quiz", prize: true, rules: "Fifteen questions: five easy, five medium and five brutal. Type your answer on your phone before the clock runs out. Every right answer scores a point, and the fastest right answer scores one more." },
  estimate: { title: "Closest Guess", prize: true, rules: "Five questions, each with a number for an answer. Type your best guess on your phone. The closest guess scores two points, and the next closest scores one." },
  hilo: { title: "Higher or Lower", prize: true, rules: "Six questions, each shown with a number. Is the real answer higher or lower than that number? Tap your choice. Every right choice scores a point." },
  likely: { title: "Most Likely To", prize: false, rules: "The icebreaker, a warm-up to get everyone talking. There are five “Most likely to…” questions. For each one, tap the person you think it fits best, and everyone sees who the table chose. It’s just for fun: it doesn’t change the Purse, and nobody wins Sanctuary." },
  countdown: { title: "Longest Word", prize: true, rules: "Three rounds, each with twelve letters. Type the longest real word you can make from them. You can change it until time runs out. The longest word scores two points, and any other word of six letters or more scores one." },
  memory: { title: "Memory Wall", prize: true, rules: "Twelve words appear for twenty seconds, then disappear. Type as many as you can remember. Every one you get right scores a point. There are two rounds." },
  change: { title: "What Changed?", prize: true, rules: "Study the grid of twelve symbols. It disappears, then comes back with something different. Tap a symbol that changed or moved. The first right answer scores two points, and every other right answer scores one." },
  snap: { title: "Snap", prize: true, rules: "A new symbol appears every few seconds. When it’s the same as the one before, tap SNAP. The first person to tap on each match scores a point. A wrong tap loses you a point." },
  rps: { title: "Rock Paper Scissors Royale", prize: true, rules: "Everyone is paired up at random. Choose rock, paper or scissors on your phone. If you lose, you’re out, and if you draw, you both go through. The last one standing wins." },
  oneleg: { title: "One Leg", prize: true, rules: "Everyone stand up on one leg. If your other foot touches the floor, tap “I’m out” on your phone. The last one standing wins." },
  statue: { title: "The Statue", prize: true, ghosts: true, rules: "Everyone still in the game freezes like a statue. The Ghosts, the players already out, try to make the statues move or laugh. They can do anything except touch them. If you move, tap “I’m out”. The last statue standing wins." },
  charades: { title: "Screen Charades", prize: true, actor: 60, bank: "charades", rules: "One player at a time gets a secret word on their phone and acts it out without speaking. Everyone else shouts their guesses. When someone gets it, the actor taps their name, and both of them score a point." },
  hum: { title: "Hum It", prize: true, actor: 30, bank: "songs", rules: "One player at a time gets a secret song on their phone and hums it. Everyone else shouts their guesses. When someone names it, the hummer taps their name, and both of them score a point." },
  draw: { title: "Draw It", prize: true, actor: 60, bank: "draw", rules: "One player at a time gets a secret word on their phone and draws it, on paper, a board or in the air. When someone guesses it, the artist taps their name, and both of them score a point." },
  truths: { title: "Two Truths and a Lie", prize: true, rules: "Three players take a turn each. On your turn, tell everyone three things about yourself, and make one of them a lie. Everyone else votes on their phone for the lie. A right vote scores a point, and the teller scores a point for everyone they fool." },
};
// The iPhone app's free games (opts.content "base", worker/src/tiers.js) play these Trials and the first half of each
// question bank; everything else (the website's games, and the app's with a pass) plays them all.
export const BASE_TRIALS = ["likely", "quiz", "estimate", "hilo", "charades", "countdown", "oneleg", "truths"];
// the knockouts: the last one standing wins, so there's no score for the table as a whole
const KNOCKOUT = ["rps", "oneleg", "statue"];
const based = (s) => s.opts.content === "base";
// a practice game in the app (one person and the bots) leaves out the Trials that need people in the room
export const SOLO_OFF = ["charades", "hum", "draw", "truths", "oneleg", "statue"];
const reach = (s, bank) => (based(s) ? Math.ceil(bank.length / 2) : bank.length);
export const trialKeys = (s) => Object.keys(TRIALS).filter((k) => (!TRIALS[k].ghosts || ghosts(s).length) && (!based(s) || BASE_TRIALS.includes(k)) && (!s.practice || !SOLO_OFF.includes(k)));
// the Forsworn's chat, from the roles to the end: set phrases (one tap, at a glance) or a short typed message. Only the
// living Forsworn see it, and it's never logged.
export const WHISPERS = ["Agreed", "Not that one", "I’m under suspicion", "Vote with me tomorrow", "Stay quiet tomorrow", "Someone’s onto us"];
const WORDS = 140; // the most a last word, or a chat message, may run to
export const NOTEMAX = 280; // the most the answer to the question after the end's rating may run to
const chatting = (s, me) => me && me.alive && me.role === "f" && forsworn(s).length > 1 && !["lobby", "oath", "end"].includes(s.phase);
const chat = (s, pid, text, now) => { s.chat = (s.chat || []).concat([{ f: pid, m: clip(text, WORDS), t: now }]).slice(-200); };
const TEMPT = { title: "The Temptation", prize: false, rules: "Everyone chooses in secret: PURSE, for the table, or SELF, for yourself. If exactly one person chooses SELF, they get Sanctuary and the Purse grows. If nobody does, the Purse grows by double. If two or more do, nobody gets Sanctuary and the Purse shrinks." };

// ---------------------------------------------------------------------------------------------------------------
const alive = (s) => s.players.filter((p) => p.alive && !p.left);
const ghosts = (s) => s.players.filter((p) => !p.alive && !p.left);
const P = (s, id) => s.players.find((p) => p.id === id);
const forsworn = (s) => alive(s).filter((p) => p.role === "f");
// Recruiting (a twist): on some nights there's no poison. The Forsworn choose one of the Loyal, whose phone privately
// asks them to join. The Whisper (night.mode "convert") may be refused; after a refusal comes one Last Offer
// ("bargain"): join, or be poisoned at dawn. When it happens (recruitMode), each trigger at most once a game:
//   early: the Forsworn alive first drop to one below the number dealt (2 → 1 from `earlyFrom` 2; 3 → 2, 4 → 3, 5 → 4) early in the game (round ≤
//     `early` of s.total, rounded up: the first half), with at least `ratio` Loyal alive for every Forsworn;
//   lone: one Forsworn is left, with at least `loneLoyal` Loyal, and at least `loneRounds` rounds still to come before
//     the final.
// The recruiting night is the next night. A refused Whisper brings one Last Offer on the next night that can have one.
// At most `max` recruits a game. answer: the least time the chosen player gets to answer once the Forsworn agree.
// botYes: how often a bot accepts.
// The owner's design (max 2, ratio 3, loneLoyal 4, loneRounds 2), with the early trigger from two Forsworn dealt, not
// three (earlyFrom: at 8 to 10, losing one of two counts too, so a lone Forsworn there may get two Whispers). In
// qa/modern-sim.mjs (December 2026) the Forsworn then win 25% to 45% at every size from 8 to 24, the owner's target,
// where they won 8% to 20% without recruiting; from three dealt, 10 players won only 14%.
export const RECRUIT = { max: 2, earlyFrom: 2, early: 0.5, ratio: 3, loneLoyal: 4, loneRounds: 2, answer: 30000, botYes: 0.5 };
const OFFERS = { convert: "the Whisper", bargain: "the Last Offer" };
// Steps that need a player's phone to show something new (safe deploys, HANDOVER §4.5): a phone on an older page, or an
// older iPhone app, would leave that player unable to answer, so the game falls back to the old behaviour for them.
// page: the lowest page build (worker/public/build.txt, a UTC timestamp) that shows it; app: the lowest app version.
// index.js keeps on each player what their phone last reported (p.cl: {b: page build} or {a: app version}, "" if it
// said nothing, so a page from before builds were reported counts as old). A player with no report at all (the engine
// on its own, a bot) can always be shown it. To mark a new feature: add it here with the build that ships its screen
// (its date is enough: "YYYYMMDD000000" on the day it's deployed) and the app version that shows it ("99" until one does),
// and ask canShow(s, pid, "name") before the step starts, with the old behaviour when it says no.
export const NEEDS = { offer: { page: "20261130000000", app: "1.6" } };
const verAtLeast = (a, b) => { const x = String(a).split(".").map((n) => parseInt(n, 10) || 0), y = String(b).split(".").map((n) => parseInt(n, 10) || 0); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return true; };
export function canShow(s, pid, feature) {
  const p = P(s, pid), f = NEEDS[feature]; if (!p || !f || p.bot || !p.cl) return true;
  if ("a" in p.cl) return !!p.cl.a && verAtLeast(p.cl.a, f.app);
  return /^\d{14}$/.test(p.cl.b || "") && p.cl.b >= f.page;
}
// how many names the Forsworn choose tonight: one for an offer, otherwise the night's victims
const picksOf = (n) => (n.mode ? 1 : n.kills);
// a test game (a master-code room, with bots): every countdown is at most ten seconds
// a test game's clocks are ten seconds at most; a practice game's (one person and the bots) thirty
const T = (s, ms) => (s.test ? Math.min(ms, 10000) : s.practice ? Math.min(ms, 30000) : ms);
// (a vote or the night's picks at a big table names everyone, so those lines may run longer)
const say = (s, line, now, max) => { s.log = [{ t: now, m: clip(line, max || 300) }, ...(s.log || [])].slice(0, 300); };
// the log is the admin's record of the evening (never sent to a phone), so it names who decided what
const names = (s, ids) => ids.map((id) => (P(s, id) || {}).name).filter(Boolean).join(", ");

export function newGame(now, rnd, opts) {
  return {
    mode: "modern", v: 1, gid: Math.floor(rnd() * 1e9).toString(36), ver: 1, created: now, phase: "lobby", round: 0, final: false,
    opts: { shield: "secret", prize: PRIZE0, prizes: [], title: "The Betrayal", potCap: 2000, talkEach: 30, twists: true, courses: false, ...(opts || {}) },
    director: null, players: [], pot: 0, plan: [], planAt: 0, steps: [], stepAt: 0, total: 0, cast: null, crown: null, confess: null, peeked: [], done: {}, trial: null, brk: null, vote: null, reveal: null, night: null, dawn: null,
    trust: null, unmask: null, honour: null, result: null, stats: { wins: {}, against: {}, calls: {}, firstBlood: null, votes: [] }, log: [],
  };
}

// a phone joins with its name; the first to join a game made from a booking is the director
// code: the room's code, which isn't a name either (players typed it in the name box, and played a game under it)
export function join(s, name, now, rnd, bot, code) {
  name = clip(String(name || "").replace(/\s+/g, " ").trim(), NAMEMAX);
  if (!name) return { error: "Type your name." };
  const bad = notAName(name, code); if (bad) return { error: bad };
  const same = s.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (same) return { error: "Someone here is already called " + same.name + ". Add an initial to your name, so everyone can tell you apart." };
  if (s.phase !== "lobby") return { error: "This game has already started, so new players can’t join. If you were already playing, ask the host to let you back in." };
  if (s.players.length >= MAXP) return { error: "This Table is full. It already has " + MAXP + " players, the most a game can have." };
  const id = "p" + (s.players.length + 1) + Math.floor(rnd() * 1e6).toString(36), tok = newTok();
  s.players.push({ id, tok, name, color: COLORS[s.players.length % COLORS.length], role: null, alive: true, left: false, optIn: null, acked: false, shield: null, joined: now, ...(bot ? { bot: true } : {}) });
  if (!s.director) { s.director = id; s.booker = id; } // the booker: the booking code brings back this seat, whoever hosts now
  say(s, name + " joined", now);
  return { id, tok };
}

// a name that isn't one: the room's code, a booking code, or what the TV or the host is called. Say why, plainly
export function notAName(name, code) {
  const n = String(name || "").trim(), flat = n.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code && flat === String(code).toUpperCase()) return "That’s the Table code, not a name. Type your own name, the one your friends call you.";
  if (/^(OATH|CNDL)[A-Z0-9]{8}$/.test(flat) || /^(oath|cndl)[\s-]/i.test(n)) return "That looks like a booking code, not a name. Type your own name, the one your friends call you.";
  if (/^(host|tv|the tv)$/i.test(n.replace(/\s+/g, " "))) return "Type your own name, so everyone knows who you are. " + (/tv/i.test(n) ? "To show the game on a TV, open the TV page instead" + (code ? ". Its address ends in /t/" + String(code).toUpperCase() + "." : ".") : "The host plays under their own name too.");
  return "";
}
const BOTNAMES = ["Agnes", "Barnaby", "Cressida", "Digby", "Elspeth", "Fergus", "Gwendolyn", "Horace", "Isolde", "Jasper", "Kit", "Lavinia", "Mortimer", "Nell", "Oswald", "Perpetua", "Quentin", "Rosalind", "Silas", "Tabitha", "Ulric", "Violet", "Wilfred"];
export function addBots(s, upto, now, rnd) {
  for (const n of BOTNAMES) { if (s.players.length >= Math.min(MAXP, upto)) break; if (!s.players.some((p) => p.name === n)) join(s, n, now, rnd, true); }
}
// The bots of a test game: they swear, look at their role, vote, choose at night and trust, a moment after the phase
// opens (on the next request). The Forsworn among them vote for the Loyal and choose the Loyal at night. They vote
// together, as a table usually does, so a game against them rarely ties: most for one suspect (the lead, chosen once
// for each vote and again for a revote), the Forsworn for the lead unless it's one of their own, and then all for the
// same one of the Loyal (the alt). Neither is in any phone's view.
function botsMove(s, now, rnd) {
  const B = s.players.filter((p) => p.bot && !p.left); if (!B.length) return false;
  let ch = false; const A = alive(s), mine = (p) => B.includes(p);
  const any = (list) => (list.length ? list[Math.floor(rnd() * list.length)] : null);
  if (s.phase === "oath") { for (const p of B) if (!p.optIn) { p.optIn = "any"; ch = true; } if (s.players.every((p) => p.left || p.optIn)) { deal(s, now, rnd); ch = true; } }
  if (s.phase === "roles") for (const p of B) if (!p.acked) { p.acked = true; ch = true; }
  const it = s.trial && s.trial.item;
  if (it && it.stage === "open" && it.k === "tempt") for (const p of A.filter(mine)) if (!(p.id in it.inputs)) { it.inputs[p.id] = { v: rnd() < 0.15 ? "self" : "purse", t: now }; ch = true; }
  if (s.phase === "vote") {
    const v = s.vote, open = (q) => !!q && q.alive && q.id !== v.immune && (!v.revote || v.revote.includes(q.id));
    if (!open(P(s, v.lead))) v.lead = (any(A.filter(open)) || {}).id;
    if (!open(P(s, v.alt)) || P(s, v.alt).role === "f") v.alt = (any(A.filter((q) => open(q) && q.role !== "f")) || {}).id;
    for (const p of A.filter(mine)) if (!(p.id in v.ballots)) {
      const c = A.filter((q) => q.id !== p.id && open(q)), lead = c.find((q) => q.id === v.lead), alt = c.find((q) => q.id === v.alt);
      const tg = p.role === "f" ? (lead && lead.role !== "f" && rnd() < 0.85 ? lead : alt || any(c.filter((q) => q.role !== "f")) || any(c))
        : lead && rnd() < 0.8 ? lead : any(c.filter((q) => q !== lead)) || any(c);
      if (tg) { v.ballots[p.id] = tg.id; ch = true; }
    }
  }
  if (s.phase === "night") {
    const n = s.night;
    for (const p of A.filter(mine)) {
      if (p.role === "f") {
        const has = (f) => [].concat(n.picks[f.id] || []).length > 0, F = forsworn(s), lead = F.find((f) => !f.bot && has(f)) || F.find((f) => f.bot && has(f));
        const want = lead ? [].concat(n.picks[lead.id]) : shuffle(A.filter((q) => q.role !== "f"), rnd).slice(0, picksOf(n)).map((q) => q.id);
        if (!n.target && want.length && [].concat(n.picks[p.id] || []).join() !== want.join()) { n.picks[p.id] = want.slice(); ch = true; }
      }
      if (p.role !== "f" && !n.slept[p.id]) { n.slept[p.id] = true; ch = true; }
      if (n.mode && n.target === p.id && !n.answer) { offerAnswer(s, p, rnd() < RECRUIT.botYes ? "accept" : "refuse", now); ch = true; } // the chosen bot answers at random
    }
  }
  if (s.phase === "trust" && !s.trust.result) for (const p of A.filter(mine)) if (!s.trust.votes[p.id]) { s.trust.votes[p.id] = rnd() < 0.75 ? "trust" : "doubt"; ch = true; }
  if (s.phase === "honour") for (const p of A.filter((q) => mine(q) && q.role === "f")) if (!s.honour.choices[p.id]) { s.honour.choices[p.id] = rnd() < 0.5 ? "honour" : "betray"; ch = true; }
  return ch;
}

// A practice game's bots also play the Trials: each answers an open question a few seconds in (about four, at a poll a
// second), right about half the time (a Forsworn bot less often), so the person playing has a game to win.
function botsAnswer(s, now, rnd) {
  const it = s.trial && s.trial.item; if (!it || it.stage !== "open" || now - (it.from || it.opened || now) < 1500) return false;
  const A = alive(s), right = (p) => rnd() < (p.role === "f" ? 0.3 : 0.55);
  let ch = false;
  for (const p of A.filter((q) => q.bot && !(q.id in it.inputs))) {
    if (rnd() > 0.25) continue;
    let v = null;
    if (it.k === "text") v = right(p) ? it.a : "no idea";
    else if (it.k === "number") v = String(Math.round(it.a * (right(p) ? 0.85 + rnd() * 0.3 : 0.4 + rnd() * 1.2)));
    else if (it.k === "hilo") v = right(p) === it.a > it.ref ? "higher" : "lower";
    else if (it.k === "vote") { // mostly the same person, as a table agrees on who fits (the lead, never in a view)
      if (!A.some((q) => q.id === it.lead)) it.lead = pick(A, rnd).id;
      const others = A.filter((q) => q.id !== p.id && q.id !== it.lead);
      v = it.lead !== p.id && (rnd() < 0.75 || !others.length) ? it.lead : others.length ? pick(others, rnd).id : null;
    }
    else if (it.k === "word") v = shuffle([...[].concat(it.letters).join("")], rnd).slice(0, 3 + Math.floor(rnd() * 4)).join("");
    else if (it.k === "recall") v = shuffle(it.words || [], rnd).slice(0, 2 + Math.floor(rnd() * 7)).join(", ");
    else if (it.k === "cell") v = String(right(p) && it.changed ? it.changed[0] : Math.floor(rnd() * 12));
    else if (it.k === "rps") { if (!(it.pairs || []).flat().includes(p.id)) continue; v = pick(["rock", "paper", "scissors"], rnd); }
    if (v !== null) { it.inputs[p.id] = { v, t: now }; ch = true; }
  }
  return ch;
}

// ---------------------------------------------------------------------------------------------------------------
// Answers are marked leniently: case, punctuation, "the", small slips, and numbers written either way.
const NUMW = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const norm = (v) => String(v || "").toLowerCase().replace(/\b[a-z]+\b/g, (w) => (NUMW.includes(w) ? String(NUMW.indexOf(w)) : w)).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9 ]/g, " ").replace(/\b(the|a|an)\b/g, " ").replace(/\s+/g, " ").trim();
function lev(a, b) { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
export function marks(given, answer) {
  const g = norm(given), a = norm(answer); if (!g) return false;
  if (g === a) return true;
  const gn = parseFloat(g.replace(/ /g, "")), an = parseFloat(String(answer).replace(/[^0-9.]/g, ""));
  if (!isNaN(an) && /^[0-9 .]+$/.test(g)) return gn === an;
  if (g.length >= 5 && a.includes(" ") && (a.endsWith(" " + g) || a.startsWith(g + " "))) return true;
  if (a.length >= 4 && (g.includes(a) || (g.length >= 4 && a.includes(g) && g.length >= a.length * 0.6))) return true;
  return lev(g, a) <= (a.length >= 10 ? 2 : a.length >= 5 ? 1 : 0);
}
const letters12 = (rnd) => { const V = "AAAAEEEEEIIIIOOOUU", C = "BBCCDDDFGGHHJKLLLMMNNNNPPQRRRRRSSSSTTTTVWXYZ", a = []; let vn = 0; while (a.length < 12) { const v = vn < 4 || (a.length > 7 && vn < 5 && rnd() < .4); a.push(pick(v ? V : C, rnd)); if (v) vn++; } return shuffle(a, rnd).join(""); };
const fits = (w, letters) => { const c = {}; for (const ch of letters.toLowerCase()) c[ch] = (c[ch] || 0) + 1; for (const ch of w) { if (!c[ch]) return false; c[ch]--; } return true; };

// Higher or Lower's number to call against: near enough to argue about, never the answer itself. A year moves by
// years, not by a factor (a factor put the first iPhone in 2443 and the BBC's founding in 2744): a few for a recent
// one, up to forty for an old one, and never past this year. Anything else moves by a fifth to four-fifths either
// way, rounded as a person would say it (two figures; a small one to a whole number, or a tenth if the answer has
// one), keeping its sign (liquid nitrogen boils at -196 °C, not "higher or lower than 1").
export function hiloRef(q, a, now, rnd) {
  const thisYear = new Date(now).getUTCFullYear(), year = /^year\b/i.test(q) && Number.isInteger(a) && a >= 1000 && a <= thisYear;
  let v;
  if (year) {
    const most = Math.max(4, Math.min(40, Math.round((thisYear - a) / 4))), by = 2 + Math.floor(rnd() * (most - 1));
    v = rnd() < 0.5 || a + by > thisYear ? a - by : a + by;
  } else {
    let m = Math.abs(a) * (rnd() < 0.5 ? 0.55 + rnd() * 0.3 : a < 0 ? 1.1 + rnd() * 0.2 : 1.2 + rnd() * 0.6); // (below zero, not past absolute zero)
    if (m >= 20) { const mag = Math.pow(10, Math.floor(Math.log10(m)) - 1); m = Math.round(m / mag) * mag; }
    else m = Number.isInteger(a) ? Math.max(1, Math.round(m)) : Math.max(0.1, Math.round(m * 10) / 10);
    v = a < 0 ? -m : m;
  }
  if (v === a) v = year ? a - 1 : a + (Number.isInteger(a) ? Math.max(1, Math.round(Math.abs(a) * 0.1)) : 0.1);
  return v;
}

// ---------------------------------------------------------------------------------------------------------------
// Items: a Trial is a run of items (a question, a turn, a bout). Each is open (answers come in) until everyone has
// answered or its clock runs out (Longest Word, whose word can be changed until time's up, always to its clock), then
// shows its result for a moment, then the next one starts by itself.
// December (UTC): the Christmas Quiz, the App Store's in-app event. The Quiz Trial's questions and Most Likely To's
// prompts come from the Christmas banks, until noon (UTC) on New Year's Day, so a New Year's Eve game keeps them all night
const december = (now) => { const d = new Date(now); return d.getUTCMonth() === 11 || (d.getUTCMonth() === 0 && d.getUTCDate() === 1 && d.getUTCHours() < 12); };
const OPEN = { text: 20, number: 25, hilo: 15, vote: 25, word: 45, recall: 45, cell: 20, rps: 15, tempt: 30, truths: 25 };
function makeItem(s, t, now, rnd) {
  const n = t.i, A = alive(s), used = (s.used = s.used || {});
  const fresh = (bank, key) => { const n = reach(s, bank), u = (used[key] = used[key] || []), pool = bank.slice(0, n).map((_, i) => i).filter((i) => !u.includes(i)); const i = pool.length ? pick(pool, rnd) : Math.floor(rnd() * n); u.push(i); return bank[i]; };
  const base = { stage: "open", inputs: {}, opened: now };
  switch (t.key) {
    case "quiz": { if (n >= 15) return null; const lv = Math.floor(n / 5), x = december(now), q = fresh((x ? [XMAS_E, XMAS_M, XMAS_H] : [QUIZ_E, QUIZ_M, QUIZ_H])[lv], (x ? ["xe", "xm", "xh"] : ["qe", "qm", "qh"])[lv]); return { ...base, k: "text", q: q[0], a: String(q[1]), part: ["easy", "medium", "brutal"][lv], end: now + OPEN.text * 1000 }; }
    case "estimate": { if (n >= 5) return null; const q = fresh(ESTIMATE, "est"); return { ...base, k: "number", q: q[0], a: +q[1], end: now + OPEN.number * 1000 }; }
    case "hilo": { if (n >= 6) return null; const q = fresh(ESTIMATE, "est"), a = +q[1]; return { ...base, k: "hilo", q: q[0], ref: hiloRef(q[0], a, now, rnd), a, end: now + OPEN.hilo * 1000 }; }
    case "likely": { if (n >= 5) return null; return { ...base, k: "vote", q: "Most likely to " + String(december(now) ? fresh(XMAS_LIKELY, "xl") : fresh(LIKELY, "lk")).replace(/^most likely to /i, ""), end: now + OPEN.vote * 1000 }; }
    case "countdown": { if (n >= 3) return null; return { ...base, k: "word", letters: letters12(rnd), end: now + OPEN.word * 1000 }; }
    case "memory": { if (n >= 2) return null; const set = shuffle(fresh(MEMSETS, "mem"), rnd).slice(0, 12); return { ...base, k: "recall", stage: "study", words: set, end: now + 20000 }; }
    case "change": { if (n >= 4) return null; const grid = shuffle(CHSYM, rnd).slice(0, 12); return { ...base, k: "cell", stage: "study", grid, end: now + 12000 }; }
    case "snap": { if (n >= 1) return null; const seq = []; let last = -1; for (let i = 0; i < 24; i++) { let v; if (i > 0 && rnd() < 0.22) v = last; else { do v = Math.floor(rnd() * SNAPSYM.length); while (v === last); } seq.push(v); last = v; } return { ...base, k: "snap", seq, step: 3000, start: now + 3000, end: now + 3000 + 24 * 3000, taps: [], syms: SNAPSYM }; }
    case "rps": { const inn = (t.left || A.map((p) => p.id)).filter((id) => A.some((p) => p.id === id)); if (inn.length <= 1) return null; const order = shuffle(inn, rnd), pairs = []; for (let i = 0; i + 1 < order.length; i += 2) pairs.push([order[i], order[i + 1]]); return { ...base, k: "rps", pairs, bye: order.length % 2 ? order[order.length - 1] : null, end: now + OPEN.rps * 1000 }; }
    case "oneleg": case "statue": { if (n >= 1) return null; return { ...base, k: "survive", out: [], end: now + 10 * 60000 }; }
    case "charades": case "hum": case "draw": {
      const turns = Math.min(A.length, 6); if (n >= turns) return null;
      const order = (t.order || (t.order = shuffle(A.map((p) => p.id), rnd))).filter((id) => A.some((p) => p.id === id)), actor = order[n % order.length], d = TRIALS[t.key];
      const bank = d.bank === "songs" ? SONGS : d.bank === "draw" ? PICTIONARY : CHARADES;
      return { ...base, k: "actor", actor, word: String(fresh(bank, d.bank)), skips: 0, end: now + d.actor * 1000 };
    }
    case "truths": { const turns = Math.min(3, A.length); if (n >= turns) return null; const order = t.order || (t.order = shuffle(A.map((p) => p.id), rnd)), teller = order.slice(n).find((id) => A.some((p) => p.id === id)); if (!teller) return null; return { ...base, k: "truths", stage: "prep", teller, lie: null, end: now + 90000 }; }
    case "tempt": { if (n >= 1) return null; return { ...base, k: "tempt", end: now + OPEN.tempt * 1000 }; }
  }
  return null;
}
function makeItemT(s, t, now, rnd) { const it = makeItem(s, t, now, rnd); if (it && it.end) it.end = now + T(s, it.end - now); return it; }
// who still owes an answer to this item
function owed(s, it) {
  const A = alive(s).map((p) => p.id);
  if (it.k === "rps") return it.pairs.flat().filter((id) => !(id in it.inputs));
  if (it.k === "actor" || it.k === "survive" || it.k === "snap") return [];
  if (it.k === "truths") return it.stage === "open" ? A.filter((id) => id !== it.teller && !(id in it.inputs)) : [];
  return A.filter((id) => !(id in it.inputs));
}
// an item's result: points to add, and what everyone sees
function score(s, t, it, ctx) {
  const pts = {}, add = (id, n) => { pts[id] = (pts[id] || 0) + n; }, A = alive(s);
  const wrongF = (id) => { const p = P(s, id); if (p && p.role === "f") t.wrongF = (t.wrongF || 0) + 1; };
  const res = {};
  if (it.k === "text") {
    const right = Object.entries(it.inputs).filter(([id, x]) => (it.ok || []).includes(id) || marks(x.v, it.a)).sort((a, b) => a[1].t - b[1].t);
    right.forEach(([id], i) => add(id, i === 0 ? 2 : 1)); res.right = right.map(([id]) => id); res.first = right[0] ? right[0][0] : null;
    // a brutal question beats most of the table, so a Forsworn's wrong answer there proves nothing and costs nothing
    if (it.part !== "brutal") for (const [id, x] of Object.entries(it.inputs)) if (!res.right.includes(id) && String(x.v).trim()) wrongF(id);
  } else if (it.k === "number") {
    const g = Object.entries(it.inputs).filter(([, x]) => x.v !== "" && !isNaN(+x.v)).map(([id, x]) => [id, Math.abs(+x.v - it.a), +x.v]).sort((a, b) => a[1] - b[1]);
    if (g[0]) g.filter((x) => x[1] === g[0][1]).forEach(([id]) => add(id, 2)); const second = g.find((x) => x[1] > (g[0] || [0, 0])[1]); if (second) g.filter((x) => x[1] === second[1]).forEach(([id]) => add(id, 1));
    res.closest = g.filter((x) => g[0] && x[1] === g[0][1]).map((x) => x[0]); res.guesses = g.map(([id, , v]) => [id, v]);
  } else if (it.k === "hilo") {
    const truth = it.a > it.ref ? "higher" : "lower"; res.truth = truth; res.right = Object.entries(it.inputs).filter(([, x]) => x.v === truth).map(([id]) => id); res.right.forEach((id) => add(id, 1));
  } else if (it.k === "vote") {
    const c = {}; for (const x of Object.values(it.inputs)) if (P(s, x.v)) c[x.v] = (c[x.v] || 0) + 1;
    res.counts = Object.entries(c).sort((a, b) => b[1] - a[1]); res.top = res.counts.length ? res.counts.filter((x) => x[1] === res.counts[0][1]).map((x) => x[0]) : [];
    if (res.top.length === 1) (s.stats.likely = s.stats.likely || {})[res.top[0]] = it.q;
  } else if (it.k === "word") {
    const ok = Object.entries(it.inputs).map(([id, x]) => [id, String(x.v || "").toLowerCase().replace(/[^a-z]/g, "")]).filter(([, w]) => w.length >= 3 && fits(w, it.letters) && (!ctx.dict || ctx.dict.has(w)));
    const best = Math.max(0, ...ok.map(([, w]) => w.length)); ok.forEach(([id, w]) => add(id, w.length === best ? 2 : w.length >= 6 ? 1 : 0));
    res.words = Object.entries(it.inputs).map(([id, x]) => [id, String(x.v || "").toUpperCase(), ok.some((o) => o[0] === id)]); res.best = best;
  } else if (it.k === "recall") {
    const W = it.words.map((w) => norm(w)); res.counts = {};
    for (const [id, x] of Object.entries(it.inputs)) { const got = new Set(String(x.v || "").split(/[\n,;]+/).map(norm).filter((g) => W.some((w) => marks(g, w))).map((g) => W.find((w) => marks(g, w)))); res.counts[id] = got.size; add(id, got.size); }
  } else if (it.k === "cell") {
    const right = Object.entries(it.inputs).filter(([, x]) => it.changed.includes(+x.v)).sort((a, b) => a[1].t - b[1].t);
    right.forEach(([id], i) => add(id, i === 0 ? 2 : 1)); res.right = right.map(([id]) => id);
    for (const [id, x] of Object.entries(it.inputs)) if (!it.changed.includes(+x.v)) wrongF(id);
  } else if (it.k === "snap") {
    const hits = {}; // a tap counts on the symbol showing when it landed; the first right tap on each snap scores
    for (const tp of it.taps.sort((a, b) => a.t - b.t)) {
      const i = Math.floor((tp.t - it.start) / it.step), ok = i > 0 && i < it.seq.length && it.seq[i] === it.seq[i - 1];
      if (ok && !(i in hits)) { hits[i] = tp.id; add(tp.id, 1); } else if (!ok) { add(tp.id, -1); wrongF(tp.id); }
    }
    res.hits = Object.values(hits);
  } else if (it.k === "rps") {
    const beats = { rock: "scissors", paper: "rock", scissors: "paper" }, next = it.bye ? [it.bye] : []; res.bouts = [];
    for (const [a, b] of it.pairs) {
      const x = (it.inputs[a] || {}).v || pick(["rock", "paper", "scissors"], ctx.rnd), y = (it.inputs[b] || {}).v || pick(["rock", "paper", "scissors"], ctx.rnd);
      const w = x === y ? null : beats[x] === y ? a : b; res.bouts.push([a, x, b, y, w]);
      if (w) next.push(w); else next.push(a, b);
    }
    t.left = next; if (next.length === 1) add(next[0], 1);
  } else if (it.k === "survive") {
    const still = A.map((p) => p.id).filter((id) => !it.out.includes(id)); still.forEach((id) => add(id, 1)); res.still = still;
  } else if (it.k === "actor") {
    const g = it.guess; if (g && g !== "none" && P(s, g)) { add(g, 1); add(it.actor, 1); } res.word = it.word; res.guess = g || "none"; res.actor = it.actor;
  } else if (it.k === "truths") {
    const right = Object.entries(it.inputs).filter(([, x]) => +x.v === it.lie).map(([id]) => id), fooled = Object.keys(it.inputs).length - right.length;
    right.forEach((id) => add(id, 1)); add(it.teller, fooled); res.lie = it.lie; res.right = right; res.teller = it.teller; res.fooled = fooled;
  } else if (it.k === "tempt") {
    const self = Object.entries(it.inputs).filter(([, x]) => x.v === "self").map(([id]) => id); res.self = self.length; res.who = self.length === 1 ? self[0] : null; t.took = self;
  }
  for (const [id, n] of Object.entries(pts)) t.scores[id] = Math.max(0, (t.scores[id] || 0) + n);
  res.pts = pts; return res;
}

// The Ghosts' Trials: a Ghost answers along with the living for the Ghosts' own score (and an award at the end), never
// the Purse, the Trial's winner or Sanctuary. Their answers are kept apart (it.ghost, it.gtaps), so nothing the living
// do is touched, and the living never wait for them. Scored among the Ghosts by the living's rules. The Trials a Ghost
// can answer on a phone (not Most Likely To, the knockouts, the Statue they haunt, or the acting ones):
export const GHOSTK = ["text", "number", "hilo", "word", "recall", "cell", "snap", "truths"];
function ghostScore(s, t, it, ctx) {
  if (!GHOSTK.includes(it.k)) return null;
  const G = Object.entries(it.ghost || {}), pts = {}, add = (id, n) => { pts[id] = (pts[id] || 0) + n; };
  if (it.k === "text") G.filter(([, x]) => marks(x.v, it.a)).sort((a, b) => a[1].t - b[1].t).forEach(([id], i) => add(id, i === 0 ? 2 : 1));
  else if (it.k === "number") {
    const g = G.filter(([, x]) => x.v !== "" && !isNaN(+x.v)).map(([id, x]) => [id, Math.abs(+x.v - it.a)]).sort((a, b) => a[1] - b[1]);
    if (g[0]) { g.filter((x) => x[1] === g[0][1]).forEach(([id]) => add(id, 2)); const second = g.find((x) => x[1] > g[0][1]); if (second) g.filter((x) => x[1] === second[1]).forEach(([id]) => add(id, 1)); }
  } else if (it.k === "hilo") { const truth = it.a > it.ref ? "higher" : "lower"; G.filter(([, x]) => x.v === truth).forEach(([id]) => add(id, 1)); }
  else if (it.k === "word") {
    const ok = G.map(([id, x]) => [id, String(x.v || "").toLowerCase().replace(/[^a-z]/g, "")]).filter(([, w]) => w.length >= 3 && fits(w, it.letters) && (!ctx.dict || ctx.dict.has(w)));
    const best = Math.max(0, ...ok.map(([, w]) => w.length)); ok.forEach(([id, w]) => add(id, w.length === best ? 2 : w.length >= 6 ? 1 : 0));
  } else if (it.k === "recall") { const W = it.words.map((w) => norm(w)); for (const [id, x] of G) add(id, new Set(String(x.v || "").split(/[\n,;]+/).map(norm).filter((g) => W.some((w) => marks(g, w))).map((g) => W.find((w) => marks(g, w)))).size); }
  else if (it.k === "cell") G.filter(([, x]) => (it.changed || []).includes(+x.v)).sort((a, b) => a[1].t - b[1].t).forEach(([id], i) => add(id, i === 0 ? 2 : 1));
  else if (it.k === "snap") {
    const hits = {};
    for (const tp of (it.gtaps || []).slice().sort((a, b) => a.t - b.t)) { const i = Math.floor((tp.t - it.start) / it.step), ok = i > 0 && i < it.seq.length && it.seq[i] === it.seq[i - 1]; if (ok && !(i in hits)) { hits[i] = tp.id; add(tp.id, 1); } else if (!ok) add(tp.id, -1); }
  } else if (it.k === "truths") G.filter(([, x]) => +x.v === it.lie).forEach(([id]) => add(id, 1));
  const tg = (t.gscores = t.gscores || {}), all = (s.stats.ghostPts = s.stats.ghostPts || {});
  for (const [id, n] of Object.entries(pts)) { tg[id] = Math.max(0, (tg[id] || 0) + n); all[id] = Math.max(0, (all[id] || 0) + n); }
  return pts;
}

// ---------------------------------------------------------------------------------------------------------------
// The flow. tick() moves every clock on; act() takes one player's input. Both return true when something changed.
// A Trial offers a share of what the Purse still lacks; the final's offers all of it, so a perfect final fills the
// Purse (as in Classic). Before, it offered five-sixths, and no simulated game ever reached a full Purse's prize.
function offerOf(s) { const left = Math.max(0, s.opts.potCap - s.pot); if (s.final) return left; const roundsLeft = Math.max(1, roundsFor(alive(s).length, finalAt(s))); return Math.min(left, Math.max(50, fifty(left / (roundsLeft * 1.2)))); }
// The evening plans itself: each day is a short list of steps (a course, a Trial or two, the Reckoning) and the host's
// phone only says "next". The twists come once a game each, on rounds picked from the table's size: the Casting Vote
// about halfway (its Trial gives the Casting Vote instead of Sanctuary, and the Temptation follows it), the Crown on the
// last round before the final, and the Confessor in the final's Trial at its full size (five, or four at 8 players).
const BREAKS = { interval: [10, "The Interval"], starter: [15, "The Starter"], main: [25, "The Main Course"], dessert: [15, "Dessert"] };
const SPECIAL = {
  cast: "This time the winner gets the Casting Vote, not Sanctuary. It’s a secret tie-breaker that works once. If a vote ties and they voted for one of the tied players, their vote decides it.",
  crown: "The winner gets the Crown. It protects them from poison tonight, just like Sanctuary. And once, at any Reckoning, they can lay it down so nobody can vote them out.",
  confess: "The winner gets a special prize. It’s sent to their phone in secret, and nobody else learns what it is.",
};
function planDay(s) {
  const nf = Math.max(1, s.total - 1), r = s.round, tw = s.opts.twists, steps = [];
  const castR = nf >= 3 ? Math.max(2, Math.floor(nf / 2)) : 1, crownR = nf >= 2 ? nf : 0, mainR = Math.max(3, Math.ceil((nf + 1) / 2) + 1);
  if (s.opts.courses) {
    if (s.final && !s.done.dessert) steps.push({ k: "break", v: "dessert" });
    else if (!s.final && r === 2 && !s.done.starter) steps.push({ k: "break", v: "starter" });
    else if (!s.final && r === mainR && !s.done.main) steps.push({ k: "break", v: "main" });
  }
  if (r === 1 && !s.final && !s.done.likely) steps.push({ k: "trial", key: "likely", once: "likely" });
  if (s.final) {
    if (!s.done.finalTrial) steps.push({ k: "trial", special: tw && alive(s).length === finalAt(s) && forsworn(s).length && !s.confess ? "confess" : null, once: "finalTrial" });
  } else if (r === castR && !s.done.tempt) {
    steps.push({ k: "trial", special: tw && !s.cast ? "cast" : null }, ...(tw ? [{ k: "tempt" }] : []));
  } else {
    steps.push({ k: "trial", special: tw && r === crownR && !s.crown ? "crown" : null });
  }
  steps.push({ k: "reckon" });
  for (const st of steps) if (st.k === "trial" && !st.key) st.key = nextTrialKey(s, Math.random); // named now, so "next" can say which
  s.steps = steps; s.stepAt = 0;
}
const stepLabel = (s, st) => !st ? null : st.k === "break" ? BREAKS[st.v][1] + " · " + BREAKS[st.v][0] + " min" : st.k === "tempt" ? TEMPT.title : st.k === "reckon" ? "The Reckoning" : st.key ? TRIALS[st.key].title : "A Trial";
function nextTrialKey(s, rnd) {
  const ok = trialKeys(s).filter((k) => k !== "likely"), used = (s.usedTrials = s.usedTrials || []);
  let pool = s.plan.filter((k) => ok.includes(k) && !used.includes(k));
  if (!pool.length) { s.usedTrials = []; pool = s.plan.filter((k) => ok.includes(k)); }
  const k = pool[0] || pick(ok, rnd); s.usedTrials.push(k); return k;
}
function runStep(s, now, rnd) {
  const st = s.steps[s.stepAt]; if (!st) return false;
  s.stepAt++;
  if (st.once) s.done[st.once] = true;
  if (st.k === "break") { s.done[st.v] = true; startBreak(s, st.v, now); }
  else if (st.k === "tempt") startTrial(s, "tempt", now, rnd);
  else if (st.k === "reckon") openReckoning(s, now);
  else startTrial(s, st.key || nextTrialKey(s, rnd), now, rnd, st.special);
  return true;
}
function startBreak(s, v, now) { const B = BREAKS[v]; s.phase = "break"; s.brk = { kind: v, name: B[1], end: now + T(s, B[0] * 60000), dur: T(s, B[0] * 60000) }; say(s, B[1], now); }
function toDay(s) { s.phase = "day"; s.trial = null; s.brk = null; }
function startTrial(s, key, now, rnd, special) {
  const d = key === "tempt" ? TEMPT : TRIALS[key];
  s.phase = "trial"; s.brk = null; s.roundTrials = (s.roundTrials || 0) + 1;
  s.trial = { key, title: d.title, rules: d.rules + (special && d.prize ? " " + SPECIAL[special] : ""), prize: d.prize, special: d.prize ? special || null : null, stage: "intro", introEnd: s.test ? now + T(s, 12000) : null, i: 0, item: null, scores: {}, wrongF: 0, offer: key === "tempt" ? Math.max(100, fifty(offerOf(s) / 2)) : offerOf(s), results: [] };
  if (key === "tempt") s.done.tempt = true;
  say(s, "Trial: " + d.title, now);
}
function nextItem(s, now, rnd) {
  const t = s.trial; const it = makeItemT(s, t, now, rnd);
  if (!it) return finishTrial(s, now, rnd);
  t.item = it; t.stage = "play";
}
function finishTrial(s, now, rnd) {
  const t = s.trial; t.stage = "done"; t.item = null;
  const A = alive(s), tot = Object.values(t.scores).reduce((a, b) => a + b, 0), items = Math.max(1, t.i);
  if (t.key === "tempt") {
    const r = t.results[0]; t.points = !r ? 0 : r.self === 1 ? t.offer : r.self === 0 ? t.offer * 2 : -t.offer; if (!r) { t.winners = []; }
    say(s, "The Temptation: " + ((t.took || []).length ? names(s, t.took) + " chose SELF" : "nobody chose SELF"), now);
    if (r && r.who) { const p = P(s, r.who); p.shield = { round: s.round, secret: false }; t.winners = [r.who]; }
  } else {
    // the table's success fills the Purse; each wrong answer from a Forsworn takes 50 back, up to half the Trial's offer.
    // A knockout has one winner and nothing for the table to get right, so it fills half the offer
    t.points = KNOCKOUT.includes(t.key) ? fifty(t.offer / 2) : Math.max(0, fifty(t.offer * Math.min(1, tot / Math.max(1, A.length * items * 0.6)))) - Math.min(fifty(t.offer / 2), 50 * (t.wrongF || 0));
    const live = Object.keys(t.scores).filter((id) => P(s, id) && P(s, id).alive), best = Math.max(0, ...live.map((id) => t.scores[id])); let w = best > 0 ? live.filter((id) => t.scores[id] === best) : [];
    if (w.length > 1) { w = [pick(w, rnd)]; t.byLot = true; } // one Sanctuary a Trial: a tie is settled by lot
    t.winners = w;
    // Most Likely To is the icebreaker: no winner and nothing for the Purse, just who the table picked most, all five prompts together
    if (t.key === "likely") { const c = {}; for (const r of t.results) for (const [id, n] of (r && r.counts) || []) c[id] = (c[id] || 0) + n; t.tally = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 5); t.points = 0; }
    if (t.special && w.length) {
      const p = P(s, w[0]);
      if (t.special === "cast") s.cast = { id: p.id, used: false, round: s.round };
      if (t.special === "crown") { s.crown = { id: p.id, used: false, round: s.round }; p.shield = { round: s.round, secret: true }; }
      if (t.special === "confess") { const F = forsworn(s).filter((f) => f.id !== p.id); s.confess = { id: p.id, of: F.length ? pick(F, rnd).id : null }; }
      t.gave = t.special; say(s, { cast: "The Casting Vote", crown: "The Crown", confess: "The Confessor" }[t.special] + " to " + p.name, now);
    } else if (t.prize && w.length && !s.final) {
      const holders = alive(s).filter((p) => p.shield && p.shield.round === s.round).length;
      if (holders < Math.max(1, Math.floor(A.length / 4))) { const p = P(s, w[0]); if (p.role !== "f" || s.opts.shield === "public") p.shield = { round: s.round, secret: s.opts.shield !== "public" }; t.sanct = w[0]; }
    }
    for (const id of w) s.stats.wins[id] = (s.stats.wins[id] || 0) + 1;
    const gb = Object.entries(t.gscores || {}).filter(([id, n]) => n > 0 && P(s, id)).sort((a, b) => b[1] - a[1]);
    t.ghostBest = gb.length ? { ids: gb.filter((x) => x[1] === gb[0][1]).map((x) => x[0]), pts: gb[0][1] } : null; // the Ghosts' own result
  }
  const before = s.pot; s.pot = Math.max(0, Math.min(s.opts.potCap, s.pot + t.points)); t.points = s.pot - before;
  say(s, t.title + " done: " + (t.key === "likely" ? (t.tally.length ? "most votes " + names(s, t.tally.filter((x) => x[1] === t.tally[0][1]).map((x) => x[0])) : "nobody voted") + ", just for fun" : (t.winners && t.winners.length ? P(s, t.winners[0]).name + " won" : "no winner") + ", Purse " + (t.points >= 0 ? "+" : "") + t.points), now);
}
// thirty seconds of talk a player, but never more than four minutes: at big tables hosts opened the vote early every time.
// The host may choose shorter or longer talk in the lobby (opts.talk); a game without it (or from before it, whose
// opts.talk was a number) talks the normal length
const TALKMAX = 240000, TALKS = { short: [20, 180000], long: [45, 360000] };
const talkOf = (o) => (typeof o.talk === "string" && TALKS[o.talk] ? o.talk : "normal");
function openReckoning(s, now) {
  s.phase = "talk"; s.trial = null; s.brk = null;
  const [each, most] = TALKS[talkOf(s.opts)] || [s.opts.talkEach || 30, TALKMAX];
  const talk = Math.min(most, each * 1000 * alive(s).length);
  s.vote = { stage: "talk", talkEnd: now + (s.practice ? talk : T(s, talk)), ballots: {}, calls: {}, revote: null, second: !!(s.vote && s.vote.firstDone && s.vote.round === s.round), round: s.round, secret: s.final };
  say(s, "The Reckoning", now);
}
function openVote(s, now) { s.phase = "vote"; s.vote.stage = "vote"; s.vote.voteEnd = now + T(s, 120000); }
function closeVote(s, now, rnd) {
  const v = s.vote, c = {};
  for (const [voter, tg] of Object.entries(v.ballots)) if (tg !== v.immune && P(s, tg) && P(s, tg).alive && P(s, voter) && P(s, voter).alive) c[tg] = (c[tg] || 0) + 1;
  const ranked = Object.entries(c).sort((a, b) => b[1] - a[1]), top = ranked.length ? ranked[0][1] : 0; let tied = ranked.filter((x) => x[1] === top).map((x) => x[0]);
  v.counts = ranked;
  const silent = alive(s).filter((p) => !(p.id in v.ballots)).map((p) => p.id), calls = Object.entries(v.calls);
  say(s, "Votes: " + (Object.keys(v.ballots).length ? Object.entries(v.ballots).map(([a, b]) => names(s, [a]) + " → " + names(s, [b])).join(", ") : "none") + (silent.length ? " · no vote: " + names(s, silent) : "") + (calls.length ? " · ghosts: " + calls.map(([a, b]) => names(s, [a]) + " → " + names(s, [b])).join(", ") : ""), now, 2000);
  if (!ranked.length) { v.none = true; tied.length = 0; }
  // the Casting Vote: a tie its holder voted in is settled by their vote (the table sees that it was used, never by whom)
  const cv = s.cast && !s.cast.used && P(s, s.cast.id) && P(s, s.cast.id).alive ? v.ballots[s.cast.id] : null;
  if (tied.length > 1 && cv && tied.includes(cv)) { s.cast.used = true; tied = [cv]; v.cast = true; say(s, "The Casting Vote settled the tie", now); }
  if (tied.length > 1 && !v.revote) { v.revote = tied; v.ballots = {}; v.stage = "vote"; v.voteEnd = now + T(s, 90000); v.lastCall = false; v.tie = true; say(s, "A tie: a revote between " + tied.map((id) => P(s, id).name).join(" and "), now); return; }
  const rv = (v.revote || []).filter((id) => P(s, id) && P(s, id).alive), pool = (rv.length ? rv : alive(s).map((p) => p.id)).filter((id) => id !== v.immune);
  if (!tied.length && !pool.length) { v.stage = "done"; return startUnmask(s, now); }
  const out = tied.length ? (tied.length > 1 ? pick(tied, rnd) : tied[0]) : pick(pool, rnd); // a second tie, or no votes at all, is settled by lot
  const p = P(s, out); p.alive = false; p.shield = null; p.exiled = s.round;
  for (const [voter, tg] of Object.entries(v.ballots)) { (s.stats.against[tg] = s.stats.against[tg] || []).push(voter); }
  s.stats.votes.push({ round: s.round, ballots: { ...v.ballots }, out, role: p.role });
  const called = Object.entries(v.calls).filter(([, tg]) => tg === out).map(([g]) => g); for (const g of called) s.stats.calls[g] = (s.stats.calls[g] || 0) + 1;
  s.phase = "reveal"; s.reveal = { id: out, at: now, roleAt: s.final ? null : now + 5000, byLot: tied.length > 1 || !ranked.length, cast: !!v.cast, called, counts: ranked, secret: s.final };
  v.firstDone = true; v.stage = "done";
  say(s, "Exiled: " + p.name + " (" + (p.role === "f" ? "Forsworn" : "Loyal") + ")", now);
}
function afterReveal(s, now) {
  const A = alive(s);
  if (s.final) { if (A.length <= 2) return startUnmask(s, now); if (A.length <= 4) return startTrust(s, now); return openReckoning(s, now); }
  if (s.vote && !s.vote.second && A.length + 1 > 16 && exilesAt(A.length + 1) === 2 && A.length > finalAt(s)) { openReckoning(s, now); s.vote.second = true; return; }
  if (A.length <= finalAt(s)) return goFinal(s, now);
  startNight(s, now);
}
function goFinal(s, now) { s.trial = null; s.brk = null; s.vote = null; s.final = true; s.round++; s.phase = "day"; s.roundTrials = 0; s.night = null; s.dawn = null; s.reveal = null; for (const p of s.players) p.shield = null; planDay(s); say(s, "The final", now); }
function startNight(s, now) {
  s.phase = "night"; s.reveal = null; const a = alive(s).length, mode = recruitMode(s, now);
  s.night = { picks: {}, slept: {}, kills: killsAt(a, finalAt(s)), end: now + T(s, 120000), ...(mode ? { mode, target: null, answer: null } : {}) };
  say(s, "Night falls" + (mode ? ": " + OFFERS[mode] + ", no poison" + (mode === "bargain" ? " unless refused" : "") : ""), now);
}
// Is tonight a recruiting night? Each trigger is looked at once, at the first night it could apply (the night after the
// Forsworn's numbers drop), and spent whether or not it fires. Returns "convert", "bargain" or null.
function recruitMode(s, now) {
  const rc = s.recruit; if (!rc || !s.opts.twists || s.opts.recruit === false || s.final) return null; // (recruit false: an app Table whose app can't show it yet)
  const F = forsworn(s).length, A = alive(s).length, L = A - F, r = s.round;
  if (!F || !L || rc.n >= RECRUIT.max) return null;
  if (rc.early == null && rc.dealt >= RECRUIT.earlyFrom && F === rc.dealt - 1) {
    rc.early = r; const ok = r <= Math.ceil(s.total * RECRUIT.early) && L >= RECRUIT.ratio * F; if (ok) rc.due++;
    say(s, "Recruiting: the Forsworn fell to " + F + " in round " + r + (ok ? ", so a Whisper tonight" : ", too late or too few Loyal for a Whisper"), now);
  }
  if (rc.lone == null && F === 1) {
    rc.lone = r; const ok = L >= RECRUIT.loneLoyal && roundsFor(A, finalAt(s)) - 1 >= RECRUIT.loneRounds; if (ok) rc.due++;
    say(s, "Recruiting: one Forsworn left in round " + r + (ok ? ", so a Whisper" : ", too near the end or too few Loyal for a Whisper"), now);
  }
  if (rc.next === "bargain") return "bargain";
  if (rc.due > 0) { rc.due--; return "convert"; }
  return null;
}
// the chosen player answers the offer (or a bot does for itself): it counts as their tap for the night too
function offerAnswer(s, p, v, now) {
  const n = s.night; n.answer = v; n.slept[p.id] = true;
  say(s, p.name + (v === "accept" ? " accepted " : " refused ") + OFFERS[n.mode], now);
}
// the night's offer when it ends: accepted, the chosen player is Forsworn from now on; refused (or no answer), a
// Whisper leaves them Loyal and brings a Last Offer, and a Last Offer poisons them at dawn unless they hold Sanctuary
// (as in Classic). Either way the dawn shows only who died, so a Whisper looks like any night nobody was poisoned.
function resolveOffer(s, now, rnd) {
  const n = s.night, rc = s.recruit, F = forsworn(s);
  say(s, "Night picks (" + OFFERS[n.mode] + "): " + (F.length ? F.map((f) => f.name + " → " + (names(s, [].concat(n.picks[f.id] || [])) || "nobody")).join(", ") : "none"), now, 2000);
  let id = n.target;
  if (!id && n.mode === "bargain" && F.length) { // they never agreed: as on any night, the most chosen (or the house's choice), with no time left to answer
    const c = {}; for (const f of F) for (const tg of [].concat(n.picks[f.id] || [])) if (P(s, tg) && P(s, tg).alive && P(s, tg).role !== "f") c[tg] = (c[tg] || 0) + 1;
    const order = shuffle(Object.entries(c), rnd).sort((a, b) => b[1] - a[1]).map((x) => x[0]), loyal = alive(s).filter((p) => p.role !== "f").map((p) => p.id);
    id = order[0] || (loyal.length ? pick(loyal, rnd) : null);
  }
  const p = id && P(s, id), victims = []; let saved = 0;
  if (!p || !p.alive || p.role === "f") say(s, "Night: " + OFFERS[n.mode] + " was made to nobody" + (n.mode === "convert" ? " (the Forsworn didn’t agree in time)" : ""), now);
  else {
    rc.offers.push({ round: s.round, mode: n.mode, id: p.id, answer: n.answer === "accept" ? "accept" : n.answer === "refuse" ? "refuse" : null });
    if (n.answer === "accept") { p.role = "f"; p.turned = s.round; rc.n++; rc.next = null; say(s, "Night: " + p.name + " joined the Forsworn (" + OFFERS[n.mode] + "), nobody poisoned", now); }
    else {
      p.refused = (p.refused || []).concat([{ round: s.round, mode: n.mode }]);
      if (n.mode === "convert") { rc.next = "bargain"; say(s, "Night: " + p.name + (n.answer ? " refused" : " didn’t answer") + " the Whisper, nobody poisoned", now); }
      else {
        rc.next = null;
        if (p.shield && p.shield.round === s.round) { saved = 1; say(s, "Night: " + p.name + (n.answer ? " refused" : " didn’t answer") + " the Last Offer, and Sanctuary held", now); }
        else { victims.push(p.id); p.dying = true; if (!s.stats.firstBlood) s.stats.firstBlood = p.id; say(s, "Night: " + p.name + (n.answer ? " refused" : " didn’t answer") + " the Last Offer, poisoned", now); }
      }
    }
  }
  if (n.mode === "bargain" && rc.next === "bargain") rc.next = null; // (a Last Offer made to nobody isn't made again)
  s.phase = "dawn"; s.dawn = { victims, saved, revealed: false, at: now };
}
// one of the Loyal is done for the night: they've tapped a name, and the chosen player has answered the offer
const nightDone = (n, id) => !!n.slept[id] && !(n.mode && n.target === id && !n.answer);
// the Forsworn have all chosen the same: the night waits for that, so a split vote is chosen again, not settled by lot
function agreed(s) { const sets = forsworn(s).map((f) => [].concat(s.night.picks[f.id] || []).slice().sort().join()); return sets.every((x) => x === sets[0]); }
function resolveNight(s, now, rnd) {
  if (s.night.mode) return resolveOffer(s, now, rnd);
  const n = s.night, c = {}, F = forsworn(s);
  for (const f of F) for (const tg of [].concat(n.picks[f.id] || [])) if (P(s, tg) && P(s, tg).alive && P(s, tg).role !== "f") c[tg] = (c[tg] || 0) + 1;
  let order = shuffle(Object.entries(c), rnd).sort((a, b) => b[1] - a[1]).map((x) => x[0]); // (a tie, by lot)
  const loyal = alive(s).filter((p) => p.role !== "f").map((p) => p.id);
  while (order.length < n.kills && loyal.length > order.length) { const r = pick(loyal.filter((id) => !order.includes(id)), rnd); order.push(r); } // Forsworn who chose nobody: the house chooses
  say(s, "Night picks: " + (F.length ? F.map((f) => f.name + " → " + (names(s, [].concat(n.picks[f.id] || [])) || "nobody")).join(", ") : "none"), now, 2000);
  const targets = order.slice(0, n.kills), victims = [], saved = [];
  for (const id of targets) { const p = P(s, id); if (p.shield && p.shield.round === s.round) saved.push(id); else victims.push(id); }
  for (const id of victims) { const p = P(s, id); p.dying = true; if (!s.stats.firstBlood) s.stats.firstBlood = id; }
  s.phase = "dawn"; s.dawn = { victims, saved: saved.length, revealed: false, at: now };
  say(s, "Night: " + (victims.length ? victims.map((id) => P(s, id).name).join(", ") + " poisoned" : "nobody poisoned") + (saved.length ? " (Sanctuary held)" : ""), now);
}
function revealDawn(s, now) {
  const d = s.dawn; d.revealed = true; d.lastEnd = d.victims.length ? now + T(s, 30000 * d.victims.length) : null;
  for (const id of d.victims) { const p = P(s, id); p.alive = false; p.dying = false; p.died = s.round; }
}
function nextRound(s, now) {
  s.round++; s.phase = "day"; s.roundTrials = 0; s.dawn = null; s.night = null; s.reveal = null; s.vote = null;
  for (const p of s.players) if (p.shield && p.shield.round < s.round) p.shield = null;
  if (alive(s).length <= finalAt(s)) { s.final = true; say(s, "The final", now); }
  planDay(s);
}
function startTrust(s, now) { s.phase = "trust"; s.trust = { votes: {}, end: now + T(s, 120000) }; }
function startUnmask(s, now) { s.phase = "unmask"; s.unmask = { order: alive(s).map((p) => p.id), shown: 0, next: now + 3000 }; }
// early: the host ended the game where it stood, with no last betrayal: whoever is Forsworn and still in wins
function finishGame(s, now, early) {
  const F = forsworn(s), win = F.length ? "forsworn" : "loyal";
  if (F.length >= 2 && !s.honour && !early) { s.phase = "honour"; s.honour = { choices: {}, end: now + T(s, 90000) }; return; }
  if (early) { s.trial = null; s.brk = null; s.vote = null; s.reveal = null; s.night = null; s.dawn = null; s.trust = null; s.unmask = null; s.honour = null; for (const p of s.players) p.dying = false; }
  // the Loyal take the Purse they built; the Forsworn take what it fell short, so every point they sabotaged is theirs
  const won = win === "forsworn" ? Math.max(0, s.opts.potCap - s.pot) : s.pot;
  const tiers = (s.opts.prizes || []).filter((x) => x.what && won >= x.at * s.opts.potCap), prize = tiers.length ? tiers[tiers.length - 1].what : s.opts.prize;
  let to = win === "forsworn" ? F.map((p) => p.id) : alive(s).map((p) => p.id), how = null;
  if (s.honour) {
    say(s, "Honour or betray: " + F.map((p) => p.name + " " + s.honour.choices[p.id]).join(", "), now);
    const b = Object.entries(s.honour.choices).filter(([, v]) => v === "betray").map(([id]) => id);
    if (b.length === 1) { to = b; how = "betrayed"; } else if (b.length > 1) { to = []; how = "nobody"; } else how = "honoured";
  }
  s.phase = "end"; s.result = { winner: win, prize, tier: tiers.length ? tiers[tiers.length - 1].at : 0, to, how, ...(early ? { early: true } : {}), pot: s.pot, won, coins: coinsOf(prize, won), cap: s.opts.potCap, awards: awardsOf(s), peeked: (s.peeked || []).map((x) => x.round) };
  say(s, (win === "forsworn" ? "The Forsworn win" : "The Loyal win") + " · prize: " + prize, now);
}
function awardsOf(s) {
  const out = [], taken = new Set(), give = (title, id, why) => { if (id && !taken.has(id) && P(s, id)) { taken.add(id); out.push({ title, id, name: P(s, id).name, why }); } };
  const fAt = (p, r) => p.role === "f" && !(p.turned && p.turned >= r); // (a recruit was Loyal at every vote before the night they joined)
  const hitF = {}, hitL = {}; for (const v of s.stats.votes) for (const [voter, tg] of Object.entries(v.ballots)) { const p = P(s, tg); if (!p) continue; const o = fAt(p, v.round) ? hitF : hitL; o[voter] = (o[voter] || 0) + 1; }
  const best = (o) => { const e = Object.entries(o).sort((a, b) => b[1] - a[1]); return e.length && (e.length < 2 || e[0][1] > e[1][1]) ? e[0] : null; };
  let b = best(hitF); if (b) give("The Sharpest Eye", b[0], "voted against a Forsworn " + b[1] + (b[1] === 1 ? " time" : " times"));
  // recruiting (Classic's awards): the first to join the Forsworn, and the last to say no and stay Loyal
  const turn = s.players.filter((p) => p.turned && p.role === "f").sort((a, c) => a.turned - c.turned)[0]; if (turn) give("The Turncoat", turn.id, "joined the Forsworn on night " + turn.turned);
  const no = s.players.filter((p) => (p.refused || []).length && p.role !== "f").sort((a, c) => c.refused[c.refused.length - 1].round - a.refused[a.refused.length - 1].round)[0];
  if (no) { const x = no.refused[no.refused.length - 1]; give("Couldn’t Be Bought", no.id, x.mode === "bargain" ? "refused the Forsworn’s Last Offer on night " + x.round : "said no to the Forsworn on night " + x.round); }
  const F = s.players.filter((p) => p.role === "f"); const dec = F.filter((p) => !taken.has(p.id)).map((p) => [p.id, (s.stats.against[p.id] || []).length]).sort((a, c) => a[1] - c[1])[0]; if (dec) give("The Grand Deceiver", dec[0], dec[1] ? "was Forsworn, but had only " + dec[1] + (dec[1] === 1 ? " vote" : " votes") + " against them all night" : "was Forsworn, but had no votes against them all night");
  b = best(s.stats.wins); if (b) give("Trial Machine", b[0], "won " + b[1] + (b[1] === 1 ? " Trial" : " Trials"));
  b = best(Object.fromEntries(Object.entries(s.stats.against).map(([k, v]) => [k, v.length]))); if (b) give("The Lightning Rod", b[0], "had " + b[1] + (b[1] === 1 ? " vote" : " votes") + " against them, more than anyone else");
  if (s.stats.firstBlood) give("First Blood", s.stats.firstBlood, "was the first to be poisoned");
  b = best(s.stats.ghostPts || {}); if (b && b[1] > 0) give("The Restless Ghost", b[0], "scored " + b[1] + (b[1] === 1 ? " point" : " points") + " in the Trials as a Ghost");
  b = best(s.stats.calls); if (b) give("The Ghost Who Saw", b[0], "guessed who would be voted out " + b[1] + (b[1] === 1 ? " time" : " times") + " as a Ghost");
  b = best(hitL); if (b) give("Barking Up the Wrong Tree", b[0], "voted against a Loyal player " + b[1] + (b[1] === 1 ? " time" : " times"));
  return out.slice(0, 6);
}

// a pause stops every clock: on resume, each deadline (and each answer's time) moves on by as long as the pause lasted
function shiftClocks(s, d) {
  const mv = (o, ...ks) => { if (o) for (const k of ks) if (typeof o[k] === "number") o[k] += d; };
  const t = s.trial, it = t && t.item;
  mv(t, "introEnd"); mv(it, "end", "from", "revealEnd", "start", "opened");
  if (it) { for (const x of Object.values(it.inputs || {})) mv(x, "t"); for (const x of it.taps || []) mv(x, "t"); for (const x of Object.values(it.ghost || {})) mv(x, "t"); for (const x of it.gtaps || []) mv(x, "t"); }
  mv(s.brk, "end"); mv(s.vote, "talkEnd", "voteEnd"); mv(s.reveal, "roleAt", "at"); mv(s.night, "end"); mv(s.dawn, "lastEnd", "at");
  mv(s.trust, "end", "at"); mv(s.unmask, "next"); mv(s.honour, "end");
}
// the host ends a Trial: the questions that finished count, and the one still open doesn't, so the moment the host
// taps makes no difference; in a knockout (Rock Paper Scissors, One Leg, the Statue) everyone still in shares the lead,
// and a tie is settled by lot
function endEarly(s, t, it) {
  if (!it || it.stage === "reveal") return;
  const A = alive(s).map((p) => p.id);
  const still = it.k === "rps" ? (t.left || A).filter((id) => A.includes(id)) : it.k === "survive" ? A.filter((id) => !it.out.includes(id)) : [];
  for (const id of still) t.scores[id] = (t.scores[id] || 0) + 1;
}
// the clock running now, as [object, key], for the host's "a minute more"
function clockNow(s) {
  const it = s.trial && s.trial.item;
  if (s.phase === "trial" && it && ["open", "study", "prep"].includes(it.stage) && it.end && it.k !== "snap") return [it, "end"];
  if (s.phase === "talk") return [s.vote, "talkEnd"];
  if (s.phase === "vote") return [s.vote, "voteEnd"];
  if (s.phase === "night") return [s.night, "end"];
  if (s.phase === "dawn" && s.dawn.lastEnd) return [s.dawn, "lastEnd"];
  if (s.phase === "trust" && !s.trust.result) return [s.trust, "end"];
  if (s.phase === "honour") return [s.honour, "end"];
  return null;
}
// someone the host took out of the game: their turn in a Trial ends, and an Oath they hadn't sworn is dealt. Nothing
// says whether any Forsworn are left: with none, the game plays on to its final, and the house poisons in their place.
function afterLeaving(s, now, rnd, id) {
  const it = s.trial && s.trial.item;
  if (it && (it.actor === id || it.teller === id) && ["open", "prep"].includes(it.stage)) { it.end = now; if (it.k === "truths") it.lie = it.lie || 1; }
  if (s.phase === "oath" && s.players.every((p) => p.left || p.optIn)) return deal(s, now, rnd);
}

// The last call: once everyone but one has voted at the Reckoning or in Trust or Doubt, or at night everyone but one
// of the Loyal has tapped and the Forsworn agree, whoever is left has thirty seconds, not the rest of a two-minute
// clock (their phone buzzes ten seconds before it closes). Once a vote or a night, so the host's "a minute more" holds.
const LASTCALL = 30000;
function lastCalls(s, now) {
  const A = alive(s), cut = (o, key, left) => { if (left !== 1 || o.lastCall) return false; o.lastCall = true; o[key] = Math.min(o[key], now + T(s, LASTCALL)); return true; };
  if (s.phase === "vote" && s.vote) return cut(s.vote, "voteEnd", A.filter((p) => !(p.id in s.vote.ballots)).length);
  if (s.phase === "trust" && s.trust && !s.trust.result) return cut(s.trust, "end", A.filter((p) => !s.trust.votes[p.id]).length);
  if (s.phase === "night" && s.night) {
    const n = s.night, F = forsworn(s);
    if (!F.every((f) => [].concat(n.picks[f.id] || []).length >= Math.min(picksOf(n), A.length - F.length)) || !agreed(s)) return false;
    return cut(n, "end", A.filter((p) => p.role !== "f" && !nightDone(n, p.id)).length);
  }
  return false;
}

export function tick(s, now, ctx) {
  if (s.paused) return false;
  const rnd = ctx.rnd; let ch = false; const mark = () => { ch = true; };
  if ((s.test || s.practice) && botsMove(s, now, rnd)) mark();
  if (s.practice && botsAnswer(s, now, rnd)) mark();
  if (s.test && s.phase === "trial" && s.trial && s.trial.key !== "tempt" && s.trial.stage === "intro" && now >= s.trial.introEnd) {
    // a test game doesn't play the Trials: everyone gets a random score
    const t = s.trial; for (const p of alive(s)) t.scores[p.id] = Math.floor(rnd() * 6); t.i = 5; t.wrongF = Math.floor(rnd() * 3);
    t.item = null; finishTrial(s, now, rnd); mark();
  }
  if (s.phase === "roles" && s.players.every((p) => p.left || p.acked)) { s.phase = "day"; s.round = 1; planDay(s); mark(); }
  if (s.phase === "trial" && s.trial) {
    const t = s.trial;
    if (t.stage === "intro" && t.introEnd && now >= t.introEnd) { nextItem(s, now, rnd); mark(); }
    const it = t.item;
    if (t.stage === "play" && it) {
      if (it.stage === "study" && now >= it.end) {
        if (it.k === "recall") { it.stage = "open"; it.from = now; it.end = now + T(s, OPEN.recall * 1000); }
        else if (it.k === "cell") { it.stage = "blank"; it.from = now; it.end = now + 4000; }
        mark();
      } else if (it.stage === "blank" && now >= it.end) {
        const g = it.grid.slice(); if (t.i % 2 === 0) { const i = Math.floor(rnd() * 12), spare = CHSYM.filter((x) => !g.includes(x)); g[i] = pick(spare, rnd); it.changed = [i]; } else { const i = Math.floor(rnd() * 12); let j; do j = Math.floor(rnd() * 12); while (j === i); [g[i], g[j]] = [g[j], g[i]]; it.changed = [i, j]; }
        it.before = it.grid; it.grid = g; it.stage = "open"; it.from = now; it.end = now + T(s, OPEN.cell * 1000); mark();
      } else if (it.stage === "open" && (now >= it.end || (!["actor", "survive", "snap", "word"].includes(it.k) && !owed(s, it).length && Object.keys(it.inputs).length) || (it.k === "survive" && alive(s).filter((p) => !it.out.includes(p.id)).length <= 1))) {
        it.res = score(s, t, it, ctx); it.gres = ghostScore(s, t, it, ctx); it.stage = "reveal"; it.revealEnd = now + (it.k === "actor" ? 4000 : it.k === "survive" ? 6000 : 5000); t.results.push(it.res); t.i++; mark();
      } else if (it.stage === "reveal" && now >= it.revealEnd) { nextItem(s, now, rnd); mark(); }
      if (it.k === "truths" && it.stage === "prep" && now >= it.end) { it.lie = it.lie || 1 + Math.floor(rnd() * 3); it.stage = "open"; it.from = now; it.end = now + T(s, OPEN.truths * 1000); mark(); }
    }
  }
  if (s.phase === "break" && s.brk && s.brk.end && now >= s.brk.end) { toDay(s); mark(); }
  if (s.phase === "talk" && now >= s.vote.talkEnd) { openVote(s, now); mark(); }
  if (s.phase === "vote") { const A = alive(s); if (A.every((p) => p.id in s.vote.ballots) || now >= s.vote.voteEnd) { closeVote(s, now, rnd); mark(); } }
  if (s.phase === "reveal" && s.reveal && s.reveal.roleAt && now >= s.reveal.roleAt && !s.reveal.shown) { s.reveal.shown = true; P(s, s.reveal.id).revealed = true; mark(); }
  if (s.phase === "night") {
    const n = s.night, A = alive(s), F = forsworn(s);
    const fDone = F.every((f) => [].concat(n.picks[f.id] || []).length >= Math.min(picksOf(n), A.length - F.length)) && agreed(s);
    // an offer goes to the chosen player's phone the moment the Forsworn agree, and they get at least RECRUIT.answer to answer it
    if (n.mode && fDone && !n.target && F.length) {
      const id = [].concat(n.picks[F[0].id] || [])[0], p = id && P(s, id);
      if (p && p.alive && p.role !== "f" && !canShow(s, id, "offer")) {
        // their phone can't show the offer (an old page or app): tonight is an ordinary night, and the Forsworn choose who
        // to poison (their phones say why). A Whisper is still owed, for a later night; a Last Offer stays next
        say(s, p.name + "’s phone can’t show " + OFFERS[n.mode] + " (an old page or app), so tonight is an ordinary night", now);
        if (n.mode === "convert") s.recruit.due++;
        delete n.mode; delete n.target; delete n.answer; n.picks = {}; n.fell = id; n.end = Math.max(n.end, now + T(s, RECRUIT.answer)); mark();
      } else if (p && p.alive && p.role !== "f") { n.target = id; n.asked = now; n.end = Math.max(n.end, now + T(s, RECRUIT.answer)); say(s, OFFERS[n.mode][0].toUpperCase() + OFFERS[n.mode].slice(1) + " goes to " + p.name, now); mark(); }
    }
    const lDone = A.filter((p) => p.role !== "f").every((p) => nightDone(n, p.id)) && (!n.mode || !!n.answer || !F.length);
    if ((fDone && lDone) || now >= n.end) { resolveNight(s, now, rnd); mark(); }
  }
  if (s.phase === "trust") {
    const A = alive(s), v = s.trust;
    if (!v.result && (A.every((p) => v.votes[p.id]) || now >= v.end)) { v.result = A.every((p) => v.votes[p.id] === "trust") ? "trust" : "doubt"; v.count = A.filter((p) => v.votes[p.id] !== "trust").length; v.at = now; say(s, "Trust or doubt: " + A.map((p) => p.name + " " + (v.votes[p.id] || "no answer")).join(", "), now, 2000); mark(); }
  }
  if (s.phase === "unmask" && now >= s.unmask.next) {
    const u = s.unmask; if (u.shown < u.order.length) { P(s, u.order[u.shown]).revealed = true; u.shown++; u.next = now + 3200; } else finishGame(s, now); mark();
  }
  if (s.phase === "honour") { const F = forsworn(s), h = s.honour; if (F.every((p) => h.choices[p.id]) || now >= h.end) { for (const p of F) h.choices[p.id] = h.choices[p.id] || "honour"; finishGame(s, now); mark(); } }
  if (lastCalls(s, now)) mark();
  if (ch) s.ver++;
  return ch;
}

// one input from one phone. Returns {error} to show that phone, or nothing.
export function act(s, pid, a, now, ctx) {
  const me = P(s, pid); if (!me || me.left) return { error: "You’re not in this game." };
  const dir = s.director === pid, rnd = ctx.rnd, it = s.trial && s.trial.item, v = a && a.v;
  const done = () => { s.ver++; return null; };
  const need = (ok, msg) => (ok ? null : { error: msg || "That can’t be done right now." });
  if (s.paused && !["pause", "tool", "words", "chat", "whisper"].includes(a && a.a)) return need(false, "The game is paused. Wait for the host to carry on.");
  switch (a && a.a) {
    // --- the lobby and the oath
    case "opts": { if (!dir || s.phase !== "lobby") return need(false); const o = a.opts || {}; if (["secret", "public"].includes(o.shield)) s.opts.shield = o.shield; if (typeof o.prize === "string") s.opts.prize = clip(o.prize.trim(), 80) || PRIZE0; if (Array.isArray(o.prizes)) s.opts.prizes = o.prizes.filter((x) => x && x.what).slice(0, 2).map((x) => ({ at: +x.at === 1 ? 1 : 0.5, what: clip(x.what, 80) })); if (typeof o.title === "string") s.opts.title = clip(o.title.trim(), 40) || "The Betrayal"; if (typeof o.twists === "boolean") s.opts.twists = o.twists; if (typeof o.recruit === "boolean") s.opts.recruit = o.recruit; if (typeof o.courses === "boolean") s.opts.courses = o.courses; if (["short", "normal", "long"].includes(o.talk)) s.opts.talk = o.talk; return done(); }
    case "bots": { if (!dir || !(s.test || s.practice) || s.phase !== "lobby") return need(false); addBots(s, Math.min(s.practice ? 16 : MAXP, Math.max(s.players.length + 1, +v || 8)), now, rnd); return done(); }
    case "start": {
      if (!dir || s.phase !== "lobby") return need(false);
      if (s.players.length < MINP) return { error: "The game needs at least " + MINP + " players, and " + s.players.length + (s.players.length === 1 ? " has" : " have") + " joined so far." };
      s.phase = "oath"; s.started = now; if (!s.plan.length) s.plan = shuffle(Object.keys(TRIALS), rnd); say(s, "The Oath: " + s.players.length + " players", now); return done();
    }
    case "optin": { if (s.phase !== "oath") return need(false, "The Oath has closed. The roles have been given out."); if (!["yes", "no", "any"].includes(v)) return need(false); me.optIn = v; if (s.players.every((p) => p.left || p.optIn)) deal(s, now, rnd); return done(); }
    case "ack": { if (s.phase !== "roles") return need(false, "The game has already moved on."); me.acked = true; return done(); }
    // --- the host moves the evening on: the next step of the plan, a short break, and on after each result
    case "next": { if (!dir || s.phase !== "day") return need(false); if (!runStep(s, now, rnd)) { planDay(s); runStep(s, now, rnd); } return done(); }
    case "break": { if (!dir || s.phase !== "day" || v !== "interval") return need(false); startBreak(s, "interval", now); return done(); }
    case "brkEnd": { if (!dir || s.phase !== "break") return need(false); toDay(s); return done(); }
    case "pause": {
      if (!dir || ["lobby", "end"].includes(s.phase)) return need(false);
      if (v === "off") { if (!s.paused) return need(false); shiftClocks(s, now - s.paused.at); s.paused = null; say(s, "Resumed", now); return done(); }
      if (s.paused) return need(false); s.paused = { at: now }; say(s, "Paused", now); return done();
    }
    case "brkMore": { if (!dir || s.phase !== "break") return need(false); s.brk.end += 5 * 60000; s.brk.dur += 5 * 60000; return done(); }
    case "cont": {
      if (!dir) return need(false);
      if (s.phase === "trial" && s.trial && s.trial.stage === "intro") { nextItem(s, now, rnd); return done(); }
      if (s.phase === "trial" && s.trial && s.trial.stage === "done") { toDay(s); return done(); }
      if (s.phase === "reveal" && (s.reveal.shown || s.reveal.secret)) { afterReveal(s, now); return done(); }
      if (s.phase === "dawn" && !s.dawn.revealed) { revealDawn(s, now); return done(); }
      if (s.phase === "dawn" && s.dawn.revealed) { nextRound(s, now); return done(); }
      if (s.phase === "trust" && s.trust.result) { if (s.trust.result === "trust") startUnmask(s, now); else openReckoning(s, now); return done(); }
      return need(false);
    }
    // --- the host's tools, for when something goes wrong: none of them shows a role, except "roles", which the host's
    // phone asks about three times, and which everyone is told about at the end
    case "tool": return tool(s, pid, a, now, ctx, done, need);
    case "out": { if (!it || it.k !== "survive" || it.stage !== "open") return need(false); const who = dir && a.who && P(s, a.who) ? a.who : pid; if (P(s, who) && P(s, who).alive && !it.out.includes(who)) it.out.push(who); return done(); }
    // --- answers
    case "ans": {
      if (it && it.stage === "open" && !me.alive && !me.left && GHOSTK.includes(it.k)) { // a Ghost, for the Ghosts' score
        const G = (it.ghost = it.ghost || {});
        if (it.k === "snap") { if (now < it.start) return need(false); const gt = (it.gtaps = it.gtaps || []); if (gt.filter((x) => x.id === pid && now - x.t < 600).length) return null; gt.push({ id: pid, t: now }); return done(); }
        if (it.k === "truths") { if (pid in G || ![1, 2, 3].includes(+v)) return need(false); G[pid] = { v: +v, t: now }; return done(); }
        if (pid in G && it.k !== "recall" && it.k !== "word") return need(false, "You’ve already answered.");
        G[pid] = { v: clip(v, it.k === "recall" ? 600 : 80), t: now }; return done();
      }
      if (!it || it.stage !== "open") return need(false, "Too late. That question has closed."); if (!me.alive) return need(false);
      if (["text", "number", "hilo", "vote", "word", "recall", "cell", "tempt"].includes(it.k)) { if (pid in it.inputs && it.k !== "recall" && it.k !== "word") return need(false, "You’ve already answered."); it.inputs[pid] = { v: clip(v, it.k === "recall" ? 600 : 80), t: now }; return done(); }
      if (it.k === "rps") { if (!it.pairs.flat().includes(pid) || pid in it.inputs || !["rock", "paper", "scissors"].includes(v)) return need(false); it.inputs[pid] = { v, t: now }; return done(); }
      if (it.k === "snap") { if (now < it.start) return need(false); if (it.taps.filter((x) => x.id === pid && now - x.t < 600).length) return null; it.taps.push({ id: pid, t: now }); return done(); }
      if (it.k === "truths") { if (pid === it.teller || pid in it.inputs || ![1, 2, 3].includes(+v)) return need(false); it.inputs[pid] = { v: +v, t: now }; return done(); }
      return need(false);
    }
    case "accept": { if (!dir || !s.trial || s.trial.stage === "done" || !s.trial.results.length || !P(s, v) || !P(s, v).alive) return need(false); const last = s.trial.results[s.trial.results.length - 1]; if (!last.right || last.right.includes(v) || !P(s, v)) return need(false); last.right.push(v); s.trial.scores[v] = (s.trial.scores[v] || 0) + 1; return done(); }
    case "guess": { if (!it || it.k !== "actor" || it.stage !== "open" || (pid !== it.actor && !dir)) return need(false); if (v !== "none" && (!P(s, v) || v === it.actor)) return need(false); it.guess = v; it.end = now; return done(); }
    case "reword": { if (!it || it.k !== "actor" || pid !== it.actor || it.skips >= 2) return need(false); const d = TRIALS[s.trial.key], bank = d.bank === "songs" ? SONGS : d.bank === "draw" ? PICTIONARY : CHARADES; it.word = String(pick(bank.slice(0, reach(s, bank)), rnd)); it.skips++; return done(); }
    case "lie": { if (!it || it.k !== "truths" || pid !== it.teller || it.stage !== "prep" || ![1, 2, 3].includes(+v)) return need(false); it.lie = +v; return done(); }
    case "told": { if (!it || it.k !== "truths" || (pid !== it.teller && !dir) || it.stage !== "prep" || !it.lie) return need(false, "Choose which one is the lie first."); it.stage = "open"; it.from = now; it.end = now + T(s, OPEN.truths * 1000); return done(); }
    // --- the Reckoning, the night, the end
    case "ballot": { if (s.phase !== "vote") return need(false, s.phase === "talk" ? "The vote opens when the talking time is over." : "The vote has closed."); const tg = P(s, v); if (!tg || !tg.alive || v === pid || v === s.vote.immune || (s.vote.revote && !s.vote.revote.includes(v))) return need(false); if (me.alive) s.vote.ballots[pid] = v; else s.vote.calls[pid] = v; return done(); }
    case "pick": { if (s.phase !== "night") return need(false, "The night is over."); if (!me.alive || me.role !== "f") return need(false); const tg = P(s, v); if (!tg || !tg.alive || tg.role === "f") return need(false); const n = s.night, k = picksOf(n), cur = [].concat(n.picks[pid] || []); if (n.target) return need(false, "Your choice has already gone to " + P(s, n.target).name + "’s phone, so it can’t be changed now."); n.picks[pid] = k > 1 ? (cur.includes(v) ? cur.filter((x) => x !== v) : cur.concat([v]).slice(-k)) : [v]; return done(); }
    // the chosen player's answer to the Whisper or the Last Offer
    case "offer": { const n = s.night; if (s.phase !== "night" || !n || !n.mode || n.target !== pid || !me.alive || !["accept", "refuse"].includes(v)) return need(false, "Too late. The night is over."); if (n.answer) return need(false, "You’ve already answered."); offerAnswer(s, me, v, now); return done(); }
    case "whisper": { if (!chatting(s, me) || !WHISPERS[+v]) return need(false); chat(s, pid, WHISPERS[+v], now); return done(); }
    case "chat": {
      const text = String(v || "").replace(/\s+/g, " ").trim(); if (!text) return need(false, "Type something first.");
      if (!chatting(s, me)) return need(false);
      if ((s.chat || []).some((x) => x.f === pid && now - x.t < 800)) return null; // (a double tap)
      chat(s, pid, text, now); return done();
    }
    case "words": {
      const text = clip(String(v || "").replace(/\s+/g, " ").trim(), WORDS); if (!text) return need(false, "Type something first.");
      if (s.phase === "reveal" && s.reveal && s.reveal.id === pid && !s.reveal.secret && !s.reveal.words) { s.reveal.words = text; say(s, me.name + "’s last words", now); return done(); }
      return need(false);
    }
    case "sleep": { if (s.phase !== "night") return need(false, "The night is over."); if (!me.alive) return need(false); s.night.slept[pid] = true; return done(); }
    case "crown": {
      if (!["talk", "vote"].includes(s.phase)) return need(false, "The vote has closed.");
      if (!s.crown || s.crown.used || s.crown.id !== pid || !me.alive || s.vote.immune) return need(false);
      s.crown.used = true; s.vote.immune = pid; let undone = 0; for (const [k, tg] of Object.entries(s.vote.ballots)) if (tg === pid) { delete s.vote.ballots[k]; undone++; }
      if (undone) { s.vote.lastCall = false; s.vote.voteEnd = Math.max(s.vote.voteEnd, now + T(s, LASTCALL)); } // (those who voted for them vote again, in time)
      if (s.vote.revote) s.vote.revote = s.vote.revote.filter((id) => id !== pid);
      say(s, me.name + " laid down the Crown", now);
      if (s.phase === "vote" && s.vote.revote && s.vote.revote.length <= 1) closeVote(s, now, rnd);
      return done();
    }
    case "trust": { if (s.phase !== "trust" || s.trust.result) return need(false, "The vote has closed."); if (!me.alive || !["trust", "doubt"].includes(v)) return need(false); s.trust.votes[pid] = v; return done(); }
    case "honour": { if (s.phase !== "honour") return need(false, "That choice has closed."); if (!me.alive || me.role !== "f" || !["honour", "betray"].includes(v)) return need(false); s.honour.choices[pid] = v; return done(); }
    // one tap on the end screen, how the game was, kept in the log for /admin; once each
    case "rate": {
      if (s.phase !== "end" || ![1, 2, 3, 4, 5].includes(+v)) return need(false);
      const r = (s.ratings = s.ratings || {}); if (r[pid]) return need(false, "You’ve already rated it. Thank you.");
      r[pid] = +v; say(s, me.name + " rated the game " + +v + " out of 5", now); return done();
    }
    // the one question after the rating (4 or 5: what they loved most; 1 to 3: what we should change), once each, with
    // their rating, for /admin's Feedback list; an empty answer is a Skip. Kept without the player's name (s.notes)
    case "comment": {
      if (s.phase !== "end") return need(false);
      const r = (s.ratings || {})[pid]; if (!r) return need(false, "Rate the game first.");
      const n = (s.notes = s.notes || {}); if (n[pid]) return need(false, "You’ve already answered. Thank you.");
      const text = clip(String(typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim(), NOTEMAX).replace(/[\ud800-\udbff]$/, "");
      n[pid] = { r, t: text, at: now, n: s.players.filter((p) => !p.left && !p.bot).length };
      say(s, me.name + (text ? " answered the question after the rating" : " skipped the question after the rating"), now); return done();
    }
    case "again": { if (!dir || s.phase !== "end") return need(false); if (s.opts.once && s.result && !s.result.early) return need(false, "This Table was for one game, and that game has been played. To play again, book another Table."); const keep = s.players.filter((p) => !p.left).map((p) => ({ ...p, role: null, alive: true, optIn: null, acked: false, shield: null, revealed: false, exiled: null, died: null, dying: false, turned: null, refused: null })); const g = newGame(now, rnd, s.opts); if (s.test) g.test = true; if (s.practice) g.practice = true; g.plan = s.plan; g.players = keep; g.director = s.director; if (s.booker) g.booker = s.booker; g.ver = s.ver + 1; Object.keys(s).forEach((k) => delete s[k]); Object.assign(s, g); return null; }
  }
  return need(false);
}
function tool(s, pid, a, now, ctx, done, need) {
  if (s.director !== pid) return need(false, "Only the host can do that.");
  if (s.paused) now = s.paused.at; // its clocks then move on with everyone else's when the game carries on
  const rnd = ctx.rnd, t = s.trial, it = t && t.item, who = a.who && P(s, a.who);
  switch (a.v) {
    case "skip": if (t && t.stage === "intro") { nextItem(s, now, rnd); return done(); } if (it && ["open", "study", "prep", "blank"].includes(it.stage)) { it.end = now; if (it.k === "truths" && it.stage === "prep") it.lie = it.lie || 1; return done(); } return need(false);
    case "endTrial": if (!t || t.stage === "done") return need(false); endEarly(s, t, it); finishTrial(s, now, rnd); return done();
    case "voteNow": if (s.phase !== "talk") return need(false, s.phase === "vote" ? "The vote is already open." : "The vote has closed."); openVote(s, now); return done();
    case "closeVote": if (s.phase !== "vote") return need(false, "The vote has closed."); closeVote(s, now, rnd); return done();
    case "more": { const c = clockNow(s); if (!c) return need(false); c[0][c[1]] = Math.max(c[0][c[1]], now) + 60000; return done(); }
    case "end": if (["lobby", "end"].includes(s.phase)) return need(false); s.paused = null; say(s, "The host ended the game", now); finishGame(s, now, true); return done();
    case "dawnNow": if (s.phase !== "night") return need(false, "The night is over."); resolveNight(s, now, rnd); return done();
    case "deal": if (s.phase !== "oath") return need(false); deal(s, now, rnd); return done();
    case "begin": if (s.phase !== "roles") return need(false); for (const p of s.players) p.acked = true; return done();
    case "skipStep": if (s.phase !== "day" || !s.steps[s.stepAt] || s.steps[s.stepAt].k === "reckon") return need(false); s.stepAt++; return done();
    case "host": if (!who || who.left || who.bot || who.id === pid) return need(false); s.director = who.id; say(s, who.name + " is now the host", now); return done();
    case "remove":
      if (!who || who.id === pid || who.left) return need(false);
      if (s.phase === "lobby") { s.players = s.players.filter((p) => p.id !== who.id); return done(); }
      who.left = true; who.alive = false; who.shield = null; who.dying = false; say(s, who.name + " left the game", now);
      if (s.cast && s.cast.id === who.id) s.cast.used = true;
      if (s.crown && s.crown.id === who.id) s.crown.used = true;
      afterLeaving(s, now, rnd, who.id); return done();
    case "roles":
      if (a.sure !== "SHOW THE ROLES" || !s.players.some((p) => p.role)) return need(false, "Type SHOW THE ROLES to confirm.");
      s.peeked = (s.peeked || []).concat([{ t: now, round: s.round }]).slice(-20); say(s, "The host opened the roles", now); s.ver++;
      return { peek: s.players.filter((p) => !p.left).map((p) => ({ name: p.name, role: p.role, alive: p.alive })) };
  }
  return need(false);
}
// The Oath: volunteers first, then the "either way"s, then whoever must.
function deal(s, now, rnd) {
  const live = s.players.filter((p) => !p.left), n = live.length, k = forswornFor(n);
  const yes = shuffle(live.filter((p) => p.optIn === "yes"), rnd), any = shuffle(live.filter((p) => !p.optIn || p.optIn === "any"), rnd), no = shuffle(live.filter((p) => p.optIn === "no"), rnd);
  const chosen = [...yes, ...any, ...no].slice(0, k).map((p) => p.id);
  for (const p of s.players) { p.role = !p.left && chosen.includes(p.id) ? "f" : "l"; p.acked = false; }
  s.phase = "roles"; s.finalAt = finalFor(n); s.total = roundsFor(n, s.finalAt); s.recruit = { dealt: k, n: 0, due: 0, early: null, lone: null, next: null, offers: [] }; say(s, "Roles dealt: " + k + " Forsworn (" + names(s, chosen) + ")", now);
}

// ---------------------------------------------------------------------------------------------------------------
// What one phone may see. pid null: the TV (or anyone without a token).
export function viewFor(s, pid, now) {
  const me = pid ? P(s, pid) : null, over = s.phase === "end";
  const role = (p) => (over || p.revealed ? p.role : null);
  const o = {
    mode: "modern", test: !!s.test, ...(s.practice ? { practice: true } : {}), ver: s.ver, now, phase: s.phase, round: s.round, final: s.final, pot: s.pot, potCap: s.opts.potCap, title: s.opts.title,
    tiers: (s.opts.prizes || []).length > 0, director: s.director ? { id: s.director, name: (P(s, s.director) || {}).name } : null,
    players: s.players.filter((p) => !p.left).map((p) => ({ id: p.id, name: p.name, color: p.color, bot: p.bot || undefined, alive: p.alive || !!p.dying, role: role(p), shield: p.shield && !p.shield.secret && p.shield.round === s.round ? true : false, joined: over && p.turned ? p.turned : undefined, optedIn: s.phase === "oath" ? !!p.optIn : undefined, acked: s.phase === "roles" ? !!p.acked : undefined })),
    paused: s.paused ? s.paused.at : null, brk: s.brk, done: { tempt: !!s.done.tempt, starter: !!s.done.starter, main: !!s.done.main, dessert: !!s.done.dessert }, roundTrials: s.roundTrials || 0,
  };
  if (s.phase === "lobby") o.opts = { shield: s.opts.shield, twists: s.opts.twists, recruit: s.opts.recruit !== false, courses: s.opts.courses, talk: talkOf(s.opts), prize: me && s.director === pid ? s.opts.prize : undefined, coins: me && s.director === pid ? s.opts.prize === PRIZE0 : undefined, prizes: me && s.director === pid ? s.opts.prizes : undefined, title: s.opts.title };
  if (s.phase === "day") o.next = stepLabel(s, s.steps[s.stepAt]) || "The Reckoning";
  if (based(s)) o.locked = Object.keys(TRIALS).filter((k) => !BASE_TRIALS.includes(k)).map((k) => TRIALS[k].title); // what a pass would add
  if (s.trial) {
    const t = s.trial, it = t.item;
    o.trial = { key: t.key, title: t.title, rules: t.rules, stage: t.stage, ghostBest: t.stage === "done" && t.ghostBest ? t.ghostBest : undefined, introEnd: t.introEnd, i: t.i, prize: t.prize && !s.final, offer: t.offer, scores: t.stage === "done" && t.special !== "cast" ? t.scores : undefined, winners: t.stage === "done" && t.special !== "cast" ? t.winners : undefined, points: t.stage === "done" ? t.points : undefined, sanctPublic: t.stage === "done" && t.sanct && s.opts.shield === "public" ? t.sanct : undefined, wrongF: t.stage === "done" ? t.wrongF || 0 : undefined, special: t.special === "confess" ? "secret" : t.special, byLot: t.stage === "done" ? !!t.byLot : undefined, tally: t.stage === "done" && t.key === "likely" ? t.tally || [] : undefined, gave: t.stage === "done" && t.gave === "crown" ? t.winners[0] : undefined };
    if (it) {
      const x = { k: it.k, stage: it.stage, end: it.end, from: it.from || it.opened, who: Object.keys(it.inputs), revealEnd: it.revealEnd, q: it.q, part: it.part, ref: it.ref, letters: it.letters, answered: Object.keys(it.inputs).length, of: owedCount(s, it) };
      if (it.k === "recall" && it.stage === "study") x.words = it.words;
      if (it.k === "cell") { x.grid = it.stage === "blank" ? null : it.grid; if (it.stage === "reveal") { x.changed = it.changed; x.before = it.before; } }
      if (it.k === "snap") { x.seq = it.seq.slice(0, Math.max(0, Math.min(it.seq.length, Math.floor(((s.paused ? s.paused.at : now) - it.start) / it.step) + 1))); x.start = it.start; x.step = it.step; x.syms = it.syms; x.len = it.seq.length; }
      if (it.k === "rps") { x.pairs = it.pairs; x.bye = it.bye; }
      if (it.k === "survive") x.out = it.out;
      if (it.k === "actor") x.actor = it.actor;
      if (it.k === "truths") { x.teller = it.teller; x.ready = !!it.lie; }
      if (it.stage === "reveal") { x.a = it.a; x.res = it.res; if (it.k === "recall") x.words = it.words; }
      if (me && pid in it.inputs) x.mine = it.inputs[pid].v;
      if (me && it.k === "snap") x.myTaps = it.taps.filter((q) => q.id === pid).length;
      if (me && !me.alive && !me.left && GHOSTK.includes(it.k)) { // a Ghost plays for the Ghosts' score: their own answer, taps and points
        const G = it.ghost || {}; x.ghostPlay = true; if (pid in G) x.mine = G[pid].v;
        if (it.k === "snap") x.myTaps = (it.gtaps || []).filter((q) => q.id === pid).length;
        if (it.stage === "reveal") x.gpts = (it.gres || {})[pid] || 0;
      }
      if (me && it.k === "actor" && it.actor === pid) x.word = it.word, x.skips = it.skips;
      if (me && it.k === "truths" && it.teller === pid) x.lie = it.lie;
      if (me && it.k === "rps") { const pr = it.pairs.find((q) => q.includes(pid)); x.vs = pr ? pr.find((id) => id !== pid) : null; }
      if (s.director === pid && it.stage === "reveal" && it.k === "text") x.wrong = Object.entries(it.inputs).filter(([id]) => !(it.res.right || []).includes(id)).map(([id, y]) => [id, y.v]);
      o.trial.item = x;
    }
    if (t.stage === "done" && t.results.length) o.trial.last = t.results[t.results.length - 1];
  }
  if (s.vote && ["talk", "vote"].includes(s.phase)) o.vote = { stage: s.vote.stage, talkEnd: s.vote.talkEnd, voteEnd: s.vote.voteEnd, revote: s.vote.revote, tie: !!s.vote.tie, voted: Object.keys(s.vote.ballots).length, of: alive(s).length, second: !!s.vote.second, mine: me ? s.vote.ballots[pid] || s.vote.calls[pid] || null : null, secret: s.vote.secret, immune: s.vote.immune || null };
  if (s.reveal && s.phase === "reveal") { const p = P(s, s.reveal.id); o.reveal = { id: p.id, name: p.name, counts: s.reveal.counts, byLot: s.reveal.byLot, cast: s.reveal.cast, roleAt: s.reveal.roleAt, role: s.reveal.shown ? p.role : null, called: s.reveal.shown || s.reveal.secret ? s.reveal.called.map((g) => (P(s, g) || {}).name) : [], secret: s.reveal.secret, words: s.reveal.words || null }; }
  // (the night looks the same on every phone, and on the TV: only the Forsworn learn it's a recruiting night, and only
  // the chosen player's phone carries the offer, in me.offer)
  if (s.phase === "night") { const n = s.night, fm = me && me.alive && me.role === "f"; o.night = { end: n.end, kills: fm ? picksOf(n) : n.kills, done: me ? (me.role === "f" ? [].concat(n.picks[pid] || []).length >= picksOf(n) : nightDone(n, pid)) : undefined }; }
  if (s.phase === "dawn") {
    const d = s.dawn, lk = s.stats.likely || {};
    // with twists on, a night with nobody poisoned may have been a Whisper: then whether Sanctuary saved anyone isn't
    // said (unsure), so a recruiting night looks like a night Sanctuary held
    const unsure = !!s.opts.twists && !d.victims.length;
    o.dawn = { revealed: d.revealed, victims: d.revealed ? d.victims.map((id) => P(s, id).name) : null, saved: d.revealed ? (unsure ? 0 : d.saved) : null, unsure: d.revealed && unsure ? true : undefined, lastEnd: d.lastEnd };
    // the table's own verdict on the dead, from Most Likely To
    if (d.revealed) { o.dawn.likely = d.victims.filter((id) => lk[id]).map((id) => [P(s, id).name, lk[id]]); }
  }
  if (s.trust && s.phase === "trust") o.trust = { end: s.trust.end, voted: Object.keys(s.trust.votes).length, of: alive(s).length, result: s.trust.result, count: s.trust.count, mine: me ? s.trust.votes[pid] || null : null };
  if (s.unmask && s.phase === "unmask") o.unmask = { order: s.unmask.order, shown: s.unmask.shown };
  if (s.honour && s.phase === "honour") o.honour = { end: s.honour.end, made: Object.keys(s.honour.choices).length, of: forsworn(s).length, mine: me ? s.honour.choices[pid] || null : null };
  if (over) o.result = { ...s.result, ...(s.opts.once ? { once: true } : {}), to: s.result.to.map((id) => P(s, id).name), honour: s.honour ? Object.entries(s.honour.choices).map(([id, c]) => [P(s, id).name, c]) : null };
  if (me) {
    o.me = { id: me.id, name: me.name, left: me.left || undefined, alive: me.alive && !me.dying, director: s.director === pid, role: s.phase === "lobby" || s.phase === "oath" ? null : me.role, optIn: me.optIn, acked: me.acked, shield: me.shield && me.shield.round === s.round && me.role !== "f" ? true : false, ghostPts: !me.alive && !me.left ? (s.stats.ghostPts || {})[pid] || 0 : undefined };
    if (me.role === "f" && !["lobby", "oath"].includes(s.phase)) o.me.allies = s.players.filter((p) => p.role === "f" && p.id !== pid).map((p) => ({ name: p.name, alive: p.alive, ...(p.turned ? { joined: p.turned } : {}) }));
    if (me.turned && me.role === "f") o.me.joined = me.turned; // the night this player joined the Forsworn
    if (me.role === "f" && s.recruit && s.recruit.offers.length) o.me.offers = s.recruit.offers.map((x) => ({ round: x.round, mode: x.mode, name: (P(s, x.id) || {}).name, answer: x.answer }));
    if (s.phase === "night" && me.alive) {
      const n = s.night;
      if (me.role === "f" && n.fell) o.me.fell = (P(s, n.fell) || {}).name; // the offer couldn't reach this player's phone
      if (me.role === "f" && n.mode) o.me.recruit = { mode: n.mode, target: n.target ? P(s, n.target).name : null, answer: n.answer || null };
      if (n.mode && n.target === pid) o.me.offer = { mode: n.mode, end: n.end, answer: n.answer || null, slept: !!n.slept[pid], sanct: n.mode === "bargain" && !!me.shield && me.shield.round === s.round };
      if (me.role === "f") { o.me.targets = alive(s).filter((p) => p.role !== "f").map((p) => p.id); o.me.picks = Object.fromEntries(forsworn(s).map((f) => [f.name, [].concat(s.night.picks[f.id] || []).map((id) => P(s, id).name)])); o.me.mine = [].concat(s.night.picks[pid] || []); o.me.sanct = alive(s).filter((p) => p.shield && !p.shield.secret && p.shield.round === s.round).map((p) => p.name); }
    }
    if (s.phase === "dawn" && !s.dawn.revealed && s.dawn.victims.includes(pid)) o.me.victim = true;
    if (s.phase === "reveal" && s.reveal.id === pid && !s.reveal.secret) o.me.words = s.reveal.words || "";
    if (chatting(s, me)) {
      const lines = (s.chat || []).map((x) => [x.f === pid ? "You" : (P(s, x.f) || {}).name || "?", x.m]);
      o.me.chat = lines.slice(-40); o.me.whisperSay = WHISPERS;
      if (s.phase === "night") o.me.whispers = lines.slice(-12);
    }
    if (s.phase === "night" && me.alive && me.role === "f" && forsworn(s).every((f) => [].concat(s.night.picks[f.id] || []).length >= Math.min(picksOf(s.night), alive(s).length - forsworn(s).length)) && !agreed(s)) o.me.split = true;
    if (s.trial && s.trial.stage === "done" && s.trial.sanct === pid) o.me.wonSanct = me.role === "f" ? "wasted" : "yes";
    if (s.phase === "end") { o.me.won = s.result.to.includes(pid); o.me.rated = (s.ratings || {})[pid] || 0; if ((s.notes || {})[pid]) o.me.commented = true; }
    if (s.cast && s.cast.id === pid && !s.cast.used && me.alive) o.me.cast = true;
    if (s.crown && s.crown.id === pid && !s.crown.used && me.alive) o.me.crown = true;
    if (s.confess && s.confess.id === pid) o.me.confess = s.confess.of ? P(s, s.confess.of).name : "self";
    if (s.trial && s.trial.stage === "done" && s.trial.gave && s.trial.winners[0] === pid) o.me.gave = s.trial.gave;
    if (s.director === pid && s.phase === "day") o.me.canSkip = !!s.steps[s.stepAt] && s.steps[s.stepAt].k !== "reckon";
  }
  return o;
}
const owedCount = (s, it) => (it.k === "rps" ? it.pairs.flat().length : it.k === "truths" ? alive(s).length - 1 : ["actor", "survive", "snap"].includes(it.k) ? 0 : alive(s).length);
