// A-06 Admin home: admin only (the layout gate first, then the host check); its data rides the admin channel.
import type { PageServerLoad } from './$types';
import { requireHost } from '$lib/server/host-gate';

export const load: PageServerLoad = async (event) => {
	await event.parent();
	requireHost(event);
	return {};
};
