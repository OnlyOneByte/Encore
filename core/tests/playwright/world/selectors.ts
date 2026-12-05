// THE SELECTOR CONTRACT. One name per thing a spec addresses, so a renamed class is one edit here and not a
// hunt through 40 drivers. See docs/E2E.md#why-selectors-are-centralised and #anchor-discipline.
//
// Ported from tests/e2e/contract.ts. The `HOOKS` anchor registry did NOT come with it: its only consumer was
// tests/guards/hygiene/contract.test.ts, which verified each selector against the source file it was supposed
// to resolve against. That guard is gone, so the registry had no verifier left — and an unverified record of
// where a selector "should" resolve is worse than none, because it reads as a guarantee.

/*
 * RETIRED IDS AND VALUES. contract.test.ts used to red on any of these; it is deleted, so this list now
 * warns rather than enforces. Kept because the reason is durable: a revived name gets pointed at a class
 * that has come BACK on another surface, so it resolves — against the wrong thing, silently.
 *   `.hero`, `.hero .song`, `.tools-toggle`, `.tools-peek`  — the drawer replaced the hero and its
 *     disclosure; `.hero` still RESOLVES, but only against TV markup, which is why the ban is by value.
 *   `SEL.play` — it named an `aria-label="play/pause"` nothing carries, so it would resolve against
 *     nothing while reading as though the old flow worked. The whole transport is in the bottom chrome.
 *   THE WHOLE NOW-PLAYING SHEET, banned BY VALUE, which matters more here than anywhere else above:
 *     `.band`, `.band-slot`, `.band .title`, `.disc`, `.meta-btn`, `.np-drawer`,
 *     `[data-slot='drawer-handle']`, `.np-fit`, `.more-slot a`, `.tools-body`, `.tools-note`,
 *     `.seekrow .time`, `.seekrow .track > i`, `.key-cell button`, `.key .lab`, and the hooks
 *     `bandExpand` / `bandExpandWired` / `drawerHandleOnly`. NowPlayingStrip.svelte reuses `.strip`, `.tp`,
 *     `.btn`, `.meta` and `.dot` from the old band's inner markup, so a revived `.band .title` reads as
 *     "absent" (safe) while a revived bare `.strip` RESOLVES — against the TV lobby's roster or the new
 *     chrome, depending on the surface. The successors are the `.dock`-scoped keys below.
 *   no HOOK may name NowPlayingHero.svelte — the component is deleted.
 *   `swatch(name)`, `hueSlider` — ColourPicker is deleted, so the eight-preset swatches and the hue rail they
 *     named exist nowhere. `hueSlider` is the dangerous one to revive: `input[type="range"]` now resolves ONLY
 *     against /settings' sliders, which are a different control, so a revived key would pass against the wrong
 *     element. The identity control is C7's SlotPicker, on G-01 and G-30 (the old You page's ring is deleted).
 *   `colourRing`, `colourChange`, `joinCard`, `joinHead`, `joinCta` — the old join (JoinLanding) is deleted
 *     (ENC-JOIN-090). G-01 to G-03 have the keys under `join` below.
 *   `settingsTab(id)`, value `#tab-<id>` — the in-page settings tablist is gone (three scopes, three routes), so
 *     nothing in the app carries that id. SAFE TO REVIVE ONLY IN THE SENSE THAT IT RESOLVES AGAINST NOTHING, which
 *     is still a spec that waits forever on a page that is fine; the successor is a navigation to `/settings`,
 *     or `/settings/server` followed by a wait on `SEL.setting(<a control on it>)`.
 *   key `librarySeeAll`, value `.showall-row a[href="/library"]` — it named the labelled door under the home
 *     SHELF. /library is a redirect to Songs now (#1475): nothing links there.
 *   `tabBar`, `tab`, `tabCurrent` (`.tabs …`), `libraryLink`, `libraryFilter`, `clearLibraryFilter` — the tab bar and
 *     the Library tab's own filter are gone (#1475). Songs' chips are `shelfChip`; /queue's way back is `backToSongs`.
 */

export const SEL = {
	// join: G-01 to G-03 (ENC-JOIN-090; the old JoinLanding's keys went with it, see docs/FRONTEND.md#join)
	/** G-01's name field at `/join/{code}`. */
	nameInput: '#join-name',
	/** The join's one go button by its accessible name: G-01's I'm in, or G-03's Start singing (`join.*.cta`). */
	submit: /^(I'm in|Start singing)$/,
	/** A plate the join leaves: G-01's name clash ("Is that you?") or a refused join on G-01 or G-03. */
	joinError: '[data-region="moment"] [data-plate]',
	/** Any of the join's own screens: the code (G-02), the name (G-01) or Welcome back (G-03). */
	joinColumn: '[data-screen="G-01"], [data-screen="G-02"], [data-screen="G-03"]',
	/** G-03 Welcome back by its screen, not its words: its "Welcome back to {party}" lead shows only for a named party. */
	welcomeBack: '[data-screen="G-03"]',
	/** G-02's six code boxes at `/join`. */
	codeBoxes: '[data-screen="G-02"] input',

	// phone remote
	/* ── the bottom chrome (+layout.svelte → NowPlayingStrip.svelte) ───────────────────────
	   ONE key for the readiness anchor AND the row `--dock-h` is bound from, where there used to be two
	   (`homeReady: '.band'`, `dockRow: '.band-slot'`): after the rebuild they are the same element, and two
	   names for one thing in a contract whose purpose is one-name-per-thing is a lie waiting to rot.
	   THE `np*` KEYS ARE ALL SCOPED UNDER `.dock`, and that is correctness rather than tidiness: the strip reuses
	   the old band's inner class names, and `.strip` / `.strip .person` are ALREADY taken further down by the
	   TV lobby's roster. An unscoped `npStrip: '.strip'` would resolve against the wrong element on /tv. */
	/** The post-join readiness signal — but chrome on EVERY phone surface, so a caller that also needs "and
	 *  on home" must pair it with `location.pathname === '/'`. Absent on the join screen (the layout gates the
	 *  dock on a joined singer, or a pending tab that can't reach the room, #1637), which is what makes it a join
	 *  signal once the link has answered, and SOUNDER than the `.band` it replaced
	 *  because it does not depend on a song existing.
	 *  IT CARRIES NO BORDER AND NO PADDING, so its `clientHeight` and its `getBoundingClientRect().height` agree
	 *  and either may be compared to `--dock-h` (its one padding is the home-indicator inset, 0 headless). ONE
	 *  HEIGHT since proposal 13, the strip's since the tab bar went (#1475), in every room state.
	 *  It mounts after the room's first sync, whole, so it is a sounder join signal than before, not a weaker one. */
	dock: '.dock',
	/** The tab's grey rows while the link has no answer from /api/me yet (`RoomPending.svelte`). */
	roomPending: '[data-room-pending]',
	/** NO TAB BAR since #1475: Songs is `/`, the Queue is the dock's sheet, and /queue's header goes back to Songs. */
	backToSongs: 'a[aria-label="Back to Songs"]',
	/** THE STRIP RENDERS ON EVERY JOINED PHONE SURFACE (proposal 13). An idle room reads `npStripIdle` and has NO
	 *  transport: the old band put a disabled Play, the brightest thing on screen, beside that copy. */
	npStrip: '.dock .strip',
	/** "Nothing playing": nothing current and nothing queued. */
	npStripIdle: '.dock .strip .idle',
	/** "Reconnecting…", in the title slot while the link is down. */
	npStripOffline: '.dock .strip .offline',
	/** "What is playing", present with no gesture — and a PLAYING entry renders no `.qrow` at all, so this is
	 *  the only place on the phone the current title is spelled outside /queue. Rendered only on the `hasSong`
	 *  branch: with a queue but nothing playing the strip shows `npStripWho` alone. */
	// Or, on the switched pages (#2007), the Now bar's "Singer · Song" line; the old dock is left on /queue only (#2821).
	// The singer's own phone shows its song on `/turn`: G-24's You're up and Singing (never the after-song screen's).
	npStripTitle:
		'.dock .strip .song, [data-region="nowbar"] .pill:has(.av:not(.off)) .l1, :is([data-turn-screen="up"], [data-turn-screen="partner"], [data-turn-screen="singing"]) [data-region="turn-song"]',
	/** The Cheer key, first in the transport. Always in its slot while a song is on; `.resting` (hidden and inert)
	 *  on the singer's own phone and with reactions off. */
	npCheerKey: '.dock .strip .cheer-key',
	/** The cheer tray: the strip's own row, swapped in by the Cheer key. Four reactions and ✕. */
	npCheers: '.dock .cheers',
	npCheer: '.dock .cheers .cheer',
	npCheersClose: '.dock .cheers .close',
	/** The singer's name, on the `hasSong` branch. */
	// The Now bar's line only with a song on (its avatar is `.off` without one), as the strip's title rendered only then.
	npStripWho: '.dock .strip .who, [data-region="nowbar"] .pill:has(.av:not(.off)) .l1',
	/** With a queue but nothing playing: "Ready when you are", "Making karaoke…", or why no karaoke is coming. */
	npStripStatus: '.dock .strip .status',
	/** THE TRANSPORT IS IN THE QUEUE SHEET'S HEAD since #1475 (`transportTap` in actors.ts opens it), and on your own
	 *  song in your card on /queue (#1558), its middle key. With nothing playing, the only Play is the strip's. */
	npPlayPause: '.now-tp .tp-btn.primary, .dock .strip .btn.play, .deck.up [aria-label="Playback"] > :nth-child(2)',
	/** THREE buttons, in source order: restart, play/pause, skip. */
	npTransport: '.now-tp .tp-btn',
	/** "Ready when you are" with nothing playing: the strip's one transport key, in the Cheer key's slot. */
	npStripPlay: '.dock .strip .btn.play',
	/** What the dock must never carry again: pause, restart or skip in the strip. The heart saves a song; it is not one. */
	dockTransport: '.dock .strip .tp .btn:not(.cheer-key, .play, .heart)',
	/** The now-line with something in the rotation: who is singing, or what the queue waits on. */
	npStripLive: '.dock .strip .who, .dock .strip .status',
	/** The whole metadata block is the link to /queue, so the target is the width the transport leaves. */
	npStripLink: '.dock .strip a[href="/queue"]',
	/** The Queue sheet's handle is the dock's card (#1558): a tap on its now-line, which carries `aria-expanded`, or a
	 *  swipe up anywhere on the card opens the sheet. */
	sheetKey: '.dock .strip a.meta',
	/** The Queue sheet: its head (what is playing, clock, transport), then the Queue. */
	queueSheet: '#queue-sheet',
	/* ── /queue ───────────────────────────────────────────────────────────────
	   YOUR card, then the list. No Now row since #1475: the dock and its sheet say what is playing. */
	/** The now-playing head in the Queue sheet: song, singer, clock and transport. Rendered only with a current entry. */
	queueNowCard: '#queue-sheet .head',
	/** YOUR card: "You're next" while the song before yours plays, then "You're up" (`.deck.up`) while yours does,
	 *  one element. The singer's key and guide live here, never on the Now row. */
	queueMyCard: '.deck',
	/** Guide as Off / Low / Full (GuideSegments). */
	guideSegments: '[role="radiogroup"]',
	/** The clock, in the Queue sheet's head: `openSheet` (actors.ts) first. */
	queueElapsed: '#queue-sheet .clock .elapsed',
	queueRemain: '#queue-sheet .clock .remain',
	/** The remove button on a QueueRow or ProcessingCard, by test id: its accessible name carries the song title
	 *  (`removeTurnName`), so it is no longer one string. The only way to drive the dock from the
	 *  strip-PRESENT state back to ABSENT, which is half of the measured gate's cross-state claim: measured exactly
	 *  one on /queue with one entry, and clicking it drops --dock-h from 91px to 46px at 390x844. */
	queueRemove: '[data-testid="queue-remove"]',
	/** The drag handle, by the `data-grip` attribute the route publishes the ENTRY ID into — the same attribute
	 *  `focusGrip` re-finds a moved row by, so it is a contract and not a convenience. BOTH row kinds carry it:
	 *  the cooking card went without one for the whole life of the three-tab rebuild (the route passed
	 *  `reorderable`, which is not the handle's gate), so a count scoped under `.proc` is the claim. */
	queueGrip: '[data-grip]',
	/** The route's ONE polite region, shared by the queue's own news and the reorder results. Read for its TEXT:
	 *  it is empty on a cold load by design — the first synced list is a baseline, not news. */
	queueLive: '.sr-live',
	/** The measured gate reads its padding-bottom to prove the docked row is RESERVED, not overlapping. */
	mainColumn: 'main',
	/** GuidingTrack's root. `.gt.disabled` is the unavailable state, and it dims BY TOKEN — the component's own
	 *  rule moves `.gt-val`'s colour to `--ink-dim` and declares no opacity at all, which is FRONTEND.md's rule
	 *  about never flattening a subtree that holds text. This key named an opacity that is not there. */
	guidingTrackRoot: '.gt',
	guideReadout: '.gt-val',
	/** By shadcn's own `data-slot`, which survives a re-vendor. NOT `input[type="range"]` — see `hueSlider`. */
	slider: "[data-slot='slider']",
	/** The `<a>` PageHeader renders inside `.back-slot`: wrapper plus tag, because a `<Button href>`'s classes
	 *  can be re-vendored. `clearSearch` is a different act. */
	backToQueue: '.back-slot a',
	/* ── Home and search (G-05, G-06), since G-05's switch: Discover is `/` and the song search is `/search` ── */
	/** G-05 Discover's page, home for a joined phone. */
	discover: '[data-region="discover"]',
	/** Discover's search field, which is a door: a link to `/search` that looks like the field (C5). */
	searchDoor: '[data-region="discover-pin"] a.door',
	/** G-06's search field, on `/search`. */
	search: '[data-region="search-bar"] input',
	/** G-06's Back, "Back to Discover". */
	searchBack: '[data-region="search-bar"] button[aria-label="Back to Discover"]',
	/** A song card, anywhere: C2's row or tile (`data-song-id` names the song). */
	songCard: '[data-song-card]',
	/** A song card's Add (C2), apart from its open area. `data-kind` says which state: add, prep, done, mine, cant. */
	cardAdd: '[data-song-card] > button[data-kind]',
	/* The old Sing tab's row keys, kept by NAME for the specs that search and take a turn, and pointed at G-06's
	   cards since G-05's switch: one card shape, and one Add that queues a ready song (`add`) or queues and starts
	   making one still to be made (`prep`, the old row's Sing). A tapped Add turns to "Added" (`done`, then `mine`)
	   and stays enabled, where the old row's went disabled. */
	songRow: '[data-song-card]',
	songTitle: '[data-song-card] .open b',
	addTurn: 'button.add[data-kind="add"]',
	sing: 'button.add[data-kind="prep"]',
	queueRow: '.qrow',
	queueTitle: '.qrow .t',
	/** ProcessingCard renders `class="qrow proc …"`, so `.proc` is a SUBSET of `.qrow`: fine for existence,
	 *  but `queued + processing` double-counts and is never an exact total. ALSO A SUPERSET of the two kinds
	 *  below — `.proc` alone cannot tell a cooking turn from a stranded one. */
	processing: '.proc',
	/** A DEAD TURN: queued, no karaoke, and nothing in flight that could produce any — `queueCardKind`'s
	 *  `stalled`. ITS OWN SELECTOR, never a reuse of `.failed`, because the two make different claims: failed is a
	 *  process that ran and died (--danger), stalled is a turn no process exists for (--warn). An assertion that
	 *  accepted either would pass on the bug this card was added to make visible. */
	stalledTurn: '.qrow.proc.stalled',
	/** A process that RAN AND DIED, from a live `media:status` failure. */
	failedTurn: '.qrow.proc.failed',
	/** The stalled card's retry — the only control in the tree that can recover a stranded turn without searching
	 *  for the song again. Scoped to the card, unlike `singAction`. */
	retryKaraoke: '.qrow.proc.stalled [data-testid="card-retry"]',
	/** The same Adds, for chaining under a card (`addTurn`/`sing` above are unscoped too since the switch). */
	addAction: 'button.add[data-kind="add"]',
	singAction: 'button.add[data-kind="prep"]',
	/** "queued or ready" in one query — a comma union, so one branch resolving is enough. */
	addOrSing: 'button.add[data-kind="add"],button.add[data-kind="prep"]',
	/** An Add that has taken: "Added", just now (`done`) or since (`mine`). */
	added: 'button.add[data-kind="done"],button.add[data-kind="mine"]',
	/** A card's title, under `songRow`. */
	rowTitle: '.open b',
	/** The empty-state line on `/`. NOT `[data-slot='empty']`, by the exact-token rule in
	 *  docs/E2E.md#anchor-discipline. */
	empty: '.encore-empty',
	/** `<Badge>`'s base class, which p10 contrast-checks. The phone home's chip BUTTONS are a different
	 *  control and carry `<Button>`'s classes. */
	chip: '.encore-chip',
	away: '.away',
	/** Attract-only markup p8 uses as a freshness gate: the fixed `Karaoke` label on the split panel. */
	isLabel: '.phrase-kick',
	strip: '.strip',
	stripPerson: '.strip .person',

	// transport, on /queue's Now card: drive it with `transportTap` (actors.ts), which opens /queue first.
	skip: { role: 'button' as const, name: 'skip' },
	/** Capitalised, unlike `skip` — the two accessible names do not share a convention. */
	restart: { role: 'button' as const, name: 'Restart' },

	// TV
	/** `.on` appears when the WebSocket opens — the only barrier before the room state can be believed. */
	tvConnected: '.status.on',
	/** What "the room is fresh" must key on. NOT `lobbyAddress`, which appears only once somebody HAS joined. */
	attract: '.attract',
	joinAddress: '.jt-url',
	/** The room code every driver joins through — see the `lib/join.mjs` row in docs/E2E.md#shared-helpers. */
	attractCode: '.jt-code',
	stageHeadline: '.phrase-line',
	stageBrand: '.brand',
	/** An <audio> carries the instrumental, so a bare `video` selector silently skips every playing frame. */
	mediaEl: 'video, audio',
	/** A page's landmark heading — capture waits on it to know a route has painted. */
	pageHeading: 'h1',
	pageBody: 'body',
	lowerThird: '.lower-third',
	/** The right-gutter lane reactions rise in, and one rising disc. */
	tvReactionLane: '.reaction-lane',
	tvReaction: '.reaction-lane .reaction',
	nowSong: '.ls-song',
	nowName: '.ls-name',
	stateNext: '.state-next',
	/** The takeover layer while a card is UP. A card stays mounted under the layer for its exit fade, so `.state-*`
	 *  alone also matches a card on its way out. */
	takeoverShown: '.takeover-layer.shown',
	stateError: '.state-error',
	stateWaiting: '.state-waiting',
	/** "Is the stage in any non-playing state?" in one query — a comma union. */
	anyTransientState: '.state-error, .state-waiting, .state-next',
	/** Stage structure, read for existence and geometry, never clicked. `.tv` is the stage root, `.lobby` the
	 *  joined-but-not-playing screen (distinct from `.attract`, the empty room), `.interstitial` the
	 *  between-songs card, `.slot` a rotation media slot. */
	tvRoot: '.tv',
	lobby: '.lobby',
	interstitial: '.interstitial',
	slot: '.slot',
	slotVisible: '.slot.visible',
	/** Scoped past the pre-warm slot's paused <audio>, which is why p4 cannot just query `audio`. */
	slotVisibleAudio: '.slot.visible audio',
	upLabel: '.up-label',
	upName: '.up-name',
	upSong: '.up-song',
	/** Scoped forms — p10 measures these nested under .lower-third. */
	nowNameScoped: '.lower-third .ls-name',
	nowSongScoped: '.lower-third .ls-song',
	/** Lyrics overlay internals. `.reel` scrolls, `.viewport` clips it, `.row`/`.row.current` are the
	 *  lines, `.lyrics.unverified` flags ASR-only text (the amber tint, the TV's only word-free sign of a guess),
	 *  `.ball` is the bouncing dot. */
	lyrics: '.lyrics',
	lyricsReel: '.lyrics .reel',
	lyricsViewport: '.lyrics .viewport',
	lyricsRow: '.lyrics .row',
	lyricsRowCurrent: '.lyrics .row.current',
	lyricsUnverified: '.lyrics.unverified',
	ball: '.ball',
	/** The full-screen tap-to-start affordance the autoplay-block probe checks for. */
	autoplayHint: '.autoplay-hint',
	/** The scoped forms lobby-overlap.mjs queries. The lobby truncates nothing, so there is no overflow chip. */
	lobbyUrl: '.lobby .url',
	lobbyStrip: '.lobby .strip',
	lobbyStripPerson: '.lobby .strip .person',
	lobbyAddress: '.url',
	/** position:absolute above the lobby roster strip, so the roster must not paint a chip UNDER it — the
	 *  measured gate and lobby-overlap both sweep the roster against this. */
	fsBtn: '.fs-btn',
	/* ── the key row (/queue's now-playing card) ──────────────────────────────
	   Both keys keep their names, because a keycap is still a keycap — only the markup around them moved. */
	/** Wrapper plus tag, so both keycaps are addressed without depending on a class a `<Button
	 *  variant="keycap">` would have to carry for the test's benefit. Two of them, in source order: Lower by
	 *  one semitone, then Raise. */
	keyBtn: '.keys button',
	/** "Key", the row's own label. SCOPED BY THE ROW, because the label itself is app.css's shared
	 *  `.control-label` and that class is global — on /queue the key row is its only carrier, but `.ctl` says so
	 *  rather than relying on it. NOT uppercased by CSS the way the sheet's `.key .lab` was — see the note on
	 *  `readKeyLabel` in p3-key-shift.spec.ts. */
	keyLabel: '.ctl .control-label',
	/** p10 measures its width to catch a capped grid leaving a void. */
	appShell: '.app-shell',
	/** By ALT TEXT: what a user is promised moves far less often than the class beside it. */
	qrImage: 'img[alt="QR code to join Encore"]',
	activeWord: '.lyrics .word.active',

	// settings
	/** By id, because a settings page has many controls with similar visible labels ("Off" appears in four
	 *  different pickers). It resolves a settings CARD too, since each of the ten carries an id of its own.
	 *
	 *  `SEL.settingsTab` ('#tab-<scope>') RETIRED WITH THE IN-PAGE TABLIST: the three scopes are three ROUTES now, so
	 *  a spec navigates to `/settings` or `/settings/server` and waits on a control rather than
	 *  clicking a trigger. Its own comment claimed `contract.test.ts` asserted its format; no such assertion existed
	 *  in the tree. */
	setting: (id: string) => `#${id}`,
	SETTING_IDS: [
		'join-origin',
		'sync-mode',
		'queue-order',
		'tv-progress',
		'tv-behind',
		'lyrics-highlight',
		'lyrics-ball',
		'lyrics-font',
		'lyrics-case'
	],

	// The vendored Card component renders `encore-card`, not `.card` (p10 reads its colours). The /stats and old
	// /metrics dashboards p11 read are gone: G-05 and ENC-ADMA-090.
	dashCard: '.encore-card'
} as const;
