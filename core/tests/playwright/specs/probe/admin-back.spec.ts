// 00-shell AdminPage's back link: a nav row's own page drops it from 60em, where the nav already holds the row (the
// prototype's `.back.up`); a page under a row keeps it; the phone keeps it. A-11 Library has none at all: the Status
// tab and the brand link already reach /admin (the prototype's `upOf`).
import { test, expect } from '../../world/fixtures';
import { startFakeWorker } from '../../world/workers';
import { t } from '$lib/copy/en-admin';

test("a nav row's own page drops its back link on the laptop; a page under a row and the phone keep theirs", async ({
	world,
	browser
}) => {
	const up = await startFakeWorker(world, { workerId: 'back-w' });
	try {
		const context = await browser.newContext({ baseURL: world.baseURL, viewport: { width: 1280, height: 800 } });
		const page = await context.newPage();
		await world.becomeHost(page);
		const settings = page.getByRole('main').getByRole('link', { name: t.admin.more.title, exact: true });
		await page.goto('/admin/storage');
		await expect(page.getByRole('heading', { level: 1, name: t.admin.storage.title })).toBeVisible();
		await expect(settings).toBeHidden();
		await page.goto('/admin/workers/back-w');
		await expect(page.getByRole('main').getByRole('link', { name: t.admin.worker.back, exact: true })).toBeVisible();
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/admin/storage');
		await expect(settings).toBeVisible();
	} finally {
		await up.stop();
	}
});

test('A-11 has no back link; the Status tab is the way to /admin', async ({ world, browser }) => {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport: { width: 390, height: 844 } });
	const page = await context.newPage();
	await world.becomeHost(page);
	await page.goto('/admin/library');
	await expect(page.getByRole('heading', { level: 1, name: t.admin.library.title })).toBeVisible();
	await expect(page.getByRole('main').getByRole('link', { name: 'Server admin' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: new RegExp(`^${t.admin.shell.tabs.status}`) })).toHaveAttribute(
		'href',
		'/admin'
	);
});
