// ENC-SHELL-001 (01 §3, AR-06, AR-09, DS-13, DL-BLD-58): the (client) and (moment) route groups. Everything their
// route files reach by value import stays off admin and TV code, so the client chunk carries neither (the same source
// walk the /tv bundle gate uses, since a chunk does not list its modules). Both 404 unless previewed, but Join.
import { expect, test } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { repoRoot } from '$test';
import { isSwitched, requirePreviewUi, requirePreviewUiFor, SWITCHED } from '$lib/server/preview-ui';

const GROUPS = ['src/routes/(client)', 'src/routes/(moment)'];
const DENY = [
	/^src\/lib\/admin\//,
	/^src\/lib\/tv\//,
	/^src\/routes\/admin\//,
	/^src\/routes\/tv\//,
	/copy\/en-(admin|tv)/
];
const ts = new Bun.Transpiler({ loader: 'ts' });

const walk = (dir: string): string[] =>
	readdirSync(join(repoRoot, dir), { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]
	);

/** Value imports only: Bun's scanner drops `import type`. A component's script blocks are read as TypeScript. */
function importsOf(file: string): string[] {
	const text = readFileSync(join(repoRoot, file), 'utf8');
	const code = file.endsWith('.svelte')
		? [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n')
		: text;
	return ts.scanImports(code).map((i) => i.path);
}

function resolveImport(from: string, spec: string): string | null {
	if (!spec.startsWith('.') && !spec.startsWith('$lib')) return null;
	const base = spec.startsWith('$lib')
		? join(repoRoot, 'src/lib', spec.slice(4))
		: resolve(join(repoRoot, dirname(from)), spec);
	for (const p of [base, `${base}.ts`, `${base}.svelte.ts`, `${base}/index.ts`, base.replace(/\.js$/, '.ts')])
		if (existsSync(p) && !p.endsWith('/') && /\.(ts|svelte|js|css)$/.test(p)) return relative(repoRoot, p);
	return null;
}

test('AR-06: nothing the (client) and (moment) route files reach is admin or TV code', () => {
	const start = GROUPS.flatMap(walk).filter((f) => !f.includes('.server.'));
	expect(start.length).toBeGreaterThan(3);
	const seen = new Map<string, string | null>(start.map((f) => [f, null]));
	const queue = [...start];
	while (queue.length) {
		const file = queue.shift()!;
		if (!/\.(ts|svelte|js)$/.test(file)) continue;
		for (const spec of importsOf(file)) {
			const id = resolveImport(file, spec);
			if (id === null || seen.has(id)) continue;
			seen.set(id, file);
			queue.push(id);
		}
	}
	const chain = (id: string) => {
		const path = [id];
		while (seen.get(path[0]!)) path.unshift(seen.get(path[0]!)!);
		return path.join(' -> ');
	};
	expect([...seen.keys()].filter((id) => DENY.some((re) => re.test(id))).map(chain)).toEqual([]);
	// The walk is real: it reaches the shared client and the shell.
	expect(seen.has('src/lib/party/client.ts')).toBe(true);
	expect(seen.has('src/lib/client/shell/EncShell.svelte')).toBe(true);
});

test('DS-13, AR-09, S-05 §3: both layouts mount the one shell, root data-ui="enc"; each its Toaster, placed', () => {
	const read = (f: string) => readFileSync(join(repoRoot, f), 'utf8');
	expect(read('src/routes/(client)/+layout.svelte')).toContain('<EncShell toaster="dock" signInline>');
	expect(read('src/routes/(moment)/+layout.svelte')).toContain('<EncShell toaster="top">');
	expect(read('src/lib/client/shell/EncShell.svelte')).toContain('data-ui="enc"');
});

test('DL-BLD-58: the groups answer 404 unless the box is a dev build or started with ENCORE_PREVIEW_UI=1', () => {
	expect(() => requirePreviewUi(false)).toThrow();
	try {
		requirePreviewUi(false);
	} catch (e) {
		expect((e as { status?: number }).status).toBe(404);
	}
	expect(() => requirePreviewUi(true)).not.toThrow();
	// Both loads go through guardLoad, which asks the path-aware guard before AR-31's (ENC-SHELL-002); so does each
	// layout itself, first.
	for (const g of GROUPS) {
		const layout = readFileSync(join(repoRoot, g, '+layout.server.ts'), 'utf8');
		expect(layout).toContain('guardLoad(event)');
		expect(layout.indexOf('requirePreviewUiFor(event.url.pathname);'), g).toBeGreaterThan(-1);
		expect(layout.indexOf('requirePreviewUiFor(event.url.pathname);')).toBeLessThan(layout.indexOf('guardLoad(event)'));
	}
	expect(readFileSync(join(repoRoot, 'src/lib/server/route-guard.ts'), 'utf8')).toContain(
		'requirePreviewUiFor(url.pathname);'
	);
});

test('PH-01 (#2007): a switched path is live for everyone, its children too; every other path still 404s', () => {
	// Group 1 has switched (ENC-JOIN-090): the join, G-02 at /join and G-01/G-03/G-04 under it.
	// Group 2 with it (#2007): The line and the drawer's cold /now. Groups 3–6 add theirs in the same switch.
	expect(SWITCHED).toEqual([
		'/join',
		'/line',
		'/now',
		'/',
		'/search',
		'/browse',
		'/crates',
		'/surprise',
		'/song',
		'/turn',
		'/playlists',
		'/you',
		'/ended',
		'/removed',
		'/room'
	]);
	const live = ['/join', '/join/ABCD12', '/join/ABCD12/login', '/line', '/now'];
	// Group 3: Discover at the root, and its pages (a crate's under /crates, a cold song sheet under /song).
	live.push('/', '/search', '/browse/ready', '/crates', '/crates/c1', '/surprise', '/song/m1');
	// Groups 4–6.
	live.push('/turn', '/playlists', '/playlists/p1', '/you', '/you/account', '/ended', '/removed');
	// Room settings (#2821): the hub and every page under it.
	live.push('/room', '/room/host', '/room/screens/kit');
	for (const path of live) expect(() => requirePreviewUiFor(path, false), path).not.toThrow();
	// '/' is only the root, so it opens nothing under it; /discover moves to / and stays shut.
	const shut = ['/joinx', '/lineup', '/nowhere', '/discover', '/roomy', '/songs', '/turned', '/youth'];
	for (const path of shut) expect(() => requirePreviewUiFor(path, false), path).toThrow();
	expect(() => requirePreviewUiFor('/line', true)).not.toThrow();

	const switched = ['/line', '/discover', '/'];
	for (const path of ['/line', '/discover', '/discover/x', '/'])
		expect(() => requirePreviewUiFor(path, false, switched), path).not.toThrow();
	// A prefix is a whole segment: /lineup is not /line, and '/' is only the root.
	for (const path of ['/lineup', '/you', '/you/name', '/room/crates'])
		expect(() => requirePreviewUiFor(path, false, switched), path).toThrow();
	expect(isSwitched('/discover/x', switched)).toBe(true);
	expect(isSwitched('/discoverx', switched)).toBe(false);
	expect(isSwitched('/you', switched)).toBe(false);
	// Previewed, everything shows, switched or not.
	expect(() => requirePreviewUiFor('/you', true, switched)).not.toThrow();
});
