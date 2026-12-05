// Builds a fixture room (D-32): a party.js moment from tests/fixtures/party, then each `?state=` name and override
// in order (01 §7.1). Pure apart from reading the fixture file; the route in fixture-route.ts holds the result.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	canRoom,
	ROOM_CONTROLS,
	type HostState,
	type LyricDoc,
	type MeView,
	type Person,
	type ReactionBurst,
	type RecapSong,
	type RoomSnapshot,
	type Screen,
	type Turn
} from '$lib/contract';
import { etaOf, myTonightOf, recapOf, type SungEntry } from '$lib/party/derive';
import { toRoomSettings, type RoomSettings } from '$lib/contract/settings';
import { DEFAULT_ROOM_SETTINGS, effectiveSongIntroMs } from '$lib/contract/core/settings';
import {
	extrasOverride,
	isMoment,
	isOverrideKey,
	isOverrideValue,
	isStateName,
	STATES,
	type Moment,
	type OverrideKey,
	type Overrides
} from './fixture-registry';
import type { FixtureTvFacts } from '$lib/server/fixture-tv';
import { TV_TIMINGS, tvLyricsUrl } from '$lib/server/tv/tv-snapshot';
import type { Phase } from '$lib/contract';
import type { EndedPage } from '$lib/server/fixture-fault';
import type { EndedState } from '$lib/contract/night';
import { buildChecks, forGuest } from '$lib/server/checks/build';

// shortcut: tests/fixtures/party (ENC-FND-004) carries a partial `room`; the loader passes it through as written
// until the snapshot's own D-items fill it in.
export type FixtureSnapshot = Omit<RoomSnapshot, 'room' | 'me'> & {
	room: Record<string, unknown> & { host: HostState | null; boxWarnings?: { id: string; key: string }[] };
	me: MeView | null;
};

export interface FixtureRequest {
	at: Moment;
	states: (keyof typeof STATES)[];
	overrides: Overrides;
}

export interface FixtureRoom {
	/** The moment the room was read from; its library and sung songs are the served lists' (fixture-library.ts), and
	 *  its songs' states the playlists' and crates' (fixture-lists.ts). */
	at: Moment;
	sungTonight: string[];
	snapshot: FixtureSnapshot;
	/** Cheer bursts per second the server generates for the run (TVS-40 `reactions=`). */
	reactionsPerSec: number;
	offline: boolean;
	/** `?state=loading` (S-04): a page's streamed `load` never settles while this room is served.
	 *  shortcut: no page streams its lists yet; the first one (G-05 Discover) reads this. */
	holdLoads: boolean;
	/** `savefail=1` (C-02 §2): the room's settings saves are refused while this room is served. */
	saveFails?: true;
	/** `?state=join-full` (S-11): the room's join preview says full and a join is refused (fixture-join.ts). */
	joinFull?: true;
	/** `?state=removed` (S-08): who took this phone out of the room, and the room's code. */
	removed?: { name: string; code: string };
	/** `?state=ended` and its variants (S-07): `/ended`'s load, as the night record would answer it. */
	ended?: EndedPage;
	/** What the TV is told beyond the room (T-01's `waiting` and `expired`), #2587. */
	tv: FixtureTvFacts;
	/** `?state=after-song` (G-24): the phone's song is done, and `/turn` opens its after-song. */
	afterSong?: true;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; field: string };

const FIXTURE_DIR = join('tests', 'fixtures', 'party');

/** Validates a request against the registry: an unknown moment, state or override value is refused, naming its field;
 *  an unknown override key is ignored. */
export function parseFixtureRequest(at: unknown, state: unknown, overrides: unknown): Parsed<FixtureRequest> {
	if (!isMoment(at)) return { ok: false, field: 'at' };
	if (state !== undefined && typeof state !== 'string') return { ok: false, field: 'state' };
	const states = state ? state.split(',').map((s) => s.trim()) : [];
	if (!states.every(isStateName)) return { ok: false, field: 'state' };
	// `joined` is arrive's alone: anywhere else Sam has joined already, so asking for it is a mistake.
	if (states.includes('joined') && at !== 'arrive') return { ok: false, field: 'state' };
	if (overrides !== undefined && (overrides === null || typeof overrides !== 'object' || Array.isArray(overrides)))
		return { ok: false, field: 'overrides' };
	const out: Overrides = {};
	for (const [key, value] of Object.entries((overrides ?? {}) as Record<string, unknown>)) {
		// D-47 (API-02): an override this registry doesn't know is ignored; a known one with a bad value is refused.
		if (!isOverrideKey(key)) continue;
		if (!isOverrideValue(key, value)) return { ok: false, field: key };
		(out as Record<OverrideKey, unknown>)[key] = value;
	}
	return { ok: true, value: { at, states: states as (keyof typeof STATES)[], overrides: out } };
}

/** The moment's songs sung so far, oldest first (party.js `sung`). */
const readSung = (at: Moment): SungEntry[] =>
	(JSON.parse(readFileSync(join(process.cwd(), FIXTURE_DIR, `${at}.json`), 'utf8')) as { sung: SungEntry[] }).sung;

/** C-08 (client/app.js `crFresh`, #3020): the living room TV, in sync, and the kitchen tablet 0.8 s behind on the
 *  Up next board (the prototype's `next`). */
const SCREENS: readonly Screen[] = [
	{
		id: 'tv',
		name: 'Living room TV',
		main: true,
		shows: 'all',
		sync: 'ok',
		status: 'ok',
		joinedAt: '2026-12-05T20:40:00.000Z'
	},
	{
		id: 'kit',
		name: 'Kitchen tablet',
		main: false,
		shows: 'board',
		sync: 'behind',
		behindSec: 0.8,
		status: 'ok',
		joinedAt: '2026-12-05T21:05:00.000Z'
	}
];

/** `hidden`: people who opted out of being named (OPEN-Q10), for the finale's recap. `joined`: at `arrive`, Sam has
 *  joined (the `joined` state). */
export function readMoment(at: Moment, hidden?: ReadonlySet<string>, joined = false): FixtureSnapshot {
	const file = JSON.parse(readFileSync(join(process.cwd(), FIXTURE_DIR, `${at}.json`), 'utf8')) as {
		snapshot: FixtureSnapshot;
		sung: SungEntry[];
	};
	const snapshot = file.snapshot;
	// The join screens at `arrive` (G-01 to G-04) are seen before joining, so nobody is "me" yet.
	if (at === 'arrive' && !joined) snapshot.me = null;
	// The wire always carries these; the moments' partial files don't (the (client) Now bar reads `checks` and the
	// settings, /turn reads `tonight`, C-01's area values read `screens`).
	snapshot.room.checks ??= [];
	snapshot.room.screens ??= SCREENS.map((s) => ({ ...s }));
	snapshot.room.settings ??= toRoomSettings(DEFAULT_ROOM_SETTINGS);
	if (snapshot.me) snapshot.me.tonight ??= [];
	// G-28's prototype asks for a duet at Theo's: `#who/islands` (01 §7.1).
	if (at === 'theo') addIslands(snapshot);
	// D-44 Song colours (#2558): Theo's song has a picture, so T-04's budget and paint checks run with the wash on.
	// No onsets or energy: the beat itself stays the room's hue, as a song with no record.
	if (at === 'theo' && snapshot.now)
		snapshot.now.beat = { bpm: null, onsetsMs: [], energy: [], palette: ['#7a2a8c', '#155e75', '#8a4b12'] };
	// T-11, T-12, G-24 and S-07 read the night's end totals, after Valerie (01 §7.1; the fixture holds the 9 so far).
	if (at === 'finale' && snapshot.now) {
		const here = snapshot.people.filter((p) => p.here).length;
		const sung = [...file.sung, lastSong(snapshot.songs as FixtureSong[], snapshot.now)];
		// party.js: Sam and Ruth are new this time.
		snapshot.recap = recapOf(sung, here, (ids) => ['sam', 'ruth'].filter((x) => ids.includes(x)), hidden);
		// D-17: your own songs from the same entries (S-07's "You sang Valerie").
		if (snapshot.me) snapshot.me.tonight = myTonightOf(sung, snapshot.me.singerId);
	}
	fillEta(snapshot);
	return snapshot;
}

/** D-25: the server gives each waiting turn its minutes to start, a later round's too (it has no place); the moments'
 *  files leave them null, so a phone read "0 min". Filled the same way, placed turns first and then the later rounds,
 *  with the song on stage where the prototype's moment holds it: 102 s from its end, or 120 s when it is yours
 *  (`client/data.js` `moment`). */
function fillEta(s: FixtureSnapshot): void {
	const left = s.now && (s.now.singer.singerId === s.me?.singerId ? 120 : 102);
	const waiting = (x: Turn) => !x.out && x.status !== 'failed';
	const order = {
		lineOrder: [
			...s.turns.filter((x) => x.place !== null).sort((a, b) => a.place! - b.place!),
			...s.turns.filter((x) => x.place === null && waiting(x)).sort((a, b) => a.round - b.round)
		].map((x) => x.id),
		turns: new Map(s.turns.map((x) => [x.id, x])),
		songs: new Map(s.songs.map((x) => [x.id, x])),
		now: s.now && left !== null ? { durationSec: s.now.durationSec, positionSec: s.now.durationSec - left } : null
	};
	order.lineOrder.forEach((id, i) => {
		const turn = order.turns.get(id)!;
		turn.etaMin ??= etaOf(order, i, effectiveSongIntroMs(DEFAULT_ROOM_SETTINGS));
	});
}

/** party.js's `islands`, the duet G-28's prototype references sing; no moment's line has it, so no file carries it. */
const ISLANDS = {
	id: 'islands',
	title: 'Islands in the Stream',
	artist: 'Dolly Parton & Kenny Rogers',
	year: 1983,
	durationSec: 250,
	state: 'ready',
	duet: true,
	signColour: 'orange',
	tags: []
} as unknown as RoomSnapshot['songs'][number];

/** The invite's turn, as `/duet/islands?invite=t-priya` names it. */
const INVITE_TURN = 't-priya';

function addIslands(s: FixtureSnapshot): void {
	if (!s.songs.some((x) => x.id === ISLANDS.id)) s.songs.push({ ...ISLANDS });
}

/** G-28 `invite` (party.js `makeInvite`): Priya's Islands in the Stream goes in right after this phone's next turn
 *  (4th at Theo's), asking this phone to sing it with her, for 2 minutes. */
function addInvite(s: FixtureSnapshot, nowMs: number): void {
	const me = s.me?.singerId;
	if (!me || s.turns.some((x) => x.id === INVITE_TURN)) return;
	addIslands(s);
	const mine = s.turns.findIndex((x) => x.mine);
	const at = Math.min(s.turns.length, Math.max(mine + 1, 1));
	const place = (s.turns[at - 1]?.place ?? 0) + 1;
	for (const x of s.turns.slice(at)) if (x.place !== null) x.place += 1;
	s.turns.splice(at, 0, {
		id: INVITE_TURN,
		singer: { singerId: 'priya' },
		partner: null,
		duet: { state: 'invited', to: me, expiresAt: new Date(nowMs + 2 * 60_000).toISOString() },
		songId: ISLANDS.id,
		status: 'queued',
		place,
		etaMin: 12,
		mine: false,
		keyShift: 0,
		guideLevel: 0.35,
		ready: false,
		retries: 0,
		out: false,
		round: 1
	} satisfies Turn);
}

/** party.js's songs G-20's Mine seeds (`app.js` `#now/songs`), as `scripts/fixtures-from-party.mjs` writes a song. */
const MINE_SEED = [
	{ id: 'total-eclipse', title: 'Total Eclipse of the Heart', artist: 'Bonnie Tyler', year: 1983, durationSec: 335 },
	{ id: 'superstition', title: 'Superstition', artist: 'Stevie Wonder', year: 1972, durationSec: 266 },
	{ id: 'zombie', title: 'Zombie', artist: 'The Cranberries', year: 1994, durationSec: 306 }
] as const;
const MINE_SEED_LOOK = {
	'total-eclipse': { state: 'ready', signColour: 'pink', status: 'queued' },
	// The prototype adds it quietly, and it is ready 400 ms later (`addPick`), so its frame reads "In 2 rounds".
	superstition: { state: 'ready', signColour: 'lilac', status: 'queued' },
	zombie: { state: 'prep', signColour: 'pink', status: 'failed' }
} as const;

/** The phone's first pick when a moment has none (`app.js` `#now/songs` adds Valerie first), as theo.json has it. */
const MINE_FIRST = {
	id: 'valerie',
	title: 'Valerie',
	artist: 'Amy Winehouse',
	year: 2007,
	durationSec: 233,
	state: 'ready',
	duet: false,
	hasGuide: false,
	signColour: 'orange'
} as const satisfies FixtureSong;

/** G-20 `mine-seed`: after this phone's first pick, its three more in later rounds, which have no place (D-25), only
 *  their minutes; Zombie couldn't be got ready (party.js `FAILS`). With no pick yet (G-05 at `arrive`), Valerie goes
 *  in first, at the end of the line, as the prototype adds it. */
function seedMine(s: FixtureSnapshot): void {
	const me = s.me?.singerId;
	if (!me) return;
	if (!s.turns.some((x) => x.mine)) {
		if (!s.songs.some((x) => x.id === MINE_FIRST.id)) s.songs.push({ ...MINE_FIRST });
		s.turns.push({
			id: `turn-${me}-${MINE_FIRST.id}`,
			singer: { singerId: me },
			partner: null,
			duet: null,
			songId: MINE_FIRST.id,
			status: 'queued',
			place: Math.max(0, ...s.turns.map((x) => x.place ?? 0)) + 1,
			etaMin: null,
			mine: true,
			keyShift: 0,
			guideLevel: 0.35,
			ready: false,
			retries: 0,
			out: false,
			round: 1
		} satisfies Turn);
	}
	MINE_SEED.forEach((song, i) => {
		const look = MINE_SEED_LOOK[song.id];
		const row = {
			...song,
			state: look.state,
			duet: false,
			hasGuide: false,
			signColour: look.signColour
		} satisfies FixtureSong;
		if (!s.songs.some((x) => x.id === song.id)) s.songs.push(row);
		s.turns.push({
			id: `turn-${me}-${song.id}`,
			singer: { singerId: me },
			partner: null,
			duet: null,
			songId: song.id,
			status: look.status,
			place: null,
			etaMin: null,
			mine: true,
			keyShift: 0,
			guideLevel: 0.35,
			ready: false,
			retries: 0,
			out: false,
			round: (i + 2) as Turn['round']
		} satisfies Turn);
	});
	fillEta(s);
}

/** How many people cheered Valerie by its end: party.js `finale.now.cheers`. */
const FINALE_LAST_SONG_CHEERS = 7;

/** The fixture's songs carry party.js's sign colour, which the wire Song does not have yet (D-36). */
type FixtureSong = RoomSnapshot['songs'][number] & { signColour: RecapSong['signColour'] };

/** party.js `recap('finale', now)`: the song on stage as sung, added to the moment's songs before the one `recapOf()`. */
function lastSong(songs: FixtureSong[], now: NonNullable<FixtureSnapshot['now']>): SungEntry {
	const s = songs.find((x) => x.id === now.songId)!;
	return {
		turnId: now.turnId,
		songId: now.songId,
		song: { id: s.id, title: s.title, artist: s.artist, signColour: s.signColour },
		singer: now.singer,
		partner: now.partner,
		cheers: FINALE_LAST_SONG_CHEERS
	};
}

/** party.js's invented lyric lines (not from any song), the prototype's T-04 lyrics. */
const LYRICS = [
	'Every light in the room is on you now',
	'Hold the note and let the whole room in',
	'Sing it loud, the sofa knows the words',
	'One more chorus, then you take a bow',
	'Turn it up, the neighbours want this too',
	'Here comes the big bit, breathe in deep',
	'Every voice is singing back to you',
	'Last line, land it, and the room goes up'
];
/** Each fixture line is sung over this long, with this gap before the next. */
const LINE_MS = 4_000;
const GAP_MS = 500;

/** T-04: the fixture turn's `LyricDoc` (D-47), the prototype's lines over the whole song, one every 4.5 s, each
 *  word an even share of its line; a duet's lines take party.js's parts in order (R4C-02). */
export function fixtureLyricDoc(now: { songId: string; durationSec: number; partner: unknown }): LyricDoc {
	const parts = ['a', 'b', 'both'] as const;
	const lines: LyricDoc['lines'] = [];
	for (let i = 0, at = 0; at + LINE_MS <= now.durationSec * 1000; i++, at += LINE_MS + GAP_MS) {
		const text = LYRICS[i % LYRICS.length]!;
		const words = text.split(' ');
		const step = LINE_MS / words.length;
		lines.push({
			startMs: at,
			endMs: at + LINE_MS,
			text,
			words: words.map((w, k) => ({ startMs: at + k * step, endMs: at + (k + 1) * step - 50, text: w })),
			part: now.partner ? parts[i % parts.length]! : null
		});
	}
	return { songId: now.songId, version: 1, lines };
}

/** C-10 People's room, as the prototype draws it at every moment: its own Room settings data (`crFresh().ppl`, app.js
 *  1409-1410), not party.js, which knows no join times or song counts. Ruth's phone has been quiet 12 min (#2839). */
const C10_PEOPLE: Record<string, { joined: string; sung: number; awayMin?: number }> = {
	alex: { joined: '20:41', sung: 3 },
	sam: { joined: '22:02', sung: 0 },
	theo: { joined: '20:55', sung: 2 },
	jo: { joined: '21:02', sung: 1 },
	priya: { joined: '21:10', sung: 2 },
	mina: { joined: '21:31', sung: 0 },
	kai: { joined: '21:48', sung: 1 },
	ruth: { joined: '20:58', sung: 1, awayMin: 12 }
};

/** At Packed, Ruth has a turn in the line, which party.js draws as here everywhere else, so she stays here; the
 *  prototype's C-10 doesn't list Packed's newcomers, so they join after its eight and list below them. */
function peopleAsC10(s: FixtureSnapshot, nowMs: number, away: boolean): void {
	// Packed's newcomers, a minute apart from 21:50.
	let late = Date.parse('2026-12-05T21:50:00.000Z');
	for (const p of s.people) {
		const c = C10_PEOPLE[p.singerId];
		if (!c) {
			p.joinedAt = new Date(late).toISOString();
			late += 60_000;
			continue;
		}
		p.joinedAt = `2026-12-05T${c.joined}:00.000Z`;
		p.sungTonight = c.sung;
		// Half a minute more, so the whole minutes a screen floors to still read `awayMin` after the load.
		if (away && c.awayMin)
			Object.assign(p, { away: true, awaySince: new Date(nowMs - c.awayMin * 60_000 - 30_000).toISOString() });
	}
}

export function buildFixture(req: FixtureRequest, nowMs: number): FixtureRoom {
	// T-12/private: Priya chose not to be named, so the finale counts her and names nobody in her songs.
	const read = (m: Moment) =>
		readMoment(m, req.states.includes('T-12/private') ? new Set(['priya']) : undefined, req.states.includes('joined'));
	let at = req.at;
	let snapshot = read(at);
	// T-04/duet (tv.js `show`): a moment on a solo, but no crowd, is the duet moment's night (`useMoment('duet')`).
	if (req.states.includes('T-04/duet') && !snapshot.now?.partner && !CROWD.test(at)) snapshot = read((at = 'duet'));
	const room: FixtureRoom = {
		at,
		sungTonight: readSung(at).map((s) => s.songId),
		snapshot,
		reactionsPerSec: 0,
		offline: false,
		holdLoads: false,
		tv: {}
	};
	const s = room.snapshot;
	// The prototype with no `?at=` is `arrive` with Sam joined (its C-10 and C-11 too, Ruth away).
	const joinedArrive = at === 'arrive' && !!s.me;
	if (at === 'theo' || at === 'packed' || joinedArrive) peopleAsC10(s, nowMs, at !== 'packed');
	const tvPaused = req.states.some((n) => n === 'T-04/paused' || n === 'T-06/paused');
	// A TV paused frame at a moment with nobody on stage (`late`) borrows Theo's song, as tv.js does.
	if (tvPaused && !s.now) borrowTheosSong(s, nowMs);
	// T-04: the song on stage plays on from now on the TV.
	if (s.now) room.tv.loadedAt = nowMs;
	// #3028: a night under way has done its checks (sound heard, phones joining, songs made), as the prototype's moments
	// have; the files carry none. A first-run state sets its own after this.
	if (s.room.started !== false && !(s.room.checks as unknown[]).length) s.room.checks = roomChecks(nowMs, true, true);
	for (const name of req.states) applyState(s, STATES[name], nowMs);
	for (const name of req.states) applyTvState(room, STATES[name], nowMs, at);
	// The TV's paused frames name tv.js's band actor; the phone's `paused` keeps app.js's (the host, else Alex).
	if (tvPaused && s.now?.state === 'paused') s.now.pausedBy = bandActor(s) ?? s.now.pausedBy;
	// G-24: the singer's phone reads the words the door serves the TV (`fixtureLyricDoc`), unless the song has none.
	if (s.now && room.tv.lyrics !== false) s.now.lyricsUrl = tvLyricsUrl(s.now.turnId);
	// Not a change to the room: party data is always there after the snapshot (S-04 §7), only HTTP lists wait.
	if (req.states.some((n) => STATES[n] === 'loading')) room.holdLoads = true;
	if (req.states.some((n) => STATES[n].startsWith('after-song'))) room.afterSong = true;
	if (req.states.includes('join-full')) room.joinFull = true;
	const o = req.overrides;
	if (o.phase) s.room.phase = o.phase;
	if (o.people) setPeople(s, Number(o.people));
	if (o.names) setNames(s, NAME_SETS[o.names]);
	if (o.line) setLine(s, Number(o.line));
	// A state's locks and invite stay with whoever `host=` names (C-23: `?state=lock-all&host=me`).
	const kept = s.room.host && { locks: s.room.host.locks, all: s.room.host.all, invite: s.room.host.invite };
	// C-22 "taken": the prototype's Alex holds its preset locks (app.js `PRESET.some`).
	const preset = o.host === 'alex' && req.states.includes('take-host') ? ALEX_PRESET : undefined;
	if (o.host)
		setHost(s, o.host === 'none' ? null : o.host === 'me' ? (s.me?.singerId ?? null) : 'alex', nowMs, kept ?? preset);
	if (o.maker) holdMaker(s);
	// The server's own form for a box warning: the check's id under its key (checks/build.ts `boxWarnings`).
	if (o.storage) addWarning(s, { id: 'space', key: 'storage' });
	if (o.offline) room.offline = true;
	if (o.savefail) room.saveFails = true;
	// D-47: what this screen is (T-13 board, T-14 words), whatever the room's scene.
	if (o.role) room.tv.role = o.role;
	// D-48 (AR-49): the extras this fixture's TV renders; a fixture build on loopback only, never the box's switches.
	if (o.extras) room.tv.extras = extrasOverride(o.extras) ?? undefined;
	// D-44: Behind the lyrics for this fixture room, the TV's and the phones' (the room's own settings, D-32).
	if (o.behind) s.room.settings = { ...(s.room.settings ?? toRoomSettings(DEFAULT_ROOM_SETTINGS)), tvBehind: o.behind };
	// T-15: this screen shut out; taken out by the host, else Sam (party.js `T-15`); or one over the prototype's cap of
	// 3 screens, whatever the box's `ENCORE_MAX_SCREENS` (T-15 §3: the prototype's "3" is its story data).
	if (o.screen) {
		const by = s.room.host?.by.singerId ?? (s.people.some((p) => p.singerId === 'sam') ? 'sam' : s.people[0]?.singerId);
		room.tv.shutOut = {
			status: o.screen,
			...(o.screen === 'removed' && by && { removedBy: { singerId: by } }),
			...(o.screen === 'too-many' && { limit: FIXTURE_SCREEN_CAP })
		};
	}
	if (o.reactions) {
		room.reactionsPerSec = Number(o.reactions);
		s.cheers.recent = reactionBursts(s, room.reactionsPerSec, nowMs).slice(-8);
	}
	if (req.states.some((n) => STATES[n] === 'removed')) room.removed = removedBy(s);
	const ended = s.room.ended as EndedState | undefined;
	// T-12's `card=k`: the night ended k − 1 cards and half a second ago, so the reel shows card k (TV_TIMINGS).
	if (o.card && ended) {
		const at = nowMs - (Number(o.card) - 1) * TV_TIMINGS.reelCardMs - 500;
		Object.assign(ended, { at: new Date(at).toISOString(), undoUntil: new Date(at + 60_000).toISOString() });
	}
	if (ended) room.ended = endedPage(s, ended);
	return room;
}

/** S-07: the fixture's ended night as `GET /api/room/ended` reads it for this phone (D-39 `EndedView`). */
function endedPage(s: FixtureSnapshot, ended: EndedState): EndedPage {
	const first = (id: string | undefined) => s.people.find((p) => p.singerId === id)?.firstName ?? '';
	return {
		ended: {
			nightId: 'fixture',
			...ended,
			byMe: ended.by.singerId === s.me?.singerId,
			byFirstName: first(ended.by.singerId),
			recap: s.recap,
			tonight: s.me?.tonight ?? [],
			kept: s.me?.kept ?? false
		},
		meName: first(s.me?.singerId) || null
	};
}

/** H-03 §2 (`app.js` `#control/first`): the party not started, the checks as the server builds them from facts where
 *  Phones can join (no address phones reach) and Making new songs (no karaoke maker) are ready or not. */
function firstRun(s: FixtureSnapshot, nowMs: number, joinReady: boolean, makeReady: boolean): void {
	// Before the party (`enterPreParty`): nothing on stage, only your own songs waiting, only you here.
	const me = s.me?.singerId;
	s.room.started = false;
	s.now = null;
	s.turns = s.turns.filter((turn) => turn.singer.singerId === me);
	for (const p of s.people) p.here = p.singerId === me;
	s.room.checks = roomChecks(nowMs, joinReady, makeReady);
}

/** The room's checks as the server builds them from its facts: the TV connected, sound heard, and Phones can join
 *  and Making new songs ready or not. */
function roomChecks(nowMs: number, joinReady: boolean, makeReady: boolean): ReturnType<typeof forGuest> {
	const maker = { capabilities: ['fetch:ytdlp'], notes: [] };
	const checks = buildChecks(
		{
			now: nowMs,
			tvName: 'Living room TV',
			tvAudio: 'ok',
			sound: 'heard',
			joinAddress: joinReady ? 'encore.local' : null,
			joinHttps: true,
			workers: makeReady ? [maker] : [],
			canMake: makeReady,
			typicalMinutes: 2,
			recheckAt: null,
			space: { freeBytes: 41e9, songs: 400 },
			lastPlayed: { title: 'Valerie' },
			adminName: 'Ruth'
		},
		new Map()
	);
	return forGuest(checks);
}

/** S-08 §2: the prototype's remover is the host, else Alex. */
function removedBy(s: FixtureSnapshot): { name: string; code: string } {
	const by = s.room.host?.by.singerId ?? 'alex';
	return { name: s.people.find((p) => p.singerId === by)?.firstName ?? 'Alex', code: String(s.room.code) };
}

/** T-05's song is party.js's failing one (tv.js `failE()`, `failures[0]`: Kai's Livin' on a Prayer) when Kai is here,
 *  else the first solo turn in line, else the first one here with Kai's song (#2889). */
function failingTurn(s: FixtureSnapshot): { turnId: string; singer: { singerId: string }; songId: string } {
	const song = 'livin-prayer';
	const here = s.people.filter((p) => p.here).map((p) => p.singerId);
	const kai = s.turns.find((t) => t.singer.singerId === 'kai' && t.songId === song);
	if (here.includes('kai'))
		return { turnId: kai?.id ?? 'turn-kai-livin-prayer', singer: { singerId: 'kai' }, songId: song };
	const solo = s.turns.filter((t) => t.place != null && !t.partner).sort((a, b) => (a.place ?? 0) - (b.place ?? 0))[0];
	if (solo) return { turnId: solo.id, singer: solo.singer, songId: solo.songId };
	const who = here[0] ?? 'sam';
	return { turnId: `turn-${who}-${song}`, singer: { singerId: who }, songId: song };
}

function applyState(s: FixtureSnapshot, name: (typeof STATES)[keyof typeof STATES], nowMs: number): void {
	if (name === 'first') firstRun(s, nowMs, false, false);
	if (name === 'first-soft') firstRun(s, nowMs, true, false);
	if (name === 'first-ready') firstRun(s, nowMs, true, true);
	if (name === 'paused' && s.now) Object.assign(s.now, { state: 'paused', pausedBy: { singerId: 'alex' } });
	if (name === 'idle') {
		s.now = null;
		s.turns = [];
	}
	if (name === 'lock-all') setHost(s, 'alex', nowMs, { locks: [...ROOM_CONTROLS], all: true });
	if (name === 'ended' || name === 'ended-kept' || name === 'ended-by-me') {
		const by = name === 'ended-by-me' && s.me ? s.me.singerId : (s.room.host?.by.singerId ?? 'alex');
		s.room.ended = {
			at: new Date(nowMs).toISOString(),
			undoUntil: new Date(nowMs + 60_000).toISOString(),
			by: { singerId: by }
		};
		if (name === 'ended-kept' && s.me) s.me.kept = true;
	}
	if ((name === 'kept' || name === 'confirm-logout' || name === 'confirm-delhist') && s.me) s.me.kept = true;
	if (name === 'youre-up') myTurnOnStage(s, nowMs, null);
	if (name === 'youre-up-duet') myTurnOnStage(s, nowMs, 'priya');
	if (name === 'singing') myTurnOnStage(s, nowMs, null, true);
	if (name === 'failed' || name === 'failed-has-next' || name === 'failed-yielded') mySongFailed(s, name, nowMs);
	if (name === 'after-song' || name === 'after-song-none') mySongDone(s, name === 'after-song');
	const mine = s.turns.filter((x) => x.mine && x.singer.singerId === s.me?.singerId);
	if ((name === 'waiting-duet' || name === 'deck-duet') && mine[0])
		Object.assign(mine[0], { partner: { singerId: 'priya' }, duet: { state: 'joined' } });
	if (name === 'deck-ready' && mine[0]) mine[0].ready = true;
	if (name === 'deck-open' && mine[0]) Object.assign(mine[0], { partner: null, duet: { state: 'open' } });
	if (name === 'out-of-line') for (const x of mine) Object.assign(x, { out: true, place: null, etaMin: null });
	if (name === 'invite') addInvite(s, nowMs);
	// C-10 §5 Only you (party.js `#people/empty`: here is just me, nobody away). C-10's alone: the turns are untouched.
	if (name === 'people-empty') s.people = s.people.filter((p) => p.singerId === s.me?.singerId);
	if (name === 'mine-seed') seedMine(s);
	if (name === 'partner-missing') {
		myTurnOnStage(s, nowMs, 'priya');
		const p = s.people.find((x) => x.singerId === 'priya');
		if (p) Object.assign(p, { away: true, awaySince: new Date(nowMs - 60_000).toISOString() });
	}
	if (name === 'handover-pending') {
		const h = s.room.host;
		const invite = {
			id: 'fx-invite',
			to: { singerId: 'priya' },
			expiresAt: new Date(nowMs + 2 * 60_000).toISOString()
		};
		setHost(s, h?.by.singerId ?? 'alex', nowMs, { locks: h?.locks ?? [], all: h?.all ?? false, invite });
	}
	if ((name === 'become-host' || name === 'become-host-expired') && s.me) {
		const from = s.room.host?.by.singerId ?? 'alex';
		if (!s.room.host) setHost(s, from, nowMs, ALEX_PRESET);
		const left = name === 'become-host' ? 2 * 60_000 : -1_000;
		s.me.hostInvite = {
			id: 'fx-become-host',
			from: { singerId: from },
			expiresAt: new Date(nowMs + left).toISOString()
		};
	}
}

/** G-24: the phone's first turn in the line takes the stage in its intro (or `singing`, a minute in), the song before
 *  it gone; with `partner`, a joined duet. A moment with no turn of the phone's is left as it is. */
function myTurnOnStage(s: FixtureSnapshot, nowMs: number, partner: string | null, singing = false): void {
	const me = s.me?.singerId;
	const t = s.turns.find((x) => x.mine && x.singer.singerId === me);
	if (!t) return;
	const song = s.songs.find((x) => x.id === t.songId);
	const at = new Date(nowMs).toISOString();
	s.now = {
		turnId: t.id,
		singer: t.singer,
		partner: partner ? { singerId: partner } : null,
		songId: t.songId,
		state: singing ? 'playing' : 'intro',
		startedAt: singing ? new Date(nowMs - 60_000).toISOString() : null,
		positionSec: singing ? 60 : 0,
		positionAt: at,
		durationSec: song?.durationSec ?? 0,
		keyShift: t.keyShift,
		guideLevel: t.guideLevel,
		lyricsUrl: null,
		canKey: true
	};
	s.turns = s.turns.filter((x) => x.id !== t.id);
}

/** G-25: the phone's first turn failed. On stage (`now.state: 'failed'`), with `-has-next` another turn of its with a
 *  ready song (Jolene) at the end of the line; `-yielded`, the turn waits first in the line as `picking` (D-11). */
function mySongFailed(s: FixtureSnapshot, name: 'failed' | 'failed-has-next' | 'failed-yielded', nowMs: number): void {
	const me = s.me?.singerId;
	const t = s.turns.find((x) => x.mine && x.singer.singerId === me);
	if (!me || !t) return;
	if (name === 'failed-yielded') {
		t.status = 'picking';
		s.turns = [t, ...s.turns.filter((x) => x !== t)];
		return;
	}
	myTurnOnStage(s, nowMs, null);
	if (s.now) s.now.state = 'failed';
	if (name === 'failed-has-next')
		s.turns.push({ ...t, id: 'turn-sam-jolene', songId: 'jolene', place: s.turns.length + 1, status: 'queued' });
}

/** G-24 after-song: the phone's song on stage (else its first turn in the line) is sung and gone, newest in its
 *  `tonight` (D-17). Cheered: the people here who aren't singing, at most party.js's 7, the two newest named; else none. */
function mySongDone(s: FixtureSnapshot, cheered: boolean): void {
	const me = s.me;
	if (!me) return;
	const onStage = s.now?.singer.singerId === me.singerId;
	const turn = onStage ? null : s.turns.find((x) => x.mine && x.singer.singerId === me.singerId);
	const songId = onStage ? s.now?.songId : turn?.songId;
	const song = (s.songs as FixtureSong[]).find((x) => x.id === songId);
	if (!song || (!onStage && !turn)) return;
	if (onStage) s.now = null;
	else s.turns = s.turns.filter((x) => x !== turn);
	const crowd = s.people.filter((p) => p.here && p.singerId !== me.singerId);
	const people = cheered ? Math.min(FINALE_LAST_SONG_CHEERS, crowd.length) : 0;
	s.cheers = { people, cheering: crowd.slice(0, Math.min(2, people)).map((p) => p.firstName), recent: [] };
	// `tonight` is newest first (D-17), as the server sends it: /turn's cold after-song reads `tonight[0]`.
	me.tonight = [
		{
			songId: song.id,
			song: { id: song.id, title: song.title, artist: song.artist, signColour: song.signColour },
			cheers: people
		},
		...me.tonight.filter((e) => e.songId !== song.id)
	];
}

/** A phone with a turn queued or on stage (AR-31's `hasTurn`), as this fixture room has it. */
export const fixtureMeHasTurn = (s: FixtureSnapshot): boolean => {
	const me = s.me?.singerId;
	if (!me) return false;
	const onStage = s.now && (s.now.singer.singerId === me || s.now.partner?.singerId === me);
	return !!onStage || s.turns.some((x) => x.mine);
};

/** T-01's code after a rotation (D-19), in the room code's form. */
export const ROTATED_CODE = 'REED17';
/** T-01's Code expired: the code that ran out, the prototype's (party.js `box.oldCodeShown`, "FERN 17"). */
export const EXPIRED_CODE = 'FERN17';
/** T-15's Too many: the prototype's screen cap (tv.js), which the fixture's shut-out screen is one over. */
const FIXTURE_SCREEN_CAP = 3;

/** The TV screens' states (T-01 #2587, T-02, T-03, T-05), each the room or the TV facts that make it. */
function applyTvState(room: FixtureRoom, name: (typeof STATES)[keyof typeof STATES], nowMs: number, at: Moment): void {
	const s = room.snapshot;
	// T-01 is the room before its first song (T-01 §1, scene `attract`: not started; §5 "nothing playing"), in every
	// one of its states, so the moment's song leaves the stage (#2959).
	if (name === 'T-01' || (typeof name === 'string' && name.startsWith('T-01/'))) {
		s.room.started = false;
		s.now = null;
	}
	if (name === 'T-11') {
		// Between songs in a started room, the night so far was just asked for: its card holds for the server's 10 s,
		// over the moment's own recap (D-17).
		s.room.started = true;
		s.now = null;
		if (!s.people.some((p) => p.here)) setPeople(s, 1);
		room.tv.hold = { kind: 'so-far', endsAt: nowMs + TV_TIMINGS.soFarMs };
	}
	if (name === 'T-01/joined') addNewcomer(s, nowMs);
	if (name === 'T-01/waiting') room.tv.boxReady = false;
	if (name === 'T-08') {
		// Nothing on stage: the server refuses a test over a song (D-13).
		s.now = null;
		room.tv.testing = true;
	}
	if (name === 'T-01/expired') {
		// The prototype's expired code (party.js `box.oldCodeShown`) is struck, and the room has a fresh one (D-19).
		room.tv.previousCode = EXPIRED_CODE;
		s.room.code = ROTATED_CODE;
	}
	if (name === 'T-01/full') {
		setPeople(s, Number(s.room.cap));
		for (const p of s.people) p.here = true;
	}
	if (typeof name === 'string' && name.startsWith('T-02')) betweenSongs(room, name, nowMs, at);
	if (typeof name === 'string' && name.startsWith('T-03')) introOnStage(room, name, nowMs, at);
	const phase = PHASE_STATES[name as keyof typeof PHASE_STATES];
	if (phase) {
		// Between songs in a started room, the phase just switched: the server's card holds for its 8 s (D-21, D-22).
		const from = s.room.phase as Phase;
		s.room.phase = phase;
		s.room.started = true;
		s.now = null;
		if (!s.people.some((p) => p.here)) setPeople(s, 1);
		room.tv.hold = { kind: 'phase', endsAt: nowMs + TV_TIMINGS.phaseMs, from, to: phase };
	}
	if ((name === 'T-05' || name === 'T-05/error') && s.now) {
		// The song on stage is still being made: found, its vocals coming out (or failed), its lyrics next.
		s.now = { ...s.now, ...failingTurn(s), partner: null };
		const id = s.now.songId;
		s.songs = s.songs.map((x) => (x.id === id ? { ...x, state: 'prep' } : x));
		room.tv.making = {
			steps:
				name === 'T-05'
					? [
							{ job: 'fetch', name: 'Found the song', state: 'done' },
							{ job: 'stems', name: 'Taking out the vocals', state: 'working' },
							{ job: 'align', name: 'Timing the lyrics', state: 'next' }
						]
					: [
							{ job: 'fetch', name: 'Found the song', state: 'done' },
							{ job: 'stems', name: 'Taking out the vocals', state: 'failed' }
						],
			usuallyMin: 2
		};
	}
	if (name === 'T-10' || name === 'T-10/long') featuredCard(room, name === 'T-10/long', nowMs);
	// T-04's states show who sings next all song, as the prototype's frames do; real rooms keep D-44's "near the end"
	// default (#2890).
	if (T04_STATES.has(name)) (s.room.settings as RoomSettings).tvOnScreen.next = 'always';
	// T-04: 15 s left, so Next up has turned to Get ready; and a song with no lyrics.
	if (name === 'T-04/soon' && s.now) s.now.positionSec = Math.max(0, s.now.durationSec - 15);
	if (name === 'T-04/nolyrics') room.tv.lyrics = false;
	if (name === 'T-04/duet' && s.now && !s.now.partner) crowdDuet(s);
	// A cheer wave: twelve bursts in its one second (tv.js `cheerWave(12)`), the newest 8 as the wire sends them.
	if (name === 'T-04/wave') s.cheers.recent = reactionBursts(s, 12, nowMs).slice(-8);
	if (name === 'T-04/instrumental' && s.now) s.now.state = 'instrumental';
	if (name === 'T-12' || name === 'T-12/end' || name === 'T-12/private') {
		// The night's end is the reel's start (D-23): now, or ten minutes ago, past every card.
		const at = name === 'T-12' ? nowMs : nowMs - 600_000;
		const by = s.room.host?.by.singerId ?? 'alex';
		s.room.ended = {
			at: new Date(at).toISOString(),
			undoUntil: new Date(at + 60_000).toISOString(),
			by: { singerId: by }
		};
	}
	if (name === 'T-06/skipped' || name === 'T-06/failed') bandOverLobby(room, name === 'T-06/failed', nowMs);
	if (name === 'T-04/key-up' && s.now) s.now.keyShift = 2;
	// T-04: a top-mode notice mid-song, the host locking the room, for its 5 s from the load.
	if (name === 'T-04/notice') {
		const at = new Date(nowMs).toISOString();
		const expiresAt = new Date(nowMs + TV_TIMINGS.noticeMs).toISOString();
		const by = s.room.host?.by ?? { singerId: 'alex' };
		room.tv.notices = [{ id: 'fx-notice', key: 'notice.lock', by, what: 'all', at, expiresAt }];
	}
}

/** tv.js `show()`: a song stage with nobody singing (`#T-06/paused` at `?at=late`) borrows Theo's Mr Brightside, as
 *  T-04 always has. A moment without that song keeps its empty stage. */
function borrowTheosSong(s: FixtureSnapshot, nowMs: number): void {
	const song = s.songs.find((x) => x.id === 'mr-brightside');
	if (!song) return;
	const at = new Date(nowMs).toISOString();
	s.now = {
		turnId: 'turn-theo-mr-brightside',
		singer: { singerId: 'theo' },
		partner: null,
		songId: song.id,
		state: 'playing',
		startedAt: at,
		positionSec: 0,
		positionAt: at,
		durationSec: song.durationSec,
		keyShift: 0,
		guideLevel: 0.35,
		lyricsUrl: null,
		canKey: true
	};
}

/** Who a T-06 band names (tv.js `actor(st.bandBy)`, `bandBy: 'sam'`, R4C-11): Sam when he is here, else the newest
 *  person here who isn't on stage or next, else the first one here (#2909). */
function bandActor(s: FixtureSnapshot): { singerId: string } | undefined {
	const here = s.people.filter((p) => p.here).map((p) => p.singerId);
	if (here.includes('sam')) return { singerId: 'sam' };
	const next = s.turns.filter((t) => t.place !== null).sort((a, b) => a.place! - b.place!)[0];
	const busy = [s.now?.singer, s.now?.partner, next?.singer, next?.partner].map((x) => x?.singerId);
	const id = here.filter((x) => !busy.includes(x)).at(-1) ?? here[0];
	return id ? { singerId: id } : undefined;
}

/** T-06's timed bands over T-02 (#2115): the song on stage just ended, skipped by someone here (`bandActor`, read
 *  while it was still on stage) or because it couldn't play (D-11: party.js's failing turn, as T-05's, naming its
 *  singer), so the TV is sent that notice for its 5 s. */
function bandOverLobby(room: FixtureRoom, failed: boolean, nowMs: number): void {
	const s = room.snapshot;
	if (failed && s.now) s.now = { ...s.now, ...failingTurn(s), partner: null };
	const by = failed ? s.now?.singer : bandActor(s);
	betweenSongs(room, 'T-02', nowMs);
	if (room.tv.last) room.tv.last.skipped = true;
	if (!by) return;
	const at = new Date(nowMs).toISOString();
	const expiresAt = new Date(nowMs + TV_TIMINGS.bandMs).toISOString();
	room.tv.notices = [{ id: 'fx-band', key: failed ? 'fail.tv' : 'notice.skip', by, at, expiresAt }];
}

const PHASE_STATES = { 'T-09/warmup': 'warmup', 'T-09/peak': 'peak', 'T-09/late': 'late' } as const;

/** The song stage's states (T-04, its paused frame, no lyrics, a key move, a room notice, a duet, a cheer wave, an
 *  instrumental stretch, a slow network). `T-04/soon` keeps the default: its last 20 s show Next up under "near the
 *  end" too, so it checks that mode. */
const T04_STATES: ReadonlySet<string> = new Set([
	'T-04',
	'paused',
	'T-04/nolyrics',
	'T-04/key-up',
	'T-04/notice',
	'T-04/duet',
	'T-04/wave',
	'T-04/instrumental',
	'T-04/slow'
]);

const CROWD = /^crowd\d+$/;

/** T-04/duet at a crowd (tv.js `CROWD_DUET`): Bartholomew sings his song in the line with Anne-Marie, so it leaves
 *  the line. A crowd without both of them keeps its stage. */
function crowdDuet(s: FixtureSnapshot): void {
	const turn = s.turns.find((t) => t.singer.singerId === 'bart' && !t.partner);
	if (!s.now || !turn || !s.people.some((p) => p.singerId === 'anne')) return;
	const song = s.songs.find((x) => x.id === turn.songId);
	s.now = {
		...s.now,
		turnId: turn.id,
		singer: turn.singer,
		partner: { singerId: 'anne' },
		songId: turn.songId,
		durationSec: song?.durationSec ?? s.now.durationSec
	};
	s.turns = s.turns.filter((t) => t !== turn);
}

/** party.js's Belters crate, its first three songs, as `scripts/fixtures-from-party.mjs` writes a song: what tv.js's
 *  T-10 shows at every moment, ready (#2910). */
const BELTERS: readonly FixtureSong[] = [
	{ id: 'total-eclipse', title: 'Total Eclipse of the Heart', artist: 'Bonnie Tyler', year: 1983, durationSec: 335 },
	{ id: 'survive', title: 'I Will Survive', artist: 'Gloria Gaynor', year: 1978, durationSec: 198 },
	{ id: 'rolling-deep', title: 'Rolling in the Deep', artist: 'Adele', year: 2010, durationSec: 228 }
].map((x, i) => ({
	...x,
	state: 'ready',
	duet: false,
	hasGuide: false,
	signColour: (['pink', 'lilac', 'orange'] as const)[i]!
}));

/** T-10's states (#2120): between songs, a crate was just featured, picked by Alex when Alex is here (party.js
 *  `crates`), so its card holds for the server's 10 s (D-09, D-21). `long` names it at the 24-character cap. */
function featuredCard(room: FixtureRoom, long: boolean, nowMs: number): void {
	const s = room.snapshot;
	s.room.started = true;
	s.now = null;
	if (!s.people.some((p) => p.here)) setPeople(s, 1);
	for (const song of BELTERS) if (!s.songs.some((x) => x.id === song.id)) s.songs.push({ ...song });
	const songs = BELTERS.map((song) => s.songs.find((x) => x.id === song.id)!);
	const alex = s.people.some((p) => p.singerId === 'alex');
	room.tv.featuredCrate = {
		id: 'belters',
		name: long ? 'Songs for the whole room' : 'Belters',
		songs,
		...(alex && { by: { singerId: 'alex' } })
	};
	room.tv.hold = { kind: 'featured', endsAt: nowMs + TV_TIMINGS.featuredMs };
}

/** T-02's states (ENC-TVL-602): the room is between songs, the song on stage gone. "Nice one" names the moment's last
 *  song sung, as the prototype's `#T-02` does (party.js `last`, #2851); T-06's band names the song on stage instead
 *  (`at` absent), the one just cut short. `T-02/open` asks anyone to sing the next waiting turn with them; `T-02/held`
 *  holds the next song. `T-02/join` is the room as it is: the prototype's newcomer is the newest person already here,
 *  so nobody is added (#2852), and a cold load lights nobody (WhosHere lights a change, not the first paint). */
function betweenSongs(room: FixtureRoom, name: string, nowMs: number, at?: Moment): void {
	const s = room.snapshot;
	s.room.started = true;
	const endedAt = new Date(nowMs).toISOString();
	const sung = at ? readSung(at).at(-1) : undefined;
	if (sung)
		room.tv.last = {
			turnId: sung.turnId,
			songId: sung.songId,
			singer: sung.singer,
			...(sung.partner && { partner: sung.partner }),
			skipped: false,
			endedAt
		};
	if (s.now) {
		if (!at)
			room.tv.last = {
				turnId: s.now.turnId,
				songId: s.now.songId,
				singer: s.now.singer,
				...(s.now.partner && { partner: s.now.partner }),
				skipped: false,
				endedAt
			};
		s.turns = s.turns.filter((t) => t.id !== s.now!.turnId);
		s.now = null;
	}
	const waiting = s.turns.filter((t) => t.place !== null).sort((a, b) => a.place! - b.place!);
	if (name === 'T-02/open' && waiting[1]) waiting[1].duet = { state: 'open' };
	if (name === 'T-02/held' && waiting[0]) waiting[0].status = 'held';
	if (name === 'T-02/empty') s.turns = [];
	if (name === 'T-02/nospace') addWarning(s, { id: 'space', key: 'storage' });
	if (name === 'T-02/notice') {
		// party.js `seedNotes`: Alex takes host and locks Skip; both notices hold while the screen is up.
		setHost(s, 'alex', nowMs);
		if (s.room.host) s.room.host.locks = ['skip'];
		const expiresAt = new Date(nowMs + TV_TIMINGS.bandMs).toISOString();
		room.tv.notices = [
			{ id: 'fx-host', key: 'notice.host', by: { singerId: 'alex' }, at: endedAt, expiresAt },
			{ id: 'fx-lock', key: 'notice.lock', by: { singerId: 'alex' }, what: 'skip', at: endedAt, expiresAt }
		];
	}
}

/** T-03's states (#2112, the prototype's picks): a turn takes the stage in its intro, which ends `songIntroMs` from
 *  now. `T-03` the first in the line; `/duet` Bartholomew & Anne-Marie at a crowd moment (Bartholomew's turn, Anne-Marie
 *  with him), else Priya & Mina's; `/room` the first in the line as a room song; `/last` Sam's, the night's last. */
function introOnStage(room: FixtureRoom, name: string, nowMs: number, at: Moment): void {
	const s = room.snapshot;
	const waiting = s.turns.filter((t) => t.place !== null).sort((a, b) => a.place! - b.place!);
	const crowd = at.startsWith('crowd');
	const by = (id: string, duet = false) => waiting.find((t) => t.singer.singerId === id && (!duet || t.partner));
	const pick =
		(name === 'T-03/duet' ? (crowd ? by('bart') : by('priya', true)) : name === 'T-03/last' ? by('sam') : undefined) ??
		waiting[0];
	if (!pick) return;
	const partner = name === 'T-03/duet' && crowd ? { singerId: 'anne' } : pick.partner;
	const song = s.songs.find((x) => x.id === pick.songId);
	s.room.started = true;
	s.now = {
		turnId: pick.id,
		singer: pick.singer,
		partner,
		songId: pick.songId,
		state: 'intro',
		startedAt: null,
		positionSec: 0,
		positionAt: new Date(nowMs).toISOString(),
		durationSec: song?.durationSec ?? 0,
		keyShift: pick.keyShift,
		guideLevel: pick.guideLevel,
		lyricsUrl: null,
		canKey: true,
		...(name === 'T-03/room' && { forRoom: true as const })
	};
	s.turns = s.turns.filter((t) => t.id !== pick.id);
	if (name === 'T-03/last') {
		s.room.lastCall = true;
		s.turns = [];
	}
	room.tv.introEndsAt = nowMs + TV_TIMINGS.songIntroMs;
}

/** Rooms that already had a `T-01/joined` in this load: each one after the first is one more person in. */
const joinedOnce = new WeakSet<FixtureSnapshot>();

/** `T-01/joined`: Theo comes in now, after everyone else (the moments are dated on the party's night, which can be
 *  later than the clock), so he is the newest here. Where Theo is already here, the first join is the moment's newest,
 *  added by nobody (the prototype's `st.here[last]`, as T-02's #2852); each join after that is a guest. */
function addNewcomer(s: FixtureSnapshot, nowMs: number): void {
	const theo = !s.people.some((p) => p.singerId === 'theo');
	const first = !joinedOnce.has(s);
	joinedOnce.add(s);
	if (!theo && first) return;
	const n = s.people.length + 1;
	const last = Math.max(0, ...s.people.map((p) => Date.parse(p.joinedAt)));
	s.people.push({
		singerId: theo ? 'theo' : `stress-${n}`,
		name: theo ? 'Theo' : `Guest ${n}`,
		firstName: theo ? 'Theo' : `Guest ${n}`,
		slot: theo ? 3 : ((((n - 1) % 10) + 1) as Person['slot']),
		here: true,
		away: false,
		isHost: false,
		joinedAt: new Date(Math.max(nowMs, last + 60_000)).toISOString(),
		sungTonight: 0
	});
}

/** TVS-40 `names=`: the stress names, given to the people in order. */
export const LONG63 = 'Maximilianaroseannabellegwendolynchristabelseraphinaoctaviaxxxx';
const cp = (...points: number[]) => String.fromCodePoint(...points);
const EMOJI = [`${cp(0x1f3a4)}Mia`, `Zo${cp(0xeb)} ${cp(0x1f3b6)}`, cp(0x1f469, 0x200d, 0x1f3a4)];
const RTL = [cp(0x633, 0x627, 0x631, 0x629), cp(0x5e0, 0x5d5, 0x5e2, 0x5d4), 'Sam'];
// Combining marks, never the precomposed letters: "Zoe" + U+0308, "Nguye" + U+0302 + U+0303 + "n".
const COMBINING = [`Zoe${cp(0x308)}`, `Nguye${cp(0x302, 0x303)}n`];
export const STRESS_NAMES = { emoji: EMOJI, rtl: RTL, combining: COMBINING };
const NAME_SETS: Record<NonNullable<Overrides['names']>, (i: number) => string> = {
	short1: (i) => String.fromCharCode(65 + (i % 26)),
	long63: (i) => (i === 0 ? LONG63 : [...EMOJI, ...RTL, ...COMBINING][(i - 1) % 8]!),
	emoji: (i) => EMOJI[i % EMOJI.length]!,
	rtl: (i) => RTL[i % RTL.length]!,
	combining: (i) => COMBINING[i % COMBINING.length]!
};

function setNames(s: FixtureSnapshot, nameAt: (i: number) => string): void {
	s.people.forEach((p, i) => {
		p.name = p.firstName = nameAt(i);
		if (s.me?.singerId === p.singerId) s.me.name = p.name;
	});
}

/** TVS-40 `people=`: the moment's people first, then generated guests, all here. */
function setPeople(s: FixtureSnapshot, n: number): void {
	const people = s.people.slice(0, n);
	for (let i = people.length; i < n; i++) {
		const name = `Guest ${i + 1}`;
		people.push({
			singerId: `stress-${i + 1}`,
			name,
			firstName: name,
			slot: ((i % 10) + 1) as Person['slot'],
			here: true,
			away: false,
			isHost: false,
			joinedAt: '2026-12-05T20:00:00.000Z',
			sungTonight: 0
		});
	}
	s.people = people;
}

const STRESS_SONG = {
	id: 'stress-song',
	title: 'Stress Song',
	artist: 'Fixture',
	durationSec: 200,
	state: 'ready',
	duet: false,
	hasGuide: true
} as RoomSnapshot['songs'][number];

/** TVS-40 `line=`: the moment's turns first, then generated ones over the people here and the moment's songs. */
function setLine(s: FixtureSnapshot, n: number): void {
	const turns = s.turns.slice(0, n);
	if (turns.length < n && !s.songs.length) s.songs.push({ ...STRESS_SONG });
	if (turns.length < n && !s.people.length) setPeople(s, 1);
	const here = s.people.filter((p) => p.here).map((p) => p.singerId);
	const pool = here.length ? here : s.people.map((p) => p.singerId);
	for (let i = turns.length; i < n; i++) {
		const singerId = pool[i % pool.length]!;
		turns.push({
			id: `turn-stress-${i + 1}`,
			singer: { singerId },
			partner: null,
			duet: null,
			songId: s.songs[i % s.songs.length]!.id,
			status: 'queued',
			place: i + 1,
			etaMin: null,
			mine: singerId === s.me?.singerId,
			keyShift: 0,
			guideLevel: 0.35,
			ready: false,
			retries: 0,
			out: false,
			round: 1
		} satisfies Turn);
	}
	s.turns = turns;
}

/** The prototype's host Alex: skip and the TV look locked (app.js `PRESET.some`; the TV look is `settings`). */
const ALEX_PRESET: Pick<HostState, 'locks' | 'all'> = { locks: ['skip', 'settings'], all: false };

/** Sets the host, every isHost flag and my capabilities, which canRoom() decides as the server would. */
function setHost(
	s: FixtureSnapshot,
	singerId: string | null,
	nowMs: number,
	locks?: Pick<HostState, 'locks' | 'all' | 'invite'>
): void {
	s.room.host = singerId
		? { by: { singerId }, since: '2026-12-05T22:35:00.000Z', locks: [], all: false, ...locks }
		: null;
	for (const p of s.people) p.isHost = p.singerId === singerId;
	const me = s.me;
	if (!me) return;
	me.isHost = me.singerId === singerId;
	me.capabilities = Object.fromEntries(
		ROOM_CONTROLS.map((c) => [c, canRoom({ singerId: me.singerId }, { host: s.room.host }, c, nowMs)])
	) as MeView['capabilities'];
}

function addWarning(s: FixtureSnapshot, w: { id: string; key: string }): void {
	s.room.boxWarnings = [...(s.room.boxWarnings ?? []).filter((x) => x.id !== w.id), w];
}

/** `maker=off`: new songs can't be made, so turns still being prepared are held (D-12). */
function holdMaker(s: FixtureSnapshot): void {
	addWarning(s, { id: 'make', key: 'maker' });
	for (const t of s.turns) if (t.status === 'preparing') t.status = 'held';
}

const KINDS: ReactionBurst['kind'][] = ['clap', 'love', 'fire', 'star', 'again'];

/** TVS-40 `reactions=`: one second of bursts from the people here who aren't singing, spread evenly. */
export function reactionBursts(s: FixtureSnapshot, perSec: number, fromMs: number): ReactionBurst[] {
	const singing = new Set([s.now?.singer.singerId, s.now?.partner?.singerId]);
	const crowd = s.people.filter((p) => p.here && !singing.has(p.singerId));
	if (!crowd.length) return [];
	return Array.from({ length: perSec }, (_, i) => ({
		kind: KINDS[i % KINDS.length]!,
		by: { singerId: crowd[i % crowd.length]!.singerId },
		at: new Date(fromMs + Math.floor((i * 1000) / perSec)).toISOString()
	}));
}
