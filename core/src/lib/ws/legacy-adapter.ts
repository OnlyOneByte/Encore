// shortcut: old-UI shims, deleted by the switch PRs (ENC-YOU-090/ENC-ROOM-090 phone, ENC-TVC-090 TV); phase 9
// deletes the file. The socket's D-01 reader is legacy-socket.ts, apart so /tv never loads these phone shims.

// Relative, not `$lib`: the server loads this file at runtime for the slot shim below.
import {
	PALETTE_STOPS,
	nearestPaletteStop,
	paletteStopAt,
	type PlayerCommand,
	type ProcessSettings,
	type ProfilePatch,
	type ReactionKind,
	type ServerEvent,
	type Slot,
	type TargetedCommand
} from '../contract';
import type { PlaybackOp } from '../contract/ops';
import { singerSlots as SINGER_SLOTS } from '../design/tokens';
import type { ClientFrame } from '$lib/contract/socket';

// shim: legacy-adapter. Singers have a slot 1-10 now (D-27); the old screens draw a hex from the 48-hue wheel.
// Slot N reads as the wheel stop at N/10 of the way round, and a hex the old ring picked maps back to the nearest
// slot, so slot -> colour -> slot round-trips. Deleted with the wheel by the switch PRs.
const SLOT_STEP = PALETTE_STOPS.length / SINGER_SLOTS;

export function legacySlotColor(slot: Slot): string {
	return paletteStopAt((slot - 1) * SLOT_STEP).fill;
}

export function slotOfLegacyColor(hex: string): Slot {
	const index = PALETTE_STOPS.indexOf(nearestPaletteStop(hex));
	return ((Math.round(index / SLOT_STEP) % SINGER_SLOTS) + 1) as Slot;
}

// The failed-turn shim lives in legacy-entry.ts, so /tv can read it without this file.
export { legacyCanRetry, legacyEntries, legacyEntry, type LegacyEntry } from './legacy-entry';

// shim: legacy-adapter — the old phone's cheer as D-06's `react` cmd (its `room:react` frame is gone). The Room
// switch PR sends it from PartyClient instead.
export function legacyReact(turnId: string, kind: ReactionKind): ClientFrame {
	return { t: 'cmd', opId: crypto.randomUUID(), op: { op: 'react', turnId, kind } };
}

// shim: legacy-adapter — the old phone's transport as D-05's playback ops (its `player:command` frame is gone), and
// the op's reject back as the old `player:stale` / `player:locked` it toasts. `background` has no op and sends nothing.
// The Room switch PR sends the ops from PartyClient instead.
function playbackOpOf(c: PlayerCommand): PlaybackOp | null {
	switch (c.cmd) {
		case 'play':
			return { op: 'play.resume' };
		case 'pause':
			return { op: 'play.pause' };
		case 'restart':
			// The song the card showed, so a restart of one that already ended reads stale (#2637).
			return { op: 'play.restart', turnId: c.entryId };
		case 'skip':
			return { op: 'play.skip', turnId: c.entryId };
		case 'seek':
			return { op: 'play.seek', turnId: c.entryId, toSec: Math.max(0, c.positionSec) };
		case 'key':
			return { op: 'play.key', turnId: c.entryId, keyShift: c.semitones };
		case 'guide':
			return { op: 'play.guide', turnId: c.entryId, level: c.level };
		case 'background':
			return null;
	}
}

export function legacyPlayback(c: PlayerCommand): ClientFrame | null {
	const op = playbackOpOf(c);
	return op ? { t: 'cmd', opId: crypto.randomUUID(), op } : null;
}

const TARGETED = new Set<string>(['skip', 'restart', 'seek', 'key', 'guide']);
const isTargeted = (cmd: PlayerCommand['cmd']): cmd is TargetedCommand['cmd'] => TARGETED.has(cmd);

export function legacyPlaybackRefusal(cmd: PlayerCommand['cmd'], code: string): ServerEvent | null {
	if (code === 'locked') return { type: 'player:locked', cmd };
	if (!isTargeted(cmd)) return null;
	if (code === 'stale') return { type: 'player:stale', cmd };
	if (code === 'not_yours') return { type: 'player:stale', cmd, singerOnly: true };
	return null;
}

// shim: legacy-adapter — D-15 moved the model settings into the model profile. The old Server page reads them as
// `processSettingsOf(settings.profile)` and writes today's flat names through this, onto `PUT /api/admin/profile`.
// The A-09 switch PR deletes it.
export function legacyProfilePatch(body: Partial<ProcessSettings>): ProfilePatch {
	const stems: NonNullable<ProfilePatch['stems']> = {};
	const align: NonNullable<ProfilePatch['align']> = {};
	if (body.defaultEngine !== undefined) stems.engine = body.defaultEngine;
	if (body.defaultModel !== undefined) stems.model = body.defaultModel;
	if (body.enqueueUpgrade !== undefined) stems.autoUpgrade = body.enqueueUpgrade;
	if (body.upgradeEngine !== undefined) stems.upgradeEngine = body.upgradeEngine;
	if (body.upgradeModel !== undefined) stems.upgradeModel = body.upgradeModel;
	if (body.asrModel !== undefined) align.asrModel = body.asrModel;
	if (body.syncMode !== undefined) align.mode = body.syncMode === 'forced' ? 'word' : 'line';
	return {
		...(Object.keys(stems).length ? { stems } : {}),
		...(Object.keys(align).length ? { align } : {}),
		...(body.defaultFetcher !== undefined ? { fetch: { source: body.defaultFetcher } } : {})
	};
}

// shim: legacy-adapter — D-17 (ENC-API-055) replaced POST /api/host/tonight with POST /api/room/night/show. The old
// queue page's Show the night sends it here and gets its old message back (null when sent); T-11's switch PR deletes it.
export async function legacyShowNight(): Promise<string | null> {
	const r = await fetch('/api/room/night/show', { method: 'POST' });
	if (r.ok) return null;
	const body = (await r.json().catch(() => null)) as { code?: string; detail?: { reason?: string } } | null;
	if (body?.detail?.reason === 'busy') return 'Show the night once the queue is empty';
	return body?.code === 'not_found' ? 'No songs tonight yet' : "Couldn't show the night";
}
