import { expect, test } from 'bun:test';
import {
	canFor,
	canMine,
	everyoneIdsOf,
	isOut,
	mineIdsOf,
	mineSubOf,
	movedLine,
	someoneBehind,
	yourRowScroll
} from '$lib/client/drawer/line';
import { en } from '$lib/copy/en';

// ENC-LINE-120 (G-20 §4, §5; H-06 §4): the line's pure parts.

const open = { line: 'yes', people: 'yes' } as const;
const locked = { line: 'locked', people: 'yes' } as const;

test('H-06 §4: an open line lets anyone reorder and remove; a locked one leaves your own song removable', () => {
	expect(canFor(false, open, true)).toEqual({ reorder: 'yes', remove: 'yes', playNext: 'yes', removePerson: 'yes' });
	expect(canFor(false, locked, true)).toMatchObject({ reorder: 'locked', remove: 'locked' });
	expect(canFor(true, locked, true)).toEqual({
		reorder: 'locked',
		remove: 'yes',
		playNext: 'locked',
		removePerson: 'none'
	});
});

test('proposal 14: someone else’s On deck row has no grip; your own On deck row keeps it', () => {
	expect(canFor(false, open, true, true)).toMatchObject({ reorder: 'none', remove: 'yes' });
	expect(canFor(true, open, true, true).reorder).toBe('yes');
});

test('AR-23: offline nothing reorders, and only your own song can come out (it is queued)', () => {
	expect(canFor(false, open, false)).toEqual({
		reorder: 'offline',
		remove: 'offline',
		playNext: 'offline',
		removePerson: 'offline'
	});
	expect(canFor(true, open, false)).toMatchObject({ reorder: 'offline', remove: 'yes' });
	expect(canMine(true).reorder).toBe('yes');
	expect(canMine(false)).toMatchObject({ reorder: 'offline', remove: 'yes' });
});

const turns = new Map([
	['a', { place: 1, out: false, mine: false }],
	['b', { place: 2, out: false, mine: true }],
	['c', { place: null, out: false, mine: true }],
	['d', { place: 3, out: false, mine: false }],
	['e', { place: null, out: true, mine: true }]
]);

test('G-20 §4: Everyone lists the waiting turns; Mine lists yours, later rounds and stepped-out ones too', () => {
	const order = ['a', 'b', 'c', 'd'];
	expect(everyoneIdsOf(order, turns)).toEqual(['a', 'b', 'd']);
	expect(mineIdsOf(order, turns)).toEqual(['b', 'c', 'e']);
	expect(isOut(['b', 'c'], turns)).toBe(false);
	expect(isOut(['c', 'e'], turns)).toBe(true);
	expect(isOut([], turns)).toBe(false);
});

type Sub = Parameters<typeof mineSubOf>[0];
const sub = (o: Partial<Sub> = {}) =>
	({ status: 'queued', place: 3, etaMin: 10, round: 1, out: false, duet: null, ...o }) as Sub;

test('G-20 §5: only the next song is numbered; later ones say the round and when', () => {
	expect(mineSubOf(sub(), 1, null)).toBe(en.line.mineAbout(10));
	expect(mineSubOf(sub({ place: 1 }), 1, null)).toBe(en.line.mineNext);
	expect(mineSubOf(sub({ place: null, round: 2, etaMin: 25 }), 1, null)).toBe(en.line.mineNextRound(25));
	expect(mineSubOf(sub({ place: null, round: 3, etaMin: 41 }), 1, null)).toBe(en.line.mineRounds(2, 41));
	expect(mineSubOf(sub({ status: 'preparing' }), 1, null)).toBe(en.line.minePrep);
	expect(mineSubOf(sub({ status: 'held' }), 1, null)).toBe(en.line.mineHeld);
	expect(mineSubOf(sub({ status: 'failed' }), 1, null)).toBeUndefined();
	expect(mineSubOf(sub({ out: true, place: null }), 1, null)).toBe(en.line.mineOut);
	expect(mineSubOf(sub({ duet: { state: 'invited' } }), 1, 'Mina')).toBe(en.line.mineWaitingFor('Mina'));
	expect(mineSubOf(sub({ duet: { state: 'open' } }), 1, null)).toBe(en.line.mineAbout(10) + en.line.mineOpen);
});

test('D-04: a move deals the waiting turns back into their slots; others stay put; out of range changes nothing', () => {
	// `x` is on stage and keeps its slot.
	const order = ['x', 'a', 'b', 'c'];
	expect(movedLine(order, ['a', 'b', 'c'], 'a', 1)).toEqual(['x', 'b', 'a', 'c']);
	expect(movedLine(order, ['a', 'b', 'c'], 'c', 0)).toEqual(['x', 'c', 'a', 'b']);
	expect(movedLine(order, ['a', 'b', 'c'], 'a', 3)).toEqual(order);
	expect(movedLine(order, ['a', 'b', 'c'], 'zz', 0)).toEqual(order);
});

test('G-21 §6: Let others go first has someone to let by only when someone else waits behind you', () => {
	const row = (mine: boolean) => ({ place: 1, out: false, mine });
	const turns = new Map([
		['m1', row(true)],
		['o1', row(false)],
		['m2', row(true)]
	]);
	expect(someoneBehind(['m1', 'o1', 'm2'], turns, 'm1')).toBe(true);
	// Only your own later song behind you, or nobody: nothing to let by.
	expect(someoneBehind(['o1', 'm1', 'm2'], turns, 'm1')).toBe(false);
	expect(someoneBehind(['o1', 'm2'], turns, 'm2')).toBe(false);
	expect(someoneBehind(['o1'], turns, 'm1')).toBe(false);
});

test('the drawer opened at the line scrolls only when your row is out of view, and then to mid-sheet', () => {
	// G-20 at theo: Sam 3rd shows with a row to spare, so nothing moves.
	expect(yourRowScroll(400, 40, 0, 650)).toBeNull();
	// Packed: Sam 8th is below the sheet, so it goes to the middle (app.js `scrollPart`).
	expect(yourRowScroll(809, 40, 0, 650)).toBe(484);
	// Just inside the bottom, without a row to spare, still moves; near the top, never above the start.
	expect(yourRowScroll(580, 40, 0, 650)).toBe(255);
	expect(yourRowScroll(120, 40, 0, 100)).toBe(70);
	expect(yourRowScroll(10, 40, 0, 60)).toBe(0);
});
