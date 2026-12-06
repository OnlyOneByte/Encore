import type { Plugin } from 'vite';

/** Each virtual module is one module's namespace on the server and `undefined` in the client, by its path under `src/`.
 *  The client imports it lazily instead: a static import anywhere in the client graph would put it back in the page's
 *  chunk, and a dead `import.meta.env.SSR` branch keeps it too, since its CSS is a side effect. */
const MODULES: Record<string, string> = {
	// The root +error.svelte's S-02 and S-03, which the client loads on every route (`error-moment.ts`).
	'virtual:error-moment': 'lib/client/moment/error-moment.ts'
};

export function serverImportPlugin(): Plugin {
	return {
		name: 'encore-server-import',
		resolveId: (id) => (id in MODULES ? `\0${id}` : undefined),
		load(id) {
			const src = id.startsWith('\0') ? MODULES[id.slice(1)] : undefined;
			if (!src) return;
			if (this.environment.config.consumer !== 'server') return 'export default undefined;';
			return `import * as m from ${JSON.stringify(`/src/${src}`)};\nexport default m;`;
		}
	};
}
