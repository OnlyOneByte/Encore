// S-04 Loading on an ENCORE_FIXTURES=1 build (#1995): every page AT-02 names, at `?at=theo&state=loading`, shows its
// skeleton and passes quality() at p320/p390/t768/w1280 × t100/t130. The lists the phone reads itself (My playlists,
// Your nights) wait on their API's hold, Your night (G-34) on its load's.
import type { Page } from '@playwright/test';
import { test, expect } from '../../world/flow-room';
import { quality, watchQuality } from '../../../parity/quality';

const SIZES = [
	[320, 640],
	[390, 844],
	[768, 1024],
	[1280, 800]
] as const;

const PAGES: [path: string, shape: string][] = [
	['/', 'shelf'],
	['/browse/room', 'rows'],
	['/crates', 'tiles'],
	['/playlists', 'rows'],
	['/playlists/pl-shower', 'rows'],
	['/you/nights', 'rows'],
	['/you/nights/n-oct', 'story']
];

async function atSize(page: Page, width: number, height: number, big: boolean): Promise<void> {
	await page.setViewportSize({ width, height });
	await page.evaluate((on) => {
		if (on) document.documentElement.dataset.text = '130';
		else delete document.documentElement.dataset.text;
	}, big);
}

test("S-04 §5: Discover's heading holds Surprise me's space while the lists load, so nothing moves when they come", async ({
	world
}) => {
	const page = await world.openPhone('Sam');
	const surprise = page.getByRole('button', { name: 'No idea? Surprise me' });
	const head = page.locator('[data-region="discover-head"]');
	// The heading's and Surprise me's boxes, where the status line starts (its words differ once the lists come), and
	// the page's width: a rail of crates once widened it to 634 at 320, pushing Surprise me off the screen.
	const boxes = async () => [
		await head.locator('h2').boundingBox(),
		await head.locator('.surp').boundingBox(),
		(await head.locator('.status').boundingBox())?.y,
		await page.evaluate(() => document.documentElement.scrollWidth)
	];
	for (const [width, height] of [SIZES[0], SIZES[1]])
		for (const big of [false, true]) {
			await page.setViewportSize({ width, height });
			await page.goto('/?at=theo&state=loading', { waitUntil: 'commit' });
			await expect(page.locator('[data-loading="shelf"]')).toBeVisible({ timeout: 5_000 });
			await atSize(page, width, height, big);
			// Held, it is neither seen, read nor tapped.
			await expect(surprise).toHaveCount(0);
			const held = await boxes();
			await page.goto('/?at=theo');
			await atSize(page, width, height, big);
			await expect(surprise).toBeVisible();
			await expect.poll(boxes, { message: `${width} × ${big ? 130 : 100} %` }).toEqual(held);
		}
});

for (const [path, shape] of PAGES)
	test(`S-04-AT-02: ${path}?state=loading shows its ${shape} skeleton and passes quality() at four widths × 100 and 130 %`, async ({
		world
	}) => {
		const page = await world.openPhone('Sam');
		await watchQuality(page);
		// A held streamed page never finishes its document, so its `load` never fires: wait for the answer only.
		await page.goto(`${path}?at=theo&state=loading`, { waitUntil: 'commit' });
		const loading = page.locator('[data-loading]').first();
		await expect(loading).toBeVisible({ timeout: 5_000 });
		await expect(loading).toHaveAttribute('data-loading', shape);
		// Tab never lands on a skeleton (AT-06).
		await expect(page.locator('[data-loading] [tabindex]:not([tabindex="-1"])')).toHaveCount(0);
		for (const [width, height] of SIZES)
			for (const big of [false, true]) {
				await atSize(page, width, height, big);
				// "Encore!" is the peak phase's name (OD-20), on the theo moment's phase sign at every width.
				const opts = { encoreAllowed: width >= 1024 ? ['Encore'] : ['Encore!'] };
				expect(await quality(page, opts), `${path} at ${width} × ${big ? 130 : 100} %`).toEqual([]);
			}
	});
