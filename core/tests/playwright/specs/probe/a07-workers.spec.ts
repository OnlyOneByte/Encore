// A-07 Workers (#2082) on a real fixture build, previewed (DL-BLD-58): AT-01 to AT-06, quality(page) at the 7 sizes, and
// the worker token's guard: only its last 4 characters ever reach the page, its HTML or the admin snapshot, and only an
// admin gets either. shortcut: AT-04 connects a worker that takes no stems jobs; turning a worker's stems off is A-08's
// flow, which isn't built.
import type { Browser, Page } from '@playwright/test';
import { join } from 'node:path';
import { test, expect, type World } from '../../world/fixtures';
import { startFakeWorker } from '../../world/workers';
import { formatFailures, quality, setBigText, watchQuality } from '../../../parity/quality';
import { t } from '$lib/copy/en-admin';

test.use({ coreEnv: { ENCORE_PREVIEW_UI: '1' } });

const w = t.admin.workers;
const SHOTS = process.env.ADMIN_SHOTS;
const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1280, height: 800 };

async function admin(world: World, browser: Browser, viewport = PHONE): Promise<Page> {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport });
	const page = await context.newPage();
	await world.becomeHost(page);
	return page;
}
const rows = (page: Page) => page.locator('[data-worker]');
const row = (page: Page, id: string) => page.locator(`li:has([data-worker="${id}"])`);
const heading = (page: Page) => page.getByRole('heading', { level: 1, name: w.title });

test('A-07-AT-01: the default box lists Stage GPU, Kitchen laptop, Old mini, with the exact summary', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin/workers?at=theo');
	await expect(heading(page)).toBeVisible();
	await expect(page.getByText(w.summary(3, 1, 1, 1, 0), { exact: true })).toBeVisible();
	await expect(rows(page)).toHaveCount(3);
	expect(await rows(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-worker')))).toEqual([
		'stage-gpu',
		'kitchen-laptop',
		'old-mini'
	]);
	await expect(row(page, 'old-mini')).toHaveAttribute('data-status', 'offline');
	await expect(row(page, 'old-mini')).toContainText(w.jobWhenBack(w.job.align));
	await expect(row(page, 'stage-gpu')).toContainText(w.badge.changed(2));
	await rows(page).first().click();
	await expect(page).toHaveURL(/\/admin\/workers\/stage-gpu/);
	if (SHOTS)
		await page.goBack().then(() => page.screenshot({ path: join(SHOTS, 'a07-default-p390.png'), fullPage: true }));
});

test('A-07-AT-02, AT-04: no worker: the command copies, the token reads only "---- " and 4 characters, and the banner', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: world.baseURL });
	await page.goto('/admin/workers?state=first');
	await expect(page.getByRole('heading', { level: 2, name: w.empty.title })).toBeVisible();
	await expect(page.getByText(w.intro, { exact: true })).toBeVisible();
	await page.getByRole('button', { name: t.admin.copy.label }).click();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(w.empty.cmd);
	await expect(page.locator('.note code').last()).toHaveText('---- 7f3a');
	// With no worker at all the pill says so; the page has no banner (as the prototype).
	await expect(page.getByText(w.blocked.line)).toHaveCount(0);
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a07-first-p390.png'), fullPage: true });
});

test('A-07-AT-04: the one online worker doesn’t split voices: the red banner, exact, and the Box tab says so', async ({
	world,
	browser
}) => {
	const worker = await startFakeWorker(world, { workerId: 'a07-no-stems', capabilities: ['fetch:ytdlp', 'align'] });
	try {
		const page = await admin(world, browser);
		await page.goto('/admin/workers');
		await expect(rows(page)).toHaveCount(1);
		const banner = page.getByRole('status').filter({ hasText: w.blocked.title(t.admin.queue.jobs.stems) });
		await expect(banner).toContainText(w.blocked.line);
		const box = page.getByRole('navigation', { name: t.admin.shell.tabsLabel }).getByRole('link', { name: /^Box/ });
		await expect(box).toContainText(t.admin.shell.dot.cantMake);
		if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a07-blocked-p390.png'), fullPage: true });
	} finally {
		await worker.stop();
	}
});

test('A-07 token guard: the live box shows its own token only as its last 4, in the page, the HTML and the snapshot', async ({
	world,
	browser
}) => {
	const token = world.core.workerToken();
	expect(token, 'the test core made a worker token').toBeTruthy();
	const tail = [...token!].slice(-4).join('');
	const page = await admin(world, browser);
	await page.goto('/admin/workers');
	await expect(page.getByRole('heading', { level: 2, name: w.empty.title })).toBeVisible();
	await expect(page.locator('.note code').last()).toHaveText(`---- ${tail}`);
	expect(await page.content()).not.toContain(token!);
	const snap = await page.request.get('/api/admin/snapshot');
	expect(snap.status()).toBe(200);
	const body = await snap.text();
	expect(body).not.toContain(token!);
	expect(JSON.parse(body).data.box.workerTokenTail).toBe(tail);

	// Not an admin: signed out, or a joined guest, gets neither the page nor the snapshot.
	const out = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
	await out.goto('/admin/workers');
	await expect(out).toHaveURL(/\/admin\/sign-in\?next=/);
	expect((await out.request.get('/api/admin/snapshot')).status()).toBe(401);
	const guest = await world.openPhone('Ana');
	await guest.goto('/admin/workers');
	await expect(heading(guest)).toHaveCount(0);
	expect(await guest.content()).not.toContain(`---- ${tail}`);
	expect((await guest.request.get('/api/admin/snapshot')).status(), 'a joined guest is refused').toBe(403);
});

test('A-07-AT-03: model missing reads on Kitchen laptop, and the nav says "2 to check" with Old mini offline', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser, LAPTOP);
	await page.goto('/admin/workers?state=missing');
	await expect(row(page, 'kitchen-laptop')).toContainText(w.status.missing);
	await expect(row(page, 'kitchen-laptop')).toContainText(w.badge.missing);
	const nav = page.getByRole('navigation', { name: t.admin.shell.navLabel });
	await expect(nav.getByRole('link', { name: /^Workers/ })).toContainText(t.admin.shell.badge.toCheck(2));
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a07-missing-l1280.png'), fullPage: true });
});

test('A-07-AT-05: a worker going away flips its row to Offline within 1 s, and the other row is the same node', async ({
	world,
	browser
}) => {
	const stays = await startFakeWorker(world, { workerId: 'a07-stays' });
	const goes = await startFakeWorker(world, { workerId: 'a07-goes' });
	try {
		const page = await admin(world, browser);
		await page.goto('/admin/workers');
		await expect(rows(page)).toHaveCount(2);
		await expect(row(page, 'a07-goes')).not.toHaveAttribute('data-status', 'offline');
		await row(page, 'a07-stays').evaluate((el) => ((el as HTMLElement & { mark?: number }).mark = 1));
		await goes.stop();
		await expect(row(page, 'a07-goes')).toHaveAttribute('data-status', 'offline', { timeout: 1_000 });
		expect(await row(page, 'a07-stays').evaluate((el) => (el as HTMLElement & { mark?: number }).mark)).toBe(1);
	} finally {
		await stays.stop();
		await goes.stop();
	}
});

test('A-07-AT-06: at 320 × 640 at 130 % nothing scrolls sideways and the first row is in view', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser, { width: 320, height: 640 });
	await page.goto('/admin/workers?at=theo');
	await setBigText(page, true);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
	const first = (await rows(page).first().boundingBox())!;
	expect(first.y).toBeLessThan(640);
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a07-p320-t130.png') });
});

test.describe('on a box without the preview (ENC-ADMA-090)', () => {
	test.use({ coreEnv: {} });
	test('A-07 is live: the admin gets the page', async ({ world, browser }) => {
		const page = await admin(world, browser);
		const res = await page.goto('/admin/workers');
		expect(res?.status()).toBe(200);
		await expect(heading(page)).toBeVisible();
	});
});

const SIZES = [
	{ name: 'p320', viewport: { width: 320, height: 640 }, text: 100 },
	{ name: 'p320', viewport: { width: 320, height: 640 }, text: 130 },
	{ name: 'p390', viewport: PHONE, text: 100 },
	{ name: 'p390', viewport: PHONE, text: 130 },
	{ name: 'l1024', viewport: { width: 1024, height: 768 }, text: 100 },
	{ name: 'l1280', viewport: LAPTOP, text: 100 },
	{ name: 'l1440', viewport: { width: 1440, height: 900 }, text: 100 }
] as const;

for (const size of SIZES)
	test(`A-07-AT-07 quality(page) at ${size.name}, text ${size.text} %`, async ({ world, browser }) => {
		const page = await admin(world, browser, size.viewport);
		await watchQuality(page);
		await page.goto('/admin/workers?at=theo');
		await expect(heading(page)).toBeVisible();
		if (size.text === 130) await setBigText(page, true);
		const failures = await quality(page, { surface: 'admin' });
		expect(failures, formatFailures(failures)).toEqual([]);
		if (SHOTS) await page.screenshot({ path: join(SHOTS, `a07-${size.name}-t${size.text}.png`), fullPage: true });
	});
