<!-- A-13 Storage (#2091): how much room is left for new songs (the snapshot's `storage`, the phones' numbers), what is
  using it (`GET /api/admin/storage`), and one action, Clear space, behind a confirm with the server's own figures. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { t } from '$lib/copy/en-admin';
	import type { StorageInfo } from '$lib/contract/admin-http';
	import { adminRequest } from '$lib/admin/api';
	import { adminStore as s } from '$lib/admin/store.svelte';
	import { gbOf, meterPct, sizeText, subText } from '$lib/admin/storage';
	import AdminPage from '$lib/admin/parts/AdminPage.svelte';
	import SettingsGroup from '$lib/components/enc/settings/SettingsGroup.svelte';
	import SettingsRow from '$lib/components/enc/settings/SettingsRow.svelte';
	import Tag from '$lib/components/enc/tag/Tag.svelte';
	import AlertIcon from '$lib/components/enc/icons/Alert.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { toast } from '$lib/ui/toast';
	import { useEncUi } from '$lib/design/ui';

	useEncUi();

	const st = t.admin.storage;
	const here = '/admin/storage';
	// The href is expiredSignInHref's, built from this same-origin page.
	// eslint-disable-next-line svelte/no-navigation-without-resolve
	const lost = (href: string) => void goto(href, { replaceState: true });
	const call = <T,>(path: string, init: RequestInit = {}) =>
		adminRequest<T>(path, { headers: { 'content-type': 'application/json' }, ...init }, lost, here);

	let info = $state<StorageInfo | null>(null);
	let failed = $state(false);
	const box = $derived(s.storage);
	const pct = $derived(box ? meterPct(box) : null);
	const hidden = $derived(s.hidden.find((h) => h.checkId === 'space'));
	const preview = $derived(info?.clearPreview ?? null);
	const nothing = $derived(!preview || preview.bytes === 0);

	async function load() {
		failed = false;
		const res = await call<StorageInfo>('/api/admin/storage');
		if (res.ok) info = res.data;
		else failed = true;
	}
	onMount(() => void load());

	let clearGroup = $state<HTMLElement>();
	/** Clear space: `409 stale` closes the confirm (Confirm's rule), so it reopens with the server's fresh figures. */
	async function clear() {
		const res = await call<{ clearedBytes: number; skipped: number }>('/api/admin/storage/clear', {
			method: 'POST',
			body: JSON.stringify({ expectBytes: preview?.bytes ?? 0 })
		});
		if (!res.ok) {
			if ('code' in res && res.code === 'stale' && info && res.detail) {
				const d = res.detail;
				info = { ...info, clearPreview: { gb: Number(d.gb), songs: Number(d.songs), bytes: Number(d.bytes) } };
				// After Confirm's own close has run (a macrotask), not before it.
				setTimeout(() => clearGroup?.querySelector<HTMLElement>('[aria-haspopup="dialog"]')?.click());
				throw Object.assign(new Error('stale'), { code: 'stale' });
			}
			toast.error(st.failed, { duration: 6000 });
			throw new Error('failed');
		}
		const gb = gbOf(res.data.clearedBytes);
		toast(res.data.skipped ? st.partial(gb) : st.clear.done(gb), { duration: 4000 });
		await load();
	}
</script>

<AdminPage
	title={st.title}
	sub={box ? subText(box) : undefined}
	back={{ href: resolve('/admin/more'), label: t.admin.more.title }}
>
	{#if box?.low}
		<div class="banner" role="status">
			<AlertIcon aria-hidden="true" />
			<div>
				<b>{st.low.title}</b>
				<p>{st.low.line(box.stopGb)}</p>
				{#if hidden}<p class="hid">{st.hiddenBy(hidden.byName, hidden.role)}</p>{/if}
			</div>
		</div>
	{/if}

	<section class="card" aria-labelledby="su">
		<h2 id="su">{st.using}</h2>
		{#if pct !== null}
			<div class="meter" class:warn={box?.low} role="img" aria-label={st.meter(pct)}>
				<span style:width="{pct}%"></span>
			</div>
		{/if}
		{#if failed}
			<p role="alert">{st.loadFailed} · <Button variant="link" onclick={() => void load()}>{st.retry}</Button></p>
		{:else if !info}
			<ul class="list" aria-busy="true">
				{#each [0, 1, 2, 3] as i (i)}<li><Skeleton class="h-10 w-full" /></li>{/each}
			</ul>
		{:else}
			<ul class="list">
				{#each info.parts as part (part.id)}
					<li>
						<span class="tx"><b>{st.part[part.id].label}</b><small>{st.part[part.id].note}</small></span>
						<span class="end">
							<b>{sizeText(part.gb)}</b>
							<Tag variant={part.keep ? 'info' : 'ok'} label={part.keep ? st.tag.backup : st.tag.remake} />
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<div bind:this={clearGroup}>
		<SettingsGroup title={st.clear.group}>
			<SettingsRow
				label={st.clear.row(preview ? preview.gb.toFixed(1) : '0.0')}
				helper={st.clear.help}
				disabledReason={s.offReason ?? (info && nothing ? st.nothing : undefined)}
				control={{
					kind: 'destructive',
					plain: true,
					confirm: {
						title: st.clear.confirmTitle(preview ? preview.gb.toFixed(1) : '0.0'),
						body: st.clear.confirmBody(preview?.songs ?? 0),
						confirmLabel: st.clear.yes,
						danger: true,
						onconfirm: clear
					}
				}}
			/>
			<SettingsRow
				label={st.cap.label}
				helper={st.cap.help}
				control={{ kind: 'info', value: box?.capGb != null ? st.cap.value(box.capGb) : st.cap.none }}
			/>
		</SettingsGroup>
	</div>
</AdminPage>

<style>
	.card {
		display: grid;
		gap: var(--enc-space-sm);
		padding: var(--enc-space-md);
		border-radius: var(--enc-radius-row);
		background: var(--enc-color-surface-base);
		border: var(--enc-border-hairline) solid var(--enc-color-border-subtle);
	}
	.card h2 {
		margin: 0;
		font-size: var(--enc-font-size-phone-body);
	}
	.meter {
		block-size: 0.5rem;
		border-radius: var(--enc-radius-pill);
		background: var(--enc-color-surface-raised);
		overflow: hidden;
	}
	.meter span {
		display: block;
		block-size: 100%;
		background: var(--enc-color-status-ok-fg);
	}
	.meter.warn span {
		background: var(--enc-color-status-warn-fg);
	}
	.list {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.list li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: var(--enc-space-2xs) var(--enc-space-md);
		padding-block: var(--enc-space-sm);
		border-block-start: var(--enc-border-hairline) solid var(--enc-color-border-subtle);
	}
	.list li:first-child {
		border-block-start: none;
	}
	.tx {
		display: grid;
		min-width: 0;
	}
	.tx small {
		color: var(--enc-color-text-secondary);
		font-size: var(--enc-font-size-phone-small);
	}
	.end {
		display: inline-flex;
		align-items: center;
		gap: var(--enc-space-xs);
	}
	.banner {
		display: flex;
		gap: var(--enc-space-sm);
		padding: var(--enc-space-md);
		border-radius: var(--enc-radius-row);
		background: var(--enc-color-status-error-plate);
		border: var(--enc-border-hairline) solid var(--enc-color-status-error-fg);
	}
	.banner :global(svg) {
		flex: none;
		inline-size: var(--enc-size-icon-sm);
		block-size: var(--enc-size-icon-sm);
		color: var(--enc-color-status-error-fg);
	}
	.banner p {
		margin: var(--enc-space-3xs) 0 0;
	}
	.hid {
		font-weight: var(--enc-font-weight-semibold);
	}
</style>
