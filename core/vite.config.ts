import adapter from 'svelte-adapter-bun';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { browserslistToTargets } from 'lightningcss';
import { defineConfig } from 'vite';
import { paletteSlicePlugin } from './config/palette-slice-plugin';
import { chunkUrlPlugin } from './config/chunk-url-plugin';
import { serverImportPlugin } from './config/server-import-plugin';
import { tvIconsPlugin, tvSharedGroup } from './config/tv-chunks';
import pkg from './package.json' with { type: 'json' };

// Encore core — SvelteKit on Bun. `svelte-adapter-bun` is the one non-first-party seam
// (docs/ARCHITECTURE.md); if it proves rough, swap to @sveltejs/adapter-node under the Bun runtime.
export default defineConfig(({ command, isSsrBuild }) => ({
	// Unset in normal use. The test gallery gives each `vite dev` its own, or two dependency optimisers race on one.
	cacheDir: process.env.ENCORE_VITE_CACHE_DIR,
	// A trace .html Playwright writes there made `vite dev` reload every open page mid-test. The test gallery ignores
	// everything: it never edits a file, and a watcher per instance ran the box out of file handles (EMFILE). Not
	// `watch: null`, which the resolved config does not keep.
	server: {
		watch: { ignored: process.env.ENCORE_VITE_NO_WATCH ? ['**/*'] : ['**/tests/playwright/.artifacts/**'] }
	},
	// Scan every route at startup: a dependency found later re-bundles mid-session and breaks open pages (a 500).
	optimizeDeps: { entries: ['src/routes/**/+*.{svelte,ts}'] },
	// bun:sqlite is a Bun built-in — keep it external in VITE's SSR build. This does NOT reach the adapter:
	// svelte-adapter-bun re-bundles with its own rolldown call whose externals ignore this config, so
	// `/^bun:/` is added there by patches/svelte-adapter-bun@1.0.1.patch.
	ssr: { external: ['bun:sqlite'] },
	// The dev fixture door (D-32) is compiled in only here; CI checks the default build carries no `/api/dev/`.
	// The app's version (G-36's Version row) is package.json's.
	define: {
		__ENCORE_FIXTURES__: JSON.stringify(command === 'serve' || process.env.ENCORE_FIXTURES === '1'),
		__APP_VERSION__: JSON.stringify(pkg.version)
	},
	// Chrome 111 is the Android TV WebView floor (DS-04); newer CSS such as nesting is lowered at build (DS-15).
	css: {
		transformer: 'lightningcss',
		lightningcss: { targets: browserslistToTargets(['chrome 111', 'safari 16.4', 'firefox 128']) }
	},
	build: {
		cssMinify: 'lightningcss',
		// The (client) shell's sign face rides inlined in its CSS (#2701); everything else keeps Vite's default limit.
		assetsInlineLimit: (file: string) => (file.endsWith('asap-condensed-700.woff2') ? true : undefined),
		cssTarget: ['chrome111', 'safari16.4', 'firefox128'],
		target: ['chrome111', 'safari16.4', 'firefox128'],
		rollupOptions: {
			external: ['bun:sqlite'],
			// The client's chunks only (config/tv-chunks.ts); the server's stay as they were.
			...(isSsrBuild ? {} : { output: { codeSplitting: { groups: [tvSharedGroup] } } })
		}
	},
	plugins: [
		paletteSlicePlugin(),
		chunkUrlPlugin(),
		serverImportPlugin(),
		tvIconsPlugin(),
		// Tailwind v4 through its first-party Vite plugin, not PostCSS. Ordered BEFORE `sveltekit()` as
		// Tailwind's own SvelteKit guidance specifies. Keep it at a release whose peer range admits this
		// app's Vite major — `@tailwindcss/vite` only widened to `^8` in 4.2.2.
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force Svelte 5 runes mode project-wide (except node_modules libs).
				runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
			},
			// The toaster loads on the first toast (#1309), the Queue sheet with the Queue page inside it on the first open,
			// Songs' Ready shelf and Your songs on their first show, and the join screen only for a phone that has not joined (#1475), but
			// SvelteKit links a lazy component's CSS file up front on every route that imports it, so their styles ride in
			// their JS chunks instead and arrive with them. A cold /queue still gets them in the head.
			dynamicCompileOptions: ({ filename }) =>
				/[/\\](svelte-sonner|ui[/\\]sonner)[/\\]|[/\\](ui[/\\]QueueSheet|components[/\\](LibraryShelf|ManageRow|JoinLanding|ColourRing|YourSongs))\.svelte$|[/\\]\(phone\)[/\\]queue[/\\]\+page\.svelte$/.test(
					filename
				)
					? { css: 'injected' }
					: undefined,
			// The /components stories are `+page.devsvelte` routes: only `vite dev` treats that as a route file, so the
			// build has no server route, client node or CSS for them (#1143). `svelte-kit sync` resolves as a build.
			extensions: command === 'serve' ? ['.svelte', '.devsvelte'] : ['.svelte'],
			adapter: adapter(),
			// NO CUSTOM ALIASES. Both internal trees are reached through `$lib`, which SvelteKit provides:
			// `$lib/server` is server-only and SvelteKit REFUSES to bundle it into client code, failing the
			// build — a guarantee, not a convention. `$lib/contract` is the isomorphic contract imported by
			// both sides. Re-adding a `$server`/`$shared` alias would create a second route to the same
			// modules that the framework does not police, which is the hole this restructure closed.
			alias: {},
			// The server resolves each navigation's route, so the client ships no manifest of every page and a new
			// page no longer adds bytes to every route's JS (#1364).
			router: { resolution: 'server' }
		})
	]
}));
