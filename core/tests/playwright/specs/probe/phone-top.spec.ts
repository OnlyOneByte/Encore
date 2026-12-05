// NOTHING ABOVE THE HEADER (#1607). A Mac trackpad's rubber-band pulled a phone page down under a dark band of canvas.
// A probe cannot make a trackpad bounce (headless Chromium draws none), so the claims are the root's computed
// `overscroll-behavior-y` and background, beside the scroll position a wheel leaves. A touch phone keeps its own
// bounce and pull-to-refresh, on the page's colour.
import { test, expect } from '../../world/fixtures';
import type { Page } from '@playwright/test';

// The new screens (Discover, Playlists, Search, You) and the old ones still live until their switch. The room
// scope's /settings went with #2821; This machine is the old settings shell sampled now.
const PAGES = ['/', '/playlists', '/search', '/you', '/queue', '/settings/server', '/host'];
/** The page's top: the old shell's header, or the new shell's first row. */
const TOP = 'header, [data-ui="enc"] main';
const SIZES = [
	{ width: 390, height: 844 },
	{ width: 320, height: 568 },
	{ width: 1280, height: 800 }
];

const top = (page: Page) =>
	page.evaluate(
		(sel) => ({
			y: scrollY,
			header: Math.round(document.querySelector(sel)!.getBoundingClientRect().top),
			root: getComputedStyle(document.documentElement).overscrollBehaviorY,
			body: getComputedStyle(document.body).overscrollBehaviorY
		}),
		TOP
	);
/** The root's own colour against the page's base, so a bounce that still happens shows the page, not a band. */
const ground = (page: Page) =>
	page.evaluate(() => [
		getComputedStyle(document.documentElement).backgroundColor,
		getComputedStyle(document.body).backgroundColor
	]);

test('#1607 · a mouse or trackpad cannot pull any phone page above its header, at 390, 320 and 1280', async ({
	world
}) => {
	test.setTimeout(120_000);
	const phone = await world.openPhone('Ana');
	await world.becomeHost(phone);
	for (const size of SIZES) {
		await phone.setViewportSize(size);
		for (const path of PAGES) {
			await phone.goto(path);
			await phone.locator(TOP).first().waitFor();
			const rest = await top(phone);
			await phone.mouse.move(size.width / 2, size.height / 2);
			await phone.mouse.wheel(0, -600);
			await phone.waitForTimeout(200);
			const at = `${path} at ${size.width}`;
			expect(await top(phone), `${at}: a wheel up moves nothing`).toEqual(rest);
			expect(rest.y, `${at}: the page starts at its top`).toBe(0);
			expect([rest.root, rest.body], `${at}: the root does not rubber-band`).toEqual(['none', 'none']);
			const [root, body] = await ground(phone);
			expect(root, `${at}: the root is the page's colour`).toBe(body);
			expect(root).not.toBe('rgba(0, 0, 0, 0)');
		}
		// The root still scrolls DOWN: only the bounce past its edge is gone. On the Room's page, which is taller than
		// every size here (This machine, the old settings page left, fits 1280 x 800).
		await phone.goto('/room');
		await phone.locator('[data-region="room-page"]').first().waitFor();
		await phone.mouse.wheel(0, 600);
		await expect.poll(() => phone.evaluate(() => scrollY), `/room at ${size.width} still scrolls`).toBeGreaterThan(0);
	}
});

test('#1607 · a touch phone keeps its own bounce and pull-to-refresh', async ({ browser, world }) => {
	const ctx = await browser.newContext({
		viewport: { width: 390, height: 844 },
		hasTouch: true,
		isMobile: true,
		baseURL: world.baseURL
	});
	try {
		const page = await ctx.newPage();
		await page.goto('/');
		await page.locator(TOP).first().waitFor();
		const touch = await page.evaluate(() => ({
			fine: matchMedia('(pointer: fine)').matches,
			root: getComputedStyle(document.documentElement).overscrollBehaviorY
		}));
		expect(touch).toEqual({ fine: false, root: 'auto' });
		// Its bounce shows the page's colour too.
		const [root, body] = await ground(page);
		expect(root).toBe(body);
	} finally {
		await ctx.close();
	}
});
