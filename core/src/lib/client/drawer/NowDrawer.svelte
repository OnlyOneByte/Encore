<!-- C1b the drawer (02 C1b, C-DRW-01/02/04/06) on phone and tablet: BottomSheet (C9) snapping to 50 % and 88 % of the
  screen, dragged by the handle, never by the line, which scrolls. Its parts are the song card (C1c), The line and
  the room row (C1f), passed in by the screen. A PullUp from the Now bar's pill shows it under the finger (C-SHT-05).
  Wide, the layout shows `SidePanel` with the same parts instead (ENC-WIDE-002). -->
<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import { SNAPS, snapFor } from './snaps';
	import { yourRowScroll } from './line';
	import BottomSheet from '$lib/components/enc/sheet/BottomSheet.svelte';
	import type { PullUp } from '$lib/components/enc/sheet/useSheetDrag.svelte';
	import { t } from '$lib/copy';

	interface Props {
		open: boolean;
		at: 'song' | 'line';
		onclose: () => void;
		/** The Now bar's pull-up, when the screen has one. */
		pull?: PullUp;
		card: Snippet;
		line: Snippet;
		room?: Snippet;
	}
	let { open = $bindable(), at, onclose, pull, card, line, room }: Props = $props();

	let snap = $state(0);
	let heading = $state<HTMLElement | null>(null);
	let linePart = $state<HTMLElement | null>(null);
	let body = $state<HTMLElement | null>(null);
	const pulling = $derived(!open && (pull?.active ?? false));

	$effect.pre(() => {
		if (open) snap = snapFor(at);
	});

	async function onOpenAutoFocus(e: Event): Promise<void> {
		e.preventDefault();
		if (at !== 'line') return heading?.focus();
		await tick();
		// G-18 §6: opened at the line, focus lands on the line's own heading (`#ds-line`), else the drawer's.
		const lineHeading = linePart?.querySelector<HTMLElement>('h2, h3');
		(lineHeading ?? heading)?.focus({ preventScroll: true });
		finding = true;
	}

	/** Opened at the line: your song is put in view once its row is there. The sheet is still rising and the line
	 *  still filling in on open, so this waits on their sizes; it stops at your row, or as soon as you scroll. */
	let finding = $state(false);
	$effect(() => {
		if (!finding || !open || !body || !linePart) return;
		const box = body;
		const look = () => {
			if (showYourRow(box)) finding = false;
		};
		const sizes = new ResizeObserver(look);
		sizes.observe(box);
		sizes.observe(linePart);
		const yours = () => (finding = false);
		const input = ['pointerdown', 'wheel', 'keydown'] as const;
		for (const k of input) box.addEventListener(k, yours, { once: true });
		return () => {
			sizes.disconnect();
			for (const k of input) box.removeEventListener(k, yours);
		};
	});
	$effect.pre(() => {
		if (!open) finding = false;
	});

	/** The prototype's `scrollPart` (DRAWER-V2): your row in view, scrolling only if it isn't, and then to mid-sheet.
	 *  False until your row is in the line and the body could scroll it there. */
	function showYourRow(box: HTMLElement): boolean {
		const row = box.querySelector<HTMLElement>('[data-part="line"] [data-mine]');
		if (!row) return false;
		const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
		const to = yourRowScroll(top, row.offsetHeight, box.scrollTop, box.clientHeight);
		if (to === null) return true;
		box.scrollTop = to;
		return box.scrollTop >= to - 1;
	}
	function close(): void {
		open = false;
		onclose();
	}
</script>

<BottomSheet
	open={open}
	size="auto"
	snaps={SNAPS}
	bind:snap={snap}
	reveal={pulling ? pull!.revealed : null}
	rise={!pull?.committed}
	grabLabel={t.drawer.closeHandle}
	busy={false}
	onOpenAutoFocus={onOpenAutoFocus}
	onclose={close}
	aria-label={t.drawer.label}
	data-drawer={at}
>
	<h2 class="vh" tabindex="-1" bind:this={heading}>{t.drawer.nowPlayingVh}</h2>
	<div class="body" bind:this={body}>
		{@render card()}
		<div bind:this={linePart} data-part="line">{@render line()}</div>
		{#if room}{@render room()}{/if}
	</div>
</BottomSheet>

<style>
	/* `.vh` is app.css's global one (#2308 review). */
	/* The song card, The line and Room an `lg` apart, as the prototype's `.dbody`. */
	.body {
		display: grid;
		align-content: start;
		gap: var(--enc-space-lg);
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0 var(--enc-space-base) var(--enc-space-base);
	}
</style>
