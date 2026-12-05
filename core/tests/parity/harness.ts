// Prototype-page preparation for the parity project: the app's fonts (QA-03) and no Dev chrome (QA-04).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';

const coreRoot = fileURLToPath(new URL('../..', import.meta.url));

export type Surface = 'client' | 'admin' | 'tv';

/** The prototype side's viewports. The app TV is drawn at 960 × 540 (04 §2), so TV pairs are behaviour-only. */
export const VIEWPORTS = {
	p390: { width: 390, height: 844 },
	p320: { width: 320, height: 640 },
	t768: { width: 768, height: 1024 },
	w1280: { width: 1280, height: 800 },
	tv1080: { width: 1920, height: 1080 }
} as const;
export const APP_TV_VIEWPORT = { width: 960, height: 540 };

/** QA-04: a whole screen may differ in 1.0 % of pixels; a song card (C2), compared card by card, in 0.1 %. */
export const SCREEN_MAX_DIFF = 0.01;
export const SONG_CARD_MAX_DIFF = 0.001;

/** One prototype-vs-app pair (QA-01). `proto` is relative to the pinned copy; `app` is null when 01 §2 names no route. */
export interface Pair {
	screen: string;
	name: string;
	proto: string | null;
	app: string | null;
	viewports: (keyof typeof VIEWPORTS)[];
	mode: 'visual' | 'behaviour';
}

/** QA-04: what a screen's spec §2 says to mask, painted over on both sides (each side's own selectors). */
export const PAIR_MASKS: Record<string, { proto: string[]; app: string[] }> = {
	// G-24 §2: the countdown digit, the singing timer, progress fill, lyric lines and the cheers line. The fill's
	// whole bar is masked, so both boxes are one size whatever the clock.
	'G-24': {
		proto: ['#cd', '#sgT', '.prog:has(#sgProg)', '#lyCur', '#lyNxt', '#sgCh'],
		app: [
			'[data-mask="count"]',
			'[data-mask="time"]',
			'[data-mask="progress"]',
			'[data-mask="lyric"]',
			'[data-region="turn-cheers"]'
		]
	}
};

/** Why a pair's app side can't be compared yet, or null once its new screen serves (QA-01: skipped, not failed).
 *  Only a missing route or an old screen skips: any other error response throws, so a broken new screen fails. */
export async function appSkipReason(page: Page, url: string, screen?: string): Promise<string | null> {
	// S-04's `state=loading` streams a load that never settles, so the page never fires `load`: it is read once drawn.
	const held = new URL(url).searchParams.get('state')?.split(',').includes('loading');
	const res = await page.goto(url, held ? { waitUntil: 'commit' } : undefined);
	if (held) await page.locator('main').first().waitFor();
	// A 404 is S-03's own screen, and a phone pair's on purpose when it opens something that isn't there (the
	// prototype's `nobody` / `nope`, as C-11's Unknown); for any other pair it is a route not served yet.
	const path = new URL(url).pathname;
	const missing = !path.startsWith('/admin') && /\/(nobody|nope)$/.test(path);
	if (res?.status() === 404 && screen !== 'S-03' && !missing) return `app route 404: ${url}`;
	// Those 404s and S-02's asked-for 500 (`state=error`) are the screen under test, so they go on to the new-screen
	// check: until switch group 1 (#2000) a built box still draws the old page for them, and the pair skips.
	const asked =
		(res?.status() === 404 && (screen === 'S-03' || missing)) ||
		(res?.status() === 500 && new URL(url).searchParams.get('state') === 'error');
	if (res && !res.ok() && !asked) throw new Error(`app route ${url} answered ${res.status()}`);
	// The TV's new screens carry `data-ui="enc-tv"` (TvApp), once its scene has rendered over the socket.
	if (screen?.startsWith('T-')) {
		const tv = page.locator('[data-ui="enc-tv"][data-screen]');
		const drawn = await tv.waitFor({ timeout: 10_000 }).then(
			() => true,
			() => false
		);
		return drawn ? null : `not the new screen yet: ${url}`;
	}
	if ((await page.locator('[data-ui="enc"]').count()) === 0) return `not the new screen yet: ${url}`;
	return null;
}

export interface CssSource {
	path: string;
	css: string;
}

export interface AppFonts {
	/** Every `@font-face` rule the app ships, with its font files inlined as data: URLs. */
	faces: string;
	sign: string;
	body: string;
}

const FONT_MIME: Record<string, string> = {
	'.woff2': 'font/woff2',
	'.woff': 'font/woff',
	'.ttf': 'font/ttf',
	'.otf': 'font/otf'
};

/** The app's CSS: its copied tokens first, then everything under src/, so the app's own declarations win. */
export function appCssSources(root = coreRoot): CssSource[] {
	const src = join(root, 'src');
	const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
		.filter((f) => f.endsWith('.css'))
		.sort()
		.map((f) => join(src, f));
	const tokens = join(root, 'design', 'tokens', 'tokens.css');
	return [...(existsSync(tokens) ? [tokens] : []), ...files].map((path) => ({ path, css: readFileSync(path, 'utf8') }));
}

const uncomment = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

function lastValue(sources: CssSource[], re: RegExp): string | undefined {
	let found: string | undefined;
	for (const { css } of sources) for (const m of uncomment(css).matchAll(re)) found = m[1].trim();
	return found;
}

/** Fonts are inlined so the prototype's origin needs no CORS from the app's. A missing file throws. */
function inlineUrls(face: string, cssPath: string, staticDir: string): string {
	return face.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, _q, ref: string) => {
		if (/^(data:|https?:)/.test(ref)) return whole;
		const file = ref.startsWith('/') ? join(staticDir, ref) : resolve(dirname(cssPath), ref.split(/[?#]/)[0]);
		const mime = FONT_MIME[extname(file)] ?? 'application/octet-stream';
		return `url("data:${mime};base64,${readFileSync(file).toString('base64')}")`;
	});
}

export function fontsFromCss(sources: CssSource[], staticDir = join(coreRoot, 'static')): AppFonts {
	// `block`, not the app's `optional`: a face injected after first paint would otherwise never be used, and the
	// comparison would be against the fallback.
	const faces = sources.flatMap(({ path, css }) =>
		[...uncomment(css).matchAll(/@font-face\s*\{[^}]*\}/g)].map((m) =>
			inlineUrls(m[0], path, staticDir).replace(/font-display\s*:\s*optional/g, 'font-display: block')
		)
	);
	// shortcut: until the app declares --enc-font-family-* (phase 2), both roles take the app's body stack.
	const bodyStack = lastValue(sources, /(?:^|[}\s])body\s*\{[^}]*?font-family\s*:\s*([^;}]+)/g);
	const sign = lastValue(sources, /--enc-font-family-sign\s*:\s*([^;}]+)/g) ?? bodyStack;
	const body = lastValue(sources, /--enc-font-family-body\s*:\s*([^;}]+)/g) ?? bodyStack;
	if (!sign || !body) throw new Error('the app declares no font family to give the prototype');
	return { faces: faces.join('\n'), sign, body };
}

export const appFonts = (): AppFonts => fontsFromCss(appCssSources());

/** QA-03: the prototype draws in the app's typefaces, so a diff is layout, not font. */
export async function injectAppFonts(page: Page, fonts: AppFonts = appFonts()): Promise<void> {
	await page.addStyleTag({
		content: `${fonts.faces}\n:root{--enc-font-family-sign:${fonts.sign} !important;--enc-font-family-body:${fonts.body} !important}`
	});
	await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** The prototypes' own scaffolding: the Dev toggle and panel on every surface, and the client's device frame,
 *  status bar and side notes. Admin reuses `.page` and `.sbar` as content, so the frame rules key on `figure.device`. */
export const DEV_CHROME_CSS = `
.devt,.devp{display:none!important}
.page:has(>figure.device)>.side,figure.device .sbar{display:none!important}
.page:has(>figure.device){display:block!important;max-width:none!important;margin:0!important;padding:0!important}
figure.device{padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;background:transparent!important}
figure.device>.screen{width:100%!important;height:100vh!important;border-radius:0!important}
`;

/** QA-04: hide the Dev chrome before a visual comparison. */
export async function hideDevChrome(page: Page): Promise<void> {
	await page.addStyleTag({ content: DEV_CHROME_CSS });
}
