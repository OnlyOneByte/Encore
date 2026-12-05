// EVERY SETTINGS SCOPE, host and guest, at 390x844 and 320x568, whole column (#1432). Also PINS THE LOOK: no
// uppercase or letterspaced text anywhere in a scope's column, and every section heading in the dim sentence-case
// register Sing and the Queue's "Later" wear. `SETTINGS_SHOTS_OUT=<dir>` writes the PNGs there.
import { test, expect } from '../../world/fixtures';
import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** The one old scope left: You is G-29's (ENC-YOU-090) and the room's is the new client's (#2821). */
const HOST = ['/settings/server'];
const GUEST = ['/settings/server'];
const SIZES = [
	{ width: 390, height: 844 },
	{ width: 320, height: 568 }
];

/** Every text-bearing element in the column whose own dress is an eyebrow, by computed style. */
const eyebrows = (page: Page) =>
	page.evaluate(() =>
		[...document.querySelectorAll('.settings-page main *')]
			.filter((el) => el.closest('code') === null && (el.textContent ?? '').trim() !== '')
			.filter((el) => {
				const s = getComputedStyle(el);
				return s.textTransform === 'uppercase' || (s.letterSpacing !== 'normal' && parseFloat(s.letterSpacing) > 0.5);
			})
			.map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}: ${el.textContent!.trim().slice(0, 40)}`)
	);

/** Each section heading's dress, read against the Queue's "Later" register. */
const headings = (page: Page) =>
	page.evaluate(() =>
		[...document.querySelectorAll('.settings-page .settings-section > h2')].map((h) => {
			const s = getComputedStyle(h);
			return {
				text: h.textContent!.trim(),
				transform: s.textTransform,
				tracking: s.letterSpacing,
				weight: s.fontWeight
			};
		})
	);

test('settings: every scope, host and guest, in sentence case', async ({ world }, testInfo) => {
	test.setTimeout(240_000);
	const out = process.env.SETTINGS_SHOTS_OUT ?? testInfo.outputDir;
	mkdirSync(out, { recursive: true });

	async function each(page: Page, paths: string[], who: string): Promise<void> {
		for (const path of paths) {
			const slug = path === '/settings' ? 'party' : path.split('/').pop()!;
			for (const vp of SIZES) {
				await page.setViewportSize(vp);
				await page.goto(path);
				// The first VISIBLE child: an empty live region (Screens' note) is hidden until it speaks (#1698).
				await expect(page.locator('.settings-page .panel > *').filter({ visible: true }).first()).toBeVisible();
				await page.waitForLoadState('networkidle');
				await page.evaluate(() => document.fonts.ready.then(() => true));
				const file = join(out, `${who}-${slug}-${vp.width}.png`);
				await page.screenshot({ path: file, fullPage: true, animations: 'disabled', caret: 'hide' });
				await testInfo.attach(`${who}-${slug}-${vp.width}.png`, { path: file, contentType: 'image/png' });
				// The "before" run (a tree without the fix) lists what it finds instead of failing on it.
				if (process.env.SETTINGS_SHOTS_BEFORE) {
					console.log(`EYEBROWS ${who} ${path} ${vp.width}: ${JSON.stringify(await eyebrows(page))}`);
					continue;
				}
				expect(await eyebrows(page), `${who} ${path} at ${vp.width}: no eyebrow`).toEqual([]);
				for (const h of await headings(page)) {
					expect(h, `${who} ${path}: "${h.text}"`).toMatchObject({
						transform: 'none',
						tracking: 'normal',
						weight: '600'
					});
				}
			}
		}
	}

	const ana = await world.openPhone('Ana');
	await each(ana, GUEST, 'guest');
	await world.becomeHost(ana);
	await each(ana, HOST, 'host');
});
