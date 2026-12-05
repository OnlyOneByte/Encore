import { expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { at, read } from '$test';
import { formatRemaining } from '$lib/clock';
import type { MediaStatus } from '$lib/contract';
import {
	OVERDUE_LABEL,
	processStageLabel,
	processStageLabelAscii,
	stuckTurnsLines
} from '$lib/phrasing/process-phrasing';
import { NOW_SINGING, UP_NEXT } from '$lib/phrasing/turn-phrasing';
import { keyShiftLabel } from '$lib/song-facts';
import { ATTRACT_PHRASES } from '$lib/tv/phrases';
import { EVERYONES_UP, lobbyLine, LOBBY_HEADLINE, PROCESS_STEPS } from '$lib/tv/screen';

/*
 * guard: THE STAGE IS FOR THE ROOM (proposal 09). The TV shows the singer, the song, who's next and how to join.
 * Operator words — our data source, a music-theory key name, a setup warning — were deleted from it, and this
 * register keeps a deleted string from coming back in silence. Sources are read as TEXT with comments stripped,
 * because the prose in these files quotes the strings it retired.
 */
function strip(source: string): string {
	return source
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/\/\*[\s\S]*?\*\//g, '')
		.replace(/^\s*\/\/.*$/gm, '');
}

const tvFiles = [
	'src/routes/tv/+page.svelte',
	// Recursive, so a component in a subfolder of `lib/tv` is read too.
	...readdirSync(at('src/lib/tv'), { recursive: true, encoding: 'utf8' })
		.filter((f) => /\.(svelte|ts)$/.test(f))
		.map((f) => `src/lib/tv/${f.replaceAll('\\', '/')}`),
	// AR-37: the TV copy catalogue and the formatter it imports are TV sources too.
	'src/lib/copy/en-tv.ts',
	'src/lib/copy/format.ts',
	'src/lib/copy/keys.ts'
];
const tv = tvFiles.map((f) => ({ f, text: strip(read(f)) }));

test('no TV source carries a retired operator string', () => {
	const retired = [
		'LRCLIB',
		'Auto-transcribed',
		'From the video captions',
		'Pasted by hand',
		'No external IP',
		'Set the party address',
		'This TV needs one tap',
		'that track would not play'
	];
	const hits = tv.flatMap(({ f, text }) => retired.filter((s) => text.includes(s)).map((s) => `${f}: ${s}`));
	expect(hits).toEqual([]);
	// Non-vacuity: the census read the files the stage is drawn from.
	expect(tvFiles).toContain('src/lib/tv/JoinBadge.svelte');
});

test('the TV never names the key or the lyric source', () => {
	for (const { f, text } of tv) expect(text, f).not.toMatch(/soundingKey|provenanceLabel|ls-source/);
	// A key NAME typed in as a literal (`?? 'A minor'`) is the same regression by another road.
	const named = tv.filter(({ text }) => /\b[A-G][#b♯♭]? (major|minor)\b/.test(text)).map(({ f }) => f);
	expect(named).toEqual([]);
});

/*
 * STRUCTURE, NOT WORDING: an exact-string list stops only the words it lists, so a sub-line put back under new
 * words, or a reworded skip notice, walked past it. These hold the SHAPE: the deleted lines' classes stay deleted,
 * and the bad-file notice is the one line the spec gave it.
 */
test('the deleted notice lines stay deleted, whatever they would say', () => {
	// Every TV source, not just the page: `ls-source` was LyricsOverlay's line, and a notice can move into a component.
	for (const { f, text } of tv)
		for (const cls of ['ah-sub', 'ph-sub', 'ls-source']) expect(text, `${f}: ${cls}`).not.toContain(cls);
	// The page and its handoff (#1655), which between them hold the notices.
	const page = ['src/routes/tv/+page.svelte', 'src/lib/tv/tv-handoff.svelte.ts']
		.map((f) => tv.find((t) => t.f === f)!.text)
		.join('\n');
	// Proposal 11: the notice names WHOSE song it was (TvPlayer's one `onfailed`), never the browser's reason.
	expect(page).toContain("flashSkipNotice(`${singerName(failed?.singerId)}'s song wouldn't play`, failedId)");
	expect(page.match(/flashSkipNotice\(/g)?.length, 'one definition + the two skip notices').toBe(3);
});

/*
 * THE TV IS PLAIN ASCII (song-facts.ts's header): a typographic minus, arrow, dash, middot, ellipsis or curly
 * apostrophe is a codepoint a smart-TV browser's system fonts may not carry, and a missing glyph is a tofu box. So
 * NOTHING outside printable ASCII is drawn: a separator is ` - `, an ellipsis `...`, the apostrophe `'`, and a dot
 * (the lyric ball, the badge's live mark) is drawn in CSS. An allowlist of safe glyphs grew one glyph at a time, and
 * a list of banned blocks missed the next block over (`➜`). An HTML entity (`&rarr;`), a JS `\u` or `\x` escape, or
 * a CSS escape (`"\2192"`) is the same codepoint spelled in ASCII, so it is refused too. Held two ways: every TV
 * source as text, and the strings the TV imports from outside `lib/tv` as the values they really render. A COMPUTED
 * codepoint (`String.fromCharCode(0xb7)`, `String.raw`) is not caught by either: keep TV copy literal.
 *
 * The one escape allowed is `\u00a0`: the lower third and Up next join title and artist with `'\u00a0- '`, and an
 * NBSP is a space with no glyph to tofu. Only the escape, because a literal NBSP cannot be told from a space in
 * review.
 */
const NOT_TV_SAFE = /[^\t -~]|&#?[a-z0-9]+;/i;
const ESCAPE = /\\u(?!00a0|\{0*a0\})(?:\{[0-9a-f]+\}|[0-9a-f]{4})|\\x[89a-f][0-9a-f]/i;
// A CSS escape is `\` plus 1-6 hex digits; one above U+007F draws a non-ASCII glyph from a `content:` string.
const CSS_ESCAPE = /\\([0-9a-f]{1,6})/gi;
// Data, never drawn: the CJK punctuation ranges the lyric line-joiner matches against.
const NOT_DRAWN = /^\s*const CJK_JOINS = /;

const asciiHits = (files: { f: string; text: string }[]) =>
	files.flatMap(({ f, text }) =>
		text
			.split('\n')
			// A TRAILING line comment is prose too (`// no address yet → nothing to warn about`). `\s//\s` never
			// matches a URL, whose `//` follows a colon.
			.map((line) => line.replace(/\s\/\/\s.*$/, ''))
			.filter((line) => !NOT_DRAWN.test(line) && (NOT_TV_SAFE.test(line) || ESCAPE.test(line)))
			.map((line) => `${f}: ${line.trim()}`)
	);

test('no TV source draws a sign outside ASCII', () => {
	expect(asciiHits(tv)).toEqual([]);
});

test('AR-37: a non-ASCII sign in en-tv.ts fails the guard', () => {
	const f = 'src/lib/copy/en-tv.ts';
	const catalogue = tv.find((x) => x.f === f)!;
	expect(catalogue.text).toContain("getReady: 'Get ready'");
	for (const sign of ['·', '…', '’', '−', '\\u2026', '&middot;'])
		expect(asciiHits([{ f, text: catalogue.text.replace("'Get ready'", `'Get ready${sign}'`) }])).toHaveLength(1);
});

test('no TV style block spells a non-ASCII glyph as a CSS escape', () => {
	const hits = tv.flatMap(({ f, text }) =>
		[...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].flatMap(([, css]) =>
			[...css!.matchAll(CSS_ESCAPE)].filter(([, hex]) => parseInt(hex!, 16) > 0x7f).map(([esc]) => `${f}: ${esc}`)
		)
	);
	expect(hits).toEqual([]);
	// Non-vacuity: the census reached a style block.
	expect(tv.find((t) => t.f === 'src/lib/tv/TvProgress.svelte')!.text).toContain('<style>');
});

const STATUSES = Object.keys({
	queued: 1,
	downloading: 1,
	separating: 1,
	aligning: 1,
	ready: 1,
	failed: 1,
	canceled: 1
} satisfies Record<MediaStatus, 1>) as MediaStatus[];

test('every TV string built outside the TV sources is ASCII for signs too', () => {
	const rendered: string[] = [LOBBY_HEADLINE, NOW_SINGING, UP_NEXT, EVERYONES_UP];
	rendered.push(...PROCESS_STEPS, ...ATTRACT_PHRASES);
	for (const status of STATUSES)
		rendered.push(processStageLabelAscii(status), processStageLabelAscii(status, { pct: 40 }));
	// The lobby's headline and next line for a stuck turn (TvLobby, the page), every branch: no maker, my own turn,
	// one named singer, several. And the lobby line over its arms, which carries OVERDUE_LABEL and `next`.
	const name = (id: string) => (id === 'a' ? 'Theo' : 'Maya');
	for (const w of [
		{ making: 0, stuckSingerIds: ['a'], noMaker: true },
		{ making: 0, stuckSingerIds: ['a'], noMaker: false },
		{ making: 0, stuckSingerIds: ['a', 'b'], noMaker: false }
	]) {
		for (const me of [null, 'a']) {
			const lines = stuckTurnsLines(w, name, me);
			rendered.push(lines!.headline, lines!.next);
			for (const [processing, overdue] of [
				[true, false],
				[true, true],
				[false, false]
			])
				rendered.push(lobbyLine(processing!, overdue!, lines!.next) ?? '');
		}
	}
	rendered.push(OVERDUE_LABEL, lobbyLine(true, false) ?? '');
	for (let s = -12; s <= 12; s++) rendered.push(keyShiftLabel(s) ?? '');
	expect(rendered.filter((s) => NOT_TV_SAFE.test(s))).toEqual([]);
	expect(keyShiftLabel(-2)).toBe('Key -2');
	// The phone's time left keeps its typographic minus, and the TV draws no time left (D-44: a line or nothing).
	expect(formatRemaining(6, 8)).toBe('−0:02');
	for (const { f, text } of tv) expect(text, f).not.toMatch(/\bformatRemaining\b/);
	// The same for the stage line: the phone's `Making karaoke…`, the TV's `Making karaoke...`.
	expect(processStageLabel('queued')).toBe('Making karaoke…');
	expect(processStageLabelAscii('queued')).toBe('Making karaoke...');
	for (const { f, text } of tv) expect(text, f).not.toMatch(/\bprocessStageLabel\b/);
	expect(tv.find((t) => t.f === 'src/lib/tv/TvLobby.svelte')!.text).toContain('processStageLabelAscii(');
});

// The room scope's page went with the Room settings switch (#2821); C-02 and C-03 hold its words now.
test('the machine settings speak guest words, and state the scope once, in the header', () => {
	const f = 'src/routes/(phone)/settings/server/+page.svelte';
	const page = strip(read(f));
	expect(page, f).not.toContain('<Card.Scope>');
	for (const old of ['>Rotation<', 'Kick out after', 'Grace period', 'Process quality', 'Quality ceiling', 'No cap'])
		expect(page, `${f}: ${old}`).not.toContain(old);
	// The row rules are the settings shell's, which every scope draws with (#1403).
	expect(read('src/lib/ui/SettingsScope.svelte')).toMatch(/\.panel :global\(\.value\) \{\s*white-space: nowrap;/);
	expect(strip(read('src/lib/components/GuidingTrack.svelte'))).not.toContain('Guiding track');
});

test("the unreachable-address notice is the host's: /settings/server says it, and no TV screen does (redesign T6)", () => {
	// join-address.ts is where the words live, for settings to import.
	for (const { f, text } of tv.filter((t) => !t.f.endsWith('join-address.ts')))
		expect(text, `${f} draws the host notice`).not.toMatch(/badqr|UNREACHABLE_JOIN/);
	expect(read('src/routes/(phone)/settings/server/+page.svelte')).toContain('{UNREACHABLE_JOIN}');
});
