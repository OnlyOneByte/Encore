<!-- G-05 Discover (home): songs before anyone types. The pin (search door, your chip), the heading and the night's
  status line, the last-call line, then the server's shelves in its order, the host's crates and your playlists, or a
  first-time hint. The lists stream in under S-04's Loading. Add is one `line.add` through the ops queue (D-04), so it
  queues offline (AR-23) and its toast names your place once the server has it.
  Surprise me in the heading row opens G-11's sheet; a card's body opens G-10's.
  G-21's swap plate shows while a pick is being swapped; leaving Discover or opening the drawer ends it. The lead crate
  shelf's ⋯ and the More crates row's ⋯ feature a crate on every phone (H-10).
  shortcut: no G-25's turn-swap plate yet; See all links
  to G-07 and G-09, crate tiles to G-08's route; playlist cards are the name and count until G-12's card. Wide, each
  shelf is one row and a song shows once (ENC-WIDE-004). -->
<script lang="ts">
	import { goto, invalidate, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onDestroy, tick, untrack } from 'svelte';
	import { lazySheet } from '$lib/client/shell/lazy-sheet.svelte';
	import { closeOverlay, openSheetCold, openSongSheet } from '$lib/client/shell/history.svelte';
	import { t } from '$lib/copy';
	import { party } from '$lib/party/store.svelte';
	import type { CrateSummary, ShelfId } from '$lib/contract';
	import { AddSong } from '$lib/client/songs/add.svelte';
	import { cancelSwap, swapping } from '$lib/client/songs/swap.svelte';
	import { Button } from '$lib/components/ui/button';
	import Loading from '$lib/components/enc/loading/Loading.svelte';
	import SearchField from '$lib/components/enc/search/SearchField.svelte';
	import SingerChip from '$lib/components/enc/singer/SingerChip.svelte';
	import Shelf from '$lib/components/enc/shelf/Shelf.svelte';
	import { seenAbove } from '$lib/components/enc/shelf/seen';
	import { layout } from '$lib/client/layout.svelte';
	import SongCard from '$lib/components/enc/song-card/SongCard.svelte';
	import BrowseTile from '$lib/components/enc/browse-tile/BrowseTile.svelte';
	import Clap from '$lib/components/enc/icons/Clap.svelte';
	import Heart from '$lib/components/enc/icons/Heart.svelte';
	import Host from '$lib/components/enc/icons/Host.svelte';
	import Moon from '$lib/components/enc/icons/Moon.svelte';
	import Restart from '$lib/components/enc/icons/Restart.svelte';
	import Star from '$lib/components/enc/icons/Star.svelte';
	import More from '$lib/components/enc/icons/More.svelte';
	import { featureCrate } from '$lib/client/crate/feature';
	import { openLocked } from '$lib/client/host/locked.svelte';
	import ShelfMenu from './ShelfMenu.svelte';
	import {
		DISCOVER_LISTS,
		discoverBlocks,
		isFirstTimer,
		leadOf,
		moreCratesOf,
		moreCratesTitle,
		songsLeft,
		songViewOf,
		statusLine,
		type DiscoverLists
	} from './discover';

	// `cold`: the page was loaded at a sheet's own URL (`/surprise`), so that sheet opens over it in place (AR-32).
	let { lists, cold }: { lists: Promise<DiscoverLists>; cold?: 'surprise' } = $props();

	// G-11 Surprise me, loaded only when it opens (AR-08).
	const surprise = lazySheet('surprise', () => import('$lib/client/surprise/SurpriseSheet.svelte'));
	$effect(() => {
		if (cold) void surprise.load().then((c) => c && openSheetCold(cold));
	});
	const surpriseOpen = $derived(page.state.sheet === 'surprise');

	// The streamed lists: S-04's Loading shows the skeletons while they're on the way. A refetch keeps the shelves on
	// screen until the new ones arrive, so the page never blanks or jumps (G-05 §11); only the error line gives way.
	let loaded = $state<DiscoverLists | null>(null);
	$effect(() => {
		const p = lists;
		if (!untrack(() => loaded?.shelves)) loaded = null;
		void p.then((l) => {
			if (p === lists) loaded = l;
		});
	});

	// D-09, D-10: the lead crate follows the night's phase and the host's featured crate, so either changing refetches
	// the lists (the server reads the room's phase).
	let roomKey: string | null = null;
	// `invalidate` drops `page.state`, which would close a sheet or the drawer open over Discover and lose what was in
	// it (G-28's unsent pick). So the refetch waits until no overlay is up, then runs once.
	let pending = $state(false);
	const overlay = $derived(Object.keys(page.state).length > 0);
	function refetch(): void {
		pending = false;
		void invalidate(DISCOVER_LISTS);
	}
	$effect(() => {
		if (!party.room) return;
		const key = `${party.room.phase}|${party.room.featuredCrateId ?? ''}`;
		if (roomKey !== null && roomKey !== key) pending = true;
		roomKey = key;
	});
	$effect(() => {
		if (pending && !overlay) refetch();
	});

	// Back to Discover puts focus on the link that left it (G-08-AT-03), once the lists are in again. The route's
	// snapshot keeps the link's href across the history entry.
	let lastLink: string | null = null;
	let returnTo = $state<string | null>(null);
	// The route's snapshot calls these through `bind:this`, which knip does not see.
	/** @knipignore */
	export const capture = (): string | null => lastLink;
	/** @knipignore */
	export function restore(href: string | null): void {
		returnTo = href;
	}
	$effect(() => {
		const href = returnTo;
		if (!loaded || !href) return;
		void tick().then(() => {
			const links = document.querySelectorAll<HTMLAnchorElement>('[data-region="discover"] a[href]');
			[...links].find((a) => a.getAttribute('href') === href)?.focus();
			returnTo = null;
		});
	});
	function noteLink(e: MouseEvent | KeyboardEvent) {
		const a = (e.target as Element | null)?.closest?.('a[href]');
		if (a) lastLink = a.getAttribute('href');
	}

	const d = t.discover;
	const me = $derived(party.me ? party.personView(party.me.singerId) : null);
	const name = $derived(me?.firstName || d.friend);
	const singers = $derived(
		party.now
			? [party.now.singer, party.now.partner]
					.filter((p) => !!p)
					.map((p) => ({ id: p.singerId, firstName: party.people.get(p.singerId)?.firstName ?? '' }))
			: []
	);
	const status = $derived(statusLine({ here: party.here.length, singers, meId: party.me?.singerId ?? null }));
	const phase = $derived(party.room?.phase ?? 'peak');
	const left = $derived(songsLeft(party.lineOrder.length, !!party.now));
	// The crate leading Discover, and the rest for "More crates" (the lead one isn't shown twice).
	const lead = $derived(loaded ? leadOf(loaded, phase) : undefined);
	const moreCrates = $derived(moreCratesOf(loaded?.crates ?? [], lead));

	// H-10 §3 (a): which crate ⋯ is open, the lead shelf's or More crates'. Closing gives focus back to its ⋯ (§6).
	let menuAt = $state<'lead' | 'more' | null>(null);
	const cratesLocked = $derived(party.me?.capabilities.crates === 'locked');
	const offline = $derived(party.connection !== 'online');
	function closeMenu(): void {
		const at = menuAt;
		menuAt = null;
		if (at) document.querySelector<HTMLElement>(`[data-menu-for="${at}"]`)?.focus();
	}
	const feature = (crate: CrateSummary | null) =>
		void featureCrate(crate && { id: crate.id, name: crate.name }, me?.firstName || t.state.someone);

	// G-05 §7: the shared Add (the tick, the toast with your place, Undo). While a pick is being swapped (G-21) it swaps;
	// leaving Discover ends that with no op.
	const songs = new AddSong();
	onDestroy(cancelSwap);
	$effect(() => {
		if (page.state.drawer) untrack(cancelSwap);
	});

	// WIDE.md R2-11 (ENC-WIDE-004): on wide each shelf is one row of the same cards, with no sideways scroll, and a
	// song an earlier shelf showed is left out (C-SHELF-03); See all has the rest.
	const shelfLayout = $derived(layout.size === 'wide' ? 'grid-one-row' : 'rail');
	const seenBy = $derived.by(() => {
		const shelves = loaded?.shelves ?? [];
		const sets = seenAbove(shelves);
		return new Map(shelves.map((s, i) => [s.id, sets[i]!]));
	});

	const seeAll: Partial<Record<ShelfId, string>> = {
		'ready-tonight': '/browse/ready',
		'room-loves': '/browse/room',
		'sung-tonight': '/browse/tonight',
		'you-sang-last-time': '/browse/last'
	};
	const shelfCopy = t.shelf as Record<string, { title: string; caption?: string } | undefined>;
	const TILE_COLOURS = ['cheer', 'primary', 'add', 'late'] as const;
</script>

{#snippet moreButton(at: 'lead' | 'more', title: string)}
	<button
		type="button"
		class="more"
		data-menu-for={at}
		aria-label={t.crate.menu.more(title)}
		aria-haspopup="menu"
		aria-expanded={menuAt === at}
		onclick={() => (menuAt === at ? closeMenu() : (menuAt = at))}><More aria-hidden="true" /></button
	>
{/snippet}

{#snippet menuOf(crates: CrateSummary[])}
	<ShelfMenu
		crates={crates}
		featuredId={party.room?.featuredCrateId ?? null}
		locked={cratesLocked}
		offline={offline}
		onfeature={feature}
		onlocked={() => openLocked('crates')}
		onclose={closeMenu}
	/>
{/snippet}

{#snippet leadMenu()}{@render moreButton('lead', lead?.name ?? '')}{/snippet}
{#snippet leadPanel()}{#if lead}{@render menuOf([lead])}{/if}{/snippet}

{#snippet crateTiles(crates: CrateSummary[])}
	<section class="crates" data-region="crate-tiles">
		<div class="lbl">
			<h3>{moreCratesTitle(crates, (id) => party.people.get(id)?.firstName)}</h3>
			<span class="acts">
				<a href={resolve('/crates')}>{d.seeAll}</a>
				{@render moreButton(
					'more',
					moreCratesTitle(crates, (id) => party.people.get(id)?.firstName)
				)}
			</span>
		</div>
		{#if menuAt === 'more'}{@render menuOf(crates)}{/if}
		<ul>
			{#each crates as crate, i (crate.id)}
				<li>
					<BrowseTile
						href={`/crates/${crate.id}`}
						label={crate.name}
						caption={d.crateReady(crate.readyCount)}
						icon={crate.featured ? Star : Host}
						colour={TILE_COLOURS[i % TILE_COLOURS.length]!}
					/>
				</li>
			{/each}
		</ul>
	</section>
{/snippet}

<main class="discover" data-region="discover" onclickcapture={noteLink}>
	<div class="pin" data-region="discover-pin">
		<div class="door">
			<SearchField
				value=""
				mode="door"
				placeholder={d.door}
				oninput={() => {}}
				onclear={() => {}}
				ondoor={() => void goto(resolve('/search'))}
			/>
		</div>
		{#if me}
			<a class="you" href={resolve('/you')} aria-label={d.youChip(me.firstName)}>
				<SingerChip person={me} size="md" />
			</a>
		{/if}
	</div>

	<div class="bd">
		<div class="head" data-region="discover-head">
			<!-- R4A-03: one heading row with Surprise me in it, so the first shelf stays above the fold. -->
			<div class="top">
				<h2 tabindex="-1">{d.titleLead}<span class="nm">{d.titleName(name)}</span>{d.titleEnd}</h2>
				<!-- Shown once the lists say enough songs qualify (D-36), so it never flashes and goes; while they load
				  its space is held, unseen, so the heading doesn't reflow when it comes. -->
				{#if !loaded || loaded.surprise !== false}
					<Button
						variant="quiet"
						size="tap"
						class={loaded ? 'surp' : 'surp held'}
						aria-label={d.surpriseLabel}
						onclick={() => void surprise.open('/surprise')}
						><Star aria-hidden="true" /><span class="surp-word">{d.surprise}</span></Button
					>
				{/if}
			</div>
			<p class="status">
				<span class="sign" data-phase={phase}>{d.sign[phase]}</span>
				<span class="live"><i aria-hidden="true"></i>{status}</span>
			</p>
		</div>

		{#if swapping.at || party.room?.lastCall}
			<div data-region="discover-plates">
				{#if swapping.at}
					<div class="plate" role="status" data-region="swap-plate">
						<Restart aria-hidden="true" />
						<p>{d.swapPlateLead}<b>{swapping.at.title}</b>{d.swapPlateEnd}</p>
						<Button variant="quiet" size="tap" onclick={cancelSwap}>{t.state.cancel}</Button>
					</div>
				{/if}
				{#if party.room?.lastCall}
					<p class="lastcall">
						<Moon aria-hidden="true" /><b>{d.lastCallLead}</b>{d.lastCall(left)}<span class="lcx"
							>{d.lastCallTonight}</span
						>
					</p>
				{/if}
			</div>
		{/if}

		<Loading pending={!loaded} label={t.state.loading.ideas} shape="shelf" groups={3}>
			{#if loaded}
				{#if !loaded.shelves}
					<div class="error" role="alert">
						<p><b>{d.error}</b></p>
						<p>{d.errorNote}</p>
						<span
							><Button variant="secondary" size="tap" onclick={() => void invalidateAll()}>{t.state.tryAgain}</Button
							></span
						>
					</div>
				{/if}
				{#each discoverBlocks(loaded.shelves ?? [], moreCrates.length > 0) as block (block.kind === 'shelf' ? block.shelf.id : 'crates')}
					{#if block.kind === 'crates'}
						{@render crateTiles(moreCrates)}
					{:else}
						{@const shelf = block.shelf}
						{@const copy = shelfCopy[shelf.id]}
						{@const isLead = shelf.id === 'featured-crate'}
						{@const by = isLead && lead?.by && party.people.get(lead.by.singerId)?.firstName}
						<Shelf
							id={shelf.id}
							title={copy?.title ?? shelf.title}
							caption={by ? t.chips.tag.pickedBy(by) : (copy?.caption ?? shelf.caption)}
							captionIcon={shelf.id === 'room-loves'
								? Clap
								: isLead
									? lead && !lead.featured
										? Host
										: Star
									: undefined}
							songs={shelf.songs.map(songViewOf)}
							seeAllHref={!shelf.seeAll ? undefined : isLead ? lead && `/crates/${lead.id}` : seeAll[shelf.id]}
							layout={shelfLayout}
							seen={seenBy.get(shelf.id)}
							menu={isLead && lead ? leadMenu : undefined}
							panel={isLead && lead && menuAt === 'lead' ? leadPanel : undefined}
						>
							{#snippet card(song)}
								<SongCard
									song={song}
									layout="tile"
									added={songs.added.has(song.id)}
									mine={songs.mine.has(song.id)}
									onopen={(id) => openSongSheet(id)}
									onadd={() => songs.add(song)}
									onmine={() => songs.dup()}
								/>
							{/snippet}
						</Shelf>
					{/if}
				{/each}

				{#if loaded.playlists?.length}
					<section class="playlists" data-region="playlists">
						<h3>{d.playlists}</h3>
						<ul>
							{#each loaded.playlists.slice(0, 3) as pl (pl.id)}
								<li>
									<!-- shortcut: /playlists/[id] isn't a route until G-13, so resolve() can't type it yet. -->
									<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
									<a href={`/playlists/${pl.id}`}><b>{pl.name}</b><span>{d.playlistCount(pl.count)}</span></a>
								</li>
							{/each}
						</ul>
					</section>
				{/if}

				{#if isFirstTimer(loaded)}
					<!-- shortcut: the owner's less-text default on a pending design answer: the saving icon and four words, no
					  instruction line. -->
					<p class="hint" data-region="discover-hint"><Heart aria-hidden="true" />{d.hint}</p>
				{/if}
			{/if}
		</Loading>
	</div>
</main>

{#if surprise.component && surpriseOpen}
	<surprise.component
		open
		cached={loaded?.shelves?.find((s) => s.id === 'ready-tonight')?.songs ?? []}
		sung={loaded?.shelves?.find((s) => s.id === 'sung-tonight')?.songs.map((s) => s.id) ?? []}
		onclose={closeOverlay}
	/>
{/if}

<style>
	.discover {
		display: grid;
	}
	/* The pin stays while the page scrolls under it (G-05 §3). */
	.pin {
		position: sticky;
		top: 0;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: var(--enc-space-xs);
		padding: var(--enc-space-xs) var(--enc-space-base) var(--enc-space-sm);
		border-bottom: var(--enc-border-hairline) solid var(--enc-color-border-subtle);
		background: var(--enc-color-surface-glass);
		backdrop-filter: blur(var(--enc-glow-blur-glass));
	}
	.door {
		flex: 1;
		min-width: 0;
	}
	/* At least a tap wide too: at 320 (or 130 %) the name hides and the avatar alone is under 44 (DS-05). */
	.you {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: var(--enc-size-tap);
		min-height: var(--enc-size-tap);
		text-decoration: none;
		color: inherit;
	}
	.bd {
		display: grid;
		/* One column no wider than the phone, so a rail of crates scrolls in it, never widens the page. */
		grid-template-columns: minmax(0, 1fr);
		gap: var(--enc-space-lg);
		padding: var(--enc-space-xs) var(--enc-space-base) var(--enc-space-xl);
		min-width: 0;
	}
	.head {
		display: grid;
		gap: var(--enc-space-2xs);
	}
	.top {
		display: flex;
		align-items: center;
		gap: var(--enc-space-sm);
	}
	.top h2 {
		flex: 1;
		min-width: 0;
	}
	/* Surprise me: quiet, mini, right-aligned, its star in the cheer accent (G-05 §3.3). */
	.top :global(.surp) {
		flex: none;
		min-height: var(--enc-size-tap-min);
		padding: 0 var(--enc-space-md);
		font-size: var(--enc-font-size-phone-small);
	}
	/* Hidden from sight, taps and the reading order until the lists say it can show. */
	.top :global(.surp.held) {
		visibility: hidden;
	}
	.top :global(.surp svg) {
		width: var(--enc-size-icon-sm);
		height: var(--enc-size-icon-sm);
		color: var(--enc-color-accent-cheer);
	}
	h2 {
		margin: 0;
		font-family: var(--enc-font-family-sign);
		font-size: var(--enc-font-size-page-title);
		line-height: var(--enc-font-line-height-tight);
		text-wrap: balance;
		outline: none;
	}
	.status {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--enc-space-xs);
		margin: 0;
		font-size: var(--enc-font-size-phone-small);
		color: var(--enc-color-text-secondary);
	}
	/* The night's word in a tube of the phase accent (G-05 §3.4). */
	.sign {
		padding: var(--enc-space-3xs) var(--enc-space-xs);
		border: var(--enc-border-tube) solid var(--enc-phase-accent);
		border-radius: var(--enc-radius-sm);
		font-family: var(--enc-font-family-sign);
		text-transform: uppercase;
		color: var(--enc-color-text-primary);
	}
	.live {
		display: inline-flex;
		align-items: center;
		gap: var(--enc-space-2xs);
	}
	.live i {
		width: var(--enc-space-xs);
		height: var(--enc-space-xs);
		border-radius: 50%;
		background: var(--enc-color-accent-cheer);
	}
	.lastcall {
		display: flex;
		align-items: center;
		gap: var(--enc-space-2xs);
		margin: 0;
		font-size: var(--enc-font-size-phone-small);
	}
	.lastcall :global(svg) {
		width: var(--enc-size-icon-sm);
		height: var(--enc-size-icon-sm);
		color: var(--enc-color-accent-late);
	}
	/* G-21's swap plate: the warn plate (S-01's look), Cancel at its end. */
	.plate {
		display: flex;
		align-items: center;
		gap: var(--enc-space-sm);
		padding: var(--enc-space-2xs) var(--enc-space-2xs) var(--enc-space-2xs) var(--enc-space-md);
		border: var(--enc-border-line) dashed var(--enc-color-status-warn-fg);
		border-radius: var(--enc-radius-row);
		background: var(--enc-color-status-warn-plate);
		font-size: var(--enc-font-size-phone-small);
	}
	.plate p {
		flex: 1;
		margin: 0;
	}
	.plate > :global(svg) {
		flex: none;
		width: var(--enc-size-icon-sm);
		height: var(--enc-size-icon-sm);
		color: var(--enc-color-status-warn-fg);
	}
	.error p {
		margin: 0 0 var(--enc-space-2xs);
	}
	h3 {
		margin: 0 0 var(--enc-space-sm);
		font-size: var(--enc-font-size-phone-title);
	}
	/* H-10 §3 (a): a crate's ⋯, after See all; borderless, 44 px. */
	.acts {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: var(--enc-space-md);
		white-space: nowrap;
	}
	.more {
		appearance: none;
		display: inline-grid;
		place-items: center;
		min-width: var(--enc-size-tap-min);
		min-height: var(--enc-size-tap-min);
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--enc-color-text-secondary);
		cursor: pointer;
	}
	.more :global(svg) {
		width: var(--enc-size-icon-sm);
		height: var(--enc-size-icon-sm);
	}
	/* The group's label row: the heading, then See all to G-09, as a shelf's (C3). */
	.lbl {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--enc-space-sm);
	}
	.lbl a {
		min-height: var(--enc-size-tap-min);
		display: inline-flex;
		align-items: center;
		color: var(--enc-color-accent-add);
		font-size: var(--enc-font-size-phone-small);
		font-weight: var(--enc-font-weight-semibold);
		text-underline-offset: 0.2em;
	}
	.crates ul,
	.playlists ul {
		display: flex;
		gap: var(--enc-space-md);
		margin: 0 calc(var(--enc-space-base) * -1);
		padding: 0 var(--enc-space-base);
		list-style: none;
		overflow-x: auto;
		scroll-snap-type: x proximity;
		scrollbar-width: none;
	}
	.crates li {
		flex: none;
		width: calc(var(--enc-size-tile-rail) * 1.1);
		scroll-snap-align: start;
	}
	.playlists a {
		display: grid;
		gap: var(--enc-space-3xs);
		min-width: var(--enc-size-tile-rail);
		min-height: var(--enc-size-tap);
		padding: var(--enc-space-sm);
		border: var(--enc-border-line) solid var(--enc-color-border-subtle);
		border-radius: var(--enc-radius-row);
		color: var(--enc-color-text-primary);
		text-decoration: none;
	}
	.playlists span {
		font-size: var(--enc-font-size-phone-small);
		color: var(--enc-color-text-secondary);
	}
	.hint {
		display: flex;
		align-items: center;
		gap: var(--enc-space-xs);
		margin: 0;
		padding: var(--enc-space-md);
		border: var(--enc-border-line) dashed var(--enc-color-border-strong);
		border-radius: var(--enc-radius-row);
		font-size: var(--enc-font-size-phone-small);
		color: var(--enc-color-text-secondary);
	}
	.hint :global(svg) {
		flex: none;
		width: var(--enc-size-icon-sm);
		height: var(--enc-size-icon-sm);
		color: var(--enc-color-accent-cheer);
	}
	/* 320 and 130 % fold the same (G-05 §3): the name leaves the heading, the status line and the shelves' caption tags
	   go, your chip keeps only its initial (the link's aria-label still names you), and Surprise me goes icon-only, a
	   tap-min square. 130 % also sets the heading at phone.label. */
	@media (width <= 22.5em) {
		.nm,
		.status,
		.surp-word,
		.you :global(.name),
		.bd :global([data-shelf] .cap) {
			display: none;
		}
		.you :global(.chip) {
			padding-right: var(--enc-space-2xs);
		}
		h2 {
			font-size: var(--enc-font-size-phone-title);
		}
		.top :global(.surp) {
			width: var(--enc-size-tap-min);
			padding: 0;
		}
		/* At 320 with 130 % the last-call line drops " tonight". */
		:global(html[data-text='130']) .lcx {
			display: none;
		}
	}
	:global(html[data-text='130']) .nm,
	:global(html[data-text='130']) .status,
	:global(html[data-text='130']) .surp-word,
	:global(html[data-text='130']) .you :global(.name),
	:global(html[data-text='130']) .bd :global([data-shelf] .cap) {
		display: none;
	}
	:global(html[data-text='130']) .you :global(.chip) {
		padding-right: var(--enc-space-2xs);
	}
	:global(html[data-text='130']) h2 {
		font-size: var(--enc-font-size-phone-label);
	}
	:global(html[data-text='130']) .top :global(.surp) {
		width: var(--enc-size-tap-min);
		padding: 0;
	}
</style>
