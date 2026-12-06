// The redesign's one socket per page (01 §5.1-§5.4, AR-18, AR-20, AR-25, AR-26): hello with epoch and rev, a
// resync on a rev gap or a new epoch, backoff 0.5/1/2/4 s then 8 s ±20 % forever, and `hb` every 15 s while
// visible. It is the only writer of the store's connection, rev and notices. The old UI keeps `$lib/ws/client`.
// The contract's own files, not its barrel: the TV loads this client, and the barrel brings every schema (tv-bundle).
import { LEFT_CLOSE_CODE, TV_REMOVED_CLOSE_CODE, TV_RESCREEN_CLOSE_CODE } from '$lib/contract/core/events';
import { ADMIN_REFUSED_CLOSE_CODE } from '$lib/contract/socket';
import type { AdminDelta, AdminSnapshot, RoomSnapshot, TvSnapshot } from '$lib/contract/state';
import type { Connection, PartyStore } from './store.svelte';
import type { Delta, PersonRef, RoomNotice, ServerFrame } from './types';
import { phoneZone } from '../phone-zone';

/** The admin channel's store (D-45, ENC-ADMA-002's AdminStore): what this client writes on `role: 'admin'`. */
export interface AdminChannelStore {
	connection: Connection;
	rev: number;
	applySnapshot(s: AdminSnapshot): void;
	applyDeltas(batch: readonly AdminDelta[]): void;
}

type AnyDelta = Delta | AdminDelta;

export interface PartySocket {
	send(data: string): void;
	close(): void;
	onopen: (() => void) | null;
	onclose: ((ev?: { code?: number }) => void) | null;
	onmessage: ((ev: { data: string }) => void) | null;
	readyState?: number;
}

/** ST-003's coalescer as this client uses it: `push` each delta, batches come back through `apply`;
 *  `clear` drops what is still queued, because a resync's snapshot replaces it (01 §4.4). */
export interface Coalescer {
	/** One server frame's deltas: a frame applies as one batch when it must apply at once (coalesce.ts). */
	push(...ds: AnyDelta[]): void;
	clear(): void;
}

export interface PartyClientOptions {
	/** `admin`: `/ws?role=admin` (D-45), feeding an AdminChannelStore; it has no events, notices or `hb` answers. */
	role: 'phone' | 'tv' | 'admin';
	store: PartyStore | AdminChannelStore;
	connect?: (url: string) => PartySocket;
	/** Builds the coalescer around `apply`: ST-003's `(apply) => createCoalescer(250, apply)`. */
	coalesce?: (apply: (batch: AnyDelta[]) => void) => Coalescer;
	onYouUp?: (turnId: string) => void;
	onRemovedYou?: (by: PersonRef) => void;
	/** Frames this client does not consume itself: ack, reject, error, and events other than notices. */
	onFrame?: (frame: ServerFrame) => void;
	/** Each room notice, with the turns that were yours as this client last saw them (turn id → song id): a notice can
	 *  outrun the delta that removed the turn it names (D-38's owner toast). */
	onNotice?: (notice: RoomNotice, mine: ReadonlyMap<string, string>) => void;
	/** After a snapshot is applied: the offline queue replays here (AR-23). */
	onSnapshot?: () => void;
	/** The server ended this socket on purpose (`left`, `removed`, `expired`); the client has stopped. */
	onTerminal?: (why: Connection) => void;
	/** The socket is open and `hello` is sent. A short drop is answered with the missed deltas, not a snapshot, so the
	 *  offline queue replays here too (AR-23). */
	onOpen?: () => void;
	/** TV channel: the page's screen id, sent as `screen=`; `fresh` mints a new one. The TV page passes
	 *  `(fresh) => tvScreenId(undefined, fresh)` ($lib/party may not import $lib/tv). */
	screenId?: (fresh: boolean) => string;
	/** TV channel: the screen's own store (ENC-TVF-001, `$lib/tv/tv-store`). Its snapshot and every delta go there
	 *  rather than to `store`, which keeps the connection, rev and extras. */
	tv?: { snapshot(s: TvSnapshot, epoch: string, rev: number): void; delta(d: Delta): void };
	/** Dev fixtures' `?offline=1` (01 §7.1): the socket still runs, so the fixture's snapshot lands, but the page
	 *  reads `offline` throughout. Terminal closes still win. */
	holdOffline?: boolean;
	/** Bind visibility/online/offline listeners. No-op outside a browser. */
	bindLifecycle?: boolean;
	isVisible?: () => boolean;
	isOnline?: () => boolean;
	random?: () => number;
	/** The wall clock `store.retryAt` is on. */
	now?: () => number;
	setTimeoutFn?: (fn: () => void, ms: number) => unknown;
	clearTimeoutFn?: (id: unknown) => void;
}

/** AR-25: the delays between tries; the last repeats forever. Each is jittered by ±20 %. */
export const BACKOFF_MS = [500, 1000, 2000, 4000, 8000];
/** T-15: a screen one too many asks again this often, the backoff's slowest step. */
export const FULL_RETRY_MS = 8000;
export const HEARTBEAT_MS = 15_000;
/** The server answers every `hb`; silence this long after one means the socket is gone without a close. */
export const LIVENESS_MS = 10_000;
/** R23: a notice shows for 5 s. */
export const NOTICE_MS = 5_000;

// shortcut: until ST-003 (#2247) is wired in, batches apply as they arrive; pass `coalesce` to batch them.
const passThrough = (apply: (batch: AnyDelta[]) => void): Coalescer => ({
	push: (...ds) => ds.length > 0 && apply(ds),
	clear() {}
});

const hasDocument = () => typeof document !== 'undefined';

/** Close codes that end the socket for good on each channel, and the state each leaves (#2265). Any other code
 *  reconnects. */
const TERMINAL: Record<PartyClientOptions['role'], Partial<Record<number, Connection>>> = {
	phone: { [LEFT_CLOSE_CODE]: 'left' },
	tv: { [TV_REMOVED_CLOSE_CODE]: 'removed' },
	admin: { [ADMIN_REFUSED_CLOSE_CODE]: 'expired' }
};

type OptionalHook =
	'onYouUp' | 'onRemovedYou' | 'onFrame' | 'onNotice' | 'onSnapshot' | 'onTerminal' | 'onOpen' | 'screenId' | 'tv';

export class PartyClient {
	#o: Required<Omit<PartyClientOptions, OptionalHook>> & Pick<PartyClientOptions, OptionalHook>;
	#sock: PartySocket | null = null;
	#epoch: string | null = null;
	#rev = 0;
	#resyncing = false;
	#coalescer: Coalescer;
	#attempt = 0;
	#closed = true;
	#awaitingHb = false;
	/** This TV was told it is one screen too many, and is asking again (T-15). */
	#full = false;
	#timers = { retry: null as unknown, hb: null as unknown, live: null as unknown };
	#bound = false;
	/** Every turn that has been yours this session, turn id → song id. Ids are never reused, so it only grows. */
	#mine = new Map<string, string>();

	constructor(o: PartyClientOptions) {
		this.#o = {
			connect: (url) => new WebSocket(url) as unknown as PartySocket,
			bindLifecycle: true,
			holdOffline: false,
			isVisible: () => !hasDocument() || document.visibilityState === 'visible',
			isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
			random: Math.random,
			now: Date.now,
			// Wrapped: a bare `setTimeout` called as a method throws "Illegal invocation" in browsers.
			setTimeoutFn: (fn, ms) => setTimeout(fn, ms),
			clearTimeoutFn: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
			...o,
			// After the spread: an explicit `coalesce: undefined` must not undo the default.
			coalesce: o.coalesce ?? passThrough
		};
		this.#coalescer = this.#o.coalesce((batch) => {
			if (this.#o.role === 'admin') (this.#o.store as AdminChannelStore).applyDeltas(batch as AdminDelta[]);
			else {
				this.#rememberMine();
				this.#applyBatch(batch as Delta[]);
			}
			this.#o.store.rev = this.#rev;
		});
	}

	/** Phone and TV write the party store; only `role: 'admin'` has the other one. */
	get #party(): PartyStore {
		return this.#o.store as PartyStore;
	}

	/** Until this page's first socket opens: a TV says `fresh=1` once, so the server treats it as a reload (D-48). */
	#fresh = true;

	get url(): string {
		const screen = this.#o.role === 'tv' ? this.#o.screenId?.(false) : '';
		// A phone says its zone, so night phases follow the room's clock when the box has no TZ (#2346).
		const tz = this.#o.role === 'phone' ? `&tz=${encodeURIComponent(phoneZone())}` : '';
		const fresh = this.#o.role === 'tv' && this.#fresh ? '&fresh=1' : '';
		return `/ws?role=${this.#o.role}${screen ? `&screen=${encodeURIComponent(screen)}` : ''}${tz}${fresh}`;
	}

	open(): void {
		if (!this.#closed) return;
		this.#closed = false;
		this.#bind();
		this.#dial();
	}

	close(): void {
		this.#closed = true;
		this.#unbind();
		this.#clearTimers();
		this.#discard();
	}

	/** AR-25a: drop any pending socket, reset the backoff and connect at once. S-01's Try again calls this. */
	reconnectNow(): void {
		if (this.#closed) return;
		this.#attempt = 0;
		this.#clearTimers();
		this.#discard();
		// Only a page's first dial is "connecting"; a redial reads as a reconnect.
		if (this.#o.store.connection === 'online') this.#setConnection('reconnecting');
		this.#dial();
	}

	/** TVS-34: ask for the room whole again, as a skipped rev does; its snapshot replaces what is held. Offline, the
	 *  redial brings one. */
	resync(): void {
		if (this.#closed) return;
		if (!this.send({ t: 'resync' })) return void this.reconnectNow();
		this.#resyncing = true;
		this.#coalescer.clear();
	}

	send(frame: object): boolean {
		const s = this.#sock;
		if (!s || (s.readyState !== undefined && s.readyState !== 1)) return false;
		try {
			s.send(JSON.stringify(frame));
			return true;
		} catch {
			return false;
		}
	}

	#applyBatch(batch: Delta[]): void {
		const moments = () => {
			for (const d of batch) {
				if (d.type === 'turn.you-up') this.#o.onYouUp?.(d.turnId);
				else if (d.type === 'room.removed-you') this.#o.onRemovedYou?.(d.by);
			}
		};
		if (this.#o.role === 'tv' && this.#o.tv) {
			moments();
			for (const d of batch) {
				// D-48: the whole effective map for this screen, as the snapshot's `extras` (AR-47).
				if (d.type === 'tv.extras') this.#party.tvExtras = d.extras;
				this.#o.tv.delta(d);
			}
			return;
		}
		// One batch, one prune: a delta at a time would drop a song the batch's next turn.upsert names (a swap's Undo
		// sends the old song, then its turn back on it).
		this.#party.applyDeltas(batch);
		// A moment reads the state its batch brought, as when it was a batch of its own after the rest.
		moments();
	}

	/** The page's store says when the next attempt is (T-16); the admin channel's store has no such line. */
	#retryAt(at: number | null): void {
		const s = this.#o.store;
		if ('retryAt' in s && s.retryAt !== at) s.retryAt = at;
	}

	#dial(): void {
		this.#retryAt(null);
		const sock = this.#o.connect(this.url);
		this.#sock = sock;
		sock.onopen = () => {
			this.#fresh = false;
			this.#attempt = 0;
			this.#resyncing = false;
			// A refused screen asks plainly, so once let in it is always sent the room whole, never "nothing new" against
			// the refusal's rev (#2778).
			this.send(this.#epoch && !this.#full ? { t: 'hello', epoch: this.#epoch, rev: this.#rev } : { t: 'hello' });
			// A refused screen asking again stays `full` until its snapshot says it is in.
			this.#setConnection(this.#full ? 'full' : 'online');
			this.#beat();
			this.#o.onOpen?.();
		};
		sock.onmessage = (ev) => this.#onMessage(ev.data);
		sock.onclose = (ev) => {
			// DL-BLD-34: another device sent this screen id. Take a new one and redial at once, with no error shown.
			if (this.#o.role === 'tv' && ev?.code === TV_RESCREEN_CLOSE_CODE && this.#o.screenId) {
				this.#o.screenId(true);
				this.#clearTimers();
				this.#discard();
				return this.#dial();
			}
			const terminal = ev?.code === undefined ? undefined : TERMINAL[this.#o.role][ev.code];
			if (terminal) {
				// The server ended this socket on purpose: stop, and let the screen say why.
				this.close();
				this.#setConnection(terminal);
				return this.#o.onTerminal?.(terminal);
			}
			this.#dropped();
		};
	}

	#onMessage(data: string): void {
		this.#awaitingHb = false;
		let f: ServerFrame;
		try {
			f = JSON.parse(data) as ServerFrame;
		} catch {
			return;
		}
		switch (f.t) {
			case 'snapshot':
				return this.#snapshot(f);
			case 'delta':
				return this.#delta(f);
			case 'event':
				if (f.e.kind === 'notice') return this.#notice(f.e.notice);
				return this.#o.onFrame?.(f);
			case 'hb':
				return;
			case 'error':
				// S-09-AT-11: the box is still starting. Not a drop: S-09 shows and the socket asks again on the backoff.
				if (f.code === 'starting' && this.#o.role === 'phone') {
					this.#party.starting = true;
					return this.#dropped();
				}
				return this.#o.onFrame?.(f);
			default:
				return this.#o.onFrame?.(f);
		}
	}

	#snapshot(f: Extract<ServerFrame, { t: 'snapshot' }>): void {
		this.#epoch = f.epoch;
		this.#rev = f.rev;
		this.#resyncing = false;
		// Deltas still queued were sent before this snapshot, which already holds them.
		this.#coalescer.clear();
		// One screen too many is told so in its snapshot (D-28, T-15), not by a close: let the screen say why, drop this
		// socket and ask again every FULL_RETRY_MS, so the screen opens by itself once a slot frees (its copy says so).
		if (this.#o.role === 'tv' && (f.room as TvSnapshot).screen?.status === 'too-many') {
			// The screen's store still takes it, so T-15 reads the limit that refused it.
			this.#o.tv?.snapshot(f.room as TvSnapshot, f.epoch, f.rev);
			this.#full = true;
			this.#clearTimers();
			this.#discard();
			this.#setConnection('full');
			return this.#arm('retry', FULL_RETRY_MS, () => this.#dial());
		}
		// Let in at last: the room's snapshot below replaces the refusal.
		if (this.#full) {
			this.#full = false;
			this.#setConnection('online');
		}
		if (this.#o.role === 'admin') (this.#o.store as AdminChannelStore).applySnapshot(f.room as AdminSnapshot);
		else if (this.#o.role === 'phone') {
			this.#party.starting = false;
			this.#rememberMine();
			this.#party.applySnapshot(f.room as RoomSnapshot);
			this.#rememberMine();
		}
		// The rest of TvSnapshot is the TV screen's own store's; this store keeps the extras only.
		else {
			this.#party.tvExtras = (f.room as TvSnapshot).extras ?? {};
			this.#o.tv?.snapshot(f.room as TvSnapshot, f.epoch, f.rev);
		}
		this.#o.store.rev = f.rev;
		this.#o.onSnapshot?.();
	}

	#delta(f: Extract<ServerFrame, { t: 'delta' }>): void {
		if (this.#resyncing || f.rev <= this.#rev) return;
		// AR-20: a new epoch or a skipped rev means this state can't be patched forward.
		if (f.epoch !== this.#epoch || f.from > this.#rev + 1) {
			this.#resyncing = true;
			this.#coalescer.clear();
			this.send({ t: 'resync' });
			return;
		}
		this.#rev = f.rev;
		this.#coalescer.push(...f.d);
	}

	/** Adds the turns that are yours right now, the one on stage included, to `#mine`. */
	#rememberMine(): void {
		if (this.#o.role !== 'phone') return;
		const { me, turns, now } = this.#party;
		if (!me) return;
		for (const t of turns.values()) if (t.mine) this.#mine.set(t.id, t.songId);
		if (now && (now.singer.singerId === me.singerId || now.partner?.singerId === me.singerId))
			this.#mine.set(now.turnId, now.songId);
	}

	#notice(n: RoomNotice): void {
		this.#rememberMine();
		this.#o.onNotice?.(n, this.#mine);
		const store = this.#party;
		store.notices = [n, ...store.notices];
		// Every notice lives the same 5 s and the list is newest first, so the one expiring is always the last.
		this.#o.setTimeoutFn(() => (store.notices = store.notices.slice(0, -1)), NOTICE_MS);
	}

	/** One heartbeat while the page is visible; the next is always scheduled. */
	#beat(): void {
		// The admin channel answers no `hb` (API-092: a window with nothing new stays silent), so there its liveness
		// rests on the socket's close and the browser's offline event, not on this watchdog.
		if (this.#o.isVisible() && this.send({ t: 'hb' }) && this.#o.role !== 'admin') {
			this.#awaitingHb = true;
			this.#arm('live', LIVENESS_MS, () => {
				if (this.#awaitingHb) this.#dropped();
			});
		}
		this.#arm('hb', HEARTBEAT_MS, () => this.#beat());
	}

	#dropped(): void {
		this.#clearTimers();
		this.#discard();
		if (this.#closed) return;
		this.#setConnection(this.#o.isOnline() ? 'reconnecting' : 'offline');
		const base = BACKOFF_MS[Math.min(this.#attempt, BACKOFF_MS.length - 1)]!;
		this.#attempt++;
		const wait = base * (0.8 + 0.4 * this.#o.random());
		this.#retryAt(this.#o.now() + wait);
		this.#arm('retry', wait, () => this.#dial());
	}

	#setConnection(next: Connection): void {
		if (this.#o.holdOffline && (next === 'online' || next === 'reconnecting')) next = 'offline';
		if (this.#o.store.connection !== next) this.#o.store.connection = next;
	}

	/** Handlers off first, so the old socket's own close can't run this client's drop logic. */
	#discard(): void {
		const s = this.#sock;
		this.#sock = null;
		if (!s) return;
		s.onopen = s.onclose = s.onmessage = null;
		try {
			s.close();
		} catch {
			// already gone
		}
	}

	#arm(which: 'retry' | 'hb' | 'live', ms: number, fn: () => void): void {
		if (this.#timers[which] !== null) this.#o.clearTimeoutFn(this.#timers[which]);
		this.#timers[which] = this.#o.setTimeoutFn(fn, ms);
	}

	#clearTimers(): void {
		for (const k of ['retry', 'hb', 'live'] as const) {
			if (this.#timers[k] !== null) this.#o.clearTimeoutFn(this.#timers[k]);
			this.#timers[k] = null;
		}
		this.#awaitingHb = false;
	}

	#onOnline = () => this.reconnectNow();
	#onOffline = () => {
		if (this.#closed) return;
		this.#dropped();
		this.#setConnection('offline');
	};
	#onVisible = () => {
		if (!this.#o.isVisible()) return;
		if (this.#o.store.connection === 'online') this.#beat();
		else this.reconnectNow();
	};

	#bind(): void {
		if (!this.#o.bindLifecycle || this.#bound || !hasDocument() || typeof window === 'undefined') return;
		document.addEventListener('visibilitychange', this.#onVisible);
		window.addEventListener('online', this.#onOnline);
		window.addEventListener('offline', this.#onOffline);
		this.#bound = true;
	}

	#unbind(): void {
		if (!this.#bound) return;
		document.removeEventListener('visibilitychange', this.#onVisible);
		window.removeEventListener('online', this.#onOnline);
		window.removeEventListener('offline', this.#onOffline);
		this.#bound = false;
	}
}

let current: PartyClient | null = null;

/** AR-18: one PartyClient per page. A second call returns the first, already open. */
export function openParty(o: PartyClientOptions): PartyClient {
	current ??= new PartyClient(o);
	current.open();
	return current;
}
