// A-05: renders signed out and signed in (a door, ADM-SH-10). Signed in, the page learns here whether the key is
// fixed, so the browser never asks /api/admin/link, which hands back a minted key.
import type { PageServerLoad } from './$types';
import { getApp } from '$lib/server/app';

export const load: PageServerLoad = async ({ parent }) => {
	const { admin } = await parent();
	// A-05 §5: whether the key is fixed, never the key.
	return { fixed: admin.signedIn && getApp().hostKey.mintedKey() === null };
};
