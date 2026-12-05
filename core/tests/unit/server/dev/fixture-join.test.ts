// G-01, S-11: a served fixture room's join reads, for a phone not in yet.
import { expect, test } from 'bun:test';
import type { ApiError, ApiOk } from '$lib/contract';
import type { JoinPreview } from '$lib/contract/join';
import { buildFixture } from '$lib/server/dev/fixtures';
import { answerJoin } from '$lib/server/dev/fixture-join';

const NOW = Date.parse('2026-12-05T22:00:00Z');
const room = (states: 'join-full'[] = []) => buildFixture({ at: 'arrive', states, overrides: {} }, NOW);
const url = (path: string) => new URL(`http://127.0.0.1${path}`);

test("G-01: the room's own code previews the room, without the phone joining (Sam), as the prototype's", async () => {
	const res = answerJoin(room(), 'GET', url('/api/join/pine42'));
	const p = ((await res!.json()) as ApiOk<JoinPreview>).data;
	expect(p).toMatchObject({ party: "Alex's living room", here: 7, now: { firstName: 'Theo' }, full: false, cap: 20 });
	expect(p.names).not.toContain('Sam');
	expect(p.taken[2]).toBeUndefined();
	// A join goes on to the real route; so does any other code.
	expect(answerJoin(room(), 'POST', url('/api/join'))).toBeNull();
	expect(answerJoin(room(), 'GET', url('/api/join/ABCD12'))).toBeNull();
});

test('S-11: `join-full` says full and refuses the join with 409 room_full and the cap', async () => {
	const full = room(['join-full']);
	expect(((await answerJoin(full, 'GET', url('/api/join/PINE42'))!.json()) as ApiOk<JoinPreview>).data.full).toBe(true);
	const res = answerJoin(full, 'POST', url('/api/join'))!;
	expect(res.status).toBe(409);
	expect((await res.json()) as ApiError).toEqual({
		ok: false,
		code: 'room_full',
		retryable: true,
		detail: { cap: '20' }
	});
});
