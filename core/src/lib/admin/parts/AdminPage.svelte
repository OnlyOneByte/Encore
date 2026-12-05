<!-- 00-shell §6 AdminPage (ADM-SH-09): the page column and its head. The h1 takes focus on every route change (no
  scroll) and the window goes to the top; the document title is "{title} · Server admin · Encore". `songsSwitch` is
  the phone's Library · Processing switcher (A-11 §3), gone on the laptop, where the nav does that job. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { t } from '$lib/copy/en-admin';
	import { isNavRow } from '$lib/admin/shell/nav';
	import Back from '$lib/components/enc/icons/Back.svelte';
	import Check from '$lib/components/enc/icons/Check.svelte';

	interface AdminPageProps {
		title: string;
		sub?: string;
		/** The sub shows at ≥ 60em only (A-06: on the phone At a glance and the pill already say it, R2-19). */
		subWide?: boolean;
		back?: { href: string; label: string } | null;
		/** Tables and charts take the whole pane; the rest keep the reading column. */
		wide?: boolean;
		headExtra?: Snippet;
		songsSwitch?: 'library' | 'metrics';
		children: Snippet;
	}
	let {
		title,
		sub,
		subWide = false,
		back = null,
		wide = false,
		headExtra,
		songsSwitch,
		children
	}: AdminPageProps = $props();

	const SONGS = [
		{ id: 'library', href: resolve('/admin/[...rest]', { rest: 'library' }) },
		{ id: 'metrics', href: resolve('/admin/[...rest]', { rest: 'metrics' }) }
	] as const;

	// Only the new shell (a previewed box's, until the switch PRs) draws the nav that makes a row's back link repeat it.
	const up = $derived(
		Boolean((page.data.admin as { preview?: boolean } | undefined)?.preview) && isNavRow(page.url.pathname)
	);

	let h1 = $state<HTMLElement>();
	$effect(() => {
		void page.url.pathname;
		h1?.focus({ preventScroll: true });
		window.scrollTo({ top: 0 });
	});
</script>

<svelte:head><title>{t.admin.shell.docTitle(title)}</title></svelte:head>

<section class="page" class:wide={wide} data-region="admin-page">
	{#if songsSwitch}
		<nav class="switch" aria-label={t.admin.parts.songsSwitch.label}>
			{#each SONGS as s (s.id)}
				<a href={s.href} aria-current={s.id === songsSwitch ? 'page' : undefined}>
					{#if s.id === songsSwitch}<Check aria-hidden="true" />{/if}{t.admin.parts.songsSwitch[s.id]}
				</a>
			{/each}
		</nav>
	{/if}
	{#if back}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the screen passes a resolved href -->
		<a class="back" class:up={up} href={back.href}><Back aria-hidden="true" />{back.label}</a>
	{/if}
	<header class="head">
		<h1 bind:this={h1} tabindex="-1">{title}</h1>
		{#if headExtra}<div class="extra">{@render headExtra()}</div>{/if}
	</header>
	{#if sub}<p class="sub" class:wide-only={subWide}>{sub}</p>{/if}
	{@render children()}
</section>

<style>
	.page {
		display: grid;
		gap: var(--enc-space-md);
		align-content: start;
		inline-size: 100%;
		/* ≤ 897 px: the admin's reading column (A-07 §3). */
		max-inline-size: calc(var(--enc-size-phone) * 2.3);
		min-width: 0;
	}
	.page.wide {
		max-inline-size: none;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--enc-space-xs) var(--enc-space-md);
	}
	h1 {
		margin: 0;
		font-family: var(--enc-font-family-sign);
		/* The prototype's admin h1: phone.title (24 px, not 00-shell's 35 px) in black (EncoreUI-Assets#19, conductor ruling). */
		font-size: var(--enc-font-size-phone-title);
		font-weight: var(--enc-font-weight-black);
		line-height: 1.1;
		color: var(--enc-color-text-primary);
		overflow-wrap: anywhere;
	}
	h1:focus {
		outline: none;
	}
	/* The prototype's `.phead .row`: each extra wraps on its own beside the title, not as one block. */
	.extra {
		display: contents;
	}
	.sub {
		margin: 0;
		font-size: var(--enc-font-size-phone-body);
		color: var(--enc-color-text-secondary);
	}
	.back,
	.switch a {
		display: inline-flex;
		align-items: center;
		gap: var(--enc-space-3xs);
		min-block-size: var(--enc-size-tap-min);
		color: var(--enc-color-text-primary);
		font-size: var(--enc-font-size-phone-small);
		font-weight: var(--enc-font-weight-semibold);
		text-decoration: none;
	}
	.back {
		justify-self: start;
	}
	.back :global(svg),
	.switch :global(svg) {
		inline-size: var(--enc-size-icon-sm);
		block-size: var(--enc-size-icon-sm);
	}
	.switch {
		display: flex;
		gap: var(--enc-space-xs);
	}
	.switch a {
		padding-inline: var(--enc-space-md);
		border-radius: var(--enc-radius-pill);
		border: var(--enc-border-line) solid var(--enc-color-border-subtle);
	}
	.switch a[aria-current='page'] {
		background: var(--enc-color-accent-late);
		border-color: var(--enc-color-accent-late);
		color: var(--enc-color-text-on-neon);
	}
	/* The laptop's nav already holds Library and Processing metrics (A-11 §3: "no switcher"), and a nav row's own page
	   (Model profile's "‹ Workers"); a page under a row keeps its back link. */
	@media (width < 60em) {
		.sub.wide-only {
			display: none;
		}
	}
	@media (width >= 60em) {
		.switch,
		.back.up {
			display: none;
		}
	}
</style>
