// #3020: a served fixture room's song library, Discover's shelves and screens, the prototype's own.
import { expect, test } from 'bun:test';
import type { ApiOk, SearchLibraryResult, SearchOnlineResult, Shelf, ShelfPage, Song } from '$lib/contract';
import { buildFixture } from '$lib/server/dev/fixtures';
import {
	answerLibrary,
	fixtureSearchLibrary,
	fixtureShelfPage,
	fixtureShelves,
	fixtureSurprise
} from '$lib/server/dev/fixture-library';

const NOW = Date.parse('2026-12-05T22:00:00Z');
const room = (at: 'arrive' | 'theo' | 'late') => buildFixture({ at, states: [], overrides: {} }, NOW);
const ids = (songs: Song[]) => songs.map((s) => s.id);
const page = (p: ShelfPage | 'bad_request') => (p === 'bad_request' ? [] : ids(p.songs));
const read = async <T>(res: Response | null) => ((await res!.json()) as ApiOk<T>).data;

test("G-07: the room's favourites most sung first without the second Valerie; last time in its night's order", () => {
	const loves = fixtureShelfPage('arrive', 'room-loves', null, null, []);
	expect(page(loves).slice(0, 3)).toEqual(['mr-brightside', 'valerie', 'dancing-queen']);
	expect(page(loves)).not.toContain('valerie-zutons');
	expect(page(fixtureShelfPage('arrive', 'you-sang-last-time', null, null, []))).toEqual([
		'back-to-black',
		'torn',
		'africa',
		'dont-go'
	]);
	// Tonight's songs, newest first.
	expect(page(fixtureShelfPage('arrive', 'sung-tonight', null, null, ['a', 'valerie', 'torn']))).toEqual([
		'torn',
		'valerie'
	]);
	expect(fixtureShelfPage('arrive', 'room-loves', 'x', null, [])).toBe('bad_request');
});

test("G-05: Discover's shelves are the route's order over the prototype's lists, the lead crate first", () => {
	const theo = fixtureShelves(room('theo'), null);
	expect(theo.map((s) => s.id)).toEqual([
		'featured-crate',
		'room-loves',
		'sung-tonight',
		'crates',
		'your-playlists',
		'you-sang-last-time'
	]);
	// The peak's crate leads: Belters, in its own order.
	expect(theo[0]).toMatchObject({ title: 'Belters', seeAll: true });
	expect(ids(theo[0]!.songs).slice(0, 3)).toEqual(['total-eclipse', 'survive', 'rolling-deep']);
	expect(theo[1]).toMatchObject({ title: 'shelf.room-loves.title', caption: 'shelf.room-loves.caption' });
	// Each history shelf is its See-all list, cut to the shelf's 20.
	for (const s of theo.slice(1).filter((x) => x.songs.length))
		expect(ids(s.songs)).toEqual(
			page(fixtureShelfPage('theo', s.id as 'room-loves', null, null, room('theo').sungTonight)).slice(0, 20)
		);
	// The markers carry no songs: Discover reads the crates and playlists from their own doors.
	expect(theo.filter((s) => s.id === 'crates' || s.id === 'your-playlists').every((s) => !s.songs.length)).toBe(true);
	// Late night: Last call leads.
	expect(fixtureShelves(room('late'), null)[0]?.title).toBe('Last call');
});

test("G-05: the door answers Discover's shelves, and refuses a phase that isn't one", async () => {
	const at = (path: string) => answerLibrary(room('theo'), new URL(`http://127.0.0.1${path}`));
	expect((await read<Shelf[]>(at('/api/room/shelves')))[0]?.title).toBe('Belters');
	expect(at('/api/room/shelves?phase=peak')!.status).toBe(200);
	expect(at('/api/room/shelves?phase=noon')!.status).toBe(400);
});

test('G-06: "queen" finds the ready songs first, the one that cannot be made apart, and online versions', () => {
	const lib = fixtureSearchLibrary('arrive', 'queen', 20);
	expect(ids(lib.ready)).toEqual(['dancing-queen', 'under-pressure']);
	expect(ids(lib.cant)).toEqual(['bohemian']);
	expect(lib.total).toBe(3);
});

test('the fixture door answers only its library reads, with the routes own checks', async () => {
	const r = room('arrive');
	const at = (path: string) => answerLibrary(r, new URL(`http://127.0.0.1${path}`));
	expect(await read<{ part: string; recent: string[] }>(at('/api/songs/search?q='))).toMatchObject({
		part: 'suggest',
		recent: ['Amy Winehouse', 'Total Eclipse', 'ABBA']
	});
	const online = await read<SearchOnlineResult>(at('/api/songs/search?q=queen&part=online'));
	expect(ids(online.online)).toEqual(['o-dq-live', 'o-bohemian']);
	expect(online.online.every((s) => s.state === 'prep')).toBe(true);
	expect((await read<SearchLibraryResult>(at('/api/songs/search?q=valer'))).ready[0]?.id).toBe('valerie');
	expect(at('/api/songs/search?q=x&limit=0')!.status).toBe(400);
	expect(at('/api/room/shelves/nope')!.status).toBe(404);
	expect(at('/api/room/shelves/room-loves')!.status).toBe(200);
	expect(at('/api/room/surprise?seed=abc')!.status).toBe(400);
	expect(at('/api/room/surprise?seed=42')!.status).toBe(200);
	expect(at('/api/room/crates')).toBeNull();
	expect(at('/api/library')).toBeNull();
});

test('G-11: a ready song not on stage, in the line or sung tonight, and not the one just shown', () => {
	const r = room('theo');
	const busy = new Set([r.snapshot.now?.songId, ...r.snapshot.turns.map((t) => t.songId), ...r.sungTonight]);
	const pick = fixtureSurprise('theo', r.snapshot, r.sungTonight, null)!;
	expect(pick.state).toBe('ready');
	expect(busy.has(pick.id)).toBe(false);
	expect(fixtureSurprise('theo', r.snapshot, r.sungTonight, pick.id)!.id).not.toBe(pick.id);
});

test("C-08: the room's screens are the living room TV in sync and the kitchen tablet 0.8 s behind", () => {
	expect(room('theo').snapshot.room.screens).toMatchObject([
		{ id: 'tv', name: 'Living room TV', main: true, shows: 'all', sync: 'ok' },
		{ id: 'kit', name: 'Kitchen tablet', main: false, shows: 'board', sync: 'behind', behindSec: 0.8 }
	]);
});
