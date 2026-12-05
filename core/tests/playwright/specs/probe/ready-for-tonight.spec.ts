// Ready for tonight from the room's side, over D-13's checks (ENC-API-050). The rows are H-04's on /room since #2821
// (h04-checklist.spec holds them); here the check routes are driven and their answers read:
//   * Nothing running: the TV and the karaoke maker are not ready.
//   * A karaoke maker that can't download from YouTube is not ready, and the admin reads the worker's own words.
//   * A TV whose sound is locked: the test sound shows the tap hint on the TV now, before guests; the check asks
//     whether it was heard, and Yes makes it ready.
//   * A lyrics check that never answers is the admin's detail on the maker, never a problem.
//   * A guest reads the checks without admin details; a visitor who never joined is refused every route.
import { test, expect } from '../../world/fixtures';
import { startFakeWorker } from '../../world/workers';
import { requireActivationForPlayback } from '../../world/autoplay';
import type { Browser, Page } from '@playwright/test';
import type { World } from '../../world/fixtures';

// What the real worker sends when both are missing (`hardware.youtube_gap`): what is missing, never a path.
const GAP = {
	code: 'youtube-gap',
	text: 'YouTube downloads will fail without deno on PATH and --remote-components ejs:github in a yt-dlp config'
};
const LOST = {
	code: 'lyrics-unreachable',
	text: "Can't reach the lyrics service, so songs will use heard words, which are less accurate and slower.",
	detail: 'lrcmux: DNS; lrclib: DNS'
};

/** The room's TV on its own context, with its sound locked until a real tap, as a TV wall's is. */
async function lockedTv(browser: Browser, world: World): Promise<Page> {
	const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, baseURL: world.baseURL });
	await ctx.addCookies([world.tvCookie]);
	const tv = await ctx.newPage();
	await requireActivationForPlayback(tv, { gateAudioContext: true, suspendAudioContext: true });
	await tv.goto(`/tv?room=${encodeURIComponent(world.code)}`);
	await tv.locator('.status.on').waitFor({ state: 'attached', timeout: 15_000 });
	return tv;
}

type Check = { id: string; state: string; line: string; details?: string };
const checksOf = async (page: Page) =>
	((await (await page.request.get('/api/room/checks')).json()) as { data: Check[] }).data;
const stateOf = async (page: Page, id: string) => (await checksOf(page)).find((c) => c.id === id)?.state;
const recheck = (page: Page) => page.request.post('/api/room/checks/make/recheck');

test('the host checks the room: each problem says what to do, and fixing it makes it ready', async ({
	browser,
	world
}) => {
	test.setTimeout(120_000);
	const host = await world.openPhone('Host');
	await world.becomeHost(host);

	// Nothing running yet. The phone's checks, `screens` among them, the TV and the maker not ready.
	await expect.poll(() => stateOf(host, 'tv')).toBe('not-ready');
	expect(await stateOf(host, 'make')).toBe('not-ready');
	expect((await checksOf(host)).find((c) => c.id === 'tv')!.line).toContain("The TV isn't showing the party yet.");

	// A karaoke maker that can't download from YouTube, and the room's TV with its sound locked.
	let worker = await startFakeWorker(world, { warnings: [GAP], lyricsNote: LOST, profile: { device: 'cpu' } });
	const tv = await lockedTv(browser, world);
	try {
		await recheck(host);
		await expect.poll(() => stateOf(host, 'tv'), { timeout: 10_000 }).toBe('ready');
		expect(await stateOf(host, 'make')).toBe('not-ready');
		// The worker's own words are the admin's, as the check's details.
		expect((await checksOf(host)).find((c) => c.id === 'make')!.details).toContain('deno on PATH');

		// The test sound on a locked TV: the tap hint shows on the TV now, and the check asks whether it was heard.
		expect((await host.request.post('/api/room/checks/sound/test')).ok()).toBe(true);
		await expect(tv.getByRole('status').filter({ hasText: 'Tap anywhere to start the music' })).toBeVisible();
		await expect.poll(() => stateOf(host, 'sound'), { timeout: 5_000 }).toBe('needs-you');
		expect((await checksOf(host)).find((c) => c.id === 'sound')!.line).toContain(
			'Did you hear the test sound on the TV?'
		);

		// One real tap on the TV plays the chime; whoever heard it says so, and the check is ready.
		await tv.mouse.click(960, 540);
		await expect(tv.getByText('Tap anywhere to start the music')).toHaveCount(0);
		const heard = await host.request.post('/api/room/checks/sound/heard', { data: { heard: true } });
		expect(heard.ok()).toBe(true);
		await expect.poll(() => stateOf(host, 'sound'), { timeout: 5_000 }).toBe('ready');
	} finally {
		await worker.stop();
	}

	// The karaoke maker fixed: ready too.
	worker = await startFakeWorker(world, { profile: { device: 'cpu' } });
	try {
		await host.waitForTimeout(5_100); // the recheck's own rate limit
		await recheck(host);
		await expect.poll(() => stateOf(host, 'make'), { timeout: 10_000 }).toBe('ready');
	} finally {
		await worker.stop();
	}
});

test('a lyrics check that never answers is the admin’s detail on the maker, never a problem', async ({ world }) => {
	const host = await world.openPhone('Host');
	await world.becomeHost(host);
	const worker = await startFakeWorker(world, { lyricsNote: 'silent' });
	try {
		// The old page ran Check again on opening; here the maker is asked to look again once it is connected, as
		// H-04's Check again does, and the 2 s answer window is left to run out (a second ask would restart it).
		await expect.poll(() => stateOf(host, 'make'), { timeout: 10_000 }).not.toBe('not-ready');
		await recheck(host);
		await expect
			.poll(async () => (await checksOf(host)).find((c) => c.id === 'make')?.details ?? '', { timeout: 10_000 })
			.toContain("didn't answer");
		expect(await stateOf(host, 'make')).toBe('ready');
	} finally {
		await worker.stop();
	}
});

test('a guest reads the checks without admin details; a visitor who never joined is refused', async ({
	world,
	browser
}) => {
	const guest = await world.openPhone('Bo');
	const mine = await checksOf(guest);
	expect(mine.length).toBe(7);
	// A guest's copy carries no admin-only details.
	expect(mine.every((c) => !('details' in c))).toBe(true);

	const ctx = await browser.newContext({ baseURL: world.baseURL });
	const stranger = await ctx.newPage();
	// The old Ready page went with #2821; its checks are C-01's H-04 now, on /room.
	await stranger.goto('/room');
	await expect(stranger).toHaveURL(/\/join\?next=%2Froom$/);
	expect((await stranger.request.get('/api/room/checks')).status()).toBe(401);
	expect((await stranger.request.post('/api/room/checks/make/recheck')).status()).toBe(401);
	expect((await stranger.request.post('/api/room/checks/sound/test')).status()).toBe(401);
	// Joined, they land back on the page they asked for, and Back never shows the join form (G-01-AT-03).
	await stranger.keyboard.type(world.code);
	await stranger.keyboard.press('Enter');
	await expect(stranger).toHaveURL(new RegExp(`/join/${world.code}\\?next=%2Froom$`));
	await stranger.getByRole('textbox').fill('Cy');
	await stranger.getByRole('button', { name: "I'm in" }).click();
	await expect(stranger).toHaveURL(/\/room$/);
	await expect.poll(async () => (await checksOf(stranger)).length).toBe(7);
	await ctx.close();
});
