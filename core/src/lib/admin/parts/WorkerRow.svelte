<!-- 00-shell §6 / A-07 §4 WorkerRow: one worker as a link to its page. Device badge, name and id, the machine line,
  its status, what it's doing now, the jobs it does, and the badges that need a look. On the phone the end badges
  and the chevron wrap to their own line; on the laptop they sit at the end of the first. `compact` is the drawer's. -->
<script lang="ts">
	import type { JobType, Worker } from '$lib/contract/state';
	import { t } from '$lib/copy/en-admin';
	import Tag from '$lib/components/enc/tag/Tag.svelte';
	import Back from '$lib/components/enc/icons/Back.svelte';
	import Check from '$lib/components/enc/icons/Check.svelte';
	import Clock from '$lib/components/enc/icons/Clock.svelte';
	import Close from '$lib/components/enc/icons/Close.svelte';
	import DeviceBadge from './DeviceBadge.svelte';
	import StatusChip, { type StatusKind } from './StatusChip.svelte';
	import { agoText } from './ago';

	interface WorkerRowProps {
		worker: Worker;
		differs: number;
		modelMissing: boolean;
		compact?: boolean;
		href: string;
		/** The clock "last seen" is read against; the page passes its own. */
		now?: number;
	}
	let { worker, differs, modelMissing, compact = false, href, now = Date.now() }: WorkerRowProps = $props();

	const w = t.admin.workers;
	const JOBS: readonly JobType[] = ['fetch', 'stems', 'align'];
	const baseJob = (kind: string): JobType =>
		kind.startsWith('align') ? 'align' : kind === 'fetch' ? 'fetch' : 'stems';

	// A-07 § Status words: Working is `ok`, a problem `warn`.
	const status = $derived.by((): { kind: StatusKind; text: string } => {
		if (modelMissing) return { kind: 'warn', text: w.status.missing };
		if (worker.status === 'problem') return { kind: 'warn', text: w.status.problem(worker.problem ?? '') };
		if (worker.status === 'offline') return { kind: 'off', text: w.status.offline(agoText(worker.lastSeen, now)) };
		if (worker.status === 'working') return { kind: 'ok', text: w.status.working };
		return { kind: 'ok', text: w.status.idle };
	});
	const machine = $derived(
		w.machine(worker.machine.host, worker.machine.cpus, worker.machine.memGb, worker.device.gpu, worker.device.gpuMemGb)
	);
	const doing = $derived(
		worker.now ? w.now(w.doing[baseJob(worker.now.kind)], worker.now.title, worker.now.pct) : null
	);
	const offline = $derived(worker.status === 'offline');
</script>

<li class="worker" data-status={worker.status} data-compact={compact ? '' : undefined}>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the page passes a resolved href -->
	<a class="link" href={href} data-worker={worker.id}>
		<DeviceBadge kind={worker.device.kind} />
		<span class="body">
			<span class="first">
				<span class="who"><b class="name">{worker.name}</b> <small class="id">{worker.id}</small></span>
				<span class="end">
					{#if modelMissing}<Tag variant="no" label={w.badge.missing} />{/if}
					{#if differs > 0}<Tag label={w.badge.changed(differs)} />{/if}
					<span class="chev" aria-hidden="true"><Back /></span>
				</span>
			</span>
			<span class="machine">{machine}</span>
			<span class="state"><StatusChip {...status} /></span>
			{#if doing && !compact}<span class="now">{doing}</span>{/if}
			{#if !compact}
				<span class="jobs">
					{#each JOBS as job (job)}
						{@const label = w.job[job]}
						{#if !worker.does[job]}
							<Tag icon={Close} label={w.jobOff(label)} />
						{:else if offline}
							<Tag icon={Clock} label={w.jobWhenBack(label)} />
						{:else}
							<Tag variant="ok" icon={Check} label={label} />
						{/if}
					{/each}
				</span>
			{/if}
		</span>
	</a>
</li>

<style>
	.worker {
		list-style: none;
		min-width: 0;
	}
	.link {
		display: flex;
		align-items: flex-start;
		gap: var(--enc-space-sm);
		min-block-size: var(--enc-size-row);
		padding: var(--enc-space-md);
		border-radius: var(--enc-radius-row);
		background: var(--enc-color-surface-base);
		border: var(--enc-border-hairline) solid var(--enc-color-border-subtle);
		color: inherit;
		text-decoration: none;
	}
	.worker[data-status='offline'] .link {
		border-style: dashed;
		background: var(--enc-color-surface-sunken);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: var(--enc-space-2xs);
		flex: 1;
		min-width: 0;
	}
	.first {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--enc-space-xs);
	}
	.who {
		flex: 1 1 12rem;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.name {
		font-size: var(--enc-font-size-phone-label);
		font-weight: var(--enc-font-weight-semibold);
		color: var(--enc-color-text-primary);
	}
	.id {
		font-family: var(--enc-font-family-mono);
		font-size: var(--enc-font-size-phone-min);
		color: var(--enc-color-text-secondary);
	}
	.end {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--enc-space-2xs);
	}
	.chev {
		display: inline-flex;
		color: var(--enc-color-text-secondary);
		transform: scaleX(-1);
	}
	.chev :global(svg) {
		inline-size: var(--enc-size-icon-sm);
		block-size: var(--enc-size-icon-sm);
	}
	.machine,
	.now {
		font-size: var(--enc-font-size-phone-small);
		color: var(--enc-color-text-secondary);
		overflow-wrap: anywhere;
	}
	.now {
		color: var(--enc-color-text-primary);
	}
	.jobs {
		display: flex;
		flex-wrap: wrap;
		gap: var(--enc-space-2xs);
	}
	/* 320 px at 130 %: a badge wraps inside the row rather than push it wider. */
	.end :global(.tag),
	.jobs :global(.tag) {
		white-space: normal;
		max-inline-size: 100%;
	}
	/* Phone (PHONE.md A-07): the end badges and the chevron wrap to their own line, last. */
	@media (width < 60em) {
		.first {
			display: contents;
		}
		/* In .body's column its 12rem basis would be a height. */
		.who {
			flex: none;
		}
		.end {
			order: 1;
		}
	}
</style>
