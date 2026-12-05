// A-09 Model profile: admin only (the layout gate first, then the host check). The profile and its usage counts come
// with the page (A-09 §5 Loading).
import type { PageServerLoad } from './$types';
import { getApp } from '$lib/server/app';
import { requireHost } from '$lib/server/host-gate';
import { depsOf, profileView } from '$lib/server/jobs/model-settings';

export const load: PageServerLoad = async (event) => {
	await event.parent();
	requireHost(event);
	return { view: profileView(depsOf(getApp())) };
};
