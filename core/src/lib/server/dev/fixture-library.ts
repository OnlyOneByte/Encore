// #3020: a served fixture room's song library, the prototype's own (tests/fixtures/party/library.json, made from
// party.js by scripts/fixtures-from-party.mjs, and client/app.js's online hits and client/data.js's lists below).
// Only the fixture door (fixture-route.ts, a fixture build's module alone) answers with these, for its own loopback
// traffic while a room is served: G-05's shelves, G-07's See all, G-06's search and G-11's surprise. Every other request reads the
// box's library as before.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { json } from '@sveltejs/kit';
import {
	SEE_ALL_SHELVES,
	type ApiError,
	type ApiOk,
	type ErrorCode,
	type SearchLibraryResult,
	type SearchOnlineResult,
	type SearchSuggestions,
	type Phase,
	type SeeAllShelfId,
	type Shelf,
	type ShelfPage,
	type Song
} from '$lib/contract';
import type { FixtureRoom, FixtureSnapshot } from './fixtures';
import type { Moment } from './fixture-registry';
import { fixtureCrate, fixtureCrates, fixturePlaylists } from './fixture-lists';
import { isPhase } from '$lib/server/crates/service';
import { crateShelf, pageOf, shelvesOf } from '$lib/server/shelves/shelves';
import { LIMIT_MAX, ONLINE_MIN, Q_MAX } from '$lib/server/songs/catalog';

type SignColour = 'pink' | 'cyan' | 'orange' | 'lilac';
type LibrarySong = Song & { signColour: SignColour };
interface Library {
	songs: {
		id: string;
		title: string;
		artist: string;
		year: number;
		durationSec: number;
		duet: boolean;
		signColour: SignColour;
		sung: number;
	}[];
	states: Record<string, Record<string, Song['state']>>;
}

let cached: Library | null = null;
const library = (): Library =>
	(cached ??= JSON.parse(
		readFileSync(join(process.cwd(), 'tests', 'fixtures', 'party', 'library.json'), 'utf8')
	) as Library);

/** client/data.js `lastTime`, `recent` and `tonight`. */
const LAST_TIME = ['back-to-black', 'torn', 'africa', 'dont-go'];
const RECENT = ['Amy Winehouse', 'Total Eclipse', 'ABBA'];
const TONIGHT = ['Valerie', 'Queen', 'Adele', 'Duets', 'Dolly'];
/** client/app.js `ONLINE`: what the online search finds, each still to be made. */
const ONLINE: [id: string, title: string, artist: string, year: number, len: string][] = [
	['o-valerie-live', 'Valerie (Live at the BBC)', 'Amy Winehouse', 2007, '4:02'],
	['o-dq-live', 'Dancing Queen (Live)', 'ABBA', 1979, '4:10'],
	['o-rasputin', 'Rasputin', 'Boney M.', 1978, '4:43'],
	['o-mamma', 'Mamma Mia', 'ABBA', 1975, '3:32'],
	['o-respect', 'Respect', 'Aretha Franklin', 1967, '2:28'],
	['o-bohemian', 'Bohemian Rhapsody (Karaoke version)', 'Queen', 1975, '5:55'],
	['o-adele-hello', 'Hello', 'Adele', 2015, '4:55'],
	['o-9to5', '9 to 5', 'Dolly Parton', 1980, '2:45']
];
/** app.js `ALL()` leaves this second copy of Valerie out of the room's lists and the surprise; search still finds it. */
const SECOND_COPY = 'valerie-zutons';

/** Every library song as it is at `at`, in party.js order (A-23 and A-24's job log too). */
export function fixtureSongs(at: Moment): (LibrarySong & { sung: number })[] {
	const lib = library();
	return lib.songs.map(({ sung, ...s }) => ({ ...s, state: lib.states[at]?.[s.id] ?? 'ready', hasGuide: false, sung }));
}
const strip = ({ sung: _, ...s }: LibrarySong & { sung: number }): LibrarySong => s;
const byId = (at: Moment) => new Map(fixtureSongs(at).map((s) => [s.id, s]));

/** app.js `historyList`: the room's favourites, most sung first; tonight's songs, newest first; your last night's. */
function listAt(at: Moment, id: SeeAllShelfId, sungTonight: string[]): LibrarySong[] {
	const all = fixtureSongs(at);
	const map = new Map(all.map((s) => [s.id, s]));
	const pick = (ids: string[]) => ids.flatMap((i) => (map.has(i) ? [strip(map.get(i)!)] : []));
	if (id === 'room-loves')
		return all
			.filter((s) => s.sung > 0 && s.id !== SECOND_COPY)
			.sort((a, b) => b.sung - a.sung)
			.map(strip);
	if (id === 'sung-tonight') return pick([...sungTonight].reverse());
	if (id === 'you-sang-last-time') return pick(LAST_TIME);
	return all.filter((s) => s.state === 'ready' && s.id !== SECOND_COPY).map(strip);
}

/** G-07: one See-all page of the served room's shelf. */
export function fixtureShelfPage(
	at: Moment,
	id: SeeAllShelfId,
	cursor: string | null,
	f: string | null,
	sungTonight: string[]
): ShelfPage | 'bad_request' {
	return pageOf(id, listAt(at, id, sungTonight), cursor, f);
}

/** G-05 Discover's shelves (D-10), in the route's order and floor: the lead crate (the featured one, else `phase`'s),
 *  then the same lists See all pages, with the crates and playlists markers the door also answers. */
export function fixtureShelves(room: FixtureRoom, phase: Phase | null): Shelf[] {
	const crates = fixtureCrates(room, new URLSearchParams('all=1')) ?? [];
	const want = phase ?? room.snapshot.room.phase;
	const lead = crates.find((c) => c.featured) ?? crates.find((c) => c.phase === want);
	const crate = lead && fixtureCrate(room, lead.id);
	return shelvesOf({
		lead: crate ? crateShelf(crate.name, crate.songs) : null,
		list: (id) => listAt(room.at, id, room.sungTonight),
		hasCrates: (fixtureCrates(room, new URLSearchParams()) ?? []).length > 0,
		hasPlaylists: fixturePlaylists(room, null).length > 0
	});
}

/** G-06 with nothing typed: the prototype's chips. */
export const fixtureSuggestions = (): SearchSuggestions => ({ part: 'suggest', recent: RECENT, tonight: TONIGHT });

/** G-06's library part (app.js `searchResults`): title or artist holds the query (or "duets" finds the duets); the
 *  ones that can't be made tonight apart, ready ones first. */
export function fixtureSearchLibrary(at: Moment, q: string, limit: number): SearchLibraryResult {
	const ql = q.toLowerCase();
	const hits = fixtureSongs(at)
		.filter((s) => `${s.title} ${s.artist}`.toLowerCase().includes(ql) || (ql === 'duets' && s.duet))
		.map(strip);
	const ready = hits
		.filter((s) => s.state !== 'cant')
		.sort((a, b) => (a.state === 'ready' ? 0 : 1) - (b.state === 'ready' ? 0 : 1));
	const cant = hits.filter((s) => s.state === 'cant');
	return { part: 'library', q, ready: ready.slice(0, limit), cant: cant.slice(0, limit), total: hits.length };
}

/** G-06's online part: the prototype's online hits for the query, each to be made. */
export function fixtureSearchOnline(q: string, limit: number): SearchOnlineResult {
	const ql = q.toLowerCase();
	const hits = ONLINE.filter(([, t, a]) => `${t} ${a}`.toLowerCase().includes(ql));
	const online = hits.slice(0, limit).map(([id, title, artist, year, len]): Song => {
		const [min, sec] = len.split(':').map(Number);
		return { id, title, artist, year, durationSec: min! * 60 + sec!, state: 'prep', duet: false, hasGuide: false };
	});
	return { part: 'online', q, online, clipped: hits.length > limit };
}

const ok = <T>(data: T) => json({ ok: true, data } satisfies ApiOk<T>);
const no = (status: number, code: ErrorCode) =>
	json({ ok: false, code, retryable: false } satisfies ApiError, { status });
const SHELF_PATH = /^\/api\/room\/shelves\/([a-z-]+)$/;

/** The served room's answer to a library read (G-05's shelves, G-07's See all, G-06's search, G-11's surprise), with its routes'
 *  own checks on the query; null for any other path, which goes on to the real route. */
export function answerLibrary(room: FixtureRoom, url: URL): Response | null {
	const q = url.searchParams;
	if (url.pathname === '/api/room/shelves') {
		const phase = q.get('phase');
		if (phase !== null && !isPhase(phase)) return no(400, 'bad_request');
		return ok(fixtureShelves(room, phase));
	}
	const shelf = SHELF_PATH.exec(url.pathname)?.[1];
	if (shelf !== undefined) {
		if (!(SEE_ALL_SHELVES as readonly string[]).includes(shelf)) return no(404, 'not_found');
		const page = fixtureShelfPage(room.at, shelf as SeeAllShelfId, q.get('cursor'), q.get('f'), room.sungTonight);
		return page === 'bad_request' ? no(400, 'bad_request') : ok(page);
	}
	if (url.pathname === '/api/songs/search') {
		const text = (q.get('q') ?? '').trim();
		const part = q.get('part') ?? 'library';
		const limit = q.get('limit') === null ? LIMIT_MAX : Number(q.get('limit'));
		if (text.length > Q_MAX || (part !== 'library' && part !== 'online')) return no(400, 'bad_request');
		if (!Number.isInteger(limit) || limit < 1 || limit > LIMIT_MAX) return no(400, 'bad_request');
		if (!text) return ok(fixtureSuggestions());
		if (part === 'online' && text.length < ONLINE_MIN) return no(400, 'bad_request');
		return ok(part === 'library' ? fixtureSearchLibrary(room.at, text, limit) : fixtureSearchOnline(text, limit));
	}
	if (url.pathname === '/api/room/surprise') {
		const seed = q.get('seed');
		if (seed !== null && !/^\d{1,10}$/.test(seed)) return no(400, 'bad_request');
		const song = fixtureSurprise(room.at, room.snapshot, room.sungTonight, q.get('not'));
		return song ? ok({ song }) : no(404, 'not_found');
	}
	return null;
}

/** G-11 (app.js `pickSurprise`): a ready song not on stage, in the line or sung tonight, and not `not`; the first of
 *  them, so the pick holds still (the prototype's is random). Null when fewer than 3 qualify (D-36's 404). */
export function fixtureSurprise(
	at: Moment,
	snapshot: Pick<FixtureSnapshot, 'now' | 'turns'>,
	sungTonight: string[],
	not: string | null
): Song | null {
	const busy = new Set([snapshot.now?.songId, ...snapshot.turns.map((t) => t.songId), ...sungTonight, not]);
	const pool = [...byId(at).values()].filter((s) => s.state === 'ready' && s.id !== SECOND_COPY && !busy.has(s.id));
	return pool.length >= 3 ? strip(pool[0]!) : null;
}
