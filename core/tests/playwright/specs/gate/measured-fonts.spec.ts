/*
 * CLAIM 11 for the phone faces (ENC-DS-004, DS-19, DL-BLD-41): with the WOFF2 files held back past the first paint,
 * a [data-ui='enc'] root draws in the metric-adjusted fallback and never swaps, so nothing shifts; once the files
 * are cached, the next load draws the real faces. No new screen ships yet, so the arm mounts the root on an old
 * screen, as the focus-ring claim does.
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../../world/fixtures';

const HOLD_MS = 1500;

/** Mounts sign and body text, then watches layout shifts until the held fonts have long arrived. */
const mount = (page: Page, hold: number) =>
	page.evaluate(async (wait) => {
		const root = document.createElement('div');
		root.dataset.ui = 'enc';
		const sign = 'font-family: var(--enc-font-family-sign); font-weight: var(--enc-font-weight-bold)';
		const body = 'font-family: var(--enc-font-family-body); line-height: var(--enc-font-line-height-body)';
		root.innerHTML = `
			<h1 style="${sign}; font-size: var(--enc-font-size-phone-display); line-height: var(--enc-font-line-height-tight)">Up next</h1>
			<p style="${body}; font-size: var(--enc-font-size-phone-body)">Łukasz, Zoë and Renée sing next, then the room picks the encore together.</p>
			<div><span style="${body}; font-weight: var(--enc-font-weight-semibold); font-size: var(--enc-font-size-phone-label)">Zoë</span> <button type="button" style="${sign}; font-size: var(--enc-font-size-phone-label)">Sing</button></div>`;
		document.body.prepend(root);
		const frames = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
		// The ink's own width: a block's box stays 390 wide whatever font it draws in.
		const width = () =>
			[...root.querySelectorAll('h1, p, span, button')].map((e) => {
				const range = document.createRange();
				range.selectNodeContents(e);
				return Math.round([...range.getClientRects()].reduce((sum, rect) => sum + rect.width, 0) * 10) / 10;
			});
		await frames();
		// Observed from after the mount: inserting the root moves the old screen below it, which is the arm, not a font.
		const shifts: { value: number; sources: string[] }[] = [];
		new PerformanceObserver((list) => {
			for (const e of list.getEntries() as (PerformanceEntry & { value: number; sources?: { node?: Node }[] })[])
				shifts.push({ value: e.value, sources: (e.sources ?? []).map((s) => s.node?.nodeName ?? '?') });
		}).observe({ type: 'layout-shift' });
		const first = width();
		await new Promise((res) => setTimeout(res, wait + 1500));
		await frames();
		const faces = [...document.fonts].filter((f) => f.family.startsWith('Encore'));
		return { shifts, first, last: width(), faces: faces.map((f) => `${f.family} ${f.weight} ${f.status}`) };
	}, hold);

test('CLAIM 11 the phone faces arriving late shift nothing, and draw once cached', async ({ world, browser }) => {
	// The service worker precaches static/ and would answer the font requests before page.route sees them.
	const ctx = await browser.newContext({
		viewport: { width: 390, height: 844 },
		baseURL: world.baseURL,
		serviceWorkers: 'block'
	});
	const page = await ctx.newPage();
	const fonts: string[] = [];
	let hold = HOLD_MS;
	await page.route('**/fonts/*.woff2', async (route) => {
		fonts.push(new URL(route.request().url()).pathname);
		await new Promise((r) => setTimeout(r, hold));
		await route.continue();
	});
	// An old screen: the machine scope, which the host's session opens without joining (`/` is the new Discover).
	await world.becomeHost(page);
	await page.goto('/settings/server');
	await page.waitForTimeout(600);
	const idle = await page.evaluate(() =>
		[...document.fonts].filter((f) => f.family.startsWith('Encore') && f.status !== 'unloaded').map((f) => f.family)
	);
	expect(idle, 'an old screen loads none of the new faces').toEqual([]);

	const late = await mount(page, HOLD_MS);
	hold = 0;
	await page.reload();
	await page.waitForTimeout(600);
	// What FontPreload and the cache give a new screen: the faces are in hand before its text first paints.
	await page.evaluate(() =>
		Promise.all(
			['700 1em "Encore Sign"', '400 1em "Encore Body"', '600 1em "Encore Body"'].map((f) => document.fonts.load(f))
		)
	);
	const cached = await mount(page, 0);
	await ctx.close();
	console.log(`CLAIM 11 fonts: ink widths held ${late.first} -> ${late.last}; cached ${cached.last}`);

	expect(late.shifts, `CLAIM 11 layout shifts with the fonts held back: ${JSON.stringify(late.shifts)}`).toEqual([]);
	expect(late.last, 'a face that missed the first paint is not swapped in').toEqual(late.first);
	// NON-VACUITY: the held load drew in the fallback aliases and fetched the three phone files, nothing else, and
	// the cached load drew different ink, so the real faces were in use.
	expect(late.faces).toEqual(
		expect.arrayContaining([
			'Encore Sign Fallback 700 loaded',
			'Encore Body Fallback 400 loaded',
			'Encore Body Fallback 600 loaded'
		])
	);
	expect([...new Set(fonts)].sort()).toEqual([
		'/fonts/asap-condensed-700.woff2',
		'/fonts/inter-400.woff2',
		'/fonts/inter-600.woff2'
	]);
	expect(cached.faces).toEqual(
		expect.arrayContaining(['Encore Sign 700 loaded', 'Encore Body 400 loaded', 'Encore Body 600 loaded'])
	);
	expect(cached.last, 'the cached load draws the real faces').not.toEqual(late.last);
	expect(cached.shifts, `CLAIM 11 layout shifts with the fonts cached: ${JSON.stringify(cached.shifts)}`).toEqual([]);
});
