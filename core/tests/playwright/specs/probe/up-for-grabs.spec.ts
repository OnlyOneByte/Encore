// Proposal 42, PR 1: when nobody's queued, the TV lobby offers three songs this room sings that are already made.
// Never a song that isn't ready, never one sung tonight, one per artist; the row holds its height, so it comes and goes
// with CLS 0; and the host's switch takes it away whole. `GRABS_SHOTS=<dir>` also writes the frames and a filmstrip.
// See docs/FRONTEND.md#up-for-grabs and docs/SERVER.md#up-for-grabs.
import { test, expect } from '../../world/fixtures';
import { SEL } from '../../world/selectors';
import { startFakeWorker } from '../../world/workers';
import { openBrowseFromHome, queueReady, readySong } from '../../world/actors';
import { GRABS, clearQueue, helloSync, seedGrabs as seed } from '../../world/grabs';
import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// A file-backed DB, so the plays written while core is down are there when it boots again.
test.use({ coreEnv: { ENCORE_EPHEMERAL: '0' } });

const shots = process.env.GRABS_SHOTS;

/** At 1920 and 1280: the lobby stays on screen and the row clears the QR. Frames too, with GRABS_SHOTS. */
async function frames(tv: Page, name: string): Promise<void> {
	if (shots) mkdirSync(shots, { recursive: true });
	for (const [w, h] of [
		[1920, 1080],
		[1280, 720]
	] as const) {
		await tv.setViewportSize({ width: w, height: h });
		await tv.waitForTimeout(500);
		const fit = await tv.evaluate((sel) => {
			const top = document.querySelector('.lobby h1')!.getBoundingClientRect().top;
			const row = document.querySelector(sel)?.getBoundingClientRect();
			const qr = document.querySelector('.lobby .hero')!.getBoundingClientRect();
			return { top, clear: row ? qr.top - row.bottom : 0 };
		}, GRABS);
		expect(fit.top, `${name} at ${w}: the lobby runs off the top`).toBeGreaterThanOrEqual(0);
		expect(fit.clear, `${name} at ${w}: the row runs into the QR`).toBeGreaterThanOrEqual(0);
		if (shots) await tv.screenshot({ path: join(shots, `${name}-${w}.png`) });
	}
	await tv.setViewportSize({ width: 1920, height: 1080 });
}

const titles = (tv: Page) => tv.locator(`${GRABS} .grab b`).allTextContents();

test('the lobby offers the three most-sung ready songs, never one sung tonight or not made, one per artist', async ({
	world
}) => {
	test.setTimeout(180_000);
	await seed(world);
	const tv = await world.openTv();
	await world.openPhone('Ana');
	await expect(tv.locator(SEL.lobby)).toBeVisible();
	await expect.poll(() => titles(tv), { timeout: 15_000 }).toEqual(['Song 1', 'Song 2', 'Song 3']);
	await expect(tv.locator(GRABS)).toContainText('Up for grabs');
	await expect(tv.locator(`${GRABS} .grab`).first()).toContainText('ABBA');
	// Not made (the most played of all), and sung tonight: never offered.
	await expect(tv.locator(GRABS)).not.toContainText('Song 6');
	await expect(tv.locator(GRABS)).not.toContainText('Song 0');
	// Songs only on the wire: no singer's id, name or colour.
	const sync = await helloSync(tv);
	expect(sync.upForGrabs).toHaveLength(3);
	for (const s of sync.upForGrabs as Record<string, unknown>[])
		expect(Object.keys(s).sort()).toEqual(['artist', 'mediaId', 'title']);
	await frames(tv, 'tv-lobby-up-for-grabs');
});

test('a turn being made takes the songs away and an empty queue brings fresh ones, with nothing moving', async ({
	world
}) => {
	test.setTimeout(180_000);
	await seed(world);
	const worker = await startFakeWorker(world, { slowMs: 60_000 });
	try {
		await world.awaitDemoTrack('caroline');
		const tv = await world.openTv();
		const ana = await world.openPhone('Ana');
		await expect.poll(() => titles(tv), { timeout: 15_000 }).toHaveLength(3);
		// The row's own geometry: its height, and its gaps to the line just above it and the QR below. The lobby
		// re-centres when its words change (a pick adds the wait line), so the row's page position is not the measure.
		const box = () =>
			tv.evaluate((sel) => {
				const row = document.querySelector(sel)!;
				const r = row.getBoundingClientRect();
				const above = row.previousElementSibling!.getBoundingClientRect().bottom;
				const below = document.querySelector('.lobby .hero')!.getBoundingClientRect().top;
				return { height: r.height, width: r.width, gapAbove: r.top - above, gapBelow: below - r.bottom };
			}, GRABS);
		const rest = await box();
		const sub = await tv.locator('.lobby h1').boundingBox();

		// Ana picks a song nobody has made: the lobby says so, and the songs fade out where they stood.
		await openBrowseFromHome(ana);
		await ana.locator(SEL.search).fill('caroline');
		await ana
			.locator(SEL.songRow)
			.filter({ hasText: /caroline/i })
			.locator(SEL.singAction)
			.first()
			.click();
		await expect(tv.locator(GRABS)).not.toHaveClass(/\bon\b/, { timeout: 15_000 });
		expect(await box(), 'the row moved when its songs left').toEqual(rest);
		const strip: Promise<void>[] = [];
		if (shots) {
			await tv.waitForTimeout(600);
			await frames(tv, 'tv-lobby-up-for-grabs-making');
			// The fade back in, frame by frame, for the GIF.
			let on = true;
			let i = 0;
			strip.push(
				(async () => {
					while (on && i < 40)
						await tv.screenshot({
							path: join(shots, `fade-${String(i++).padStart(3, '0')}.png`),
							clip: { x: 0, y: sub!.y - 40, width: 1920, height: 260 }
						});
				})()
			);
			setTimeout(() => (on = false), 1_500);
		}

		// The turn goes: the queue is empty again, and the songs fade back in.
		await clearQueue(ana);
		await expect(tv.locator(GRABS)).toHaveClass(/\bon\b/, { timeout: 15_000 });
		await Promise.all(strip);
		expect(await titles(tv)).toEqual(['Song 1', 'Song 2', 'Song 3']);
		expect(await box(), 'the row moved when its songs came back').toEqual(rest);
	} finally {
		await worker.stop();
	}
});

const PHONE_GRABS = '[data-testid="phone-up-for-grabs"]';

test("the queue's empty state offers the same songs, and Sing it starts one with no wait (PR 2)", async ({ world }) => {
	test.setTimeout(180_000);
	await seed(world);
	const tv = await world.openTv();
	const ana = await world.openPhone('Ana');
	await ana.goto('/queue');
	const list = ana.locator(PHONE_GRABS);
	await expect.poll(() => list.locator('.g-title').allTextContents(), { timeout: 15_000 }).toEqual(await titles(tv));
	for (const [w, h] of [
		[390, 844],
		[320, 568]
	] as const) {
		await ana.setViewportSize({ width: w, height: h });
		const sing = list.getByRole('button', { name: 'Sing it' }).first();
		expect((await sing.boundingBox())!.height, `Sing it is a 44 px target at ${w}`).toBeGreaterThanOrEqual(44);
		const fits = await ana.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
		expect(fits, `the queue scrolls sideways at ${w}`).toBe(true);
		if (shots) {
			mkdirSync(shots, { recursive: true });
			await ana.screenshot({ path: join(shots, `phone-queue-up-for-grabs-${w}.png`) });
		}
	}
	await ana.setViewportSize({ width: 390, height: 844 });

	// A ready song is a plain add: it is Ana's turn at once, nothing says it is being made, and the TV's row clears.
	// The seeded songs are stub files, so this probe stops short of the audio itself.
	const first = (await list.locator('.g-title').first().textContent())!;
	// A key this phone last sang the song in rides the add, as on Songs (`rememberedKey`).
	const firstId = ((await helloSync(tv)).upForGrabs as { mediaId: string }[])[0]!.mediaId;
	await ana.evaluate((id) => localStorage.setItem(`encore:key:${id}`, '2'), firstId);
	// With GRABS_SHOTS, the tap frame by frame for the GIF: a few frames before it, then the list leaving.
	let filming = !!shots;
	const film = (async () => {
		for (let i = 0; filming && i < 60; i++)
			await ana.screenshot({ path: join(shots!, `tap-${String(i).padStart(3, '0')}.png`) });
	})();
	if (shots) await ana.waitForTimeout(400);
	await list.getByRole('button', { name: 'Sing it' }).first().click();
	await expect(list).toHaveCount(0, { timeout: 10_000 });
	if (shots) await ana.waitForTimeout(1_200);
	filming = false;
	await film;
	await expect(ana.getByText(first, { exact: true }).first()).toBeVisible();
	await expect(ana.getByText(/Making karaoke/)).toHaveCount(0);
	await expect(tv.locator(GRABS)).not.toHaveClass(/\bon\b/, { timeout: 15_000 });
	const entry = async () =>
		((await helloSync(tv)).entries as unknown as { mediaId: string; keyShift?: number }[]).find(
			(e) => e.mediaId === firstId
		);
	await expect.poll(async () => (await entry())?.keyShift, { timeout: 10_000 }).toBe(2);
});

test('a song on and nothing queued: "Nobody\'s up next" offers the other songs, and the stage shows no row (#1535)', async ({
	world
}) => {
	test.setTimeout(180_000);
	await seed(world);
	// The seeded songs are stub files the TV cannot play, so the song on stage is a demo track the fake worker makes.
	const worker = await startFakeWorker(world, { seconds: 60 });
	try {
		const tv = await world.openTv();
		const ana = await world.openPhone('Ana');
		await readySong(world, ana, 'caroline');
		await queueReady(ana, 'caroline');
		await expect(tv.locator(SEL.lyricsRowCurrent)).toBeVisible({ timeout: 30_000 });

		// Ana's song is on and nobody is after it: every Queue still offers the room's songs, never the one playing.
		// Theo is not singing, so his Queue is the empty state alone.
		const theo = await world.openPhone('Theo');
		for (const p of [ana, theo]) {
			await p.goto('/queue');
			await expect(p.getByText("Nobody's up next")).toBeVisible({ timeout: 15_000 });
			const titles = p.locator(PHONE_GRABS).locator('.g-title');
			await expect(titles).toHaveText(['Song 1', 'Song 2', 'Song 3'], { timeout: 15_000 });
		}
		// The TV is on stage: the lobby, and its row, are not drawn.
		await expect(tv.locator('.lobby')).toHaveCount(0);
		await expect(tv.locator(GRABS)).toHaveCount(0);
		if (shots) mkdirSync(shots, { recursive: true });
		for (const [w, h, big] of [
			[390, 844, false],
			[320, 568, false],
			[320, 568, true]
		] as const) {
			await theo.setViewportSize({ width: w, height: h });
			// 200% text, the browser's text-only zoom, as less-text.spec.ts does it.
			await theo.evaluate((on) => document.documentElement.style.setProperty('font-size', on ? '32px' : ''), big);
			const fits = await theo.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
			expect(fits, `the queue scrolls sideways at ${w}${big ? ' at 200%' : ''}`).toBe(true);
			const tag = `${w}${big ? ' at 200%' : ''}`;
			// The bottom row too (#1587): at 200% text the list is taller than the screen, so it is the one the dock
			// could cover.
			const last = theo.locator(PHONE_GRABS).getByRole('button', { name: 'Sing it' }).last();
			await last.scrollIntoViewIfNeeded();
			const lastBox = (await last.boundingBox())!;
			expect(lastBox.height, `the last Sing it is a 44 px target at ${tag}`).toBeGreaterThanOrEqual(44);
			const dockTop = await theo.locator('.dock').evaluate((d) => d.getBoundingClientRect().top);
			expect(lastBox.y + lastBox.height, `the dock covers the last Sing it at ${tag}`).toBeLessThanOrEqual(dockTop);
			const sing = theo.locator(PHONE_GRABS).getByRole('button', { name: 'Sing it' }).first();
			expect((await sing.boundingBox())!.height, `Sing it is a 44 px target at ${tag}`).toBeGreaterThanOrEqual(44);
			await sing.scrollIntoViewIfNeeded();
			if (shots) await theo.screenshot({ path: join(shots, `phone-nobody-up-next-${w}${big ? '-200' : ''}.png`) });
		}
		if (shots) await tv.screenshot({ path: join(shots, 'tv-stage-no-row-1920.png') });
	} finally {
		await worker.stop();
	}
});

test("the host's switch takes the songs off the wire and the lobby, and puts them back", async ({ world }) => {
	test.setTimeout(180_000);
	await seed(world);
	const tv = await world.openTv();
	const host = await world.openPhone('Host');
	await world.becomeHost(host);
	await expect.poll(() => titles(tv), { timeout: 15_000 }).toHaveLength(3);

	// The switch's page went with #2821; Room settings has no Up for grabs row (D-43), so it is set by the room's route,
	// which still takes the old TV's columns (shim: legacy-adapter, until the TV's switch).
	const grabs = async (on: boolean) =>
		expect((await host.request.put('/api/room/settings', { data: { patch: { upForGrabs: on } } })).ok()).toBe(true);
	await grabs(false);
	// Off: the field is gone from the sync, and the lobby has no row at all.
	await expect(tv.locator(GRABS)).toHaveCount(0, { timeout: 10_000 });
	expect(await helloSync(tv)).not.toHaveProperty('upForGrabs');
	await frames(tv, 'tv-lobby-up-for-grabs-off');
	// And the queue's empty state is today's: no songs, Find a song as the one primary.
	await host.goto('/queue');
	await expect(host.getByRole('link', { name: 'Find a song' })).toBeVisible();
	await expect(host.locator(PHONE_GRABS)).toHaveCount(0);

	await grabs(true);
	await expect.poll(() => titles(tv), { timeout: 10_000 }).toEqual(['Song 1', 'Song 2', 'Song 3']);
});
