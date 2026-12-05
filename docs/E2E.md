# The Chromium suite

`core/tests/playwright/`, run from `core/` with `bun run pw` (or one project: `gate:measured`, `pw:flow`,
`pw:probe`, `pw:shot`). Needs `bun run build` first — the specs serve the BUILT app, and `playwright.config.ts`'s
`globalSetup` fails with that remedy when `build/index.js` is absent. Paths below are relative to
`core/tests/playwright/` unless they say otherwise.

## Gates

Four kinds of artifact; the gate's timing half runs as its own project:

| Project      | Must it fail a build?                                   | What it holds                                                                                                                  |
| ------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `gate`       | **Yes** — leg 9 of `bun run gates`, and a step in CI    | CLAIM 1-8 and 15 on real resolved geometry, plus the register's own shape                                                      |
| `gate-speed` | **Yes** — the rest of `gate:measured`                   | the speed budget, CLAIM 9-14 (`measured-speed-*`): one worker, after `gate`, so the timings do not race the gate's own workers |
| `flow`       | **Yes** for `fuzz.spec.ts` and the behaviour suites     | long multi-client scenarios: party, playback, lobby, fuzz, the behaviour suites (see below)                                    |
| `probe`      | no — advisory `probes` check on every PR; nightly in CI | one subject per spec                                                                                                           |
| `shot`       | **cannot** — a screenshot cannot fail a build           | frames, each driven INTO its state                                                                                             |
| `parity`     | **Yes** — `--project=parity`, the `core-parity` job     | prototype-vs-app parity (`core/tests/parity/`): the pinned prototypes, served on loopback; see below                           |
| `component`  | **Yes** — its own `core-component` job                  | /components/enc in every frame and toggle, under `quality(page)` and axe-core WCAG 2.2 AA (QA-08, QA-09)                       |

CI is `.github/workflows/ci.yml` (`gate:measured` in the `core` job; `fuzz.spec.ts` on its known seeds and the
behaviour suites in its own `core-fuzz` job beside it, on an `ENCORE_FIXTURES=1` build) on every pull request
that touches more than `worker/**` and the worker/nightly/ml workflow files (its `changes` path filter), and
`.github/workflows/nightly.yml` (`--project=gate --project=flow --project=probe`). On a pull request `core-fuzz` runs
only when its `flow` filter matches: `core/**` outside the design system, design tokens, gallery, CSS, component and
parity tests and Markdown, or `ci.yml` itself. A push to main runs it always.

### Probes on GitHub

`.github/workflows/probes.yml` runs `--project=probe` in four shards, plus `gate:measured`, on every push to `main`
(not on pull requests; `nightly.yml` runs both again each night) that changes more than docs, Markdown or the worker (its `paths-ignore`). It runs them
in the Playwright image on an internal Docker network, as [Running in Docker](#running-in-docker) prescribes. Its
`probes` job lists every failure by file:line in the run summary, then the flaky tests. Each shard's
`probes-<job>` artifact holds the HTML report, `results.json` and every test's `core.log`. The check is advisory,
not required.

**A PR's CI runs no probes.** Run locally only the specs the PR touches, or that exercise a path it changes (grep the probes for the changed functions and UI actions). A
failure there that also fails on `main`, or a flaky test in a spec this PR doesn't add or change, is not the
PR's.

A probe that needs YouTube cannot pass on a network with no route out. End its title with `@youtube`: the
hermetic run leaves it out and lists it, and `nightly.yml`, which has a network, still runs it.

Motion is `shot` too: `bun run ui:review` records each row of `specs/shot/motion.spec.ts` as a GIF, a
ms-labelled filmstrip and `metrics.json`. What a reviewer checks it against is [UI-CHECKLIST.md](UI-CHECKLIST.md).

**Which project a check belongs in is decided by whether it can silently regress, not by how
interesting it is.** (The old join gate's placement was CLAIM 7 for that reason; it went with the old join,
ENC-JOIN-090.)

`specs/gate/measured-design-register.ts` holds the control register and the measured numbers the gate specs
read, including the quarantine entries; each entry carries its reason in the file.

## Parity harness

`core/tests/parity/design/` is a verbatim copy of the design repo's `prototypes/app`, `prototypes/style-guide`
and `tokens` at the tag and commit in its `SOURCE` file, minus the exclusions it lists. Never edit it here; re-copy it from a new tag.
`SOURCE` also pins every file's sha256, and `core/scripts/check-handoff.mjs` (the `check-handoff` job, PH-03) fails
on any drift, so a re-copy replaces those lines with the output of
`find . -type f ! -name SOURCE | sort | cut -c3- | xargs sha256sum`, run inside the copy. The same check reads
`tests/parity/handoff-ids.json`, the design repo's screen, requirement and acceptance-test IDs: every one a PR body, a
test title or `pairs.ts` cites must be in it, and a redesign PR's body (title starting `[ENC-`) must name one. Refresh
it with `node scripts/check-handoff.mjs --write-ids <design-repo checkout>`.
Playwright's `webServer` serves it with `tests/parity/serve.ts` on `127.0.0.1` at a random port per run
(`ENCORE_PARITY_PORT`). Before a comparison, `tests/parity/harness.ts` gives the prototype page the app's
`@font-face` rules and `--enc-font-family-sign/body` (`injectAppFonts`), and hides its Dev toggle, panel and
device frame (`hideDevChrome`). The parity project's Chromium runs with `--disable-lcd-text`, so both sides' text is
grayscale: otherwise the app's draws with subpixel antialiasing and the prototype's doesn't, and the same glyphs differ
at every edge (#2499).

`tests/parity/pairs.ts` lists every prototype-vs-app pair. It is generated from the design repo's handoff
(01 §2's route tables and each screen spec's §2 prototype states) and committed, so CI never needs the design
repo. After the handoff changes, refresh it from `core/` with a local checkout of that repo:

    bun tests/parity/generate-pairs.ts <path to the design repo checkout>

`tests/parity/pairs.spec.ts` runs two tests per pair and viewport. The `proto` test opens the prototype and
requires 0 JS errors. The `app` test is skipped while the app route 404s or still serves an old screen (no
`[data-ui="enc"]`). Once the new screen exists, it compares against the prototype's screenshot from the same run
(phone, wide and admin, 1.0 % of pixels) or, for the TV, a semantic snapshot (TVS-39, `tests/parity/tv-semantic.ts`).

The phone and admin pairs (#2810):

- **Their core.** It runs with the fixture door and the preview on, as the TV's does.
- **A joined phone.** A phone pair (every screen but `T-` and `A-`) opens as a phone that joined over HTTP, one per
  worker, as Sam, the `me` of every moment.
- **A signed-in admin.** An admin pair past the doors (every `A-` but A-04 sign-in and A-05 key help) signs in on both
  sides: the app page with the test core's key, the prototype tab with its own sign-in (`sessionStorage` `enc-admin`).
- **The admin's library.** The admin pairs get a core of their own whose library is the prototype's songs
  (`tests/parity/admin-library.ts`, from its `party.js` and `admin-data.js`): titles, artists, durations, sizes, plays
  and which are made. Keep, reports and failed jobs live in the database and aren't seeded.
- **The admin's job log.** That core also sets `ENCORE_FIXTURE_JOBS=1`, so the metrics routes (A-23, A-24) answer from
  the prototype's job log (`src/lib/server/dev/fixture-job-log.ts`, a port of `admin-data.js`) instead of the box's.
  The fixture door answers them only on a fixture build, with `ENCORE_FIXTURES=1` and `ENCORE_FIXTURE_JOBS=1`, to a
  loopback caller with an admin session; the numbers are the real metrics code over those rows.
- **The moment, held.** The page's first paint is the fixture, but its socket's hello is answered with the real room,
  so the pair's `?at=` moment is posted to the fixture door again and its snapshot waited for. A page that opens no
  socket keeps its first paint, and so does an admin pair.
- **The moment's clock.** The page's clock is pinned where the prototype freezes that moment: its song 102 s from the
  end, 120 s when it's yours. The pair's URL carries the same instant as `clock=` (epoch ms), and the fixture door
  builds the room then, so a `?state=`'s own times (an undo window, an invite, your turn starting) read as made.
- **Fonts.** The app's faces are injected as `block` on the app side too, so a cold page doesn't draw the fallback.

The TV's pairs:

- **Their own core.** They run on a core of their own with the fixture door and the preview on. The app side is
  `/tv?ui=next&…`, with `at=theo` when the pair names no moment (party.js's own default), so both sides show the same
  night. Its sound has had its press, so T-07 never stands in for the screen under test. CI's parity job builds with
  `ENCORE_FIXTURES=1` for them (QA-02).
- **The snapshot.** Each side is read into one snapshot: the lit sign, the hero, the line above it, the song line, the
  line's rows and total, and Who's here (count and chips).
- **The 960 rules.** `at960` applies them before comparing. Rows and chips count as far as both sides show them, and
  the totals must agree. The app may drop "Nice one" to fit.
- **Coverage so far.** A screen joins `TV_SEMANTIC` in `pairs.spec.ts` with its selector map (T-02, T-03 and T-04
  so far; the fixture door draws each pair's moment as party.js does, its people's join order included). Its pairs
  that differ today sit in `TV_KNOWN` with the issue that owns the fix, as expected failures, so a fix that makes one
  pass fails the run until its line goes. A pair whose `?state=` the fixture door refuses (400) fails, as any error
  does.
- **Screens past T-02.** T-01 and T-05 to T-16 show the same words on both sides, so each is a field map in
  `TV_SCREEN_MAPS` (`tests/parity/tv-semantic-screens.ts`), compared as read: for example T-01's sign, hero, QR
  cover, code and live line; T-05's singer, hero, song, steps and footer; T-06's band sentence; T-11's cards and Up
  next; T-13's now card and line rows. A sentence with a singer chip in it reads the chip as its names, without its
  avatar initial. A pair whose prototype side reads nothing fails rather than passing empty against empty. What a
  map leaves out on purpose is said beside it: T-01's address line (the box's own name), T-07's body (OD-18), T-16's
  body and Still stuck lines (the app's trimmed copy), T-13's copy chip (the screen's name), T-14's lines (each
  side's own clock).
- **T-16, the lost connection.** It is no room state, so its app side loads the lobby, then goes offline
  (`context.setOffline(true)`) and waits for T-16 to draw, as a real outage does. The retry line runs on the app's
  own backoff, so it is read the moment it says what the prototype's frame says ("Trying again in 5 s"). For
  `#T-16/now`, whose countdown writes over "now" at once (EncoreUI-Assets#13), both sides are read when their line next says "Trying
  again now...".

Screen builders: mark each song card `[data-song-card]`, in the same order as the prototype's `.songcard` elements.
The test then compares them card by card, each at 0.1 % of pixels (DL-BLD-10), and fails when the counts differ.
CI runs the whole `parity` project (the pairs, the harness, quality and song-card specs) in the `core-parity` job
(ENC-QA-031, 05 §4.9) on every push to `main`, and on a PR that touches what renders: routes, components, client
code, design, copy, CSS, `app.html`, `static/`, `package.json` and `bun.lock`, the parity tests, the Playwright config
and image, or `ci.yml` (the `parity` filter). A server-only PR is caught on the main push instead. It runs on an
internal Docker network with no route out, as `probes.yml` does. A screen over its threshold fails it (`tests/parity/match.ts`;
`harness.spec.ts` › "ENC-QA-031 …"). Branch protection requires it from phase 4.

`tests/parity/quality.ts` is the 05 §4.5 quality pass as one helper. Call `watchQuality(page)` before `goto`, then
`expectQuality(page, opts)` (or `quality(page, opts)` for the list) at each state: JS and console errors, sideways
scroll, clipped text, split words, tap targets (44, TV 48), contrast against the nearest solid background, singer
colour with a name, reduced motion, the motion budget (phone 400 ms, TV 1.5 s, per iteration, except
`[data-motion-exception]`), main action in reach, focus ring, order and sheet title, and the copy words. The caller
picks the viewports and `setBigText(page, true)` for 130 %. `quality.spec.ts` runs it on the prototypes at `?at=theo`
and on one fixture per check (`quality-fixtures.ts`).

Every run that includes `parity` writes `core/parity-report/index.html` (QA-07): one section per pair and viewport,
failing first, with each of its tests (prototype side, app side), the prototype and app screenshots, the diff image and
the semantic diff. Playwright's comparator files (`-expected` is the prototype, `-actual` the app, `-diff`) are picked
up as they are; a spec adds the rest with `tests/parity/report/attach.ts`: `labelPair` (screen, name and viewport,
which group tests into one section), `attachShots` (both shots, so a passing pair shows them) and `attachSemantic`
(behaviour mode's two snapshots). CI uploads the folder as the `parity-report` artifact and links it in the run summary.

## Speed gate

CLAIM 9-15 hold the [speed budget](UI-TENETS.md#speed-budget) and the TV safe area. The specs are
`specs/gate/measured-speed-{load,taps,waits}.spec.ts` (`gate-speed`) and `measured-tv-safe-area.spec.ts` (`gate`);
the measurer is `specs/gate/speed-measure.ts`.

| Claim | What                                                                                | Budget                                 |
| ----- | ----------------------------------------------------------------------------------- | -------------------------------------- |
| 9     | a cold load paints its primary control                                              | the budget table's row, at 1×          |
| 10    | tap to first visible change: Sing (+), dock tab, On deck key, Try again             | 100 ms at 1×                           |
| 11    | layout shift on cold loads and the phone session                                    | CLS 0                                  |
| 12    | no indicator on screen for under 300 ms; a lost party called lost after 3 s, by 4 s | 300 ms grace; 3-4 s from the first ask |
| 13    | CSS and JS each route ships, gzipped                                                | a ceiling per route, ratchets down     |
| 14    | phone motion, declared duration plus delay                                          | 400 ms (`--motion-slow`)               |
| 15    | TV chrome inside `--tv-safe-x` / `--tv-safe-y` at 1920×1080, empty room and a song  | 0 elements outside                     |

**Times are taken in the page, never in Node.** A tap is `performance.timeOrigin + event.timeStamp` of the real
`pointerdown`; the change is the first DOM mutation inside the control's own region, stamped at the next frame (rAF,
then one `MessageChannel` hop). A Node-side clock would add a CDP round trip that grows with host load. A cold load is
a fresh browser context per rep (empty HTTP cache, only the cookies the row needs), timed from navigation start to the
frame that shows the primary control, and never earlier than first contentful paint.

**A timing claim holds the best of N.** Host load only adds time, so the fastest rep is the product's own cost, while
a regression the product made slows every rep. The median is printed beside it. The `gate-speed` project runs on one
worker after `gate` (`dependencies`), so the timings never race the gate's own workers.

**The 4× rows are reported, never gated.** CDP CPU throttling at 4× on the measured page is the tenets' stand-in for
the slowest phone, but on a shared, loaded box a throttled page swings 2–3× between runs on identical code. The 4×
numbers are printed in the gate output and attached to the run (`speed-*.txt`), and are checked on a quiet machine or
by the reviewer's A/B run (main and branch, same box).

**What counts.**

- _Layout shift:_ every entry, the ones within 500 ms of input included. CLS proper drops those, but tenet 3 is
  "nothing moves that you didn't move", and a tap's own consequence jumping is what it rules out. A navigation starts
  a new record, so the session test reads its state before each `goto`.
- _Indicators:_ the `Spinner` ring, `SkeletonRows`, anything `aria-busy`, and a button or status line whose text is a
  loading word ("Loading…", "Searching…", "Finding the room…", "Joining…"). They are polled every 8 ms beside a
  MutationObserver, because an opacity step fires no mutation. One still on screen when the watch ends is not a flash.
- _Motion:_ every animation and transition `document.getAnimations()` reports, by its declared timing, so a loaded host
  reads the same numbers. Loops (a spinner, a shimmer) are indicators, and the strip's progress fill moves on
  `--motion-tick` by design; neither counts. Nor do the two named phone exceptions, matched by attribute on the
  element or an ancestor: `data-motion-exception="youre-up"` and `"flicker-on"` (any other value still counts).
  `measured-motion.spec.ts` (`gate`) pins that rule and shows Reduce motion stopping motion on new screens, from the OS
  setting or `html[data-motion=reduce]` (`src/lib/design/motion.css`).
- _Bytes:_ each `stylesheet` and `script` response from the server, gzipped in the test, so the number is the build's
  and not the server's choice of encoding. A budget only ratchets down; raising one needs the owner's ruling.
- _TV safe area:_ every visible text-bearing element, image, button and icon under `.tv`. The backdrop, the visualiser
  and the lyric reel are the stage, not chrome; the reel's lines take their margin from their own padding and their
  position is not checked (CLAIM 5 covers their size only). The "no lyrics" status words are chrome and are checked. A
  canary word placed in the band proves the reader catches one.

**Known breaks.** A claim main fails today, by a named cause, is its own test. It runs its setup normally, then calls
`test.fail(true, 'KNOWN BREAK: <cause>, #<issue>')` right before its one assertion, so a broken setup is still red and only
the claim can be the expected failure. Fixing the cause turns it "Expected to fail, but passed"; the fixing PR deletes
the call. Each cause has its own test, so a fix flips only its own. None is open today: #1089 (QR "Finding the
room…"), #1090 (`/queue` "Loading the queue…") and #1092 (the Now card's `arrive`) are fixed and gate as plain tests
named for their issue. The lost party's words are timed in the page from the first `/api/me` ask, 3 s to 4 s plus a
timer's slack: when an `expect` poll finds them is up to a second late, which read as about 5 s (#1093).

## The `world` fixture

`world/fixtures.ts` is the only thing that knows how to make a party happen. It gives a
spec `world.baseURL`, `world.mediaDir`, `world.code`, `world.joinAs(page, name)`, `world.openTv()`
(1920x1080), `world.openPhone(name)` (390x844, joined, its own browser context so its own cookie jar),
`world.awaitDemoTrack(match?)` and `world.core.log()`.

**A core boots PER TEST.** Not per worker, and that is forced rather than chosen: the room code renders
on `/tv` only while the room is EMPTY, and a boot mints exactly one room — so two tests sharing a core
cannot both start from a virgin room, and the second reads a lobby instead of a code.

Both scratch directories are removed in teardown, unconditionally, including when the core crashed.

`test.use({ coreEnv: { … } })` reaches `startCore`'s environment, for a spec whose CONFIGURATION is the
experiment. It is an option fixture rather than something a test body sets, because core boots first.

**A test core has no internet, BY PROXY ONLY.** `startCore` boots core with `OFFLINE_ENV` (`world/core.ts`): every
`HTTP(S)_PROXY` variable points at a dead loopback port, and `NO_PROXY` keeps loopback direct. So the catalog searches,
lyrics lookups and the `yt-dlp` child, which inherits the env, fail at once, as on the hermetic Docker network, and core
still answers on `127.0.0.1`. Without it a GitHub runner's search answered with real catalog rows (#1134). **The limit
(#1405): it stops only clients that honour proxy variables.** Bun's `fetch` does, and so does every network path core
has today. A raw `Bun.connect` or `node:net` socket, a DNS lookup, or a child process that clears its env would reach
the network on a runner that has one; the hermetic network still blocks it locally. A new network client in core either
honours the proxy variables, or adds its own off switch to `OFFLINE_ENV`.

## Shared helpers

Everything a spec drives with lives in `world/`: `fixtures.ts` (above), `selectors.ts` (every hook; see
[below](#why-selectors-are-centralised)), `actors.ts` (route steps such as `openBrowseFromHome`, `openQueue`,
`returnHomeFromBrowse`, `queueReady`, `goOffline`), `workers.ts` (the [fake worker](#the-fake-worker)), `seed.ts` (the
[demo library](#the-demo-library)), `audio.ts` (WAV writer), `autoplay.ts` ([autoplay](#autoplay)),
`chromium.ts` ([discovery](#chromium-discovery)), plus `presence.ts`, `reactions.ts`, `motion.ts` and
`motion-realtime.ts`.

## `world.awaitDemoTrack` exists because the library scan is detached

Core scans `MEDIA_DIR/library` in a boot pass that runs AFTER `/health` answers, spawning one ffmpeg per
file to read a duration. A phone that types before the scan finishes searches an empty index and nothing re-runs
the query, which looks exactly like broken search rather than an early read.

Pass a **bare single token**. `awaitDemoTrack('sweet-caroline')` walks into a real product defect: the
hyphen makes `LocalLibrary.search` build `sweet-caroline*`, FTS5 throws at tokenise time, `safeSearch`
folds the throw to `[]`, and the helper times out blaming the scan. `p12-search` documents that defect.

## Environment failures THROW; they are never skipped

A missing build, a core that will not answer `/health`, a `PW_CHROMIUM` pointing at nothing — all are
errors with the remedy printed. A permanently-skipped test is indistinguishable from the rot it was meant to
catch, so do not reach for `test.skip()` to paper over an environment.

`test.fail()` is the opposite tool and is legitimate: it declares a KNOWN defect, the test still runs,
still fails for the documented reason, and the suite goes red if the behaviour ever changes. **Scope it to one
test** — `test.fail()` at file scope applies to every test in the file.

## Chromium discovery

`world/chromium.ts` honours `PW_CHROMIUM` (validated: a wrong path throws with the path in it), then
falls back to the cache: the build the installed `@playwright/test` pins first, then the NEWEST
`chromium-*` / `chromium_headless_shell-*` build, in both the old `chrome-linux/` and the per-arch
`chrome-linux-arm64/`-style layouts. That fallback is not decoration: Playwright resolves by exact
revision, and a cache holding a different build than the one `@playwright/test` wants fails with
"Executable doesn't exist" while a perfectly good browser sits there. When no cached build launches on the
host (a newer build can need system libraries an old distro lacks), set
`PW_CHROMIUM=/path/to/chrome`, or run the suite in `mcr.microsoft.com/playwright:v<pinned>-noble` (CI does).

A per-file `test.use({ launchOptions })` **REPLACES** the config's rather than merging, so it silently
drops `executablePath`. Repeat `executablePath: resolveChromium()` and spread `BASE_LAUNCH_ARGS`, both from
`world/chromium.ts`.

## Running in Docker

Build the image the probes run in from `docker/playwright.Dockerfile`, the one CI's `probes.yml` builds: the
pinned Playwright base, the Bun core needs and ffmpeg. Rebuild it when either pin moves.

```sh
docker build -t encore-pw:1.56.1 -f docker/playwright.Dockerfile docker/
```

Run Playwright in Docker with `--network encore-hermetic` (made once with
`docker network create --internal encore-hermetic`), never `--network none`. With no network interface,
Chromium reports `navigator.onLine = false` from the start, so `setOffline(true)` fires no `offline` event and
the phone's "Reconnecting…" cue waits out its heartbeat. Take a page offline with `goOffline` (`actors.ts`),
which fails with that remedy instead.

## Keeping core's log

A failed test gets core's whole output as its `core.log` attachment. A passing test can still hide a server
error, such as a 500 on a page it only glanced at, so set `ENCORE_KEEP_CORE_LOG=1` to write every test's log to
`core.log` in its output directory under `tests/playwright/.artifacts/`. It is off by default; then
`grep -rl ' 500 \|Error' tests/playwright/.artifacts/*/core.log` finds the run to read.

## Autoplay

Headless Chromium here cannot be made to refuse autoplay: an unmuted `play()` succeeds from a cold load with no
input; `--autoplay-policy=user-gesture-required`, `=document-user-activation-required` and
`--headless=old` are all ignored; and `navigator.userActivation.hasBeenActive` is already `true` shortly
after load with nothing touching the page. Playwright compounds it — CDP evaluations carry
`userGesture: true`, so merely READING the page grants the frame sticky activation.

So the blocked state is unreachable by configuration, and a spec asserting "the hint appeared" would pass
for the wrong reason forever. `world/autoplay.ts` re-imposes the policy IN-PAGE:
`requireActivationForPlayback(page, { gateAudioContext })` rejects an unmuted `play()` with a real
`NotAllowedError` until a TRUSTED event arrives, and `autoplayIsBlocked(page)` is the premise check to
assert BEFORE asserting the app's reaction. It checks `event.isTrusted`, so a synthetic `el.click()`
unblocks nothing — which is what makes a tap-to-start test mean anything.

It is a stand-in for the one rule the app branches on, not a policy engine. A spec using it asserts that
the APP HANDLES a refusal; it does not assert that this Chromium refuses. Say which you mean.

Never grant `--autoplay-policy=no-user-gesture-required` as a default: a television grants no gesture, so
proving playback with the policy relaxed proves it in an environment the product never ships into.

## Proving audio

Decoded bytes, not `currentTime`. `webkitAudioDecodedByteCount` must CLIMB while the UI claims to be playing,
sampled ~1.5s apart. That dwell is a MEASUREMENT INTERVAL, not a workaround for missing auto-waiting — decoded
bytes are a rate. The distinction is the FLAC-in-a-`<video>` defect: valid file, element "playing", zero
decoded bytes, silent room. A run that never managed to evaluate the claim must FAIL, not pass.

The fixture audio is EMITTED, not encoded — `world/audio.ts` writes 16-bit PCM WAV by hand, because a box
may have a decode-only ffmpeg and no flac/sox/lame, and a RIFF header is 44 documented bytes.

## Why selectors are centralised

`world/selectors.ts` is the one declaration of every hook a spec drives. No spec may spell a selector for
itself: a hand-written one rots in silence.

### Anchor discipline

Anchor on the contract the app owes a user (`aria-label`, `data-testid`, a vendored primitive's own
`data-slot`) rather than on styling; a presentational class is the weakest handle and is the one that rots.
Nothing verifies a selector against the source it should resolve in, so a rotted selector shows up only when a
spec opens the page and times out.

The retired-ids list at the top of `selectors.ts` warns rather than enforces. Its point is durable: a revived
name gets pointed at a class that has come BACK on another surface, so it resolves — against the wrong thing,
silently.

## Presence is a claim, so pick the right element to wait on

In the bottom chrome:

- `SEL.dock` (`.dock`) is attached on EVERY phone surface for a joined singer, and on none before the
  join. That is what post-join readiness waits on — `world/fixtures.ts`, `world/actors.ts`, the measured
  gates and `preflight-reset-audit` all key on it.
- `SEL.npStrip` (`.dock .strip`) renders with the dock. Its transport (`SEL.npTransport`, `SEL.npPlayPause`)
  renders only when a song is on or the queue is non-empty (`live` in `src/lib/ui/NowPlayingStrip.svelte`); an
  idle room shows `SEL.npStripIdle` ("Nothing playing") and **no transport — that absence is the contract**. A
  spec whose subject is the transport has to queue something first; `measured-dock.spec.ts` measures both
  states.
- The same shape applies to `SEL.queueNowCard` (`.now`) on /queue and to `SEL.libraryReady` on /library:
  each renders on one arm of a branch, so a spec either asserts the arm it drove into or waits on a union.

The rule: wait on the element that is unconditional for the state you have actually reached, and assert
on the conditional one.

## Gestures

A synthetic `el.click()` is an UNTRUSTED event and grants no user activation, so it can neither unblock
autoplay nor resume an `AudioContext`. Use real Playwright input. For a drag, use `page.mouse` with
stepped moves — a handler reading pointer deltas needs real events.

## The fake worker

`world/workers.ts`: `startFakeWorker(world, opts)` connects over the worker protocol, claims
`fetch`/`stems`/`align` jobs and publishes real audio; `startObservingWorker` claims nothing, so a spec
can READ the params core dispatches without completing the job. It runs in-process, which buys typed
fault options instead of env strings and the assign record directly readable. By default it advertises a full
worker, `['fetch:ytdlp', 'stems', 'align']`, so the room's `canMake` and `canFetch` are both true; a spec that
wants an uploads-only box passes `capabilities: ['stems', 'align']`.

### Fault injection

Typed options: `silentInstrumental`, `silentVocals`, `skipWrite`, `noProfile`, `fail`, `slowMs`, `noVocals`,
`guideMix`. Each reaches a specific real state. Two to know: `noVocals` is a real state rather than a fault (a
worker that could not encode vocals reports none and the song stays playable), and `guideMix` is the ONLY way to
reach the ENABLED arm of the guiding-track slider.

## Behaviour suites

The redesign's flows (05 §4.3, QA-10) run in the `flow` project from `world/flow-room.ts`. Its `room` fixture boots
core with `ENCORE_FIXTURES=1` and `ENCORE_PREVIEW_UI=1`. `room.open(at, { guest, host, tv })` joins a guest phone
and a host phone and seats a TV, each on its own context, opens each at its path with `?at=<moment>`, then loads
the moment through `POST /api/dev/fixture` and waits until every socket holds it; `room.load()` loads the next one.
`expectScreen(page, 'G-06')` asserts the screen a flow diagram names: `[data-screen="<id>"]`, or today's stand-in
for an id whose screen has not switched yet. `specs/flow/harness.spec.ts` is the sample: two phones and a TV at
`?at=arrive`.

It needs a build with the fixture door, `ENCORE_FIXTURES=1 bun run build`; on a default build the load answers 404
and the spec says so. A socket that connects after a load is sent the real room, so open the surfaces first.

### Screen coverage

`bun scripts/screen-coverage.mjs <report.json>...` (QA-17, 05 §4.6) reads Playwright JSON reports of the `parity`
and `flow` projects. Setting `PLAYWRIGHT_JSON_OUTPUT_NAME=<file>` adds the JSON reporter to a run
(`playwright.config.ts`). For each surface it prints how many of the 107 P0 + P1 screens have a passing parity test
and a passing behaviour path, then lists the missing ones by ID. A-25 TV extras sits outside the 107, so it has its
own row, behaviour path only.

- **Parity:** the `app …` side of one of the screen's pairs passed, and no side of any pair failed.
- **Behaviour:** a test that called `expectScreen` for the screen (its `flow-screen` annotation) passed, and none
  failed.
- A flaky result fails the screen, as a failure does. A skipped one counts for nothing.

The nightly job runs it after the `parity` and `flow` projects and writes its table to the job summary. Pull
requests don't run it.

The 107 screens are `tests/parity/screens.json`, generated from the pinned handoff's `docs/screens.md` with
`--screens <EncoreUI-Assets checkout>`.

## The TV harness

Two projects prove the TV's numbers on a desktop Chromium at 960 × 540, DPR 2, by script (ENC-TVP-001). No TV
hardware is involved.

- **`tv`** (`specs/tv/`): fit, budget and paint guards, with reduced motion.
- **`tv-perf`** (`specs/tv-perf/*.perf.ts`, one worker): throttled traces. Every spec loops over `TV_RATES` (6× and
  4× CPU), and both must pass; a unit test checks every spec does.

The helpers are in `world/tv.ts`. Each returns its failures as readable lines, and each is proved against a fixture
page that passes it and one that fails it (`world/tv-fixture-page.ts`).

- **`tvQuality`** fails on `quality(page)`'s errors and clipped text, plus overflow, text outside the 48/27 px safe
  frame, text overlapping more than 8 px, and type under 20 px (24 px for `data-tv-text="body"`).
- **`tvBudget`** fails on DOM over 800 or the screen's row; more than 4 promoted layers (CDP `LayerTree`, sampled at
  each tree change) or the row; more running animations than the row; and any animation of a property other than
  transform and opacity. Chrome's document layers (root, viewport, root scroller) are the page root and don't
  count, and neither does a scroller's container layer (`OverflowScrolling`), so an inner scroller counts once, as
  its scrolled contents. The message lists each counted layer's size and compositing reasons.
- **`tvPerf`** fails on long tasks over 50 ms, frame gaps over 50 ms, a median under 60 fps or p5 under 55, and
  Layout or style recalc inside `requestAnimationFrame`. On failure it attaches `trace.json` and `frames.json`. Two
  rules (the ruling on #3012, `world/tv-perf-rules.ts`):
  - A gap is over 50 to the whole millisecond, so a gap of exactly 50 ms passes: three 60 Hz frames, read a hair over
    by rAF jitter.
  - A long task whose traced work (script, style, layout, paint) totals under `hostPauseWorkMs` (5 ms) is the host
    pausing the page, not the page's work. It doesn't fail, and neither does a frame gap inside it. It is reported as a
    `tv-perf host pause` annotation on the test and in the log.
- **`tvBudget`** counts a lyric row's clip-and-mirror wipe pair (`.ly-wipe` and its `.ly-fill`) as one layer and one
  running animation (TVS-28a).
- **`tvDamage`** fails on a paint outside the `[data-damage-exempt]` boxes between `ly:line` marks, an exempt box over
  its rate cap, and Layout or style recalc more than a frame from a line change. It attaches `damage.json` (px² per
  frame, by layer). The 300 ms at each end of the trace is left out, because starting and stopping the trace restyle
  the page.
- **`paintGuards`** fails on TV-75 (a text stroke together with a text shadow) and TV-76 (a transition of `all`, or
  of anything but transform and opacity).

The screens themselves are listed in `world/tv-screens.ts`. Each T- screen task adds its states there, and the
screen specs run every state over `tvRuns(screen)`: host × font scale, plus every crowd moment for a state that names
none.

### The budgets file and the tv-perf job

Every TV budget is one row of `core/tv-budgets.json` (ENC-TVP-012): each 04 §8 row, grouped by the leg that proves it,
and the §8.1 table under `screens`. The legs read it: `world/tv-budgets.ts` for the Playwright helpers and screen rows
(`TV_BUDGET` and `screenBudget('T-04')`), and `scripts/tv-bundle.mjs` for the bundle sizes and the glow atlas. A row
whose leg isn't built yet carries `pending` with its issue, and `screensPending` names one for a §8.1 column no leg
checks yet (`rafUsers`, #2147). `tests/unit/scripts/tv-budgets.test.ts` fails if a leg
carries its own copy of a number. A TV extra's allowance is its catalogue entry (`TV_EXTRA_DEFS`), not this file.
`.github/CODEOWNERS` names the owner for the file.

Which legs block a PR:

- **In `core-gate`** (deterministic): `tv-bundle` (sizes, atlas, phone-only denylist; the sizes count the root error
  page, which the client loads on every route, and the chunks `/tv` imports lazily, all but a TV extra's) and
  `css-baseline --css111`
  (Chrome 111, and the TV denylist over the new TV's CSS; the old `/tv`'s CSS and linear or conic gradients print
  only).
- **`tv-perf`** (`bun run tv:perf`, the `tv-perf` project on the `ENCORE_FIXTURES=1` build): its own CI job on PRs that
  touch the TV, on every push to main and nightly, which keeps `tv-perf.json` (the Playwright JSON report) as an
  artifact. It isn't in `core-gate`: runner timing is noisy, so it reports without blocking until a week of nights
  shows it stable and the owner makes it required. The `tv` project runs in `core-fuzz`.

A seeded regression proves each leg bites: the bundle legs in `tv-bundle.test.ts` (a copy of the file with one number
tightened), the denylist in `css-baseline.test.ts`, and the timing helpers against their failing fixture pages in
`specs/tv-perf/harness.perf.ts`.

### TV extras: their traces and graduation

Every extra with a render path in `src/lib/tv/extras-load.ts` has its own trace, `specs/tv-perf/extras/<key>.perf.ts`
(ENC-TVX-004, TV-67, QA-21). It opens the TV with `extras=<key>`, runs at both `TV_RATES`, and runs on every screen
04 §8.1 lists the extra for (`extrasOn` in `tv-budgets.json`), against the screen's row plus the extra's
`TvExtraDef.budget`. `tests/unit/playwright/tv-extras-perf.test.ts` fails on a missing one and names it. It also
checks that no trace can relax a base budget: the helpers' options only add an extra's allowance, and the base trace
(`t04.perf.ts`) stays. A listed extra with no render path is exempt by name in that test until the PR that adds its
render path, which must add its trace too.

An extra **graduates** (on by default) in a PR that adds `{ default: true }` to its row in `server/tv-extras.ts` and
changes nothing else. The `extras-graduation` job, in `core-gate` on PRs that touch the catalogue, runs
`scripts/extras-graduation.mjs`. It refuses the PR unless the extra's trace passed at 6× and 4× on each of the last 3
nightly runs on main that kept a `tv-perf` artifact, and names the run, the rate and the failing metric when one
didn't. It loads the PR's catalogue, and fails when the extras that are on aren't exactly the rows that say
`default: true` (a default turned on in the shared row helper, say). It fails closed when it can't load the catalogue
or read the runs. `tests/unit/scripts/extras-graduation.test.ts` seeds each failure.

On a busy shared host the timing helpers can catch someone else's load. If a long task shows up on the idle fixture,
check `uptime` before reading it as a regression.

## Fuzzing the room

`specs/flow/fuzz.spec.ts` is a seeded-PRNG loop, not a scenario: it re-evaluates six invariants after
EVERY input, because the real defects lived in the ADJACENCY of inputs no curated sequence covers. One
long test per seed, deliberately — a `test()` per input would reboot a core per input and destroy that adjacency.

Which seeds run: `FUZZ_SEED` replays that one seed, input for input. Without it, the run replays every seed in
`specs/flow/fuzz-seeds.ts` (seeds that once broke an invariant; `open: true` rows are known bugs held by
`test.fail` for the named invariant only), so a CI run is the same run every time. `FUZZ_RANDOM=1` draws a fresh
seed, which is what the nightly job does. The seed is printed at the start, in the summary and in every
violation, as a replay line to paste into `fuzz-seeds.ts`. `FUZZ_INPUTS` sets the length. The catalogue is
sorted by id before anything picks from it, because `/api/library` ordering varies and two runs of one seed
otherwise diverge on which song.

### The fuzz invariants

|     | Holds that                                                                                           |
| --- | ---------------------------------------------------------------------------------------------------- |
| I1  | `currentTime` is monotonic within a song; it may fall only across a seek, restart or entry change    |
| I2  | exactly one queue entry is `playing` — not zero while the TV renders a song, not two                 |
| I3  | the TV's RENDERED now-playing equals the SERVER's `currentEntryId`, read off the server's own socket |
| I4  | the lyrics active index is consistent with `currentTime` — the active line's window contains it      |
| I5  | no entry is both `playing` and waiting, and the phones' rendered rotation agrees with the server     |
| I6  | decoded bytes CLIMB whenever the UI claims to be playing                                             |

I2/I3/I5 are cross-surface and therefore asynchronous by design, so they are retried against FRESH
snapshots until they hold or the budget expires; I1/I4/I6 are single-surface and read once. Do not make
them all polls (that hides real violations) or all single reads (that manufactures false ones).

I6 cannot be dropped or weakened, and a run that never evaluated it FAILS rather than passing quietly.

### Known gaps in the driver

- The fuzz driver clamps `key` to ±9 where the server clamps to ±7 (`MAX_KEY_SHIFT`).
- `guide` inputs are a server-side no-op unless `guideMixRef` exists, and the default fake worker publishes no
  guide mix — so they never reach the enabled arm. `guideMix: true` is the lever.

### Count rotation rows on /queue

Discover (`/`) and Search render no `.qrow`; the rotation is `/queue`. A phone left on Discover or in search
reads ZERO rows while the server's waiting set grows, which manufactures a false I5 or a presence check that
can never pass. The fuzz driver returns each phone to `/queue` after an add (`restOnQueue`) for this reason.

## Load sensitivity

The audio specs are the load-sensitive ones: `p3-key-shift` can fail when run after `p1`/`p2` in the same
browser or at `--workers=3`, with `analyser tap: {"ok":false, "why":"no-gain"}` — the pitch graph not finishing
its build. Run the audio partition at `--workers=1`, and treat a `no-gain` failure as unattributed rather than as
a product claim until that is understood.

The demo songs last 8 s. A spec that checks a lot while one song is current pauses the room first, or on a slow
runner the song ends by itself and the next step acts on the wrong song. A spec that skips on a phone whose strip
just changed waits out `SETTLE_MS` (`$lib/transport-target`) first, because the phone drops that tap on purpose
(one skip per tap). `reaction-row-return.spec.ts` does both.

Concurrent runs must not share `outputDir` (`tests/playwright/.artifacts`): Playwright WIPES it at startup, so
two runs corrupt each other's traces. Pass `--output=` when running alongside something else.

## The demo library

`world/seed.ts` owns the demo fixture: four filenames, their tone, and the writer that puts them under
`MEDIA_DIR/library` as real 8-second WAV tones (by way of `world/audio.ts`). The `world` fixture calls it
before core boots, because indexing the library is a boot pass and a file written afterwards is not in it. Core
reads a duration with ffmpeg before indexing a library file and **skips** any file it cannot measure, because a
track indexed at `durationSec: 0` is one the wait estimate reports as instant.

**FOUR is a ceiling on what this suite can observe, not just a count.** Artist and tag facets sit outside it
and are proved in the unit suite instead: `trackNameFromFile` reads an artist only off the `Artist - Title.ext`
form, and every fixture filename is kebab-case, so there is no artist and no tag to find — `p12-search`
documents the same gap for its own artist-facet sections, and `p17-library-page` asserts the chip rows ABSENT
because that is the honest observable.

The filename is the only metadata a library track has — `trackNameFromFile` splits `Artist - Title.ext`
on a spaced hyphen and treats anything else as all-title. The fixture keeps kebab-case names so specs can
match a stable substring (`sourceRef.includes('sweet-caroline')`) — but pass `awaitDemoTrack` a bare
token, not a hyphenated one, for the FTS5 reason above.

`/harness` and `/harness/phone` are opt-in, behind `ENCORE_DEV_HARNESS=1` (`src/lib/server/dev-harness.ts`):
they are unauthenticated pages that mint queue commands, so they are a tool you ask for rather than a surface
that is simply there.

### Fixture moments (D-32)

`POST /api/dev/fixture { at, state?, overrides? }` and `?at=<moment>&state=<names>&<override>=<value>` on any page load
a party.js moment from `tests/fixtures/party/` into an in-memory room and send its snapshot to every socket. The
names it accepts are in `src/lib/server/dev/fixture-registry.ts`; anything else is `400 bad_request`. It needs three
things: a build made with `ENCORE_FIXTURES=1 bun run build` (or `vite dev`), `ENCORE_FIXTURES=1` when the server
runs, and a loopback caller using a loopback host name (`localhost`, `127.x`, `[::1]`). Otherwise the endpoint
answers 404, or 403 from another address or host name. The default build doesn't contain it, and CI fails if
`build/` holds `/api/dev/` or `handleFixture`.

While a room is served, its joined phone's library reads are the prototype's (#3020, `dev/fixture-library.ts`): G-07's
See all (`/api/room/shelves/<id>`), G-06's search and G-11's surprise answer from `tests/fixtures/party/library.json`
(every party.js song with its state at each moment, made by the same script) and client/app.js's online hits and
client/data.js's lists. Its room has the prototype's screens: the living room TV in sync and the kitchen tablet 0.8 s
behind on the Up next board.

Each socket hears the moment as its channel reads it: a phone the `RoomSnapshot`, a TV the `TvSnapshot` the hub builds
from it (`app.publishFixture`, `ws/room.ts`). `/tv?ui=next&at=...` paints that `TvSnapshot` first, with the fixture's
epoch and rev. The real room's next delta makes every socket resync: a phone then holds the real room again, and a TV
is sent the loaded fixture again, so a T- screen stays on it. T-01's states are `T-01/joined` (Theo comes in, the newest here;
where he is here already, the moment's newest, and each repeat a guest), `T-01/waiting` (the box still starting,
scene `waiting`), `T-01/expired` (a new code, REED17, with the prototype's FERN17 as the expired `previousCode`) and
`T-01/full` (the room at its cap). Joined and expired are changes the TV sees while T-01 is up, so a spec loads `T-01`
first; `people=7` is theo's room the moment before Sam, its newest, came in.
T-11's is `T-11`: the night so far was just asked for between songs (started, nothing on stage), so the scene is
`so-far` for the server's 10 s over the moment's own recap (at `doors`, nothing sung yet).
T-15's is the `screen=removed|too-many` override: this screen shut out, whatever the scene; removed by the host, else
Sam; or too many, over the prototype's cap of 3 whatever `ENCORE_MAX_SCREENS` is. A too-many screen closes its socket
once told, so a spec that needs another state after it opens a new page.
TV extras take `extras=<key,key>|all|none` (D-48), the map the fixture's TV gets, never the box's switches. A fixture
room keeps its own settings, so `behind=beat|one|viz` sets its Behind the lyrics (D-44): with
`extras=beat-visualizer&behind=viz`, T-04's band is the live canvas (`specs/tv/beat-visualizer.spec.ts`, and its
traces in `specs/tv-perf/extras/beat-visualizer.perf.ts`, base + the extra's `TvExtraDef.budget`). Both overrides are
read by the fixture door only (`ENCORE_FIXTURES=1`, loopback).
T-08's is `T-08`: a test sound waiting for its answer, nothing on stage, so the scene is `test`.
T-06's are `T-06/skipped` and `T-06/failed`: T-02 just after a skip by someone here, or a song that couldn't play
(party.js's failing turn, as T-05's), with that band's notice sent to the TV for its 5 s from the load. The skip and
the TV's paused frames (`T-04/paused`, `T-06/paused`) name tv.js `actor('sam')`: Sam when he is here, else the newest
person here who isn't on stage or next; the phone's `paused` keeps Alex. At a moment with nobody on stage (`late`),
those paused frames borrow Theo's Mr Brightside, as tv.js does.
T-09's are `T-09/warmup`, `T-09/peak` and `T-09/late`: the room just changed to that phase between songs (started,
nothing on stage), so the scene is `phase` for the server's 8 s from the load.
T-10's are `T-10` and `T-10/long`: a crate was just featured between songs (Belters, or a 24-character name), with
party.js's first 3 Belters songs at every moment and picked by Alex when Alex is here, so the scene is `featured` for
the server's 10 s.
T-12's are `T-12` (the night ended at the load, so the reel starts then), `T-12/end` (ten minutes ago, on its last card)
and `T-12/private` (at `finale`, Priya opted out of being named). The override `card=k` (1 to 6) ends the night
k − 1 cards and half a second before the load, so the reel shows card k.
T-03's are `T-03`, `T-03/duet`, `T-03/room` and `T-03/last`: a turn on stage in its intro, whose countdown ends 5 s
from the load (FRONTEND.md "T-03 Singer intro" names whose turn each one is).
While any room is served, a joined phone's `GET /api/me/playlists`, `/api/me/playlists/{id}`, `/api/room/crates` and
`/api/room/crates/{id}` answer the prototype's three playlists and the host's four crates (`dev/fixture-lists.ts`,
#3021), each song in its state at that moment and the crate whose phase is the room's featured, from a loopback caller
only; an unknown id is 404, and a room that holds loads leaves them to the routes' hold. Every write goes to the real
routes. The songs and crates are `tests/fixtures/party/lists/catalogue.json`, which `scripts/fixtures-from-party.mjs` writes.
The `savefail=1` override (C-02 §2) makes every `PUT /api/room/settings` a retryable `500 internal` while that room is
served, so a Room settings page shows Couldn't save; loading another room ends it.
While any room is served, a joined phone's `GET /api/me/nights` and `/api/me/nights/{id}` answer the prototype's three
kept nights (`dev/fixture-nights.ts`, G-33 and G-34; an unknown id is 404), and `/api/me/nights/tonight` the served
room's own recap and `me`'s songs, oldest first, from a loopback caller only; a room that holds loads leaves them to
the route's hold. `keep` and every write go to the real routes.
C-10's Only you is `people-empty` (this phone alone in the room). G-20's Mine is `mine-seed` with `/line?view=mine`:
after this phone's first pick (Valerie, when it has none, as at `arrive`) come Total Eclipse of the Heart and
Superstition in later rounds, with no place and the server's minutes (D-25), and Zombie (couldn't be got ready), as
the prototype's `#now/songs` seeds them. Their parity pairs use them (#2840). Three states open UI on
load in a fixture build and leave the room as it is: `take-host` (C-22's Take host? over the page; with `host=alex`,
someone else is host), `join-colour` (G-01's colour view, named Sam) and `confirm-endsong` (G-24's End song confirm,
with `singing`).
While a room is served, `GET /api/join/{its code}` answers that room's preview (`dev/fixture-join.ts`, G-01): its
name, who is here and who is singing, not counting the prototype's own phone (Sam), for a loopback caller only.
`join-full` (S-11) makes that preview say full and `POST /api/join` a `409 room_full` with the cap. The parity pairs
open `/join…` routes with no joined phone, since AR-31 sends a joined one home.

Never run a fixtures build behind a reverse proxy or with `ADDRESS_HEADER` set: there every caller can look like
loopback, so anyone on the network could load a fixture.
