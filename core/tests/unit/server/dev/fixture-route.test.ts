// The dev fixture door (D-32, TVS-40): POST /api/dev/fixture and the ?at= / ?state= loader.
import { afterAll, afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import type { RequestEvent } from '@sveltejs/kit';
import { at } from '$test';
import type { Check, Person } from '$lib/contract';
import { toRoomSettings } from '$lib/contract/settings';
import { DEFAULT_ROOM_SETTINGS } from '$lib/contract/core/settings';
import {
	currentFixture,
	fixtureInvite,
	handleFixture,
	isLoopbackAddress,
	isLoopbackHost
} from '$lib/server/dev/fixture-route';
import { shownAddress } from '$lib/client/room/add-screen';
import { heldRead, heldUnlessFixture } from '$lib/server/fixture-fault';
import { fixtureTv, type FixtureTv } from '$lib/server/fixture-tv';
import { getApp } from '$lib/server/app';
import { tvLyricsUrl } from '$lib/server/tv/tv-snapshot';
import {
	buildFixture,
	EXPIRED_CODE,
	fixtureMeHasTurn,
	LONG63,
	parseFixtureRequest,
	reactionBursts,
	ROTATED_CODE,
	STRESS_NAMES,
	type FixtureRequest
} from '$lib/server/dev/fixtures';

const FIXTURES = at('tests/fixtures/party');
const T = Date.parse('2026-12-05T22:40:00Z');
/** A moment's file as the loader serves it: with the wire's `room.checks`, `room.settings` and `me.tonight`, which the
 *  files leave out, the prototype's two screens (#3020), Theo's with G-28's Islands in the Stream, and Theo's and
 *  Packed's with C-10's people (join times, songs; at Theo's, Ruth away). */
function moment(name: string, served = true) {
	const s = JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8')).snapshot;
	if (!served) return s;
	// #3028: a night under way has done its checks (the values are pinned in the test below).
	s.room.checks ??= s.room.started === false ? [] : expect.any(Array);
	s.room.screens ??= [expect.objectContaining({ id: 'tv' }), expect.objectContaining({ id: 'kit' })];
	s.room.settings ??= toRoomSettings(DEFAULT_ROOM_SETTINGS);
	if (s.me) s.me.tonight ??= [];
	// D-25: placed turns get their minutes (fixture-eta.test.ts has the values).
	for (const t of s.turns) if (t.place !== null) t.etaMin ??= expect.any(Number);
	// G-24: the song on stage reads its words from the door (`fixtureLyricDoc`).
	if (s.now) s.now.lyricsUrl = `/api/tv/turns/${s.now.turnId}/lyrics`;
	if (name === 'theo') s.songs.push(expect.objectContaining({ id: 'islands' }));
	// D-44 Song colours (#2558): Theo's song on stage has a palette.
	if (name === 'theo' && s.now) s.now.beat = expect.objectContaining({ palette: expect.any(Array) });
	if (name === 'theo' || name === 'packed')
		s.people = s.people.map((p: { singerId: string }) =>
			expect.objectContaining({ singerId: p.singerId, joinedAt: expect.any(String) })
		);
	return s;
}
const req = (r: Partial<FixtureRequest> & Pick<FixtureRequest, 'at'>): FixtureRequest => ({
	states: [],
	overrides: {},
	...r
});
const points = (s: string) => [...s].map((c) => c.codePointAt(0));

function event(path: string, opts: { method?: string; body?: unknown; from?: string } = {}) {
	const url = new URL(`http://127.0.0.1:5173${path}`);
	const request = new Request(url, {
		method: opts.method ?? 'GET',
		headers: { 'content-type': 'application/json' },
		...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) })
	});
	return {
		url,
		request,
		getClientAddress: () => opts.from ?? '127.0.0.1',
		// No phone has joined: the door's list reads (#3021) look for one.
		cookies: { get: () => undefined },
		locals: {}
	} as unknown as RequestEvent;
}

// The door's POST reads the room through getApp(), which opens DATA_DIR: a temp one, never the checkout's ./data, so
// a database an older schema left there cannot fail this test (#2320).
const dataDirBefore = process.env.DATA_DIR;
const dataDir = mkdtempSync(join(tmpdir(), 'enc-door-'));
process.env.DATA_DIR = dataDir;
afterAll(() => {
	if (dataDirBefore === undefined) delete process.env.DATA_DIR;
	else process.env.DATA_DIR = dataDirBefore;
	rmSync(dataDir, { recursive: true, force: true });
});

const env = process.env.ENCORE_FIXTURES;
afterEach(() => {
	if (env === undefined) delete process.env.ENCORE_FIXTURES;
	else process.env.ENCORE_FIXTURES = env;
});
const on = () => (process.env.ENCORE_FIXTURES = '1');

describe('the door (D-32)', () => {
	test('without ENCORE_FIXTURES=1 the endpoint is 404 and a page ?at= loads nothing', async () => {
		delete process.env.ENCORE_FIXTURES;
		const res = await handleFixture(event('/api/dev/fixture', { method: 'POST', body: { at: 'theo' } }));
		expect(res?.status).toBe(404);
		expect(await res?.json()).toMatchObject({ ok: false, code: 'not_found' });
		const page = event('/tv?ui=next&at=theo');
		expect(await handleFixture(page)).toBeNull();
		// Nor does the new TV's page get a fixture to paint.
		expect(fixtureTv(page.locals)).toBeUndefined();
	});

	test('from a non-loopback address the endpoint is 403 and a page ?at= loads nothing', async () => {
		on();
		for (const from of ['192.168.1.20', '10.0.0.5', '::ffff:192.168.1.20', 'fe80::1']) {
			const res = await handleFixture(event('/api/dev/fixture', { method: 'POST', body: { at: 'theo' }, from }));
			expect(res?.status).toBe(403);
			expect(await res?.json()).toMatchObject({ ok: false, code: 'forbidden' });
		}
		const before = currentFixture();
		const page = event('/tv?ui=next&at=doors', { from: '192.168.1.20' });
		expect(await handleFixture(page)).toBeNull();
		expect(currentFixture()).toBe(before);
		expect(fixtureTv(page.locals)).toBeUndefined();
	});

	test('loopback: POST loads the moment and hands the hub one frame for every socket of the room', async () => {
		on();
		const app = getApp();
		const hub: FixtureTv[] = [];
		app.publishFixture = (f) => void hub.push(f);
		try {
			const res = await handleFixture(event('/api/dev/fixture', { method: 'POST', body: { at: 'jo' } }));
			expect(res?.status).toBe(200);
			const body = (await res?.json()) as { ok: boolean; rev: number; data: { epoch: string } };
			expect(body.ok).toBe(true);
			expect(currentFixture()?.snapshot).toEqual(moment('jo'));
			expect(hub).toHaveLength(1);
			// The answer names the frame it sent, so a test can pick it out from the real room's snapshots.
			// T-04: a moment with a song on stage plays it on from the load.
			expect(hub[0]).toEqual({
				epoch: body.data.epoch,
				rev: body.rev,
				room: moment('jo'),
				facts: { loadedAt: expect.any(Number) }
			});
		} finally {
			delete app.publishFixture;
		}
	});

	test('#2587: a page ?at= marks its request with the room, so /tv?ui=next paints that fixture first', async () => {
		on();
		const e = event('/tv?ui=next&at=doors&state=T-01/expired');
		expect(await handleFixture(e)).toBeNull();
		const f = fixtureTv(e.locals);
		expect(f?.room.room.code).toBe(ROTATED_CODE);
		expect(f?.facts).toEqual({ previousCode: EXPIRED_CODE });
		expect(fixtureTv(event('/tv?ui=next').locals)).toBeUndefined();
	});

	test('given ENCORE_FIXTURES=1 on loopback, when /?at=theo loads, then the room matches the theo fixture', async () => {
		on();
		expect(await handleFixture(event('/?at=theo'))).toBeNull(); // the page then renders as normal
		expect(currentFixture()?.snapshot).toEqual(moment('theo'));
	});

	test('unknown names and values are refused with bad_request naming the field', async () => {
		on();
		const cases: [unknown, string][] = [
			[{ at: 'midnight' }, 'at'],
			[{ at: 'theo', state: 'T-99/nope' }, 'state'],
			[{ at: 'theo', overrides: { people: '9' } }, 'people'],
			[{ at: 'theo', overrides: { role: 'kitchen' } }, 'role'],
			[{ at: 'theo', overrides: { drift: 'soon' } }, 'drift'],
			[{ at: 'theo', overrides: [] }, 'overrides'],
			[null, 'at']
		];
		for (const [body, field] of cases) {
			const res = await handleFixture(event('/api/dev/fixture', { method: 'POST', body }));
			expect(res?.status).toBe(400);
			expect(await res?.json()).toEqual({ ok: false, code: 'bad_request', retryable: false, detail: { field } });
		}
		expect((await handleFixture(event('/?at=theo&line=7')))?.status).toBe(400);
		expect((await handleFixture(event('/api/dev/fixture')))?.status).toBe(404); // POST only
	});

	test("D-47 TvOverrides: the TV's keys are taken, and an override this registry doesn't know is ignored", async () => {
		on();
		const body = { at: 'theo', overrides: { role: 'board', screen: 'removed', drift: '-120', volume: '11' } };
		const res = await handleFixture(event('/api/dev/fixture', { method: 'POST', body }));
		expect(res?.status).toBe(200);
	});

	test('pages without ?at= and other routes are left alone', async () => {
		on();
		expect(await handleFixture(event('/queue'))).toBeNull();
		expect(await handleFixture(event('/api/library'))).toBeNull();
	});

	test('a loopback caller naming another host (DNS rebinding) is 403 and its ?at= loads nothing', async () => {
		on();
		for (const host of ['rebind.example:5173', 'encore.local:5173', '192.168.1.20:5173']) {
			const e = event('/api/dev/fixture', { method: 'POST', body: { at: 'theo' } });
			const url = new URL(`http://${host}/api/dev/fixture`);
			const res = await handleFixture({ ...e, url } as RequestEvent);
			expect(res?.status).toBe(403);
		}
		const before = currentFixture();
		const page = event('/?at=doors');
		const rebound = { ...page, url: new URL('http://rebind.example/?at=doors') } as RequestEvent;
		expect(await handleFixture(rebound)).toBeNull();
		expect(currentFixture()).toBe(before);
		for (const h of ['localhost', '127.0.0.1', '127.1.2.3', '[::1]']) expect(isLoopbackHost(h)).toBe(true);
		for (const h of ['rebind.example', 'localhost.example', '127.0.0.1.nip.io', '0.0.0.0', '']) {
			expect(isLoopbackHost(h)).toBe(false);
		}
	});

	test('isLoopbackAddress takes 127/8 and ::1 only', () => {
		for (const a of ['127.0.0.1', '127.9.9.9', '::1', '::ffff:127.0.0.1']) expect(isLoopbackAddress(a)).toBe(true);
		for (const a of ['0.0.0.0', '192.168.1.2', '::', '::ffff:10.0.0.1', '127.0.0.1.evil', '']) {
			expect(isLoopbackAddress(a)).toBe(false);
		}
	});
});

describe('production builds and binds (D-32)', () => {
	test('the hook imports the door only behind the build-time flag the default build sets false', () => {
		const hooks = readFileSync(at('src/hooks.server.ts'), 'utf8');
		expect(hooks).toMatch(/__ENCORE_FIXTURES__\s*\?\s*await import\('\$lib\/server\/dev\/fixture-route'\)\s*:\s*null/);
		expect(hooks).not.toContain('/api/dev/');
		const vite = readFileSync(at('vite.config.ts'), 'utf8');
		expect(vite).toContain(
			"__ENCORE_FIXTURES__: JSON.stringify(command === 'serve' || process.env.ENCORE_FIXTURES === '1')"
		);
	});

	test('the dev modules open no listener of their own', () => {
		const dir = at('src/lib/server/dev');
		for (const f of readdirSync(dir)) {
			const src = readFileSync(join(dir, f), 'utf8');
			expect(src).not.toMatch(/Bun\.serve|\.listen\(|createServer|node:(net|dgram|http|https)\b/);
		}
	});
});

describe('moments (01 §7.1)', () => {
	test('every moment loads as its fixture, apart from the documented adjustments', () => {
		for (const name of ['doors', 'theo', 'jo', 'duet', 'late', 'packed', 'crowd3', 'crowd8', 'crowd13', 'crowd20']) {
			const r = parseFixtureRequest(name, undefined, undefined);
			expect(r.ok).toBe(true);
			if (r.ok) expect(buildFixture(r.value, T).snapshot).toEqual(moment(name));
		}
	});

	test('#3028: a night under way has done its checks, every one ready (C-03 says Sound works); doors has none', () => {
		const served = (at: string, states: FixtureRequest['states'] = []) =>
			buildFixture(req({ at: at as FixtureRequest['at'], states }), T).snapshot.room.checks as Check[];
		const theo = served('theo');
		expect(theo.length).toBeGreaterThan(0);
		expect(theo.find((c) => c.id === 'sound')?.state).toBe('ready');
		expect(theo.every((c) => c.state === 'ready')).toBe(true);
		expect(served('doors')).toEqual([]);
		// A first-run state still builds its own (H-03: Phones can join and Making new songs not ready).
		expect(served('theo', ['first']).some((c) => c.state !== 'ready')).toBe(true);
	});

	test('G-24: the song on stage reads the lyrics the door serves, and a song with none has no lyrics URL', () => {
		const now = (states: FixtureRequest['states']) => buildFixture(req({ at: 'theo', states }), T).snapshot.now;
		expect(now(['singing'])?.lyricsUrl).toBe(tvLyricsUrl('turn-sam-valerie'));
		expect(now(['T-04/nolyrics'])?.lyricsUrl).toBeNull();
	});

	test("every fixture keys a person by singerId, the contract's Person key, and carries no id", () => {
		const keys: (keyof Person)[] = ['singerId', 'name', 'firstName', 'slot', 'here', 'away', 'isHost'];
		// library.json is the served room's song library (#3020), not a moment.
		for (const f of readdirSync(FIXTURES).filter((n) => n.endsWith('.json') && n !== 'library.json')) {
			for (const p of moment(f.replace('.json', ''), false).people as Record<string, unknown>[]) {
				expect(p).not.toHaveProperty('id');
				for (const k of keys) expect(p).toHaveProperty(k);
				expect(typeof p.singerId).toBe('string');
			}
		}
	});

	test('C-25 (#3030): become-host invites this phone from the host, 2 min left; -expired, none left', () => {
		const live = buildFixture(req({ at: 'theo', states: ['become-host'] }), T).snapshot;
		const host = live.room.host!.by.singerId;
		expect(live.me?.hostInvite).toEqual({
			id: 'fx-become-host',
			from: { singerId: host },
			expiresAt: new Date(T + 2 * 60_000).toISOString()
		});
		expect(host).not.toBe(live.me?.singerId);
		const gone = buildFixture(req({ at: 'theo', states: ['become-host-expired'] }), T).snapshot;
		expect(Date.parse(gone.me!.hostInvite!.expiresAt)).toBeLessThan(T);
	});

	test('arrive is before joining: me is null for G-01 to G-04', () => {
		expect(buildFixture(req({ at: 'arrive' }), T).snapshot.me).toBeNull();
	});

	test("finale carries the night's end totals: 10 songs, 7 singers, 56 cheers from 8 people, as party.js recap()", () => {
		const recap = buildFixture(req({ at: 'finale' }), T).snapshot.recap;
		expect(recap).toMatchObject({ songs: 10, singers: 7, people: 8, cheers: 56 });
		const sandbox = { window: {} as Record<string, any>, location: { search: '?at=finale' } };
		runInNewContext(readFileSync(join(FIXTURES, 'source', 'party.js'), 'utf8'), sandbox);
		const P = sandbox.window.ENC_PARTY;
		const party = P.recap('finale', P.at('finale').now);
		expect(recap).toMatchObject({
			songs: party.songs,
			singers: party.singers,
			people: party.people,
			cheers: party.cheers
		});
		expect(recap.firsts.map((f) => f.singerId)).toEqual(party.firsts);
		expect(recap.loud?.cheers).toBe(party.loud.cheers);
	});
});

describe('TVS-40 stress overrides', () => {
	test('behind= (D-44): the fixture room is on that Behind the lyrics; an unknown value is refused; without it, the default', async () => {
		const behind = (v?: 'beat' | 'one' | 'viz') =>
			(
				buildFixture(req({ at: 'theo', overrides: v ? { behind: v } : {} }), T).snapshot.room.settings as
					{ tvBehind?: string } | undefined
			)?.tvBehind;
		expect(behind('viz')).toBe('viz');
		expect(behind('one')).toBe('one');
		expect(behind()).toBe('beat');
		// Behind the same door as every override: a fixture build, from loopback.
		on();
		const res = await handleFixture(
			event('/api/dev/fixture', { method: 'POST', body: { at: 'theo', overrides: { behind: 'stars' } } })
		);
		expect(res?.status).toBe(400);
		expect(await res?.json()).toMatchObject({ code: 'bad_request', detail: { field: 'behind' } });
	});

	test('extras= (D-48, AR-49): all, none or a list sets the effective map this fixture TV gets; an unknown key is refused', async () => {
		const extras = (v: string) => buildFixture(req({ at: 'theo', overrides: { extras: v } }), T).tv.extras;
		expect(Object.values(extras('all')!).every(Boolean)).toBe(true);
		expect(Object.values(extras('none')!).some(Boolean)).toBe(false);
		expect(extras('beat-visualizer,dense-cheers')).toMatchObject({
			'beat-visualizer': true,
			'dense-cheers': true,
			'glow-flicker': false
		});
		expect(buildFixture(req({ at: 'theo' }), T).tv.extras).toBeUndefined();
		// The loader refuses a key nobody knows, so a spec can't hold an extra on that doesn't exist.
		on();
		const res = await handleFixture(
			event('/api/dev/fixture', { method: 'POST', body: { at: 'theo', overrides: { extras: 'sparkles' } } })
		);
		expect(res?.status).toBe(400);
		expect(await res?.json()).toMatchObject({ code: 'bad_request', detail: { field: 'extras' } });
	});

	test('names=long63: one 63-character single-word name, then the stress names', () => {
		expect([...LONG63]).toHaveLength(63);
		expect(LONG63).not.toContain(' ');
		const s = buildFixture(req({ at: 'theo', overrides: { names: 'long63' } }), T).snapshot;
		expect(s.people[0]!.name).toBe(LONG63);
		expect(s.people[0]!.firstName).toBe(LONG63);
		const { emoji, rtl, combining } = STRESS_NAMES;
		const rest = s.people.slice(1).map((p) => p.name);
		expect(rest).toEqual([...emoji, ...rtl, ...combining].slice(0, rest.length));
		const me = s.people.find((p) => p.singerId === s.me?.singerId);
		expect(s.me?.name).toBe(me!.name);
	});

	test('names=short1, emoji, rtl and combining carry the TVS-40 data, checked by code point', () => {
		const names = (n: 'short1' | 'emoji' | 'rtl' | 'combining') =>
			buildFixture(req({ at: 'theo', overrides: { names: n } }), T).snapshot.people.map((p) => p.name);
		expect(names('short1').slice(0, 3)).toEqual(['A', 'B', 'C']);
		expect(names('emoji').slice(0, 3)).toEqual(STRESS_NAMES.emoji);
		expect(names('rtl').slice(0, 3)).toEqual(STRESS_NAMES.rtl);
		expect(names('combining').slice(0, 2)).toEqual(STRESS_NAMES.combining);
		const [mic, zoe, zwj] = STRESS_NAMES.emoji;
		expect(points(mic!)).toEqual([0x1f3a4, 0x4d, 0x69, 0x61]);
		expect(points(zoe!)).toEqual([0x5a, 0x6f, 0xeb, 0x20, 0x1f3b6]);
		expect(points(zwj!)).toEqual([0x1f469, 0x200d, 0x1f3a4]);
		expect(points(STRESS_NAMES.rtl[0]!)).toEqual([0x633, 0x627, 0x631, 0x629]);
		expect(points(STRESS_NAMES.rtl[1]!)).toEqual([0x5e0, 0x5d5, 0x5e2, 0x5d4]);
		expect(points(STRESS_NAMES.combining[0]!)).toEqual([0x5a, 0x6f, 0x65, 0x308]);
		expect(points(STRESS_NAMES.combining[1]!).slice(-4)).toEqual([0x65, 0x302, 0x303, 0x6e]);
	});

	test('line=200: 200 queued turns, unique ids, places 1 to 200, every song and singer in the snapshot', () => {
		const s = buildFixture(req({ at: 'theo', overrides: { line: '200' } }), T).snapshot;
		expect(s.turns).toHaveLength(200);
		expect(new Set(s.turns.map((t) => t.id)).size).toBe(200);
		expect(s.turns.map((t) => t.place)).toEqual(Array.from({ length: 200 }, (_, i) => i + 1));
		const songs = new Set(s.songs.map((x) => x.id));
		const people = new Set(s.people.map((p) => p.singerId));
		for (const t of s.turns) {
			expect(songs.has(t.songId)).toBe(true);
			expect(people.has(t.singer.singerId)).toBe(true);
		}
		expect(s.turns.slice(0, moment('theo').turns.length)).toEqual(moment('theo').turns);
		expect(buildFixture(req({ at: 'doors', overrides: { line: '10' } }), T).snapshot.turns).toHaveLength(10);
		expect(buildFixture(req({ at: 'theo', overrides: { line: '0' } }), T).snapshot.turns).toEqual([]);
	});

	test("G-24: youre-up puts Sam's turn on stage in its intro; -duet joins Priya; partner-missing sends her away", () => {
		const up = buildFixture(req({ at: 'theo', states: ['youre-up'] }), T).snapshot;
		expect(up.now).toMatchObject({
			turnId: 'turn-sam-valerie',
			singer: { singerId: 'sam' },
			partner: null,
			state: 'intro'
		});
		expect(up.turns.map((t) => t.id)).not.toContain('turn-sam-valerie');
		expect(fixtureMeHasTurn(up)).toBe(true);
		const duet = buildFixture(req({ at: 'theo', states: ['youre-up-duet'] }), T).snapshot;
		expect(duet.now?.partner).toEqual({ singerId: 'priya' });
		const gone = buildFixture(req({ at: 'theo', states: ['partner-missing'] }), T).snapshot;
		expect(gone.people.find((p) => p.singerId === 'priya')?.away).toBe(true);
		// Before joining nobody is "me", so no turn keeps /turn open.
		expect(fixtureMeHasTurn(buildFixture(req({ at: 'arrive' }), T).snapshot)).toBe(false);
	});

	test("C-10 (#2839): Theo's people are the prototype's Room settings data: join times, songs tonight, Ruth away 12 min", () => {
		const s = buildFixture(req({ at: 'theo' }), T).snapshot;
		const of = (id: string) => s.people.find((p) => p.singerId === id)!;
		expect([of('alex').joinedAt, of('alex').sungTonight]).toEqual(['2026-12-05T20:41:00.000Z', 3]);
		expect([of('kai').joinedAt, of('kai').sungTonight]).toEqual(['2026-12-05T21:48:00.000Z', 1]);
		expect(of('ruth')).toMatchObject({ away: true, awaySince: new Date(T - 12.5 * 60_000).toISOString() });
		// 7 here and 1 away: the TV's 8.
		expect(s.people.filter((p) => !p.away)).toHaveLength(7);
	});

	test("T-05 (#2889): the song being made is party.js's failing one (Kai's), else the first solo turn in line", () => {
		const on = (at: 'duet' | 'theo' | 'crowd8', state: 'T-05' | 'T-05/error') => {
			const n = buildFixture(req({ at, states: [state] }), T).snapshot.now!;
			return [n.singer.singerId, n.songId, n.partner];
		};
		expect(on('duet', 'T-05')).toEqual(['kai', 'livin-prayer', null]);
		expect(on('theo', 'T-05/error')).toEqual(['kai', 'livin-prayer', null]);
		// Kai isn't here at crowd8: Bartholomew's turn is the first solo one.
		expect(on('crowd8', 'T-05').slice(0, 1)).toEqual(['bart']);
	});

	test('C-10 Packed (#2839): the same join times and songs; Ruth, who has a turn in the line, stays here', () => {
		const s = buildFixture(req({ at: 'packed' }), T).snapshot;
		const of = (id: string) => s.people.find((p) => p.singerId === id)!;
		expect([of('alex').joinedAt, of('alex').sungTonight]).toEqual(['2026-12-05T20:41:00.000Z', 3]);
		expect([of('ruth').joinedAt, of('ruth').away]).toEqual(['2026-12-05T20:58:00.000Z', false]);
		expect(s.people).toHaveLength(14);
		// The six the prototype's C-10 doesn't list join after its eight, so its rows lead.
		expect(of('anne').joinedAt > of('kai').joinedAt).toBe(true);
	});

	test("clock=: the room's own times are stamped at that instant (epoch ms), so a pinned page reads them as made", () => {
		expect(parseFixtureRequest('theo', 'youre-up', { clock: '1796594400000' })).toMatchObject({
			ok: true,
			value: { overrides: { clock: '1796594400000' } }
		});
		for (const bad of ['soon', '-1', '17965944000000', 1796594400000])
			expect(parseFixtureRequest('theo', undefined, { clock: bad })).toEqual({ ok: false, field: 'clock' });
	});

	test('joined (#2839): arrive with Sam joined, not in line, and C-10 people, as the prototype with no ?at=', () => {
		expect(buildFixture(req({ at: 'arrive' }), T).snapshot.me).toBeNull();
		// Only arrive has it: anywhere else it's a mistake (a generator's, say), refused loudly.
		expect(parseFixtureRequest('theo', 'joined', undefined)).toEqual({ ok: false, field: 'state' });
		expect(parseFixtureRequest('arrive', 'joined,mine-seed', undefined).ok).toBe(true);
		const s = buildFixture(req({ at: 'arrive', states: ['joined'] }), T).snapshot;
		expect(s.me?.singerId).toBe('sam');
		expect(s.turns.some((t) => t.singer.singerId === 'sam')).toBe(false);
		const of = (id: string) => s.people.find((p) => p.singerId === id)!;
		expect([of('alex').joinedAt, of('ruth').away]).toEqual(['2026-12-05T20:41:00.000Z', true]);
	});

	test("G-28: Theo's room has Islands in the Stream; invite puts Priya's ask to Sam 4th, about 12 min, for 2 min", () => {
		const theo = buildFixture(req({ at: 'theo' }), T).snapshot;
		expect(theo.songs.find((x) => x.id === 'islands')).toMatchObject({ title: 'Islands in the Stream', duet: true });
		const s = buildFixture(req({ at: 'theo', states: ['invite'] }), T).snapshot;
		const ask = s.turns.find((t) => t.id === 't-priya');
		expect(ask).toMatchObject({
			singer: { singerId: 'priya' },
			songId: 'islands',
			duet: { state: 'invited', to: 'sam', expiresAt: new Date(T + 120_000).toISOString() },
			place: 4,
			etaMin: 12,
			mine: false
		});
		// Right after Sam's Valerie; Kai's goes one later.
		expect(s.turns.map((t) => [t.id, t.place])).toEqual([
			['turn-jo-dancing-queen', 1],
			['turn-priya-shallow', 2],
			['turn-sam-valerie', 3],
			['t-priya', 4],
			['turn-kai-livin-prayer', 5]
		]);
		expect(s.songs.filter((x) => x.id === 'islands')).toHaveLength(1);
	});

	test("G-24 after-song: Sam's song is gone and newest tonight; cheered names two of the crowd, -none nobody", () => {
		const fin = buildFixture(req({ at: 'finale', states: ['after-song'] }), T);
		expect(fin.afterSong).toBe(true);
		expect(fin.snapshot.now).toBeNull();
		expect(fin.snapshot.me?.tonight[0]).toMatchObject({ songId: 'valerie', song: { title: 'Valerie' }, cheers: 7 });
		expect(fin.snapshot.me?.tonight.filter((e) => e.songId === 'valerie')).toHaveLength(1);
		expect(fin.snapshot.cheers.people).toBe(7);
		expect(fin.snapshot.cheers.cheering).toHaveLength(2);
		expect(fin.snapshot.cheers.cheering).not.toContain('Sam');
		const none = buildFixture(req({ at: 'theo', states: ['after-song-none'] }), T).snapshot;
		expect(none.now?.singer.singerId).toBe('theo');
		expect(none.turns.map((t) => t.id)).not.toContain('turn-sam-valerie');
		expect(none.me?.tonight[0]).toMatchObject({ songId: 'valerie', cheers: 0 });
		expect(none.cheers).toEqual({ people: 0, cheering: [], recent: [] });
		expect(buildFixture(req({ at: 'theo', states: ['singing'] }), T).afterSong).toBeUndefined();
	});

	test("G-22: waiting-duet joins Priya to Sam's turn; out-of-line steps it out, kept, with no place", () => {
		const duet = buildFixture(req({ at: 'theo', states: ['waiting-duet'] }), T).snapshot;
		expect(duet.turns.find((t) => t.id === 'turn-sam-valerie')).toMatchObject({
			partner: { singerId: 'priya' },
			duet: { state: 'joined' }
		});
		const out = buildFixture(req({ at: 'theo', states: ['out-of-line'] }), T).snapshot;
		expect(out.turns.find((t) => t.id === 'turn-sam-valerie')).toMatchObject({ out: true, place: null });
		expect(fixtureMeHasTurn(out)).toBe(true);
	});

	test("G-23: deck-ready, deck-duet and deck-open on Sam's next turn at duet", () => {
		const turn = (state: string) =>
			buildFixture(req({ at: 'duet', states: [state as FixtureRequest['states'][number]] }), T).snapshot.turns.find(
				(t) => t.id === 'turn-sam-valerie'
			);
		expect(turn('deck-ready')?.ready).toBe(true);
		expect(turn('deck-duet')).toMatchObject({ partner: { singerId: 'priya' }, duet: { state: 'joined' } });
		expect(turn('deck-open')).toMatchObject({ partner: null, duet: { state: 'open' } });
	});

	test("G-25: Sam's song failed on stage; -has-next adds Jolene; -yielded waits first in the line, picking", () => {
		const failed = buildFixture(req({ at: 'theo', states: ['failed'] }), T).snapshot;
		expect(failed.now).toMatchObject({ turnId: 'turn-sam-valerie', state: 'failed' });
		const next = buildFixture(req({ at: 'theo', states: ['failed-has-next'] }), T).snapshot;
		expect(next.turns.find((t) => t.id === 'turn-sam-jolene')).toMatchObject({ songId: 'jolene', mine: true });
		const yielded = buildFixture(req({ at: 'theo', states: ['failed-yielded'] }), T).snapshot;
		expect(yielded.turns[0]).toMatchObject({ id: 'turn-sam-valerie', status: 'picking' });
		expect(yielded.now?.singer.singerId).toBe('theo');
	});

	test('reactions=30: 30 bursts a second from people here who are not singing, spread over the second', () => {
		const room = buildFixture(req({ at: 'theo', overrides: { reactions: '30' } }), T);
		expect(room.reactionsPerSec).toBe(30);
		expect(room.snapshot.cheers.recent.length).toBeLessThanOrEqual(8);
		const bursts = reactionBursts(room.snapshot, 30, T);
		expect(bursts).toHaveLength(30);
		const singing = room.snapshot.now!.singer.singerId;
		const here = new Set(room.snapshot.people.filter((p) => p.here).map((p) => p.singerId));
		for (const b of bursts) {
			expect(b.by.singerId).not.toBe(singing);
			expect(here.has(b.by.singerId)).toBe(true);
			expect(['clap', 'love', 'fire', 'star', 'again']).toContain(b.kind);
			const ms = Date.parse(b.at) - T;
			expect(ms >= 0 && ms < 1000).toBe(true);
		}
		expect(buildFixture(req({ at: 'theo', overrides: { reactions: '0' } }), T).reactionsPerSec).toBe(0);
	});

	test('people=50 and people=0', () => {
		const s = buildFixture(req({ at: 'theo', overrides: { people: '50' } }), T).snapshot;
		expect(s.people).toHaveLength(50);
		expect(new Set(s.people.map((p) => p.singerId)).size).toBe(50);
		expect(buildFixture(req({ at: 'theo', overrides: { people: '0' } }), T).snapshot.people).toEqual([]);
	});
});

describe('client and admin overrides and states', () => {
	test('host=alex / none / me set the host, the isHost flags and my capabilities', () => {
		const alex = buildFixture(req({ at: 'theo', overrides: { host: 'alex' } }), T).snapshot;
		expect(alex.room.host?.by.singerId).toBe('alex');
		expect(alex.people.filter((p) => p.isHost).map((p) => p.singerId)).toEqual(['alex']);
		const none = buildFixture(req({ at: 'duet', overrides: { host: 'none' } }), T).snapshot;
		expect(none.room.host).toBeNull();
		expect(Object.values(none.me!.capabilities).every((c) => c === 'yes')).toBe(true);
		const me = buildFixture(req({ at: 'theo', overrides: { host: 'me' } }), T).snapshot;
		expect(me.room.host?.by.singerId).toBe(me.me!.singerId);
		expect(me.me!.isHost).toBe(true);
	});

	test('lock-all (and its two other spellings) locks every control for me', () => {
		for (const state of ['lock-all', 'locked-all', 'lockall']) {
			const r = parseFixtureRequest('theo', state, undefined);
			expect(r.ok).toBe(true);
			if (!r.ok) continue;
			const s = buildFixture(r.value, T).snapshot;
			expect(s.room.host).toMatchObject({ by: { singerId: 'alex' }, all: true });
			expect(Object.values(s.me!.capabilities).every((c) => c === 'locked')).toBe(true);
		}
	});

	test('maker=off holds songs being made; storage=low adds its warning; offline=1 marks the run', () => {
		const r = buildFixture(req({ at: 'theo', overrides: { maker: 'off', storage: 'low', offline: '1' } }), T);
		// The server's form (checks/build.ts): the check's id under its key.
		expect(r.snapshot.room.boxWarnings).toEqual([
			{ id: 'make', key: 'maker' },
			{ id: 'space', key: 'storage' }
		]);
		expect(r.snapshot.turns.some((t) => t.status === 'preparing')).toBe(false);
		expect(r.offline).toBe(true);
	});

	test('S-04: ?state=loading holds every load open and leaves the room as it is', () => {
		const r = parseFixtureRequest('theo', 'loading', undefined);
		expect(r.ok).toBe(true);
		if (!r.ok) return;
		const held = buildFixture(r.value, T);
		expect(held.holdLoads).toBe(true);
		expect(held.snapshot).toEqual(buildFixture(req({ at: 'theo' }), T).snapshot);
		expect(buildFixture(req({ at: 'theo' }), T).holdLoads).toBe(false);
	});

	test('S-08: ?state=removed names the host, else Alex, with the room code; the room is as it is', () => {
		const theo = buildFixture(req({ at: 'theo', states: ['removed'] }), T);
		expect(theo.removed).toEqual({ name: 'Alex', code: 'PINE42' });
		expect(theo.snapshot).toEqual(buildFixture(req({ at: 'theo' }), T).snapshot);
		const host = buildFixture(req({ at: 'theo', states: ['removed'], overrides: { host: 'me' } }), T);
		expect(host.removed?.name).toBe(
			host.snapshot.people.find((p) => p.singerId === host.snapshot.me!.singerId)!.firstName
		);
		expect(buildFixture(req({ at: 'theo' }), T).removed).toBeUndefined();
	});

	test('S-04: a served loading room marks its page and every later GET to hold; a fresh room lets them go', async () => {
		on();
		const lists = (e: RequestEvent) => heldUnlessFixture(e.locals, async () => 'loaded');
		const settles = (p: Promise<unknown>) => Promise.race([p.then(() => true), Bun.sleep(20).then(() => false)]);
		const page = event('/discover?at=theo&state=loading');
		await handleFixture(page);
		expect(await settles(lists(page))).toBe(false);
		// A later navigation (its data request carries no ?state) still holds while that room is served.
		const later = event('/discover/__data.json');
		expect(await handleFixture(later)).toBeNull();
		expect(await settles(lists(later))).toBe(false);
		// `?state=loading` with no moment holds just that page.
		const alone = event('/playlists?state=loading');
		await handleFixture(alone);
		expect(await settles(lists(alone))).toBe(false);
		// Another fixture room ends the hold; and a production build never marks a request at all.
		await handleFixture(event('/discover?at=theo'));
		const free = event('/discover/__data.json');
		await handleFixture(free);
		expect(await lists(free)).toBe('loaded');
		expect(await heldUnlessFixture({}, async () => 'loaded')).toBe('loaded');
	});

	test('C-02 savefail=1: while that room is served, a settings save is a retryable 500; a fresh room lets it through', async () => {
		on();
		const put = () =>
			handleFixture(event('/api/room/settings', { method: 'PUT', body: { patch: { whoCanSkip: 'singer' } } }));
		expect(await handleFixture(event('/room/turns?at=theo&savefail=1'))).toBeNull();
		const refused = await put();
		expect(refused?.status).toBe(500);
		expect(await refused?.json()).toEqual({ ok: false, code: 'internal', retryable: true });
		// Reads and other writes go on as normal.
		expect(await handleFixture(event('/api/room/settings'))).toBeNull();
		expect(await handleFixture(event('/api/room/host', { method: 'POST' }))).toBeNull();
		// Only from this machine.
		expect(
			await handleFixture(event('/api/room/settings', { method: 'PUT', body: {}, from: '192.168.1.20' }))
		).toBeNull();
		await handleFixture(event('/room/turns?at=theo'));
		expect(await put()).toBeNull();
	});

	test('S-04: a list the phone reads itself (GET /api/me/playlists) never answers while a loading room is served', async () => {
		on();
		await handleFixture(event('/playlists?at=theo&state=loading'));
		const api = event('/api/me/playlists');
		expect(await handleFixture(api)).toBeNull();
		const held = heldRead(api.locals);
		expect(held).not.toBeNull();
		expect(await Promise.race([held!.then(() => true), Bun.sleep(20).then(() => false)])).toBe(false);
		// Another room lets it answer; a request no fixture marked answers as usual.
		await handleFixture(event('/playlists?at=theo'));
		const free = event('/api/me/playlists');
		await handleFixture(free);
		expect(heldRead(free.locals)).toBeNull();
		expect(heldRead({})).toBeNull();
	});

	test('paused and idle', () => {
		const paused = buildFixture(req({ at: 'theo', states: ['paused'] }), T).snapshot;
		expect(paused.now).toMatchObject({ state: 'paused', pausedBy: { singerId: 'alex' } });
		const idle = buildFixture(req({ at: 'theo', states: ['idle'] }), T).snapshot;
		expect(idle.now).toBeNull();
		expect(idle.turns).toEqual([]);
	});

	test('#2840: people-empty is this phone alone (C-10 Only you); mine-seed adds its three later picks (G-20 Mine)', () => {
		const alone = buildFixture(req({ at: 'theo', states: ['people-empty'] }), T).snapshot;
		expect(alone.people.map((p) => p.singerId)).toEqual(['sam']);
		const seeded = buildFixture(req({ at: 'theo', states: ['mine-seed'] }), T).snapshot;
		const mine = seeded.turns.filter((x) => x.mine);
		expect(mine.map((x) => [x.songId, x.status, x.round])).toEqual([
			['valerie', 'queued', 1],
			['total-eclipse', 'queued', 2],
			['superstition', 'queued', 3],
			['zombie', 'failed', 4]
		]);
		// A later round has no place, only its minutes, as the server's (D-25); the failed one has neither.
		expect(mine.map((x) => x.place)).toEqual([3, null, null, null]);
		expect(mine.map((x) => x.etaMin)).toEqual([10, 18, 23, null]);
		for (const id of ['total-eclipse', 'superstition', 'zombie'])
			expect(
				seeded.songs.some((x) => x.id === id),
				id
			).toBe(true);
		// The URL form the parity pairs use.
		expect(parseFixtureRequest('theo', 'mine-seed', {}).ok).toBe(true);
		expect(parseFixtureRequest('theo', 'people-empty', {}).ok).toBe(true);
	});

	test('G-05: at arrive, with no pick yet, mine-seed adds Valerie first, then the three later ones', () => {
		const seeded = buildFixture(req({ at: 'arrive', states: ['joined', 'mine-seed'] }), T).snapshot;
		const mine = seeded.turns.filter((x) => x.mine);
		expect(mine.map((x) => [x.songId, x.status, x.round, x.place])).toEqual([
			['valerie', 'queued', 1, 3],
			['total-eclipse', 'queued', 2, null],
			['superstition', 'queued', 3, null],
			['zombie', 'failed', 4, null]
		]);
		// The server's minutes over this line (D-25 `etaOf`); the prototype's frame guesses a full room's round (25, 41).
		expect(mine.map((x) => x.etaMin)).toEqual([10, 14, 19, null]);
		expect(seeded.songs.some((x) => x.id === 'valerie')).toBe(true);
	});

	test('H-03: first, first-soft and first-ready: not started, only your own songs and you; the checks as built', () => {
		const notReady = (state: string) => {
			const s = buildFixture(req({ at: 'theo', states: [state as 'first'] }), T).snapshot;
			expect(s.room.started).toBe(false);
			expect(s.now).toBeNull();
			expect(s.turns.every((turn) => turn.singer.singerId === s.me?.singerId)).toBe(true);
			expect(s.people.filter((p) => p.here).map((p) => p.singerId)).toEqual([s.me!.singerId]);
			return (s.room.checks as Check[]).filter((c) => c.state !== 'ready').map((c) => c.id);
		};
		expect(notReady('first')).toEqual(['join', 'make']);
		expect(notReady('first-soft')).toEqual(['make']);
		expect(notReady('first-ready')).toEqual([]);
	});

	test('?state= names combine with commas, applied in order', () => {
		const r = parseFixtureRequest('theo', 'paused,lockall', { phase: 'late' });
		expect(r.ok && r.value.states).toEqual(['paused', 'lockall']);
		if (r.ok) expect(buildFixture(r.value, T).snapshot.room.phase).toBe('late');
	});
});

test("C-09: a served room's invite is the prototype's TV-2 at its typed address, fetched again in 10 minutes", async () => {
	const res = fixtureInvite(buildFixture(req({ at: 'theo' }), T).snapshot, T);
	const { data } = (await res.json()) as { data: { code: string; url: string; expiresAt: string } };
	expect(data).toEqual({ code: 'TV-2', url: 'http://encore.local/PINE42/tv', expiresAt: '2026-12-05T22:50:00.000Z' });
	expect(shownAddress(data.url)).toBe('encore.local/PINE42/tv');
});

test("C-09: with Screens locked, the served room's invite is the real route's 403 locked; the host still gets one", async () => {
	const locked = fixtureInvite(buildFixture(req({ at: 'theo', states: ['lock-all'] }), T).snapshot, T);
	expect(locked.status).toBe(403);
	expect(await locked.json()).toEqual({ ok: false, code: 'locked', retryable: false, detail: { host: 'alex' } });
	const mine = fixtureInvite(
		buildFixture(req({ at: 'theo', states: ['lock-all'], overrides: { host: 'me' } }), T).snapshot,
		T
	);
	expect(mine.status).toBe(200);
});
