// What every phone and TV socket shares: the D-01 envelope (hello, hb, resync, cmd), the delta ring, the room
// broadcast as per-socket deltas with surprise redaction, and presence. See docs/SERVER.md#the-socket-protocol.

import type { Server } from 'bun';
import { graceMsOf, inLine, isWaiting, roomTvTopic, type ServerEvent } from '../../contract';
import type { PlaybackOp, ReactOp, UndoToken } from '../../contract/ops';
import { parseClientFrame, type RoomNotice, type ServerFrame } from '../../contract/socket';
import type { Cheers, Delta, JobType as StepJob, RoomSnapshot, TvSnapshot } from '../../contract/state';
import type { LegacyFrame } from '../../ws/legacy-frame';
import { buildHubDeps, setPublish, type EncoreApp } from '../app';
import { createCheers, reactRefusal, type Cheerer } from '../realtime/cheers';
import { accountOf } from '../singers/me';
import { createFrameCoalescer } from '../realtime/frame-coalescer';
import type { PhaseStep } from '../realtime/phases';
import type { PersonRef } from '../../contract/roles';
import { AckMemo, OpLedger } from '../realtime/op-ledger';
import { AWAY_AFTER_MS } from '../realtime/presence';
import { syncEvent, type HubDeps } from '../realtime/hub';
import { isLineOp, runLineCmd, type LineOp } from '../realtime/line-cmd';
import { createLineUndo, type UndoableOp } from '../realtime/line-undo';

/** The line ops whose ack carries an Undo (D-04, D-38). */
const UNDOABLE: ReadonlySet<string> = new Set<UndoableOp>([
	'line.move',
	'line.remove',
	'line.play-next',
	'line.move-mine',
	'line.swap'
]);
import { createPlayback } from '../realtime/playback-cmd';
import { nowPlayingEvent, reconcileOnReady } from '../realtime/player';
import { DeltaRing, SnapshotPacer } from '../realtime/ring';
import { deltasFor, diffSnapshots } from '../realtime/room-diff';
import { buildRoomSnapshot, type Sync } from '../realtime/room-snapshot';
import { BEAT_REFRESH_MS, StageBeat } from '../realtime/beat';
import { visualKey } from '../media/paths';
import { broadcastTopicFor, subscribeTopicFor, tvTopicFor } from '../realtime/room-scope';
import { SingerSockets } from '../realtime/singer-sockets';
import { phoneCap } from '../singers/join';
import { featureForPhase } from '../crates/featured';
import { hiddenFrom, redactFor } from '../realtime/surprise';
import { typedOrigin } from '../public-origin';
import { buildTvSnapshot, previousCodeOf, stageMediaOf, TV_TIMINGS } from '../tv/tv-snapshot';
import { phaseAsk, TvHolds } from '../tv/holds';
import { FAILED_HOLD_MS, makingSteps, type MakingFacts } from '../tv/making';
import { typicalMinutes } from '../checks/facts';
import type { JobStatus } from '../../contract/core/types';
import { FIXTURE_STAGE_AUDIO, type FixtureTv, type FixtureTvFacts } from '../fixture-tv';
import { tvExtrasOf } from '../tv-extras';
import { tvFeaturedCrate } from '../tv/featured';
import { diffTv } from '../tv/tv-diff';
import { createTvNotices } from '../tv/tv-notices';
import { sweepRoomCode } from '../rooms/code';
import { hostLocksOpen, hostNow } from '../rooms/room-gate';
import { inviteViews } from '../rooms/handover';
import { boxWarnings, forGuest } from '../checks/build';
import { recapNow } from '../nights/recap';
import { endAfterView, endedView, partyStarted, resumeNightEnd, settleEndAfter } from '../nights/night-end';
import { CHECKS_EVERY_MS } from '../checks/service';
import type { SocketData, Ws } from './socket-data';
import type { TvChannel } from './tv';

// The grace clock starts when a singer's last pending song leaves the queue, so a queue change moves
// membership as surely as a socket closing. 20s balances timeliness against a per-tick scan.
const MEMBERSHIP_SWEEP_MS = 20_000;
// D-22's clock: a prompt's 1 min and a phase time land within this of their moment.
const PHASE_TICK_MS = 10_000;

/** One logged broadcast: the room-wide deltas (as a TV sees them, `me` left out) and the event it was. A change the
 *  old wire has no event for (the opt-in host, D-02) logs none. */
interface Logged {
	d: Delta[];
	event: ServerEvent | null;
}

export function createRoomChannel(app: EncoreApp, tv: TvChannel) {
	const state = app.state;
	let server: Server<SocketData> | null = null;

	// Dedupes resent client ops across reconnects for 10 min, so a retry never double-applies (D-20).
	const ops = new OpLedger(() => app.now());
	// D-08 (R3): and a replay of an applied op gets its first ack back, the same `rev` and Undo token.
	type Ack = { t: 'ack'; opId: string; rev: number; undo?: UndoToken };
	const acks = new AckMemo<Ack>(() => app.now());
	/** Acks an applied op and remembers the answer for its replays. */
	function ackOnce(ws: Ws, opId: string, undo?: UndoToken): void {
		const a: Ack = { t: 'ack', opId, rev: ring.rev, ...(undo ? { undo } : {}) };
		acks.set(opId, a, ws.data.singerId ?? '');
		send(ws, a);
	}
	/** True when `opId` was acked before: its first answer is sent again and nothing is applied. */
	function replayed(ws: Ws, opId: string): boolean {
		const a = acks.get(opId);
		if (a) send(ws, a);
		return !!a;
	}
	const lineUndo = createLineUndo(app.signer, () => app.now());
	const playback = createPlayback(app.signer, () => app.now());

	// Every room broadcast, logged under one room-global rev for replay (D-01).
	const ring = new DeltaRing<Logged>();
	// What the TV shows of each notice, for 5 s and across a reload (D-21).
	const tvNotices = createTvNotices(() => app.now());

	// A Leave reaches every socket of the leaver, not just the tab that asked (src/lib/server/realtime/singer-sockets.ts).
	const singerSockets = new SingerSockets<Ws>();
	app.releaseSinger = (singerId) => singerSockets.release(singerId);
	// An event for one person's phones only, such as a host invite (D-02).
	app.toSinger = (singerId, frame) => {
		for (const ws of singerSockets.of(singerId)) send(ws, frame);
	};
	// D-24: a removed singer's phones hear `room.removed-you` in a broadcast of its own, before the removal applies.
	const removing = new Map<string, PersonRef>();
	app.removedYou = (singerId, by) => {
		removing.set(singerId, by);
		try {
			broadcast(null);
		} finally {
			removing.delete(singerId);
		}
	};

	// Every phone and TV socket, so each gets the room as its viewer may see it (#1463).
	const roomSockets = new Set<Ws>();
	function redactedFor(ws: Ws, e: ServerEvent | null): ServerEvent[] {
		if (!e) return [];
		return redactFor(e, state.entries, ws.data.singerId, app.mediaById, app.surpriseHolds.live(app.now()));
	}
	/** To one socket, as its viewer may see it: the only way a queue or song frame reaches a single client. */
	function sendTo(ws: Ws, e: ServerEvent): void {
		for (const f of redactedFor(ws, e)) ws.send(JSON.stringify(f));
	}
	const send = (ws: Ws, f: ServerFrame | LegacyFrame) => ws.send(JSON.stringify(f));

	// D-26: the song on stage's beat, read once per song; it goes out with the next broadcast once it is in.
	const stageBeat = new StageBeat({
		read: async (id) => {
			const body = await app.mediaStore.get(visualKey(id));
			return body ? new Response(body).json() : null;
		},
		persist: (m) => app.media.upsert(m),
		ready: () => broadcast(null)
	});

	/** What every viewer's snapshot reads alike, read once per broadcast and shared by its sockets (#2315). */
	type RoomFacts = Omit<Parameters<typeof buildRoomSnapshot>[2], 'viewer'> & {
		holds: ReturnType<typeof app.surpriseHolds.live>;
	};
	function roomFacts(): RoomFacts {
		const onStage = state.entries.find((e) => e.id === state.playback.currentEntryId);
		stageBeat.load(onStage ? app.mediaById.get(onStage.mediaId) : undefined);
		// The totals and each phone's own songs (D-17). Away people are still in the room, so going away moves no recap
		// (one delta per here/away move, D-20).
		const recap = recapNow(app, membership.here.length + membership.away.length);
		// Read once per song per broadcast: every socket's view asks the same question.
		const failed = new Map<string, boolean>();
		const songFailed = (id: string) => failed.get(id) ?? failed.set(id, app.jobs.songFailed(id, app.now())).get(id)!;
		return {
			songFailed,
			holds: app.surpriseHolds.live(app.now()),
			roomId: app.activeRoomId,
			nightId: app.nights.nightOf(app.activeRoomId, app.now()),
			code: app.rooms.byId(app.activeRoomId)?.code ?? '',
			tvStatus: tv.status(),
			screens: app.screens?.screens() ?? [],
			canKey: tv.canKey(),
			now: app.now(),
			cheers: cheersNow(),
			awaySince: (id) => app.presence.awaySinceOf(id, app.now()),
			// A turn's row is written just after its handoff frame; recordTurn broadcasts again once it is.
			sungTonight: (id) => app.nights.finishedBy(id, () => app.singers.byId(id)?.personId ?? null),
			recap: recap.recap,
			tonight: recap.mine,
			cap: phoneCap(app),
			host: hostNow(app),
			phase: app.phases.view(),
			featuredCrateId: app.rooms.featured(app.activeRoomId).crateId,
			cratesRev: app.cratesRev ?? 0,
			handover: inviteViews(app),
			beat: (id, positionSec) => stageBeat.of(id, positionSec),
			// shortcut: no socket is an admin's until the admin channel (D-45, ENC-API-092), so every socket gets the
			// guest copy; the admin reads the details from GET /api/room/checks.
			checks: forGuest(app.checks.list()),
			boxWarnings: boxWarnings(app.checks.list()),
			ended: endedView(app),
			account: (id) => accountOf(app, id),
			started: partyStarted(app),
			endAfter: endAfterView(app)
		};
	}

	/** The room as `viewer` may see it: today's state through the same redaction the old wire uses. A broadcast hands
	 *  every socket the same `facts`; a lone read (a hello, the TV page) reads its own. */
	function viewOf(viewer: string | undefined, sync: Sync, facts: RoomFacts = roomFacts()): RoomSnapshot {
		const { holds, ...shared } = facts;
		const seen = redactFor(sync, state.entries, viewer, app.mediaById, holds)[0] as Sync;
		return buildRoomSnapshot(seen, state.playback, { ...shared, viewer });
	}

	// The song on now's reactions (D-06). One tally for the room: a second tab of the same person adds nothing.
	const cheers = createCheers(() => app.now());
	function onStage(): { turnId: string; singerIds: string[] } | null {
		const current = state.entries.find((e) => e.id === state.playback.currentEntryId);
		if (!current) return null;
		// A joined duet partner is on stage too (D-07): neither cheers it, and neither counts toward the cap.
		const partner = current.duet?.state === 'joined' ? current.partnerId : null;
		return { turnId: current.id, singerIds: partner ? [current.singerId, partner] : [current.singerId] };
	}
	/** Capped at the people here who are not singing (party.js `cap()`). */
	function cheersNow(): Cheers {
		const stage = onStage();
		const cap = membership.here.filter((id) => !stage?.singerIds.includes(id)).length;
		return cheers.view(stage?.turnId ?? null, cap);
	}

	/** One `react` op: refused with its code, or counted, broadcast as a `cheers` delta and acked. */
	function react(ws: Ws, opId: string, op: ReactOp): void {
		const singer = ws.data.singerId ? app.singers.byId(ws.data.singerId) : null;
		const code =
			reactRefusal(op.turnId, {
				actorSingerId: singer?.id,
				onStage: onStage(),
				enabled: app.settings.getRoom(app.activeRoomId).tvReactions
			}) ?? (cheers.react(op.turnId, cheererOf(singer!), op.kind) === 'cooldown' ? 'cooldown' : null);
		if (code) return void send(ws, { t: 'reject', opId, code });
		app.nights.cheered(op.turnId, cheererOf(singer!).key, app.now());
		// `legacy` carries today's TV frame for the old TV (`tv/Reactions.svelte`); phones' copies drop it.
		broadcast({ type: 'room:reacted', singerId: singer!.id, kind: op.kind, color: singer!.color });
		send(ws, { t: 'ack', opId, rev: ring.rev });
	}
	/** One line op (D-04, D-11): the old `queue:command` path's apply, then its follow-ups (ws/phone.ts), then the answer. */
	function lineCmd(ws: Ws, opId: string, op: LineOp, deps: HubDeps): void {
		if (replayed(ws, opId)) return;
		// Applied already by a path that keeps no ack (the old wire's `queue:command`): re-acked with no second token.
		const fresh = !deps.hasOp?.(opId);
		const was = { entries: [...state.entries], nowTurnId: state.playback.currentEntryId };
		const result = runLineCmd(opId, op, deps, { now: app.now(), rememberedKey, rememberedGuide });
		if (!result.ok)
			return void send(ws, {
				t: 'reject',
				opId,
				code: result.code,
				...(result.detail ? { detail: result.detail } : {})
			});
		reconcileOnReady(deps);
		refreshMembership();
		const undoable = UNDOABLE.has(op.op) && result.moved !== false && 'turnId' in op;
		// A step-out's one token is keyed on the first turn it took out (D-37).
		const firstOut =
			op.op === 'line.step-out' ? was.entries.find((e) => e.singerId === ws.data.singerId && inLine(e)) : null;
		const undo = !fresh
			? undefined
			: undoable
				? lineUndo.tokenFor(op.op as UndoableOp, op.turnId, was, ws.data.singerId!)
				: firstOut
					? lineUndo.tokenFor('line.step-out', firstOut.id, was, ws.data.singerId!)
					: result.letThrough && 'turnId' in op
						? // D-37: Move us later's own Undo (kind 'move'), valid while the turn let through is in its intro.
							lineUndo.introLaterToken(op.turnId, result.letThrough, ws.data.singerId!)
						: undefined;
		// The sender's own change goes out with its ack, not a window later; everyone else still batches.
		ws.data.frames?.flush();
		if (fresh) ackOnce(ws, opId, undo);
		else send(ws, { t: 'ack', opId, rev: ring.rev });
	}
	/** `line.undo` (D-04): the inverse against the line as it is now, once. */
	function undoCmd(ws: Ws, opId: string, undo: UndoToken, deps: HubDeps): void {
		if (replayed(ws, opId)) return;
		if (deps.hasOp?.(opId)) return void send(ws, { t: 'ack', opId, rev: ring.rev });
		const result = undo.kind === 'skip' ? playback.undo(undo, opId, deps) : lineUndo.undo(undo, opId, deps);
		if (!result.ok) return void send(ws, { t: 'reject', opId, code: result.code });
		reconcileOnReady(deps);
		refreshMembership();
		ws.data.frames?.flush();
		ackOnce(ws, opId);
	}
	/** One playback op (D-05): applied once per `opId`, its notice to the room and the TV naming the turn it touched, and
	 *  a skip of someone else's song acked with its Undo. */
	function playbackCmd(ws: Ws, opId: string, op: PlaybackOp, deps: HubDeps): void {
		if (replayed(ws, opId)) return;
		if (deps.hasOp?.(opId)) return void send(ws, { t: 'ack', opId, rev: ring.rev });
		const result = playback.run(op, deps);
		if (!result.ok)
			return void send(ws, {
				t: 'reject',
				opId,
				code: result.code,
				...(result.detail ? { detail: result.detail } : {})
			});
		deps.seenOp?.(opId);
		const by = app.singers.byId(ws.data.singerId!);
		if (result.notice && by) {
			const who: PersonRef = by.personId ? { singerId: by.id, personId: by.personId } : { singerId: by.id };
			roomChanged({ ...result.notice, by: who, at: new Date(app.now()).toISOString() });
		}
		ackOnce(ws, opId, result.undo);
	}
	/** This person's (or singer's) newest finished performance of the song (D-37's "remembered per song"). */
	function lastSung(singerId: string, songId: string) {
		const owner = { singerId, personId: app.singers.byId(singerId)?.personId ?? null };
		return app.nights.turnsFor(owner).findLast((t) => t.mediaId === songId && t.end === 'finished');
	}
	/** The key the singer last finished this song in, as the old phone's Your songs row has it. */
	const rememberedKey = (singerId: string, songId: string): number => lastSung(singerId, songId)?.keyShift ?? 0;
	/** The guide they last finished it with; null when none (the room's default then applies). */
	const rememberedGuide = (singerId: string, songId: string): number | null =>
		lastSung(singerId, songId)?.guideLevel ?? null;
	function cheererOf(s: NonNullable<ReturnType<typeof app.singers.byId>>): Cheerer {
		const by = s.personId ? { singerId: s.id, personId: s.personId } : { singerId: s.id };
		return { key: s.personId ?? s.id, by, firstName: s.displayName.split(/\s+/)[0] ?? s.displayName };
	}
	/** A phone never hears the old TV-only frame, as before D-06. */
	const legacyFor = (ws: Ws, e: ServerEvent | null): ServerEvent[] =>
		e?.type === 'room:reacted' && ws.data.role !== 'tv' ? [] : redactedFor(ws, e);
	// The hooks a room-wide sync reads; nobody's per-socket values are in it.
	let roomDeps: HubDeps | null = null;
	const syncNow = (): Sync => syncEvent(state, (roomDeps ??= depsOf(undefined)));
	// The room as a TV sees it after the last broadcast: what the ring's deltas are taken from.
	let tvView: RoomSnapshot | null = null;
	/** The start `turn.you-up` was last sent for, so each start is told once. */
	let youUpSent: string | null = null;

	/** The whole room, as this socket's viewer may see it; its deltas count from here. */
	function snapshotTo(ws: Ws, deps: HubDeps, hello = false): void {
		const sync = syncEvent(state, deps);
		const playback = { type: 'playback:state', state: state.playback, rev: state.rev } satisfies ServerEvent;
		const legacy = [sync, playback, nowPlayingEvent(deps)].flatMap((e) => redactedFor(ws, e));
		const room = viewOf(ws.data.singerId, sync);
		ws.data.frames?.clear();
		ws.data.view = room;
		// A TV is sent the D-21 TvSnapshot, built with no viewer (#2320): a TV socket carries no singer.
		if (ws.data.role === 'tv') ws.data.tv = tvSnapshotOf(ws, room);
		// D-32: once the fixture door has loaded a room, a TV that asks again (its hello, a resync after the real room's
		// next delta) is sent that room, so a T- screen stays on its fixture. Its deltas still count from the real one.
		if (ws.data.role === 'tv' && fixture) {
			const room = tvSnapshotOf(ws, fixture.room, fixture.facts);
			send(ws, { t: 'snapshot', epoch: fixture.epoch, rev: fixture.rev, room, legacy });
			return;
		}
		// A phone's hello is sent that room too, as the door broadcast it to the served room's sockets, so a page that
		// decides once on its first snapshot decides on the fixture (G-32's cold sheet). A resync still holds the real
		// room again (#2606).
		if (hello && fixture && ws.isSubscribed(broadcastTopicFor(app.activeRoomId))) {
			send(ws, { t: 'snapshot', epoch: fixture.epoch, rev: fixture.rev, room: fixture.room, legacy });
			return;
		}
		send(ws, { t: 'snapshot', epoch: ring.epoch, rev: ring.rev, room: ws.data.tv ?? room, legacy });
	}

	// D-21: the between-songs cards (T-09, T-10, T-11) and the one timer that ends each, so the TV leaves it on time.
	const holds = new TvHolds(TV_TIMINGS);
	let holdTimer: ReturnType<typeof setTimeout> | undefined;
	/** The card on show now: none over a song; a featured card ends with its crate (D-09). */
	function holdNow(room: RoomSnapshot, featured: boolean) {
		if (!featured) holds.drop('featured');
		return holds.at(app.now(), room.now === null);
	}
	/** After each broadcast: one more when the card on show ends, which shows the next or returns to the lobby, or
	 *  when T-08's window closes. */
	function armHold(): void {
		clearTimeout(holdTimer);
		const test = app.checks.testEndsAt();
		const ends = [holds.endsAt(), test !== null && test > app.now() ? test : null].filter((e) => e !== null);
		if (!ends.length) return;
		const end = Math.min(...ends);
		holdTimer = setTimeout(() => broadcast(null), Math.max(0, end - app.now()) + 1);
		holdTimer.unref?.();
	}
	app.tvHold = (card) => holds.ask(card);
	app.tvHoldsClear = () => holds.clear();

	/** `fixture`: a D-32 fixture room's own TV facts, which stand in for the box's (its code rotation, its start-up). */
	function tvSnapshotOf(ws: Ws, room: RoomSnapshot, fixture?: FixtureTvFacts): TvSnapshot {
		const own = tv.screenState(ws);
		const named = fixture?.role ? { ...own, role: fixture.role, name: 'Kitchen' } : own;
		const screen = fixture?.shutOut ? { ...named, ...fixture.shutOut } : named;
		const featuredCrate = fixture ? fixture.featuredCrate : tvFeaturedCrate(app);
		const previousCode = fixture
			? fixture.previousCode
			: previousCodeOf(app.rooms.codeState(app.activeRoomId), app.now());
		// A fixture room brings its own card and crate (T-09's and T-10's states); a real one asks the hub's.
		const hold = fixture ? (fixture.hold ?? null) : holdNow(room, !!featuredCrate);
		// A fixture's song on stage plays on from when the fixture loaded (T-04).
		const staged =
			fixture?.loadedAt && room.now
				? { ...room, now: { ...room.now, positionAt: new Date(fixture.loadedAt).toISOString() } }
				: room;
		return buildTvSnapshot(staged, {
			now: app.now(),
			...(previousCode && { previousCode }),
			notices: fixture?.notices ?? tvNotices.live(),
			screen,
			// D-48: the box's extras for this screen; a fixture room's `?extras=` stands in for them (AR-49).
			extras: tvExtrasOf(app).effectiveFor(screen.id, fixture?.extras),
			...(featuredCrate && { featuredCrate }),
			// D-47: the T-07 scene mirrors a blocked sound on the room's TV only; a copy is muted anyway.
			scene: {
				audioBlocked: tv.seated(ws) && screen.audioBlocked,
				// T-08: the room's TV, while the test tone waits for its answer (D-13); a fixture room says so itself.
				testing: fixture ? !!fixture.testing : tv.seated(ws) && (app.checks.testEndsAt() ?? 0) > app.now(),
				...(fixture?.boxReady === false && { boxReady: false }),
				...(hold && { hold }),
				// T-03: the intro's countdown ends when the hub's does (D-37); a fixture room brings its own end.
				introEndsAt: fixture ? (fixture.introEndsAt ?? null) : state.playback.introUntil
			},
			...(fixture?.last && { payload: { last: fixture.last } }),
			joinOrigin: ws.data.joinOrigin ?? '',
			typed: typedOrigin,
			// A fixture's songs aren't the box's media; the door serves their lyrics (`fixtureLyricDoc`).
			stage: fixture
				? () => ({ stemsUrl: FIXTURE_STAGE_AUDIO, lyricsUrl: fixture.lyrics === false ? '' : 'fixture' })
				: (songId) => stageMediaOf(app.mediaById.get(songId)),
			// T-05 reads the box's own jobs; a fixture room brings its own steps (`?state=T-05`), and without them no T-05.
			...(fixture ? fixture.making && { making: () => fixture.making! } : { making: makingFacts })
		});
	}

	/** T-05's step rows from the song's jobs (each step's live job, and the one that failed last), D-16's time, and when
	 *  the making failed. A failure still inside T-05's hold schedules the one republish that moves the TVs on. */
	function makingFacts(songId: string): MakingFacts {
		const live: Partial<Record<StepJob, JobStatus>> = {};
		for (const job of ['fetch', 'stems', 'align'] as const) {
			const status = app.jobs.findLive(songId, job)?.status;
			if (status) live[job] = status;
		}
		// `lastChainJob` reads only the three readiness steps; a step queued again is no longer failed.
		const last = app.jobs.lastChainJob(songId);
		const failed = last?.status === 'failed' && !live[last.jobType as StepJob] ? (last.jobType as StepJob) : null;
		if (failed) holdEnds(last!.updatedAt + FAILED_HOLD_MS);
		const usuallyMin = typicalNow();
		return {
			steps: makingSteps(live, failed),
			...(usuallyMin !== null && { usuallyMin }),
			...(failed && { failedAt: last!.updatedAt })
		};
	}
	/** One republish when a failed step's hold ends, so the TVs leave T-05 for the lobby with nothing else moving. */
	const failedHolds = new Set<number>();
	function holdEnds(at: number): void {
		const ms = at - app.now();
		if (ms <= 0 || failedHolds.has(at)) return;
		failedHolds.add(at);
		setTimeout(() => {
			failedHolds.delete(at);
			broadcast(null);
		}, ms + 50).unref?.();
	}
	/** D-16's typical time reads the attempt ledger; a TV snapshot is rebuilt on every change, so it is read once a
	 *  minute. */
	let typical: { at: number; min: number | null } | null = null;
	function typicalNow(): number | null {
		if (!typical || app.now() - typical.at >= 60_000) typical = { at: app.now(), min: typicalMinutes(app) };
		return typical.min;
	}

	// TV-41: `/tv`'s first paint is the snapshot this screen's socket would be sent, built the same way with no socket
	// (no key, so not the seat, and no shut-out), with the ring's epoch and rev for the store's newer-only rule.
	// A `?at=` page paints the fixture room the door just loaded, with its epoch and rev (D-32).
	app.tvPageSnapshot = ({ tvId, joinOrigin, fixture }) => {
		const screen = { data: { role: 'tv', roomId: app.activeRoomId, tvId, joinOrigin } } as unknown as Ws;
		if (fixture)
			return { epoch: fixture.epoch, rev: fixture.rev, tv: tvSnapshotOf(screen, fixture.room, fixture.facts) };
		return { epoch: ring.epoch, rev: ring.rev, tv: tvSnapshotOf(screen, viewOf(undefined, syncNow())) };
	};

	// D-32: the fixture door's room to every socket of the served room, a phone its RoomSnapshot and a TV its own
	// TvSnapshot. Neither socket's view moves: its next real frame is of another epoch, so the client resyncs, and a
	// phone then holds the real room again; a TV is sent this one (`snapshotTo`). Only a fixture build loads one.
	let fixture: FixtureTv | null = null;
	app.publishFixture = (f) => {
		fixture = f;
		const { epoch, rev, room, facts } = f;
		const topic = broadcastTopicFor(app.activeRoomId);
		for (const ws of roomSockets)
			if (ws.isSubscribed(topic))
				send(ws, { t: 'snapshot', epoch, rev, room: ws.data.role === 'tv' ? tvSnapshotOf(ws, room, facts) : room });
	};

	// `here` holds a socket; `away` is in the room but unreachable, and is still counted.
	let membership = { here: [] as string[], away: [] as string[] };

	/** A singer holds a stake in the room while any entry of theirs is still waiting to be sung. */
	function hasPendingSongs(singerId: string): boolean {
		return state.entries.some((e) => e.singerId === singerId && (isWaiting(e) || e.status === 'playing'));
	}

	/** Driven by socket edges AND a timer, because "gone" is a function of elapsed time and no socket event
	 *  announces it. Comparing against the last broadcast keeps a quiet room's sweep silent. */
	function refreshMembership(): void {
		const next = app.presence.evaluate({
			now: app.now(),
			graceMs: graceMsOf(app.settings.getRoom(app.activeRoomId).presenceGraceMinutes),
			hasPendingSongs
		});
		const same = next.here.join() === membership.here.join() && next.away.join() === membership.away.join();
		membership = { here: next.here, away: next.away };
		sweepRoomCode(app, app.activeRoomId, next.here.length + next.away.length > 0);
		// Published only to the served room's topic, so another party never sees this roster. The new client reads
		// the `person.upsert` deltas; the event rides along for the old stores. shim: legacy-adapter
		if (!same) broadcast({ type: 'singer:presence', online: next.here, away: next.away });
		hostAwaySweep();
	}

	// D-02: the quiet host's locks lift at `opensAt` and come back with their phone. Both edges are a time or a return,
	// not an op, so the sweep and the socket edges look. shortcut: up to one sweep (20 s) late at `opensAt`.
	let locksOpen = false;
	function hostAwaySweep(): void {
		const host = hostNow(app);
		const open = hostLocksOpen(host, app.now());
		if (open === locksOpen) return;
		locksOpen = open;
		// The TV says "Room controls are open again." only when something was locked.
		const locked = !!host && (host.all || host.locks.length > 0);
		if (open && locked) roomChanged({ key: 'notice.open', by: host.by, at: new Date(app.now()).toISOString() });
		else roomChanged();
	}

	// A hook for the same reason app.toWorker is one: the SvelteKit route bundle shares the app INSTANCE via
	// the Symbol.for('encore.app') global but not this module's scope, so a route (/api/room/leave) cannot reach
	// `membership` or the function above. Anything that changes who is in the room without a socket edge has to
	// say so, or the next hello reply is built from a cache that still lists them.
	app.refreshMembership = refreshMembership;
	// D-37: a song waits in its intro only for a singer who holds a phone that shows Start.
	app.showsStart = (ids) =>
		[...roomSockets].some((ws) => !!ws.data.showsStart && !!ws.data.singerId && ids.includes(ws.data.singerId));
	// Delete me mid-song: every screen's `cheers` stops naming them now, not when the song ends. A whole `queue:sync`
	// for the old screens, which is what a room-wide re-read costs; Delete me is rare.
	app.forgetCheerer = (keys) => {
		if (cheers.forget(keys)) broadcast(syncNow());
	};

	/** Every room event, as one logged rev: each socket gets the deltas from the room it last had, coalesced, with
	 *  the event riding along for the old stores. */
	function broadcast(e: ServerEvent | null): void {
		// D-39: One more song's turn sung or gone moves the night on before anyone is told the line changed.
		settleEndAfter(app);
		const topic = broadcastTopicFor(app.activeRoomId);
		const secret = hiddenFrom(state.entries, undefined).length > 0 || app.surpriseHolds.live(app.now()).size > 0;
		const sync = syncNow();
		const facts = roomFacts();
		const nextTv = viewOf(undefined, sync, facts);
		// D-26: this broadcast carries the current minute's onset window to every socket.
		stageBeat.markSent(state.playback.positionSec);
		const roomWide = diffSnapshots(tvView ?? nextTv, nextTv).filter((x) => x.type !== 'me.patch');
		tvView = nextTv;
		const entry = ring.append({ d: roomWide, event: e }, secret);
		// D-37: "You're up" when the turn's intro begins (its phone shows Start), or else when the TV starts the song
		// (`startedId`, the old phone's moment too), once per turn; to every phone of its singer and of a joined partner
		// (`partnerId` is set only by an accept), never anyone else or the TV.
		const started = (state.playback.introUntil ? state.playback.currentEntryId : state.playback.startedId) ?? null;
		const upTurn = started && started !== youUpSent ? state.entries.find((x) => x.id === started) : undefined;
		// Kept through the gap between an intro's end and the TV's confirm; forgotten once another turn is on stage.
		if (started) youUpSent = started;
		else if (state.playback.currentEntryId !== youUpSent) youUpSent = null;
		const upTo = new Set(upTurn ? [upTurn.singerId, ...(upTurn.partnerId ? [upTurn.partnerId] : [])] : []);
		for (const ws of roomSockets) {
			if (!ws.isSubscribed(topic) || !ws.data.view || !ws.data.frames) continue;
			const next = viewOf(ws.data.singerId, sync, facts);
			const diff = ws.data.tv ? tvDeltas(ws, next) : diffSnapshots(ws.data.view, next);
			const youUp = upTurn && !ws.data.tv && ws.data.singerId && upTo.has(ws.data.singerId);
			// D-47: a removed screen hears no room deltas, and no old-TV events, only its own `tv.status`.
			const removed = ws.data.shutOut?.status === 'removed';
			const d: Delta[] = removed
				? diff.filter((x) => x.type === 'tv.status')
				: youUp
					? [...diff, { type: 'turn.you-up', turnId: upTurn.id }]
					: diff;
			ws.data.view = next;
			const by = ws.data.singerId ? removing.get(ws.data.singerId) : undefined;
			if (by) {
				// What was waiting is from before the removal; the removal's own frame leads with it, and goes now.
				ws.data.frames.flush();
				d.unshift({ type: 'room.removed-you', by });
			}
			ws.data.frames.push(entry.rev, d, removed ? [] : legacyFor(ws, e));
			// The old TV plays, pauses and seeks on `playback:state`, and a seek moves no delta (positions are not
			// compared), so it must not wait out the window or share a frame with the next command. Flushed after the
			// burst it belongs to, not inside it: a failed song's `playback:state` (held, paused) and `nowplaying:changed`
			// are one burst, and split apart the TV starts the next song under the notice (wont-play.spec.ts).
			// The grouping holds only while each burst publishes with no await in it: an await lets this microtask run.
			if (e?.type === 'playback:state') {
				const frames = ws.data.frames;
				queueMicrotask(() => frames.flush());
			}
		}
		tv.boundary();
		armHold();
		if (state.playback.currentEntryId !== stageSeen) {
			stageSeen = state.playback.currentEntryId;
			queueMicrotask(phaseTick);
		}
	}
	/** D-19: once the struck old code's 10 minutes end, one broadcast takes it off the TVs, even in a quiet room. */
	function dropPreviousCode(): void {
		if (previousCodeOf(app.rooms.codeState(app.activeRoomId), app.now())) return;
		if ([...roomSockets].some((ws) => ws.data.tv?.room.previousCode)) broadcast(null);
	}
	/** A TV's screen from the room it is sent now: the `tv.*` deltas from the screen it last had. */
	function tvDeltas(ws: Ws, room: RoomSnapshot): Delta[] {
		const next = tvSnapshotOf(ws, room);
		const d = diffTv(ws.data.tv!, next);
		ws.data.tv = next;
		return d;
	}
	/** A room change only the D-01 wire carries (the opt-in host, D-02): its deltas once, then each notice to every
	 *  phone as an `event` frame, which bumps no rev. The TV's are held, and reach it as `tv.notice` in those deltas. */
	function roomChanged(...notices: RoomNotice[]): void {
		for (const notice of notices) tvNotices.add(notice);
		broadcast(null);
		const topic = broadcastTopicFor(app.activeRoomId);
		for (const notice of notices)
			for (const ws of roomSockets)
				if (ws.data.role !== 'tv' && ws.isSubscribed(topic)) send(ws, { t: 'event', e: { kind: 'notice', notice } });
	}
	app.roomChanged = roomChanged;
	// D-11: a song that failed on stage is the TV's band alone (T-06), held for its 5 s like a notice; the phones have
	// their own (G-25's sheet, `fail.room`).
	app.songFailed = (singer) => {
		tvNotices.add({ key: 'fail.tv', by: singer });
		broadcast(null);
	};

	/** A phase step (D-22): its `room.patch` once, a `notice.phase` when someone switched it by hand, and the prompt,
	 *  as an `event`, to the one person it asks. */
	function phaseChanged(step: PhaseStep, by?: PersonRef): void {
		if (!step.changed) return;
		if (step.switched) {
			// D-21: the room's TV shows the change between songs for `phaseMs` (T-09), then any crate it featured (T-10).
			holds.ask(phaseAsk(tvView?.room.phase, step.switched));
			// A phase start features its linked crate (D-09), in the same room.patch, unless one is featured by hand.
			if (featureForPhase(app, step.switched) && app.rooms.featured(app.activeRoomId).crateId)
				holds.ask({ kind: 'featured' });
		}
		const at = new Date(app.now()).toISOString();
		roomChanged(...(step.switched && by ? [{ key: 'notice.phase' as const, by, what: step.switched, at }] : []));
		const ask = step.prompt;
		if (ask)
			for (const ws of roomSockets)
				if (ws.data.singerId === ask.askedOf.singerId)
					send(ws, { t: 'event', e: { kind: 'phase.prompt', to: ask.to, switchesAt: ask.switchesAt } });
	}
	app.phaseChanged = phaseChanged;
	// The clock's turn every 10 s, and at once when the stage changes: a due switch waits for the song to end.
	const phaseTick = () => phaseChanged(app.phases.tick());
	let stageSeen = state.playback.currentEntryId;

	/** The TV topic, NEVER `broadcast`: phones are not subscribed to it. */
	const publishToTv = (e: ServerEvent) => server?.publish(roomTvTopic(app.activeRoomId), JSON.stringify(e));

	/** buildHubDeps (app.ts) wires every app-derived hook; only per-socket values are supplied here. */
	function depsOf(ws: Ws | undefined): HubDeps {
		return buildHubDeps(app, {
			broadcast,
			actorSingerId: ws?.data.singerId,
			listOnline: () => membership.here,
			listAway: () => membership.away,
			seenOp: (id) => ops.record(id, ws?.data.singerId ?? ''),
			// NON-recording, for the validation-failure re-ack path: a rejected op must not enter the
			// ledger, or its own resend would falsely re-ack.
			hasOp: (id) => ops.has(id),
			tvConnected: tv.connected
		});
	}

	/** The missed revs, one frame each, as this viewer reads them; the last also carries this socket's `me`. */
	function replayTo(ws: Ws, missed: { rev: number; d: Logged }[], deps: HubDeps): void {
		const now = viewOf(ws.data.singerId, syncEvent(state, deps));
		missed.forEach((entry, i) => {
			const d = deltasFor(entry.d.d, ws.data.singerId);
			if (i === missed.length - 1) {
				d.push({ type: 'me.patch', patch: now.me });
				// The logged deltas are the room as a TV sees it, so the host's own pending invite (D-40) rides here.
				if (now.room.host?.invite) d.push({ type: 'room.patch', patch: { host: now.room.host } });
			}
			const legacy = legacyFor(ws, entry.d.event);
			send(ws, { t: 'delta', epoch: ring.epoch, from: entry.rev, rev: entry.rev, d, legacy });
		});
		ws.data.frames?.clear();
		ws.data.view = now;
	}

	return {
		broadcast,
		publishToTv,
		sendTo,
		refreshMembership,
		/** Sends what waits for this socket now: its own op's ack (the old wire's `queue:patch` `causedBy`) is in it, and
		 *  a row the singer just moved stays locked until that lands. Call it once the op's whole burst is published. */
		flushTo(ws: Ws): void {
			ws.data.frames?.flush();
		},

		/** Wired once the listener exists, so app-driven publishes route through the same instance `deps` uses. */
		bind(s: Server<SocketData>): void {
			server = s;
			// The ring's deltas count from the room as it is now, so a replay across the first broadcast is whole.
			tvView = viewOf(undefined, syncNow());
			setPublish(broadcast, publishToTv);
			// An End the night a restart cut short closes now, or waits out what is left of its Undo (D-23).
			resumeNightEnd(app);
			// A Delete history or Keep off whose night ended while the server was down drops its rows now (#2481).
			app.nights.settlePending(app.now());
			// The checks keep running all night (D-13); each rebuild pushes only what changed.
			const checkNow = () => void app.checks.refresh(app).catch(() => {});
			// D-13's `tv` check reads the room's TV, so it is rebuilt when that TV comes, goes or is renamed rather than at
			// the next timed check: until then C-08 drew a TV on the seat as Not connected (#2821).
			const tvOf = () => app.screens?.list().find((s) => s.isTv)?.name ?? null;
			let checkedTv = tvOf();
			// Phones' `tv.status` (D-21) and `room.patch { screens }` (D-41): one broadcast when either moved, none for an
			// edge that moved nothing (a drift report inside the same tenth).
			tv.onStatus(() => {
				if (tvOf() !== checkedTv) {
					checkedTv = tvOf();
					checkNow();
				}
				if (!tvView) return;
				const screens = app.screens?.screens() ?? [];
				if (tvView.tv.status !== tv.status() || JSON.stringify(tvView.room.screens) !== JSON.stringify(screens))
					broadcast(null);
			});
			// A shut-out screen (T-15) is told why in one snapshot of its own.
			tv.onShutOut((ws) => snapshotTo(ws, depsOf(ws)));
			// D-37: `now.canKey` follows the room's TV; one broadcast when it says.
			tv.onCaps(() => broadcast(null));
			// D-47: a screen's own state moved (`tv:audio`): its `tv.status`, and the room's TV's scene, go out.
			tv.onScreenChange(() => broadcast(null));
			setInterval(refreshMembership, MEMBERSHIP_SWEEP_MS).unref?.();
			setInterval(dropPreviousCode, MEMBERSHIP_SWEEP_MS).unref?.();
			setInterval(phaseTick, PHASE_TICK_MS).unref?.();
			checkNow();
			setInterval(checkNow, CHECKS_EVERY_MS).unref?.();
			// D-26: the onset window moves on each minute while a song plays, broadcast only when it has moved. Asked
			// every few seconds, so a new minute goes out soon after it starts, not up to a minute late.
			setInterval(() => {
				if (state.playback.isPlaying && stageBeat.moved(state.playback.positionSec)) broadcast(null);
			}, BEAT_REFRESH_MS / 12).unref?.();
		},

		open(ws: Ws): void {
			ws.data.pacer = new SnapshotPacer(
				() => app.now(),
				(ms, run) => setTimeout(run, ms)
			);
			ws.data.frames = createFrameCoalescer<ServerEvent>((b) =>
				send(ws, { t: 'delta', epoch: ring.epoch, from: b.from, rev: b.rev, d: b.d, legacy: b.extra })
			);
		},

		/** Joins the room once the socket's role has let it in. */
		join(ws: Ws): void {
			// A Leave that landed after the upgrade ended this token, so the socket opens as a spectator.
			singerSockets.bindAtOpen(ws, (token) => app.singers.bySessionToken(token));
			roomSockets.add(ws);
			// Own room topic only: isolation is between rooms, not against a viewer of the room this box
			// serves. An unscoped spectator defaults to the served room.
			ws.subscribe(subscribeTopicFor(ws.data.roomId, app.activeRoomId));
			// TVs ALSO hear the TV-only topic; a phone never subscribes to it, so it cannot receive `tv:tonight`.
			const tvTopic = tvTopicFor(ws.data.role, ws.data.roomId, app.activeRoomId);
			if (tvTopic) ws.subscribe(tvTopic);
		},

		/** After the role's own open: announce only on the 0→1 transition, so a second tab does not spam the roster. */
		present(ws: Ws): void {
			if (ws.data.singerId && app.presence.connect(ws.data.singerId, app.now())) refreshMembership();
		},

		depsFor: (ws: Ws) => depsOf(ws),

		/** The D-01 envelope (`t`), guarded before any field is read (API-02). False for a frame that is not one. */
		envelope(ws: Ws, decoded: unknown, deps: HubDeps): boolean {
			// Any frame is a beat (D-20): a phone quiet for 60 s on an open socket read away, and this brings it back.
			if (ws.data.singerId && app.presence.beat(ws.data.singerId, app.now())) refreshMembership();
			if (decoded === null || typeof decoded !== 'object' || !('t' in decoded)) return false;
			const parsed = parseClientFrame(decoded);
			if (!parsed.ok) {
				if (parsed.opId) send(ws, { t: 'reject', opId: parsed.opId, code: 'bad_request' });
				return true;
			}
			const frame = parsed.frame;
			// Every answer that costs a room goes through the pacer, and is worked out when it is sent.
			const pace = (answer: () => void) => ws.data.pacer!.request(answer);
			switch (frame.t) {
				case 'hello':
					// D-37: a phone that shows Start; its singer's songs wait in their intro for it.
					ws.data.showsStart = ws.data.role !== 'tv' && frame.start === true;
					pace(() => {
						const answer = ring.answer(frame.epoch, frame.rev);
						// The ring logs the phones' deltas, so a TV behind is rebuilt whole (TV-44).
						if (answer.kind === 'snapshot' || (answer.kind === 'replay' && ws.data.role === 'tv'))
							snapshotTo(ws, deps, true);
						else if (answer.kind === 'replay') replayTo(ws, answer.missed, deps);
						if (answer.kind === 'none') {
							ws.data.view = viewOf(ws.data.singerId, syncEvent(state, deps));
							if (ws.data.role === 'tv') ws.data.tv = tvSnapshotOf(ws, ws.data.view);
						}
					});
					break;
				case 'resync':
					pace(() => snapshotTo(ws, deps));
					break;
				case 'hb':
					send(ws, { t: 'hb' });
					break;
				case 'cmd':
					if (frame.op.op === 'react') react(ws, frame.opId, frame.op);
					else if (isLineOp(frame.op)) lineCmd(ws, frame.opId, frame.op, deps);
					else if (frame.op.op === 'line.undo') undoCmd(ws, frame.opId, frame.op.undo, deps);
					else if (frame.op.op.startsWith('play.')) playbackCmd(ws, frame.opId, frame.op as PlaybackOp, deps);
					// shortcut: the other RoomOps land with their D-items (ENC-API-037, 038).
					else send(ws, { t: 'reject', opId: frame.opId, code: 'bad_request' });
					return true;
			}
			// On `hb` too, so a screen that took the seat while connected still starts a waiting hold.
			tv.greeted(ws, deps);
			return true;
		},

		close(ws: Ws): void {
			ws.data.frames?.clear();
			singerSockets.remove(ws);
			roomSockets.delete(ws);
			// The last socket closing marks AWAY after 60 s (D-20), not gone: chip, place and songs are kept. Expiry
			// to `gone` is the sweep's job. A socket released by a Leave has no singer by now, so it marks nothing.
			if (ws.data.singerId && app.presence.disconnect(ws.data.singerId, app.now()))
				setTimeout(refreshMembership, AWAY_AFTER_MS).unref?.();
		}
	};
}

export type RoomChannel = ReturnType<typeof createRoomChannel>;
