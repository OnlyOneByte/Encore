// ENC-FND-014 (01 §4.5, AR-44, G-35): the phone's own settings survive a reload before first paint, and the layout
// store's media queries give phone at 390, wide at 1280 and the right pointer, in a real Chromium.
import { test, expect } from '../../world/fixtures';
import { DEVICE_KEY, DEVICE_VERSION } from '../../../../src/lib/design/prefs';
import { COARSE_QUERY, TABLET_QUERY, WIDE_QUERY, pointerOf, sizeOf } from '../../../../src/lib/client/layout-queries';

test('Reduce motion sets html[data-motion=reduce] and survives a reload, and old screens ignore it', async ({
	world,
	browser
}) => {
	const ctx = await browser.newContext({ baseURL: world.baseURL, viewport: { width: 390, height: 844 } });
	const page = await ctx.newPage();
	// An old page: the machine scope, which the host's session opens without joining (`/` is the new Discover).
	await world.becomeHost(page);
	await page.goto('/settings/server');
	const fontBefore = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
	await page.evaluate(
		([k, v]) => localStorage.setItem(k as string, JSON.stringify({ v, textSize: 130, reduceMotion: true })),
		[DEVICE_KEY, DEVICE_VERSION]
	);
	for (let i = 0; i < 2; i++) {
		await page.reload();
		expect(await page.evaluate(() => document.documentElement.getAttribute('data-motion'))).toBe('reduce');
		expect(await page.evaluate(() => document.documentElement.getAttribute('data-text'))).toBe('130');
	}
	// Coexistence (DL-BLD-01/02): nothing in the old UI styles these attributes yet.
	expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(fontBefore);
	await ctx.close();
});

test('an older record is ignored on reload', async ({ world, browser }) => {
	const ctx = await browser.newContext({ baseURL: world.baseURL });
	const page = await ctx.newPage();
	await page.goto('/');
	await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ v: 0, reduceMotion: true })), DEVICE_KEY);
	await page.reload();
	expect(await page.evaluate(() => document.documentElement.hasAttribute('data-motion'))).toBe(false);
	await ctx.close();
});

for (const { width, touch, size, pointer } of [
	{ width: 1280, touch: false, size: 'wide', pointer: 'fine' },
	{ width: 390, touch: true, size: 'phone', pointer: 'coarse' },
	{ width: 768, touch: true, size: 'tablet', pointer: 'coarse' }
] as const) {
	test(`the layout store reads ${size} and pointer ${pointer} at ${width}px`, async ({ world, browser }) => {
		const ctx = await browser.newContext({
			baseURL: world.baseURL,
			viewport: { width, height: 800 },
			hasTouch: touch,
			isMobile: touch
		});
		const page = await ctx.newPage();
		await page.goto('/');
		const [tablet, wide, coarse] = await page.evaluate(
			(qs) => qs.map((q) => matchMedia(q).matches),
			[TABLET_QUERY, WIDE_QUERY, COARSE_QUERY]
		);
		expect(sizeOf(tablet!, wide!)).toBe(size);
		expect(pointerOf(coarse!)).toBe(pointer);
		await ctx.close();
	});
}
