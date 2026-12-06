// Surface split lint rules (AR-06, AR-36, TV-29). Kept apart from eslint.config.mjs so the unit test can lint
// against these exact blocks without the type-aware ones.

// Matches `$lib/<dir>`, a relative `../<dir>` and any `…/lib/<dir>`, with or without a deeper path.
const lib = (dir) => `^(\\$lib/|(\\.\\./)+|.*/lib/)${dir}(/|$)`;

const AR06 = 'AR-06: library code is split by surface';

const TV_IMPORTS = {
	paths: [
		{ name: 'svelte-sonner', message: `${AR06}; no toasts on /tv.` },
		{ name: 'qrcode', message: `${AR06}; the TV QR SVG is rendered on the server.` },
		{ name: '@lucide/svelte', message: `${AR06}; import one icon from @lucide/svelte/icons/<name>, not the barrel.` }
	],
	patterns: [
		{ regex: lib('(client|admin)'), message: `${AR06}; /tv must not import client or admin code.` },
		{
			regex: lib('components/ui/(dialog|alert-dialog|input-otp|toggle-group|chart|native-select|slider)'),
			message: `${AR06}; that UI primitive is not used on /tv.`
		},
		{ regex: lib('components/enc/sheet'), message: `${AR06}; sheets are not used on /tv.` },
		{ regex: lib('copy/en-admin'), message: 'AR-37a: admin copy is imported only by admin code.' }
	]
};

const CLIENT_IMPORTS = {
	patterns: [
		{ regex: lib('(admin|tv)'), message: `${AR06}; client code must not import admin or tv code.` },
		{ regex: lib('copy/en-admin'), message: 'AR-37a: admin copy is imported only by admin code.' }
	]
};

const ADMIN_IMPORTS = {
	patterns: [{ regex: lib('(client|tv)'), message: 'ADM-SH-01: admin code must not import client or tv code.' }]
};

const PARTY_IMPORTS = {
	paths: ['svelte-sonner', 'bits-ui', '@lucide/svelte'].map((name) => ({
		name,
		message: `${AR06}; src/lib/party is UI-free.`
	})),
	patterns: [
		{ regex: lib('(components|client|admin|tv)'), message: `${AR06}; src/lib/party is UI-free.` },
		{ regex: lib('server'), message: `${AR06}; src/lib/party is shared with the browser, so no server code.` },
		{ regex: '^@lucide/svelte/', message: `${AR06}; src/lib/party is UI-free.` }
	]
};

// TVS-25: frames go through onFrame(); holds are setTimeouts (the new TV's through rotation-clock.ts). Nothing else.
const TV29 = 'TV-29: one rAF scheduler; register through onFrame() in $lib/tv/frame.ts.';
const TV_SCHEDULERS = ['requestAnimationFrame', 'setInterval', 'requestIdleCallback'];
const TV_GLOBALS = TV_SCHEDULERS.map((name) => ({ name, message: TV29 }));
const TV_PROPERTIES = ['window', 'globalThis', 'self'].flatMap((object) =>
	TV_SCHEDULERS.map((property) => ({ object, property, message: TV29 }))
);

// shortcut: today's TV runs its own loops; the TV switch PR (ENC-TVC-090, #2154) deletes these files and this list.
const TV_LEGACY_LOOPS = [
	'src/lib/tv/LyricsOverlay.svelte',
	'src/lib/tv/TvPlayer.svelte',
	'src/lib/tv/TvTonight.svelte',
	'src/lib/tv/VisualizerStage.svelte',
	'src/routes/tv/+page.svelte'
];

// shortcut: today's TV components predate the copy catalogue; each leaves this list when its switch PR replaces it.
const TV_LEGACY_COPY = [
	'JoinBadge',
	'LyricsOverlay',
	'Reactions',
	'TvAttract',
	'TvAudioNotice',
	'TvBoard',
	'TvCopyChip',
	'TvIcon',
	'TvLobby',
	'TvNowBar',
	'TvPlayer',
	'TvProgress',
	'TvTakeover',
	'TvTonight',
	'TvWordsOnly',
	'VisualizerStage'
].map((name) => `src/lib/tv/${name}.svelte`);

// Text a user would read: element text, and the attributes a screen reader or tooltip shows.
const UI_ATTRS = new Set(['aria-label', 'title', 'placeholder', 'alt', 'label']);

function ariaHidden(node) {
	for (let n = node.parent; n; n = n.parent) {
		if (n.type !== 'SvelteElement') continue;
		const attr = n.startTag.attributes.find((a) => a.type === 'SvelteAttribute' && a.key.name === 'aria-hidden');
		if (!attr) continue;
		const v = attr.value.length === 1 && attr.value[0].type === 'SvelteLiteral' ? attr.value[0].value : 'true';
		if (v !== 'false') return true;
	}
	return false;
}

const noLiteralUiStrings = {
	meta: {
		type: 'suggestion',
		docs: { description: 'AR-36: UI text comes from $lib/copy, never literal strings in markup.' },
		schema: [],
		messages: { literal: 'AR-36: use a copy key from $lib/copy instead of the literal "{{text}}".' }
	},
	create(context) {
		const report = (node, text) =>
			context.report({ node, messageId: 'literal', data: { text: text.trim().slice(0, 40) } });
		return {
			SvelteText(node) {
				if (!/\S/.test(node.value)) return;
				if (node.parent.type === 'SvelteStyleElement' || node.parent.type === 'SvelteScriptElement') return;
				if (!ariaHidden(node)) report(node, node.value);
			},
			SvelteAttribute(node) {
				if (!UI_ATTRS.has(node.key.name)) return;
				const text = node.value.map((v) => (v.type === 'SvelteLiteral' ? v.value : '')).join('');
				if (/\S/.test(text) && !ariaHidden(node)) report(node, text);
			}
		};
	}
};

// 02 C8 deviation (DL-BLD-03): new-screen code uses only the Encore button set, and C-BTN-02's disabled-with-reason.
const ENC_VARIANTS = ['primary', 'secondary', 'quiet', 'add', 'ok', 'danger'];
const ENC_SIZES = ['action', 'tall', 'tap', 'icon'];
const BUTTON_MODULE = /(^|\/)components\/ui\/button(\/index(\.js)?|\/button\.svelte)?$/;

/** Every string an expression can evaluate to, where that is knowable: `a ? 'x' : 'y'`, `a && 'x'`, `a ?? 'x'`. */
function stringsOf(expr) {
	if (!expr) return [];
	if (expr.type === 'Literal') return typeof expr.value === 'string' ? [expr.value] : [];
	if (expr.type === 'TemplateLiteral' && expr.expressions.length === 0) return [expr.quasis[0].value.cooked];
	if (expr.type === 'ConditionalExpression') return [...stringsOf(expr.consequent), ...stringsOf(expr.alternate)];
	if (expr.type === 'LogicalExpression') return [...stringsOf(expr.left), ...stringsOf(expr.right)];
	return [];
}
const valuesOf = (attr) => {
	if (attr.type !== 'SvelteAttribute' || attr.value.length !== 1) return [];
	const [v] = attr.value;
	return v.type === 'SvelteLiteral' ? [v.value] : v.type === 'SvelteMustacheTag' ? stringsOf(v.expression) : [];
};
/** `Button`, `B.Root` and the like, as the element tag spells it. */
const tagName = (n) =>
	n.type === 'Identifier'
		? n.name
		: n.type === 'SvelteMemberExpressionName'
			? `${tagName(n.object)}.${n.property.name}`
			: '';

const encButtonProps = {
	meta: {
		type: 'problem',
		docs: { description: '02 C8: new screens use the Encore button set, and a disabled button says why.' },
		schema: [],
		messages: {
			variant: '02 C8: Button variant "{{v}}" is the old set; new screens use {{allowed}}.',
			size: '02 C8: Button size "{{v}}" is the old set; new screens use {{allowed}}.',
			reason: 'C-BTN-02: a disabled Button needs disabledReason, shown beside it.'
		}
	},
	create(context) {
		// The tags that render ui/button: `Button` always, plus whatever the file imports it as (`{ Button as B }`,
		// `{ Root }`, the default of button.svelte, or `* as B` used as `B.Button` / `B.Root`).
		const tags = new Set(['Button']);
		const elements = [];
		const check = (node) => {
			const attrs = node.startTag.attributes.filter((a) => a.key && a.type !== 'SvelteSpreadAttribute');
			const named = (k) => attrs.find((a) => a.key.name === k);
			for (const [key, allowed] of [
				['variant', ENC_VARIANTS],
				['size', ENC_SIZES]
			]) {
				const attr = named(key);
				for (const v of attr ? valuesOf(attr) : [])
					if (!allowed.includes(v))
						context.report({ node: attr, messageId: key, data: { v, allowed: allowed.join('|') } });
			}
			const disabled = named('disabled');
			const value = disabled?.type === 'SvelteAttribute' ? disabled.value : [];
			const isFalse =
				value.length === 1 && value[0].expression?.type === 'Literal' && value[0].expression.value === false;
			if (disabled && !isFalse && !named('disabledReason')) context.report({ node: disabled, messageId: 'reason' });
		};
		return {
			ImportDeclaration(node) {
				if (!BUTTON_MODULE.test(node.source.value)) return;
				for (const s of node.specifiers) {
					if (s.type === 'ImportNamespaceSpecifier')
						['Button', 'Root'].forEach((m) => tags.add(`${s.local.name}.${m}`));
					else if (s.type === 'ImportDefaultSpecifier') tags.add(s.local.name);
					else if (['Button', 'Root'].includes(s.imported.name)) tags.add(s.local.name);
				}
			},
			SvelteElement(node) {
				if (node.kind === 'component') elements.push(node);
			},
			// Imports may follow the markup in source order, so tags are matched once the file is read.
			'Program:exit'() {
				for (const node of elements) if (tags.has(tagName(node.name))) check(node);
			}
		};
	}
};

const NOT_SERVER = ['**/*.server.ts'];

export const surfaceRules = [
	{
		files: ['src/lib/tv/**', 'src/routes/tv/**'],
		ignores: NOT_SERVER,
		rules: { 'no-restricted-imports': ['error', TV_IMPORTS] }
	},
	{
		files: ['src/lib/client/**', 'src/routes/(client)/**', 'src/routes/(moment)/**'],
		rules: { 'no-restricted-imports': ['error', CLIENT_IMPORTS] }
	},
	{ files: ['src/lib/admin/**', 'src/routes/admin/**'], rules: { 'no-restricted-imports': ['error', ADMIN_IMPORTS] } },
	{ files: ['src/lib/party/**'], rules: { 'no-restricted-imports': ['error', PARTY_IMPORTS] } },
	{
		files: ['src/lib/tv/**', 'src/routes/tv/**'],
		ignores: ['src/lib/tv/frame.ts', ...NOT_SERVER, ...TV_LEGACY_LOOPS],
		rules: {
			'no-restricted-globals': ['error', ...TV_GLOBALS],
			'no-restricted-properties': ['error', ...TV_PROPERTIES]
		}
	},
	{
		files: ['src/lib/{client,admin,tv,components/enc}/**/*.svelte', 'src/routes/admin/sign-in/**/*.svelte'],
		ignores: TV_LEGACY_COPY,
		plugins: { encore: { rules: { 'no-literal-ui-strings': noLiteralUiStrings } } },
		rules: { 'encore/no-literal-ui-strings': 'warn' }
	},
	{
		// shortcut: no new route exists yet; each joins this list in the PR that creates it.
		files: ['src/lib/{client,admin,tv,components/enc}/**/*.svelte', 'src/routes/admin/sign-in/**/*.svelte'],
		plugins: { 'encore-c8': { rules: { 'enc-button-props': encButtonProps } } },
		rules: { 'encore-c8/enc-button-props': 'error' }
	}
];
