<!-- A-12 Song fix, the seed (#2822): Which lyrics and Timing, moved from the old song page, which #2010 deletes. The row
  is the audit endpoint's, as there; the saves are the same admin lyrics routes, through the old store's lyrics calls.
  shortcut: no report banners, Fix the words, Make it again or This song; A-12 (phase 7) grows this page. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { chosenCandidate, hasNewerCandidateThanOverride, songDisplay, type Media } from '$lib/contract';
	import { t } from '$lib/copy/en-admin';
	import { room } from '$lib/stores/room';
	import { adminStore } from '$lib/admin/store.svelte';
	import AdminPage from '$lib/admin/parts/AdminPage.svelte';
	import LyricsReselect from '$lib/components/LyricsReselect.svelte';
	import LyricsNudge from '$lib/components/LyricsNudge.svelte';
	import { Button } from '$lib/components/ui/button';

	const mediaId = $derived(page.params.mediaId ?? '');

	let media = $state<Media | null | undefined>(undefined);
	let failed = $state(false);
	let undoable = $state(false);
	/** Why the song has no lyrics, when the worker said (LYRICS_NOTES). */
	let lyricsNote = $state<string | null>(null);
	/** The store's refusal for the last save, said here (the phone layout's toast sink isn't on admin pages). */
	let refusal = $state<string | null>(null);
	let saving = $state(false);
	// A re-time the save started holds the controls until its job leaves the admin queue (the admin channel).
	const working = $derived(
		[...adminStore.queue.running, ...adminStore.queue.waiting].some((j) => j.mediaId === mediaId)
	);

	onMount(() => room.onError((message) => (refusal = message)));

	$effect(() => {
		void load(mediaId);
	});

	/** `quiet` is the re-read after our own write: it keeps the page (and LyricsReselect's open state) up. */
	async function load(id: string, quiet = false): Promise<void> {
		if (!quiet) {
			media = undefined;
			failed = false;
		}
		try {
			const res = await fetch(`/api/audit/${encodeURIComponent(id)}`);
			if (res.status === 404) {
				if (id === mediaId) media = null;
				return;
			}
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const body = await res.json();
			if (id !== mediaId) return;
			media = body.media ?? null;
			lyricsNote = typeof body.lyricsNote === 'string' ? body.lyricsNote : null;
			undoable = room.canUndoLyrics(id);
		} catch {
			if (id === mediaId && !quiet) failed = true;
		}
	}

	/** One save at a time; a landed one re-reads the row. */
	async function save(run: () => Promise<boolean>): Promise<boolean> {
		refusal = null;
		saving = true;
		const ok = await run();
		if (ok) await load(mediaId, true);
		saving = false;
		return ok;
	}

	const candidates = $derived(
		(media?.lyricsCandidates ?? []).filter((c) => c.textSource !== 'manual' || c.ref === media?.lyricsRef)
	);
	const noLyricsNote = $derived(
		media?.lyricsStatus === 'ready' && !media.lyricsRef && !candidates.length
			? lyricsNote === 'asr-offline'
				? "The karaoke maker is offline and hasn't downloaded its speech model, so it couldn't listen for the words. Pasted lyrics are timed to the song."
				: lyricsNote === 'asr-babble'
					? "The karaoke maker listened but couldn't make out the words, so it showed none rather than wrong ones. Pasted lyrics are timed to the song."
					: 'None were found for this song. Pasted lyrics are timed to the song.'
			: undefined
	);
	const display = $derived(songDisplay(media ?? undefined));
	const title = $derived(display.title || media?.title || (media === null ? t.admin.common.notFound : ''));
</script>

<AdminPage
	title={title}
	sub={media ? (display.artist ?? media.artist ?? undefined) : undefined}
	back={{ href: resolve('/admin/library'), label: t.admin.songFix.back }}
>
	{#if failed}
		<div role="alert">
			<p>{t.admin.songFix.loadError}</p>
			<Button variant="link" onclick={() => void load(mediaId)}>{t.admin.songFix.retry}</Button>
		</div>
	{:else if media}
		{@const songId = media.id}
		{#if refusal}<p class="refusal" role="alert">{refusal}</p>{/if}
		{#if candidates.length || noLyricsNote}
			<!-- No heading: LyricsReselect's own "Lyrics" row says it (less text). -->
			<section aria-label={t.admin.songFix.lyrics}>
				<LyricsReselect
					candidates={candidates}
					chosenRef={chosenCandidate(media)?.ref}
					overrideRef={media.lyricsOverrideRef}
					newerExists={hasNewerCandidateThanOverride(media.lyricsCandidates, media.lyricsOverrideRef)}
					pending={saving || working}
					onpick={(ref) => {
						// shim: legacy-adapter. D-46 picks by where the words came from, not by the stored file.
						const source = media?.lyricsCandidates?.find((c) => c.ref === ref)?.textSource;
						void save(() => room.reselectLyrics(songId, { source, rev: media?.lyricsEditRev ?? 0 }));
					}}
					onpaste={(text) => save(() => room.reselectLyrics(songId, { text, rev: media?.lyricsEditRev ?? 0 }))}
					undoable={undoable}
					changed={!!media.lyricsOverrideRef}
					onundo={() => void save(() => room.changeLyrics('undo', { mediaId: songId, rev: media?.lyricsEditRev ?? 0 }))}
					onauto={() => void save(() => room.changeLyrics('auto', { mediaId: songId, rev: media?.lyricsEditRev ?? 0 }))}
					emptyNote={noLyricsNote}
				/>
			</section>
		{/if}
		{#if media.lyricsRef}
			<section aria-label={t.admin.songFix.timing}>
				<h2>{t.admin.songFix.timing}</h2>
				<LyricsNudge offsetMs={media.lyricsOffsetMs ?? 0} send={(offsetMs) => room.nudgeLyrics(songId, offsetMs)} />
			</section>
		{/if}
	{/if}
</AdminPage>

<style>
	h2 {
		margin: 0 0 var(--enc-space-xs);
		font-size: var(--enc-font-size-phone-body);
		font-weight: var(--enc-font-weight-semibold);
	}
	.refusal {
		margin: 0;
		color: var(--enc-color-text-error);
	}
</style>
