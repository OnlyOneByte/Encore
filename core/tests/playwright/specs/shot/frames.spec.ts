// THE FRAME TABLE. The `world` fixture boots a seeded core per test, so all that is left is a table, and a
// frame is `{ name, viewport, setup }`.
//
// A FRAME IS DRIVEN INTO ITS STATE, never photographed as it loads. That is a rule about waits: every `setup`
// below ends on a condition — an `aria-selected` that only flips once a panel has swapped, a row count, a
// notice appearing — and never on a duration.
//
// EVIDENCE, NOT ASSERTIONS. Deliberately in no gate list, because a screenshot cannot fail a build, which is
// also why the `shot` project carries `retries: 0` — a retry would silently
// overwrite a frame somebody is looking at. So every frame is written into `testInfo.outputDir` and attached
// to the report for a human or an agent to read. Three frames also hold a pixel baseline: `metrics-top`, and the
// phone header's two forms, each made only of fixture pixels; see `baseline` below.
//
// DPR 1, EVERYWHERE, DELIBERATELY. These frames get read back by a human or an agent, and anything over
// 2000px on an axis is unreadable in that pipeline. The `shot` project sets `deviceScaleFactor: 1`, and the
// contexts opened here (`world.openTv`, `world.openPhone`, and the anonymous ones below) come from `browser`
// directly, where Playwright's own default is also 1 — so the two agree rather than one overriding the other.
// Every viewport in the table is chosen to keep BOTH axes inside 2000.
//
// WHAT IS NOT HERE: every frame that needs a song to actually be sounding — the lyrics reel, the TV progress
// and background variants, the key shift, the per-song audit. Those need stems on disk and a granted autoplay
// policy; `world` seeds a raw library with no worker, and playwright.config.ts refuses the autoplay grant on
// purpose ("a television grants no gesture"). They are dropped rather than skipped: this repo ruled a
// permanently-skipped test is indistinguishable from rot, so a frame that cannot be produced is absent and
// named here, not present and yellow.
import { test, expect, pickColour } from '../../world/fixtures';
import { SEL } from '../../world/selectors';
import { openQueue, queueReady } from '../../world/actors';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import type { World } from '../../world/fixtures';
import { METRICS_FIXTURE, METRICS_FIXTURE_NOW, METRICS_READY_TEXT } from './metrics-fixture';

interface Viewport {
	width: number;
	height: number;
}

/**
 * Which page a frame is taken on.
 *  `anon` — a fresh context with no session: the join screen, and the two operator pages that are not
 *           join-gated. Its viewport is the frame's, set at context creation.
 *  `phone` — a joined phone (`world.openPhone`), because /settings redirects an unjoined visitor to the
 *           join gate and every settings write needs a singer.
 *  `tv`   — `world.openTv()`, which is 1920x1080 because the TV's type scale is vh-relative: shooting it
 *           smaller does not shrink the TV, it changes the design being reviewed.
 */
type Surface = 'anon' | 'phone' | 'tv';

interface Frame {
	name: string;
	/** What a reader is looking FOR. Annotated onto the test, so the frame arrives with its question. */
	what: string;
	surface: Surface;
	/** Omitted on `tv`: 1920x1080 is load-bearing there and `world.openTv()` already sets it. */
	viewport?: Viewport;
	/** The whole scrolling column rather than the fold, not a tall viewport on the
	 *  phone: a phone laid out at 1500px tall is not a phone, so the viewport stays 844 and the CAPTURE
	 *  grows instead of the layout. */
	fullPage?: boolean;
	/** Hold a pixel baseline as well as evidence. Earned only by a frame whose every pixel comes from a
	 *  fixture — see `metrics-top`. */
	baseline?: boolean;
	/** Hold the baseline on this element alone, when only it is made of fixture pixels. */
	clip?: string;
	setup(page: Page, world: World): Promise<void>;
}

/** A 390x844 phone, `world.openPhone`'s default size. */
const PHONE: Viewport = { width: 390, height: 844 };
/** The settings size, and its reason: settings is ten cards over three scope routes, and 430x1500
 *  at DPR 1 is what fits the LONGEST of them whole while staying inside the 2000px an agent can read back. */
const SETTINGS: Viewport = { width: 430, height: 1500 };
/** /metrics is an operator page with a 900px measure, so it is shot at desktop width; 1400 tall keeps the
 *  other axis under 2000. The narrowing is its own frame (`metrics-narrow`) rather than an env var nobody
 *  reading the frames can see. */
const METRICS_DESKTOP: Viewport = { width: 1000, height: 1400 };
/** The case the metrics tables' horizontal scroll exists for. */
const METRICS_NARROW: Viewport = { width: 390, height: 1400 };

// ── the moves a frame is reached by ───────────────────────────────────────────────────────────────────────

/**
 * Open a settings SCOPE, which is a navigation now that the three are three routes — and wait on a control inside
 * the scope, not on the URL, because a route that has answered is not yet a panel that has rendered.
 */
async function scope(page: Page, path: string, ready: string): Promise<void> {
	await page.goto(path);
	await expect(page.locator(ready)).toBeVisible();
}

/** The old scope route left, with the control it is ready at (You is G-29's, the room's went with #2821). */
const SCOPE = {
	server: { path: '/settings/server', ready: SEL.setting('engine') }
} as const;

/** Bring a control into the frame and wait until it is actually there, rather than for a duration. */
async function reveal(page: Page, selector: string): Promise<void> {
	const control = page.locator(selector);
	await control.scrollIntoViewIfNeeded();
	await expect(control).toBeInViewport();
}

/**
 * Scroll by PROPORTION, which is how the three metrics frames are framed: they want top / middle /
 * bottom of a long page, not a named element, and a proportion cannot rot when a card moves. The wait is on
 * the scroll having LANDED, so this is a condition and not a sleep.
 */
async function scrollToFraction(page: Page, fraction: number): Promise<void> {
	const target = await page.evaluate((f) => {
		const max = Math.max(0, document.body.scrollHeight - window.innerHeight);
		const y = Math.min(max, Math.round(document.body.scrollHeight * f));
		window.scrollTo(0, y);
		return y;
	}, fraction);
	await expect
		.poll(() => page.evaluate(() => Math.round(window.scrollY)))
		.toBeGreaterThanOrEqual(Math.max(0, target - 2));
}

/**
 * Answer /api/metrics, and ONLY that path, from the fixture. `page.route` rather than an initScript that
 * replaces `window.fetch`: the same interception one layer down, and it cannot be
 * defeated by the page holding its own reference to fetch.
 */
async function stubMetrics(page: Page): Promise<void> {
	// "Last seen" is relative to now, so the frame pins now to the fixture's own instant.
	await page.clock.setFixedTime(METRICS_FIXTURE_NOW);
	await page.route('**/api/metrics', (route) =>
		route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(METRICS_FIXTURE) })
	);
}

/** /metrics, loaded, with the fixture on screen. The sample line is a POSITIVE ready signal: it renders only
 *  once the stubbed response has landed, where "Loading… is gone" is also true of a page that never loaded. */
async function openMetrics(page: Page): Promise<void> {
	await stubMetrics(page);
	await page.goto('/metrics');
	await expect(page.getByText(METRICS_READY_TEXT)).toBeVisible();
}

/** G-01, at the QR's `/join/CODE` (D-33); a bare `/join` is G-02's code boxes, where the name field does not exist. */
async function openIdentityPane(page: Page, world: World): Promise<void> {
	await page.goto(`/join/${encodeURIComponent(world.code)}`);
	await expect(page.locator(SEL.nameInput)).toBeVisible();
}

// ── the table ────────────────────────────────────────────────────────────────────────────────────────────

const FRAMES: Frame[] = [
	{
		name: 'join-identity',
		what: 'the pane a scanned code lands on — one field, and a CTA that is disabled until it is filled',
		surface: 'anon',
		viewport: PHONE,
		setup: async (page, world) => {
			await openIdentityPane(page, world);
			await expect(page.getByRole('button', { name: SEL.submit })).toBeDisabled();
		}
	},
	{
		name: 'join-colour',
		what: "G-01's Change colour: C7's ten slots, the last one picked",
		surface: 'anon',
		viewport: PHONE,
		setup: async (page, world) => {
			await openIdentityPane(page, world);
			await pickColour(page, 'End');
		}
	},
	{
		name: 'join-ready',
		what: 'a name entered and a ring stop chosen, with the CTA now enabled',
		surface: 'anon',
		viewport: PHONE,
		setup: async (page, world) => {
			await openIdentityPane(page, world);
			await page.locator(SEL.nameInput).fill('Maya');
			await pickColour(page, 'Home');
			await expect(page.getByRole('button', { name: SEL.submit })).toBeEnabled();
		}
	},
	{
		name: 'phone-processing',
		what: 'a song processing while HOLDING its rotation slot — no worker is attached, which is the state',
		surface: 'phone',
		viewport: PHONE,
		fullPage: true,
		setup: async (page) => {
			// The library tracks are raw, so the card's Add queues the song and starts making it.
			await queueReady(page, 'believin');
			// The rotation is its own tab, /queue. The processing card there is what proves the slot is held.
			await openQueue(page);
			await expect(page.locator(SEL.processing).first()).toBeVisible();
		}
	},
	{
		name: 'phone-header-tab',
		what: 'the tab header: the Encore wordmark, your name and dot, and the gear, ink on the ground (#1428)',
		surface: 'anon',
		viewport: PHONE,
		// A baseline on the header alone: a fixed name, the ring's first stop, and no room code or time in it.
		baseline: true,
		clip: '.page-header',
		setup: async (page, world) => {
			await world.joinAs(page, 'Maya', { stop: 'Home' });
			await page.goto('/queue');
			await expect(page.locator('.page-header .me-name')).toHaveText('Maya');
		}
	},
	{
		name: 'phone-header-page',
		what: 'the page header at 320: back, the scope and its reach, ink on the ground with no pill',
		surface: 'anon',
		viewport: { width: 320, height: 568 },
		baseline: true,
		clip: '.page-header',
		setup: async (page, world) => {
			await world.joinAs(page, 'Maya', { stop: 'Home' });
			await scope(page, SCOPE.server.path, SCOPE.server.ready);
			// The pixel baseline can't see the old pill: its dark fill sits inside the colour threshold. These can.
			const header = page.locator('.page-header');
			await expect(header).toHaveCSS('border-radius', '0px');
			await expect(header).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
			await expect
				.poll(() => header.evaluate((el) => getComputedStyle(el, '::before').content), {
					message: 'the ground under the header is cut in only once scrolled'
				})
				.toBe('none');
		}
	},
	{
		name: 'tv-attract',
		what: 'nobody here yet: one column, the QR first, then the address and code, then the phrase',
		surface: 'tv',
		setup: async (page) => {
			// The world's join address is loopback, which /settings/server warns the host about; the stage never does.
			await expect(page.locator(SEL.attract)).toBeVisible();
			await expect(page.locator(SEL.qrImage)).toBeVisible();
		}
	},
	{
		name: 'tv-lobby',
		what: 'someone is here but nothing is queued — the room asks for a pick',
		surface: 'tv',
		setup: async (page, world) => {
			// The lobby exists at exactly one point: a singer present, nothing queued. A TV is not a room member,
			// so the phone is what moves the screen off attract.
			await world.openPhone('Maya');
			await expect(page.locator(SEL.lobby)).toBeVisible();
			await expect(page.locator(SEL.lobbyStripPerson)).toHaveCount(1);
		}
	},
	{
		name: 'tv-lobby-join-qr',
		what: 'the same lobby once a party address IS set: the QR and the typed address under it name the LAN address',
		surface: 'tv',
		setup: async (page, world) => {
			const phone = await world.openPhone('Maya');
			await expect(page.locator(SEL.lobby)).toBeVisible();
			// The join address is a MACHINE setting, and only the host may change it: a guest's scope is inert (#1460).
			// Driven through the real control, which commits on change, so the fill is followed by a blur.
			await world.becomeHost(phone);
			await scope(phone, SCOPE.server.path, SCOPE.server.ready);
			await phone.locator(SEL.setting('join-origin')).fill('http://192.168.7.42:3000');
			await phone.locator(SEL.setting('join-origin')).blur();
			await expect(page.locator(`${SEL.lobby} ${SEL.lobbyAddress}`).first()).toContainText('192.168.7.42:3000', {
				timeout: 15_000
			});
			await expect(page.locator(SEL.qrImage)).toBeVisible();
		}
	},
	{
		name: 'settings-server',
		what: 'the machine scope: splitter, lyrics engine, the join address, re-processing',
		surface: 'phone',
		viewport: SETTINGS,
		setup: async (page) => {
			await scope(page, SCOPE.server.path, SCOPE.server.ready);
			await reveal(page, SEL.setting('sync-mode'));
		}
	},
	{
		name: 'settings-advanced',
		what: 'the advanced disclosure OPEN — the progressive upgrade chain, a fleet property',
		surface: 'phone',
		viewport: SETTINGS,
		setup: async (page) => {
			// The one disclosure left, and it is on the machine scope: the upgrade chain is a fleet property. It
			// really closes now — the shell's `[data-slot='collapsible-content'][hidden]` rule is what closes it —
			// so this click is the difference between three hidden controls and three visible ones.
			await scope(page, SCOPE.server.path, SCOPE.server.ready);
			const trigger = page.getByRole('button', { name: /Advanced/ });
			await trigger.click();
			// Collapsible owns `aria-expanded`, so the trigger reports the panel's state. NOT `#advanced-body`:
			// the panel is authored as `<Card.Content id="advanced-body" {...props}>` and bits-ui's own generated
			// id arrives in that spread, so the explicit one is overwritten and that selector resolves against
			// nothing — which a sleep instead of a wait would never notice.
			await expect(trigger).toHaveAttribute('aria-expanded', 'true');
			// The panel opens below the fold, behind the docked now-playing row, so the frame has to scroll to it.
			await reveal(page, SEL.setting('enqueue-upgrade'));
		}
	},
	{
		name: 'metrics-top',
		what: 'the internal page, head: sample size, end-to-end timing, time per step',
		surface: 'anon',
		viewport: METRICS_DESKTOP,
		// THE ONE BASELINE. Every pixel on this frame comes from `metrics-fixture.ts` — no room code, no
		// port, no date, no measured number — and what the frame is FOR is wording and column headers, which
		// is exactly what a pixel baseline protects. Playwright suffixes the snapshot with the platform, and
		// it has to: the same fixture rasterises its glyphs differently on macOS and Linux (about 2 % of
		// pixels, all text). So each OS carries its own PNG; the Linux one is shot in the pinned
		// mcr.microsoft.com/playwright:v1.56.1 image on aarch64; x86_64 is unverified until CI
		// runs it, and may need its own re-base. A bumped Chromium fails once and is re-based by hand,
		// which is louder and more honest than a tolerance wide enough to hide a changed heading.
		baseline: true,
		setup: openMetrics
	},
	{
		name: 'metrics-models',
		what: 'cost per model against the rate its own vendor claims — read the wording, never the throughput',
		surface: 'anon',
		viewport: METRICS_DESKTOP,
		setup: async (page) => {
			await openMetrics(page);
			await scrollToFraction(page, 0.22);
		}
	},
	{
		name: 'metrics-tail',
		what: 'the foot: slowest songs, per-stage timing, and the connected worker’s host facts',
		surface: 'anon',
		viewport: METRICS_DESKTOP,
		setup: async (page) => {
			await openMetrics(page);
			await scrollToFraction(page, 1);
		}
	},
	{
		name: 'metrics-narrow',
		what: 'the same page on a phone — the case the tables’ horizontal scroll exists for',
		surface: 'anon',
		viewport: METRICS_NARROW,
		setup: openMetrics
	},
	{
		name: 'metrics-narrow-tail',
		what: 'the foot on a phone: the worker’s resolved profile and host facts wrapping in a narrow column',
		surface: 'anon',
		viewport: METRICS_NARROW,
		setup: async (page) => {
			await openMetrics(page);
			await scrollToFraction(page, 1);
		}
	}
];

// ── the runner ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * A blank frame is the failure all five tools could not catch: a screenshot of an unpainted page is a valid
 * PNG and a passing run. PNG size scales with area, so the floor has to as well — a flat fill measures
 * 4-9 bytes per 1000 pixels across the four viewports here (2.7 KB at 390x844, 8.5 KB at 1920x1080), while
 * the real frames measure 74-173, except the Spotlight attract (#1427): a QR and a few lines on a flat ground, 24.5. 20
 * sits twice clear of a flat fill, which separates "a frame" from "a rectangle" without encoding what any frame is
 * supposed to look like.
 */
const MIN_BYTES_PER_1000_PIXELS = 20;

async function openSurface(
	frame: Frame,
	browser: Browser,
	world: World
): Promise<{ page: Page; context: BrowserContext | null }> {
	if (frame.surface === 'tv') return { page: await world.openTv(), context: null };
	if (frame.surface === 'phone') {
		const page = await world.openPhone('Maya');
		// The host's view of settings, every control live, which is the frame each settings shot is about.
		await world.becomeHost(page);
		if (frame.viewport) await page.setViewportSize(frame.viewport);
		return { page, context: null };
	}
	// An anonymous context, made here rather than through the `page` fixture so the frame's viewport is the
	// one it is laid out at from the first paint, and so a frame that wants no singer session cannot inherit one.
	// It holds the host session, which joins no one and is what /metrics needs.
	const context = await browser.newContext({ baseURL: world.baseURL, viewport: frame.viewport });
	const page = await context.newPage();
	await world.becomeHost(page);
	return { page, context };
}

for (const frame of FRAMES) {
	test(frame.name, async ({ browser, world }, testInfo) => {
		// The question the frame answers, in the report beside it: a PNG with no caption is a rectangle
		// somebody has to guess at. Carried as an annotation rather than in the attachment's name, which is
		// also its filename.
		testInfo.annotations.push({ type: 'frame', description: frame.what });

		const { page, context } = await openSurface(frame, browser, world);
		try {
			await frame.setup(page, world);
			// A webfont still swapping is a frame with the wrong type in it. A real condition, so it replaces
			// the trailing `sleep(700)` every one of the five tools took before shooting.
			await page.evaluate(() => document.fonts.ready.then(() => true));

			const options = { fullPage: frame.fullPage ?? false, animations: 'disabled', caret: 'hide' } as const;
			const path = testInfo.outputPath(`${frame.name}.png`);
			const png = await page.screenshot({ ...options, path });
			await testInfo.attach(`${frame.name}.png`, { path, contentType: 'image/png' });

			// Measured against the VIEWPORT even when the capture is fullPage: a taller capture can only make a
			// real frame bigger, so the floor stays on the conservative side.
			const size = page.viewportSize();
			if (!size) throw new Error(`${frame.name} was shot on a page with no viewport`);
			const floor = Math.round((size.width * size.height * MIN_BYTES_PER_1000_PIXELS) / 1000);
			expect(
				png.byteLength,
				`${frame.name} came out blank or near-blank: ${png.byteLength} bytes for a ${size.width}x${size.height} frame`
			).toBeGreaterThan(floor);

			if (frame.baseline && frame.clip)
				await expect(page.locator(frame.clip)).toHaveScreenshot(`${frame.name}.png`, options);
			else if (frame.baseline) await expect(page).toHaveScreenshot(`${frame.name}.png`, options);
		} finally {
			await context?.close();
		}
	});
}
