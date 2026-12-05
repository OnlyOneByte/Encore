// 00-shell ADM-SH-05/06: the left nav's groups and rows, the four phone tabs, and which row and tab a URL belongs to.
import type { Component } from 'svelte';
import type { NavRow, Tab } from '../pulse';
import Chart from '$lib/components/enc/icons/Chart.svelte';
import Cloud from '$lib/components/enc/icons/Cloud.svelte';
import Disk from '$lib/components/enc/icons/Disk.svelte';
import Host from '$lib/components/enc/icons/Host.svelte';
import Key from '$lib/components/enc/icons/Key.svelte';
import Mic from '$lib/components/enc/icons/Mic.svelte';
import Music from '$lib/components/enc/icons/Music.svelte';
import People from '$lib/components/enc/icons/People.svelte';
import Queue from '$lib/components/enc/icons/Queue.svelte';
import Screen from '$lib/components/enc/icons/Screen.svelte';
import Server from '$lib/components/enc/icons/Server.svelte';
import Settings from '$lib/components/enc/icons/Settings.svelte';

export type Icon = Component<{ 'aria-hidden'?: boolean | 'true' | 'false' }>;
export interface Row {
	id: NavRow;
	href: string;
	icon: Icon;
}

/** In the nav's order. A screen with no page has no row: Tag songs (A-22, DL-00-28), and Network, Banned songs and
 *  About until they are built (A-14, A-26, A-21). */
export const GROUPS: { id: 'box' | 'songs' | 'server' | 'people' | 'access'; rows: Row[] }[] = [
	{
		id: 'box',
		rows: [
			{ id: 'home', href: '/admin', icon: Host },
			{ id: 'workers', href: '/admin/workers', icon: Server },
			{ id: 'profile', href: '/admin/profile', icon: Settings }
		]
	},
	{
		id: 'songs',
		rows: [
			{ id: 'library', href: '/admin/library', icon: Music },
			{ id: 'metrics', href: '/admin/metrics', icon: Chart }
		]
	},
	{
		id: 'server',
		rows: [
			{ id: 'storage', href: '/admin/storage', icon: Disk },
			{ id: 'sources', href: '/admin/sources', icon: Cloud },
			{ id: 'rules', href: '/admin/rules', icon: Queue },
			{ id: 'tvExtras', href: '/admin/tv-extras', icon: Screen }
		]
	},
	{
		id: 'people',
		rows: [
			{ id: 'accounts', href: '/admin/accounts', icon: People },
			{ id: 'rooms', href: '/admin/rooms', icon: Mic }
		]
	},
	{ id: 'access', rows: [{ id: 'access', href: '/admin/access', icon: Key }] }
];

export const TABS: { id: Tab; href: string; icon: Icon }[] = [
	{ id: 'status', href: '/admin', icon: Host },
	{ id: 'box', href: '/admin/workers', icon: Server },
	{ id: 'songs', href: '/admin/library', icon: Music },
	{ id: 'more', href: '/admin/more', icon: Settings }
];

const ROWS = GROUPS.flatMap((g) => g.rows);

/** True when a URL is a nav row's own page (Model profile), not a page under one (a worker): on the laptop that
 *  page's back link only repeats the nav, so it goes (the prototype's `.back.up`, admin.js head()). */
export function isNavRow(pathname: string): boolean {
	const path = pathname.replace(/\/+$/, '') || '/';
	return ROWS.some((r) => r.href === path);
}

/** The nav row a URL belongs to: its own, or its parent's (A-08/A-10 → Workers, A-12 → Library, A-24 → Processing
 *  metrics, A-18 → Accounts). Null for a page with no row (More, sign-in). */
export function rowOf(pathname: string): NavRow | null {
	const path = pathname.replace(/\/+$/, '') || '/';
	if (path === '/admin') return 'home';
	return ROWS.find((r) => r.href !== '/admin' && (path === r.href || path.startsWith(`${r.href}/`)))?.id ?? null;
}

/** The phone tab a URL belongs to (PHONE.md): every admin route is under exactly one. */
export function tabOf(pathname: string): Tab {
	const row = rowOf(pathname);
	if (row === 'home') return 'status';
	if (row === 'workers' || row === 'profile') return 'box';
	if (row === 'library' || row === 'metrics' || row === 'bannedSongs') return 'songs';
	return 'more';
}
