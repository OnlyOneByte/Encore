// The host check every host-only route and page runs. See docs/SERVER.md#the-host-key.
import { redirect, type Cookies } from '@sveltejs/kit';
import { getApp } from '$lib/server/app';
import { ADMIN_COOKIE, OLD_HOST_COOKIE } from '$lib/server/host-key';
import type { ApiError, ErrorCode } from '$lib/contract';
import { DEVICE_COOKIE, DEVICE_COOKIE_SECURE } from '$lib/server/people/repository';
import { SESSION_COOKIE } from '$lib/server/singers/repository';
import { hostByTokens } from '$lib/server/host-check';
import { signInHref } from '$lib/admin/next';

/** The admin key's own session, without the admin-account path: only a key holder may turn that flag on. */
export function holdsHostKey(cookies: Pick<Cookies, 'get'>): boolean {
	const app = getApp();
	return app.hostKey.isHost(cookies.get(ADMIN_COOKIE), app.now());
}

/**
 * The host: a live admin-key session, or a phone kept by a login carrying the admin flag (proposal 30 v2), so the
 * owner unlocks Server by being logged in. Read only from cookies; a stale or planted device token matches no row.
 */
export function isHost(cookies: Pick<Cookies, 'get'>): boolean {
	const device = cookies.get(DEVICE_COOKIE_SECURE) ?? cookies.get(DEVICE_COOKIE);
	return hostByTokens(getApp(), cookies.get(ADMIN_COOKIE), device);
}

/** The singer this phone is joined as in the served room, or undefined. The room's opt-in host and its locks (D-02)
 *  are judged against this alone, never an admin session (API-07). */
export function joinedSingerId(cookies: Pick<Cookies, 'get'>): string | undefined {
	const app = getApp();
	const me = app.singers.bySessionToken(cookies.get(SESSION_COOKIE));
	return me && me.roomId === app.activeRoomId ? me.id : undefined;
}

/** How this browser is an admin (D-03 `via`), or null when it is not one. The key's own session wins. */
export function adminVia(cookies: Pick<Cookies, 'get'>): 'key' | 'login' | null {
	if (holdsHostKey(cookies)) return 'key';
	return isHost(cookies) ? 'login' : null;
}

/** D-03's refusal for `/api/admin/*`, clearing a leftover `encore_host` (never read) so it does not linger. */
export function adminRefused(cookies: Pick<Cookies, 'get'>): Response {
	const headers = new Headers({ 'content-type': 'application/json' });
	if (cookies.get(OLD_HOST_COOKIE) !== undefined)
		headers.append('set-cookie', `${OLD_HOST_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`);
	// 03 §1.3, D-46: no session at all is 401 `not_joined` (the client sends it to A-04); a joined guest, the room's
	// host included, is 403 `admin_only` on every admin route.
	const token = cookies.get(SESSION_COOKIE);
	const guest = !!token && !!getApp().singers.bySessionToken(token);
	const body: ApiError = { ok: false, code: guest ? 'admin_only' : 'not_joined', retryable: false };
	return new Response(JSON.stringify(body), { status: guest ? 403 : 401, headers });
}

/** An `ApiError` reply (03 §1.3) for the `/api/admin/*` handlers. */
export function apiError(status: number, code: ErrorCode, detail?: Record<string, string>): Response {
	const body: ApiError = { ok: false, code, retryable: false, ...(detail && { detail }) };
	return Response.json(body, { status });
}

const CODE_BY_STATUS: Partial<Record<number, ErrorCode>> = {
	400: 'bad_request',
	403: 'forbidden',
	404: 'not_found',
	409: 'stale',
	410: 'undo_expired',
	429: 'rate_limited',
	503: 'starting'
};

/** A moved route's old `{ error }` as an `ApiError` (D-03), its text kept in `detail.message` for the old screens.
 *  shortcut: one code per status; D-46 gives each admin route its own codes and drops `message`. */
export function adminError(status: number, message: string, detail: Record<string, string> = {}): Response {
	return apiError(status, CODE_BY_STATUS[status] ?? 'internal', { ...detail, message });
}

/** D-03's prefix rule: every matched `/api/admin/*` route needs an admin session, except the door (sign in, am I in). */
export function needsAdmin(routeId: string | null, method: string): boolean {
	if (routeId !== '/api/admin' && !routeId?.startsWith('/api/admin/')) return false;
	return !(routeId === '/api/admin/session' && ['GET', 'HEAD', 'POST'].includes(method));
}

/** Every `/api/admin/*` handler's own check, behind the hooks prefix rule: null when admin, else the 401 or 403. */
export function requireAdmin(cookies: Pick<Cookies, 'get'>): Response | null {
	return isHost(cookies) ? null : adminRefused(cookies);
}

/** For a host-only PAGE load: anyone else goes to A-04's sign-in, and comes back after. */
export function requireHost({ cookies, url }: { cookies: Pick<Cookies, 'get'>; url: URL }): void {
	if (!isHost(cookies)) redirect(303, signInHref(url.pathname, url.search));
}
