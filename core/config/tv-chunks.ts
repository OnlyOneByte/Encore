import type { Plugin } from 'vite';

// How the client build cuts the TV's code into chunks. Every chunk is a request and a gzip frame of its own, so the
// TV's many small ones cost more than their code.

/** The TV's own copy of an icon is the icon's file with this query. */
export const TV_ICON = '?tv-icon';
/** The TV's code: both TVs' routes and `src/lib/tv/`. */
const TV_CODE = /[/\\]src[/\\](lib|routes)[/\\]tv[/\\]/;
const ICON = /[/\\]src[/\\]lib[/\\]components[/\\]enc[/\\]icons[/\\][^/\\]+\.svelte$/;
/** A TV extra's render path, which loads with a dynamic import() only while it is on (`tv/extras-load.ts`). */
const EXTRA = /[/\\]src[/\\]lib[/\\]tv[/\\]extras[/\\]/;
/** The TV's own modules an extra may share: `src/lib/tv/` outside the extras, and the TV's words. */
const TV_OWN = /[/\\]src[/\\]lib[/\\](tv[/\\]|copy[/\\]en-tv\.ts$)/;

/** The TV's icons are its own copies in the client build. Each icon the phones share is its own small chunk (about
 *  23 of them on the new TV); a copy only the TV imports rides in the TV's chunk instead, and the phones keep theirs
 *  as they are. An icon's copy brings copies of the icons it uses (`Tube`). */
export function tvIconsPlugin(): Plugin {
	return {
		name: 'encore-tv-icons',
		apply: 'build',
		enforce: 'pre',
		async resolveId(source, importer, options) {
			if (!importer || this.environment.config.consumer !== 'client' || !source.endsWith('.svelte')) return null;
			if (!TV_CODE.test(importer.split('?')[0]!) && !importer.endsWith(TV_ICON)) return null;
			const found = await this.resolve(source, importer, { ...options, skipSelf: true });
			return found && !found.external && ICON.test(found.id) ? `${found.id}${TV_ICON}` : null;
		}
	};
}

interface ChunkingContext {
	getModuleInfo(
		id: string
	): { importers: readonly string[]; dynamicImporters: readonly string[]; importedIds: readonly string[] } | null;
}

/** The TV's own plain modules that an extra imports too (the frame clock, the song wash, the cheer queue): each was a
 *  chunk of its own, shared by the new TV and one extra or another, and they are one chunk now. Only a module that
 *  imports nothing at run time: a group takes what its modules import along with them, and that would move the Svelte
 *  runtime, which every page shares, into it. */
export const tvSharedGroup = {
	name: (id: string, ctx: ChunkingContext) => {
		if (!TV_OWN.test(id) || EXTRA.test(id) || id.endsWith('.svelte')) return null;
		const info = ctx.getModuleInfo(id);
		if (!info || info.importedIds.length) return null;
		return [...info.importers, ...info.dynamicImporters].some((i) => EXTRA.test(i)) ? 'tv-shared' : null;
	}
};
