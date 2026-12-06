// A-08 Worker detail (#2083) on a real build, previewed (DL-BLD-58), with fake workers on a real core: a job turned off
// (and the last online worker's confirm), Forget with Undo, Rename, the offline state, the unknown id and who may reach
// it; then the models: a pick, its Reset and Undo, the phone's picker sheet, a refused model, and the slider's words.
// shortcut: the fake worker lists no stems in its catalogue, so "Not on this worker" is pinned by worker-models.test.ts;
// AT-11's parity runs in the parity project.
import type { Browser, Page } from '@playwright/test';
import { join } from 'node:path';
import { test, expect, type World } from '../../world/fixtures';
import { startFakeWorker } from '../../world/workers';
import { setBigText } from '../../../parity/quality';
import { t } from '$lib/copy/en-admin';

test.use({ coreEnv: { ENCORE_PREVIEW_UI: '1' } });

const w = t.admin.worker;
const j = t.admin.jobs;
const SHOTS = process.env.ADMIN_SHOTS;
const PHONE = { width: 390, height: 844 };

async function admin(world: World, browser: Browser, viewport = PHONE): Promise<Page> {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport });
	const page = await context.newPage();
	await world.becomeHost(page);
	return page;
}
const stems = (page: Page) => page.getByRole('switch', { name: j.let.stems });
const open = async (page: Page, id: string) => {
	await page.goto(`/admin/workers/${id}`);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
};

test('A-08-AT-04: another online worker splits voices, so turning stems off asks nothing', async ({
	world,
	browser
}) => {
	const a = await startFakeWorker(world, { workerId: 'a08-a' });
	const b = await startFakeWorker(world, { workerId: 'a08-b' });
	try {
		const page = await admin(world, browser);
		await open(page, 'a08-a');
		await expect(stems(page)).toHaveAttribute('aria-checked', 'true');
		await stems(page).click();
		await expect(page.getByRole('alertdialog')).toHaveCount(0);
		await expect(page.getByText(w.toast.noLonger('a08-a', j.noun.stems))).toBeVisible();
		await expect(stems(page)).toHaveAttribute('aria-checked', 'false');
		if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a08-online-p390.png'), fullPage: true });
	} finally {
		await a.stop();
		await b.stop();
	}
});

test('A-08-AT-03: the last online worker for stems asks first; Turn it off blocks the box; Undo turns it back on', async ({
	world,
	browser
}) => {
	const only = await startFakeWorker(world, { workerId: 'a08-only' });
	try {
		const page = await admin(world, browser);
		await open(page, 'a08-only');
		await stems(page).click();
		const confirm = page.getByRole('alertdialog');
		await expect(confirm).toContainText(w.lastOff.title);
		await expect(confirm).toContainText(w.lastOff.body('a08-only', t.admin.queue.jobs.stems));
		await confirm.getByRole('button', { name: w.lastOff.yes }).click();
		await expect(stems(page)).toHaveAttribute('aria-checked', 'false');
		const box = page.getByRole('navigation', { name: t.admin.shell.tabsLabel }).getByRole('link', { name: /^Box/ });
		await expect(box).toContainText(t.admin.shell.dot.cantMake);
		await page.getByRole('button', { name: t.admin.library.undo }).click();
		await expect(stems(page)).toHaveAttribute('aria-checked', 'true');
	} finally {
		await only.stop();
	}
});

test('A-08-AT-05, AT-08: an offline worker: the banner, Test disabled with its reason, Forget, and Undo brings it back', async ({
	world,
	browser
}) => {
	const gone = await startFakeWorker(world, { workerId: 'a08-gone' });
	await gone.stop();
	const page = await admin(world, browser);
	await open(page, 'a08-gone');
	await expect(page.getByText(w.offline.line)).toBeVisible();
	const testButton = page.getByRole('button', { name: w.test });
	await expect(testButton).toBeDisabled();
	await expect(testButton).toHaveAccessibleDescription(new RegExp(w.testOffline));
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a08-offline-p390.png'), fullPage: true });
	await page.getByRole('button', { name: w.forget }).click();
	await page.getByRole('alertdialog').getByRole('button', { name: w.forgetConfirm.yes }).click();
	await expect(page).toHaveURL(/\/admin\/workers$/);
	await expect(page.locator('[data-worker="a08-gone"]')).toHaveCount(0);
	await page.getByRole('button', { name: t.admin.library.undo }).click();
	await expect(page.locator('[data-worker="a08-gone"]')).toHaveCount(1);
});

test('A-08-AT-06: Forget isn’t offered for an online worker, and DELETE on one is 409', async ({ world, browser }) => {
	const up = await startFakeWorker(world, { workerId: 'a08-up' });
	try {
		const page = await admin(world, browser);
		await open(page, 'a08-up');
		await expect(page.getByRole('button', { name: w.forget })).toHaveCount(0);
		expect((await page.request.delete('/api/admin/workers/a08-up')).status()).toBe(409);
	} finally {
		await up.stop();
	}
});

test('A-08 Rename: the sheet saves a new name, the id stays, and the toast says so', async ({ world, browser }) => {
	const up = await startFakeWorker(world, { workerId: 'a08-name' });
	try {
		const page = await admin(world, browser);
		await open(page, 'a08-name');
		await page.getByRole('button', { name: w.rename }).click();
		const field = page.getByRole('textbox', { name: w.renameSheet.label });
		await field.fill('  Den PC  ');
		await page.getByRole('button', { name: w.renameSheet.save }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Den PC' })).toBeVisible();
		await expect(page.getByText(w.toast.renamed('Den PC'))).toBeVisible();
	} finally {
		await up.stop();
	}
});

test('A-08-AT-09: at 320 × 640 at 130 % Test this worker is in view; at 1280 × 800 so is the first toggle', async ({
	world,
	browser
}) => {
	const up = await startFakeWorker(world, { workerId: 'a08-view' });
	try {
		const small = await admin(world, browser, { width: 320, height: 640 });
		await open(small, 'a08-view');
		await setBigText(small, true);
		expect(await small.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
		const test1 = (await small.getByRole('link', { name: w.test }).boundingBox())!;
		expect(test1.y + test1.height).toBeLessThanOrEqual(640);
		const wide = await admin(world, browser, { width: 1280, height: 800 });
		await open(wide, 'a08-view');
		const first = (await wide.getByRole('switch', { name: j.let.fetch }).boundingBox())!;
		expect(first.y + first.height).toBeLessThanOrEqual(800);
		if (SHOTS) await wide.screenshot({ path: join(SHOTS, 'a08-online-l1280.png'), fullPage: true });
	} finally {
		await up.stop();
	}
});

test('A-08: an unknown id says so, and only an admin reaches the page or its writes', async ({ world, browser }) => {
	const page = await admin(world, browser);
	await page.goto('/admin/workers/nope');
	await expect(page.getByText(w.notFound)).toBeVisible();
	await expect(page.getByRole('link', { name: w.backToWorkers })).toHaveAttribute('href', '/admin/workers');

	const out = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
	await out.goto('/admin/workers/nope');
	await expect(out).toHaveURL(/\/admin\/sign-in\?next=/);
	const put = { data: { does: { stems: false } } };
	expect((await out.request.put('/api/admin/workers/nope/settings', put)).status()).toBe(401);
	// Rename and Forget's Undo are admin writes too.
	const rename = { data: { name: 'Taken' } };
	const restore = { data: { undo: 'not-a-token' } };
	expect((await out.request.patch('/api/admin/workers/nope', rename)).status()).toBe(401);
	expect((await out.request.post('/api/admin/workers/nope/restore', restore)).status()).toBe(401);
	const guest = await world.openPhone('Ana');
	await guest.goto('/admin/workers/nope');
	await expect(guest.getByText(w.notFound)).toHaveCount(0);
	expect((await guest.request.put('/api/admin/workers/nope/settings', put)).status()).toBe(403);
	expect((await guest.request.delete('/api/admin/workers/nope')).status()).toBe(403);
	expect((await guest.request.patch('/api/admin/workers/nope', rename)).status()).toBe(403);
	expect((await guest.request.post('/api/admin/workers/nope/restore', restore)).status()).toBe(403);
});

const stemRow = (page: Page) => page.getByRole('button', { name: new RegExp(`^${j.stemModel.label}`) });
async function pickStem(page: Page, label: string) {
	await stemRow(page).click();
	await page.getByRole('radio', { name: label }).click();
}

test('A-08-AT-01, AT-02: a stem model picked in the phone sheet saves, its Reset goes back, and Undo picks it again', async ({
	world,
	browser
}) => {
	const up = await startFakeWorker(world, { workerId: 'a08-model', capabilities: ['fetch:ytdlp', 'stems', 'align'] });
	try {
		const page = await admin(world, browser);
		await open(page, 'a08-model');
		await expect(page.getByText(j.line.changed)).toHaveCount(0);
		await pickStem(page, 'HT-Demucs 6-stem');
		await expect(page.getByText(w.toast.saved('a08-model', 'HT-Demucs 6-stem'))).toBeVisible();
		await expect(stemRow(page)).toContainText('HT-Demucs 6-stem');
		await expect(page.getByText(j.line.changed)).toBeVisible();
		if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a08-changed-p390.png'), fullPage: true });
		await page.getByRole('button', { name: j.line.reset, exact: true }).click();
		await expect(page.getByText(j.line.changed)).toHaveCount(0);
		await page.getByRole('button', { name: t.admin.library.undo }).click();
		await expect(page.getByText(j.line.changed)).toBeVisible();
		await expect(page.getByRole('button', { name: w.resetAll(1) })).toBeVisible();
	} finally {
		await up.stop();
	}
});

test('A-08-AT-01, BS-RoFormer: Undo after its Reset puts the engine back with the model', async ({
	world,
	browser
}) => {
	const caps = ['fetch:ytdlp', 'stems', 'stems:roformer', 'align'];
	const up = await startFakeWorker(world, { workerId: 'a08-rof', capabilities: caps });
	try {
		const page = await admin(world, browser);
		await open(page, 'a08-rof');
		await pickStem(page, 'BS-RoFormer');
		await expect(page.getByText(w.toast.saved('a08-rof', 'BS-RoFormer'))).toBeVisible();
		await page.getByRole('button', { name: j.line.reset, exact: true }).click();
		await expect(page.getByText(j.line.changed)).toHaveCount(0);
		await page.getByRole('button', { name: t.admin.library.undo }).click();
		await expect(page.getByText(j.line.changed)).toBeVisible();
		await expect(stemRow(page)).toContainText('BS-RoFormer');
	} finally {
		await up.stop();
	}
});

test('A-08-AT-07: a model the worker can’t run is refused (422): the row rolls back and says why', async ({
	world,
	browser
}) => {
	const up = await startFakeWorker(world, { workerId: 'a08-norof', capabilities: ['fetch:ytdlp', 'stems', 'align'] });
	try {
		const page = await admin(world, browser);
		await open(page, 'a08-norof');
		await pickStem(page, 'BS-RoFormer');
		await expect(page.getByText(w.toast.loadFailed('a08-norof', 'BS-RoFormer'))).toBeVisible();
		await expect(stemRow(page)).not.toContainText('BS-RoFormer');
		await expect(page.getByText(j.line.changed)).toHaveCount(0);
	} finally {
		await up.stop();
	}
});

test('A-08-AT-10: the quality slider’s aria-valuetext is its visible output', async ({ world, browser }) => {
	const up = await startFakeWorker(world, { workerId: 'a08-slide', capabilities: ['fetch:ytdlp', 'stems', 'align'] });
	try {
		const page = await admin(world, browser);
		await open(page, 'a08-slide');
		const thumb = page.getByRole('slider', { name: j.quality.label });
		const output = page.locator('output.out').first();
		await expect(thumb).toHaveCount(1);
		await expect(page.getByText(j.quality.label, { exact: true })).toHaveCount(1);
		await expect(output).toHaveText(j.quality.output(j.quality.faster, 'HT-Demucs'));
		expect(await thumb.getAttribute('aria-valuetext')).toBe(await output.textContent());
		await thumb.focus();
		await page.keyboard.press('ArrowRight');
		await expect(output).toHaveText(j.quality.output(j.quality.balanced, 'HT-Demucs FT'));
		await expect(thumb).toHaveAttribute('aria-valuetext', j.quality.output(j.quality.balanced, 'HT-Demucs FT'));
	} finally {
		await up.stop();
	}
});

test('A-08-AT-07, the slider: a refused Better step puts the thumb back too', async ({ world, browser }) => {
	const up = await startFakeWorker(world, { workerId: 'a08-slideno', capabilities: ['fetch:ytdlp', 'stems', 'align'] });
	try {
		const page = await admin(world, browser);
		await open(page, 'a08-slideno');
		const thumb = page.getByRole('slider', { name: j.quality.label });
		await thumb.focus();
		await page.keyboard.press('End');
		await expect(page.getByText(w.toast.loadFailed('a08-slideno', 'BS-RoFormer'))).toBeVisible();
		await expect(thumb).toHaveAttribute('aria-valuenow', '0');
		await expect(thumb).toHaveAttribute('aria-valuetext', j.quality.output(j.quality.faster, 'HT-Demucs'));
	} finally {
		await up.stop();
	}
});

test('A-08-AT-02: once overridden, the picker sheet has Reset to the default, and it goes back', async ({
	world,
	browser
}) => {
	const up = await startFakeWorker(world, { workerId: 'a08-sheet', capabilities: ['fetch:ytdlp', 'stems', 'align'] });
	try {
		const page = await admin(world, browser);
		await open(page, 'a08-sheet');
		await stemRow(page).click();
		await expect(page.getByRole('button', { name: j.resetDefault })).toHaveCount(0);
		await page.getByRole('radio', { name: 'HT-Demucs 6-stem' }).click();
		await expect(page.getByText(j.line.changed)).toBeVisible();
		await stemRow(page).click();
		await page.getByRole('button', { name: j.resetDefault }).click();
		await expect(page.getByText(j.line.changed)).toHaveCount(0);
	} finally {
		await up.stop();
	}
});

test('A-08 at 1280: the models are native selects, and a pick saves', async ({ world, browser }) => {
	const up = await startFakeWorker(world, { workerId: 'a08-wide', capabilities: ['fetch:ytdlp', 'stems', 'align'] });
	try {
		const page = await admin(world, browser, { width: 1280, height: 800 });
		await open(page, 'a08-wide');
		await expect(stemRow(page)).toHaveCount(0);
		await page.getByRole('combobox', { name: j.stemModel.label }).selectOption('htdemucs_6s');
		await expect(page.getByText(w.toast.saved('a08-wide', 'HT-Demucs 6-stem'))).toBeVisible();
		await expect(page.getByText(j.line.changed)).toBeVisible();
	} finally {
		await up.stop();
	}
});

test('A-08 §5 Slow on CPU: Whisper medium on a CPU worker is tagged', async ({ world, browser }) => {
	const up = await startFakeWorker(world, { workerId: 'a08-cpu', capabilities: ['fetch:ytdlp', 'stems', 'align'] });
	try {
		const page = await admin(world, browser);
		await open(page, 'a08-cpu');
		const label = j.asr.label.replace(/[()]/g, '\\$&');
		const asr = page.getByRole('button', { name: new RegExp(`^${label}`) });
		await expect(asr).not.toContainText(j.slowCpu);
		await asr.click();
		await page.getByRole('radio', { name: 'medium' }).click();
		await expect(asr).toContainText(j.slowCpu);
	} finally {
		await up.stop();
	}
});

test('A-08 §5 model missing, on the fixture box: Kitchen laptop says what it means, with the badge', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin/workers/kitchen-laptop?state=missing');
	await expect(stemRow(page)).toContainText(j.missing);
	await expect(stemRow(page)).toContainText(t.admin.workers.badge.missing);
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a08-missing-p390.png'), fullPage: true });
});

test.describe('on a box without the preview (ENC-ADMA-090)', () => {
	test.use({ coreEnv: {} });
	test('A-08 is live: the admin gets the page, an unknown worker included', async ({ world, browser }) => {
		const page = await admin(world, browser);
		expect((await page.goto('/admin/workers/nope'))?.status()).toBe(200);
		await expect(page.locator('[data-region="admin-shell"]')).toHaveCount(1);
	});
});
