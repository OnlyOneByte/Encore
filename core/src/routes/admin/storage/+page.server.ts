// A-13 Storage: admin only (the layout gate first, then the host check). Its numbers ride the admin channel (ADM-SH-07).
import type { PageServerLoad } from './$types';
import { requireHost } from '$lib/server/host-gate';

export const load: PageServerLoad = async (event) => {
	await event.parent();
	requireHost(event);
	return {};
};
