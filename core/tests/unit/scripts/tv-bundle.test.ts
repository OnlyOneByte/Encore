// ENC-FND-009 (04 §8-§9): scripts/tv-bundle.mjs run against a tiny built core, one per case.
import { afterEach, expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { repoRoot } from '$test';

const SCRIPT = join(repoRoot, 'scripts/tv-bundle.mjs');
const NODES = '.svelte-kit/generated/client-optimized/nodes';
const node = (route: string) => `export { default as component } from "../../../../src/routes/${route}";`;
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A built core whose /tv page imports `src/lib/tv/a.ts` with `tvModule` as its body. */
function core(
	tvModule: string,
	{
		tvPageBytes = 'x',
		built = true,
		extra = {} as Record<string, string | Buffer>,
		manifest = {} as Record<string, object>
	} = {}
) {
	const root = mkdtempSync(join(tmpdir(), 'encore-tv-bundle-'));
	dirs.push(root);
	const files: Record<string, string | Buffer> = {
		...extra,
		'src/routes/+layout.svelte': '<slot />',
		'src/routes/tv/+page.svelte': "<script lang='ts'>\n\timport { a } from '$lib/tv/a';\n</script>\n{a}",
		'src/routes/(phone)/+page.svelte': "<script>\n\timport { toast } from 'svelte-sonner';\n</script>",
		'src/lib/tv/a.ts': tvModule,
		[`${NODES}/0.js`]: node('+layout.svelte'),
		[`${NODES}/1.js`]: node('tv/+page.svelte'),
		[`${NODES}/2.js`]: node('(phone)/+page.svelte'),
		'.svelte-kit/output/client/_app/immutable/entry/app.js': 'export const app = 1;',
		'.svelte-kit/output/client/_app/immutable/entry/start.js': 'export const start = 1;',
		'.svelte-kit/output/client/_app/immutable/nodes/0.js': 'export const layout = 1;',
		'.svelte-kit/output/client/_app/immutable/nodes/1.js': tvPageBytes,
		'.svelte-kit/output/client/_app/immutable/nodes/2.js': randomBytes(150_000),
		'.svelte-kit/output/client/_app/immutable/chunks/shared.js': 'export const shared = 1;',
		'.svelte-kit/output/client/_app/immutable/assets/0.css': 'body{margin:0}'
	};
	if (built)
		files['.svelte-kit/output/client/.vite/manifest.json'] = JSON.stringify({
			'.svelte-kit/generated/client-optimized/app.js': {
				file: '_app/immutable/entry/app.js',
				name: 'entry/app',
				isEntry: true,
				imports: ['_shared.js']
			},
			'node_modules/@sveltejs/kit/src/runtime/client/entry.js': {
				file: '_app/immutable/entry/start.js',
				isEntry: true
			},
			[`${NODES}/0.js`]: { file: '_app/immutable/nodes/0.js', isEntry: true, css: ['_app/immutable/assets/0.css'] },
			[`${NODES}/1.js`]: { file: '_app/immutable/nodes/1.js', isEntry: true, imports: ['_shared.js'] },
			[`${NODES}/2.js`]: { file: '_app/immutable/nodes/2.js', isEntry: true },
			'_shared.js': { file: '_app/immutable/chunks/shared.js', name: 'shared' },
			...manifest
		});
	for (const [path, body] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), body);
	}
	return root;
}

function run(root: string, budgets?: string) {
	const args = ['bun', SCRIPT, '--root', root, ...(budgets ? ['--budgets', budgets] : [])];
	const p = Bun.spawnSync(args, { env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
	return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
}

const BUDGETS = JSON.parse(readFileSync(join(repoRoot, 'tv-budgets.json'), 'utf8')) as {
	bundle: Record<string, number>;
};
const kb = (n: number) => (n / 1000).toFixed(1);
/** tv-budgets.json with one `bundle` number changed: a seeded regression (ENC-TVP-012). */
function seeded(root: string, metric: string, value: number) {
	const file = join(root, 'tv-budgets.seeded.json');
	writeFileSync(file, JSON.stringify({ ...BUDGETS, bundle: { ...BUDGETS.bundle, [metric]: value } }));
	return file;
}

test('prints a per-module gzip table for the /tv route and passes under budget', () => {
	const r = run(core("import { mount } from 'svelte';\nexport const a = mount;"));
	expect(r.err).toBe('');
	expect(r.code).toBe(0);
	expect(r.out).toMatch(/^js +[\d.]+ +[\d.]+ {2}_app\/immutable\/nodes\/1\.js {2}\(src\/routes\/tv\/\+page/m);
	for (const file of ['entry/app.js', 'entry/start.js', 'nodes/0.js', 'chunks/shared.js', 'assets/0.css'])
		expect(r.out).toContain(`_app/immutable/${file}`);
	// The phone page's node is not the TV's, however big.
	expect(r.out).not.toContain('nodes/2.js');
	expect(r.out).toContain('tv-bundle: pass');
});

test('a TV module importing svelte-sonner fails, naming the module and how the TV reaches it', () => {
	const r = run(core("import { toast } from 'svelte-sonner';\nexport const a = toast;"));
	expect(r.code).toBe(1);
	expect(r.err).toContain(
		'denylisted module svelte-sonner (svelte-sonner) reached: src/routes/tv/+page.svelte -> src/lib/tv/a.ts -> svelte-sonner'
	);
});

test('phone-only paths and the lucide barrel are caught; icons, types and lazy imports are not', () => {
	const caught = run(
		core(
			[
				"import * as Dialog from '$lib/components/ui/dialog';",
				"import { Button } from '$lib/components/ui/button/index.js';",
				"import { Plus } from '@lucide/svelte';",
				"import 'qrcode';",
				"export { sheet } from '../components/enc/sheet/Sheet.svelte';",
				'export const a = [Dialog, Button, Plus];'
			].join('\n'),
			{
				extra: {
					'src/lib/components/ui/dialog/index.ts': 'export const Root = 1;',
					'src/lib/components/ui/button/index.ts': 'export const Button = 1;',
					'src/lib/components/enc/sheet/Sheet.svelte': '<div></div>'
				}
			}
		)
	);
	expect(caught.code).toBe(1);
	expect(caught.err).toContain('src/lib/components/ui/dialog/index.ts (components/ui/**)');
	expect(caught.err).toContain('src/lib/components/ui/button/index.ts (components/ui/**)');
	expect(caught.err).toContain('src/lib/components/enc/sheet/Sheet.svelte (components/enc/sheet/**)');
	expect(caught.err).toContain('@lucide/svelte (@lucide/svelte barrel)');
	expect(caught.err).toContain('qrcode (qrcode)');

	const clean = run(
		core(
			[
				"import Plus from '@lucide/svelte/icons/plus';",
				"import type { toast } from 'svelte-sonner';",
				"import { type ToastT } from 'svelte-sonner';",
				"// import QRCode from 'qrcode';",
				"export const a = [Plus, () => import('qrcode')];",
				'export type T = typeof toast | ToastT;'
			].join('\n')
		)
	);
	expect(clean.err).toBe('');
	expect(clean.code).toBe(0);
});

test('DS-23: the phone glow.css reached through a CSS @import chain fails; the TV glow does not', () => {
	const css = {
		'src/tv.css': "/* @import './lib/design/glow.css'; is the phone's */\n@import './lib/tv/glow-tv.css';",
		'src/phone.css': "@import './app.css';\n@import url('./lib/design/glow.css');",
		'src/app.css': 'body{}',
		'src/lib/tv/glow-tv.css': '@utility glow-sm {}',
		'src/lib/design/glow.css': '@utility glow-sm {}'
	};
	const clean = run(core("import '../../tv.css';\nexport const a = 1;", { extra: css }));
	expect(clean.err).toBe('');
	expect(clean.code).toBe(0);

	const caught = run(core("import '../../phone.css';\nexport const a = 1;", { extra: css }));
	expect(caught.code).toBe(1);
	expect(caught.err).toContain(
		'denylisted module src/lib/design/glow.css (phone glow.css) reached: src/routes/tv/+page.svelte -> src/lib/tv/a.ts -> src/phone.css -> src/lib/design/glow.css'
	);
});

test("D-48 (TV-65): a TV extra's render path reached statically fails, from /tv or the new TV; a dynamic import() passes", () => {
	const extra = { 'src/lib/tv/extras/beat-visualizer/VizCanvas.svelte': '<canvas></canvas>' };
	const caught = run(
		core("import VizCanvas from './extras/beat-visualizer/VizCanvas.svelte';\nexport const a = VizCanvas;", { extra })
	);
	expect(caught.code).toBe(1);
	expect(caught.err).toContain(
		'denylisted module src/lib/tv/extras/beat-visualizer/VizCanvas.svelte (src/lib/tv/extras/**) reached'
	);

	const lazy = run(core("export const a = () => import('./extras/beat-visualizer/VizCanvas.svelte');", { extra }));
	expect(lazy.err).toBe('');
	expect(lazy.code).toBe(0);

	// The new TV (`/tv?ui=next`) is walked from its route files too, with no node of its own in the manifest.
	const next = run(
		core('export const a = 1;', {
			extra: {
				...extra,
				'src/routes/tv/next/+page.svelte':
					"<script lang='ts'>\n\timport V from '$lib/tv/extras/beat-visualizer/VizCanvas.svelte';\n</script>\n<V />"
			}
		})
	);
	expect(next.code).toBe(1);
	expect(next.err).toContain('src/routes/tv/next/+page.svelte -> src/lib/tv/extras/beat-visualizer/VizCanvas.svelte');
});

test('the contract barrel fails from the new TV only; the old /tv and a contract file of its own pass', () => {
	const contract = {
		'src/lib/contract/index.ts': "export * from './roles';",
		'src/lib/contract/roles.ts': 'export const ROOM_CONTROLS = [];'
	};
	const page = (from: string) =>
		`<script lang='ts'>\n\timport { ROOM_CONTROLS } from '${from}';\n</script>\n{ROOM_CONTROLS.length}`;
	const old = run(core("export { ROOM_CONTROLS as a } from '$lib/contract';", { extra: contract }));
	expect(old.err).toBe('');
	expect(old.code).toBe(0);

	const next = run(
		core('export const a = 1;', { extra: { ...contract, 'src/routes/tv/next/+page.svelte': page('$lib/contract') } })
	);
	expect(next.code).toBe(1);
	expect(next.err).toContain(
		'denylisted module src/lib/contract/index.ts (contract index) reached: src/routes/tv/next/+page.svelte -> src/lib/contract/index.ts'
	);

	const direct = run(
		core('export const a = 1;', {
			extra: { ...contract, 'src/routes/tv/next/+page.svelte': page('$lib/contract/roles') }
		})
	);
	expect(direct.err).toBe('');
	expect(direct.code).toBe(0);
});

test("fails over tv-budgets.json's gz JS budget", () => {
	const js = BUDGETS.bundle.jsGzBytes!;
	const r = run(core('export const a = 1;', { tvPageBytes: randomBytes(js).toString('latin1') }));
	expect(r.code).toBe(1);
	expect(r.out).toContain(`budget < ${kb(js)} KB: OVER`);
	expect(r.err).toContain(`KB gz is over the ${kb(js)} KB budget`);
});

test('seeded regressions: each bundle budget, tightened in a copy of tv-budgets.json, fails naming its metric', () => {
	const root = core('export const a = 1;', {
		extra: { 'static/tv/glow/atlas.webp': randomBytes(2_000).toString('latin1') }
	});
	expect(run(root).code).toBe(0);
	expect(run(root).out).toMatch(/^glow atlas [\d.]+ KB, budget ≤ [\d.]+ KB: ok$/m);
	for (const [metric, kind] of [
		['jsGzBytes', 'js'],
		['cssGzBytes', 'css'],
		['atlasBytes', 'glow atlas']
	] as const) {
		const r = run(root, seeded(root, metric, 1));
		expect(r.code, metric).toBe(1);
		expect(r.err, metric).toMatch(new RegExp(`tv-bundle: FAIL ${kind} [\\d.]+ KB.* is over the 0\\.0 KB budget`));
	}
});

test('CLAIM 13: the root error page and lazy chunks count against /tv; a TV extra and other routes do not', () => {
	const big = (n: number) => randomBytes(n);
	const out = '.svelte-kit/output/client/_app/immutable';
	const root = core('export const a = 1;', {
		extra: {
			// The error page draws the phone's moments elsewhere, so a phone path under it is not a denylist hit.
			'src/routes/+error.svelte': "<script>\n\timport X from '$lib/client/X.svelte';\n</script>",
			'src/lib/client/X.svelte': '<p></p>',
			[`${NODES}/3.js`]: node('+error.svelte'),
			[`${out}/nodes/3.js`]: 'export const error = 1;',
			[`${out}/chunks/heavy.js`]: big(40_000),
			[`${out}/chunks/lazy.js`]: big(30_000),
			[`${out}/chunks/extra.js`]: big(90_000)
		},
		manifest: {
			[`${NODES}/1.js`]: {
				file: '_app/immutable/nodes/1.js',
				isEntry: true,
				imports: ['_shared.js'],
				dynamicImports: ['src/lib/tv/lazy.ts', 'src/lib/tv/extras/x/X.svelte', `${NODES}/2.js`]
			},
			[`${NODES}/3.js`]: { file: '_app/immutable/nodes/3.js', isEntry: true, imports: ['_heavy.js'] },
			'_heavy.js': { file: '_app/immutable/chunks/heavy.js', name: 'heavy' },
			'src/lib/tv/lazy.ts': { file: '_app/immutable/chunks/lazy.js', src: 'src/lib/tv/lazy.ts', isDynamicEntry: true },
			'src/lib/tv/extras/x/X.svelte': {
				file: '_app/immutable/chunks/extra.js',
				src: 'src/lib/tv/extras/x/X.svelte',
				isDynamicEntry: true
			}
		}
	});
	const r = run(root);
	expect(r.out).toMatch(/heavy\.js {2}\(heavy; error page\)/);
	expect(r.out).toMatch(/lazy\.js {2}\(src\/lib\/tv\/lazy\.ts; lazy\)/);
	expect(r.out).toMatch(/extra\.js {2}\(src\/lib\/tv\/extras\/x\/X\.svelte; extra, not counted\)/);
	// The phone page's node (150 KB) is the entry's lazy route table, not /tv's.
	expect(r.out).not.toContain('nodes/2.js');
	// 40 + 30 KB of random bytes counted, the 90 KB extra not: the total is just over 70, under the 100 KB budget.
	expect(r.out).toMatch(/^js total (7\d|8\d)\.\d KB gz/m);
	expect(r.err).not.toContain('denylisted');
	expect(r.code).toBe(0);
});

test('without a build it says so and exits 2', () => {
	const r = run(core('export const a = 1;', { built: false }));
	expect(r.code).toBe(2);
	expect(r.err).toContain('run `bun run build` first');
});
