// G-20 The line's pure parts (H-06 §4 canFor, G-20 §4, §5), unit-tested (QA-15): who may do what to a row, which turns
// each view lists, a Mine row's sub-line, whether Let others go first has anyone to let by (G-21), and the optimistic
// reorder of the whole line for a move, and where the drawer scrolls to show your row.
import type { Turn } from '$lib/contract';
import type { Capability, TurnId } from '$lib/party/types';
import { t } from '$lib/copy';

export interface RowCan {
	reorder: Capability;
	remove: Capability;
	playNext: Capability;
	removePerson: Capability;
}

type Caps = { line: 'yes' | 'locked'; people: 'yes' | 'locked' };

/** H-06 §4: the server's `canRoom` per control, offline on top. Your own song can always come out; offline that is
 *  queued (AR-23). The Everyone order is the room's, so your own rows reorder only where the line is open. `held`:
 *  the On deck row (`heldEntryId`, proposal 14) is its singer's alone to move, so nobody else gets its grip. */
export function canFor(mine: boolean, caps: Caps, online: boolean, held = false): RowCan {
	const off = !online;
	return {
		reorder: off ? 'offline' : held && !mine ? 'none' : caps.line,
		remove: mine ? 'yes' : off ? 'offline' : caps.line,
		playNext: off ? 'offline' : caps.line,
		removePerson: mine ? 'none' : off ? 'offline' : caps.people
	};
}

/** Mine: your own turns can always move among themselves while online (G-20 §4, D-38). */
export function canMine(online: boolean): RowCan {
	return { reorder: online ? 'yes' : 'offline', remove: 'yes', playNext: 'none', removePerson: 'none' };
}

type Row = Pick<Turn, 'place' | 'out' | 'mine'>;

/** Everyone: the turns waiting in the line (`place` set); your later-round turns show only in Mine (G-20 §4). */
export function everyoneIdsOf(order: readonly TurnId[], turns: ReadonlyMap<TurnId, Row>): TurnId[] {
	return order.filter((id) => turns.get(id)?.place != null);
}

/** Mine: your own turns in line order, then the ones you stepped out with, which are not in the line order (D-37). */
export function mineIdsOf(order: readonly TurnId[], turns: ReadonlyMap<TurnId, Row>): TurnId[] {
	const inLine = order.filter((id) => turns.get(id)?.mine);
	const seen = new Set(inLine);
	const out = [...turns].filter(([id, r]) => r.mine && r.out && !seen.has(id)).map(([id]) => id);
	return [...inLine, ...out];
}

/** Out of the line (G-20 §5): you have songs, and none of them waits in the line. */
export function isOut(mineIds: readonly TurnId[], turns: ReadonlyMap<TurnId, Row>): boolean {
	return mineIds.length > 0 && mineIds.every((id) => turns.get(id)?.place == null);
}

type Sub = Pick<Turn, 'status' | 'place' | 'etaMin' | 'round' | 'out' | 'duet'>;

/** A Mine row's sub-line (G-20 §5): only the next song is numbered; later ones say which round and when. `firstRound`
 *  is the round of your next song. A failed row's line is C6's own. */
export function mineSubOf(turn: Sub, firstRound: number, partnerName: string | null): string | undefined {
	if (turn.status === 'failed') return undefined;
	if (turn.status === 'preparing') return t.line.minePrep;
	if (turn.status === 'held') return t.line.mineHeld;
	if (turn.out) return t.line.mineOut;
	if (turn.duet?.state === 'invited' && partnerName) return t.line.mineWaitingFor(partnerName);
	let when: string;
	const min = turn.etaMin ?? 0;
	if (turn.place != null) when = turn.place === 1 ? t.line.mineNext : t.line.mineAbout(min);
	else {
		const k = turn.round - firstRound;
		when = k <= 1 ? t.line.mineNextRound(min) : t.line.mineRounds(k, min);
	}
	return turn.duet?.state === 'open' ? when + t.line.mineOpen : when;
}

/** G-21 Let others go first: someone else's turn waits behind `id`, so there is a turn to let go first. With none, the
 *  phone says so and sends nothing (G-21 §6); the server still judges which of them can play. */
export function someoneBehind(waiting: readonly TurnId[], turns: ReadonlyMap<TurnId, Row>, id: TurnId): boolean {
	const at = waiting.indexOf(id);
	return at >= 0 && waiting.slice(at + 1).some((w) => turns.get(w)?.mine === false);
}

/** The whole line after moving `id` to `to` among the waiting turns (`toIndex`, D-04): the waiting turns keep their
 *  slots in `order` and are dealt back into them in the new order; anything else stays where it was. */
export function movedLine(order: readonly TurnId[], waiting: readonly TurnId[], id: TurnId, to: number): TurnId[] {
	const from = waiting.indexOf(id);
	if (from < 0 || to < 0 || to >= waiting.length || from === to) return [...order];
	const next = waiting.filter((w) => w !== id);
	next.splice(to, 0, id);
	const set = new Set(waiting);
	let i = 0;
	return order.map((o) => (set.has(o) ? next[i++]! : o));
}

/** The drawer opened at the line puts your row in view (the prototype's `scrollPart`, DRAWER-V2): where to scroll
 *  its body to, or null when the row already shows with a row's height to spare. `top` is the row's offset in the
 *  body's content; the target puts it mid-sheet. */
export function yourRowScroll(top: number, rowHeight: number, scrollTop: number, viewHeight: number): number | null {
	if (top + rowHeight <= scrollTop + viewHeight - rowHeight) return null;
	return Math.max(0, top - viewHeight / 2);
}
