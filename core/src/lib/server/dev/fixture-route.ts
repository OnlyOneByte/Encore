// The dev fixture door (D-32): `POST /api/dev/fixture` and the `?at=` / `?state=` loader on every page. Only a
// build made with ENCORE_FIXTURES=1 contains this module (hooks.server.ts); at run time it also needs
// ENCORE_FIXTURES=1 and a loopback caller. It opens no socket of its own: it answers on the server's listener.

import { json, type RequestEvent } from '@sveltejs/kit';
import type { ApiError, ApiOk, ErrorCode } from '$lib/contract';
import { broadcastTopicFor } from '$lib/server/realtime/room-scope';
import { getApp } from '$lib/server/app';
import {
	buildFixture,
	fixtureLyricDoc,
	fixtureMeHasTurn,
	parseFixtureRequest,
	reactionBursts,
	type FixtureRoom
} from './fixtures';
import { tvLyricsUrl } from '$lib/server/tv/tv-snapshot';
import { markFixtureTurn } from '$lib/server/fixture-turn';
import { markFixtureSongs } from '$lib/server/fixture-songs';
import { markFixturePeople } from '$lib/server/fixture-people';
import { isOverrideKey } from './fixture-registry';
import { markFixtureEnded, markFixtureFault, markFixtureHold, markFixtureWaking } from '$lib/server/fixture-fault';
import { markFixtureRemoved } from '$lib/server/fixture-removed';
import { markFixtureReturning } from '$lib/server/fixture-returning';
import { markFixtureTv, type FixtureTv } from '$lib/server/fixture-tv';
import type { RoomSnapshot } from '$lib/contract/state';
import type { ScreenInvite } from '$lib/contract/screens';
import { canRoom } from '$lib/contract/roles';
import { roomGateRefusal } from '$lib/server/rooms/room-gate';
import type { MeNights, NightRecap, TonightRecap } from '$lib/contract/nights';
import { joinedSingerId } from '$lib/server/host-gate';
import { answerLibrary } from './fixture-library';
import { answerJoin } from './fixture-join';
import { answerMetrics, fixtureJobsOn } from './fixture-metrics';
import { fixtureMeNights, fixtureNightRecap, fixtureNightsPath, fixtureTonight } from './fixture-nights';
import { fixtureCrate, fixtureCrates, fixtureListsPath, fixturePlaylist, fixturePlaylists } from './fixture-lists';

export const FIXTURE_PATH = '/api/dev/fixture';
const SETTINGS_PATH = '/api/room/settings';
const INVITE_PATH = '/api/room/screens/invite';

/** C-09 (app.js): the prototype's screen code and typed address for the served room's next screen; refused as the
 *  real route's `screens` gate refuses it when the room's host locks Screens for the served `me`. */
export function fixtureInvite(s: FixtureRoom['snapshot'], now: number): Response {
	const host = s.room.host;
	if (host && canRoom({ singerId: s.me?.singerId ?? '' }, { host }, 'screens', now) !== 'yes')
		return roomGateRefusal({ ok: false, code: 'locked', host });
	const url = `http://encore.local/${String(s.room.code)}/tv`;
	const data: ScreenInvite = { code: 'TV-2', url, expiresAt: new Date(now + 10 * 60_000).toISOString() };
	return json({ ok: true, data } satisfies ApiOk<ScreenInvite>);
}

type Publisher = { publish(topic: string, data: string): unknown };

const EPOCH = crypto.randomUUID();
let rev = 0;
let current: FixtureRoom | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;

/** The room the last load made, for tests and the later D-items that serve it. */
export const currentFixture = (): FixtureRoom | null => current;

export const fixturesOn = (): boolean => process.env.ENCORE_FIXTURES === '1';

/** A peer on this machine: 127.0.0.0/8 or ::1, in either IPv6 spelling. */
export function isLoopbackAddress(address: string): boolean {
	const a = address.toLowerCase();
	return a === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(a) || /^::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(a);
}

/** A Host naming this machine: localhost, 127.0.0.0/8 or [::1]. */
export function isLoopbackHost(hostname: string): boolean {
	const h = hostname.toLowerCase();
	return h === 'localhost' || h === '[::1]' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h);
}

/** A caller on this machine, asking by this machine's name. The Host check stops DNS rebinding: a page on another
 *  name that resolves to 127.0.0.1 sends its own Host. */
const localCaller = (event: RequestEvent): boolean =>
	isLoopbackAddress(event.getClientAddress()) && isLoopbackHost(event.url.hostname);

const refuse = (status: number, code: ErrorCode, detail?: Record<string, string>) =>
	json({ ok: false, code, retryable: false, ...(detail ? { detail } : {}) } satisfies ApiError, { status });

/** Answers the fixture endpoint, or loads a page's `?at=`; null lets the request go on as normal. */
export async function handleFixture(event: RequestEvent): Promise<Response | null> {
	const { url, request } = event;
	const endpoint = url.pathname === FIXTURE_PATH;
	const q = url.searchParams;
	// T-04: the served fixture's turn on stage reads its lyrics here, as the TV reads a real turn's (D-47).
	const now = current?.snapshot.now;
	if (now && request.method === 'GET' && url.pathname === tvLyricsUrl(now.turnId) && fixturesOn() && localCaller(event))
		return json(fixtureLyricDoc(now));
	// A-23 and A-24 (#2099): a core started with ENCORE_FIXTURE_JOBS=1 answers the admin's metrics reads from the
	// prototype's job log, at the served room's moment (theo with none); the admin's session is still checked.
	if (request.method === 'GET' && fixturesOn() && fixtureJobsOn() && localCaller(event)) {
		const answer = answerMetrics(current?.at ?? 'theo', url, event.cookies, getApp().now());
		if (answer) return answer;
	}
	// #3020: a served room's joined phone reads the prototype's library (See all, search, the surprise). A room that
	// holds loads (S-04) leaves them to the routes' own hold; no join, and the route's 401 answers as usual.
	if (current && !current.holdLoads && request.method === 'GET' && fixturesOn() && localCaller(event)) {
		const answer = answerLibrary(current, url);
		if (answer && joinedSingerId(event.cookies)) return answer;
	}
	// G-01, S-11: a served room's own code previews that room, for a phone not in yet; `join-full` refuses the join.
	if (current && !current.holdLoads && fixturesOn() && localCaller(event)) {
		const answer = answerJoin(current, request.method, url);
		if (answer) return answer;
	}
	// C-09: a served room's Add a screen shows the prototype's invite, not the box's own.
	if (
		current &&
		request.method === 'POST' &&
		url.pathname === INVITE_PATH &&
		fixturesOn() &&
		localCaller(event) &&
		joinedSingerId(event.cookies)
	)
		return fixtureInvite(current.snapshot, getApp().now());
	// G-33 / G-34 (#2960): a served room's joined phone reads the prototype's kept nights and the room's own tonight, not
	// the database's. A room that holds loads (S-04) leaves them to the route's own hold; no join, and the route's 401 answers as usual.
	const nights = request.method === 'GET' ? fixtureNightsPath(url.pathname) : null;
	if (nights && current && !current.holdLoads && fixturesOn() && localCaller(event) && joinedSingerId(event.cookies)) {
		if ('list' in nights) return json({ ok: true, data: fixtureMeNights() } satisfies ApiOk<MeNights>);
		if ('tonight' in nights)
			return json({ ok: true, data: fixtureTonight(current.snapshot) } satisfies ApiOk<TonightRecap>);
		const recap = fixtureNightRecap(nights.id);
		return recap ? json({ ok: true, data: recap } satisfies ApiOk<NightRecap>) : refuse(404, 'not_found');
	}
	// C-02 §2 `savefail=1`: the room's settings saves fail while this room is served, as a refused save would.
	if (
		current?.saveFails &&
		request.method === 'PUT' &&
		url.pathname === SETTINGS_PATH &&
		fixturesOn() &&
		localCaller(event)
	)
		return json({ ok: false, code: 'internal', retryable: true } satisfies ApiError, { status: 500 });
	// #3021: a served room's joined phone reads the prototype's playlists and crates, not the database's. A room that
	// holds loads (S-04) leaves them to the route's own hold; no join, and the route's 401 answers as usual.
	const lists = request.method === 'GET' ? fixtureListsPath(url.pathname) : null;
	if (lists && current && !current.holdLoads && fixturesOn() && localCaller(event) && joinedSingerId(event.cookies)) {
		const data =
			lists.kind === 'playlists'
				? lists.id === null
					? fixturePlaylists(current, q.get('songId'))
					: fixturePlaylist(current, lists.id)
				: lists.id === null
					? fixtureCrates(current, q)
					: fixtureCrate(current, lists.id);
		// A list's refused `for=` is the route's 400; an id that isn't one of them, its 404.
		if (data === null) return lists.id === null ? refuse(400, 'bad_request') : refuse(404, 'not_found');
		return json({ ok: true, data } satisfies ApiOk<unknown>);
	}
	if (!endpoint && !(request.method === 'GET' && (q.has('at') || q.has('state')))) {
		// S-04: a served `?state=loading` room keeps every page's lists on the way, later navigations included.
		if (request.method === 'GET' && current?.holdLoads && fixturesOn() && localCaller(event))
			markFixtureHold(event.locals);
		return null;
	}
	if (!fixturesOn()) return endpoint ? refuse(404, 'not_found') : null;
	if (!localCaller(event)) return endpoint ? refuse(403, 'forbidden') : null;
	// `?state=error` alone (S-02-AT-08's `/join/PINE42?state=error`) fails the page and loads no room; `?state=loading`
	// alone holds this page's lists.
	if (!endpoint && !q.has('at')) {
		const states = q.getAll('state').flatMap((s) => s.split(','));
		if (states.includes('error')) markFixtureFault(event.locals);
		if (states.includes('loading')) markFixtureHold(event.locals);
		if (states.includes('waking')) markFixtureWaking(event.locals);
		return null;
	}

	let parsed;
	if (endpoint) {
		if (request.method !== 'POST') return refuse(404, 'not_found');
		const body: unknown = await request.json().catch(() => null);
		const isObject = body !== null && typeof body === 'object' && !Array.isArray(body);
		const b = (isObject ? body : {}) as Record<string, unknown>;
		parsed = parseFixtureRequest(b.at, b.state, b.overrides);
	} else {
		const overrides = Object.fromEntries([...q].filter(([k]) => isOverrideKey(k)));
		parsed = parseFixtureRequest(q.get('at'), q.get('state') ?? undefined, overrides);
	}
	if (!parsed.ok) return refuse(400, 'bad_request', { field: parsed.field });
	if (!endpoint && parsed.value.states.includes('error')) markFixtureFault(event.locals);
	if (!endpoint && parsed.value.states.includes('returning')) markFixtureReturning(event.locals);
	if (!endpoint && parsed.value.states.includes('waking')) markFixtureWaking(event.locals);

	const clock = parsed.value.overrides.clock;
	const room = buildFixture(parsed.value, clock ? Number(clock) : Date.now());
	if (!endpoint && room.removed) markFixtureRemoved(event.locals, room.removed);
	if (!endpoint && room.ended) markFixtureEnded(event.locals, room.ended);
	// G-24's after-song cold load keeps `/turn` too, with the song gone.
	if (!endpoint && (fixtureMeHasTurn(room.snapshot) || room.afterSong)) markFixtureTurn(event.locals);
	if (!endpoint)
		markFixtureSongs(
			event.locals,
			room.snapshot.songs.map((x) => x.id)
		);
	if (!endpoint)
		markFixturePeople(
			event.locals,
			room.snapshot.people.map((p) => p.singerId)
		);
	load(room, (event.platform as { server?: Publisher } | undefined)?.server);
	// The new TV's page paints this room first (#2587).
	if (!endpoint) markFixtureTv(event.locals, tvFrame(room));
	if (!endpoint && room.holdLoads) markFixtureHold(event.locals);
	// The epoch lets a test tell the fixture's snapshot from the real room's, whose revs count on their own.
	return endpoint ? json({ ok: true, rev, data: { epoch: EPOCH } } satisfies ApiOk<{ epoch: string }>) : null;
}

/** The loaded room as the hub serves it: a phone reads the snapshot, a TV the `TvSnapshot` built from it. */
const tvFrame = (room: FixtureRoom): FixtureTv => ({
	epoch: EPOCH,
	rev,
	// The moment's partial `room` passes as the wire's (see FixtureSnapshot), as it always has to phones.
	room: room.snapshot as unknown as RoomSnapshot,
	facts: room.tv
});

/** Holds the room and sends its snapshot to every socket of the served room, each as its channel reads it. */
function load(room: FixtureRoom, server: Publisher | undefined): void {
	current = room;
	rev += 1;
	if (ticker) clearInterval(ticker);
	ticker = null;
	getApp().publishFixture?.(tvFrame(room));
	if (!server || !room.reactionsPerSec) return;
	const topic = broadcastTopicFor(getApp().activeRoomId);
	ticker = setInterval(() => {
		const recent = reactionBursts(room.snapshot, room.reactionsPerSec, Date.now());
		rev += 1;
		const cheers = { ...room.snapshot.cheers, recent: recent.slice(-8) };
		server.publish(topic, JSON.stringify({ t: 'delta', epoch: EPOCH, rev, d: [{ type: 'cheers', ...cheers }] }));
	}, 1000);
	ticker.unref?.();
}
