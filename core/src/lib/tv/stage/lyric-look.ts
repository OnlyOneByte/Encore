// D-44's `tvLyrics` on the new TV's lyric stage (#2558): which lines show around the one being sung, the size, face
// and case as CSS variables LyricRow reads, and the nudge on the lyrics' clock. Pure, so each is unit-tested.
import type { TvLyricsSettings } from '$lib/contract/settings';
import type { SongClock } from './lyricsEngine';
import type { BuiltLine, LineRole } from './types';

/** The room's default `tvLyrics`, written out: reading it from the room's defaults brings every setting's rules to the
 *  TV. A unit test holds it equal to `toRoomSettings(DEFAULT_ROOM_SETTINGS).tvLyrics`. */
export const LYRICS_DEFAULT: TvLyricsSettings = {
	style: 'fill',
	size: 'bigger',
	font: 'sign',
	caps: 'as',
	lines: '2',
	nudge: 0
};

/** D-44's sizes as the old TV's `lyrics_scale_pct`: 80, 100, 125. */
const SCALE: Record<TvLyricsSettings['size'], number> = { big: 0.8, bigger: 1, huge: 1.25 };
/** Lines kept behind and ahead of the one being sung: `'2'` is one behind and two ahead (D-44's columns). */
const AROUND: Record<TvLyricsSettings['lines'], [number, number]> = { '0': [0, 0], '1': [1, 1], '2': [1, 2] };

/** The stage's lines and their roles. While instrumental the line to sing next stands in the current one's place.
 *  `words` (T-14) never has a far-ahead line. */
export function shownLines(
	lines: readonly BuiltLine[] | null,
	current: number,
	o: { instrumental: boolean; words: boolean; lines: TvLyricsSettings['lines'] }
): { line: BuiltLine; role: LineRole }[] {
	if (!lines) return [];
	const [behind, aheadAll] = AROUND[o.lines];
	const ahead = o.words ? Math.min(aheadAll, 1) : aheadAll;
	const out: { line: BuiltLine; role: LineRole }[] = [];
	const at = (i: number, role: LineRole) => lines[i] && out.push({ line: lines[i], role });
	for (let i = current - behind; i < current; i++) at(i, 'prev');
	if (o.instrumental) {
		at(current, 'next');
		for (let i = 1; i < ahead; i++) at(current + i, 'far');
	} else {
		at(current, 'cur');
		for (let i = 1; i <= ahead; i++) at(current + i, i === 1 ? 'next' : 'far');
	}
	return out;
}

/** The stage's CSS variables for LyricRow: the size, the face (Sign or Plain) and the case. */
export function lookStyle(l: TvLyricsSettings): string {
	const face = l.font === 'plain' ? 'var(--enc-font-family-body)' : 'var(--enc-font-family-sign)';
	return `--ly-scale: ${SCALE[l.size]}; --ly-face: ${face}; --ly-case: ${l.caps === 'caps' ? 'uppercase' : 'none'}`;
}

/** The lyrics' clock, `nudge` seconds off the song's (negative: the words come earlier). The progress keeps the
 *  song's own clock. `nudge` is read on each check, so a new one lands on the next. */
export function nudgedClock(clock: SongClock, nudge: () => number): SongClock {
	return {
		songSec: () => clock.songSec() - nudge(),
		get playing() {
			return clock.playing;
		}
	};
}
