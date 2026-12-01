# Modern on the real Worker, with eight phones and a TV: the home page's Classic/Modern choice, joining by code and name,
# the host's settings (prize tiers, twists), the Oath, secret roles, a whole Rapid Quiz answered on phones that
# gives the Casting Vote, the Temptation, the Reckoning, a night chosen on the Forsworn's phones, dawn, the next round's
# course, the host's tools (and the roles behind three confirmations), a lost phone let back in, the TV's QR code,
# narrator and sound, and every Trial's screen (rendered from the rules engine through the replay mode).
#   npx wrangler dev --port 8790 --var ADMIN_TOKEN:dev --var ADMIN_PASSWORD:testpw --var SITE_PASSWORD: --var MASTER_PASS:MASTERTEST &
#   python3 qa/modern.py http://127.0.0.1:8790/
import sys, re, time, os, json, subprocess
from playwright.sync_api import sync_playwright
URL = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8790/").rstrip("/")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAMES = ["Annie", "Ryan", "Tom", "Sophie", "Marcus", "Priya", "Jess", "Oliver"]
fails = []
SHOTS = os.path.join(ROOT, "qa", "shots"); os.makedirs(SHOTS, exist_ok=True)
def shot(pg, name): pg.screenshot(path=os.path.join(SHOTS, "modern-" + name + ".png"))
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + (" — " + str(extra)[:300] if extra and not cond else ""), flush=True)
    if not cond: fails.append(name)
def until(fn, secs=20, step=0.25):
    end = time.time() + secs
    while time.time() < end:
        try:
            v = fn()
            if v: return v
        except Exception: pass
        time.sleep(step)
    return None
ANSWERS = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", "import { QUIZ_E, QUIZ_M, QUIZ_H } from './worker/src/content.gen.js'; console.log(JSON.stringify(Object.fromEntries([...QUIZ_E, ...QUIZ_M, ...QUIZ_H].map(([q, a]) => [q, String(a)]))))"], cwd=ROOT))
VIEWS = json.loads(subprocess.check_output(["node", os.path.join(ROOT, "qa", "modern-views.mjs")]))
with sync_playwright() as p:
    b = p.chromium.launch(); errs = []
    def page(w=390, h=844):
        c = b.new_context(viewport={"width": w, "height": h}); pg = c.new_page()
        c.route("https://www.googletagmanager.com/**", lambda r: r.fulfill(status=200, content_type="text/javascript", body=""))  # Google's tag on the home page
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type == "error" and "favicon" not in m.text and errs.append(m.text))
        return pg

    # every Trial's screen, on a phone (and the actor's), from the engine's views
    rp = page(320, 640); rp.goto(URL + "/modern.html#replay-host"); rp.wait_for_timeout(500)
    EXPECT = {"quiz": "input.f", "estimate": "input[type=number]", "hilo": "[data-a=ans][data-v=higher]", "likely": ".pick button", "countdown": ".letters", "memory": ".words",
              "change": ".cells", "snap": "text=SNAP", "rps": "[data-a=ans][data-v=rock], p.q", "oneleg": "[data-a=out]", "statue": "[data-a=out]", "charades": "p.q", "hum": "p.q", "draw": "p.q", "truths": "p.q"}
    for key, sel in EXPECT.items():
        rp.evaluate("v => replayShow(v)", VIEWS[key]["player"]); rp.wait_for_timeout(80)
        ok = rp.locator(sel).count() > 0 and rp.evaluate("document.documentElement.scrollWidth") <= 320
        check(f"{key}: a phone shows it (320px, no sideways scroll)", ok, rp.inner_text("#app")[:160]); shot(rp, "trial-" + key)
        if VIEWS[key]["actor"]:
            rp.evaluate("v => replayShow(v)", VIEWS[key]["actor"]); rp.wait_for_timeout(80)
            check(f"{key}: the one on the spot gets their private screen", rp.locator(".card.hot, [data-a=lie]").count() > 0, rp.inner_text("#app")[:160])
    rt = page(1280, 720); rt.goto(URL + "/modern.html#replay-tv"); rt.wait_for_timeout(500)
    wide = []
    for key in EXPECT:
        rt.evaluate("v => replayShow(v)", VIEWS[key]["player"]); rt.wait_for_timeout(60)
        if rt.evaluate("document.querySelector('#tvapp').scrollHeight > innerHeight + 2 || document.documentElement.scrollWidth > innerWidth"): wide.append(key)
    check("every Trial fits the TV at 720p", not wide, wide)
    rp.context.close(); rt.context.close()

    # a real game
    host = page()
    host.goto(URL + "/"); host.fill("#pass", "MASTERTEST"); host.click("#go")
    check("home: after the booking code, a choice of Classic or Modern (and, for the master code, a test against bots)", until(lambda: host.locator(".mode").count() == 3))
    code = until(lambda: re.search(r"/g/([A-Z0-9]{6})/m", host.evaluate("performance.getEntriesByType('resource').map(e=>e.name).join(' ')")).group(1))
    host.click(".mode:has-text('Modern')")
    check("Modern: the host is asked their name", until(lambda: "You’re the host" in host.inner_text("#app")))
    # the test fixes the Trials' order (master-code rooms only): the quiz first
    r = host.evaluate("async c => (await fetch('/api/g/' + c + '/m/create', {method:'POST', body: JSON.stringify({name:'Annie', plan:['quiz','hilo','estimate','countdown']})})).json()", code)
    host.evaluate("([c, t]) => localStorage.setItem('bt-m-' + c, t)", [code, r["tok"]]); host.goto(URL + "/m/" + code)
    check("the host lands in the lobby as host", until(lambda: "You’re in" in host.inner_text("#app") and "host" in host.inner_text(".top").lower()))
    tv = page(1280, 720); tv.goto(URL + "/t/" + code)
    check("the TV at /t/CODE shows the code and a QR code", until(lambda: code in tv.inner_text("#tvapp") and tv.locator(".qrbox svg path").count() == 1))
    tv.evaluate("() => { window.__qrs = 0; const f = QR.svg; QR.svg = function () { window.__qrs++; return f.apply(this, arguments); }; }")  # encodings from here on
    # what the TV's polls say they have (?t=), and the replies that say "nothing new" though the game moved on ({same, ver})
    tvpoll = {"t": 0, "samever": 0}
    def tvresp(r):
        if "/m?" not in r.url: return
        tvpoll["t"] += "&t=" in r.url
        try: body = r.body()
        except Exception: return
        tvpoll["samever"] += body.startswith(b'{"same":true') and b'"ver":' in body
    tv.on("response", tvresp)
    phones = [host]
    for i, n in enumerate(NAMES[1:]):
        pg = page(320 if i == 0 else 390)
        pg.goto(URL + "/join"); pg.fill("#code", code.lower()); pg.fill("#name", n); pg.click("[data-a=join]")
        phones.append(pg)
    check("seven friends join at /join", until(lambda: all("You’re in" in q.inner_text("#app") for q in phones[1:]), 25))
    check("the TV lists all eight", until(lambda: all(n in tv.inner_text("#tvapp") for n in NAMES)))
    check("…redrawn as each joined, its QR code encoded once (the lobby is drawn after every poll)", tv.evaluate("() => window.__qrs") == 0 and tv.locator(".qrbox svg path").count() == 1, tv.evaluate("() => window.__qrs"))
    check("no kill choice in the lobby (poison is the only kill), and the default prize explains its chocolate coins", host.locator("[data-a=opt][data-k=kill]").count() == 0 and host.input_value("#prize") == "chocolate coins" and "Every 100 points in the Purse is one chocolate coin" in host.inner_text("#app"))
    host.click("summary:has-text('Better prizes')"); host.fill("#tier1", "champagne"); host.locator("#tier1").dispatch_event("change")
    check("the host's settings: a better prize for a half-full Purse (saved, so the next tap isn't lost to the redraw)", until(lambda: host.evaluate("()=>!!(V&&V.opts&&(V.opts.prizes||[]).some(x=>x.what==='champagne'))")))
    check("twists on by default, and no dinner setting (dinner is for Classic)", "each come once in the evening: the Casting Vote, the Temptation, the Crown" in host.inner_text("#app") and host.locator("[data-a=opt][data-k=courses]").count() == 0 and "dinner in courses" not in host.inner_text("#app").lower())
    host.click("[data-a=opt][data-k=talk][data-v=short]")
    check("the host's settings: talking time Short, saved, with one plain sentence", until(lambda: host.evaluate("()=>V.opts.talk") == "short" and "20 seconds a player, and three minutes at most" in host.inner_text("#app"), 5))
    host.click("[data-a=opt][data-k=talk][data-v=normal]"); until(lambda: host.evaluate("()=>V.opts.talk") == "normal", 5)
    check("…and the host is told when the Table closes", "This Table closes at" in host.inner_text("#app") or "Once you start, you have" in host.inner_text("#app"), host.inner_text("#app")[-400:])
    shot(host, "01-lobby-host"); shot(tv, "tv-01-lobby")
    def dialogs(d):
        if d.type == "prompt": d.accept("SHOW THE ROLES")
        else: d.accept()
    host.on("dialog", dialogs)
    host.click("[data-a=start]")
    check("the Oath on every phone", until(lambda: all("Would you like to be Forsworn?" in q.inner_text("#app") for q in phones)))
    phones[3].click("[data-a=optin][data-v=yes]")
    for q in phones[:3] + phones[4:]: q.click("[data-a=optin][data-v=no]")
    check("roles are dealt once everyone has sworn", until(lambda: all("Hold your phone close" in q.inner_text("#app") for q in phones)))
    roles = {}
    for i, q in enumerate(phones):
        q.click(".veil"); t = q.inner_text("#app"); roles[i] = "f" if "\nForsworn" in t or "Forsworn\n" in t else "l"
    F = [i for i in roles if roles[i] == "f"]; L = [i for i in roles if roles[i] == "l" and i != 0]
    check("8 players: two Forsworn, the volunteer among them", len(F) == 2 and 3 in F, roles)
    for q in phones: q.click("[data-a=ack]")
    check("day one: the host has one button, Begin, and the plan's next step", until(lambda: host.locator("[data-a=next]").count() == 1 and "Next:" in host.inner_text("#app")))
    check("…no choosing Trials, no Temptation, no Reckoning button", host.locator("#pickt, [data-a=trial], [data-a=reckon]").count() == 0)
    check("…and players see what's next too", until(lambda: "Next:" in phones[1].inner_text("#app") and "Waiting for Annie" in phones[1].inner_text("#app"), 5))
    shot(host, "08-day-host")

    check("day one opens with Most Likely To, the icebreaker", "Most Likely To" in host.inner_text("#app"))
    host.click("[data-a=tools]"); host.click("[data-a=tool][data-v=skipStep]")
    check("…which the host can skip from Tools", until(lambda: "Most Likely To" not in host.inner_text("#app") and host.locator("[data-a=next]").count() == 1))

    # the Trial with the Casting Vote: a whole quiz on phones
    host.click("[data-a=next]")
    check("the quiz's introduction names the Casting Vote as its prize", until(lambda: "Casting Vote" in phones[1].inner_text("#app")))
    check("the Trial waits for the host: no countdown, and Start the Trial on the host's phone only", until(lambda: host.locator("[data-a=cont]").count() == 1) and "Starts in" not in phones[1].inner_text("#app") and phones[1].locator("[data-a=cont]").count() == 0)
    host.click("[data-a=cont]")
    seen = set()
    for qn in range(15):
        until(lambda: phones[1].locator("input.f").count() > 0, 25)
        q = until(lambda: phones[1].locator("p.q").inner_text(), 5); seen.add(q)
        for i, pg in enumerate(phones):   # Ryan knows every answer; the rest guess
            try: pg.locator("input.f").fill(ANSWERS.get(q, "?") if i == 1 else "a guess"); pg.locator("[data-a=ansf]").click()
            except Exception: pass
        until(lambda: "Right:" in phones[1].inner_text("#app"), 10)
        if qn == 0:
            check("quiz: each phone locks its answer, then the answer shows on phones and TV", "Right:" in phones[1].inner_text("#app") and until(lambda: "Right:" in tv.inner_text("#tvapp"), 4))
            check("…and the host can still accept a near miss", until(lambda: host.locator("text=Mark a near miss right").count() == 1, 4))
            shot(phones[2], "06-quiz-reveal"); shot(tv, "tv-02-quiz-reveal")
    check("quiz: fifteen questions, one after another, by themselves", until(lambda: "the result" in host.inner_text("#app"), 30) and len(seen) >= 12, len(seen))
    check("the winner (Ryan, who knew every answer) alone is told they hold the Casting Vote", until(lambda: "You won the Casting Vote" in phones[1].inner_text("#app"), 5) and sum("You won the Casting Vote" in q.inner_text("#app") for q in phones) == 1)
    check("…and nobody else, the TV included, is told who won it", until(lambda: "The Casting Vote is taken" in tv.inner_text("#tvapp"), 4) and "Ryan wins" not in tv.inner_text("#tvapp") and "Ryan wins" not in phones[2].inner_text("#app"))
    shot(host, "07-trial-result"); host.click("[data-a=cont]")

    # the Temptation, straight after
    until(lambda: host.locator("[data-a=next]").count()); check("next: the Temptation", "The Temptation" in host.inner_text("#app")); host.click("[data-a=next]")
    # like every Trial, it waits on its introduction until the host starts it
    until(lambda: host.locator("[data-a=cont]").count() == 1, 10); host.click("[data-a=cont]")
    until(lambda: all(q.locator("[data-a=ans][data-v=purse]").count() for q in phones), 25)
    for q in phones: q.click("[data-a=ans][data-v=purse]")
    check("the Temptation: all PURSE doubles the offer", until(lambda: "The table held" in host.inner_text("#app"), 15))
    host.click("[data-a=cont]")

    # the Reckoning
    until(lambda: host.locator("[data-a=next]").count()); check("next: the Reckoning", "The Reckoning" in host.inner_text("#app")); host.click("[data-a=next]")
    check("the Reckoning: a talk timer on every phone", until(lambda: all("Make your accusations" in q.inner_text("#app") for q in phones)))
    host.click("[data-a=pause]")
    check("Pause: every phone and the TV say so", until(lambda: all("The game is paused" in q.inner_text("#app") for q in phones[1:]) and "The game is paused" in tv.inner_text("#tvapp")))
    c0 = phones[1].inner_text(".clock"); time.sleep(2.5)
    check("…and the clocks stand still", phones[1].inner_text(".clock") == c0, c0)
    host.click("[data-a=pause][data-v=off]")
    check("Carry on: the game comes back", until(lambda: "The game is paused" not in phones[1].inner_text("#app") and "The game is paused" not in tv.inner_text("#tvapp")))
    host.click("[data-a=tools]"); host.click("[data-a=tool][data-v=voteNow]")
    until(lambda: all(q.locator("[data-a=ballot]").count() for q in phones))
    ti = L[-1]; target = NAMES[ti]
    for i, q in enumerate(phones): q.click(f"[data-a=ballot]:has-text('{target if i != ti else NAMES[L[0]]}')")
    check("the vote closes itself once all are in", until(lambda: f"{target} is exiled" in tv.inner_text("#tvapp")))
    check("…then shows their role", until(lambda: "Loyal" in tv.inner_text("#tvapp"), 10))
    phones[ti].fill("#lw", "I was Loyal, you fools"); phones[ti].click("[data-a=wordsf]")
    check("last words: the exiled types a line, and the TV shows it", until(lambda: "I was Loyal, you fools" in tv.inner_text("#tvapp") and "I was Loyal, you fools" in phones[1].inner_text("#app")))
    host.click("[data-a=cont]")

    # the night
    check("night: the Forsworn choose on their phones", until(lambda: "Choose who is poisoned tonight" in phones[F[0]].inner_text("#app")))
    check("…the host has no dawn button (it's in Tools)", host.locator("[data-a=dawnNow]").count() == 0)
    # safe deploys (HANDOVER §4.5): from here on the server is on a new build, for a Ghost's phone (owing nothing), a
    # Loyal phone that still owes its night tap, and the TV: their replies say the new build, and their page, once
    # reloaded, is that build (routed, so the rest of the game is undisturbed)
    NEWB = "29990101000000"
    def newbuild(route):
        try: r = route.fetch(); body = r.text()
        except Exception: return  # (its phone was closed, below: a lost phone)
        if "/api/" in route.request.url:
            try: j = json.loads(body); j["build"] = NEWB; body = json.dumps(j, separators=(",", ":"), ensure_ascii=False)
            except Exception: pass
        else: body = re.sub(r'<meta name="build" content="\d+">', f'<meta name="build" content="{NEWB}">', body)
        try: route.fulfill(status=r.status, headers={k: v for k, v in r.headers.items() if k.lower() != "content-length"}, body=body)
        except Exception: pass
    gh, mi = phones[ti], [i for i in L if i not in (ti, L[0])][0]; mid = phones[mi]
    for pg in (gh, mid, tv):
        pg.evaluate("() => { window.__old = 1 }")
        pg.context.route(lambda u: bool(re.search(r"/api/g/\w+/m([?/]|$)", u) or re.search(r"/[mt]/\w{6}$", u)), newbuild)
    check("safe deploy: a Ghost's phone, owing nothing at night, says an update is ready and reloads", until(lambda: "An update is ready" in gh.inner_text("#upd"), 15) and until(lambda: gh.evaluate("() => !window.__old"), 15))
    check("…and keeps its seat (its name, its Ghost's screen, the new build)", until(lambda: NAMES[ti] in gh.inner_text(".top") and "Heads down" in gh.inner_text("#app") and gh.evaluate("() => BUILDV") == NEWB, 15), gh.inner_text("#app")[:200])
    time.sleep(3)
    check("…a phone that still owes its night tap doesn't reload, and nor does the TV mid-night", mid.evaluate("() => window.__old") == 1 and mid.locator("#upd").count() == 0 and tv.evaluate("() => window.__old") == 1)
    (phones[F[0]].locator("details.whisp[open]").count() or phones[F[0]].click("details.whisp summary")); tv.wait_for_timeout(1500); tvpoll["samever"] = 0; phones[F[0]].click("[data-a=whisper]:has-text('Vote with me tomorrow')")
    check("…and whisper to each other, which nobody else sees", until(lambda: "Vote with me tomorrow" in phones[F[1]].inner_text("#app")) and "Vote with me" not in phones[L[0]].inner_text("#app") and "Vote with me" not in tv.inner_text("#tvapp"))
    # (waiting in Playwright lets the TV's replies through; time.sleep alone froze the count)
    check("…the TV's polls say what it has, and a move it can't see (the whisper) is answered 'nothing new', not its whole screen again", until(lambda: tv.wait_for_timeout(100) or tvpoll["samever"] > 0, 5) and tvpoll["t"] > 0, tvpoll)
    vi = L[0]; victim = NAMES[vi]
    for f in F: until(lambda: phones[f].locator(f"[data-a=pick]:has-text('{victim}')").count(), 10); phones[f].click(f"[data-a=pick]:has-text('{victim}')")
    for i, q in enumerate(phones):
        if i not in F and i != ti:
            if until(lambda: q.locator("[data-a=sleep]").count(), 10): q.click("[data-a=sleep] >> nth=0")
    check("dawn: the victim learns first, in secret", until(lambda: "You were poisoned" in phones[vi].inner_text("#app")) and victim not in tv.inner_text("#tvapp"))
    check("safe deploy: once its answer is in and the night is over, that phone reloads too, keeping its seat", until(lambda: mid.evaluate("() => !window.__old") and NAMES[mi] in mid.inner_text(".top") and mid.evaluate("() => BUILDV") == NEWB, 20))
    check("…and the TV reloads at the change of phase (the dawn), still the TV", until(lambda: tv.evaluate("() => !window.__old") and tv.locator("#tvapp").count() == 1 and tv.evaluate("() => BUILDV") == NEWB, 20))
    host.click("[data-a=cont]"); check("the host reveals the night", until(lambda: f"{victim} was poisoned" in tv.inner_text("#tvapp")))
    host.click("[data-a=cont]")
    nxt = lambda: (re.search(r"Next: (.*)", host.inner_text("#app")) or [None, ""])[1]
    check("round two opens with a Trial, no meal break", until(lambda: "Next:" in host.inner_text("#app")) and "The Starter" not in host.inner_text("#app") and "The Reckoning" not in nxt())

    # the Forsworn's chat stays open while paused, behind the same Your role button every phone's pause has
    host.click("[data-a=pause]"); until(lambda: all("The game is paused" in q.inner_text("#app") for q in phones[1:]))
    check("Pause: every phone has Your role", all(q.locator(".pausebox [data-a=myrole1]").count() == 1 for q in phones))
    f0, f1 = phones[F[0]], phones[F[1]]
    for q in (f0, f1): q.click(".pausebox [data-a=myrole1]"); q.click(".veil")
    f0.fill("#chatin", "paused but plotting"); f0.click("[data-a=chatf]")
    check("…a Forsworn chats while paused", until(lambda: "paused but plotting" in f1.inner_text("#app"), 10))
    for q in (f0, f1): q.click("[data-a=myrole0]")
    check("…and hiding the role goes back to the pause", until(lambda: "The game is paused" in f0.inner_text("#app")))
    host.click("[data-a=pause][data-v=off]"); until(lambda: "The game is paused" not in phones[1].inner_text("#app"))

    # the tools: skip a step, someone leaves, the roles behind three confirmations
    host.click("[data-a=tools]"); until(lambda: host.locator("[data-a=tool][data-v=skipStep]").count())
    first = nxt(); host.click("[data-a=tool][data-v=skipStep]"); check("Tools: skip today's Trial, straight to the Reckoning", until(lambda: "The Reckoning" in nxt()), [first, nxt()])
    host.click("[data-a=tools]"); host.click("summary:has-text('Take someone out')")
    gone = [i for i in L if i not in (ti, vi)][-1]
    host.click(f"[data-a=tool][data-v=remove]:has-text('{NAMES[gone]}')")
    check("Tools: someone who left is taken out, without a word about their role", until(lambda: NAMES[gone] not in tv.inner_text("#tvapp")) and tv.inner_text("#tvapp").lower().count("loyal") == 1)
    check("…and their phone says they've left", until(lambda: "You’ve left the game" in phones[gone].inner_text("#app")))
    host.click("[data-a=tools]"); shot(host, "12-tools")
    check("Tools: no role shown on the tools screen", "Forsworn" not in host.inner_text("#app").replace("who was Forsworn", "").replace("if any Forsworn are still in", ""))
    host.click("[data-a=peek1]")
    check("…the roles after three confirmations", until(lambda: "Everyone’s role" in host.inner_text("#app") and host.inner_text("#app").count("Forsworn") >= 2))
    host.click("[data-a=unpeek]"); check("…and hidden again", until(lambda: "Everyone’s role" not in host.inner_text("#app")))

    # a lost phone asks back in
    ctx2 = b.new_context(viewport={"width": 390, "height": 844}); lost = ctx2.new_page(); lost.on("pageerror", lambda e: errs.append(str(e)))
    li = [i for i in L if i not in (ti, vi, gone)][0]
    lost.goto(URL + "/m/" + code); lost.fill("#name", NAMES[li]); lost.click("[data-a=join]")
    check("a lost phone asks by name", until(lambda: "asking to come back in" in host.inner_text("#app")))
    host.click("[data-a=letin]")
    check("…but while their own phone is still connected, it can't be taken over", until(lambda: "still connected" in host.inner_text("#app"), 5))
    errs[:] = [e for e in errs if "409" not in e]  # the refusal above is a 409, as it should be
    phones[li].context.unroute_all(behavior="ignoreErrors"); phones[li].context.close(); time.sleep(21)  # (its new build's routing, above, ends with it)  # the phone is really lost now
    until(lambda: host.locator("[data-a=letin]").count(), 10); host.click("[data-a=letin]")
    check("…once it's gone quiet, the host lets them in, and it's that player again", until(lambda: NAMES[li] in lost.inner_text(".top")))

    # the TV's narrator and sound
    tv.evaluate("() => { window.__said = []; Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => [], cancel() {}, speak(u) { __said.push(u.text) } } }); window.SpeechSynthesisUtterance = function (t) { this.text = t } }")
    tv.click("[data-a=narr]"); check("TV: the narrator reads the screen", until(lambda: tv.evaluate("__said.length") >= 1 and "Day" in tv.evaluate("__said[0]"), 5), tv.evaluate("__said"))
    tv.click("[data-a=sndtv]"); check("TV: sound starts with a tap", until(lambda: tv.evaluate("typeof AC !== 'undefined' && !!AC"), 5))

    # /admin: the Modern room, every role, the log, and the replay on a TV and the host's phone
    ad = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); ad.on("pageerror", lambda e: errs.append("admin: " + str(e))); ad.goto(URL + "/admin"); ad.wait_for_timeout(800); ad.fill("#lu", "ryanab94.admin"); ad.fill("#lp", "testpw"); ad.click("#lf button"); ad.wait_for_timeout(1200)
    ad.click(".tabs [data-t=rooms]"); ad.wait_for_timeout(800); ad.fill("#rq", code); ad.click(f"#rrows tr:has-text('{code}')"); ad.wait_for_timeout(3500)
    body = ad.inner_text("#roomview")
    check("admin: the Modern room, its Forsworn, the host's look at the roles, and the log", all(x in body for x in ("The game (Modern)", "Forsworn", "yes, round 2", "left the party", "Casting Vote to Ryan")), body[:300])
    rtv = ad.frame_locator(".tvbox iframe").locator("#tvapp").inner_text(); rph = ad.frame_locator(".phbox iframe").locator("#app").inner_text()
    check("admin replay: the TV and the host's phone show the recorded game", len(rtv) > 20 and "Annie" in rph, [rtv[:80], rph[:80]])
    ad.locator(".scrub input[type=range]").evaluate("(r)=>{r.value=1;r.dispatchEvent(new Event('input'))}"); ad.wait_for_timeout(1500)
    check("admin replay: back to the start shows the lobby", code in ad.frame_locator(".tvbox iframe").locator("#tvapp").inner_text())
    shot(ad, "admin-room")

    # from the paying customers' games (October 2026): the lobby's QR code and Share on every phone; a phone that lost its
    # place carries on under its own name; the host told whose phone has gone quiet; what each device saw reaches /admin;
    # Report a problem; the host's phone buzzes for what waits on it; and one tap rates the game
    ADM = "async ([u, c]) => (await fetch(u, {headers: {Authorization: 'Bearer dev'}})).json()"
    h2 = page(); h2.goto(URL + "/join"); room2 = h2.evaluate("async () => (await (await fetch('/api/games', {method:'POST', body: JSON.stringify({pass:'MASTERTEST'})})).json()).room")
    h2.on("dialog", lambda d: d.accept()); h2.goto(URL + "/m/" + room2 + "#create"); h2.fill("#name", "Hosty"); h2.click("[data-a=create]")
    sam, kit = page(), page()
    kit.goto(URL + "/m/" + room2); kit.fill("#name", room2.lower()); kit.click("[data-a=join]")
    check("a name that's the Table's code is refused, and the phone says why", until(lambda: "That’s the Table code, not a name" in kit.inner_text("#app"), 5), kit.inner_text("#app")[:200])
    for pg, nm in ((sam, "Sam"), (kit, "Kit")): pg.goto(URL + "/m/" + room2); pg.fill("#name", nm); pg.click("[data-a=join]")
    check("lobby: every phone shows the join QR code and Share", until(lambda: sam.locator(".lobbyqr svg").count() == 1 and h2.locator(".lobbyqr [data-a=share]").count() == 1 and "Kit" in h2.inner_text("#app")))
    sam.evaluate("() => { window.__shared = []; navigator.share = (d) => { __shared.push(d.url); return Promise.resolve(); } }"); sam.click("[data-a=share]")
    check("…Share sends this Table's join link", until(lambda: sam.evaluate("__shared[0] || ''").endswith("/m/" + room2), 5), sam.evaluate("__shared"))
    sam.click("[data-a=report1]"); sam.fill("#rpwhat", "Testing the report from a Modern phone"); sam.click("[data-a=report2]")
    rid = until(lambda: re.search(r"R-[A-Z0-9]{6}", sam.inner_text("#app")).group(0), 10)
    check("Report a problem: sent from a phone, with a reference", bool(rid), sam.inner_text("#app")[:200])
    rep = next((x for x in h2.evaluate(ADM, [URL + "/api/admin/reports", ""])["reports"] if x["id"] == rid), {}) if rid else {}
    check("…in /admin's reports, with its room and a picture of the screen", rep.get("room") == room2 and rep.get("snapParts", 0) > 0, rep)
    sam.click("[data-a=report0]")
    evs = h2.evaluate(ADM, [URL + "/api/admin/room/" + room2 + "/events", ""])["events"]
    check("the device trail: what Sam's phone saw reached /admin (open, who, screens, taps)", {"open", "who", "view", "tap", "report"} <= {e["k"] for e in evs} and any("Sam" in e["m"] for e in evs if e["k"] == "who"), sorted({e["k"] for e in evs}))
    # a request that stalls: the tap gives up after eight seconds and says so, and the next tap goes through
    hung = []; h2.route("**/m/act", lambda r: hung.append(r))  # (not answered)
    h2.click("[data-a=opt][data-k=twists][data-v=false]")
    check("a stalled tap gives up after about eight seconds, and says the game didn't answer", until(lambda: "didn’t answer in time" in h2.inner_text("#app"), 12), h2.inner_text("#app")[:200])
    for r in hung:
        try: r.abort()
        except Exception: pass
    h2.unroute("**/m/act"); errs[:] = [e for e in errs if "ERR_FAILED" not in e]; h2.click("[data-a=opt][data-k=twists][data-v=false]")
    check("…and the next tap isn't held up by it", until(lambda: h2.evaluate("()=>V.opts.twists") is False, 5))
    h2.click("[data-a=opt][data-k=twists][data-v=true]"); until(lambda: sam.evaluate("()=>V.opts.twists") is True, 5); time.sleep(1.5)
    # when the Table closes: the time in its last hours, then that it has closed (the room's closing time, set on the page)
    sam.evaluate("() => { ROOM = { ...ROOM, waiting: false, expires: Date.now() + 3 * 3600e3 }; last = ''; draw(); }")
    check("the Table's last hours: every phone is told when it closes", "This Table closes in about 3 hours" in sam.inner_text("#app"), sam.inner_text("#app")[:200])
    sam.evaluate("() => { ROOM = { ...ROOM, expires: Date.now() - 1000 }; last = ''; draw(); }")
    check("…and once it has closed, that the game has stopped", "This Table has closed" in sam.inner_text("#app"), sam.inner_text("#app")[:200])
    sam.evaluate("() => { ROOM = { ...ROOM, expires: Date.now() + 40 * 3600e3 }; last = ''; draw(); }")
    # Sam's phone goes quiet (it can't reach the game) rather than closing: when it's back, its place has moved, and it says so
    oldsam = sam; oldsam.route("**/api/g/**", lambda r: r.abort())
    kit.context.close(); time.sleep(21)
    sam = page(); sam.goto(URL + "/m/" + room2); sam.fill("#name", "Sam"); sam.click("[data-a=join]")
    check("a lost phone in the lobby: its name is taken, and it's offered Sam's place", until(lambda: sam.locator("[data-a=reclaim]").count() == 1 and "already called Sam" in sam.inner_text("#app"), 5))
    sam.click("[data-a=reclaim]")
    check("…which it takes: Sam once, on the new phone", until(lambda: "You’re in" in sam.inner_text("#app") and h2.inner_text("#app").count("Sam") == 1, 5))
    oldsam.unroute("**/api/g/**")
    check("…and the old phone, back online, says its place moved to another phone and offers the way back in, not 'Connecting…'", until(lambda: "Your place moved to another phone" in oldsam.inner_text("#app") and oldsam.input_value("#name") == "Sam" and oldsam.locator("[data-a=join]:has-text('Come back in')").count() == 1, 15), oldsam.inner_text("#app")[:200])
    oldsam.context.close(); errs[:] = [e for e in errs if "ERR_FAILED" not in e and "403" not in e]  # (the old phone's refused requests above)
    errs[:] = [e for e in errs if "400" not in e]  # the taken name above is a 400, as it should be
    time.sleep(42)
    check("the host is told a phone has been quiet a minute, and takes it off the list", until(lambda: "The game hasn’t heard from Kit’s phone for a minute" in h2.inner_text("#app"), 10), h2.inner_text("#app")[:300])
    h2.click("[data-a=tool][data-v=remove]")
    check("…Kit is gone, Sam stays", until(lambda: "Kit" not in h2.inner_text("#app") and "Sam" in h2.inner_text("#app"), 5))
    h2.context.close(); sam.on("dialog", lambda d: d.accept())  # the host's phone is lost; nothing else changes in the lobby
    check("…the host's phone gone two minutes: Sam is offered the host's place, though nothing in the game has changed", until(lambda: sam.locator("[data-a=takeover]").count() == 1, 150))
    sam.click("[data-a=takeover]")
    check("…and takes it", until(lambda: "Before you start" in sam.inner_text("#app"), 5))
    sam.context.close()

    bz = page(); bz.add_init_script("window.__vib = []; navigator.vibrate = (p) => { __vib.push(String(p)); return true; }"); bz.on("dialog", lambda d: d.accept())
    bz.goto(URL + "/join"); room3 = bz.evaluate("async () => (await (await fetch('/api/games', {method:'POST', body: JSON.stringify({pass:'MASTERTEST'})})).json()).room")
    bz.goto(URL + "/m/" + room3 + "#create-bots"); bz.fill("#name", "Ryan"); bz.click("[data-a=create]")
    until(lambda: bz.locator("[data-a=start]:not([disabled])").count()); bz.click("[data-a=start]")
    until(lambda: bz.locator("[data-a=optin][data-v=any]").count(), 5); bz.click("[data-a=optin][data-v=any]")
    until(lambda: bz.locator(".veil").count(), 5); bz.click(".veil"); bz.click("[data-a=ack]")
    until(lambda: bz.locator("[data-a=next]").count(), 10); bz.wait_for_timeout(500); bz.evaluate("__vib.length = 0"); bz.click("[data-a=next]")
    check("the host's phone buzzes when a Trial's result is in by itself, not straight after its own tap", until(lambda: bz.locator("[data-a=cont]").count() and bz.evaluate("__vib.includes('70,50,70')"), 30), bz.evaluate("__vib"))
    check("…and again when it has waited a minute", until(lambda: bz.evaluate("__vib.includes('70,50,70,50,70')"), 70), bz.evaluate("__vib"))
    bz.click("[data-a=tools]"); bz.click("[data-a=tool][data-v=end]")
    check("the end: one tap rates the game", until(lambda: bz.locator("[data-a=rate]").count() == 5, 10))
    bz.click("[data-a=rate][data-v='4']")
    check("…and says thanks", until(lambda: "Thanks for rating it 4 out of 5" in bz.inner_text("#app"), 5))
    log = [x["m"] for x in (bz.evaluate(ADM, [URL + "/api/admin/room/" + room3 + "/room", ""]).get("modern") or {}).get("log", [])]
    check("…kept in the game's log for /admin", "Ryan rated the game 4 out of 5" in log, log[:3])
    # then one question: for a 4, what they loved most; Send with nothing typed is refused; Send keeps it, once
    check("…then one question for a 4: what did you love most, with Send and Skip", until(lambda: "What did you love most?" in bz.inner_text("#app") and bz.locator("[data-a=notef]").count() == 1 and bz.locator("[data-a=noteskip]").count() == 1, 5))
    check("…its box takes up to 280 characters", bz.get_attribute("#note", "maxlength") == "280")
    bz.click("[data-a=notef]")
    check("…Send with nothing typed asks for something, or Skip", until(lambda: "or tap Skip" in bz.inner_text("body"), 3))
    note = "The <i>vote</i> & the bots' night " + str(room3)
    bz.fill("#note", note); bz.click("[data-a=notef]")
    check("…Send: the question goes, and the thanks stay", until(lambda: bz.locator("#note").count() == 0 and "Thanks for rating it 4 out of 5" in bz.inner_text("#app"), 5))
    cm = [c for c in (bz.evaluate(ADM, [URL + "/api/admin/comments", ""]).get("comments") or []) if c.get("room") == room3]
    check("…in the admin's Feedback list with its rating, room and table size (people, not bots: one here), as typed, no name", len(cm) == 1 and cm[0]["t"] == note and cm[0]["r"] == 4 and cm[0]["n"] == 1 and "Ryan" not in json.dumps(cm), cm)
    ad.goto(URL + "/admin#feedback"); ad.reload()
    until(lambda: room3 in ad.inner_text("#cmrows"), 10)
    row = ad.locator("#cmrows tr", has_text=room3)
    check("…and the Feedback tab shows it as text: never as HTML", row.count() == 1 and note in row.inner_text() and "4 of 5" in row.inner_text() and ad.locator("#cmrows i").count() == 0, row.inner_text() if row.count() else ad.inner_text("#cmrows")[:200])
    bz.context.close()

    wide = [i for i, q in enumerate(phones) if not q.is_closed() and q.evaluate("document.documentElement.scrollWidth") > q.viewport_size["width"]]
    check("no phone scrolls sideways (320px included)", not wide, wide)
    check("no page errors", not errs, errs[:5])
    b.close()
print("RESULT: " + ("CLEAN" if not fails else "FAILED " + str(len(fails))))
sys.exit(1 if fails else 0)
