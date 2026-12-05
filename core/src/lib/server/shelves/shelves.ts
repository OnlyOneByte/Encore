// D-10 shelves (G-05) and their See-all pages (G-07). Pure: the caller hands in the lists and the library.
import {
	isPlayable,
	SHELF_PAGE_SIZE,
	type Media,
	type SeeAllShelfId,
	type Shelf,
	type ShelfPage,
	type Song
} from '../../contract';
import { songOf } from '../realtime/room-snapshot';

export const ROOM_LOVES_WINDOW_MS = 90 * 86_400_000;
/** A Discover shelf shows at most this many; See all has the rest. */
export const SHELF_MAX = 20;
/** A shelf is sent only from this many songs: one or two read as broken in a row (DL-BLD-54). */
export const SHELF_MIN = 3;

export interface ShelfSource {
	/** Media ids, in each shelf's order. */
	roomLoves: () => string[];
	sungTonight: () => string[];
	/** Empty for a caller with no kept person. */
	lastTime: () => string[];
	/** The library as guests may add from it: no song being deleted. */
	library: () => Media[];
	plays: () => Map<string, number>;
	/** The lead crate (D-09): the featured one, else this phase's; its name and song ids in its order. Null for none. */
	leadCrate: () => { name: string; songIds: string[] } | null;
	/** Discover lists a crate tile: the `crates` marker shelf is sent. */
	hasCrates: () => boolean;
	/** The caller has a playlist: the `your-playlists` marker shelf is sent. */
	hasPlaylists: () => boolean;
}

/** A shelf's whole list, as songs still in the library. A song may be on several shelves: no dedupe (D-10). */
export function listFor(src: ShelfSource, id: SeeAllShelfId): Song[] {
	const library = src.library();
	if (id === 'ready-tonight') {
		const plays = src.plays();
		return library
			.filter(isPlayable)
			.sort((a, b) => (plays.get(b.id) ?? 0) - (plays.get(a.id) ?? 0) || a.title.localeCompare(b.title))
			.map((m) => songOf(m));
	}
	const byId = new Map(library.map((m) => [m.id, m]));
	const ids = id === 'room-loves' ? src.roomLoves() : id === 'sung-tonight' ? src.sungTonight() : src.lastTime();
	return ids.flatMap((mediaId) => {
		const m = byId.get(mediaId);
		return m ? [songOf(m)] : [];
	});
}

const shelf = (id: SeeAllShelfId, songs: Song[], caption = false): Shelf => ({
	id,
	title: `shelf.${id}.title`,
	...(caption ? { caption: `shelf.${id}.caption` } : {}),
	songs: songs.slice(0, SHELF_MAX),
	seeAll: true
});

/** The lead crate's shelf: titled with the crate's name, and exempt from the floor, so a host crate of 1 still shows. */
function leadShelf(src: ShelfSource): Shelf | null {
	const crate = src.leadCrate();
	if (!crate) return null;
	const byId = new Map(src.library().map((m) => [m.id, m]));
	const songs = crate.songIds.flatMap((id) => {
		const m = byId.get(id);
		return m ? [songOf(m)] : [];
	});
	return crateShelf(crate.name, songs);
}

/** The lead crate's shelf from its name and songs; null when none of them are left. */
export const crateShelf = (name: string, songs: Song[]): Shelf | null =>
	songs.length ? { id: 'featured-crate', title: name, songs: songs.slice(0, SHELF_MAX), seeAll: true } : null;

/** The `crates` and `your-playlists` order markers: no songs; the client fills them from their own reads. */
const marker = (id: 'crates' | 'your-playlists'): Shelf => ({
	id,
	title: `shelf.${id}.title`,
	songs: [],
	seeAll: true
});

/** What Discover's shelves are made of, however the lists are read. */
export interface ShelfLists {
	lead: Shelf | null;
	list: (id: SeeAllShelfId) => Song[];
	hasCrates: boolean;
	hasPlaylists: boolean;
}

/** Discover's shelves in the order it renders them (D-10, the prototype's): the lead crate, room loves, sung tonight,
 *  crates, your playlists, you sang last time. A history shelf under SHELF_MIN songs is not sent; Ready tonight only
 *  stands in when there is no other song shelf. */
export function shelvesOf(l: ShelfLists): Shelf[] {
	const out: Shelf[] = [];
	const add = (id: SeeAllShelfId, caption = false) => {
		const songs = l.list(id);
		if (songs.length >= SHELF_MIN) out.push(shelf(id, songs, caption));
	};
	if (l.lead) out.push(l.lead);
	add('room-loves', true);
	add('sung-tonight');
	if (l.hasCrates) out.push(marker('crates'));
	if (l.hasPlaylists) out.push(marker('your-playlists'));
	add('you-sang-last-time');
	if (!out.some((s) => s.songs.length > 0)) add('ready-tonight');
	return out;
}

export const shelvesFor = (src: ShelfSource): Shelf[] =>
	shelvesOf({
		lead: leadShelf(src),
		list: (id) => listFor(src, id),
		hasCrates: src.hasCrates(),
		hasPlaylists: src.hasPlaylists()
	});

/** One See-all page of 50. `cursor` is the offset the previous page's `next` gave; `f` is only ever `ready`. */
export function pageFor(
	src: ShelfSource,
	id: SeeAllShelfId,
	cursor: string | null,
	f: string | null
): ShelfPage | 'bad_request' {
	return pageOf(id, listFor(src, id), cursor, f);
}

/** The page of `all` from `cursor`, `f=ready` keeping the ready ones: pageFor's, and the fixture room's (#3020). */
export function pageOf(
	id: SeeAllShelfId,
	all: Song[],
	cursor: string | null,
	f: string | null
): ShelfPage | 'bad_request' {
	if (f !== null && f !== 'ready') return 'bad_request';
	const from = cursor === null ? 0 : /^\d{1,9}$/.test(cursor) ? Number(cursor) : -1;
	if (from < 0) return 'bad_request';
	const shown = f === 'ready' ? all.filter((s) => s.state === 'ready') : all;
	const songs = shown.slice(from, from + SHELF_PAGE_SIZE);
	const end = from + songs.length;
	return {
		shelf: id,
		title: `shelf.${id}.title`,
		songs,
		total: all.length,
		readyCount: all.filter((s) => s.state === 'ready').length,
		...(end < shown.length ? { next: String(end) } : {})
	};
}
