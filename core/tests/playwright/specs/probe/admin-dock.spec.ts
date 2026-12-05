// ENC-ADMA-003 (00-shell §9 tests 4-6) on a real build, previewed (DL-BLD-58), with the admin fixtures (`?state=`):
// the phone dock (pill over four tabs) and its keyboard rule, the pill's level per state and its drawer, the laptop's
// nav, and quality(page) on the shell at the 7 sizes. A-06 to A-26 aren't built, so a tab's root is the shell around
// today's page there (the old /admin, or the catch-all's 404); /admin/more is this PR's own page.
import type { Browser, Page } from '@playwright/test';
import { join } from 'node:path';
import { test, expect, type World } from '../../world/fixtures';
import { formatFailures, quality, setBigText, watchQuality } from '../../../parity/quality';
import { t } from '$lib/copy/en-admin';

test.use({ coreEnv: { ENCORE_PREVIEW_UI: '1' } });

const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1280, height: 800 };
const SHOTS = process.env.ADMIN_SHOTS;
const dock = (page: Page) => page.locator('[data-region="admin-dock"]');
const tabs = (page: Page) => page.getByRole('navigation', { name: t.admin.shell.tabsLabel });
const pill = (page: Page) => page.locator('[data-region="admin-pill"]');

async function admin(world: World, browser: Browser, viewport = PHONE): Promise<Page> {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport });
	const page = await context.newPage();
	await world.becomeHost(page);
	return page;
}

test('ADM-SH-04 dock: < 60em the pill and four tabs; each tab reaches its root in one tap', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin/more');
	await expect(page.getByRole('heading', { level: 1, name: t.admin.more.title })).toBeVisible();
	await expect(pill(page)).toBeVisible();
	await expect(tabs(page).getByRole('link')).toHaveCount(4);
	const roots = [
		[t.admin.shell.tabs.status, '/admin'],
		[t.admin.shell.tabs.box, '/admin/workers'],
		[t.admin.shell.tabs.songs, '/admin/library'],
		[t.admin.shell.tabs.more, '/admin/more']
	] as const;
	for (const [label, path] of roots) {
		const link = tabs(page).getByRole('link', { name: new RegExp(`^${label}`) });
		await link.click();
		await expect(page, label).toHaveURL(`${world.baseURL}${path}`);
		await expect(link).toHaveAttribute('aria-current', 'page');
	}
	// The page ends clear of the dock: --dock-h is its measured height.
	const h = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dock-h'));
	expect(parseFloat(h)).toBeGreaterThan(3);
});

test('ADM-SH-04 keyboard rule: a focused field hides the dock and --dock-h reads 0rem; blur brings it back', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	// Hydrated first: a field added before then is replaced by hydration and never takes focus.
	await page.goto('/admin/more', { waitUntil: 'networkidle' });
	await expect(dock(page)).toBeVisible();
	// A-11's search isn't built: a plain text field in the page stands in for it.
	await page.evaluate(() => {
		const input = Object.assign(document.createElement('input'), { type: 'search', id: 'stand-in' });
		document.querySelector('[data-region="admin-main"]')!.prepend(input);
	});
	const dockH = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dock-h'));
	await page.locator('#stand-in').focus();
	await expect(dock(page)).toHaveAttribute('data-keyboard', 'true');
	await expect.poll(dockH).toBe('0rem');
	await expect(dock(page)).toBeHidden();
	await page.locator('#stand-in').blur();
	await expect(dock(page)).toBeVisible();
	await expect.poll(async () => parseFloat(await dockH())).toBeGreaterThan(3);
	// A checkbox raises no keyboard, so the dock stays.
	await page.evaluate(() => {
		const box = Object.assign(document.createElement('input'), { type: 'checkbox', id: 'tick' });
		document.querySelector('[data-region="admin-main"]')!.prepend(box);
	});
	await page.locator('#tick').focus();
	await expect(dock(page)).not.toHaveAttribute('data-keyboard');
});

test('ADM-SH-05 pill: first is "No worker connected" (no), storagelow is no, offline is warn; it opens the drawer to the bottom', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin/more?state=first');
	await expect(pill(page)).toHaveAttribute('data-level', 'no');
	await expect(pill(page)).toContainText(t.admin.pulse.noWorker);
	await page.goto('/admin/more?state=storagelow');
	await expect(pill(page)).toHaveAttribute('data-level', 'no');
	await page.goto('/admin/more?state=offline');
	await expect(pill(page)).toHaveAttribute('data-level', 'warn');
	await expect(pill(page)).toHaveAccessibleName(/^The box right now: Nothing being made · 2 workers offline\. /);
	// The Box tab's dot says why in words.
	await expect(tabs(page).getByRole('link', { name: /^Box\s*, 2 to check$/ })).toBeVisible();

	await pill(page).click();
	const drawer = page.getByRole('dialog', { name: t.admin.drawer.title });
	await expect(drawer).toBeVisible();
	await expect(drawer.getByRole('heading', { name: t.admin.drawer.workers(1, 3) })).toBeVisible();
	// Once the sheet has risen: its bottom edge is the viewport's.
	await expect
		.poll(async () => {
			const box = (await drawer.boundingBox())!;
			return Math.round(box.y + box.height);
		})
		.toBe(PHONE.height);
	if (SHOTS) await page.screenshot({ path: join(SHOTS, 'drawer-p390.png') });
	// Back closes it (a shallow entry), and the page under it stays.
	await page.goBack();
	await expect(drawer).toHaveCount(0);
	await expect(page).toHaveURL(/\/admin\/more\?state=offline$/);
});

test('ADM-SH-05 laptop: ≥ 60em the left nav marks the current row, shows its badges, and there is no dock', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser, LAPTOP);
	await page.goto('/admin/more?state=storagelow,plainhttp');
	const nav = page.getByRole('navigation', { name: t.admin.shell.navLabel });
	await expect(nav).toBeVisible();
	await expect(dock(page)).toBeHidden();
	await expect(nav.getByRole('link', { name: /^Storage/ })).toContainText(t.admin.shell.badge.low);
	// Network has no row until A-14 is built (ENC-ADMA-090).
	await expect(nav.getByRole('link', { name: /^Network and joining/ })).toHaveCount(0);
	await nav.getByRole('link', { name: /^Storage/ }).click();
	await expect(page).toHaveURL(`${world.baseURL}/admin/storage`);
	await expect(nav.getByRole('link', { name: /^Storage/ })).toHaveAttribute('aria-current', 'page');
	// An unbuilt screen's 404 is the admin's own, inside the shell.
	await page.goto('/admin/network');
	await expect(page.locator('[data-region="admin-error"]')).toBeVisible();
	await expect(nav).toBeVisible();
	// Signed out there is no shell at all.
	const out = await browser.newContext({ baseURL: world.baseURL, viewport: PHONE });
	const door = await out.newPage();
	await door.goto('/admin/sign-in');
	await expect(door.locator('[data-region="admin-dock"]')).toHaveCount(0);
});

const SIZES = [
	{ name: 'p320', viewport: { width: 320, height: 640 }, text: 100 },
	{ name: 'p320', viewport: { width: 320, height: 640 }, text: 130 },
	{ name: 'p390', viewport: { width: 390, height: 844 }, text: 100 },
	{ name: 'p390', viewport: { width: 390, height: 844 }, text: 130 },
	{ name: 'l1024', viewport: { width: 1024, height: 768 }, text: 100 },
	{ name: 'l1280', viewport: { width: 1280, height: 800 }, text: 100 },
	{ name: 'l1440', viewport: { width: 1440, height: 900 }, text: 100 }
] as const;

for (const size of SIZES)
	test(`ADM-SH-06 quality(page) on /admin/more at ${size.name}, text ${size.text} %`, async ({ world, browser }) => {
		const page = await admin(world, browser, size.viewport);
		await watchQuality(page);
		await page.goto('/admin/more?state=offline,storagelow');
		await expect(page.getByRole('heading', { level: 1, name: t.admin.more.title })).toBeVisible();
		if (size.text === 130) await setBigText(page, true);
		const failures = await quality(page, { surface: 'admin' });
		expect(failures, formatFailures(failures)).toEqual([]);
		if (SHOTS) await page.screenshot({ path: join(SHOTS, `more-${size.name}-t${size.text}.png`) });
	});
