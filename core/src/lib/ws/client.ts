// Client realtime socket: connects to /ws, heartbeats (`hb`), auto-reconnects with capped backoff, and says `hello`
// once per connection (D-01). Frames go through the legacy adapter, so `onEvent` still hears today's events. Gap
// detection: a delta that skips a rev, or a queue:patch whose rev skips ahead, asks for a `resync`. Testable by
// injecting a WebSocket factory (the `connect` option). See docs/SERVER.md#the-socket-protocol.

import type { ServerEvent, ClientEvent } from '$lib/contract';
import type { ClientFrame } from '$lib/contract/socket';
import { LegacyAdapter } from './legacy-socket';
import { trySend } from './send';

export interface MinimalSocket {
	send(data: string): void;
	close(): void;
	onopen: (() => void) | null;
	onclose: ((ev?: { code?: number }) => void) | null;
	onmessage: ((ev: { data: string }) => void) | null;
	/** OPTIONAL: a real socket always has it, and `canSend` treats an absent readyState as sendable, so this
	 * lets a test double EXPRESS a non-open state without forcing every double to. */
	readyState?: number;
}

export interface WsClientOptions {
	url: string;
	connect?: (url: string) => MinimalSocket; // injectable for tests
	onEvent: (e: ServerEvent) => void; // server events for the store to apply
	getLastRev: () => number; // store's current rev (for hello + gap detection)
	onResyncNeeded?: () => void; // fired when a gap is detected (store may also resync on sync)
	/** shim: legacy-adapter. Every D-01 frame as it arrives, for what the `legacy` events do not carry (the old TV's
	 *  shut-out snapshot and `tv.reload`, D-28). */
	onFrame?: (frame: unknown) => void;
	/** Fired on every connected-state edge, so the UI can show an offline cue. A drop the server closed on purpose
	 *  carries its close code. */
	onConnectionChange?: (connected: boolean, closeCode?: number) => void;
	heartbeatMs?: number;
	/** How long a heartbeat may go unanswered before this socket is presumed dead. The server answers every `hb`
	 * with an `hb`, so silence past this window means the socket is gone though it never fired `close`. */
	livenessTimeoutMs?: number;
	backoff?: number[]; // reconnect delays (ms), last value repeats
	/** Bind page-lifecycle listeners (visibility/online/pageshow/resume). No-op outside a browser. */
	bindLifecycle?: boolean;
	setTimeoutFn?: typeof setTimeout;
	clearTimeoutFn?: typeof clearTimeout;
}

const defaultConnect = (url: string): MinimalSocket => new WebSocket(url) as unknown as MinimalSocket;

/** The reconnect delays (ms), the last one repeating. Exported because the room link retries `/api/me` on the same
 * cadence: one rhythm of asking again, whichever half of the link went quiet. */
export const RECONNECT_BACKOFF_MS = [250, 500, 1000, 2000, 5000];

type ResolvedOptions = Required<Omit<WsClientOptions, 'onResyncNeeded' | 'onConnectionChange'>> &
	Pick<WsClientOptions, 'onResyncNeeded' | 'onConnectionChange'>;

export class WsClient {
	#opt: ResolvedOptions;
	#sock: MinimalSocket | null = null;
	#hbTimer: ReturnType<typeof setTimeout> | null = null;
	#reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	#livenessTimer: ReturnType<typeof setTimeout> | null = null;
	#attempt = 0;
	#closedByUs = false;
	/** A beat is out and unanswered. Any inbound frame clears it; the watchdog acts if it doesn't. */
	#awaitingAck = false;
	#lifecycleBound = false;
	/** Kept across reconnects: the epoch and rev a new socket's hello names. */
	#adapter = new LegacyAdapter();
	connected = false;

	constructor(opt: WsClientOptions) {
		this.#opt = {
			connect: defaultConnect,
			heartbeatMs: 15_000,
			livenessTimeoutMs: 10_000,
			bindLifecycle: true,
			backoff: RECONNECT_BACKOFF_MS,
			// WRAPPED, never a bare `setTimeout`: stored on an object and called as a method, a bare reference gets the wrong
			// `this` and the browser throws "Illegal invocation". That throw lands inside onopen, so the heartbeat never arms
			// and auto-reconnect never schedules — and tests pass either way, because they inject their own timer functions.
			setTimeoutFn: ((fn: () => void, ms?: number) => setTimeout(fn, ms)) as typeof setTimeout,
			clearTimeoutFn: ((id: ReturnType<typeof setTimeout>) => clearTimeout(id)) as typeof clearTimeout,
			onResyncNeeded: undefined,
			onConnectionChange: undefined,
			...opt
		} as ResolvedOptions;
	}

	open(): void {
		this.#closedByUs = false;
		this.#bindLifecycle();
		this.#dial();
	}

	close(): void {
		this.#closedByUs = true;
		this.#unbindLifecycle();
		this.#clearTimers();
		this.#sock?.close();
		this.#sock = null;
		this.#setConnected(false);
	}

	/**
	 * Send a client event, reporting whether it actually went out: every send goes through `trySend`, because optional
	 * chaining guards an ABSENT socket and not a connecting, closing or closed one, and sending on those throws.
	 * DELIBERATELY NOT A RETRY QUEUE — replaying a queued `pause` after a reconnect could act on a different song than
	 * the one the guest was looking at, so the honest failure is to drop it and say so; the reconnect path resyncs
	 * authoritative state. `quiet` changes only whether the drop is LOGGED, never whether it is sent.
	 */
	send(e: ClientEvent | ClientFrame, opts?: { quiet?: boolean }): boolean {
		const sent = trySend(this.#sock, JSON.stringify(e));
		if (!sent && !opts?.quiet) console.warn(`[ws] dropped ${'t' in e ? e.t : e.type} — socket not open`);
		return sent;
	}

	/** shim: legacy-adapter. A sent `cmd`'s reject reaches `onEvent` as the old event `asEvent` names. */
	onReject(opId: string, asEvent: (code: string) => ServerEvent | null): void {
		this.#adapter.onReject(opId, asEvent);
	}

	/** Re-verify the connection after the page was frozen or the network came back. A socket frozen with its page is
	 * INDISTINGUISHABLE from a live one — `connected` stays true and no close fires until the OS gets round to it,
	 * which on mobile can be never — so a wake beats immediately and lets the liveness watchdog settle the question. */
	wake(): void {
		if (this.#closedByUs) return;
		this.#attempt = 0; // a wake is not a retry — it must not inherit a capped backoff delay
		if (!this.connected) {
			this.#clearTimers();
			this.#dial();
			return;
		}
		this.#beat();
	}

	#dial(): void {
		const sock = this.#opt.connect(this.#opt.url);
		// DISCARD BEFORE OVERWRITING `#sock`. A redial can happen while a previous socket is still live or connecting, and
		// without this the old one is orphaned with its handlers attached: its eventual `onclose` runs the teardown against
		// the CURRENT socket, killing the live heartbeat and multiplying connections.
		this.#discard(this.#sock);
		this.#sock = sock;
		sock.onopen = () => {
			this.#setConnected(true);
			this.#attempt = 0;
			// Once per connection; the server replies with a snapshot (see the legacy adapter's `hello`).
			this.send(this.#adapter.hello());
			this.#beat();
		};
		sock.onmessage = (ev) => this.#onMessage(ev.data);
		sock.onclose = (ev) => {
			this.#setConnected(false, ev?.code);
			this.#clearTimers();
			if (!this.#closedByUs) this.#scheduleReconnect();
		};
	}

	#onMessage(data: string): void {
		this.#awaitingAck = false; // any inbound frame proves the socket is alive
		let frame: unknown;
		try {
			frame = JSON.parse(data);
		} catch {
			return;
		}
		this.#opt.onFrame?.(frame);
		const { events, reply } = this.#adapter.read(frame);
		if (reply) {
			this.#opt.onResyncNeeded?.();
			this.send(reply);
		}
		let asked = false;
		for (const e of events) {
			// gap detection: a patch that jumps more than one rev past the store means it missed something. Only the patch
			// waits for the snapshot: a coalesced frame carries other events (a failure, a status) that still apply.
			if (e.type === 'queue:patch' && e.patch.rev > this.#opt.getLastRev() + 1) {
				if (!asked) {
					this.#opt.onResyncNeeded?.();
					this.send({ t: 'resync' });
				}
				asked = true;
				continue;
			}
			this.#opt.onEvent(e);
		}
	}

	/** One heartbeat: hb (the server answers it), arm the watchdog, schedule the next beat. */
	#beat(): void {
		// Not while hidden, like the new client: the server reads a quiet phone as away (D-20), and a throttled
		// hidden tab would flicker between here and away. Showing the page again wakes the link. shim: legacy-adapter
		if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return this.#scheduleHeartbeat();
		this.#awaitingAck = true;
		this.send({ t: 'hb' });
		this.#armLiveness();
		this.#scheduleHeartbeat();
	}

	#scheduleHeartbeat(): void {
		if (this.#hbTimer) this.#opt.clearTimeoutFn(this.#hbTimer);
		this.#hbTimer = this.#opt.setTimeoutFn(() => this.#beat(), this.#opt.heartbeatMs);
	}

	#armLiveness(): void {
		if (this.#livenessTimer) this.#opt.clearTimeoutFn(this.#livenessTimer);
		this.#livenessTimer = this.#opt.setTimeoutFn(() => {
			if (this.#closedByUs || !this.#awaitingAck) return;
			this.#presumeDead();
		}, this.#opt.livenessTimeoutMs);
	}

	/** Tear down a socket that stopped answering but never closed. */
	#presumeDead(): void {
		this.#discard(this.#sock);
		this.#sock = null;
		this.#setConnected(false);
		this.#clearTimers();
		this.#scheduleReconnect();
	}

	/** Detach a socket's handlers, THEN close it. The order is the contract: handlers off first, so the socket's own
	 * `onclose` cannot fire this client's reconnect and timer logic on top of whatever the caller does next. The caller
	 * owns `#sock`; this only makes the passed socket dead. */
	#discard(sock: MinimalSocket | null): void {
		if (!sock) return;
		sock.onopen = null;
		sock.onclose = null;
		sock.onmessage = null;
		try {
			sock.close();
		} catch {
			// already gone — the point was to stop using it, which we have
		}
	}

	#scheduleReconnect(): void {
		const delays = this.#opt.backoff;
		const delay = delays[Math.min(this.#attempt, delays.length - 1)]!;
		this.#attempt++;
		this.#reconnectTimer = this.#opt.setTimeoutFn(() => this.#dial(), delay);
	}

	#setConnected(next: boolean, closeCode?: number): void {
		if (this.connected === next) return;
		this.connected = next;
		this.#opt.onConnectionChange?.(next, closeCode);
	}

	#clearTimers(): void {
		if (this.#hbTimer) this.#opt.clearTimeoutFn(this.#hbTimer);
		if (this.#reconnectTimer) this.#opt.clearTimeoutFn(this.#reconnectTimer);
		if (this.#livenessTimer) this.#opt.clearTimeoutFn(this.#livenessTimer);
		this.#hbTimer = null;
		this.#reconnectTimer = null;
		this.#livenessTimer = null;
		this.#awaitingAck = false;
	}

	#onWake = () => this.wake();
	#onVisibility = () => {
		if (typeof document !== 'undefined' && document.visibilityState === 'visible') this.wake();
	};

	/* THE LOSS SIDE OF THE LIFECYCLE, and its absence was the root cause of six separate behavioural defects.
	 * Every other listener here is a RECOVERY signal — `online`, `pageshow`, `resume`, `visibilitychange` all
	 * call `wake()`. Nothing was bound to the browser telling us the link had GONE, so the only detection path
	 * was waiting out `heartbeatMs` (15s) plus `livenessTimeoutMs` (10s): a TCP connection that is never going to
	 * answer again looks perfectly live for up to 25 seconds. Measured on a real cut, with `navigator.onLine`
	 * instrumented: the browser's `offline` event fired at +41ms while the app's own cue appeared at +23.2s on
	 * `/`, +25.2s on `/song` and +20.0s on the TV.
	 *
	 * At a party those 25 seconds are the whole problem. Every control on the remote keeps looking live, and
	 * taps land in a socket that will never deliver them — the guiding-track slider, pause, skip and ±semitone
	 * all discard input silently in that window.
	 *
	 * `offline` IS A HINT, NOT A TRUTH, which is why this calls `#presumeDead()` rather than anything harsher:
	 * the same teardown the liveness timeout already uses, which discards the socket, publishes
	 * `connected = false` and schedules a reconnect. So a FALSE offline (a VPN flap, a captive portal) costs one
	 * reconnect rather than a broken client, and `online`/`visibilitychange` above are already wired to recover.
	 * Guarded on `#sock` so an offline event arriving while we are already disconnected cannot schedule a second
	 * reconnect on top of the one in flight. */
	#onOffline = () => {
		if (this.#sock) this.#presumeDead();
	};

	#bindLifecycle(): void {
		if (!this.#opt.bindLifecycle || this.#lifecycleBound) return;
		if (typeof document === 'undefined' || typeof window === 'undefined') return;
		document.addEventListener('visibilitychange', this.#onVisibility);
		document.addEventListener('resume', this.#onWake); // Page Lifecycle: thawed after freeze
		window.addEventListener('pageshow', this.#onWake); // back/forward cache restore
		window.addEventListener('online', this.#onWake);
		window.addEventListener('offline', this.#onOffline);
		this.#lifecycleBound = true;
	}

	#unbindLifecycle(): void {
		if (!this.#lifecycleBound) return;
		document.removeEventListener('visibilitychange', this.#onVisibility);
		document.removeEventListener('resume', this.#onWake);
		window.removeEventListener('pageshow', this.#onWake);
		window.removeEventListener('online', this.#onWake);
		window.removeEventListener('offline', this.#onOffline);
		this.#lifecycleBound = false;
	}
}
