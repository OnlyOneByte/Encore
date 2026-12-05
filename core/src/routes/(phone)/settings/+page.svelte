<!-- THE ROOM SCOPE. `/settings` IS this scope rather than an index over the three: the gear in the Sing tab's topbar
	is the one door a host taps mid-party, and an index would spend a tap teaching a model that each destination's own
	heading states on arrival. Everything here is written to `room_settings` and reaches everyone in this room.
	docs/FRONTEND.md#settings -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '$lib/ui/Icon.svelte';
	import SettingsScope from '$lib/ui/SettingsScope.svelte';
	import SelectField from '$lib/ui/SelectField.svelte';
	import { SETTINGS_SCOPES } from '$lib/settings-scopes';
	import { createSettingsWrites } from '$lib/settings-writes.svelte';
	import { NativeSelect } from '$lib/components/ui/native-select';
	import { Switch } from '$lib/components/ui/switch';
	import FieldSlider from '$lib/ui/FieldSlider.svelte';
	import * as Field from '$lib/components/ui/field';
	import * as Collapsible from '$lib/components/ui/collapsible';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import SettingsMark from '$lib/ui/SettingsMark.svelte';
	import {
		SEPARATOR_ENGINES,
		TV_PROGRESS_STYLES,
		LYRICS_BALL_STYLES,
		LYRICS_HIGHLIGHTS,
		LYRICS_FONTS,
		LYRICS_CASES,
		MAX_LYRICS_LEAD_MS,
		MAX_LYRICS_SCALE_PCT,
		MAX_LYRICS_LINES_BEFORE,
		MAX_LYRICS_LINES_AFTER,
		qualityRank,
		resolveLyricsPresentation,
		MIN_SONG_INTRO_MS,
		MAX_SONG_INTRO_MS,
		SONG_INTRO_STEP_MS,
		QUEUE_ORDERS,
		type EffectiveSettings,
		type LyricsBallStyleId,
		type LyricsCaseId,
		type LyricsFontId,
		type LyricsHighlightId,
		type TvProgressStyle,
		type WhoCanSkip
	} from '$lib/contract';
	import { behindLabel } from '$lib/backdrop-choices';

	// shim: legacy-adapter. The size slider keeps today's 100 % floor; D-44's `big` (80 %) is C-04's to write.
	const OLD_MIN_LYRICS_SCALE_PCT = 100;

	const WHO_CAN_SKIP: [WhoCanSkip, string][] = [
		['everyone', 'Everyone'],
		['singer', 'The singer']
	];

	interface Props {
		data: {
			settings: EffectiveSettings;
			/** The Party changes this scope; only the host changes its one Server control, the quality ceiling. */
			host: boolean;
			/** Ready for tonight's count: green rows, red rows, all rows. */
			ready: { green: number; red: number; total: number };
		};
	}
	let { data }: Props = $props();

	/* The optimistic write and its per-field rollback live in $lib/settings-writes.svelte.ts, because the machine scope
	   performs the same one. `settings` is aliased so every control below reads the name it always read. */
	const writes = createSettingsWrites(() => data.settings);
	const { onroom, liveRoom, onprofile } = writes;
	const settings = $derived(writes.settings);

	// Minutes read badly past an hour ("120 minutes"), and 0 is a sentinel here.
	const graceLabel = $derived.by(() => {
		const minutes = settings.room.presenceGraceMinutes;
		if (minutes === 0) return 'no grace';
		if (minutes < 60) return `${minutes} min`;
		const hours = Math.floor(minutes / 60);
		const rest = minutes % 60;
		return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
	});

	// Upgrade-only engines are excluded: offering one here lets a singer pick what the server rejects.
	const liveEngines = SEPARATOR_ENGINES.filter((e) => e.liveSelectable);

	/* Built from the same registry and `qualityRank` that `resolveProcessSeparator` reads, so every offered ceiling is
	   one the resolver can honour. Sorted low→high because the cap is downward-only, and rank 0 is excluded: an unranked
	   model never wins, so offering it names a floor nothing sits at. */
	const qualityCeilings = liveEngines
		.flatMap((engine) =>
			engine.models.map((model) => ({
				rank: qualityRank(engine.id, model.id),
				label: `${engine.label} · ${model.label}`
			}))
		)
		.filter((c) => c.rank > 0)
		.sort((a, b) => a.rank - b.rank);

	/* A cap at or above the default changes nothing, and the copy must say so rather than imply it raised quality. The
	   default it is compared against is a MACHINE setting — it is the one room control whose meaning is relative to
	   one on another page, so this line is where that relation is read. */
	// shim: legacy-adapter — the ceiling and the default are the model profile's now (D-15, D-31), written through
	// `PUT /api/admin/profile`. The A-09 switch PR moves this control there.
	const defaultRank = $derived(qualityRank(settings.profile.stems.engine, settings.profile.stems.model));
	const capAboveDefault = $derived(
		settings.profile.maxQualityRank !== null && settings.profile.maxQualityRank >= defaultRank
	);

	/* Line-only timing (#1468): the word choices are greyed out under a "Line timing only" badge. Read off the SAME
	   resolver the TV asks, with a probe value that needs words, so this page cannot disagree with the screen. */
	const lineOnly = $derived(
		resolveLyricsPresentation({ ...settings, room: { ...settings.room, lyricsHighlight: 'word' } }).clamped
	);
	const highlights = $derived(LYRICS_HIGHLIGHTS.map((h) => ({ ...h, disabled: lineOnly && h.granularity === 'word' })));
	const balls = $derived(LYRICS_BALL_STYLES.map((b) => ({ ...b, disabled: lineOnly && b.needsWords })));
	// Each picker shows what the TV draws, never a greyed-out choice it cannot honour.
	const shown = $derived(resolveLyricsPresentation(settings));
	let fineTuneOpen = $state(false);
</script>

<!-- Back to the Sing tab, which holds this scope's one door: the gear in its topbar. -->
<SettingsScope scope={SETTINGS_SCOPES.room} back={{ href: '/', label: 'Back' }} failed={writes.failed}>
	<!-- FLAT SECTIONS ON THE GROUND (#1159, option A), drawn by the shell's row rules. Level 2 because PageHeader owns
		the single h1. -->
	<!-- FIRST (proposal 39): the one check before guests arrive, so it is this screen's one lit surface, drawn in the
		idle Spotlight look. A link, so it cannot be a <Spotlight> section. -->
	{#if data.ready}
		{@const { green, total, red } = data.ready}
		<!-- A checklist mark and a count badge (#1468): green rows of all, red if any row is, amber until all are green. -->
		<a class="ready spot" href={resolve('/settings/ready')}>
			<span><SettingsMark name="checks" /><strong>Ready for tonight</strong></span>
			<span>
				<Badge variant={red > 0 ? 'bad' : green < total ? 'warn' : 'ok'}
					>{#if green === total}<Icon name="check" />{/if}<span aria-hidden="true">{green}/{total}</span><span
						class="vh">, {green} of {total} ready</span
					></Badge
				>
				<Icon name="chevron-right" />
			</span>
		</a>
	{/if}

	<section class="settings-section" id="rotation" aria-labelledby="rotation-h">
		<h2 class="grouphead" id="rotation-h">Turns</h2>
		<div class="rows">
			<!-- FIRST, because this is the one room setting changed mid-song: four code sites say so, `queue-order.ts`'s
				"safe to select mid-party" among them. -->
			<div class="pick">
				<!-- shim: legacy-adapter. D-43 makes the order read-only (OD-07, fair), so only the room's own is offered. -->
				<SelectField
					id="queue-order"
					label="Who sings next"
					value={settings.room.queueOrder}
					options={QUEUE_ORDERS.map((o) => ({ ...o, disabled: o.id !== settings.room.queueOrder }))}
					pick={() => {}}
				/>
			</div>

			<!-- Two chips, not a select: the choice is two words (#1571). -->
			<div class="check pick" role="group" aria-labelledby="who-can-skip">
				<span id="who-can-skip">Who can&nbsp;skip</span>
				<span class="chips">
					{#each WHO_CAN_SKIP as [value, word] (value)}
						<Button
							variant="secondary"
							size="tap"
							data-chip
							aria-pressed={settings.room.whoCanSkip === value}
							onclick={() => onroom({ whoCanSkip: value })}>{word}</Button
						>
					{/each}
				</span>
			</div>

			<div class="stack">
				<Field.Label for="presence-grace">
					<span>Skip a quiet phone after</span><span class="value">{graceLabel}</span>
				</Field.Label>
				<!-- shim: legacy-adapter. D-43 takes 1–240 minutes, so every position here is one PUT accepts. -->
				<FieldSlider
					id="presence-grace"
					label="Skip a quiet phone after"
					type="single"
					min={5}
					max={240}
					step={5}
					value={settings.room.presenceGraceMinutes}
					onValueChange={(v) => liveRoom('presenceGraceMinutes', v)}
					onValueCommit={(v) => onroom({ presenceGraceMinutes: v })}
				/>
			</div>
		</div>
	</section>

	<!-- SECOND, up from last on the old Party panel, and the reason is a documented label collision rather than taste:
		`GuidingTrack.svelte` records that this room DEFAULT and /queue's per-turn override wear the same label in the
		same register, so it is the control most likely to be mis-scoped — and it was the deepest control on the
		deepest panel, 1025.8px of scrolling from the top. It is on the first screen now. -->
	<section class="settings-section" id="sound" aria-labelledby="sound-h">
		<h2 class="grouphead" id="sound-h">Sound</h2>
		<div class="rows">
			<div class="stack">
				<Field.Label for="guide-default">
					<span>Guide</span><span class="value">{Math.round(settings.room.guideLevelDefault * 100)}%</span>
				</Field.Label>
				<FieldSlider
					id="guide-default"
					label="Default guide level for the room"
					type="single"
					min={0}
					max={100}
					step={1}
					value={Math.round(settings.room.guideLevelDefault * 100)}
					onValueChange={(v) => liveRoom('guideLevelDefault', v / 100)}
					onValueCommit={(v) => onroom({ guideLevelDefault: v / 100 })}
				/>
			</div>

			<label class="check" for="loudness-norm">
				Match song loudness
				<Switch
					id="loudness-norm"
					checked={settings.room.loudnessNormalization}
					onCheckedChange={(v) => onroom({ loudnessNormalization: v })}
				/>
			</label>

			<!-- LAST IN SOUND, because it is how the music is made, not how loud: two sections cannot both be "Sound".
				`capAboveDefault`'s line below carries the cross-scope relation to the machine scope. -->
			<!-- Processing, so the Server side of the split: locked, with the lock the Server door wears, for anyone but
				the host. -->
			<div class="pick">
				<Field.Label for="quality-ceiling"
					><span style:display="inline-flex" style:align-items="center" style:gap="var(--step-4)"
						>{#if !data.host}<Icon name="lock" /><span class="vh">Host only: </span>{/if}<span>Quality</span></span
					></Field.Label
				>
				{#if capAboveDefault}
					<Badge variant="warn"
						><span aria-hidden="true">No effect</span><span class="vh"
							>At or above the server default, so it changes nothing.</span
						></Badge
					>
				{/if}
				<!-- The option VALUE is a `qualityRank`, and the empty option is null = no cap. -->
				<NativeSelect
					id="quality-ceiling"
					disabled={!data.host}
					value={settings.profile.maxQualityRank ?? ''}
					onchange={(e) =>
						onprofile({
							maxQualityRank: e.currentTarget.value === '' ? null : Number(e.currentTarget.value)
						})}
				>
					<option value="">Best available</option>
					{#each qualityCeilings as c (c.rank)}
						<option value={c.rank}>Up to {c.label}</option>
					{/each}
				</NativeSelect>
			</div>
		</div>
	</section>

	<section class="settings-section" id="tv" aria-labelledby="tv-h">
		<h2 class="grouphead" id="tv-h">The TV</h2>
		<div class="rows">
			<!-- Its own page (proposal 31), now D-44's three choices until C-05 replaces it. -->
			<a class="door" href={resolve('/settings/behind')}>
				<Icon name="sparkle" /><span>Behind the lyrics</span><span class="value"
					>{behindLabel(settings.room.tvBehind)}</span
				><Icon name="chevron-right" />
			</a>

			<div class="pick">
				<SelectField
					id="tv-progress"
					label="Song progress"
					value={settings.room.tvProgressStyle}
					options={TV_PROGRESS_STYLES}
					pick={(v) => onroom({ tvProgressStyle: v as TvProgressStyle })}
				/>
			</div>

			<label class="check" for="tv-reactions">
				Reactions on TV
				<Switch
					id="tv-reactions"
					checked={settings.room.tvReactions}
					onCheckedChange={(v) => onroom({ tvReactions: v })}
				/>
			</label>

			<label class="check" for="tv-chorus">
				Show the chorus to the room
				<Switch id="tv-chorus" checked={settings.room.tvChorus} onCheckedChange={(v) => onroom({ tvChorus: v })} />
			</label>

			<label class="check" for="up-for-grabs">
				Suggest songs when nobody's queued
				<Switch
					id="up-for-grabs"
					checked={settings.room.upForGrabs}
					onCheckedChange={(v) => onroom({ upForGrabs: v })}
				/>
			</label>

			<label class="check" for="song-intro-on">
				Song intro before each turn
				<Switch
					id="song-intro-on"
					checked={settings.room.songIntroEnabled}
					onCheckedChange={(v) => onroom({ songIntroEnabled: v })}
				/>
			</label>

			<div class="stack">
				<Field.Label data-dim={!settings.room.songIntroEnabled || undefined} for="song-intro-ms">
					<span>Song intro duration</span><span class="value">{(settings.room.songIntroMs / 1000).toFixed(1)}s</span>
				</Field.Label>
				<!-- The range MUST match the server clamp exactly, or the UI silently refuses values it takes. -->
				<FieldSlider
					id="song-intro-ms"
					label="Song intro length"
					type="single"
					min={MIN_SONG_INTRO_MS}
					max={MAX_SONG_INTRO_MS}
					step={SONG_INTRO_STEP_MS}
					disabled={!settings.room.songIntroEnabled}
					value={settings.room.songIntroMs}
					onValueChange={(v) => liveRoom('songIntroMs', v)}
					onValueCommit={(v) => onroom({ songIntroMs: v })}
				/>
			</div>
		</div>
	</section>

	<!-- The TV's second half, so it stays directly after it. The tallest section on this scope. -->
	<section class="settings-section" id="lyrics" aria-labelledby="lyrics-h">
		<h2 class="grouphead" id="lyrics-h">Lyrics on the TV</h2>
		<div class="rows">
			<div class="pick">
				<SelectField
					id="lyrics-highlight"
					label="Highlight"
					value={shown.highlight}
					options={highlights}
					pick={(v) => onroom({ lyricsHighlight: v as LyricsHighlightId })}
				>
					{#snippet badge()}
						{#if lineOnly}
							<Badge variant="warn"
								><span aria-hidden="true">Line timing only</span><span class="vh"
									>No word timings on this server, so the word choices are off.</span
								></Badge
							>
						{/if}
					{/snippet}
				</SelectField>
			</div>
			<label class="check" for="lyrics-romanization">
				Romanization
				<Switch
					id="lyrics-romanization"
					checked={settings.room.lyricsRomanization}
					onCheckedChange={(v) => onroom({ lyricsRomanization: v })}
				/>
			</label>
			<label class="check" for="lyrics-translation">
				Translation
				<Switch
					id="lyrics-translation"
					checked={settings.room.lyricsTranslation}
					onCheckedChange={(v) => onroom({ lyricsTranslation: v })}
				/>
			</label>
		</div>
		<!-- THE FINE-TUNING (#1649): simple choices above, the rest behind one door, the machine scope's Advanced shape.
			Its content is a plain <div>, so the UA's `[hidden] { display: none }` closes it. -->
		<Collapsible.Root class="rows" bind:open={fineTuneOpen}>
			<Collapsible.Trigger>
				{#snippet child({ props })}
					<div>
						<Button variant="ghost" size="block" {...props}>
							<Icon name={fineTuneOpen ? 'chevron-down' : 'chevron-right'} />
							Fine-tune
						</Button>
					</div>
				{/snippet}
			</Collapsible.Trigger>
			<Collapsible.Content>
				{#snippet child({ props })}
					<div class="rows" {...props}>
						<div class="pick">
							<SelectField
								id="lyrics-ball"
								label="Marker"
								value={shown.ball}
								options={balls}
								pick={(v) => onroom({ lyricsBall: v as LyricsBallStyleId })}
							/>
						</div>
						<div class="pick">
							<SelectField
								id="lyrics-font"
								label="Font"
								value={settings.room.lyricsFont}
								options={LYRICS_FONTS}
								pick={(v) => onroom({ lyricsFont: v as LyricsFontId })}
							/>
						</div>
						<div class="pick">
							<SelectField
								id="lyrics-case"
								label="Letter case"
								value={settings.room.lyricsCase}
								options={LYRICS_CASES}
								pick={(v) => onroom({ lyricsCase: v as LyricsCaseId })}
							/>
						</div>

						<div class="stack">
							<Field.Label for="lyrics-scale">
								<span>Lyric size</span><span class="value">{settings.room.lyricsScalePct}%</span>
							</Field.Label>
							<FieldSlider
								id="lyrics-scale"
								label="Lyric size on the TV"
								type="single"
								min={OLD_MIN_LYRICS_SCALE_PCT}
								max={MAX_LYRICS_SCALE_PCT}
								step={5}
								value={settings.room.lyricsScalePct}
								onValueChange={(v) => liveRoom('lyricsScalePct', v)}
								onValueCommit={(v) => onroom({ lyricsScalePct: v })}
							/>
						</div>

						<div class="stack">
							<Field.Label for="lyrics-lead">
								<span>Highlight runs ahead</span><span class="value"
									>{(settings.room.lyricsLeadMs / 1000).toFixed(2)}s</span
								>
							</Field.Label>
							<FieldSlider
								id="lyrics-lead"
								label="How far ahead of the audio the lyric highlight runs"
								type="single"
								min={0}
								max={MAX_LYRICS_LEAD_MS}
								step={50}
								value={settings.room.lyricsLeadMs}
								onValueChange={(v) => liveRoom('lyricsLeadMs', v)}
								onValueCommit={(v) => onroom({ lyricsLeadMs: v })}
							/>
						</div>

						<div class="stack">
							<Field.Label for="lyrics-before">
								<span>Lines behind</span><span class="value">{settings.room.lyricsLinesBefore}</span>
							</Field.Label>
							<FieldSlider
								id="lyrics-before"
								label="Lyric lines kept behind the current one"
								type="single"
								min={0}
								max={MAX_LYRICS_LINES_BEFORE}
								step={1}
								value={settings.room.lyricsLinesBefore}
								onValueChange={(v) => liveRoom('lyricsLinesBefore', v)}
								onValueCommit={(v) => onroom({ lyricsLinesBefore: v })}
							/>
						</div>
						<div class="stack">
							<Field.Label for="lyrics-after">
								<span>Lines ahead</span><span class="value">{settings.room.lyricsLinesAfter}</span>
							</Field.Label>
							<FieldSlider
								id="lyrics-after"
								label="Lyric lines shown ahead of the current one"
								type="single"
								min={0}
								max={MAX_LYRICS_LINES_AFTER}
								step={1}
								value={settings.room.lyricsLinesAfter}
								onValueChange={(v) => liveRoom('lyricsLinesAfter', v)}
								onValueCommit={(v) => onroom({ lyricsLinesAfter: v })}
							/>
						</div>
					</div>
				{/snippet}
			</Collapsible.Content>
		</Collapsible.Root>
	</section>

	<!-- THE DOORS, one hairline list (#1586). Every settings scope must reach the others, so the machine and You doors
		both stay; the machine's wears a lock for anyone but the host, as the Server side of the split. -->
	{#snippet doors()}
		<div class="rows doors">
			<!-- shim: legacy-adapter. Party stats (/stats) went with G-05's switch. Guests get no metrics (D-16); the room switch PR drops the door. -->
			{#if data.host}
				<a class="door" href={resolve('/admin/metrics')}>
					<Icon name="clock" /><span>Processing stats</span><Icon name="chevron-right" />
				</a>
			{/if}
			<a class="door" href={resolve(SETTINGS_SCOPES.server.href)}>
				<Icon name={data.host ? 'gear' : 'lock'} /><span>{SETTINGS_SCOPES.server.label}</span><Icon
					name="chevron-right"
				/>
			</a>
			<a class="door" href={resolve('/settings/people')}>
				<Icon name="users" /><span>People</span><Icon name="chevron-right" />
			</a>
			<!-- Every /tv open in this room (proposal 34). -->
			<a class="door" href={resolve('/settings/screens')}>
				<Icon name="play" /><span>Screens</span><Icon name="chevron-right" />
			</a>
			<a class="door" href={resolve('/you')}>
				<Icon name="mic" /><span>You</span><Icon name="chevron-right" />
			</a>
		</div>
	{/snippet}
</SettingsScope>

<!-- No <style>: every rule this scope draws with is the shell's (`SettingsScope.svelte`), one sheet rather than two. -->
