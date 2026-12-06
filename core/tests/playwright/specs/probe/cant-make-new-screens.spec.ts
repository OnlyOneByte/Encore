// No dead ends on the new screens (D-11). Ana's next song can't be made (the worker fails its stems): the room snapshot
// reads it `cant` and her turn `failed`, so the line's row, the Now bar and /turn say so, each with Try again and Pick
// another, and the TV never names her Up next. Before, all three read "getting ready" and the TV crowned her.
// Frames for the PR at 390 and 320, and the new TV's (`?ui=next`) Up next and T-05 failure.
import type { Locator, Page, TestInfo } from '@playwright/test';
import { test, expect } from '../../world/fixtures';
import { SEL } from '../../world/selectors';
import { DEMO_LIBRARY } from '../../world/seed';
import { startFakeWorker } from '../../world/workers';
import { openBrowseFromHome, queueReady, readySong } from '../../world/actors';
import { en } from '$lib/copy/en';

// A 40 s song on stage, so Ana's turn waits in front for the whole check; the new screens are previewed (DL-BLD-58).
test.use({
	coreEnv: { ENCORE_PREVIEW_UI: '1' },
	demoLibrary: [[...DEMO_LIBRARY, { file: 'long.wav', seconds: 40, hz: [220] }], { scope: 'test' }]
});

/** The phone's frame at 390, then at 320 with 100 % and 130 % text (the app's own `data-text`), `at` scrolled into
 *  view first; back to 390 at 100 % after. */
async function frames(p: Page, name: string, info: TestInfo, at?: Locator): Promise<void> {
	for (const [w, h, text] of [
		[390, 844, '100'],
		[320, 568, '100'],
		[320, 568, '130']
	] as const) {
		await p.setViewportSize({ width: w, height: h });
		await p.evaluate((v) => document.documentElement.setAttribute('data-text', v), text);
		await at?.scrollIntoViewIfNeeded();
		await p.waitForTimeout(300);
		await p.screenshot({ path: info.outputPath(`${name}-${w}-${text}.png`) });
	}
	await p.evaluate(() => document.documentElement.setAttribute('data-text', '100'));
	await p.setViewportSize({ width: 390, height: 844 });
}

/** Ana takes a turn on a song still to be made, through the row's Sing. */
async function singBelievin(ana: Page): Promise<void> {
	await openBrowseFromHome(ana);
	await ana.locator(SEL.search).fill('believin');
	await ana.locator(SEL.songRow, { hasText: 'believin' }).locator(SEL.singAction).first().click();
}

test("a turn whose song can't be made says so on the line, the Now bar and /turn, and the TV skips it", async ({
	world
}, testInfo) => {
	test.setTimeout(180_000);
	const maya = await world.openPhone('Maya');
	const ready = await startFakeWorker(world);
	try {
		await readySong(world, maya, 'long');
		await readySong(world, maya, 'caroline');
	} finally {
		await ready.stop();
	}
	// From here every making fails at its stems.
	const failing = await startFakeWorker(world, { fail: 'stems' });
	try {
		const tv = await world.openTv();
		await queueReady(maya, 'long');
		const ana = await world.openPhone('Ana');
		await singBelievin(ana);
		// Theo behind her, on a ready song: the TV's Up next is his, past Ana's failed turn in front.
		const theo = await world.openPhone('Theo');
		await queueReady(theo, 'caroline');

		// The TV never names her Up next: her song can't start. Theo, behind her, is. The new TV, as a copy, with Up next
		// on for the whole song (D-44) so the frame is taken now, while Ana's failed turn is in front.
		expect((await tv.locator('.upnext').allTextContents()).join(' ')).not.toContain('Ana');
		const put = await maya.request.put('/api/room/settings', { data: { patch: { tvOnScreen: { next: 'always' } } } });
		expect(put.status()).toBe(200);
		const next = await tv.context().newPage();
		await next.goto('/tv?ui=next');
		const upNext = next.locator('p.next');
		await expect(upNext).toContainText('Theo', { timeout: 15_000 });
		await expect(upNext).not.toContainText('Ana');
		await next.waitForTimeout(600);
		await next.screenshot({ path: testInfo.outputPath('tv-next-up-skips-cant.png') });
		await next.close();

		// The drawer's line: her row says it, with its two ways on.
		await ana.goto('/line');
		const fix = ana.locator('[data-region="row-fix"]');
		await expect(fix).toBeVisible({ timeout: 30_000 });
		await expect(ana.locator('[data-line-row].err')).toContainText(en.line.mineFailed);
		await expect(fix.getByRole('button')).toHaveText([en.line.mineRetry, en.line.minePick]);
		await frames(ana, 'line-row-cant', testInfo, fix);

		// Theo sees her row too, as hers, not his: no "your", and none of her two buttons.
		await theo.goto('/line');
		const hers = theo.locator('[data-line-row].err');
		await expect(hers).toContainText(en.line.othersFailed, { timeout: 15_000 });
		await expect(hers).not.toContainText(en.line.mineFailed);
		await expect(theo.locator('[data-region="row-fix"]')).toHaveCount(0);
		await theo.screenshot({ path: testInfo.outputPath('line-row-cant-others-390.png') });

		// The Now bar, over Discover: never "You're next".
		await ana.goto('/');
		await expect(ana.getByText(en.nowbar.cantMake).first()).toBeVisible();
		await expect(ana.getByText(en.nowbar.youreNext)).toHaveCount(0);
		await frames(ana, 'now-bar-cant', testInfo);

		// /turn: G-25's plate where On deck was, with Try again and Pick another.
		await ana.goto('/turn');
		const turn = ana.locator('[data-turn-screen="cant"][data-fail="cant"]');
		await expect(turn).toBeVisible({ timeout: 10_000 });
		await expect(turn).toContainText(en.turn.fail.cantLead);
		await expect(turn.getByRole('button', { name: en.state.tryAgain })).toBeVisible();
		await expect(turn.getByRole('button', { name: en.turn.fail.pickAnother })).toBeVisible();
		await frames(ana, 'turn-cant', testInfo);

		// Try again makes it again: the same request the old card sent.
		const sent = ana.waitForResponse((r) => r.url().endsWith('/api/process') && r.request().method() === 'POST');
		await turn.getByRole('button', { name: en.state.tryAgain }).click();
		expect((await sent).ok()).toBe(true);
	} finally {
		await failing.stop();
	}
});

test('no maker (D-12): a held row says so, for everyone, and yours has Pick another', async ({ world }, testInfo) => {
	test.setTimeout(120_000);
	// No worker ever: the room's `canMake` turns false once the 10 s boot grace runs out, and Ana's song waits, held.
	const ana = await world.openPhone('Ana');
	await singBelievin(ana);
	const theo = await world.openPhone('Theo');
	for (const p of [ana, theo]) await p.goto('/line');
	const row = (p: typeof ana) => p.locator('[data-line-row]', { hasText: 'believin' });
	await expect(row(ana)).toContainText(en.line.mineHeld, { timeout: 30_000 });
	await expect(row(ana).locator('[data-region="row-fix"]').getByRole('button')).toHaveText([en.line.minePick]);
	await expect(row(theo)).toContainText(en.line.mineHeld);
	await expect(row(theo).locator('[data-region="row-fix"]')).toHaveCount(0);
	await frames(ana, 'line-row-held', testInfo, row(ana));
});

test("between songs, the TV's T-05 says the making failed, then goes back to the lobby", async ({
	world
}, testInfo) => {
	test.setTimeout(120_000);
	const tv = await world.openTv();
	const failing = await startFakeWorker(world, { fail: 'stems' });
	try {
		const ana = await world.openPhone('Ana');
		await singBelievin(ana);
		const failed = tv.locator('.making[data-state="error"]');
		await expect(failed).toBeVisible({ timeout: 30_000 });
		await tv.screenshot({ path: testInfo.outputPath('tv-t05-cant.png') });
		await expect(failed).toBeHidden({ timeout: 10_000 });
	} finally {
		await failing.stop();
	}
});
