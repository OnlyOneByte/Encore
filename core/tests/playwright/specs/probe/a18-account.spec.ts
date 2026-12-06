// ENC-ADMM-518 (A-18 Account, D-46; #2097) on a real build, previewed (DL-BLD-58): admin power on and off (R4B-01),
// the needs-key reason, signing a person's phones out, the one-time reset code, merge and delete with Undo, the host
// note, and the first row at 320 × 640, 130 %. AT-11's parity runs in the parity project.
// shortcut: a real build has no `?at=duet` box, so AT-09 makes Alex the room's host from his phone instead.
import type { Browser, Page } from '@playwright/test';
import { join } from 'node:path';
import { test, expect, type World } from '../../world/fixtures';
import { TEST_HOST_KEY } from '../../world/core';
import { setBigText } from '../../../parity/quality';
import { t } from '$lib/copy/en-admin';

test.use({ coreEnv: { ENCORE_PREVIEW_UI: '1' } });

const PW = 'singalong42';
const a = t.admin.account;
const p = a.power;
const UNDO = t.admin.library.undo;
const SHOTS = process.env.ADMIN_SHOTS;

/** A guest kept on their phone with a login. */
async function withLogin(world: World, name: string): Promise<{ phone: Page; username: string }> {
	const phone = await world.openPhone(name);
	expect((await phone.request.post('/api/me/keep')).status()).toBe(200);
	const username = `${name.toLowerCase()}_${Math.random().toString(36).slice(2, 8)}`;
	expect((await phone.request.put('/api/me/password', { data: { username, password: PW } })).status()).toBe(200);
	return { phone, username };
}
const withKey = (page: Page) =>
	page.request.post('/api/admin/session', { data: { key: TEST_HOST_KEY } }).then((r) => expect(r.status()).toBe(200));
const withPassword = (username: string) => (page: Page) =>
	page.request
		.post('/api/account/login', { data: { username, password: PW } })
		.then((r) => expect(r.status()).toBe(200));

async function browserAs(
	browser: Browser,
	world: World,
	signIn: (page: Page) => Promise<void>,
	viewport = { width: 390, height: 844 }
): Promise<Page> {
	const context = await browser.newContext({ baseURL: world.baseURL, viewport });
	const page = await context.newPage();
	await signIn(page);
	return page;
}
async function idOf(page: Page, name: string): Promise<string> {
	const res = await page.request.get('/api/admin/accounts');
	const body = (await res.json()) as { data: { items: { personId: string; name: string }[] } };
	return body.data.items.find((r) => r.name === name)!.personId;
}
async function open(page: Page, id: string): Promise<void> {
	await page.goto(`/admin/accounts/${id}`);
	await expect(page.getByRole('switch', { name: p.row })).toBeVisible();
}
const power = (page: Page) => page.getByRole('switch', { name: p.row });
const row = (page: Page, label: string) => page.locator('.setr', { hasText: label });
const accountRow = (page: Page, name: string) => page.locator('[data-region="accounts"] li', { hasText: name });
const shot = async (page: Page, name: string) => {
	if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
};

test('A-18-AT-01: admin power on asks first, lists what it grants; Theo’s login then opens Admin; Undo takes it back', async ({
	world,
	browser
}) => {
	test.setTimeout(120_000);
	const theo = await withLogin(world, 'Theo');
	const admin = await browserAs(browser, world, withKey);
	const id = await idOf(admin, 'Theo');
	await open(admin, id);
	await expect(power(admin)).toHaveAttribute('aria-checked', 'false');
	await expect(admin.getByText(p.helpOff('Theo'))).toBeVisible();
	await shot(admin, 'a18-theo-390');
	await power(admin).click();
	const ask = admin.getByRole('alertdialog', { name: p.title('Theo') });
	for (const g of p.grants) await expect(ask.getByText(g)).toBeVisible();
	await expect(ask).toContainText(p.signsOut);
	await shot(admin, 'a18-grant-390');
	await ask.getByRole('button', { name: p.yes('Theo') }).click();
	await expect(ask).toHaveCount(0);
	await expect(power(admin)).toHaveAttribute('aria-checked', 'true');
	await expect(admin.getByText(p.on('Theo'))).toBeVisible();
	// The grant signed his kept phone out (D-46), so a fresh login gets it: no key needed.
	const asTheo = await browserAs(browser, world, withPassword(theo.username));
	expect((await asTheo.request.get('/api/admin/accounts')).status()).toBe(200);
	await admin.getByRole('button', { name: UNDO }).click();
	await expect(power(admin)).toHaveAttribute('aria-checked', 'false');
	await expect.poll(async () => (await asTheo.request.get('/api/admin/accounts')).status()).not.toBe(200);
	await asTheo.goto('/admin/accounts');
	await expect(asTheo).toHaveURL(/\/admin\/sign-in/);
});

test('A-18-AT-02: off for someone else asks nothing, with Undo', async ({ world, browser }) => {
	await withLogin(world, 'Theo');
	const admin = await browserAs(browser, world, withKey);
	const id = await idOf(admin, 'Theo');
	expect((await admin.request.put(`/api/admin/accounts/${id}/admin`, { data: { on: true } })).status()).toBe(200);
	await open(admin, id);
	await expect(admin.getByText(p.helpOn('Theo'))).toBeVisible();
	await power(admin).click();
	await expect(admin.getByRole('alertdialog')).toHaveCount(0);
	await expect(power(admin)).toHaveAttribute('aria-checked', 'false');
	await expect(admin.getByText(p.off('Theo'))).toBeVisible();
	await admin.getByRole('button', { name: UNDO }).click();
	await expect(power(admin)).toHaveAttribute('aria-checked', 'true');
});

test('A-18-AT-03: off for your own login asks first; this browser stays signed in with the key', async ({
	world,
	browser
}) => {
	const ruth = await withLogin(world, 'Ruth');
	// The grant signs her kept phones out, so she logs in on this one again, then adds the key: `isMe` and `via: key`.
	const key = await browserAs(browser, world, withKey);
	const id = await idOf(key, 'Ruth');
	expect((await key.request.put(`/api/admin/accounts/${id}/admin`, { data: { on: true } })).status()).toBe(200);
	await withPassword(ruth.username)(ruth.phone);
	await withKey(ruth.phone);
	await open(ruth.phone, id);
	await power(ruth.phone).click();
	const ask = ruth.phone.getByRole('alertdialog', { name: p.stopTitle });
	await expect(ask).toContainText(p.stopBody);
	await ask.getByRole('button', { name: p.stopYes }).click();
	await expect(power(ruth.phone)).toHaveAttribute('aria-checked', 'false');
	await expect(ruth.phone.getByText(p.stopped)).toBeVisible();
	expect((await ruth.phone.request.get('/api/admin/accounts')).status()).toBe(200);
});

test('A-18-AT-04: signed in with a login, the switch can’t turn on and says the key is needed', async ({
	world,
	browser
}) => {
	const ruth = await withLogin(world, 'Ruth');
	await withLogin(world, 'Theo');
	const key = await browserAs(browser, world, withKey);
	const ruthId = await idOf(key, 'Ruth');
	expect((await key.request.put(`/api/admin/accounts/${ruthId}/admin`, { data: { on: true } })).status()).toBe(200);
	const asRuth = await browserAs(browser, world, withPassword(ruth.username));
	await open(asRuth, await idOf(asRuth, 'Theo'));
	await expect(power(asRuth)).toBeDisabled();
	await expect(power(asRuth)).toHaveAccessibleDescription(p.needsKey);
});

test('A-18-AT-05: Sign out phones confirms, signs Theo’s phone out, and has no Undo', async ({ world, browser }) => {
	const theo = await withLogin(world, 'Theo');
	const admin = await browserAs(browser, world, withKey);
	await open(admin, await idOf(admin, 'Theo'));
	await row(admin, a.signIn.phones('Theo')).click();
	const ask = admin.getByRole('alertdialog', { name: a.phonesConfirm.title('Theo') });
	await ask.getByRole('button', { name: a.phonesConfirm.yes }).click();
	await expect(admin.getByText(a.toast.phonesOut('Theo'))).toBeVisible();
	await expect(admin.getByRole('button', { name: UNDO })).toHaveCount(0);
	const me = (await (await theo.phone.request.get('/api/me')).json()) as { data?: { kept?: boolean } };
	expect(me.data?.kept ?? false).toBe(false);
	await expect(row(admin, a.signIn.phones('Theo'))).toBeDisabled();
	await expect(admin.getByText(a.noPhones)).toBeVisible();
});

test('A-18-AT-06: Reset password shows an 8-character code once; it is never stored and gone after Done', async ({
	world,
	browser
}) => {
	await withLogin(world, 'Theo');
	const admin = await browserAs(browser, world, withKey);
	await open(admin, await idOf(admin, 'Theo'));
	await row(admin, a.signIn.reset).click();
	await admin
		.getByRole('alertdialog', { name: a.resetConfirm.title('Theo') })
		.getByRole('button', { name: a.resetConfirm.yes })
		.click();
	const sheet = admin.getByRole('dialog', { name: a.code.title('Theo') });
	await expect(sheet).toContainText(a.code.line('Theo'));
	const code = (await sheet.locator('[data-region="reset-code"]').textContent())?.trim() ?? '';
	expect(code).toHaveLength(8);
	await shot(admin, 'a18-code-390');
	const stored = await admin.evaluate(
		() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })
	);
	expect(stored).not.toContain(code);
	await sheet.getByRole('button', { name: a.code.done }).click();
	await expect(sheet).toHaveCount(0);
	expect(await admin.content()).not.toContain(code);
});

test('A-18 §5: with no password, Reset password and admin power are off and say why', async ({ world, browser }) => {
	const jo = await world.openPhone('Jo');
	expect((await jo.request.post('/api/me/keep')).status()).toBe(200);
	const admin = await browserAs(browser, world, withKey);
	await open(admin, await idOf(admin, 'Jo'));
	await expect(row(admin, a.signIn.reset)).toBeDisabled();
	await expect(admin.getByText(a.noPassword('Jo'))).toBeVisible();
	await expect(power(admin)).toBeDisabled();
	await expect(power(admin)).toHaveAccessibleDescription(a.noLogin('Jo'));
});

test('A-18-AT-07:Merge picks the other account, confirms, lands on A-17 without Theo; Undo puts him back', async ({
	world,
	browser
}) => {
	await withLogin(world, 'Theo');
	await withLogin(world, 'Jo');
	const admin = await browserAs(browser, world, withKey);
	await admin.goto('/admin/accounts');
	const before = await accountRow(admin, 'Theo').textContent();
	await open(admin, await idOf(admin, 'Theo'));
	await row(admin, a.tidy.merge).click();
	const pick = admin.getByRole('dialog', { name: a.merge.pick('Theo') });
	await pick.getByRole('radio', { name: 'Jo' }).click();
	const ask = admin.getByRole('alertdialog', { name: a.merge.title('Theo', 'Jo') });
	await expect(ask).toContainText(a.merge.body('Theo', 'Jo'));
	await ask.getByRole('button', { name: a.merge.yes }).click();
	await expect(admin).toHaveURL(/\/admin\/accounts$/);
	await expect(admin.getByText(a.toast.merged('Jo'))).toBeVisible();
	await expect(accountRow(admin, 'Theo')).toHaveCount(0);
	await admin.getByRole('button', { name: UNDO }).click();
	await expect(accountRow(admin, 'Theo')).toHaveText(before ?? '');
});

test('A-18-AT-08: Delete confirms and lands on A-17; Undo puts the account back', async ({ world, browser }) => {
	await withLogin(world, 'Theo');
	const admin = await browserAs(browser, world, withKey);
	await open(admin, await idOf(admin, 'Theo'));
	await row(admin, a.tidy.delete).click();
	const ask = admin.getByRole('alertdialog', { name: a.del.title('Theo') });
	await expect(ask).toContainText(a.del.body);
	await ask.getByRole('button', { name: a.del.yes }).click();
	await expect(admin).toHaveURL(/\/admin\/accounts$/);
	await expect(accountRow(admin, 'Theo')).toHaveCount(0);
	await admin.getByRole('button', { name: UNDO }).click();
	await expect(accountRow(admin, 'Theo')).toHaveCount(1);
});

test('A-18-AT-09: tonight’s host has the note that hosting gives no admin power', async ({ world, browser }) => {
	const alex = await withLogin(world, 'Alex');
	expect((await alex.phone.request.post('/api/room/host')).status()).toBe(200);
	const admin = await browserAs(browser, world, withKey, { width: 1280, height: 800 });
	await open(admin, await idOf(admin, 'Alex'));
	await expect(admin.getByText(p.hostNow('Alex'))).toBeVisible();
	await shot(admin, 'a18-alex-1280');
});

test('A-18-AT-10: at 320 × 640, 130 %, the first action row is in view; an unknown account says it was deleted', async ({
	world,
	browser
}) => {
	await withLogin(world, 'Theo');
	const admin = await browserAs(browser, world, withKey, { width: 320, height: 640 });
	await open(admin, await idOf(admin, 'Theo'));
	await setBigText(admin, true);
	await expect(row(admin, a.signIn.phones('Theo'))).toBeInViewport();
	await shot(admin, 'a18-theo-320-130');
	await admin.goto('/admin/accounts/nobody');
	await expect(admin.getByText(a.gone)).toBeVisible();
	await expect(admin.getByRole('link', { name: a.back })).toHaveAttribute('href', '/admin/accounts');
});

test('A-18 gate: signed out it sends you to sign in', async ({ world, browser }) => {
	const page = await browserAs(browser, world, async () => {});
	await page.goto('/admin/accounts/someone');
	await expect(page).toHaveURL(/\/admin\/sign-in/);
});

test.describe('on a box without the preview (ENC-ADMA-090)', () => {
	test.use({ coreEnv: {} });
	test('A-18 is live: the admin gets the page', async ({ world, browser }) => {
		await withLogin(world, 'Theo');
		const page = await browserAs(browser, world, withKey);
		await open(page, await idOf(page, 'Theo'));
	});
});
