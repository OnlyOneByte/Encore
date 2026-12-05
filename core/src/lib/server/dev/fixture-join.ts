// G-01, S-11 (01 §7.1): a served fixture room's join reads, for a phone not in yet. Its code's preview is the room's
// own (name, who's here, who's singing), as the prototype draws `#join-name`; with `?state=join-full` it says full
// and a join is refused with `409 room_full`. Only the fixture door (fixture-route.ts) answers with these, for its
// own loopback traffic; any other code goes on to the real routes.
import { json } from '@sveltejs/kit';
import type { ApiError, ApiOk, Slot } from '$lib/contract';
import type { JoinPreview } from '$lib/contract/join';
import { suggestSlot, takenSlots } from '$lib/server/singers/join';
import type { FixtureRoom } from './fixtures';

const PREVIEW_PATH = /^\/api\/join\/([^/]+)$/;

/** The served room's preview (D-33), as `joinPreview` builds a real one. */
export function fixtureJoinPreview(room: FixtureRoom): JoinPreview {
	const s = room.snapshot;
	// Not counting the phone joining: the prototype's own (Sam, in every moment's people), as app.js `othersN`.
	const people = s.people.filter((p) => p.singerId !== (s.me?.singerId ?? 'sam'));
	const members = people.map((p) => ({ slot: p.slot as Slot, displayName: p.name, joinedAt: Date.parse(p.joinedAt) }));
	const singer = s.now && people.find((p) => p.singerId === s.now!.singer.singerId);
	const cap = Number(s.room.cap ?? 0);
	return {
		party: String(s.room.name ?? ''),
		here: people.filter((p) => p.here).length,
		...(singer && { now: { firstName: singer.firstName } }),
		names: members.map((m) => m.displayName),
		taken: takenSlots(members),
		suggestedSlot: suggestSlot(members.map((m) => m.slot)),
		full: !!room.joinFull,
		cap
	};
}

/** The served room's answer to a join read or write for its own code; null for anything else. */
export function answerJoin(room: FixtureRoom, method: string, url: URL): Response | null {
	const code = String(room.snapshot.room.code ?? '');
	if (method === 'GET' && PREVIEW_PATH.exec(url.pathname)?.[1]?.toUpperCase() === code)
		return json({ ok: true, data: fixtureJoinPreview(room) } satisfies ApiOk<JoinPreview>);
	if (method === 'POST' && url.pathname === '/api/join' && room.joinFull)
		return json(
			{
				ok: false,
				code: 'room_full',
				retryable: true,
				detail: { cap: String(room.snapshot.room.cap ?? 0) }
			} satisfies ApiError,
			{ status: 409 }
		);
	return null;
}
