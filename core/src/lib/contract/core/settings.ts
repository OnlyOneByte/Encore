// The root config layer: `EffectiveSettings` (global + room) is what every client renders and what
// `queue:sync` carries. Scope rules and sentinels: see docs/SERVER.md#settings-scopes.

import {
	DEFAULT_ENGINE,
	DEFAULT_MODEL,
	SEPARATOR_ENGINES,
	qualityRank,
	type SeparatorEngineId
} from '../lyrics/separators';
import { makeRegistry } from './registry';
import { admitted, clampedInt, keptBoolean, normalizeFields, type FieldRules } from './field-rules';
import { clampGuideLevel } from '../lyrics/guide-level';
import { DEFAULT_QUEUE_ORDER, isQueueOrder, type QueueOrderId } from '../queue/queue-order';
import { DEFAULT_MODEL_PROFILE, type ModelProfile } from './model-profile';
import {
	DEFAULT_PRESENCE_GRACE_MINUTES,
	MAX_PRESENCE_GRACE_MINUTES,
	MIN_PRESENCE_GRACE_MINUTES
} from '../queue/membership';
import {
	DEFAULT_LYRICS_BALL,
	DEFAULT_LYRICS_CASE,
	DEFAULT_LYRICS_FONT,
	DEFAULT_LYRICS_HIGHLIGHT,
	DEFAULT_LYRICS_LEAD_MS,
	DEFAULT_LYRICS_LINES_AFTER,
	DEFAULT_LYRICS_LINES_BEFORE,
	DEFAULT_LYRICS_SCALE_PCT,
	MAX_LYRICS_LEAD_MS,
	MAX_LYRICS_LINES_AFTER,
	MAX_LYRICS_LINES_BEFORE,
	MAX_LYRICS_SCALE_PCT,
	MIN_LYRICS_LEAD_MS,
	MIN_LYRICS_SCALE_PCT,
	getLyricsBallStyle,
	getLyricsHighlight,
	isValidLyricsBall,
	isValidLyricsCase,
	isValidLyricsFont,
	isValidLyricsHighlight,
	type LyricsBallStyleId,
	type LyricsCaseId,
	type LyricsFontId,
	type LyricsHighlightId
} from '../lyrics/lyrics-engines';
// TYPE-ONLY: lyrics.ts is dependency-free, and a value import is the first edge to compromise that.
import type { LyricsTiming } from '../lyrics/lyrics';

/** The box-wide settings. The model fields moved to the model profile (D-15). See docs/SERVER.md#settings-scopes. */
export interface GlobalSettings {
	/** `''` means "not declared": fall back to the env var, then to the address the TV was opened at. */
	joinOrigin: string;
	/** In flight at once — never a lifetime quota. */
	maxProcessesPerSinger: number;
	/** Most phones in one party (D-18, R7); 0 = no cap. `ENCORE_MAX_PHONES` overrides it. */
	maxPhones: number;
}

/** A-16's stepper bound on the number itself; no cap is spelled 0 (D-18). */
export const MAX_PHONES_CEILING = 40;

/** No cap, and it INVERTS every ordinary comparison. See docs/SERVER.md#settings-scopes. */
export const PROCESSES_UNCAPPED = 0;
/** A bound on the NUMBER ITSELF; uncapped is spelled 0. See docs/SERVER.md#settings-scopes. */
export const MAX_PROCESSES_PER_SINGER_CEILING = 20;

export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
	joinOrigin: '',
	maxProcessesPerSinger: 3,
	maxPhones: 20
};

/** `null` when it cannot be an origin; `''` survives as `''`, so a caller can tell cleared from rejected. */
export function normalizeJoinOrigin(input: unknown): string | null {
	if (typeof input !== 'string') return null;
	const raw = input.trim();
	if (!raw) return '';
	let parsed: URL;
	try {
		parsed = new URL(raw);
	} catch {
		return null;
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
	return parsed.origin;
}

/** `null` = keep the current value. A negative is REJECTED rather than clamped, because 0 means uncapped. */
export function normalizeMaxProcesses(input: unknown): number | null {
	if (typeof input !== 'number' || !Number.isFinite(input)) return null;
	const n = Math.floor(input);
	if (n < 0 || n > MAX_PROCESSES_PER_SINGER_CEILING) return null;
	return n;
}

const GLOBAL_FIELD_RULES: FieldRules<GlobalSettings> = {
	// An unusable origin keeps the current one: re-enabling auto-detection puts `localhost` in the QR.
	joinOrigin: (input, base) => normalizeJoinOrigin(input) ?? base,
	maxProcessesPerSinger: (input, base) => normalizeMaxProcesses(input) ?? base,
	// 0 (no cap) or 4..40, the A-16 stepper's range; anything else keeps the current value.
	maxPhones: (input, base) =>
		typeof input === 'number' && Number.isInteger(input) && (input === 0 || (input >= 4 && input <= MAX_PHONES_CEILING))
			? input
			: base
};

/** A caller patching existing settings MUST pass the current values as `base`.
 *  See docs/SERVER.md#contract-boundary. */
export function normalizeGlobalSettings(
	input: Partial<GlobalSettings> | null | undefined,
	base: GlobalSettings = DEFAULT_GLOBAL_SETTINGS
): GlobalSettings {
	return normalizeFields(GLOBAL_FIELD_RULES, input, base);
}

// A setting belongs in the ROOM layer only when two rooms on one core could want different values.

/** How the TV shows song progress: D-44's `tvOnScreen.progress`, on or off. */
export const TV_PROGRESS_STYLES = [
	{ id: 'edge', label: "Under the singer's name", note: "A line under the singer's pill. No numbers." },
	{ id: 'off', label: 'Off', note: 'No progress on the TV. The phone still shows it.' }
] as const;

export type TvProgressStyle = (typeof TV_PROGRESS_STYLES)[number]['id'];

const tvProgressRegistry = makeRegistry(TV_PROGRESS_STYLES);

/** @knipignore The registry's `get` half. A registry ships its accessor whether or not a caller has
 *  needed it yet — that rule is what stops a new entry being added with no way to resolve it — and
 *  `tests/unit/contract/barrel-surface.test.ts` pins it as public surface. */
export function getTvProgressStyle(id: string): (typeof TV_PROGRESS_STYLES)[number] | undefined {
	return tvProgressRegistry.get(id);
}

export function isTvProgressStyle(v: unknown): v is TvProgressStyle {
	return tvProgressRegistry.isValid(v);
}

/** A song's own background override (`PlaybackState`); the room's is `tvBehind` (D-44). */
export {
	TV_BACKGROUND_STYLES,
	getTvBackgroundStyle,
	isTvBackgroundStyle,
	type TvBackgroundStyle
} from '../presentation/tv-background';

/** Song colours' shapes, the TV's renderer catalogue. ADMISSION RULE: an entry must be a pure function of the song's position and its
 *  precomputed energy envelope, and must not assert it draws a spectrum, which nothing measures — which is why
 *  bars and a scope are absent. */
export const TV_VISUALIZERS = [
	{ id: 'glow', label: 'Glow', note: "Three soft glows in the song's colours, swelling on the beat." },
	{
		id: 'plasma',
		label: 'Plasma',
		note: 'Slow interference field, drifting. The demoscene classic.'
	},
	{
		id: 'starfield',
		label: 'Starfield',
		note: 'Flying through stars. What the old media players did while a track played.'
	},
	{ id: 'moire', label: 'Ripples', note: 'Concentric rings interfering with each other.' },
	{ id: 'lissajous', label: 'Phase curves', note: 'Looping curves that draw and redraw themselves.' }
] as const;

export type TvVisualizerId = (typeof TV_VISUALIZERS)[number]['id'];

const tvVisualizerRegistry = makeRegistry(TV_VISUALIZERS);

/** @knipignore The registry's `get` half — see `getTvProgressStyle` above for why it ships unused. */
export function getTvVisualizer(id: string): (typeof TV_VISUALIZERS)[number] | undefined {
	return tvVisualizerRegistry.get(id);
}

export function isTvVisualizer(v: unknown): v is TvVisualizerId {
	return tvVisualizerRegistry.isValid(v);
}

export interface RoomSettings {
	/** The ONE room setting that is not a render-time choice, so a write MUST re-derive the live queue. */
	queueOrder: QueueOrderId;
	/** Which progress treatment the TV renders. */
	tvProgressStyle: TvProgressStyle;
	/** D-44: what the TV draws behind the words, and whether it dims at late night. */
	tvBehind: TvBehind;
	tvDimLate: boolean;
	/** D-44's `tvOnScreen.next`, `.qr` and `.code`. */
	tvNextMode: 'end' | 'always' | 'off';
	tvQrMode: 'between' | 'always' | 'off';
	tvCodeShown: boolean;
	/** A separate boolean and NOT a `songIntroMs === 0` sentinel, which would destroy the dialled-in
	 *  duration on toggle off. */
	songIntroEnabled: boolean;
	/** How long the intro card holds, in ms (integer; surfaced in seconds). */
	songIntroMs: number;
	/** Read ONLY through `resolveLyricsPresentation`. See docs/SERVER.md#settings-scopes. */
	lyricsBall: LyricsBallStyleId;
	lyricsHighlight: LyricsHighlightId;
	/** How far ahead of the audio the highlight runs, in ms. See `DEFAULT_LYRICS_LEAD_MS`. */
	lyricsLeadMs: number;
	/** Read STRAIGHT off the room: routing it through the resolver would dilute what `clamped` means. */
	lyricsScalePct: number;
	lyricsFont: LyricsFontId;
	lyricsCase: LyricsCaseId;
	/** Whether the TV prints a lyric's romanized reading under it (proposal 46). ON by default; it only ever shows
	 *  under a line with non-Latin letters, and a romanization-only sheet is the lyric itself, so it stays. */
	lyricsRomanization: boolean;
	/** Whether the TV shows a lyric's English translation (proposal 49). OFF by default. */
	lyricsTranslation: boolean;
	/** Lines of already-sung context above the current one, and of upcoming lyric below it. */
	lyricsLinesBefore: number;
	lyricsLinesAfter: number;
	/** 0..1 — how loud the original vocals sit when a song carries no per-song override. */
	guideLevelDefault: number;
	/** Whether this room pulls loud outlier songs DOWN toward the library level. Attenuate-only. */
	loudnessNormalization: boolean;
	/** Applies once the last socket drops AND the last pending song leaves the queue.
	 *  See docs/SERVER.md#membership-and-presence. */
	presenceGraceMinutes: number;
	/** Whether guests' reactions float up the side of the TV. ON by default; off also hides the phones' row. */
	tvReactions: boolean;
	/** Whether the TV cues the room in on the chorus and draws its lines in the room's colour (proposal 38). OFF by
	 *  default (#1513). */
	tvChorus: boolean;
	/** "Suggest songs when nobody's queued": Up for grabs in the TV lobby (proposal 42). ON by default. */
	upForGrabs: boolean;
	/** Who can skip the song on stage (#1571): anyone in the room, the default, or only its singer. */
	whoCanSkip: WhoCanSkip;
	/** The You're-up countdown in seconds (OD-08, D-31); 0 = tap only. The phone sends the start; the server never does. */
	autoStartSec: number;
	/** D-43: songs a guest may have waiting; null = No limit. */
	songsPerGuest: 3 | 5 | null;
	/** D-43: where the box sends the sound. */
	audioOutput: 'tv' | 'soundbar' | 'box';
	/** D-43: how much of a song plays before its first words, as the phone offers it. */
	songIntro: 'short' | 'full';
	/** D-22's phase times, minutes after local midnight; late may pass 1440 (after midnight) and is after peak. */
	phasePeakAt: number;
	phaseLateAt: number;
}

export type TvBehind = 'beat' | 'one' | 'viz';
const isTvBehind = (v: unknown): v is TvBehind => v === 'beat' || v === 'one' || v === 'viz';
const isTvNextMode = (v: unknown): v is RoomSettings['tvNextMode'] => v === 'end' || v === 'always' || v === 'off';
const isTvQrMode = (v: unknown): v is RoomSettings['tvQrMode'] => v === 'between' || v === 'always' || v === 'off';

export type WhoCanSkip = 'everyone' | 'singer';
const isWhoCanSkip = (v: unknown): v is WhoCanSkip => v === 'everyone' || v === 'singer';
const isSongsPerGuest = (v: unknown): v is 3 | 5 | null => v === 3 || v === 5 || v === null;
const isAudioOutput = (v: unknown): v is 'tv' | 'soundbar' | 'box' => v === 'tv' || v === 'soundbar' || v === 'box';
const isSongIntro = (v: unknown): v is 'short' | 'full' => v === 'short' || v === 'full';
/** The last minute a phase time may name: 23:59 the next day. */
const MAX_PHASE_AT = 2879;

export const MIN_SONG_INTRO_MS = 500;
export const MAX_SONG_INTRO_MS = 10_000;

const DEFAULT_AUTO_START_SEC = 5;
const MAX_AUTO_START_SEC = 30;

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
	queueOrder: DEFAULT_QUEUE_ORDER,
	tvProgressStyle: 'edge',
	tvBehind: 'beat',
	tvDimLate: true,
	tvNextMode: 'end',
	tvQrMode: 'between',
	tvCodeShown: true,
	songIntroEnabled: true,
	songIntroMs: 2500,
	lyricsBall: DEFAULT_LYRICS_BALL,
	lyricsHighlight: DEFAULT_LYRICS_HIGHLIGHT,
	lyricsLeadMs: DEFAULT_LYRICS_LEAD_MS,
	lyricsScalePct: DEFAULT_LYRICS_SCALE_PCT,
	lyricsFont: DEFAULT_LYRICS_FONT,
	lyricsCase: DEFAULT_LYRICS_CASE,
	lyricsRomanization: true,
	lyricsTranslation: false,
	lyricsLinesBefore: DEFAULT_LYRICS_LINES_BEFORE,
	lyricsLinesAfter: DEFAULT_LYRICS_LINES_AFTER,
	guideLevelDefault: 0.35,
	loudnessNormalization: false,
	presenceGraceMinutes: DEFAULT_PRESENCE_GRACE_MINUTES,
	tvReactions: true,
	tvChorus: false,
	upForGrabs: true,
	whoCanSkip: 'everyone',
	autoStartSec: DEFAULT_AUTO_START_SEC,
	songsPerGuest: 3,
	audioOutput: 'tv',
	songIntro: 'short',
	phasePeakAt: 1320,
	phaseLateAt: 1470
};

/** The hold the TV applies: 0 when the intro is off, which the controller's hard-cut branch handles. */
export function effectiveSongIntroMs(room: Pick<RoomSettings, 'songIntroEnabled' | 'songIntroMs'>): number {
	return room.songIntroEnabled ? room.songIntroMs : 0;
}

/** EVERY field falls back to the CURRENT room value. */
const ROOM_FIELD_RULES: FieldRules<RoomSettings> = {
	// An unlisted algorithm leaves the room on the one it is running, never swapping mid-party.
	queueOrder: admitted(isQueueOrder),
	tvProgressStyle: admitted(isTvProgressStyle),
	tvBehind: admitted(isTvBehind),
	tvDimLate: keptBoolean,
	tvNextMode: admitted(isTvNextMode),
	tvQrMode: admitted(isTvQrMode),
	tvCodeShown: keptBoolean,
	songIntroEnabled: keptBoolean,
	// 0 is deliberately BELOW the range: the boolean owns "off".
	songIntroMs: clampedInt(MIN_SONG_INTRO_MS, MAX_SONG_INTRO_MS),
	lyricsBall: admitted(isValidLyricsBall),
	lyricsHighlight: admitted(isValidLyricsHighlight),
	// Down to D-44's nudge of +1 s: a room whose TV shows words early may push them later.
	lyricsLeadMs: clampedInt(MIN_LYRICS_LEAD_MS, MAX_LYRICS_LEAD_MS),
	lyricsScalePct: clampedInt(MIN_LYRICS_SCALE_PCT, MAX_LYRICS_SCALE_PCT),
	lyricsFont: admitted(isValidLyricsFont),
	lyricsCase: admitted(isValidLyricsCase),
	lyricsRomanization: keptBoolean,
	lyricsTranslation: keptBoolean,
	// 0 is a real choice for both: a room may want no history, or nothing revealed ahead.
	lyricsLinesBefore: clampedInt(0, MAX_LYRICS_LINES_BEFORE),
	lyricsLinesAfter: clampedInt(0, MAX_LYRICS_LINES_AFTER),
	// NOT nullable: this is the floor a per-song override inherits, and it takes the OVERRIDE'S OWN rule, so
	// the room default and a per-song pick cannot round to different hundredths. `null` there is "unusable",
	// which is this table's "keep the current value".
	guideLevelDefault: (input, base) => (typeof input === 'number' ? (clampGuideLevel(input) ?? base) : base),
	loudnessNormalization: keptBoolean,
	// 0 IS a real choice (no grace at all), so it is a bound, not a rejected value.
	presenceGraceMinutes: clampedInt(MIN_PRESENCE_GRACE_MINUTES, MAX_PRESENCE_GRACE_MINUTES),
	tvReactions: keptBoolean,
	tvChorus: keptBoolean,
	upForGrabs: keptBoolean,
	whoCanSkip: admitted(isWhoCanSkip),
	autoStartSec: clampedInt(0, MAX_AUTO_START_SEC),
	songsPerGuest: admitted(isSongsPerGuest),
	audioOutput: admitted(isAudioOutput),
	songIntro: admitted(isSongIntro),
	// shortcut: each time is held to its range alone; PUT /api/room/settings refuses a late that is not after peak.
	phasePeakAt: clampedInt(0, MAX_PHASE_AT),
	phaseLateAt: clampedInt(0, MAX_PHASE_AT)
};

/** Coerce a partial/untrusted object to valid RoomSettings, falling back per-field. */
export function normalizeRoomSettings(
	input: Partial<RoomSettings> | null | undefined,
	base: RoomSettings = DEFAULT_ROOM_SETTINGS
): RoomSettings {
	return normalizeFields(ROOM_FIELD_RULES, input, base);
}

/** The layers as one payload — what a client renders and what `queue:sync` carries. */
export interface EffectiveSettings {
	global: GlobalSettings;
	room: RoomSettings;
	/** The model profile (D-15): the defaults every worker uses unless its own overrides change them. */
	profile: ModelProfile;
}

export const DEFAULT_EFFECTIVE_SETTINGS: EffectiveSettings = {
	global: DEFAULT_GLOBAL_SETTINGS,
	room: DEFAULT_ROOM_SETTINGS,
	profile: DEFAULT_MODEL_PROFILE
};

/** The profile's stem pairing, or the best live-selectable one under its quality ceiling (D-31). Downward-only. */
export function resolveProcessSeparator(settings: Pick<EffectiveSettings, 'profile'>): {
	engine: SeparatorEngineId;
	model: string;
} {
	const { engine: defaultEngine, model: defaultModel } = settings.profile.stems;
	const cap = settings.profile.maxQualityRank;
	if (cap === null || qualityRank(defaultEngine, defaultModel) <= cap) {
		return { engine: defaultEngine, model: defaultModel };
	}
	let best: { engine: SeparatorEngineId; model: string; rank: number } | null = null;
	for (const engine of SEPARATOR_ENGINES) {
		if (!engine.liveSelectable) continue;
		for (const model of engine.models) {
			const rank = qualityRank(engine.id, model.id);
			if (rank === 0 || rank > cap) continue;
			if (!best || rank > best.rank) best = { engine: engine.id, model: model.id, rank };
		}
	}
	return best ? { engine: best.engine, model: best.model } : { engine: DEFAULT_ENGINE, model: DEFAULT_MODEL };
}

/** What the TV should actually render for lyrics, after the room's request meets the box's reality. */
export interface LyricsPresentation {
	ball: LyricsBallStyleId;
	highlight: LyricsHighlightId;
	/** Seconds, because that is the unit the overlay and the position telemetry both work in. */
	leadSec: number;
	/** True when the room asked for what the words cannot support, so Settings can say so rather than show a
	 *  control that silently does nothing. With no song passed, only the fleet-wide half applies. */
	clamped: boolean;
}

/**
 * DOWNWARD-ONLY against TWO independent bounds of which only one is config; an absent `songTiming` means
 * UNKNOWN and does not clamp. Reads `needsWords`/`granularity` off the registries rather than testing style
 * ids, so adding a style stays a registry entry. See docs/SERVER.md#settings-scopes.
 */
export function resolveLyricsPresentation(
	settings: EffectiveSettings,
	songTiming?: LyricsTiming | null
): LyricsPresentation {
	const { lyricsBall, lyricsHighlight, lyricsLeadMs } = settings.room;
	const leadSec = lyricsLeadMs / 1000;
	const fleetProducesWords = settings.profile.align.mode === 'word';
	// Unknown reads as "do not clamp".
	const songHasWords = songTiming === undefined || songTiming === null || songTiming === 'word';
	const wordsAvailable = fleetProducesWords && songHasWords;
	if (wordsAvailable) return { ball: lyricsBall, highlight: lyricsHighlight, leadSec, clamped: false };

	// Line-only timings: degrade rather than render a mark with no anchor.
	const ballNeedsWords = getLyricsBallStyle(lyricsBall)?.needsWords ?? false;
	const highlightNeedsWords = getLyricsHighlight(lyricsHighlight)?.granularity === 'word';
	return {
		ball: ballNeedsWords ? 'off' : lyricsBall,
		// `line`, not `off`: the room still asked to be shown where it is, and line timing can honour that.
		highlight: highlightNeedsWords ? 'line' : lyricsHighlight,
		leadSec,
		clamped: ballNeedsWords || highlightNeedsWords
	};
}
