// The settings-behind-join gate redirects an UNJOINED visitor to the landing page `/`, which hosts the
// join UI, carrying `?next=` so `safeNextPath` returns them to the tab they asked for after joining. `/join`
// is retired, so a redirect there — and the open-redirect guard that used to live on it — must not return.
import { test, expect, afterEach } from 'bun:test';
// This machine's load, the old settings page left, through the same gate; the room scope's page went with #2821.
import { load } from '$routes/(phone)/settings/server/+page.server';
import { RoomRepository } from '$lib/server/rooms/repository';
import { SingerRepository } from '$lib/server/singers/repository';
import { SettingsRepository } from '$lib/server/state/settings-repository';
import { migratedDb } from '$lib/server/db/test-db';

const APP_KEY = Symbol.for('encore.app');

function installApp() {
	const db = migratedDb();
	const rooms = new RoomRepository(db);
	const room = rooms.ensureActive(1);
	(globalThis as Record<PropertyKey, unknown>)[APP_KEY] = {
		db,
		rooms,
		activeRoomId: room.id,
		singers: new SingerRepository(db),
		settings: new SettingsRepository(db),
		hostKey: { isHost: () => false },
		now: () => 0
	};
}

afterEach(() => {
	delete (globalThis as Record<PropertyKey, unknown>)[APP_KEY];
});

test('an unjoined visitor to /settings is redirected to / (not /join), carrying ?next=', async () => {
	installApp();
	/* A SCOPE ROUTE AND ITS SEARCH STRING, because that is what the `?next=` has to survive: the gate builds the
	   destination from `url.pathname` + `url.search`, so a guest sent to a sub-page comes back to it. */
	const url = new URL('http://x/settings/server?next=/');
	const request = new Request(url);
	// No session cookie means no singer, and SvelteKit's `redirect()` THROWS rather than returning.
	let thrown: unknown;
	try {
		await load({ cookies: { get: () => undefined }, request, url } as never);
	} catch (e) {
		thrown = e;
	}
	const redir = thrown as { status?: number; location?: string };
	expect(redir.status).toBe(303);
	expect(redir.location).toBe(`/?next=${encodeURIComponent('/settings/server?next=/')}`);
	expect(redir.location).not.toContain('/join');
});
