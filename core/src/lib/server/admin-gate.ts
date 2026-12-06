// ADM-SH-10: the admin session gate. A signed-out browser goes to /admin/sign-in, except on the two doors.
import { redirect } from '@sveltejs/kit';
import { isAdminDoor, safeAdminNext, signInHref } from '../admin/next';

export function adminGate(signedIn: boolean, url: URL): void {
	if (!signedIn && !isAdminDoor(url.pathname)) redirect(303, signInHref(url.pathname, url.search));
}

/** A-04 §1: signed in, sign-in has nothing to ask, so it goes straight on to `next` (or A-06), except the guest panel
 *  (`?guest`), which shows signed in too (§6.4). */
export function signInOnward(signedIn: boolean, url: URL): void {
	if (signedIn && !url.searchParams.has('guest')) redirect(303, safeAdminNext(url.searchParams.get('next')));
}
