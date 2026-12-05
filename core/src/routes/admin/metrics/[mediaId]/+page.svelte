<!-- A-24 Song making log (#2100): one song's whole history of being made, newest run first, each attempt's step, worker,
  model, wait, time, result and error, with Re-make and Fix this song. A card per attempt on a phone, a table per run
  from 44em (R4B-05). The log is fetched (D-16), so the fixture door can answer it. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { JobBrief, SongLog } from '$lib/contract';
	import { t } from '$lib/copy/en-admin';
	import { mmss } from '$lib/copy/format';
	import { adminRequest } from '$lib/admin/api';
	import { adminStore as s } from '$lib/admin/store.svelte';
	import { queueLine } from '$lib/admin/pulse';
	import { dur, whenText } from '$lib/admin/format';
	import { failSentence } from '$lib/admin/fail';
	import { fixtureNoLog, idBreaks, modelCell, runsOf, workerCell } from '$lib/admin/song-log';
	import AdminPage from '$lib/admin/parts/AdminPage.svelte';
	import ErrorLine from '$lib/admin/parts/ErrorLine.svelte';
	import StatusChip from '$lib/admin/parts/StatusChip.svelte';
	import AlertIcon from '$lib/components/enc/icons/Alert.svelte';
	import Clock from '$lib/components/enc/icons/Clock.svelte';
	import Restart from '$lib/components/enc/icons/Restart.svelte';
	import { Alert, AlertDescription, AlertTitle } from '$lib/components/ui/alert';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { toast } from '$lib/ui/toast';
	import { useEncUi } from '$lib/design/ui';

	useEncUi();

	const l = t.admin.log;
	const f = t.admin.metrics.fails;
	const col = l.col;
	const jobName = t.admin.jobs.name;
	/** A long log draws its newest runs, then the rest on a tap, from the same answer (§11). */
	const FIRST_RUNS = 10;

	const mediaId = $derived(page.params.mediaId ?? '');
	const here = $derived(`/admin/metrics/${mediaId}`);
	// The href is expiredSignInHref's, built from this same-origin page.
	// eslint-disable-next-line svelte/no-navigation-without-resolve
	const lost = (href: string) => void goto(href, { replaceState: true });

	/** undefined while it loads, null for a song that isn't in the library (S-03). */
	let log = $state<SongLog | null | undefined>(undefined);
	let failed = $state(false);
	let queued = $state(false);
	let older = $state(false);
	/** A fixture build's `?state=nolog`: a song made before the job log. */
	let noLog = $state(false);
	let now = $state(Date.now());

	async function load(id: string) {
		failed = false;
		const res = await adminRequest<SongLog>(`/api/admin/metrics/songs/${encodeURIComponent(id)}`, {}, lost, here);
		if (id !== mediaId) return;
		now = Date.now();
		if (res.ok) log = res.data;
		else if (res.code === 'not_found') log = null;
		else failed = true;
	}

	$effect(() => {
		log = undefined;
		queued = false;
		older = false;
		void load(mediaId);
	});

	$effect(() => void fixtureNoLog(page.url.searchParams).then((v) => (noLog = v)));

	const jobs = $derived([...s.queue.running, ...s.queue.waiting].filter((j: JobBrief) => j.mediaId === mediaId));
	// The page reads again when a job for this song leaves the queue: its attempt is in the log now.
	let seen: string[] = [];
	$effect(() => {
		const ids = jobs.map((j) => j.jobId);
		const gone = seen.some((id) => !ids.includes(id));
		seen = ids;
		if (gone) void load(mediaId);
	});

	const attempts = $derived(noLog ? [] : (log?.attempts ?? []));
	const allRuns = $derived(runsOf(attempts));
	const live = $derived(jobs.length > 0);
	/** A job in the queue for a song whose newest run is done is a new run, not yet in the log. */
	const fresh = $derived(live && (!allRuns[0] || allRuns[0].readySec !== null));
	const runs = $derived(older ? allRuns : allRuns.slice(0, FIRST_RUNS));
	const failure = $derived(!noLog && !live ? log?.failure : undefined);

	const nowBanner = (j: JobBrief) => {
		const line = queueLine(j, s.workerList, s.blocked);
		const who = j.forName ? t.admin.queue.forName(j.forName) : t.admin.queue.nobody;
		return {
			title: l.now(jobName[j.kind], line.sub),
			text: l.nowLine(who, j.stage),
			hold: line.chip.kind === 'no'
		};
	};

	const resultChip = (o: SongLog['attempts'][number]['outcome']) =>
		o === 'ready'
			? ({ kind: 'ok', text: l.result.ready } as const)
			: o === 'retried'
				? ({ kind: 'warn', text: l.result.retried } as const)
				: ({ kind: 'no', text: l.result.failed } as const);

	async function remake() {
		if (!log) return;
		const title = log.media.title;
		queued = true;
		const res = await adminRequest<unknown>(
			`/api/admin/library/${encodeURIComponent(mediaId)}/remake`,
			{
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ what: 'auto', using: 'default' })
			},
			lost,
			here
		);
		if (res.ok) return toast(f.toast(title), { duration: 4000 });
		queued = false;
		toast.error(res.code === 'not_found' ? f.neverMade(title) : f.failed, { duration: 6000 });
	}
</script>

{#snippet attemptRows(run: (typeof runs)[number])}
	<table class="log">
		<thead>
			<tr>
				<th scope="col">{col.step}</th>
				<th scope="col">{col.worker}</th>
				<th scope="col">{col.model}</th>
				<th scope="col" class="n">{col.waited}</th>
				<th scope="col" class="n">{col.took}</th>
				<th scope="col" class="res">{col.result}</th>
			</tr>
		</thead>
		{#each run.attempts as a (a.id)}
			{@const m = modelCell(a)}
			{@const chip = resultChip(a.outcome)}
			<tbody class="att">
				<tr>
					<th scope="row" class="step" data-l={col.step}>
						<span>{jobName[a.kind]}{a.attempt > 1 ? l.try(a.attempt) : ''}</span>
						<span class="rchip"><StatusChip {...chip} /></span>
					</th>
					<td class="wide" data-l={col.worker}>{workerCell(a)}</td>
					<td class="wide" data-l={col.model}>
						{m.label}
						{#if m.id}<br /><code
								>{#each idBreaks(m.id) as p, i (i)}{#if i}<wbr />{/if}{p}{/each}</code
							>{/if}
					</td>
					<td class="n" data-l={col.waited}>{dur(a.waitedSec)}</td>
					<td class="n" data-l={col.took}>{dur(a.tookSec)}</td>
					<td class="res" data-l={col.result}><StatusChip {...chip} /></td>
				</tr>
				{#if a.error}
					<tr class="errrow">
						<td colspan="6" data-l={col.error}><ErrorLine id="le-{a.id}" text={a.error} /></td>
					</tr>
				{/if}
			</tbody>
		{/each}
	</table>
{/snippet}

{#if log === null}
	<AdminPage title={t.admin.common.notFound} back={{ href: resolve('/admin/metrics'), label: l.back }}>
		<p class="card">{l.gone}</p>
		<Button variant="secondary" href={resolve('/admin/metrics')}>{l.backTo}</Button>
	</AdminPage>
{:else}
	<AdminPage
		title={log?.media.title ?? l.loading}
		sub={log ? l.sub(log.media.artist, mmss(log.media.durationSec), log.sung) : undefined}
		back={{ href: resolve('/admin/metrics'), label: l.back }}
	>
		{#if failed && !log}
			<p class="card" role="alert">
				{t.admin.metrics.loadFailed} · <Button variant="quiet" onclick={() => void load(mediaId)}
					>{t.admin.metrics.retry}</Button
				>
			</p>
		{:else if !log}
			<div class="runs" aria-busy="true">
				<Skeleton class="h-40 w-full" />
				<Skeleton class="h-40 w-full" />
			</div>
		{:else}
			<div class="btns">
				<Button variant="secondary" href={resolve('/admin/library/[mediaId]', { mediaId })}>{l.fix}</Button>
				<Button disabled={queued || Boolean(s.offReason)} disabledReason={s.offReason} onclick={() => void remake()}
					><Restart aria-hidden="true" />{queued ? f.queued : f.remake}</Button
				>
			</div>

			{#if failure}
				<Alert variant="error" data-part="cant">
					<AlertIcon aria-hidden="true" />
					<AlertTitle>{l.cant.title}</AlertTitle>
					<AlertDescription>
						<p>
							{failSentence({
								song: log.media.title,
								job: failure.job,
								worker: failure.worker,
								reason: failure.reason,
								...(failure.by ? { singer: failure.by.name } : {})
							})}
						</p>
						<p>{l.cant.tail}{failure.by ? l.cant.nobodyOut : ''}</p>
					</AlertDescription>
				</Alert>
			{/if}
			{#each jobs as j (j.jobId)}
				{@const b = nowBanner(j)}
				<Alert variant={b.hold ? 'error' : 'default'} data-part="now">
					<Clock aria-hidden="true" />
					<AlertTitle>{b.title}</AlertTitle>
					<AlertDescription>{b.text}</AlertDescription>
				</Alert>
			{/each}

			{#if !allRuns.length && !live}
				<p class="card">{l.noLog}</p>
			{:else}
				<div class="runs">
					{#if fresh}
						<section class="card run" aria-labelledby="run-new">
							<header>
								<h2 id="run-new">{l.run.title(allRuns.length + 1, whenText(jobs[0]!.since, now))}</h2>
								<StatusChip kind="info" text={l.run.making} />
							</header>
						</section>
					{/if}
					{#each runs as run, i (run.key)}
						{@const making = live && !fresh && i === 0 && run.readySec === null}
						{@const parts = run.attempts.filter((a) => a.outcome === 'ready' && a.stages?.length)}
						<section class="card run" aria-labelledby="run-{run.n}">
							<header>
								<h2 id="run-{run.n}">{l.run.title(run.n, whenText(run.startedAt, now))}</h2>
								{#if run.readySec !== null}
									<StatusChip kind="ok" text={l.run.ready(dur(run.readySec))} />
								{:else if making}
									<StatusChip kind="info" text={l.run.making} />
								{:else}
									<StatusChip kind="no" text={l.run.notReady} />
								{/if}
							</header>
							{@render attemptRows(run)}
							{#if parts.length}
								<details>
									<summary>{l.inside}</summary>
									<ul class="parts">
										{#each parts as a (a.id)}
											<li>
												<b>{jobName[a.kind]}</b>
												{#each a.stages ?? [] as p, k (k)}<span><code>{p.name}</code> {dur(p.ms / 1000)}</span>{/each}
											</li>
										{/each}
									</ul>
								</details>
							{/if}
						</section>
					{/each}
					{#if !older && allRuns.length > FIRST_RUNS}
						<Button variant="quiet" onclick={() => (older = true)}>{l.older(allRuns.length - FIRST_RUNS)}</Button>
					{/if}
				</div>
			{/if}
		{/if}
	</AdminPage>
{/if}

<style>
	.btns {
		display: flex;
		flex-wrap: wrap;
		gap: var(--enc-space-xs);
	}
	.btns :global(svg) {
		inline-size: var(--enc-size-icon-sm);
		block-size: var(--enc-size-icon-sm);
	}
	.runs {
		display: grid;
		gap: var(--enc-space-md);
		min-width: 0;
	}
	.card {
		display: grid;
		gap: var(--enc-space-sm);
		margin: 0;
		padding: var(--enc-space-md);
		border-radius: var(--enc-radius-row);
		background: var(--enc-color-surface-base);
		min-width: 0;
	}
	.run header {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: var(--enc-space-xs);
	}
	.run h2 {
		margin: 0;
		font-size: var(--enc-font-size-phone-body);
	}
	:global([data-part='cant']) p,
	:global([data-part='now']) p {
		margin: 0;
	}
	.log {
		inline-size: 100%;
		border-collapse: collapse;
		font-size: var(--enc-font-size-phone-small);
	}
	.log th,
	.log td {
		padding: var(--enc-space-2xs) var(--enc-space-xs);
		text-align: start;
		vertical-align: top;
		font-weight: inherit;
		overflow-wrap: anywhere;
	}
	.log thead th {
		color: var(--enc-color-text-secondary);
		font-weight: var(--enc-font-weight-semibold);
	}
	.log .n {
		text-align: end;
		white-space: nowrap;
	}
	.log code {
		font-family: var(--enc-font-family-mono);
		color: var(--enc-color-text-secondary);
		overflow-wrap: normal;
	}
	.att + .att {
		border-block-start: var(--enc-border-hairline) solid var(--enc-color-border-subtle);
	}
	.step {
		font-weight: var(--enc-font-weight-semibold);
	}
	.rchip {
		display: none;
	}
	.errrow td {
		padding-block-start: 0;
	}
	details summary {
		min-block-size: var(--enc-size-tap-min);
		display: flex;
		align-items: center;
		font-size: var(--enc-font-size-phone-small);
		font-weight: var(--enc-font-weight-semibold);
		text-decoration: underline;
		cursor: pointer;
	}
	.parts {
		display: grid;
		gap: var(--enc-space-2xs);
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--enc-font-size-phone-small);
	}
	.parts li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--enc-space-2xs) var(--enc-space-sm);
	}
	.parts code {
		font-family: var(--enc-font-family-mono);
	}

	/* R4B-05: under 44em each attempt is a card. The step and its result share the title row, Worker and Model take
	   full rows, Waited and Took sit side by side, and the error is its own full-width row. */
	@media (width < 44em) {
		.log thead {
			position: absolute;
			inline-size: 1px;
			block-size: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		.log,
		.log tbody,
		.log tr {
			display: block;
		}
		.att {
			padding-block: var(--enc-space-xs);
		}
		.att > tr:first-child {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: var(--enc-space-2xs) var(--enc-space-sm);
		}
		.log th,
		.log td {
			display: block;
			padding: 0;
		}
		.log td::before {
			content: attr(data-l);
			display: block;
			color: var(--enc-color-text-secondary);
			font-size: var(--enc-font-size-phone-min);
		}
		.log .errrow td::before {
			content: none;
		}
		.log .n {
			text-align: start;
		}
		.step,
		.wide {
			grid-column: 1 / -1;
		}
		.log .step {
			display: flex;
			flex-wrap: wrap;
			justify-content: space-between;
			align-items: center;
			gap: var(--enc-space-2xs);
		}
		.rchip {
			display: inline-flex;
		}
		.log .res {
			display: none;
		}
		.errrow td {
			padding-block-start: var(--enc-space-2xs);
		}
	}
</style>
