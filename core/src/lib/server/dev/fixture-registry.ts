// The fixture registry (01 §7.1, D-32, TVS-40): every `?at=` moment, `?state=` name and override the loader
// accepts. A name that is not here is refused with bad_request, so a spec cannot quietly invent one.
// shortcut: holds the names this loader applies so far; each screen task adds its own `?state=` names here.
import { ADMIN_STATES, type AdminState } from '$lib/admin/fixtures';
import { TV_EXTRA_KEYS, type TvExtrasMap } from '$lib/contract/tv-extras';

export const MOMENTS = [
	'doors',
	'arrive',
	'theo',
	'jo',
	'duet',
	'late',
	'finale',
	'packed',
	'crowd3',
	'crowd8',
	'crowd13',
	'crowd20'
] as const;
export type Moment = (typeof MOMENTS)[number];

/** Each override and the values it takes (TVS-40 table, 01 §7.1 client and TV query overrides). */
export const OVERRIDES = {
	host: ['none', 'alex', 'me'],
	phase: ['warmup', 'peak', 'late'],
	offline: ['1'],
	maker: ['off'],
	storage: ['low'],
	/** C-02 §2: every room settings save fails (`PUT /api/room/settings` is a 500) while this room is served. */
	savefail: ['1'],
	/** `7`: theo's room the moment before Sam, its newest, came in (T-01's Someone joins, #2969). */
	people: ['0', '1', '7', '8', '50'],
	line: ['0', '1', '10', '200'],
	names: ['short1', 'long63', 'emoji', 'rtl', 'combining'],
	reactions: ['0', '30'],
	/** T-12: the reel this many cards in, half a second into that card, so a spec can show each in turn. */
	card: ['1', '2', '3', '4', '5', '6'],
	// D-47 `TvOverrides`: what the screen is (T-13, T-15). Both reach the fixture's TV snapshot.
	role: ['board', 'words'],
	screen: ['removed', 'too-many'],
	/** D-44 `tvBehind` for this fixture room (a fixture room keeps its own settings, so a phone's save never reaches it):
	 *  `viz` is T-04's visualizer band, live with `extras=beat-visualizer` (ENC-TVX-101). */
	behind: ['beat', 'one', 'viz']
} as const;
export type OverrideKey = keyof typeof OVERRIDES | 'drift' | 'extras' | 'clock';
export type Overrides = { [K in keyof typeof OVERRIDES]?: (typeof OVERRIDES)[K][number] } & {
	/** D-47: T-14's sync chip, ms (a whole number, as a string on the wire). */
	drift?: string;
	/** The time the room is built at, epoch ms: a page whose clock is pinned there reads a state's own times (an undo
	 *  window, a turn starting) as the moment's, not hours off (the parity pairs). */
	clock?: string;
	/** D-48 (AR-49): `all`, `none` or a comma list of TV extra keys; the effective map this fixture's TV gets. */
	extras?: string;
};

/** `?extras=`'s map: every known extra on or off (`all`, `none`), else the listed ones on; null for an unknown key. */
export function extrasOverride(value: string): TvExtrasMap | null {
	if (value === 'all' || value === 'none') return Object.fromEntries(TV_EXTRA_KEYS.map((k) => [k, value === 'all']));
	const keys = value.split(',');
	if (!keys.every((k) => (TV_EXTRA_KEYS as readonly string[]).includes(k))) return null;
	return Object.fromEntries(TV_EXTRA_KEYS.map((k) => [k, keys.includes(k)]));
}

/** Whether `value` is one `key` takes. */
export function isOverrideValue(key: OverrideKey, value: unknown): boolean {
	if (key === 'drift') return typeof value === 'string' && /^-?\d{1,6}$/.test(value);
	if (key === 'clock') return typeof value === 'string' && /^\d{13}$/.test(value);
	if (key === 'extras') return typeof value === 'string' && extrasOverride(value) !== null;
	return (OVERRIDES[key] as readonly unknown[]).includes(value);
}

/** `?state=` names; spellings the specs use for one state map to the same name. */
export const STATES = {
	/** H-03 §2: the party not started yet, with the server's own checks: `first` (also an admin state, below) has
	 *  Phones can join and Making new songs not ready; `first-soft` only Making new songs; `first-ready` none. */
	'first-soft': 'first-soft',
	/** At `arrive`, Sam has joined and isn't in line yet: the phone prototype with no `?at=` (#2839). */
	joined: 'joined',
	'first-ready': 'first-ready',
	paused: 'paused',
	idle: 'idle',
	'lock-all': 'lock-all',
	'locked-all': 'lock-all',
	lockall: 'lock-all',
	/** C-23: the host has a hand-over to Priya waiting (`HostState.invite`); with `host=me`, the host is this phone. */
	'handover-pending': 'handover-pending',
	/** C-23: `/room/host` with Hand over host open; the page opens it on load, so the room is unchanged. */
	'hand-over': 'hand-over',
	/** C-22: Take host? open over the page on load (with `host=alex`, someone else is host); the room is unchanged. */
	'take-host': 'take-host',
	/** C-25: the host (Alex with `host=alex`) has invited this phone to become host (`MeView.hostInvite`, D-40), 2 min
	 *  left, so Become host? opens on any (client) page; `-expired`, its time is up (the sheet's Expired view). */
	'become-host': 'become-host',
	'become-host-expired': 'become-host-expired',
	/** G-01: `/join/{code}`'s colour view on load, named Sam as the prototype's `#join-colour` seeds it. */
	'join-colour': 'join-colour',
	/** G-24: End song's confirm open over Singing on load (with `singing`); the room is unchanged. */
	'confirm-endsong': 'confirm-endsong',
	/** S-02: the page's `load` fails with a 500 (01 §7.1), so the error page renders in its place. */
	error: 'error',
	/** S-04: every page's HTTP-loaded data stays on the way (01 §7.1), so its skeleton and, after 5 s, the slow line show. */
	loading: 'loading',
	/** S-08: `/removed` as the removed phone sees it, with the host (else Alex) as who did it. */
	removed: 'removed',
	/** S-07: the night ended a moment ago by the host (else Alex), Undo still open; kept, this phone kept; by-me, this
	 *  phone ended it (Night saved). */
	ended: 'ended',
	'ended-kept': 'ended-kept',
	'ended-by-me': 'ended-by-me',
	/** G-03: `/join/{code}` as a phone the preview recognises (Sam, slot 2): Welcome back. */
	returning: 'returning',
	/** S-06: `/you` with the Leave confirm open; the page opens it on load, so the room is unchanged. */
	'confirm-leave': 'confirm-leave',
	/** G-37: the same for Log out and Delete history, this phone kept (their rows are a kept phone's); `kept` alone
	 *  shows those rows closed. */
	'confirm-logout': 'confirm-logout',
	'confirm-delhist': 'confirm-delhist',
	kept: 'kept',
	/** G-02: `/join` with the plate a failed Find leaves, read by the page; the room is unchanged. */
	'code-wrong': 'code-wrong',
	'code-expired': 'code-expired',
	/** G-01: `/join/[code]` held in Finding the party… or Still looking…, read by the page; the room is unchanged. */
	'join-finding': 'join-finding',
	'join-slow': 'join-slow',
	/** S-11 (01 §7.1): the served room is full, so its preview answers `full: true` and a join `409 room_full`. */
	'join-full': 'join-full',
	/** G-04: the login sheet with the plate a refused login leaves, read by the sheet; the room is unchanged. */
	'login-error': 'login-error',
	'login-locked': 'login-locked',
	/** S-09: the client layouts answer as a box still starting, so S-09 shows at the requested URL. */
	waking: 'waking',
	/** G-24: the phone's next turn is on stage in its intro (You're up); `-duet` with Priya joined; `partner-missing`
	 *  with her phone away. */
	'youre-up': 'youre-up',
	'youre-up-duet': 'youre-up-duet',
	'partner-missing': 'partner-missing',
	/** G-24: the phone's next turn on stage, a minute in (Singing). */
	singing: 'singing',
	/** G-24: the phone's song just left the stage, cheered (`after-song`) or with nobody cheering (`after-song-none`);
	 *  `/turn` opens its after-song on load. */
	'after-song': 'after-song',
	'after-song-none': 'after-song-none',
	/** G-22: the phone's turn in the line is a duet with Priya joined; `out-of-line`, its turns stepped out (kept). */
	'waiting-duet': 'waiting-duet',
	'out-of-line': 'out-of-line',
	/** G-28: Priya asks this phone to sing Islands in the Stream with her (turn `t-priya`, 4th, about 12 min), the ask
	 *  running out in 2 minutes; `/duet/islands?invite=t-priya` answers it. */
	invite: 'invite',
	/** C-10 Only you (`#people/empty`): this phone is the only one in the room, nobody away. For C-10 only: the line
	 *  and the stage still name the moment's other singers, whom no other screen would find. */
	'people-empty': 'people-empty',
	/** G-20 Mine (`#now/songs`, party.js's seed): this phone's Valerie, then Total Eclipse of the Heart, Superstition
	 *  and Zombie, which couldn't be got ready. */
	'mine-seed': 'mine-seed',
	/** G-23 on the phone's next turn: I'm ready said; a duet with Priya joined; an open duet nobody claimed. */
	'deck-ready': 'deck-ready',
	'deck-duet': 'deck-duet',
	'deck-open': 'deck-open',
	/** G-25: the phone's song failed on stage (`-has-next`: with Jolene, another ready song of its, in the line), or
	 *  `-yielded`: its turn waits first in the line, picking (D-11). */
	failed: 'failed',
	'failed-has-next': 'failed-has-next',
	'failed-yielded': 'failed-yielded',
	/** S-10: any `(client)` page with Can't make songs open over it; the layout opens it on load (with `maker=off`). */
	cantmake: 'cantmake',
	/** T-01 at any moment: the party not started and nothing on stage, so the TV shows Attract (T-01 §2's crowds). */
	'T-01': 'T-01',
	/** T-01 (#2587): a newcomer just in; the box still starting; a new code with the old one struck; the room at its cap. */
	'T-01/joined': 'T-01/joined',
	'T-01/waiting': 'T-01/waiting',
	'T-01/expired': 'T-01/expired',
	'T-01/full': 'T-01/full',
	/** T-02 (ENC-TVL-602): between songs (the song on stage just ended, nobody up yet); with an open duet in the line, a
	 *  newcomer just in, or the next song on hold. */
	'T-02': 'T-02',
	'T-02/open': 'T-02/open',
	'T-02/join': 'T-02/join',
	'T-02/held': 'T-02/held',
	/** T-02 (#2853, the prototype's `#T-02/empty`, `/notice`, `/nospace`): nobody in the line (Up for grabs); Alex just
	 *  took host and locked Skip, both notices up; the box nearly out of space. */
	'T-02/empty': 'T-02/empty',
	'T-02/notice': 'T-02/notice',
	'T-02/nospace': 'T-02/nospace',
	/** T-06 (#2115): T-02 with its band up: the song on stage was just skipped by someone here, or couldn't play. */
	'T-06/skipped': 'T-06/skipped',
	'T-06/failed': 'T-06/failed',
	/** T-11 (#2121): between songs, someone asked for the night so far, so the TV shows its 10 s card with the moment's
	 *  recap (D-17). */
	'T-11': 'T-11',
	/** T-08 (#2118): someone on Ready for tonight played the test tone, and the room hasn't answered yet (D-13). */
	'T-08': 'T-08',
	/** T-03 (#2112): the first turn in the line takes the stage in its 5 s intro; `/duet` a duet (Bartholomew &
	 *  Anne-Marie at a crowd moment, else Priya & Mina), `/room` a room song, `/last` the night's last song. */
	'T-03': 'T-03',
	'T-03/duet': 'T-03/duet',
	'T-03/room': 'T-03/room',
	'T-03/last': 'T-03/last',
	/** T-09 (#2119): the night just changed to that phase, between songs, so the TV shows its 8 s card (D-22). */
	'T-09/warmup': 'T-09/warmup',
	'T-09/peak': 'T-09/peak',
	'T-09/late': 'T-09/late',
	/** T-05 at any moment with a song on stage: that song is still being made (stems working); `/error`, its vocals
	 *  step failed. */
	'T-05': 'T-05',
	'T-05/error': 'T-05/error',
	/** T-10 (#2120): a crate was just featured, between songs, so the TV shows its 10 s card (D-09); `long` names it
	 *  at the 24-character cap. */
	'T-10': 'T-10',
	'T-10/long': 'T-10/long',
	/** T-04 (ENC-TVS-604): the moment's own song on stage, as it is (the prototype's `#T-04`); paused by the host (else
	 *  Alex), as `paused`; the last 20 s with someone next; no lyrics. */
	'T-04': 'T-04',
	'T-04/paused': 'paused',
	// The prototype's `#T-06/paused`: the same paused stage, its Paused band over it (01 §2's T-04 and T-06 pairs).
	'T-06/paused': 'paused',
	'T-04/soon': 'T-04/soon',
	'T-04/nolyrics': 'T-04/nolyrics',
	/** T-12 (#2122): the night was just ended (D-23), so the reel starts from the load; `end` is long past its last
	 *  card, on Thanks for singing; `private`, at the finale, Priya opted out of being named (OPEN-Q10). */
	'T-12': 'T-12',
	'T-12/end': 'T-12/end',
	'T-12/private': 'T-12/private',
	/** T-07: the room is unchanged; the `/tv` page reads it and holds its sound blocked until a press. */
	'T-07': 'T-07',
	/** T-04 slice 2: the singer has moved the key up 2 (the audio must follow, in tune). */
	'T-04/key-up': 'T-04/key-up',
	/** T-04 slice 3: a top-mode notice mid-song (the host locked the room), live for its 5 s from the load. */
	'T-04/notice': 'T-04/notice',
	/** T-04's other prototype frames (#2876): a duet on stage (the duet moment's, or Bartholomew & Anne-Marie at a
	 *  crowd); a cheer wave just sent; an instrumental stretch. `slow` is the room as it is: the slow network is the
	 *  TV's own, its song's audio slow to come (a spec holds the route), and it shows Catching up. */
	'T-04/duet': 'T-04/duet',
	'T-04/wave': 'T-04/wave',
	'T-04/instrumental': 'T-04/instrumental',
	'T-04/slow': 'T-04/slow',
	// 00-shell §7 (GAP-A10): the admin block. The admin page builds these itself ($lib/admin/fixtures); here they are
	// only accepted, and leave the room as it is, except `first`, H-03's first run of the same box (fixtures.ts).
	...(Object.fromEntries(ADMIN_STATES.map((s) => [s, s])) as { [S in AdminState]: S })
} as const;

export const isMoment = (v: unknown): v is Moment =>
	typeof v === 'string' && (MOMENTS as readonly string[]).includes(v);
export const isOverrideKey = (k: string): k is OverrideKey =>
	k === 'drift' || k === 'extras' || k === 'clock' || Object.hasOwn(OVERRIDES, k);
export const isStateName = (v: string): v is keyof typeof STATES => Object.hasOwn(STATES, v);
