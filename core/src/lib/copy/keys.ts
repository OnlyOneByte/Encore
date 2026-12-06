// AR-39: the keys the server sends instead of prose. Each surface renders its own sentence from them.
// The notice key list itself is the contract's (DL-BLD-25).
export { NOTICE_KEYS, type NoticeKey } from '$lib/contract/notices';

/** A notice's payload: `by` and `name` are display names; `what` is the raw wire value the renderer maps. */
export interface NoticeArgs {
	by: string;
	what?: string;
	name?: string;
}

/** Box warnings (`boxWarnings[].key`, D-13): `box.<k>` in en.ts, `tv.box.<k>` in en-tv.ts. */
export const BOX_KEYS = ['maker', 'storage'] as const;
export type BoxKey = (typeof BOX_KEYS)[number];
