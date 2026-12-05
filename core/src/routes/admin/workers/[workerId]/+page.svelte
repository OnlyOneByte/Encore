<!-- A-08 Worker detail (#2083): one worker's head from the admin store, its job types on or off (the last online worker
  for a job asks first, R4B-02), its models, sliders, timing and steppers (saved on change, C-SET-01), Rename, Reset
  all, Forget with Undo, its machine and its last 10 jobs. -->
<script module lang="ts">
	// vite.config.ts `define`: true in dev and fixture builds only.
	declare const __ENCORE_FIXTURES__: boolean | undefined;
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { t } from '$lib/copy/en-admin';
	import { overrideCount, PROFILE_JOBS, type ModelInfo, type ModelOverrides, type ProfileJob } from '$lib/contract';
	import type { AttemptRow, WorkerSettings } from '$lib/contract/admin-http';
	import type { JobType } from '$lib/contract/state';
	import { adminRequest } from '$lib/admin/api';
	import { adminStore as s } from '$lib/admin/store.svelte';
	import { agoText } from '$lib/admin/parts/ago';
	import {
		ASR_STEPS,
		clockOf,
		lastOnlineFor,
		slowOnCpu,
		STEM_STEPS,
		stemOptions,
		stepOf,
		stepWord,
		tooBigFor
	} from '$lib/admin/worker';
	import { missingModel } from '$lib/admin/pulse';
	import AdminPage from '$lib/admin/parts/AdminPage.svelte';
	import ModelPicker from '$lib/admin/parts/ModelPicker.svelte';
	import QualitySlider from '$lib/admin/parts/QualitySlider.svelte';
	import StatusChip, { type StatusKind } from '$lib/admin/parts/StatusChip.svelte';
	import TestSheet from '$lib/admin/parts/TestSheet.svelte';
	import Tag from '$lib/components/enc/tag/Tag.svelte';
	import Clock from '$lib/components/enc/icons/Clock.svelte';
	import Check from '$lib/components/enc/icons/Check.svelte';
	import Down from '$lib/components/enc/icons/Down.svelte';
	import Guide from '$lib/components/enc/icons/Guide.svelte';
	import Music from '$lib/components/enc/icons/Music.svelte';
	import SettingsGroup from '$lib/components/enc/settings/SettingsGroup.svelte';
	import SettingsRow from '$lib/components/enc/settings/SettingsRow.svelte';
	import Confirm from '$lib/components/enc/sheet/Confirm.svelte';
	import ResponsiveSheet from '$lib/components/enc/sheet/ResponsiveSheet.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { toast } from '$lib/ui/toast';
	import { useEncUi } from '$lib/design/ui';

	// The new components' look and behaviour (a disabled Button says why, AR-31), as A-04 and A-05 ask for it.
	useEncUi();

	const fixturesBuilt = typeof __ENCORE_FIXTURES__ !== 'undefined' && __ENCORE_FIXTURES__;

	const w = t.admin.worker;
	const j = t.admin.jobs;
	const JOBS: readonly JobType[] = ['fetch', 'stems', 'align'];
	const JOB_ICON = { fetch: Down, stems: Guide, align: Music } as const;
	const UNDO_MS = 10_000;

	const id = $derived(page.params.workerId ?? '');
	const here = $derived(`/admin/workers/${id}`);
	// The href is expiredSignInHref's, built from this same-origin page.
	// eslint-disable-next-line svelte/no-navigation-without-resolve
	const lost = (href: string) => void goto(href, { replaceState: true });
	const call = <T,>(path: string, init: RequestInit = {}) =>
		adminRequest<T>(path, { headers: { 'content-type': 'application/json' }, ...init }, lost, here);

	const worker = $derived(s.workers.get(id) ?? null);
	let renamedTo = $state<string | null>(null);
	const name = $derived(renamedTo ?? worker?.name ?? '');
	const offline = $derived(worker?.status === 'offline');
	const now = $derived(Date.now());

	// A-10: `?test` is the Test sheet over this page (AR-32), so a cold load or Back opens and closes it.
	const testOpen = $derived(page.url.searchParams.has('test') && Boolean(worker) && !offline);
	let testButton = $state<HTMLElement | null>(null);
	async function closeTest(then?: () => void) {
		await goto(resolve('/admin/workers/[workerId]', { workerId: id }), {
			replaceState: true,
			noScroll: true,
			keepFocus: true
		});
		(then ?? (() => testButton?.focus()))();
	}
	/** A-10 Change the model: the Stem model row, found by its own label. */
	const focusStemModel = () =>
		[...document.querySelectorAll<HTMLElement>('.setr')]
			.find((r) => r.textContent?.includes(j.stemModel.label))
			?.focus();

	let settings = $state<WorkerSettings | null>(null);
	let jobs = $state<AttemptRow[] | null>(null);
	let missing = $state(false);

	async function load() {
		const [st, jb] = await Promise.all([
			call<WorkerSettings>(`/api/admin/workers/${encodeURIComponent(id)}/settings`),
			call<{ items: AttemptRow[] }>(`/api/admin/workers/${encodeURIComponent(id)}/jobs?limit=10`)
		]);
		if (!st.ok && st.code === 'not_found') missing = true;
		if (st.ok) settings = st.data;
		jobs = jb.ok ? jb.data.items : [];
	}
	onMount(() => void load());

	// A fixture build's `?at=` / `?state=` box: the real core never saw these workers, so their settings are the fixture's
	// (the parity pairs, AT-11). Compiled out of every other build, as channel.ts's fixture import is.
	$effect(() => {
		if (!fixturesBuilt || !missing || !s.fixture || !worker || settings) return;
		const w0 = worker;
		void import('$lib/admin/fixtures').then(({ workerSettingsFixture }) => (settings = workerSettingsFixture(w0)));
	});

	// A-07's status words (§ Status words): Working is `ok`, a problem `warn`.
	const status = $derived.by((): { kind: StatusKind; text: string } | null => {
		if (!worker) return null;
		const ws = t.admin.workers.status;
		if (worker.status === 'problem') return { kind: 'warn', text: ws.missing };
		if (worker.status === 'offline') return { kind: 'off', text: ws.offline(agoText(worker.lastSeen, now)) };
		if (worker.status === 'working') return { kind: 'ok', text: ws.working };
		return { kind: 'ok', text: ws.idle };
	});
	// §3 sub = the machine string; cores, memory and the GPU are the Device row's and Machine's.
	const machine = $derived(worker?.machine.host ?? '');
	const changed = $derived(settings ? overrideCount(settings.overrides) : 0);
	const off = $derived(s.offReason);

	/** Turns `job` on or off; a failure throws, so the row rolls back (C-SET-01). */
	async function setDoes(job: JobType, on: boolean, undoable = true): Promise<void> {
		const res = await call<WorkerSettings>(`/api/admin/workers/${encodeURIComponent(id)}/settings`, {
			method: 'PUT',
			body: JSON.stringify({ does: { [job]: on } })
		});
		if (!res.ok) {
			toast.error(w.toast.failed, { duration: 4000 });
			throw new Error(res.code);
		}
		settings = res.data;
		if (!undoable) return;
		const noun = j.noun[job];
		const tail = !on && worker?.status === 'working' ? w.toast.finishesFirst : '';
		toast(on ? w.toast.takes(name, noun) : w.toast.noLonger(name, noun) + tail, {
			duration: UNDO_MS,
			action: { label: t.admin.library.undo, onClick: () => void setDoes(job, !on, false) }
		});
	}

	/** Every override as `{job}.{field}`, the keys `DELETE …/settings/{key}` takes. */
	const keysOf = (o: ModelOverrides) =>
		PROFILE_JOBS.flatMap((job) => Object.keys(o[job] ?? {}).map((f) => `${job}.${f}`));

	async function resetAll() {
		if (!settings) return;
		const saved = settings.overrides;
		for (const key of keysOf(saved)) {
			const res = await call<WorkerSettings>(
				`/api/admin/workers/${encodeURIComponent(id)}/settings/${encodeURIComponent(key)}`,
				{ method: 'DELETE' }
			);
			if (!res.ok) return void toast.error(w.toast.failed, { duration: 4000 });
			settings = res.data;
		}
		toast(w.toast.resetAll(name), {
			duration: UNDO_MS,
			action: {
				label: t.admin.library.undo,
				onClick: async () => {
					const res = await call<WorkerSettings>(`/api/admin/workers/${encodeURIComponent(id)}/settings`, {
						method: 'PUT',
						body: JSON.stringify(saved)
					});
					if (res.ok) settings = res.data;
				}
			}
		});
	}

	let renaming = $state(false);
	let draft = $state('');
	const draftOk = $derived(draft.trim().length > 0 && [...draft.trim()].length <= 24);
	const renameHelp = $derived(w.renameSheet.help(id));
	async function rename(to: string, undoable = true) {
		const before = name;
		const res = await call<{ name: string }>(`/api/admin/workers/${encodeURIComponent(id)}`, {
			method: 'PATCH',
			body: JSON.stringify({ name: to })
		});
		if (!res.ok) return void toast.error(w.toast.failed, { duration: 4000 });
		renamedTo = res.data.name;
		renaming = false;
		if (undoable)
			toast(w.toast.renamed(res.data.name), {
				duration: UNDO_MS,
				action: { label: t.admin.library.undo, onClick: () => void rename(before, false) }
			});
	}

	let forgetting = $state(false);
	async function forget() {
		const gone = name;
		const res = await call<{ undo: string; undoMs: number }>(`/api/admin/workers/${encodeURIComponent(id)}`, {
			method: 'DELETE'
		});
		forgetting = false;
		if (!res.ok) return void toast.error(w.toast.failed, { duration: 4000 });
		const { undo, undoMs } = res.data;
		await goto(resolve('/admin/workers'), { replaceState: true });
		toast(w.toast.forgotten(gone), {
			duration: undoMs,
			action: {
				label: t.admin.library.undo,
				onClick: () =>
					void call(`/api/admin/workers/${encodeURIComponent(id)}/restore`, {
						method: 'POST',
						body: JSON.stringify({ undo })
					})
			}
		});
	}

	const result: Record<AttemptRow['outcome'], StatusKind> = { ready: 'ok', failed: 'no', retried: 'warn' };

	// ── Part 2: the models, the slider, timing and the steppers (C-SET-01: saved on change, rolled back on a refusal) ──
	const eff = $derived(settings?.effective ?? null);
	const stems = $derived(stemOptions(settings?.catalogue ?? null));
	const stemLabel = (model: string) => stems.find((o) => o.model === model)?.label ?? model;
	const isOverride = (job: ProfileJob, field: string) => field in (settings?.overrides[job] ?? {});
	/** A catalogue list as picker options: only what is on the worker is pickable; with no catalogue (offline), the current
	 *  value alone, as the save is checked against its last hello anyway. */
	const modelChoices = (list: ModelInfo[] | undefined, current: string) =>
		(list?.length ? list : [{ id: current, label: current, downloaded: true, rank: 0 }]).map((m) => ({
			value: m.id,
			label: m.label,
			hint: m.downloaded ? undefined : j.notOnWorker,
			disabled: !m.downloaded
		}));

	/** PUT one group's fields; a refusal throws, so the row rolls back. `said` is the toast for the saved answer. */
	async function saveField(job: ProfileJob, patch: Record<string, unknown>, said: string, model?: string) {
		const res = await call<WorkerSettings>(`/api/admin/workers/${encodeURIComponent(id)}/settings`, {
			method: 'PUT',
			body: JSON.stringify({ [job]: patch })
		});
		if (!res.ok) {
			const why = res.code === 'model_missing' && model ? w.toast.loadFailed(name, model) : w.toast.failed;
			toast.error(why, { duration: 6000 });
			throw new Error(res.code);
		}
		settings = res.data;
		toast(said, { duration: 4000 });
	}
	/** A-08 §5 "Too big for the GPU": the confirm open now, and how it answers the pick waiting on it. */
	let memAsk = $state<{ need: number; have: number; answer: (yes: boolean) => void } | null>(null);
	const askMem = (need: number, have: number) =>
		new Promise<boolean>((answer) => (memAsk = { need, have, answer: (yes) => ((memAsk = null), answer(yes)) }));

	const pickStem = async (model: string) => {
		const o = stems.find((x) => x.model === model)!;
		const info = settings?.catalogue?.stems.find((m) => m.id === model);
		const big = worker ? tooBigFor(worker, info) : null;
		// Cancel throws, so the row goes back to the model it had.
		if (big && !(await askMem(big.need, big.have))) throw new Error('cancelled');
		return saveField('stems', { engine: o.engine, model: o.model }, w.toast.saved(name, o.label), o.label);
	};
	/** The sheet's "Reset to the default", when the worker overrides the field. */
	const resetIn = (job: ProfileJob, field: string, shown: (s: WorkerSettings) => string) =>
		isOverride(job, field) ? { label: j.resetDefault, onreset: () => void resetField(job, field, shown) } : undefined;
	const asrLabel = (id: string) => settings?.catalogue?.asr.find((m) => m.id === id)?.label ?? id;

	/** One line's Reset: `DELETE …/settings/{job}.{field}`. Undo puts the whole group back, since a Reset of
	 *  `stems.model` also drops a RoFormer engine that the model alone can't be saved without. */
	async function resetField(job: ProfileJob, field: string, shown: (s: WorkerSettings) => string) {
		const before = { ...(settings?.overrides[job] as Record<string, unknown> | undefined) };
		const key = encodeURIComponent(`${job}.${field}`);
		const res = await call<WorkerSettings>(`/api/admin/workers/${encodeURIComponent(id)}/settings/${key}`, {
			method: 'DELETE'
		});
		if (!res.ok) return void toast.error(w.toast.failed, { duration: 4000 });
		settings = res.data;
		toast(w.toast.reset(shown(res.data)), {
			duration: UNDO_MS,
			action: {
				label: t.admin.library.undo,
				onClick: () => void saveField(job, before, w.toast.savedPlain).catch(() => {})
			}
		});
	}
</script>

{#snippet line(job: ProfileJob, field: string, shown: (s: WorkerSettings) => string)}
	{#if isOverride(job, field)}
		<p class="line changed">
			{j.line.changed} ·
			<button type="button" class="reset" disabled={Boolean(off)} onclick={() => void resetField(job, field, shown)}
				>{j.line.reset}</button
			>
		</p>
	{:else}
		<p class="line">{j.line.default}</p>
	{/if}
{/snippet}

{#if s.ready && !worker}
	<AdminPage title={w.notFoundTitle} sub={w.notFound}>
		<p><Button variant="secondary" href={resolve('/admin/workers')}>{w.backToWorkers}</Button></p>
	</AdminPage>
{:else if worker}
	<AdminPage title={name} sub={machine} back={{ href: resolve('/admin/workers'), label: w.back }}>
		{#snippet headExtra()}
			<span class="mono"><Tag label={worker.id} /></span>
			{#if status}<StatusChip {...status} />{/if}
		{/snippet}

		{#if offline}
			<div class="banner" role="status">
				<Clock aria-hidden="true" />
				<div>
					<b>{w.offline.title(clockOf(worker.lastSeen), agoText(worker.lastSeen, now))}</b>
					<p>{w.offline.line}</p>
				</div>
			</div>
		{/if}

		<div class="actions">
			<Button
				bind:ref={testButton}
				href={offline ? undefined : `${here}?test`}
				disabled={offline || Boolean(off)}
				disabledReason={offline ? undefined : off}
				aria-describedby={offline ? 'w-test-note' : undefined}><Check aria-hidden="true" />{w.test}</Button
			>
			<Button
				variant="quiet"
				disabled={Boolean(off)}
				disabledReason={off}
				onclick={() => ((draft = name), (renaming = true))}>{w.rename}</Button
			>
			{#if changed > 0}
				<Button variant="quiet" disabled={Boolean(off)} disabledReason={off} onclick={() => void resetAll()}
					>{w.resetAll(changed)}</Button
				>
			{/if}
			{#if offline}
				<Button variant="danger" disabled={Boolean(off)} disabledReason={off} onclick={() => (forgetting = true)}
					>{w.forget}</Button
				>
			{/if}
		</div>
		<!-- §3: the offline note sits under the button row, not beside Test. -->
		{#if offline}<p class="note" id="w-test-note">{w.testOffline}</p>{/if}

		<div class="cols">
			<div class="cards">
				{#each JOBS as job (job)}
					<SettingsGroup title={j.card[job]}>
						{#if settings}
							{@const on = settings.does[job]}
							{@const last = lastOnlineFor(s.workerList, id, job)}
							<SettingsRow
								icon={JOB_ICON[job]}
								label={j.let[job]}
								helper={on ? j.on : j.off}
								disabledReason={off}
								control={{
									kind: 'toggle',
									checked: on,
									onchange: (v) => setDoes(job, v),
									...(last
										? {
												confirmOff: {
													title: w.lastOff.title,
													body: w.lastOff.body(name, t.admin.queue.jobs[job]),
													footnote: worker.status === 'working' ? w.lastOff.busy : undefined,
													confirmLabel: w.lastOff.yes,
													danger: true
												}
											}
										: {})
								}}
							/>
							{#if eff && job === 'fetch'}
								<SettingsRow
									label={j.source.label}
									helper={j.source.help}
									control={{ kind: 'info', value: j.source.value }}
								/>
								<SettingsRow
									label={j.atOnce.fetch}
									helper={j.atOnceHelp}
									disabledReason={off}
									control={{
										kind: 'stepper',
										value: Math.max(1, eff.fetch.concurrency),
										min: 1,
										max: 4,
										onchange: (n) => saveField('fetch', { concurrency: n }, w.toast.atOnce(name, j.restarts.fetch))
									}}
								/>
								{@render line('fetch', 'concurrency', (x) => String(x.effective.fetch.concurrency))}
							{:else if eff && job === 'stems'}
								<QualitySlider
									label={j.quality.label}
									help={j.quality.help}
									steps={[j.quality.faster, j.quality.balanced, j.quality.better]}
									value={stepOf(eff.stems.model)}
									model={stemLabel(eff.stems.model)}
									disabledReason={off}
									onchange={(step) => pickStem(STEM_STEPS[step]!.model)}
								/>
								<!-- Model missing (00-shell's `problem`): the row's helper says what that means, and the badge flags it. -->
								<ModelPicker
									label={j.stemModel.label}
									helper={missingModel(worker) ? j.missing : j.stemModel.builtin}
									badge={missingModel(worker)
										? t.admin.workers.badge.missing
										: slowOnCpu(worker, eff.stems.model)
											? j.slowCpu
											: undefined}
									badgeVariant={missingModel(worker) ? 'no' : 'warn'}
									value={eff.stems.model}
									options={stems.map((o) => ({
										value: o.model,
										label: o.label,
										hint: o.missing ? j.notOnWorker : undefined,
										disabled: o.missing
									}))}
									disabledReason={off}
									reset={resetIn('stems', 'model', (x) => stemLabel(x.effective.stems.model))}
									onchange={pickStem}
								/>
								{@render line('stems', 'model', (x) => stemLabel(x.effective.stems.model))}
								<SettingsRow
									label={j.atOnce.stems}
									helper={j.atOnceHelp}
									disabledReason={off}
									control={{
										kind: 'stepper',
										value: Math.max(1, eff.stems.concurrency),
										min: 1,
										max: 4,
										onchange: (n) => saveField('stems', { concurrency: n }, w.toast.atOnce(name, j.restarts.stems))
									}}
								/>
								{@render line('stems', 'concurrency', (x) => String(x.effective.stems.concurrency))}
								<SettingsRow
									label={j.device.label}
									helper={j.device.help}
									control={{
										kind: 'info',
										value:
											worker.device.kind === 'gpu'
												? j.device.gpu(worker.device.gpu ?? 'GPU')
												: j.device.cpu(worker.machine.cpus ?? 1)
									}}
								/>
							{:else if eff && job === 'align'}
								<SettingsRow
									label={j.sync.label}
									disabledReason={off}
									control={{
										kind: 'segmented',
										value: eff.align.mode,
										options: [
											{ value: 'word', label: j.sync.word },
											{ value: 'line', label: j.sync.line }
										],
										onchange: (v) => saveField('align', { mode: v }, w.toast.savedPlain)
									}}
								/>
								{@render line('align', 'mode', (x) => (x.effective.align.mode === 'word' ? j.sync.word : j.sync.line))}
								<ModelPicker
									label={j.aligner.label}
									helper={j.aligner.helpWorker}
									value={eff.align.aligner}
									options={modelChoices(settings.catalogue?.aligners, eff.align.aligner)}
									disabledReason={off}
									reset={resetIn('align', 'aligner', (x) => x.effective.align.aligner)}
									onchange={(v) => saveField('align', { aligner: v }, w.toast.saved(name, v), v)}
								/>
								{@render line('align', 'aligner', (x) => x.effective.align.aligner)}
								<QualitySlider
									label={j.asrQuality}
									help={j.asr.help}
									steps={ASR_STEPS.map((_, i) => stepWord(i, ASR_STEPS.length, j.quality))}
									value={ASR_STEPS.indexOf(eff.align.asrModel)}
									model={asrLabel(eff.align.asrModel)}
									disabledReason={off}
									onchange={(step) =>
										saveField(
											'align',
											{ asrModel: ASR_STEPS[step] },
											w.toast.saved(name, asrLabel(ASR_STEPS[step]!)),
											asrLabel(ASR_STEPS[step]!)
										)}
								/>
								<ModelPicker
									label={j.asr.label}
									helper={j.asr.help}
									badge={slowOnCpu(worker, eff.align.asrModel) ? j.slowCpu : undefined}
									badgeVariant="warn"
									value={eff.align.asrModel}
									options={modelChoices(settings.catalogue?.asr, eff.align.asrModel)}
									disabledReason={off}
									reset={resetIn('align', 'asrModel', (x) => x.effective.align.asrModel)}
									onchange={(v) => saveField('align', { asrModel: v }, w.toast.saved(name, v), v)}
								/>
								{@render line('align', 'asrModel', (x) => x.effective.align.asrModel)}
							{/if}
						{:else if !missing}
							<Skeleton class="h-12 w-full" />
						{/if}
					</SettingsGroup>
				{/each}
			</div>

			<div class="side">
				<section class="facts" aria-labelledby="w-machine">
					<h2 id="w-machine">{w.machine.title}</h2>
					<dl>
						<dt>{w.machine.device}</dt>
						<dd>
							{worker.device.kind === 'gpu'
								? w.machine.gpu(worker.device.gpu ?? 'GPU')
								: worker.machine.cpus
									? w.machine.cpus(worker.machine.cpus)
									: 'CPU'}
						</dd>
						<dt>{w.machine.gpuMem}</dt>
						<dd>{worker.device.gpuMemGb ? w.machine.gb(worker.device.gpuMemGb) : w.machine.none}</dd>
						<dt>{w.machine.cpu}</dt>
						<dd>{worker.machine.cpus ? w.machine.cores(worker.machine.cpus) : w.machine.none}</dd>
						<dt>{w.machine.mem}</dt>
						<dd>{worker.machine.memGb ? w.machine.gb(worker.machine.memGb) : w.machine.none}</dd>
						<dt>{w.machine.version}</dt>
						<dd class="mono">{worker.version || w.machine.none}</dd>
					</dl>
				</section>

				<section class="facts" aria-labelledby="w-jobs">
					<h2 id="w-jobs">{w.jobs.title}</h2>
					{#if jobs === null}
						{#each [0, 1, 2] as i (i)}<Skeleton class="h-10 w-full" />{/each}
					{:else if jobs.length === 0}
						<p class="dim">{w.jobs.none}</p>
					{:else}
						<ul class="jobs">
							{#each jobs as a (a.id)}
								<li>
									<span class="tx">
										<b>{a.title}</b>
										<small
											>{w.jobs.line(
												t.admin.workers.job[a.jobType],
												a.modelLabel ?? a.model ?? null,
												a.finishedAt ? agoText(a.finishedAt, now) : ''
											)}</small
										>
									</span>
									<span class="end">
										{#if a.tookSec !== null}<small>{w.jobs.took(a.tookSec)}</small>{/if}
										<StatusChip kind={result[a.outcome]} text={w.result[a.outcome]} />
									</span>
								</li>
							{/each}
						</ul>
					{/if}
				</section>
			</div>
		</div>
	</AdminPage>

	<TestSheet
		open={testOpen}
		workerId={id}
		name={name}
		does={worker.does}
		call={call}
		disabledReason={off}
		onclose={() => void closeTest()}
		onchangemodel={() => void closeTest(focusStemModel)}
	/>

	<ResponsiveSheet open={renaming} title={w.renameSheet.title(name)} onclose={() => (renaming = false)}>
		<form
			class="rename"
			onsubmit={(e) => {
				e.preventDefault();
				if (draftOk) void rename(draft.trim());
			}}
		>
			<label for="w-name">{w.renameSheet.label}</label>
			<Input id="w-name" bind:value={draft} maxlength={24} required aria-describedby="w-name-help" />
			<p id="w-name-help" class="dim">{renameHelp[0]}<code>{renameHelp[1]}</code>{renameHelp[2]}</p>
			<Button type="submit" disabled={!draftOk}>{w.renameSheet.save}</Button>
		</form>
	</ResponsiveSheet>

	<Confirm
		open={memAsk !== null}
		title={memAsk ? j.memWarn(memAsk.need, memAsk.have) : ''}
		body={j.memWarnBody}
		confirmLabel={j.useAnyway}
		onconfirm={async () => memAsk?.answer(true)}
		oncancel={() => memAsk?.answer(false)}
	/>

	<Confirm
		open={forgetting}
		title={w.forgetConfirm.title(name)}
		body={w.forgetConfirm.body}
		confirmLabel={w.forgetConfirm.yes}
		danger
		onconfirm={forget}
		oncancel={() => (forgetting = false)}
	/>
{/if}

<style>
	/* §3: the id is a mono tag. */
	.mono :global(.tag) {
		font-family: var(--enc-font-family-mono);
	}
	.note {
		margin: 0;
		color: var(--enc-color-text-secondary);
		font-size: var(--enc-font-size-phone-small);
	}
	.banner {
		display: flex;
		gap: var(--enc-space-sm);
		padding: var(--enc-space-md);
		border: var(--enc-border-line) solid var(--enc-color-status-warn-fg);
		border-radius: var(--enc-radius-row);
		background: var(--enc-color-status-warn-plate);
	}
	.banner :global(svg) {
		flex: none;
		width: var(--enc-size-icon-sm);
		height: var(--enc-size-icon-sm);
		color: var(--enc-color-status-warn-fg);
	}
	.banner p {
		margin: var(--enc-space-3xs) 0 0;
		font-size: var(--enc-font-size-phone-small);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--enc-space-xs);
	}
	.cols,
	.cards,
	.side {
		display: grid;
		gap: var(--enc-space-lg);
		min-width: 0;
	}
	@media (width >= 80em) {
		.cols {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			align-items: start;
		}
	}
	.facts {
		display: grid;
		gap: var(--enc-space-sm);
		padding: var(--enc-space-base);
		border-radius: var(--enc-radius-md);
		background: var(--enc-color-surface-base);
		border: var(--enc-border-hairline) solid var(--enc-color-border-subtle);
	}
	.facts h2 {
		margin: 0;
		font-size: var(--enc-font-size-phone-label);
		font-weight: var(--enc-font-weight-bold);
		color: var(--enc-color-text-secondary);
	}
	dl {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: var(--enc-space-2xs) var(--enc-space-md);
		margin: 0;
	}
	dt {
		color: var(--enc-color-text-secondary);
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.mono,
	code {
		font-family: var(--enc-font-family-mono);
	}
	.jobs {
		display: grid;
		gap: var(--enc-space-xs);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.jobs li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--enc-space-xs);
	}
	.tx {
		display: grid;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.end {
		display: flex;
		align-items: center;
		gap: var(--enc-space-xs);
	}
	small,
	.dim {
		color: var(--enc-color-text-secondary);
		font-size: var(--enc-font-size-phone-small);
	}
	.rename {
		display: grid;
		gap: var(--enc-space-sm);
	}
	/* Each overridable row's state: "Default" dim, or the info "Changed from default · Reset". */
	.line {
		margin: 0 0 var(--enc-space-xs);
		padding: 0 var(--enc-space-base);
		color: var(--enc-color-text-secondary);
		font-size: var(--enc-font-size-phone-small);
	}
	.line.changed {
		color: var(--enc-color-status-info-fg);
	}
	.reset {
		min-height: var(--enc-size-tap-min);
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-weight: var(--enc-font-weight-semibold);
		text-decoration: underline;
		cursor: pointer;
	}
</style>
