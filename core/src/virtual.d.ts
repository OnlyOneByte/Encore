declare module 'virtual:toaster-url' {
	/** The toaster chunk's URL (`config/chunk-url-plugin.ts`). */
	const url: string;
	export default url;
}
declare module 'virtual:enc-toaster-url' {
	/** The same toaster chunk, as the new screens import it (`config/chunk-url-plugin.ts`). */
	const url: string;
	export default url;
}
declare module 'virtual:error-moment' {
	/** The error page's moment on the server; `undefined` in the client, which imports it lazily
	 *  (`config/server-import-plugin.ts`). */
	const moment: typeof import('$lib/client/moment/error-moment') | undefined;
	export default moment;
}
declare module 'virtual:tv-tonight-url' {
	/** TvTonight's chunk URL (`config/chunk-url-plugin.ts`). */
	const url: string;
	export default url;
}
