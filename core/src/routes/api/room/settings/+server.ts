// D-43, D-44: GET /api/room/settings -> ApiOk<RoomSettings> (joined); PUT { patch } -> ApiOk<RoomSettings>, every row
// saved on change, and the TV look's groups merged a field at a time. The phase times are the `phases` control, every other key `settings` (canRoom, D-02). A key that is
// not writable, or a value out of range, is refused `400 bad_request` with `detail.field` and nothing is written.
// See docs/SERVER.md#settings-scopes.
import type { RequestHandler } from '@sveltejs/kit';
import { getApp, roomSyncOf } from '$lib/server/app';
import { apiError, joinedSingerId } from '$lib/server/host-gate';
import { apiFail, apiOk } from '$lib/server/http/api';
import { AddressBucket } from '$lib/server/people/accounts';
import { readJsonBody } from '$lib/server/http/json-body';
import { roomGate, roomGateRefusal } from '$lib/server/rooms/room-gate';
import { DEFAULT_ROOM_SETTINGS, type RoomSettings as StoredRoomSettings } from '$lib/contract/core/settings';
import { PHASE_KEYS, WRITABLE, patchError, toRoomSettings, toStoredPatch } from '$lib/contract/settings';
import type { RoomControl } from '$lib/contract/roles';

// shim: legacy-adapter. The old TV's lyrics and TV columns (the chorus cue, Up for grabs, …), which D-43's Room
// settings has no row for, are still taken here by name: their page went with #2821, but the old TV reads them until
// its own switch PR, which drops them. D-44's own columns are written only through the wire groups, and `queueOrder`
// is read-only (OD-07).
const D44_COLUMNS = ['tvNextMode', 'tvQrMode', 'tvCodeShown'];
const OLD_SCREEN_KEYS = Object.keys(DEFAULT_ROOM_SETTINGS).filter(
	(k) => !(k in WRITABLE) && k !== 'queueOrder' && !D44_COLUMNS.includes(k)
);

// D-44: each phone's settings writes, 60 at once and one back a second, far above a person moving sliders, so one
// phone can't flood the room's TV with deltas (429 rate_limited with Retry-After). One bucket per app.
const SETTINGS_WRITE_BURST = 60;
const SETTINGS_WRITE_REFILL_MS = 1_000;
const buckets = new WeakMap<object, AddressBucket>();
function writesOf(app: object): AddressBucket {
	let b = buckets.get(app);
	if (!b) buckets.set(app, (b = new AddressBucket(SETTINGS_WRITE_BURST, SETTINGS_WRITE_REFILL_MS)));
	return b;
}

export const GET: RequestHandler = async ({ cookies }) => {
	const app = getApp();
	if (!joinedSingerId(cookies)) return apiError(401, 'not_joined');
	return apiOk(toRoomSettings(app.settings.getRoom(app.activeRoomId)));
};

export const PUT: RequestHandler = async ({ request, cookies }) => {
	const app = getApp();
	const singerId = joinedSingerId(cookies);
	if (!singerId) return apiError(401, 'not_joined');
	const writes = writesOf(app);
	if (!writes.take(singerId, app.now()))
		return apiFail(429, 'rate_limited', true, { 'Retry-After': String(writes.retryAfter(singerId, app.now())) });
	const { patch } = await readJsonBody(request);
	if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return apiError(400, 'bad_request');
	const keys = Object.keys(patch);
	const isPhase = (k: string) => (PHASE_KEYS as readonly string[]).includes(k);
	const controls: RoomControl[] = [];
	if (keys.some(isPhase)) controls.push('phases');
	if (keys.some((k) => !isPhase(k))) controls.push('settings');
	for (const control of controls) {
		const gate = roomGate(app, singerId, control);
		if (!gate.ok) return roomGateRefusal(gate);
	}

	const roomId = app.activeRoomId;
	const current = app.settings.getRoom(roomId);
	const wire = Object.fromEntries(Object.entries(patch).filter(([k]) => !OLD_SCREEN_KEYS.includes(k)));
	const old = Object.fromEntries(Object.entries(patch).filter(([k]) => OLD_SCREEN_KEYS.includes(k)));
	const field = patchError(wire, current);
	if (field) return apiError(400, 'bad_request', { field });

	app.settings.setRoom({ ...(old as Partial<StoredRoomSettings>), ...toStoredPatch(wire) }, roomId);
	const settings = app.settings.getEffective(roomId);
	// One broadcast: the old screens' `settings:changed`, and the D-01 `room.patch { settings }` its rebuild sends.
	app.publish({ type: 'settings:changed', settings });
	// Up for grabs rides the sync, so the switch re-sends one: the lobby gains or loses its songs at once.
	if ('upForGrabs' in patch) app.publish(roomSyncOf(app, true));
	// A new output means the room tests the sound again (D-43, D-13).
	if ('audioOutput' in patch && patch.audioOutput !== current.audioOutput) {
		app.checks.soundUntested();
		await app.checks.refresh(app);
	}
	return apiOk(toRoomSettings(settings.room));
};
