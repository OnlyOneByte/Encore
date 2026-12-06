// A-14 Network and joining: whether this browser can open the join address. `no-cors` gives an opaque answer, which
// is enough: any answer means the address is reachable from here; a network error or the timeout means it isn't.
export async function browserReaches(
	origin: string,
	fetchFn: typeof fetch = fetch,
	timeoutMs = 5000
): Promise<boolean> {
	const ctrl = new AbortController();
	const timer = setTimeout(() => ctrl.abort(), timeoutMs);
	try {
		await fetchFn(`${origin}/`, { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal });
		return true;
	} catch {
		return false;
	} finally {
		clearTimeout(timer);
	}
}

/** The join link a QR carries, as the TV's (tv-snapshot.ts). */
export const joinLink = (origin: string, code: string): string => `${origin}/join/${encodeURIComponent(code)}`;
