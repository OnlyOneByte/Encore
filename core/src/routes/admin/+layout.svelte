<script lang="ts">
	import '../../screens.css';
	import { setContext, untrack } from 'svelte';
	import { browser } from '$app/environment';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { LINK_KEY, oneShot, takeLinkKey } from '$lib/admin/link-key';
	import { sessionLost } from '$lib/admin/api';
	import { closeAdmin, openAdmin } from '$lib/admin/channel';
	import ConnectionBanner from '$lib/admin/parts/ConnectionBanner.svelte';
	import AdminShell from '$lib/admin/shell/AdminShell.svelte';
	import { isAdminDoor } from '$lib/admin/next';

	let { data, children } = $props();

	// ADM-SH-14: the first admin script to run, at component init, so the log link's key leaves the address bar before
	// any request this page makes. Signed in it is dropped and nothing is sent; signed out A-04 takes it once.
	const linkKey = browser ? takeLinkKey(location, history) : null;
	setContext(LINK_KEY, oneShot(untrack(() => data.admin.signedIn) ? null : linkKey));

	// ADM-SH-07/18: the admin channel, signed in only (a refused socket would read as "offline" on sign-in). A 4401
	// close goes back through sign-in (ADM-SH-13).
	// The doors open no socket and get the top bar only: A-04 always (its guest panel shows signed in too, §7), A-05
	// signed out; signed in, A-05 is a page of the shell under More (A-05 §3).
	const door = $derived(isAdminDoor(page.url.pathname) && !(data.admin.signedIn && page.url.pathname === '/admin/key'));
	const live = $derived(data.admin.signedIn && !door);
	$effect(() => {
		if (!live) return;
		const here = () => `${page.url.pathname}${page.url.search}`;
		// Untracked: openAdmin reads and writes the store's `connection` before its first await, which would make each
		// connection change rerun this effect, close the socket and dial again.
		untrack(
			() =>
				void openAdmin({
					search: page.url.searchParams,
					// The href is `/admin/sign-in?expired=1&next=…`, built by `expiredSignInHref` from this same-origin page.
					// eslint-disable-next-line svelte/no-navigation-without-resolve
					onExpired: () => sessionLost(here(), null, (href) => void goto(href, { replaceState: true }))
				})
		);
		return closeAdmin;
	});
</script>

<!-- 00-shell §2: the two shells around every signed-in admin page, full width; the doors get the top bar only. -->
<AdminShell door={door}>
	{#if live}<ConnectionBanner />{/if}
	{@render children()}
</AdminShell>
