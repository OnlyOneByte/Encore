// ADM-SH-10: the admin session gate (`adminGate`). Signed out, only A-04 and A-05 render.
import type { LayoutServerLoad } from './$types';
import { isHost } from '$lib/server/host-gate';
import { adminGate } from '$lib/server/admin-gate';

// Reading url.pathname makes SvelteKit rerun this on every admin navigation, so a session lost mid-use is caught there.
export const load: LayoutServerLoad = ({ cookies, url }) => {
	const signedIn = isHost(cookies);
	adminGate(signedIn, url);
	return { admin: { signedIn } };
};
