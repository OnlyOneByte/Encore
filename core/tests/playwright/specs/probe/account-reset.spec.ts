// The host's reset code on real phones (proposal 30 v2, PR 5): Theo saves a login and forgets the password; the
// admin reads out a one-time code from his A-18; a new phone uses it to set a new password and joins as Theo. The code
// works once. Frames at 390 and 320.
import { test, expect } from '../../world/fixtures';
import { SEL } from '../../world/selectors';
import { readySong, singOnce } from '../../world/actors';
import { startFakeWorker } from '../../world/workers';
import { stageClear } from './audio-probe-support';
import type { Page } from '@playwright/test';
import { en } from '$lib/copy/en';
import { t } from '$lib/copy/en-admin';

const a = t.admin.account;

async function frames(page: Page, name: string, shot: (file: string) => string): Promise<void> {
	// Let the sheet or dialog finish rising, so the frame is the settled screen.
	await page.waitForTimeout(500);
	await page.screenshot({ path: shot(`${name}-390.png`) });
	await page.setViewportSize({ width: 320, height: 568 });
	await page.screenshot({ path: shot(`${name}-320.png`) });
	await page.setViewportSize({ width: 390, height: 844 });
}

test('the host gives Theo a reset code, and a new phone uses it once', async ({ world, browser }, info) => {
	test.setTimeout(240_000);
	const shot = (f: string) => info.outputPath(f);
	const worker = await startFakeWorker(world);
	try {
		await world.openTv();
		const theo = await world.openPhone('Theo');
		await readySong(world, theo, 'caroline');
		await theo.goto('/');
		await singOnce(theo, 'caroline');
		// Kept, with a login, as G-31 and G-32 set them (their own probes drive those screens; ENC-YOU-090).
		expect((await theo.request.post('/api/me/keep')).ok()).toBe(true);
		const made = await theo.request.put('/api/me/password', { data: { username: 'theo', password: 'moon river 77' } });
		expect(made.ok()).toBe(true);
		await stageClear(world.baseURL);

		// The admin makes a code on Theo's A-18.
		const host = await world.openPhone('Maya');
		await world.becomeHost(host);
		const list = (await (await host.request.get('/api/admin/accounts')).json()) as {
			data: { items: { personId: string; name: string }[] };
		};
		const theoId = list.data.items.find((r) => r.name === 'Theo')!.personId;
		await host.goto(`/admin/accounts/${theoId}`);
		const resetRow = host.locator('.setr', { hasText: a.signIn.reset });
		await expect(resetRow).toBeVisible();
		await frames(host, 'admin-account', shot);
		await resetRow.click();
		await host
			.getByRole('alertdialog', { name: a.resetConfirm.title('Theo') })
			.getByRole('button', { name: a.resetConfirm.yes })
			.click();
		const dialog = host.getByRole('dialog', { name: a.code.title('Theo') });
		const code = ((await dialog.locator('[data-region="reset-code"]').textContent()) ?? '').trim();
		expect(code).toMatch(/^[A-Z2-9]{8}$/);
		await frames(host, 'reset-code', shot);
		await dialog.getByRole('button', { name: a.code.done }).click();

		// A new phone: G-04's Log in, then Use a reset code: the code (typed in lower case) and a new password. A wrong
		// code first, then the real one, which keeps the phone for Theo and joins as him.
		const l = en.join.login;
		const ctx = await browser.newContext({ baseURL: world.baseURL, viewport: { width: 390, height: 844 } });
		const other = await ctx.newPage();
		await other.goto(`/join/${encodeURIComponent(world.code)}/login`);
		const sheet = other.getByRole('dialog', { name: l.title });
		await sheet.getByRole('button', { name: l.reset }).click();
		const reset = other.getByRole('dialog', { name: l.reset });
		await reset.getByLabel(l.name).fill('theo');
		await reset.getByLabel(l.code).fill('WRONG234');
		await reset.getByLabel(l.newPassword).fill('new song 2026');
		await reset.getByRole('button', { name: l.resetCta }).click();
		await expect(reset.getByRole('alert')).toContainText(l.wrongCode);
		await reset.getByLabel(l.code).fill(code.toLowerCase());
		await frames(other, 'reset-sheet', shot);
		await reset.getByRole('button', { name: l.resetCta }).click();
		// Home, to Discover.
		await other.locator(SEL.discover).waitFor({ timeout: 15_000 });
		const me = (await other.request.get('/api/me').then((r) => r.json())) as { singer: { displayName: string } };
		expect(me.singer.displayName).toBe('Theo');

		// The code is spent, and Theo's old phone is signed out.
		const again = await other.request.post('/api/account/reset', {
			data: { username: 'theo', code, password: 'another one 99' }
		});
		expect(again.status()).toBe(401);
		const preview = await theo.request.get(`/api/join/${world.code}`).then((r) => r.json());
		expect(preview.data.you).toBeUndefined();
		await ctx.close();
	} finally {
		await worker.stop();
	}
});
