// Remove a person (proposal 50, D-24), from the room's side: anyone joined removes anyone else, with a 10-second Undo;
// their turns leave and the name is free. Once the room's host locks `people` (D-02), only the host does. The page
// is C-11 since #2821 (room-person.spec holds its Confirm, toast, Undo and lock); here the remove and restore routes
// are driven, and the room is what is checked.
import { test, expect, type World } from '../../world/fixtures';
import { queueReady, readySong } from '../../world/actors';
import { DEMO_LIBRARY } from '../../world/seed';
import { startFakeWorker } from '../../world/workers';
import { joinData } from '../../world/join';
import type { Browser, Page } from '@playwright/test';

/** Past the server's hold (the 10-second toast plus its 2-second grace). */
const HOLD_MS = 14_000;

// A long song for the first turn, so the two behind it stay queued while the test runs.
test.use({ demoLibrary: [[...DEMO_LIBRARY, { file: 'long-night.wav', seconds: 120, hz: [196] }], { scope: 'test' }] });

/** `first` queues the long song, then a phone with two turns behind it goes away: its context closes, so it holds its
 *  name with its turns. */
async function awayWithTurns(world: World, first: Page, name: string): Promise<void> {
	const phone = await world.openPhone(name);
	for (const q of ['night', 'caroline', 'bohemian']) await readySong(world, phone, q);
	await queueReady(first, 'night');
	await queueReady(phone, 'caroline');
	await queueReady(phone, 'bohemian');
	await phone.context().close();
}

/** A fresh guest's join as `name`: 409 while someone in the room holds it. */
async function joinStatus(browser: Browser, world: World, name: string): Promise<number> {
	const ctx = await browser.newContext({ baseURL: world.baseURL });
	const status = (await ctx.request.post('/api/join', { data: joinData(world.code, name) })).status();
	await ctx.close();
	return status;
}

type People = { here: { id: string; displayName: string }[]; away: { id: string; displayName: string }[] };
const people = async (page: Page) => (await (await page.request.get('/api/people')).json()) as People;
const idOf = async (page: Page, name: string) =>
	[...(await people(page)).here, ...(await people(page)).away].find((p) => p.displayName === name)!.id;
const remove = (as: Page, id: string) => as.request.post(`/api/room/people/${id}/remove`);

test('a guest removes someone away: their turns leave and the name is free', async ({ world, browser }) => {
	test.setTimeout(120_000);
	await startFakeWorker(world);
	const maya = await world.openPhone('Maya');
	const ana = await world.openPhone('Ana');
	await awayWithTurns(world, ana, 'Theo');
	expect(await joinStatus(browser, world, 'Theo')).toBe(409);
	const theo = await idOf(maya, 'Theo');
	expect((await people(maya)).away.map((p) => p.id)).toContain(theo);

	expect((await remove(maya, theo)).status()).toBe(200);
	// The removal is at once (D-24): Theo's turns have left the line and the name is free.
	await expect.poll(() => joinStatus(browser, world, 'Theo'), { timeout: 10_000, intervals: [500] }).toBe(200);
	await expect.poll(async () => (await people(maya)).away.map((p) => p.id)).not.toContain(theo);
});

test('Undo inside the window keeps them, their turns and their name', async ({ world, browser }) => {
	test.setTimeout(120_000);
	await startFakeWorker(world);
	const maya = await world.openPhone('Maya');
	await awayWithTurns(world, maya, 'Theo');
	const theo = await idOf(maya, 'Theo');
	const removed = await remove(maya, theo);
	expect(removed.status()).toBe(200);
	const { data } = (await removed.json()) as { data: { undo: string } };
	const restored = await maya.request.post(`/api/room/people/${theo}/restore`, { data: { undo: data.undo } });
	expect(restored.status()).toBe(200);

	// Restored in place (D-24): the name is Theo's again, past the Undo window too.
	await maya.waitForTimeout(HOLD_MS);
	expect(await joinStatus(browser, world, 'Theo')).toBe(409);
	expect((await people(maya)).away.map((p) => p.id)).toContain(theo);
});

test('a guest removes someone here, and their phone is let go; never themselves', async ({ world }) => {
	test.setTimeout(120_000);
	const maya = await world.openPhone('Maya');
	const ana = await world.openPhone('Ana');
	expect((await remove(maya, await idOf(maya, 'Maya'))).status()).toBe(409);
	expect((await remove(maya, await idOf(maya, 'Ana'))).status()).toBe(200);
	// Ana's session ends at once (D-24): her phone is let go.
	await expect
		.poll(async () => (await ana.request.get('/api/me')).status(), { timeout: 10_000, intervals: [500] })
		.not.toBe(200);
});

// D-02: once the room's host locks `people`, a guest is refused 403 locked; the host still removes and restores.
test('with people locked by the room host, a guest is refused and the host still removes', async ({ world }) => {
	test.setTimeout(60_000);
	const hana = await world.openPhone('Hana');
	const maya = await world.openPhone('Maya');
	await world.openPhone('Ana');
	expect((await hana.request.post('/api/room/host')).status()).toBe(200);
	const locked = await hana.request.put('/api/room/host/locks', { data: { locks: ['people'], all: false } });
	expect(locked.status()).toBe(200);
	const listed = (await (await maya.request.get('/api/people')).json()) as {
		here: { id: string; displayName: string; canRemove: boolean }[];
	};
	expect(listed.here.every((p) => !p.canRemove)).toBe(true);
	const anaId = listed.here.find((p) => p.displayName === 'Ana')!.id;
	const refused = await remove(maya, anaId);
	expect(refused.status()).toBe(403);
	expect(await refused.json()).toMatchObject({ ok: false, code: 'locked' });
	const removed = await remove(hana, anaId);
	expect(removed.status()).toBe(200);
	const { data } = (await removed.json()) as { data: { undo: string } };
	const restore = (as: Page) => as.request.post(`/api/room/people/${anaId}/restore`, { data: { undo: data.undo } });
	expect((await restore(maya)).status(), 'a guest under the lock may not restore').toBe(403);
	expect((await restore(hana)).status()).toBe(200);
	expect((await restore(hana)).status(), 'single use').toBe(410);
});

test('the People routes answer no one who has not joined', async ({ world, browser }) => {
	const ctx = await browser.newContext({ baseURL: world.baseURL });
	expect((await ctx.request.get('/api/people')).status()).toBe(401);
	expect((await ctx.request.post('/api/room/people/x/remove')).status()).toBe(401);
	expect((await ctx.request.post('/api/room/people/x/restore', { data: { undo: 'x' } })).status()).toBe(401);
	await ctx.close();
});
