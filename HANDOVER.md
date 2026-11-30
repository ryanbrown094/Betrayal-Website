# The Betrayal: developer and operator handover

For whoever runs or changes the product next, most likely an LLM coding assistant working with Ryan. Read this, then `README.md`, then the code. Values of vars live in `wrangler.toml` and `wrangler.staging.toml`; secrets are only ever named here.

---

## 1. What it is

**The Betrayal** is a hosted party game of loyalty and lies for 8 to 24 players in one room. A few players are secretly **the Forsworn**; the rest are **the Loyal**. Each day the table plays **Trials** to fill **the Purse**, then meets at **the Reckoning** to exile someone. Each night the Forsworn poison someone. It runs on a Cloudflare Worker at **thebetrayal.co.uk**.

There are two ways to play, chosen once per Table on the home page after the booking code is entered (Modern is offered first, marked recommended):

- **Modern:** everyone plays on their own phone and the server runs the game. The first to join is **the host**, a player whose phone also moves the evening on. The TV is optional. Phones join at `/join` or `/m/ROOMCD`; the TV is `/t/ROOMCD`.
- **Classic:** phones away. **The Keeper** runs the game from one phone at `/t/ROOMCD#keeper` and reads the lines it gives them; the TV (a laptop cast to it) is `/t/ROOMCD`. Props: blindfolds, chalkboards, chalk.

It is sold as:

- **a Table:** £10, one party. The buyer gets a **booking code**, `OATH-XXXX-XXXX`. Entering it opens a Table (a room); its 48 hours (`PASS_HOURS`) start when the host starts the game, and until then it waits up to 30 days (`LOBBY_DAYS`).
- **a Regular:** £20 a month (a Stripe subscription). One code opens a new Table whenever its owner likes, one at a time, while the subscription is active.

Every Table is its own Durable Object, so any number of parties play at once.

---

## 2. Quick start

```sh
./build.sh
python3 qa/smoke166.py && python3 qa/plan.py && node qa/claim.mjs && node qa/admin.mjs && node qa/modern-engine.mjs
npm i
npx wrangler dev --port 8790 --var ADMIN_TOKEN:dev --var ADMIN_PASSWORD:testpw --var MASTER_PASS:MASTERTEST --var SITE_PASSWORD: --var BUILD:$(cat worker/public/build.txt) &
ADMIN_TOKEN=dev python3 qa/e2e.py http://127.0.0.1:8790/
python3 qa/big.py
```

The Python harnesses need Playwright with Chromium; some tools also need Pillow. Section 8 lists every harness.

**Rules of the road:**

- **Never write the Cloudflare API token, `ADMIN_TOKEN`, `ADMIN_PASSWORD`, `MASTER_PASS`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` or `APPSTORE_PRIVATE_KEY` into any file, zip or commit.** The Cloudflare token goes in the environment at deploy time (`CLOUDFLARE_API_TOKEN`); the rest are Worker secrets (`wrangler secret put`).
- **Deploys must not break games in progress.** Customers may be mid-party. Never change a saved game's shape in a way a running game can't load: add fields with defaults and read them through helpers such as `rulesIn` (Classic). Classic's Keeper phone and TV refuse a saved game whose `v` differs from `SCHEMA` in `src/core.js` ("A game from an older version"), so bumping `SCHEMA` strands every Classic game in progress.
- **Run `./build.sh` before committing.** The built pages in `worker/public` and `worker/src/content.gen.js` are committed; the Git deploy does not run `build.sh`.
- Deploy to **staging** first, run `qa/e2e.py` against it, then production.
- **Stay original.** No names, logos, music, catchphrases, presenter names or set pieces from any TV programme, in code, copy, art or commit messages. All art is original inline SVG; the fonts are OFL. Public wording follows `media/copy/glossary.md`.
- Ryan's preferences: answer first; surgical changes; match file conventions; mark verified versus assumed; never report something done that wasn't run.

---

## 3. Files

```
HANDOVER.md, README.md
build.sh              src/ → index.html (standalone game) and worker/public/play.html (Classic);
                      src/modern-ui.js, modern.css, qr.js, art.js, audio.js → worker/public/modern.html (Modern);
                      site/index.html → worker/public/index.html; site/pages/NAME.html in site/page.html → worker/public/NAME.html;
                      src/content.js → worker/src/content.gen.js; media/web/* → worker/public/media/ (fingerprints in worker/src/media.gen.js);
                      worker/public/build.txt
deploy.sh             build, then wrangler deploy: ./deploy.sh staging | production
wrangler.toml         production Worker (also read by Cloudflare's Git integration and by `wrangler preview`)
wrangler.staging.toml staging Worker
package.json          wrangler as a dev dependency
src/                  the game pages (no framework, no bundler)
  content.js          Trial definitions (MISSIONS, MSET) and the content banks (append-only, §7)
  scripts.js          every Keeper line, the night and ceremony scripts
  core.js             Classic: store and sync, the game plan (RULES0), every rule, awards
  host.js             Classic Keeper phone: the setup wizard (WIZ, RECS), then every phase
  tv.js               Classic TV renderer
  art.js, audio.js    inline SVG drawings; synthesised sound and score (both pages)
  diag.js             device trail, "Report a problem", the admin replay hooks
  boot.js             start-up, build auto-reload, wake lock
  modern-ui.js        Modern's page: every phone, the host and the TV
  qr.js               the join QR code encoder
  style.css, modern.css, fonts.css
site/index.html       the home page (sell, redeem a code, choose Modern or Classic, join, claim after checkout); SHOP price text near the bottom
site/page.html        the shell for every other page; each site/pages/NAME.html starts with <!-- title: … --> and <!-- desc: … -->
site/pages/           404, admin, buy, contact, cookies, privacy, refunds, rules, seal, terms, tour, and the guides traitors-at-home and
                      party-games-for-large-groups; NAME.jsonld beside a page adds JSON-LD to its head (§6.9)
worker/src/
  index.js            router, GameState (one per room), Registry (booking codes, logs, reports), Stripe, admin, alert email
  codes.js            room and booking-code formats
  rules.js            Classic save rules and poll tag (shared with qa/server.mjs)
  public-view.js      what Classic's TV may see (shared with the page)
  modern.js           Modern's rules engine
  content.gen.js      generated by build.sh; commit it
  media.gen.js        generated by build.sh: each /media file's fingerprint (?v=), for its cache lifetime; commit it
worker/public/        build output, fonts/, icons, words.txt (Longest Word dictionary), _headers, robots.txt, sitemap.xml, media/
media/                logos/, palette/, screenshots/ (Classic), web/ (site images), social/, copy/, launch/, brand guidelines PDF
tools/                see §6.8; tools/ads/ is the daily Google Ads sweep (§6.10)
qa/                   test harnesses (§8)
```

---

## 4. Architecture

### 4.1 Routing and domains (`worker/src/index.js`)

- **One address.** `SITE_HOST` (thebetrayal.co.uk) is canonical. `www.` and every host in `OLD_HOSTS` (cloakandcandle.co.uk and its `www.`, attached as custom domains) get a 301 to `SITE_HOST` for every page, with `/g/` paths sent to `/t/`. `/api/*` answers on every attached domain without redirecting, so a webhook or open Table pointed at an old host keeps working.
- **Password gate.** With `SITE_PASSWORD` set, every page, asset and API call needs the `cc_gate` cookie (30 days) from a small password page. `/api/admin/*` (own auth) and `/api/stripe/webhook` (signed) are exempt. Production has no `SITE_PASSWORD`; staging and previews set one.
- **Pages:** `/` and `/claim` → `index.html`; `/terms`, `/privacy`, `/cookies`, `/refunds`, `/contact`, `/buy`, `/admin`, `/rules`, `/tour`, `/seal`, `/traitors-at-home`, `/party-games-for-large-groups` → `NAME.html` (`/NAME.html` and `/index.html` 301 to the clean address) (`/admin` and `/seal` are sent `noindex`; `/admin` also `X-Frame-Options: DENY`). `/join` → `modern.html`.
- **A Table:** `/t/CODE`, `/g/CODE` and `/m/CODE` (six characters; lower case is redirected to upper). `/m/` always serves `modern.html`; `/t/` and `/g/` ask the room which mode it is in (`/_mode`) and serve `modern.html` for a Modern room, otherwise `play.html`.
- **Unknown pages** get `404.html` with status 404; unknown `/api/*` gets JSON 404.
- **Static files** (`[assets]`, `run_worker_first = true`) pass through the Worker, so the gate covers them. Cache policy is in `worker/public/_headers` (fonts and `words.txt` immutable, `/media/*` a week, HTML and `build.txt` no-cache), with one exception in `index.js`: an image asked for by this build's fingerprint (`/media/NAME?v=HASH`, the address every page uses; `media.gen.js`) is immutable for a year. Another fingerprint, or none, keeps the week.
- **API:**
  - `GET|PUT|DELETE /api/g/CODE/state`, `GET|PUT /api/g/CODE/settings` (Classic), `POST /api/g/CODE/events` (device trail), `GET /api/g/CODE/m`, `POST /api/g/CODE/m/create|m/join|m/act` (Modern)
  - `POST /api/games {pass, fresh?}` redeem a booking code (or the master passcode)
  - `POST /api/checkout {terms, supply, plan?, egg?, discount?}`, `GET /api/claim?session_id=`, `POST /api/stripe/webhook`, `POST /api/portal {pass}`, `GET /api/egg`
  - `POST /api/report` (problem reports and contact messages)
  - `/api/admin/*` (§6.6)

### 4.2 Booking codes and rooms (Registry)

- One Durable Object for the whole service (`idFromName("registry")`). Keys: `pass:CNDL-XXXX-XXXX` → `{created, note, source, kind?, room?, expires?, redeemed?, revoked?, pending?, paid?, failed?, refunded?, session?, pi?, subId?, customer?, subActive?, subStatus?, games?}`; `room:CODE`; `claim:<checkout session>` and `pi:<payment intent>` → pass; `co:<ip>` checkout rate; `err:` master log; `hook:` webhook log; `rep:` / `repx:` reports.
- **Code formats** (`codes.js`): the alphabet avoids 0/O and 1/I/L. Rooms are 6 characters. Booking codes are 8 characters, **stored under a `CNDL-` key and shown as `OATH-`** (`shownPass`). `normPass` strips either prefix or none, so `CNDL-…`, `OATH-…` and the bare 8 characters all find the same record.
- **Redeeming** a website code (one-party, or a Regular's new game) creates a room that waits for its game up to `LOBBY_DAYS` (30), with `startHours` on the room and in its `meta`; when the host starts the game (Modern's Start, or Classic's first save past the lobby) `GameState` `clockStart` makes it close `PASS_HOURS` from then and tells the Registry (`/room-started`: the room's `started` and `expires`, and the booking's). Extending a waiting Table adds to its `startHours`. The app's codes, the master code and older rooms keep `PASS_HOURS` from opening. Redeeming it again returns the same room until it closes (a host who lost the link), then 410. Redemptions of one code run one at a time (`queued` in `index.js`), so two taps at once, or two tabs, get the same room; a Modern Table's set-up (`m/create`) is queued the same way, so it gets one host. Pending (unpaid) codes get 402, cancelled ones 410. A Regular's code returns the open room ("Carry on") or, with `fresh: true`, closes it (GameState `/_close`) and opens a new one; it works only while `subActive` (Stripe status `active` or `trialing`), otherwise 402.
- **Limits:** 20 failed redemptions an hour per address, then 429 (admin sign-in failures and billing-portal lookups count too). Checkouts: 10 an hour per address.
- **Master passcode** (`MASTER_PASS` secret): entered in the home page's code box (any case, trimmed) it opens a fresh room every time, recorded as `pass: "MASTER"`, and the home page offers a third card, *Modern test*. Unset, it does nothing.
- `OPEN_ACCESS=1` lets `POST /api/games` with no pass make a room. Development only.

### 4.3 GameState (one per room)

- `idFromName("room:CODE")`. `meta {room, expires, pass, created, keepUntil?, reports?}` is set by the Registry; a room without it is 404.
- After `expires` the room is read-only: writes get **423**. Modern's game stands still from then (`tick` isn't run once `expired`, since November 2026: before, reads kept its clocks going and a quiz played itself out with no answers). Every phone and the TV say the Table has closed; in its last six hours every phone says when it closes, and the host's also says, for a website booking (`room.mail`: a booking code that isn't the master code, no app tier, not practice), that the booker's day-old email (§6.4e) has a link to add 24 hours. The host's lobby and Tools give the closing time (or, before the start, the hours they'll have once they start). An alarm deletes the whole room `KEEP_DAYS` later (or at `keepUntil`, if a problem report asked to keep it), first sending the Registry a summary with no names (`/room-summary`: mode, players, bots, rounds, phase, winner, minutes, ratings, phones that opened the join page and never joined), kept on the room as `summary` with `deleted`; the admin's room page shows it once the game has gone.
- **The host on another phone or browser:** entering the booking code again and choosing Modern puts them back in as the host (`/api/m/create` with the booking code, `back: true`) once the old phone has been quiet 20 seconds; while it's still open they're told to close it there.
- Keys: `state` (Classic game), `modern` (Modern game), `settings` (question-bank switches), `wiped`, `recN`/`recl:`/`recs:` (recording), `evN`/`ev:` (device trail). A room holds one mode: Classic writes are refused once a Modern game exists and vice versa.
- **Classic writes** need the Keeper PIN (`X-Pin`; the first PUT sets it). Reads without it get `publicView`. Wrong PINs: more than 8 a minute from one address (IPv6 per /64), or 30 a minute in total, get 429.
- **Save rules** (`rules.js`, `writeVerdict`): 410 for a wiped game coming back; 409 (with the stored game) for a different game or a save not built on the stored version; the PIN can't change mid-game. Bodies over 900 KB get 413.
- **Build check:** when the `BUILD` var is set (`deploy.sh` sets it), a write from a page on another build gets 426 and the page reloads. Every page also polls `/build.txt` and reloads onto a new build. A Git-integration deploy does not set `BUILD`, so only the poll applies there.

### 4.4 Classic page

- `build.sh` concatenates `fonts.css`, `style.css`, `content.js`, `scripts.js`, `public-view.js`, `core.js`, `audio.js`, `art.js`, `tv.js`, `host.js`, `diag.js`, `boot.js` into `index.html` (which also runs standalone on `localStorage`) and wraps it as `play.html`.
- `isHost` is true for `#keeper` or `#host` (the same page). `ROOM` comes from the path; `API` is `/api/g/ROOM` (or `/api` with no room: the local test server's default room).
- **State:** one JSON `state`, `SCHEMA = 12`. Every change goes through `act(fn, logline)` (clone, run, stamp, log, save; stale taps dropped). Undo: 30 local snapshots plus a short `prev` chain; `rewindRound` restores `roundSnap`.
- **Sync:** both screens poll `GET …/state` about once a second (`X-Have` tag → `{same:true}`). A save's reply is `{auth, tag}`: the tag of what was saved (not the game again), so the Keeper's next poll is "same" rather than the whole game it just sent. The phone queues saves and rebases after lost replies. `flushSaves` handles 426 (reload), 403 (wrong PIN), 410 (wiped elsewhere), 409 (another phone moved), 423 (Table closed, read-only).
- **What the TV may see:** `worker/src/public-view.js` is the single source of truth: it strips roles, the PIN, the log, the undo chain, the Confessor, secret Casting Vote and Crown holders, Trial secrets, quiz answers, the night's victim until its line, Errands, unrevealed votes, and the prize and stats until the final phase. **Add any new secret field there.** `rules`, `plan` and `planAt` are not secret.
- **TV:** `tvView(s)` → `{key, html, scene, sfx…}`; title cards on phase changes; tuned for 16:9 and 16:10, with 4:3 checked. Before a game the TV shows the room code and the Keeper link. F toggles full screen.

### 4.5 Modern

- **Engine:** `worker/src/modern.js` is pure: `newGame`, `join`, `act`, `tick`, `viewFor`. Stored under `modern` in the room's GameState. Every request calls `tick` first, so clocks move on without a background process. A rules exception during `tick` is logged and the room keeps answering.
- **API:** `GET /api/g/CODE/m` returns what this phone may see (`X-Tok` identifies the phone; `?v=&me=` returns `{same:true}` when nothing changed; a whole reply also carries `tag`, a fingerprint of what it shows apart from the time and version, and `&t=TAG` gets `{same:true, ver}` when the game moved on without changing this phone's screen: another phone's answer, a Loyal player asleep, Snap between symbols. The page sends it; the app, which doesn't, is answered as before). `m/create` makes the game and joins its creator as host: the booker proves the booking code; master and open rooms need none. `m/join` joins by name in the lobby; after the start, a lost phone asks by name and the host lets it back in (refused while the original phone polled in the last 20 seconds). `m/act` takes every input. Bodies are capped at 64 KB; tokens come from `crypto`.
- **A name that isn't a name** (since November 2026, `notAName` in `modern.js`, the room's code passed to `join` by `index.js`): the room's code (in any case or spacing), a booking code (`OATH-…`, `CNDL-…`), or exactly "host", "TV" or "the TV" is refused with a plain reason. Real games had a player play the whole night as the room's code, and a laptop join as "HOST".
- **A phone that lost its place** (its token given to another phone by the booking code, a lobby reclaim or the host's **Let them in**, or taken off the lobby's list): every reply to its token, "nothing new" ones too, carries `lost: true`, and `moved: true` when another phone has the place (old tokens are kept in `s.moved`, the newest 50). The page says "Your place moved to another phone" (or that it isn't in the game any more) with its name filled in and **Come back in**, instead of "Connecting…" for ever.
- **Late answers** get what closed, still a 409: "The vote has closed." (a ballot, Trust or Doubt, the Crown, the host's Close the vote), "Too late. That question has closed.", "The night is over.", "The Oath has closed…"; a ballot during the talk is told the vote opens when the talking time is over. Real games had ballots arrive within a second of the close and get "That can’t be done right now."
- **The page never waits on a stalled request:** every request gives up after 8 seconds (`api()`, an `AbortController`); a tap that timed out says the game didn't answer and that it may still have counted (nothing is sent again by itself), and polling carries on, with a watchdog restarting it if it ever stops for 15 seconds.
- **Page:** `worker/public/modern.html` (built from `src/modern-ui.js`, `src/modern.css`, `qr.js`, `art.js`, `audio.js`). The TV shows a QR code for the join link, a narrator (the browser's voice reads each new screen) and the Classic music and sounds. Phones keep awake (Wake Lock) and vibrate when something needs that player, and again 10 seconds before a clock closes while they still owe an answer (Android only; iPhones don't support it).
- **The moments** (`moments()` in `src/modern-ui.js`, "the moments" in `src/modern.css`): the role's seal turns over; the exile's votes come in one at a time and the waiting seal beats, then turns to the role; the Purse counts up; night darkens the sky and dawn rises warm; a Ghost's phone takes a cold wash; the winners get gold (or crimson) light and embers; counts and ✓ marks tick as people answer; a tapped button shows a sheen until the game hears it. Rules: only `transform` and `opacity` move (the clocks' bars and the Purse's meter scale, they don't change width); an element marked `data-fx="key"` plays once when its key first appears, and the page's redraws carry it on, never restart it; the sky, embers and chill are a layer behind the page (`.fx`) moved by classes on `<body>`; nothing moves differently for the Forsworn and the Loyal, and nothing moves on a phone for what only that phone knows (a secret prize, the Forsworn's night), so a glance at a neighbour's phone gives nothing away; a poisoned player's chill waits until the table is told; `prefers-reduced-motion` stills all of it. `qa/motion.py` checks each of these.
- **For the host:** every reply to the host's phone (a "nothing new" one too) carries `away`, the players whose phone hasn't asked in a minute since the room woke (`index.js`); the host's card names them in the lobby, at the Oath, the roles and between steps, with **Take out** (in the lobby, **Take off**: they can join again). A phone that stopped polling before the start would otherwise be dealt in and hold every vote, night and question to its clock (one 21-player game in October 2026 had two). The host's phone buzzes (Android) when a step only the host can move on comes up by itself (a Trial's result, an exile's role, the night's end, Trust or Doubt), not straight after the host's own tap, and once more if it's still waiting a minute later; a Ghost host's too.
- **A lost phone in the lobby:** joining with a name that's taken, by a phone quiet for 20 seconds (and the room awake that long), gets `reclaim: NAME` with the error; the page offers "It's me: carry on as NAME", which joins again with `reclaim: true` and takes that player's place on a fresh token (logged "came back on a new phone"). Before the start only: after it, the host lets a phone back in as before.
- **The end:** each phone has a one-tap rating, 1 to 5 (`act {a: "rate"}`, once each, `s.ratings`), logged as "NAME rated the game 4 out of 5" in the game's log (the card sits straight under the result since November 2026, and the TV's end screen asks for it, because nobody had rated a game); the view gives `me.rated`. Since November 2026 each rating also tells the Registry the count and the average (`/room-rated`, kept on the room as `rated`, `rating`, `ratedAt`), so `/admin` shows it in the Rooms list and on the room page, and the morning summary lists the Tables rated in the last 24 hours. A room deleted after it closed keeps it in its summary.
- **Content** reaches the Worker as `worker/src/content.gen.js`, generated by `build.sh`. The Longest Word dictionary (`words.txt`) is loaded once per room instance into a `Set`.
- **Master-code rooms** may fix the Trial order at `m/create` (`plan`, used by `qa/modern.py`) and create a **test game against bots** (`test: true`, `/m/CODE#create-bots`): bots fill the table (`addBots`) and swear, look at their role, vote (Forsworn bots vote for the Loyal), choose at night, answer the Temptation, and trust and honour (`botsMove`); Trials skip to random scores; every countdown is at most 10 seconds (`T()`).

### 4.6 Diagnostics

- **Recording** (`GameState.record`): every accepted Classic save stores `recl:<n>` (time, kind start/save/wipe, the newest log line, phase, round, version) and `recs:<n>` (the whole state, gzipped). Modern is recorded on every new screen and at most every 15 seconds otherwise, with the TV's and host's views. Up to `RECMAX` (20,000) a room; deleted with the room.
- **Device trail** (`src/diag.js`; Modern's own in `src/modern-ui.js`, the same events plus `who`, with **Report a problem** in the host's Tools and at the foot of the lobby and the end screen): taps (button labels only), screen changes, visibility, network, sync failures (`crumb()`), errors and unhandled rejections. Sent every 15 s, Modern's every 30 s (errors at once, and on pagehide), to `POST /api/g/CODE/events`, stored as `ev:<n>` batches (up to `EVMAX` = 6,000, each at most 32 KB; a 24-player Modern evening sent every 15 s used about 4,500). Each batch says `host` (Classic: the Keeper's phone; Modern: this phone is the game's host, since November 2026, when every Modern phone used to say host) and, from Modern's page and the app, `role` (`host`, `player`, `tv`, or `phone` before joining), which `/admin` shows for each device. Errors are copied to the master log, at most 30 an hour a room (`errc`), so nobody with a room code can flood it; the rest stay in the room's trail.
- **Reports** (10 an hour per address): `POST /api/report {room, what, expected, email, snap, crumbs…}`, where `snap` is the page without scripts, gzipped and base64. The Registry keeps `rep:<R-XXXXXX>` and the snapshot in 100 KB chunks (`repx:`). The room is kept 90 days for its replay. The contact form posts here too. Every report is emailed (§6.4), except contact-form spam: a message with the off-screen field only robots fill in (`hp`), with a web address as its page (our pages send a path and the app "app", so that's a robot posting straight to the API), sent under three seconds after the page opened (`filled`), or reading as a sales pitch (`PITCH` in `index.js`: SEO, backlinks, digital marketing, Reddit posts that rank for your brand, "reply with your phone number" and the like; added to in November 2026 after three got through) is kept with status `spam` and its reason (`spam`), not emailed, not logged as an error, and the sender is thanked as usual. Reports, Show Spam lists them; **Not spam** reopens one, **Spam** files an open one there. The morning summary counts them apart. In-game reports are never checked: the check runs on what says it's the contact form (its device "contact form", or its page "/contact") or has a web address as its page. A message marked spam (here or by hand) leaves the Errors list.
- **Master log** (Registry `err:`, newest 3,000): `src` = `browser`, `server` (every Worker and GameState exception is caught, logged, then 500), `stripe` (bad signatures, unmatched refunds, refused checkouts or discounts), `report`, `mail` (failed alert emails). **Webhook log** `hook:` (newest 1,000): every verified Stripe event and what it did.
- **Replay:** `/play.html#replay-tv` and `#replay-host` (and the same hashes on `modern.html`) start nothing and expose `replayShow(state)`. `/admin` loads both in iframes and feeds them recorded states. Its list, **What happened**, is the game's log rather than every save: for Modern, the whole log of each game played in the room (from its last save), with arrivals as one line, and every decision named (who voted for whom and who didn't, the Forsworn's night picks, who chose SELF in the Temptation, trust or doubt, honour or betray, who was dealt Forsworn); for Classic, each save that added a log line. Tapping a line, ◀ ▶ and Play move between those lines; the slider and the **Every save** box still reach every save. The devices' trail is folded under its heading, with a count of reports and errors. The Modern log is only ever read by `/admin`: `viewFor` never sends it to a phone or the TV.
- **Security headers** (`secure()` in `index.js`, since November 2026) go on every HTML response and nothing else (never the API the app calls, `app-ads.txt` or other files): HSTS (six months, this host only), `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, no framing by other sites (`frame-ancestors 'self'`, so the admin's replay still frames our own pages), and no camera, microphone or location. There's no script policy: the pages' scripts are inline and Tag Manager's vary.
- **Rate limits that outlast a deploy:** the wrong-code and sign-in count (twenty an hour an address) and the app's free and practice games (twenty a day) are saved in the Registry's `limits` key when one changes and read back when it wakes (`wake`, `keepLimits`), pruned to their window and the newest 500 addresses. The app's event count stays in memory.
- **Workers Logs** (`[observability]` in `wrangler.toml`): console output and uncaught exceptions, under Workers → cloak-and-candle → Logs.

### 4.7 Internal names

The code keeps its own identifiers; players only see the public words. Saved games use these keys, so don't rename them.

| in the code | public word |
|---|---|
| role `"cloak"` / `"candle"` (Classic), `"f"` / `"l"` (Modern); `cloaks()`, `candles()`; winner `"cloaks"` / `"candles"` | the Forsworn / the Loyal |
| `isHost`, `#host`, "host" in Classic code | the Keeper (Classic) |
| `director` (Modern) | the host |
| pass, `pass:` | booking code |
| room | Table |
| `mission`, `MISSIONS`, phase `"mission"` | Trial |
| `countdown` (Trial key) | Longest Word |
| `shield` | Sanctuary |
| `blade`, `dag` (Classic), `cast` (Modern) | the Casting Vote |
| `champion`, `championOf` (Classic), `crown` (Modern) | the Crown |
| `witness`, `WITNESSNOW_` (Classic), `confess` (Modern) | the Confessor |
| `dilemma` (Classic), `tempt` (Modern) | the Temptation |
| `convert` / `bargain` | the Whisper / the Last Offer |
| `quests`, `QUESTS` | Errands |
| `mingle` | the Interval (or a dinner break) |
| `pot` | the Purse |
| `table` | the Reckoning |
| `morning` | dawn |
| phase `endvote`, votes `"end"` / `"exile"` | Trust or Doubt (TRUST / DOUBT) |
| phase `final2`, `castTake`, votes `"share"` / `"take"` | Honour or Betray |
| Worker `cloak-and-candle`, `cloak-and-candle-staging` | production and staging Workers |
| `cc_admin`, `cc_gate` (cookies) | cookies |

The Worker names, the `CNDL-` storage prefix, the cookie names and the gate's hash prefix (`cloak-and-candle-gate:`) are bound to live data: renaming a Worker creates a new one with empty Durable Objects (every booking code and room lost), and renaming a cookie signs everyone out. Browser storage keys are `bt-…` (the cookies page lists them); the Classic ones were `candle-…` until October 2026, and `core.js` carries an old key over to its new name the first time a phone loads the game.

### 4.8 The iPhone app (native)

- **The app is its own repo, [ryanbrown094/Betrayal-App](https://github.com/ryanbrown094/Betrayal-App)**: a SwiftUI app for Modern, with no web view. It calls the same API as `modern.html` (`/api/games`, `/api/g/CODE/m`, `m/create`, `m/join`, `m/act`) and redraws every screen of `src/modern-ui.js`. Read its README before changing it; its tools expect this repo cloned beside it (`../Betrayal-Website`), and its CI checks this repo out with a token to play a game against bots.
- **The server owes it what it owes the page.** It reads `viewFor()`'s fields leniently (a new field is ignored, a missing one reads as nothing), so adding fields is safe; renaming or removing one, or changing a field's meaning, needs the app changed and a new release, because phones keep old versions for weeks. Modern's routes have no build check (426), so a deploy never forces the app to reload.
- **A change to Modern's screens or words** (`src/modern-ui.js`) is a change to the app too: the matching view in the app's `TheBetrayal/UI/`, and, in the app's repo, `node tools/fixtures.mjs > TheBetrayal/Debug/Fixtures.json` (its CI warns when this repo's rules no longer play the recorded game). A change to `src/art.js` is copied into the app's `TheBetrayal/UI/Art.swift`; a change to `src/audio.js` is re-rendered with the app's `node tools/sounds.mjs` after `./build.sh` here.
- **The TV** shows on a second display (AirPlay or a cable) as a scene of its own, never a mirror of the phone, and on an iPad through **Use this screen as the TV**.
- **Its own tiers and codes** (`worker/src/tiers.js`, the app's ads and passes; the website is unchanged):
  - **A room's tier** is set by what opens it and never goes down: `free` (the app with no code: ads between rounds, the base Trials and question banks), `night` (a Night Pass), `host` (a Host Pass), or `full` (the website's codes, the master passcode, open access: as the website has always played). The room keeps it in `meta.tier`, and every Modern response from an app-made room carries `room.tier` = `{tier, adFree, content}`; a website room's responses have no `tier`, so they're exactly as before. The master passcode in the app may ask for a tier (`{app: true, tier: "free"}`) to test one.
  - **The app's codes are a pool of their own** (`pool: "app"` on the code): `/api/games` with `app: true` takes only those (and the master passcode), and without it refuses them, so a website code doesn't open a Table in the app nor an app code on the website. Mint them on `/api/admin/passes` with `{pool: "app", kind: "night" | "host"}`.
  - **Free games:** `/api/games {app: true}` with no code, at most twenty a day from one address (`/free`). They play eight Trials (`BASE_TRIALS` in `worker/src/modern.js`: Most Likely To, Rapid Quiz, Closest Guess, Higher or Lower, Screen Charades, Longest Word, One Leg, Two Truths and a Lie) and the first half of each question bank: the game's `opts.content` is `"base"`, set from the room's tier when it's set up, and `"all"` once a pass is used on it. Their views list the locked Trials' titles (`locked`), for the host's setup screen.
  - **Practice games:** `/api/games {app: true, practice: true}`, at most twenty a day from one address: a free game (ads, the base Trials) for one person and bots (`meta.practice`, the game's `s.practice`). The bots play everything the master code's test bots do, and the Trials too (`botsAnswer` in `modern.js`: each answers a few seconds in, right about half the time); the Trials that need people in the room are left out (`SOLO_OFF`: Screen Charades, Hum It, Draw It, Two Truths and a Lie, One Leg, The Statue), and clocks are at most 30 seconds. It's how one person, and Apple's reviewer, plays the whole game. Practice games aren't counted in the conversion figure (`practice_created.<tier>` instead), and can't be made ad-free (`m/upgrade` refuses them: a pass would be spent on bots).
  - **Device logs:** each app phone and TV sends what happened on it to its Table's log (`POST /api/g/CODE/events`, as the website's `src/diag.js` does): `open` (model, iOS, app version, host/player/TV, the Table's tier), `who` (its player), `view` (each screen), `act` (each action sent, never anything typed), `net`, `vis`, `ad`, `offer`, `buy`, `error` and `crash` (MetricKit, sent to the Table it happened at on the next launch). Each device is a random number at each Table (`TheBetrayal/Model/Trail.swift`). A batch says `app: true` and `role`; errors and crashes also go to the error log with the Table's code (`src: "app"` / `"app crash"`). `/admin` → a room → **What the devices saw** lists each device (whose phone, what it is, first and last seen, events, errors, ads shown) and shows one device's log or all of them. A room keeps 6000 batches (`EVMAX`).
  - **Coming back on a new phone** (every Modern game, the website's too): a phone that lost its place asks by name (`m/join` → `req`), and the host lets it in (`letin`). If the host's own phone dies, the request in the host's name goes to everyone still at the table once the host's phone has been quiet for 30 seconds (`hostQuiet`/`mayLetIn` in `index.js`), and any of them can let the host back in; otherwise the game would wait for ever on the one phone that could. A host with no phone to come back on: once the host's phone has been quiet for two minutes (and the room has been awake that long, so it would have heard from it), every other phone's replies carry `hostGone: true`, and `m/act {a: "takeover"}` makes that player the host (`hostGone` in `index.js`). The iPhone app and the website's phones offer it as **Take over as host**. `hostGone` (and the host's `away`) ride on every reply, "nothing new" included, and the page reads them from both: until November 2026 it read `hostGone` only with a fresh view, so a game stalled on a dead host's phone, where nothing changes, never offered it.
  - **A Night Pass** (`kind: "night"`) starts its 24 hours (`activeUntil`) the first time it's used, and inside them opens games one at a time, as a Regular does. Its game stays open for `PASS_HOURS` and can always be reopened with the code. When the 24 hours are over and no game in them reached round 1 (each room answers `/_played`), the night comes back (`returned`); otherwise the code is used up (410).
  - **A Host Pass** (`kind: "host"`) works like a Regular, paid up while Apple says so (§6.2a).
  - **A live free game made ad-free:** the host posts `/api/g/CODE/m/upgrade {pass}`; the Registry's `/attach` checks the code (and starts a Night Pass's 24 hours) and the room takes its tier, which every phone and the TV read on their next poll.
  - **Ads in free games:** a free room's `room.tier` also carries `ads` (`tiers.js` `adsConfig`): whether they're on (`ADS_ENABLED`, a var; `0` turns them off at once, with no app update) and their limits (`firstInterstitialAfterRound` 0: from the first round; no time apart and no cap beyond `30`, more than any game has; the banner on). The app does the showing, on every player's phone, the host's too, never the TV; the server never counts them. From app 1.3: a banner at the foot of the screen all game, lobby included; a full-page ad as each Reckoning's debate starts, and at each night once that phone's choice is in (a Ghost's at once, the Forsworn's once they agree), and on the results; each loaded beforehand while nobody is tapping (the day, a break, the debate, the reveal, the dawn), and skipped if it isn't ready or its moment has passed. App 1.2 and earlier: a banner in the lobby only, and a full-page ad as each day starts and on the results.
  - **The app's figures:** a count a day of each event in `stat:YYYY-MM-DD` (nothing about who): the server's own (`room_created.<tier>`, `round_started.<tier>` and `.6` for six or more players, once a game, `night_pass_activated`, `night_pass_refunded`, `purchase_completed.<night|host>`, `host_pass_status.<status>`) and the app's, posted to `/api/app/event` (`ad_requested`, `ad_shown`, `ad_failed`, `upsell_shown`, `upsell_clicked`, `purchase_started`, with a placement and product; other names refused, 300 an hour from one address). `GET /api/admin/app-stats?days=28` (admin token) gives each day's counts and each week's **host conversion**: games at a pass's tier that reached round 1 with six or more players, of all the app's that did.
  - **`worker/public/app-ads.txt`** authorises Google to sell the app's ad space (AdMob checks it on the App Store listing's developer website, thebetrayal.co.uk). Keep it there even if the site's pages go. `robots.txt` names AdMob's crawler (`Google-adstxt`) with nothing disallowed, as AdMob asks.
  - **The app's list of codes** asks `POST /api/app/codes {passes}` what each can do now (`ready`, `active` until, `ended`, `lapsed`, `cancelled`); unknown codes count as wrong guesses.
- **Standalone:** the app needs the Worker's API and nothing else. It sells codes itself with Apple's in-app purchase (§6.2a), never mentions or links to the website's shop (App Store rule 3.1.1), keeps the codes on the phone, reads the TV's QR code (`thebetrayal://join/CODE`, which an iPhone's Camera also opens), and has How to play, the terms and the privacy notice of its own (the app's `TheBetrayal/UI/Pages.swift`: change them with the website's). Classic isn't in it.

---

## 5. The game

### 5.1 Common to both

- **8 to 24 players** (`MINP`, `MAXP`). Forsworn: 2 (8 to 10), 3 (11 to 15), 4 (16 to 22), 5 (23 to 24), except that **Modern deals 3 at 16** (`forswornFor`, since November 2026): with 4, and one exile a Reckoning until 17, the Forsworn won 38% of simulated games at 16 against 12% at 15 and 24% at 17 (`qa/modern-sim.mjs`); with 3, 16%. Classic's setup still recommends 4 at 16 (`defaults` in `core.js`), and its Keeper can choose; the same skew probably applies there, unmeasured.
- **Exiles:** two a Reckoning while more than 16 are at the table (`exilesAt`). **Night victims:** 2 from 12 alive, 3 from 20 (`killsAt`), never taking the table below the final's size.
- **The final** begins when five or fewer remain, or no Forsworn is left. Modern at 8 players waits for four or fewer (`finalFor`, stored as `s.finalAt` when the roles are dealt; a game dealt before November 2026 has none and keeps five), so 8 → 7 → 6 → 5 → 4 gives them a second night, as 9 already had. Simulated (`qa/modern-sim.mjs`, 400 games), it costs no time: the median stays 36 minutes and three rounds, because the final at four is a Reckoning shorter; the Forsworn's win rate at 8 went from 15% to 18%, and the Ghosts' share of the evening from 19% to 22%. Classic is unchanged.
- **The Purse** is capped at its target (2000 by default). The winners take the Purse the Loyal built; if the Forsworn win, they take what it **fell short** of its target (`wonPot` in `core.js`, `won` in `modern.js`), so sabotage pays. **Prize tiers** (a better prize at a half-full and a full Purse) follow the same amount. The default prize is **chocolate coins** (`PRIZE0` in both `core.js` and `modern.js`): every 100 points the winners take is one coin (`coinsOf`, floor(won / 100)), so the end screens say "15 chocolate coins" for a Purse of 1,500, and for the Forsworn the shortfall converted the same way. The Modern lobby and the Classic prize page explain the rate; a prize the host types gets no coins and behaves as before. In Classic, chocolate coins are shared out like the Purse: no rock, paper, scissors for them (`s.rps` stays null).
- **Poison is the only kill.** Murder was removed from both modes. Saved games with `kill: "murder"` (Modern `s.opts.kill`, Classic `rules.kill`) still load and play as poison, because nothing reads the field any more. Internally the kill night keeps its old key `"murder"` (`s.night.mode`, `s.morning.kind`, `s.stats.murders`, `MODES.murder`, labelled Poison) so games in progress load; never show that key to players.
- **Ghosts:** the exiled and the dead. They stay in the game.

### 5.2 Modern

- **Lobby:** the host sets Sanctuary (secret or public), the prize and up to two prize tiers, the title, the **talking time** before each vote (Short, Normal or Long, since November 2026), and **twists** (on by default). There's no dinner setting in the lobby: dinner in courses is Classic's (the engine still supports `opts.courses`, off by default, and `qa/modern-engine.mjs` tests it). Start needs 8 players.
- **The Oath:** each player says whether they'd like to be Forsworn (yes, no, either way); roles are dealt to volunteers first, then "either way", then whoever must. Then each player sees their role.
- **The evening plans itself** (`planDay`): each day is a list of steps and the host's phone has one button, **Begin: <next step>**, plus a short break (the 10-minute Interval), "+5 minutes" / "end the break", and "continue" after each result, reveal and dawn. The host can't choose Trials, call the Temptation or open the Reckoning early.
  - Round one opens with **Most Likely To** (no prize).
  - **Courses** (if on): the Starter (15 min) before round two's Trial, the Main Course (25 min) mid-game, Dessert (15 min) in the final.
  - **Twists** (if on, once a game each): the **Casting Vote** about halfway (that Trial's winner gets it instead of Sanctuary, privately), followed the same day by **the Temptation**; the **Crown** on the last round before the final (it carries Sanctuary that night); the **Confessor** in the final Trial when five remain, four at 8 players (its winner is privately told one Forsworn's name).
  - **Recruiting** (a twist, since December 2026; Classic's Whisper and Last Offer, internal `convert` / `bargain`; `RECRUIT`, `recruitMode` and `resolveOffer` in `modern.js`): some nights have no poison. The Forsworn choose one of the Loyal, and must all agree, as on any night (`s.night.mode`; they pick one name). The moment they agree, the offer goes to that player's phone, and they get at least 30 seconds to answer (`RECRUIT.answer`; the night's clock moves on for everyone if it must). **The Whisper:** if they accept, they're Forsworn from the night's end (`role "f"`, `p.turned` = the round): they see the others and get the chat. If they refuse, or don't answer, they stay Loyal (`p.refused`), the Forsworn are told, and **the Last Offer** comes on the next night that can have one: join, or be poisoned at dawn as one of the Loyal. Sanctuary protects someone who refuses the Last Offer, as in Classic. If the Forsworn don't agree in time, a Whisper reaches nobody and no Last Offer follows, and a Last Offer goes to whoever was chosen most (or the house's choice), with no time left to answer. **When** (each trigger looked at once, at the first night it could apply, `s.recruit`): *early*, the Forsworn alive first fall to one fewer than were dealt (2 → 1, 3 → 2, 4 → 3, 5 → 4; `earlyFrom` 2) in the first half of the game (round ≤ half of `s.total`, rounded up), with at least `ratio` (3) Loyal alive for each Forsworn; *down to one*, one Forsworn left with at least `loneLoyal` (4) Loyal and at least `loneRounds` (2) rounds before the final. Both can fire on the same night (a lone Forsworn at 8 to 10 caught early): then a second Whisper is owed, after any Last Offer. Never in the final, never with twists off, never in an app Table until the app shows it (below), at most `max` (2) recruits a game. **The numbers** are the owner's design, except that it started the early trigger at three dealt; at 10 players the Forsworn then won only 14% of simulated games. The owner's target is 25% to 45% at every size. In `qa/modern-sim.mjs` (400 games a size), the Forsworn's win rate without recruiting, then with it: 8 players 18% → 44%, 10: 8% → 29%, 12: 18% → 45%, 16: 16% → 31%, 20: 20% → 31%, 24: 15% → 25%, with an offer in 73% to 91% of games and about one recruit a game; games run 7 to 14 minutes longer (fewer die). If a recruit keeps looking as innocent as they did (`TELL=dealt`), the Forsworn gain about twice as much.
    - **Secrecy:** only the Forsworn's phones say what kind of night it is (`me.recruit`). The chosen player's phone shows the usual night screen, with a still veil under the names ("Hold your phone close… There’s something for you") that opens on the offer; it buzzes once when the offer arrives. Every other phone and the TV are exactly as on any night (`night.kills` is the usual number everywhere but on the Forsworn's phones). The narrator says nothing. With twists on, a dawn with nobody poisoned says just that (`dawn.unsure`, with `saved` always 0), so a Whisper and a night Sanctuary held read alike. The log (admin only) records every step.
    - **Afterwards:** the recruit is Forsworn for the win, Honour or Betray, the chat, the Trial-time hint and every count. The end's who-was-who marks them "joined the Forsworn on night N" (`players[].joined`, at the end only). Awards: **The Turncoat** (the recruit) and **Couldn’t Be Bought** (a refuser still Loyal), after The Sharpest Eye, within the six. The Sharpest Eye counts a vote against a recruit before they joined as a vote against one of the Loyal. Test and practice bots: the bot Forsworn choose, and a chosen bot accepts half the time (`botYes`).
    - **App Tables:** recruiting is off in a room the iPhone app made (`meta.tier`) until the app shows it: `index.js` creates the game with `opts.recruit` false, and an app game saved before the switch gets it set false when it loads. The app turns it on by sending `recruit: true` in `m/create`, or the host's `m/act {a: "opts", opts: {recruit: true}}` in the lobby; the lobby view gives `opts.recruit`. A website game has it with twists (`opts.recruit` absent means on).
    - **For the app** (view fields): the chosen player's `me.offer` = `{mode: "convert" | "bargain", end, answer: null | "accept" | "refuse", slept, sanct}` (`sanct`: they hold Sanctuary on a Last Offer, so refusing is safe). They answer with `m/act {a: "offer", v: "accept" | "refuse"}`, once. Their `night.done` stays false until they've answered and tapped a name (answering counts as the tap). The Forsworn's `me.recruit` = `{mode, target: name | null, answer}`, and `night.kills` = 1 for them; a pick after the offer has gone is refused. From the roles on, every Forsworn's `me.offers` = `[{round, mode, name, answer}]`, and a recruit's own `me.joined` = the round. Allies carry `joined`. The dawn's `unsure: true` means "nobody was poisoned, and we don't say why". At the end, `players[].joined`.
- **Trials on phones:** Rapid Quiz, Closest Guess, Higher or Lower, Most Likely To, Longest Word, Memory Wall, What Changed?, Snap, Rock Paper Scissors Royale, One Leg, The Statue (only once there are Ghosts), Screen Charades, Hum It, Draw It, Two Truths and a Lie. Each waits on its introduction until the host taps **Start the Trial** (a test game still counts down). The order is shuffled at the start and doesn't repeat until used up.
- **Sanctuary:** a Trial's top scorer (a tie settled by lot) is safe that night. At most a quarter of the living (at least one) hold it at once, and none is given in the final. With secret Sanctuary, a Forsworn winner gets nothing.
- **The Purse:** each Trial offers a share of what's left; the table's success fills it (a knockout, `KNOCKOUT` in `modern.js`: Rock Paper Scissors Royale, One Leg and The Statue, has no score for the table, so it fills half its offer), and each wrong answer from a Forsworn (not on the Rapid Quiz's brutal questions) takes 50 back (up to half the offer). Everything moves in 50s. The final's Trial offers everything the Purse still lacks (`offerOf`), as Classic's does; until November 2026 it offered five-sixths of it, so even a perfect final fell short and none of 1,200 simulated games reached a full Purse's prize tier (now about 45% of the Loyal's wins do).
- **The Temptation:** everyone answers PURSE or SELF in secret. Exactly one SELF takes Sanctuary and the Purse grows; nobody: the Purse grows double; two or more: nobody gets it and the Purse shrinks.
- **The Reckoning:** talk (thirty seconds a player still in, `opts.talkEach`, four minutes at most, `TALKMAX`), then a 2-minute vote. The host may choose the talk's length in the lobby: `act {a: "opts", opts: {talk: "short" | "normal" | "long"}}`, read back as `view.opts.talk` in the lobby; short is 20 seconds a player and 3 minutes at most, long 45 seconds and 6 minutes (`TALKS`). A game without it, or from before it (whose `opts.talk` was a number), talks the normal length. Hosts opened the vote early in every real game. Ghosts vote too, as "calls" that don't count but are named. A tie goes to a 90-second revote between the tied; the **Casting Vote** settles a tie its holder voted in (the table sees it was used, never by whom); a second tie, or no votes, is settled by lot. The exile's role is shown five seconds later (not in the final). The **Crown** holder may lay it down once, during the talk or the vote, to be safe from that exile. Above 16 players a second Reckoning follows the first.
- **The last call** (`lastCalls` in `modern.js`, since November 2026): once all but one of the living have voted, the vote's clock drops to 30 seconds (`LASTCALL`); the same in Trust or Doubt, and at night once the Forsworn agree and one of the Loyal has still to tap (never while the Forsworn are still choosing). Once a vote or a night (`lastCall` on the vote, trust or night), so the host's "+1 minute" holds afterwards; a revote has its own; the Crown laid down gives the voters it undid at least 30 seconds. The straggler's phone buzzes 10 seconds before the clock closes (`owedEnd` on the page), and the clock shown on every phone and the TV is the shortened one, so the page needed no change. In simulated games of 24 the table spent about 7½ minutes a game waiting on one last voter or sleeper; the last call takes about 3 minutes off that (under a minute at 8).
- **The Ghosts' Trials** (since November 2026, `GHOSTK` and `ghostScore` in `modern.js`): a Ghost's phone shows the same question as the living's, marked "You’re playing for the Ghosts’ score. It doesn’t change the Purse.", in the Trials whose items are answers (`text`, `number`, `hilo`, `word`, `recall`, `cell`, `snap`, `truths`); Most Likely To, Rock Paper Scissors Royale, One Leg, the acting Trials and the Temptation stay watch-only, and The Statue is still for haunting. Their answers go in `it.ghost` and Snap taps in `it.gtaps`, scored by the living's rules among the Ghosts only into `it.gres`, `t.gscores` and `s.stats.ghostPts`; nothing reads them for `t.scores`, the winner, Sanctuary or the Purse, and the living never wait for a Ghost (`owed` counts the living). The result names the best Ghost (`t.ghostBest`) on the phones and the TV; a Ghost's phone shows their total (`me.ghostPts`), and the top Ghost at the end takes **The Restless Ghost**, placed before The Ghost Who Saw in `awardsOf` (still six at most, so with every award earned it can push out Barking Up the Wrong Tree). The iPhone app doesn't play them yet: a Ghost there still sees the watching view.
- **Last words:** an exiled player (not in the final) gets one optional typed line of up to 140 characters; the TV shows it and the narrator reads it. The poisoned get 30 seconds of spoken last words each at dawn.
- **Night** (2 minutes): the Forsworn choose on their phones; the Loyal tap to sleep. With two or more Forsworn alive they can send set phrases (`WHISPERS`, up to 8 each a night), seen only by the Forsworn. If they choose nobody, the house chooses. Sanctuary saves its holder.
- **Dawn:** names the victims; if one topped a Most Likely To prompt, the TV says so.
- **The final:** one Trial, then Reckonings with no role reveal until four or fewer remain; then **Trust or Doubt**: only a unanimous TRUST ends the game, otherwise another Reckoning. At two left the game ends. **The Unmasking** shows every survivor's role. With two or more Forsworn among the survivors comes **Honour or Betray**: all honour, they share; exactly one betrays, they take it all; two or more betray, nobody wins it.
- **The end:** winner, prize, Purse, a who-was-who roster, up to six awards, and a one-tap rating on every phone.
- **Pause:** the host's top bar has Pause. Every clock stops (`tick` does nothing; every action but the host's tools is refused). Carry on moves each deadline and each answer's time on by the length of the pause (`shiftClocks`). A tool used while paused acts from the moment of the pause.
- **Host tools** (the Tools button), for when something goes wrong: start the Trial now, close a question, end a Trial, skip a step, open or close the vote, end the night, deal or begin for stragglers, take someone out (illness: their phone says they've left; a Casting Vote or Crown they held is spent; if no Forsworn is left, the final begins), hand the host role to someone else, music on this phone. None shows a role except the last resort, **Show me the roles**: two confirmations, then typing SHOW THE ROLES. The server returns the roles only in that one reply, and the end screen, the TV and `/admin` all say the host looked.

### 5.3 Classic: the game plan (setup)

A wizard on the Keeper phone (`WIZ` in `host.js`).

- **Five core pages** (`core: true`): who's playing, how long, the prize, who keeps, and the Keeper PIN (4 to 8 digits), then **Ready**: a summary with every other choice made. Each line has **Change** (back with **Done**); **Go through every choice** walks the Customise pages and returns.
- **Who keeps:** the host, or "a friend will keep, and I'll play" (the host must be among the players, the Keeper must not). Ready's button becomes **Hand over to …**, where the Keeper can change the PIN and presses **Start game**.
- **Recommendations** (`RECS`) follow earlier choices (rounds from table size and hours via `estMins`, an Interval from 3 hours, one Trial a round at 2.5 hours or less). The **Short game** (about 2 hours for 8 or 9, 2½ for 10) is one Trial a round, no Interval, no dinner. Dinner is never recommended. **A first game is kept plain:** every twist off and Sanctuary public until `localStorage['candle-played']` is set, which happens when a game reaches its final screen on that phone. Until the Keeper picks something (`d.touched`), `settle()` keeps each choice on its recommendation. Pages that don't apply are skipped.
- The draft lives in `sessionStorage` (`bt-draft`); tests set `setupDraft` and call `submitSetup()`. The result is `state.rules` (`RULES0` in `core.js` has the defaults; `cleanRules` validates):

| rule | values | effect |
|---|---|---|
| `rounds` | 0 = by table size, or 1 to 10 | round N is the final (`nextRound`); clamped to `roundsRange` |
| `perRound` | 0 = by the clock, 1, 2 | Trials a round (`perRoundOf`) |
| `dinnerAfter` | 0 to 10 | the morning after that round offers dinner as the main button |
| `courses` | on/off | dinner in three courses: starter after round one, main mid-game, dessert before the final (`courseDue`, `COURSES`) |
| `mingle` | on/off | a 10-minute Interval before each Reckoning |
| `pool` | Trial keys or null (all) | `planMissions` deals them: the icebreaker first, Ghost games after Trial two, no repeats until used up; `state.plan`/`planAt` hold the order; `nextPlanned` skips the Statue until there are Ghosts |
| `ghosts` | on/off | off: `ghostsOf` returns nobody (no lore, verdicts, Ghost round or Statue) |
| `convert`, `bargain` | on/off | `autoMode` picks the night: one Whisper, then one Last Offer, only for a lone Forsworn against 4 or more Loyal |
| `quests` | on/off | one Errand pre-chosen each night |
| `shield` | mix / public / secret / off | `autoPrize`; mix = hidden in round-by-round Trials, public elsewhere |
| `blade`, `champion`, `witness`, `dilemma` | on/off | the Casting Vote, Crown, Confessor, Temptation (§5.5) |
| `narrator` | on/off | the TV reads the Keeper's lines aloud (`narrTV`; once, never replayed by an undo or reload) |

Setup also takes the Purse target and whether a Loyal wrong shout costs anything (`wrongRule`). The Menu has **Your game plan** (the summary and the next six Trials).

### 5.4 Classic: flow

1. **The game plan** (§5.3).
2. **Lobby** → **intro** (the rules card on the TV) → **night 0** (the Forsworn are chosen and see each other).
3. **Each round:**
   - Day: the plan's next Trial, one tap (the Keeper may swap it). One or two a round.
   - Trial: brief → prize step → play → done.
   - Sanctuary step: ceremony or card.
   - Interval before the Reckoning if the plan has it (always when an Errand is in play); dinner at the morning the plan names.
   - Reckoning: talk → boards → exile.
   - Reveal: the role is shown unless it's the final; the new Ghost gives their verdict.
   - Night: a kill, or a Whisper / Last Offer when one Forsworn faces four or more (if on), plus an Errand.
   - Morning: dawn (the victim stands, announces it and has 30 seconds of last words).
4. **The end game** (§5.7).
5. **The final ceremony:** seals turned one by one (hold for a drumroll). With two or more Forsworn left, Honour or Betray; then possibly the Ghosts' round.
6. **Final screen:** winner, prize, Purse split and the full roll (converted or bargaining Forsworn marked). Then the **awards**, one at a time.

### 5.5 Classic: Trials and prizes

**Trials** (`content.js` → `MISSIONS`): Most Likely To; Rapid Quiz; Longest Word (key `countdown`); Closest Guess; Memory Wall; Snap; Rock Paper Scissors Royale; One Leg; Screen Charades; Hum It; The Statue; Two Truths and a Lie; Chalkboard Draw It; Higher or Lower; What Changed?; The Temptation; Custom Trial.

- Per-Trial options (`MSET`) have defaults; the Keeper can change them on the brief, and they're remembered in `prefs`. Prizes are set by the plan (`autoPrize`) and shown pre-selected.
- The TV shows the brief first. The Keeper confirms the prizes; the TV shows a prize card with one line per prize and the points on offer; **Start Trial** begins play. Most Likely To and the Temptation skip the prize step.
- **Quiz:** tapping who shouted shows "X, locked in"; the answer appears only after Correct or Wrong.
- **What Changed?:** runs itself; the Keeper phone must be awake for the hide.
- **Charades, Hum It, Draw It:** "Blindfolds on, everyone but X" → "Blindfolds are on, show X". Hum It then splits "Blindfolds off" and "Start 30 s"; while the clock runs the music is silent.
- **Ties** are broken only when something rides on the winner.

**Sanctuary** (safe from the kill that night): none, the overall winner (public), or 1 to 2 **hidden** questions or rounds in round-by-round Trials (quiz, Longest Word, Closest Guess, Higher or Lower, What Changed?).

- A hidden Sanctuary goes to whoever wins *that* question or round, not the Trial. The rounds are drawn at random (never the first when there's a choice) and only the Keeper sees them.
- At most a quarter of the table (at least one) holds Sanctuary at once. None in the final.
- A Forsworn who wins a hidden Sanctuary on its own gets nothing and no ceremony; one who wins a hidden Casting Vote or the hidden Crown keeps it.

**The Casting Vote** breaks a tie. Every board counts once; at "All boards in", if the top is level and the holder chalked one of the tied, that one gets +1 (`tally`) and the TV says "the Casting Vote fell on Y"; otherwise it does nothing and the tie goes to a revote. The holder is never named. If it decided the exile (`bladeKill`), the reveal plays a Casting Vote stab with a drop of blood. Options: none, the overall winner, a hidden round of its own, or **with Sanctuary**, which makes **the Crown** (public or hidden). Each is given once a game, from the round `onceRound` picks; an unclaimed one comes round again on the next Trial. On the Casting Vote's round a Trial without rounds offers it instead of Sanctuary. The Keeper can put either on a Trial sooner from "Change the prizes" on the brief. **Only the Crown** may be laid down before the first board, to be immune from that exile (and unprotected that night).

**The Confessor** is offered only with exactly 5 alive and 1 Forsworn (the final round, before its Reckoning); the TV calls it "a special prize". The winner meets the Forsworn in a ceremony straight after the Trial; nothing said aloud names it. The Confessor can't be poisoned. If the Forsworn wins it, the Keeper taps them and then walks the table tapping nobody: the room hears identical lines and nothing happens.

**The Temptation** is PURSE or SELF, offered once a game when nobody holds Sanctuary (`dilemmaFree`); its stake is the current offer (at least 100).

**Secret winners** are tapped in a ceremony; each prize has its own tap line and the phone says who to tap on which line.

### 5.6 Classic: Purse, Reckoning, Ghosts

- **The Purse:** the TV never shows the target. Each Trial offers what's left over the Trials likely still to come (`offerOf`, `missionsLeft`); the final round offers the rest. Everything moves in 50s.
- **Wrong shouts** (quiz Wrong, Snap −, What Changed? wrong shout) cost 50 for a Forsworn's, nothing for a Loyal player's; with "everyone's", a Loyal player's costs 50 and a Forsworn's 100. The room sees only the total; the Keeper sees whose. A failed Errand costs 50.
- **Reckoning:** a talk timer (the Keeper is reminded of the Crown's option; a secret Crown without being named). The tally is hidden on the TV by default; the phone nudges in words (level, one in it, decided), never digits. Ties: revote between the tied, or the Keeper picks. The exile reveal is one tap after the exiled player has said their role.
- **Ghosts:** each gives one secret verdict (name a Forsworn) straight after their exile, after the ghost lore the first time; it counts at the end. At each Reckoning the Ghosts chalk who goes; the Keeper taps who called it (`s.calls`) and the TV names them.

### 5.7 Classic: the end game

- **Rounds** are the Keeper's choice within `roundsRange`: from the fewest (every round at full stretch, `capacityAt`) to the most (one exile and one victim a round). Setup shows the range for the names entered; `startGame` clamps anything outside it; Auto is the fewest. `roundsFrom` gives the fewest: 8 → 3 rounds, 12 → 5, 16 → 6, 20 → 7, 24 → 8 (final included).
- **Each round is sized as it starts** (`roundTarget`, kept in `state.rt`): what's left to lose before five, spread over the rounds left.
- **Two exiles** above 16: after the first reveal the Keeper's button is **The second vote**, a fresh table (`table.second`) where nobody holds the Casting Vote or can lay down the Crown; its talk timer is 3 minutes.
- **Several night victims:** each is a pass of the night script (`night.pass`, `night.kills`, `night.victims`, redacted on the TV); each later pass wakes the Forsworn again ("The night isn't over"), with **Next victim** between. Dawn names every victim (`morning.victimIds`).
- **No early endings mid-game.** Forsworn at parity keep playing; with no Forsworn left the Keeper is sent to the final round. The Menu's "End game now" is the only override.
- The round that starts with **5 or fewer alive is the final**. **Five never becomes four by poison:** an exile that leaves 5 goes straight into the final with no night.
- If the final opens with more than five (Sanctuary held on the last night), `fiveMission()` plays one more Trial before the last vote so the Confessor can be won. The final never deals Most Likely To.
- **The final Reckoning** takes the table to four with no role reveal ("Another vote, N more to go" if more than five). Then **Trust or Doubt**, every remaining player voting in secret on the phone: only a unanimous TRUST ends the game; otherwise another table (no reveal), 4 → 3 and vote again; 3 → 2 goes to the ceremony.
- **The ceremony:** the Keeper turns each survivor's seal. With two or more Forsworn left, **Honour or Betray** (phone handed round): all honour, they split the Purse and play rock, paper, scissors for the prize (unless it is chocolate coins, which are shared); one betrays, they take both; two or more betray, it goes to the Ghosts who named a Forsworn (their own round if several), otherwise the Keeper keeps it.

### 5.8 Classic: awards, scripts

- **Awards** (`awardsOf` in `core.js`), 21 candidates by weight: The Sharpest Eye, The Grand Deceiver, The Deciding Vote, The Turncoat, Couldn't Be Bought, The Ghost Who Saw, The Confessor, The Backstabber, The Narrow Escape, First Blood, The Martyr, Trial Machine, The Kingmaker, The Lightning Rod, The Wild Card, Barking Up the Wrong Tree, Sanctuary Seeker, The Hoarder, The Lone Wolf, The Untouchable, Last Oath Standing. One per person. Trimmed to 2, 4 or 6; revealed lightest first from sealed cards; the Keeper can **Show the rest** after the first. The Ghost Who Saw weighs a correct verdict 2 and each Ghosts' call 1.
- **Scripts:** every Keeper line is in `scripts.js` (`SAY`, `nightScript`, `CEREMONY_`, `WITNESSNOW_`); `vr(list, round)` rotates phrasings by round. Spoiler rules: nothing aloud names who holds a secret prize; the Confessor is "a special prize"; title cards are generic; a protected victim is never tapped. Blindfold lines include Ghosts when there are any.
- **Big tables** on the TV: above 16 the final roll goes six across without seals and the Ghost-rules screen hides the rail; the rules card mentions two exiles and several victims when they apply.

---

### 5.9 The words players see

Since November 2026 every screen, page and line read aloud follows one voice, in both modes, on the website and in
the app. The owner asked for it: things were too terse and too complex.

- **Full, short sentences that a 10-year-old can follow.** One idea each, plain words, no semicolons, no chains of
  colons, nothing a player needs hidden in brackets.
- **What is happening, what this person should do, and why**, in that order where there's room. Say who does what
  ("Tap the name of…", "The host starts the Trial…").
- **Keep the game's names, and explain each where a player first meets it** on a screen or page: "the Forsworn, the
  secret traitors", "You won Sanctuary. That means the Forsworn can't poison you tonight." The plain meanings:
  the Forsworn (the secret traitors), the Loyal (everyone else), the Purse (the shared prize pot the Trials fill),
  Sanctuary (safe from the poison for one night), the Reckoning (the debate and secret vote), exiled (voted out),
  Ghosts (players who are out, still watching and playing for their own score), the Casting Vote (a secret
  tie-breaker), the Crown (Sanctuary that night, and once it can be laid down to escape a vote), the Confessor (told
  one Forsworn's name), Trust or Doubt (the final vote, where only an all-TRUST ends the game), Honour or Betray (the
  surviving Forsworn share or take it all).
- **Only slightly longer than before.** One to three short sentences on a phone. The TV stays short enough to read across
  a room, with the detail on the phones. Titles, the narrator and the Keeper's lines can keep their mood, but every
  instruction must make sense to someone who has never played.
- **True to the code.** Every sentence says what the rules do. Check `modern.js` or `core.js` rather than guess.
- Not changed by this: the names (game, Trials, awards, passes), the question banks, the legal pages and `/admin`.

## 6. Operations

### 6.1 Environments, deploy, rollback

| | production | staging | previews |
|---|---|---|---|
| config | `wrangler.toml` | `wrangler.staging.toml` | `[previews]` block of `wrangler.toml` |
| Worker | `cloak-and-candle` | `cloak-and-candle-staging` | per branch |
| address | thebetrayal.co.uk, www., cloakandcandle.co.uk, www. | staging.thebetrayal.co.uk | Cloudflare preview URL |
| deploy | push to `main` (Git integration runs `npx wrangler deploy` at the repo root), or `./deploy.sh production` | `./deploy.sh staging` | every non-`main` branch (`npx wrangler preview`) |
| password gate | off | on (`SITE_PASSWORD`) | on |
| Durable Objects | own | own | fresh and empty per preview |

- Cloudflare account ID is in both `.toml` files. Both Workers use migration tag `v1` (`GameState`, `Registry`, SQLite).
- `./deploy.sh staging|production` needs `CLOUDFLARE_API_TOKEN` in the environment; it runs `build.sh`, installs `node_modules` if missing, then `wrangler deploy -c <config> --var BUILD:<build>`.
- **Order:** `./deploy.sh staging`, then `ADMIN_TOKEN=… python3 qa/e2e.py https://staging.thebetrayal.co.uk/` (add `SITE_PASSWORD=…` for the gate), then production.
- **Rollback:** `npx wrangler rollback <version-id> -c <config>`.
- **Deploys don't wipe games.** Rooms live in Durable Objects; open pages reload onto the new build (§4.3). Keep saved games loadable (§2).
- **Staging differs from production:** no `STRIPE_SUB_PRICE_ID` (the Regular isn't on sale), no `ADMIN_USER` (so `/admin` sign-in is off; the Bearer token works), no `SITE_HOST`/`OLD_HOSTS`, no `ALERT_TO` or `MAIL` binding, no `[observability]`.
- **Previews** get only what the `[previews]` block spells out: their own vars (`KEEP_DAYS` 1, the gate, empty Stripe prices, so checkout is closed) and fresh Durable Object namespaces. No secrets, so no admin and no master passcode, and no alert email.

### 6.2 Stripe

- **Two plans.** A Table: £10, `STRIPE_PRICE_ID`, `mode=payment`. A Regular: £20 a month, `STRIPE_SUB_PRICE_ID`, `mode=subscription`. An empty price ID means that plan isn't on sale (`/api/checkout` returns 503).
- **Flow:** `/buy` → `POST /api/checkout {terms: true, supply: true, plan, egg}` → the Registry mints a **pending** code → the Worker creates a Checkout Session (one line item, `success_url` `/claim?session_id={CHECKOUT_SESSION_ID}`, `cancel_url` `/buy`, `client_reference_id` = the code, metadata `pass`, `plan`, consent timestamps, `egg` when the seal's discount applies and `discount` when the buyer typed a code (sent as the session's `discounts`); a subscription also carries `subscription_data.metadata.pass`) → the buyer pays on Stripe → `/claim` asks `/api/claim`, which checks the session is paid (or free: a 100% discount comes back as `no_payment_required`, which counts as paid) and activates the code. The webhook activates it too, even if the buyer never returns. One code per checkout session, however often it's claimed; a Payment Link checkout (no code of its own) gets one minted.
- **Managed Payments** is on: Stripe is the seller of record and handles tax. Sessions are created with `managed_payments[enabled]=true` and the `Stripe-Version: 2026-02-25.preview` header. It refuses invoice details and other extras, so sessions carry only the line item, URLs, metadata and (for the seal) `discounts`. Both products need an eligible **tax code** in the Dashboard. The booking code is **not** on Stripe's receipt: the buyer sees it on screen, and a lost code is found on `/admin` by the buyer's email (stored as the code's note). If a checkout fails, `/buy` shows Stripe's reason, and Workers Logs and the error log have it.
- **Webhook** `POST /api/stripe/webhook`, signature checked with `STRIPE_WEBHOOK_SECRET` (5-minute tolerance; failures logged, 400). Events and what they do:
  - `checkout.session.completed` (paid) and `checkout.session.async_payment_succeeded`: activate the code.
  - `checkout.session.expired`: a checkout nobody tried to pay is dropped; one whose payment was refused is kept, cancelled, as **Payment failed** with Stripe's reason.
  - `checkout.session.async_payment_failed`, `payment_intent.payment_failed`: note the refusal on the code.
  - `invoice.payment_failed`: notes a refused Regular renewal on its code.
  - `charge.refunded`, `refund.created`, `refund.updated` (and `charge.refund.updated` if sent): `refundFor` finds the code by the payment noted at checkout (`pi:`), failing that asks Stripe for the charge, then the checkout session with that payment, then the invoice's subscription. An unused one-party code is cancelled; a used one, or a Regular's, is marked refunded.
  - `customer.subscription.created`, `.updated`, `.deleted`: the Registry's `/substatus`. A Regular's code opens games only while `active` or `trialing`; `past_due`, `unpaid` or `canceled` get 402 with a reason.
- **Subscribe the endpoint to all twelve:** `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.payment_failed`, `invoice.payment_failed`, `charge.refunded`, `refund.created`, `refund.updated`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`.
- **Admin listing:** a Stripe code nobody paid for or tried to pay for is never listed, and is deleted after 48 hours. `GET /api/admin/passes` shows `pending`, `paid`, `failed`, `session`, `refunded`, `subStatus`.
- **Manage subscription** (home page) → `POST /api/portal {pass}` → a Stripe billing-portal session for that code's customer. In the Dashboard, **Settings → Billing → Customer portal**: save it (test and live separately), allow cancelling **at the end of the billing period** (the terms promise the code works until then) and updating the payment method.
- **Setting up an environment:**
  1. `STRIPE_SECRET_KEY=sk_… tools/stripe-setup.sh https://<domain> 1000` creates the one-party product, a tax-inclusive GBP price, and the webhook endpoint with all twelve events. It prints the price ID and the signing secret.
  2. Create the Regular's price by hand in the Dashboard (recurring, monthly).
  3. Put the price IDs in that environment's `.toml`; `npx wrangler secret put STRIPE_SECRET_KEY -c <config>` and `… STRIPE_WEBHOOK_SECRET`.
  4. In the Dashboard: product names (“The Betrayal — a Table (one party)” and “The Betrayal — Regular (monthly)”; `stripe-setup.sh` names the Table's product), tax codes, statement descriptor, customer portal, public business details.
  5. Test on staging with test keys and card 4242 4242 4242 4242: the code appears and opens a Table, `/admin` shows it, a refund cancels it. Then live keys on production.
- The publishable key isn't used: Checkout is Stripe-hosted.

### 6.2a The App Store (the iPhone app's purchases)

- **Two products**, sold only in the iPhone app ([ryanbrown094/Betrayal-App](https://github.com/ryanbrown094/Betrayal-App)) with Apple's in-app purchase, both giving codes from the app's pool (§4.8): the Night Pass, `uk.co.thebetrayal.app.night` (**consumable**, £4.99), and the Host Pass, `uk.co.thebetrayal.app.host` (**auto-renewable subscription**, yearly, £19.99, in a group of its own). Apple sets the prices from the price points chosen in App Store Connect; the app shows Apple's price in the buyer's currency. Other IDs: `APPSTORE_NIGHT_PRODUCT`, `APPSTORE_HOST_PRODUCT`, `APPSTORE_BUNDLE_ID` (default `uk.co.thebetrayal.app`).
- **Flow** (`worker/src/appstore.js`): the app buys with StoreKit → `POST /api/appstore/claim {jws}` (the transaction as StoreKit signed it) → the Worker reads only its transaction ID and asks Apple's App Store Server API for that transaction (production, then the sandbox on 404), checks the app and product, and for a Host Pass asks for the subscription's status → the Registry's `/apple-claim` mints the code (`source: "appstore"`, `apple: {txn, orig, env, storefront, price}`). One code per Night Pass bought (`apple:txn:<id>`), one per subscription for a Host Pass (`apple:orig:<id>`), however often the phone claims it: the app claims again after a lost reply, a restore or on a new phone, and finishes the purchase with Apple only once it has the code. Unknown purchases count as wrong booking codes for the sign-in limit.
- **A Host Pass** opens games while Apple says it's active or in its grace period. `/redeem` asks Apple again when the last answer is over ten minutes old, or at once if it had lapsed; a lapsed one gets 402 ("Renew it in the app, under Manage subscription"). Cancelling and the card are Apple's (the app's **Manage subscription** opens Apple's sheet); `/api/portal` is for Stripe's Regulars only.
- **Server notifications** (version 2): `POST /api/appstore/notify`, exempt from the site password. Each notice only prompts a fresh look at Apple's records: a refunded Night Pass is cancelled if its 24 hours haven't started, a Host Pass's renewal, lapse or refund updates its code. Every notice is in `/admin`'s webhook log as `appstore TYPE/SUBTYPE`.
- **Alerts:** "Sale (App Store): a Night Pass, 4.99 GBP" (with a line saying when it was a sandbox or TestFlight purchase), "Refund (App Store)", "A Host Pass (App Store) lapsed". Apple pays out monthly, less its commission; the price in the alert is what the buyer paid.
- **Setting it up** (needs the Apple Developer Program):
  1. App Store Connect → the app → **Monetization**: create the two products with those IDs, prices, names and review screenshots; the subscription needs a group. Sign the Paid Apps agreement and fill in tax and banking.
  2. **Users and Access → Integrations → In-App Purchase**: generate a key. Put its Issuer ID and Key ID in the `.toml` as `APPSTORE_ISSUER_ID` and `APPSTORE_KEY_ID`, and the downloaded `.p8` in the secret: `npx wrangler secret put APPSTORE_PRIVATE_KEY -c <config> < SubscriptionKey_XXXX.p8`. Until all three are set, a purchase is kept on the phone and claimed when they are (503 "In-app purchases aren't set up on the server yet").
  3. The app's **App Information → App Store Server Notifications**: version 2, Production and Sandbox URL `https://<domain>/api/appstore/notify`.
  4. Test with a sandbox tester (Settings → Developer → Sandbox Apple Account on the phone) through TestFlight: the code appears, `/admin` shows it, a refund requested in the sandbox cancels it.
- **`APPSTORE_LOCAL=1`** (development only, never staging or production) also takes purchases from Xcode's StoreKit testing (the app's `Store.storekit`, which its shared scheme uses when the app is run from Xcode), which Apple has never seen, on the phone's word: `npx wrangler dev --var APPSTORE_LOCAL:1`. Without it they're refused (403).
- Tests: `node qa/appstore.mjs` (Apple's API stubbed, its token's signature checked).

### 6.3 Vars and secrets

**Vars** (`[vars]`, values in the `.toml`):

| name | meaning |
|---|---|
| `SITE_HOST` | the canonical host; `www.` and `OLD_HOSTS` redirect to it (production only) |
| `OLD_HOSTS` | comma-separated hosts whose pages redirect to `SITE_HOST` |
| `PASS_HOURS` | how long a room stays writable once its game starts (48) |
| `LOBBY_DAYS` | how long a website room waits for its game to start (30) |
| `KEEP_DAYS` | then read-only this many days, then deleted (7; previews 1) |
| `STRIPE_PRICE_ID` | the Table's Stripe Price; empty = not on sale |
| `STRIPE_SUB_PRICE_ID` | the Regular's monthly Price; empty = not on sale |
| `STRIPE_EGG_PROMO` | the broken seal's Stripe promotion code ID (`promo_…`); empty = no discount |
| `ALERT_TO` | where alert emails go |
| `ALERT_FROM` | optional sender; default `alerts@<SITE_HOST>` |
| `ADMIN_USER` | the `/admin` username |
| `SITE_PASSWORD` | the pre-launch gate; unset = open |
| `BUILD` | set by `deploy.sh` from `build.txt` |
| `OPEN_ACCESS` | `1` = rooms without a code (development only) |
| `APPSTORE_ISSUER_ID`, `APPSTORE_KEY_ID` | the App Store Server API's In-App Purchase key (§6.2a); empty = the app's purchases wait |
| `APPSTORE_LOCAL` | `1` = take Xcode's StoreKit-testing purchases (development only) |
| `ADS_ENABLED` | `0` = the app's free games show no ads (§4.8); unset = they do |

**Secrets** (`npx wrangler secret put NAME -c <config>`, or Workers & Pages → the Worker → Settings → Variables and Secrets): `ADMIN_PASSWORD`, `ADMIN_TOKEN`, `STRIPE_SECRET_KEY` (`sk_test_…` on staging, `sk_live_…` on production), `STRIPE_WEBHOOK_SECRET` (`whsec_…`), `MASTER_PASS`, `APPSTORE_PRIVATE_KEY` (the In-App Purchase key's `.p8`, §6.2a).

**Bindings:** `GAME` (GameState), `REGISTRY` (Registry), `ASSETS` (`worker/public`), `MAIL` (send_email, production only).

### 6.4 Alert emails

- Every contact message and problem report is emailed to `ALERT_TO` (info@thebetrayal.co.uk) from `alerts@thebetrayal.co.uk`, with Reply-To set to the customer's email when given. The subject carries the report ID; the body links to `/admin` (Reports).
- It uses the `MAIL` send_email binding (`[[send_email]]` in `wrangler.toml`; `alertMail` in `index.js`). **Prerequisites:** Email Routing on for thebetrayal.co.uk, and `ALERT_TO` verified under Email Routing → Destination addresses.
- Without them, or if sending fails, the report is still saved and the failure goes to the error log (`src: "mail"`). The customer never sees a mail error.
- Under `wrangler dev`, each email is written to `.wrangler/tmp/email/`; `--test-scheduled` adds `/__scheduled` to fire the morning summary by hand.
- **The owner's emails** (`Registry.notify`), each once, sent only when the Registry's record actually changes, so the thank-you page and the webhook both claiming, or Stripe's several events for one refund, still make one email:
  - **Sale:** a Table or a Regular, the amount (£0.00 for a 100% discount code), the booking code, the buyer's email, where they came from and any discount code.
  - **Refund:** the amount, the code, and whether its unplayed code was cancelled. A larger later total (a second partial refund) is news again.
  - **A Regular cancelled.**
  - **A Regular's payment failed**, once per attempt. A card refused at checkout isn't emailed; it shows in the admin and in the morning summary.
- **The morning summary** (`[triggers] crons` in `wrangler.toml`, 07:00 UTC; the Worker's `scheduled` handler and the Registry's `/digest`): the last 24 hours' sales and their total, refunds, Regulars who cancelled, refused payments, Tables opened, by how they were paid for (on the website, with an App Store pass, with a free code, free in the app; the app's practice games and test rooms counted apart, as in the Rooms tab), Tables opened in the last two days and still waiting for their game two hours on (with how many are in the lobby and how many left the join page), phones that left the join page without joining, the Tables rated at the end of the game, new and open reports, and errors with the commonest three (muted kinds left out and counted apart); then how many Regulars there are. Sent every day, even when nothing happened, so its absence means something's wrong.

### 6.4a The booking email

- When a payment clears, the buyer is emailed their booking code (`worker/src/booking-mail.js`: HTML in the brand's look plus a plain-text copy; Table and Regular versions). It's from `bookings@thebetrayal.co.uk` (`BOOKING_FROM` var to change it), replies go to `info@thebetrayal.co.uk` (`REPLY_TO`), and its "Open your Table" button links to `/?code=…#start`, which fills the code in on the home page. The images are `media/web/email-crest.png` and `email-wordmark.png`, loaded from the live site.
- The Registry sends it (`Registry.mailCode`) from `/claim`, so the webhook and the thank-you page can't both send it: the pass is marked `mailing` while it's in flight and `mailed` (+ `mailedTo`) once sent. A failed send is logged (`src: "mail"`), the payment is unaffected, and the next claim (the thank-you page) tries again. The thank-you page adds "We've emailed it to you too" only when it went.
- **Prerequisite for real inboxes:** the `MAIL` binding can only reach verified destination addresses until thebetrayal.co.uk is onboarded to Cloudflare **Email Sending** (Cloudflare dashboard → Email → Email Sending; it adds the domain's sending DNS records). Until then every booking email fails quietly and is logged; the code still shows on the thank-you page.
- Tests: `qa/claim.mjs` (sent once, retried after a failure, admin resend, cancelled codes refused).

### 6.4d Feedback surveys

- **Sending is by hand:** in `/admin`, **Survey** on a booking code's row (shown when it has an email address) emails its buyer, or an address you type, a link to `/survey?t=<token>`. Sending again reuses the same link; an answered survey isn't sent again (the button reads **Survey ✓** and opens the Feedback tab). It's `Registry` `/survey-send`, and the email is `worker/src/survey-mail.js` (same look and sender as the booking email, so it needs the same Email Sending setup, §6.4a).
- **The page** (`site/pages/survey.html`, noindex, no Tag Manager, no referrer, and the token taken out of the address bar): five questions (overall 1 to 5, recommend 0 to 10, getting going, length, host again), then an optional box and an optional "you may quote me" with a first name. `/api/survey` reads it, answers it (`/survey-answer`, once: a second answer returns the first's code) or, with `stop`, records `svoff:<address>` so no survey goes to that address again.
- **The reward:** answering makes a one-use code for 30% off one Table, good for 180 days: a Stripe coupon (`duration: once`, metadata `by: survey`) with a promotion code `THANKS` + six characters (`max_redemptions: 1`), as the admin's Discount codes are made. It's shown on the page with "Book a Table with it" (`/buy?discount=CODE` fills the code in) and emailed to them. If Stripe fails, the answer is kept, the page promises the code by email, and the owner's email says to make one in Discount codes.
- **The owner** gets an email for each answer (the scores, the comment, whether they may be quoted, the code), the admin's **Feedback** tab lists every survey with an average and a recommend score (the share giving 9 or 10 minus the share giving 0 to 6), and the morning summary counts surveys sent and answered.
- **Opting out:** the booking page's optional third box, "Don't email me a feedback survey after my game", goes to the checkout as `nomail`; the pending booking is stored `noMail` (and Stripe's metadata gets `feedback_emails: no`), and once paid its address is added to `svoff:`. `/survey-send` refuses either, and the admin shows **No survey** instead of the button. The survey email's stop link adds the address to `svoff:` too.
- Stored in the Registry as `survey:<token>` ({pass, room, email, sent, sends, answered, answers, code, until, mailed, stopped}); the booking keeps `survey`, `surveyed` and `surveyAnswered`. Tests: `qa/survey.mjs`, and the phone run in `qa/e2e.py`.

### 6.4e More time (the day-old reminder)

- **The email:** every hour (the second cron in `wrangler.toml`, `Registry` `/remind-run`) a Table whose 48 hours began between a day and a week ago (when its game started; for the app's and older rooms, when it opened; none while it waits for its game), is still open for at least another half hour and whose game hasn't ended (`GameState` `/_done`: Modern at its end, Classic with a winner) gets one email to the address it was booked with (`email`, else an address in `note`), from the bookings address: when it closes, and a button to `/extend?t=<token>`. Not for the master code's rooms, practice rooms, a Regular's older Table once they've started a newer one, or a booking with no address. It's a service email about their booking, so the feedback opt-out doesn't stop it; the privacy notice says it's sent. A refused send goes to the error log and is tried the next hour, three times in all.
- **The page** (`site/pages/extend.html`, noindex, no Tag Manager, the token taken out of the address bar) says when the Table closes and offers two things. **Add 24 hours**: once per Table, free, at once (the admin's Extend underneath, `Registry` `extendRoom`); a closed Table reopens for 24 hours from then; refused if the game was deleted, or if a Regular has opened a newer Table. **Need longer?**: a reason and a date from a calendar (tomorrow to 90 days ahead), at most five times: it becomes an open report in **Reports** (`kind: extension`) and an email to `ALERT_TO` with Reply-To set to them. **Give it** on the report keeps the Table open to 23:59 UK time on the day they asked for, emails them when it now closes (`givenEmail`) and resolves the report; or use **Extend this Table** on the Table and reply to the email.
- **Closed before the game:** the same hourly run sends a Table that closed in the last day with its game never started (Modern's Start not tapped, Classic still in its lobby, or no game set up) one email (`closedEmail`): sorry, when it closed, and a button to `/extend?t=<token>`, an `ext:` of `kind: "expired"`. There the page is in reset mode: no free 24 hours, just the day they'd like to play (today on) and an optional note, which becomes a Reset report; **Give it** reopens the Table to 23:59 UK time that day (a Table still waiting for its game waits again to then, its 48 hours still to come) and emails them. The room keeps `closedMailed`, `closedTok`, `closedSkip` (played, no email, newer Table, mail failed) and `closedTries`.
- **Every customer email, for the owner:** the admin's **Emails** tab (`GET /api/admin/emails`, `sampleEmails` in `index.js`) shows each email a customer can get, in the order they'd get it, rendered from the real templates with made-up names and codes; **Download PDF** opens them one to a page for the browser's Save as PDF. A new customer email belongs in that list too.
- Stored as `ext:<token>` ({room, pass, email, sent, added, asked, asks}); the room keeps `reminded`, `remindTok`, `remindSkip` (why none was sent), `remindTries` and `selfExtended`. The admin's room page shows all this under The Table (`/api/admin/roominfo`), with the buyer's address and the join-page count. Tests: `qa/extend.mjs`.
- Cron triggers count against the Cloudflare account's limit (5 on the free plan); this Worker now uses two.

### 6.4b Where buyers come from

- Every site page notes, once per tab, how the visit arrived: the link's `utm_source`/`utm_medium`/`utm_campaign`/`utm_term`, an ad click id (`gclid`, `gbraid` or `wbraid` → "google ads", `msclkid` → "microsoft ads", `ttclid` → "tiktok ads", `fbclid` → "facebook / instagram") or the referring site, plus the landing page.
- Google Ads keywords: set the account's **Final URL suffix** to `utm_term={keyword}` and each buyer's From line carries the keyword ("google ads · traitors game at home"). It's kept in `sessionStorage` as `bt-src` (listed on `/cookies` and in the privacy notice) and sent with the checkout.
- **The App Store banner** (`site/appbar.html`, on the home page and every site page): shown only when the visit came looking for an app, so people who find the site itself are offered its own Tables. It needs an iPhone or iPad, and one of: the advert's keyword (`utm_term`) or the link's campaign or source naming an app, the iPhone, iOS or the App Store; a link from the App Store; a link with `?app` (for the app's own posts and bios); or a first page about the app (`/app-privacy`). Never on `/buy`, `/extend`, the game pages or the admin's; closed, it stays closed for the tab (`bt-app`, `bt-app-hide`, listed on `/cookies`). Its Get button pushes `app_banner_tap` to the dataLayer. To send search traffic to the app, give app searches their own ad group (keywords such as *party game app*, *traitors game app iphone*): the Final URL suffix carries the keyword, and the banner does the rest. Tests: none in `qa/` yet; checked in Playwright (iPhone and desktop) on the build.
- `sourceOf` in `index.js` turns it into one short line ("instagram · bio · launch (via l.instagram.com)", "google.com", "direct"), stored on the booking as `from` (and `land`) and on the Stripe payment's metadata as `source` and `landing`. The admin's booking-code list shows it in the **From** column.
- Tag your own links to get clean names: e.g. the Instagram bio link `https://thebetrayal.co.uk/?utm_source=instagram&utm_medium=bio`.

### 6.4c Google Tag Manager, Google Ads and consent

- **Tag Manager** (`GTM-MW8SWKVS`) is `site/gtm.html` (first in the head) and `site/gtm-body.html` (the `noscript` iframe straight after `<body>`), which `build.sh` puts in the home page and every site page except `/admin`; the game never gets it. Which Google tags run is set in Tag Manager itself, not here: nothing fires until a container version is published there.
- **Consent Mode:** `site/gtm.html` sets `ad_storage`, `ad_user_data`, `ad_personalization` and `analytics_storage` to denied (with ad click ids redacted) before Tag Manager loads, then applies a stored yes, and sets `url_passthrough` (until the banner is answered, an ad click's id rides along in internal links, so it can still be saved after a yes on a later page). `site/consent.js` (copied to `worker/public/consent.js`, inactive on `/admin`) is the banner: yes grants `ad_storage` and `ad_user_data` (never `ad_personalization`: no remarketing) and pushes the event `bt_consent_yes`, no denies them. The choice is kept in `localStorage` as `bt-consent`; `/cookies` has a "Change your cookie choice" button (`btCookieChoice()`).
- **Purchases:** the thank-you page pushes `{event: "purchase", ecommerce: {transaction_id, value, currency: "GBP", items}}` to the dataLayer once the code shows: the value is what Stripe says was paid (`/api/claim` returns `value`), the transaction id is the checkout session, so a refreshed page isn't counted twice. **Enhanced conversions:** when the stored choice (`bt-consent`) is yes, the same push also carries `user_data: {sha256_email_address}`, the checkout email hashed by `/api/claim` (its `emailHash`, from `worker/src/email-hash.js`: trimmed, lower case, full stops removed before the @ for gmail.com and googlemail.com, SHA-256 hex), so Google can match a buyer whose click id is missing (another device, Safari, cleared cookies). With a no, the event has no `user_data` at all. The raw address never reaches the dataLayer or Google, and the hash is never stored: `/api/claim` works it out from the Stripe session each time.
- **Sales sent from the server** (`worker/src/ads-upload.js`, since November 2026): the browser tag alone missed the one sale an advert brought in October, because it depends on the thank-you page loading Google's script, and Safari deletes the cookie that script writes after 1 to 7 days. So, after a yes to advertising cookies:
  - **Capture:** `site/consent.js` hands the ad click's id (`gclid`, or `gbraid`/`wbraid`; still in the address because of `url_passthrough`) to `POST /api/click`, which keeps it in the site's own `bt_click` cookie (HttpOnly, 90 days). A no, or `btCookieChoice()` then no, deletes it. A returning visitor who said yes before and arrives from a new advert hands over the new click. As a fallback, the buy page sends the click Google's tag saved (`_gcl_aw`), only after a yes.
  - **Attach:** `/api/checkout` puts the click on the pending booking (`click`). Once paid, `Registry` `/claim` queues it as `up:<pass>`, with the value paid and the checkout session as the transaction id. A refund before it's sent drops it.
  - **Send:** the morning schedule (`/upload-run`, before the summary) sends everything waiting to Google's **Data Manager API** (`POST https://datamanager.googleapis.com/v1/events:ingest`), to the conversion action **Purchase (server)** (ID `7893781389`, Import from clicks; `ADS_UPLOAD_ACTION`) in account `1578842660` (`ADS_CUSTOMER_ID`). Consent goes as ad user data granted and personalisation denied. A sale sent becomes `upd:<pass>` with Google's request id. A failure keeps it waiting, logs it, and puts the reason in the summary ("Sales sent to Google Ads: …"). After 89 days unsent, it's dropped and logged.
  - **Admin:** `GET /api/admin/uploads` lists what waits and what was sent. `POST /api/admin/uploads` sends now; `{"validateOnly": true}` has Google check it without recording anything, and `{"test": true}` has Google check a made-up sale, to show the sign-in, account and action work.
  - **Why not the Google Ads API:** its `UploadClickConversions` refuses new integrations (`CUSTOMER_NOT_ALLOWLISTED_FOR_THIS_FEATURE`, since 15 June 2026). The Data Manager API needs its own sign-in scope (`…/auth/datamanager`), so the Worker uses a Google Cloud **service account** rather than the ads tool's OAuth token, whose consent screen would need Google's verification for that scope.
  - **One-off setup** (the owner):
    1. In the Google Cloud console, in the project that owns the ads tool's OAuth client: enable the **Data Manager API**.
    2. IAM & Admin → Service accounts → Create (for example `betrayal-ads`), with the role **Service Usage Consumer**. Then Keys → Add key → JSON, and download it.
    3. Google Ads → Admin → Access and security → Users → **+**: add the service account's email at **Standard** access.
    4. Cloudflare → Workers & Pages → `cloak-and-candle` → Settings → Variables and Secrets → Add → **Secret** `GOOGLE_DM_KEY`, value the whole JSON file → Deploy.
    5. Make **Purchase (server)** the primary purchase conversion and the tag's **Purchase** secondary, so a sale isn't counted twice (the two actions can't share a transaction, so Google can't merge them itself). Done on 7 November 2026, after `POST /api/admin/uploads {"test": true}` passed on the live site.
- **In Tag Manager** (what the container needs for Google Ads):
  - Data Layer Variables `ecommerce.value`, `ecommerce.transaction_id` and `ecommerce.currency`.
  - A Custom Event trigger on `purchase`.
  - Tags: a Google tag `AW-18517139586` on Initialization – All Pages; a Conversion Linker on All Pages (the published container has no `bt_consent_yes` trigger, and needs none: the Google tag writes `_gcl_aw` itself on the consent update, checked 27 October 2026); a Google Ads Conversion Tracking tag (conversion ID `18517139586`, label `QFUdCKnQj58dEILB1P1E`, value, transaction ID and currency from the three variables) on the `purchase` trigger.
  - For enhanced conversions: a Data Layer Variable `DLV - user_data` (`user_data`, version 2); a Custom JavaScript variable `CJS - user data` returning `{sha256_email_address}` from it when that's a string, else `{}`; a User-Provided Data variable `UPD - purchase` (type Code, from `CJS - user data`); and on the Conversion Tracking tag, **Include user-provided data from your website** with `UPD - purchase`. In Google Ads, the Purchase action's settings have enhanced conversions turned on with the method **Google Tag Manager**. Set these up only after the code is live, and check a purchase's conversion hit carries `em=tv.1~em` followed by the hash (a bare `tv.1~em` means `user_data` was empty), and none after a no.

### 6.5 The broken seal (discount)

- The QR code in the marketing pictures (the home page's hero and the tour's TV lobby) leads to `/seal` (`noindex`, disallowed in `robots.txt`). Claiming it stores `bt-egg` in `localStorage`; the buy page then shows £9 once `/api/egg` confirms the discount is on, and says the Regular isn't discounted.
- At checkout the Worker applies `STRIPE_EGG_PROMO` (Stripe code QR10, 10% off) through `discounts`, so the buyer types nothing. One party only, never the subscription. If Stripe refuses it, the checkout opens at full price and the error log says so. `bt-egg` is cleared after a one-party purchase and is listed in the cookie notice.
- Checkout has no box for typing a promotion code.

### 6.5a Discount codes

- **Admin → Discount codes** makes them: a code (3 to 20 letters and numbers, stored upper case), 1 to 100% off, for one party only or a Regular's first month too, an optional number of uses and an optional last day (to the end of that day, UTC). Each is a Stripe coupon (`duration: once`) with a promotion code on it, made through `/api/admin/discounts` on the pinned API version `PROMO_VERSION` (`2025-09-30.clover`, whose promotion codes name their coupon in `promotion[coupon]`). The list shows every promotion code in Stripe (QR10 too) with its uses; **Switch off** sets it inactive (`/api/admin/discounts/off`). Stripe can't delete one.
- **Buying with one:** `/buy` has "Have a discount code?", which opens a box. The checkout looks the code up in Stripe before making a pending booking code, and refuses one that's unknown, switched off, used up, past its last day, or for one party when the buyer chose the Regular (a code made in Stripe's dashboard counts as one-party). A good code goes to Stripe as the session's `discounts` (instead of the seal's) and in its metadata as `discount`; if Stripe then refuses it, the buyer sees the error rather than paying full price. The booking keeps the code (`disc`), shown in the admin under the code's type.
- **Testing without paying:** make a 100% code (one use is enough) and book with it. Stripe asks for no card, the checkout comes back `no_payment_required`, and the claim and the webhook treat that as paid. The ad conversion reports £0.

### 6.6 Admin and booking codes

- The booking-code list shows each code's **Email** (its `email`, or a purchase's address) and **From**, never a free-text note; click a code to copy it. New codes take an optional email rather than a note. A row has **Email** when the code has an address and **Set email** when it doesn't.
- **Set email** stores the address a code's booking emails go to (`email` on the pass, used before `note`). **Delete** (only on cancelled or refunded codes) removes a code from the list; Stripe keeps its own record of the sale.
- **Email** (on a paid code's row) sends the booking email again, to the buyer or to an address you type. **Extend** (on a code that has opened a Table, and "Extend this Table" on a Table's page in Rooms) keeps the Table open 1 to 720 hours longer, counted from its closing time, or from now if it has closed. It updates the code, the Registry's list of Tables and the Table itself (`/_extend` sets its `meta.expires` and its deletion alarm), so a closed Table reopens. A Table whose game has already been deleted can't be reopened.
- **Apologise** (on a paid code's row with an address, refunded ones included) emails the buyer, or an address you type, an apology with a free game: a new one-party booking code (`Registry` `/apology`, the email is `apologyEmail` in `worker/src/survey-mail.js`). The free code is listed with From "apology for OATH-…"; the buyer's code keeps `apology`, `apologised` and `apologisedTo`, and its button reads **Apology ✓**. Sending again re-sends the same free code until it's used or cancelled, then makes a new one; if the email fails, the code is kept for the next try. Tests: `qa/survey.mjs`.

- **`/admin`:** sign in as `ADMIN_USER` with the `ADMIN_PASSWORD` secret. A signed, HttpOnly, SameSite=Strict cookie (`cc_admin`) lasts 12 hours; changing the password signs every session out. Wrong passwords count with wrong codes (20 an hour per address). Signed-in browsers may only make changes from the site's own origin.
- **Tabs:** **Booking codes** (totals; search by code, note, email or room; filter, **Active** by default (unused, in play, or a live subscription or Host Pass), remembered in that browser; each code's type and how it was paid for (website and amount, App Store and price or a sandbox test purchase, free: made here, an apology or a 100% discount code); the app's Night and Host Passes with their own states; copy; cancel; create one-party codes or free Regular codes that never lapse; open a test room with links for Classic and Modern, including *Modern against bots*), **Rooms** (counts by type; **Show** open now (the default), ended or all, and **Type**: paid and free games (the default), paid, free, the app's practice games, tests or everything, both remembered in that browser; Search looks through every room whatever they say. Each room's type: *Paid · website* (a Stripe code, with the amount), *Paid · App Store* (a Night or Host Pass, with Apple's price), *Free code* (made here, an apology or a 100% discount code), *Free · app* (no code: the app's ad-supported games), *Practice · app* (one person and the bots) and *Test* (the master code, an App Store sandbox purchase, or no code outside the app). Until November 2026 "Hide test rooms" also hid every free app game, which has no code. The rating at the end of the game, in the list and on the room page with its type; the room page has config, full log, replay of TV and phone, device trails; Modern rooms show every role and whether the host looked), **Reports** (snapshot, trail, status and note; a More time request has **Give it**), **Errors** (the master log; Show Grouped lists each kind once with a count, and Mute hides a kind here and in the morning summary: `errmute` in the Registry, a message with its numbers taken out; the app's prompts, like "Type your name.", stay in the room's trail and out of this log, as does what a browser puts on the page itself (since November 2026: an error at line 1 of the page, which is its doctype, an opaque "Script error.", or Brave's and extensions' globals such as `__firefox__`, `ethereum`, `DarkReader`); contact messages marked spam are left out), **Stripe events** (the webhook log).
- **On the page, not in pop-ups** (since November 2026): extend, email, survey, apologise, cancel, delete, switch off and Give it ask in a `<dialog>` (`ask`, `sure`, `tell` in `admin.html`; Escape or Cancel backs out, the button for what can't be undone is the danger one), not `prompt`/`confirm`/`alert`. A room and a report have addresses (`/admin#rooms/CODE`, `#reports/R-XXXXXX`) that survive a refresh and can be bookmarked. The code and room lists show their first 200 rows with a "Show all" button.
- **Backup:** Booking codes, **Download a backup** (`GET /api/admin/export`): one JSON file of everything the Registry holds that can't be had again (codes, rooms, reports without their page snapshots, surveys, More time links, the Stripe and App Store look-ups, the app's counts). Not in it: the error and webhook logs, snapshots, rate limits, and the games themselves (each in its own room). It holds customers' email addresses. There's no restore tool: it's a record to rebuild from by hand or script.
- **Admin API** (session cookie or `Authorization: Bearer <ADMIN_TOKEN>`): `POST login`, `POST logout`, `GET me`, `POST room` (test room), `GET|POST passes {count, note, kind}`, `POST revoke {pass}`, `GET rooms`, `GET room/CODE/room|recs|rec?n=|events`, `GET errors`, `GET hooks`, `GET reports`, `GET|POST report`.
- **From a terminal:** `tools/passes.sh mint [n] [note] | list | revoke CODE`. Needs `ADMIN_TOKEN`; `BASE=` for staging or `http://127.0.0.1:8790` locally (defaults to production).
- **Lost link:** the customer re-enters their code on the home page and gets the same Table back. A lost code: find it on `/admin` by email.
- **On the night (Classic, for customers):** open the Table on the laptop, click **Enable sound**, press F, cast; open `…#keeper` on the phone and plan the game.

### 6.7 Site and legal pages

- `site/pages/`: `terms` (sale and use; the £10 and £20 prices, 48 hours, 7 days, discounts), `privacy` (UK GDPR notice), `cookies` (the storage the site needs, and Google's advertising cookies, which only start after a yes on the banner in `site/consent.js`; lists every `bt-` key), `refunds` (14-day cancellation until the code is first used; Consumer Rights Act remedies), `contact` (a form that posts to `/api/report`, and info@thebetrayal.co.uk), `buy` (price, two required ticks for the terms and for immediate supply with loss of the right to cancel, as the Consumer Contracts Regulations require), `rules` (Modern, with a `#classic` section), `tour` (Modern / Classic toggle; `/tour#classic` opens Classic; both show without JavaScript), `seal`, `404`, `admin`.
- Each page's `<!-- desc: -->` line becomes its description, canonical and social tags. Every footer links the legal pages; the nav links How to play, See a game and Book a Table.
- `robots.txt` (disallows `/admin`, `/seal`, `/api/`, `/t/`, `/m/`, `/g/`) and `llms.txt` in `worker/public/` are hand-maintained; `sitemap.xml` and `llms-full.txt` are generated by `build.sh` (§6.9).
- The home page's price line is `SHOP` near the bottom of `site/index.html`; the buy page states its prices in `site/pages/buy.html`.
- Public copy follows `media/copy/glossary.md`: no em dashes in visible copy, the tagline "the party game of loyalty and lies". **Modern is the product**; Classic is the sub-product, "the longer, more immersive evening", and dinner (in courses, between the rounds) is only ever mentioned for Classic.
- **Modern's lengths** (about 45 minutes for 8 to 10, an hour to an hour and a quarter for 12 to 16, an hour and a half to two hours for 20 to 24, as the site has said since November 2026, the owner's choice from the re-simulation below) come from simulating the real engine (`worker/src/modern.js`) at human pacing, which gave medians of 52 min at 8 players, 63 at 10, 76 at 12, 94 at 16, 109 at 20 and 128 at 24. **Re-simulated in November 2026** with `qa/modern-sim.mjs` (§8; the four-minute talk cap and the last call in, every talk run to its clock): medians of 36 min at 8, 47 at 10, 59 at 12, 73 at 16, 91 at 20 and 108 at 24 with a brisk host (moving on 10 to 40 seconds after each step), and 44, 58, 71, 87, 108 and 127 with the host's pauses doubled (`pace` 2). Rounds: 3 at 8, 4 at 10, 5 at 12, 6 at 16, 7 at 20, 8 at 24, one more when Sanctuary saves a victim. The one real 21-player game took 78 minutes (before the talk cap, when big tables' hosts opened the vote early), and the one real 8-player game ended after round 3, as planned. So the site's lines are the slow end: right for a relaxed table at 10, 16 and 24, long at 8 and 9 (medians of 36 to 48 minutes at either pace) and at 12, and long for 20 to 24 if the real game is typical. A wording that fits both ends is in §9; changing it is the owner's call. Classic's 3 to 3½ hours for 8 to 12 come from its own planner (`estMins`). Change the engine's timers or round counts and these lines (home FAQ and its JSON-LD, rules, tour, the guides, `llms.txt`, `media/copy`) need checking. Since November 2026 the talk stops at four minutes (it was thirty seconds a player with no limit, and hosts at big tables opened the vote early every time): against the simulation's talk that takes about 3 minutes off a 12-player game, 7 off 16, 19 off 20 and 32 off 24, which the November re-simulation above includes.

### 6.8 Screenshots, brand and marketing pack

| tool | what it makes | run |
|---|---|---|
| `tools/modern-shots.mjs` + `tools/modern-shots.py` | the Modern tour's 39 screenshots (phone 390 wide at 2x, TV 1280×720) in `media/web/`, from a whole evening played by the engine and photographed in replay mode | `./build.sh` then `python3 tools/modern-shots.py` |
| `tools/hero-modern.py` | the home page hero, `media/web/hero-modern.jpg`, from the tour shots, and WebP copies at several widths of the hero and the home page's two tour shots (`*-640.webp` etc.), which `site/index.html` offers by screen size | after modern-shots, and after changing either tour shot |
| `qa/media.py` | Classic screenshots in `media/screenshots/` (TV 1920×1080, phone 390×844 at 3x) | `node qa/server.mjs 8714 &` then `python3 qa/media.py` |
| `tools/webshots.py` | web-sized copies of `media/screenshots` in `media/web/` for the Classic tour | after `qa/media.py` |
| `tools/tour-webp.py` | WebP copies of every screenshot `site/pages/tour.html` shows (a phone at 390, 585 and 780 wide, the TV at 640, 960 and 1280), which the tour offers by screen size, the JPEG staying as the fallback | after modern-shots or webshots, and after adding a screenshot to the tour (give it the same `<picture>` as its neighbours) |
| `tools/marketing-pack.py` | `dist/The-Betrayal-Marketing-Pack.zip`: game guide, setup guide, data sheets from the built game, brand, copy, screenshots, social, launch | `./build.sh` first |
| `tools/brand/make_logos.py` | wordmark and lockups in `media/logos/` | |
| `tools/brand/make_seal.py` | the cracked wax seal (`media/logos/the-betrayal-seal*`) and the app and browser icons | `./build.sh` first |
| `tools/brand/make_creatives.py` | ads, social images and print card | |
| `tools/brand/make_guidelines.py` | `media/The-Betrayal-Brand-Guidelines.pdf` | after make_creatives |
| `tools/brand/make_crest.py` | the engraved crest for large sizes (social, print, profile pictures); the plain mark stays the small-size logo | |
| `tools/brand/make_google.py` | Google Ads logo images, the crest and wordmark at each shape Google asks for (`media/social/google/`) | `tools/brand/make_crest.py` once first |
| `tools/brand/make_instagram.py` | the Instagram launch pack: profile picture, first posts, three stories and a PDF of what to post when (`media/social/instagram/`) | `tools/brand/make_crest.py` once first |
| `tools/brand/make_tiktok.py` | the 16-second vertical launch video for TikTok, Reels and Shorts, with the game's score (`media/social/tiktok/`) | `tools/brand/make_crest.py` once first; needs `pip install imageio-ffmpeg` |

- The Modern tour game has **twists off**, so no secret prize, Temptation or Honour or Betray appears (no spoilers), and it ends in a Loyal win so the end screens are stable. Keep it that way. It passes `qr` so the TV lobby's QR code leads to `/seal`.
- `build.sh` copies `media/web/*` to `worker/public/media/`; rebuild after regenerating images.
- Brand: plum and rose-gold palette (`media/palette/`), Grenze Gotisch for the wordmark and the TV's big moments, IM Fell DW Pica for headings, the cracked seal as the secondary mark. IM Fell has only old-style figures (a 1 reads as I, a 0 as o: "£Io", a clock's "IOS"), so every `--book` stack starts with "Book Figures" (`src/fonts.css`: Alegreya Sans for the digits only) and pages set `font-variant-numeric: lining-nums`; Modern's clocks use the UI face. Keep both when adding a stylesheet.
- **Fallback faces (site pages only):** after each web font the site's stacks name a size-matched stand-in, `"Alegreya Sans fallback"`, `"Alegreya Sans SC fallback"` and `"IM Fell fallback"`: Arial (or its metric twins Arimo and Liberation Sans) and Georgia, scaled with `size-adjust` and the ascent and descent overrides to the web fonts' widths and heights as measured on the site's own text. Defined in `site/page.html` and `site/index.html` and used by `site/consent.js` too. On a first visit the text is drawn in them until the fonts arrive, then keeps its lines when they swap in: on a throttled connection (150 ms, 1.6 Mbit/s) layout shift fell from as much as 0.27 on a desktop and 0.16 on a phone to 0.03 or less (median of five loads). Keep them in the stacks; if a web font changes, measure the new ratios before trusting the old percentages. Android has no Arial or Georgia, so it falls back to its system fonts as before.


### 6.9 Search (SEO) and AI answer engines (GEO)

- **Titles and descriptions.** Each `site/pages/NAME.html` starts with `<!-- title: … -->` (the short name, used in breadcrumbs; the `<title>` becomes "NAME · The Betrayal"), an optional `<!-- fulltitle: … -->` (replaces the whole `<title>`, og:title and twitter:title) and `<!-- desc: … -->`. Keep titles to 60 characters and descriptions to 155, each different; `qa/site.py` checks both. The home page's are in `site/index.html`'s head.
- **Head tags** come from `site/page.html`: `lang="en-GB"`, canonical `https://thebetrayal.co.uk/NAME`, Open Graph (og-card.png, 1200×630) and Twitter tags. `build.sh` fills `__HEAD__` with a BreadcrumbList for every indexable page, plus `site/pages/NAME.jsonld` if it exists, or `noindex` for 404, admin and seal.
- **JSON-LD:** the home page (inline in `site/index.html`) has Organization, WebSite, Product+Game with both Offers (£10 Table, £20/month Regular, GBP) and FAQPage; `buy.jsonld` repeats the Product; `traitors-at-home.jsonld` has HowTo and FAQPage. **FAQ and HowTo text must match the page word for word**: when you edit a home question (`<details>`), a guide step or a guide question, edit the JSON-LD too. `qa/site.py` fails if they drift, and if prices change, change them in the JSON-LD, `llms.txt` and the guides as well.
- **Dated guides:** `/rules`, `/traitors-at-home`, `/party-games-for-large-groups` and the other guides listed in `ARTICLES` in `build.sh` also get an Article in their JSON-LD, published on their source's first commit and modified on its last, and "Updated 27 October 2026" at the foot of the page, the same date as the sitemap's. Answer engines and Google favour pages that say they're current, so a real edit to a guide refreshes it; `qa/site.py` checks the dates agree.
- **How many Forsworn:** the rules say nobody is told how many there are, so the public pages and `llms.txt` say "about one in four or five" (with "about two" and "about four" as examples in the by-hand guide), never the count for each table size (§5.1 has it, for us). Removed from three landing pages in November 2026.
- **Sitemap:** `build.sh` writes `worker/public/sitemap.xml` from `site/index.html` and every page in `site/pages/` except 404, admin and seal, each dated by its source's last commit. A new page is added to it automatically; also add its slug to the page regex in `worker/src/index.js` (and to the `.html` redirect list there).
- **AI assistants:** `worker/public/robots.txt` names the AI crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended and others) and allows them everything public. `worker/public/llms.txt` is a hand-written factual summary (players, length, prices, how it works, links): update it when facts change. `build.sh` writes `llms-full.txt` as `llms.txt` plus the plain text of `/rules` and the two guides.
- **IndexNow:** each morning the Worker's schedule (`worker/src/indexnow.js`) sends IndexNow the sitemap's pages dated after the last day it got through (the Registry's `indexnow:day`; with none, the last 14 days) up to yesterday, so Bing (whose index ChatGPT search and Copilot draw on), Yandex and others hear of a change the day after it goes live, and a morning that was turned away is made up the next. It tries api.indexnow.org, then www.bing.com, then yandex.com: any one shares a submission with the rest. Until 8 Nov 2026 it used api.indexnow.org alone and every run got 429 (too many requests), most likely because the Worker sends from Cloudflare's shared addresses. The key is public by design: `worker/public/<key>.txt`, the key in `indexnow.js`. A morning refused by all three goes to the error log with each one's answer. If that keeps happening, turn on Cloudflare's Crawler Hints (dashboard, Caching, Configuration), which sends IndexNow from Cloudflare's side. `qa/worker.mjs` tests it.
- **For the owner, once:** verify the site in [Google Search Console](https://search.google.com/search-console) and [Bing Webmaster Tools](https://www.bing.com/webmasters) (Bing can import from Search Console) and submit `https://thebetrayal.co.uk/sitemap.xml` to both; they're where indexing problems and the searches people find you with show up. When the game has social accounts (Instagram, TikTok and so on), add their addresses to the Organization's `sameAs` in `site/index.html`, which helps engines tie them to the site.
- **The AI-answer guides** (November 2026): `/traitors-game-app`, `/party-games-by-group-size`, `/christmas-party-games`, `/office-christmas-party-games`, `/new-years-eve-party-games`, `/hen-and-birthday-party-games` and `/games-like-werewolf-and-mafia`, each written for the questions people ask assistants ("office Christmas party games", "games like Werewolf on your phone"…): the answer in the first two sentences, an **At a glance** box (`.glance` in `site/page.html`; the home page, `/rules` and `/traitors-at-home` have one too), question headings, a table, and a FAQ. Their `.jsonld` is only that FAQ, written from the page by `python3 tools/faq-jsonld.py SLUG…`: run it after editing a guide's questions. The footer of every page lists the guides under **Guides**. The home page's JSON-LD has a WebPage whose `dateModified` (`__MODIFIED__`) is `site/index.html`'s last commit. `qa/site.py` (`GUIDES`) checks each guide's FAQPage, glance box and Article, and `qa/worker.mjs` that every page in `site/pages` is served at its address (the page regex).
- **Target searches:** party games for adults and for large groups (8, 10, 12, 20 people), social deduction or hidden-role game, games night ideas, murder mystery party alternative, Christmas, office Christmas, hen and birthday party games, a party game played on phones, and "traitors at home" style searches. The home page and `/party-games-for-large-groups` take the party searches; `/traitors-at-home` (a practical guide to running a hidden-traitor game, by hand or with The Betrayal) takes the traitors searches.
- **"The Traitors" is a BBC programme and a trade mark** (the issue is trade mark, not copyright). Since 7 November 2026 the owner wants traitors searches won on the site and in ads, so it's used **descriptively** wherever that helps: "traitors-style" in the home title and description, the guides `/traitors-at-home` and `/traitors-party-ideas`, `llms.txt`, ad keywords and ad text. Every page that uses it says plainly that The Betrayal is original and not connected to the programme, the BBC or its makers (the footer says so on every site page). Never use "The Traitors" as the brand or a product name, never "official", and never the show's logo, imagery, music, footage or contestants. The game’s roles stay the Forsworn and the Loyal (`media/copy/glossary.md`).
- **Weight:** the home hero (`hero-modern.jpg`, about 95 KB) is preloaded with `fetchpriority="high"`; every other image has width, height and `loading="lazy"`, except the tour's first two screenshots, which are on screen at once (the first, the largest thing on a desktop's first screen, is `fetchpriority="high"`). The tour's screenshots are WebP at three widths with `srcset`/`sizes` (`tools/tour-webp.py`): on a phone, the tour now loads about 350 KB in all where it loaded 780 KB (Lighthouse, mobile).

### 6.10 Google Ads, swept daily by Claude

- **What runs:** a Claude Code scheduled task, "Google Ads daily sweep", starts a fresh session in this repository's cloud environment at 07:52 UK time every day. It follows `tools/ads/PLAYBOOK.md`, and its last message (a short summary) reaches the owner by push and email. It works only through `tools/ads/ads.mjs`, which is the Google Ads API over REST with no dependencies. It runs `check`, `report --out FILE` and `apply FILE [--live]`; without `--live`, Google only validates the changes. Run them by hand the same way.
- **The owner's limits** are `LIMITS` in `ads.mjs`, and changing them is the owner's call:
  - enabled campaigns' daily budgets add up to £5 at most, and no single budget is over £5;
  - keyword bids and Maximise-clicks bid limits are £2 at most, and move ±20% per change;
  - 30 changes a run;
  - money changes only on a GBP account;
  - only eight kinds of change: `add_negative_keyword`, `pause_keyword`, `set_keyword_bid`, `set_cpc_ceiling`, `set_budget`, `pause_ad`, `set_search_partners` (off only) and `add_ad_group` (all or nothing: the group, its keywords and one responsive search ad, leading to the site; the playbook allows only the owner's App ad group). Never a negative that would block a campaign's own keyword, and never an ad group's last enabled ad.
  - Everything else is proposed to the owner: enabling, new campaigns, ads or keywords, ad text, bidding strategy and conversion settings. `qa/ads.mjs` tests each limit.
  - Google may spend up to twice a day's budget on a busy day, but no more than 30.4 days' worth in a month.
- **Permission to act:** in auto mode the safety check refuses any change to the live account unless a permission rule allows `node tools/ads/ads.mjs …`; without one a sweep can only report. The rule belongs in `.claude/settings.json` (`{"permissions": {"allow": ["Bash(node tools/ads/ads.mjs *)"]}}`) and is the owner's to add, since it changes what Claude may do. `LIMITS` in the script is what keeps the sweep's changes safe.
- **The 19 Oct 2026 setup** (a one-off script, removed once it had run; it's in the git history): Performance Max cut from £3.90 to £1 a day; the unused duplicate conversion "Purchase (1)" made secondary ("Purchase", the one the site's tag feeds, stays primary); 145 mobile-app categories excluded account-wide (Performance Max had spent 98% on Display, mostly app taps, with no sales); and a Search campaign "Search: party games" at £3 a day: Maximise clicks with a £1 limit, UK presence, English, Google Search only, three ad groups (game at home → /traitors-at-home, party games → /party-games-for-large-groups, hidden role games → /) with 17 phrase keywords, an ad each from the brief's headlines and descriptions, and the 15 negatives. Sitelinks, callouts and the snippet are account-level, so it has them too.
- **API version:** `VERSION` (v26). Each version is retired about a year after release. A retired version gives a 404, and `check` says so; then set `GOOGLE_ADS_API_VERSION`, or update `VERSION`.
- **Credentials:** environment variables in the cloud environment's settings, never a file. Google retired developer tokens in September 2026, and API access now belongs to the Google Cloud project that owns the OAuth client. `GOOGLE_ADS_DEVELOPER_TOKEN` is optional: if set it's still sent, and Google ignores it (remove it if a later API version refuses it).
  - `GOOGLE_ADS_CLIENT_ID`
  - `GOOGLE_ADS_CLIENT_SECRET`
  - `GOOGLE_ADS_REFRESH_TOKEN`
  - `GOOGLE_ADS_CUSTOMER_ID` (the ad account, dashes allowed)
  - `GOOGLE_ADS_LOGIN_CUSTOMER_ID` (the manager account's ID, when access is through one)
- **Network:** `googleads.googleapis.com` and `oauth2.googleapis.com` were reachable from the cloud environment as it was set up on 19 Oct 2026. If that changes, `check` names the hosts to allow.
- **Setting it up once:**
  1. In Google Cloud (console.cloud.google.com), make a project and enable the **Google Ads API**.
  2. Set up the OAuth consent screen: External, then **publish it (In production)**. In Testing, Google expires the refresh token after 7 days.
  3. Create an OAuth client ID of type **Web application**, with the authorised redirect URI `https://developers.google.com/oauthplayground`.
  4. In the OAuth Playground (developers.google.com/oauthplayground):
     1. Open the gear menu, choose "Use your own OAuth credentials" and enter the client ID and secret.
     2. Use the scope `https://www.googleapis.com/auth/adwords` and authorise as the Google user with access to the ad account. Pass Google's "unverified app" warning through Advanced.
     3. Exchange the code for tokens, and keep the **refresh token**.
  5. **API access level:** on the same Cloud project, request **Explorer** access (2,880 operations a day on live accounts, plenty for a daily sweep) on the Google Ads API's page in the Cloud Console. A new project starts with test-account access only. Basic needs brand verification of the consent screen first.
  6. **Manager account** (optional, if access is through one): link the ad account to it and set `GOOGLE_ADS_LOGIN_CUSTOMER_ID` to the manager's ID.
  7. Put the values in the environment's settings. The next day's sweep, or `node tools/ads/ads.mjs check`, confirms it works.
- **Refresh token problems:** if `check` says `OAUTH_INVALID_GRANT`, the refresh token has expired or been revoked. Make a new one (step 4) and replace `GOOGLE_ADS_REFRESH_TOKEN`.

---

## 7. Content banks

`src/content.js`: QUIZ_E 420, QUIZ_M 520, QUIZ_H 595; ESTIMATE 264; LIKELY 264; CHARADES 342; SONGS 497; PICTIONARY 520; MEMSETS 30; CODEWORDS 60; QUESTS 165.

- **Append-only.** Each room's question-bank switches (`settings.off`) identify items by position, so never reorder, insert or delete. CODEWORDS is listed in the switches but no Trial draws from it; keep it.
- New items avoid time-sensitive facts (office-holders, records, capitals that move) and tie populations to a census year.
- SONGS are titles only, never lyrics.
- **The Christmas banks** (`XMAS_E`, `XMAS_M`, `XMAS_H`, `XMAS_LIKELY`, the App Store's in-app event) replace the Quiz Trial's questions and Most Likely To's prompts from 1 December until 12:00 UTC on 1 January (`december()` in `modern.js`), so a New Year's Eve game keeps them past midnight.
- The Longest Word dictionary is `worker/public/words.txt`.
- After editing, run `./build.sh` (Modern reads the banks from `content.gen.js`) and `python3 qa/banks.py`.

---

## 8. Testing

Never run `build.sh` while break is running (a new `build.txt` reloads the pages). Kill stray local servers with `for pid in $(pgrep -f "^node qa/server.mjs 871[4-9]"); do kill $pid; done`; don't `pkill -f` a pattern your own command line contains.

**The local Worker** (for every harness marked *wrangler dev*):

```sh
npx wrangler dev --port 8790 --var ADMIN_TOKEN:dev --var ADMIN_PASSWORD:testpw --var MASTER_PASS:MASTERTEST --var SITE_PASSWORD: --var BUILD:$(cat worker/public/build.txt)
```

`qa/server.mjs [port]` (default 8714) is a lightweight stand-in with the same API contract and redaction, rooms in memory, `/api/state` as a default room, and the home page at `/home`.

| harness | run | checks |
|---|---|---|
| `qa/smoke166.py` | own server :8719 | one pass through each Classic rule with the real functions |
| `qa/plan.py` | own server :8721 | every game-plan choice honoured |
| `qa/wizard.py` | own server :8724 | every setup page on a phone, recommendations, the handover; screenshots in `qa/shots/wizard/` |
| `qa/flow.py` | own server :8726 | courses, prize tiers, the Ghosts' call, the awards cap, the narrator, PURSE or SELF, the Casting Vote wording |
| `qa/big.py` | own server :8722 | 8 to 24 players, the rounds control, the second vote, many-victim nights, the five floor, every screen of a 24-player game at 720p, 1080p and 4:3 |
| `qa/e2e.py [URL]` | `qa/server.mjs` or wrangler dev with `ADMIN_TOKEN=` (optionally `MASTER_PASS=`, `SITE_PASSWORD=`) | booking codes, rooms, isolation, PIN gate, redaction, two-screen sync, Confessor, Ghosts, wipe |
| `qa/resilience.py [URL]` | `qa/server.mjs` :8714 | PIN persistence and lockout, colliding hosts, dropped connections, night masking. Its last step trips the stand-in's wrong-PIN limit on purpose, so restart `qa/server.mjs` (or wait a minute) before running it again |
| `qa/diag.py URL` | wrangler dev | recording, device trails, errors, reports from phone and TV, every `/admin` tab including the replay |
| `qa/site.py URL` | wrangler dev (optionally `--var STRIPE_EGG_PROMO:promo_x`) | every public page at 320/390/768/1440 without sideways scroll or console errors, nav, code boxes, buy page |
| `qa/modern.py URL` | wrangler dev | eight phones and a TV: the mode choice, joining, host settings, the Oath, a whole quiz, the Temptation, Reckoning, night, dawn, a course, host tools and the roles, rejoin, QR, narrator and sound, `/admin` replay, and every Trial's screen; the lobby's QR code and Share, a lost phone taking its name back, the host told of a quiet phone, Take over as host while nothing changes, the device trail and Report a problem in `/admin`, the host's buzzes, the end's rating (about eight minutes) |
| `qa/modern-bots.py URL` | wrangler dev | the master code's *Modern test* and a whole game against bots (about three minutes); the admin's test room |
| `node qa/modern-sim.mjs [games] [sizes] [skill] [pace]` | none (a measurement, not a pass/fail test) | Modern's real engine played to the end by simulated people at a human pace (its assumptions are at the top of the file), a line of JSON per table size: minutes, the Forsworn's win rate, rounds, time spent as a Ghost, waits on one person, ties and lots, the Purse and its prize tiers, the Temptation. `ENGINE=path` runs a copy of the engine, to try a change first; `RECRUIT='{"ratio":4}'` tries other recruiting numbers, and `TELL=dealt` lets a recruit keep their innocent look. 400 games at each of six sizes take about two minutes |
| `qa/motion.py URL` | wrangler dev | Modern's moments (§4.5) through the replay mode, from the engine (`qa/motion-views.mjs`): only transform and opacity animate, the role's turn is the same for both sides, a poisoned phone shows nothing before the table is told, redraws carry a moment on, the Purse counts up, no sideways scroll at 320, and with `reduced_motion="reduce"` nothing animates (under a minute) |
| `node qa/modern-engine.mjs` | none | Modern's engine alone: lobby, Oath, private views, every Trial, twists, host tools, whole games at many sizes, and the app's free games (only the eight Trials and the first half of each bank, all evening) and practice games (one person and the bots, who answer the Trials) |
| `node qa/claim.mjs` | none (Stripe and Durable Objects stubbed) | checkout, claim, signed webhook (paid, async, expired, refused, refunded before and after use), Payment Link fallback, subscriptions, the billing portal |
| `node qa/appstore.mjs` | none (Apple's API and Durable Objects stubbed) | the iPhone app's purchases: Apple's token, a Night Pass and a Host Pass claimed once however often, sandbox and Xcode purchases, wrong app or product, refunds before and after use, a lapsed Host Pass refused and renewed, notifications, the sign-in limit |
| `node qa/app-tiers.mjs` | none (the real Worker, Registry and rooms in memory) | the app's tiers: the two pools of codes, free games and their daily limit, the Night Pass's 24 hours and its night coming back, the Host Pass, a host making a live free game ad-free, the codes list, practice games and their limit, ad limits and the off switch, the figures and the weekly conversion, website rooms unchanged |
| `ADMIN_TOKEN=dev python3 qa/host-back.py URL` | the dev server | the host on another browser: the booking code again says the game is open elsewhere, then, once the first browser is closed, brings them back as the host by itself; a new Table waits for its game |
| `node qa/extend.mjs` | none (mail and Durable Objects stubbed) | more time: the hourly reminder (who gets it and who doesn't, once only, a refused send retried three times, only the hourly cron), the page's read, Add 24 hours (once, a closed Table, a deleted game, a Regular's older Table), asking for longer (checks, the report, the owner's email, five at most), the admin's Extend after the change, UK time in the email |
| `node qa/survey.mjs` | none (Stripe, mail and Durable Objects stubbed) | the feedback survey: the admin's send, the page's read and answer, the one-use 30% code, Stripe down, stopping, the admin list, the morning summary; the admin's apology with a free code |
| `node qa/admin.mjs` | none (stubbed) | admin sign-in, cookie flags and tampering, the attempt limit, Bearer token, cross-site requests, codes, test room |
| `node qa/ads.mjs` | none (Google Ads API stubbed) | the sweep's script: sign-in, Google's errors and their hints, every part of the report, and every limit on changes (the £5 cap, bid steps and ceiling, negatives that would block a keyword, an ad group's last ad, non-GBP accounts, dry run vs live, partial failures) |
| `node qa/worker.mjs` | none | the real Worker class with in-memory storage: PIN limits, stale-build writes, the settings rule; Modern's lobby name taken back by a lost phone, and the host told whose phone is quiet; the morning's IndexNow call; a fingerprinted image cached for a year and nothing else |
| the app repo's `.github/workflows/ios.yml` | a GitHub Mac, on pushes to [ryanbrown094/Betrayal-App](https://github.com/ryanbrown094/Betrayal-App) | the native app: its model against a recorded game, Debug and Release builds, recorded moments in the simulator, and a game against bots on this repo's Worker (`wrangler dev`) with the app as the host; pictures at that repo's `refs/screens/ios-native` |
| `qa/break.py` | starts `qa/server.mjs` :8717 itself (leave the port free) | sync and hand attacks: two phones, lost replies, offline taps, wipes, rate limits, holds |
| `qa/banks.py` | own server :8717 | every bank item on the TV at 4:3, 16:9 and 16:10; duplicates and well-formedness |
| `qa/audit.py` | own server :8718 | phone widths, TV sizes and player counts: overflow, tap targets, tiny text, and contrast read from `src/style.css` |
| `qa/audio.py` | own server :8716 | renders every scene and sound effect offline and prints their levels |
| `qa/media.py`, `qa/shots.py`, `qa/gallery.py` | `qa/server.mjs` :8714 | screenshots |


**Room expiry by hand:** `wrangler dev` with `--var PASS_HOURS:0.001 --var KEEP_DAYS:0.0001`: writes get 423 after expiry, reads still work, a used and expired code is refused, and the alarm deletes the room.

The standard checks before a deploy are smoke166, plan, big, claim, admin, modern-engine and e2e; add modern, site and diag for changes to Modern, the site or diagnostics, and motion for changes to Modern's look.

---

## 9. Known limitations and open to-dos

- **Business details:** the terms name "an independent business based in England" and info@thebetrayal.co.uk, with no trading name or geographic address. UK consumer law expects both before selling to the public; add them to the terms, privacy notice and contact page.
- **The seal discount under Managed Payments** is unverified: check the first real seal purchase shows 10% off. If Stripe refuses it, the buyer pays full price and the error log says why.
- **No extra checkout fields** (Managed Payments). Discount codes are typed on the booking page instead (§6.5a), and where a buyer came from is recorded without asking (§6.4b).
- **The booking code isn't on Stripe's receipt** (Managed Payments refuses the extras that would carry it). Buyers get it on screen after paying and in the booking email (§6.4a); `/admin` finds a lost code by email address.
- **Live payments:** `qa/claim.mjs` covers the Stripe paths against a stub. After any Stripe change, run the staging test in §6.2 and one live purchase and refund.
- **Vibration** doesn't work on iPhones, so the host's nudges (Modern) only reach Android phones.
- **Big tables** (20 to 24) are checked by simulation and `qa/big.py`; a 24-player Classic game runs about 8 rounds.
- **A Git-integration deploy doesn't set `BUILD`**, so stale pages aren't refused with 426 there; they rely on the `build.txt` poll to reload.
- **The Registry reads every code or every room** for the admin's lists, the morning summary and a few sweeps (ten `storage.list` scans). Nothing to fix at a dozen codes and sixty rooms; build an index or page them when codes pass a couple of thousand.
- **Classic's page** is 689 KB (about 214 KB gzipped): all of it code and content banks, no images. Halving it means separate TV and Keeper bundles, which Classic's one-file design (and its offline use) argues against.
- **Classic played as if it were Modern** (Table BRCZ72, November 2026): the Keeper's link and PIN went round the table, 18 phones opened the Keeper page, ten unlocked it, two opened the spoilers, and the game was abandoned in round 2 with no error logged. Since then each phone open as the Keeper is counted (`X-Device` on the Keeper's poll, `this.keepers` in GameState, twenty seconds) and, with more than one, every one of them shows "N phones are open as the Keeper…" in its bar; the PIN screen says the page is the Keeper's only; and the home page's Classic card leads with "One phone only". A device trail line `keepers` records it.
- **Ideas:** a printable guest guide; per-Trial lengths in Classic's plan; bundles (three parties).
- **Proposals from simulating Modern (November 2026, `qa/modern-sim.mjs`, 500 games a size; not built, each needs the owner's call):**
  - *Ghosts have little to do.* **Built in November 2026** (the Ghosts' Trials, §5.2). Time spent as a Ghost is 19% of all player-time at 8 and 41% at 24; at 24 the first player out sits about 93 of 108 minutes as one. They can call it at the Reckoning and haunt in The Statue (dealt in 21% of games at 8, 60% at 24), nothing else. Let Ghosts answer the Trials for a Ghosts' score and an award, with no Purse and no Sanctuary. Needs the page (`modern-ui.js`) and the app.
  - *The Ghosts settle a second tie,* before the lot. A second tie is settled by lot in 8 to 17% of games (a fifth to a half of them in the final, where it can decide the game); in 46 to 90% of those lots the Ghosts' calls favoured one of the tied. Three lines in `closeVote`, plus a line on the phone's and TV's reveal and the Ghosts' vote screen, and the app.
  - *The Temptation is predictable at big tables:* two or more SELF (the Purse shrinks) in 54% of games at 8 but 79 to 82% at 20 to 24, and two Forsworn choosing SELF guarantee it unseen. Scale "two or more" with the table, or don't count a Forsworn's SELF towards it.
  - *The Forsworn's prize tiers are out of reach:* their tiers follow what the Purse fell short, and it fell short by half in 0 to 2% of their wins (they take a median 150 to 350 points, one to three coins). Give their tiers their own scale.
  - *Eight players have one night:* 8 → 7 → 6 → 5 and the final, so one poisoning a game. A final at four or fewer for 8 and 9 would add a round and a night (about 12 minutes). **Built in November 2026 for 8 only** (9 already had two nights): it added the night but no round and no time (§5.1).
  - *11 and 17* still win more for the Forsworn (26% and 25%, at the middle skill) than their neighbours (15 to 18%), and 10 less (8%); smaller gaps than 16's was (38%). Watch real games first.
  - *The site's lengths* were the slow end of the simulation (§6.7); since November 2026 the site says "about 45 minutes for 8 to 10, an hour to an hour and a quarter for 12 to 16, and an hour and a half to two hours for 20 to 24", which fits both ends. Done.

---

## 10. A prompt to start the next session

> You're picking up "The Betrayal", a commercial party game for 8 to 24 players on a Cloudflare Worker (thebetrayal.co.uk), with a Durable Object per Table and booking codes in a Registry. Modern: everyone on their own phone, the server runs the game (worker/src/modern.js; phones at /m/ROOM, TV at /t/ROOM). Classic: a Keeper phone (/t/ROOM#keeper) and a TV (/t/ROOM). Read HANDOVER.md, then README.md. The code is plain JS in src/ built by build.sh; Classic's TV secrets are stripped in worker/src/public-view.js. Build and run `python3 qa/smoke166.py`, `python3 qa/plan.py` and `node qa/modern-engine.mjs` for a baseline. Make surgical changes, keep content banks append-only, keep saved games loadable across deploys, add any new Classic secret field to public-view.js, and never rename the Worker or the CNDL- key prefix. Test locally (and under `wrangler dev` for Worker changes), deploy to staging and run qa/e2e.py against it, then production only when I say. Never write tokens into files. Here's what I'd like changed: …
