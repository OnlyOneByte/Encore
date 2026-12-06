// A-20 Admin access: admin only (the layout gate first, then the host check). The page learns how this browser is
// signed in, the masked link and whether the key is fixed, never the key: Show and Copy ask /api/admin/link for it.
import type { PageServerLoad } from './$types';
import { getApp } from '$lib/server/app';
import { adminVia, requireHost } from '$lib/server/host-gate';
import { readDevice } from '$lib/server/people/keep';
import { joinOrigin } from '$lib/server/public-origin';
import { ADMIN_COOKIE } from '$lib/server/host-key';

export const load: PageServerLoad = async (event) => {
	await event.parent();
	requireHost(event);
	const { cookies, request, url } = event;
	const app = getApp();
	const via = adminVia(cookies) ?? 'key';
	const until = via === 'key' ? app.hostKey.until(cookies.get(ADMIN_COOKIE), app.now()) : null;
	// This browser's own login, if it has one: Use my login turns its admin flag on or off (D-30).
	const device = readDevice(app, cookies, { request, url });
	const login = device ? app.people.loginOf(device.person.id) : null;
	return {
		via,
		until: until ? new Date(until).toISOString() : null,
		fixed: app.hostKey.mintedKey() === null,
		masked: `${joinOrigin(request, url)}/admin#k=••••••••`,
		me: device && login ? { name: device.person.displayName, admin: login.admin } : null
	};
};
