// A-25 TV extras (#2144) on a real build, previewed, on a real core: the five listed rows, on through its confirm and
// off without one, an unlisted key refused, the no-TV plate, offline, the gate, the first switch in view, and a TV's
// auto-off reaching the open page and cleared by Turn it back on.
// shortcut: AT-04 drives `beat-visualizer`, not the spec's `glow-flicker`: it is the extra tv-extras.spec.ts already
// turns off with one slow frame on a real TV (the guard is the same for every extra). AT-11's sweep runs in the
// quality project.
import type { Browser, Page } from '@playwright/test';
import { join } from 'node:path';
import { test, expect, type World } from '../../world/fixtures';
import { startFakeWorker } from '../../world/workers';
import { queueReady, readySong } from '../../world/actors';
import { TV_VIEWPORT } from '../../world/tv';
import { soundOn } from '../../world/tv-room';
import { sendPlayerCommand, serverPlayback } from './audio-probe-support';
import { setBigText } from '../../../parity/quality';
import { t } from '$lib/copy/en-admin';

test.use({ coreEnv: { ENCORE_PREVIEW_UI: '1' } });

const k = t.admin.tvExtras;
const SHOTS = process.env.ADMIN_SHOTS;
const PHONE = { width: 390, height: 844 };
const LISTED = ['beat-visualizer', 'glow-flicker', 'dense-cheers', 'hype-meter', 'phase-crossfade'];
const LABELS = ['Beat visualizer', 'Glow flicker', 'Dense cheers', 'Hype meter', 'Phase crossfade'];

async function admin(world: World, browser: Browser, viewport = PHONE): Promise<Page> {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport });
	const page = await context.newPage();
	await world.becomeHost(page);
	// Every extra off by name, whatever the catalogue's defaults (TV-67).
	for (const key of LISTED)
		expect((await page.request.put(`/api/admin/tv-extras/${key}`, { data: { enabled: false } })).status()).toBe(200);
	return page;
}
const sw = (page: Page, label: string) => page.getByRole('switch', { name: new RegExp(`^${label}`) });
/** Every PUT to the extras, as `key enabled`. */
function puts(page: Page): string[] {
	const out: string[] = [];
	page.on('request', (r) => {
		const m = new URL(r.url()).pathname.match(/^\/api\/admin\/tv-extras\/(.+)$/);
		if (m && r.method() === 'PUT') out.push(`${m[1]} ${(r.postDataJSON() as { enabled: boolean }).enabled}`);
	});
	return out;
}

test('A-25-AT-01, AT-06: five rows in catalogue order, every one Off; no music video row; the no-TV plate', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin/tv-extras');
	await expect(page.getByRole('switch')).toHaveCount(5);
	const names = await page.getByRole('switch').evaluateAll((els) => els.map((e) => e.textContent ?? ''));
	LABELS.forEach((label, i) => expect(names[i]).toContain(label));
	for (const label of LABELS) {
		await expect(sw(page, label)).toHaveAttribute('aria-checked', 'false');
		await expect(sw(page, label)).toContainText(k.chip.off);
		await expect(sw(page, label)).toBeEnabled();
	}
	await expect(page.getByText(/music video|coming soon/i)).toHaveCount(0);
	await expect(page.getByRole('status').filter({ hasText: k.noScreen })).toBeVisible();
	if (SHOTS) {
		await page.screenshot({ path: join(SHOTS, 'a25-tv-extras-p390.png'), fullPage: true });
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.screenshot({ path: join(SHOTS, 'a25-tv-extras-w1280.png'), fullPage: true });
	}
});

test('A-25-AT-02, AT-03: on asks first and writes once; cancel writes nothing; off writes at once with the fallback', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	const sent = puts(page);
	await page.goto('/admin/tv-extras');
	const beat = sw(page, 'Beat visualizer');
	const confirm = page.getByRole('alertdialog', { name: k.confirm.title('Beat visualizer') });

	await beat.click();
	await expect(confirm).toContainText(k.confirm.body('The moving bars behind the lyrics.'));
	await confirm.getByRole('button', { name: /cancel|not now/i }).click();
	await expect(confirm).toBeHidden();
	await expect(beat).toHaveAttribute('aria-checked', 'false');
	expect(sent).toEqual([]);

	await beat.click();
	await confirm.getByRole('button', { name: k.confirm.yes }).click();
	await expect(page.getByText(k.toast.on('Beat visualizer'))).toBeVisible();
	await expect(beat).toHaveAttribute('aria-checked', 'true');
	await expect(beat).toContainText(k.chip.on);
	expect(sent).toEqual(['beat-visualizer true']);

	await beat.click();
	await expect(confirm).toBeHidden();
	await expect(page.getByText(k.toast.off('Beat visualizer', 'one static bar, painted once'))).toBeVisible();
	await expect(beat).toHaveAttribute('aria-checked', 'false');
	await expect(beat).toContainText(k.chip.off);
	expect(sent).toEqual(['beat-visualizer true', 'beat-visualizer false']);
});

test('A-25-AT-07: a PUT of the unlisted key is 403 forbidden, and the page still draws five rows', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	const res = await page.request.put('/api/admin/tv-extras/music-video-bg', { data: { enabled: true } });
	expect(res.status()).toBe(403);
	expect(((await res.json()) as { code: string }).code).toBe('forbidden');
	await page.goto('/admin/tv-extras');
	await expect(page.getByRole('switch')).toHaveCount(5);
});

test('A-25-AT-08: offline, every switch is off with the reason, nothing is sent; back online they work', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	const sent = puts(page);
	await page.goto('/admin/tv-extras');
	await expect(page.getByRole('switch')).toHaveCount(5);
	await page.context().setOffline(true);
	await expect(page.getByText(t.admin.conn.title, { exact: true })).toBeVisible({ timeout: 10_000 });
	for (const label of LABELS) {
		const s = sw(page, label);
		await expect(s).toBeDisabled();
		const id = await s.getAttribute('aria-describedby');
		expect(id).toBeTruthy();
		await expect(page.locator(`[id="${id}"]`)).toHaveText(t.admin.conn.disabled);
	}
	await sw(page, 'Glow flicker').click({ force: true });
	await page.context().setOffline(false);
	await expect(page.getByText(t.admin.conn.back, { exact: true })).toBeVisible({ timeout: 15_000 });
	await expect(sw(page, 'Glow flicker')).toBeEnabled();
	expect(sent).toEqual([]);
});

test('A-25-AT-09: signed out, the page sends you to sign in and the API is 401', async ({ world, browser }) => {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport: PHONE });
	const page = await context.newPage();
	await page.goto('/admin/tv-extras');
	await expect(page).toHaveURL(/\/admin\/sign-in\?next=%2Fadmin%2Ftv-extras$/);
	expect((await page.request.get('/api/admin/tv-extras')).status()).toBe(401);
	const put = await page.request.put('/api/admin/tv-extras/glow-flicker', { data: { enabled: true } });
	expect(put.status()).toBe(401);
	await context.close();
});

test('A-25-AT-10: the first switch is in view at 390 × 844, and within one screen of scrolling at 320 × 640, 130 %', async ({
	world,
	browser
}) => {
	const page = await admin(world, browser);
	await page.goto('/admin/tv-extras');
	await expect(sw(page, 'Beat visualizer')).toBeInViewport();
	const small = await admin(world, browser, { width: 320, height: 640 });
	await setBigText(small, true);
	await small.goto('/admin/tv-extras');
	const top = await sw(small, 'Beat visualizer').evaluate((el) => el.getBoundingClientRect().top);
	expect(top).toBeLessThan(640 * 2);
});

test('A-25-AT-04, AT-05, AT-12: a TV turns one off in front of the open page; Turn it back on clears it', async ({
	world,
	browser
}) => {
	test.setTimeout(180_000);
	const worker = await startFakeWorker(world, { seconds: 60 });
	const ctx = await browser.newContext({ baseURL: world.baseURL, viewport: TV_VIEWPORT });
	try {
		const theo = await world.openPhone('Theo');
		await world.becomeHost(theo);
		for (const key of LISTED.slice(1))
			await theo.request.put(`/api/admin/tv-extras/${key}`, { data: { enabled: false } });
		await theo.request.put('/api/admin/tv-extras/beat-visualizer', { data: { enabled: true } });
		await ctx.addInitScript(soundOn);
		const tv = await ctx.newPage();
		await tv.goto('/tv?ui=next');
		const viz = await theo.request.put('/api/room/settings', { data: { patch: { tvBehind: 'viz' } } });
		expect(viz.status()).toBe(200);
		await readySong(world, theo, 'caroline');
		await queueReady(theo, 'caroline');
		const stage = tv.locator('[data-ui="enc-tv"][data-screen="T-04"]');
		await expect(stage.locator('canvas[data-viz="live"]')).toBeVisible({ timeout: 60_000 });
		await sendPlayerCommand(theo, { cmd: 'pause' });
		await expect.poll(async () => (await serverPlayback(world.baseURL)).state.isPlaying).toBe(false);

		await theo.setViewportSize(PHONE);
		await theo.goto('/admin/tv-extras');
		const beat = sw(theo, 'Beat visualizer');
		await expect(beat).toHaveAttribute('aria-checked', 'true');
		await expect(theo.getByRole('status').filter({ hasText: k.noScreen })).toHaveCount(0);
		await tv.waitForTimeout(2_500);
		await tv.evaluate(
			() =>
				new Promise<void>((done) =>
					requestAnimationFrame(() => {
						const t0 = performance.now();
						while (performance.now() - t0 < 60);
						done();
					})
				)
		);
		const plate = theo.locator('[data-plate="auto-off"]');
		await expect(plate).toBeVisible({ timeout: 10_000 });
		await expect(theo.getByRole('status').filter({ hasText: k.noScreen })).toHaveCount(0);
		await expect(plate).toHaveAttribute('role', 'status');
		// The fact once: the row's chip says it was turned off, the plate only where and when (less text).
		await expect(plate.locator('p')).toHaveText(/^.+ · \d{2}:\d{2}$/);
		await expect(beat).toHaveAttribute('aria-checked', 'false');
		await expect(beat).toContainText(k.chip.autoOff);
		await expect(theo.getByText(k.chip.autoOff)).toHaveCount(1);
		// No toast: the row changing in front of the admin is the message (§6).
		await expect(theo.locator('[data-sonner-toast]')).toHaveCount(0);
		if (SHOTS) await theo.screenshot({ path: join(SHOTS, 'a25-tv-extras-auto-off-p390.png'), fullPage: true });

		await plate.getByRole('button', { name: k.backOn }).click();
		const confirm = theo.getByRole('alertdialog', { name: k.confirm.title('Beat visualizer') });
		await expect(confirm).toContainText(/It was turned off at \d{2}:\d{2} on .+\./);
		await confirm.getByRole('button', { name: k.confirm.yes }).click();
		await expect(plate).toHaveCount(0);
		await expect(beat).toHaveAttribute('aria-checked', 'true');
		const state = (await (await theo.request.get('/api/admin/tv-extras')).json()) as {
			data: { state: { key: string; status: string; autoOff?: unknown }[] };
		};
		const row = state.data.state.find((s) => s.key === 'beat-visualizer')!;
		expect(row.status).toBe('on');
		expect(row.autoOff).toBeUndefined();
		const snap = (await (await theo.request.get('/api/admin/snapshot')).json()) as {
			data: { needsYou: { kind: string }[] };
		};
		expect(snap.data.needsYou.filter((n) => n.kind === 'tv-extra-off')).toEqual([]);
	} finally {
		await ctx.close();
		await worker.stop();
	}
});

test.describe('on a box without the preview (ENC-ADMA-090)', () => {
	test.use({ coreEnv: {} });
	test('A-25 is live: the admin gets the page and its switches', async ({ world, browser }) => {
		const page = await admin(world, browser);
		expect((await page.goto('/admin/tv-extras'))?.status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1, name: k.title })).toBeVisible();
		await expect(sw(page, LABELS[0]!)).toBeVisible();
	});
});
