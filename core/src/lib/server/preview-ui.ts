// The new phone screens before their switch PRs (DL-BLD-58): built into every bundle, but served only in a dev build
// or on a box started with ENCORE_PREVIEW_UI=1, so the owner can try them on a real box while guests get a 404. Each
// switch PR drops the guard for its routes: for (client), by adding them to `SWITCHED`. See
// docs/FRONTEND.md#route-groups.
import { error } from '@sveltejs/kit';

/** Read once, at start. Vite sets DEV in `vite dev`; a build, and the unit tests, read it as not dev. */
const PREVIEW = import.meta.env.DEV === true || process.env.ENCORE_PREVIEW_UI?.trim() === '1';

/** Are the new screens being previewed? `/tv?ui=next` serves the new TV only then (ENC-TVF-001), and the admin gate
 *  sends a signed-out browser to the new sign-in only then (ENC-ADMA-001). */
export const previewUi = (): boolean => PREVIEW;

/** 404 unless the new screens are being previewed. */
export function requirePreviewUi(preview = PREVIEW): void {
	if (!preview) error(404, 'Not found');
}

/** The (client) and (moment) paths that have switched (PH-01): live for everyone, previewed or not. A switch PR adds its
 *  group's paths here. Each entry is that path and everything under it ('/line' is /line and /line/…; '/' is only the
 *  root). Group 1, the join (ENC-JOIN-090): G-02 at /join, G-01/G-03/G-04 under it. Groups 2–6 switch together
 *  (#2007, EncoreUI-Assets #4): group 2's The line at /line and the drawer's cold /now; group 3's Discover at /,
 *  Search, Browse, Crates (and each crate), Surprise and the cold song sheet at /song; groups 4–6's /turn,
 *  /playlists, /you, /ended and /removed. */
export const SWITCHED: readonly string[] = [
	'/join',
	'/line',
	'/now',
	'/',
	'/search',
	'/browse',
	'/crates',
	'/surprise',
	'/song',
	// Groups 4–6: Turns' moments, Playlists, You, Party's over and Removed.
	'/turn',
	'/playlists',
	'/you',
	'/ended',
	'/removed',
	// ENC-ROOM-090 (#2821): Room settings, setup and host (C-01 to C-14, C-22 to C-25, H-03, H-04, H-08 to H-10).
	'/room'
];

export function isSwitched(path: string, switched: readonly string[] = SWITCHED): boolean {
	return switched.some((s) => path === s || (s !== '/' && path.startsWith(`${s}/`)));
}

/** The (client) guard: a switched path is served to everyone; any other is 404 unless previewed. */
export function requirePreviewUiFor(path: string, preview = PREVIEW, switched: readonly string[] = SWITCHED): void {
	if (!isSwitched(path, switched)) requirePreviewUi(preview);
}
