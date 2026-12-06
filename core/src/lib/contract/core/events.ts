// The wire contract between core, phones, TV and workers. See docs/ARCHITECTURE.md §3, §7.

import type { Media, QueueEntry, Singer, PlaybackState, JobType, SelectionRecord } from './types';
import type { ServerPatch, ClientCommand } from './ops';
import type { ReactionKind } from '../ops';
import type { LyricsCandidate } from '../lyrics/lyrics';
import type { SongProfile } from '../process/song-profile';
import type { EffectiveSettings, TvBackgroundStyle } from './settings';
import { capText } from './text';

// THE TENANCY BOUNDARY for broadcasts. See docs/SERVER.md#authority-and-the-hub.
export function roomTopic(roomId: string): string {
	return `room:${roomId}`;
}

/** The served room's TELEVISIONS only. A separate pub/sub topic rather than a filter at send time: the phone client
 *  never subscribes to it, so it never hears a TV-only frame. `role=tv` is a client-supplied query param, so this
 *  keeps TV frames off phones, not secret from the LAN. */
export function roomTvTopic(roomId: string): string {
	return `${roomTopic(roomId)}:tv`;
}

/** D-06's five kinds (`contract/ops.ts`) with their labels, in the order the old phone lays the buttons out: the
 *  first four are the Cheer tray, all of them the More sheet. The old screens read this; the new ones label the kinds
 *  from their own catalogue. */
export const REACTIONS = [
	{ id: 'clap', label: 'Clap' },
	{ id: 'love', label: 'Love' },
	{ id: 'fire', label: 'On fire' },
	{ id: 'star', label: 'Star' },
	{ id: 'again', label: 'Again!' }
] as const satisfies readonly { id: ReactionKind; label: string }[];

export type MediaStatus =
	| 'queued'
	| 'downloading'
	| 'separating'
	| 'aligning'
	| 'ready'
	| 'failed'
	// A distinct TERMINAL status: `failed` would tell a guest their own deliberate act was a failure, and
	// any non-terminal value re-strands the row.
	| 'canceled';

/** IN ORDER — the one axis both sides position themselves on, so a second copy is how they drift.
 *  `failed` and `canceled` are absent: they are exits from the line, not stops on it. */
export const MEDIA_STAGES = ['queued', 'downloading', 'separating', 'aligning', 'ready'] as const;

export type MediaStage = (typeof MEDIA_STAGES)[number];

/** Position on `MEDIA_STAGES`, or -1 for a status that is not on the line (failed / canceled). */
export function mediaStagePosition(status: MediaStatus): number {
	return (MEDIA_STAGES as readonly string[]).indexOf(status);
}

// A singer safe to broadcast (no sessionToken).
export type PublicSinger = Omit<Singer, 'sessionToken'>;

/** The WebSocket close code for "this socket's singer left the room" (server.ts, on a Leave from any tab). The phone
 *  reads it as a session ending, not a dropped link, so it asks /api/me without showing "Reconnecting…". */
export const LEFT_CLOSE_CODE = 4001;
/** A `/tv` the host removed on the Screens page: it stops reconnecting and says so. Opened again, it is a new screen. */
export const TV_REMOVED_CLOSE_CODE = 4002;
/** A `/tv` whose storage id another live device also sent (a restored backup): it mints a new id and reconnects. */
export const TV_RESCREEN_CLOSE_CODE = 4004;
/** What a `/tv` shows: the whole stage, only the words (a singer's monitor), or the Up next board (who is singing,
 *  the next turns and the QR, for a kitchen or a hallway). The room's TV always shows everything. */
export const TV_SHOWS = ['all', 'words', 'board'] as const;
export type TvShow = (typeof TV_SHOWS)[number];

// core -> all clients (broadcasts)
export type ServerEvent =
	| { type: 'queue:patch'; patch: ServerPatch }
	// Optional, so a client joining mid-party has the full picture immediately.
	| {
			type: 'queue:sync';
			rev: number;
			entries: QueueEntry[];
			singers?: PublicSinger[];
			// The QUEUED songs only; the library is fetched over HTTP.
			media?: Media[];
			// Measured LUFS of every song in the library, for the TV's loudness median.
			loudness?: number[];
			online?: string[];
			away?: string[];
			settings?: EffectiveSettings;
			// Whether any connected worker can make karaoke at the room's quality (`WorkerHub.canMake`, after a 10 s grace
			// on loss). A boolean only: no worker ids, hosts or counts. OMITTED means "no info", so a client keeps its own.
			canMake?: boolean;
			// Whether any connected worker can FETCH a search result (`WorkerHub.canFetch`, same grace). A library upload
			// needs no fetch, so a box with no yt-dlp can make while this is false. A boolean only, like `canMake`.
			canFetch?: boolean;
			// Up for grabs (proposal 42): at most three ready songs for the lobby, present only while nothing is queued and
			// the host's switch is on. Songs only: no singer id, name or colour ever rides here.
			upForGrabs?: UpForGrabsSong[];
	  }
	| { type: 'playback:state'; state: PlaybackState; rev: number }
	| { type: 'nowplaying:changed'; current: QueueEntry | null; upNext: QueueEntry | null }
	// `unservable` separates "processing soon" from "stuck forever" — no connected worker advertises the
	// capability. See docs/SERVER.md#idempotency-and-the-process-cap.
	// `requestedBy` is the singer who ASKED for this work, when one did. The STATUS stays room-wide — every phone
	// needs it to draw the right row — but a notice whose imperative is "try again" belongs to the guest who asked,
	// and without this field every phone in the room was told to retry a song it had never heard of. ABSENT means
	// nobody in particular asked (an internal or admin-side process), which clients read as "tell everyone".
	| {
			type: 'media:status';
			mediaId: string;
			status: MediaStatus;
			pct: number;
			/** Seconds until ready; absent when unknown, and -1 when the job is well past it (`jobs/eta.ts`). */
			etaSec?: number;
			/** That wait in the phone's words (`waitPhrase`), so the TV lobby prints it as is; absent with no estimate. */
			wait?: string;
			unservable?: boolean;
			requestedBy?: string;
			// On `failed` only: the song's row, so a phone that never fetched it can name it in the notice.
			media?: Media;
			// A failure the room was already told about, re-sent because its CAUSE changed (a maker joined): every
			// phone redraws the row, and nobody is told "try again" a second time.
			restated?: boolean;
	  }
	| { type: 'singer:joined'; singer: PublicSinger }
	| { type: 'singer:left'; singerId: string }
	// FULL SNAPSHOTS, never deltas: an idempotent snapshot cannot drift after a dropped frame.
	| { type: 'singer:presence'; online: string[]; away: string[] }
	| { type: 'settings:changed'; settings: EffectiveSettings }
	| { type: 'op:reject'; clientOpId: string; reason: string }
	// shim: legacy-adapter. The join code rotated (D-19); the old TV reloads its server-rendered QR. Carries no code.
	| { type: 'room:code' }
	// The old TV's float, in a `cheers` delta's `legacy` and never a phone's (ws/room.ts). `color` rides along so the
	// TV draws the disc without a directory lookup.
	| { type: 'room:reacted'; singerId: string; kind: ReactionKind; color: string }
	// To the ORIGIN only: a transport command named a song that is no longer current, so nothing happened.
	// `singerOnly`: the song IS current, but its key and guide are its singer's and the sender is someone else.
	| { type: 'player:stale'; cmd: TargetedCommand['cmd']; singerOnly?: true }
	// To the ORIGIN only: someone else's song, and the room's host locked this control (D-02), so nothing happened.
	| { type: 'player:locked'; cmd: PlayerCommand['cmd'] }
	// To ONE TV socket, on connect and whenever its answer moves: `mine: false` is a copy, whose telemetry the server
	// ignores; `tvOnline: false` means the seat's screen has no live socket right now; `next`: this copy is the room's
	// TV, back mid-song, and takes the seat at the next song. See server/rooms/tv-seat.ts.
	| { type: 'tv:seat'; mine: boolean; tvOnline: boolean; next: boolean }
	// To ONE TV socket on connect, and to every TV socket when it moves: would a tap of "Make this the TV" take the seat
	// (DL-BLD-65, `tapNamesTv`)? The old /tv's copy hides its button while it would not.
	| { type: 'tv:tap'; canTap: boolean }
	// To ONE TV socket, on connect and whenever the host changes it: what this screen shows. See docs/SERVER.md#screens.
	| { type: 'tv:show'; show: TvShow }
	// TV-ONLY, ~4 Hz: the seat's playhead as core received it (`serverAt`, core's ms clock), for copies to follow.
	| { type: 'tv:clock'; entryId: string; positionSec: number; serverAt: number }
	// To the ORIGIN only: the answer to its `tv:ping`, so a copy can learn its offset to core's clock. `serverAt` is
	// core's monotonic clock (a copy following `tv:clock`); `wallAt` is core's wall clock, the one every TV deadline is
	// set on (reel start, intro end, notice expiry), which a clock sync after boot moves and the monotonic one doesn't.
	| { type: 'tv:pong'; t0: number; serverAt: number; wallAt: number }
	// TV-ONLY, on the host's "Show the night": the room's recap, built from what the room saw. See docs/SERVER.md#tonight.
	| { type: 'tv:tonight'; tonight: Tonight }
	// To the room's TV seat only: the host's test sound on Ready for tonight (proposal 39). The TV answers `tv:audio`.
	| { type: 'tv:chime' };

/** A singer the TV may name: one who kept their nights. */
export interface TonightSinger {
	name: string;
	color: string;
}

export interface TonightSong {
	title: string;
	singer: TonightSinger;
}

/** One Up for grabs song. `artist` is `''` when it isn't known. */
export interface UpForGrabsSong {
	mediaId: string;
	title: string;
	artist: string;
}

/** The room's night on the TV. Never a ranking, and never anyone who said "Don't keep my nights": with any such turn in
 *  the night, `singers` and `cheers` are absent and only `songs` is shown. */
export interface Tonight {
	songs: number;
	singers?: number;
	cheers?: number;
	/** The night's first and last song, only when its singer may be named. `last` is absent with one song. */
	first?: TonightSong;
	last?: TonightSong;
	/** Who sang, in the order they first sang. No counts. */
	everyone: TonightSinger[];
}

// phone/TV -> core. Every value is an ABSOLUTE target, clamped or allowlisted SERVER-side, and `null`
// clears the per-song override rather than meaning zero.
export type PlayerCommand =
	| { cmd: 'play' }
	| { cmd: 'pause' }
	// The TRANSPORT names the entry it was pressed on, and the server drops one that is no longer current: two
	// phones tapping skip at the end of a song must take one song, not the next singer's turn too.
	| { cmd: 'skip'; entryId: string }
	| { cmd: 'restart'; entryId: string }
	| { cmd: 'seek'; positionSec: number; entryId: string }
	// Clamped to ±MAX_KEY_SHIFT, and only accepted once the song's stems are ready. Per-song, so it names its
	// song too: a late key tap must not re-pitch the next singer's song over their On deck preset.
	| { cmd: 'key'; semitones: number; entryId: string }
	| { cmd: 'background'; style: TvBackgroundStyle | null }
	// 0..1, and only accepted for a song that actually has a vocals stem.
	| { cmd: 'guide'; level: number | null; entryId: string };

/** The commands that name the song they were pressed on; the server drops one naming a song that has gone. */
export type TargetedCommand = Extract<PlayerCommand, { entryId: string }>;

/** How long the TV's Skipped notice stands. SHARED because the server holds the next song for it: the TV releases the
 *  hold with `tv:telemetry` `resume` when the notice clears, and the server releases it itself if that never comes. */
export const SKIP_NOTICE_MS = 4000;

export type ClientEvent =
	| { type: 'queue:command'; command: ClientCommand }
	| { type: 'tv:telemetry'; positionSec: number; status: string; entryId?: string }
	// "Make this the TV": the sending screen takes the room's seat.
	| { type: 'tv:claim' }
	// A copy timing its offset to core's clock; `t0` is echoed back in `tv:pong`.
	| { type: 'tv:ping'; t0: number }
	// A copy's own distance from the TV's clock (copy minus TV, ms), every few seconds, for the host's Screens page.
	| { type: 'tv:drift'; ms: number }
	// D-47: a screen's sound. `blocked` while its AudioContext stays suspended after `resume()` (04 TV-32), false once a
	// sound played. The room's TV's feeds Ready for tonight's `sound` check and, mirrored, the T-07 scene.
	| { type: 'tv:audio'; blocked: boolean }
	// D-37: can this TV change a song's key? False with no `AudioWorklet` (a page not in a secure context). The seat's own.
	| { type: 'tv:caps'; canKey: boolean }
	// D-48 (TV-66): this screen turned an extra off for its session, measured on its own frames (`frame-guard.ts`).
	| { type: 'tv:extra-off'; key: string; reason: 'fps' | 'long-frames'; medianFps: number; longFrames: number };

/**
 * One separation model a worker offers, for rendering a picker.
 *
 * METADATA ONLY — routing does not read this. A model is routed on the capability token
 * `stems:model:<token>` that arrives in the same frame's `capabilities`, which the existing dispatch
 * already matches on; a published score is not a routing input.
 */
export interface SeparatorOffer {
	/** Stable token, recorded in `job_attempts.model` and sent back as `JobParams.model`. */
	token: string;
	label: string;
	/** `VR` / `MDX` / `MDXC` / `Demucs`. */
	architecture: string;
	/**
	 * UPSTREAM'S published figure, not this project's measurement, and not comparable to
	 * `docs/benchmarks/stem-separation` — those are plain SDR, these are museval BSS-eval on tracks we did
	 * not choose. Fine for ranking a hundred unknowns; do not label it "measured" in the UI.
	 */
	upstreamInstrumentalSdr?: number;
	upstreamVocalsSdr?: number;
	/**
	 * `declared` when the model's own metadata names its stems, `unknown` when the worker determines them
	 * from the audio. Either way the worker VERIFIES from the audio before publishing — this says only
	 * whether there was a hint to start from, which is worth surfacing for an exotic pick.
	 */
	roleSource?: 'declared' | 'unknown';
}

/**
 * A `SeparatorOffer` unioned across the connected fleet, for a picker.
 *
 * Lives in the contract rather than beside the union that builds it, because the settings PAGE renders it —
 * and a component importing from `$lib/server` is what SvelteKit's server-module guard exists to stop.
 */
export interface OfferedModel extends SeparatorOffer {
	/** How many connected workers advertised this token. 1 means picking it pins the job to one box. */
	workerCount: number;
}

// The dial-home protocol: workers connect TO the core. The frame NAMES are mirrored in the worker's
// `protocol.py` and a parity guard holds the two unions equal.

// worker -> core
export type WorkerMessage =
	| {
			type: 'worker:hello';
			workerId: string;
			authToken?: string;
			capabilities: string[];
			concurrency: number;
			version: string;
			host?: WorkerHost;
			/** The worker's resolved profile. UNTRUSTED like the rest of the frame: `#onHello` keeps only the
			 *  well-shaped fields (`workerProfile`). */
			backend?: unknown;
			device?: unknown;
			threads?: unknown;
			vadThreads?: unknown;
			demucsJobs?: unknown;
			asrCompute?: unknown;
			warmup?: unknown;
			warmSeparator?: unknown;
			handSet?: unknown;
			/** What the worker knows is broken or off at boot (proposal 39). UNTRUSTED: `workerNotes` keeps the
			 *  well-shaped entries. */
			warnings?: unknown;
			/** Slots per lane (#1176), so a download never waits behind a separation. UNTRUSTED: `workerLanes`
			 *  keeps only a well-shaped pair; without one the worker has the single `concurrency` count. */
			lanes?: unknown;
	  }
	| {
			/** The answer to `worker:config` (D-15 B7): applied, or the one line saying why not, which the admin sees
			 *  and the change is rolled back on. `restarting`: it exits to take it and comes back. */
			type: 'worker:config-ack';
			workerId: string;
			configId: string;
			ok: boolean;
			error?: string;
			restarting?: boolean;
	  }
	| {
			/** The FULL current set of notes, after the worker's lyrics check or a `worker:recheck`. Replace, never
			 *  merge: an empty list means nothing is wrong now. */
			type: 'worker:warnings';
			workerId: string;
			warnings: unknown;
	  }
	| {
			/**
			 * The selectable separation models a worker can run, sent AFTER `worker:hello` rather than in it.
			 *
			 * WHY A SECOND FRAME. Enumerating the worker's model zoo probes torch, the ONNX runtime and the
			 * accelerator, and downloads a catalogue on first run — measured at 4.8 s. Registration must not
			 * wait for a picker's contents, so the worker joins with its base capabilities and follows up.
			 *
			 * `capabilities` REPEATS the full set rather than sending a delta, so applying it is idempotent: a
			 * dropped or duplicated frame cannot leave a half-updated view. Replace, never merge.
			 */
			type: 'worker:catalogue';
			workerId: string;
			capabilities: string[];
			separators: SeparatorOffer[];
			/** D-15 B4's per-kind lists. UNTRUSTED: `workerCatalogue` keeps the well-shaped entries. */
			stems?: unknown;
			aligners?: unknown;
			asr?: unknown;
	  }
	| {
			type: 'worker:heartbeat';
			workerId: string;
			slotsFree: number;
			runningJobIds: string[];
			/** Free slots per lane, from a worker that sent `lanes` in its hello. UNTRUSTED, read by `workerLanes`. */
			lanesFree?: unknown;
	  }
	| { type: 'job:accept'; workerId: string; jobId: string }
	| { type: 'job:reject'; workerId: string; jobId: string; reason: string }
	| { type: 'job:progress'; workerId: string; jobId: string; stage: MediaStatus; pct: number; etaSec?: number }
	| {
			type: 'job:complete';
			workerId: string;
			jobId: string;
			mediaUri: string;
			artifacts?: JobArtifacts;
			facts?: ResolvedFacts;
			/** Per-stage wall clock for this job, in the order the stages ran. */
			stages?: StageTiming[];
			/** Absent on every non-align job, and on an align that made no choice among versions. */
			selection?: SelectionRecord;
			/**
			 * The ordered decision history the worker's state machine produced. Also streamed live as
			 * `job:state`; this is the belt-and-braces copy for a worker that reported nothing until the end.
			 */
			trail?: Array<Record<string, unknown>>;
	  }
	| { type: 'job:failed'; workerId: string; jobId: string; error: string; retryable: boolean }
	| {
			/**
			 * WHERE THE WORKER'S STATE MACHINE IS, and why it moved. Distinct from `job:progress` on purpose: a
			 * stage and a percentage cannot express "re-aligning, attempt 2, knob vocals->mix, because coverage
			 * was 0.42". That explanation previously went to the worker's stdout, and a process log rotates —
			 * putting it on the wire is what makes "why did this job publish these lyrics" answerable later.
			 *
			 * Appended to the job's trail and persisted with its attempt. Diagnostic only: it never changes a
			 * job's status, so a lost frame costs an explanation rather than correctness.
			 */
			type: 'job:state';
			workerId: string;
			jobId: string;
			state: string;
			attempt: number;
			knob?: string;
			verdict?: string;
			why?: string;
	  }
	| {
			/**
			 * "Do I still own these?" — the PULL half of the ownership guard.
			 *
			 * A push (`job:revoked`) alone cannot close the window: a disconnect DROPS pushed frames, and a
			 * disconnect is precisely what expires a lease and causes a reassignment. So the one event that
			 * revokes a job is the same event that hides the revocation. The worker re-asks on every reconnect.
			 */
			type: 'job:claim';
			workerId: string;
			jobIds: string[];
	  };

/** What ACTUALLY ran, which differs routinely from what was asked. Every field optional, so a step
 *  reports only the axes that apply. See docs/SERVER.md#what-the-worker-is-told. */
export interface ResolvedFacts {
	engine?: string;
	model?: string;
	backend?: string;
	device?: string;
	asrModel?: string;
	syncMode?: string;
	/** An align job's English bundle (D-15 B5), when it ran the job's or the box's hand-set one. */
	aligner?: string;
	/** A stems job's separator threads and demucs `-j`, split by the jobs running as it started. */
	threads?: number;
	demucsJobs?: number;
	/** An align job's reason for publishing no lyrics, one of `LYRICS_NOTES`; core drops anything else. */
	lyricsNote?: string;
}

/** What a worker RESOLVED for itself at boot. Stamped on every attempt the worker is assigned (a fetch takes only
 *  `concurrency` and `handSet`: it runs no model), so each `job_attempts` row says which hardware path it ran on.
 *  Names and counts only — never a hostname or a path. */
export interface WorkerProfile {
	/** The separator backend: `torch` or `mlx`. */
	backend?: string;
	/** The torch device (`cpu`, `cuda`, `mps`). An align job's completion overwrites it on its own row with
	 *  the device its transcriber ran on, which is `cpu` on a Mac. */
	device?: string;
	/** torch's intra-op threads in the worker process: what in-process torch work uses (alignment, the song
	 *  profile, diarization). NOT stems, which torch demucs runs in its own subprocess, nor whisperx, which
	 *  sets its own. */
	threads?: number;
	/** torch threads for the pyannote models alone (whisperx's voice detection inside every transcription, and
	 *  the diarizer), which are slower at every core than at half (proposal 40). */
	vadThreads?: number;
	/** How many chunks torch demucs separates at once (its `-j`), the knob that does move stems speed. */
	demucsJobs?: number;
	/** Jobs the worker runs at once (hello's `concurrency`). */
	concurrency?: number;
	/** whisper's compute type, one of `ASR_COMPUTE_TYPES`. */
	asrCompute?: string;
	/** Whether the worker loads its models right after boot. */
	warmup?: boolean;
	/** Whether torch demucs stays loaded between songs, so a stems attempt skips the model load. */
	warmSeparator?: boolean;
	/** Which `PROFILE_SETTINGS` were set by hand; the rest were picked at boot. Absent from a worker too old
	 *  to say, which is not the same as "all picked". */
	handSet?: ProfileSetting[];
}

/** The worker's boot settings that can be set by hand, by their hello names. */
export const PROFILE_SETTINGS = [
	'device',
	'backend',
	'threads',
	'vadThreads',
	'demucsJobs',
	'concurrency',
	'asrCompute',
	'warmup',
	'warmSeparator'
] as const;
export type ProfileSetting = (typeof PROFILE_SETTINGS)[number];

/** Mirrors the worker's `config.ASR_COMPUTE_TYPES`; anything else is dropped. */
export const ASR_COMPUTE_TYPES = ['float32', 'float16', 'bfloat16', 'int8', 'int8_float16', 'int8_float32'] as const;

/** The stage names core stores from `job:complete`'s `stages`: the coarse progress stages, the worker's timed steps
 *  (`stage_clock`, #1357), `fetch` for a fetch job, and `other`, where core sums a name it does not know. */
export const WORKER_STAGES = [
	'downloading',
	'separating',
	'aligning',
	'fetch',
	'acquire_audio',
	'decode_to_wav',
	'separate',
	'probe_silence',
	'measure_profile',
	'publish_stems',
	'fetch_captions',
	'fetch_provider_lyrics',
	'fetch_pinned_text',
	'transcribe',
	'time_text',
	'diarize',
	'publish',
	'other'
] as const;

/** The SPLIT the core cannot see: only the worker observes a stage transition. */
export interface StageTiming {
	stage: string;
	ms: number;
}
/** EVERY field optional, because a diagnostic must never fail a handshake, and every field is a
 *  MEASUREMENT rather than a setting. See docs/SERVER.md#what-the-worker-is-told. */
export interface WorkerHost {
	platform?: string;
	machine?: string;
	python?: string;
	cpuCount?: number; // EFFECTIVE, post-cgroup — never the host's total
	torch?: string;
	/** Superseded by `accelerator`, but derived from the same probe so the two cannot disagree. */
	cuda?: boolean;
	/** WHICH accelerator, not merely whether CUDA is present: ROCm masquerades as `cuda`. */
	accelerator?: 'cuda' | 'rocm' | 'xpu' | 'mps' | 'cpu';
	deviceName?: string;
	deviceCount?: number;
	memoryBytes?: number | null;
	vramBytes?: number | null; // physical capacity, not free memory
	/** A cgroup limit is in force — the difference between a small box and a sliced one. */
	contained?: boolean;
}

// Sent verbatim in `worker:welcome`.
export type MediaStoreConfig =
	{ kind: 'local' } | { kind: 'object'; bucket: string; endpoint?: string; region?: string; prefix?: string };

/**
 * ONE flat optional bag, so an unknown key never breaks an older worker. `artist`/`track` are the
 * CONFIDENCE-GATED canonicals, never the raw uploader and title; `language` is deliberately ABSENT,
 * because a guessed one is worse than letting ASR detect it.
 */
export interface JobParams {
	/** DECLARED, never inferred from the URI's shape. See docs/SERVER.md#what-the-worker-is-told. */
	fetcher?: string;
	model?: string; // separation model/checkpoint token (stems) — resolved by the worker engine
	engine?: string; // separation engine id (stems): 'demucs' | 'roformer' | 'ensemble'
	targetKey?: string; // requested key shift, if a job ever pre-renders one
	artist?: string; // canonical artist for a lyrics lookup; absent when the parse wasn't confident
	track?: string; // canonical title for a lyrics lookup; absent when the parse wasn't confident
	/** NOT a lookup key — it RANKS the records a search returns, which is how a version with a guest verse
	 *  is told from one without. */
	artistCredit?: string;
	album?: string;
	durationSec?: number; // narrows an LRCLIB match and bounds line-sync fallback timings
	/** Optional on the wire, so an older core still produces valid params; the worker's own defaults are
	 *  these same values. */
	asrModel?: string;
	syncMode?: string;
	/** The English forced-alignment bundle (D-15 B5), the model profile's `align.aligner`. A worker set by hand
	 *  keeps its own, and another language routes to its own bundle. */
	aligner?: string;
	/** A HUMAN re-pick: the worker SHORT-CIRCUITS grading and re-times this exact candidate. */
	pinnedRef?: string;
	/** PASTED lyrics no provider had. `pinnedRef` is the key it is written under, so the two travel together. */
	pinnedText?: string;
	/** The document on screen when the paste was pinned: its line timings seed the re-time. See docs/SERVER.md#lyrics-fixes. */
	pinnedFrom?: string;
	/** The watch URL of a song whose kept original is the job's `local` source: the fallback for a worker
	 *  that cannot see the media volume, which downloads (and fetches captions) from here instead. */
	remoteUri?: string;
	/** The kept original's size at fetch; a file of any other size is not trusted, and `remoteUri` is used. */
	originalBytes?: number;
	/** A re-separation's own name segment (`derived/stems/<id>-<tag>-instrumental.flac`): the files it replaces
	 *  are cached a day by name, so new stems need a new name. Absent on a first separation. */
	outputTag?: string;
	/** A first `stems` job also keeps the song's muted music video, alongside separation (proposal 31).
	 *  Nothing in core sends it yet; a worker set by hand (`ENCORE_SAVE_MUSIC_VIDEOS`) keeps one without it. */
	video?: boolean;
}

/** One thing a worker knows is broken or off (`worker/encore_worker/steps/readiness.py`), for Ready for tonight. */
export interface WorkerNote {
	code: string;
	/** The line the worker prints. */
	text: string;
	/** The technical cause, such as `lrcmux: TLS`. */
	detail?: string;
}

/** The well-shaped notes out of an untrusted frame: strings only, each cut to a line, at most 16. */
export function workerNotes(raw: unknown): WorkerNote[] {
	if (!Array.isArray(raw)) return [];
	const cut = (v: unknown) => (typeof v === 'string' ? capText(v, 300) : undefined);
	return raw.slice(0, 16).flatMap((n: Record<string, unknown> | null) => {
		const code = cut(n?.code);
		const text = cut(n?.text);
		if (!code || !text) return [];
		const detail = cut(n?.detail);
		return [detail ? { code, text, detail } : { code, text }];
	});
}

/** One model a worker can run (D-15 B4). `id` is what a setting and a `job:assign` name; `rank` orders its list,
 *  higher better, within that list only. */
export interface ModelInfo {
	id: string;
	label: string;
	/** Whether its weights are on that worker now. */
	downloaded: boolean;
	memGb?: number;
	gpuOnly?: boolean;
	rank: number;
}

/** What one worker reported it can run, by kind (D-15 B4, `worker:catalogue`). */
export interface WorkerCatalogue {
	stems: ModelInfo[];
	aligners: ModelInfo[];
	asr: ModelInfo[];
}

/** The zoo has 169 separators; a worker cannot need more rows than this in any one list. */
const CATALOGUE_ROWS_MAX = 512;
const MODEL_ID = /^[A-Za-z0-9_.:/-]{1,128}$/;

/** The well-shaped entries of one untrusted list: an `id` of safe characters, a label cut to a line, the rest
 *  typed or dropped. Duplicate ids keep the first. */
function modelInfos(raw: unknown): ModelInfo[] {
	if (!Array.isArray(raw)) return [];
	const seen = new Set<string>();
	return raw.slice(0, CATALOGUE_ROWS_MAX).flatMap((m: Record<string, unknown> | null) => {
		const id = m?.id;
		if (typeof id !== 'string' || !MODEL_ID.test(id) || seen.has(id)) return [];
		seen.add(id);
		const label = typeof m?.label === 'string' && m.label.trim() ? capText(m.label, 120) : id;
		const rank = typeof m?.rank === 'number' && Number.isFinite(m.rank) ? m.rank : 0;
		const info: ModelInfo = { id, label, downloaded: m?.downloaded === true, rank };
		if (typeof m?.memGb === 'number' && Number.isFinite(m.memGb) && m.memGb > 0) info.memGb = m.memGb;
		if (typeof m?.gpuOnly === 'boolean') info.gpuOnly = m.gpuOnly;
		return [info];
	});
}

/** A `worker:catalogue` frame's lists, each kept to its well-shaped entries. */
export function workerCatalogue(raw: { stems?: unknown; aligners?: unknown; asr?: unknown }): WorkerCatalogue {
	return { stems: modelInfos(raw.stems), aligners: modelInfos(raw.aligners), asr: modelInfos(raw.asr) };
}

// core -> worker
export type WorkerCommand =
	| {
			type: 'worker:welcome';
			heartbeatIntervalSec: number;
			ackTimeoutSec: number;
			mediaStore: MediaStoreConfig;
			/**
			 * The container the worker must write PUBLISHED stems in. CORE'S DECISION, announced here rather
			 * than configured on the worker: core owns the storage layout, a row's extension is recorded
			 * forever, and a worker guessing differently produces a file that exists while its ref 404s
			 * (see `paths.ts` — "a mismatch is SILENT").
			 *
			 * NOT the worker's `ENCORE_STEM_FORMAT`, which is the SCRATCH container a separator writes and is
			 * legitimately `wav` to skip an encode on a CPU-bound box.
			 *
			 * Additive and safe for older workers: they parse this frame field-by-field with `msg.get()` and
			 * ignore keys they do not know.
			 */
			publishStemFormat: string;
	  }
	| {
			type: 'job:assign';
			jobId: string;
			processingId: string;
			mediaId: string;
			jobType: JobType;
			sourceUri: string;
			params: JobParams;
	  }
	| { type: 'job:cancel'; jobId: string; reason: string }
	| {
			/**
			 * PUSHED the moment a job stops belonging to a worker — a reaper requeue, a reassignment. Closes the
			 * race continuously, which a poll cannot: the reassignment happens at a moment nobody chose.
			 */
			type: 'job:revoked';
			jobId: string;
			reason: string;
	  }
	| {
			/**
			 * The answer to `job:claim`, partitioned three ways.
			 *
			 * `unknown` is NOT folded into `revoked`, and the distinction is load-bearing: a job the core has no
			 * row for means the worker is running something core never recorded — a real desync worth surfacing —
			 * whereas `revoked` is an ordinary reassignment. Both forbid publishing; only one is a bug.
			 */
			type: 'job:claim-ack';
			owned: string[];
			revoked: string[];
			unknown: string[];
	  }
	| { type: 'ping' }
	// The host tapped Check again: the worker runs its lyrics check and answers `worker:warnings`.
	| { type: 'worker:recheck' }
	// D-15 B7: change a worker's settings live; it answers `worker:config-ack`.
	| ({ type: 'worker:config'; configId: string } & WorkerConfig);

/** What `worker:config` may change, each field optional. `concurrency` 0 is "back to its own boot pick"; `aligner`
 *  and `asrModel` ask it to load that model now; a `threads` or `device` change makes it restart to take it. */
export interface WorkerConfig {
	concurrency?: number;
	threads?: number;
	device?: string;
	aligner?: string;
	asrModel?: string;
}

export interface JobArtifacts {
	/** The FILES separation published. `guideMix` belongs here BECAUSE it is a file, and is a third entry
	 *  rather than a replacement. */
	stems?: { instrumental?: string; vocals?: string; guideMix?: string };
	/** A SIBLING of `stems`, never a member, and the NESTING is why it is declared rather than read
	 *  structurally. See docs/SERVER.md#what-the-worker-is-told. */
	songProfile?: SongProfile;
	/** Absent is the normal outcome. Applied under a never-regress rule — see
	 *  docs/SERVER.md#media-storage-and-paths. */
	annotation?: {
		source: string;
		mbid: string;
		artist: string;
		title: string;
		confidence: string;
	};
	/** `uri` is the worker's choice (`""` = it published nothing); `candidates` is every document it wrote, each
	 *  attempt it did not publish marked `selectable: false`. The shape is what the worker SENDS, not a guarantee:
	 *  `setMediaLyrics` reads it through `parseLyricsCandidates`. */
	lyrics?: { uri: string; candidates?: LyricsCandidate[] };
	pitch?: { uri: string }; // reference pitch-track JSON
	/** Nothing reads it today, but EVERY key the worker writes must be declared here. */
	source?: { audio: string };
	/** A fetch's kept download (`mediaUri`): its size, which later stages check before trusting the file. */
	original?: { bytes: number };
	/** A first separation's muted music video (`videoKey`, its brightness at `videoLumaKey`). Nothing reads it yet. */
	video?: { uri: string; bytes: number };
}
