// Accounts on a real core (proposal 30 v2, PR 5b; #1653): This machine links to Server admin for the host only; A-18's
// Delete offers Undo and Undo brings the account back; A-18's Merge leaves one. Frames at 390 and 320.
import { test, expect } from '../../world/fixtures';
import { readySong, singOnce } from '../../world/actors';
import { startFakeWorker } from '../../world/workers';
import type { Page } from '@playwright/test';
import { t } from '$lib/copy/en-admin';

const a = t.admin.account;
/** A-17's row for `name`. */
const row = (page: Page, name: string) => page.locator('[data-region="accounts"] li', { hasText: name });

async function frames(page: Page, name: string, shot: (file: string) => string): Promise<void> {
	await page.waitForTimeout(500);
	await page.screenshot({ path: shot(`${name}-390.png`) });
	await page.setViewportSize({ width: 320, height: 568 });
	await page.screenshot({ path: shot(`${name}-320.png`) });
	await page.setViewportSize({ width: 390, height: 844 });
}

/** Kept on this phone, as G-31's Keep sets it (its own probes drive the screen; ENC-YOU-090). */
async function keep(page: Page): Promise<void> {
	expect((await page.request.post('/api/me/keep')).ok()).toBe(true);
}

test('the host deletes an account with Undo and merges two into one', async ({ world }, info) => {
	test.setTimeout(240_000);
	const shot = (f: string) => info.outputPath(f);
	const worker = await startFakeWorker(world);
	try {
		await world.openTv();
		const theo = await world.openPhone('Theo');
		await readySong(world, theo, 'caroline');
		await readySong(world, theo, 'believin');
		const dana = await world.openPhone('Dana');
		await theo.goto('/');
		await singOnce(theo, 'caroline');
		await keep(theo);
		await dana.goto('/');
		await singOnce(dana, 'believin');
		await keep(dana);

		// A guest's This machine has no door to Server admin; the host's does.
		await theo.goto('/settings/server');
		await expect(theo.getByRole('link', { name: 'Server admin' })).toHaveCount(0);
		const host = await world.openPhone('Host');
		await world.becomeHost(host);
		await host.goto('/settings/server');
		await host.getByRole('link', { name: 'Server admin' }).click();
		await host.waitForURL((u) => u.pathname === '/admin');

		// A-17 lists both; each row opens its A-18.
		await host.goto('/admin/accounts');
		await expect(row(host, 'Theo')).toHaveCount(1);
		await expect(row(host, 'Dana')).toHaveCount(1);
		await frames(host, 'admin-accounts', shot);

		// Delete from Theo's A-18, then Undo on A-17: the row comes back.
		await row(host, 'Theo').getByRole('link').first().click();
		await host.locator('.setr', { hasText: a.tidy.delete }).click();
		await host
			.getByRole('alertdialog', { name: a.del.title('Theo') })
			.getByRole('button', { name: a.del.yes })
			.click();
		await expect(host).toHaveURL(/\/admin\/accounts$/);
		await expect(row(host, 'Theo')).toHaveCount(0);
		await frames(host, 'admin-undo', shot);
		await host.getByRole('button', { name: t.admin.library.undo }).click();
		await expect(row(host, 'Theo')).toHaveCount(1);

		// Merge Dana into Theo from Dana's A-18: one account is left.
		await row(host, 'Dana').getByRole('link').first().click();
		await host.locator('.setr', { hasText: a.tidy.merge }).click();
		await host
			.getByRole('dialog', { name: a.merge.pick('Dana') })
			.getByRole('radio', { name: 'Theo' })
			.click();
		await frames(host, 'admin-merge', shot);
		await host
			.getByRole('alertdialog', { name: a.merge.title('Dana', 'Theo') })
			.getByRole('button', { name: a.merge.yes })
			.click();
		await expect(host.getByText(a.toast.merged('Theo'))).toBeVisible();
		await expect(row(host, 'Dana')).toHaveCount(0);
		await host.reload();
		await expect(row(host, 'Theo')).toHaveCount(1);
		await expect(row(host, 'Dana')).toHaveCount(0);
	} finally {
		await worker.stop();
	}
});
