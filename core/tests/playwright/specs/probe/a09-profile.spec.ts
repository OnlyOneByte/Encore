// A-09 Model profile (#2085) on a real build, previewed (DL-BLD-58), with fake workers on a real core: the usage
// counts, a changed default and what a worker's page then says, the Rooms ceiling, the CPU stepper's bounds, the phone's
// back link and tab, the first model row in view at 320 × 640 at 130 %, and who may reach it.
// shortcut: AT-3's second half (the room's C-03 drops its Quality row) is the A-09 switch PR's, which moves that
// control here; AT-7 parity runs in the parity project.
import type { Browser, Page } from '@playwright/test';
import { join } from 'node:path';
import { test, expect, type World } from '../../world/fixtures';
import { startFakeWorker } from '../../world/workers';
import { setBigText } from '../../../parity/quality';
import { t } from '$lib/copy/en-admin';

test.use({ coreEnv: { ENCORE_PREVIEW_UI: '1' } });

const p = t.admin.profile;
const j = t.admin.jobs;
const SHOTS = process.env.ADMIN_SHOTS;
const PHONE = { width: 390, height: 844 };

async function admin(world: World, browser: Browser, viewport = PHONE): Promise<Page> {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport });
	const page = await context.newPage();
	await world.becomeHost(page);
	return page;
}
const stemRow = (page: Page) => page.getByRole('button', { name: new RegExp(`^${j.stemModel.label}`) });
const override = (page: Page, id: string) =>
	page.request.put(`/api/admin/workers/${id}/settings`, {
		data: { stems: { engine: 'demucs', model: 'htdemucs_6s' } }
	});

test('A-09-AT-01, AT-02: the counts say who overrides; a new default reaches a worker that keeps it, not one that changed it', async ({
	world,
	browser
}) => {
	const a = await startFakeWorker(world, { workerId: 'a09-gpu' });
	const b = await startFakeWorker(world, { workerId: 'a09-laptop' });
	try {
		const page = await admin(world, browser);
		expect((await override(page, 'a09-gpu')).status()).toBe(200);
		await page.goto('/admin/profile');
		await expect(page.getByRole('heading', { level: 1, name: p.title })).toBeVisible();
		await expect(page.getByText('1 of 2 workers use this · 1 changed')).toBeVisible();
		if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a09-profile-p390.png'), fullPage: true });

		await stemRow(page).click();
		await page.getByRole('radio', { name: 'HT-Demucs FT' }).click();
		await expect(page.getByText(p.toast.model, { exact: true })).toBeVisible();
		await expect(stemRow(page)).toContainText('HT-Demucs FT');

		await page.goto('/admin/workers/a09-laptop');
		await expect(stemRow(page)).toContainText('HT-Demucs FT');
		await page.goto('/admin/workers/a09-gpu');
		await expect(stemRow(page)).toContainText('HT-Demucs 6-stem');
	} finally {
		await a.stop();
		await b.stop();
	}
});

test('A-09-AT-03: Up to Demucs fine-tuned saves maxQualityRank 20, and says so', async ({ world, browser }) => {
	const page = await admin(world, browser);
	await page.goto('/admin/profile');
	const put = page.waitForRequest((r) => r.url().endsWith('/api/admin/profile') && r.method() === 'PUT');
	await page.getByRole('radio', { name: p.rooms.ft }).click();
	expect((await put).postDataJSON()).toEqual({ maxQualityRank: 20 });
	await expect(page.getByText(p.toast.rooms, { exact: true })).toBeVisible();
	await expect(page.getByRole('radio', { name: p.rooms.ft })).toBeChecked();
	const view = (await (await page.request.get('/api/admin/profile')).json()).data;
	expect(view.profile.maxQualityRank).toBe(20);
});

test('A-09-AT-04: the CPU stepper runs 1 to 10 minutes, and Sooner is disabled at 1', async ({ world, browser }) => {
	const page = await admin(world, browser);
	expect((await page.request.put('/api/admin/profile', { data: { cpuFallbackAfterSec: 120 } })).status()).toBe(200);
	await page.goto('/admin/profile');
	const fewer = page.getByRole('button', { name: p.route.sooner, exact: true });
	await expect(page.getByText(p.route.min(2))).toBeVisible();
	await fewer.click();
	await expect(page.getByLabel(/^Notifications/).getByText(p.toast.saved, { exact: true })).toBeVisible();
	await expect(page.getByText(p.route.min(1))).toBeVisible();
	await expect(fewer).toBeDisabled();
	const view = (await (await page.request.get('/api/admin/profile')).json()).data;
	expect(view.profile.cpuFallbackAfterSec).toBe(60);
});

test('A-09-AT-05, AT-06: the phone says ‹ Workers on the Box tab, and the first model row is in view at 320 × 640 at 130 %', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser, { width: 320, height: 640 });
	await page.goto('/admin/profile');
	await expect(page.getByRole('link', { name: t.admin.worker.back })).toHaveAttribute('href', '/admin/workers');
	await expect(page.getByRole('link', { name: new RegExp(`^${t.admin.shell.tabs.box}`) })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await setBigText(page, true);
	// The first model row is the Download card's, as the prototype orders the cards.
	await expect(page.getByText(j.source.label, { exact: true })).toBeInViewport();
});

test('A-09: only an admin reaches the page or saves the profile', async ({ world, browser }) => {
	const out = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
	await out.goto('/admin/profile');
	await expect(out).toHaveURL(/\/admin\/sign-in\?next=/);
	expect((await out.request.put('/api/admin/profile', { data: { preferGpuForStems: false } })).status()).toBe(401);
	const guest = await world.openPhone('Ana');
	await guest.goto('/admin/profile');
	await expect(guest.getByRole('heading', { level: 1, name: p.title })).toHaveCount(0);
	expect((await guest.request.put('/api/admin/profile', { data: { preferGpuForStems: false } })).status()).toBe(403);
});

test.describe('on a box without the preview (ENC-ADMA-090)', () => {
	test.use({ coreEnv: {} });
	test('A-09 is live: the admin gets the page', async ({ world, browser }) => {
		const page = await admin(world, browser);
		const res = await page.goto('/admin/profile');
		expect(res?.status()).toBe(200);
	});
});
