// A-06 Admin home (#2081) on a real fixture build, previewed (DL-BLD-58): AT-01 to AT-10. The fixture moments and
// states (`?at=`, `?state=`) are the prototype's; AT-03's phone half and AT-06 run on the real box, because a fixture's
// warnings and workers were never the core's.
// shortcut: AT-03 checks the phone's Room settings (H-04 "Skipped for tonight"), not the TV's warning: the TV draws
// box warnings from the same check, which a hide never touches (D-13).
import type { Browser, Page } from '@playwright/test';
import { join } from 'node:path';
import { test, expect, type World } from '../../world/fixtures';
import { startFakeWorker } from '../../world/workers';
import { formatFailures, quality, setBigText, watchQuality } from '../../../parity/quality';
import { t as tp } from '$lib/copy';
import { t } from '$lib/copy/en-admin';

test.use({ coreEnv: { ENCORE_PREVIEW_UI: '1' } });

const h = t.admin.home;
const SHOTS = process.env.ADMIN_SHOTS;
const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1280, height: 800 };

async function admin(world: World, browser: Browser, viewport = PHONE): Promise<Page> {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport });
	const page = await context.newPage();
	await world.becomeHost(page);
	return page;
}
const heading = (page: Page) => page.getByRole('heading', { level: 1, name: h.title });
const needs = (page: Page) => page.locator('section[aria-labelledby="a06-needs"]');
const row = (page: Page, title: string) => needs(page).locator('li').filter({ hasText: title });
const making = (page: Page) => page.locator('section[aria-labelledby="a06-now"]');
const theBox = (page: Page) => page.locator('section[aria-labelledby="a06-box"]');
const hiddenSect = (page: Page) => page.locator('section[aria-labelledby="a06-hidden"]');
const undo = (page: Page) => page.getByRole('button', { name: t.admin.library.undo });

test('A-06-AT-01: the default box: Old mini offline, Kai’s song at 20 %, nobody host; at the duet Alex is', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser, LAPTOP);
	await page.goto('/admin?at=theo');
	await expect(heading(page)).toBeVisible();
	await expect(row(page, 'Old mini is offline')).toBeVisible();
	const song = making(page).getByRole('link', { name: /Livin' on a Prayer/ });
	await expect(song).toContainText('Split the voice · Stage GPU · 20%');
	await expect(song).toContainText('For Kai');
	await expect(song).toHaveAttribute('href', '/admin/metrics/livin-prayer');
	await expect(theBox(page)).toContainText(new RegExp(`${h.box.host}\\s*${h.box.noHost}`));
	await expect(theBox(page)).toContainText('2.4.1');
	await expect(hiddenSect(page)).toContainText(h.hidden.none);
	await page.goto('/admin?at=duet');
	await expect(theBox(page)).toContainText(new RegExp(`${h.box.host}\\s*Alex`));
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'a06-duet-l1280.png'), fullPage: true });
});

test('A-06-AT-02: ?at=late: the failed song says fail.admin for Kai and what happens next; Open its log', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser, LAPTOP);
	await page.goto('/admin?at=late');
	const failed = row(page, "Livin' on a Prayer couldn't be made");
	await expect(failed).toContainText(
		tp.fail.admin("Livin' on a Prayer", 'split the voice', 'Stage GPU', 'out of memory', 'Kai')
	);
	await expect(failed).toContainText(h.needs.failed.tail.trim());
	await expect(failed.getByRole('link', { name: h.needs.failed.fix })).toHaveAttribute(
		'href',
		'/admin/metrics/livin-prayer'
	);
	await expect(making(page)).toContainText(h.making.none);
});

test('A-06-AT-03: ?state=storagelow: Hide on phones tonight tags it as Ruth’s and lists it; Undo puts it back', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin?state=storagelow');
	const storage = row(page, h.needs.storage.title);
	await storage.getByRole('button', { name: h.hide }).click();
	await expect(storage).toContainText(h.hiddenTag('Ruth', 'admin'));
	await expect(storage.getByRole('button', { name: h.unhide })).toBeVisible();
	await expect(hiddenSect(page)).toContainText(h.check.space);
	await expect(page.getByText(h.toast.hidden("Alex's living room"))).toBeVisible();
	await undo(page).click();
	await expect(storage).not.toContainText(h.hiddenTag('Ruth', 'admin'));
	await expect(hiddenSect(page)).toContainText(h.hidden.none);
});

test('A-06-AT-03 on the real box: hiding plain http reaches a guest’s phone at once, and Undo shows it again', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	const guest = await world.openPhone('Sam');
	await page.goto('/admin');
	const http = row(page, h.needs.http.title);
	await http.getByRole('button', { name: h.hide }).click();
	await expect(http).toContainText(/Hidden on phones by .+ \((host|admin)\)/);
	await guest.goto('/room');
	const skipped = guest.getByText(/Skipped for tonight\./);
	await expect(skipped).toBeVisible();
	await undo(page).click();
	await expect(http.getByRole('button', { name: h.hide })).toBeVisible();
	await expect(skipped).toHaveCount(0);
});

test('A-06-AT-04: ?state=hidden at the duet: the tag names the host; Show it again, then Undo', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin?at=duet&state=hidden');
	const storage = row(page, h.needs.storage.title);
	await expect(storage).toContainText(h.hiddenTag('Alex', 'host'));
	await hiddenSect(page).getByRole('button', { name: h.hidden.again }).click();
	await expect(storage).not.toContainText(h.hiddenTag('Alex', 'host'));
	await expect(page.getByText(h.toast.shown)).toBeVisible();
	await undo(page).click();
	await expect(storage).toContainText(h.hiddenTag('Alex', 'host'));
});

test('A-06-AT-05: ?state=asked: Sam asked about Making new songs; Mark as seen, then Undo brings it back', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin?state=asked');
	const ask = row(page, 'Sam asked about Making new songs');
	await ask.getByRole('button', { name: h.needs.ask.seen }).click();
	await expect(ask).toHaveCount(0);
	await expect(page.getByText(h.toast.seen)).toBeVisible();
	await undo(page).click();
	await expect(ask).toBeVisible();
});

test('A-06-AT-06: stems turned off on the only worker: "No worker splits the voice" comes first and the pill is red', async ({
	world,
	browser
}) => {
	const only = await startFakeWorker(world, { workerId: 'a06-only' });
	try {
		const page = await admin(world, browser);
		await page.goto('/admin/workers/a06-only');
		await page.getByRole('switch', { name: t.admin.jobs.let.stems }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: t.admin.worker.lastOff.yes }).click();
		await page.goto('/admin');
		const first = needs(page).locator('li').first();
		await expect(first).toContainText(h.needs.blocked.title(t.admin.queue.jobs.stems));
		await expect(page.locator('[data-region="admin-pill"]')).toContainText(t.admin.pulse.cantMake.trim());
	} finally {
		await only.stop();
	}
});

test('A-06-AT-07: ?state=first: the four steps, and Test a worker is off with its reason linked', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin?state=first');
	await expect(page.getByText(h.first.sub)).toBeVisible();
	const card = page.locator('section[aria-labelledby="a06-first"]');
	await expect(card).toContainText(h.first.tag(0));
	for (const s of [h.first.s1, h.first.s2, h.first.s3]) {
		await expect(card).toContainText(s.title);
		await expect(card).toContainText(s.line);
	}
	await expect(card).toContainText(h.first.s4.title);
	await expect(card).toContainText(t.admin.workers.empty.cmd);
	await expect(card).toContainText(h.first.note);
	const test3 = card.getByRole('button', { name: h.first.s3.fix });
	await expect(test3).toBeDisabled();
	await expect(test3).toHaveAccessibleDescription(h.first.testOff);
	await expect(row(page, h.needs.noWorker.title)).toBeVisible();
	await expect(making(page)).toHaveCount(0);
	await expect(hiddenSect(page)).toHaveCount(0);
});

test('A-06-AT-08: at 390 × 844 At a glance and no sub; Being made opens the drawer; 1280 has the sub, no glance', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin?at=theo');
	const glance = page.getByRole('heading', { name: h.glance.title });
	await expect(glance).toBeVisible();
	const summary = page.getByText('3 workers · 1 GPU · 1 offline · 1 being made', { exact: true });
	await expect(summary).toBeHidden();
	await page.getByRole('link', { name: new RegExp(`^${h.glance.making}`) }).click();
	await expect(page.locator('[data-region="box-drawer"]')).toBeVisible();
	await page.goBack();
	await expect(page.getByRole('link', { name: new RegExp(`^${h.glance.failed}`) })).toHaveAttribute(
		'href',
		'/admin/metrics#fails'
	);
	await page.setViewportSize(LAPTOP);
	await expect(summary).toBeVisible();
	await expect(glance).toBeHidden();
});

test('A-06-AT-09: the first Needs you fix is in view at 390 × 844 and 1280 × 800, and a screen away at 320 × 640 at 130 %', async ({
	world,
	browser
}) => {
	for (const [viewport, big] of [
		[PHONE, false],
		[LAPTOP, false],
		[{ width: 320, height: 640 }, true]
	] as const) {
		const page = await admin(world, browser, viewport);
		await page.goto('/admin?at=theo');
		await expect(heading(page)).toBeVisible();
		if (big) await setBigText(page, true);
		const fix = needs(page).locator('li').first().getByRole('link').first();
		const b = (await fix.boundingBox())!;
		expect(b.y + b.height, `${viewport.width} × ${viewport.height}`).toBeLessThanOrEqual(
			big ? viewport.height * 2 : viewport.height
		);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
		await page.context().close();
	}
});

test.describe('on a box without the preview (ENC-ADMA-090)', () => {
	test.use({ coreEnv: {} });
	test('/admin is A-06 for everyone', async ({ world, browser }) => {
		const page = await admin(world, browser);
		await page.goto('/admin');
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
	test(`A-06-AT-10 quality(page) at ${size.name}, text ${size.text} %`, async ({ world, browser }) => {
		const page = await admin(world, browser, size.viewport);
		await watchQuality(page);
		await page.goto('/admin?at=theo&state=storagelow,asked');
		await expect(heading(page)).toBeVisible();
		if (size.text === 130) await setBigText(page, true);
		const failures = await quality(page, { surface: 'admin' });
		expect(failures, formatFailures(failures)).toEqual([]);
		if (SHOTS) await page.screenshot({ path: join(SHOTS, `a06-${size.name}-t${size.text}.png`), fullPage: true });
	});
