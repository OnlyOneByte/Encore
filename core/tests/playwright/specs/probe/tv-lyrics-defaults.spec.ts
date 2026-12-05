// #2714 (D-44, C-04 §7): a new room's lyrics are the sign face with one line each side of the current one, on the
// old /tv as on C-04's preview. A song with words plays on the room's TV; the current row draws in Encore Sign and the
// room reads D-44's defaults. TV_LYRICS_SHOTS=<dir> writes the PR's frame.
import { test, expect } from '../../world/fixtures';
import { SEL } from '../../world/selectors';
import { DEMO_LIBRARY } from '../../world/seed';
import { startFakeWorker } from '../../world/workers';
import { queueReady } from '../../world/actors';
import { saveWords } from '../../world/lyrics';
import type { Page } from '@playwright/test';

test.use({
	demoLibrary: [[...DEMO_LIBRARY, { file: 'lyric-fix-song.wav', seconds: 40, hz: [220, 330] }], { scope: 'test' }]
});

const LINES = Array.from({ length: 40 }, (_, i) => ({ text: `Every light in the room is on you, line ${i + 1}` }));
const audit = async (page: Page, mediaId: string) =>
	(await (await page.request.get(`/api/audit/${mediaId}`)).json()).media;

test('#2714: a new room’s TV lyrics are the sign face with one line each side, on a cold first load', async ({
	world,
	browser
}) => {
	await startFakeWorker(world, { seconds: 40 });
	const phone = await world.openPhone('Sam');
	await world.becomeHost(phone);
	const track = await world.awaitDemoTrack('lyric-fix');
	expect((await phone.request.post('/api/process', { data: { mediaId: track.id } })).ok()).toBe(true);
	await expect.poll(async () => (await audit(phone, track.id))?.lyricsRef ?? null, { timeout: 60_000 }).not.toBeNull();
	const auto = (await audit(phone, track.id)).lyricsRef;
	const pasted = await saveWords(phone.request, track.id, LINES, (await audit(phone, track.id)).lyricsEditRev ?? 0);
	expect(pasted.status(), await pasted.text()).toBe(200);
	await expect.poll(async () => (await audit(phone, track.id)).lyricsRef, { timeout: 30_000 }).not.toBe(auto);
	await queueReady(phone, track.title);

	// The room's TV on a fresh context: a cold first load, with nothing cached. The sign face is `optional`, used only
	// if it's already loaded when the words first ask for it, so record when the first lyric row appears, to compare
	// with when the face's file arrived.
	const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, baseURL: world.baseURL });
	await ctx.addCookies([world.tvCookie]);
	const tv = await ctx.newPage();
	await tv.emulateMedia({ reducedMotion: 'reduce' });
	await tv.addInitScript((sel) => {
		const w = window as unknown as { firstLyricAt?: number };
		new MutationObserver((_, obs) => {
			if (!document.querySelector(sel)) return;
			w.firstLyricAt = performance.now();
			obs.disconnect();
		}).observe(document, { subtree: true, childList: true, attributes: true });
	}, SEL.lyricsRowCurrent);
	await tv.goto(`/tv?room=${encodeURIComponent(world.code)}`);
	await tv.locator(SEL.tvConnected).waitFor({ state: 'attached' });
	await tv.mouse.click(960, 540);
	// A few lines in, so a line before the current one is on screen too.
	await expect(tv.locator(SEL.lyricsRowCurrent)).toContainText(/line ([4-9]|\d\d)\b/, { timeout: 30_000 });
	const { faceAt, lyricAt } = await tv.evaluate(() => {
		const face = performance
			.getEntriesByType('resource')
			.find((e) => e.name.endsWith('/fonts/asap-condensed-700.woff2')) as PerformanceResourceTiming | undefined;
		return { faceAt: face?.responseEnd, lyricAt: (window as unknown as { firstLyricAt?: number }).firstLyricAt };
	});
	expect(faceAt, 'the sign face was fetched').toBeDefined();
	expect(lyricAt, 'a lyric row appeared').toBeDefined();
	const dir = process.env.TV_LYRICS_SHOTS;
	if (dir) await tv.screenshot({ path: `${dir}/tv-lyrics-1920.png` });
	// The face had arrived before the first words asked for it, so this cold load draws it (#2714).
	expect(faceAt!).toBeLessThan(lyricAt!);

	const settings = (await (await phone.request.get('/api/room/settings')).json()) as {
		data: { tvLyrics: { font: string; lines: string } };
	};
	expect(settings.data.tvLyrics).toMatchObject({ font: 'sign', lines: '2' });
	const face = await tv.locator(SEL.lyricsRowCurrent).evaluate((el) => getComputedStyle(el).fontFamily);
	expect(face).toContain('Encore Sign');
	// On screen: the current row, one behind and two ahead (T-04's owner decision, #2558). A row counts when most of it is inside the
	// stage's clipping box.
	const shown = await tv.locator(SEL.lyricsRowCurrent).evaluate((current) => {
		let clip: Element | null = current.parentElement;
		while (clip && getComputedStyle(clip).overflowY === 'visible') clip = clip.parentElement;
		const box = (clip ?? document.documentElement).getBoundingClientRect();
		const rows = [...current.parentElement!.querySelectorAll(':scope > .row')];
		const at = rows.indexOf(current);
		return rows
			.map((r, i) => {
				const b = r.getBoundingClientRect();
				const inside = Math.max(0, Math.min(b.bottom, box.bottom) - Math.max(b.top, box.top));
				return b.height > 0 && inside / b.height > 0.6 ? i - at : null;
			})
			.filter((d) => d !== null);
	});
	expect(shown).toEqual([-1, 0, 1, 2]);
	// C-04 (room-tv-lyrics.spec) offers the default since #2821; the room's settings read it.
	const s = (await (await phone.request.get('/api/room/settings')).json()) as { data: { tvLyrics: { font: string } } };
	expect(s.data.tvLyrics.font).toBe('sign');
	await ctx.close();
});
