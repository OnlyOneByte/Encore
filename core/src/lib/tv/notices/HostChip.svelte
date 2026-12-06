<!-- The host chip (SHARED §7, TVS-19): nothing when there is no host. With one: the house icon, their avatar and
  first name, "is host", and a padlock when any control is locked; `sayLocks` (T-02, between songs) also says the
  locks in words. Placement is the screen's (TVS-20). -->
<script lang="ts">
	import { ROOM_CONTROLS, type RoomControl } from '$lib/contract/roles';
	import type { PersonView } from '$lib/party/types';
	import { t } from '$lib/copy/en-tv';
	import { personInitial, slotColour } from '$lib/components/enc/singer/singer';
	import Host from '$lib/components/enc/icons/Host.svelte';
	import Lock from '$lib/components/enc/icons/Lock.svelte';

	interface HostChipProps {
		host: PersonView | null;
		locks: RoomControl[];
		sayLocks?: boolean;
	}

	let { host, locks, sayLocks = false }: HostChipProps = $props();
	const lockLine = $derived(
		locks.length >= ROOM_CONTROLS.length
			? t.tv.host.lockAll
			: t.tv.host.locks(ROOM_CONTROLS.filter((c) => locks.includes(c)).map((c) => t.tv.host.control[c]))
	);
	// The sentence comes back in parts around the name, which is a node here.
	const isHost = $derived(host ? t.tv.host.is(host.firstName)[1] : '');
</script>

{#if host}
	<span class="host" data-host>
		<Host class="icon" aria-hidden="true" />
		<span class="avatar" aria-hidden="true" style:--c={slotColour(host.slot)}>{personInitial(host)}</span>
		<span class="who"><b><bdi class="nm">{host.firstName}</bdi></b>{isHost}</span>
		{#if locks.length}
			<Lock class="icon" aria-hidden="true" />
			{#if sayLocks}<span class="locks">{lockLine}</span>{/if}
		{/if}
	</span>
{/if}

<style>
	.host {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: var(--enc-space-xs);
		color: var(--enc-color-text-secondary);
		font-size: var(--enc-font-size-tv960-secondary);
		white-space: nowrap;
	}
	.host :global(.icon) {
		inline-size: 1.25rem;
		block-size: 1.25rem;
		flex: none;
	}
	.avatar {
		display: inline-grid;
		place-items: center;
		inline-size: 1.75rem;
		block-size: 1.75rem;
		border-radius: var(--enc-radius-tv-pill);
		background: var(--c);
		color: var(--enc-color-text-on-neon);
		font-family: var(--enc-font-family-sign);
		font-weight: var(--enc-font-weight-black);
	}
	.who b {
		color: var(--enc-color-text-primary);
	}
	.nm {
		display: inline-block;
		max-width: 7.5em;
		overflow: hidden;
		text-overflow: ellipsis;
		vertical-align: bottom;
	}
</style>
