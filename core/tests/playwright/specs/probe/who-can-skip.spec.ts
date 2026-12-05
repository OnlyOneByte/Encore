// "Who can skip" (#1571): the host's two chips on The party. With "The singer", a guest's Queue sheet has no Skip and
// the server refuses a guest's skip anyway, the admin's too (D-02); the singer still skips. `SHOT_DIR=<dir>` writes the frames.
import { test, expect } from '../../world/fixtures';
import { openSheet, queueReady, readySong } from '../../world/actors';
import { startFakeWorker } from '../../world/workers';
import { serverPlayback } from './audio-probe-support';
import { DEMO_LIBRARY } from '../../world/seed';
import { SEL } from '../../world/selectors';
import type { Page } from '@playwright/test';

test.use({ demoLibrary: [[...DEMO_LIBRARY, { file: 'long-night.wav', seconds: 120, hz: [196] }], { scope: 'test' }] });

const skipRaw = (page: Page, entryId: string) =>
	page.evaluate(
		(id) =>
			new Promise<void>((resolve, reject) => {
				const ws = new WebSocket(`ws://${location.host}/ws`);
				ws.onopen = () => {
					ws.send(JSON.stringify({ t: 'cmd', opId: crypto.randomUUID(), op: { op: 'play.skip', turnId: id } }));
					setTimeout(() => (ws.close(), resolve()), 400);
				};
				ws.onerror = () => reject(new Error('socket failed'));
			}),
		entryId
	);

test('#1571 · Who can skip: the host picks The singer, and only the singer can skip', async ({ world }) => {
	test.setTimeout(150_000);
	await startFakeWorker(world, { slowMs: 100 });
	const host = await world.openPhone('Hana');
	await world.becomeHost(host);
	const maya = await world.openPhone('Maya');
	const theo = await world.openPhone('Theo');

	// The setting, Everyone by default. Its control is C-02's since #2821 (room-turns.spec); here it is set by its route.
	expect((await (await host.request.get('/api/settings')).json()).room?.whoCanSkip).toBe('everyone');
	const put = await host.request.put('/api/room/settings', { data: { patch: { whoCanSkip: 'singer' } } });
	expect(put.ok()).toBe(true);
	await expect
		.poll(async () => (await (await host.request.get('/api/settings')).json()).room?.whoCanSkip)
		.toBe('singer');

	await readySong(world, maya, 'long-night');
	await readySong(world, theo, 'caroline');
	await queueReady(maya, 'long-night');
	await expect.poll(async () => (await serverPlayback(world.baseURL)).state.currentEntryId).not.toBeNull();
	await queueReady(theo, 'caroline');
	const current = (await serverPlayback(world.baseURL)).state.currentEntryId as string;

	// Theo's sheet: play and pause, no Skip. His raw skip is refused anyway.
	await openSheet(theo);
	const theoSheet = theo.locator(SEL.queueSheet);
	await expect(theoSheet.getByRole('button', { name: /^(Pause|Play)$/ })).toBeVisible();
	await expect(theoSheet.getByRole('button', { name: 'Skip' })).toHaveCount(0);
	await skipRaw(theo, current);
	expect((await serverPlayback(world.baseURL)).state.currentEntryId).toBe(current);

	// An admin session is no bypass (D-02, API-07): the admin's sheet has no Skip, and its raw skip is refused too.
	await host.goto('/');
	await openSheet(host);
	await expect(host.locator(SEL.queueSheet).getByRole('button', { name: 'Skip' })).toHaveCount(0);
	await skipRaw(host, current);
	expect((await serverPlayback(world.baseURL)).state.currentEntryId).toBe(current);
	// The singer skips their own song.
	await skipRaw(maya, current);
	await expect.poll(async () => (await serverPlayback(world.baseURL)).state.currentEntryId).not.toBe(current);
});
