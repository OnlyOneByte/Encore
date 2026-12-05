<!-- The host's door. The boot link opens here with the key in the fragment, which never reaches a server log or a
	Referer; this page swaps it for an `encore_admin` session and moves on. docs/SERVER.md#the-host-key -->
<script lang="ts">
	// shortcut: old-UI shim for D-03; deleted by A-04's switch PR (the new /admin sign-in).
	import { onMount } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import PageHeader from '$lib/ui/PageHeader.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import InfoTip from '$lib/ui/InfoTip.svelte';
	import { Input } from '$lib/components/ui/input';
	import * as Field from '$lib/components/ui/field';
	import { safeNextPath } from '$lib/next-path';
	import { forgetHost } from '$lib/stores/host';
	import { room } from '$lib/stores/room';
	import { redial } from '$lib/ws/redial';

	let { data }: { data: { host: boolean } } = $props();

	// The room's settings are Room settings now (#2821).
	const next = $derived(safeNextPath(page.url.searchParams.get('next'), '/room'));
	let key = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);

	async function unlock(presented: string): Promise<void> {
		busy = true;
		error = null;
		const res = await fetch('/api/admin/session', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ key: presented.trim() })
		}).catch(() => null);
		busy = false;
		forgetHost();
		if (res?.ok) {
			// The room socket read the host cookie at its upgrade: a new one lets this phone's seek count at once. Imported
			// here, statically, so the redial ships in /host's chunk and never in `/` or `/tv`.
			if (room.socket) redial(room.socket);
			return goto(next, { replaceState: true, invalidateAll: true });
		}
		error = res
			? 'That key did not work. Encore makes a new link each time it starts, so use the newest one.'
			: 'Could not reach Encore. Check the Wi-Fi and try again.';
	}

	async function signOutAll(): Promise<void> {
		busy = true;
		await fetch('/api/admin/sessions', { method: 'DELETE' }).catch(() => null);
		busy = false;
		forgetHost();
		await invalidateAll();
	}

	onMount(() => {
		const fromLink = new URLSearchParams(location.hash.slice(1)).get('k');
		if (!fromLink) return;
		// Off the address bar and out of history before anything else, so the key is not left on screen or in a share.
		history.replaceState(history.state, '', location.pathname + location.search);
		void unlock(fromLink);
	});
</script>

<svelte:head><title>Host · Encore</title></svelte:head>

<PageHeader title="Host" icon="gear" back={{ href: '/', label: 'Back' }} />

<main>
	{#if data.host}
		<!-- The screen's one lit surface, in the idle Spotlight look; Open settings is its one fill. -->
		<div id="host-on" class="spot">
			<h2>This phone is the host</h2>
			<!-- How long it lasts, as a badge (#1468); what a host can do is the page it opens. -->
			<span><Badge>Host · 30 days</Badge></span>
			<Button size="block" href={next}>Open settings</Button>
			<Button variant="ghost" size="block" disabled={busy} onclick={signOutAll}>Sign out every host phone</Button>
		</div>
	{:else}
		<div id="host-off" class="spot">
			<h2>Only the host can open this</h2>
			<form
				onsubmit={(e) => {
					e.preventDefault();
					void unlock(key);
				}}
			>
				<!-- Where the key comes from, behind an (i) (#1468). -->
				<div class="key-head">
					<Field.Label for="host-key">Or paste the host key</Field.Label>
					<InfoTip
						text="Host: open the link Encore showed when it started, on this phone. With Docker, it is in docker compose logs core."
					/>
				</div>
				<Input id="host-key" type="password" autocomplete="off" bind:value={key} />
				{#if error}<p class="err" role="alert">{error}</p>{/if}
				<Button type="submit" size="block" disabled={busy || !key.trim()}>
					{#if busy}Unlocking…{:else}Unlock{/if}
				</Button>
			</form>
		</div>
	{/if}
</main>

<style>
	/* `width`, so the column and not the copy sets the width and the two states line up. */
	main {
		box-sizing: border-box;
		width: 100%;
		max-width: var(--measure-prose);
		margin: 0 auto;
		padding: var(--space-md) var(--space-2xl) calc(var(--dock-h, 0px) + 28px);
		display: flex;
		flex-direction: column;
		gap: var(--space-5xl);
	}
	/* The idle Spotlight look, as settings draws the guest's host box: one lit surface, no card. */
	.spot {
		display: grid;
		gap: var(--space-sm);
		padding: var(--step-12) var(--step-16);
		border-radius: var(--round-spot);
		background: var(--role-raise);
		box-shadow: inset 0 0 0 2px var(--spot);
	}
	h2 {
		margin: 0;
		font-size: var(--type-title);
	}
	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}
	/* The label and its (i) on one line; opened, the sentence takes the line under them. */
	.key-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
	}
	.err {
		margin: 0;
		font-size: var(--ph-text-xs);
		color: var(--danger-ink);
	}
</style>
