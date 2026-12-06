// D-33 joins for probes that join over HTTP rather than through the join screen: the `JoinRequest` body, and the
// active room's code for a probe that has only a core URL (03 §D-33).
import { randomUUID } from 'node:crypto';

/** A first-time join as `name`, with its own `opId`. */
export function joinData(code: string, name: string, slot = 1): Record<string, unknown> {
	return { code, opId: randomUUID(), name, slot };
}

/** A returning join: no name, no slot; the phone's cookies prove who it is. */
export function returningData(code: string): Record<string, unknown> {
	return { code, opId: randomUUID(), returning: true };
}

/** Join the active room over HTTP as `name`: the singer's id and the `encore_singer` cookie as a browser sends it.
 *  Then Start the party (D-39), as the room's first guest would on H-03: a box on the new screens holds every song
 *  until someone does. `start: false` leaves the party unstarted. */
export async function joinOverHttp(
	baseURL: string,
	name: string,
	slot = 1,
	{ start = true }: { start?: boolean } = {}
): Promise<{ id: string; cookie: string }> {
	const r = await fetch(`${baseURL}/api/join`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(joinData(await activeRoomCode(baseURL), name, slot))
	});
	if (!r.ok) throw new Error(`join failed for ${name}: ${r.status} ${await r.text()}`);
	const body = (await r.json()) as { data: { me: { singerId: string } } };
	const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0]!;
	if (start) await startParty(baseURL, cookie);
	return { id: body.data.me.singerId, cookie };
}

/** `POST /api/room/start` as this singer. Once a night: after the first, the answer is `409 stale`, which is fine. */
export async function startParty(baseURL: string, cookie: string): Promise<void> {
	const r = await fetch(`${baseURL}/api/room/start`, { method: 'POST', headers: { cookie } });
	if (!r.ok && r.status !== 409) throw new Error(`Start the party failed: ${r.status} ${await r.text()}`);
}

/** The active room's join code, as the TV serves it: the new TV's first paint (a previewed core), else the old
 *  TV's QR address (`…/join/CODE`, D-33), where `?ui=next` redirects. */
export async function activeRoomCode(baseURL: string): Promise<string> {
	const html = await (await fetch(`${baseURL}/tv?ui=next`)).text();
	// D-19's shape (#2502): 4 letters then 2 digits.
	const code = html
		.match(/\/join\/([A-Z]{4}[0-9]{2})|data-tv-code="([A-Z]{4}[0-9]{2})"/)
		?.slice(1)
		.find(Boolean);
	if (!code) throw new Error(`no room code in ${baseURL}/tv`);
	return code;
}
