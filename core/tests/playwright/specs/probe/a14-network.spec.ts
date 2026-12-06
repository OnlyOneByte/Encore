// A-14 Network and joining (#2092) on a real build, on a real core: Check again, picking the http address and its
// Undo, a new room code behind its confirm, Check again in view at 320 × 640 at 130 %, and who may change the address.
// shortcut: AT-4's TV and old-code halves are the room-code route's (rooms code tests); AT-6 parity runs in the parity
// project.
import type { Browser, Page } from '@playwright/test';
import { join } from 'node:path';
import { test, expect, type World } from '../../world/fixtures';
import { setBigText } from '../../../parity/quality';
import { t } from '$lib/copy/en-admin';

test.use({ coreEnv: { ENCORE_PREVIEW_UI: '1' } });

const n = t.admin.network;
const SHOTS = process.env.ADMIN_SHOTS;
const PHONE = { width: 390, height: 844 };
const PROXY = 'https://encore.example.local';

async function admin(world: World, browser: Browser, viewport = PHONE): Promise<Page> {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport });
	const page = await context.newPage();
	await world.becomeHost(page);
	return page;
}
const checkAgain = (page: Page) => page.getByRole('button', { name: n.check });

test('A-14-AT-01: Check again says Checking…, then the browser and the box both reach the address', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin/network');
	await expect(page.getByRole('heading', { level: 1, name: n.title })).toBeVisible();
	await checkAgain(page).click();
	await expect(page.getByText(n.reach.ok, { exact: true }).last()).toBeVisible();
	await expect(page.getByText(/^Checked from this browser at /)).toBeVisible();
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a14-network-p390.png'), fullPage: true });
});

// The hermetic network gives the box no LAN address to offer, so the page's first read lists one beside the proxy;
// the pick and its Undo are real PUTs.
const HTTP = 'http://192.168.1.20:3000';
test('A-14-AT-02: picking the http address shows the plain-http check; Undo puts https back', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	expect((await page.request.put('/api/admin/network', { data: { joinOrigin: PROXY } })).status()).toBe(200);
	let first = true;
	await page.route('**/api/admin/network', async (route) => {
		if (!first || route.request().method() !== 'GET') return route.continue();
		first = false;
		const real = await (await route.fetch()).json();
		const options = [...real.data.options, { origin: HTTP, kind: 'lan' }];
		await route.fulfill({ json: { ...real, data: { ...real.data, options } } });
	});
	await page.goto('/admin/network');
	await expect(page.getByText(n.https.ok, { exact: true })).toBeVisible();
	await page.getByRole('radio', { name: new RegExp(`^${HTTP}`) }).click();
	await expect(page.getByText(n.address.saved, { exact: true })).toBeVisible();
	await expect(page.getByText(n.https.http, { exact: true })).toBeVisible();
	await expect(page.getByText(n.https.httpLine)).toBeVisible();
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a14-http-p390.png'), fullPage: true });
	await page.getByRole('button', { name: t.admin.library.undo }).click();
	await expect(page.getByText(n.https.ok, { exact: true })).toBeVisible();
	await expect(page.getByRole('radio', { name: new RegExp(`^${PROXY}`) })).toBeChecked();
});

test('A-14-AT-04: a new room code asks first, then the code changes', async ({ world, browser }) => {
	const page = await admin(world, browser);
	await page.goto('/admin/network');
	const caption = page.getByText(/^Room code /);
	await expect(caption).toBeVisible();
	const before = await caption.textContent();
	await page.getByRole('button', { name: new RegExp(`^${n.newCode.row}`) }).click();
	const confirm = page.getByRole('alertdialog', { name: n.newCode.title });
	await expect(confirm).toContainText(n.newCode.body);
	await confirm.getByRole('button', { name: n.newCode.yes }).click();
	await expect(page.getByText(/^New code /)).toBeVisible();
	await expect(caption).not.toHaveText(before ?? '');
});

test('A-14-AT-05: Check again is in view at 320 × 640 at 130 %', async ({ world, browser }) => {
	const page = await admin(world, browser, { width: 320, height: 640 });
	await page.goto('/admin/network');
	await expect(checkAgain(page)).toBeVisible();
	await setBigText(page, true);
	await expect(checkAgain(page)).toBeInViewport();
});

test('A-14-AT-03: only an admin reaches the page or changes the address', async ({ world, browser }) => {
	const out = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
	await out.goto('/admin/network');
	await expect(out).toHaveURL(/\/admin\/sign-in\?next=/);
	expect((await out.request.put('/api/admin/network', { data: { joinOrigin: PROXY } })).status()).toBe(401);
	const guest = await world.openPhone('Ana');
	await guest.goto('/admin/network');
	await expect(guest.getByRole('heading', { level: 1, name: n.title })).toHaveCount(0);
	expect((await guest.request.put('/api/admin/network', { data: { joinOrigin: PROXY } })).status()).toBe(403);
});
