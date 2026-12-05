// A-13 Storage (#2091) on a real build, previewed (DL-BLD-58), on a real core: Clear space through its confirm, the
// low banner and its hidden-by line on the fixture box, a 409 stale reopening the confirm with the server's figures,
// Clear space in view, and who may reach it.
// shortcut: AT-5 (the same numbers as the phone's check) holds by construction, both read the snapshot's `storage`
// (pinned by admin-snapshot tests); AT-7 parity runs in the parity project.
import type { Browser, Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type World } from '../../world/fixtures';
import { setBigText } from '../../../parity/quality';
import { t } from '$lib/copy/en-admin';

test.use({ coreEnv: { ENCORE_PREVIEW_UI: '1' } });

const st = t.admin.storage;
const SHOTS = process.env.ADMIN_SHOTS;
const PHONE = { width: 390, height: 844 };

async function admin(world: World, browser: Browser, viewport = PHONE): Promise<Page> {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport });
	const page = await context.newPage();
	await world.becomeHost(page);
	return page;
}
/** A thumbnail no song uses: Clear space always takes it (storage.ts), so there is something to clear. */
function orphanThumb(world: World, bytes = 150_000_000) {
	const dir = join(world.mediaDir, 'derived', 'thumbs');
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, '0123456789abcdef0123456789abcdef.jpg'), Buffer.alloc(bytes, 1));
}
const clearRow = (page: Page) => page.getByRole('button', { name: /^Clear [\d.]+ GB of made files/ });

test('A-13-AT-01: Clear space asks first with the server’s figures, clears, and then there is nothing to clear', async ({
	world,
	browser
}) => {
	orphanThumb(world);
	const page = await admin(world, browser);
	await page.goto('/admin/storage');
	await expect(page.getByText(st.part.thumbs.label, { exact: true })).toBeVisible();
	await expect(clearRow(page)).toContainText(st.clear.row('0.2'));
	// The conductor's ruling: the row is plain, as the prototype's; the danger is the confirm's.
	await expect(clearRow(page)).not.toHaveClass(/\bdanger\b/);
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a13-storage-p390.png'), fullPage: true });
	await clearRow(page).click();
	const confirm = page.getByRole('alertdialog', { name: st.clear.confirmTitle('0.2') });
	await expect(confirm).toContainText(st.clear.confirmBody(0));
	await confirm.getByRole('button', { name: st.clear.yes }).click();
	await expect(page.getByText(st.clear.done('0.2'), { exact: true })).toBeVisible();
	await expect(clearRow(page)).toBeDisabled();
	await expect(page.getByText(st.nothing)).toBeVisible();
});

test('A-13-AT-02, AT-03: the low box says so in a banner, with who hid it from the phones', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin/storage?state=storagelow');
	await expect(page.getByText(st.low.title)).toBeVisible();
	await expect(page.getByText(st.low.line(1))).toBeVisible();
	await expect(page.getByText(/^Hidden on phones by/)).toHaveCount(0);
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a13-low-p390.png'), fullPage: true });
	await page.goto('/admin/storage?state=hidden');
	await expect(page.getByText(st.hiddenBy('Ruth', 'admin'))).toBeVisible();
});

test('A-13-AT-04: a 409 stale reopens the confirm with the server’s new figures', async ({ world, browser }) => {
	orphanThumb(world);
	const page = await admin(world, browser);
	let once = true;
	await page.route('**/api/admin/storage/clear', async (route) => {
		if (!once) return route.continue();
		once = false;
		await route.fulfill({
			status: 409,
			contentType: 'application/json',
			body: JSON.stringify({
				ok: false,
				code: 'stale',
				retryable: false,
				detail: { gb: '0.4', songs: '3', bytes: '400000000' }
			})
		});
	});
	await page.goto('/admin/storage');
	await clearRow(page).click();
	await page.getByRole('alertdialog').getByRole('button', { name: st.clear.yes }).click();
	const fresh = page.getByRole('alertdialog', { name: st.clear.confirmTitle('0.4') });
	await expect(fresh).toBeVisible();
	await expect(fresh).toContainText(st.clear.confirmBody(3));
});

test('A-13 §5: a clear that skips files in use says some couldn’t be cleared', async ({ world, browser }) => {
	orphanThumb(world);
	const page = await admin(world, browser);
	await page.route('**/api/admin/storage/clear', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ ok: true, data: { clearedBytes: 100_000_000, skipped: 1 } })
		})
	);
	await page.goto('/admin/storage');
	await clearRow(page).click();
	await page.getByRole('alertdialog').getByRole('button', { name: st.clear.yes }).click();
	await expect(page.getByText(st.partial('0.1'), { exact: true })).toBeVisible();
});

// At 320 × 640 at 130 % the four part rows stack (A-13 §3) and Clear space is about 100 px past one screen of scroll:
// accepted by the conductor, so it is pinned as reachable.
test('A-13-AT-06: Clear space is in view at 390 × 844, and reachable at 320 × 640 at 130 %', async ({
	world,
	browser
}) => {
	orphanThumb(world);
	const page = await admin(world, browser);
	await page.goto('/admin/storage');
	await expect(clearRow(page)).toBeInViewport();
	await page.setViewportSize({ width: 320, height: 640 });
	await setBigText(page, true);
	await clearRow(page).scrollIntoViewIfNeeded();
	await expect(clearRow(page)).toBeInViewport();
});

test('A-13: only an admin reaches the page or clears', async ({ world, browser }) => {
	const out = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
	await out.goto('/admin/storage');
	await expect(out).toHaveURL(/\/admin\/sign-in\?next=/);
	expect((await out.request.post('/api/admin/storage/clear', { data: { expectBytes: 0 } })).status()).toBe(401);
	const guest = await world.openPhone('Ana');
	await guest.goto('/admin/storage');
	await expect(guest.getByRole('heading', { level: 1, name: st.title })).toHaveCount(0);
	expect((await guest.request.post('/api/admin/storage/clear', { data: { expectBytes: 0 } })).status()).toBe(403);
});

test.describe('on a box without the preview (PH-01: A-13 switches with ENC-ADMA-090)', () => {
	test.use({ coreEnv: {} });
	test('A-13 is not there yet: the admin gets a 404', async ({ world, browser }) => {
		const page = await admin(world, browser);
		expect((await page.goto('/admin/storage'))?.status()).toBe(404);
	});
});
