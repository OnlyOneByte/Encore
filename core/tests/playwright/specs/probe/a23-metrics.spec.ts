// A-23 Processing metrics (#2099) on a real build, previewed (DL-BLD-58). Most of it reads the prototype's job log
// through the fixture door (a fixture build, ENCORE_FIXTURES=1 and ENCORE_FIXTURE_JOBS=1, a loopback caller and an
// admin session); Re-make runs on a real core, against a real failed attempt from a failing fake worker.
// shortcut: AT-02 is the unit contract test (fixture-job-log.test.ts) and the parity pairs; AT-10 runs in the parity
// project. The prototype pinned here has 138 attempts in 7 days, 76 on Stage GPU (the spec's 133 → 74 predates it).
import type { Browser, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type World } from '../../world/fixtures';
import { readySong } from '../../world/actors';
import { startFakeWorker } from '../../world/workers';
import { setBigText } from '../../../parity/quality';
import { attemptsCsv } from '$lib/server/jobs/metrics';
import { t } from '$lib/copy/en-admin';

const FIXTURE_JOBS = { ENCORE_FIXTURES: '1', ENCORE_PREVIEW_UI: '1', ENCORE_FIXTURE_JOBS: '1' };
test.use({ coreEnv: FIXTURE_JOBS });

const mt = t.admin.metrics;
const SHOTS = process.env.ADMIN_SHOTS;
const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1280, height: 800 };

// A thrown render (a duplicate key) leaves half of one layout over the other and every locator still finds something.
let pageErrors: string[] = [];
test.beforeEach(() => void (pageErrors = []));
test.afterEach(() => expect(pageErrors, 'errors on the page').toEqual([]));

async function admin(world: World, browser: Browser, viewport = PHONE): Promise<Page> {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport, acceptDownloads: true });
	const page = await context.newPage();
	page.on('pageerror', (e) => pageErrors.push(e.message));
	await world.becomeHost(page);
	return page;
}
const attempts = (page: Page) => page.locator('#mf-n');
const select = (page: Page, field: 'worker' | 'model' | 'type') => page.locator(`#mf-${field}`);
const csvButton = (page: Page) => page.getByRole('button', { name: mt.filter.csv });

test('A-23-AT-01: Stage GPU narrows the attempts, and the CSV is that filter, named for it', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser, LAPTOP);
	await page.goto('/admin/metrics?days=7');
	await expect(attempts(page)).toHaveText(mt.filter.attempts(138));
	await expect(select(page, 'worker')).toHaveAccessibleName(mt.filter.worker);
	await select(page, 'worker').selectOption('stage-gpu');
	await expect(attempts(page)).toHaveText(mt.filter.attempts(76));
	await expect(page).toHaveURL(/[?&]worker=stage-gpu/);
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a23-metrics-l1280.png'), fullPage: true });

	const [download] = await Promise.all([page.waitForEvent('download'), csvButton(page).click()]);
	expect(download.suggestedFilename()).toBe('encore-attempts-7d-stage-gpu.csv');
	const csv = readFileSync((await download.path())!, 'utf8');
	const [header, ...rows] = csv.trim().split('\r\n');
	expect(header).toBe(attemptsCsv([]).trim());
	expect(rows).toHaveLength(76);
	const worker = header!.split(',').indexOf('workerId');
	expect(rows.every((r) => r.split(',')[worker] === 'stage-gpu')).toBe(true);
	await expect(page.getByText(mt.csvToast('encore-attempts-7d-stage-gpu.csv', 76))).toBeVisible();
});

test('A-23-AT-03: at 390 at 130 % the numbers come first, the rest folds, and each chart opens in a sheet', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin/metrics');
	await setBigText(page, true);
	const first = page.locator('.facts dd').first();
	await expect(first).toBeVisible();
	expect((await first.boundingBox())!.y).toBeLessThanOrEqual(400);
	await expect(page.locator('details.about')).not.toHaveAttribute('open');
	for (const field of ['worker', 'model', 'type'] as const) await expect(select(page, field)).toBeHidden();
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a23-metrics-p390.png'), fullPage: true });
	for (const chart of ['trend', 'time', 'fails', 'who'] as const) {
		await page.locator(`button[data-chart="${chart}"]`).click();
		const sheet = page.getByRole('dialog');
		await expect(sheet).toBeVisible();
		await expect(page).toHaveURL(new RegExp(`[?&]chart=${chart}`));
		const wide = await page.evaluate(() => {
			const vw = document.documentElement.clientWidth;
			const all = [...document.querySelectorAll('[role="dialog"] *')];
			return all.filter((el) => el.getBoundingClientRect().right > vw + 1).map((el) => el.tagName);
		});
		expect(wide, `${chart}: wider than the viewport`).toEqual([]);
		await page.goBack();
		await expect(sheet).toBeHidden();
	}
});

test('A-23-AT-04: #fails lands on the Failures heading', async ({ world, browser }) => {
	const page = await admin(world, browser);
	await page.goto('/admin/metrics#fails');
	await expect(page.getByRole('heading', { name: mt.fails.title })).toBeInViewport();
});

test('A-23-AT-05: No match and Too few say so', async ({ world, browser }) => {
	const page = await admin(world, browser);
	await page.goto('/admin/metrics?days=7&worker=gone');
	await expect(page.getByText(mt.noMatch)).toBeVisible();
	await page.goto('/admin/metrics?days=1&worker=stage-gpu');
	await expect(page.getByText(mt.ov.tooFew)).toBeVisible();
});

test('A-23-AT-07: the filters are in the address, so a reload keeps them', async ({ world, browser }) => {
	const page = await admin(world, browser, LAPTOP);
	await page.goto('/admin/metrics');
	await page.getByRole('radio', { name: mt.filter.d30 }).click();
	await select(page, 'type').selectOption('stems');
	await expect(page).toHaveURL(/days=30.*type=stems/);
	await page.reload();
	await expect(select(page, 'type')).toHaveValue('stems');
	await expect(page.getByRole('radio', { name: mt.filter.d30 })).toBeChecked();
});

test('A-23-AT-08, AT-09: the filter row reads at 1024, Download CSV is in view at 1280, the range within a scroll at 320 at 130 %', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser, { width: 1024, height: 768 });
	await page.goto('/admin/metrics');
	await expect(csvButton(page)).toBeVisible();
	const labels = await page
		.locator('.filter .field > label, .filter .field > .lab')
		.evaluateAll((els) =>
			els.map((el) => el.getBoundingClientRect()).map((r) => ({ l: r.left, r: r.right, t: r.top, b: r.bottom }))
		);
	for (const [i, a] of labels.entries())
		for (const b of labels.slice(i + 1))
			expect(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, 'two filter labels overlap').toBe(true);
	// R4B-12: one line, at least the 44 px tap floor (the design system's tap button is 48).
	expect((await csvButton(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
	expect((await csvButton(page).boundingBox())!.height).toBeLessThanOrEqual(48);

	await page.setViewportSize(LAPTOP);
	await expect(csvButton(page)).toBeInViewport();

	await page.setViewportSize({ width: 320, height: 640 });
	await setBigText(page, true);
	const range = page.getByRole('radio', { name: mt.filter.today });
	expect((await range.boundingBox())!.y).toBeLessThanOrEqual(2 * 640);
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('A-23: only an admin reaches the page or its numbers', async ({ world, browser }) => {
	const out = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
	await out.goto('/admin/metrics');
	await expect(out).toHaveURL(/\/admin\/sign-in\?next=/);
	expect((await out.request.get('/api/admin/metrics?days=7')).status()).toBe(401);
	expect((await out.request.get('/api/admin/metrics.csv?days=7')).status()).toBe(401);
	const guest = await world.openPhone('Ana');
	expect((await guest.request.get('/api/admin/metrics?days=7')).status()).toBe(403);
	await guest.goto('/admin/metrics');
	await expect(guest.getByRole('heading', { level: 1, name: mt.title })).toHaveCount(0);
});

test.describe('on a real core, with a real failure', () => {
	test.use({ coreEnv: { ENCORE_PREVIEW_UI: '1' } });

	test('A-23-AT-06: Re-make on a failure queues it, says so, and Queue right now lists it', async ({
		world,
		browser
	}) => {
		const maker = await startFakeWorker(world);
		const phone = await world.openPhone('Theo');
		const title = await readySong(world, phone, 'caroline');
		await maker.stop();
		const id = (await world.awaitDemoTrack('caroline')).id;
		const page = await admin(world, browser, LAPTOP);
		const failing = await startFakeWorker(world, { fail: 'stems-remake' });
		try {
			const remake = () => page.request.post(`/api/admin/library/${id}/remake`, { data: { what: 'sound' } });
			expect((await remake()).status()).toBe(200);
			await expect
				.poll(
					async () => {
						const res = await page.request.get('/api/admin/metrics/failures?days=1');
						return ((await res.json()) as { data: { items: unknown[] } }).data.items.length;
					},
					{ timeout: 30_000, message: 'the remake never failed' }
				)
				.toBeGreaterThan(0);
		} finally {
			await failing.stop();
		}

		await page.goto('/admin/metrics?days=1');
		const row = page.locator('[data-part="failures"] li').filter({ hasText: title }).first();
		await row.getByRole('button', { name: mt.fails.remake }).click();
		await expect(row.getByRole('button', { name: mt.fails.queued })).toBeDisabled();
		await expect(page.getByText(mt.fails.toast(title))).toBeVisible();
		const queue = page.getByRole('region', { name: mt.queue.title });
		await expect(queue.getByText(`${title} · ${t.admin.jobs.name['stems-remake']}`)).toBeVisible();
	});
});

test.describe('on a box without the preview (ENC-ADMA-090)', () => {
	test.use({ coreEnv: {} });
	test('A-23 is live: the admin gets the page', async ({ world, browser }) => {
		const page = await admin(world, browser);
		expect((await page.goto('/admin/metrics'))?.status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1, name: mt.title })).toBeVisible();
	});
});
