<!-- A-14 Network and joining (#2092): the address on the TV's QR (`GET`/`PUT /api/admin/network`), whether phones can
  reach it (the box's own check and this browser's), whether it's https, and how guests join, with a new room code
  behind a confirm (`POST /api/admin/rooms/{id}/code`). -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { t } from '$lib/copy/en-admin';
	import type { NetworkInfo } from '$lib/contract/admin-http';
	import { adminRequest } from '$lib/admin/api';
	import { adminStore as s } from '$lib/admin/store.svelte';
	import { browserReaches, joinLink } from '$lib/admin/network';
	import { clockOf } from '$lib/admin/worker';
	import AdminPage from '$lib/admin/parts/AdminPage.svelte';
	import StatusChip from '$lib/admin/parts/StatusChip.svelte';
	import SettingsGroup from '$lib/components/enc/settings/SettingsGroup.svelte';
	import SettingsRow from '$lib/components/enc/settings/SettingsRow.svelte';
	import QrBlock from '$lib/components/enc/qr/QrBlock.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/ui/toast';
	import { useEncUi } from '$lib/design/ui';

	useEncUi();

	const n = t.admin.network;
	const here = '/admin/network';
	// The href is expiredSignInHref's, built from this same-origin page.
	// eslint-disable-next-line svelte/no-navigation-without-resolve
	const lost = (href: string) => void goto(href, { replaceState: true });
	const call = <T,>(path: string, init: RequestInit = {}) =>
		adminRequest<T>(path, { headers: { 'content-type': 'application/json' }, ...init }, lost, here);

	let info = $state<NetworkInfo | null>(null);
	let failed = $state(false);
	let checking = $state(false);
	/** This browser's own answer, from Check again; until then the box's last check stands for both. */
	let mine = $state<{ ok: boolean; at: string } | null>(null);

	const off = $derived(s.offReason);
	const hidden = $derived(s.hidden.find((h) => h.checkId === 'join'));
	const reach = $derived(mine ?? info?.lastCheck ?? null);
	const split = $derived(mine && !mine.ok && info?.lastCheck?.ok === true);

	async function load() {
		failed = false;
		const res = await call<NetworkInfo>('/api/admin/network');
		if (res.ok) info = res.data;
		else failed = true;
	}
	onMount(() => void load());

	async function checkAgain() {
		if (!info) return;
		checking = true;
		const [box, ok] = await Promise.all([
			call<NonNullable<NetworkInfo['lastCheck']>>('/api/admin/network/check', { method: 'POST' }),
			browserReaches(info.joinOrigin)
		]);
		checking = false;
		if (box.ok) info = { ...info, lastCheck: box.data };
		mine = { ok, at: new Date().toISOString() };
		if (ok && box.ok && box.data.ok) toast(n.reach.ok, { duration: 4000 });
	}

	/** Pick a join address; Undo puts the old one back (D-46: a second PUT). */
	async function pick(origin: string, undoable = true) {
		const before = info?.joinOrigin;
		const res = await call<NetworkInfo>('/api/admin/network', {
			method: 'PUT',
			body: JSON.stringify({ joinOrigin: origin })
		});
		if (!res.ok) {
			toast.error(n.failed, { duration: 6000 });
			throw new Error('refused');
		}
		info = res.data;
		mine = null;
		if (!undoable || !before) return;
		toast(n.address.saved, {
			duration: 10_000,
			action: { label: t.admin.library.undo, onClick: () => void pick(before, false).catch(() => {}) }
		});
	}

	async function newCode() {
		const room = s.room;
		if (!room) return;
		const res = await call<{ code: string }>(`/api/admin/rooms/${encodeURIComponent(room.id)}/code`, {
			method: 'POST'
		});
		if (!res.ok) {
			toast.error(n.failed, { duration: 6000 });
			throw new Error('refused');
		}
		toast(n.newCode.done(res.data.code), { duration: 4000 });
	}

	const kindLabel = (k: NetworkInfo['options'][number]['kind']) => n.address[k];
</script>

<AdminPage title={n.title} sub={n.sub} back={{ href: resolve('/admin/more'), label: t.admin.more.title }}>
	{#if failed}
		<p role="alert">{n.loadFailed} · <Button variant="link" onclick={() => void load()}>{n.retry}</Button></p>
	{:else if info}
		<ul class="checks">
			<li>
				<StatusChip kind={reach?.ok === false ? 'no' : 'ok'} text={reach?.ok === false ? n.reach.no : n.reach.ok} />
				<small>
					{#if reach?.ok === false}{n.reach.noLine(info.joinOrigin)}{:else if reach}{n.reach.okLine(
							clockOf(reach.at)
						)}{/if}
					{#if split}{n.reach.split}{/if}
				</small>
				<Button
					variant="secondary"
					loading={checking}
					loadingLabel={n.checking}
					disabled={checking || Boolean(off)}
					disabledReason={off}
					onclick={() => void checkAgain()}>{n.check}</Button
				>
			</li>
			<li>
				<StatusChip kind={info.https ? 'ok' : 'warn'} text={info.https ? n.https.ok : n.https.http} />
				<small>{info.https ? n.https.okLine : n.https.httpLine}</small>
				{#if hidden && !info.https}<small class="hid">{n.hiddenBy(hidden.byName, hidden.role)}</small>{/if}
			</li>
		</ul>

		<SettingsGroup title={n.address.title} radiogroup={n.address.title}>
			{#each info.options as o (o.origin)}
				<SettingsRow
					label={o.origin}
					helper={kindLabel(o.kind)}
					disabledReason={off}
					control={{
						kind: 'radio',
						group: 'join',
						checked: info.joinOrigin === o.origin,
						onchange: () => pick(o.origin)
					}}
				/>
			{/each}
		</SettingsGroup>
	{/if}

	<SettingsGroup title={n.join.title}>
		<div class="qr">
			{#if s.room && info}
				<QrBlock
					url={joinLink(info.joinOrigin, s.room.code)}
					code={s.room.code}
					address={info.joinOrigin}
					state="default"
					caption={n.join.code(s.room.code)}
				/>
			{:else}
				<QrBlock url="" code="" address="" state="loading" waiting={n.join.making} />
				<p>{n.join.noRoom}</p>
			{/if}
		</div>
		<SettingsRow
			label={n.newCode.row}
			helper={n.newCode.help}
			disabledReason={off ?? (s.room ? undefined : n.join.noRoom)}
			control={{
				kind: 'destructive',
				plain: true,
				confirm: {
					title: n.newCode.title,
					body: n.newCode.body,
					confirmLabel: n.newCode.yes,
					danger: true,
					onconfirm: newCode
				}
			}}
		/>
	</SettingsGroup>
</AdminPage>

<style>
	.checks {
		display: grid;
		gap: var(--enc-space-sm);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.checks li {
		display: grid;
		gap: var(--enc-space-2xs);
		justify-items: start;
		padding: var(--enc-space-md);
		border-radius: var(--enc-radius-row);
		background: var(--enc-color-surface-base);
		border: var(--enc-border-hairline) solid var(--enc-color-border-subtle);
	}
	.checks small {
		color: var(--enc-color-text-secondary);
		font-size: var(--enc-font-size-phone-small);
	}
	.checks .hid {
		font-weight: var(--enc-font-weight-semibold);
	}
	.qr {
		display: grid;
		justify-items: center;
		gap: var(--enc-space-sm);
		padding: var(--enc-space-md);
	}
	.qr p {
		margin: 0;
		color: var(--enc-color-text-secondary);
	}
</style>
