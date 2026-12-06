// A-14: this browser's reach check, and the QR's join link.
import { expect, test } from 'bun:test';
import { browserReaches, joinLink } from '$lib/admin/network';

test('A-14 §6: any answer, opaque included, is reachable; a network error or the timeout is not', async () => {
	const seen: RequestInit[] = [];
	const answers = (async (_url: string, init: RequestInit) => {
		seen.push(init);
		return new Response(null);
	}) as unknown as typeof fetch;
	expect(await browserReaches('https://encore.example.local', answers)).toBe(true);
	expect(seen[0]?.mode).toBe('no-cors');

	const refuses = (async () => {
		throw new TypeError('Failed to fetch');
	}) as unknown as typeof fetch;
	expect(await browserReaches('http://192.168.1.20:3000', refuses)).toBe(false);

	const hangs = ((_url: string, init: RequestInit) =>
		new Promise((_, reject) =>
			init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
		)) as unknown as typeof fetch;
	expect(await browserReaches('http://10.0.0.9:3000', hangs, 10)).toBe(false);
});

test("the QR carries the TV's join link", () => {
	expect(joinLink('https://encore.example.local', 'PINE42')).toBe('https://encore.example.local/join/PINE42');
});
