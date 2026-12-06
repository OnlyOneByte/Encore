// A-15 Sources (#2093) on a real build, previewed (DL-BLD-58): the fixture box's default copy with its env names in
// mono, a worker's YouTube warning, workers that differ, the first check in view at 320 × 640 at 130 %, a box with no
// worker, and who may reach it. AT-05 parity runs in the parity project.
import type { Browser, Page } from '@playwright/test';
import { join } from 'node:path';
import { test, expect, type World } from '../../world/fixtures';
import { setBigText } from '../../../parity/quality';
import { t } from '$lib/copy/en-admin';
import type { SourcesInfo } from '$lib/contract/admin-http';

test.use({ coreEnv: { ENCORE_PREVIEW_UI: '1' } });

const so = t.admin.sources;
const SHOTS = process.env.ADMIN_SHOTS;

async function admin(world: World, browser: Browser, viewport = { width: 390, height: 844 }): Promise<Page> {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport });
	const page = await context.newPage();
	await world.becomeHost(page);
	return page;
}
/** Answers `GET /api/admin/sources` with this, as the core would. */
const answer = (page: Page, data: SourcesInfo) =>
	page.route('**/api/admin/sources', (r) => r.fulfill({ json: { ok: true, data } }));
const base = (over: Partial<SourcesInfo['checks']['youtube']> = {}): SourcesInfo => ({
	audio: [{ id: 'ytdlp', label: 'YouTube (yt-dlp)' }],
	checks: { youtube: { ok: true, by: ['Stage GPU'], ...over }, lyrics: { ok: true, providers: ['LRCLIB'] } },
	env: []
});
const check = (page: Page, title: string) => page.locator('li.row').filter({ hasText: title });

test('A-15-AT-01: the default copy, with each env name in mono', async ({ world, browser }) => {
	const page = await admin(world, browser);
	await page.goto('/admin/sources?at=theo');
	await expect(page.getByRole('heading', { level: 1, name: so.title })).toBeVisible();
	await expect(page.getByText(so.sub)).toBeVisible();
	const audio = page.getByRole('radio', { name: so.audio.yt, exact: true });
	await expect(audio).toHaveAttribute('aria-checked', 'true');
	await expect(audio).toContainText(so.audio.ytHelp);
	await expect(check(page, so.yt.ok)).toContainText(so.yt.okLine('Stage GPU and Kitchen laptop'));
	await expect(check(page, so.lyrics.ok)).toContainText(so.lyrics.okLine);
	const env = page.locator('.envr');
	await expect(env.locator('b')).toHaveText([so.env.annotate, so.env.offline, so.env.providers]);
	await expect(env.locator('small:not(.per)')).toHaveText([
		'ENCORE_ANNOTATE',
		`ENCORE_OFFLINE: ${so.env.offlineHelp}`,
		'ENCORE_LRCMUX_URL, ENCORE_LRCLIB_URL'
	]);
	await expect(env.locator('.val')).toHaveText([so.env.on, so.env.off, so.env.defaults]);
	const mono = await env.locator('code').evaluateAll((els) => els.map((e) => getComputedStyle(e).fontFamily));
	expect(mono).toHaveLength(4);
	for (const f of mono) expect(f).toMatch(/mono/i);
	await expect(page.getByText(so.env.note)).toBeVisible();
	if (!SHOTS) return;
	await page.screenshot({ path: join(SHOTS, 'a15-sources-p390.png'), fullPage: true });
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.screenshot({ path: join(SHOTS, 'a15-sources-w1280.png'), fullPage: true });
});

test('A-15-AT-02: a worker’s YouTube warning is the `no` row, with its line', async ({ world, browser }) => {
	const page = await admin(world, browser);
	await answer(
		page,
		base({ ok: false, by: [], warning: { worker: 'Stage GPU', line: 'ERROR: [youtube] Sign in to confirm' } })
	);
	await page.goto('/admin/sources');
	const row = check(page, so.yt.fail);
	await expect(row).toHaveAttribute('data-level', 'no');
	await expect(row).toContainText(so.yt.failLine('Stage GPU'));
	await expect(row).toContainText('ERROR: [youtube] Sign in to confirm');
	await expect(row).toContainText(so.yt.failTail);
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a15-sources-ytfail-p390.png'), fullPage: true });
});

test('A-15-AT-03: two workers with different ENCORE_OFFLINE read "Differs", one line each', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await answer(page, {
		...base(),
		env: [{ key: 'ENCORE_OFFLINE', perWorker: { 'Stage GPU': '1', 'Kitchen laptop': '0' } }]
	});
	await page.goto('/admin/sources');
	const row = page.locator('.envr').filter({ hasText: so.env.offline });
	await expect(row.locator('.val')).toHaveText(so.env.differs);
	await expect(row.locator('.per')).toHaveText(['Stage GPU: On', 'Kitchen laptop: Off']);
});

test('A-15-AT-04: the first check row is in view at 320 × 640 at 130 %', async ({ world, browser }) => {
	const page = await admin(world, browser, { width: 320, height: 640 });
	await page.goto('/admin/sources?at=theo');
	await setBigText(page, true);
	await expect(check(page, so.yt.ok)).toBeInViewport();
});

test('A-15 §5: a box with no worker says no worker has checked yet, and each setting reads "–"', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin/sources');
	await expect(check(page, so.noWorker)).toHaveAttribute('data-level', 'off');
	await expect(page.locator('.envr .val')).toHaveText(['–', '–', '–']);
});

test('A-15: only an admin reaches the page or its data', async ({ world, browser }) => {
	const out = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
	await out.goto('/admin/sources');
	await expect(out).toHaveURL(/\/admin\/sign-in\?next=/);
	expect((await out.request.get('/api/admin/sources')).status()).toBe(401);
});

test.describe('on a box without the preview (ENC-ADMA-090)', () => {
	test.use({ coreEnv: {} });
	test('A-15 is live: the admin gets the page', async ({ world, browser }) => {
		const page = await admin(world, browser);
		expect((await page.goto('/admin/sources'))?.status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1, name: so.title })).toBeVisible();
	});
});
