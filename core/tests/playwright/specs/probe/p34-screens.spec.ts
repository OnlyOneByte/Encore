// P34 PR 3: the room's screens, from the screens' side. The host names a screen, makes one the TV between songs
// (mid-song a screen becomes the TV only when tapped on it), and removes one, which then says so and can be opened
// again; a copy reports how far it runs from the TV. Guests may too, unless the room's host locked screens (D-02).
// Only cookieless screens are capped, and the room's TV always gets back in and takes its seat back. The host's page
// is C-08 since #2821 (room-screens.spec); here the host drives its routes, and C-08 is checked for a cold load's
// shift. `SHOT_DIR=<dir>` writes a removed screen at 1920.
import { randomBytes } from 'node:crypto';
import WebSocket from 'ws';
import { test, expect } from '../../world/fixtures';
import { startFakeWorker } from '../../world/workers';
import { readySong, queueReady } from '../../world/actors';
import { sendPlayerCommand } from './audio-probe-support';
import { screenAct, screenRows } from '../../world/screens';
import { MAX_COOKIELESS_SCREENS } from '../../../../src/lib/server/rooms/tv-screens';
import type { Browser, Page } from '@playwright/test';
import type { World } from '../../world/fixtures';
import type { Screen } from '../../../../src/lib/contract/screens';

/** A /tv on its own context. `real` carries the world's seat cookie; any other gets its own from GET /tv. */
async function openScreen(browser: Browser, world: World, real = false, w = 1920, h = 1080): Promise<Page> {
	const ctx = await browser.newContext({ viewport: { width: w, height: h }, baseURL: world.baseURL });
	if (real) await ctx.addCookies([world.tvCookie]);
	const page = await ctx.newPage();
	await page.goto(`/tv?room=${encodeURIComponent(world.code)}`);
	await page.locator('.status.on').waitFor({ state: 'attached', timeout: 15_000 });
	return page;
}
/** The lyric box's top and bottom, rounded to whole pixels. */
const reelBox = (p: Page) =>
	p.evaluate(() => {
		const r = document.querySelector('.lyrics')!.getBoundingClientRect();
		return [Math.round(r.top), Math.round(r.bottom)];
	});
const shot = async (page: Page, name: string) => {
	if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` });
};
const rows = screenRows;

test('the host sees, names, swaps and removes the screens; a guest sees them but cannot remove one', async ({
	browser,
	world
}) => {
	test.setTimeout(180_000);
	const worker = await startFakeWorker(world, { seconds: 60 });
	try {
		const tv = await openScreen(browser, world, true);
		const a = await openScreen(browser, world);
		const b = await openScreen(browser, world);
		const ana = await world.openPhone('Ana');
		const guest = await world.openPhone('Bo');
		const host = await world.openPhone('Host');
		await world.becomeHost(host);

		// D-02: with no room host, every Screens action is any joined guest's.
		expect((await guest.request.get('/api/room/screens')).status()).toBe(200);
		for (const action of ['remove', 'make-tv'] as const) {
			const unknown = await screenAct(guest, action, 'x');
			expect(unknown.status(), action).toBe(404);
		}
		// The host's page is C-08 since #2821 (room-screens.spec holds its cards, sheet and frames); here the host
		// drives D-41 and D-28's routes, and the screens themselves are what is checked.
		await expect.poll(async () => (await rows(host)).length, { timeout: 10_000 }).toBe(3);
		const [first, ...copies] = await rows(host);
		expect(first).toMatchObject({ isTv: true, name: 'Screen 1' });
		expect(copies.map((c) => c.name)).toEqual(['Screen 2', 'Screen 3']);

		// Between songs the host can hand the seat to a copy, and back.
		expect((await screenAct(host, 'make-tv', copies[0]!.id)).ok()).toBe(true);
		await expect.poll(async () => (await rows(host))[0]!.name).toBe('Screen 2');
		await expect(tv.locator('.copy-chip')).toBeAttached();
		await expect(a.locator('.copy-chip')).toHaveCount(0);
		expect((await screenAct(host, 'make-tv', first!.id)).ok()).toBe(true);
		await expect.poll(async () => (await rows(host))[0]!.name).toBe('Screen 1');

		// A name sticks to the screen through a reload.
		expect((await screenAct(host, 'rename', copies[1]!.id, { name: '  Kitchen  ' })).ok()).toBe(true);
		await b.reload();
		await expect.poll(async () => (await rows(host)).map((r) => r.name)).toContain('Kitchen');

		// Mid-song: copies report their drift, and the seat moves only by a tap on the screen itself.
		await readySong(world, ana, 'caroline');
		// At the edge: in the lobby a copy's "Make this the TV" sits mid-screen, in the QR's place.
		for (const p of [tv, a, b]) await p.mouse.click(1918, 540);
		await queueReady(ana, 'caroline');
		const kitchenSync = async () => {
			const all = ((await (await host.request.get('/api/room/screens')).json()) as { data: Screen[] }).data;
			return all.find((s) => s.name === 'Kitchen')?.sync;
		};
		await expect.poll(kitchenSync, { timeout: 30_000 }).toMatch(/^(ok|behind)$/);
		const midSong = await screenAct(host, 'make-tv', copies[0]!.id);
		expect(midSong.status()).toBe(409);
		expect((await midSong.json()).detail.reason).toBe('mid-song');

		// The TV cannot be removed; a copy can, says so, and comes back as a new screen when opened again.
		const tvRemove = await screenAct(host, 'remove', first!.id);
		expect(tvRemove.status()).toBe(409);
		// Removed while its own seat line is still up: that line's 4 s clear must not blank the removal's (#1378).
		const status = b.locator('p.vh[role="status"]');
		await b.reload();
		await expect(status).toHaveText(/\S/, { timeout: 15_000 });
		// Remove's Undo (the toast's restore) inside the window keeps the screen open (#1468).
		const kitchen = copies[1]!.id;
		const removed = await screenAct(host, 'remove', kitchen);
		expect(removed.ok()).toBe(true);
		await expect.poll(async () => (await rows(host)).map((r) => r.name)).not.toContain('Kitchen');
		expect((await screenAct(host, 'restore', kitchen)).ok()).toBe(true);
		await expect.poll(async () => (await rows(host)).map((r) => r.name)).toContain('Kitchen');
		await expect(b.locator('.shut-line')).toHaveCount(0);
		// Removed for good once the window passes.
		expect((await screenAct(host, 'remove', kitchen)).ok()).toBe(true);
		await expect(b.locator('.shut-line')).toHaveText('This screen was removed', { timeout: 20_000 });
		await expect(status).toHaveText('This screen was removed');
		await expect.poll(async () => (await rows(host)).map((r) => r.name)).not.toContain('Kitchen');
		// It stays down, and says so: no redial brings it back, and the line outlasts the seat line's clear.
		await b.waitForTimeout(5_000);
		expect((await rows(host)).length).toBe(2);
		expect(await status.textContent()).toBe('This screen was removed');
		await shot(b, 'removed-1920');
		// D-41 keeps the removed row ("Taken out tonight"); Open again is a new screen beside it.
		const kept = (await rows(host, { all: true })).map((r) => r.id);
		await b.getByRole('button', { name: 'Open again' }).click();
		await expect
			.poll(async () => (await rows(host)).filter((r) => !kept.includes(r.id)).length, { timeout: 15_000 })
			.toBe(1);
		await expect(b.locator('.shut-line')).toHaveCount(0);
		await expect(tv.locator('.lower-third')).toContainText(/Ana/);

		// The TV reloading mid-song is the TV again at once.
		await tv.reload();
		await expect(tv.locator('.lower-third')).toContainText(/Ana/, { timeout: 15_000 });
		await expect(tv.locator('.shut-out')).toHaveCount(0);
		await expect.poll(async () => (await rows(host))[0]!.isTv).toBe(true);
	} finally {
		await worker.stop();
	}
});

/** A role=tv socket from a script: no Origin, and no cookie unless `minted` (a made-up `encore_tv`, as any script can
 *  have). Resolves `too-many` when its snapshot says so (D-28: one too many is told, never closed), else its close
 *  code, else `open`. */
function rawTv(world: World, minted = false) {
	const url = `${world.baseURL.replace(/^http/, 'ws')}/ws?role=tv&room=${encodeURIComponent(world.code)}`;
	const headers = minted ? { cookie: `encore_tv=${randomBytes(24).toString('base64url')}` } : undefined;
	const ws = new WebSocket(url, { headers });
	// One too many is sent its snapshot at once, unasked; any other screen hears nothing until its hello.
	const tooMany = new Promise<typeof TOO_MANY>((r) =>
		ws.on('message', (m) => {
			const f = JSON.parse(String(m)) as { t?: string; room?: { screen?: { status?: string } } };
			if (f.t === 'snapshot' && f.room?.screen?.status === TOO_MANY) r(TOO_MANY);
		})
	);
	const opened = new Promise<'open'>((r) => ws.on('open', () => setTimeout(() => r('open'), 1_000)));
	const closed = new Promise<number>((r) => ws.on('close', (code) => r(code)));
	return { ws, outcome: Promise.race([tooMany, opened, closed]) };
}
const TOO_MANY = 'too-many';
const FLOOD = 8;
const tvRow = async (host: Page) => (await rows(host)).find((r) => r.isTv);

// The review of #1204: a script fills the room with cookieless sockets, the TV is off past the seat wait (the seat goes
// free), and the TV comes back. It must get in and take the seat.
test('cookieless sockets cannot fill the room against the TV, even after its seat has lapsed', async ({
	browser,
	world
}) => {
	test.setTimeout(180_000);
	const tv = await openScreen(browser, world, true);
	const host = await world.openPhone('Host');
	await world.becomeHost(host);
	const socks = [];
	for (let i = 0; i < FLOOD; i++) socks.push(rawTv(world));
	const outcomes = await Promise.all(socks.map((s) => s.outcome));
	// They fill their own pool and no more: the rest are turned away as one too many.
	expect(outcomes.filter((o) => o === 'open')).toHaveLength(MAX_COOKIELESS_SCREENS);
	expect(outcomes.filter((o) => o === TOO_MANY)).toHaveLength(FLOOD - MAX_COOKIELESS_SCREENS);
	await tv.context().close();
	await host.waitForTimeout(1_000);
	const topUp = rawTv(world);
	socks.push(topUp);
	expect(await topUp.outcome).toBe(TOO_MANY);
	// Past the seat's wait (TV_SEAT_SLOW_BOOT_MS, 60 s): the seat is free now.
	await host.waitForTimeout(70_000);
	const back = await openScreen(browser, world, true);
	await expect(back.locator('.shut-out')).toHaveCount(0);
	await expect.poll(async () => (await rows(host)).find((r) => r.isTv)?.canBeTv ?? false).toBe(true);
	await expect(back.locator('.copy-chip')).toHaveCount(0);
	for (const s of socks) s.ws.close();
});

// The review of #1204, round 2: a script mints cookies (any GET /tv hands one out), the TV is off past the seat wait,
// and the script's newest screen stands in. The room's TV must still get in and take its seat back, and the host
// must be able to remove the stand-in.
test("a script minting cookies cannot keep the room's TV out, and the host can remove its stand-in", async ({
	browser,
	world
}) => {
	test.setTimeout(240_000);
	const tv = await openScreen(browser, world, true);
	const host = await world.openPhone('Host');
	await world.becomeHost(host);
	const roomTv = (await tvRow(host))!.id;
	const socks = [];
	for (let i = 0; i < 9; i++) socks.push(rawTv(world, true));
	// No cap on screens with a cookie: every one is open.
	expect(await Promise.all(socks.map((s) => s.outcome))).toEqual(Array(9).fill('open'));
	await tv.context().close();
	await host.waitForTimeout(1_000);
	for (let i = 0; i < 3; i++) socks.push(rawTv(world, true));
	expect(await Promise.all(socks.slice(-3).map((s) => s.outcome))).toEqual(Array(3).fill('open'));
	// Past the seat's wait (TV_SEAT_SLOW_BOOT_MS, 60 s): a script screen stands in.
	await host.waitForTimeout(70_000);
	const standIn = (await tvRow(host))!;
	expect(standIn.id).not.toBe(roomTv);
	// The host removes it: the seat waits for the room's TV again, then the next screen stands in.
	const removed = await screenAct(host, 'remove', standIn.id);
	expect(removed.status()).toBe(200);
	await expect.poll(async () => (await rows(host)).map((r) => r.id)).not.toContain(standIn.id);
	// The removal waits out the Undo window (#1468) before the seat moves on, so 25 s plus that window.
	await expect.poll(async () => (await tvRow(host))?.id, { timeout: 40_000 }).toBeDefined();
	expect([roomTv, standIn.id]).not.toContain((await tvRow(host))!.id);
	// The room's TV comes back: it gets in, and takes the seat from the stand-in.
	const back = await openScreen(browser, world, true);
	await expect(back.locator('.shut-out')).toHaveCount(0);
	await expect.poll(async () => (await tvRow(host))?.id).toBe(roomTv);
	await expect(back.locator('.copy-chip')).toHaveCount(0);
	expect((await screenAct(host, 'remove', roomTv)).status()).toBe(409);
	for (const s of socks) s.ws.close();
});

// Owner ruling (#1204): a screen becomes the TV mid-song only when tapped. So the room's TV, back while a stand-in
// plays a song, waits for that song to end, says so, and then is the TV.
test("the room's TV back mid-song takes its seat when the song ends, not before", async ({ browser, world }) => {
	test.setTimeout(240_000);
	const worker = await startFakeWorker(world, { seconds: 60 });
	try {
		const tv = await openScreen(browser, world, true);
		const standIn = await openScreen(browser, world);
		const ana = await world.openPhone('Ana');
		const host = await world.openPhone('Host');
		await world.becomeHost(host);
		const roomTv = (await tvRow(host))!.id;
		const standInId = (await rows(host)).find((r) => !r.isTv)!.id;
		await readySong(world, ana, 'caroline');
		await tv.context().close();
		// Past the seat's wait (TV_SEAT_SLOW_BOOT_MS, 60 s): the other screen stands in, and plays Ana's song.
		await expect.poll(async () => (await tvRow(host))?.id, { timeout: 90_000 }).toBe(standInId);
		await queueReady(ana, 'caroline');
		await expect(standIn.locator('.lower-third')).toContainText(/Ana/, { timeout: 30_000 });
		const back = await openScreen(browser, world, true);
		await expect(back.locator('.shut-out')).toHaveCount(0);
		await expect(back.locator('.copy-line')).toHaveText('TV again after this song');
		// On a phone the longest line takes no more room than the quiet one: the room's TV, phone-sized, keeps its
		// lyrics exactly where a quiet copy at the same width has them (#1205), at 390 and 320.
		const quiet = await openScreen(browser, world, false, 390, 844);
		for (const [w, h] of [
			[390, 844],
			[320, 568]
		] as const) {
			for (const p of [back, quiet]) await p.setViewportSize({ width: w, height: h });
			for (const p of [back, quiet]) await p.locator('.lyrics .row').first().waitFor({ timeout: 30_000 });
			await expect(back.locator('.copy-line')).toHaveText('TV again after this song');
			// Polled until both have measured their chips after the resize; then the two boxes must be the same.
			await expect
				.poll(async () => `${await reelBox(back)}` === `${await reelBox(quiet)}`, {
					message: `the lyrics sit lower under "TV again" at ${w}`
				})
				.toBe(true);
			// At 390 every line fits one row, so the line is one row tall: no longest-line sizer adds an empty one.
			if (w === 390) {
				// The shown TEXT's box, not its span's: a grid item stretches to the row the tallest sizer sets.
				const { line, text, rows } = await back.evaluate(() => {
					const range = document.createRange();
					range.selectNodeContents(document.querySelector('.copy-line > span')!);
					return {
						line: document.querySelector('.copy-line')!.getBoundingClientRect().height,
						text: range.getBoundingClientRect().height,
						rows: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size
					};
				});
				expect(rows, '"TV again" fits one row at 390').toBe(1);
				// A line box is a little taller than its glyphs; a second row would make it about twice the text.
				expect(line, 'the copy line is one row at 390').toBeLessThan(text * 1.5);
			}
			await shot(back, `tv-again-${w}`);
			await shot(quiet, `quiet-${w}`);
		}
		await quiet.context().close();
		await back.setViewportSize({ width: 1920, height: 1080 });
		await back.waitForTimeout(5_000);
		expect((await tvRow(host))?.id, 'no handover mid-song').toBe(standInId);
		await sendPlayerCommand(ana, { cmd: 'skip' });
		await expect.poll(async () => (await tvRow(host))?.id).toBe(roomTv);
		await expect(back.locator('.copy-chip')).toHaveCount(0);
		await expect(standIn.locator('.copy-line')).toHaveText('This screen is quiet');
	} finally {
		await worker.stop();
	}
});

/** One cold load of the Screens page, as the host: its layout shift (excluding input-led shifts) and when the
 *  first row was in the DOM, in ms from navigation start. */
async function coldLoad(browser: Browser, world: World, host: Page, cpu: number) {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: world.baseURL });
	await ctx.addCookies(await host.context().cookies());
	const page = await ctx.newPage();
	await page.addInitScript(() => {
		const w = window as unknown as { __cls: number; __firstRow: number | null; __shifts: string[] };
		w.__cls = 0;
		w.__firstRow = null;
		w.__shifts = [];
		type Shift = PerformanceEntry & {
			value: number;
			hadRecentInput: boolean;
			sources: { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[];
		};
		const name = (n: Node | null) =>
			n instanceof Element ? `${n.tagName.toLowerCase()}.${[...n.classList].join('.')}` : String(n?.nodeName);
		const box = (r: DOMRectReadOnly) =>
			`${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`;
		new PerformanceObserver((l) => {
			// The page's own column only: the (client) shell's Now bar settles on its own and is not this page's claim.
			const inPage = (n: Node | null) => n instanceof Element && !!n.closest('[data-region="room-page"]');
			for (const e of l.getEntries() as Shift[])
				if (!e.hadRecentInput && e.sources.some((s) => inPage(s.node))) {
					w.__cls += e.value;
					// What moved, so a failure names it rather than a bare score.
					for (const s of e.sources)
						w.__shifts.push(
							`${Math.round(e.startTime)}ms ${name(s.node)} ${box(s.previousRect)} -> ${box(s.currentRect)}`
						);
				}
		}).observe({ type: 'layout-shift', buffered: true });
		new MutationObserver((_, mo) => {
			if (document.querySelector('[data-region="screen-list"] a')) {
				w.__firstRow = performance.now();
				mo.disconnect();
			}
		}).observe(document, { subtree: true, childList: true });
	});
	if (cpu > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu });
	// C-08 (#2821): the host's Screens page is /room/screens.
	await page.goto('/room/screens');
	await expect(page.locator('[data-region="screen-list"] a').first()).toBeVisible();
	await page.waitForTimeout(2_500);
	const m = await page.evaluate(() => {
		const w = window as unknown as { __cls: number; __firstRow: number | null; __shifts: string[] };
		return { cls: w.__cls, firstRowMs: w.__firstRow, shifts: w.__shifts };
	});
	await ctx.close();
	return m;
}

test('the Screens page arrives with its list: no layout shift on 8 cold loads', async ({ browser, world }) => {
	test.setTimeout(180_000);
	await openScreen(browser, world, true);
	await openScreen(browser, world);
	const host = await world.openPhone('Host');
	await world.becomeHost(host);
	const runs: { cpu: number; cls: number; firstRowMs: number | null; shifts: string[] }[] = [];
	for (const cpu of [1, 1, 1, 1, 4, 4, 4, 4]) runs.push({ cpu, ...(await coldLoad(browser, world, host, cpu)) });
	console.log(
		'P34SCREENSLOAD ' +
			JSON.stringify(runs.map(({ shifts: _, ...r }) => ({ ...r, firstRowMs: Math.round(r.firstRowMs ?? -1) })))
	);
	for (const r of runs) expect(r.cls, `CLS on a cold load at ${r.cpu}x: ${r.shifts.join('; ')}`).toBe(0);
});

// #1249 under D-02: naming the room's TV is the `screens` room control. With no room host, any tap names it, a guest
// script's included. Once the room's host locks `screens`, a script's claim takes nothing (DL-BLD-65): it stays a copy,
// the room's TV keeps playing, the host can remove the copy, and a guest is refused 403 locked.
test("a script's claim names the room's TV until the host locks screens; then it stays a copy the host removes", async ({
	browser,
	world
}) => {
	test.setTimeout(120_000);
	const tv = await openScreen(browser, world, true);
	const host = await world.openPhone('Host');
	const guest = await world.openPhone('Bo');
	const roomTv = (await tvRow(host))!.id;
	// The script: a minted cookie and a raw socket that claims the seat, as any guest's laptop could.
	const first = rawTv(world, true);
	expect(await first.outcome).toBe('open');
	first.ws.send(JSON.stringify({ type: 'tv:claim' }));
	await expect.poll(async () => (await tvRow(host))?.id).not.toBe(roomTv);
	const named = (await tvRow(host))!;
	// With screens open, the tap names the room's TV, which cannot be removed.
	expect((await screenAct(host, 'remove', named.id)).status()).toBe(409);
	// A tap on the old TV, now a copy, names it again.
	await tv.locator('.copy-claim').click();
	await expect.poll(async () => (await tvRow(host))?.id).toBe(roomTv);
	first.ws.close();

	// The room's host locks screens: a script's claim takes nothing now.
	expect((await host.request.post('/api/room/host')).status()).toBe(200);
	const lock = await host.request.put('/api/room/host/locks', { data: { locks: ['screens'], all: false } });
	expect(lock.status()).toBe(200);
	const seen = new Set((await rows(host)).map((r) => r.id));
	const script = rawTv(world, true);
	expect(await script.outcome).toBe('open');
	await expect.poll(async () => (await rows(host)).filter((r) => !seen.has(r.id)).length).toBe(1);
	const grabbed = (await rows(host)).find((r) => !seen.has(r.id))!;
	script.ws.send(JSON.stringify({ type: 'tv:claim' }));
	await host.waitForTimeout(1_000);
	expect((await tvRow(host))?.id, 'a locked claim moves no seat').toBe(roomTv);
	await expect(tv.locator('.copy-chip')).toHaveCount(0);
	const locked = await screenAct(guest, 'remove', grabbed.id);
	expect(locked.status()).toBe(403);
	expect(await locked.json()).toMatchObject({ ok: false, code: 'locked' });
	// The host removes it: the script is told it was removed (its socket stays open, D-47), and the room's TV plays on.
	const scriptTold = new Promise<string | undefined>((r) =>
		script.ws.on('message', (raw) => {
			const f = JSON.parse(String(raw)) as { t?: string; room?: { screen?: { status?: string } } };
			if (f.t === 'snapshot' && f.room?.screen?.status === 'removed') r(f.room.screen.status);
		})
	);
	expect((await screenAct(host, 'remove', grabbed.id)).ok()).toBe(true);
	expect(await scriptTold).toBe('removed');
	await expect.poll(async () => (await tvRow(host))?.id).toBe(roomTv);
	await expect(tv.locator('.copy-chip')).toHaveCount(0);
	// No dead button: a copy opened while screens is locked shows its chip with no "Make this the TV" (DL-BLD-65), and
	// it comes back when the host unlocks.
	const copy = await openScreen(browser, world);
	await expect(copy.locator('.copy-chip')).toBeAttached();
	await expect(copy.locator('.copy-claim')).toHaveCount(0);
	expect((await host.request.put('/api/room/host/locks', { data: { locks: [], all: false } })).status()).toBe(200);
	await expect(copy.locator('.copy-claim')).toBeVisible();
});
