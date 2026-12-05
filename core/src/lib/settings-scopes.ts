/*
 * THE OLD SETTINGS' SCOPES, and what a write to each one costs: The party is this room, This machine is every room
 * on this server (You moved to G-29's `/you`, ENC-YOU-090). One home, because every half reads it — each scope ROUTE takes its
 * own heading and its own blast-radius line from here, every card header on that route marks its scope from the
 * same string, and the two cross-links between scopes spell their hrefs from it. Two hand-kept copies of this
 * list drifted once already, into a guard whose job was to notice.
 *
 * KEYED, NOT ORDERED, which is the shape change from the `SETTINGS_TABS` array this replaces: there is no tablist
 * any more, so nothing iterates the three in a row. The route IS the scope, so each reader wants exactly one of
 * them by name.
 *
 * `blastRadius` carries NO terminal stop: it is the scope chip's accessible name, and the chip supplies the stop.
 */
/** The scope chip's marks, drawn by `SettingsMark` so `/tv` never ships them. */
export type ScopeMark = 'user' | 'users' | 'server';

export interface SettingsScope {
	/** The page heading. Names the scope, not the word "Settings" — the gear is the door, this is the place. */
	label: string;
	/** Who a write here reaches. Sentence case, no terminal stop. The scope chip's accessible name. */
	blastRadius: string;
	/** The scope chip's mark and its one or two words, which is all a sighted guest reads (#1468). */
	chip: { icon: ScopeMark; text: string };
	/** The one address for this scope. `/settings` IS the room scope, so a gear tap still costs one tap. */
	href: string;
}

export const SETTINGS_SCOPES = {
	room: {
		label: 'The party',
		blastRadius: 'Everyone in this room',
		chip: { icon: 'users', text: 'This room' },
		// ENC-ROOM-090 (#2821): the room scope is Room settings now; You and This machine link there.
		href: '/room'
	},
	server: {
		label: 'This machine',
		blastRadius: 'Every room on this server',
		chip: { icon: 'server', text: 'All rooms' },
		href: '/settings/server'
	}
} as const satisfies Record<string, SettingsScope>;
