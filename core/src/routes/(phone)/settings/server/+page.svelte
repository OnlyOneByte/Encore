<!-- THE MACHINE SCOPE: model weights, binaries, credentials and hardware capability — everything whose cost is paid
	once per server and felt in every room on it. Its one door is the link at the foot of the room scope; the room's
	Quality cap, in the Sound section there, is capped by these defaults. docs/FRONTEND.md#settings -->
<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { untrack } from 'svelte';
	import Icon from '$lib/ui/Icon.svelte';
	import InfoTip from '$lib/ui/InfoTip.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { resolve } from '$app/paths';
	import SettingsScope from '$lib/ui/SettingsScope.svelte';
	import SelectField from '$lib/ui/SelectField.svelte';
	import { SETTINGS_SCOPES } from '$lib/settings-scopes';
	import { isUnreachableJoinOrigin } from '$lib/tv/screen';
	import { UNREACHABLE_JOIN, joinAddressLabel } from '$lib/tv/join-address';
	import { createSettingsWrites } from '$lib/settings-writes.svelte';
	import { Input } from '$lib/components/ui/input';
	import { NativeSelect } from '$lib/components/ui/native-select';
	import { Switch } from '$lib/components/ui/switch';
	import FieldSlider from '$lib/ui/FieldSlider.svelte';
	import * as Field from '$lib/components/ui/field';
	import * as Collapsible from '$lib/components/ui/collapsible';
	import type { OfferedModel } from '$lib/contract';
	import {
		SEPARATOR_ENGINES,
		ASR_MODELS,
		// Every id-to-record lookup goes through these accessors, never a hand-rolled `.find`, so the registry owns the shape.
		getAsrModel,
		getEngine,
		SYNC_MODES,
		qualityRank,
		normalizeJoinOrigin,
		PROCESSES_UNCAPPED,
		MAX_PROCESSES_PER_SINGER_CEILING,
		FETCHERS,
		type EffectiveSettings,
		processSettingsOf,
		type FetcherId,
		type ProcessSettings,
		type SeparatorEngineId
	} from '$lib/contract';
	import { legacyProfilePatch } from '$lib/ws/legacy-adapter';

	interface Props {
		data: {
			settings: EffectiveSettings;
			/** What an empty join address resolves to — env var, else the address this page was opened at
			 *  (its home-network address when that is loopback). */
			joinOriginFallback: string;
			/** This box's home-network addresses, best first. Absent on an older server. */
			joinCandidates?: string[];
			/** Whether this phone reached the server over https. Only the server can answer this. */
			requestIsHttps: boolean;
			/**
			 * Separation models the CONNECTED WORKERS reported they can run, best upstream score first.
			 *
			 * Absent on an older server and empty until a worker's `worker:catalogue` frame lands, so every
			 * reader must fall back to the built-in engine lists rather than showing an empty picker.
			 */
			offeredModels?: OfferedModel[];
			/** Null for the host; anyone else reads this scope without moving it. */
			locked: { hostLink: string } | null;
		};
	}
	let { data }: Props = $props();

	/* The optimistic write and its per-field rollback live in $lib/settings-writes.svelte.ts, because the room scope
	   performs the same one. `settings` is aliased so every control below reads the name it always read. */
	const writes = createSettingsWrites(() => data.settings);
	const { onglobal, liveGlobal, onprofile } = writes;
	const settings = $derived(writes.settings);
	// shim: legacy-adapter — the model settings are the model profile's (D-15), read and written here by today's flat
	// names. The A-09 switch PR deletes this page.
	const proc = $derived(processSettingsOf(settings.profile));
	const onmodel = (body: Partial<ProcessSettings>) => onprofile(legacyProfilePatch(body));

	// PROCESSES_UNCAPPED is 0, and a bare 0 beside this label reads as a missing value — say it in words.
	const processCapLabel = $derived(
		settings.global.maxProcessesPerSinger === PROCESSES_UNCAPPED
			? 'no limit'
			: String(settings.global.maxProcessesPerSinger)
	);

	let advancedOpen = $state(false);

	// Upgrade-only engines are excluded: offering one here lets a singer pick what the server rejects.
	const liveEngines = SEPARATOR_ENGINES.filter((e) => e.liveSelectable);

	/* Models the CONNECTED WORKERS reported, newest catalogue first. Empty until a worker sends its
	   `worker:catalogue` frame (a few seconds after it joins) and on a fleet with no zoo installed — in which
	   case the pickers below show exactly what they always did.

	   This is the fix for a list that was compiled here by hand: it offered `instrumental_becruily` and two
	   ensemble models that no worker could run, so choosing one queued a job forever. A worker is the only
	   thing that knows what it can run. */
	const offered = $derived(data.offeredModels ?? []);
	/* Labelled with the architecture and the UPSTREAM score — never "measured", because it is not ours; see
	   SeparatorOffer. `⚠` marks a model only one worker has, since picking it pins every such job to that box. */
	const offeredOptions = $derived(
		offered.map((m) => {
			const sdr =
				typeof m.upstreamInstrumentalSdr === 'number' ? ` · ${m.upstreamInstrumentalSdr.toFixed(1)} dB upstream` : '';
			const lone = m.workerCount === 1 && (data.offeredModels ?? []).length > 0 ? ' ⚠ 1 worker' : '';
			return { id: m.token, label: `${m.label} [${m.architecture}]${sdr}${lone}` };
		})
	);
	const liveModels = $derived(getEngine(proc.defaultEngine)?.models ?? []);
	const upgradeModels = $derived(getEngine(proc.upgradeEngine)?.models ?? []);
	/* Built-in checkpoints first, then everything the fleet reported. Concatenated rather than replaced: the
	   built-ins route on their engine capability and keep working even with no catalogue at all. */
	const liveModelChoices = $derived([...liveModels, ...offeredOptions]);
	const upgradeModelChoices = $derived([...upgradeModels, ...offeredOptions]);

	// A slow engine on the LIVE path is the footgun worth naming in the UI: ~44min per song on CPU against ~50s.
	const liveSlow = $derived(getEngine(proc.defaultEngine)?.speed === 'slow');

	// `local` names one media's already-present bytes, not a default a room could pick.
	const defaultFetchers = FETCHERS.filter((f) => f.id !== 'local');

	// Same footgun as a slow splitter: the one lever on wrong words is also the one that turns a two-minute process
	// into a long wait on a CPU box.
	const asrSlow = $derived(['slow', 'slowest'].includes(getAsrModel(proc.asrModel)?.speed ?? ''));

	// An "upgrade" that is not better never runs, so say so rather than let the toggle look active.
	const upgradeIsBetter = $derived(
		qualityRank(proc.upgradeEngine, proc.upgradeModel) > qualityRank(proc.defaultEngine, proc.defaultModel)
	);

	/* Switching engine MUST also move the model, or the server normalizes the invalid pair back and the choice reads as
	   not having stuck. One function for both slots, so the pairing cannot hold on one and be forgotten on the other. */
	function pickEngine(slot: 'default' | 'upgrade', id: string) {
		const engine = getEngine(id);
		if (!engine) return;
		const engineId = id as SeparatorEngineId;
		const modelId = engine.models[0]!.id;
		onmodel(
			slot === 'default'
				? { defaultEngine: engineId, defaultModel: modelId }
				: { upgradeEngine: engineId, upgradeModel: modelId }
		);
	}

	// The one free-text setting, so it needs a draft: `http` is not yet a valid origin, and a normalizer running per
	// keystroke fights the typist.
	let joinDraft = $state(untrack(() => data.settings.global.joinOrigin));
	let joinError = $state('');
	// Re-adopt ONLY when the persisted value moves: a plain effect mirroring `settings` also fires when an unrelated
	// field is patched, and would discard whatever is half-typed here.
	let syncedJoin = untrack(() => data.settings.global.joinOrigin);
	$effect(() => {
		const stored = settings.global.joinOrigin;
		if (stored !== syncedJoin) {
			syncedJoin = stored;
			joinDraft = stored;
		}
	});

	// An https address on a plain-http party makes the QR unopenable from the LAN. The reverse still opens.
	let joinSchemeMismatch = $derived(settings.global.joinOrigin.startsWith('https://') && !data.requestIsHttps);
	// The address IN EFFECT, by the TV's own test, so this page says what the TV's empty-room screens say. The stage
	// never shows it, so for a party that starts with a song queued this line is where the host learns it.
	// shortcut: an empty setting resolves against THIS page's host, so a phone on the LAN reads reachable while a TV
	// opened at localhost does not; upgrade if hosts report the TV warning with no line here.
	const joinUnreachable = $derived(isUnreachableJoinOrigin(settings.global.joinOrigin || data.joinOriginFallback));

	function commitJoinOrigin() {
		const normalized = normalizeJoinOrigin(joinDraft);
		if (normalized === null) {
			// Refused locally rather than sent: the server would normalize it back with no reason given.
			joinError = 'Not an address a phone can open. Include http:// or https://, e.g. http://192.168.1.20:3000.';
			return;
		}
		joinError = '';
		// Show what will actually be stored — a pasted `/tv` or trailing slash is dropped.
		joinDraft = normalized;
		syncedJoin = normalized;
		if (normalized === settings.global.joinOrigin) return;
		onglobal({ joinOrigin: normalized });
	}

	// The stored address is not offered again: a "Use" that changes nothing is a dead tap.
	const joinChoices = $derived((data.joinCandidates ?? []).filter((c) => c !== settings.global.joinOrigin));
	function useJoinOrigin(origin: string) {
		joinDraft = origin;
		commitJoinOrigin();
	}
</script>

<!-- Back to the room scope, which holds this page's one door. -->
<SettingsScope
	scope={SETTINGS_SCOPES.server}
	back={{ href: SETTINGS_SCOPES.room.href, label: 'Back' }}
	failed={writes.failed}
	locked={data.locked}
>
	<!-- FLAT SECTIONS (#1159), drawn by the shell's row rules, as on the party scope. A picker row wraps its select
		onto its own line when a long value does not fit beside the name, so no label is cut. -->
	<section class="settings-section" id="karaoke" aria-labelledby="karaoke-h">
		<h2 class="grouphead" id="karaoke-h">Making karaoke</h2>
		<div class="rows">
			<div class="pick">
				<SelectField
					id="engine"
					label="Stem splitter"
					value={proc.defaultEngine}
					options={liveEngines}
					pick={(v) => pickEngine('default', v)}
				/>
			</div>

			<div class="pick">
				<SelectField
					id="model"
					label="Model"
					value={proc.defaultModel}
					options={liveModelChoices}
					pick={(v) => onmodel({ defaultModel: v })}
				/>
				{#if liveSlow}<Badge variant="warn">Slow on CPU</Badge>{/if}
			</div>

			<div class="pick">
				<SelectField
					id="fetcher"
					label="Audio source"
					value={proc.defaultFetcher}
					options={defaultFetchers}
					pick={(v) => onmodel({ defaultFetcher: v as FetcherId })}
				/>
			</div>

			<!-- A slider, not a number field: the range is short and bounded at both ends, and a text field would invite the
					3000 that `normalizeMaxProcesses` exists to refuse. -->
			<div class="stack">
				<Field.Label for="max-processes">
					<!-- The hidden colon keeps a screen reader from running the name into its value ("at once 3"). -->
					<span>Songs one singer can make at once</span><span class="vh">: </span><span class="value"
						>{processCapLabel}</span
					>
				</Field.Label>
				<FieldSlider
					id="max-processes"
					label="Songs one singer can make at once"
					type="single"
					min={PROCESSES_UNCAPPED}
					max={MAX_PROCESSES_PER_SINGER_CEILING}
					step={1}
					value={settings.global.maxProcessesPerSinger}
					onValueChange={(v) => liveGlobal('maxProcessesPerSinger', v)}
					onValueCommit={(v) => onglobal({ maxProcessesPerSinger: v })}
				/>
				<InfoTip
					text="A guest can start this many karaoke jobs at a time, and a finished song frees its slot. Each is a 1–2 minute job for your workers."
				/>
			</div>
		</div>
	</section>

	<section class="settings-section" id="lyrics-engine" aria-labelledby="lyrics-engine-h">
		<h2 class="grouphead" id="lyrics-engine-h">Lyrics engine</h2>
		<div class="rows">
			<div class="pick">
				<Field.Label for="asr-model">Lyrics reader</Field.Label>
				<NativeSelect
					id="asr-model"
					value={proc.asrModel}
					onchange={(e) => onmodel({ asrModel: e.currentTarget.value as ProcessSettings['asrModel'] })}
				>
					{#each ASR_MODELS as model (model.id)}
						<option value={model.id}>{model.label} · {model.params}</option>
					{/each}
				</NativeSelect>
				{#if asrSlow}<Badge variant="warn">Slow on CPU</Badge>{/if}
			</div>

			<div class="pick">
				<SelectField
					id="sync-mode"
					label="Lyric timing"
					value={proc.syncMode}
					options={SYNC_MODES}
					pick={(v) => onmodel({ syncMode: v as ProcessSettings['syncMode'] })}
				/>
			</div>
		</div>
	</section>

	<section class="settings-section" id="joining" aria-labelledby="joining-h">
		<h2 class="grouphead" id="joining-h">Joining</h2>
		<div class="rows">
			{#if joinChoices.length}
				<div class="choices">
					{#each joinChoices as origin (origin)}
						<Button variant="outline" size="tap" onclick={() => useJoinOrigin(origin)}
							>Use {joinAddressLabel(origin)}</Button
						>
					{/each}
				</div>
			{/if}
			<div class="stack">
				<Field.Label for="join-origin">Join address</Field.Label>
				<Input
					id="join-origin"
					variant="mono"
					type="text"
					inputmode="url"
					autocomplete="off"
					spellcheck="false"
					placeholder={data.joinOriginFallback}
					aria-invalid={joinError ? 'true' : undefined}
					bind:value={joinDraft}
					onchange={commitJoinOrigin}
				/>
				{#if joinError}<p class="err" role="alert">{joinError}</p>{/if}
				{#if joinUnreachable}
					<p class="warn">{UNREACHABLE_JOIN}</p>
				{/if}
				{#if joinSchemeMismatch}
					<p class="warn">This party runs over plain http — phones cannot open an https address.</p>
				{/if}
			</div>
		</div>
	</section>

	<!-- The disclosure stays: the upgrade chain is the rarest thing on the rarest scope. Its content is a plain <div>,
		so the UA's `[hidden] { display: none }` closes it; nothing on it sets a `display` that would out-rank that. -->
	<section class="settings-section" id="reprocessing" aria-labelledby="reprocessing-h">
		<h2 class="grouphead" id="reprocessing-h">Re-processing</h2>
		<!-- Collapsible owns aria-expanded, aria-controls and the toggle; the <button> stays here through the `child`
				snippet so this file's scoped CSS can reach it. -->
		<Collapsible.Root class="rows" bind:open={advancedOpen}>
			<Collapsible.Trigger>
				{#snippet child({ props })}
					<!-- In a row of its own, so the row's padding never reaches the button's. -->
					<div>
						<Button variant="ghost" size="block" {...props}>
							<Icon name={advancedOpen ? 'chevron-down' : 'chevron-right'} />
							Advanced
							<span class="disclose-now">
								{proc.enqueueUpgrade ? 'Auto-upgrade on' : 'Auto-upgrade off'}
							</span>
						</Button>
					</div>
				{/snippet}
			</Collapsible.Trigger>

			<Collapsible.Content>
				{#snippet child({ props })}
					<!-- NO `id` here. bits-ui's Collapsible.Content defaults `id = createId(uid)` and passes it
							 through `{...props}`, which spreads AFTER any literal and wins — so an `id` written here is
							 silently dropped. Do not "fix" that by moving the literal after the spread either: the
							 Trigger's `aria-controls` names bits-ui's generated id, so overriding it would point the
							 control at an element that no longer carries that id. -->
					<div class="rows" {...props}>
						<label class="check" for="enqueue-upgrade">
							Auto-upgrade
							<Switch
								id="enqueue-upgrade"
								aria-describedby="enqueue-upgrade-d"
								checked={proc.enqueueUpgrade}
								onCheckedChange={(v) => onmodel({ enqueueUpgrade: v })}
							/>
						</label>
						<p class="vh" id="enqueue-upgrade-d">Re-process at higher quality, from the saved audio</p>

						<div class="pick">
							<SelectField
								id="upgrade-engine"
								label="Upgrade splitter"
								value={proc.upgradeEngine}
								options={SEPARATOR_ENGINES}
								pick={(v) => pickEngine('upgrade', v)}
							/>
						</div>

						<div class="pick">
							<SelectField
								id="upgrade-model"
								label="Upgrade model"
								value={proc.upgradeModel}
								options={upgradeModelChoices}
								pick={(v) => onmodel({ upgradeModel: v })}
							/>
							{#if proc.enqueueUpgrade && !upgradeIsBetter}
								<Badge variant="warn" aria-label="No effect: not better than the stem splitter above">No effect</Badge>
							{/if}
						</div>
					</div>
				{/snippet}
			</Collapsible.Content>
		</Collapsible.Root>
	</section>

	<!-- Outside the inert panel, as on the other scopes (#1586). -->
	{#snippet doors()}
		<div class="rows">
			<a class="door" href={resolve('/admin/metrics')}>
				<Icon name="clock" /><span>Processing stats</span><Icon name="chevron-right" />
			</a>
			<!-- Host only, as /admin is: songs and accounts (#1653). -->
			{#if !data.locked}
				<a class="door" href={resolve('/admin')}>
					<Icon name="gear" /><span>Server admin</span><Icon name="chevron-right" />
				</a>
			{/if}
		</div>
	{/snippet}
</SettingsScope>

<style>
	/* The row shapes, `.warn` and `.value` are the shell's (`SettingsScope.svelte`).
	   --danger-ink, because --warn is the advisory tone (the join warnings below, the Slow on CPU badges): a rejected
	   join address painted amber could not be told from a hint. It is the ink the rest of the app spends on a failure. */
	.err {
		margin: var(--space-xs) 0 0;
		font-size: var(--ph-text-xs);
		color: var(--danger-ink);
	}

	/* The one-tap join addresses, above the field they fill. Wraps, so two long IPs fold at 320px. */
	.choices {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-xs);
	}
	/* States what is behind the door, so it does not have to be opened to be read. */
	.disclose-now {
		margin-left: auto;
		font-size: var(--ph-text-xs);
		font-weight: 600;
		color: var(--ink-dim);
	}
</style>
