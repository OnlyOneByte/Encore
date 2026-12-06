<script lang="ts">
	// S-03 Not found (a 404) and S-02 Error page (any other failure) on the client routes. It reads only `page.status`
	// and `page.url`, and imports no party store, sheet or Now bar, so it still renders when those are what broke
	// (S-02 §4, §8.1). Neither echoes the URL or the thrown message (S-03 §11).
	// SvelteKit loads this page on EVERY route, so it imports neither the phone catalogue (`t`, its own strings are
	// en-error.ts) nor the Button (its action is ERROR_ACTION_CLASS): together they put ~49 KB gz of JS on /tv (CLAIM 13).
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { enError } from '$lib/copy/en-error';
	import { useEncUi } from '$lib/design/ui';
	import serverMoment from 'virtual:error-moment';

	// The server inlines this page's styles (hooks.server.ts, `data-error-page`). This lazy import covers an error
	// rendered on the client; it is not static because the client loads this page on every route.
	void import('../error-page.css');
	useEncUi();

	// PH-01: S-02 and S-03 go live with switch group 1 (#2000); until then only a dev build or a previewed route group
	// (DL-BLD-58, whose own loads 404 unless previewed) draws them. #2000 deletes `fresh`.
	const fresh = $derived(import.meta.env.DEV || /^\/\((client|moment)\)\//.test(page.route.id ?? ''));
	// shortcut: /tv and /admin keep the old page until their own ship (04 and the admin specs).
	const old = $derived(!fresh || /^\/(tv|admin)(\/|$)/.test(page.url.pathname));
	const notFound = $derived(page.status === 404);
	// shortcut: with no party store here the page cannot read your place, so only a phone on /join (not joined) drops
	// "Your place in the line is safe"; read `party.myPlace` once a store outlives the failed route (01 §8.1).
	const errorBody = $derived(page.url.pathname.startsWith('/join') ? enError.error.bodyNoPlace : enError.error.body);

	// The moment's shell, icons and action: the server's own import, so the page is whole with JavaScript off, and on
	// the client a lazy one, only when the moment shows (the old page needs none of it).
	let moment = $state(serverMoment);
	$effect(() => {
		if (!old && !moment) void import('$lib/client/moment/error-moment').then((m) => (moment = m));
	});

	$effect(() => {
		if (!old && moment) document.querySelector<HTMLElement>('[data-region="moment"] h2')?.focus();
	});

	/** Back to the room REPLACES the broken entry, so it is not one Back away (S-02 §6, QA-11). A full load, not the
	 *  router: whatever broke may be in the client. A modified click keeps the browser's own; with JavaScript off it is
	 *  the plain link. */
	function backToRoom(e: MouseEvent): void {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
		e.preventDefault();
		location.replace(resolve('/'));
	}
</script>

<svelte:head>
	{#if !old}
		<!-- The faces are `optional` (fonts.css): fetched with the page, they make its first paint, as on a warm route. -->
		<link rel="preload" href="/fonts/asap-condensed-700.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
		<link rel="preload" href="/fonts/inter-400.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
	{/if}
</svelte:head>

{#if old}
	<!-- No dock here, so the page carries its own way back: the TV to its stage, anyone else to the Sing tab. The top
		bar is PageHeader's (#1466), its arrow going where the link goes, and the link stays the page's one action. Drawn
		here, not with PageHeader: this component loads on every route, and PageHeader put ~17 KB gz of JS on /tv. -->
	<div class="app-shell" data-error-page>
		<header class="err-head">
			<a class="err-back" href={page.url.pathname.startsWith('/tv') ? resolve('/tv') : resolve('/')} aria-label="Back"
				><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 19-7-7 7-7M19 12H5" /></svg></a
			>
			<h1>{notFound ? 'Not found' : enError.error.title}</h1>
		</header>
		<main class="err-body">
			<a href={page.url.pathname.startsWith('/tv') ? resolve('/tv') : resolve('/')}>Back to the room</a>
		</main>
	</div>
{:else if moment}
	{@const m = moment}
	{#snippet actions()}
		<!-- `data-sveltekit-reload` keeps the router off this link: `backToRoom` owns the navigation. The markup is the
			Button's own for a link (button.svelte's `encLabel`), so it looks and reads the same. -->
		<a data-slot="button" class={m.ERROR_ACTION_CLASS} href={resolve('/')} data-sveltekit-reload onclick={backToRoom}
			><span class="grid place-items-center"
				><span class="inline-flex items-center gap-enc-2xs [grid-area:1/1]"><m.Back />{enError.backToRoom}</span></span
			></a
		>
	{/snippet}
	<div class="room" data-error-page>
		{#if notFound}
			<m.MomentShell
				screen="S-03"
				icon={m.Search}
				title={enError.notFound.title}
				text={enError.notFound.body}
				actions={actions}
			/>
		{:else}
			<m.MomentShell
				screen="S-02"
				icon={m.Alert}
				tone="err"
				title={enError.error.title}
				text={errorBody}
				actions={actions}
			/>
		{/if}
	</div>
{/if}

<style>
	/* The night's room, as EncShell draws it (no shell here): the phase's glow over its ground, peak when cold. */
	.room {
		min-height: 100dvh;
		background:
			radial-gradient(ellipse 90% 45% at 80% -8%, var(--enc-phase-room-glow) 0, transparent 70%), var(--enc-phase-bg);
		color: var(--enc-color-text-primary);
	}
</style>
