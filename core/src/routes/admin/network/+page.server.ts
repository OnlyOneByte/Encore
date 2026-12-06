// A-14 Network and joining: admin only (the layout gate first, then the host check).
import type { PageServerLoad } from './$types';
import { requireHost } from '$lib/server/host-gate';

export const load: PageServerLoad = async (event) => {
	await event.parent();
	requireHost(event);
	return {};
};
