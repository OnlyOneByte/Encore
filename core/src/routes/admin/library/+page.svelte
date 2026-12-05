<!-- A-11 Library, the seed (#2893): the old Ready shelf's Manage, moved here before the phone switch deletes the old
  home. The ready songs (`/api/library`) as ManageRow rows (Keep, Rename, Sound again, Lyrics again, Delete with Undo,
  and the A-12 page), the storage bar, the bulk bar, Same song? and Look for new files, on the admin library routes.
  The find field narrows the rows by title and artist, and Select all takes only what it shows.
  shortcut: no Processing tab, reports, sort, facet chips or wide layout; A-11 (phase 7) grows this page. -->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { DELETE_UNDO_MS, songDisplay, type LibrarySizes, type Media } from '$lib/contract';
	import { Input } from '$lib/components/ui/input';
	import { formatBytes, LIBRARY_PAGE, libraryWindow } from '$lib/library-browse';
	import { t } from '$lib/copy/en-admin';
	import { toast } from '$lib/ui/toast';
	import AdminPage from '$lib/admin/parts/AdminPage.svelte';
	import ManageRow from '$lib/components/ManageRow.svelte';
	import SameSong from '$lib/components/SameSong.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Progress } from '$lib/components/ui/progress';
	import { Badge } from '$lib/components/ui/badge';

	const c = t.admin.library;

	let library = $state.raw<Media[] | null>(null);
	let failed = $state(false);
	let sizes = $state.raw<LibrarySizes | null>(null);
	let pairs = $state.raw<[string, string][]>([]);
	let openId = $state<string | null>(null);
	let sameOpen = $state(false);
	let revealed = $state(LIBRARY_PAGE);

	async function loadSongs(): Promise<void> {
		try {
			const res = await fetch('/api/library');
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			library = ((await res.json()) as { library?: Media[] }).library ?? [];
			failed = false;
		} catch {
			failed = library === null;
		}
	}
	async function loadSizes(): Promise<void> {
		const res = await fetch('/api/admin/library/sizes').catch(() => null);
		if (res?.ok) sizes = (await res.json()) as LibrarySizes;
	}
	async function loadPairs(): Promise<void> {
		const res = await fetch('/api/admin/library/same-song').catch(() => null);
		if (res?.ok) pairs = ((await res.json()) as { pairs: [string, string][] }).pairs;
		if (!pairs.length) sameOpen = false;
	}
	/** Resolves once the rows, sizes and pairs are re-read. */
	const reload = () => Promise.all([loadSongs(), loadSizes(), loadPairs()]);
	onMount(() => void reload());

	const all = $derived(
		[...(library ?? [])].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
	);
	/** The find field: a song whose shown title or artist holds every word typed, in any case. */
	let query = $state('');
	const words = $derived(query.toLowerCase().split(/\s+/).filter(Boolean));
	const rows = $derived(
		words.length
			? all.filter((m) => {
					const d = songDisplay(m);
					const hay = `${d.title} ${d.artist ?? m.artist ?? ''}`.toLowerCase();
					return words.every((w) => hay.includes(w));
				})
			: all
	);
	const view = $derived(libraryWindow(rows, revealed));
	// A new find starts from the top, and drops the picks, so a bulk action never reaches a song out of view.
	$effect(() => {
		void query;
		untrack(() => {
			revealed = LIBRARY_PAGE;
			picked.clear();
		});
	});

	const songs = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;
	const overCap = $derived(!!sizes?.capBytes && sizes.totalBytes > sizes.capBytes);
	const ofCap = (bytes: number) => Math.min(100, (bytes / (sizes?.capBytes || 1)) * 100);
	const count = $derived(words.length ? c.of(rows.length, all.length) : songs(all.length));
	const storage = $derived(
		sizes
			? `${count} · ${formatBytes(sizes.totalBytes)}${sizes.capBytes ? ` of ${formatBytes(sizes.capBytes)}` : ''}`
			: count
	);

	/** Files copied into the library folder: the folder watch finds them too, this is for not waiting. */
	let looking = $state(false);
	async function lookForFiles(): Promise<void> {
		looking = true;
		const res = await fetch('/api/admin/library/rescan', { method: 'POST' }).catch(() => null);
		looking = false;
		if (!res?.ok) return void toast.error(c.lookFailed, { duration: 4000 });
		const found = ((await res.json()) as { data?: { found?: number } }).data?.found ?? 0;
		toast(c.found(found), { duration: 4000 });
		if (found) void reload();
	}

	// Bulk: the old shelf's, on /api/admin/library/bulk.
	const picked = new SvelteSet<string>();
	let busy = $state(false);
	const allPicked = $derived(rows.length > 0 && rows.every((m) => picked.has(m.id)));
	const allKept = $derived([...picked].every((id) => sizes?.songs[id]?.kept === true));
	function pickAll(): void {
		if (allPicked) picked.clear();
		else for (const m of rows) picked.add(m.id);
	}
	/** `afterTurn` / `swapLive`: how many of a remake's songs are in tonight's queue. */
	type BulkOut = {
		done: string[];
		skipped: { mediaId: string; reason: string }[];
		libraryFile: boolean;
		afterTurn?: number;
		swapLive?: number;
	};
	/** After Delete or Undo the bar, and the focus in it, are gone: focus goes to Select all once the rows are redrawn,
	 *  else the find field, as the old shelf did. */
	function refocus(): void {
		requestAnimationFrame(() =>
			(
				document.querySelector<HTMLElement>('[data-testid="pick-all"]') ??
				document.querySelector<HTMLElement>('[data-testid="library-find"]')
			)?.focus()
		);
	}
	async function bulk(action: string, mediaIds: string[]): Promise<BulkOut | null> {
		busy = true;
		try {
			const res = await fetch('/api/admin/library/bulk', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ action, mediaIds })
			});
			const out = (await res.json().catch(() => ({}))) as BulkOut & { detail?: { message?: string } };
			if (res.ok) return out;
			toast.error(out.detail?.message ?? c.bulkFailed, { duration: 4000 });
		} catch {
			toast.error(c.offline, { duration: 4000 });
		} finally {
			busy = false;
		}
		return null;
	}
	async function keepPicked(): Promise<void> {
		if (await bulk(allKept ? 'unkeep' : 'keep', [...picked])) void reload();
	}
	async function remakePicked(what: 'sound' | 'lyrics'): Promise<void> {
		const out = await bulk(what === 'sound' ? 'remake' : 'remake-lyrics', [...picked]);
		if (!out) return;
		picked.clear();
		void reload();
		if (!out.done.length) return void toast.error(c.noneRemade, { duration: 4000 });
		// The songs in tonight's queue: a new sound waits for its turn, new lyrics swap in between lines.
		const queued = what === 'sound' ? out.afterTurn : out.swapLive;
		toast(c.remaking(what, songs(out.done.length)), {
			duration: 4000,
			description: queued ? c.queuedRemake(what, songs(queued), queued === 1) : undefined
		});
	}
	async function deletePicked(): Promise<void> {
		const out = await bulk('delete', [...picked]);
		if (!out) return;
		picked.clear();
		void reload().then(refocus);
		const stayed = out.skipped.length;
		if (!out.done.length) return void toast.error(c.noneDeleted, { duration: 4000 });
		toast(c.deleted(songs(out.done.length)), {
			duration: DELETE_UNDO_MS,
			description: stayed ? c.stayed(songs(stayed)) : undefined,
			action: {
				label: c.undo,
				onClick: async () => {
					if (await bulk('undo', out.done)) await reload();
					refocus();
				}
			}
		});
	}
</script>

<!-- No back link: the shell reaches /admin from the Status tab and the brand link, as the prototype draws it. -->
<AdminPage title={c.title} sub={library ? storage : undefined}>
	{#if failed}
		<div role="alert">
			<p>{c.loadFailed}</p>
			<Button variant="link" onclick={() => void reload()}>{c.retry}</Button>
		</div>
	{:else if library}
		{#if sizes?.capBytes}
			<!-- Kept songs are the bar's start, drawn over the used fill: what eviction can never free. -->
			<div class="storage" data-testid="storage-bar">
				<Progress value={ofCap(sizes.totalBytes)} size="sm" aria-label={c.diskUsed} />
				{#if sizes.keptBytes}
					<span
						class="kept"
						role="img"
						aria-label={c.kept(formatBytes(sizes.keptBytes))}
						style:width={`${ofCap(sizes.keptBytes)}%`}
					></span>
				{/if}
				{#if overCap}<Badge variant="warn">{c.over}</Badge>{/if}
			</div>
		{/if}
		{#if all.length > 1}
			<Input type="search" bind:value={query} placeholder={c.find} aria-label={c.find} data-testid="library-find" />
		{/if}
		<div class="tools">
			<Button variant="secondary" size="tap" disabled={looking} onclick={lookForFiles}>{c.look}</Button>
			{#if pairs.length}
				<Button variant="secondary" size="tap" aria-expanded={sameOpen} onclick={() => (sameOpen = !sameOpen)}
					>{c.same} <Badge>{pairs.length}</Badge></Button
				>
			{/if}
			{#if rows.length}
				<Button variant="ghost" size="tap" data-testid="pick-all" onclick={pickAll}
					>{allPicked ? c.clearPicks : words.length ? c.selectAllN(rows.length) : c.selectAll}</Button
				>
			{/if}
		</div>
		{#if sameOpen}<SameSong pairs={pairs} library={library} sizes={sizes} onchanged={() => void reload()} />{/if}
		{#if rows.length}
			<div class="rows">
				{#each view.shown as m (m.id)}
					<ManageRow
						media={m}
						info={sizes?.songs[m.id]}
						open={openId === m.id}
						queued={sizes?.songs[m.id]?.queued === true}
						picked={picked.has(m.id)}
						onpick={() => (picked.has(m.id) ? picked.delete(m.id) : picked.add(m.id))}
						ontoggle={() => (openId = openId === m.id ? null : m.id)}
						onchanged={() => void reload()}
					/>
				{/each}
			</div>
			{#if view.hidden > 0}
				<Button variant="secondary" size="tap" onclick={() => (revealed += LIBRARY_PAGE)}
					>{c.more(Math.min(LIBRARY_PAGE, view.hidden))}</Button
				>
			{/if}
		{:else}
			<p class="empty">{words.length ? c.noMatch : c.empty}</p>
		{/if}
		{#if picked.size}
			<div class="bar" role="toolbar" aria-label={c.pickedLabel} data-testid="bulk-bar">
				<span class="n">{c.picked(picked.size)}</span>
				<Button variant="ghost" size="tap" disabled={busy} onclick={() => remakePicked('sound')}>{c.sound}</Button>
				<Button variant="ghost" size="tap" disabled={busy} onclick={() => remakePicked('lyrics')}>{c.lyrics}</Button>
				<Button variant="ghost" size="tap" disabled={busy} onclick={keepPicked}>{allKept ? c.keepOff : c.keep}</Button>
				<Button variant="ghost" size="tap" disabled={busy} onclick={deletePicked}>{c.delete}</Button>
			</div>
		{/if}
	{/if}
</AdminPage>

<style>
	.storage {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--enc-space-xs);
	}
	.storage :global([role='progressbar']) {
		flex: 1;
	}
	.kept {
		position: absolute;
		inset: 0 auto 0 0;
		border-radius: 9px;
		background: var(--enc-color-text-primary);
		pointer-events: none;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: var(--enc-space-xs);
	}
	.rows {
		display: grid;
	}
	.empty {
		margin: 0;
		color: var(--enc-color-text-secondary);
	}
	/* The picked songs' actions, pinned at the column's foot while any are picked. */
	.bar {
		position: sticky;
		inset-block-end: var(--enc-space-md);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 var(--enc-space-xs);
		padding: var(--enc-space-2xs) var(--enc-space-md);
		border-radius: var(--enc-radius-row);
		background: var(--enc-color-accent-add);
		color: var(--enc-color-text-on-neon);
		font-weight: var(--enc-font-weight-bold);
	}
	.bar .n {
		flex: 1;
		white-space: nowrap;
	}
	.bar :global(button) {
		color: inherit;
	}
</style>
