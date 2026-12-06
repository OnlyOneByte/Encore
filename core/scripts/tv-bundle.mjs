#!/usr/bin/env bun
// The /tv bundle gate (ENC-FND-009), after `bun run build`. The denylist walks source, since a chunk doesn't list its
// modules. Exit 1 over budget or denylisted, 2 no build. The budgets are tv-budgets.json's `bundle` row (ENC-TVP-012);
// `--budgets <file>` reads another copy, as the seeded-regression tests do.
import { appendFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const arg = (name) => {
	const i = process.argv.indexOf(name);
	return i > 0 ? process.argv[i + 1] : undefined;
};
const budgets = JSON.parse(readFileSync(arg('--budgets') ?? join(import.meta.dirname, '../tv-budgets.json'), 'utf8'));
const BUDGET = { js: budgets.bundle.jsGzBytes, css: budgets.bundle.cssGzBytes };
const DENY = [
	[/^src\/lib\/client\//, 'src/lib/client/**'],
	[/^src\/lib\/admin\//, 'src/lib/admin/**'],
	[/^src\/lib\/components\/ui\//, 'components/ui/**'],
	[/^src\/lib\/components\/enc\/sheet\//, 'components/enc/sheet/**'],
	[/^svelte-sonner(\/|$)/, 'svelte-sonner'],
	[/^qrcode(\/|$)/, 'qrcode'],
	[/^@lucide\/svelte$/, '@lucide/svelte barrel'],
	// DS-23: tv.css brings glow-tv.css instead; the walk follows CSS @import chains to see it.
	[/^src\/lib\/design\/glow\.css$/, 'phone glow.css'],
	// The TV's words are en-tv.ts; the phone catalogue is about 12 KB gz the TV never shows (#1931).
	[/^src\/lib\/copy\/(en|index)\.ts$/, 'phone copy catalogue'],
	// D-48 (TV-65): a TV extra's render path loads with a dynamic import() only while it is on (`tv/extras-load.ts`).
	[/^src\/lib\/tv\/extras\//, 'src/lib/tv/extras/**']
];
// The new TV (`/tv?ui=next`, ENC-TVF-001), walked for the denylist only; its sizes are its own perf gate's.
const NEXT_TV = ['src/routes/tv/next/+page.svelte', 'src/routes/tv/next/+layout@.svelte'];
// The new TV's own rules, on top of DENY. The contract barrel re-exports every schema and catalogue, and a top-level
// `makeRegistry` call keeps them all in the chunk, so the new TV imports the contract files it uses directly.
const NEXT_DENY = [[/^src\/lib\/contract\/index\.ts$/, 'contract index']];
// The /tv route's layout chain and page, as SvelteKit's generated nodes name them.
const ROUTE_FILE = /^src\/routes\/(tv\/)?\+layout\.(svelte|ts|js)$|^src\/routes\/tv\/\+page\.(svelte|ts|js)$/;
// SvelteKit's client loads the root error page on every route, so its bytes count against /tv (CLAIM 13's finding).
// Sizes only: it draws the phone's S-02/S-03 moments on their routes, so it is not walked for the denylist.
const ERROR_FILE = /^src\/routes\/\+error\.svelte$/;
// A TV extra's render path loads only while it is on, and has its own allowance (TV-67), so lazy chunks under it are
// listed in the table but not counted.
const EXTRA_SRC = /^src\/lib\/tv\/extras\//;

const root = resolve(arg('--root') ?? join(import.meta.dirname, '..'));
const rel = (p) => relative(root, p).replaceAll('\\', '/');
const client = join(root, '.svelte-kit/output/client');
const manifestPath = join(client, '.vite/manifest.json');
if (!existsSync(manifestPath)) {
	console.error(`tv-bundle: no ${rel(manifestPath)}; run \`bun run build\` first`);
	process.exit(2);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

// The nodes /tv loads, and the route files each one re-exports.
const nodes = new Map();
for (const key of Object.keys(manifest)) {
	if (!/^\.svelte-kit\/generated\/client(-optimized)?\/nodes\/\d+\.js$/.test(key)) continue;
	const text = readFileSync(join(root, key), 'utf8');
	const files = [...text.matchAll(/from\s*["']([^"']+)["']/g)].map((m) => rel(resolve(root, dirname(key), m[1])));
	if (files.some((f) => ROUTE_FILE.test(f) || ERROR_FILE.test(f))) nodes.set(key, files);
}
const errorNodes = new Set([...nodes].filter(([, files]) => files.some((f) => ERROR_FILE.test(f))).map(([k]) => k));
if (![...nodes.values()].flat().some((f) => f.startsWith('src/routes/tv/+page.'))) {
	console.error('tv-bundle: no client node for src/routes/tv/+page in the manifest');
	process.exit(2);
}

// Sizes: the client entries, the /tv nodes and the root error node, plus every chunk they import, statically or
// lazily (a lazy chunk is marked `lazy`, an extra's is listed but not counted).
const entries = Object.keys(manifest).filter(
	(k) => /generated\/client(-optimized)?\/app\.js$/.test(k) || /runtime\/client\/entry\.js$/.test(k)
);
const rows = new Map();
const seen = new Set();
const visit = (key, how) => {
	const chunk = manifest[key];
	if (seen.has(key) || !chunk) return;
	seen.add(key);
	const extra = EXTRA_SRC.test(chunk.src ?? key);
	const mark = extra ? 'extra, not counted' : how;
	const from = `${nodes.get(key)?.join(', ') ?? chunk.name ?? key}${mark ? `; ${mark}` : ''}`;
	for (const [kind, file] of [['js', chunk.file], ...(chunk.css ?? []).map((f) => ['css', f])]) {
		if (rows.has(file)) continue;
		const bytes = readFileSync(join(client, file));
		const row = { kind, file, from: kind === 'css' ? (mark ?? '') : from, raw: bytes.length, gz: gzipSync(bytes).length };
		rows.set(file, { ...row, counted: !extra });
	}
	for (const next of chunk.imports ?? []) visit(next, extra ? 'extra, not counted' : how);
	// The app entry lazily imports every route's node; only /tv's own (and the error page's) are /tv's.
	for (const next of chunk.dynamicImports ?? [])
		if (!NODE_KEY.test(next) || nodes.has(next)) visit(next, extra ? 'extra, not counted' : 'lazy');
};
const NODE_KEY = /^\.svelte-kit\/generated\/client(-optimized)?\/nodes\/\d+\.js$/;
// The nodes first, so a chunk is marked by the first node that needs it rather than by the entry's lazy route table.
const ordered = [...[...nodes.keys()].filter((k) => !errorNodes.has(k)), ...errorNodes, ...entries];
for (const key of ordered) visit(key, errorNodes.has(key) ? 'error page' : undefined);

// Denylist: every module the route files reach through value imports, static only.
const CODE = /\.(svelte|ts|js|mjs)$/;
function resolveSpec(from, spec) {
	if (spec.includes('?') || /^(\$(?!lib\b)|virtual:|node:|\/)/.test(spec)) return null;
	if (!spec.startsWith('.') && !spec.startsWith('$lib')) return spec;
	const base = spec.startsWith('$lib')
		? join(root, 'src/lib', spec.slice(4))
		: resolve(dirname(join(root, from)), spec);
	const stem = base.replace(/\.js$/, '');
	const tries = ['', '.ts', '.js', '.svelte.ts', '/index.ts', '/index.js'].map((ext) => base + ext);
	for (const p of [`${stem}.ts`, ...tries]) if (CODE.test(p) && existsSync(p)) return rel(p);
	return existsSync(base) ? rel(base) : null;
}
function valueImports(file, text) {
	if (file.endsWith('.css'))
		return [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/@import\s+(?:url\(\s*)?(['"])([^'"\n]+)\1/g)].map(
			(m) => m[2]
		);
	let code = file.endsWith('.svelte')
		? [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n')
		: text;
	code = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
	const specs = [];
	const IMPORT_FROM = /\b(import|export)\s+(type\s+)?((?:[\w$*\s,]|\{[^}]*\})*?)\s*from\s*(['"])([^'"\n]+)\4/g;
	for (const m of code.matchAll(IMPORT_FROM)) {
		// `import { type A, type B } from` names nothing at run time; a default or namespace beside the braces does.
		const names = m[3].replace(/\{[^}]*\}/, (b) => b.replace(/\btype\s+[\w$]+(\s+as\s+[\w$]+)?/g, ''));
		if (!m[2] && /[\w$*]/.test(names)) specs.push(m[5]);
	}
	for (const m of code.matchAll(/\bimport\s*(['"])([^'"\n]+)\1/g)) specs.push(m[2]);
	return specs;
}
/** Every module the seeds reach, each mapped to the module that imported it first. */
function walk(seeds) {
	const reached = new Map();
	const queue = [...new Set(seeds)];
	for (const f of queue) reached.set(f, null);
	while (queue.length) {
		const file = queue.shift();
		if (!(CODE.test(file) || file.endsWith('.css')) || !file.startsWith('src/')) continue;
		for (const spec of valueImports(file, readFileSync(join(root, file), 'utf8'))) {
			const id = resolveSpec(file, spec);
			if (id === null || reached.has(id)) continue;
			reached.set(id, file);
			queue.push(id);
		}
	}
	return reached;
}
const hits = [];
function deny(reached, rules) {
	const chain = (id) => {
		const path = [id];
		while (reached.get(path[0])) path.unshift(reached.get(path[0]));
		return path.join(' -> ');
	};
	for (const id of reached.keys()) {
		const rule = rules.find(([re]) => re.test(id));
		if (rule) hits.push({ id, rule: rule[1], chain: chain(id) });
	}
}
const next = NEXT_TV.filter((f) => existsSync(join(root, f)));
const walked = [...nodes].filter(([k]) => !errorNodes.has(k)).flatMap(([, files]) => files);
const reached = walk([...walked.filter((f) => f.startsWith('src/') && !ERROR_FILE.test(f)), ...next]);
deny(reached, DENY);
if (next.length) deny(walk(next), NEXT_DENY);

const sorted = [...rows.values()].sort((a, b) => b.gz - a.gz);
const total = { js: 0, css: 0 };
for (const r of sorted) if (r.counted) total[r.kind] += r.gz;
const kb = (n) => (n / 1000).toFixed(1);
console.log('kind   gz KB  raw KB  file  (source)');
for (const r of sorted) {
	const from = r.from ? `  (${r.from})` : '';
	console.log(`${r.kind.padEnd(4)} ${kb(r.gz).padStart(7)} ${kb(r.raw).padStart(7)}  ${r.file}${from}`);
}
const fails = [];
for (const kind of ['js', 'css']) {
	const ok = total[kind] < BUDGET[kind];
	console.log(`${kind} total ${kb(total[kind])} KB gz, budget < ${kb(BUDGET[kind])} KB: ${ok ? 'ok' : 'OVER'}`);
	if (!ok) fails.push(`${kind} ${kb(total[kind])} KB gz is over the ${kb(BUDGET[kind])} KB budget`);
}
// 04 §8 (TV-54): the one decorative image, the glow atlas. shortcut: its size only, not its ≤ 1024 px sides; read
// them too when the atlas lands (DL-BLD-06).
const atlas = join(root, 'static/tv/glow/atlas.webp');
if (existsSync(atlas)) {
	const bytes = statSync(atlas).size;
	const ok = bytes <= budgets.bundle.atlasBytes;
	console.log(`glow atlas ${kb(bytes)} KB, budget ≤ ${kb(budgets.bundle.atlasBytes)} KB: ${ok ? 'ok' : 'OVER'}`);
	if (!ok) fails.push(`glow atlas ${kb(bytes)} KB is over the ${kb(budgets.bundle.atlasBytes)} KB budget`);
} else console.log('glow atlas: not built yet (DL-BLD-06)');
for (const h of hits) fails.push(`denylisted module ${h.id} (${h.rule}) reached: ${h.chain}`);
console.log(`modules reached from the /tv route files: ${reached.size}`);

if (process.env.GITHUB_STEP_SUMMARY) {
	const md = [
		'### /tv bundle (ENC-FND-009)',
		'',
		`JS **${kb(total.js)} KB** gz (budget < ${kb(BUDGET.js)}), CSS **${kb(total.css)} KB** gz (budget < ${kb(BUDGET.css)})`,
		'',
		'| kind | gz KB | raw KB | file | source |',
		'|---|---:|---:|---|---|',
		...sorted.map((r) => `| ${r.kind} | ${kb(r.gz)} | ${kb(r.raw)} | \`${r.file}\` | ${r.from} |`),
		'',
		...(fails.length ? ['**Failures**', '', ...fails.map((f) => `- ${f}`)] : ['No failures.']),
		''
	];
	appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.join('\n'));
}
if (fails.length) {
	for (const f of fails) console.error(`tv-bundle: FAIL ${f}`);
	process.exit(1);
}
console.log('tv-bundle: pass');
