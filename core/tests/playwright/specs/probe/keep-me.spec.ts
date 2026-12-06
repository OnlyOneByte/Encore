// Keep me on a real phone: offered only after a first song, kept in one tap, welcomed back in one tap after a Leave,
// never welcomed back by name alone, and gone after Delete me. The TV never hears of a person. Proposal 30, PR 2.
import { test, expect } from '../../world/fixtures';
import { SEL } from '../../world/selectors';
import { queueReady, readySong, singOnce } from '../../world/actors';
import { startFakeWorker } from '../../world/workers';
import { stageClear } from './audio-probe-support';
import { joinData, returningData } from '../../world/join';
import type { Page } from '@playwright/test';
import { en } from '$lib/copy/en';
import { t } from '$lib/copy/en-admin';

const a = en.you.account;
const acc = t.admin.account;
/** The one Keep toggle, on G-31 Account at `/you/account` (ENC-YOU-090 deleted the old You page's). */
const keepSwitch = (phone: Page) => phone.locator('[data-screen="G-31"]').getByRole('switch', { name: a.keep });
const openAccount = async (phone: Page) => {
	await phone.goto('/you/account');
	await expect(keepSwitch(phone)).toBeEnabled({ timeout: 15_000 });
};

/** Turn Keep on and wait for the server's answer: the switch flips first, before the device cookie is set (#1310). */
async function keepMe(phone: Page): Promise<void> {
	const kept = phone.waitForResponse((r) => r.url().endsWith('/api/me/keep') && r.request().method() === 'POST');
	await keepSwitch(phone).click();
	expect((await kept).status()).toBe(200);
	await expect(keepSwitch(phone)).toBeChecked();
}

/** The admin signs `name`'s phones out from their A-18 (D-46), through its confirm; the account stays (#2547). */
async function signOutPhones(host: Page, name: string): Promise<void> {
	const list = (await (await host.request.get('/api/admin/accounts')).json()) as {
		data: { items: { personId: string; name: string }[] };
	};
	await host.goto(`/admin/accounts/${list.data.items.find((r) => r.name === name)!.personId}`);
	const phones = host.locator('.setr', { hasText: acc.signIn.phones(name) });
	// A click on the server-rendered row before hydration opens nothing.
	await expect(async () => {
		await phones.click();
		await expect(host.getByRole('alertdialog')).toBeVisible({ timeout: 1_000 });
	}).toPass({ timeout: 15_000 });
	const ask = host.getByRole('alertdialog', { name: acc.phonesConfirm.title(name) });
	await ask.getByRole('button', { name: acc.phonesConfirm.yes }).click();
	await expect(host.getByText(acc.toast.phonesOut(name))).toBeVisible();
	await expect(host.getByText(acc.noPhones)).toBeVisible();
}

/** Leave as the real You does (G-29's row, G-37's confirm; it lands on G-02's `/join`), then scan the QR again: G-03
 *  for a kept phone. */
async function leaveAndRescan(phone: Page, code: string): Promise<void> {
	await phone.goto('/you');
	const leave = phone.locator('[data-screen="G-29"] [data-region="group-leave"] [data-row="leave"] button');
	await expect(leave).toBeEnabled({ timeout: 15_000 });
	await leave.click();
	await phone.locator('[data-region="confirm"]').getByRole('button', { name: en.confirm.leave.yes }).click();
	await phone.waitForURL((u) => u.pathname === '/join');
	await phone.goto(`/join/${encodeURIComponent(code)}`);
}

test('Keep me (offered before any song, D-34), back in one tap, and gone after Delete me', async ({
	world,
	browser
}) => {
	test.setTimeout(240_000);
	const worker = await startFakeWorker(world);
	try {
		const tv = await world.openTv();
		const tvFrames: string[] = [];
		tv.on('websocket', (ws) => ws.on('framereceived', (f) => tvFrames.push(String(f.payload))));
		// openTv's socket may already be open before the listener exists, so open a fresh one under it.
		await tv.reload();

		const theo = await world.openPhone('Theo');
		await openAccount(theo);
		// D-34 dropped "sing a song first": Keep is offered from the start.
		await expect(keepSwitch(theo)).not.toBeChecked();

		await readySong(world, theo, 'caroline');
		await theo.goto('/');
		await singOnce(theo, 'caroline');

		await openAccount(theo);
		await expect(keepSwitch(theo)).not.toBeChecked();
		expect(await theo.locator('[role="dialog"], [role="alertdialog"]').count()).toBe(0);
		await keepMe(theo);
		const cookies = await theo.context().cookies();
		const device = cookies.find((c) => c.name === 'encore_device');
		expect(device?.httpOnly).toBe(true);
		expect(device?.sameSite).toBe('Lax');

		// A thief copies the device cookie (plain HTTP can be sniffed) onto another phone.
		const thief = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
		await thief.context().addCookies([{ ...device!, sameSite: 'Lax' }]);
		await thief.goto(`/join/${encodeURIComponent(world.code)}`);
		await expect(thief.getByRole('heading', { name: en.join.back.title('Theo') })).toBeVisible();

		// Next night: Leave, scan again, and the only thing to do is one tap.
		await leaveAndRescan(theo, world.code);
		await expect(theo.getByRole('heading', { name: en.join.back.title('Theo') })).toBeVisible();
		await expect(theo.locator(SEL.nameInput)).toHaveCount(0);

		// Party Wi-Fi drops the join's response: the server joined and rotated, the phone never heard.
		let dropped = false;
		await theo.route('**/api/join', async (route) => {
			if (dropped) return route.continue();
			dropped = true;
			// route.fetch() files the response's Set-Cookie in this context, so put the jar back as the phone had it.
			const jar = await theo.context().cookies();
			await route.fetch();
			await theo.context().clearCookies();
			await theo.context().addCookies(jar);
			await route.abort('connectionreset');
		});
		await theo.getByRole('button', { name: SEL.submit }).click();
		// G-03 stays, Start singing ready to tap again (a lost answer says nothing; S-01 speaks for the network).
		await expect(theo.locator('[data-screen="G-03"]')).toBeVisible();
		await expect(theo.getByRole('button', { name: SEL.submit })).toBeEnabled();
		const deviceNow = async () => (await theo.context().cookies()).find((c) => c.name === 'encore_device')?.value;
		expect(await deviceNow(), 'the lost response must not have reached the cookie jar').toBe(device!.value);

		// The retry works: the old token is inside its grace, so it is answered with the current one.
		const tapped = Date.now();
		await theo.getByRole('button', { name: SEL.submit }).click();
		await theo.locator(SEL.discover).waitFor({ state: 'attached' });
		console.log(`kept phone: tap Start singing -> Sing box ${Date.now() - tapped} ms (incl. the join's reload)`);
		await theo.unroute('**/api/join');
		const me = await theo.request.get('/api/me').then((r) => r.json());
		expect(me.singer.displayName).toBe('Theo');
		expect(await deviceNow()).not.toBe(device!.value);

		// Theo's socket opening on the new token ends the grace, with no further page load: the copy is refused.
		await theo.locator(SEL.discover).waitFor({ state: 'attached' });
		await expect
			.poll(
				async () =>
					(
						(await thief.request.get(`/api/join/${world.code}`).then((r) => r.json())) as {
							data: { you?: unknown };
						}
					).data.you,
				{ message: "the thief's copy was still welcomed after Theo's socket opened" }
			)
			.toBeUndefined();
		await thief.reload();
		await expect(thief.locator(SEL.nameInput)).toBeVisible();
		await expect(thief.getByText('Welcome back')).toHaveCount(0);
		const stolen = await thief.request.post('/api/join', { data: returningData(world.code) });
		expect(stolen.status()).toBe(401);
		await thief.context().close();

		// The name is never a credential: another phone typing it is a new guest, refused while Theo holds it.
		const stranger = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
		await stranger.goto(`/join/${encodeURIComponent(world.code)}`);
		await expect(stranger.getByText('Welcome back')).toHaveCount(0);
		await expect(stranger.locator(SEL.nameInput)).toBeVisible();
		await stranger.context().close();

		// Keep off: confirmed in a dialog, and Cancel leaves the switch on; then Forget me, and this phone forgets Theo.
		await openAccount(theo);
		await keepSwitch(theo).click();
		const forget = theo.getByRole('alertdialog', { name: a.keepOffConfirm.title });
		await expect(forget).toBeVisible();
		await forget.getByRole('button', { name: en.state.cancel }).click();
		await expect(keepSwitch(theo)).toBeChecked();
		await keepSwitch(theo).click();
		await forget.getByRole('button', { name: a.keepOffConfirm.yes }).click();
		await expect(keepSwitch(theo)).not.toBeChecked();
		expect((await theo.context().cookies()).some((c) => c.name === 'encore_device')).toBe(false);
		await leaveAndRescan(theo, world.code);
		await expect(theo.locator(SEL.nameInput)).toBeVisible();
		await expect(theo.getByText('Welcome back')).toHaveCount(0);

		// Nothing about a person, a device or a token reached the TV.
		expect(tvFrames.length).toBeGreaterThan(0);
		expect(tvFrames.join('\n')).not.toMatch(/personId|person_id|deviceId|sessionToken|encore_device/);
	} finally {
		await worker.stop();
	}
});

test('after a reset, a turn still queued under the name keeps the name until it is done', async ({
	world,
	browser
}) => {
	test.setTimeout(240_000);
	const worker = await startFakeWorker(world);
	try {
		await world.openTv();
		const theo = await world.openPhone('Theo');
		await readySong(world, theo, 'caroline');
		await theo.goto('/');
		await singOnce(theo, 'caroline');
		await openAccount(theo);
		await keepMe(theo);
		await stageClear(world.baseURL);

		// Ana has not sung yet, so her song plays first and Theo's waits, queued, behind it.
		const ana = await world.openPhone('Ana');
		await queueReady(ana, 'caroline');
		await theo.goto('/');
		await queueReady(theo, 'caroline');

		const host = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
		await world.becomeHost(host);
		await signOutPhones(host, 'Theo');

		const stranger = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
		const tryTheo = () => stranger.request.post('/api/join', { data: joinData(world.code, 'Theo') });
		expect((await tryTheo()).status(), "a new guest took the name Theo's queued turn waits under").toBe(409);

		// Both songs play out (8 s each); once Theo's turn is done, the name is free with no grace window.
		await expect.poll(async () => (await tryTheo()).status(), { timeout: 90_000, intervals: [1_000] }).toBe(200);
		await stranger.context().close();
		await host.context().close();
	} finally {
		await worker.stop();
	}
});

test("the host's Reset phones signs out every phone of a kept person, and they can keep themselves again", async ({
	world,
	browser
}) => {
	test.setTimeout(240_000);
	const worker = await startFakeWorker(world);
	try {
		await world.openTv();
		const theo = await world.openPhone('Theo');
		await readySong(world, theo, 'caroline');
		await theo.goto('/');
		await singOnce(theo, 'caroline');
		await openAccount(theo);
		await keepMe(theo);
		// His song is over, so nothing holds the name once he is reset (the held case is the test above).
		await stageClear(world.baseURL);
		const device = (await theo.context().cookies()).find((c) => c.name === 'encore_device')!;
		const copy = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
		await copy.context().addCookies([{ ...device, sameSite: 'Lax' }]);

		// A guest gets no A-18 (/admin sends them to sign in) and the route refuses them.
		await theo.goto('/admin/accounts/anyone');
		await expect(theo).toHaveURL(/\/admin\/sign-in\?next=/);
		const refused = await theo.request.post('/api/admin/accounts/anyone/sign-out-phones', { data: {} });
		// D-46: a joined phone without an admin session is 403 admin_only.
		expect(refused.status()).toBe(403);

		const host = await (
			await browser.newContext({ baseURL: world.baseURL, viewport: { width: 390, height: 844 } })
		).newPage();
		await world.becomeHost(host);
		await signOutPhones(host, 'Theo');

		// Neither the phone nor the copy is welcomed back; Theo's night ended, so the phone is back at the join.
		for (const page of [theo, copy]) {
			const preview = await page.request.get(`/api/join/${world.code}`).then((r) => r.json());
			expect(preview.data.you).toBeUndefined();
		}
		await expect.poll(async () => (await theo.request.get('/api/me')).status()).toBe(401);

		// Theo joins fresh and, after a song, is offered Keep me again.
		await world.joinAs(theo, 'Theo');
		await singOnce(theo, 'caroline');
		await openAccount(theo);
		await expect(keepSwitch(theo)).not.toBeChecked();
		await copy.context().close();
		await host.context().close();
	} finally {
		await worker.stop();
	}
});

test("the owner's return ends a thief's copied night, live socket and all (#1250)", async ({ world, browser }) => {
	test.setTimeout(240_000);
	const worker = await startFakeWorker(world);
	try {
		await world.openTv();
		const theo = await world.openPhone('Theo');
		await readySong(world, theo, 'caroline');
		await theo.goto('/');
		await singOnce(theo, 'caroline');
		await openAccount(theo);
		await keepMe(theo);
		await stageClear(world.baseURL);

		// A thief copies BOTH cookies and stays in the room as Theo, socket open.
		const jar = await theo.context().cookies();
		const thief = await (await browser.newContext({ baseURL: world.baseURL })).newPage();
		await thief.context().addCookies(jar.map((c) => ({ ...c, sameSite: 'Lax' as const })));
		const thiefSockets: Promise<void>[] = [];
		thief.on('websocket', (ws) => thiefSockets.push(new Promise((done) => ws.on('close', () => done()))));
		await thief.goto('/');
		await thief.locator(SEL.discover).waitFor({ state: 'attached' });
		expect((await thief.request.get('/api/me')).status()).toBe(200);
		await expect.poll(() => thiefSockets.length).toBeGreaterThan(0);
		// The sockets open now; a reconnect after the server closes them is a new one, and has no singer.
		const live = [...thiefSockets];

		// Theo's phone comes back with only its device cookie and returns in one tap, which rotates the token.
		await theo.context().clearCookies();
		await theo.context().addCookies(jar.filter((c) => c.name === 'encore_device'));
		await theo.goto(`/join/${encodeURIComponent(world.code)}`);
		await expect(theo.getByRole('heading', { name: en.join.back.title('Theo') })).toBeVisible();
		const joined = theo.waitForResponse((r) => r.url().endsWith('/api/join'));
		await theo.getByRole('button', { name: SEL.submit }).click();
		// Before #1250 the thief's live night kept the name, so this was "That name is taken".
		expect((await joined).status(), "the owner's return was refused while the thief held the name").toBe(200);
		await theo.locator(SEL.discover).waitFor({ state: 'attached' });
		expect((await theo.request.get('/api/me').then((r) => r.json())).singer.displayName).toBe('Theo');

		// The thief's night is over: its socket is closed by the server and its copied singer cookie is refused.
		await Promise.race([
			Promise.all(live),
			new Promise((_, fail) => setTimeout(() => fail(new Error("the thief's socket stayed open")), 10_000))
		]);
		await expect.poll(async () => (await thief.request.get('/api/me')).status()).toBe(401);
		await thief.context().close();
	} finally {
		await worker.stop();
	}
});

test('"I\'m someone else" on a kept phone joins as a new guest and leaves the phone kept', async ({ world }) => {
	test.setTimeout(240_000);
	const worker = await startFakeWorker(world);
	try {
		const ana = await world.openPhone('Ana');
		await readySong(world, ana, 'caroline');
		await ana.goto('/');
		await singOnce(ana, 'caroline');
		await openAccount(ana);
		await keepMe(ana);

		await leaveAndRescan(ana, world.code);
		await ana.getByRole('button', { name: "I'm someone else" }).click();
		await ana.locator(SEL.nameInput).fill('Borrower');
		await ana.getByRole('button', { name: SEL.submit }).click();
		await ana.locator(SEL.discover).waitFor({ state: 'attached' });
		expect((await ana.request.get('/api/me').then((r) => r.json())).singer.displayName).toBe('Borrower');
		// Ana is still kept on the borrowed phone.
		const preview = await ana.request.get(`/api/join/${world.code}`).then((r) => r.json());
		expect(preview.data.you?.name).toBe('Ana');
	} finally {
		await worker.stop();
	}
});
