// Writes tests/parity/pairs.ts from the design repo's handoff (QA-01): 01 §2's route tables for the app side,
// each screen spec's §2 "Prototype reference" for the prototype side. Run from core/:
//   bun tests/parity/generate-pairs.ts <path to an EncoreUI-Assets checkout>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import type { Pair, Surface } from './harness';
import { STATES } from '../../src/lib/server/dev/fixture-registry';
import { isAdminState } from '../../src/lib/admin/fixtures';

const SURFACES: Surface[] = ['client', 'admin', 'tv'];
const VIEWPORTS: Record<Surface, Pair['viewports']> = {
	client: ['p390', 'p320', 't768', 'w1280'],
	admin: ['w1280', 'p390'],
	tv: ['tv1080']
};
const MODE: Record<Surface, Pair['mode']> = { client: 'visual', admin: 'visual', tv: 'behaviour' };
/** Client prototype hashes whose app URL is not the route alone: where each renders on the app. The error page has
 *  no route of its own (S-02 §10, S-03 §10): S-02 is a fixture `state` that fails `/`'s load, S-03 any unmatched
 *  path. S-08 names who removed you only through its fixture `state`, on a moment (`at`, Theo's when none); S-07's
 *  night has ended only in its fixture `state` (`/ended` otherwise goes home), at the finale when none. G-28's invite is
 *  Priya's in its fixture `state`, answered at its own URL; with no moment (`#invite` alone) there's none to answer.
 *  C-10's Only you and G-20's Mine are their own states (#2840): the route alone draws the default one. So are C-23's
 *  host view (this phone the host, C-23-AT-04) and its hand-over, G-02's expired code, C-22's Take host? (opened over
 *  /room, C-22-AT-04; Alex the host for `/taken`), G-01's colour view, and G-24's End song confirm over Singing. An
 *  entry here answers where the spec's App cell names a URL plus a step. */
const STATE_ROUTES: Record<
	string,
	{ path: string; state?: string; at?: string; query?: string; needsAt?: true; overCell?: true; seedOnly?: true }
> = {
	error: { path: '/', state: 'error' },
	notfound: { path: '/no-such-page' },
	removed: { path: '/removed', state: 'removed', at: 'theo' },
	ended: { path: '/ended', state: 'ended', at: 'finale' },
	'ended/host': { path: '/ended', state: 'ended-by-me', at: 'finale' },
	invite: { path: '/duet/islands', query: 'invite=t-priya', state: 'invite', needsAt: true },
	'people/empty': { path: '/room/people', state: 'people-empty' },
	// party.js seeds G-20's four songs only with no `?at=` (G-05); a named moment shows its own Mine (`seedOnly`).
	'now/songs': { path: '/line', query: 'view=mine', state: 'mine-seed', seedOnly: true },
	host: { path: '/room/host', query: 'host=me' },
	'host/pending': { path: '/room/host', query: 'host=me', state: 'handover-pending' },
	'join-code/expired': { path: '/join', state: 'code-expired' },
	takehost: { path: '/room', state: 'take-host' },
	'takehost/taken': { path: '/room', query: 'host=alex', state: 'take-host' },
	// C-25: Alex the host has invited this phone; the sheet opens over Discover, as the prototype's (#3030).
	becomehost: { path: '/', query: 'host=alex', state: 'become-host' },
	'becomehost/expired': { path: '/', query: 'host=alex', state: 'become-host-expired' },
	'join-colour': { path: '/join/PINE42', state: 'join-colour' },
	// S-11 (01 §7.1): the preview says the room is full.
	'join-full': { path: '/join/PINE42', state: 'join-full', at: 'arrive' },
	// G-03: Welcome back needs the preview to know this phone; the App cell names the route alone (`overCell`).
	'join-back': { path: '/join/PINE42', state: 'returning', at: 'arrive', overCell: true },
	// S-01's You're up is G-24's: Sam's own turn, at theo, where Sam has one (`#upnow` alone is arrive, with none).
	upnow: { path: '/turn', state: 'youre-up', at: 'theo' },
	'confirm/endsong': { path: '/turn', state: 'singing,confirm-endsong', needsAt: true }
};

/** TV prototype states the app reaches with a fixture override, not a `state` (#2840): what the screen is (D-47
 *  `role`), its sync chip (`drift`, as T-14.spec drives it), a shut-out (`screen`). T-16 is the lobby (it never
 *  covers a song playing), whose page the harness then takes offline as T-16.spec does (#2914). */
const TV_STATE_QUERY: Record<string, string> = {
	'T-13': 'role=board',
	'T-14': 'role=words',
	'T-14/drift': 'role=words&drift=600',
	'T-15/removed': 'screen=removed',
	'T-15/toomany': 'screen=too-many',
	'T-16': 'state=T-02',
	'T-16/now': 'state=T-02'
};

/** The phone prototype with no `?at=` is `arrive` with Sam joined (#2839), so a phone pair naming no moment loads that
 *  night (`?at=arrive&state=joined`), except the screens seen with no room: joining, the error page and not found. */
const NO_NIGHT = /^\/(join\b|no-such-page$)/;
function onTheNight(url: string | null): string | null {
	if (!url) return url;
	const u = new URL(url, 'http://x');
	const states = u.searchParams.get('state')?.split(',') ?? [];
	if (u.searchParams.has('at') || NO_NIGHT.test(u.pathname) || states.includes('error')) return url;
	const rest = [...u.searchParams].filter(([k]) => k !== 'state').map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
	return `${u.pathname}?${['at=arrive', ...rest, `state=${['joined', ...states].join(',')}`].join('&')}`;
}

/** The admin prototype with no `?at=` is `theo` (admin-data.js), so a worker pair naming no moment or state loads that box;
 *  without it the app's page reads the live core, which has no fixture workers.
 *  shortcut: workers routes only (A-08, A-10); widen when another admin screen's pairs read the fixture box. */
function onTheBox(url: string | null): string | null {
	if (!url?.startsWith('/admin/workers/')) return url;
	const u = new URL(url, 'http://x');
	// A `state` already loads the fixture box (channel.ts).
	return u.searchParams.has('at') || u.searchParams.has('state')
		? url
		: `${u.pathname}?${['at=theo', u.search.slice(1)].filter(Boolean).join('&')}${u.hash}`;
}

/** A prototype reference: optional `index.html`, then a query and/or a hash; nothing elided (`…`). */
const PROTO_RE = /^(?:index\.html)?(\?[\w=&%.,-]*)?(#[\w/.:=%-]*)?$/;
/** A row or clause that needs a Dev panel step or a gesture to reach its state isn't a loadable pair; nor one that walks
 *  there from one reference to the next (G-24's After-song is `#singing` → `#confirm/endsong` → End my song, none of
 *  them it). A `→` to a result (`#person/nobody` → S-03) still pairs. */
const NEEDS_STEPS = /Dev ›|`\s*→\s*`|\bthen\b|\btap\b|\bswipe\b|\bframe\b|\bdrag\b|\bhover\b/i;
/** Nor is one clause of a row that only gets there after an edit (G-20's Empty at `?at=late`, whose line is full until
 *  every song goes; G-21's Out of the line, after Leave the line on `#next`; G-30's name taken, typed and saved;
 *  #2840); the row's other clauses still pair. */
const CLAUSE_STEPS = /\bafter (removing|leave)\b|\btype\s+[`"][^`"]+[`"]|\btyped and saved\b/i;

const ticks = (s: string) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
const plain = (s: string) =>
	s
		.replace(/`[^`]*`/g, '')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/[*_]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
const cells = (row: string) =>
	row
		.replace(/^\||\|$/g, '')
		.split('|')
		.map((c) => c.trim());
const section = (md: string, heading: RegExp) => {
	const lines = md.split('\n');
	const start = lines.findIndex((l) => heading.test(l));
	if (start < 0) return [];
	const end = lines.findIndex((l, i) => i > start && /^#{2,3} /.test(l) && !heading.test(l));
	return lines.slice(start + 1, end < 0 ? undefined : end);
};

function protoRefs(token: string): { query: string; hash: string } | null {
	const m = PROTO_RE.exec(token.replace(/^prototypes\/app\/(client|admin|tv)\//, ''));
	// A param named without a value (`?at=`) or a placeholder (`#hash`) is prose about the syntax, not a route.
	if (!m || (!m[1] && !m[2]) || m[1] === '?' || /=(&|$)/.test(m[1] ?? '') || /^#(hash)?$/.test(m[2] ?? '#x'))
		return null;
	return { query: m[1] ?? '', hash: m[2] ?? '' };
}

/** 01 §2.1 / §2.2: prototype hash (or bare query) → app URL template, and screen ID → its prototype routes. */
function routeMap(arch: string): { map: Map<string, string>; byScreen: Map<string, string[]> } {
	const map = new Map<string, string>();
	const byScreen = new Map<string, string[]>();
	for (const heading of [/^### 2\.1 /, /^### 2\.2 /]) {
		const rows = section(arch, heading).filter((l) => l.startsWith('|'));
		const header = cells(rows[0] ?? '');
		const protoCol = header.findIndex((h) => /Prototype/i.test(h));
		for (const row of rows.slice(2)) {
			const c = cells(row);
			if (protoCol < 0) continue;
			const tokens = ticks(c[protoCol] ?? '').filter((t) => protoRefs(t));
			for (const id of (c[1] ?? '').match(/\b[A-Z]-\d{2}\b/g) ?? [])
				byScreen.set(id, [...(byScreen.get(id) ?? []), ...tokens]);
			const url = ticks(c[0] ?? '').find((t) => t.startsWith('/'));
			if (!url) continue;
			for (const t of tokens) {
				const p = protoRefs(t)!;
				map.set(p.hash || p.query, url.split(/[\s?]/)[0]);
			}
		}
	}
	return { map, byScreen };
}

/** Params the prototype hash never carries, from the fixture room (01 §7; tests/fixtures/party, every moment). */
const FIXTURE_PARAMS: Record<string, string> = { code: 'PINE42' };
/** The prototype's "me" is this phone; the fixture room's own singer for it is Sam (`sam`). */
const ME = 'sam';

/** Fills `[param]` segments from the hash's later segments, then the fixture room; null when neither has one. */
function fill(template: string, rest: string[]): string | null {
	const params = (template.match(/\[[^\]]+\]/g) ?? []).map((p) => p.slice(1, -1));
	const values = params.map((p, i) => (p === 'personId' && rest[i] === 'me' ? ME : (rest[i] ?? FIXTURE_PARAMS[p])));
	if (values.some((v) => v === undefined)) return null;
	let i = 0;
	return template.replace(/\[[^\]]+\]/g, () => encodeURIComponent(values[i++]));
}

function appUrl(surface: Surface, ref: { query: string; hash: string }, routes: Map<string, string>): string | null {
	// The app's fixture params (01 §7): only `at` and `phase` mean the same on both sides; TV states go in `state`.
	const q = new URLSearchParams(ref.query.slice(1));
	const keep: string[] = [];
	for (const k of ['at', 'phase']) if (q.has(k)) keep.push(`${k}=${encodeURIComponent(q.get(k)!)}`);
	// The admin prototype's `?dev=` states are the app's `?state=` ones (A-06 §2's App column, #2840).
	const dev = q.get('dev');
	if (surface === 'admin' && dev && isAdminState(dev)) keep.push(`state=${dev}`);
	const hash = ref.hash.slice(1);
	// 01 §2.2: A-10 is the `?test` sheet on A-08's route, which the same row maps `#test/<id>` to.
	if (surface === 'admin' && hash.split('/')[0] === 'test') keep.push('test');
	if (surface === 'tv') {
		if (Object.hasOwn(TV_STATE_QUERY, hash)) keep.push(TV_STATE_QUERY[hash]!);
		else if (hash) keep.push(`state=${hash}`);
		return '/tv' + (keep.length ? '?' + keep.join('&') : '');
	}
	const [head, ...rest] = hash.split('/');
	const stateRoute = Object.hasOwn(STATE_ROUTES, hash) ? STATE_ROUTES[hash] : undefined;
	if (stateRoute?.needsAt && !q.has('at')) return null;
	if (stateRoute) {
		const at = stateRoute.at && !q.has('at') ? [`at=${stateRoute.at}`] : [];
		const s = [
			...at,
			...keep,
			...(stateRoute.query ? [stateRoute.query] : []),
			...(stateRoute.state && !(stateRoute.seedOnly && q.has('at')) ? [`state=${stateRoute.state}`] : [])
		];
		return stateRoute.path + (s.length ? '?' + s.join('&') : '');
	}
	let path: string | null = null;
	const exact = routes.get(ref.hash || ref.query);
	if (exact && !exact.includes('[')) path = exact;
	else
		for (const [key, template] of routes) {
			if (key.slice(1).split('/')[0] !== head || !head) continue;
			path = fill(template, rest);
			if (path) break;
		}
	if (!path) return null;
	// G-06: `#search/<words>` is Search with those words typed (`?q=`).
	if (head === 'search' && rest[0]) keep.push(`q=${encodeURIComponent(rest[0])}`);
	return path + (keep.length ? '?' + keep.join('&') : '');
}

interface Spec {
	id: string;
	surface: Surface;
	md: string;
}

function specs(root: string): Spec[] {
	return SURFACES.flatMap((surface) => {
		const dir = join(root, 'implementation', 'screens', surface);
		return readdirSync(dir)
			.filter((f) => /^[A-Z]-\d{2}-.*\.md$/.test(f))
			.sort()
			.map((f) => ({ id: f.slice(0, 4), surface, md: readFileSync(join(dir, f), 'utf8') }));
	});
}

/** A §2 table's App cell (#2840): its URLs, each a path or a query on the screen's own route, in the order the row's
 *  prototype references go (G-24's Singing: `?at=theo` · `?at=finale` on both sides); `null` when it names no URL (a
 *  Playwright step, a timing); `undefined` when the table has no App column. */
function appCell(cell: string | undefined): string[] | null | undefined {
	if (cell === undefined) return undefined;
	// A URL plus a step (`… + End song`, `+ type + Save`) isn't the state's URL on its own.
	if (/`\s*\+|\+\s*[A-Za-z]/.test(cell)) return null;
	const urls = ticks(cell).filter((t) => /^[/?]/.test(t) && !/\s/.test(t));
	return urls.length ? urls : null;
}

/** The app URL for a row's k-th prototype reference: its own when the cell gives one per reference, else the first. */
const appFor = (apps: string[] | null | undefined, k: number) =>
	apps === undefined ? undefined : apps === null ? null : (apps[k] ?? apps[0]!);

/** Every loadable prototype reference in a spec's §2, with the state it names and, when the table gives one, the
 *  app URL that state has. */
function references(md: string): { name: string; ref: { query: string; hash: string }; app?: string | null }[] {
	const out: { name: string; ref: { query: string; hash: string }; app?: string | null }[] = [];
	let appCol = -1;
	for (const line of section(md, /^## 2\b/)) {
		if (/^\| *State *\|/i.test(line)) appCol = cells(line).findIndex((h) => /^App\b/i.test(h));
		const units = line.startsWith('|')
			? /^\|[\s|:-]+\|?$/.test(line) || /^\| *State *\|/i.test(line)
				? []
				: [
						{
							label: plain(cells(line)[0]),
							text: cells(line)[1] ?? '',
							app: appCol < 0 ? undefined : appCell(cells(line)[appCol])
						}
					]
			: line.split(/;\s+|\.\s+/).map((text) => ({ label: plain(text.split('`')[0]), text, app: undefined }));
		for (const u of units) {
			if (NEEDS_STEPS.test(u.text)) continue;
			// `; ` and `, or ` part a row's ways in (G-02's expired code: a URL, or typing an old code).
			const clauses = u.text.split(/;\s+|,\s+or\s+/).filter((c) => !CLAUSE_STEPS.test(c));
			const refs = clauses.flatMap(ticks).flatMap((t) => protoRefs(t) ?? []);
			refs.forEach((ref, k) => {
				const app = appFor(u.app, k);
				out.push({ name: u.label || 'default', ref, ...(app !== undefined && { app }) });
			});
		}
		if (!line.startsWith('|')) appCol = -1;
	}
	return out;
}

/** The App cell's URL: a bare query (`?state=first`) is on the route 01 §2 gives the state. A `state` the fixture
 *  loader doesn't have yet is no URL (the pair skips, rather than fail on the loader's 400). */
function ownApp(surface: Surface, app: string, routed: string | null): string | null {
	const base = routed?.split('?')[0];
	const url = app.startsWith('/') ? app : base ? base + app : null;
	if (!url) return null;
	const known = (n: string) => (surface === 'admin' ? isAdminState(n) : Object.hasOwn(STATES, n) || isAdminState(n));
	const states = new URL(url, 'http://x').searchParams.getAll('state').flatMap((s) => s.split(','));
	return states.every(known) ? url : null;
}

export function generate(root: string): { ids: string[]; pairs: Pair[] } {
	const { map: routes, byScreen } = routeMap(readFileSync(join(root, 'implementation', '01-architecture.md'), 'utf8'));
	const all = specs(root);
	const pairs: Pair[] = [];
	for (const { id, surface, md } of all) {
		const seen = new Set<string>();
		const names = new Map<string, number>();
		const own = references(md);
		// A spec whose §2 states all need Dev steps (S-10) still pairs its base route from 01 §2.
		const refs = own.length ? own : (byScreen.get(id) ?? []).map((t) => ({ name: 'base route', ref: protoRefs(t)! }));
		for (const { name, ref, app } of refs as {
			name: string;
			ref: { query: string; hash: string };
			app?: string | null;
		}[]) {
			const proto = `prototypes/app/${surface}/index.html${ref.query}${ref.hash}`;
			if (seen.has(proto)) continue;
			seen.add(proto);
			const n = (names.get(name) ?? 0) + 1;
			names.set(name, n);
			// The spec's own App column wins where it names one (#2840); 01 §2's route for the hash otherwise.
			// TV specs' App column describes behaviour, not a URL, so the TV keeps its `state` mapping. Where the App
			// cell gives no URL of its own (a step), a STATE_ROUTES entry for the hash is this file's answer.
			// An entry marked `overCell` wins over the App cell too: the cell names the route, the entry its state.
			const url =
				app === undefined ||
				surface === 'tv' ||
				(Object.hasOwn(STATE_ROUTES, ref.hash.slice(1)) && STATE_ROUTES[ref.hash.slice(1)]!.overCell)
					? appUrl(surface, ref, routes)
					: ((app && ownApp(surface, app, appUrl(surface, ref, routes))) ??
						(Object.hasOwn(STATE_ROUTES, ref.hash.slice(1)) ? appUrl(surface, ref, routes) : null));
			pairs.push({
				screen: id,
				name: n > 1 ? `${name} ${n}` : name,
				proto,
				app:
					surface === 'client' && !ref.query.includes('at=')
						? onTheNight(url)
						: surface === 'admin'
							? onTheBox(url)
							: url,
				viewports: VIEWPORTS[surface],
				mode: MODE[surface]
			});
		}
		// A screen with no prototype (A-25) is behaviour-only on the app side (05 §4.6).
		if (!seen.size) {
			const route = /Route `(\/[^`\s?]*)/.exec(md)?.[1];
			pairs.push({
				screen: id,
				name: 'no prototype',
				proto: null,
				app: route ?? null,
				viewports: VIEWPORTS[surface],
				mode: 'behaviour'
			});
		}
	}
	return { ids: all.map((s) => s.id), pairs };
}

if (import.meta.main) {
	const root = resolve(process.argv[2] ?? '');
	const commit = spawnSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
	if (!commit) throw new Error('usage: bun tests/parity/generate-pairs.ts <EncoreUI-Assets checkout>');
	const { ids, pairs } = generate(root);
	const out = `// GENERATED by tests/parity/generate-pairs.ts from EncoreUI-Assets ${commit}. Do not edit; re-run it.
import type { Pair } from './harness';

export const HANDOFF_COMMIT = '${commit}';

/** Every screen with a spec in implementation/screens/{client,admin,tv}. */
export const SCREEN_IDS: string[] = ${JSON.stringify(ids)};

export const PAIRS: Pair[] = [
${pairs.map((p) => '\t' + JSON.stringify(p)).join(',\n')}
];
`;
	writeFileSync(new URL('./pairs.ts', import.meta.url), out);
	console.log(`pairs.ts: ${pairs.length} pairs over ${ids.length} screens`);
}
