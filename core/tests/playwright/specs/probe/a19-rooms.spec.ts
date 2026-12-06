// A-19 Rooms (#2142) on a real build, previewed (DL-BLD-58), on a real core: the open room with its host and locks,
// Release host through its confirm, and the room's phone hearing that room controls are open again.
import type { Browser, Page } from '@playwright/test';
import { test, expect, type World } from '../../world/fixtures';
import { t } from '$lib/copy/en-admin';

test.use({ coreEnv: { ENCORE_PREVIEW_UI: '1' } });

const r = t.admin.rooms;
const SHOTS = process.env.ADMIN_SHOTS;

async function admin(world: World, browser: Browser, width = 390): Promise<Page> {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport: { width, height: 844 } });
	const page = await context.newPage();
	await world.becomeHost(page);
	return page;
}

test('A-19: the room, its host and locks; Release host asks first, then the room is open again', async ({
	world,
	browser
}) => {
	const alex = await world.openPhone('Alex');
	expect((await alex.request.post('/api/room/host')).status()).toBe(200);
	const locks = await alex.request.put('/api/room/host/locks', { data: { locks: ['settings', 'skip'], all: false } });
	expect(locks.ok()).toBe(true);

	const page = await admin(world, browser);
	await page.goto('/admin/rooms');
	await expect(page.getByRole('heading', { level: 1, name: r.title })).toBeVisible();
	await expect(page.getByText(world.code, { exact: true })).toBeVisible();
	await expect(page.getByText('Alex', { exact: true })).toBeVisible();
	// The room's own control order, not the order they were locked in.
	await expect(page.getByText('Skip, Settings locked')).toBeVisible();
	if (SHOTS) await page.screenshot({ path: `${SHOTS}/a19-390.png`, fullPage: true });

	await page.getByRole('button', { name: r.release }).click();
	const dialog = page.getByRole('alertdialog');
	await expect(dialog).toContainText(r.confirmTitle('Alex'));
	await expect(dialog).toContainText(r.confirmBody(world.code));
	if (SHOTS) await page.screenshot({ path: `${SHOTS}/a19-confirm-390.png` });
	await dialog.getByRole('button', { name: r.release }).click();

	await expect(page.getByText(r.released('Alex'))).toBeVisible();
	await expect(page.getByText(r.noHost, { exact: true })).toBeVisible({ timeout: 10_000 });
	await expect(page.getByRole('button', { name: r.release })).toHaveCount(0);
	// Alex is no longer host on the server: taking it again is a fresh take, not a 409.
	expect((await alex.request.post('/api/room/host')).status()).toBe(200);

	if (SHOTS) {
		const wide = await admin(world, browser, 1280);
		await wide.goto('/admin/rooms');
		// Alex took host again above, with no locks now: they went with the release.
		await expect(wide.getByRole('button', { name: r.release })).toBeVisible();
		await expect(wide.getByText(/locked$/)).toHaveCount(0);
		await wide.screenshot({ path: `${SHOTS}/a19-1280.png`, fullPage: true });
	}
});

test.describe('on a box without the preview (ENC-ADMA-090)', () => {
	test.use({ coreEnv: {} });
	test('A-19 is live: the admin gets the page', async ({ world, browser }) => {
		const page = await admin(world, browser);
		expect((await page.goto('/admin/rooms'))?.status()).toBe(200);
	});
});
