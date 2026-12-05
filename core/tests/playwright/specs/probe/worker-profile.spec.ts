// A WORKER'S RESOLVED PROFILE LEAVES THE SERVER. `/api/metrics` builds its worker list field by field, so a field
// added to `WorkerSession` never leaves the server unless the route names it, and a shot fixture injects it anyway.
// This probe sends a real hello to a built core and reads the live endpoints, no fixture. The old /metrics page that
// drew the profile went with ENC-ADMA-090; A-23's By worker table reads attempts, not the live profile, so the live
// half is read at the API. A song's history is A-24's, which shows each try's device and threads.
import { test, expect } from '../../world/fixtures';
import { startFakeWorker } from '../../world/workers';
import { WebSocket } from 'ws';
import { t } from '$lib/copy/en-admin';

const PROFILE = {
	backend: 'torch',
	device: 'cuda',
	threads: 16,
	demucsJobs: 4,
	asrCompute: 'float16',
	warmup: true,
	handSet: ['threads']
};
const HOST = { accelerator: 'cuda', deviceName: 'NVIDIA RTX 4070', cpuCount: 8 };
const HELLO = {
	type: 'worker:hello',
	workerId: 'gpu-1',
	capabilities: ['stems'],
	concurrency: 1,
	version: 't',
	host: HOST,
	...PROFILE
};

test('the profile a worker sends in hello is on /api/metrics', async ({ world }) => {
	const token = encodeURIComponent(world.core.workerToken() ?? '');
	const ws = new WebSocket(`${world.baseURL.replace(/^http/, 'ws')}/ws?role=worker&token=${token}`);
	await new Promise((resolve, reject) => {
		ws.once('open', resolve);
		ws.once('error', reject);
	});
	ws.send(JSON.stringify(HELLO));
	try {
		await expect
			.poll(async () => (await (await world.hostGet('/api/metrics')).json()).workers[0]?.profile)
			.toEqual({ ...PROFILE, concurrency: 1 });
	} finally {
		ws.close();
	}
});

test("a song's history says what its worker ran with, and which of it was set by hand", async ({ world, browser }) => {
	test.setTimeout(90_000);
	const phone = await world.openPhone('Host');
	const worker = await startFakeWorker(world, {
		workerId: 'den-pc',
		profile: { backend: 'torch', device: 'cpu', threads: 16, demucsJobs: 4, handSet: ['demucsJobs'] }
	});
	try {
		const media = await world.awaitDemoTrack('caroline');
		expect((await phone.request.post('/api/process', { data: { mediaId: media.id } })).ok()).toBe(true);
		type Attempt = {
			outcome: string | null;
			models: { threads: string | null; demucsJobs: string | null };
			handSet: string[] | null;
		};
		const attempts = async (): Promise<Attempt[]> =>
			((await (await world.hostGet(`/api/audit/${media.id}`)).json()).processes ?? []).flatMap(
				(p: { attempts: Attempt[] }) => p.attempts
			);
		await expect
			.poll(async () => (await attempts()).some((a) => a.outcome === 'ready'), {
				timeout: 60_000,
				message: worker.log()
			})
			.toBe(true);
		const ran = (await attempts()).filter((a) => a.models.demucsJobs !== null);
		expect(ran.length, 'no attempt recorded the profile').toBeGreaterThan(0);
		for (const a of ran) {
			expect(a.models).toMatchObject({ threads: '16', demucsJobs: '4' });
			expect(a.handSet).toEqual(['demucsJobs']);
		}
		// A guest gets the catalog row alone: no attempts, so none of the profile.
		const guest = await (await phone.request.get(`/api/audit/${media.id}`)).json();
		expect(Object.keys(guest)).toEqual(['media']);

		// A-24, the song's log: each try names the worker, its device and its threads (R4B-20), at 390 and 320.
		const cell = t.admin.log.workerCell('den-pc', t.admin.parts.device.cpu, 16);
		for (const width of [390, 320]) {
			const page = await browser.newPage({ viewport: { width, height: 844 }, baseURL: world.baseURL });
			await world.becomeHost(page);
			await page.goto(`/admin/metrics/${media.id}`);
			await expect(page.getByText(cell).first()).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
			await page.screenshot({ path: test.info().outputPath(`song-log-${width}.png`), fullPage: true });
			await page.close();
		}
	} finally {
		await worker.stop();
	}
});
