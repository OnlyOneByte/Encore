// A-11's seed (#2893): /admin/library carries the old Ready shelf's Manage, admin only. Real endpoints, the fake
// worker, a capped media store so the storage bar draws. `A11_SHOTS=<dir>` writes the PR's frames at 390.
import { test, expect } from '../../world/fixtures';
import { readySong } from '../../world/actors';
import { startFakeWorker } from '../../world/workers';
import type { Page } from '@playwright/test';
import type { Media } from '$lib/contract';

test.use({ coreEnv: { ENCORE_MEDIA_MAX_GB: '1' } });

const ids = async (page: Page) =>
	((await page.request.get('/api/library').then((r) => r.json())) as { library: Media[] }).library.map((m) => m.id);
const shoot = (page: Page, name: string) =>
	process.env.A11_SHOTS ? page.screenshot({ path: `${process.env.A11_SHOTS}/${name}.png`, fullPage: true }) : null;

test('A-11 seed: the admin keeps, remakes and deletes, one and many, with Undo; each song opens its A-12 page', async ({
	world
}) => {
	const worker = await startFakeWorker(world);
	try {
		const ana = await world.openPhone('Ana');
		await world.becomeHost(ana);
		await readySong(world, ana, 'caroline');
		await readySong(world, ana, 'bohemian');
		const caroline = (await world.awaitDemoTrack('caroline')).id;
		await ana.setViewportSize({ width: 390, height: 844 });

		await ana.goto('/admin/library');
		await expect(ana.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible();
		const rows = ana.locator('[data-testid="manage-row"]');
		await expect(rows).toHaveCount(2);
		await expect(ana.locator('[data-testid="storage-bar"]')).toBeVisible();
		await expect(ana.getByText(/2 songs · .+ of 1(\.0)? GB/)).toBeVisible();
		await shoot(ana, 'library');

		// One song: Keep from its sheet, and its A-12 page.
		const row = rows.filter({ hasText: /caroline/i });
		await row.locator('button.open').click();
		const sheet = ana.locator('[data-testid="song-sheet"]');
		await sheet.getByRole('switch').click();
		await expect(row).toContainText('Kept');
		await shoot(ana, 'sheet');
		await sheet.getByRole('link', { name: 'Fix lyrics' }).click();
		await expect(ana).toHaveURL(new RegExp(`/admin/library/${caroline}$`));
		await ana.getByRole('link', { name: 'Library' }).click();
		await expect(ana).toHaveURL(/\/admin\/library$/);

		// Many: Select all, Lyrics again; then Keep off and Delete, and Undo brings them back.
		await ana.getByTestId('pick-all').click();
		const bar = ana.getByTestId('bulk-bar');
		await expect(bar).toContainText('2 picked');
		await shoot(ana, 'bulk');
		await bar.getByRole('button', { name: 'Lyrics again' }).click();
		await expect(ana.getByText(/Making the lyrics again for 2 songs|None of those could be made again/)).toBeVisible();
		await ana.getByTestId('pick-all').click();
		await bar.getByRole('button', { name: 'Keep', exact: true }).click();
		await expect(rows.filter({ hasText: 'Kept' })).toHaveCount(2);
		await bar.getByRole('button', { name: 'Keep off' }).click();
		await expect(rows.filter({ hasText: 'Kept' })).toHaveCount(0);
		await bar.getByRole('button', { name: 'Delete' }).click();
		await expect(ana.getByText('2 songs deleted')).toBeVisible();
		await expect(rows).toHaveCount(0);
		await ana.getByRole('button', { name: 'Undo' }).click();
		await expect(rows).toHaveCount(2);
		expect((await ids(ana)).length).toBe(2);
		// The bar went with the Delete: focus is back on Select all once the rows are redrawn.
		await expect(ana.getByTestId('pick-all')).toBeFocused();

		// One of two deleted: Select all stays, and takes the focus straight after the Delete too.
		await rows.first().getByRole('checkbox').click();
		await bar.getByRole('button', { name: 'Delete' }).click();
		await expect(rows).toHaveCount(1);
		await expect(ana.getByTestId('pick-all')).toBeFocused();
		await ana.getByRole('button', { name: 'Undo' }).click();
		await expect(rows).toHaveCount(2);

		// Find: the rows narrow by title or artist, and Select all takes only those.
		const find = ana.getByTestId('library-find');
		await find.fill('carol');
		await expect(rows).toHaveCount(1);
		await expect(ana.getByText(/1 of 2 songs/)).toBeVisible();
		await ana.getByTestId('pick-all').click();
		await shoot(ana, 'find');
		await expect(bar).toContainText('1 picked');
		await bar.getByRole('button', { name: 'Keep', exact: true }).click();
		await find.fill('');
		await expect(rows).toHaveCount(2);
		await expect(rows.filter({ hasText: 'Kept' })).toHaveCount(1);
		await expect(rows.filter({ hasText: 'Kept' })).toContainText(/caroline/i);
		await find.fill('nothing like this');
		await expect(ana.getByText('Nothing here matches.')).toBeVisible();
		await find.fill('');

		// Look for new files: nothing was copied in.
		await ana.getByRole('button', { name: 'Look for new files' }).click();
		await expect(ana.getByText('No new files')).toBeVisible();
	} finally {
		await worker.stop();
	}
});

test("A-11 seed: the room's host who isn't the admin, and a guest, get neither the page nor its routes", async ({
	world
}) => {
	const cy = await world.openPhone('Cy');
	expect((await cy.request.post('/api/room/host')).status()).toBe(200);
	const bo = await world.openPhone('Bo');
	for (const phone of [cy, bo]) {
		await phone.goto('/admin/library');
		await expect(phone).not.toHaveURL(/\/admin\/library$/);
		await expect(phone.locator('[data-testid="manage-row"]')).toHaveCount(0);
		for (const res of [
			await phone.request.get('/api/admin/library/sizes'),
			await phone.request.post('/api/admin/library/bulk', { data: { action: 'delete', mediaIds: ['x'] } }),
			await phone.request.post('/api/admin/library/rescan'),
			// Same song?'s three routes (the #2897 review).
			await phone.request.get('/api/admin/library/same-song'),
			await phone.request.post('/api/admin/library/merge', { data: { keep: 'x', drop: 'y' } }),
			await phone.request.post('/api/admin/library/different', { data: { a: 'x', b: 'y' } })
		])
			expect([401, 403]).toContain(res.status());
	}
});
