/*
 * P38: THE CHORUS IS EVERYONE'S (proposal 38, docs/FRONTEND.md#the-chorus).
 *
 * The host pastes words whose chorus comes round seven times. The treatment is off by default (#1513): a solo song
 * shows no gold and no cue until the host's switch turns it on, live. With it on, "Chorus" stands over the row that
 * opens each chorus from the line before it, the chorus rows are drawn in the room's gold while the singer's colour
 * keeps the active word, and nothing on the page moves. Reduce Motion gets the cue with no fade.
 */
import { test, expect, type World } from '../../world/fixtures';
import { SEL } from '../../world/selectors';
import { DEMO_LIBRARY } from '../../world/seed';
import { startFakeWorker } from '../../world/workers';
import { queueReady } from '../../world/actors';
import { saveWords } from '../../world/lyrics';
import { sendPlayerCommand, serverPlayback } from './audio-probe-support';
import { parseLyricsDoc } from '$lib/tv/lyrics';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';

test.use({
	demoLibrary: [[...DEMO_LIBRARY, { file: 'lyric-fix-song.wav', seconds: 40, hz: [220, 330] }], { scope: 'test' }]
});

const CHORUS = ['Sing it out loud', 'Everybody now', 'This one is ours'];
/** Three verse lines then the chorus, seven times, and a last verse: 45 lines on the fake worker's 0.8 s grid. */
const LINES = Array.from({ length: 45 }, (_, i) =>
	i % 6 < 3 || i >= 42 ? { text: `Verse ${Math.floor(i / 6) + 1} line ${(i % 6) + 1}` } : { text: CHORUS[(i % 6) - 3]! }
);
const GOLD = 'rgb(255, 223, 122)';
/** A computed colour as `r, g, b, a` in 0-255 and 0-1: `color-mix` serialises as `color(srgb …)`, a literal as `rgb()`. */
function rgba(css: string | null | undefined): string {
	const srgb = css?.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/);
	const n = srgb
		? [...srgb.slice(1, 4).map((v) => Math.round(Number(v) * 255)), Number(srgb[4] ?? 1)]
		: (css?.match(/[\d.]+/g)?.map(Number) ?? []);
	return [...n.slice(0, 3), n[3] ?? 1].join(', ');
}

async function audit(page: Page, mediaId: string) {
	return (await (await page.request.get(`/api/audit/${mediaId}`)).json()).media;
}

/** `chorus` switches the treatment on for the test; the room's own default is off. */
async function stage(world: World, chorus = true, lines = LINES) {
	await startFakeWorker(world, { seconds: 40 });
	const phone = await world.openPhone('P38Host');
	await world.becomeHost(phone);
	const track = await world.awaitDemoTrack('lyric-fix');
	expect((await phone.request.post('/api/process', { data: { mediaId: track.id } })).ok()).toBe(true);
	await expect.poll(async () => (await audit(phone, track.id))?.lyricsRef ?? null, { timeout: 60_000 }).not.toBeNull();
	const auto = (await audit(phone, track.id)).lyricsRef;
	const rev = (await audit(phone, track.id)).lyricsEditRev ?? 0;
	const pasted = await saveWords(phone.request, track.id, lines, rev);
	expect(pasted.status(), await pasted.text()).toBe(200);
	await expect.poll(async () => (await audit(phone, track.id)).lyricsRef, { timeout: 30_000 }).not.toBe(auto);
	const room = { lyricsHighlight: 'word', lyricsLeadMs: 0, ...(chorus ? { tvChorus: true } : {}) };
	expect((await phone.request.put('/api/room/settings', { data: { patch: room } })).ok()).toBe(true);
	await queueReady(phone, track.title);
	return { phone, track };
}

async function openTv(world: World, reducedMotion: 'reduce' | 'no-preference' = 'no-preference') {
	const tv = await world.openTv();
	await tv.emulateMedia({ reducedMotion });
	await tv.locator(SEL.tvConnected).waitFor({ state: 'attached' });
	await tv.evaluate(() => {
		const w = window as unknown as { cls: number };
		w.cls = 0;
		new PerformanceObserver((list) => {
			for (const e of list.getEntries() as unknown as { value: number }[]) w.cls += e.value;
		}).observe({ type: 'layout-shift', buffered: false });
	});
	await tv.mouse.click(960, 540);
	await tv.locator(SEL.lyricsRowCurrent).waitFor({ timeout: 30_000 });
	return tv;
}

/**
 * Pauses, then seeks into a line that precedes a chorus, so the cue is on and STAYS on. Pausing after seeing the cue
 * raced its 0.7 s line under load. The TV ignores a seek under 1.5 s from where it stands, so the line is 2 s off.
 */
async function holdOnCue(world: World, phone: Page, mediaId: string, tv: Page) {
	await sendPlayerCommand(phone, { cmd: 'pause' });
	await expect.poll(async () => (await serverPlayback(world.baseURL)).state.isPlaying).toBe(false);
	const path = join(world.mediaDir, (await audit(phone, mediaId)).lyricsRef);
	const doc = parseLyricsDoc(JSON.parse(readFileSync(path, 'utf8')));
	const now = (await serverPlayback(world.baseURL)).state.positionSec;
	const before = doc!.lines.filter((l, i) => i % 6 === 2 && i < 42 && l.start !== null && l.end !== null);
	const line = before.find((l) => Math.abs((l.start! + l.end!) / 2 - now) >= 2)!;
	await sendPlayerCommand(phone, { cmd: 'seek', positionSec: (line.start! + line.end!) / 2 });
	await expect(tv.locator('.lyrics .chorus-cue.on')).toHaveCount(1, { timeout: 10_000 });
}

/** Index of each row matching `selector` among the reel's rows. */
const rowIndex = (tv: Page, selector: string) =>
	tv.evaluate((s) => {
		const rows = [...document.querySelectorAll('.lyrics .row')];
		return rows.findIndex((r) => r.matches(s));
	}, selector);

async function frame(tv: Page, testInfo: TestInfo, name: string): Promise<void> {
	// The frame shows the line at rest, not the reel or a colour mid-transition.
	await tv
		.locator('.lyrics .reel')
		.evaluate((el) => Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)));
	const path = testInfo.outputPath(`${name}.png`);
	await tv.screenshot({ path });
	await testInfo.attach(name, { path, contentType: 'image/png' });
}

test('P38 · "Chorus" before each chorus, its rows in the room gold, the singer still leading, and nothing moves', async ({
	world
}, testInfo) => {
	test.setTimeout(150_000);
	await stage(world);
	const tv = await openTv(world);

	// Each step waits for the next time round: a line lasts 0.7 s and the chorus comes back every 4.8 s.
	// A verse: no cue yet, the chorus rows ahead already gold at the upcoming level.
	await expect(tv.locator(SEL.lyricsRowCurrent)).toContainText(/Verse \d line 1/, { timeout: 15_000 });
	await expect(tv.locator('.lyrics .row.chorus')).toHaveCount(21);
	await expect(tv.locator('.lyrics .chorus-cue')).toHaveCount(7);
	await expect(tv.locator('.lyrics .chorus-cue').first()).toHaveText('Chorus');
	await expect(tv.locator('.lyrics .chorus-cue.on')).toHaveCount(0);
	await frame(tv, testInfo, 'tv-1920-verse');

	// The line before the chorus: the cue stands over the next row, which opens a chorus.
	await expect(tv.locator(SEL.lyricsRowCurrent)).toContainText(/Verse \d line 3/, { timeout: 15_000 });
	await expect(tv.locator('.lyrics .chorus-cue.on')).toHaveCount(1);
	expect(await rowIndex(tv, ':has(> .chorus-cue.on)')).toBe((await rowIndex(tv, '.current')) + 1);
	// Settled, not all: under load the next line can cancel the fade, and that frame is still the cue.
	await tv.evaluate(() =>
		Promise.allSettled(
			document
				.querySelector('.lyrics .chorus-cue.on')
				?.getAnimations()
				.map((a) => a.finished) ?? []
		)
	);
	await frame(tv, testInfo, 'tv-1920-cue');

	// The chorus: the row's unsung words gold, the active word the singer's own colour, the cue gone.
	await expect(tv.locator(SEL.lyricsRowCurrent)).toContainText('Sing it out loud', { timeout: 15_000 });
	await expect(tv.locator('.lyrics .chorus-cue.on')).toHaveCount(0);
	// Sampled on a frame where a chorus row is current and still has a settled unsung word: under load the row can be
	// fully sung before one read lands (#2207), so a miss waits for the next chorus line instead of reading nothing.
	const sample = () =>
		tv.evaluate(() => {
			const row = document.querySelector('.lyrics .row.current.chorus');
			const ahead = row && [...row.querySelectorAll('.word:not(.done):not(.active)')].at(-1);
			if (!ahead || ahead.getAnimations().length > 0) return null;
			const active = row.querySelector('.word.active');
			// The active word FILLS (proposal 47): its sung part is the copy revealed over it (`::after`).
			const fill = active && getComputedStyle(active, '::after').color;
			return { active: fill ?? null, ahead: getComputedStyle(ahead).color };
		});
	let colours: Awaited<ReturnType<typeof sample>> = null;
	await expect
		.poll(async () => (colours = await sample()), { timeout: 15_000, message: 'no chorus row with an unsung word' })
		.not.toBeNull();
	expect(rgba(colours!.ahead), 'unsung chorus words').toBe('255, 223, 122, 0.66');
	if (colours!.active) expect(rgba(colours!.active), 'the active word keeps the singer').not.toBe(rgba(GOLD));
	await frame(tv, testInfo, 'tv-1920-chorus');

	// The verse after: colour eases back, and the chorus behind it is past, fully lit in the colour its words were sung
	// in, the singer's, like the verse before it (owner, #1681).
	await expect(tv.locator(SEL.lyricsRowCurrent)).toContainText(/Verse \d line 1/, { timeout: 15_000 });
	const inkOf = async (sel: string) =>
		rgba(
			await tv
				.locator(sel)
				.last()
				.evaluate((el) => getComputedStyle(el).color)
		);
	await expect.poll(() => inkOf('.lyrics .row.chorus.past')).toBe(await inkOf('.lyrics .row.past:not(.chorus)'));
	expect(await inkOf('.lyrics .row.chorus.past'), 'a sung chorus stays lit').toMatch(/, 1$/);
	await expect(tv.locator('.lyrics .row.current')).not.toHaveClass(/chorus/);
	await frame(tv, testInfo, 'tv-1920-after');

	expect(await tv.evaluate(() => (window as unknown as { cls: number }).cls), 'layout shift through a chorus').toBe(0);

	// The same moments on a 1280 screen.
	await tv.setViewportSize({ width: 1280, height: 720 });
	await expect(tv.locator(SEL.lyricsRowCurrent)).toContainText(/Verse \d line 3/, { timeout: 15_000 });
	await expect(tv.locator('.lyrics .chorus-cue.on')).toHaveCount(1);
	// Settled, not all: under load the next line can cancel the fade, and that frame is still the cue.
	await tv.evaluate(() =>
		Promise.allSettled(
			document
				.querySelector('.lyrics .chorus-cue.on')
				?.getAnimations()
				.map((a) => a.finished) ?? []
		)
	);
	await frame(tv, testInfo, 'tv-1280-cue');
	// ANY chorus row, which is up for 2.1 s: one 0.7 s line was missed by polls backed off to a second apart under load
	// (#1134).
	await expect(tv.locator('.lyrics .row.current.chorus')).toBeAttached({ timeout: 15_000 });
	await frame(tv, testInfo, 'tv-1280-chorus');
});

test('P38 · under Reduce Motion the cue appears with no fade', async ({ world }) => {
	test.setTimeout(150_000);
	const { phone, track } = await stage(world);
	const tv = await openTv(world, 'reduce');
	await holdOnCue(world, phone, track.id, tv);
	const cue = tv.locator('.lyrics .chorus-cue.on');
	expect(await cue.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
	expect(await cue.evaluate((el) => el.getAnimations().length)).toBe(0);
	expect(await cue.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
});

// The chorus opens on the demo words, on kanji, and on accented capitals: the tallest glyphs a romanised song brings.
for (const [name, opener] of [
	['demo', CHORUS[0]],
	['ja', '東響の夜を歌う'],
	['accented', 'ǺÉ Élan Ôde']
] as const) {
	test(`P38 · on a romanised song the cue covers neither the reading above nor its own ${name} row (#1581)`, async ({
		world
	}, testInfo) => cueClears(world, testInfo, name, opener));
}

async function cueClears(world: World, testInfo: TestInfo, name: string, opener: string) {
	test.setTimeout(150_000);
	const lines = LINES.map((l) => (l.text === CHORUS[0] ? { text: opener } : l));
	const { phone, track } = await stage(world, true, lines);
	// The pasted words carry no reading, so the artifact is given one per line, the way the worker writes one for CJK.
	const path = join(world.mediaDir, (await audit(phone, track.id)).lyricsRef);
	const raw = JSON.parse(readFileSync(path, 'utf8')) as { lines: Record<string, unknown>[] };
	raw.lines.forEach((l) => (l.romanization = 'lù dēng yì zhǎn gē shēng'));
	writeFileSync(path, JSON.stringify(raw));
	const tv = await openTv(world);
	await expect(tv.locator('.lyrics.romanized')).toBeAttached();
	// Held on the cue, so both screens measure the same moment.
	await holdOnCue(world, phone, track.id, tv);
	for (const size of [
		{ width: 1920, height: 1080 },
		{ width: 1280, height: 720 }
	]) {
		await tv.setViewportSize(size);
		await frame(tv, testInfo, `tv-${size.width}-cue-romanized-${name}`);
		// INK, not font boxes: glyph extents from canvas metrics on each text's own baseline. The boxes overlap by
		// design (the leading is shared); what must not overlap is what is drawn.
		const clear = await tv.evaluate(() => {
			const ctx = document.createElement('canvas').getContext('2d')!;
			const ink = (el: Element, nodes: Node[]) => {
				const r = document.createRange();
				r.setStartBefore(nodes[0]!);
				r.setEndAfter(nodes.at(-1)!);
				const top = Math.min(...[...r.getClientRects()].filter((b) => b.height > 0).map((b) => b.top));
				ctx.font = getComputedStyle(el).font;
				const text = nodes.map((n) => n.textContent).join('');
				const m = ctx.measureText(text.trim());
				const base = top + m.fontBoundingBoxAscent;
				return { top: base - m.actualBoundingBoxAscent, bottom: base + m.actualBoundingBoxDescent };
			};
			const cue = document.querySelector('.lyrics .chorus-cue.on')!;
			const row = cue.parentElement!;
			const reading = row.previousElementSibling!.querySelector('.romanization')!;
			const own = [...row.childNodes].filter((n) => n !== cue && !(n as Element).classList?.contains('romanization'));
			const c = ink(cue, [...cue.childNodes]);
			return {
				above: Math.round(c.top - ink(reading, [...reading.childNodes]).bottom),
				own: Math.round(ink(row, own).top - c.bottom)
			};
		});
		expect(clear.above, `${size.width}: the cue's ink clears the reading above`).toBeGreaterThanOrEqual(1);
		expect(clear.own, `${size.width}: the cue's ink clears its own ${name} row's words`).toBeGreaterThanOrEqual(1);
	}
}

test("P38 · off by default: a solo song shows no gold and no cue until the host's switch turns it on, live (#1513)", async ({
	world
}, testInfo) => {
	test.setTimeout(150_000);
	// A room that never touched the switch: the one singer's song, its chorus seven times, and nothing marked.
	const { phone } = await stage(world, false);
	const tv = await openTv(world);
	await expect(tv.locator(SEL.lyricsRowCurrent)).toContainText(/Verse \d line 3/, { timeout: 15_000 });
	await expect(tv.locator('.lyrics .row.chorus')).toHaveCount(0);
	await expect(tv.locator('.lyrics .chorus-cue')).toHaveCount(0);
	await frame(tv, testInfo, 'tv-1920-off');

	// The switch's page went with #2821; Room settings has no chorus row (D-43), so it is set by the room's route,
	// which still takes the old TV's columns (shim: legacy-adapter, until the TV's switch).
	const chorus = (on: boolean) => phone.request.put('/api/room/settings', { data: { patch: { tvChorus: on } } });
	// On: the gold and the "Chorus" cue come back, without a reload.
	expect((await chorus(true)).ok()).toBe(true);
	await expect(tv.locator('.lyrics .row.chorus')).toHaveCount(21, { timeout: 5_000 });
	await expect(tv.locator('.lyrics .chorus-cue')).toHaveCount(7);
	await expect(tv.locator('.lyrics .chorus-cue').first()).toHaveText('Chorus');
	await expect(tv.locator(SEL.lyricsRowCurrent)).toContainText(/Verse \d line 3/, { timeout: 15_000 });
	await expect(tv.locator('.lyrics .chorus-cue.on')).toHaveCount(1);
	await frame(tv, testInfo, 'tv-1920-on');
	// And off again.
	expect((await chorus(false)).ok()).toBe(true);
	await expect(tv.locator('.lyrics .row.chorus')).toHaveCount(0, { timeout: 5_000 });
	await expect(tv.locator('.lyrics .chorus-cue')).toHaveCount(0);
});
