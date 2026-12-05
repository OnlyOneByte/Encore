/*
 * CLAIM 4: the focus indicator's FORM, on a genuinely `:focus-visible` element, measured on the PAINT rather
 * than read out of a stylesheet.
 *
 * ONE TEST: the two surfaces feed one verdict, and the non-vacuity floor counts the elements both of them
 * actually drove into focus. An element that could not be put into `:focus-visible` is UNMEASURED, never
 * satisfied — that is the whole difference between this and a source scan.
 */
import { test, expect } from '../../world/fixtures';
import { CONTROL_SELECTOR, FLOORS, FOCUS_VISIBLE, INERT_SELECTOR } from './measured-design-register';
import type { Page } from '@playwright/test';

interface FocusReading {
	what: string;
	tag: string;
	focusVisible: boolean;
	style: string;
	width: number;
	color: string;
	ring: { style: string; width: number; color: string; on: string } | null;
	shadowChanged: boolean;
	wanted: string;
}

test('CLAIM 4 every focusable control draws a >=2px outline in the resolved --focus, measured on the render', async ({
	world
}) => {
	const page = await world.openPhone(`Focus${Date.now() % 1_000_000}`);
	await page.setViewportSize({ width: 390, height: 844 });
	// The host, so the machine scope's selects and range input are live rather than inert.
	await world.becomeHost(page);

	const badFocus: string[] = [];
	const focusReadings: FocusReading[] = [];

	// Two surfaces: the phone route carries the search FIELD, the one control whose ring is on its wrapper, while
	// /settings/server carries the <select>s and the range input, whose rings come from different rules (the room
	// scope's page, which had more of them, went with #2821).
	for (const where of ['/', '/settings/server']) {
		await page.goto(where);
		// A DWELL before a PAINT is read: the route's own transition has to finish, or the outline read back is
		// the one on an element still moving.
		await page.waitForTimeout(600);
		focusReadings.push(
			...(await page.evaluate(
				({ controlSelector, inertSelector, focusVisibleSelector }) => {
					// Resolve --focus the way the cascade does, rather than re-parsing the token file.
					const probe = document.createElement('span');
					probe.style.color = 'var(--focus)';
					document.body.appendChild(probe);
					const old = getComputedStyle(probe).color;
					probe.remove();
					// A new-screen control's ring is DS-13's cyan, not the old --focus (the second test checks its form).
					const encProbe = document.createElement('span');
					encProbe.style.color = 'var(--enc-color-accent-focus)';
					const encRoot = document.querySelector('[data-ui="enc"]');
					(encRoot ?? document.body).appendChild(encProbe);
					const enc = getComputedStyle(encProbe).color;
					encProbe.remove();

					const out = [];
					for (const el of [...document.querySelectorAll<HTMLElement>(controlSelector)]) {
						const cs0 = getComputedStyle(el);
						if (
							cs0.visibility === 'hidden' ||
							cs0.display === 'none' ||
							el.hasAttribute('disabled') ||
							el.closest(inertSelector)
						)
							continue;
						if (el.getBoundingClientRect().height === 0) continue;
						const shadowUnfocused = cs0.boxShadow;
						el.focus({ preventScroll: true });
						const visible = el.matches(focusVisibleSelector);
						const cs = getComputedStyle(el);
						/*
						 * THE INDICATOR MAY BE ON THE FIELD RATHER THAN ON THE CONTROL: a composite field is one box to
						 * anyone looking at it, so the ring belongs around the whole of it. The walk goes UP three levels
						 * (a field wrapper is one) and reports the first ancestor satisfying the floor. A widening of
						 * WHERE, never of WHAT — the same >=2px in the resolved --focus is still required.
						 */
						let ring: { style: string; width: number; color: string; on: string } | null = null;
						for (let node = el.parentElement, hops = 0; node && hops < 3; node = node.parentElement, hops++) {
							const acs = getComputedStyle(node);
							const w = parseFloat(acs.outlineWidth) || 0;
							if (acs.outlineStyle !== 'none' && w >= 2) {
								ring = {
									style: acs.outlineStyle,
									width: w,
									color: acs.outlineColor,
									on: node.className || node.tagName
								};
								break;
							}
						}
						out.push({
							what: (el.getAttribute('aria-label') || el.textContent || el.tagName)
								.trim()
								.replace(/\s+/g, ' ')
								.slice(0, 34),
							tag: el.tagName.toLowerCase(),
							focusVisible: visible,
							style: cs.outlineStyle,
							width: parseFloat(cs.outlineWidth) || 0,
							color: cs.outlineColor,
							ring,
							shadowChanged: cs.boxShadow !== shadowUnfocused,
							wanted: el.closest('[data-ui="enc"]') ? enc : old
						});
						el.blur();
					}
					return out;
				},
				{ controlSelector: CONTROL_SELECTOR, inertSelector: INERT_SELECTOR, focusVisibleSelector: FOCUS_VISIBLE }
			))
		);
	}

	const focusedMeasured = focusReadings.length;
	for (const f of focusReadings) {
		const who = `${f.tag} "${f.what}"`;
		// an element we could not put into :focus-visible is UNMEASURED, never satisfied.
		if (!f.focusVisible) {
			badFocus.push(`${who}: could not be driven into :focus-visible, so its indicator is UNMEASURED — not passed`);
			continue;
		}
		// The control's own ring, or the field wrapper's — see the probe for why a composite field carries it.
		const drawn =
			f.style === 'none' || f.width < 2 ? f.ring : { style: f.style, width: f.width, color: f.color, on: 'itself' };
		if (!drawn) {
			badFocus.push(
				`${who}: outline is ${f.style} ${f.width}px and no ancestor within three levels draws one${f.shadowChanged ? ' — the ring is drawn by box-shadow alone' : ''}`
			);
			continue;
		}
		if (drawn.color !== f.wanted) {
			badFocus.push(
				`${who}: ring on ${drawn.on} drawn in ${drawn.color}, but its focus colour resolves to ${f.wanted}`
			);
		}
	}

	expect
		.soft(
			badFocus,
			'CLAIM 4 every focusable control draws a >=2px outline in the resolved --focus, measured on the render'
		)
		.toEqual([]);
	// NON-VACUITY: a drive that focused nothing would report CLAIM 4 satisfied over an empty set.
	expect
		.soft(focusedMeasured, `the focus arm examined real controls — >=${FLOORS.focusedMeasured}`)
		.toBeGreaterThanOrEqual(FLOORS.focusedMeasured);
});

/*
 * DS-13, DL-BLD-02, DL-00-01 (was OPEN-G1): inside a [data-ui='enc'] root the ring is 3px at a 3px offset, cyan on
 * the phone and rice on the TV (04 TV-39); outside it, on the same page, an old control keeps its 2px / 2px ring.
 * The arm mounts a [data-ui='enc'] root on a served screen: the stylesheet is global, and the root is what scopes it.
 * A root that forces a 2px ring is measured the same way and must FAIL, so the claim can tell 2px from 3px.
 */
type Ring = { what: string; visible: boolean; style: string; width: string; offset: string; color: string };
type Want = { color: string; width: string; offset: string };

/** What is wrong with each ring against `want`; empty when every one is the solid ring wanted. */
function ringFailures(rings: Ring[], want: Want): string[] {
	return rings.flatMap((r) => {
		const got = { visible: r.visible, style: r.style, width: r.width, offset: r.offset, color: r.color };
		const ok = { visible: true, style: 'solid', width: want.width, offset: want.offset, color: want.color };
		const same = (Object.keys(ok) as (keyof typeof ok)[]).every((k) => got[k] === ok[k]);
		return same ? [] : [`${r.what}: ${JSON.stringify(got)}, wanted ${JSON.stringify(ok)}`];
	});
}

/** The ring tokens of one surface: the phone's, or the TV's, whose rem is scaled for the room. */
type RingVars = { color: string; width: string; offset: string };
const PHONE_RING: RingVars = {
	color: '--enc-color-accent-focus',
	width: '--enc-border-tube-pressed',
	offset: '--enc-border-focus-offset'
};
const TV_RING: RingVars = {
	color: '--enc-color-accent-focus-tv',
	width: '--enc-border-tv-tube-pressed',
	offset: '--enc-border-tv-focus-offset'
};

/** Mounts a [data-ui=enc] root (and one forcing a 2px ring), focuses each control, and reads the paint. */
async function measureEncRings(page: Page, vars: RingVars) {
	return page.evaluate(
		({ focusVisible, vars }) => {
			const mount = (twoPx: boolean) => {
				const root = document.createElement('div');
				root.dataset.ui = 'enc';
				if (twoPx) root.dataset.probe = '2px';
				root.innerHTML =
					'<button type="button">Probe</button><a href="#probe">Probe link</a><input aria-label="Probe">';
				document.body.appendChild(root);
				return root;
			};
			const style = document.createElement('style');
			style.textContent = "[data-probe='2px'] :focus-visible { outline-width: 2px; outline-offset: 2px; }";
			document.head.appendChild(style);
			// Resolved as an OUTLINE, so a width is snapped to the device pixel the way the ring's own is.
			const resolve = (on: Element, color: string, width = '2px', offset = '2px') => {
				const probe = document.createElement('span');
				probe.style.outline = `${width} solid ${color}`;
				probe.style.outlineOffset = offset;
				on.appendChild(probe);
				const cs = getComputedStyle(probe);
				const out = { color: cs.outlineColor, width: cs.outlineWidth, offset: cs.outlineOffset };
				probe.remove();
				return out;
			};
			const read = (el: HTMLElement) => {
				el.focus({ preventScroll: true });
				const cs = getComputedStyle(el);
				const r = {
					what: el.textContent || el.getAttribute('aria-label') || el.tagName,
					visible: el.matches(focusVisible),
					style: cs.outlineStyle,
					width: cs.outlineWidth,
					offset: cs.outlineOffset,
					color: cs.outlineColor
				};
				el.blur();
				return r;
			};
			const root = mount(false);
			const twoPx = mount(true);
			const controls = (r: Element) => [...r.querySelectorAll<HTMLElement>('button, a, input')];
			// An old <select> first: This machine's carry the old app.css outline ring, while its Buttons ring by
			// box-shadow (which the first claim reads). The TV has none, so its old button.
			const pick = (q: string) =>
				[...document.querySelectorAll<HTMLElement>(q)].find(
					(b) => !b.closest('[data-ui]') && !b.matches(':disabled') && b.getBoundingClientRect().height > 0
				);
			const old = pick('select') ?? pick('button');
			return {
				enc: controls(root).map(read),
				twoPx: controls(twoPx).map(read),
				old: old ? read(old) : null,
				want: {
					enc: resolve(root, `var(${vars.color})`, `var(${vars.width})`, `var(${vars.offset})`),
					old: resolve(document.body, 'var(--focus)')
				},
				// The phone's ring at the rem it is designed at: 3px / 3px is what DL-00-01 decided.
				phonePx: resolve(root, 'red', 'var(--enc-border-tube-pressed)', 'var(--enc-border-focus-offset)'),
				cyan: resolve(root, 'var(--enc-color-accent-focus)').color
			};
		},
		{ focusVisible: FOCUS_VISIBLE, vars }
	);
}

test('CLAIM 4 a [data-ui=enc] control draws the 3px / 3px cyan ring; an old control keeps 2px / 2px', async ({
	world
}) => {
	const page = await world.openPhone(`Ring${Date.now() % 1_000_000}`);
	await page.setViewportSize({ width: 390, height: 844 });
	// An old page, so an old control is there to compare against: `/` is all new screens since the switch (#2966), and
	// the room scope's `/settings` went with #2821. The host, so This machine's selects are live rather than inert.
	await world.becomeHost(page);
	await page.goto('/settings/server');
	await page.waitForTimeout(600);
	const m = await measureEncRings(page, PHONE_RING);

	expect([m.phonePx.width, m.phonePx.offset], 'the phone ring tokens resolve to 3px / 3px').toEqual(['3px', '3px']);
	expect(m.enc).toHaveLength(3);
	expect(ringFailures(m.enc, m.want.enc), 'CLAIM 4 the new-screen ring').toEqual([]);
	expect(ringFailures(m.twoPx, m.want.enc), 'CLAIM 4 rejects a 2px ring').toHaveLength(3);
	expect(m.old, 'an old select to measure on the same page').not.toBeNull();
	expect(ringFailures([m.old!], m.want.old), 'an old control keeps 2px / 2px').toEqual([]);
});

test('CLAIM 4 on the TV a [data-ui=enc] control draws the 3px / 3px rice ring (TV-39)', async ({ world }) => {
	const tv = await world.openTv();
	await tv.waitForTimeout(600);
	const m = await measureEncRings(tv, TV_RING);

	// 0.1875rem, the phone's 3px, at the TV's room-scaled rem: what TV-39 names "3 px" on a 1080p screen.
	expect(m.enc).toHaveLength(3);
	expect(m.want.enc.color, 'the TV ring is rice, not the phone cyan').not.toBe(m.cyan);
	expect(ringFailures(m.enc, m.want.enc), 'CLAIM 4 the TV ring').toEqual([]);
	expect(ringFailures(m.twoPx, m.want.enc), 'CLAIM 4 rejects a 2px ring on the TV').toHaveLength(3);
	// tv.css's rice ring is scoped to [data-ui=enc]: an old TV control, outside it, keeps its 2px / 2px ring.
	expect(m.old, 'an old TV button to measure on the same page').not.toBeNull();
	expect(ringFailures([m.old!], m.want.old), 'an old TV control keeps 2px / 2px').toEqual([]);
});
