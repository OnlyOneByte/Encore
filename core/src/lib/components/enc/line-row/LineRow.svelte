<!-- C6 LineRow (02 C6, G-20, G-21, H-06, H-07): place · who · title, then ⋯ and the ≡ grip at the right edge. Only the
  grip drags (pointer or Space), a touch swipe left reveals Remove, and ⋯ opens RowMenu inline under the row. -->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type { Capability, ListItemView, LockView, TurnView } from '$lib/party/types';
	import { t } from '$lib/copy';
	import Alert from '../icons/Alert.svelte';
	import Grip from '../icons/Grip.svelte';
	import KeyDown from '../icons/KeyDown.svelte';
	import KeyUp from '../icons/KeyUp.svelte';
	import Minus from '../icons/Minus.svelte';
	import More from '../icons/More.svelte';
	import Play from '../icons/Play.svelte';
	import SingerBubble from '../singer/SingerBubble.svelte';
	import SongArt from '../song-card/SongArt.svelte';
	import Tag from '../tag/Tag.svelte';
	import RowMenu, { type RowMenuItem } from './RowMenu.svelte';
	import { Reorder } from './useReorder.svelte';
	import { Swipe } from './useSwipe.svelte';
	import { rowName } from './who';
	import { REMOVE_PX } from '../gesture';
	import { focusGrip } from '$lib/queue-drag';
	import { motion } from '$lib/design/motion';

	interface Props {
		turn: TurnView | ListItemView;
		context: 'everyone' | 'mine' | 'host' | 'playlist' | 'crate';
		can: { reorder: Capability; remove: Capability; playNext: Capability; removePerson: Capability };
		/** Mine: "Next round · about 25 min". */
		laterLabel?: string;
		index: number;
		count: number;
		/** `via` says whether ⋯'s Move up/down or the grip moved it (G-13: only a grip drop toasts). */
		onmove: (id: string, toIndex: number, via: 'menu' | 'grip') => void;
		onremove: (id: string) => void;
		onplaynext?: (id: string) => void;
		/** Context-specific items: Mine's go between Move down and Remove (G-21 Swap, Let others go first), others' after
		 *  the row's own (H-07 Remove the person). */
		onmenu?: (turn: TurnView) => RowMenuItem[];
		/** C-ROW-08: your failed or held row's Pick another. */
		onswap?: (id: string) => void;
		/** C-ROW-08: your failed row's Try again, which makes the song again (D-11). */
		onretry?: (id: string) => void;
		/** C-ROW-04: the locked line's host, for the note above your own row's actions. */
		lock?: LockView | null;
		/** C-ROW-04: the list's name in "Remove from {list}" (playlists and crates). */
		listName?: string;
		/** Playlists and crates (C-ROW-10): art and words are one button, the song's sheet. */
		onopen?: (id: string) => void;
		/** The song's own ⋯ items, before Move and Remove (G-13's Add to your songs). */
		lead?: RowMenuItem[];
		/** C-ROW-10: the song left the library; struck through, and ⋯ has only Remove. */
		gone?: boolean;
		/** Your own singer id: your name in the row reads You (R2-12). */
		me?: string;
	}
	let {
		turn,
		context,
		can,
		laterLabel,
		index,
		count,
		onmove,
		onremove,
		onplaynext,
		onmenu,
		onswap,
		onretry,
		lock = null,
		listName,
		onopen,
		lead = [],
		gone = false,
		me
	}: Props = $props();

	const PEEK_KEY = 'enc-line-peek';
	const PEEK_DELAY_MS = 400;
	const songOnly = $derived(context === 'playlist' || context === 'crate');
	const tv = $derived('singer' in turn ? turn : null);
	const failed = $derived(tv?.status === 'failed');
	// D-12: nothing can make songs now; your own held row gets Pick another (ready songs still play).
	const held = $derived(tv?.status === 'held');
	// H-06 §5: someone else's turn that is picking another song yields its place: no grip and no Play next (D-11).
	const picking = $derived(tv?.status === 'picking');
	const mine = $derived(tv?.mine ?? songOnly);
	const names = $derived(tv ? [tv.singer, tv.partner].filter((p) => p !== null).map((p) => p.firstName) : []);
	const label = $derived(songOnly ? turn.song.title : t.line.rowLabel(turn.song.title, names.join(' + ')));
	const yes = (c: Capability) => c === 'yes';

	// R3-07: a row with nothing left to do has no ⋯; on others' rows the extras are the person actions.
	const extrasOn = $derived(tv !== null && onmenu !== undefined && (context === 'mine' || yes(can.removePerson)));
	const items = $derived.by((): RowMenuItem[] => {
		const id = turn.id;
		const out: RowMenuItem[] = [];
		const move = (d: -1 | 1): RowMenuItem => ({
			label: d < 0 ? t.line.menuMoveUp : t.line.menuMoveDown,
			icon: d < 0 ? KeyUp : KeyDown,
			disabled: d < 0 ? index === 0 : index === count - 1,
			onselect: () => {
				backToGrip = true;
				onmove(id, index + d, 'menu');
			}
		});
		// A failed row's actions are its own two buttons; ⋯ keeps only Remove.
		if (failed) {
			if (yes(can.remove))
				out.push({ label: t.line.menuRemove, icon: Minus, danger: true, onselect: () => onremove(id) });
			return out;
		}
		if (!gone) out.push(...lead);
		if (context === 'everyone' || context === 'host') {
			// A failed or picking turn yields its place, so it has no Play next (D-11), as in the row sheet.
			if (yes(can.playNext) && onplaynext && !picking && !failed)
				out.push({ label: t.line.menuPlayNext, icon: Play, disabled: index === 0, onselect: () => onplaynext(id) });
			if (yes(can.remove))
				out.push({ label: t.line.menuRemoveFromLine, icon: Minus, danger: true, onselect: () => onremove(id) });
			if (extrasOn && tv && onmenu) out.push(...onmenu(tv));
		} else {
			// G-21: offline, your own Move up and down stay in the menu, disabled; the card or the line says why.
			if (yes(can.reorder) && !gone) out.push(move(-1), move(1));
			else if (context === 'mine' && can.reorder === 'offline')
				out.push({ ...move(-1), disabled: true }, { ...move(1), disabled: true });
			if (extrasOn && tv && onmenu) out.push(...onmenu(tv));
			if (yes(can.remove))
				out.push({
					label: songOnly && listName ? t.line.menuRemoveFromList(listName) : t.line.menuRemove,
					icon: Minus,
					danger: true,
					apart: songOnly && out.length > 0,
					onselect: () => onremove(id)
				});
		}
		return out;
	});
	const hasMenu = $derived(items.length > 0);
	const fixOn = $derived(mine && ((failed && (!!onretry || !!onswap)) || (held && !!onswap)));
	const gripOn = $derived(!failed && !picking && yes(can.reorder));
	const swipeOn = $derived(!failed && yes(can.remove));
	const lockNote = $derived(
		mine && can.reorder === 'locked' && lock ? t.line.menuLockedOwn(lock.by.firstName) : undefined
	);

	let menuOpen = $state(false);
	let moreBtn = $state<HTMLButtonElement>();
	// ⋯'s Move up and Move down hand focus to the row's grip, where the row now is (G-13 §6), not back to ⋯. Found again
	// by `data-grip` after the redraw, since a captured element may be detached by the move (as queue-drag's focusGrip).
	let backToGrip = false;
	const reorder = new Reorder(
		() => ({ index, count, title: turn.song.title }),
		(to) => onmove(turn.id, to, 'grip')
	);
	const tag = $derived(songOnly ? turn.song.tags[0] : undefined);
	const swipe = new Swipe(() => onremove(turn.id));

	// G-20 §5 (R3-09): the first-open peek, once per device on a touch screen, 400 ms after the row shows; never with
	// reduced motion (the peek is motion, nothing else).
	onMount(() => {
		if (!mine || !swipeOn || motion.reduced || !matchMedia('(pointer: coarse)').matches) return;
		try {
			if (localStorage.getItem(PEEK_KEY)) return;
		} catch {
			return;
		}
		// Marked as seen only when it runs, so a row gone before the delay (the drawer shut at once) leaves it for next
		// time; read again here, so of several rows of yours only the first peeks.
		const id = setTimeout(() => {
			try {
				if (localStorage.getItem(PEEK_KEY)) return;
				localStorage.setItem(PEEK_KEY, '1');
			} catch {
				return;
			}
			swipe.peek();
		}, PEEK_DELAY_MS);
		return () => clearTimeout(id);
	});
</script>

<div class="wrap">
	<div
		class="row"
		role="group"
		class:mine={mine && !songOnly}
		data-mine={mine && !songOnly ? '' : undefined}
		class:drag={reorder.lifted}
		class:err={failed}
		class:fixing={fixOn}
		class:swiping={swipe.swiping}
		class:far={swipe.pulled > REMOVE_PX}
		data-line-row={turn.id}
		style:transform={reorder.dy
			? `translateY(${reorder.dy}px)`
			: swipe.pulled
				? `translateX(${-swipe.pulled}px)`
				: undefined}
		onpointerdown={swipeOn ? swipe.down : undefined}
		onpointermove={swipeOn ? swipe.move : undefined}
		onpointerup={swipeOn ? swipe.up : undefined}
		onpointercancel={swipeOn ? swipe.up : undefined}
	>
		{#snippet song()}
			<SongArt song={turn.song} size="row" lit={!gone} />
			<span class="tx" class:gone={gone}>
				<b>{turn.song.title}</b>
				<span class="line2">{gone ? t.playlist.row.gone : turn.song.artist}</span>
				{#if tag}<span class="tag"><Tag label={tag.label} variant={tag.variant} /></span>{/if}
			</span>
		{/snippet}
		{#if songOnly && onopen}
			<button
				type="button"
				class="open"
				data-open
				aria-label={t.song.sheetLabel(turn.song.title, turn.song.artist)}
				onclick={() => onopen(turn.id)}>{@render song()}</button
			>
		{:else if songOnly}
			<span class="open">{@render song()}</span>
		{:else if failed}
			<span class="pl"><Alert role="img" aria-label={t.line.problemAria} class="bad" /></span>
		{:else}
			<span class="pl">{turn.place ?? ''}</span>
		{/if}
		{#if !songOnly}
			<div class="tx">
				<b>{turn.song.title}</b>
				{#if failed}
					<span class="bad">{mine ? t.line.mineFailed : t.line.othersFailed}</span>
				{:else if context === 'mine' && laterLabel}
					<span class="line2">{laterLabel}</span>
				{:else if tv}
					<span class="who" class:duet={tv.partner}>
						<SingerBubble person={tv.singer} size="sm" />
						<!-- R2-12: your own name says "You" beside your bubble, with no chip after it. -->
						<span class="n" aria-hidden="true">{rowName(tv.singer, me, t.singer.you)}</span>
						{#if tv.partner}
							<span aria-hidden="true">+</span>
							<SingerBubble person={tv.partner} size="sm" />
							<span class="n" aria-hidden="true">{rowName(tv.partner, me, t.singer.you)}</span>
						{/if}
					</span>
					{#if picking}<span class="line2">{t.line.picking}</span>{:else if held}<span class="line2"
							>{t.line.mineHeld}</span
						>{/if}
				{/if}
			</div>
		{/if}
		{#if hasMenu || gripOn}
			<div class="ctl">
				{#if hasMenu}
					<button
						type="button"
						class="more"
						bind:this={moreBtn}
						aria-haspopup="menu"
						aria-expanded={menuOpen}
						aria-label={t.line.moreAria(label)}
						onclick={() => (menuOpen = !menuOpen)}><More aria-hidden="true" /></button
					>
				{/if}
				{#if gripOn}
					<button
						type="button"
						class="grip"
						data-grip={turn.id}
						aria-pressed={reorder.held !== null}
						aria-label={t.line.gripAria(label)}
						onkeydown={reorder.key}
						onblur={reorder.blur}
						onpointerdown={reorder.down}
						onpointermove={reorder.move}
						onpointerup={reorder.up}
						onpointercancel={reorder.up}><Grip aria-hidden="true" /></button
					>
				{/if}
			</div>
		{/if}
		{#if fixOn}
			<div class="fix" data-region="row-fix">
				{#if failed && onretry}<button type="button" class="fixbtn" onclick={() => onretry(turn.id)}
						>{t.line.mineRetry}</button
					>{/if}
				{#if onswap}<button
						type="button"
						class="fixbtn"
						class:quiet={failed && !!onretry}
						onclick={() => onswap(turn.id)}>{t.line.minePick}</button
					>{/if}
			</div>
		{/if}
		{#if swipeOn}
			<!-- The same action is in ⋯, so the swipe's own button is not a second tab stop. -->
			<button
				type="button"
				class="swx"
				aria-hidden="true"
				tabindex="-1"
				style:width="{swipe.pulled}px"
				onclick={() => onremove(turn.id)}><Minus />{t.line.swipeRemove}</button
			>
		{/if}
		<span class="vh" aria-live="polite">{reorder.said}</span>
	</div>
	{#if menuOpen && hasMenu}
		<RowMenu
			label={label}
			items={items}
			note={lockNote}
			onclose={() => {
				menuOpen = false;
				if (!backToGrip) return moreBtn?.focus();
				backToGrip = false;
				// After the list has redrawn, so the row's move doesn't take the focus with it.
				void tick().then(() => focusGrip(turn.id, moreBtn));
			}}
		/>
	{/if}
</div>

<style>
	.wrap {
		display: grid;
		gap: var(--enc-space-2xs);
		min-width: 0;
	}
	.row {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--enc-space-sm);
		min-width: 0;
		/* As the prototype's line rows (`.qi.lrow`): 3xs above and below the two lines. */
		min-height: var(--enc-size-tap);
		padding: var(--enc-space-3xs) var(--enc-space-3xs) var(--enc-space-3xs) var(--enc-space-sm);
		border-radius: var(--enc-radius-row);
		border: var(--enc-border-hairline) solid transparent;
		background: var(--enc-color-surface-base);
		touch-action: pan-y;
		transition: transform var(--enc-motion-duration-ui) var(--enc-motion-easing-out);
	}
	.row.swiping,
	.row.drag {
		transition: none;
	}
	.row.mine {
		border-color: var(--enc-color-border-strong);
		background: var(--enc-color-surface-raised);
	}
	.row.drag {
		z-index: 3;
		background: var(--enc-color-surface-pressed);
		box-shadow:
			var(--enc-depth-drag),
			0 0 0 var(--enc-border-line) var(--enc-color-accent-add);
	}
	/* A row with its own buttons (failed, or your held one) puts them on a line of their own under it. */
	.row.err,
	.row.fixing {
		flex-wrap: wrap;
	}
	.pl {
		flex: none;
		width: var(--enc-size-avatar);
		text-align: center;
		font-family: var(--enc-font-family-sign);
		font-weight: var(--enc-font-weight-black);
		font-size: var(--enc-font-size-phone-label);
		font-variant-numeric: tabular-nums;
		color: var(--enc-color-text-secondary);
	}
	.pl :global(.bad) {
		width: var(--enc-size-icon);
		height: var(--enc-size-icon);
		color: var(--enc-color-status-error-fg);
	}
	.tx {
		flex: 1 1 0;
		min-width: 0;
	}
	/* C-ROW-08, R4A-19 (app.css `.qi .tx b`): every row's title wraps in full, never cut off with "…". `hyphens`
	   (app.html's `lang="en"`) hyphenates where the browser can; capitalised words it leaves alone, so "Superstition"
	   still breaks mid-word without one. */
	.tx b {
		display: block;
		overflow-wrap: anywhere;
		hyphens: auto;
	}
	/* C-ROW-10: a playlist or crate row is art + title + artist + ≤ 1 tag, one button. */
	.open {
		appearance: none;
		display: flex;
		flex: 1 1 0;
		align-items: center;
		gap: var(--enc-space-sm);
		min-width: 0;
		min-height: var(--enc-size-tap-min);
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
	}
	button.open {
		cursor: pointer;
	}
	.open :global(.art) {
		flex: none;
		width: var(--enc-size-art-row);
		height: var(--enc-size-art-row);
		border-radius: var(--enc-radius-sm);
	}
	.tx.gone b {
		text-decoration: line-through;
		color: var(--enc-color-text-secondary);
	}
	.tag {
		display: flex;
		margin-top: var(--enc-space-3xs);
	}
	/* 320 (R4A-09): the art drops so the title keeps its width. */
	@media (width <= 22.5em) {
		.open :global(.art) {
			display: none;
		}
	}
	.line2,
	.bad {
		display: block;
		font-size: var(--enc-font-size-phone-small);
		color: var(--enc-color-text-secondary);
	}
	.bad {
		color: var(--enc-color-status-error-text);
	}
	.who {
		display: flex;
		align-items: center;
		gap: var(--enc-space-2xs);
		min-width: 0;
		font-size: var(--enc-font-size-phone-small);
		color: var(--enc-color-text-secondary);
	}
	.who.duet {
		flex-wrap: wrap;
	}
	.n {
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-weight: var(--enc-font-weight-semibold);
		color: var(--enc-color-text-primary);
	}
	.ctl {
		display: flex;
		flex: none;
		margin-left: auto;
	}
	.ctl button {
		appearance: none;
		display: grid;
		place-items: center;
		width: var(--enc-size-tap-min);
		height: var(--enc-size-tap-min);
		padding: 0;
		border: 0;
		border-radius: var(--enc-radius-sm);
		background: transparent;
		color: var(--enc-color-text-secondary);
		cursor: pointer;
	}
	.ctl button :global(svg) {
		width: var(--enc-size-icon-sm);
		height: var(--enc-size-icon-sm);
	}
	.more[aria-expanded='true'] {
		background: var(--enc-color-surface-pressed);
		color: var(--enc-color-text-primary);
	}
	/* R3-09: the grip is quieter than ⋯; only it drags. */
	.grip {
		touch-action: none;
		cursor: grab;
	}
	.ctl .grip {
		color: var(--enc-color-text-dim);
	}
	.drag .ctl .grip {
		color: var(--enc-color-accent-add);
		cursor: grabbing;
	}
	.fix {
		display: flex;
		gap: var(--enc-space-2xs);
		width: 100%;
		padding: 0 0 var(--enc-space-3xs) calc(var(--enc-size-avatar) + var(--enc-space-sm));
	}
	.fixbtn {
		min-height: var(--enc-size-tap-min);
		padding: 0 var(--enc-space-md);
		border-radius: var(--enc-radius-pill);
		border: var(--enc-border-line) solid var(--enc-color-border-strong);
		background: var(--enc-color-surface-raised);
		color: var(--enc-color-text-primary);
		font: inherit;
		font-weight: var(--enc-font-weight-bold);
		font-size: var(--enc-font-size-phone-small);
		cursor: pointer;
	}
	.fixbtn.quiet {
		border-color: var(--enc-color-border-subtle);
		background: transparent;
	}
	.swx {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--enc-space-2xs);
		overflow: hidden;
		padding: 0;
		border: 0;
		border-radius: var(--enc-radius-row);
		background: var(--enc-color-status-error-fg);
		color: var(--enc-color-text-on-neon);
		font: inherit;
		font-weight: var(--enc-font-weight-bold);
		font-size: var(--enc-font-size-phone-small);
		white-space: nowrap;
		cursor: pointer;
	}
	.swx :global(svg) {
		flex: none;
		width: var(--enc-size-icon-sm);
		height: var(--enc-size-icon-sm);
	}
	.far .swx {
		--enc-glow-color: var(--enc-color-status-error-fg);
		box-shadow: var(--enc-glow-sm);
	}
	/* C-ROW-05: wide with a mouse, the grip shows on hover and focus, still 44 px. */
	@media (min-width: 64em) and (hover: hover) and (pointer: fine) and (not (any-pointer: coarse)) {
		.grip {
			opacity: 0;
			transition: opacity var(--enc-motion-duration-tap) var(--enc-motion-easing-out);
		}
		.row:hover .grip,
		.row:focus-within .grip,
		.drag .grip {
			opacity: 1;
		}
	}
</style>
