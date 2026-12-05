// A-08 part 2's pure parts: which stems pairs a worker may pick, and the Faster ↔ Better steps.
import { expect, test } from 'bun:test';
import { overrideCount, type WorkerCatalogue } from '$lib/contract';
import { adminFixture, workerSettingsFixture } from '$lib/admin/fixtures';
import { ASR_STEPS, slowOnCpu, STEM_STEPS, stemOptions, stepOf, stepWord, tooBigFor } from '$lib/admin/worker';

const gpu = { device: { kind: 'gpu' as const, gpu: 'RTX 3060', gpuMemGb: 12 } };
const cpu = { device: { kind: 'cpu' as const } };
const words = { faster: 'Faster', balanced: 'Balanced', better: 'Better' };

test('A-08 §5 too big for the GPU: a model needing more memory than the GPU has asks first', () => {
	expect(tooBigFor(gpu, { memGb: 16 })).toEqual({ need: 16, have: 12 });
	expect(tooBigFor(gpu, { memGb: 8 })).toBeNull();
	expect(tooBigFor(gpu, undefined)).toBeNull();
	expect(tooBigFor(cpu, { memGb: 16 })).toBeNull();
});

test('A-08 §5 Slow on CPU: Whisper medium and large-v3 and Roformer, on a CPU worker only', () => {
	expect(slowOnCpu(cpu, 'medium')).toBe(true);
	expect(slowOnCpu(cpu, 'bs-roformer-1297')).toBe(true);
	expect(slowOnCpu(cpu, 'base')).toBe(false);
	expect(slowOnCpu(gpu, 'large-v3')).toBe(false);
});

test("the Whisper reader's five steps read Faster, Faster, Balanced, Better, Better", () => {
	expect(ASR_STEPS).toHaveLength(5);
	expect(ASR_STEPS.map((_, i) => stepWord(i, 5, words))).toEqual(['Faster', 'Faster', 'Balanced', 'Better', 'Better']);
	expect([0, 1, 2].map((i) => stepWord(i, 3, words))).toEqual(['Faster', 'Balanced', 'Better']);
});

test("a fixture worker's settings: Stage GPU has the prototype's two overrides, the others none", () => {
	const ws = adminFixture([], Date.parse('2026-12-02T22:05:00.000Z')).workers;
	const gpuSettings = workerSettingsFixture(ws.find((w) => w.id === 'stage-gpu')!);
	expect(gpuSettings.effective.stems.model).toBe('htdemucs_ft');
	expect(gpuSettings.effective.align.asrModel).toBe('medium');
	expect(overrideCount(gpuSettings.overrides)).toBe(2);
	expect(workerSettingsFixture(ws.find((w) => w.id === 'kitchen-laptop')!).overrides).toEqual({});
	// Old mini differs by its jobs turned off, not by a model (admin-data.js `over`).
	expect(workerSettingsFixture(ws.find((w) => w.id === 'old-mini')!).overrides).toEqual({});
	// ?state=missing: Kitchen laptop's one override is the stem model it doesn't have.
	const lap = adminFixture(['missing'], Date.parse('2026-12-02T22:05:00.000Z')).workers.find(
		(w) => w.id === 'kitchen-laptop'
	)!;
	expect(workerSettingsFixture(lap).overrides).toEqual({ stems: { model: 'bs-roformer-1297' } });
});

const info = (id: string, downloaded = true) => ({ id, label: id, downloaded, rank: 0 });

test("A-08-AT-02: a model whose weights aren't on the worker is listed, not pickable", () => {
	const cat: WorkerCatalogue = {
		stems: [info('htdemucs'), info('htdemucs_ft'), info('htdemucs_6s')],
		aligners: [],
		asr: []
	};
	const byModel = Object.fromEntries(stemOptions(cat).map((o) => [o.model, o.missing]));
	expect(byModel['htdemucs_ft']).toBe(false);
	expect(byModel['bs-roformer-1297']).toBe(true);
	expect(stemOptions({ ...cat, stems: [...cat.stems, info('bs-roformer-1297', false)] }).at(-1)?.missing).toBe(true);
});

test('with no stems list (offline, or none reported) every built-in is offered, by rank', () => {
	const all = stemOptions(null);
	expect(all.every((o) => !o.missing)).toBe(true);
	expect(all.map((o) => o.model)).toEqual(['htdemucs', 'htdemucs_6s', 'htdemucs_ft', 'bs-roformer-1297']);
	expect(stemOptions({ stems: [], aligners: [], asr: [] }).every((o) => !o.missing)).toBe(true);
});

test('the slider has three steps, Faster to Better, and a hand-picked model is on none', () => {
	expect(STEM_STEPS.map((s) => s.model)).toEqual(['htdemucs', 'htdemucs_ft', 'bs-roformer-1297']);
	expect(stepOf('htdemucs_ft')).toBe(1);
	expect(stepOf('htdemucs_6s')).toBe(-1);
});
