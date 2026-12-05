// ENC-FND-007: every pair in pairs.ts, prototype side (QA-04, QA-05) and app side once its new screen exists.
import { test as base, expect, type Page, type TestInfo } from '@playwright/test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TEST_HOST_KEY, startCore, type Core } from '../playwright/world/core';
import { joinOverHttp } from '../playwright/world/join';
import {
	APP_TV_VIEWPORT,
	PAIR_MASKS,
	SCREEN_MAX_DIFF,
	SONG_CARD_MAX_DIFF,
	VIEWPORTS,
	appSkipReason,
	hideDevChrome,
	injectAppFonts,
	type Pair
} from './harness';
import { PAIRS } from './pairs';
import { isOverrideKey } from '../../src/lib/server/dev/fixture-registry';
import { seedPrototypeLibrary } from './admin-library';
import { attachSemantic, attachShots, labelPair } from './report/attach';
import { matchShot } from './match';
import {
	APP_T03,
	APP_T04,
	APP_TV,
	PROTO_T03,
	PROTO_T04,
	PROTO_TV,
	at960,
	readTv,
	type TvSelectors
} from './tv-semantic';
import { readScreen, settledScreen, TV_SCREEN_MAPS } from './tv-semantic-screens';
import { soundOn } from '../playwright/world/tv-room';

const PROTO = `http://127.0.0.1:${process.env.ENCORE_PARITY_PORT}`;

/** A core on a fresh media dir, `seed` written into it before boot, stopped and cleaned with the worker. */
const coreFixture = (
	env?: Record<string, string>,
	seed?: (mediaDir: string) => void
): [(args: object, use: (c: Core) => Promise<void>) => Promise<void>, { scope: 'worker' }] => [
	// Playwright requires a destructured first argument, even when the fixture takes none.
	// eslint-disable-next-line no-empty-pattern
	async ({}, use) => {
		const mediaDir = mkdtempSync(join(tmpdir(), 'enc-parity-media-'));
		seed?.(mediaDir);
		const core = await startCore({ mediaDir, env });
		await use(core);
		await core.stop();
		rmSync(mediaDir, { recursive: true, force: true });
	},
	{ scope: 'worker' }
];

/** One core per worker, booted only when a test reaches the app side, with the fixture door and the preview UI on
 *  (QA-02, #2810): a pair's `?at=` loads its moment, and the new screens draw rather than the old ones (DL-BLD-58).
 *  The TV's pairs get a core of their own, and so do the admin's, its library the prototype's songs (admin-library.ts).
 *  The build needs ENCORE_FIXTURES=1 too (docs/E2E.md "Parity harness"). */
const PARITY_ENV = { ENCORE_FIXTURES: '1', ENCORE_PREVIEW_UI: '1' };
const test = base.extend<object, { core: Core; tvCore: Core; adminCore: Core; phone: string }>({
	core: coreFixture(PARITY_ENV),
	tvCore: coreFixture(PARITY_ENV),
	// The admin's metrics read the prototype's job log through the fixture door (A-23, A-24).
	adminCore: coreFixture({ ...PARITY_ENV, ENCORE_FIXTURE_JOBS: '1' }, (dir) => void seedPrototypeLibrary(dir)),
	// One joined phone per worker: its `encore_singer` cookie, so a phone pair's route opens past the join page. It
	// joins as Sam, the `me` of every moment in tests/fixtures/party that has one.
	phone: [async ({ core }, use) => use((await joinOverHttp(core.baseURL, 'Sam')).cookie), { scope: 'worker' }]
});

/** The TV's app route as served: with no `at`, the prototype's own moment (party.js `at()` falls back to theo), so
 *  both sides show the same night. shortcut: the new TV is `/tv?ui=next` until its switch PR (PH-01); drop that then. */
function tvRoute(app: string): string {
	const url = new URL(app, 'http://x');
	if (!url.searchParams.has('at')) url.searchParams.set('at', 'theo');
	return `/tv?ui=next&${url.searchParams}`;
}

/** The wall time a moment is drawn at, as the prototype freezes it (`client/data.js` `moment`): its song 102 s from
 *  the end, or 120 s when it is yours. The app's moment files start the song at a fixed time, so without this the
 *  page reads a song not yet begun (no progress, "0 min"). Null when nothing plays. */
function momentClock(at: string): number | null {
	const file = join('tests', 'fixtures', 'party', `${at}.json`);
	if (!existsSync(file)) return null;
	const { snapshot: s } = JSON.parse(readFileSync(file, 'utf8')) as {
		snapshot: {
			me: { singerId: string } | null;
			now: {
				singer: { singerId: string };
				state: string;
				positionAt: string;
				positionSec: number;
				durationSec: number;
			} | null;
		};
	};
	if (s.now?.state !== 'playing') return null;
	const left = s.now.singer.singerId === s.me?.singerId ? 120 : 102;
	return Date.parse(s.now.positionAt) + (s.now.durationSec - left - s.now.positionSec) * 1000;
}

/** The pairs a phone draws: every surface but the TV's and the admin's. */
const onPhone = (screen: string) => !screen.startsWith('T-') && !screen.startsWith('A-');

/** Every snapshot this page's sockets are sent, as `epoch:rev`. */
function snapshotsOf(page: Page): string[] {
	const heard: string[] = [];
	page.on('websocket', (ws) =>
		ws.on('framereceived', ({ payload }) => {
			if (typeof payload !== 'string' || !payload.startsWith('{"t":"snapshot"')) return;
			const f = JSON.parse(payload) as { epoch: string; rev: number };
			heard.push(`${f.epoch}:${f.rev}`);
		})
	);
	return heard;
}

/** A pair's `?at=` moment held on the page (D-32): the page's first paint is the fixture, but its socket's hello is
 *  answered with the real room, so the moment is loaded again through the door and waited for, as the flow suites
 *  do. Then the app's own faces as `block` (QA-03, as the prototype side gets them): the app ships them `optional`, so
 *  a cold test page draws the fallback and the diff would be the font. Only a phone page is held here: an admin
 *  pair and a page that opens no socket (a not-found moment) keep the first paint. */
async function holdMoment(
	page: Page,
	baseURL: string,
	app: string,
	heard: string[],
	roomSocket: boolean
): Promise<void> {
	const url = new URL(app, baseURL);
	const at = url.searchParams.get('at');
	await injectAppFonts(page);
	if (!at || !roomSocket) return;
	for (let i = 0; i < 50 && heard.length === 0; i++) await page.waitForTimeout(100);
	if (heard.length === 0) return;
	const res = await fetch(`${baseURL}/api/dev/fixture`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', origin: baseURL },
		// The pair's overrides too (`host=me`, `role=`, `screen=`), as the page's own `?at=` load reads them: without them
		// the held room is the moment's default (C-23 read "Alex is the host").
		body: JSON.stringify({
			at,
			state: url.searchParams.get('state') ?? undefined,
			overrides: Object.fromEntries([...url.searchParams].filter(([k]) => isOverrideKey(k)))
		})
	});
	expect(res.status, `POST /api/dev/fixture ${at}: build with ENCORE_FIXTURES=1`).toBe(200);
	const { rev, data } = (await res.json()) as { rev: number; data: { epoch: string } };
	await expect.poll(() => heard.includes(`${data.epoch}:${rev}`), { message: `${app} got the ${at} room` }).toBe(true);
	await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** The joined phone's cookie on this page's context (a `name=value` header pair). */
async function asPhone(page: Page, baseURL: string, cookie: string): Promise<void> {
	const at = cookie.indexOf('=');
	await page.context().addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: baseURL }]);
}

/** The admin pairs drawn signed in: all but the doors, A-04 (sign-in) and A-05 (key help), which are signed out. */
const signedInAdmin = (screen: string) => screen.startsWith('A-') && screen !== 'A-04' && screen !== 'A-05';

/** The box admin's session on this app page's context, from the test core's key. */
async function asAdmin(page: Page, baseURL: string): Promise<void> {
	const res = await page.request.post(`${baseURL}/api/admin/session`, { data: { key: TEST_HOST_KEY } });
	expect(res.status(), 'POST /api/admin/session with the test key').toBe(200);
}

/** Opens the prototype side ready to compare and returns its page and console errors. */
async function openProto(page: Page, pair: Pair, vp: keyof typeof VIEWPORTS): Promise<string[]> {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
	await page.setViewportSize(VIEWPORTS[vp]);
	// The admin prototype opens signed in only on this tab's own sign-in (admin.js `S.signedIn`).
	if (signedInAdmin(pair.screen)) await page.addInitScript(() => sessionStorage.setItem('enc-admin', 'in'));
	await page.goto(`${PROTO}/${pair.proto}`);
	await injectAppFonts(page);
	if (pair.mode === 'visual') await hideDevChrome(page);
	return errors;
}

/** QA-05: the ordered text of each `[data-region]` (app) or mapped selector (prototype). */
const regionText = (page: Page, selectors: Record<string, string>) =>
	page.evaluate((sel) => {
		const out: Record<string, string> = {};
		for (const [region, s] of Object.entries(sel))
			out[region] = [...document.querySelectorAll(s)].map((e) => (e as HTMLElement).innerText.trim()).join(' | ');
		return out;
	}, selectors);

/** Prototype selectors per data-region name, added per screen as its behaviour pairs come online. */
const PROTO_REGIONS: Record<string, Record<string, string>> = {};

/** TVS-39: the TV screens whose semantic snapshot is read (tv-semantic.ts), added screen by screen. */
const TV_SEMANTIC: Record<string, { proto: TvSelectors; app: TvSelectors }> = {
	'T-02': { proto: PROTO_TV, app: APP_TV },
	'T-03': { proto: PROTO_T03, app: APP_T03 },
	'T-04': { proto: PROTO_T04, app: APP_T04 }
};

/** Field-map pairs whose prototype state draws none of the mapped words, with the issue that owns it: skipped, since a
 *  known pair counts only once its prototype side has read something. */
const TV_PROTO_BLANK: Record<string, string> = {
	'T-06 Last call': 'EncoreUI-Assets#12 #T-03/last sets no band'
};

/** Pairs that differ today, each with the issue that owns the fix: expected to fail (`test.fail`), so a fix that
 *  makes one pass fails the run until its line goes. */
const TV_KNOWN: Record<string, string> = {
	// T-01 is the room before its first song (§1, #2959); the prototype's live line names a song playing at theo and
	// crowd3, which §2 and §3 draw against §1.
	'T-01 Scan to sing 2': 'EncoreUI-Assets#18 "Theo is singing" over T-01',
	'T-01 Crowd': 'EncoreUI-Assets#18 "Anne-Marie is singing" over T-01',
	'T-01 Someone joins': 'EncoreUI-Assets#18 "Theo is singing" over T-01',
	// The two-line duet sign leaves no room for the Then row at 1.0 by the spec's own sizes, so it folds (fitCol).
	'T-03 Duet 2': "EncoreUI-Assets#15 the long-name duet's height check",
	// At theo the people carry C-10's join times (Ruth 20:58), which the TV prototype's Who's here order disagrees with.
	'T-02 Up for grabs (empty)': "EncoreUI-Assets#10 theo's join times",
	'T-02 Open duet': 'EncoreUI-Assets#10',
	'T-02 Someone joins': 'EncoreUI-Assets#10',
	'T-02 Songs on hold': 'EncoreUI-Assets#10',
	'T-02 Box nearly full': 'EncoreUI-Assets#10',
	'T-02 Warm-up': 'EncoreUI-Assets#10',
	'T-02 After a skip': 'EncoreUI-Assets#10',
	'T-02 Picking another song': 'EncoreUI-Assets#10',
	"T-03 Everyone's up": 'EncoreUI-Assets#10',
	'T-05 Crowd': 'EncoreUI-Assets#20 the prototype\'s "Priya & Mina sings first"',
	'T-05 It failed': 'EncoreUI-Assets#22 a failed making reads "can\'t be made" (D-11, #3001)',
	'T-12 Highlight reel': "EncoreUI-Assets#12 the reel's count before Valerie"
};

/** The app's TV draws as its socket's snapshot lands and its fit settles: read until it has drawn its hero and the
 *  reads hold for 1.2 s. The prototype draws its moment at once and its own clock then moves the night on, so it
 *  is read straight away. */
async function settled(page: Page, sel: TvSelectors) {
	let last = await readTv(page, sel);
	let same = 0;
	for (let i = 0; i < 30; i++) {
		await page.waitForTimeout(300);
		const now = await readTv(page, sel);
		// Steady across 1.2 s: T-04's band writes Get ready on its 1 fps tick, so two reads 300 ms apart can both
		// land before it.
		same = now.hero && JSON.stringify(now) === JSON.stringify(last) ? same + 1 : 0;
		if (same === 4) return now;
		last = now;
	}
	return last;
}

/** T-16 is the TV's own lost connection, not a room state (#2914): its page goes offline as in a real outage, and
 *  T-16 draws once the socket has been down past its 3 s. */
async function cutConnection(page: Page): Promise<void> {
	await page.context().setOffline(true);
	await page.locator('[data-offline]').waitFor({ timeout: 10_000 });
}

/** T-16's "Trying now" frame: the retry line while an attempt is in flight (tv.js `retry`, offline.ts `retryLine`). */
const T16_NOW = 'Trying again now...';

/** T-16's retry line follows PartyClient's own backoff: a count down to the next attempt, or "now" for the moment one
 *  is in flight. So it is read the instant it says what the prototype's frame says, on the line's own change. */
async function retryLineAt(page: Page, sel: string, want: string): Promise<string> {
	return page.evaluate(
		([q, w]) =>
			new Promise<string>((done, fail) => {
				const el = document.querySelector<HTMLElement>(q);
				if (!el) return fail(new Error(`retry line not found: ${q}`));
				const read = () => el.innerText.replace(/\s+/g, ' ').trim();
				if (read() === w) return done(w);
				const seen: string[] = [];
				const watch = new MutationObserver(() => {
					const t = read();
					if (seen.at(-1) !== t) seen.push(t);
					if (t !== w) return;
					watch.disconnect();
					done(t);
				});
				watch.observe(el, { childList: true, characterData: true, subtree: true });
				setTimeout(() => (watch.disconnect(), fail(new Error(`retry line never said "${w}": ${seen}`))), 30_000);
			}),
		[sel, want] as const
	);
}

/** TV states that are a change while the screen is up, never a cold load's first paint (#2969): T-01's Someone joins
 *  (`here.newest` changes) and Code expired (`room.code` changes). The pair loads the room the moment before (theo
 *  without Sam, its newest, for the join), then the state through the fixture door, as T-01.spec does. */
const TV_CHANGES: Record<string, string> = {
	'T-01/joined': 'state=T-01&people=7',
	'T-01/expired': 'state=T-01'
};

/** `app` with its `state` (and overrides) swapped for `before`'s. */
function beforeChange(app: string, before: string): string {
	const url = new URL(app, 'http://x');
	const at = url.searchParams.get('at');
	return `${url.pathname}?${before}${at ? `&at=${at}` : ''}`;
}

/** Sends the pair's own state through the fixture door once the page's socket has its first snapshot, and waits
 *  until the page has it. */
async function changeOnTv(page: Page, baseURL: string, route: string, heard: string[]): Promise<void> {
	const q = new URL(route, baseURL).searchParams;
	await expect.poll(() => heard.length, { message: 'the TV socket got its first snapshot' }).toBeGreaterThan(0);
	const res = await fetch(`${baseURL}/api/dev/fixture`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', origin: baseURL },
		body: JSON.stringify({ at: q.get('at'), state: q.get('state') })
	});
	expect(res.status, `POST /api/dev/fixture ${route}`).toBe(200);
	const { rev, data } = (await res.json()) as { rev: number; data: { epoch: string } };
	await expect.poll(() => heard.includes(`${data.epoch}:${rev}`), { message: `the TV got ${route}` }).toBe(true);
}

for (const pair of PAIRS) {
	for (const vp of pair.viewports) {
		const title = `${pair.screen} ${pair.name} @${vp}`;
		// QA-07: both tests of this pair share one report section.
		const { screen, name, mode, proto: protoRoute, app } = pair;
		const reportLabel = { screen, name, viewport: vp, mode, proto: protoRoute, app };

		test(`proto ${title}`, async ({ page }, info) => {
			labelPair(info, reportLabel);
			test.skip(!pair.proto, 'no prototype pair (05 §4.6)');
			expect(await openProto(page, pair, vp)).toEqual([]);
		});

		const tv = pair.screen.startsWith('T-');
		const phoneSide = onPhone(pair.screen);
		const appSide = async (page: Page, core: Core, info: TestInfo, phone?: string) => {
			labelPair(info, reportLabel);
			test.skip(!pair.app, 'no app route for this prototype state in 01 §2');
			// Marked before either side loads, so a known difference that fails early (a route, a state) is still known.
			const known = tv ? TV_KNOWN[`${pair.screen} ${pair.name}`] : undefined;
			test.fail(!!known, `known difference: ${known}`);
			await page.setViewportSize(tv ? APP_TV_VIEWPORT : VIEWPORTS[vp]);
			// The TV's sound has had its press, so T-07 never stands in for the screen under test (world/tv-room.ts).
			if (tv && pair.screen !== 'T-07') await page.addInitScript(soundOn);
			// A join pair is a phone not in yet: with the cookie, AR-31 sends `/join…` home (G-01, S-11).
			const joining = new URL(pair.app!, core.baseURL).pathname.startsWith('/join');
			if (phone && !joining) await asPhone(page, core.baseURL, phone);
			if (signedInAdmin(pair.screen)) await asAdmin(page, core.baseURL);
			// The page's clock is pinned at the moment's, and the door builds the room at that same time (`clock=`), so a
			// song's progress and a state's own times (an undo window, an invite, your turn starting) read as the prototype's.
			const q = new URL(pair.app!, core.baseURL).searchParams;
			const clock = phoneSide && q.get('at') ? momentClock(q.get('at')!) : null;
			if (clock !== null) await page.clock.setFixedTime(clock);
			const app = clock === null ? pair.app! : `${pair.app!}&clock=${clock}`;
			const heard = snapshotsOf(page);
			const change = tv ? TV_CHANGES[q.get('state') ?? ''] : undefined;
			const first = change ? beforeChange(app, change) : app;
			const skip = await appSkipReason(page, core.baseURL + (tv ? tvRoute(first) : first), pair.screen);
			test.skip(skip !== null, skip ?? '');
			// The TV's pairs read its socket's snapshot as it settles (`settled`), so only the others hold a moment here.
			if (!tv) await holdMoment(page, core.baseURL, app, heard, phoneSide);
			if (!pair.proto) return;

			const proto = await page.context().newPage();
			expect(await openProto(proto, pair, vp)).toEqual([]);
			if (pair.mode === 'visual') {
				// The prototype's screenshot, taken in this run, is the expected file (QA-04).
				const base = `${pair.screen}-${pair.name.replace(/\W+/g, '-')}-${vp}`;
				const match = (name: string, expected: Buffer, actual: Buffer, max: number) =>
					matchShot(info, name, expected, actual, max);
				const masks = PAIR_MASKS[pair.screen];
				// Hidden, not painted: each part keeps its box, so a layout offset doesn't count a solid mask twice.
				const hide = (sels: string[] = []) =>
					sels.length ? { style: `${sels.join(',')} { visibility: hidden !important; }` } : {};
				const protoShot = await proto.screenshot(hide(masks?.proto));
				const appShot = await page.screenshot(hide(masks?.app));
				await attachShots(info, protoShot, appShot);
				match(`${base}.png`, protoShot, appShot, SCREEN_MAX_DIFF);
				// DL-BLD-10: song cards card by card, in order (the prototype's `.songcard`, the app's `[data-song-card]`).
				const protoCards = proto.locator('.songcard:not(.ghost)');
				const appCards = page.locator('[data-song-card]');
				expect(await appCards.count()).toBe(await protoCards.count());
				for (let i = 0; i < (await appCards.count()); i++)
					match(
						`${base}-card${i}.png`,
						await protoCards.nth(i).screenshot(),
						await appCards.nth(i).screenshot(),
						SONG_CARD_MAX_DIFF
					);
			} else if (tv && TV_SCREEN_MAPS[pair.screen]) {
				// T-05 to T-16 past T-02: the same words on both sides, read field by field (tv-semantic-screens.ts).
				const map = TV_SCREEN_MAPS[pair.screen]!;
				const blank = TV_PROTO_BLANK[`${pair.screen} ${pair.name}`];
				test.skip(!!blank, `the prototype state draws nothing to compare: ${blank}`);
				const want = await readScreen(proto, pair.screen, map.proto);
				// T-16/now: the prototype paints "now", then its own countdown writes "in 5 s" over it at once
				// (EncoreUI-Assets#13); so both sides are read when their line next says it, the prototype's at its 0 and
				// the app's as an attempt goes.
				const now = pair.screen === 'T-16' && pair.proto?.endsWith('#T-16/now');
				if (now) want.retry = await retryLineAt(proto, map.proto.retry!.sel, T16_NOW);
				if (pair.screen === 'T-16') await cutConnection(page);
				const retry = pair.screen === 'T-16' && typeof want.retry === 'string' ? want.retry : null;
				const line = retry === null ? null : await retryLineAt(page, map.app.retry!.sel, retry);
				// Last, just before the read: a join shows for its 2 s only.
				if (change) await changeOnTv(page, core.baseURL, tvRoute(pair.app!), heard);
				const got = await settledScreen(page, pair.screen, map.app, want);
				// T-16's retry field is the text the wait matched, read at its instant: the line may move on before the
				// settled read. The rest of the screen is the settled read.
				if (line !== null) got.retry = line;
				await attachSemantic(info, want, got);
				// A map whose selectors find nothing on the prototype would pass empty against empty, and a known pair would
				// count that as its known failure; so an empty prototype side fails for real, known or not.
				// (A field may be null on its own: T-09 has no sign at peak.)
				const read = Object.values(want).some((v) => (Array.isArray(v) ? v.length : v !== null));
				if (!read) info.expectedStatus = 'passed';
				expect(read, `the prototype side read nothing: ${JSON.stringify(want)}`).toBe(true);
				expect(got).toEqual(want);
			} else if (tv) {
				const sel = TV_SEMANTIC[pair.screen];
				test.skip(!sel, `no TV semantic map for ${pair.screen} yet (TVS-39)`);
				const [protoSnap, appSnap] = [await readTv(proto, sel!.proto), await settled(page, sel!.app)];
				const [want, got] = at960(protoSnap, appSnap);
				await attachSemantic(info, want, got);
				expect(got).toEqual(want);
			} else {
				const map = PROTO_REGIONS[pair.screen];
				expect(map, `no prototype region map for ${pair.screen}`).toBeTruthy();
				const appSel = Object.fromEntries(Object.keys(map).map((r) => [r, `[data-region="${r}"]`]));
				const [protoSnap, appSnap] = [await regionText(proto, map), await regionText(page, appSel)];
				await attachSemantic(info, protoSnap, appSnap);
				expect(appSnap).toEqual(protoSnap);
			}
		};
		if (tv) test(`app ${title}`, ({ page, tvCore }, info) => appSide(page, tvCore, info));
		else if (phoneSide) test(`app ${title}`, ({ page, core, phone }, info) => appSide(page, core, info, phone));
		else test(`app ${title}`, ({ page, adminCore }, info) => appSide(page, adminCore, info));
	}
}
