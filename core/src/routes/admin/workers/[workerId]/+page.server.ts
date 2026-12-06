// A-08 Worker detail: admin only (the layout gate first, then the host check). Its head reads the admin channel.
import type { PageServerLoad } from './$types';
import { requireHost } from '$lib/server/host-gate';

export const load: PageServerLoad = async (event) => {
	await event.parent();
	requireHost(event);
	return {};
};
