// A-18 Account: admin only (the layout gate first, then the host check). `via` says whether this browser holds the
// key's own session, which giving admin power needs (D-46).
import type { PageServerLoad } from './$types';
import { adminVia, requireHost } from '$lib/server/host-gate';

export const load: PageServerLoad = async (event) => {
	await event.parent();
	requireHost(event);
	return { via: adminVia(event.cookies) };
};
