// A-12's seed (#2822): /admin/library/[mediaId] carries the old song page's Which lyrics and Timing, admin only,
// reached from A-11's song sheet. Real endpoints and a fake worker; the paste's re-time is the worker's.
import { test, expect } from '../../world/fixtures';
import { DEMO_LIBRARY } from '../../world/seed';
import { startFakeWorker } from '../../world/workers';
import { readySong } from '../../world/actors';
import type { Page } from '@playwright/test';

const LONG = { file: 'long-take.wav', seconds: 36, hz: [196, 246.94] };
test.use({ demoLibrary: [[...DEMO_LIBRARY, LONG], { scope: 'test' }] });

/** `A12_SHOTS=<dir>` writes the PR's frames: the page at 390 and 320. */
async function shoot(page: Page, name: string): Promise<void> {
	const dir = process.env.A12_SHOTS;
	if (!dir) return;
	for (const width of [390, 320]) {
		await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
		await page.screenshot({ path: `${dir}/${name}-${width}.png`, fullPage: true, animations: 'disabled' });
	}
	await page.setViewportSize({ width: 390, height: 844 });
}

const audit = async (page: Page, id: string) =>
	((await (await page.request.get(`/api/audit/${id}`)).json()) as { media?: Record<string, unknown> }).media ?? {};

test('A-12 seed: the admin opens a song from the library, pastes its lyrics and nudges them', async ({ world }) => {
	const worker = await startFakeWorker(world, { seconds: 36 });
	try {
		const ana = await world.openPhone('Ana');
		await world.becomeHost(ana);
		await readySong(world, ana, 'long');
		const track = await world.awaitDemoTrack('long');

		// From A-11: the song's sheet links to its A-12 page.
		await ana.goto('/admin/library');
		await ana.locator('[data-testid="manage-row"]').filter({ hasText: track.title }).locator('button.open').click();
		await ana.locator('[data-testid="song-sheet"]').getByRole('link', { name: 'Fix lyrics' }).click();
		await expect(ana).toHaveURL(new RegExp(`/admin/library/${track.id}$`));
		await expect(ana.getByRole('heading', { level: 1, name: track.title })).toBeVisible();
		const lyrics = ana.getByRole('region', { name: 'Which lyrics' });
		await expect(ana.getByRole('heading', { level: 2, name: 'Timing' })).toBeVisible();
		await shoot(ana, 'a12-auto');

		// Paste: the worker re-times it.
		await lyrics.getByRole('button', { name: /Lyrics/ }).click();
		await ana.getByRole('button', { name: 'Paste my own' }).click();
		await ana.getByRole('textbox', { name: 'Paste lyrics' }).fill('one line\nanother line');
		await ana.getByRole('button', { name: 'Use these lyrics' }).click();
		await expect
			.poll(async () => String((await audit(ana, track.id)).lyricsRef ?? ''), { timeout: 20_000 })
			.toContain('-edit-r');

		// Timing: two taps earlier is 100 ms early, stored.
		await ana.reload();
		const earlier = ana.getByRole('button', { name: 'Earlier' });
		await earlier.click();
		await earlier.click();
		await expect.poll(async () => (await audit(ana, track.id)).lyricsOffsetMs).toBe(-100);
		await shoot(ana, 'a12-fixed');
	} finally {
		await worker.stop();
	}
});

test('A-12 seed: a phone that is not the admin never gets the page', async ({ world }) => {
	const bo = await world.openPhone('Bo');
	const track = await world.awaitDemoTrack();
	await bo.goto(`/admin/library/${track.id}`);
	await expect(bo).not.toHaveURL(/\/admin\/library\//);
	await expect(bo.getByRole('region', { name: 'Which lyrics' })).toHaveCount(0);
});

test("A-12 seed: the room's host who isn't the admin gets neither the page nor the lyrics routes", async ({
	world
}) => {
	const cy = await world.openPhone('Cy');
	// The room's opt-in host (D-02): room controls, not the box's admin (owner decision 6.3).
	expect((await cy.request.post('/api/room/host')).status()).toBe(200);
	const track = await world.awaitDemoTrack();
	await cy.goto(`/admin/library/${track.id}`);
	await expect(cy).not.toHaveURL(/\/admin\/library\//);
	await expect(cy.getByRole('region', { name: 'Which lyrics' })).toHaveCount(0);
	// The routes the page saves through refuse it too.
	const id = encodeURIComponent(track.id);
	const put = await cy.request.put(`/api/admin/library/${id}/lyrics`, { data: { offsetMs: -100, rev: 0 } });
	expect([401, 403]).toContain(put.status());
	const undo = await cy.request.post(`/api/admin/library/${id}/lyrics/undo`, { data: { undo: 'x' } });
	expect([401, 403]).toContain(undo.status());
});
