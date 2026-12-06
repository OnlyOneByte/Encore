// D-44's `tvLyrics` on the new TV's stage (#2558): the lines around the sung one, the look's CSS variables, the nudge.
import { expect, test } from 'bun:test';
import { DEFAULT_ROOM_SETTINGS } from '$lib/contract/core/settings';
import { toRoomSettings } from '$lib/contract/settings';
import { LYRICS_DEFAULT, lookStyle, nudgedClock, shownLines } from '$lib/tv/stage/lyric-look';
import type { BuiltLine } from '$lib/tv/stage/types';

test("the stage's written-out default is the room's default tvLyrics", () => {
	expect(LYRICS_DEFAULT).toEqual(toRoomSettings(DEFAULT_ROOM_SETTINGS).tvLyrics);
});

const lines: BuiltLine[] = Array.from({ length: 6 }, (_, i) => ({ id: `l${i}`, rows: [`line ${i}`], part: null }));
const roles = (o: Parameters<typeof shownLines>[2], at = 2) =>
	shownLines(lines, at, o).map((s) => `${s.line.id}:${s.role}`);

test('lines: 0 the sung one alone, 1 one each side, 2 one behind and two ahead; T-14 never has a far line', () => {
	const o = { instrumental: false, words: false };
	expect(roles({ ...o, lines: '0' })).toEqual(['l2:cur']);
	expect(roles({ ...o, lines: '1' })).toEqual(['l1:prev', 'l2:cur', 'l3:next']);
	expect(roles({ ...o, lines: '2' })).toEqual(['l1:prev', 'l2:cur', 'l3:next', 'l4:far']);
	expect(roles({ ...o, words: true, lines: '2' })).toEqual(['l1:prev', 'l2:cur', 'l3:next']);
	expect(roles({ ...o, lines: '2' }, 0)).toEqual(['l0:cur', 'l1:next', 'l2:far']);
	expect(shownLines(null, 0, { ...o, lines: '1' })).toEqual([]);
});

test("instrumental: the line to sing next stands in the sung one's place", () => {
	const o = { instrumental: true, words: false };
	expect(roles({ ...o, lines: '0' })).toEqual(['l2:next']);
	expect(roles({ ...o, lines: '1' })).toEqual(['l1:prev', 'l2:next']);
	expect(roles({ ...o, lines: '2' })).toEqual(['l1:prev', 'l2:next', 'l3:far']);
});

test('the look as CSS variables: size, face and case', () => {
	expect(lookStyle(LYRICS_DEFAULT)).toBe('--ly-scale: 1; --ly-face: var(--enc-font-family-sign); --ly-case: none');
	expect(lookStyle({ ...LYRICS_DEFAULT, size: 'huge', font: 'plain', caps: 'caps' })).toBe(
		'--ly-scale: 1.25; --ly-face: var(--enc-font-family-body); --ly-case: uppercase'
	);
	expect(lookStyle({ ...LYRICS_DEFAULT, size: 'big' })).toContain('--ly-scale: 0.8');
});

test("the nudge moves the lyrics' clock: negative brings the words earlier", () => {
	let nudge = -0.5;
	const c = nudgedClock({ songSec: () => 10, playing: true }, () => nudge);
	expect(c.songSec()).toBe(10.5);
	expect(c.playing).toBe(true);
	nudge = 0.3;
	expect(c.songSec()).toBeCloseTo(9.7);
});
