# Frontend constraints

The rules a change to the phone or television UI has to respect, and what breaks when it does not.
Kept here so the components stay readable; each rule names the files it governs and the guard that
enforces it.

## Styling and the design system

`src/app.css` is the whole design system: the Tailwind v4 entry, the `:root` token layer, the `@theme` bridge
that mints utilities from it, the app's own resets, the focus ring, the `.app-shell` column, and the three
shared primitives (`.card`, `.list-row`, `.singer-dot`). Nothing else in the tree may declare a token.

### Tailwind v4, with Preflight off

Tailwind is imported in THREE PARTS, never as the one-line `@import 'tailwindcss'`, because that pulls
`preflight.css` and the reset restyles a tree that predates it. The toolchain rule
reds if the one-liner returns. Utilities are imported with `source(none)` plus one `@source` per folder,
`src/lib/components/ui/` for the old screens — auto-detection mints a utility from any bare token anywhere in
the project, and the lyrics `ball` setting's values became real utilities on the television that way.

Two consequences a change has to respect:

- **A utility written outside the vendored directory is scanned by nothing and emitted nowhere.** A width or a
  tap floor a page needs has to be a component variant (`src/lib/components/ui/button/button.svelte`'s `block`
  and `tap` sizes exist for this) or scoped CSS, never a class in a route.
- **A copied-in component must supply what Preflight would have.** `src/app.css` supplies three resets
  globally — `box-sizing`, `font: inherit` on form controls (body's font-family does not reach one, so a
  vendored field renders in the UA's UI font), and zeroed `ul`/`ol` margins (`Field.Error` is a list whose
  indent utility otherwise stacks on the UA's). Everything else is the component's own job: without an
  explicit `background`, a `<button>` paints the UA's mid-grey `buttonface`; without `p-0`, the UA's padding
  eats a switch's track and leaves its thumb two pixels of travel; without `no-underline`, an anchor-shaped
  button paints underlined in the browser's link colour.

The `@theme` bridge has its own two rules. **Every bridge key must be spelled differently from the `:root`
token it forwards** (`--spacing-sm: var(--space-sm)`), because an entry that names itself resolves to nothing
and paints nothing, silently — that is why `--radius-*` is absent. The radius namespace is owned from `:root`
instead: all eight of Tailwind's `--radius-*` keys are declared there, unlayered and therefore ahead of
`layer(theme)`, so a vendored `rounded-xl` paints Encore's 12px. Owning only some of them is the trap — five
leaked Tailwind's own values until `rounded-t-xl` on `Card.Header` was found agreeing with the card's
`--radius-sm` purely because 0.75rem is also 12px. And **no player hue may be registered
there**: minting is all-or-nothing per namespace, so a colour hands out `text-<hue>` alongside `bg-<hue>`, and
the ink-versus-fill split is per-stop across the palette registry. The shadcn semantic layer IS registered, so
a vendored component works unedited, and the ink direction is banned by name in app source instead.

Naming traps that have all bitten at least once:

| Shape                                                             | What happens                                                                               |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| a named t-shirt width (`max-w-sm`, `w-xs`)                        | resolves through the bridged SPACING namespace and collapses to a few pixels               |
| a numeric spacing utility (`p-2`, `gap-6`)                        | resolves against Tailwind's own multiplier, off this app's scale                           |
| a named leading key (`leading-snug`)                              | resolves against Tailwind's default scale, not the app's                                   |
| an app class named after a utility (`block`, `underline`, `ring`) | inherits the utility's declarations wherever a vendored component caused one to be emitted |

Every width in a vendored component is therefore an arbitrary value, which resolves through no namespace;
The named form is the one that bites.

### Tokens, and which may never carry text

A component reads `var(--…)` and never a literal. The rule is broken by a
literal that duplicates a token's value, and on an `@media` width that is not a member of the `--bp-*` list.
Off-scale values (7px, 9px, 0.78rem) deliberately have no token, so a near-miss is invisible to that guard.

Five tokens carry a hard rule:

- **`--grad` is decoration only.** Progress fills and the wordmark through `background-clip`. No ink clears AA
  at both endpoints across the palette registry, and nothing measures the interpolated interior.
- **`--accent` is a FILL, and `--accent-ink` exists because it is not readable as text.** A fill and its ink
  are emitted as one certified pair or neither; the rule fails at a site
  that sets one without the other.
- **`--danger`, not `--accent2`, means failure.** Pink is a valid singer colour, so an error drawn in it reads
  as decoration.
- **`--line` is a DECORATIVE hairline; a control boundary takes `--control-line`.** SC 1.4.11 wants 3:1 for the
  visual information that identifies a control, and a text field's border is the only thing that says "type
  here". `--line` is 1.13:1 on the `--card2` field fill and exempt as decoration on the card, list-row, table-head,
  tab-strip, chip, spinner and skeleton edges it keeps across the app; `--control-line` is 3.65:1 on `--card2`, 3.97:1 on
  `--card`, 4.53:1 on `--bg`, and clears 3:1 on every surface token `app.css` declares (the floor is
  `--track-bg` at 3.13, then `--ok-bg` at 3.20). Raising `--line` instead would brighten every card in the app.
  **A SLIDER'S RAIL is that boundary too, and it is where the floor above stops being hypothetical.** Only the
  filled half of `ui/slider`'s rail ever identified the control — the `--accent` range is 3.376:1 on `--card`,
  while the unfilled `--track-bg` remainder, which is most of the rail at a low value and all of it at zero,
  measures 1.269:1 — so the rail takes a 1px `--control-line` ring, 3.972:1 on the `--card` outside it and
  3.131:1 on the `--track-bg` inside. Brightening `--track-bg` instead is the `--line` shortcut in miniature: it
  is the ground under five OUTPUT sites (`Bars`, `TvProgress`, `/tv`'s process bar, `NowPlayingStrip`'s progress
  hairline, `SongRow`'s artwork placeholder) that 1.4.11 asks nothing of, and no rail FILL can reach 3:1 on `--card` at any
  hue without a mid-grey's LUMINANCE — on the neutral axis 3:1 lands between `#666` (2.99:1) and `#6a6a6a`
  (3.18:1), and contrast reads luminance only, so a tinted rail buys nothing. Both rails grew 2px with the ring
  rather than thinning the fill, because `*` carries `box-sizing: border-box`.
  **A BUTTON is a control too**, and two variants are bounded rather than filled, so both spell
  `--control-line`: `keycap`, which is `bg-transparent`, and `outline`, whose only fill is `bg-background`
  (1.14:1 on the `--card` surfaces it ships on, so the fill identifies nothing). `outline`'s retarget replaces
  the registry's `border-border` **and** its `dark:border-input` — `dark:` here is the bare
  prefers-color-scheme query, so leaving the second would restore `--line` for the users who asked for a dark
  UI. Every other variant paints an identifying fill (`--accent`, `--primary`, `--card2`, `--destructive/10`)
  and needs no boundary. `--input` itself stays aliased to `--line`: it feeds `bg-input/30` **fills** as well as
  `border-input`, so moving the token would be an app-wide fill change, not a boundary fix. Two boundaries stay
  on the `--line` family, and both are named rather than implicit: the vendored checkbox's `border-input`, still
  1.23:1 and a separate item; and `--line-strong` (1.57:1) on the dashed `keycap` and the slider thumb's
  `data-disabled:`, which are INERT — 1.4.11's exception list opens with inactive components. Enforced by
  `tests/unit/lib/control-boundary-contrast.test.ts`, which pins the floor surface, the checkbox
  exception, the rail's four ratios and the `#666`/`#6a6a6a` bracket under them, the ring rule and the two
  heights it cost, the absence of any surviving `border-border`/`dark:border-input` in `button.svelte`, and the
  tailwind-merge eviction the bordered variants depend on — and asserts that the `--line`-family border
  UTILITIES (`border-border`, `border-input`, `border-[var(--line)]`) appear only in the vendored registry files
  named there, each with the reason it is not a control boundary. It also pins the `var(--line)` FILE COUNT exactly,
  because what that count proxies is the premise of the whole ruling: `--line` is app-wide decoration, so brightening
  it repaints everything. The figure is NOT repeated here — this document and that test each used to carry it in prose,
  the two disagreed with each other and with the tree, and a number no test reads is a number nothing keeps true.
  Read it off the assertion.
- **`--ok` states a STATE, never an action, and states it once.** A song row used to spend it three ways at
  once — an `--ok` card border, the "Karaoke ready" pill, and an `iconReady` green ring on the add button — so
  the screen's primary action wore a status colour and read as a badge, while `/library` (every row
  `readiness="ready"`) lit all three in 100% of rows and discriminated nothing. The row now reaches `--ok`
  through exactly one path, `encore-chip-ok` in the worded pill; the one queueing verb is one `--accent` fill in
  `iconPrimary`, and the cost difference rides on the mark and the `aria-label`. A kind chip is toned only when
  the kind is exceptional (`live`, `suspect`, `lyric`) — "Official video" is neutral, because a second green
  pill beside "Karaoke ready" defeats the pill that is now the row's only readiness statement.

`--tap` is the one number the guards read out of the stylesheet rather than restating: `tests/helpers.ts`
parses that declaration, so a control must express the token and never 44. Type is rem on every phone surface,
because `body` declares `font-size: 100%` and the inventory rule bans an absolute
size there; form controls take a 16px floor of their own, because iOS zooms a focused sub-16px field and never
zooms back. The two `--max-w` preludes keep px literals, since a media query is evaluated before the cascade
and cannot read a custom property.

**The phone type ladder opens at `--ph-text-xs` / 12px, and that is a floor, not a starting point.** The rung
below it — `--ph-text-2xs`, `0.68rem` / 10.88px — was DELETED rather than nudged, and the reason matters: six
of its nine callers were uppercase letterspaced eyebrows, five of those on `--ink-dim`, which measures 7.16:1
on `--bg`; the other three were a tabular clock and a prose note in the drawer and `Trend`'s readout at full
`--ink` on `--card2`. Not one of the nine was failing on contrast, so no colour change was ever going to rescue
the size. A rule may go under 12px only as an off-ladder exception that says why IN PLACE, and there is
exactly ONE sanctioned: `src/lib/components/SongRow.svelte`'s duration badge, a photo overlay where a ladder
step outgrows the 84×47 frame it labels. There is also exactly one UNRESOLVED breach, and it is recorded here
rather than licensed — `src/lib/components/RangeBar.svelte`'s `.axis-ends` at 9.6px. It is chart furniture, but
the `aria-hidden` argument does not cover it: `.axis-ends` is a SIBLING of the `aria-hidden` `.rangebar`, so
"C2"/"C6" are announced, and the text beside the chart states the song's own range and octave count, never the
axis bounds — so those facts are restated nowhere. A ladder step widens the end labels past the track they
bracket, which is why it has not simply been raised; whoever next touches that component owes it a real answer.
**Both of those counts are over the app's own stylesheets, and one further sub-12px declaration exists in the
tree** — `src/lib/server/dev-harness.ts`'s `pre`, the raw-frame dump in the `/harness/phone` panes, at `10px`.
It is named here so the two counts read as exhaustive rather than as a grep that missed something: that page is
hand-written HTML in a template string, spelling every colour as a literal and reaching no token at all, and
`server.ts` mounts it only behind `ENCORE_DEV_HARNESS=1` — off by default on every box including a dev one,
because it is an unauthenticated page that mints queue commands. So it is neither sanctioned nor a breach; it is
not a shipped surface, and the type ladder does not reach it. Restyling it to 12px would be the wrong fix, since
that would imply the rest of the file is governed too.
A third former breach — the badge chip, at 10.4px and 9.92px on the narrowest phone, carrying whole sentences —
was lifted onto the floor, and the `≤380px` arm keeps its padding claw-back and no longer shrinks type.
`--ph-text-base` is a FIXED POINT because of the 16px control floor above.
**The ladder ends at 2xl.** `--ph-text-3xl` (2.6rem) is retired: its one caller, `/stats`' hero number, moved to
the Spotlight's display rung `--type-display` when Stats went flat (#1436), and a rung declared and read by nothing
is the defect the deleted `--shadow-md` and the refused 32px `--space` rung already name. Display sizes are the
Spotlight's 34 and 56 (`--type-display`, `--type-hero`); a new rung on this ladder is minted WITH its first caller.
The rung values, the ratios and both retirements are re-derived from `app.css` by
`core/tests/unit/lib/type-ladder.test.ts`.

The `--space-*` ladder is flat px and therefore does NOT track that rem type, which is why the three data
pages — `/stats`, `/metrics`, `/metrics/[mediaId]` — keep their gaps in rem. At the default root the two
spellings are indistinguishable (`0.75rem` and `var(--space-lg)` both measure 12px), and that is exactly what
makes the rem one read as sloppiness: at the browser's 200% text-only zoom the type doubles 24px → 48px and a
rem gap tracks it to 24px, while a tokenised gap is frozen at 12px — gap-to-type falls from 0.50 to 0.25 and
the tiles crowd. Only `/stats` wrote that reason down, so a pass over the two silent files tokenised it; all
three carry it now. Giving `--space-*` rem values globally is NOT the fix, because /tv composes those tokens
against a vh-rooted root font-size, where a rem ladder would scale every gap with the viewport.

**The ladder is NINE rungs and its minimum adjacent ratio is 1.20, which is a rule and not an observation.** It ran
eleven — 2/4/6/8/10/12/14/16/18/20/24 — where the closest pair was 18 → 20 at 1.111 and the five rungs from 12 to 20
all stepped by 2px. The floor is a RATIO and not a pixel count on purpose: 2px is a perceptible 1.5× at the bottom of
the ladder and an invisible 1.111× at the top, so a rung under the floor is one nobody chooses on purpose or sees
afterwards, and a site spending it is spending an accident, and a table of registers that SANCTIONS four rungs for one job is not a fix for that. `--space-xl`
(14px, 14 rule sites) and `--space-3xl` (18px, 8 rule sites) are therefore RETIRED, each site moved to the neighbour
that gave it a stated job, with the reason in place at the site and the summary in `app.css` beside the two holes the
retirement leaves in the t-shirt sequence. The names are not renumbered: sliding `2xl` → `xl` would silently change
what `var(--space-2xl)` MEANS at every site already spelling it. The worst pair is now 1.20, at `md` → `lg` and
`4xl` → `5xl`, and the next rung minted here owes that floor a check in both directions.

That ladder carries four REGISTERS, and a site picks a REGISTER rather than a number:

| Register    | Rungs               | What it separates                                                   |
| ----------- | ------------------- | ------------------------------------------------------------------- |
| intra       | `3xs`–`xs` (2–6)    | parts of one control: a glyph from its label, a chip from its count |
| group       | `sm`–`lg` (8–12)    | siblings in one list or one field group (`.list-row`'s 8px)         |
| inter-group | `2xl`–`4xl` (16–20) | two groups inside one surface (a field label's top margin)          |
| section     | `5xl` (24)          | two sibling SECTIONS of a surface (`.grouphead`'s top margin)       |

A DELTA SITE SPELLS THE RUNG THAT MAKES THE RENDERED BOUNDARY LAND IN ITS REGISTER, not the register's own rung, so
checking a declared token against this table is the wrong check. The settings cards carried three such rules, margins
on a `card-content` child that spelled `lg` (a GROUP rung) and rendered 8 + 12 = 20px, which is inter-group; they
went with the cards (#1403). The standing rule below says the compared boundary is the rendered one; this is that
rule reaching the table.

And one standing rule: **a boundary must out-rank every boundary nested inside it — and the boundary that gets
compared is the RENDERED one, not the declared margin.** Those two are different numbers whenever a margin lands
inside a flex or grid parent, because neither collapses margins, so the parent's `gap` ADDS to the child's margin.
Both violations found were inversions rather than near-misses. `/settings`, when it had cards, separated them by 12px while a group
boundary inside one card rendered at 28px — card-content is a flex column with an 8px `gap` and the
`field-label` margin was 20px, and 8 + 20 is what the guest sees, so the ratio was 0.43×, not the 0.60× the
declared margin alone suggests. Fixing it took BOTH ends: the card-to-card row gap up to the section rung (24px)
and the intra-card margin down to `lg`, which renders 8 + 12 = 20px — so 24 / 20 = 1.20×, with the card's
own 8px sibling gap 2.5× below that. (That margin went `4xl` → `xl` when the inversion was found and `xl` → `lg`
when `xl` was retired; at `xl` the boundary was 22px and the container ratio 1.09×.) The other inversion was `/`'s
controls→content break at 12px against the 16px then separating two sections of the same kind.

A register is a claim about NESTING DEPTH, not about the class name: `/library`'s groupheads sit inside the
`.refine` disclosure and therefore take the inter-group rung, pinned in that file, while the shared base rule
carries the section one. `.grouphead`'s margin is deliberately asymmetric for the same reason — section rung
above, group rung below, so a 12px dim label is 3× closer to the list it owns than to the section above it.

**The section rung is a PORTRAIT ruling, and every surface that spends it owes a `@media (max-height: 480px)` arm.**
A phone held sideways has ~390px of height and spends most of it on chrome, so the rung is pure cost there. Three
rules spend the rung — `.grouphead`'s top margin in `app.css`, `/`'s `.find-row` bottom margin, and the settings
shell's `.panel` row gap — and each renders on a surface that now carries the arm at the same 480px threshold: `/`
(both of its two) and all three settings scopes, whose arm is declared once in
`src/lib/ui/SettingsScope.svelte` because the grid is. `/library` is the exception that proves the register rule
rather than a fourth spend site: every one of its groupheads sits inside the `.refine` disclosure and is pinned back
to the inter-group rung, so it never renders the section rung at all — it carries the arm anyway, naming
`.refine .grouphead` explicitly, because at 0,3,0 that pin would otherwise out-cascade the 0,2,0 claw-back.
The settings arm takes the panel's row gap back to 12px; with the cards gone it has no intra-card margin to move
with it. A new spend site without such an arm is an unconditional height charge on the smallest viewport the app
ships to.

The rendered figure also depends on the HOST'S DISPLAY, which is the trap a shared `.grouphead` sets: on a block
parent the eyebrow's top margin collapses against the preceding sibling's bottom margin, on a grid parent it sums.
`/` collapses to 24px below `--bp-md` and sums to 28px at and above it. A new host owes the sum a measurement before
it inherits the base rule.

There is no 32px or 48px rung on purpose — the widest phone column is `--max-w` 480px, and an unread rung is the
defect this ladder already had at its top end (`--space-3xl` was spelled as a `gap:` nowhere and is now retired
outright; `--space-4xl` is one `gap:`, `--space-2xl` six), so the next one is minted WITH its first caller. That
refusal is also why the `/settings` inversion was fixed by lowering the nested boundary rather than raising the
container: 28px nested would have needed a 32px container.

**What retiring two rungs did NOT fix, recorded so the rung count is not read as the measure.** At least three
quarters of the `gap`/`row-gap`/`column-gap` declarations in `core/src` that spell a rung (a Tailwind
`gap-[var(--space-*)]` under `components/ui` counts, since it compiles to a real gap) land wholly in 4–12px, and
`space-ladder.test.ts` holds that as a FLOOR rather than as a pair of tallies — the exact pair it used to hold
reddened on every feature that added a gap rule, and had already gone stale here while the test stayed green,
because each pinned its own private copy of the figure. READINGS TAKEN ALONG THE WAY, as history and not as a live
claim: 85.1% once the now-playing sheet was deleted, 86.5% with it still in the tree, 85.7% before the phone shell
grew a tab bar, a strip and a `/queue`, and 84.1% before the two rungs were retired. Deleting the drawer stack
removed seven gap declarations and all seven were in-band, which is the whole of that last move.
The in-band SHARE did not thin and was never going to — "the band" in this paragraph is the ratio band, never the
deleted transport: this is a 480px-max phone column of
8px-spaced `.list-row`s, so most gaps in it are SUPPOSED to be small. **And one crowded pair is left OPEN, not
sanctioned:** `md` → `lg` (10 → 12) is still 1.20, and `md` is the ladder's second-busiest rung — mostly
the cluster gap inside a control row (`PhoneHeader`'s row, `/`'s `.find-row`, the strip's own).
Collapsing it into `lg` would put every one of those rows on the same 12px `.list-row` already hard-codes, which may
well be right, but it is a visual ruling over most of the control rows in the app and it wants a live before/after
that a static pass cannot take. It is an open item, not a register. The guard behind the clause is a RANK — `md`
stays among the three busiest rungs by spend — because that is the claim, and it does not move when a component
takes a padding.

Dimming is a SURFACE or INK change, never an opacity on a subtree: an ancestor alpha flattens text and the
surface behind it into one buffer, so a token-level contrast check keeps passing while the guest sees
worse. A leaf that carries no text may use opacity. Because that guard reasons about a row by reading the rules
in the ROW'S OWN FILE, any rule declaring a colour has to stay there — `src/lib/components/ui/item/item.svelte`
carries the row grammar's layout and none of its colour for exactly this reason.

### Specificity and reach traps

- **`:focus-visible` is a plain selector list, never `:where()`.** At specificity 0,0,0 the ring loses to any
  single class rule carrying `outline: none`. Its `:not(:where([data-ui='enc'], …))` adds nothing to that. A control with a non-rectangular shape must raise its own
  specificity rather than hope for stylesheet order — `src/lib/components/ColourRing.svelte` names the role
  attribute alongside its class, because the global rule also sets a small radius and would draw a rounded
  square around a circular control.
- **Scoped CSS cannot reach an element a child component renders.** A plain class rule compiles to a hash that
  lands on nothing, ships in the bundle, and matches nothing — a dead `min-height` shipped on
  `src/lib/components/ui/slider/slider.svelte` that way while the tap-target guard read the rule and passed.
  The sanctioned form is `:global()` on the primitive's own `data-slot`, and
  Reach is the thing to check. A `:global()` that keys on a shared
  attribute must be ANCHORED under a scoped class, or it matches every such element in the app.
- **A component that measures itself on mount moves on hydration.** Bits' slider defaults to `contain`, which keeps
  the thumb inside the rail by measuring both, so the server drew the thumb on a 0-100 scale and it jumped 10-13px
  after hydration (#1404). `src/lib/components/ui/slider/slider.svelte` sets `thumbPositioning="exact"` and draws
  contain's geometry in CSS from `--p`, the value's fraction, so the server and the client paint the same box;
  `probe/slider-cls.spec.ts` holds a cold `/settings` load to no thumb-sourced shift.
- **A class handed to a component is stripped at the caller.** State that a component cannot carry on a variant
  travels as a `data-*` attribute the component forwards (`src/lib/components/SongRow.svelte` does this for its
  three row states).
- **A check's own reach is part of the trap.** A tap-target check that reads CSS RULES means a
  tap floor written as a utility in a class attribute is invisible to it; its control scan reads only
  `class="…"`, so a `class:` directive removes a control from the population. A vendored component renders no
  bare `button` tag for that scan at all, which is why `src/lib/components/ui/sonner/sonner.svelte` carries its
  own floor and a route-level guard holds it.
- **One rule, two selectors, stays one rule.** Inserting anything between two selectors that share one
  declaration list silently drops the first out of the list and hands it whatever follows. The instance this was
  written against was in the now-deleted now-playing sheet; the trap is a CSS one and survives the file.
- **Source order settles equal specificity.** The single-class row states in `src/lib/components/QueueRow.svelte`
  and `src/lib/components/ProcessingCard.svelte` are ordered deliberately.
- **A Button variant's border wins by EVICTION, not by rank.** Tailwind emits `.border-transparent` — which
  `button.svelte`'s base carries so a fill-only variant has no edge — _after_ the arbitrary
  `.border-[var(--control-line)]`, and both are one class. The variant paints only because `cn()`'s
  tailwind-merge drops the base class from the list, so a variant must state its boundary UNPREFIXED: an
  `enabled:`-only border does not conflict with the base and leaves a transparent edge at rest.
  `control-boundary-contrast.test.ts` pins that eviction, because no source read shows it.
- **`min-width: 0` is load-bearing wherever a nowrap child sits in a flex or grid parent.** An item's automatic
  minimum is its min-content width, so without it an unbreakable title sizes the box instead of ellipsising
  inside it, and an empty flex item (the singer dot) is what gives up width first and collapses to 0px.

### Motion, in component CSS

Svelte `transition:` / `in:` / `out:` / `animate:` directives are banned tree-wide: the transition runtime writes its own inline keyframes and never
consults the media query. Tailwind's motion utility NAMES are banned for the same reason. So motion is
authored CSS, and the rules are:

- It lives inside `@media (prefers-reduced-motion: no-preference)`. Opt-in is preferred over
  declared-then-reset, because there is then no reset to lose the cascade to. `reduce` therefore survives in NO
  stylesheet in the tree at all now: the single exception was the now-playing sheet, for the inline-style reason in
  the last bullet, and it went with the sheet. So a CSS `reduce` block is a defect and not a style choice. A JS read of `reduce` (`MediaQuery`/`matchMedia` in
  `VisualizerStage`, `tv/+page.svelte`, `tv/phrases.ts`) is a different mechanism and stays: those cancel a frame
  loop or pick a still, which no declaration can express.
- Only `transform`, `opacity`, `background`, `color` and `box-shadow` may be animated. Revealing a control is a
  LAYOUT change and is not transitionable, so a reveal has to be stated in `transform` alone, with distances as
  token arithmetic — nothing may read geometry.
- A duration token is NOT a reduced-motion mechanism. Nothing about `var(--motion-fast)` respects a preference,
  and a reduced-motion branch HALTS an animation rather than substituting a shorter one.
- `--motion-tick` is a PERIOD, not a transition: it tracks the once-a-second progress update interval and must
  not be tuned.
- A 1:1 response to a pointer needs no gate and must not have one — nothing is interpolated, so there is no
  duration to zero out. The live-sort SHIFT does have a duration and is gated;
  `src/lib/components/QueueRow.svelte` holds both cases side by side.
- A dependency that writes `transition` as an INLINE style is invisible to the motion guard and unreachable by an
  author rule, so the reduced-motion override needs `!important`. **There is no such dependency left** — the one
  instance was vaul, writing the sheet's slide inline, and the override that reached it set `transition-duration: 0s`
  rather than `transition: none` so the library's own bookkeeping still saw a transition it could complete instantly.
  Kept as the shape to recognise, because the next vendored component that animates inline will need exactly it.

### Spotlight tokens

The redesign's tokens (step 2 of the Spotlight rollout, #1106) live in `core/src/tokens.css`, which `app.css`
imports. Sing (step 3) is the first screen on them; the others move one step at a time, and an old name goes once
nothing spells it.

**Colour roles.** In the dark theme every role but `--role-raise` aliases a name `app.css` already declares, so
moving a rule onto its role changes no pixel. That way round, not the other: the palette generator and the
contrast guards read `app.css`'s literal hexes. The light theme is opt-in through `data-theme="light"`, and only
the dev story sets it. Its block lives in `src/lib/ui/tokens-light.css`, which only that story imports, so the root
stylesheet doesn't carry it; the step that ships light moves it into `tokens.css`. `spotlight-tokens.test.ts` holds
every pair below at WCAG AA in both themes.

| Role                    | Dark aliases     | Light     | Use it for                                                                                                             |
| ----------------------- | ---------------- | --------- | ---------------------------------------------------------------------------------------------------------------------- |
| `--role-ground`         | `--bg`           | `#f7f7fb` | The page. Everything that is not the Spotlight sits on it                                                              |
| `--role-raise`          | `#161622` (new)  | `#ffffff` | The Spotlight when it is idle: lit by its ring, not by a fill                                                          |
| `--role-rule`           | `--line`         | `#e1e1ea` | A decorative hairline between rows. Never a control's boundary                                                         |
| `--role-ink`            | `--ink`          | `#15151f` | Text                                                                                                                   |
| `--role-ink-dim`        | `--ink-dim`      | `#5a5a72` | Secondary text (AA on ground and raise)                                                                                |
| `--role-control`        | `--control-line` | `#7a7a96` | A control's boundary (3:1, SC 1.4.11)                                                                                  |
| `--role-accent`         | `--accent`       | `#6446de` | The one accent fill on a screen with no owner (Sing's search)                                                          |
| `--role-on-accent`      | `--on-accent`    | `#ffffff` | Ink on `--role-accent`, and nothing else                                                                               |
| `--role-accent-ink`     | `--accent-ink`   | `#5536cf` | Accent as text                                                                                                         |
| `--role-focus`          | `--focus`        | `#6a4bdb` | The focus ring                                                                                                         |
| `--role-danger`         | `--danger-ink`   | `#b42318` | Failure text                                                                                                           |
| `--role-danger-surface` | `--danger-bg`    | `#fdecea` | The error Spotlight's surface                                                                                          |
| `--role-danger-line`    | `--danger-line`  | `#f1b5ae` | The error Spotlight's ring                                                                                             |
| `--role-ok`             | `--ok`           | `#0e7a5a` | Success marks (3:1 on ground)                                                                                          |
| `--role-warn`           | `--warn`         | `#9a5b00` | Warning marks (3:1 on ground)                                                                                          |
| `--spot` / `--on-spot`  | the accent pair  | the same  | The moment's owner. `<Spotlight colour>` sets both from the singer's registry stop: its `fill` and certified `on_fill` |

**Type.** A reading ladder of 13 / 15 / 17 / 22 px plus two display sizes, each minted with its caller. It is a
separate ladder from `--ph-text-*`, which step 3 retires screen by screen.

| Token            | rem    | px  | Use it for                                         |
| ---------------- | ------ | --- | -------------------------------------------------- |
| `--type-meta`    | 0.8125 | 13  | A meta line, a segment label                       |
| `--type-body`    | 0.9375 | 15  | Body copy inside a Spotlight                       |
| `--type-title`   | 1.0625 | 17  | A row or song title                                |
| `--type-lead`    | 1.375  | 22  | The Spotlight's headline at rest                   |
| `--type-display` | 2.125  | 34  | The On deck headline ("You're next")               |
| `--type-hero`    | 3.5    | 56  | The You're up headline: the phone's biggest moment |

**Space and radius.** Each step is named by its px value, so a rung added between two renames nothing. Each one
retires the old name it aliases once no rule spells that name:

| Step        | px  | Retires       |
| ----------- | --- | ------------- |
| `--step-4`  | 4   | `--space-2xs` |
| `--step-8`  | 8   | `--space-sm`  |
| `--step-12` | 12  | `--space-lg`  |
| `--step-16` | 16  | `--space-2xl` |
| `--step-24` | 24  | `--space-5xl` |
| `--step-32` | 32  | nothing (new) |
| `--step-48` | 48  | nothing (new) |

`--space-3xs` (2), `--space-xs` (6), `--space-md` (10) and `--space-4xl` (20) have no step: a screen moving onto the
steps rounds those to a neighbour. `--step-32` and `--step-48` are new, and their first caller is You're up's padding. `--round-spot`
is `--radius` (18 px; the prototype drew 20, and a seventh radius value is the bug `app.css` names), and
`--round-pill` is `--radius-pill`. Each `--type-*` and `--step-*` rung must have a reader, and the guard checks it.

**Motion.** The three durations stay `--motion-fast` / `base` / `slow` (120, 250 and 400 ms). Three tokens hold
the queue's existing timings at their old values, so the rows are frame-identical today: `--motion-pop` (0.22 s,
`.pop-in`), `--motion-slide` (160 ms, the live sort) and `--motion-roll` (180 ms, the number roll). They are off the
120/250/400 ladder in tenet 3, and step 3 snaps them (#1069, #1076). Easings: `--ease-out` is the Spotlight's
entrance, `--ease-pop` is `.pop-in` and `.rise-in`, and `--ease-slide` is the slide and the roll.

**Flat surfaces.** Step 3 retired the chrome blur (`--chrome-blur`, `--chrome-fill`), the lit edge (`--edge-hi`)
and the shadow ladder (`--shadow-sm`, `-md`, `-lg`): every phone surface is a flat fill, and the sticky header and
the dock are opaque. `--shadow` stays for two floating callers: the TV's join badge over a music video, and the
alert dialog over the page.

**The TV safe area** stays `--tv-safe-x` / `--tv-safe-y` in `lib/tv/tokens.css`, which `screens.css` imports, so phone routes don't ship them (48 px or 5vw, 40 px or 6vh). The redesign
reuses it unchanged.

### Chrome 111 CSS report

Every route has to work on Chrome 111, the Android TV WebView floor. After `bun run build`, `bun run css:baseline`
(`scripts/css-baseline.mjs`) reports `file:line` for each finding and exits 1 if there are any:

- **Not lowered.** Lightning CSS minifies each built `.css` twice for Chrome 111: once with every syntax feature
  excluded except vendor prefixes and `light-dark()`, and once in full, the same method as the
  `measured-css-baseline` gate. A piece that differs, such as `:dir()`, reached the build above Chrome 111. When the
  minifier has rewritten a value, the line is the property's first use, or `?` if it can't find one.
- **Can't be lowered.** `@starting-style`, `field-sizing`, `anchor-name`, `position-anchor`, `@scope`,
  `light-dark(`, relative colours, `@container style(`, `interpolate-size` and nesting `&`. Comments, strings,
  escaped class names and `@supports` tests are skipped.
- **TV denylist**, over the CSS that `/tv` loads (the root layout and the tv nodes, from the build manifest):
  `backdrop-filter`, `filter` (except `none`), a `box-shadow` or `--*shadow*` with a non-zero blur, and a
  transition or `@keyframes` that moves anything other than `transform`, `opacity`, `translate`, `scale` or
  `rotate`, and a `radial-`, `linear-` or `conic-gradient` (or its `repeating-` form) in any property, since TV glow
  comes from the one atlas (RoT §3.2.3, TV-54). CSS that a component injects from JS isn't seen.
- **TV code**, over the new TV's source (`src/lib/tv/**` and `src/routes/tv/next/**`, `.ts`/`.js`/`.svelte`, comments
  blanked): any `radial-gradient(`, RoT §3.2.3's one named ban, since a gradient built in code (an inline style
  string, as #2896's first Song colours wash was) never reaches a stylesheet. It fails even with `--css111`. The old
  `/tv`'s three files that still use one are named in the script and go with it (ENC-TVC-090).

`--css111` is leg 8 of `bun run gates` and the `css-baseline` job, which is part of `core-gate` (ENC-QA-030,
ENC-TVP-012). It fails on the Chrome 111 findings, the TV code scan, and the TV denylist over the new TV's CSS. It
prints, without failing, the old `/tv`'s own CSS (`src/routes/tv/+layout` and `+page`, deleted with it, ENC-TVC-090)
and linear or conic gradients, which 04 §9 doesn't ban and #2896's review allowed. Each TV line is tagged `[FAIL]`,
`[old /tv]` or `[printed]`. An old-UI finding allowed to ship until its screen is replaced sits in the script's
`EXCEPTIONS` list, named by rule and selector with the switch PR that deletes it. It prints as `excepted`, and any
other use of the same feature still fails.

## Svelte 5 and reactivity

The app is runes-only. `bun run check` is held at **0 errors and 0 warnings**, so a Svelte warning is a
build failure here, not advice — `state_referenced_locally` is the one that comes up most and the
workaround it forces is described below.

### A dependency set is not a value

The hazard behind the only reactivity defect this tree has shipped twice: an effect's correctness can
depend on WHICH signals re-run it, and that is not something a pure function can be handed or a unit test
can check. Two rules follow.

**Writing an equal primitive into a `$state` scalar notifies nothing.** Comparison is strict `===`, so an
effect tracking only that scalar does not re-run. `play` and `pause` write `isPlaying` and never touch
`positionSec`, so a resume re-delivers the same number.

**So capture an anchor in the effect that reads every signal it depends on.** `src/routes/(phone)/+layout.svelte`
extrapolates the strip's progress rail between broadcasts from `positionSec` plus a wall clock, once a second
rather than once a frame. With the anchor in its own effect tracking `positionSec` alone, a resume did not re-run
the capture while the interval effect did, and the readout extrapolated from the clock recorded at PAUSE time —
one second after every resume it leapt forward by the whole pause and clamped full on a song still playing. Both
reads now live in ONE effect, which makes a stale anchor unrepresentable. That shape is load-bearing, and it is
load-bearing TWICE: `src/routes/(phone)/queue/+page.svelte` runs a second anchor of the same shape for its elapsed clock,
and it too keeps both reads inside the effect.

**The site that used to demonstrate the safe two-effect case is gone, so the principle is stated instead of
pointed at.** Reading `playback.positionSec` off an object `src/lib/stores/room.ts` REPLACES wholesale on every
broadcast makes the two-effect arrangement safe, because the replacement is a fresh identity and any playback
change re-runs the dependent effect. The one-effect shape is written anyway, because an arrangement whose safety
rests on a store's identity discipline breaks silently the day that store mutates in place instead. The phone
layout takes the opposite trade and mirrors NINE scalars, which is what narrows its dependency set: a library
merge or a queue reorder touches none of them, and a component that mirrors cannot borrow the route's shape.

**A FRESH IDENTITY FOR AN UNCHANGED VALUE IS A CHANGE, which is the cost the paragraph above only states the
benefit of.** `/queue` used to anchor its elapsed clock off its mirrored `room.playback` OBJECT, and `proxy()`
has no identity cache — so `playback = room.playback` minted a new proxy on every room emit and the assignment
was always a change, even when every field was identical. The client heartbeat is 15s and the server answers
every `hello` with a `playback:state`, so an idle phone re-anchored its own clock to the same stale position four
times a minute: with no display reporting, the readout sawtoothed BACKWARDS once per heartbeat — a measured series
over an idle phone read 0:00…0:12, then 0:00 again, then climbed once more.
So the rule has a second half. **Anchor an effect on SCALARS, inside the effect.** `/queue` now mirrors
`positionSec` and `isPlaying` as scalars beside the object (which it still keeps for the fields no effect
anchors) and the anchor effect reads those; writing an equal primitive notifies nothing, so an identical
rebroadcast is silent while a real change still re-arms the ticker. The phone layout never had this defect for
exactly that reason, and the two surfaces no longer disagree by construction.

**An extrapolated position is capped where it is DRAWN, not where it is computed.** `drawPosition` in
`src/lib/playhead.ts` has no duration term, so once nothing re-anchors, an elapsed readout runs on past the end
of the song while `formatRemaining` clamps its remainder at zero — one readout, two halves, disagreeing.
`/queue`'s clock takes `Math.min(displayPos, nowDurationSec)` at its own call site rather than capping the shared
helper, because that helper also feeds the TV lyrics reel and the layout's transport ring. An unknown length is
0, so the cap applies only when there is a length to cap to. NOTE FOR WHOEVER OWNS THOSE TWO SURFACES: they
carry the same unbounded term and want the same one-line clamp. What none of this fixes is the product gap
underneath it — the app has no concept of "the display is not reporting" (there is no `tvConnected`, and no
presence for `role=tv`), so `is_playing` stays asserted forever after a television vanishes. A clock that stops
at the end of the song is an honest-shaped lie, not the truth.

**A late anchor holds the lyrics reel rather than stepping it back (#1401).** Each anchor is read a little late, and
by a different amount each time, so on a slow TV a new anchor can land behind what the last frame drew, and a row
that had just started stepped back a line. So `LyricsOverlay` floors the position its rows read (`cuePos`) at
`holdFloor` (`src/lib/tv/lyrics.ts`) while playing: a dip under `HOLD_BACK_SEC` (0.5 s) holds what was drawn until
playback passes it, and `drawPosition` stays the honest extrapolation. The floor never advances, so the reel
drifts no further ahead of the audio than that one dip. A bigger dip is a real jump back and draws at once; every
room seek is one, since the TV applies none under `SEEK_JUMP_SEC` (1.5 s). A pause, a resume or a new song draws
its anchor exactly. Earlier and Later move the lead, not the position, so the hold never delays them, and the gap
a lyrics fix waits for is read off the same held position.

### The room link is a plain class, not a rune store

`src/lib/stores/room.ts` and `src/lib/stores/queue.ts` expose an explicit `subscribe` and plain fields. A
module-level `$state` singleton is shared across SSR requests on the server, which is a cross-request state
leak; plain fields that only move in the browser cannot leak that way. Mutations replace the container
(`this.singers = new Map(this.singers).set(…)`) so a mirror sees the change, and a component mirrors only
the fields it renders.

### Re-triggering an animation with `{#key}`

An animation reads its keyframes when it starts, and a declaration written later cannot retune one already
running. That is why the rolling position digit in `src/lib/components/QueueRow.svelte` and
`src/lib/components/ProcessingCard.svelte` wraps the digit in `{#key seq}`: replacing the node restarts the
CSS animation, which is how motion is re-triggered without a `transition:` directive (those are banned —
see [Motion](#motion-in-component-css)).

Its direction flag comes with three constraints, and all three are load-bearing:

- **`$effect.pre`, not `$effect`** — the direction must be on the element BEFORE the keyed block swaps the
  digit.
- **the previous value is a plain `let`, never `$state`** — it records what was rendered rather than being
  a dependency, and as state it would put the effect in a loop with itself.
- **it is seeded INSIDE the effect as `T | undefined`**, because `let prev = value` at the declaration is a
  `state_referenced_locally` warning and this repo treats that as a failure. The seeded form also means the
  first run writes no state, so the mount rung sees no extra pass.

### Mounting a component under `bun test`

There is no layout engine and geometry reads throw, which puts real rules on any component that binds a
size. See [The mount rung](#the-mount-rung-and-the-rule-it-puts-on-size-bindings) for what those are, and
[`docs/TESTS.md`](TESTS.md) for the two rungs the suite is split into.

## Shared components

`src/lib/components/ui/` is the VENDORED tree — `shadcn-svelte add` writes there and may overwrite it, so every
edit in it is a diff to re-apply and each one is pinned by a guard. `src/lib/ui/` and `src/lib/components/*.svelte`
are authored. The rules below are the ones an innocent edit breaks.

### The now-playing strip, and the sheet it replaced

`src/lib/ui/NowPlayingStrip.svelte` is a fixed-height strip with **no open state of its own**: no snap array, no
geometry read. **Since redesign step 4 it is a now-line, not a remote** (an owner ruling): it says who is
singing what, or what the queue waits on, and keeps the Cheer key, while the transport is in the Queue sheet
([The Queue sheet](#the-queue-sheet)), which a tap on the now-line or a swipe up on the card opens: Pause and Skip in
its compact head for everyone, and on your own song your card holds the clock, Restart, Pause and Skip (#1558). Its
one transport key is Play, in the Cheer key's slot, only with nothing playing and a song that
can start: the server starts the next song itself on any queue change or finished karaoke, but a room left idle
with a ready queue (a restart) waits for that tap. When the song starts, focus on Play moves to the Cheer key (or to
the link, on your own song) rather than falling to `<body>`. It is a mini-player card (#1558): `--card`, inset from
the screen's edges by the dock's padding, with a grabber on its top edge. The guiding track, the vocal range and key
shift are on the singer's own card on `/queue`.

**With the keyboard up the dock is a 3 px progress line (#1475).** `src/lib/keyboard.ts` reads it as a text field
in focus AND `visualViewport` shrunk, never either alone: the visible height has lost a fifth of its tallest at this
width, or 150 px on a short screen (a URL bar folding away is ~60). A focused field with a hardware keyboard, and a
window made shorter by hand or a split screen, leave the dock alone. The strip and the tabs hide in place, so they keep their state, `--dock-h`
follows the line's height, and the search box above does not move (`probe/dock-sheet.spec.ts`).

**The heart (proposal 36) rests, hidden until switch.** D-08 (ENC-API-040) deleted saves, so the layout passes
`saveResting` always and the heart keeps its slot at the end of the line, hidden and inert, as the Cheer key does on
your own song, so nothing moves (DL-BLD-53, `now-line-heart` probe). The G-12..G-17 switch PRs bring saving back as
playlists. The heart's few rules are in the root stylesheet, so `/tv` carries them too: a lazily imported component's
CSS is still listed on the importing node, and as its own file it cost more than it saved (measured, +239 B gz a route).

**Sing knows when you're On deck (redesign T5, #1431).** While your song plays next (the layout's `deckMemo`, the
same rule as the Queue tab's card), the now-line on Sing reads `You're next <singer> · <song>`, with the singer's
dot hidden: the cue leads, and who sings what stays, since `.song` is the playing title to every reader of the line.
The line's link already goes to `/queue`, where the card is. It is words in the line's one row, with the title spans
re-keyed when it comes or goes, so it adds no lit surface and moves nothing. The cue's span is itself the live region,
mounted empty with the row, so a screen reader says "You're next" once. It goes when your song starts or you tap Not yet.
Queue has the card itself, so the line says it on Sing only.

**What was deleted, and why the account is kept.** `NowPlayingDrawer.svelte` (618 lines), `NowPlayingBand.svelte`
(398) and `sheet-snap.ts` (57) are gone, with `src/lib/components/ui/drawer/` (263 lines across 13 files) and the
`vaul-svelte` dependency. The thesis is a product fact rather than a simplification: Encore's now-playing surface
is the TELEVISION, and the phone is a remote and a queue — a multi-snap sheet gave the phone a now-playing view
it never needed. The owner reported the sheet expanding on its own and covering the page, and that class of
defect was structural to the arrangement. The costs it imposed, recorded because each one is a shape to
recognise rather than a line count:

- **The snap array could only be replaced while nothing pointed into it.** vaul looked the active snap point up
  by STRICT EQUALITY on its value, so replacing the array under a live pointer yielded index −1, no snap and a
  dead handle; and the seating watch wrote a transform with no null guard, so seating before the content had
  bound its ref landed the write on `null`, permanently. Both failed silently. Snap 0 therefore had to be a
  CONSTANT reaching the stylesheet as `--snap-band`, snap 1 a derived value written `null` → tick → value, and a
  resize had to re-lay the sheet out by hand because nothing in vaul did.
- **Drag exclusion had to be an exclusion, not an allowlist.** `handleOnly` was all-or-nothing, so with it off the
  body's sliders became drag surfaces and the guiding-track thumb and the dismiss were one gesture with the
  drawer winning as ancestor. So the body carried `data-vaul-no-drag`, the transport group carried its own
  (vaul set pointer CAPTURE on press, so a drag begun on the disc retargeted its `pointerup` to the button and
  fired a click), and the metadata block had to record where a press started and disarm its own toggle past
  vaul's swipe threshold.
- **Three "optional" props were necessities.** `modal={false}`, because a permanently-mounted sheet whose
  collapsed height is the docked band cannot put a scrim and a focus trap over the page in use;
  `trapFocus={false}`, because the trap installs a document-level `focusin` capture listener for as long as it is
  enabled and enabled was `open`, permanently true; and a hand-composed grab bar, because the vendored position
  was the top of the content box rather than the row a thumb pulls.

None of that applies to a strip. The replacement's own constraints are two lines of CSS: `.meta` keeps
`min-width: 0` so the nowrap title ellipsises inside the flex item instead of sizing it (without it the Cheer key
is pushed off a 320px screen), and the TITLE is what gives up width rather than the singer's name — a truncated
name reads as the wrong person where a truncated title still reads as the right song.

### The mount rung, and the rule it puts on size bindings

happy-dom has no layout engine, so the mount harness replaces every geometry read with a THROW rather than
letting a fabricated zero pass. A zero is not a measurement, and the
two natural guard shapes around one are a permanent red nobody trusts or a permanent silent green.

The consequence is a rule about markup, not about tests. `.dock` in `src/routes/(phone)/+layout.svelte` carries
`bind:clientHeight`, so ANY reactive update in that part of the template re-runs its size binding — and on this
rung that throws. So:

> **A size binding must never be driven by a reactive prop or a `class:` directive.** State that needs to reach a
> measured subtree arrives as an ATTRIBUTE, because an attribute write re-renders nothing and cannot change the
> measured height. The deleted sheet had two such boxes (`.band-slot` and `.np-fit`) and passed every piece of
> sheet state as a callback or a getter to satisfy this; the dock has one, and the rule it has to satisfy is
> harder rather than easier. **`.dock`'s own CONTENT is conditional** — the strip swaps its title, Cheer key, cheer
> tray and offline cue as the room changes — so the binding genuinely re-runs, which is exactly the shape this
> rung objects to. No unit test mounts the phone layout today; one that does will need a layout engine, and that is
> the constraint to honour rather than to work around. The layout's own comment says so at the binding.

The same rung is why `src/lib/components/GuidingTrack.svelte` does not use the vendored Slider (the primitive
reads `offsetWidth` to place its thumb, so it cannot be mounted at all), why
`src/lib/components/LyricsReselect.svelte` hand-rolls its disclosure (the vendored Collapsible reads geometry in
a watcher that fires the moment its element gets a ref, and the deferred read then fails whatever mounted it),
and why `src/lib/components/QueueRow.svelte`'s digit roll is a keyed block plus a keyframe rather than a
class-toggle restarted by an `offsetWidth` read.

Two smaller rung-adjacent rules. A `$effect.pre` that records a previous value seeds it INSIDE the effect
rather than from the prop at its declaration: `let prev = value` is a `state_referenced_locally` warning, and
`bun run check` is held at 0 errors and 0 warnings. And pointer-event properties are not geometry — `pageY` is
a property of the event, so the delta arithmetic in `src/lib/queue-drag.ts` (`ev.clientY - startY`) is safe on this
rung where the same module's press-time `getBoundingClientRect` reads are not.

### The list rows

`SongRow`, `QueueRow` and `ProcessingCard` share `.list-row` from `src/app.css`, and the row grammar
in `src/lib/components/ui/item/item.svelte` through Item's `child` snippet — the row ELEMENT stays in each file,
because a `class:` directive is not valid on a component. Their common contracts:

- **The root's `class` attribute stays STATIC.** Any contrast check derives a row's classes by
  splitting that attribute on whitespace, so an interpolation hands it a token it then applies as a regex and
  reports a nonsense defect about an unrelated rule.
- **A processing mark is a SIBLING of the title, never a child.** The title is a clamp with `overflow: hidden`,
  which makes it a scroll container: a mark inside is clipped off-box exactly when the title is long enough to
  need the ellipsis, which is the state the mark exists to announce. The title's `flex-grow` must stay 0, or the
  clamp box fills the line and pushes the mark to the column's far edge.
- **A row announces the stage it CHANGED INTO, never the stage it was BORN in.** Both `SongRow` and
  `ProcessingCard` capture `bornStage` once with `untrack` and gate their `role="status"` region on a difference
  from it. Without it a list mounts one polite region per row, all reading one sentence: measured on /library at 63
  `role=status` insertions against 3 removals, and the same wall was latent on /queue for every stranded turn the
  moment a card kind stopped requiring a live status. Driven with the guard in place, a /queue arrival rendering 99
  stalled cards inserts 3 regions and removes 3, leaving the route's own announcer. What it gives up deliberately
  is a card that mounts already settled (failed or stalled) announcing nothing; the visible line still says so, and
  a retry that moves a card to "Making karaoke…" is a real transition and does speak.
- **`ProcessingCard` and `QueueRow` are deliberately byte-identical** on the drag transform, the digit roll and
  the dimmed treatment, because the two kinds sit in ONE list dragged by one gesture, and a difference reads as
  one of them being broken. A long-name fixture additionally
  pins the singer-dot comment in `ProcessingCard` and the gallery fixture that makes its 0px collapse visible.
- **A dragged row is transparent to hit-testing.** It is translated to sit under the finger, so as the topmost
  element at the pointer it is what `elementFromPoint` returns instead of the drop slot beneath, and a release
  on a legal target commits nothing.
- **`SongRow` offers ONE primary action.** A turn with no process is held and skipped by the rotation forever; a
  process with no turn gives the singer nothing. `src/lib/process-and-queue.ts` runs both: the process first,
  then the add, and the add only if the process started. The POST marks the song `queued` before it answers, so
  every other phone reads the new turn as "Making karaoke…" from its first frame. The job's priority comes from
  the hub's `onEntryAdded` reprioritise when the add lands.

### The Spotlight and the Guide segments

`src/lib/ui/Spotlight.svelte` is the redesign's one lit surface. A screen has at most one, and it holds the next
thing to do. Sing is its first screen (the search box). Its story is `/components/spotlight` (dev-only), filmed by
the `spotlight-*` rows of `bun run ui:review` on `vite dev` (`tests/playwright/world/gallery.ts`). Five things
keep it steady, each found as a flake:

- **No file watching.** The gallery sets `ENCORE_VITE_NO_WATCH`, and `vite.config.ts` then ignores every path
  (`server.watch.ignored: ['**/*']`; `watch: null` does not survive config resolution and left the watcher on). A
  watcher per instance ran the box out of file handles (`EMFILE`), and a trace written under `.artifacts` reloaded
  open pages; the `spotlight` probe writes one and asserts no reload.
- **One server, serially.** The story rows share one `vite dev` and run serially, and so does the probe file.
  Parallel instances share `.svelte-kit/` and reload each other's pages.
- **A cache per instance.** Each instance gets its own cache dir (`ENCORE_VITE_CACHE_DIR`, unset in normal use), so
  two cold optimisers never collide (`ENOTEMPTY`).
- **The artifacts are ignored.** `vite.config.ts` ignores `tests/playwright/.artifacts/`, where a trace `.html`
  reloaded every open page.
- **Every route is scanned at startup** (`optimizeDeps.entries`), so no late re-bundle breaks an open page.

The `spotlight` probe holds these on the same story:

- only transform and opacity move;
- the spinner obeys the grace;
- a Guide tap checks in the next frame;
- the radio group's keyboard;
- a pick the room ignores drops back;
- the focus ring on a lit card;
- every card's ink clears AA.

- **`moment`**:
  - `idle`: the raise surface, ringed in `--spot`.
  - `on-deck`: filled in the owner's colour, with a `--type-display` headline.
  - `your-turn`: the same fill, a `--type-hero` headline and more room.
  - `error`: the danger surface and ring, with no fill.
- **`colour`** is the owner's singer colour, snapped to its registry stop. Ink is that stop's certified `on_fill`,
  never a guess. The dimmed meta line is 80% of it, the lowest that clears 4.5:1 on all 48 stops.
- **Motion** is transform and opacity only. The fill is a `.fill` layer that lights by opacity, never a background
  animation. On mount the card fades in from `scale(.98)` over `--motion-base`. On deck to You're up animates only
  the headline, which pops from `scale(.92)` over `--motion-slow`. The fill is already lit, and a flood restarting
  from 0 blinked the card dark (seen in the ui:review filmstrip). Reduced motion cuts.
- **Names.** The region is `aria-labelledby` its own heading, so its name is said once.
- **`busy`** shows a spinner only through `src/lib/ui/grace.ts`: nothing for a wait under `PENDING_GRACE_MS`, and
  once shown it stays at least that long (tenet 2). `aria-busy` follows the same grace, and the ring is
  `aria-hidden`: the region's busy state is what a screen reader hears. The ring is its own, not `ui/spinner`. Importing that one from
  here moved `cn()` into a chunk of its own and cost every shipped route about 6 KB of gzipped JS (CLAIM 13).

`src/lib/ui/GuideSegments.svelte` is Guide as Off / Low / Full (an owner ruling). Fine control is behind its More key
(#1464), on the On deck card and in the You're up flood.

- **More** is a ⋯ key after the three choices, outside the radio group, so it's its own tab stop, with `aria-expanded`
  and `aria-controls`. It opens `src/lib/ui/GuideMore.svelte` in the host's own flow, below the Guide row: never a
  sheet or a popover over the page (the vaul lesson below). The panel holds a native range slider, named "Guide" with
  value text "Guide 45%", and a Room default chip that sends `null`. A drag sends at most every 150 ms, and the release
  always sends. The card sends it as the turn's preset (`turn.prefs`), the flood as the live `guide` command.
  Escape closes it and hands focus back to More; a tap outside closes it too. The flood counts the panel as a
  control, so a tap beside the slider doesn't drop it. The panel loads on first open, and like the segments it has no
  `<style>` block. The `guide-more` probe drives both hosts.

- **Levels** are in `src/lib/guide-preset.ts`. Low is 0.3, the owner's accepted default, and it is tunable there:
  change `GUIDE_PRESETS` and `guide-preset.test.ts` together. A level between presets (a room default of 0.2, or one
  the More panel's slider set) shows the NEAREST segment checked (`nearestGuidePreset`, a tie to the quieter one), so
  the control never reads as unset (#1295 review). `guidePresetOf`, which says whether a level IS a preset, keeps
  returning null there for the song list.
- **No `<style>` block:** its look is inline, because the You're up flood renders it too and SvelteKit would link a
  stylesheet of its into every route (CLAIM 13). The group sets the global ring's `--focus` to `--seg-focus`, so a
  lit card still names its own ring.
- **It is an APG radio group:** `role="radiogroup"`, `role="radio"` with `aria-checked`, and one tab stop (the
  checked segment, or the first when none is). The arrow keys move and select, wrapping, and Home and End jump to the
  ends. Each segment is a 44 px target.
- **A pick shows in the same frame.** The room's answer replaces it. If `onpick` returns false (the command never
  reached the wire), the pick drops at once. If the room keeps its level and so sends no change, the pick drops after
  `PRESS_HOLD_MS` (3 s). A change of `scope` (the song it belongs to) drops it too, so a pick never carries onto the
  next song even when that song's level is the same.
- **Paint.** A checked segment is filled in `currentColor` and its label inked in `--seg-ink`, which the Spotlight
  sets to its own surface. The focus ring keeps the pill's radius and takes `--seg-focus`. A lit card sets that to
  `--on-spot`, which is certified on the fill, so the ring clears 3:1 on all 48 singer colours. Elsewhere it is
  `--role-focus`.

### Charts, fields and the rest

`src/lib/charts/Trend.svelte` and `src/lib/charts/Bars.svelte` are marks made of real focusable, labelled
elements rather than plotted paths, which is the whole reason `src/lib/components/ui/chart/chart-container.svelte`
is used for its CONFIG CONTRACT alone: adopting the library's marks would delete the charts' keyboard and
screen-reader surface. A series colour is read as `var(--color-<series>, <token>)`, and the fallback is
deliberate — the custom property is emitted at RUNTIME, so no static scan can see it. Each Trend column claims a
full tap target, so a long window overflows and scrolls rather than shrinking days below a tappable size, and
its readout is revealed on `:focus` as well as `:focus-visible`, because the latter is keyboard-driven and does
not match a touch tap. A `title` attribute is desktop-only and can never be the sole carrier of a value. The Trend
is ONE tab stop, on today until a day is focused, and the arrow keys, Home and End move between its days, so a
keyboard user does not tab through a month of columns (#1651).

`src/lib/components/ui/input/input.svelte` and its sibling select share the `.encore-field` look and three hard
floors: `min-height: var(--tap)`, a 16px font-size on every variant, and `border: 1px solid var(--control-line)`
for the boundary that identifies the control. Two composed fields carry that boundary without the class:
`src/lib/ui/FindField.svelte`'s `.findbox`, where the WRAPPER is the boundary because the inner input is
`border: 0`, and `src/lib/components/CodeEntry.svelte`'s `.segment`, which must override the `.card` it also
composes. That last file also
makes the boxes the source of truth and derives `value` from them, and its completion callback CARRIES the code
— the binding reaches a parent an effect later, so a parent reading its own binding sees the code one character
short and returns silently, which is how the last keystroke and a whole-code paste both do nothing.

`src/lib/components/ColourRing.svelte` is one `role="slider"` on the whole disc: a single tab stop with
`aria-valuetext` over the stop's NAME, arrow steps that WRAP because hue is cyclical, and a diameter derived
from `--tap` — a percentage height resolves against an auto-height parent and computes to zero. Its `taken` pips
are information, never a block, because two singers sharing a colour is legal. The palette's measured contrast
is checked in `tests/unit/lib/palette-registry.test.ts` and deliberately not shown to the person
picking.

There are TWO label REGISTERS, and which one a label wears is decided by what it labels, not by which component
renders it. A FIELD label is `app.css`'s `.control-label` or ui/field's `[data-slot='field-label']` — the same
dress (`--ph-text-md`, weight 500, sentence case, `--ink-dim`). The CLASS is for a label that has to be a plain
`<span>`, so it carries the dress the primitive would have rendered: either nothing a real `<label>` can point at
exists (`ColourRing`'s `role="slider"` disc and `CodeEntry`'s `role="group"` of boxes are named by their own ARIA),
or the label already sits inside a wrapping `<label>` and a `[data-slot='field-label']` would nest one label in
another (the join screen's name field wraps its `Input`, so the association is implicit). A SECTION label is
`.grouphead` above a list of rows, and the `eyebrow` button variant above a disclosure; `app.css` dresses it
uppercase and letterspaced, and Sing, the Queue and settings re-dress it in dim sentence case (the redesign's no
eyebrows). They must not be swapped: `.control-label` WAS `.eyebrow`, dressed in the section register, and
settings' You card ended up holding both — a sentence-case `Name` (it reads `Your name` now, see the wording rule
below) over an uppercase `YOUR COLOR`, meeting across
one 8px card gap. The rule is stated as ITSELF, not only as a list of the register's own rows: the register may
dress a heading over a list or an eyebrow over a block as often as it likes, but it may never sit on or inside a
field label. The row list is kept as well, as a second and narrower guard — it is the only thing that notices the
register SPREADING, and it reddens when a surface legitimately grows a section heading, which for a tripwire is the
point rather than the flaw. Keep it in the test, not in prose: the copy this paragraph used to carry went false twice
over — it named a `.fact` row where the dressed class is `.lab`, and a now-playing sheet that no longer exists. The
phone has no `--ph-text-xs`/0.1em row left: the song page's Key and Range `.lab` was the last, and it went sentence
case in #1433. `GuidingTrack` was another until its eyebrow was retired — it
labels a slider AND it rendered that eyebrow inside a real `[data-slot='field-label']`, which was the whole evidence at
the time: the row's hosts were then the now-playing sheet and `/components`, and no screen put the two dresses side by
side the way the You card did. `/queue` replaced the sheet and DOES, so the comparison exists now — its now-playing card
renders the key row's `.control-label` 8px above `GuidingTrack`'s box (the card's own `row-gap`) and 20px above
`GuidingTrack`'s field label, which adds the Field primitive's 12px `margin-top`; measured at 390x844 — and the two
labels agree, which is why the key row carries the shared class rather than re-declaring
three of its four properties locally. (`/components` still renders no second field label: the gallery imports no
`Field.*`, no `ColourRing`, no `CodeEntry`.) Its label text is the primitive's now; the row
kept the value's rank by moving `.gt-val` UP to `--ph-text-md` rather than holding the label down, and `/settings`
already labels the same knob at room scope as `Guide · <n>%` in that dress.

ONE MORE LABEL DECISION, about the WORDS rather than the dress. A field label takes the second person exactly when
the value is the singer's OWN — `Your name`, `Your color` — and stays a bare noun for anything the room or the box
owns: `Guide`, `Font`, `Join address`, `Room code`. Every field label in the tree is a bare noun except
those two personal values, each of which appears on both surfaces that edit them (`/settings`' You section and the
join screen's identity pane) — four labels, and `label-register.test.ts` holds that set exactly, in both
directions, beside the census it sits in: 33 field labels, 4 possessive and 29 bare. The possessive set is the rule;
the total is the proof the filter behind it found anything. The possessive is not decoration: the string is also the accessible NAME — `ColourRing` hands one
`label` to both its heading and its disc's `aria-label` — so it has to say whose colour it is out of visual
context, where the `You` card title is not read with it. It is the app's voice elsewhere (`Your library`,
`Your lyrics`, `Your pick`, `Your profile`) and `ColourRing`'s own default prop, which `/settings` was the single
site to override away — leaving one control under two names on two screens, `Color` here and `Your color` there.
`tests/unit/lib/label-register.test.ts` pins both halves, the dress and the wording. The dress half is checked per
ELEMENT — no class dressed with `text-transform: uppercase` may sit on or inside a `<Field.Label>` or a
`.control-label`, in markup or as an inline style — which is what makes it indifferent to the register growing, since
the register is entitled to grow. Keying on the transform rather than on a tracking value is what reaches `app.css`'s
own `.grouphead` at 0.14em, the television's rows at 0.16–0.2em and `/components`' inline `.1em` sites, none of
which the old `0.1em` scan could see. It carries the retired defect's own shape as a FIXTURE, so the zero cannot go
vacuous if the markup idiom changes.

`src/lib/ui/icons.ts` ships path data and no codepoints: several transport codepoints default to colour emoji,
the text-presentation selector is honoured unreliably on exactly those, and an emoji is a different drawing on
every platform. `src/lib/ui/Icon.svelte` renders at `1em` in `currentColor` and is `aria-hidden` by default, so
one path serves a phone button and the stage, and an icon-only control's name lives on the BUTTON. The tap
target belongs to the button too — shrinking the hit area to the glyph is how a control ends up present and
unhittable.

**The TV has its own icon set (#1677).** `Icon` imports the whole phone map, so anything under `lib/tv` draws
through `src/lib/tv/TvIcon.svelte` and `src/lib/ui/tv-icons.ts` instead: only the marks the TV draws (play, flame,
gift), copied from their phone twins rather than shared, because a shared module became its own chunk that every
phone route paid for. `tests/unit/lib/tv/tv-icons.test.ts` fails if a TV file imports the phone set or a copy drifts
from its twin. A new TV mark goes in `tv-icons.ts` (and in `icons.ts` if the phone draws it too).

**The redesign's icons (DS-20)** are one component per sprite symbol in `src/lib/components/enc/icons/` (`Mic.svelte`,
…), 24 px in `currentColor`, `aria-hidden` unless given an `aria-label`. There is no `<Icon name>` switch or index, so
a route carries only the icons it imports. `tests/unit/lib/enc-icons.test.ts` fails if one drifts from the style
guide's sprite or the set stops matching it. The `@lucide/svelte` barrel fails lint everywhere; a Lucide icon comes in
by `@lucide/svelte/icons/<name>`. The old screens keep the sets above until their switch PRs.

### The phone header

Every phone route wears one header, ink on the ground with no surface, as in the Spotlight prototypes
([design/redesign.md](design/redesign.md), redesign step 9, #1428):

| Route                                                  | Component     | What it shows                                         | The h1                 |
| ------------------------------------------------------ | ------------- | ----------------------------------------------------- | ---------------------- |
| Songs (`/`)                                            | `PhoneHeader` | the "Encore" wordmark and your avatar                 | "Encore"               |
| `/queue`                                               | `PhoneHeader` | a back arrow to Songs, then the same                  | "Queue", hidden        |
| a page (settings scopes, `/host`, `/stats`, `/song/…`) | `PageHeader`  | the back arrow, the title and its scope chip          | the title              |
| the join landing (both steps)                          | `PhoneHeader` | the wordmark, the name end empty                      | "Encore"               |
| the error page                                         | its own copy  | `PageHeader`'s back arrow and title, in static markup | "Not found", or "Something went wrong" |

- **The wordmark is drawn once and named by a visually hidden h1** (`.vh`): "Encore" on Songs, "Queue" on /queue,
  because the prototype draws no second title. The route announcer and a heading jump still find it.
- **Songs and /queue scroll the header away**, so `/queue`'s card-to-you scroll treats a header above the
  viewport as covering nothing. **A page's header is sticky**, so a settings scope's chip stays beside the control
  a change is made with. At rest it is ink on the page's glow; once the window has scrolled, a full-bleed ground is
  cut in under it (drawn only while scrolled, no transition) so rows never read through the title. A flat fill at rest showed as a slab
  against the glow.
- **A page's first paint waits for its whole header** (`<link rel="expect" href="#page-header" blocking="render">`).
  A slow cold load could otherwise paint mid-parse, the gear without its title, and then grow (#1533).
- **The right-hand cluster is reserved from the first frame**, empty until the room says who you are, so your avatar
  arriving moves nothing. The route passes `me`; the header holds no subscription of its own.
- **Your avatar (your colour, your initial) is the way to G-29's `/you`** (#1475, ENC-YOU-090), named "You: <name>";
  You has the door to the room's settings, so the header carries no gear.

`PageHeader` is also the operator pages' heading (`/admin`, `/metrics`). Its inline gutter is measured against
`100dvw` and not `100%` (against the shell the term binds on every desktop page), its `width` is a definite
100% and not `auto` (the shell does not stretch its children, so `auto` shrink-wraps it into a centred title
chip), and its sticky offset carries `env(safe-area-inset-top)` because a sticky offset is measured from the
scrollport rather than from the shell's padding.

## Routes and screens

### Phones versus the television

The phone tabs live in the `src/routes/(phone)/` route group; `/tv`, `/admin`, `/metrics` and `/components` sit
outside it, the same set the phone inventory exempts from the phone route walk. The group's layout is the only
place that opens a `role=phone` socket and renders the dock, toaster and turn sheets, so none of that reaches the
television: a `role=phone` socket on `/tv` would register the television as a singer present in the room. The
toaster itself loads only when a toast is wanted: import `toast` from `$lib/ui/toast`, never from
`svelte-sonner`, or that toast waits for another one to load the toaster (`toast-lazy.test.ts`). Sonner holds
every toast pushed before the toaster mounts. A second after the layout mounts it fetches the chunk without
mounting it, so a phone that goes offline on its first visit, before the service worker has precached the
chunk, still shows its failure toast at once (#1446). If the chunk fails to load (a first visit, before the service
worker has precached it), the next toast or the phone coming back online fetches it again under
`?retry=N`, because a browser keeps a failed `import()` of one URL failed for the page's life. The chunk's URL
comes from `config/chunk-url-plugin.ts` (`probe/toast-lazy.spec.ts`). The new screens' `EncToaster` loads the same
chunk (`ui/sonner/index.ts`, sonner's own `SonnerToaster` beside the old wrapper): with two, sonner's code sat in a
chunk both shared, which a retry of either could never fetch again. Phase 9 deletes the wrapper from it. It fetches
the chunk a second after it mounts too, without mounting it: a lazy sheet can share one of the toaster's chunks, and
with the toaster already in the page, that sheet's "Couldn't load this" still shows when the shared chunk fails (#2644).

The root layout holds only the head and imports no stylesheet. The phone layout imports `phone.css` (`app.css`
plus the phone glows), so it and the dock ship as one sheet; `/tv` imports `tv.css` (`app.css`, the TV tokens
and `lib/tv/glow-tv.css`, never the phone glows, DS-23; the new TV at `/tv?ui=next` loads `lib/tv/next.css`
instead, never `app.css`); every other surface's own `+layout.svelte` imports
`screens.css` (#1309). A shared `app.css` chunk would split the phone's sheet in two and cost about 480 B gzip;
`tests/unit/routes/route-styles.test.ts` checks every page has exactly its surface's one.

The root `+error.svelte` can import no stylesheet: the client loads that page on every route, so its CSS would load
everywhere. Instead `hooks.server.ts` inlines `error-page.css` (which imports `screens.css`) as a `<style>` into any
page that carries `data-error-page`, so a server-rendered error is styled on first paint and with JavaScript off
(#1361); the page's own lazy import covers an error rendered on the client. `error-page-first-paint.spec.ts` checks it
with JavaScript off. An error page has no dock, so it links back to the room itself: `/tv` from the TV, `/` from
anywhere else. Its top bar (#1466) is `PageHeader`'s back arrow and title drawn in the page's own markup, styled from
`error-page.css`: `PageHeader` and its Button put ~17 KB gz of JS on `/tv`. The title says what happened ("Not
found", "Something went wrong"), so the status code and the server's default message are not repeated.

The router resolves routes on the server (`router.resolution: 'server'` in `vite.config.ts`, #1364). With the
default, every route's entry JS carried a manifest of every page, about 47 B gzip per page, so each new page grew `/`,
`/queue` and `/tv`. Server resolution dropped about 3.0 KB from each, and a new page now adds nothing to them. The cost
is one small request the first time a client-side navigation reaches a route this tab has not resolved yet. In
CLAIM 10, the first dock tap of a run took 80–105 ms against 59–81 ms on `main`, while the medians stayed level.

### The dock and `--dock-h`

**ONE FIXED CONTAINER, ONE ROW.** `.dock` in `src/routes/(phone)/+layout.svelte` holds `NowPlayingStrip`, or the
keyboard's line. The tab bar under it went with #1475 (see [Songs and the Queue](#songs-and-the-queue)). The dock is
NOT inside `.app-shell`: the shell is centred and width-capped, so on a tablet a dock inside it would float in the
middle of the screen.

**THE DOCK HAS ONE HEIGHT (proposal 13).** It is always the strip, whether the room is idle, queued, playing, cheering or offline. Every strip state is one
`var(--tap)` row — the four reactions sit behind a Cheer key and swap in for the now-line, "Reconnecting…" takes the
title slot, and an idle room reads "Nothing playing". The dock carries no pause, restart or skip in any state
(redesign step 4), only the idle Play in the Cheer key's slot; `measured-dock` and `dock-cls` assert that too, and
on the new phone that Play is the drawer card's (#2980: `now-card-idle-play` reaches the idle room through a reboot
and taps it; the same server `play` starts the next ready song). Before, the dock had three heights (48,
93 and 164 with a reaction row), and each step moved its top edge on every phone in the room.
`measured-dock.spec.ts` asserts the one height across states and surfaces; `dock-cls.spec.ts` asserts no layout
shift from the dock across seven room transitions at 390x844 and 320x568.
Readings below that quote a 46px dock or a top edge of 854 (1440x900) / 798 (390x844) predate it.

`src/routes/(phone)/+layout.svelte` is the only writer of `--dock-h`, the dock's measured (never guessed) height,
published on `documentElement` so every scrolling column can reserve it in normal flow. Rules:

- Exactly one element adds `env(safe-area-inset-bottom)` — `.dock` itself, under the strip, since the tab bar
  went. That inset reaches every column through `--dock-h`, so a second `env()` term anywhere else doubles the
  gap; `measured-dock.spec.ts` reads the dock's own padding for that arm, and the strip's as 0.
- The effect's teardown is contractual. An inline custom property on `:root` outlives its writer and
  outranks any stylesheet rule, so a stale `--dock-h` would pad the television's stage by a dock it has not
  got, and no media query could override it.
- No media query may set `--dock-h`; the measurement outranks it, so such a rule is silently dead.
- **The height is MEASURED, and a token-arithmetic version was tried and failed.** A tab (when there was a tab bar)
  rendered 45px against a declared 44, because its icon, gap and label outgrew the 32px that `min-height: var(--tap)`
  leaves inside `padding-block` under border-box — the declared total came to 102px against a rendered 91. The content-driven
  height is also the CORRECT one: the chrome holds text, and a frozen height would clip the label at the
  browser's 200% text-only zoom. Do not re-attempt it; `src/app.css` records the same finding.
- `dockH` seeds at a plausible height, not 0, so a column reserves roughly the right space on the frame before
  the bind lands rather than jumping.
- The strip's progress hairline extrapolates between broadcasts, and its anchor is captured inside the effect
  that also reads `isPlaying`. A resume re-delivers an equal `positionSec`, and writing an equal primitive into a
  `$state` scalar notifies nothing, so a separate anchor effect never re-runs and the interval keeps
  extrapolating from the pause-time wall clock.

### The cheer picker

The Cheer tray holds four reactions, **More** and ✕ (`ReactionRow`). More opens the sheet (`ReactionSheet`): a native
modal `<dialog>` at the bottom with all 16 reactions in a 4×4 grid and ✕, no title or helper text. It takes the
tray's place: the tray and its 6 s timer close as it opens, a tap sends and keeps it open for another, and ✕, Esc or
a tap on the backdrop closes it with focus back on the Cheer key. It closes with the tray's own conditions too (a
song change, the link down, your own song). The list is `REACTIONS` in the contract, which is also the server's
allowlist; the rate limit is unchanged. The tray's four pictures ship with the page as hashed files (`?no-inline`),
not data URLs in its JS, and the service worker precaches them, so they draw on first use and offline (#1551); the other twelve
(`assets/reactions/more/`) and the sheet itself load on first use, so `/tv` carries only the one lazy import (#1467). The sheet's CSS rides in that chunk (`css="injected"`): as a
stylesheet, SvelteKit would link it on every phone route up front (#1505).
`cheer-picker` holds the sheet, the focus return, the tap floor and a sheet-only cheer reaching the TV.

### Offline, and which taps survive it

**THE REMOTE MAKES TWO DIFFERENT PROMISES AND NO SURFACE MAY BLUR THEM.** A QUEUE op — add, move, remove — rides
`QueueStore`, which keeps accepting taps with the socket down and replays the pending one on the next
`queue:sync` through `resendPending()`. A PLAYER command — play, pause, skip, restart, ±key, the guiding track —
goes through `RoomLink.command`, which is one `WsClient.send` with no pending ledger behind it: **dropped means
lost.** The strip's offline cue says only "Reconnecting…" because that is the one sentence true of both, and
`--warn` rather than `--danger` because a dropped socket self-heals on the next backoff tick.

**A tab LOADED offline gets the same dock and the same one cue** (#1637). It never learns who it is, so it stays
on `RoomPending`'s grey rows. Once `/api/me` has gone unanswered for `UNREACHABLE_AFTER_MS` (`status ===
'unreachable'`, which sets `offline`), the dock shows, saying "Reconnecting…", and `RoomPending` adds only its
hint, "Check you're on the party Wi-Fi.", the one thing a guest can do. It doesn't repeat the cue. Back online,
`/api/me` answers and the tab fills in by itself; a guest who never joined gets the join screen with no dock.
`probe/offline-load.spec.ts` covers Songs, the Queue and the never-joined guest.

`RoomLink.command` returns the boolean `WsClient.send` has always returned. `false` means the socket was absent
or its `readyState` was not OPEN, so the server never heard it. **Every call site reads it** — three today, all on
/queue and the layout — and `tests/unit/lib/player-command-drop.test.ts` is the guard. It allow-lists the consuming
shapes rather than banning the bare statement, because `onskip={() => room.command(…)}` discards the result just as
thoroughly while looking like it uses it, and it requires the receiver to be the `room` singleton so an aliased one
has to be argued rather than smuggled past. **Its scan is the whole of `src/`**, which is what the word exhaustive
has to mean here and for one revision did not: it read the two files the call sites happened to live in, so a bare
`room.command(…)` pasted into `src/routes/(phone)/+page.svelte` — one of five files importing the singleton — left the
suite green. The file now derives that importer list and asserts the scan reaches all of it, ahead of the arm that
relies on it. (The one deliberate silent drop in the tree is the TV's `tv:telemetry`; the TV socket section says
why.)

A call site can owe one of two things, and which one depends on whether it holds an optimistic value:

- **An optimistic value may not move on a drop.** Two controls hold one, on /queue's card and the You're up flood: the
  ± keycaps (`keyDraft`, in `$lib/live-tune.svelte.ts`, which both share) and the Guide segments (their own pick,
  `GuideSegments`). Both are "no local opinion" drafts —
  cleared when the room answers and on a song change, set only by a command that reached the wire.
  **A DRAFT IS ONLY HALF OF IT WHERE THE CONTROL IS A THIRD-PARTY WIDGET**, and the slider (`GuidingTrack`, which
  /queue drove until redesign step 5b) shipped on that half
  alone for a revision. bits-ui keeps its own copy of a slider's `value` and reads the thumb position, the filled
  range and `aria-valuenow` out of it, so holding the draft back left all three advancing on a refused command:
  measured offline against a room at 0%, `aria-valuenow` reached 95 and the thumb 92% of the track while the
  readout still said "Off", and it survived the reconnect. The phantom then ARMED THE NEXT INPUT, because the
  keyboard path steps from that same copy: one arrow key sent a step off 95 rather than off the room's 0. The
  repaired control was driven on the same scenario — offline drag to the far rail moved nothing, and one
  ArrowRight after the reconnect put a single step off the room's own level on the wire.
  The fix is a CONTROLLED value — `GuidingTrack` passes `bind:value={getter, setter}` where the getter
  is the room's level, so a move is a request and there is no second copy to diverge. A `bind:` cannot travel
  through a spread, which is why `FieldSlider` has to declare `value` instead of letting it ride `...rest`. Not
  `{#key}` on a refusal: re-creating the control drops focus, so a keyboard guest would be thrown out of it on
  every dropped keypress.
- **A say is owed where failure is indistinguishable from success.** Restart, play/pause and skip (on /queue's Now
  card, sent through the layout's `'transport'` context, typed in `src/lib/transport-controls.ts`) hold no optimistic
  value, so there is nothing to roll back — but on SUCCESS they change nothing locally either, since the next
  broadcast is what redraws them. Silence therefore cannot be read at all, and the
  guest's only remaining move is to tap again. `transport()` in `src/routes/(phone)/+layout.svelte` answers with one
  `toast.error` carrying `id: 'transport-dropped'`: sonner keys toasts by id, so a mash updates the single
  notice and resets its timer instead of stacking a tower of them over the dock.

**THE BAR IS NOT A SUBSTITUTE FOR THE NOTICE.** It answers "is the link up?", is up for the whole outage, and
deliberately declines to say which taps survive; the notice answers "did the command I just issued land?". Nor is
the bar reliably up when a send fails — `connected` flips in the socket's `onclose`/`#presumeDead`, while a send
reports `false` the moment `readyState` leaves OPEN, so a tap in the window before `close` is dispatched is lost
under a bar that is not showing yet.

**THE LIMIT NEITHER CUE COVERS, recorded because it is real:** a FROZEN socket still reads OPEN, so the send
returns `true` and the command is lost with no signal anywhere. Nothing at a call site can see that. What bounds
it is `WsClient`'s liveness watchdog and its `offline` listener — without them, detection waits out
`heartbeatMs` + `livenessTimeoutMs`, 15s + 10s, and client.ts holds the measured readings from a real cut.

### Songs and the Queue

**No tab bar (#1475, the owner's option B).** The phone has one bar, the dock, and two places:

- **Home** (`/`) is G-05's [Discover](#discover-g-05) since its switch; the old Songs tab, its Ready shelf and
  `/library` are gone (an old URL is a 404). The admin's Manage is A-11's `/admin/library`.
- **The Queue** is [the sheet](#the-queue-sheet) the dock's card opens on a tap or an upward swipe, from any page.
  `/queue` is still a page (the now-line's `href`, for a phone without the sheet's chunk, and Pick another lands
  there), and its header
  carries a back arrow to Songs, because no bar under it does.
- **You** is behind the avatar in [the phone header](#the-phone-header); the room's settings are a door from You.

**The thesis the split rests on: Encore's now-playing surface is the TELEVISION.** The phone is a remote and a queue,
so it never needed a multi-snap now-playing sheet. `src/lib/ui/NowPlayingStrip.svelte` is a fixed-height strip with no
snap array, no drag and no geometry read, and since redesign step 4 it is a now-line with no transport but the idle
Play. Everything the sheet's body held, and now pause, restart and skip, — ± key, the guiding track, the range bar,
a clock readout — is on the Queue tab, above the list it acts on, because those controls act on what is PLAYING and the
playing song is not in the queued list. `vaul-svelte` is GONE: the `/components` gallery was its last importer, and
once that section was replaced by the strip and the tab bar the dependency and the 13-file `components/ui/drawer/`
wrapper were deleted with it. Measured on the build afterwards — `vaul` appears in no client artifact at all, and
deleting the wrapper took 5,152 bytes out of the root stylesheet every surface downloads, /tv included (55,927 →
50,775), 3,211 of them being 24 rules whose selector spelled `data-[vaul-drawer-direction=…]`.

The strip sits inside ONE fixed `.dock` in `src/routes/(phone)/+layout.svelte`, which is also the single writer of
`--dock-h` (the section above holds that contract), measured by `bind:clientHeight` on `.dock`.

Reordering the queue lives with the rows it moves, on the Queue tab. It is a live sort with no mode, split in two:
`liveSortTarget` in `src/lib/reorder-mode.ts` is the arithmetic — it both places the rows and decides what a release
commits, so a drop cannot land somewhere the guest did not see — and `src/lib/queue-drag.ts` is the browser wiring.
Geometry is measured once per gesture at press time (rows change height mid-flight), pointer listeners go on `window`
because the pressed grip becomes a detached node as the list reorders, and focus is returned by attribute for the same
reason; all three of those rules live in `queue-drag.ts`, and the route keeps only the reactive state they drive.
Arrow Up/Down on the grip is the single-pointer alternative (SC 2.5.7 / 2.1.1).

**BOTH ROW KINDS TAKE THE GRIP, and the cooking one is the row a guest most wants to move.** A song that is still
processing holds its turn, so it is a queued entry like any other: the server's `line.move` gate consults
identity, an integer index and ownership, never readiness. The handle is gated on `ProcessingCard`'s `grip` prop —
not on `reorderable`, which only widens the actions cluster — and a route that passes one where the component
reads the other leaves the cooking card with no handle and no keyboard path beside neighbours that have both,
which reads as broken rather than as a rule. One known cosmetic cost: `--row-h` is the CARRIED row's single
measured height, so dragging a tall cooking card shifts its shorter neighbours by a cooking-card height. The
committed target is unaffected, because `liveSortTarget` counts measured row CENTRES.

**WHICH CARD A QUEUED ROW GETS IS A READINESS MAPPING, NEVER AN "IS IT IN FLIGHT" TEST.** `queueCardKind` in
`src/lib/readiness.ts` is one expression over `displayReadiness`, and the Queue tab's gate on it is
`{#if card !== 'plain'}` — a list of kinds there means a kind added later falls through to a plain `QueueRow`,
which is the bug surviving its own fix while every `.proc` assertion keeps passing. A card kind is **a claim about
whether the rotation can ever play the entry**, the same question `nextPlayableEntryId` and the server's
`nextPlayable` act on, so there are four:

- `plain` — the turn will play (or the live status says it is about to). `QueueRow`. A catalog copy that is
  singable wins over an in-flight live status, so a screen that missed the song's `ready` frame is corrected by
  the next `queue:sync`, which the server sends when the song turns ready, without a reconnect (#1071,
  `probe/missed-ready-frame`).
- `processing` — something is making its karaoke. The only kind that draws a bar, and the only one that reads
  `status`/`pct`; an ABSENT live status is a real case there (the catalog says cooking, this phone holds no
  broadcast, reachable whenever `refreshLibrary()` throws) and `queued` is the least-committal honest stage for it.
- `failed` — a process RAN AND DIED, from a live `media:status`. This is the only kind on this surface that earns
  the **danger** family.
- `stalled` — **a dead turn**: a queued entry whose stems gate is open with nothing in flight that could close it,
  or one the server has already called `unservable`. It takes **warn**, and the token rule is what decides that
  rather than taste: the client cannot tell a turn whose process half never landed (permanent) from the
  one-round-trip window on another guest's phone between the add and the `media:status` that follows it
  (transient), so it is not entitled to --danger — which also settles the grace question with no clock at all. A
  warn card saying no karaoke is being made for this turn is TRUE in both readings. A client-side `addedAt` age
  gate is NOT available as an alternative: that field is a server stamp, so comparing it against the device's
  `Date.now()` is cross-clock.

The stalled card carries the only **retry** in the tree that can recover a stranded turn without searching for the
song again (SongRow's `data-retry` is reachable only from a search result). It is **ungated by ownership**, unlike
remove: a retry destroys nothing, /api/process is already callable by any joined singer for any song, and every
stranded turn in a real room tends to belong to a singer who is `· away`. It runs the process ALONE —
`processAndQueue`'s `hasQueuedTurn` branch — and a refusal rolls back the optimistic status mark and NOTHING else,
because the turn rides `QueueStore` and is resent on resync, so rolling it back would delete a turn the guest
asked for. The request itself is `RoomLink.requestProcess`, hoisted off the Sing tab once it had two callers.

**Queue news needs a pure function AND a caller that seeds it honestly.** `queueAnnouncement` in
`src/lib/phrasing/queue-announcement.ts` is silent with a NULL baseline, so joining a busy room does not read the
whole queue aloud — and that guard is defeated by a caller that seeds the baseline before the socket has spoken.
`room.queue` is constructed before the socket opens, and an empty list in that window is indistinguishable from
an empty queue, so `QueueStore.synced` (set only by the `queue:sync` handler) is what the Queue tab gates its
announcement effect on. The first SYNCED list is the baseline even when it is empty: seeding from the first
non-empty list instead would swallow the first add in a room that really was empty.

**Every phone page has a join gate, including the Queue.** An unjoined visitor to `/queue` — a shared or bookmarked
link, a second device, a guest who tapped Leave — is sent to G-02's `/join` in the entry's place (AR-31,
ENC-JOIN-090) rather than shown a route's own empty store as a fact about the room. The page draws nothing until the
link has said who this phone is.

### The Queue sheet

**The dock is the one place that says what is playing (#1475, an owner ruling).** `/queue` has no Now row: your card,
then the list. The dock is a mini-player card (#1558): inset from the screen's edges, floating over the page, with a
grabber on its top edge and no key of its own for the sheet. A tap on its now-line, or a swipe up anywhere on the
card, opens the Queue sheet, `src/lib/ui/QueueSheet.svelte`, from the bottom edge over the page and the card (it
rises, unless Reduce Motion is on): its compact head is the song, the singer, Pause and Skip, a progress bar and the
clock; under it is the Queue page itself (your card, the list, reorder), rendered whole, so the sheet never
re-implements a turn. While you are on deck the head stays on top and your card sits under it (#1670); when your
song starts the head goes, the Queue eases up from its height, and your card, now first, wraps the top: the grabber
sits on your colour and the card meets the sheet's edges, with its rail, clock, Restart, Pause and Skip (all at once
under Reduce Motion). On `/queue` the sheet is the head alone. It is a history
entry (`pushState`, `page.state.queueSheet`), so Back closes it, as do a swipe down on its own handle, Escape, a tap
on the scrim, the handle again, and the keyboard coming up. Both chunks load on the first open, so no tab's first
load pays for them; if they cannot load, the handle goes to `/queue`.

**Your turn is `/turn`** (ENC-TURN-090, G-22 to G-26), which the new phone's socket opens when your song starts
(`session.ts`). The old drawer's turn lip and card are gone, and the old tabs do not send the phone there: `/queue`'s
own card and held row still say it until that page goes (#2821).

**Only the handles read a swipe** (`src/lib/ui/swipe.ts`: 32 px, mostly vertical). The old drawer opened by itself
under a drag and covered the page, so a drag anywhere else on the dock or the page opens nothing:
`probe/dock-sheet.spec.ts` drags the now-line and the page and asserts the sheet stays shut, and CLAIM 3 drags the
strip and asserts nothing is open.

**The transport** is Pause and Skip in the head for every phone, and Restart, Pause and Skip on the singer's own
card (#1558), each a 44 px key in a `Playback` group. When the host set **Who can skip** to **The singer** (The
party › Turns, two chips), the head's Skip shows only on the singer's phone, and the server refuses
anyone else's skip with "Only Maya can skip this song." (#1571). They go through the phone layout's `transport()` and tap target,
so the dropped-command notice and the settle window are unchanged. **The bar seeks** (a range input, one `seek`
command naming the song on release), the `playback` room control (D-02): a command the room's host locked is
answered `player:locked`, and the phone says "The host locked this." When the last Skip takes the head away, focus that
fell to `<body>` goes to the dock's now-line link. With nothing playing but a song ready, the only Play is the strip's,
beside `Ready when you are`.

The playing song's key and guide belong to its singer (ARCHITECTURE.md §10), so the keycaps and the Guide segments are
on the singer's own card. No other phone shows them: the Now row's `Key +2 · Guide 40%` line went with the row.

On a cold load the list's skeleton holds its place from the first frame but is seen only past `PENDING_GRACE_MS`
(300 ms), so a quick sync never shows it, and the list that replaces it later is never held back for it (#1090,
#1171). Past the grace, "Loading the queue…" is written into the page's polite `.sr-live` region as text, and cleared
when the sync lands, so a screen reader hears it (#1328). An unjoined visitor is sent to G-02's `/join`
(ENC-JOIN-090), so no join screen is drawn here.

A tap that the server refuses because the song is someone else's (an old tab still showing the keycaps) gets the stale
notice "Only Maya can change their key." The phone knows names, not pronouns, so it says "their".

### Your card: On deck, then You're up

`OnDeckCard` is the Spotlight on `/queue` (redesign steps 5 and 5b, #1154): the screen's one lit surface and the
first thing on it, above the Now row. It is `ui/Spotlight` filled in your colour, its ink the stop's certified
`on_fill` (the dim lines and the keycaps' boundary are that ink at 80%, which clears 4.5:1 on all 48 stops), so it
reads on all eight singer colours. **On deck** while the song before yours plays: "On deck" with the time left at
the line's trailing edge (no "After Maya": the Now row under the card names her with her dot, #1468), the
`--type-display` headline "You're next", your song, then the Key row (its words are the key and range, always a line,
so a key tap changes words and adds no row) and Guide as Off / Low / Full (`GuideSegments`). They set the key and guide
your song will start in (the entry's preset), and a "Let Maya go first" chip, named "Not yet — let Maya go first", is
offered once. In the last 30 s the card takes its heads-up class, a cut. **You're up** once your song plays: the same
rows drive the live song (`stepKey`, and a Guide pick is one `guide` command naming the song), and an (i) icon link
named "Song details and lyrics" takes the slot "Not yet" held. If "Not yet" had focus as it leaves, focus goes to the
card's first enabled key.

It is **one box for both moments**. The route renders it in one `{#if}`, so the handoff gives the same instance new
props rather than a remount. Both moments draw the same rows at the same headline size, and the card keeps the height
it had on deck as a `min-height` once it is up, so a wrapped "Not yet" at 320 cannot make it shorter. The queue patch
that starts your song lands a frame before `playback:state` names it, so an entry of yours already `playing` is up
too: for that frame the card shows its preset, and its keys stay enabled and set the entry's preset as on deck. A
Guide pick never carries onto the next turn (`GuideSegments`' `scope` is the entry). `queue-spotlight` drives the
handoff at 390 and 320: the card above the Now row, the key between the header and the dock (G1), the same element,
the same height, no layout shift inside `main`, and the same card after a reload. Being first, it needs no
"your card comes to you" scroll; only a failed queued card does.

### You're up on every other tab: `/turn`

The old flood is gone (ENC-TURN-090), with `$lib/youre-up` and its buzz. The moment is G-24 You're up on `/turn`,
with its key and guide (G-26) and its motion, opened by the new phone's socket from wherever it is. On the old tabs
that are left, `/queue`'s card says it, and the TV's card tells the room.
- **It is said once**, from the layout's region that was mounted empty (`data-youre-up-live`). The flood's words are
  hidden from assistive tech, so its accessibility tree is its controls: the keycaps, the Guide radio group and Restart. On Queue that region stays empty: the
  card's own status line is the announcement.
- **Motion:** opacity in over `--motion-slow`, the headline popping from `scale(0.92)`; under reduced motion it simply
  appears.

### The Later list is flat

The Later rows (`QueueRow`, and `ProcessingCard` for a cooking song) are flat, as Sing's flat `SongRow` is: ink on
the ground, one `--role-rule` hairline under each row, and SongRow's flat box (8px block padding, 64px min height),
so the flat loading skeleton they replace has the same height. Your rows read "You"; an unconfirmed one says
"adding…" in `--warn`; a dead cooking card takes the danger (or, with no maker, the warn) ink on its hairline and its
stage line. A row being dragged gets a surface for as long as it is lifted: a `::before` in `--card` with an
`--accent` edge, drawn wider than the row and behind it, so lifting moves nothing. The grip is unchanged, by touch,
mouse and Arrow Up/Down. The empty state has no icon tile and no sub-line, since the button says what to do: its
title in full ink ("Nothing queued yet", or "Nobody's up next" while a song is on), one filled **Find a song**, and
**Show the night** as a ghost button for anyone joined (#1429).

On a cold load the list waits for the first playback state as well as the first queue sync (`playbackKnown`, which,
like `queueSynced`, never goes back), so your card, the Now row and the rows arrive in one patch. Drawn on the queue
frame alone, the rows landed first and the cards then pushed them down, a shift of 0.02 at 390.

### The Queued list holds still

Inside `.below`, the Now row, the "Later" heading (dim sentence case), the reorder note, the empty state and every row
hold still when the page moves them in layout. That happens when a song starts or ends, when your card comes or goes
above them, when your own song starts (your card stays, and your row leaves the list) and when a cooking card
changes height. The heading and the empty state share one slot, so one replacing the other holds like a move. Each block's drawn top and layout top are read before the patch
(`$effect.pre`). After it, every block that survived and moved is held in its OLD layout slot by `position: relative`
and `top: --hold-top`, so its box never moves and no layout shift is counted. It glides by transform alone, from where
it was drawn (`--hold-from`) to its new slot, on `--motion-base`, with `forwards` so it stays there. On
`animationend` the hold turns `done`: `top` goes to 0 and `animation: none` removes the glide in the same frame, so the
drawn position does not move and Chromium counts no shift. Two other ways to end it fail. Zeroing `--hold-top` and
`--hold-from` while the finished `forwards` animation stays on moves the layout box under a live animation, and
Chromium counts that as a layout shift. Removing `data-hold` gives the row's `animation` back to `.pop-in`, which
replays its entrance: the row jumps 6 px up and eases back. A block that left is a cut, and one that arrived just
appears.

A second patch mid-glide, such as another row changing right after yours leaves, re-reads both tops and restarts the glide
from where the block is drawn, still in its old layout slot. The older design held blocks with a transform alone
over a layout move. Chromium counted that move once a running transform was restarted in the same frame: about 0.0117
at 390x844 and 390x1200 (#1081).

There is no hold during a drag (the live sort owns those rows), for a reorder (the rows would cross each other), or at
the first sync or a reconnect. Those cases are cuts, and any hold still running turns `done`.

Under reduced motion no animation runs (UI-CHECKLIST), so the hold is a timer instead of a glide (#1070). A block
pushed down moves to its new slot at once, so nothing overlaps it. A block pulled up keeps its old slot (`top`) for one
step, `HOLD_STEP_MS` (250 ms, `--motion-base`), then the timer turns it `done` and it cuts to its new slot, so a card
that shrinks and regrows within that step moves nothing. A lasting move is still a cut, as before. A failing job does exactly that: the dead
card turns "Making karaoke…", a row shorter, for about a frame, then fails again, and the row under it used to jump
28 px up and back. `proc-card-cls` holds it still.

### Everyone's up: the Queue row

Proposal 41, PR 1 (#1418). On the guest's own waiting row (`QueueRow`, a ready song, not a held turn) a line under the
title holds one toggle chip, **Everyone** (#1468). A tap sends the absolute `turn.for-room` op through the queue store
(`setForRoom`), so the row changes this frame and rolls back on a refusal. The name line then reads **Everyone** with
the room's gold dot, and the chip shows pressed, filled with the accent, until the song starts. Every other phone's row reads
**Everyone · from Theo**, because it is still Theo's turn, and offers no toggle. A host's phone does not offer one
either: the label is the singer's alone (docs/SERVER.md, the for-room op; DL-OWN-05). Nothing reaches
Sing (`/`).

- **Its own line, not a third control beside the ✕.** At 320 px the title keeps its width. The line is there in both
  states, so marking a song never changes the row's height, and it is not withdrawn while an add is unconfirmed, for
  the same reason.
- **A pressed state, one word.** The chip always says "Everyone", and `aria-pressed` says whether the song is the room's;
  its name is `forRoomName` (`$lib/phrasing/for-room`): the word, then the song. It is one element in both states, so
  focus stays on it. The word lives in its own module, not `row-action-names`, because that one is a chunk `/` loads
  and every export in it ships there.
- **What reaches `/` anyway:** the reducer's `turn.for-room` case (`applyOp`, the same code on both ends) and the store's
  `setForRoom`, which sit in chunks every phone page shares: +36 B gz on `/` at #1418.
- **The gold is the TV's `--reel-room`** (#ffdf7a), written in QueueRow's own style rather than as an `app.css` token,
  which `/` would load and pay for. `row-action-names.test.ts` holds the two hexes equal. It overrides `background`,
  because the row's inline `--singer` outranks any class that sets the variable.
- **Probe:** `everyones-up-row.spec.ts` (`P41_OUT` writes the 390 and 320 frames).

### Everyone's up: the moment

Proposal 41, PR 2 (#1419). When the room's song comes up, the TV's handoff card (`TvTakeover`) reads **Everyone's
up**, the song as the hero line, and **from Theo** under it, in Theo's band. The TV's word is the ASCII
`EVERYONES_UP` in `$lib/tv/screen`; the phone's is `turn-phrasing`'s, with its curly apostrophe. Then `LyricsOverlay`'s `room` prop makes every row a chorus row, so the whole song
takes 38's room gold, and the one cue that opens it stands over the first line and says **Everyone**, not "Chorus".
`--reel-now` and the ball are untouched, so the singer's colour still leads the word. The Up next board names the turn
**Everyone**.

- **The phones.** The old flood that said it on every phone went with ENC-TURN-090, so the TV tells the room. The new
  phone has no Everyone's up of its own yet.
- **Probe:** `p41-everyones-up.spec.ts`: the card's words at 1920 and 1280, every row the room's, one cue at row 0,
  the active word not gold, and CLS 0 inside the card and the reel. `P41_OUT` writes the frames and a recording.

### Surprise song

#1463. The server does the hiding (docs/SERVER.md, Surprise song). The phone's parts are three controls and one look.

- **The gift key on Sing**, after the field (not in Pick another). A toggle (`aria-pressed`, lit in the accent) whose
  name says what it does: "Surprise: hide my next song until it starts". The next add carries `surprise` on the add
  itself (`addSong`), so not even its first frame names the song. The tap takes it (`takeSurprise`), so the key turns
  off once that song is in.
- **The Surprise chip on your own waiting row**, beside the Everyone chip on the row's second line. The same
  toggle, the absolute `surprise` op through the store (`setSurprise`). It is one word with a pressed state, not a
  sentence. Not on a processing card: hide a song that is still being made with the gift key.
- **Someone else's surprise** is their stub: the row's title is "Surprise song" after a gift mark, in the accent ink,
  with the singer's name and no song link or retry. Every other surface that names a song (the TV's Up next, the Up
  next board, the handoff card, the announcer) reads the stub's title with no code of its own.
- **The TV** draws the gift mark before "Surprise song" in Up next, and its hidden slot warms nothing for a stub
  (`isSurpriseStub`), since the stub has no files.
- **Probe:** `surprise-song.spec.ts` (`SURPRISE_OUT` writes the 390 and 320 phone frames, the 1920 and 1280 TV frames,
  and the reveal's frames).

### The join screen

Since ENC-JOIN-090 (#2000) the join is the new one, live without preview: G-02's code boxes at `/join` and G-01, G-03
and G-04 at the QR's `/join/{code}` (sections below; D-33). The old `JoinLanding` and `CodeEntry`, which drew the join
as the unjoined state of `/` and `/queue`, are deleted, and so is the old `/?room=CODE` link: no redirect, so it is `/`,
which sends a phone not in the room on to `/join` with the code dropped (01 §2.5).

- **The TV's QR** opens `/join/{code}` (`routes/tv/+page.server.ts`, `tv-snapshot.ts`); the address printed beside it
  is still the bare host, which opens `/join` (`joinAddressLabel`).
- **The old tabs, not in the room:** `/` sends the phone to `/join` from its server load; Songs and the Queue do it
  from the phone's own answer too, in the entry's place, and so does a session lost on any old tab (AR-30, AR-31).
- **Back where you asked (#2947, conductor ruling):** a visitor bounced to join keeps where they were going as
  `?next=` (the room guard's URL, or the settings gate's `/?next=`), through `/join` and `/join/{code}`, and the
  join's success replaces the entry with it. `joinNext` (`src/lib/join-next.ts`, unit-tested) checks it at each hop:
  a same-origin path only (`safeNextPath`), dot segments resolved, never a door, `/api`, `/tv` or `/admin`; anything
  else is `/`.
- **Home after I'm in** is Discover at `/`. The join page's socket closes first, and home dials its own as the singer
  just joined.
- **Every tab of the phone (#996):** a join says so on the session channel (`src/lib/session-channel.ts`, the old
  store's too), and a tab on the join screen goes home as that singer, as it does when it comes to the front.
- **The old join's "Use a reset code"** lives on in G-04's sheet (below), so the host's code still works on a new
  phone.

### Settings

Settings is TWO SCOPES AND TWO ROUTES — The party (this room, `/settings`) and This machine (this server and its
worker fleet, `/settings/server`); the You scope was deleted for G-29's `/you` (ENC-YOU-090), and the party scope's
door goes there. The in-page tablist is gone, and that is
the point: the phone has a persistent tab bar at the bottom of every surface, so a second row of tabs inside a page
is a navigation that is not one. The scope is now a property of the ADDRESS, of the page's heading, and of every
card header.

`/settings` IS the room scope, not an index over the three. The gear in the Sing tab's topbar is the door a host
reaches for mid-party, so it stays ONE tap; an index would spend that tap teaching a model each destination states
in its own heading on arrival. It is also the parent `/settings/server`'s back arrow names, and the path five unit
guards resolve by name.

The scope list has ONE home, `src/lib/settings-scopes.ts` — `{ label, blastRadius, chip, href }` per scope, KEYED
rather than ordered, because nothing renders the three in a row any more. Under the page heading sits the **scope
chip** (#1468): a neutral `Badge` with a mark and a word or two — `user` "Only you", `users` "This room", `server`
"All rooms" (Ready: `server` "This box"; Screens: `users` "This room"). `SettingsScope` draws the three marks
itself rather than adding them to `Icon`'s shared map, so `/tv` ships none of them. The word is `aria-hidden` and `blastRadius`
("Everyone in this room.", the shell adds the stop) is its visually hidden name, so a screen reader hears the
sentence the screen no longer prints. It is the pattern every later less-text screen reuses for "who does this
reach". Picked over an icon-only chip (a group mark alone does not say "this room"), the chip at the row's end
(it crowds a long title at 320) and the old sentence in a chip (the same text, boxed).

Section headings are dim sentence case, Sing's register (#1432): `SettingsScope` re-dresses each
`.settings-section > .grouphead` at `--type-meta`, weight 600, no tracking, no uppercase. No settings scope shows an
eyebrow, and no heading repeats the page title: the You scope's first section is "Name and color", not "You". The
`settings-sections` shot spec writes every scope, host and guest, at 390 and 320, and fails on any uppercase or
letterspaced text in a scope's column. `?tab=`, `settingsTabFromParam`,
`DEFAULT_SETTINGS_TAB` and `replaceState` all retired with the tablist. Back walks scopes now, which is what Back
is for once a scope is a page.

Each scope route loads FOR ITSELF, through `settingsSinger` in `src/lib/server/settings-gate.ts`, and there is
deliberately no `settings/+layout.server.ts`: a layout load does not re-run when a client-side navigation moves
between its children, so a hop from the room scope to the machine scope and back would re-mount against the
layout's stale snapshot and show a value the server no longer holds. A page load re-runs on every navigation and
costs one SQLite read on the same box. Each route then loads only what its own controls read — `me` for You,
`settings` for the room, `settings` plus the join-address fallback, the request scheme and the worker catalogue for
the machine — so the You scope no longer serialises a settings object and a model catalogue it never reads. The
gate builds its `?next=` from `url.pathname` + `url.search`, so a guest bounced to the join screen comes back to
the scope they asked for; `safeNextPath` on `/` is what keeps that from becoming an open redirect.

There is no socket here: every write is a per-field patch the server re-normalizes over current values, applied
optimistically and rolled back to `committed` (the last server-confirmed snapshot) if refused — never to an
intermediate drag frame, and only the fields THAT write sent, because restoring a whole pre-request snapshot
silently undid a concurrent success. That model lives in `src/lib/settings-writes.svelte.ts`, once, because two
scopes perform it; each route aliases `settings` off it so every control reads the name it always read.

`src/lib/ui/SettingsScope.svelte` is the shell all three wear: the heading and its scope chip, the one destructive
Alert a refused write raises, the grid, and the row rules every scope draws with. The party scope has no sheet of
its own: its two control dresses (the stage-colour swatch and input) sit in the shell too, because one sheet gzips
about 150 B smaller than two on `/settings`.

**Every scope is flat (the party in #1402, You and the machine in #1403).** No card and no box inside a box: each
section is a `.grouphead` heading over `.rows` split by `--role-rule` hairlines, as on Sing, and each `<section>` is a
region named by its heading. The rest of redesign step 9 is still open: the headings are uppercase eyebrows
(#1432). The row shapes are the shell's:

| Row      | Shape                                                                                                           |
| -------- | --------------------------------------------------------------------------------------------------------------- |
| `.pick`  | the name, then the native select showing its value, its chevron in `--role-control` as the control's mark       |
| `.stack` | a slider's name and `.value` on one line over the slider, or a text field's label over the field                |
| `.check` | the words, then the switch at the end                                                                           |
| `.door`  | an icon, the name, a chevron: a link to another place                                                           |
| any      | a row may hold a button, wrapped in its own `<div>` so the row's padding never reaches the button's own padding |

When a picker's name and value do not fit (a long value at 320) the select wraps onto its own line rather than
ellipsising (`field-sizing: content` sizes it to its value where supported). One value is still wider than a 320
row on its own line: the machine's "Forced alignment (word timings)" ends in an ellipsis there, as it did, more cut,
inside the old card. Each scope has at most one lit surface, in the idle Spotlight look (`.spot`): the party's
`Ready for tonight` and the guest's host-only box. The You scope has none since Keep became a switch (#1468).

**Badges, not sentences (#1468).** Ready for tonight is a checklist mark and a `green/total` count badge (red when a
row is red, amber until every row is green), read from the same `legacyReadyRows` that page shows. **The room scope is
the Party** (proposal 30 v2's settings split): anyone joined changes it. Its one Server control, Quality, is a
disabled select with a lock before its label for anyone but the host, and the machine scope's door wears the lock
in place of its gear. The machine scope keeps the guest's host-only box: a lock badge ("Host only"), an (i) that
holds how to find the key, and **I have the host key**. Quality shows a **No effect** badge when the cap is at or
above the machine's default. Under line-only timing, Highlight carries a **Line timing only** badge and the word choices of Highlight and
Marker are disabled options (`SelectField` takes `disabled` per option and a `badge` snippet); both pickers show
what `resolveLyricsPresentation` says the TV draws, so neither ever shows a greyed-out choice as current. Each badge's sentence
is its visually hidden text. Lyric size reads `n%`. The settings-only marks (person, group, server, lock, checklist)
live in `SettingsMark`, so `/tv` ships none of them.

**Lyrics on the TV keeps its simple choices inline** (#1649): Highlight, Romanization and Translation. Marker, Font,
Letter case, Lyric size, Highlight runs ahead, Lines behind and Lines ahead sit behind one **Fine-tune** disclosure,
the machine scope's Advanced shape.
`.warn` (an advisory, `--warn`) is the shell's; each scope that can refuse a draft keeps its own `.err`
(`--danger-ink`), because the You scope's refusal also renders in a portalled dialog outside the shell.

The reactive grid, and its two measures:

| Level  | Bound            | Value here       | What it bounds                                       |
| ------ | ---------------- | ---------------- | ---------------------------------------------------- |
| page   | `--page-measure` | `--measure-grid` | the header and `main` share one width, so they align |
| column | `minmax()` floor | `420px`          | the width `.panel` pairs sections at                 |

`.panel` is a grid, not a flex column: `repeat(auto-fit, minmax(min(100%, 420px), 1fr))` spends extra width on a
SECOND COLUMN OF SECTIONS rather than on wider controls, and `auto-fit` collapses the empty track so one column is
the plain stack. `align-items: start` is required — `stretch` pads the shorter section out to its neighbour. The
floor is 420 and not `--measure-prose` (560) because two prose columns plus the gap need 1132, more than the widest
shell, so a prose threshold would never pair anything.

**852 IS A PANEL WIDTH, AND IT WAS READ HERE AS A VIEWPORT ONE.** At 420 plus the 12px column gap the panel pairs
from 852px OF PANEL, and a panel is `--max-w` less 64px (the shell's gutter plus this column's own inset, at every
width) — so pairing needs `--max-w` ≥ 916, which only the `--bp-lg` step to 1080 delivers. Measured on the live
panel, one track at a time: 256px at 320, 316 at 380 and 326 at 390 (viewport-bound, under the cap), then **416px
from 520 through 767**, 696px from 768 through 1199, and `502px 502px` from 1200. The step is at `--bp-md` and not at
`--bp-sm`: 416 at 520 is the same `--max-w` 480 → 760 rung this document records for the findbox above, and an
earlier revision of this line claimed 696 at 520, which contradicted it. **No phone and no tablet in portrait ever
pairs**; the second column is desktop-only relief. Anything in a panel that is not a `.settings-section` spans the
full row.

**THE SCOPE IS STATED ONCE**, in `SettingsScope`'s sticky header line, which stays on screen at every scroll position.
No section repeats it: the room and machine scopes dropped their per-card scope mark in proposal 09, and the You
scope's two `Card.Scope` lines ("ONLY YOU SEE THIS") went with its cards (#1403).

Every section carries an `id`, so each is addressable. There is deliberately NO `scroll-margin-block-start` yet:
nothing in the tree links to a section fragment, and the offset needed is the sticky header's rendered bottom at
rest, which is content-driven rather than a rung — the first real fragment link should bring that number, measured,
with it.

SECTION ORDER, and the one move that is not alphabetical. The room scope runs Turns, Sound, The TV, Lyrics on the
TV. Turns is first because it holds the one room setting changed mid-song (four code sites say
so). **Sound is second, up from last**, because `GuidingTrack.svelte` records that this room DEFAULT and `/queue`'s
per-turn override wear the same label in the same register, which makes it the control most likely to be
mis-scoped — and it was the deepest control on the deepest panel. Measured: `#guide-default` moves from an absolute
top of 1734.8 to 575.2, and from 1025.8px of scrolling to **zero**, at the same one tap from the Sing tab. **Quality
is Sound's last row**, not a section of its own: it was a separate "Sound quality" card above the door into the
machine scope, and two sections on one page cannot both be headed "Sound". That gives up the adjacency to what it caps
(`capAboveDefault` compares the model profile's `maxQualityRank` against its stems pick, D-31), so the
**No effect** badge beside the field is now the one place that relation is read. The machine scope runs Making karaoke, Lyrics engine, Joining, Re-processing, then
the Processing stats door. The You scope runs Keep me (the offer, or the kept section), You, Your nights, Leaving,
then its doors: The party, Party stats, and for an admin Processing stats. **Every scope's doors sit outside its inert panel**
(`SettingsScope`'s `doors` snippet), so a guest on a locked scope can still open each one (#1586).

**KEEP ME IS OFFERED, NEVER ASKED.** After a guest's first song (and never before), the You scope opens on a section
headed with their name and one **Keep on this phone** switch (#1468). It comes first so it sits above the fold at
320x568, and it is never a modal and never interrupts. On, a check shows by the label and the account keys appear
under it ("Sign out the other phone(s)" when there are any). Off asks first, in an `alertdialog` that says what goes
(name, color, past nights, on every phone) and that the guest stays in the room tonight; Don't delete leaves it on.
Each tap shows its outcome at once and rolls back with one line on a refusal. A phone kept for someone else (borrowed) offers nothing. The now-line nudge the proposal
also names waits for the Spotlight now-line (#1171). Server rules: docs/SERVER.md#kept-people.

**THE ADVANCED DOOR IS REAL.** The machine scope's Re-processing section holds the upgrade chain behind one
disclosure. Its content is a plain `<div class="rows">` that nothing gives a `display`, so the UA sheet's
`[hidden] { display: none }` closes it. That is the whole mechanism, and it is worth keeping that way: app.css loads no
Tailwind Preflight, so any author `display` on that element (the old `Card.Content`'s `flex` utility was one) out-ranks
the UA rule and leaves `aria-expanded="false"` announced over three visible, focusable controls.

THE EXIT MODEL IS ONE THING IN ONE PLACE. There is exactly ONE commit control in all of settings — the You section's,
inside the section, because the save's refusals name the name field — and it reads `Saving…` / `Save and close`.
There are ZERO exit buttons on any scope: the room and machine panels' `Done` buttons, and the two `goto('/')`
calls inside them, are DELETED.

That sentence was FALSE for one revision and the correction is the interesting part. The You commit control used to
render unconditionally and read `Done` whenever the draft was clean — an `--accent` block button whose only action
was a navigation, which is exactly the thing the paragraph above calls "a worse copy of the dock". So the rebuild
deleted two instances of the pattern and left a third, in the state a guest ARRIVES in, while the doc claimed zero.
It now renders only while `profileDirty || saving`, so the rule actually holds across all three scopes: the back
arrow is the exit everywhere, and a commit control appears only where there is a draft to commit. A `Done` whose whole job is a navigation is a worse copy of the dock,
which is `position: fixed` and therefore on screen at every scroll position on every settings route, and which
offers three real destinations where `Done` offered one; forcing every exit through the Sing tab is the regression
the TabBar was built to end. The asymmetry the old pair created is resolved by SUBTRACTION rather than by minting a
third instance: restoring a panel-level exit for position parity would re-mint the two identical `--accent` block
buttons this scope was fixed to remove, one of which did not save.

Three `goto` sites survive, and each is a destination rather than an exit affordance. `leaveRoom`'s is `/` AND
NEVER `closeTo`, whatever `?next=` says: the cookie is gone, so the landing page is the only honest destination and
anywhere else 401s. It is the DESTINATION that is unconditional, not the navigation: the `goto` runs only once
`POST /api/room/leave` (D-35, through `legacyLeave`) has actually answered ok, because a leave that did not happen must not land a still-joined guest
on the landing page as though it had. The commit's two are resolved through `safeNextPath(page.url.searchParams.get('next'), '/')` — the same
hardened allowlist `/` uses — and the You scope's back anchor reads the SAME expression, so the arrow and the
button cannot disagree about where "done" is, which is the class of defect the dual-commit fix was about one level
up. `/` is today's only answer (the identity chip is that route's one door), so the `?next=` exists to keep a second
door from needing a second rule.

THE GAP THIS CREATES, named rather than hidden: the dock is gated on `showChrome` (`me !== null`,
with `me` arriving from the socket), so on a COLD load of a settings route there is a frame with no dock. PageHeader's
back anchor covers it — a real `<a>`, so it works before any JS state lands, and it is also the keyboard-reachable
exit — and every back target names a single real door: You → `/` (or its `?next=`), the room scope → `/`, the
machine scope → `/settings`. `/metrics` and `/stats` name doors too: `/metrics` goes back to `/admin`, whose door it
is, and `/stats` to `/settings`.

**One page shell for every host page** (#1654): `/settings/*`, People, `/stats`, `/metrics`, `/metrics/<id>`,
`/host` and `/admin` all put their column in `.app-shell`'s gutter plus `SettingsScope`'s own `--space-2xl`
(32 px from the edge), pad it `--space-md` on top and `--dock-h + 28px` below, and carry their door's icon in the
header (gear, sparkle, clock, users). Every back link is named "Back", whatever its target, so moving between
them shifts neither the content nor the way out. `/stats` and `/metrics` keep their gaps in `rem` on purpose (they
track text zoom); only the shell's padding is on the `--space-*` scale.

That in-section commit has a consequence that is KEPT ON PURPOSE: the You scope's last control is `Leave the room`
in the Leaving section at its foot. The destructive action is last because last is the end of the scope, after everything a
guest came for; it is one of two controls here behind an `alertdialog` confirm (Delete me is the other), so arriving at it by reaching for the bottom costs a dismissal rather than a room.
Lifting Leaving above the You section would move the destructive section into the panel's FIRST position — top-left of
the paired grid, which is desktop-only but real — to protect its last. **A refusal is keyed to whatever it is a
statement ABOUT**, which is a rule and not one shape. The profile refusal is keyed to the draft it refused
(`{ name, colour, message }`, read back through a `$derived`) rather than held as a bare string: a stated reason
must not outlive an edit to the field it names, or an empty-name refusal goes on sitting under a button that has
gone back to reading `Done`. The leave refusal IS a bare string, and correctly: a leave has no draft, its subject
is the open dialog, and `askLeave` clears it on every open — so the same rule is satisfied by a different mechanism.
Copying the keying here would key a statement to nothing.

**THE CONFIRM STATES A PRICE, so it may not state one it has not been told.** `Leave the room` is the one guest
action with no undo, and its dialog carries two separate statements. The first is the cost, built by
`leaveCostBadge` and `leaveCostSentence` in `$lib/phrasing` from `legacyLeaveCost` (the line this phone holds,
since D-35 deleted `GET /api/leave`): a KNOWN count is a badge
("3 songs" removed, #1468), and a count that has not arrived — in flight, or dead — gets no badge and the number-free line, because
`null` is unknown and not zero. A `?? 0` there asserted the cheapest possible price for the irreversible action,
permanently when the GET failed; and since `role="alertdialog"` announces its description AT MOUNT and that
description is not a live region, the screen-reader path heard the zero on every open at any latency and never
heard the correction. Neutral copy is what makes that fix latency-independent — the alternative, holding the
confirm disabled until the cost lands, would trap a guest inside the room they are trying to leave, which is the
same "a failure cannot block" constraint the fetch is already written to. The second statement is the refusal, and
it is the one place on this pane where a second `role="alert"` beside an alertdialog description is right: it can
only arrive AFTER the open announcement, so it duplicates nothing, and the alternative is a destructive action that
failed in silence while its button quietly went back to reading `Yes, leave`.

Other rules a change here must respect. IDS ARE A CONTRACT: all ten `SEL.SETTING_IDS` plus `id="max-processes"` are
spelled explicitly because `tests/playwright/world/selectors.ts` and the probe and shot specs resolve those
literals; `#tab-<scope>` is gone with the tablist and `SEL.settingsTab` retired with it, so a spec navigates to a
scope route and waits on a control. A slider's range must match the server clamp exactly, or the UI silently
refuses values the server accepts. The fourteen registry-backed selects all render through
`src/lib/ui/SelectField.svelte`, which renders a label and a select as SIBLINGS with no wrapper, so the `.pick`
row it sits in lays the two out as one line. Every form control keeps a 16px minimum
font-size, because iOS zooms a focused sub-16px field and never zooms back and this surface is almost entirely form
controls — measured on all three scopes: ZERO sub-16px form controls, the selects at 16px, `#join-origin` at 16px
and `#profile-name` at 16.8px. The
identity ring gets `taken={[]}` because these loads carry no room occupancy, and inventing one would draw pips at
colours nobody holds. `PROCESSES_UNCAPPED` is `0` and means uncapped, so it must be tested before any count
comparison and is rendered in words. `--control-line` and not `--line` identifies the colour input and the field
boxes; `.err` on `--danger-ink` is a refusal and `.warn` on `--warn` is an advisory (as are the
amber badges on both scopes), which is why a refusal may not wear amber.

WHY SETTINGS IS NOT TREATED AS A PARTY-TIME SURFACE, from this install's own database rather than from taste:
`room_settings` has ZERO rows — a room write upserts, so no room-scope setting has ever been written here — and
`global_settings` differs from the defaults in exactly one field. A first screen assembled from inferred frequency
would be a guess in a measurement's voice; what the three scopes optimise instead is that a guest can always tell
whose setting they are about to change.

WHAT THE SPLIT COST, measured at 390x844 with `--dock-h` at 91px (its strip-present value; it is 46px on an idle
room). `document.scrollHeight`: the room scope 2111 → 2150 (+39, five scope marks at 23.4px each against the 78px
the tablist and its offset gave back), You 1041 → 1010 (−31, two marks cannot spend the same 78), the machine scope
2043 → 1720 (−323: the disclosure now closes, and the panel-level `Done` and its row gap are gone). The first
control on every scope rises from y=300.8 to y=246.2 — 35.6% of the viewport spent before the first control, down to
29.2% — and the panel top from 184 to 106. Controls fully above the dock on arrival: the room scope 3 of 19 → 4 of
19, the machine scope 4 of 13 → 4 of 9 (the closed door accounts for three of those four fewer, the deleted `Done`
for the last), You 3 of 4 unchanged. Taps from the Sing tab are unchanged for all three: the room scope 1, You 1,
the machine scope 2. The scope chip in the sticky header costs 3px at 390 and 1px at 320, measured: the header's box is
64px without it and 67 / 65 with it, as the title and the chip together just top the 44px back button.

### Account sheet

Proposal 30 v2, PR 3 (#1109), on the server routes in [SERVER.md#saved-accounts](SERVER.md#saved-accounts). The old
`AccountSheet` is deleted (ENC-YOU-090); its parts live on the new phone:

- **Log in** on the join is G-04 (ENC-JOIN-090), with its **Use a reset code** step.
- **Keep, a login and its password** are G-31 Account and G-32's sheet, at `/you/account`; Log out and Leave are
  G-29's rows, behind G-37's confirms.
- **Unlock Server with this login** has no phone switch any more (owner's ruling): the admin sets it on any account,
  their own included, from A-17 Admin → Accounts (#2096, #2902; `PUT /api/admin/accounts/{personId}/admin`, D-46).
- **Reset code** (PR 5): on `/admin`'s Accounts, a kept person with a login gets **Reset password** beside Reset
  phones; it shows the one-time code in a dialog, big and spaced to read out, with "Works once, for 15 minutes".

### Your night

Proposal 29, PR 3. The phone's half of [Your night](SERVER.md#your-night), and only ever the caller's own, is G-33
Your nights and G-34 Your night (sections below; Save picture through `$lib/night-picture.ts`). The old You scope's
nights card, its story page (`/settings/you/nights/:id`) and `$lib/night-story.ts` are deleted (ENC-YOU-090).

### Metrics

`/metrics`, titled Processing stats, is the processing dashboard. It is the admin's: guests get no metrics (D-16), so
the Processing stats row on You, The party and This machine shows to an admin session only. The TV never links to it. What it promises: durations reported as rates wherever a rate is
meaningful (raw seconds do not compare across songs of different lengths), a sample size beside every
average with small ones labelled, worker state first (with none connected, every timing below is history
rather than live state), and failed runs excluded from the averages.

It opens with the host speed page ([SERVER.md](SERVER.md#the-host-speed-page)). The headline is the page's one
lit surface: pick to ready as a multiple of song length ("0.62x"), the one place the page says a multiple,
because that is how goal 2 states it. Then come three cards: by machine, where each machine's time goes,
and what went wrong with the CSV link. The by-machine table puts "runs on" and the few-runs badge under the
worker name and has no scroller, so its multiples fit at 320 without sideways scrolling. Each bar segment
also prints its time, so colour is never the only signal.

`/metrics/<mediaId>` is the per-song audit log, grouped by `processingId` rather than flattened: one media
id can carry several runs, and a flat attempt list blends them. It states why the published lyric won, and
distinguishes "a baseline judged it" from "no baseline could, so metadata ordering stood" — the second is
the case a better similarity metric does not fix. Both screens render every label through
`src/lib/metrics-format.ts`, so a new job type cannot show its raw database name on one page and a word on
the other, and every instant through `localStamp` in the viewer's own zone.

### The metrics table scroller

Wide numeric tables scroll rather than squash or reflow into cards, because a shared right edge is what
makes them readable. `.scroller`'s background is a pair of gradients and both halves are load-bearing: a
`local` cover rides with the content and hides the `scroll` shadow at each end, so a table that fits shows
no fade at all. Keep them LINEAR — `radial-gradient(farthest-side …)` resolves to the vertical half-height
and is invisible across a band a few pixels wide. Right side only: the sticky first column paints
`var(--card)` at `left: 0`, exactly where a left shadow would go. The shadow is `--bg`, not a glow token,
because it has to read as depth against `--card`.

**Where scroll timelines run (Chromium, Safari 26), the cut-off column itself fades instead** (#1652): the band
behind the content read as a border at 320, not as "more this way". A `mask-image` fades the right `--edge` of
the scroller, and a scroll-driven animation on the scroller's own inline axis takes `--edge` from 3rem to 0 over
the last 4% of the scroll, so the fade goes once the table is at its end. A table that fits has an inactive timeline,
which leaves `--edge` at its registered `0px`: no fade. Elsewhere the gradient pair above still applies. The bar
is `scrollbar-width: thin` in `--line`, so a desktop shows it too. The Workers card's machine facts are words
(`hostFacts`): "hardware CPU", "cpu cores 2", "system Linux", "runs in a container", and no line at all for a box
that isn't in one. `probe/metrics-320.spec.ts` covers 320 and 1280.

### Admin

`/admin` ("Server admin") is the host's page for accounts and songs. Its door is a **Server admin** row on This
machine, shown to the host only, and its back target is This machine (#1653). Every delete on it waits out the
library's Undo window: the page drops the row at once and shows "Deleted X." with **Undo** for 10 seconds.

**A-06 Admin home (#2081).** On a previewed box `/admin` is Admin home instead (`src/lib/admin/AdminHome.svelte`; the
old page stays as `OldAccounts.svelte` until the switch, #2966). It reads only the admin store. Needs you is the
server's list, put into A-06's order and words by `src/lib/admin/home.ts`; a seen ask leaves the list, and a TV
extra's row names the extra from its `label` copy key, never the key. **Hide on phones tonight**, **Show on phones
again** and **Mark as seen** show at once over the store until the channel's next delta, and their Undo is D-46's:
Show's Undo sends the server-signed `restore`, so the hider's name and time come back. On a fixture box (`?at=` /
`?state=`) those writes stay on the page, because the real core never saw the fixture's warnings. The box's two
metrics numbers come from `GET /api/admin/metrics?days=7`, fetched on load and every 60 s
while the page is visible.

**The admin route group (ENC-ADMA-001).** Everything under `src/routes/admin/` is one SvelteKit layout, so it ships
in its own chunks and nothing in the phone or TV groups imports it (the route-group walk and `tv-bundle` already
deny `src/lib/admin/**` and `en-admin`; `config/eslint-surfaces.mjs` holds `src/routes/admin/**` to ADM-SH-01).
`+layout.server.ts` is the session gate (`adminGate`), on a PREVIEWED box only (DL-BLD-58): signed out, only
`/admin/sign-in` and `/admin/key` render, and every other URL, a not-yet-built one included (`[...rest]`), is a 303 to
`/admin/sign-in?next=…`. Not previewed, the old flow stands until A-04's switch PR: `requireHost` sends `/admin` to
`/host?next=…`, and `/admin/sign-in` and unbuilt admin URLs are 404s. `+layout.svelte` takes the
log link's `#k=` off the URL at component init (ADM-SH-14) and hands it to the sign-in page once through context.
A lost session's unsaved form goes through `src/lib/admin/draft.ts` ([The host key](SERVER.md#the-host-key)).
Lands-on-A-06 means today's `/admin` until A-06 ships. Specs: `tests/unit/routes/admin/gate.test.ts`,
`tests/unit/lib/admin/sign-in-sequence.test.ts`, `probe/admin-shell.spec.ts`.

**A-04 Admin sign-in (`/admin/sign-in`, ENC-ADMA-504).** One card under the admin top bar (AdminShell `door`: no
nav, no dock, no "Signed in until", no socket), centred on a laptop and full width from the top on a phone.

- **The key form:** the field (password, Show/Hide), Sign in, the help link to `/admin/key` and the 30-day note, with
  the expired banner over it for `?expired=1`.
  - An empty submit only focuses the field. A paste past 512 characters is the wrong-key message with no request.
  - The form is `method="post"` and the key field has no `name`, so a submit before the page hydrates sends nothing
    (a 405) and never puts the key in a URL. Giving the field a `name` (for password managers, say) would send the
    key in that refused POST body instead.
  - A refusal is the one wrong-key line, the field `aria-invalid`, focused with its text selected. A 429 is
    `errors.rate_limited`, and anything else is "Couldn't reach the box · Try again", the key kept.
- **Success:** the toast "Signed in on this browser until {date}" (the shell hosts the admin's toaster), and `next`
  replaces sign-in in history.
- **The log link** shows "Signing you in…" while its key is tried.
- **The guest panel (`?guest`)** shows first, signed in or not; the server lets it through signed in. It names the
  admin and nothing else about the box. I have the admin key drops `?guest` in place; signed in it is Open Admin.
- shortcut: no "This browser didn't keep the sign-in" line (A-04 §11's blocked-cookie case), and no parity run
  against the prototype (AT-10); `probe/a04-sign-in.spec.ts` runs `quality(page)` at the 7 sizes instead.

**A-05 Where's my admin key? (`/admin/key`, ENC-ADMA-505).** Static help in three step cards: read the link from
the log, restart for a new key, or set a fixed key. Signed out it is a door (back to "Admin sign-in"); signed in it
is a page of the shell under More (back to "Admin access"). It never has a key: its server load says whether the key
is fixed (`hostKey.mintedKey() === null`, signed in only), which adds "This box uses a fixed key, so a restart keeps
the same one." to step 2. The browser asks no admin API, because `GET /api/admin/link` hands back a minted key.

- **CommandBlock** (`src/lib/admin/parts/CommandBlock.svelte`, 00-shell §6): a mono command that wraps anywhere, with
  Copy at the end of its row (ADM-SH-22). On a secure page it writes the clipboard and reads "Copied"; with no
  clipboard (plain http, or a refused write) it selects the text and reads "Selected". Either lasts 2 s. The sample
  log line has no Copy.
- shortcut: the sample shows the placeholder host, not the box's own join URL (§7's MAY), and there is no parity run
  against the prototype (AT-06); `probe/a05-key-help.spec.ts` runs `quality(page)` at the 7 sizes, signed in and out.

- **Accounts** (proposal 30 v2, PR 5b): each kept person, with their username (or "No login") and phone count.
  **Delete** confirms in a dialog, then holds for the Undo window before the person and everything theirs go.
  **Merge** (with two or more) picks the person to keep in a dialog; one account is left. No Undo: a merge is one
  transaction, and the dialog is the step. **Reset password** (with a login) opens the one-time code, and the reset
  mark (**Reset {name}'s phones**) confirms "Sign out and forget {name}?", then drops the row. Both moved here from
  `/host`, which now only unlocks.
- **Songs:** **Delete** stays two-step (arm, then confirm the named song) and goes through the library's own delete,
  so a queued or kept song is refused as there, and Undo brings it back. Every repeated control carries the song
  title in its accessible name, because arming a row replaces the focused button. **Lyrics** opens the song's A-12
  page, and **All songs** opens A-11's.

**A-11 Library, the seed (`/admin/library`, #2893).** The old Ready shelf's Manage, moved here before the phone switch
deletes the old home, on its own parts and routes: the ready songs (`/api/library`), A–Z, as `ManageRow` rows (Keep,
Rename, Sound again, Lyrics again, Delete with Undo, and the pencil to the song's A-12 page); the storage bar under
the count (`/api/admin/library/sizes`: used against `ENCORE_MEDIA_MAX_GB`, kept songs at its start, Over past it);
**Look for new files** (`rescan`); **Same song?** with its count (`SameSong`); and Select all with the bulk bar
(Sound again, Lyrics again, Keep or Keep off, Delete with Undo, `bulk`). The find field narrows the rows to the songs
whose title or artist holds every word typed ("1 of 2 songs"); Select all then takes only those ("Select all 1"), and
a new find drops the picks, so a bulk action never reaches a song out of view. A song in tonight's queue (`sizes`
marks it `queued`, the delete's own `inTonightsQueue`) has its Delete locked ahead: "Delete, after tonight's turn".
A bulk remake's toast says how many of its songs are in tonight's queue: "after its turn" for Sound again, "the new
lyrics swap in between lines" for Lyrics again. After a bulk Delete or its Undo, focus goes to Select all (else the
find field). Admin only, as A-12. On a box that isn't previewed, the admin layout mounts the toaster AdminShell would,
so Undo and the remake toasts show there too. Specs: `probe/a11-seed.spec.ts`, `probe/a11-same-song.spec.ts`,
`probe/library-manage.spec.ts`, `probe/remake-bulk.spec.ts`.
- shortcut: no Processing tab, reports, sort, facet chips or wide layout; A-11 in phase 7 grows this page.

**A-12 Song fix, the seed (`/admin/library/[mediaId]`, #2822).** The old song page's two lyric tools, moved here so
the admin keeps them when that page goes: **Which lyrics** (`LyricsReselect`: pick a version, paste words, Undo,
Back to automatic) and **Timing** (`LyricsNudge`). The row is `/api/audit/{id}` and the saves are the old store's
lyrics calls, the same `/api/admin/library/{id}/lyrics` routes; a refusal shows above the sections. A re-time holds
the controls while its job is in the admin queue (a previewed box's channel). Admin only: the layout gate, then
`requireHost`. Spec: `probe/a12-seed.spec.ts`.
- shortcut: no report banners, Fix the words, Make it again or This song (Back is A-11's seed, "Library"); A-12 in
  phase 7 grows this page.

**A-17 Accounts (`/admin/accounts`, #2096).** Every saved account from `GET /api/admin/accounts`, last seen newest
first, 50 a page with Show more: the Singer chip (HOST when they're tonight's host), ADMIN when their login has admin
power, phones, password and nights kept, and last seen. The row links to its A-18. Each login carries its **admin
power** switch, `PUT /api/admin/accounts/{personId}/admin { on }` (D-46), the key holder's own account included.
Turning it on asks first (R4B-01), and the confirm says the server signs that person's kept phones out. It needs the
key's own session: from a login session (`adminVia` is `login`, passed by the page's load) the switch only turns off,
with the reason under the list, and the server answers a forced on `403 forbidden { need: 'key' }`. Admin only: the
layout gate, then `requireHost`. It replaces the old You page's switch, a live capability, so it serves a normal box
too, as A-12's stopgap does: there the old `/admin` links to it ("Admin power for each login") and is its Back.
It reads its list again on `ACCOUNTS_CHANGED` (`$lib/admin/accounts`), which A-18's merge and delete Undo send.
Spec: `probe/a17-accounts.spec.ts`.
- shortcut: A-18 is previewed only, so on a normal box a row still opens its URL on the admin catch-all, and this
  switch has no Undo (A-18's has). No fixtures run here, so A-17-AT-01's six rows, AT-02's empty fixture and AT-05's
  parity wait for them.

**A-18 Account (`/admin/accounts/[personId]`, #2097).** One saved account under its Singer chip, from
`GET /api/admin/accounts/{personId}` (D-46), in three groups. **Sign-in:** Sign out phones (confirm, no Undo; off at
no phones) and Reset password, whose one-time code (`POST …/reset-code`) shows once in a sheet, lives in the page's
state alone and is gone at Done. **Admin power:** the switch; on asks first and lists what it grants (R4B-01, the
toggle's `confirmOn`, which keeps its sheet open until the server says yes, for A-20 too), off asks only for your
own login, both Undo for 5 s; from a login session it can't turn on and
says the key is needed; tonight's host has the note that hosting gives no admin power. **Tidy up:** Merge (`?merge`
opens the picker over the page, so Back closes it, then a confirm) and Delete; each lands on A-17 with a 5 s Undo
(the server keeps it 10 s). Nothing is optimistic: each confirm waits on the server, a pending merge or delete says
so and reads the account again, and an unknown id says it was deleted. A fixture build falls back to
`accountsFixture` for the parity pairs. Previewed only (`previewUi()`, else 404); admin only: the layout gate, then
`requireHost`. Spec: `probe/a18-account.spec.ts`.
- shortcut: the merge picker lists A-17's first 50 accounts; the head shows skeletons while it loads rather than
  A-17's row. Reset password is off, with its reason, for a person with no password: `POST …/reset-code` answers 409
  there, so a code to set a first password (§5) waits on a server change (ruled safer for now).

**A-19 Rooms (`/admin/rooms`, #2142, a P2 stub).** The open room from the admin store's `room`: its code as the group
title, people here, and the host with their locks (`lockLine` in `src/lib/admin/rooms.ts`, in `ROOM_CONTROLS` order).
With a host, **Release host** asks first and calls `POST /api/admin/rooms/{roomId}/release-host` (D-02); the room's
phones and TV hear `notice.release`, and the row reads No host on the channel's next patch. Its nav row is under
People. Admin only, and a previewed box's until ENC-ADMA-090: the layout gate, `requireHost`, then the preview line.
Spec: `probe/a19-rooms.spec.ts`. No spec file, so the admin INDEX row is the spec, with these calls: no Undo (the
release is final on the server, and the host takes host again from their phone), no "Later" banner and no Tonight
line (less text), no phase (the admin snapshot has none), and the note names no one.

**A-20 Admin access (`/admin/access`, #2098, D-30).** Previewed boxes only, admin only (the layout gate, then
`requireHost`); nothing on it is optimistic (ADM-SH-20). Four groups:

- **This browser.** A key session shows Signed in until… and **Sign out** (`DELETE /api/admin/session`, this browser
  only, to A-04 with "Signed out", replacing the entry so Back doesn't return). A login session (`adminVia` is
  `login`) shows that instead, with a link to You to log the phone out, since there is no admin session to end. With
  a login, **Use my login** (`PUT /api/admin/session/login`) asks with the power grants before on (`confirmOn`, a
  new SettingsRow toggle option beside `confirmOff`) and before off, and offers Undo. Turning it on needs the key.
- **Every admin phone.** The open count (`GET /api/admin/sessions/count`, a skeleton until it lands) and **Sign out
  everywhere**, which asks with that count and this device's name, then sends you to A-04 too.
- **The key.** `AdminLinkRow` (`src/lib/admin/parts/`) shows the link masked from the page load. **Show** and
  **Copy** ask `GET /api/admin/link` (admin only, `no-store`) each time; the full link lives only in the row's own
  state, dropped on Hide, after 30 s, when the tab is hidden and on leaving the page, and never goes to a store,
  storage or the URL. Copy copies while it stays masked; with no clipboard it shows the link selected. **Make a new
  admin key** always asks (C-SET-06), then the row resets to masked and the count refreshes. With
  `ENCORE_ADMIN_TOKEN` set there is no link and the button is off with its reason; the API answers 409.
- **Help** opens `/admin/key`, whose Back now returns here.

SettingsRow gains an `action` kind (one tap, busy until the server answers, no confirm) for Sign out. The device
name in the confirm is read with `matchMedia` on mount, never during SSR. Spec: `probe/a20-access.spec.ts`.

- shortcut: AT-08's parity is A-20's existing pair in the parity project, not this spec.

Dimmed copy on this page uses `--ink-dim`; `--muted` is the shadcn SURFACE alias and measures 1.24:1 as text.

#### Admin store

**AdminStore and the admin channel (ENC-ADMA-002, 00-shell §4).** `src/lib/admin/store.svelte.ts` holds the
`AdminSnapshot` (workers keyed in a `SvelteMap` with `workerOrder` for the server's order; queue, Needs you, hidden
warnings, storage, room, TV extras, live test steps). Only `applySnapshot` and `applyDeltas` write it; components
read it and never copy it. `src/lib/admin/channel.ts` `openAdmin()` feeds it from `/ws?role=admin` through the same
`PartyClient` as the phone (`role: 'admin'`: hello with epoch and rev, resync on a gap or a new epoch, AR-25 backoff)
and the party coalescer with admin keys (`src/lib/admin/coalesce.ts`, 250 ms: at most 4 applies a second, the last
value per worker wins, patches merge). Two differences from the phone: a close **4401** is terminal
(`connection = 'expired'`, `onExpired` runs once, ADM-SH-13), and there is no `hb` liveness watchdog, because the
admin channel answers no `hb` (API-092).

- **Offline (ADM-SH-07, ADM-SH-21).** The store runs S-01's timer itself (`$lib/party/connection-banner`, shared
  with the phone): `banner` is `offline` 3 s after the socket goes, then `back` ("Connected") for 2 s. While it is
  `offline`, `offReason` is `admin.conn.disabled` and every mutating control takes it through one call:
  `<Button {...adminStore.mutating()}>`, or `mutating({ disabled, disabledReason })` for a control with its own
  reason (offline wins); a settings row takes `disabledReason={adminStore.offReason}`. Reads stay on screen and
  nothing is queued. `src/lib/admin/parts/ConnectionBanner.svelte` is the plate, at the top of the page column.
- **Fixtures (00-shell §7, GAP-A10).** In dev and `ENCORE_FIXTURES=1` builds an admin `?state=` (`first`, `offline`,
  `missing`, `testfail`, `storagelow`, `plainhttp`, `hidden`, `asked`, `expired`, `nolog`, comma-separated) makes
  `openAdmin` load `adminFixture()` (`src/lib/admin/fixtures.ts`, the prototype's admin-data) and dial nothing;
  other builds drop the module. `fixture-registry.ts` accepts the same names, so `?at=theo&state=first` is not
  refused. `nolog` changes no snapshot field (A-24's fetched log reads it). Spec: `tests/unit/lib/admin/store.test.ts`.
- **Signed in only.** The admin layout opens the channel and mounts the banner on a signed-in, previewed page only;
  a refused upgrade on sign-in would read as offline.

#### Admin shell

**The two shells on one URL set (ENC-ADMA-003, 00-shell §2 and §5).** `src/lib/admin/shell/AdminShell.svelte`
wraps every signed-in admin page of a previewed box, and the doors (`/admin/sign-in`, `/admin/key`) get its top bar
alone (`door`). An un-previewed box keeps the old pages as they are. CSS switches the shells at 60em, so crossing it keeps the route,
the scroll and an open sheet.

- **≥ 60em:** a sticky top bar (brand, "Signed in until …", Back to the party), the left nav (`AdminNav`, groups
  and rows in `shell/nav.ts`, the current row or its parent marked) and the detail pane.
- **< 60em:** the top bar, the page, and the dock: `StatusPill` over `AdminTabBar` (Status · Box · Songs · More).
  The dock publishes `--dock-h` (rem, a ResizeObserver) and the page pads its end by it. While a text field or
  textarea has focus the dock slides away and `--dock-h` reads `0rem`; checkboxes, radios and ranges don't count.
- **One read of the box.** `src/lib/admin/pulse.ts` is pure: `pulse()` gives the pill's level, its two lines, its
  short line (the Status tab, and 130 % text) and its label; `badgesOf()` gives the nav's badges, `dotsOf()` the
  tabs' dots and their spoken words, `queueLine()` one job's line. `inputOf(adminStore)` names the store's fields,
  since `$state` fields don't spread. Spec: `tests/unit/lib/admin/pulse.test.ts`.
- **The box drawer** (`BoxDrawer`) is a tall ResponsiveSheet on a shallow `{ sheet: 'box' }` entry, so Back closes
  it; a link inside replaces that entry. Sections: workers, the blocked banner, being made, failed today, Admin key.
- **More** (`/admin/more`, `MoreHub`) is headed "Settings": C13 navigate rows with the nav's badges.
- **Errors** render in the shell (`routes/admin/+error.svelte`), so a tab whose screen isn't built still shows the
  dock. Spec: `tests/playwright/specs/probe/admin-dock.spec.ts`.
- shortcut: the drawer has no Guests asked section (an `ask` item carries no name yet), no failed-today rows
  (`failedToday.newest` is untyped until D-46 fills it), and the More hub's Accounts line has no count. Each lands
  with its source. The drawer's Admin key section links to A-20 instead of holding an AdminLinkRow, which needs the
  page load's masked link and `fetchLink`, not the store. Page heads and back links (ADM-SH-07, -09) are AdminPage's.

#### Admin metrics parts

**The parts A-23 and A-24 build on (ENC-ADMA-004, 00-shell §6),** in `src/lib/admin/parts/`, hand-built from tokens
as the prototype draws them. The `/components/enc` gallery shows them in its AdminCharts section.

- **`StackBar`:** one song's time split, against a shared `scale` so bars compare. It is one `role="img"` named with
  every part. A part's own words show inside it only while they fit (measured, never at 130 % text).
- **`SparkRow`:** a phone chart row, one button with a decorative sparkline. Its name is the title, the now line,
  the series in words (`words`, which the screen sets for its units), then "Open the chart".
- **`TrendColumns`:** songs per day, made solid and not made striped, with a legend word for each. One `role="img"`
  names every day.
- **`MetricsTable`:** a table on a laptop. At 44em and under each row is label and value pairs (`data-l`, the header
  kept for screen readers), and at 30em and under two pairs to a row.
- `dur()` (`src/lib/admin/format.ts`) writes a duration as `admin.common.dur` says.

#### Admin parts

00-shell §6's shared parts live in `src/lib/admin/parts/` and render in every state on the gallery's **Admin parts**
section (`AdminParts.gallery.svelte`; spec `tests/component/admin-parts.spec.ts`, quality and axe at 390, 1280 and
320 at 130 %). Copy is the admin catalogue's (`admin.parts`, `admin.workers`, `admin.common`).

- **`AdminPage`** is the page column (at most 897 px; `wide` for tables and charts) and its head: the h1 in the sign
  face takes focus on every route change with no scroll, the window goes to the top, and the document title is
  "{title} · Server admin · Encore" (ADM-SH-09). An optional sub line, back link and trailing chips. `songsSwitch` is
  the phone's Library · Processing switcher (A-11), hidden at ≥ 60em, where the nav has both.
- **`StatusChip`** is C15's `Tag` with its state's icon: `ok` tick, `warn` and `no` alert, `info` info (or the spinner),
  and `off`, the one state C15 has no variant for, the neutral Tag with a clock.
- **`NeedsYouRow`** is C12's row with the admin's states: the chip says "Ready", "Check", "Not ready" or "New".
- **`WorkerRow`** (A-07) is one link per worker: `DeviceBadge` (GPU or CPU, hidden from screen readers since the
  machine line says it), name and id, machine line, status (Working, Idle, "Offline · last seen {ago}", or Has a
  problem), the Now line, a chip per job (off, or "· when back" while offline), and the "Can't run its model" and
  "{n} changed from default" badges. On the phone the badges and chevron wrap last; on the laptop they end the
  name line. `compact` (the drawer's) drops the Now line and the job chips.
- **`ErrorLine`** is a worker's error in mono, clamped to two lines; "Show the whole error" shows only when the clamp
  cut it (R4B-05).
- Empty and first-run blocks are C16's `EmptyCard`. 00-shell §7's region error ("Couldn't load this · Try again") is
  built with the first screen that fetches a region.
- **No secrets.** `tests/unit/lib/admin/no-secrets.test.ts` fails on anything key-shaped (32+ base64url characters
  mixing cases and digits, as a minted admin key is) in the admin code, its catalogue or its fixtures.
- shortcut: the parts one screen owns (`JobCards`, `QualitySlider`, `ModelPicker`, `AdminStepper`, `TvExtraRow`,
  `CommandBlock`, `AdminLinkRow`) land with that screen.

#### A-07 Workers

`/admin/workers` (#2082) lists every worker from the admin store, one `WorkerRow` each.
- **Order:** online GPU, online CPU, then offline by last seen, newest first (`src/lib/admin/workers.ts`).
- **Sub line:** the summary, the same as A-06's.
- **WorkerRow, as this screen asks:** the job chips carry their icons (tick, × when off, clock "· when back"), and the
  Now line says what the job does ("Splitting the voice").
- **Blocked banner:** shown when the workers there are don't cover a job. With no worker at all, the pill says it.
- **No workers:** the copyable `docker compose up -d worker` and the address and token a worker elsewhere needs.
- **The token, masked:** shown only as `---- {last 4}`. The admin snapshot carries `box.workerTokenTail`, read by
  `workerTokenTail()` the way the gate reads the token, so the full token never reaches the page, its HTML or the
  snapshot, and only an admin gets the snapshot. Copy copies the command, never the token.
- **Preview only (PH-01):** a previewed box's until ENC-ADMA-090 switches Admin live, since its rows ride the admin
  channel, which only a previewed box opens. Elsewhere `/admin/workers` is a 404.
- **Fixtures:** in a fixture build, an `?at=` with no admin `?state=` loads the default admin box, the prototype's
  `?at=theo`.

#### A-09 Model profile

`/admin/profile` (#2085) is what every worker does unless its own page changes it. The page load reads
`profileView` (no skeleton), and each row saves on change with `PUT /api/admin/profile`, rolling back on a refusal.
- **The job cards:** A-08's rows without the worker-only ones (no On/Off, no steppers, no Device). The Stem card adds
  **Make a better copy later** (`stems.autoUpgrade`).
- **Usage words:** under each line, "{k} of {n} workers use this · {c} changed" (`usageText`,
  `src/lib/admin/profile.ts`). The server counts them, and the page re-reads them when a worker's `differs` changes
  (AR-12).
- **No online worker has the default:** `noneHave` checks the online workers' catalogues. When one reported the list
  and none has the model, the line says so instead.
- **Rooms:** a radio group for `maxQualityRank`: No limit, then the ranks of Demucs fine-tuned and Demucs.
- **Which worker gets a job:** GPU first (a toggle), and the CPU fallback in minutes, 1 to 10 (`cpuFallbackAfterSec`).
- **Preview only (PH-01):** as A-07.
- shortcut: the Whisper quality slider waits on #3002's `ASR_STEPS`. The room's Quality row moves here in the A-09
  switch PR.

#### A-13 Storage

`/admin/storage` (#2091) is how much room is left for new songs, what is using it, and one action, Clear space.
- **The sub, the meter and the low banner:** they read the snapshot's `storage`, the same numbers the phones' "Room for
  new songs" check uses (`subText`, `meterPct`, `src/lib/admin/storage.ts`). With no cap the sub drops the cap and
  there's no meter; a disk that fills before the cap says so. The low banner names who hid it from the phones.
- **What's using space:** `GET /api/admin/storage`'s parts, each tagged Back up or Can be made again, with four
  skeleton rows until it answers.
- **Clear space:** C13's destructive row and confirm, with the server's own figures. A `409 stale` closes the
  confirm (Confirm's rule), so the page reopens it with the fresh figures. A partial clear says some files were in use.
- **Preview only (PH-01):** as A-07.

#### A-14 Network and joining

`/admin/network` (#2092) is the address on the TV's QR and whether phones can reach it.
- **The checks:** Check again runs the box's own check (`POST /api/admin/network/check`) and this browser's, a
  `no-cors` fetch of the join address's own page with a 5 s timeout (`browserReaches`, `src/lib/admin/network.ts`).
  When the box reached itself and this browser couldn't, the line says so. The https check names who hid it from the
  phones.
- **Join address:** a radio per offered address; a pick is a `PUT` with Undo (a second `PUT`, D-46).
- **How guests join:** the room's code and its QR (C14, the TV's join link), and Make a new room code behind a danger
  confirm on a plain row.
- **No preview gate:** it ships after the admin switch.

#### A-23 Processing metrics

`/admin/metrics` (#2099) is how fast songs get made, where the time goes, which worker and model did what, the queue
right now, what failed, and the trend. It reads `GET /api/admin/metrics` and `…/metrics/failures` with the filter, every
60 s while the page is visible and never while a request is out; the queue is the admin store's.
- **The filter:** Date range (Today, 7 days, 30 days), Worker, Model and Job type, kept in the page's query with
  `replaceState` (`readQuery`, `pageQuery`, `apiQuery`, `src/lib/admin/metrics.ts`). A change keeps the old numbers
  dimmed until the new ones land. Download CSV fetches `metrics.csv` with the same filter and saves it as
  `encore-attempts-{days}d[-worker][-model][-type].csv` (`csvName`).
- **Laptop (60em and up):** Filter, Overview, Where the time goes (`TimeGoes`), By worker and by model (`WhoTables`),
  Queue right now, the newest 12 failures and Trends.
- **Phone:** About folded, Overview first, then the range with More filters and CSV folded, four sparkline rows that
  each open their chart in a sheet (`?chart=`, a shallow entry, so Back closes it), the queue and the newest 5
  failures. The sparklines read at least a week, so Today fetches a second, 7-day answer for them.
- **Failures** (`FailureList`): each failed or retried attempt with its error line and Re-make
  (`POST …/library/{id}/remake`, `what: 'auto'`). Re-make only applies to a song that was made once; for a first make
  that failed, the toast says to pick it on a phone. Show all opens every failure in a sheet, 50 at a time.
- **Titles and bars** link to the song's log (A-24).
- **Preview only (PH-01):** as A-07. The old `/metrics` page stays until the switch.

#### A-25 TV extras

`/admin/tv-extras` (#2144) is one switch per listed TV extra (D-48), every one off until the admin turns it on.
- **Rows:** `extraRows` (`src/lib/admin/tv-extras.ts`) turns the catalogue and state into one C13 toggle row per
  listed def, in catalogue order, with its chip (On, Off, Turned off automatically) as the row's badge and its budget
  as the group's footnote. An unlisted key (`music-video-bg`) draws nothing. Copy comes from each def's label key.
- **On and off:** on asks first with C13's `confirmOn` and waits for the box (ADM-SH-20); off saves at once. Each
  toast's Undo writes the other way without asking.
- **Auto-off:** the row's switch reads off and its chip says "Turned off automatically"; a warn plate says only where
  and when (the screen by its id once it has gone) with **Turn it back on**, whose confirm adds the same. The state is
  live on the admin channel; the catalogue is read once from `GET /api/admin/tv-extras`.
- **Less text:** the sub says once what an extra is and that the TV may turn one off, so §8's intro paragraph, the
  plate's title and the confirm's stutter sentence are not drawn.
- **No TV:** an info plate, with every switch still working (the flags are the box's).
- **Preview only (PH-01):** as A-07.

#### A-15 Sources

`/admin/sources` (#2093) is where songs and lyrics come from, and whether they work now, as the workers report it. It
reads `GET /api/admin/sources` on load and again on focus, and changes nothing.
- **Audio:** one ticked radio row, YouTube (yt-dlp), the only source today.
- **The two checks:** `NeedsYouRow`s. YouTube names the workers that checked at start (up to 3, then "and {n} more")
  and the last 429 refusal; a worker's warning makes it the `no` row with an ErrorLine. Lyrics turns `warn` when no
  provider answers. "Checking…" with a spinner until the answer; with no worker, one `off` row.
- **Set on each worker:** MusicBrainz, offline mode and the lyrics provider URLs, with their env names in mono
  (`envRows`, `src/lib/admin/sources.ts`). Workers that agree show one value; when they don't, "Differs" and one line
  per worker. A value no worker has reported reads "–".
- **A fixture box:** the real core never saw its workers, so `sourcesFixture` answers for them, as A-08's settings do.
- **Preview only (PH-01):** as A-07.

#### A-24 Song making log

`/admin/metrics/[mediaId]` (#2100) is one song's history of being made. It reads `GET /api/admin/metrics/songs/{id}`
once on open and again when a queue job for the song leaves the admin store's queue.
- **Runs** (`runsOf`, `src/lib/admin/song-log.ts`): attempts grouped by `processingId`, newest run first, each oldest
  attempt first. A run is ready when the last try of each step it has is ready (`reached`). A run with a queue job
  reads Being made; a queue job after a finished run is a new Being made run. The 10 newest runs show, then Show older
  runs. The log holds finished attempts only; the Now banner says what is running.
- **Layout:** under 44em each attempt is a card (the step and result chip on one row, Worker and Model full rows,
  Waited and Took side by side, the error full width). From 44em it is a table per run. A model id breaks only at `_`.
- **Couldn't be made:** `failSentence` (`src/lib/admin/fail.ts`), the same words as A-06's Needs you item. The server
  names that run's first failure, not the hung retries after it.
- **Re-make** POSTs `…/library/{id}/remake` (`what: 'auto'`), as A-23. It is disabled offline. **Fix this song** opens
  A-12.
- **Unknown id:** S-03 with Back to Processing metrics. A fixture build's `?state=nolog` shows the made-before-the-log
  card (`fixtureNoLog`, inside `__ENCORE_FIXTURES__`).
- **Preview only (PH-01):** as A-07.

#### A-08 Worker detail

`/admin/workers/[workerId]` (#2083) is one worker. Its head (name, id, status, machine) and the offline banner come
from the admin store; its job types, overrides and last 10 jobs come from `GET …/workers/{id}/settings` and `…/jobs`.
- **A job type on or off** saves on change (C13's toggle) with an Undo toast. When this is the last online worker that
  does the type (`lastOnlineFor`, `src/lib/admin/worker.ts`), turning it off asks first (R4B-02), and the box reads
  blocked: `blockedTypes()` leaves out a worker the type is turned off for, as routing does.
- **Rename** (a sheet, 1-24 characters), **Reset all {n} to default** (each override's `DELETE`, Undo puts them back),
  and **Forget this worker** (offline only, a confirm, then A-07 with a 10 s Undo, D-46).
- **Test this worker** is disabled offline, with its reason linked (`aria-describedby`). It links to `?test`, which
  is **A-10's sheet** over this page (#2086, `src/lib/admin/parts/TestSheet.svelte`):
  - **The run:** Start POSTs `…/test`, then the steps are read back from `…/test/{testId}` each second until core
    runs none (shortcut: polled until the admin socket carries `admin.test`).
  - **What each step shows:** what core recorded for it (`testRows`, `src/lib/admin/test.ts`). Every step reads the
    sample itself, so a step after a failure still runs. The result names the first failed step.
  - **Closing never stops a test:** its id stays in `testing`, so reopening carries on.
  - **Done** goes back to the Test button, and **Change the model** goes to the Stem model row.
- **Preview only (PH-01):** as A-07.
- **The job cards' rows** save on change and roll back on a refusal (C-SET-01):
  - Download: the audio source and Downloads at once.
  - Stems: the Faster ↔ Better `QualitySlider`, the Stem model picker, Songs split at once and the device.
  - Lyrics: Lyric timing, and the aligner and Whisper pickers.
  - Each overridable row says "Default" or "Changed from default · Reset"; Reset is one `DELETE`, and its Undo puts
    the override back.
- **Pickers:** C13's select row opens a sheet of choices. A model whose weights aren't on the worker is listed but
  disabled, "Not on this worker" (`stemOptions`; a select option can be `disabled`).
- **Stems pairs:** only the profile's built-in, live-selectable ones. A refused save (`422 model_missing`) rolls the
  row back and says "{worker} couldn't load {model}".
- **The slider:** its thumb's `aria-valuetext` reads the visible output ("Balanced · HT-Demucs FT", or "Custom · …").
- **`ModelPicker`:** under 60em C13's select row, whose sheet has "Reset to the default" once overridden; from 60em
  a native select. Each width's control is `display: none` at the other, so only one is in the a11y tree.
- **The Whisper reader** has its own five-step slider (`ASR_STEPS`).
- **Warnings:**
  - A model needing more GPU memory than the worker has asks first ("Needs about {need} GB; this GPU has {have} GB",
    `tooBigFor`); cancel keeps the old model.
  - A CPU worker's Whisper medium or large-v3, or Roformer, is tagged `warn` "Slow on CPU" (`slowOnCpu`).
  - A worker with the model-missing problem gets the alert helper and the "Can't run its model" badge on its Stem
    model row.
- **Fixtures:** in a fixture build, a fixture worker's settings (which the real core never saw) are
  `workerSettingsFixture`. The admin store's `fixture` flag says when.

#### A-16 Song-making rules

`/admin/rules` (#2094) holds the limits that keep workers from being swamped and the party from overflowing. Each row
saves on its own through `PUT /api/admin/rules` (C-SET-01), with its toast.
- **Songs one singer can have being made at once:** a C13 stepper, 0 ("No limit") to 20.
- **Most phones in one party (D-18):** 0 ("No limit"), then 4 to 40. The stepper's `gap` skips 1–3, so Fewer from 4 is
  no limit and More from no limit is 4. The helper says "{here} of {cap} in {code} now" from the admin snapshot's room,
  without it when no room is open. When `ENCORE_MAX_PHONES` sets the cap the row is `info`, with the env line as its
  helper (C-SET-04 cuts a value past 20 characters); the core refuses a write with 403.
- **Better copies:** the toggle is the model profile's `stems.autoUpgrade`, the same field as A-09's "Make a better
  copy later"; "Which model" opens A-09.
- **Re-make old songs:** the row reads `…/remake-bulk/preview` (`bulkRow`, `src/lib/admin/rules.ts`). One old model is
  named and sent; several read "older models" and send `null`. A confirm with the server's count, then "{n} re-makes
  queued"; the POST is always what that confirm counted. Until the count is known (a preview that didn't answer) the
  row is off, and with nothing to re-make it says why; with no worker online the confirm adds that they wait.
- **A fixture box:** `remakeFixture` stands in for the prototype's 15 old songs. The rules themselves are the box's.
- **Preview only (PH-01):** as A-07.

### The /components gallery

`/components` renders every shared component in every state it must survive, side by side, so a state that
deliberately renders NOTHING can be judged as intentional — which is what its captions are for. It is
dev-only and absent from the build: its routes are `+page.devsvelte` shells, an extension only `vite dev` adds
to SvelteKit's route files (`vite.config.ts`), so production has no route, client node or CSS for it and
answers a 404 (#1143). The stories themselves are `src/lib/gallery/*.svelte`, so they are linted and
typechecked; `tests/unit/routes/dev-only-routes.test.ts` and CLAIM 13's build check keep them out of the build.
It is also load-bearing test infrastructure: several guards read its source as a fixture, so it is kept out
of the build rather than deleted, and a
fixture removed from it takes a guard's subject with it. Frames that exist to be compared are pinned
(`playing={false}`, an explicit position) because a running demo clock makes two frames incomparable, and
colour props in it are fixture DATA — a person's chosen accent — never theme tokens.

### Route groups

The redesigned phone screens live in two route groups beside the old `(phone)` one (01 §3, ENC-SHELL-001).
`(client)` holds the joined phone's pages and `(moment)` the full-screen moments: join, the turn, ended, removed. Both
layouts mount `src/lib/client/shell/EncShell.svelte`: the `data-ui="enc"` root (DS-13) with `useEncUi()`, the phone
faces and glows, the night's phase, the S-01 banner's slot, and the Toaster (S-05, below). `connectParty()` opens the
page's one `PartyClient` over the `party` store (`src/lib/party/store.svelte.ts`). Both groups call it, and the second
call gets the first client, so moving between them never redials (AR-09). A page loads each sheet with
`lazySheet(name, () => import(…))` (`lazy-sheet.svelte.ts`), so the sheet's chunk is fetched when its shallow entry
opens and not with the page (AR-08). A chunk that fails to load shows the fail toast "Couldn't load this". Its Try
again reloads the page, because a browser keeps a failed `import()` failed for the page's life. The groups' route files
follow the client import rule (AR-06): nothing they reach is admin or TV code.

**Until each screen's switch PR (DL-BLD-58)**, both groups are in every build but answer 404 unless it is a dev build or
the box was started with `ENCORE_PREVIEW_UI=1`, read once at start. Old screens keep `/` and `/song/*`, so the groups use
only URLs the old UI doesn't. `/search` and `/turn` are stand-ins the shell is tested through. Each switch PR
replaces its stand-in and drops the guard for its routes, and G-05's moves Discover onto `/` when it deletes the old
`(phone)` root. In both groups a switch PR does that by adding its paths to `SWITCHED` (`lib/server/preview-ui.ts`):
a listed path and everything under it is served to everyone, and every other path still 404s unless previewed, from
each layout before AR-31's guard runs, so the guard can't send an unswitched moment somewhere instead. Groups 2, 3, 5
and 6 switch together, in slices (#2007; the PH-01 ruling in EncoreUI-Assets #4). **Switched:** group 1, the join
(`/join` and everything under it, ENC-JOIN-090).

**History (01 §6, ENC-SHELL-002).** Screens move through `src/lib/client/shell/history.svelte.ts` and never call
`pushState` or `goto` for an overlay themselves:

- `finishMoment(url)`: a finished moment (join done, the song ended, left, removed, the night over) replaces its entry,
  so Back never reaches it (AR-30).
- `openSheet` pushes a sheet's shallow entry, and `swapSheet` replaces the open one (AR-32).
- `openDrawer(at)` pushes `/now` or `/line` (AR-33). `closeOverlay()` takes the entry back.
- A confirm or event sheet is no entry at all. It holds Back itself while it shows (`holdBack`, `Confirm` does), and
  the shell's sheet host (`useSheetHost`, in `EncShell`) cancels that Back and closes the newest one, so the URL stays
  (AR-34). Screens register nothing. Only a Back within the app can be held: on a page opened cold, Back leaves as the
  browser does.

`lazySheet` loads a sheet's module with `load()` (a confirm) or `open(path)` (a sheet with an entry).

Both groups' loads run `guardLoad` (`src/lib/server/route-guard.ts`), which reads the URL, so it runs on every move, Back
and Forward included. Its pure `guardRoute` sends a finished moment's URL where it belongs (AR-31): `/join` while joined
goes to `/`; `/turn` with no turn of yours goes to `/`; a room route (AR-31a) after you left goes to `/join`, and after
the night ended to `/ended`; `/removed` in the room and `/ended` with the night on go to
`/`. The `/you/*` routes are yours, so they stay reachable. shortcut: the night never ends until D-39.

### The /components/enc gallery (A-03)

The redesign's gallery (DS-25), beside the old one and dev-only the same way. Each component has one section
file, `<Name>.gallery.svelte`, next to the component anywhere under `src/lib/`; it exports a module `meta`
(`id`, `title`, `surfaces`) and renders the component's states. `Frame.svelte` finds the files with
`import.meta.glob`, so adding one adds its section with no other edit. `src/lib/gallery/enc/registry.ts` lists
the parts due at GATE-2 (DL-BLD-05); one with no file yet shows as Pending. `/components/enc/frame` renders the
sections for one frame (`?frame=phone|wide|tv&text=100|130&phase=…&motion=reduce&section=<id>`): app parts at
390 / 1280, TV parts only at 960 × 540 (DL-BLD-08). `/components/enc` puts that page in an iframe of the
frame's size, with toggles.

### Toast with Undo (S-05)

C9's `toast` (`src/lib/components/enc/toast/`) on the new screens. The old `(phone)` toasts are unchanged.

- **Where it sits** (`place.ts`): in `(client)` just above the dock (`--dock-h` + `space.xs`), or above the drawer's
  top edge while it's open; in `(moment)` at the top (`size.tap`), clear of Start and I'm in. On phone and tablet, a
  toast that shows while a sheet is still up (G-15's Saved to, G-32's Username changed) goes to the top too, so it
  never covers the sheet's footer button. A sheet is up when it's on a history entry (`page.state.sheet`) or is a
  confirm or event sheet with none (`heldSheets`, `sheet/back-hold.ts`). A toast keeps the place it was shown in until
  it goes (`liveToast` in `toast.ts`), so a sheet closing under it doesn't move it. Both `offset` and
  `mobileOffset` are passed, because under 600 px sonner reads only `mobileOffset`. On a tablet it is centred, at most
  1.3 phone columns wide. Wide (≥ 64em, ENC-WIDE-003) puts it bottom-left of the page column, above the strip, at
  `--enc-rail-w` + `space.sm` from the left; the `(client)` layout sets the rail's width on the toaster as on the page
  (0 where no layout sets it). The drawer is a side panel there, so it moves nothing.
  Not done yet: the keyboard's (visual viewport).
- **Undo** (`client/shell/undo-sender.ts`): a line Undo goes through the ops queue's `line.undo`. If the song on
  stage changed since the toast was made, it reads "Too late to undo: the song has changed." and sends nothing
  (R3-01). A playlist, crate, person or screen Undo posts its token to that thing's `…/restore`; a `410` is too late,
  and any other failure is the toast's Couldn't save.
- **Focus**: a toast never takes it. Escape, Undo or the action closes it and gives focus back to where it was
  before Tab moved in, else to the page's first heading.
- A sheet opening (`ResponsiveSheet`) clears the toast; the drawer doesn't. A guest's "On the TV" line drops at
  130 %; the host's stays. With reduced motion it appears and leaves at once.

### The ops queue

`src/lib/party/ops.ts` (`OpQueue`, ENC-ST-005) is how a new screen changes the line (01 §5.3). It is UI-free: the
`(client)` and `(moment)` shell builds one in `connectParty()` and hands it C9's toasts.

- **Online** (AR-21, AR-22): `run(op, { apply, message })` applies at once, sends `{ t: 'cmd', opId, op }` and is
  done on its `ack`. An ack with an `undo` token shows the Undo toast with `message`. A `reject` rolls back and toasts
  the code in its own words: an unknown code is "Couldn't save · Try again". A `locked` reject on an op the sink can
  name (`controlOfOp`) opens C-24's sheet for that control instead; any other `locked` toasts C-24's sentence. A send
  with no open socket rolls back at once.
- **Offline** (AR-23, AR-23c): only your own ops are kept: your Add, removing your own pick, and your playlist edits
  (`write(method, path, body)`, sent with `Idempotency-Key: <opId>`). They go in `localStorage` (`enc-ops`) with
  "Saved on this phone. Changes wait until you're back." Anything else returns null, since its control is disabled
  offline. Each op is kept with the night it was made on (`room.nightId`, D-20; a box keeps one room id for good),
  and ops from another night are dropped unsent, so an Add left from an earlier night never lands in the next one.
- **Replay:** when the socket opens (`onOpen`: a short drop is answered with the missed deltas, not a snapshot) and
  after each snapshot (`onSnapshot`), one pass at a time, one op at a time, in order, each with its original `opId`,
  which the server dedupes; an op already sent on this socket isn't sent again, and one sent on a dropped socket is.
  A network failure stops the pass and keeps the rest for the next. A refused replay is dropped with its own copy,
  and quietly when the turn is already gone (`not_found`, `room_ended`, `not_joined`).
- **Its toast:** `run(op, { message, inverse })`. With the ack's token the toast has Undo through `line.undo`; with
  `inverse` and no token, Undo sends that op (an Add's is `line.remove` of its turn). A `message` function is read
  `settleMs` after the ack (both delta batches, about 700 ms), so it can name what the server just said.
- **Undo** (AR-24): `undo(token)` sends `{ op: 'line.undo', undo: token }` for C9's `UndoSender`. `undo_expired`
  resolves with the reason alone ("the song has changed"; the toast adds "Too late to undo:"); any other failure
  rejects, so the toast shows its failed state. The server side of the token is ENC-API-021.
- **Others' actions on your turn** (D-38, AR-39): every room notice reaches `PartyClient`'s `onNotice` with the turns
  that were yours as it last saw them, since a notice can outrun the delta that removed its turn.
  `ownerToastOf` (`src/lib/client/notices/ownerToast.ts`) decides: someone else's remove or skip of your turn (a
  duet's partner included) is one toast without Undo, `notice.phone.removedYours` or `skippedYours`. A move, Play next,
  pause, play or restart shows none, since the pill already says it.

### The connection banner (S-01)

The `(client)` and `(moment)` shell shows one `ConnectionBanner` (`data-region="conn-banner"`, `role="status"`) in
flow above the page, the same words everywhere (ENC-PROB-201).

- **When:** after 3 s of `connecting`, `reconnecting` or `offline`; a shorter blip shows nothing. Back online it says
  "Connected" for 2 s, and a new drop during those 2 s goes straight back to "Reconnecting…". `left`, `removed` and
  `full` never show it: their screen says why. The timer is one per page (`connectionBanner`), like the socket, so
  moving between the groups keeps its count; the Now bar reads the same state through `pillConnection()`.
- **What:** "Reconnecting…", then "Your place is kept." only when one of your songs is in the line or you're on
  stage, never on Join, then "Changes wait until you're back.".
- **Try again** calls `reconnectNow()` and is busy for one backoff step; taps meanwhile do nothing. If it had focus
  when the plate goes, focus moves to the page's heading.
- **`?offline=1`** (dev and fixture builds, 01 §7.1) holds the page offline from the start, banner already shown,
  while the socket still applies the fixture's snapshot; nothing queued replays. Probes use `context.setOffline`.
- shortcut: the slot sits above every page; each screen's switch PR moves it under its own title row (S-01 §3).

### App navigation (G-19)

The `(client)` layout docks the Now bar at the bottom (`data-region="nowbar"`) with the tab bar under it:
Discover `/`, Playlists `/playlists`, You `/you` (`nav[aria-label="Main"]`, `data-region="nav"`). `(moment)` pages have
none (ENC-NOW-119), except `/turn`'s On deck and Waiting, which dock their own (below).

- **Which tab is lit** (`currentPlace`, `src/lib/client/nav/place.ts`): from the base page, never an overlay's URL.
  Under a shallow sheet or the drawer the URL is the overlay's (`/line`, `/song/…`), so the still-mounted route
  (`page.route.id`) names the place. `/room/*` is You's, `/save/*` Playlists', the rest Discover's.
- **A tap** goes through `goToPlace` (`history.svelte.ts`): with a sheet or the drawer open its shallow entry is
  replaced, so Back returns to the page beneath and never re-opens it; on the same path it does nothing. Focus then
  moves to the new page's heading (`focusPageHeading`, `shell/focus.ts`, which S-01 shares).
- **Hidden** while an on-screen keyboard is up (NowBar's own rule, `--dock-h` 0), while you sing (the pill alone),
  and under the drawer on phone and tablet, which covers it. The page ends at `--dock-h`.
- shortcut: until G-18 the bar has no pill (`NowBar`'s `pill` is optional); wide, the tab bar is the rail
  ([The wide shell](#the-wide-shell-c1)).

### The Now bar pill (G-18)

`PartyNowBar` (`src/lib/client/nowbar/`) wires the pill to the party store for the `(client)` layout; `NowBar` and
`NowPill` read no store field themselves (ENC-NOW-118). The pure parts are in `from-party.ts` and `derive.ts`:

- **`myStatusOf`** (`derive.ts`): singing (lead or partner, with time left) beats next (1st in the line) beats in
  line beats out (every turn stepped out) beats browsing. Place and eta are the server's (D-25); a later round's turn,
  which has no place, uses its index. "You're next" over a song is line 1, in the sign face, over "After Priya's
  song" (" · ready" once you are); with nobody on stage it's line 2 and isn't pink (`pill.ts`).
- **The rest:** `nowViewOf` resolves the song on stage, `toFixOf` counts setup checks to fix, `elapsedOf` runs the
  progress from `positionAt` (frozen while paused), and the connection is S-01's banner state (`pillConnection`), so
  the pill and the banner change together.
- **The handle's dot** (`dotOf`): someone else's locks ("Alex locked 1 room control"), else setup checks to fix when
  nobody else hosts; none while you sing or once a host's away time opened the controls. Opening the drawer marks it
  seen for the session (`sessionStorage` `enc-dot-seen`).
- **Actions:** tapping the pill, the handle or ↑ on the handle opens the drawer at `opensAt` (the host at the song
  card, C-DRW-01; in the line at the line, whose heading `#ds-line` takes focus). Clap is one `react` op through the
  ops queue; Get ready goes to `/turn`.
- **The drawer shell** is the layout's now, at `/now` or `/line` (shallow, AR-33). A cold load of either opens the
  drawer on that same entry (`ColdDrawer`, `openDrawerCold`), and its close replaces the page with home, so Back gets
  no extra entry (AT-04).
- **The first-time hint** (`hintOf`): after your first Add, on a browsing page (home, search, crates, a shelf), once
  per phone, "Pull up for the line" while you're in it, else "Pull up for what's playing"; again once if the drawer
  is still unopened 3 songs later. It is remembered in `device.seenHints` the moment it shows (AT-17), stays up 8 s,
  rises in (`ui`, out), and opening the drawer takes it down and stops the "again" one.
- **The beat ring** follows the song's tempo (`beatMsOf`, D-26's `beat.bpm`), held between 300 and 1200 ms a pulse.
- shortcut: the drawer's parts are placeholders until H-05 and G-20; the "moved up" and duet-invite dots come with
  G-20 and G-23; the hint keeps its own row at 320 and t130 too
  (the spec puts it in line 2 there); its "again" count reads the recap's songs, which stay 0 until D-17; the side
  panel is phase 5 (wide, the pill is the strip: [The wide shell](#the-wide-shell-c1)).

### The wide shell (C1)

From 64em the `(client)` layout's bar is the rail and the docked strip (ENC-WIDE-001, WIDE.md). It is the same
`TabBar` and `NowPill`, restyled by media queries that apply only inside the layout's `[data-region="nowbar"]`, so
crossing a breakpoint keeps all state and a gallery's bars stay phone-sized at any window width. Tablet (601–1023 px)
keeps the pill over the tab bar.

- **The rail** is `fixed` on the left at the page's full height, as wide as `--enc-rail-w`, which the layout sets:
  `size.rail` (224 px) from 80em with "Encore" and the party's name, and `size.rail-icon` (72 px; 1.3× at 130 % text)
  from 64em to 80em, icon over label, with no brand. The page pads left by it, and the dock starts at its edge. It
  adds nothing to `--dock-h`. While you sing there is no rail and no room for one.
- **The strip** runs along the page column's bottom with the progress line on its top edge, and no handle or hint.
  Its zones are held to `size.content`: now (the pill's two lines), next ("Next: Jo", time left, and the party's name
  on the icon rail only), and actions (Clap or Get ready, and Line and controls, which opens the side panel where the
  pill would open the drawer). You're next is a pink tube along the top edge.
- **The side panel** (C1b, ENC-WIDE-002, `SidePanel.svelte`) is the drawer on wide: the same three parts, on the right,
  `size.panel` wide, with no scrim, so the page beside it stays usable. It is `layout.panelOpen`, not a history entry
  (AR-33): `openDrawer` toggles it, so Back stays the page's, and it stays open as you move between places. × or Esc
  closes it (`closePanel`), and focus goes back to what opened it. While it is open the page column and the strip
  end at its edge, and the strip keeps only the singer and the song. A drawer entry that appears on wide (a cold
  `/now`), or is up when the window widens, is taken into `layout.panelOpen`, so it too stays open across places, and
  closing it takes the entry back (taken only on that change, so the entry still there during × does not reopen it).
  Crossing the breakpoint keeps it open (WIDE decision 9): narrowing pushes the drawer's own entry unless that entry is
  already the current one, and widening shows it as the panel.
- **The keyboard rule** (C-NOW-03): wide with touch, only the strip hides; the rail stays.
- shortcut: rooms have no name yet (`RoomView.name` is ''), so the brand line and the strip's party name are empty
  until one does; centred dialogs (the Room sheet included) and the content column are their own phase 5 items.

### Cheering (G-27)

The drawer's song card is `PartyNowCard` (`src/lib/client/drawer/`), `NowCard` wired to the party store; the pill's
Clap is G-18's (ENC-NOW-127).

- **Who:** everyone but the singers gets Clap and +4 (Love, On fire, Star, Again!); the singer and a duet partner get
  the ripple instead ("1 person cheered · Jo just now", the server's count and its two newest names; just the count
  when the names haven't arrived), and nothing at all before the first cheer.
- **A tap** is one `react` op through the ops queue (D-06); the count is never bumped on the phone. One cooldown per
  page (`useCheerCooldown` returns the page's counter), so the pill and the card count together: the fifth tap in 3 s
  rests every reaction button on "Nice!" for 2 s. A resting button is `aria-disabled` and ignores taps, so keyboard
  focus stays on it; offline ones are plain `disabled`.
- **The room's reaction** (`roomReactionOf`, `derive.ts`): the most frequent kind in the last 10 s of bursts, a tie
  to the newest; the accordion pulses it only when it changes, and never while the drawer was opened at The line.
- **Off and offline:** when the room turns reactions off (`settings.tvOnScreen.cheers`), no reaction control renders,
  not even the pill's Clap; the ripple stays. Offline the card's buttons stay, disabled, under the card's offline
  note, and the pill has no Clap.
- **+4** stays open or closed for the session (`sessionStorage` `enc-drawer-rx`).
- The card's End song confirm, the locked sheet and the setup button are H-05's: see
  [Room controls on the Now bar](#room-controls-on-the-now-bar-h-05).

### Room controls on the Now bar (H-05)

The song card's playback row and the drawer's Room › row with its sheet, in `src/lib/client/drawer/`: `PartyNowCard`
(the row) and `PartyRoom` (the row and sheet), with the pure rules in `controls.ts`.

- **Who may press what** is `capOf`: offline first, then nothing to control (nothing on, or the party not started:
  the row is disabled with "Pause and Skip start working once the party does."), then the server's `canRoom` (D-02).
  Your own song's Restart and Pause are always yours, and its Skip is **End song**, behind S-06's "End your song
  early?" (`play.end-mine`).
- **No optimism** for playback (AR-22's exception): the state comes from the `playback` delta, the toast on the ack.
  Pause, Resume and Restart toast with Undo as their inverse op (`play.resume`, `play.pause`, `play.seek` to where the
  song was), offered only while the same song is on stage (`inverseWhile`). Skip's Undo is `line.undo` with the ack's
  token, so when your own turn starts next there is none. Each toast carries the TV's line (`tv`, through the ops
  queue's sink).
- **"Only the singer"** (`whoCanSkip`, D-31): anyone but the host gets the rule toast with Turns, and no op is sent.
- **Locked:** a locked button reads "Skip: locked by Alex. Ask Alex" and opens a sheet titled "Skip is locked".
- **Compact** (C-DRW-05): opened at The line on a screen under 720 px tall or at 130 % text, the card is one row
  until ▾, which focuses the first playback button; a fresh open is compact again.
- **The Room sheet** is a shallow `/now` entry (`openRoomSheet`, `page.state.sheet === 'room'`); `/now?room=1` cold-loads
  it over the drawer on one entry. ‹, ×, the scrim and Escape all go back to the drawer (`closeRoomSheet`), with focus
  on Room ›. Its rows leave with `leaveDrawer` (replacing the entry); End the night is H-09's confirm (see
  [End the night (H-09)](#end-the-night-h-09)).
- **A toast over an open sheet** stays tappable: `BottomSheet` doesn't count a tap in the toaster as outside, and the
  toast takes pointer events under the modal.
- shortcut: buttons don't hold while an op is in flight.

### The Room settings shell (C-04 §3.1)

Every `/room/*` page renders its body inside `RoomShell` (`src/lib/client/room/`, ENC-WIDE-005), with
`{ title, titleSplit?, back, control, screen }`:

- **Head:** Back goes one level up to the `back` the page gives: a crate's page to Crates, a person's to People,
  everything else to `/room` (`parentOf`). It calls `history.back()` when that page is the one we came from; the h1
  takes focus on arrival.
- **Body:** a locked `control` puts the C-24 plate first and the body in a disabled `<fieldset>`. Offline disables it
  too; the S-01 banner is the (client) shell's.
- **Split view:** the shell is its own size container (`container: main / inline-size`). From a 55em column the area
  list (`RoomAreas`) sits on the left, with its own scroller above the Now bar and the current area marked
  (`areaOf`; a child page marks its parent). Its "Ready for tonight" row carries the "N to fix" tag
  once the client has the room; the server renders none, as only the client has the checks and this phone's hidden
  ones (#2728). The page sits
  beside it, up to 2.2 phones wide, with no Back. Below 55em only the page shows. The query is in em, so at 130 %
  text the column must be 1144 px.

### Room settings (C-01)

`/room` is the hub: the host card, then the area list, inside the shell (`control: null`, since Ready for tonight
stays open under any lock). `hub.ts` holds the rules, unit-tested.

- **Host card** (`HostCard`, `hostCardOf`):
  - With no host it's a dashed hint with Take host, which opens C-22 over the hub as a shallow entry.
  - When you're the host it's a green link to `/room/host`.
  - When someone else is, it's a lock plate: the locks in `ROOM_CONTROLS` order, "every room control" under Lock
    everything, and a quiet phone's countdown, re-read each minute.
  - Its Ask button asks about the first lock, or about being the host when nothing is locked (D-40).
- **Area list** (`HubAreas`, `areaValues`): Host, The party, The TV and Tonight's moments, as C13 rows.
  - Each row has its helper and value: who can skip, the phase, here and away, the behind-the-lyrics look, the
    output.
  - A Sound or TV check that isn't ready replaces its value with a tag, as do screens out of sync.
  - A locked area reads "Locked" and still opens. End the night asks first (H-09), or opens C-24 when it's locked.
  - The split view hides this list; `RoomAreas` is the list there.
- shortcut:
  - The next step and the checklist are H-03 and H-04's (below).
  - Feature a crate waits for H-10, and The box's Server admin row for G-36. That row's label also trips the
    no-"server" rule for guest copy.
  - Crates has no count yet.

### First-run setup and Ready for tonight (H-03, H-04)

`ReadyTonight` puts the next step and the checks between the host card and the area list on `/room`. It stays open
under every lock. `client/room/checks.ts` holds the rules (unit-tested), `check-actions.ts` the requests.

- **Next step before the party** (`NextStep`, `room.started === false`): with a hard check (`HARD_CHECKS`: the TV, Phones can join) not Ready, the one primary
  "Ready for tonight: N to fix" and why guests can't come in; with only soft problems, that and a quiet "Start the
  party anyway"; with none, "Start the party". The primary scrolls to the first problem and focuses its first
  button, as a fresh arrival does (once the snapshot's checks are in; Back and Forward keep the title's focus).
- **Start the party** (`POST /api/room/start`): not optimistic, one request however fast the taps; `409 stale` (it
  was already started) counts as started. Then the toast and Discover. Another phone's start takes this page to
  party-on in place. Joined only, so Lock everything closes none of it (R4B-07); offline it waits. A `410
  room_ended` goes to S-07's `/ended`.
- **Next step once it's on** (H-04): the amber "Ready for tonight: N to fix" scrolls to the first fix and focuses
  it; at 0 it's the "party's on" plate. `toFixOf` leaves out checks skipped for the room and hidden on this phone, so
  the Now bar, the drawer, You and the hub agree.
- **The checks** (C12 rows): the six in the phone's order, never `screens`. Before the party the problems come first
  and the Ready rows fold into "{n} ready". `toView` builds each row from the wire `Check` (H-04 §4): the phone's
  name, the server's line, then Skipped for tonight, the TV dropped, Asked {admin} at {time} (or the box's admin),
  Hidden on your phone and, offline, Last checked. A box check's one fix is Ask {admin}, with its "box's job" line;
  the TV and sound rows link to Screens and Sound.
- **Row actions** (H-04 §6): recheck, the test sound and "Yes, I heard it" wait for the server and show Checking
  meanwhile. Skip for tonight is optimistic with Undo (never a hard check; a box check for the host or an admin).
  Hide on my phone is the device's own list per night (`device.hideCheck` / `showCheck`), with Undo, and sends
  nothing.
- **Offline:** rows go dashed and the server actions wait with the reason; Hide and Show still work. So C-01 passes
  `ownOffline` to the shell and keeps only the host card and the area list in an offline fieldset.
- **Split view:** problems first in a two-column grid, the ready rows in a "N ready" fold, and no amber button (the
  left list says it).
- **The start hold** is on only with the preview flag (docs/SERVER.md › Party lifecycle).
- **Fixtures** (`?state=first`, `first-soft`, `first-ready`; `src/lib/server/dev/fixtures.ts` `firstRun`): the party
  not started, only your own songs waiting and only you here, and the checks the server's own `buildChecks` makes
  from facts where Phones can join and Making new songs are ready or not. `flow/room-first-run-fixture.spec.ts` runs
  reach, quality, Back focus, the reduced-motion arrival and the parity frames on them.

### C-02 Turns

`src/routes/(client)/room/turns/+page.svelte` (ENC-ROOM-402), in `RoomShell` with `control="settings"`: three C13
segmented rows that save on change through `PUT /api/room/settings { patch }`, one field each.

- **Who can skip a song** (`whoCanSkip`: Anyone / Only the singer; the helper follows the value), **Songs per
  guest** (`songsPerGuest`: 3 / 5 / No limit) and **Skip a quiet phone after** (`presenceGraceMinutes`: 2 / 5 /
  10 min). A room still on another value (today's 90) shows it as a fourth option (`client/room/turns.ts`).
- Each change shows Saving…, then ✓ Saved in the helper's place for 2 s, and rolls back with Couldn't save on a
  refusal. Another phone's change moves the pressed option in place (`room.patch { settings }`). C13 keeps a saved
  value shown until the room's own value catches up (the PUT can answer before the patch lands), so a quick next tap
  starts from it; an echo of the same burst doesn't end the hold, anyone else's change does, and after 2.5 s the
  room's value shows again whatever happened (a lost patch, or one merged with a put-back of the old value)
  (`SaveHold`, `probe/settings-row-hold.spec.ts`).
- **Locked** (`capabilities.settings`, which Lock everything includes): the shell's C-24 plate on top and every option
  disabled but readable; the server refuses a forced write `403 locked`. The plate lifts in place when the host
  unlocks. **Offline:** the shell's fieldset disables every option and nothing is sent.
- **Tests:** `probe/room-turns.spec.ts` (with AT-02's quality sweep and AT-09's refused fourth Add) and
  `flow/room-turns-fixture.spec.ts` (AT-06 through the `savefail=1` fixture override). AT-04's parity pairs skip until
  the parity harness opens (client) pages as a joined phone (#2810).

### C-03 Sound and output

`src/routes/(client)/room/sound/+page.svelte` (ENC-ROOM-403), in `RoomShell` with `control="settings"`. The rules are
in `client/room/sound.ts`, unit-tested.

- **Test sound:** the sound check's tag, then one block (`testBlock`): Not checked yet (warn plate, primary Play a
  test sound), Playing (the chime on the {where}), Did you hear it? (Yes, I heard it / No sound, with focus on Yes),
  No sound (error plate, Play the test sound again) or Sound works (ok plate, a secondary Play). Playing and Ask only
  follow a test from this page; another phone's answer moves the block live. `{where}` is the output in a sentence
  (TV speakers, soundbar, box's speaker).
- **Play waits** (`playBlocked`, first reason wins): offline, locked ("The test is open on Ready for tonight.", where
  the same test stays open under any lock), the TV dropped or not paired (the TV check's line), and while a song is on
  ("The test plays between songs."; the server refuses it `429 cooldown` too).
- **Rows** (C13 segmented, saving on change through `PUT /api/room/settings { patch }`): Where sound plays
  (`audioOutput`), Guide voice to start with (Off / Low / High,
  saved as 0 / 0.35 / 1; any stored level shows its nearest step) and Song intro (`songIntro`). No Quality ceiling:
  that's the admin's (A-09).
- **Locked / offline:** as C-02: the C-24 plate and the shell's fieldset turn every control off, the test included.
- **A new output:** changing Where sound plays sends the sound check back to Not checked (C-03 §11, G35; the server's
  `PUT /api/room/settings`), so the room tests the output it uses.

### C-04 TV look: lyrics

`src/routes/(client)/room/tv/lyrics/+page.svelte` (ENC-ROOM-404), in `RoomShell` with `control="settings"`. Each
control saves one field of `tvLyrics` through `PUT /api/room/settings { patch: { tvLyrics: { … } } }` (D-44), and
"Saved · on the TV now" (C-05's `room.behind.savedOnTv`) shows for 2 s after any save.

- **Preview** (`TvPreview`, sticky under the head): the TV's lyric stage drawn from the settings, never from the TV's
  code (AR-06). The singer's chip (who's singing, else you), the line being sung with its sung 55 % in their colour
  (Fill in colour), a dot at the cut (Bouncing dot) or the whole line (Whole line), and 0, 2 or 3 lines around it.
  Sizes are container units, so the words scale with the picture, not with text size. `tv-lyrics.ts` holds the cut
  and the timing's words, unit-tested.
- **How the words light up:** C-05's `PicturePicker` at C-04's picture width, under its own heading. The choice shows
  at once and is held by C13's `SaveHold` until the room's value catches up, so a quick Fill → Bounce → Line never
  flashes Bounce; a refusal puts the room's back with a Couldn't save toast.
- **The words:** four C13 segmented rows (Size, Letters, Letter case, Lines around the one you sing). A new room starts
  at D-44's defaults, Fill in colour, Bigger, Sign, As written, One before, two after (T-04's owner decision, #2558)
  and 0.0 s, which the old `/tv` draws too (#2714).
- **Timing:** C13's stepper in tenths (so ±0.1 never drifts), −1.0 to +1.0 s, its value "+0.3 s" and "Words 0.3 s
  later" under it; each end disables its button.
- **Locked / offline:** as C-02.
- C13's segmented options keep equal widths while they fit and never shrink below their label, so a long option wraps
  the bar at 130 % text instead of overlapping.

### C-07 Night phases

`src/routes/(client)/room/phases/+page.svelte` at `/room/phases` (ENC-ROOM-407), in RoomShell with the `phases`
control, from the hub's "Night phases" row. The time rules are in `client/room/phases.ts`, unit-tested.

- **Right now:** the phase as a neon word in the phase's accent, "Since {time}", and what's next: Peak around its time
  from warm-up, late night around its time from peak, "Late night is the last one", or, with auto off, "stays until
  you pick another".
- **Switch phases:** On their own / When I choose (`PUT /api/room/phase { mode }`), each with its 3 s toast. With auto
  off, the Auto paused plate shows with Turn auto back on.
- **Pick a phase now:** `PhasePicker` (`client/room/PhasePicker.svelte`, the PicturePicker pattern): Warm-up, Peak and
  Late night as `aria-pressed` buttons. A pick is `PUT { phase, mode: 'manual' }` (D-22), pressed at once and held
  until the room has it, live or waiting for the song's end (`phasePending.to`); a pick of the phase already on with
  auto off sends nothing. Its toast is the phase's voice ("The lights change: Come on in" / "Encore!" / "One more?")
  with the TV line and Undo, which puts the phase back and then auto when it was on (two PUTs: a pick is always
  manual).
- **Times:** Peak from (19:00–02:00) and Late night from (an hour after peak to 03:00), C13 steppers in half-hours
  saving `phasePeakAt` / `phaseLateAt` (minutes after midnight, past 1440 after it). Raising peak past late night's
  hour pushes late night along in the same PUT.
- **Locked / offline:** the shell's C-24 plate and disabled fieldset, as C-02.

### C-05 Behind the lyrics

`src/routes/(client)/room/tv/behind/+page.svelte` at `/room/tv/behind` (ENC-ROOM-405), in RoomShell with the
`settings` control, from the hub's "Behind the lyrics" row.

- **The pictures:** `PicturePicker` (`src/lib/client/room/PicturePicker.svelte`, 02 §7.0, shared with C-04): stacked
  `aria-pressed` buttons, each a 16:9 picture the page draws (a snippet) beside its name and helper; the pressed one
  has the tube border, the raised surface and a ✓ before its name. The text drops under the picture when the row
  can't fit both (320). Song colours, One colour and Visualizer save `tvBehind` (D-44) on tap: shown at once, kept
  until the room's own settings move (its `room.patch` can land after the PUT's answer), and "Saved · on the TV now"
  for 2 s. A failure puts the room's back with "Couldn't save" and Try again under the group; `403 locked` is a toast.
- **Dim at late night:** a C13 toggle row saving `tvDimLate`, rolled back with the row's own error on a refusal.
- **The pulse:** at peak, the pressed Song colours picture pulses on the beat (an opacity loop on a pseudo-element,
  DS-24), the page's one loop; never with reduced motion (the phone's or the OS's), at another phase or while hidden.
- **Locked / offline:** the shell's C-24 plate and disabled fieldset, as C-02.
- shortcut: the old phone's `/settings/behind` stays until the switch PR (DL-BLD-58).

### C-13 Crate editor

`src/routes/(client)/room/crates/[crateId]/` (ENC-ROOM-413), drawn by `client/room/CrateEditor.svelte` in `RoomShell`
with the `crates` control and Back to `/room/crates`. The page's server load reads the crate through its own API, as
G-08's does, so an unknown crate is the page's 404 (S-03). `client/room/crate.ts` holds the rows, the ready count and
the name rule, unit-tested.

- **Name:** a `maxlength 24` field that saves on change (blur or Enter) through `PATCH /api/room/crates/{id}`, trimmed;
  empty, too long or unchanged goes back to the name and sends nothing. "Saved" under it for 2 s; the title follows.
- **Fewer than 3 ready** (`readyCount`, items whose song isn't `cant`): the warn plate, and Feature it waits with
  "Needs 3 ready songs".
- **Add songs:** the one primary; it opens C-14's sheet at `/room/crates/{id}/add`.
- **Songs:** C6 rows (`context: 'crate'`), one per item with its song, numbered, with ≤ 1 tag (can't / prep / on hold).
  Move by grip, keyboard or ⋯, remove by swipe or ⋯: each shows at once (the playlist's `applyOp`), takes the server's
  order after, rolls back on a refusal, and toasts with Undo, which spends the op's token (D-42). Songs the library
  dropped have no row, and the page says how many on arrival.
- **Show it:** Feature it (H-10's `featureCrate`: its toast, Undo and TV line; waits on a hidden crate or one under 3
  ready), Hide from guests and Feature by itself at (C13 rows, `PATCH { hidden }` / `{ phase }`).
- **Delete crate:** a confirm (no history entry), then `DELETE`, and C-12 takes the page's place, so Back never
  returns to it; its toast's Undo restores the crate (`POST …/restore`) and the TV line names who did it.
- **Live:** another phone's edit refetches on `cratesRev`, unless an op of ours is on its way; Feature it follows
  `featuredCrateId`.
- **Locked / offline:** the C-24 plate and the shell's fieldset, and C6 drops its grips, ⋯ and swipe.

### C-06 TV look: on screen

`src/routes/(client)/room/tv/screen/+page.svelte` at `/room/tv/screen` (ENC-ROOM-406), in RoomShell with the
`settings` control, from the hub's "On screen" row.

- **The preview:** C-04's `TvPreview` (`src/lib/client/room/TvPreview.svelte`, 02 §7.0), sticky over the rows, at size
  Big with the one line (C-06 §3) and the singer's chip (you when nothing plays). The page draws what the rows choose
  in its `overlay` (new, `aria-hidden` like the picture): the Next pill (the next singer, else you), the cheers pill
  ("0 cheers"), the QR pill with the code, the code alone when Join QR is Off and Room code on, and the progress bar
  in the singer's colour. Pills are `rem`, so at 320 × 130 % they stay inside the figure (tested).
- **The rows:** Progress bar, Who sings next (Near the end / Always / Off) and Cheers on the TV; Join QR (Between
  songs / Always / Off) and Room code. Each saves its one field as `PUT { patch: { tvOnScreen: { field } } }` (D-44's
  group merges shallowly). The preview follows a change at once through one `SaveHold` per field, held as its row's
  is: until the room's value catches up, anyone else changes it, or `HOLD_MS` runs out. A refusal rolls the row back
  with its own error, and the preview with it.
- **Locked / offline:** the shell's C-24 plate and disabled fieldset, as C-02.
- shortcut: the old phone's TV rows on `/settings` stay until the switch PR (DL-BLD-58).

### C-09 Add a screen

`AddScreenSheet` (`src/lib/client/room/`) is a C9 sheet with a C14 tile. It shows the code another TV or tablet
scans to join the room's screens, then waits for one to do so. `PartyAddScreen`, in the (client) layout, opens it while
the shallow entry says `sheet: 'add-screen'`. C-08's Add a screen opens it at the shallow `/room/screens/add`
(`openAddScreen`); a cold load of that URL (`screens/add/+page.svelte`, which wins over `[screenId]`) renders Screens
with it open on the load's own entry. Over Screens, closing it and its Screens link both return to Screens
(`closeSheetTo`), so Back never reopens it. The pure rules are `add-screen.ts`, unit-tested.

- **The invite** comes from D-41's `POST /api/room/screens/invite` once online. It's fetched again as it expires, and the
  old code stays up until the new one lands. The address under the code is the invite's URL without its scheme
  (#1791). Copy link copies the URL and reads "Link copied" for 2 s.
- **A screen joins:** any screen in `room.screens` that wasn't there when the sheet opened, whoever's code it scanned,
  turns the plate green: "Added" and "{name} is on" (or "The new screen is on"), then "Choose what it shows in
  Screens.", where "Screens" is a link to C-08 that takes the sheet's place. A removed screen never counts.
- **The box problem:** with D-13's `join` check not ready, the plate dims, and the check's sentence and Ask {admin}
  (D-14) show under it.
- **Other states:** a failed invite shows Couldn't save with Try again, and offline adds the reconnecting line.
- **Locked `screens`:** the sheet doesn't show; it hands over to C-24 (C-08's own button opens C-24 directly).
- shortcut: the parity project's app side skips every `(client)` pair until its harness joins a phone, so C-09-AT-04
  is compared from the probe's frames.

### C-08 Screens

`src/lib/client/room/ScreensPage.svelte` at `/room/screens` (ENC-ROOM-408), in RoomShell with the `screens` control,
from the hub's "Screens" row. It reads D-41's `room.screens`, live by `room.patch`; phones no longer poll.

- **The cards:** one per screen, the main TV first, then in the order they joined: a C13 navigate row (the TV's icon
  and Main tag, else the QR icon), "Shows: …", and the status `Tag` with its icon (`client/room/screens.ts`,
  unit-tested). A screen not named yet is "Screen {n}" by its place. The server keeps `main` on the room's TV while
  no screen holds the seat (`screensNow` in `ws/tv.ts`), so a dropped TV keeps its card.
- **Fix strips:** the TV dropped (its row, or `tv.status`): Reconnecting and **Reload the TV** (`POST …/reload`,
  "Reloading the TV…", then "The TV is back." once `tv.status` is ok). The `tv` check not ready: Not connected and
  **Pair the TV**, which runs the check's own fix as Ready for tonight does. Another screen behind: Out of sync and
  **Fix** (`POST …/resync`); Syncing… while it runs, and a second press can't happen (the strip is gone).
- **One screen:** a card opens its sheet at the shallow `/room/screens/{id}` (`openScreenSheet`), and Back closes
  it. A cold load of that URL (`[screenId]/+page.svelte`) opens it on its own entry; an id not in the list is "That
  screen was removed". Name (24 characters; Enter or Save name saves, trims and closes; empty sends nothing), What it
  shows (saves on change; the TV's row only says Everything, as D-41 refuses another layout for the seat), then the
  TV's note or **Remove this screen**.
- **Remove and Let it back in:** Remove closes the sheet, moves the screen to "Taken out tonight" at once and toasts
  with Undo (the screen restore, D-41) and the TV line; Let it back in waits for `…/restore`.
- **Optimistic edits:** a name, a layout or a remove shows at once; after the answer it holds until the room's
  screens next change, at most SaveHold's `HOLD_MS`. A failure rolls back with "Couldn't save · Try again"; `403` is the locked toast.
- **Locked / offline:** the C-24 plate; RoomShell's `ownLocked` leaves the fieldset on, so a card or Add a screen
  opens the C-24 sheet and Fix, Reload and Let it back in are off. A cold load of `/room/screens/{id}` while locked
  opens the C-24 sheet instead of the screen's. Offline, the fieldset and the sheet's controls are off, nothing is
  queued.
- **Add a screen** opens C-09's sheet (`openAddScreen`). The old `/settings/screens` stays until the switch PR
  (DL-BLD-58).

### C-12 Crates

`src/routes/(client)/room/crates/+page.svelte` at `/room/crates` (ENC-ROOM-412), in RoomShell with the `crates`
control, from the hub's "Crates" row. The caption, order and starter rules are in `client/room/crates.ts`,
unit-tested.

- **Tiles:** every crate as a C4 `BrowseTile` (`GET /api/room/crates?all=1`, D-42: hidden and under-3-ready too), the
  featured one first with the star, then the server's order. The caption is "{n} songs" plus one of "· Featured",
  "· Hidden" or "· Guests can't see it yet" (under 3 ready). The colour rotates cheer, primary, add, late. The room's
  `featuredCrateId` re-sorts in place; a new `cratesRev` fetches the list again, never under our own create.
- **Empty:** "Start from a starter" with a chip per `GET /api/room/crates/suggestions` name (else Duets, Warm-up,
  Belters, Last call).
- **New crate / a chip:** `POST /api/room/crates { name }` (the chip's name, or "New crate"), then the toast and a push
  to C-13. Every create button is off while one is in flight, so a double tap sends one POST.
- **Loading:** S-04's tile skeletons after 300 ms; a failed list is one line with Try again.
- **Locked / offline:** the shell's C-24 plate and disabled fieldset: New crate and the chips are off, the tiles stay
  links.
- Reduced motion: `BrowseTile` drops its press squeeze and transition, under the OS setting or G-35's.
- shortcut: C-13 (`/room/crates/[id]`) is its own task, so a tile and a create open a page that lands with it, and
  §6's focus on the tile coming back from it is untested until then.

### The line (G-20)

The drawer's line part is `PartyLine` (`src/lib/client/drawer/`). It draws C6 `LineRow`s inside `TheLine`, which
holds the heading, the lock note, the toggle and the notes. The pure parts are `line.ts`, unit-tested (ENC-LINE-120).

- **Everyone** lists the waiting turns (`place` set) and numbers them by position. **Mine** lists your own turns,
  the later-round and stepped-out ones too. Only your next song is numbered; the others say when they go ("Next
  round · about 25 min"). The toggle is `layout.lineView` and adds no history entry. `/line?view=mine` opens at
  Mine.
- **Titles** wrap in full in every C6 row, never cut off with "…" (C-ROW-08, the prototype's R4A-19), so a long
  title makes its row taller, at 320 × 130 % too.
- **Moves and removals** are `line.move` (an index into the waiting turns), `line.move-mine` and `line.remove`,
  through the ops queue. A move or removal shows at once and rolls back on a reject; the ack's token is the toast's
  Undo. Get back in is `line.step-in`.
- **Who may do what** is `canFor` (H-06 §4), from `me.capabilities`:
  - Your own song can always come out.
  - A locked line leaves others' rows with no grip or swipe and shows "{host}'s line" in the heading.
  - Someone else's On deck row (`heldEntryId`, proposal 14) has no grip.
  - By pointer (C-ROW-05, ENC-WIDE-006): the swipe is touch only, so a mouse drag never swipes. Wide with a fine
    pointer and no touch, the grip waits at opacity 0 for hover or keyboard focus in its row (its 44 px box kept);
    ⋯ is always there. The keyboard hide rule (NowBar) applies only on a coarse pointer or the phone layout.
  - Offline nothing reorders, and only your own removal is kept on the phone. The line says "Reconnecting…
    Changes wait until you're back." under its heading only while the song card is compact (C-DRW-05,
    `layout.cardCompact`): the full card says it itself, so the two never show together.
- **After a removal** focus moves to the next row's ⋯, else the previous row's, else the line's heading (§6).
- **The first-open peek** (R3-09) is C6's: once per device on a touch screen, 400 ms after your own row shows, it
  slides 44 px open, holds 520 ms and closes; never with reduced motion or while a swipe is under way.
- shortcut: the wide panel is phase 5.

### Room controls in the line (H-06)

On someone else's row in Everyone, ⋯ has H-07's **Play next** (`line.play-next`) beside Remove from the line, as `canFor`
allows. Play next lands first among the waiting turns, or right behind someone else's On deck turn, which keeps its
spot (proposal 14): the phone predicts the slot the server picks (#2675), and the toast then says "{title} plays after
{name}." instead of "plays next".

- **What the TV says:** a move, removal or Play next of someone else's song carries the TV's sentence as the toast's
  second line ("On the TV: Sam moved Xi's song up", `notice.line`). Your own song tells no one (D-04), so its toast has
  none. The song's owner hears it on their own phone (`ownerToastOf`, D-38).
- **A turn picking another song** (`status: 'picking'`) yields its place: "Picking another song" under its names, no
  grip and no Play next; Remove still works (D-11).
- shortcut: the `?at=` / `?state=` matrix (H-06-AT-01, 02, 04, 05, 08) lands with the fixture-backed probes.

### Row menu (H-07)

Someone else's ⋯ in Everyone is Play next · Remove from the line, then, under a divider, **Remove {name} from the
room…** when `people` is open to you (`canFor`'s `removePerson`). The divider sits only between groups, so a lone person
item (the line locked, people open) has none above it.

- **The confirm** is S-06's `Confirm` with no history entry (AR-34), loaded on the tap (AR-08). Remove posts
  `/api/room/people/{singerId}/remove`; their songs leave the line at once and come back on a refusal. A `locked`
  refusal opens C-24 for `people`; one already gone just closes the confirm.
- **The toast** is "Removed Xi from the room", with "On the TV: Sam removed Xi" (`notice.person`) and Undo, which posts
  `/restore` with the token for its 5 s (D-24). The removed phone lands on S-08 (AR-30).
- **The row sheet** (`RowSheet`, loaded when it opens) is the deep link `/line?row=<turnId>`: the drawer at The line
  on that entry, as `/line`, and the sheet over it on an entry of its own (`openRowSheetCold`), so Back closes the sheet
  and leaves the drawer (AT-03). It shows the song, its singers and place, then Play next, Remove from line and Remove
  {name} from the room as `canFor` allows; each runs as the menu's and closes the sheet. Locked person removal is a
  "Locked" button to C-24, and someone else's row with the line locked opens C-24 instead. Your own row says so and
  has no person button. A turn no longer waiting (once the room has loaded) is "That song has left the line" with
  Back to the line (AT-11). Rows carry their turn id as `data-line-row`.
- shortcut: no person item offline or on your own row; the sheet opens only from the deep link.

### My pick: more (G-21)

Mine's ⋯ menu is C6's `RowMenu`, with `PartyLine`'s own items between Move down and Remove (`onmenu`, plain
`RowMenuItem`s, so they close the menu and give focus back like the rest). Escape closes only the menu.

- **Swap for another song** (and the failed row's Swap) calls `startSwap` (`src/lib/client/songs/swap.svelte.ts`).
  The drawer's entry gives way to Discover, which is in swap mode: a client state, not a route. Discover shows the
  plate with Cancel. While it lasts, `AddSong`'s Add and the song sheet's Swap it in ("Takes the place of …") send
  `line.swap` and open the drawer at The line. The ack's token is the toast's Undo. A refusal keeps swap mode, and
  leaving Discover or opening the drawer ends it with no op.
- **Let others go first** is on your next song in the line only: `line.let-others-first`, and the toast says your new
  place. With nobody else behind you (`someoneBehind`, `line.ts`) it says so and sends nothing.
- **Save to playlist** opens G-15's sheet for that song (`openSaveSheet`, a shallow `/save/{mediaId}` entry over the
  line), so Back reopens the drawer at Mine.
- **Surprise song** / **Not a surprise** (#1463, a conductor ruling at G-05's switch, which deleted the old Sing tab's
  gift key): `turn.surprise`, hiding the song from the room and the TV until it starts. The turn carries `surprise`
  on its singer's own view only, so the label says which way the tap goes. Set on a turn, so the room sees the song
  between the Add and the tap.
- **Offline**, Move, Swap, Surprise song and Let others go first stay in the menu, disabled. Remove and Save to playlist still work,
  kept on the phone (your playlist edits queue). The menu has no offline note of its own: the song card or the line
  already says "Reconnecting…".
- shortcut: Everyone shows only C6's own items on your row (H-07).

### Phase prompt (H-08)

A minute before the night's phase changes on its own, the one phone the server asks (D-22: the host, else whoever
turned Auto on) gets a toast: "Late night in 1 min · changes between songs" with **Not yet**, held for the whole minute
(`durationMs`). `usePhasePrompt` (`src/lib/client/room/phase-prompt.svelte.ts`), called by EncShell, shows it on every
screen but `/join`, `/ended` and `/removed`; the socket's `event phase.prompt` brings it (session.ts), and a reload
rebuilds it from `me.phasePrompt` (AR-04). No route and no history entry. Only in Auto: a phase picked by hand and held
for the song's end is `pending` too, for its picker, and is not this prompt.

- **Not yet** posts `/api/room/phase/pending/not-yet`: "Staying put for 20 min". A `locked` refusal opens C-24 for
  `phases`; offline it sends nothing and says so, and the server switches on time.
- **The switch** (`room.patch {phase}` to the asked phase, still Auto) gives the asked phone "It's late night now." with
  Undo, a `phase` Undo that `PUT`s the phase it left and then Auto again, as C-07's Undo does. Everyone else only sees
  the colours change (AR-40).
- **Settled elsewhere** (another phone of yours, a new host, a phase picked on C-07): the prompt closes once the room's
  `phasePending` clears, its phase moves or it leaves Auto; `toast.action` returns its id for that.
- shortcut: the prompt's first words are not bold (the toast takes one plain string); no "Too late to undo" for a
  phase, as `PUT /api/room/phase` has no expiry and the Undo lasts the toast's 5 s.

### Discover (G-05)

`src/lib/client/discover/Discover.svelte`, home at `/` (ENC-DISC-105, switched by ENC-DISC-090). The pure parts are
`discover.ts`. A cold `/song/[mediaId]`, `/save/[mediaId]` or `/duet/[mediaId]` draws Discover with that sheet open
over it, on the load's own entry (AR-32).

- **The lists stream.** `+page.server.ts` returns one promise for the shelves (D-10), the crates (D-09) and your
  playlists (D-08), each fetched from its own API through `fetch`, so the page, the pill and the tabs draw at once and
  S-04's `Loading` holds the shelf skeletons until the lists arrive. A list that fails is null; failed shelves show
  the error line and Try again (`invalidateAll`).
- **`?state=loading`** holds that promise open (`heldUnlessFixture`, `fixture-fault.ts`): the fixture door marks the
  request, and every later GET while that room is served, so the skeleton and the 5 s slow line show. Only a fixture
  build marks anything.
- **Shelves render in the server's order**; the `crates` and `your-playlists` markers carry no songs and their rails
  come from the other two lists. A shelf's title and caption are its `shelf.<id>` copy.
- **The lead crate** (`featured-crate`, matched to its crate by name) shows once: its See all opens `/crates/{id}`,
  and "More crates" leaves it out, dropping the row when nothing is left (the default on a pending design answer).
- **Add** is one `line.add` through the ops queue with a client-minted `turnId`: the tick at once, then a toast that
  names your place ("Added Valerie. You're 3rd, about 10 min."), the prep sentence, or "Added … to your songs", with
  Undo removing that turn. Tapping a song that's already yours says "Already in your songs" and sends nothing.
  Offline, the Add waits on the phone and goes once on reconnect.
- **Surprise me** sits in the heading row once the lists say enough songs qualify (D-36's 404 hides it), and opens
  G-11's sheet.
- **Refetch:** a `room.patch` that moves the phase or the featured crate re-runs the load (`depends`, `DISCOVER_LISTS`),
  so the lead crate swaps. The shelves stay on screen until the new lists arrive, so the page never blanks or jumps.
  The load sends no `?phase=`: the server reads the room's phase, the one the page shows.
- **The first-timer card** (no playlists, no last night) is the heart and "Keep songs you love", with no instruction
  line: the owner's less-text default while the design answer is pending.
- **320 and 130 % fold the same:** the name leaves the heading, the status line and the shelves' caption tags go,
  your chip keeps its initial, and Surprise me is icon-only. 130 % sets the heading at `phone.label`, and at 320 with
  130 % the last-call line drops " tonight".
- shortcut: no song sheet (G-10), crate menu (H-10) or turn-swap plate (G-25); See all and the
  crate tiles link to G-07 and G-08's routes; playlist cards show the name and count until G-12's card; the wide
  layout is phase 5.
- **Add is shared.** `src/lib/client/songs/add.svelte.ts` (`AddSong`) holds the tick, the toast and the duplicate
  line, so Discover and Search add a song the same way.

### Search (G-06)

`src/lib/client/search/Search.svelte` at `/search` (ENC-DISC-106), behind the preview gate like the rest of
`(client)`. The queries are `query.svelte.ts` (`SearchRun`), unit-tested on their own.

- **One endpoint, two parts (D-36).** Each settled query (the field's 150 ms) asks for the library part and, from 3
  characters, the online part. The library rows never wait for the online part. A newer query aborts the older one.
  An empty query asks for your recent and tonight's searches, drawn as chips. A query feeds those chips only once
  the person settles on it: it found something and stayed for 2 s, or they added a result. That sends one
  `log=1` request; the requests typing sends are never logged (#2498).
- **The URL keeps the query without adding history.** Each settled query is written to `?q=` with `replaceState`, so
  typing adds no entries, Back leaves Search, and Forward brings the query back.
- **Focus starts in the field.** On a phone this brings the keyboard up, so the Now bar and the tabs start hidden on
  this page (C-NOW-03). Escape in an empty field goes back. Back goes to Discover when the page was opened cold.
- **Offline**, the online group shows S-01's plate and the library rows stay. A new query shows the last answer kept
  for that query, if there is one. Back online, the query runs again.
- The no-match card offers one chip per crate the guest can open. A failed library part shows the error line and
  Try again.
- shortcut: no song sheet (G-10) or banned-song popup (D-49); the crate chips link to G-08's route; the
  fixture-backed cases (`?at=`, `?state=`) come with the fixture probes; the wide layout is phase 5.

### See all (G-07)

`src/lib/client/discover/SeeAll.svelte` at `/browse/[shelf]` (`room`, `tonight`, `last`, `ready`), behind the same
preview guard (ENC-DISC-107). The pure parts are `see-all.ts`.

- **The load** awaits the layout's gate, maps the slug to its shelf (anything else is S-03), drops an `f` other than
  `ready` with a redirect before any request (AT-14), and streams the first page (D-10) under S-04's `Loading`.
- **The chips** count the full list (`total`, `readyCount`), never the loaded rows. A chip replaces the URL entry
  (`goto` with `replaceState`), so one Back after it still leaves the screen.
- **Paging:** a sentinel near the end asks for the next page with the response's `next` cursor; pages are joined by
  song id, so no row shows twice (AR-13). A `song.upsert` re-renders its row: the list holds its songs in the store.
- **Add** is G-05's. Back goes to the entry before when the app made it, else to Discover in place.
- Back with no in-app entry lands on Discover. shortcut: the tablet and wide layouts are phase 5.

### Crate (G-08)

`src/lib/client/crate/Crate.svelte` at `/crates/[crateId]` (ENC-DISC-108); the pure parts are `crate.ts`.

- **The load awaits the crate** (D-09) after `parent()`, so a crate a guest may not see (hidden, or under 3 ready)
  answers its API's 404 as the page's own status and renders S-03. Any other failure is the error line with Try
  again. A fixture room's `?state=loading` holds it (`fixtureHolds`) for S-04's skeleton rows.
- **The by line** is the maker's chip and "made this crate for tonight", or "Made for tonight" with no maker. Edit
  crate is the page's one room control (`crates`): a link to C-13, a button with a lock that names the host when
  locked (never hidden), or disabled with "Reconnecting…" beside it offline.
- **The rest is G-07's:** the top row, the chips (counted over the crate, replacing the URL entry), the rows and their
  tags (`see-all.ts`), the live row state and Back. The page asks again when it is shown after a minute away (crate
  edits aren't pushed). Add is G-05's.
- shortcut: a row's body opens G-10 once it exists; the tablet and wide layouts are phase 5.

### All crates (G-09)

`src/lib/client/discover/AllCrates.svelte` at `/crates`, behind the same preview guard (ENC-DISC-109), reached from
See all on Discover's crate group. The pure parts are `all-crates.ts`.

- **The load** awaits the layout's gate and streams `GET /api/room/crates` (guests: visible with 3+ ready) under
  S-04's `Loading` (4 skeleton tiles).
- **Order:** the featured crate first, then the room's phase crate, then the server's order. The room's
  `featuredCrateId` and `phase` reorder the tiles in place; there is no crate-list delta (D-09), so the list is
  fetched again when the page comes back into view a minute or more after its last fetch.
- **Sub line:** the one maker's first name when one person made every crate, else "Hand-picked for tonight."
- **A tile** pushes G-08 (`/crates/[crateId]`); Back from it returns here.
- Back with no in-app entry lands on Discover. shortcut: the tablet and wide layouts are phase 5.

### Feature a crate (H-10)

One crate at a time leads every phone's Discover and feeds the TV. `featureCrate` (`src/lib/client/crate/feature.ts`)
sets `room.featuredCrateId` at once (AR-22), `PUT`s `/api/room/featured-crate`, and rolls back on a refusal: `locked`
opens C-24 for `crates`, `not_found` says "That crate is gone.", `bad_request` "Needs 3 ready songs", the rest
Couldn't save. Its toast ("Featured Belters. On every phone now, and on the TV." or "Stopped featuring.") has the TV's
line (`notice.crate`) and an Undo that puts the crate before back.

- **The sheet** (`FeatureCrateSheet`, from C-01's Tonight's moments › Feature a crate, a shallow entry on `/room`,
  loaded when it opens) reads `GET /api/room/crates?for=feature` on each open: tiles in the room's order, the featured
  one pressed, one under 3 ready songs disabled. A tile features its crate and the sheet stays; Stop featuring clears
  it. With crates locked, the row reads Locked and opens C-24 instead. Offline the tiles and Stop featuring are disabled.
- **Discover's ⋯** on the lead crate shelf (after See all; the menu under its heading and tag, through C3's `panel`)
  and on the More crates row: `ShelfMenu` (`src/lib/client/discover/ShelfMenu.svelte`) on C6's `RowMenu`, one item per
  crate shown. The featured one is "Stop featuring {name}"; with crates locked an item shows the lock and opens C-24;
  else "Feature {name} on every phone", disabled under 3 ready songs and offline. A crate under 3 says "Needs 3 ready
  songs" on a second line inside its item (`RowMenuItem.reason`); offline, every item is off and the menu says
  "Changes wait until you're back." once at its foot (`RowMenu`'s `foot`; `shelf-menu.ts`, #2782). Discover refetches
  on the change, so the crate leads it. Esc or a choice gives focus back to ⋯; nothing adds a history entry.
- shortcut: no Edit crates / Make a crate until C-12's `/room/crates`; offline items are disabled without a reason line.

### Surprise me (G-11)

`src/lib/client/surprise/SurpriseSheet.svelte`, C9's sheet over Discover at the shallow `/surprise` (ENC-DISC-111);
the pure parts are `surprise.ts`, the card is the local `SurpriseCard.svelte`.

- **Opening:** Discover's Surprise me loads the sheet's module and pushes `/surprise` (`lazySheet`, AR-08, AR-32); Back,
  ×, the scrim or Escape close it. A cold load of `/surprise` renders Discover (its own load) and opens the sheet in
  place (`openSheetCold`), so closing it replaces the entry with Discover.
- **The pick** is D-36's (`GET /api/room/surprise?not=`); its 404 is the empty line, anything else the error line with
  Try again. Another asks again, never for the song showing, and a newer ask aborts an older one. Offline, Another
  picks from Discover's cached Ready tonight shelf under the same rules (`pickOffline`).
- **Add** stays in the sheet (`songAdder`, `discover/add.svelte.ts`); once the song is yours (or on stage as yours)
  the footer is "Added · see the line", which hands the sheet's entry to the drawer at The line (`sheetToDrawer`).
- The card opens G-10's sheet in the surprise's place (one Back still returns to Discover).
- shortcut: G-11 moves onto the shared `AddSong` in a follow-up; the wide dialog polish is phase 5.

### Song sheet (G-10)

`src/lib/client/song/SongSheet.svelte` (ENC-SONG-110, part 1); the pure parts are `song.ts`.

- **Opening:** a song card's body anywhere in `(client)` (Discover, Search, See all, a crate, Surprise me's card) calls
  `openSongSheet(id)`, a shallow `/song/{id}` entry with `page.state.song` (AR-32); the `(client)` layout mounts the
  sheet, loading its module the first time (AR-08). An alternative inside it, and the Surprise me card, replace the
  open sheet's entry, so one Back returns to the page beneath.
- **The song** is the detail's (`GET /api/songs/{id}`, D-36: saved-in, alternatives) with the store's live state over
  it (`party.hold`): a song that fails tonight turns into its can't-make view in place. A failed read shows the error
  line and Try again.
- **The footer:** the place line, then one primary (`primaryOf`): Add (the sheet closes, the toast follows); See it in
  the line for your own pick (the sheet's entry becomes the drawer at The line); at last call with a turn already,
  Add anyway; for a song the box can't make, a disabled Can't add tonight with its reason, and the plate with 3 ready
  alternatives above. The place line (`placeLine`) is your pick's server place and eta, else a preview from the
  shared `etaOf` (AR-12a).
- **Report a lyrics problem** (`ReportSheet.svelte`, `report.ts`, D-29) takes the sheet's entry at
  `/song/{id}/report` (`swapSheet`), so Done or Back returns to the page beneath. A radio group (one tab stop, arrows
  move and pick), a note of 140 at most, and Send, which waits for a reason. `version` goes as `wrong-song`, an empty
  note is left out, and `409 duplicate` reads as sent. Offline, or any failure, shows "Couldn't send" with the note
  kept and Try again; a report never waits on the phone. Not offered for a song the box can't make.
- shortcut: Save to playlist (G-15), Sing together (G-28) and G-25's turn swap come with their screens; the preview counts no intro card (the phone has no intro length); the wide dialog
  polish is phase 5.

### Sing together (G-28)

`src/lib/client/duet/` (ENC-DUET-128): `DuetSheet.svelte` (Who with) and `DuetInviteSheet.svelte` (the answer) on
C9's `ResponsiveSheet`, the pick row `WhoRow.svelte`, the rules in `duet.ts` (unit-tested) and the asker's toasts in
`duet-toasts.svelte.ts`.

- **Opening:** the Song sheet's Sing together (none in swap mode or for a song the box can't make) takes its entry at
  `/duet/{id}` (`openDuetSheet`), so Back returns to the page beneath. The drawer's invite banner, on top of The line
  when an invite waits on you, takes the drawer's entry at `/duet/{id}?invite={turnId}` (`openInviteSheet`). A cold
  `/duet/…` renders Discover with the sheet over it (AR-32); a song neither the fixture room nor the song API knows
  is S-03. Discover holds its lists' refetch (a phase or featured-crate change) while a sheet or the drawer is up,
  and runs it once they close, since `invalidate` drops `page.state` and would lose an unsent pick.
- **Who with:** the open call, then everyone here but you and whoever is singing (`whoOf`), as one radio group: one
  tab stop, arrows move, Space or a tap picks, a second tap clears. The footer shows only once something is picked:
  Send invite to {name} or Post it as open adds the song with that ask in one `line.add` (D-04, D-07), closes, and
  toasts on the ack. A song already yours says so and sends nothing.
- **The answer:** who asks, the song, "{name}'s turn: {ord}, in about {min} min."; Sing it with {name} is
  `duet.accept` (loading until the server answers; a refusal is "That invite ran out."), Not this time is
  `duet.decline`. An invite that is gone, run out (the sheet ticks at its expiry) or answered elsewhere is No invites.
- **Not this time is held on the phone** while its toast shows, and Undo keeps it unsent; only then does
  `duet.decline` go. The server ends an invite on its decline, so a `duet.accept` after it can't bring it back.
- **The asker's phone:** an accepted invite or a claimed open call toasts from your own turn's change; a decline, an
  expiry or the invitee leaving come as `notice.duetDeclined`, toasted with Ask someone else (it takes the solo pick
  out and opens Who with again). Mine's row says "Waiting for {name} to answer" while the invite is open.
- **Offline**, Send, Post, Sing it with and Not this time are disabled with "Changes wait until you're back." (not
  queued, AR-23).
- **Dev fixtures:** Theo's room (`?at=theo`) has Islands in the Stream, for `/duet/islands`. `?state=invite` adds
  Priya's ask (turn `t-priya`, right after your next turn, about 12 min, running out in 2 minutes), answered at
  `/duet/islands?invite=t-priya`. `flow/sing-together-fixture.spec.ts` checks both.
- shortcut: the parity project's app side skips every `(client)` pair until its harness joins a phone, so G-28-AT-04
  is compared from that spec's frames; the tablet and wide layouts are phase 5.

### C-10 People

`src/routes/(client)/room/people/+page.svelte` at `/room/people` (ENC-ROOM-410), in RoomShell with the `people`
control, from the hub's "People in the room" row. It reads D-20's people from the store, live by `person.upsert` /
`person.remove` and keyed by id, so a person going away moves between groups and no other row re-renders.

- **Groups** (`client/room/people.ts`, unit-tested): Here (n), you first, then by `joinedAt`; Away (n), by
  `awaySince`, with "Their songs wait.", only when someone is away. Someone neither here nor away has gone and isn't listed.
- **Rows:** a C13 navigate row to `/room/people/{id}` (C-11) whose `leading` is the C7 chip: slot colour and name,
  "Sam (you)" for you, Host on the host's. The row's own label is empty, so the chip is its name and the name is read
  once. An away row's chip is plain too, as the prototype's: its helper already says "Away". The helper is "Here since 20:41", "You" / "You · the host" or "Away · phone quiet 12 min", then the songs
  tonight; the quiet minutes move on once a minute.
- **No intro** (owner's less-text rule over the prototype, a known parity diff; the spec follow-up is in
  EncoreUI-Assets).
- **Only you:** the empty card ("Guests appear here as they join.") with **Show the join code**.
- **Locked / offline:** nothing here writes, so under the C-24 plate or offline the rows stay links (C-11 is
  read-only then).
- **Back from C-11** focuses the row of the person opened, after the shell's h1.
- **Forward** to the page of someone no longer in the room stays here (C-11 §6, QA-11).
- **Show the join code** opens C-09's sheet over this page (`openAddScreen`); closing it is Back to People.
- shortcut: the old `/settings/people` stays until the switch PR (DL-BLD-58).

### C-11 Person

`src/routes/(client)/room/people/[personId]/+page.svelte` at `/room/people/{id}` (ENC-ROOM-411), a page (OPEN-2A-H18's
default) in RoomShell with the `people` control and Back to C-10. It reads the person from D-20's people in the store.

- **Guard:** the server load 404s (S-03) an id that is neither here nor away in the room, or not in a fixture room's
  people (`fixture-people.ts`).
- **Head:** the C7 chip, large, pulled up under Back (not in the split view, which has no Back).
- **About:** Tonight ("Here since 21:10", "Away 12 min", or yours: "Hosting" / "Here"; `tonightOf` in
  `client/room/people.ts`, unit-tested) and Songs tonight.
- **Actions** (anyone else): the host's **Make host** sends the D-02 invite, toasts as C-23's Hand over does and goes
  to `/room/host`; disabled with "An invite is waiting for an answer" while one is out, or offline. **Remove from the
  room** is a danger row with no helper and no footnote (the owner's less-text rule over the prototype: a known parity
  diff), since S-06's confirm says once what happens to them; then
  D-24's remove, optimistic (the person and their turns leave the store at
  once, back on a refusal), then the toast with Undo and the TV's notice. It leaves for C-10 with `history.back()` when
  C-10 is the page before, else by replacing this entry, so Back never finds the removed person. A `not_found` /
  `stale` (already gone) toasts "That person has left the room." and goes to C-10; `locked` is the confirm's C-24.
- **You:** the chip reads "Sam (you)". Your own page has no Actions; the You group holds C-01 §4's Host row, one row
  as on the hub (`hostRowOf`): Take host with its one-line hint, Host controls, or "{Name} is the host". Host controls
  opens `/room/host`; the other two open C-22 over the page.
- **Live:** someone removed elsewhere while the page is open sends it to C-10 with the same toast.
- **Locked / offline:** the shell's plate and fieldset disable Remove; offline, Confirm waits too.
- **320 × 130 %:** the action rows keep their icon beside the wrapping text and the gaps tighten, so Remove's name is
  above the Now bar.
- shortcut: AT-04's parity and AT-10's `?at=` form need the fixture-backed probes; the probe runs AT-10 on the real
  room.

### C-14 Add songs to a crate

`src/lib/client/room/crates/AddSongsSheet.svelte`, a tall `ResponsiveSheet` over C-13. Its lists and server calls are
`add-songs.ts` (on `$lib/party/api`); the row is `PickRow.svelte`.

- **Route:** C-13's Add songs opens it at the shallow `/room/crates/{id}/add` (a `lazySheet`, AR-08); a cold load of
  that URL (`[crateId]/add/`, C-13's own load) opens it in place. Closing it, and an add, go Back to C-13's entry
  (`closeSheetTo`), so Back from there is C-12, never the sheet. With `crates` locked the URL shows C-24 instead.
- **Lists:** empty, the room's history: The room loves, then Sung tonight, deduped, without the crate's songs, at most 12
  (`GET /api/room/shelves`). Typing searches (`GET /api/songs/search`, the field's 150 ms): "Matches", the library's
  ready ones, then from 3 characters and online the online part's (they need prep), then the ones it can't make, at
  most 12, the matched letters in `<mark>`. An online part that fails says so under the rows. A row says " · needs
  prep", " · can't make tonight" or " · on hold" after the artist; all are tickable. The field's name is "Search songs
  to add", never shown; its placeholder is G-06's.
- **Ticks** are by song id in the order made, so they survive a new query, at most one add-many's 50, so the toast
  counts what was sent; at 50 the footer says "50 at a time. Add these, then tick more." The pinned footer reads "Tick songs to
  add" (disabled) or "Add {n} songs"; Add sends one `PUT /api/room/crates/{id}/items { op: 'add-many' }` (D-42), closes
  and toasts "Added {n} songs to {crate}" with an Undo that spends the call's token. A failed save toasts "Couldn't
  save · Try again" and keeps the sheet and its ticks; `locked` or `not_found` closes it for the page to explain
  (`onfail`). Offline: the S-01 line, ticks still work, Add waits. Esc clears a typed query before it closes.
- **Gallery:** section `C-14`, on a held API (`?c14=default|save-fails|locked|offline|first-night|search-fails`);
  `tests/component/c14.spec.ts`; the route is `tests/playwright/specs/probe/room-add-songs.spec.ts`.
- shortcut: the parity project skips every `(client)` pair until its harness joins a phone, so C-14-AT-04 is compared
  from the probe's frames.

### C-22 Take host

`src/lib/client/host/TakeHostSheet.svelte` (ENC-HOST-422) on C9's `ResponsiveSheet`; the views and writes are
`take-host.ts`, and C17's `SumRows` and `LockPlate` sit beside it for C-23 to C-25.

- **Three views:** no host (Take host?), someone else (`{host} is the host`, the lock plate and Ask), and you (Open
  Host controls). A host away past grace is still the other view.
- **Not optimistic:** Take host shows loading until the server answers. A 409 `host_taken` re-renders the sheet as
  the winner's view with no toast. A win closes the sheet, toasts with Undo (the `DELETE`), and the screen routes to
  `/room/host` after the close, at once under reduced motion. Offline, Take host is disabled with the reconnecting line.
- **The Room sheet's host row** opens it through `ontakehost` when you're not the host; as the host it goes to
  `/room/host`.
- **A sheet body that scrolls** (320 at 130 %) takes focus so the keyboard can scroll it; one that fits stays out of
  the tab order (`ResponsiveSheet`).
- **Over the routes**, `probe/host-take-become.spec.ts` holds AT-03 (from the hub: Not now takes its entry back, Take
  host replaces it with `/room/host`, Back is `/room`) and AT-05 from a guest's phone; it holds C-25's AT-05 to AT-09
  too (AT-07's expiry moves the phone's clock on with Playwright's, since C-25 counts down on it).
- shortcut: AT-04's parity pairs wait for the parity harness's app side to join a phone and preview.

### C-23 Host controls

`src/routes/(client)/room/host/+page.svelte` (ENC-HOST-423), a Room settings page in `RoomShell` (Back to `/room`,
the split view on wide, the HOST badge in its `tag` slot); the switch order and writes are
`client/host/host-controls.ts`, beside C17's `StatusPlate` (ok, warn, hint) and `PersonPick`.

- **Three views from `room.host`:** you (the status plate, Hand over host, Stop being host, Lock everything, the nine
  switches in C-23 §3's order, and The line), someone else (`{host} is the host` and Ask), and nobody (the hint plate
  and Take host, which opens C-22 over the page and closes back to it).
- **The switches** are C13 toggle rows, so each shows Saving…, then Saved, and rolls back on a refusal. Each tap
  sends the whole `{ locks, all }`, built on the last one sent, so quick taps on two rows both count. A polite live
  region says "Locked {label}" or "Unlocked {label}". Lock everything is the `all` flag: it keeps the single locks
  underneath, disables the nine rows with "Locked by Lock everything", and its toast's Undo puts back what was there.
- **Hand over host** is a sheet on a shallow entry with no URL (AR-32): pick someone here, the invite goes, and the
  page shows the pending plate with Cancel, also after a reload (`HostState.invite`). When the invitee accepts, the
  page turns to their view and toasts it. A decline or expiry reaches the host's phone on any page as `event
  host.invite-answer` (`client/host/invite-answer.ts`, wired in the shell); Ask someone else reopens the sheet here.
- **Stop being host** confirms first; yes toasts with Undo, which posts the kept state back inside 5 s (D-40), and
  `/room` takes the page's entry, so Back never reopens Host controls as the host.
- **Offline**, every row and switch is disabled with the reconnecting line, and nothing is queued.
- Dev fixtures: `?state=handover-pending` (an invite to Priya) and `?state=hand-over` (the sheet open on load); with
  `host=me`, a state's locks and invite stay with this phone.
- **The split view's Host row** (`RoomAreas`, after Tonight) is the hub's own host row (`hostRowOf`, hub.ts): Host
  controls with HOST for you, "{Name} is the host" or Take host otherwise, which open C-22 over the page. On
  `/room/host` it is the page (`areaOf`). Before the room arrives the server draws a blank row of the same height, so
  it never claims Take host and nothing under it moves (#2728).
- **AT-02's quality matrix** is `flow/host-controls-quality.spec.ts` on a fixture build: all five states at 320, 390,
  768 and 1280, 100 % and 130 %.
- shortcut: AT-04's parity pairs skip until the parity harness's app side joins a phone and previews (every `(client)`
  pair does today).

### C-24 Locked by the host

A locked room control keeps its place with a lock (`party.me.capabilities`, never `locks[]`, AR-12), and tapping it
opens one sheet: `openLocked(control)` (`client/host/locked.svelte.ts`), which `PartyLocked` in the `(client)` layout
shows as `LockedSheet`.

- **Where it opens from:** the playback row's Restart, Pause and Skip, the line's "{host}'s line" heading, the Room
  sheet's End the night, and a crate's Edit crate. C-01 and the Room settings pages show the page plate instead
  (`RoomShell`).
- **The sheet:** "{Control} is locked", who locked it and, for a quiet host, the minutes until the locks lift (a 15 s
  clock; `lockViewOf` in `client/host/lock.ts`). Ask {host} sends D-40's ask for that control, and OK closes it. If
  the lock lifts while it shows, it reads "{Control} is open" with OK only.
- **History:** an event sheet with no entry (AR-34). Back or Esc closes it, and focus goes back to the control.
- **A refused op** (`reject locked`, a race) rolls back, then opens the sheet for its control (`controlOfOp`, the
  ops sink's `locked`).
- **On the host's phone**, an ask toasts "{name} asked about {what}." When the server lifts a quiet host's locks
  (`notice.open`), guests get "{host}'s phone stayed quiet, so room controls are open again."
  (`client/host/lock-toasts.ts`).
- **Offline beats locked:** the control is disabled with the offline line, and the lock glyph goes.
- shortcut:
  - The ⋯ menus still leave out locked items, rather than listing them with "Locked" (C-ROW-04). They wait for the
    row menus in flight in G-21 and G-13.
  - The C-01 hub's End the night keeps its own sheet, without Ask, until the room pages settle.

### C-25 Become host?

`src/lib/client/host/BecomeHostSheet.svelte` (ENC-HOST-425); `PartyBecomeHost.svelte` in the `(client)` layout opens it,
and the countdown and answers are `become-host.ts`.

- **Opened from `MeView.hostInvite`**, which the snapshot and `me.patch` carry (D-40), so a reload reopens it with the
  time left and a newer invite replaces the older. It lives in the `(client)` layout only, so an invite during your
  turn waits for a `(client)` page (R4A-21).
- **× is not an answer:** the invite stays, and the Now bar's handle dot says "{name} wants to make you the host" (it
  outranks the lock dot) until it is answered or expires. One that runs out while closed toasts "{name}'s host invite
  expired."; one the host cancels closes with no toast.
- **Not optimistic:** Accept loads until the server answers. Accept toasts with a Host controls action, No thanks tells
  the host. A 410 shows the Expired view; a 409 `stale` or 403 (the inviter stopped being host) closes with the expired
  toast. Offline, both answers are disabled.
- **The countdown** is `mm:ss` in tabular figures, ticking each second, announced once at 30 s left.
- shortcut: the countdown uses the phone's clock (no server time offset yet); the dot's drawer row that reopens the
  sheet is G-20's, and the toast's Host controls is C-23's `/room/host` (#2066).

### My playlists (G-12)

`src/lib/client/playlists/MyPlaylists.svelte` at `/playlists` (ENC-PL-112), replacing the stand-in.

- **The lists** live in their own client module (`playlists.svelte.ts`), not the party store: they are not room state
  (AR-42). It reads `GET /api/me/playlists` (D-08) and mirrors the answer on the phone (`cache.ts`, a versioned
  localStorage key), so offline, or after a failed read, the page shows the lists saved on this phone. The copy names
  its owner (the person, else the singer): someone else on the phone never sees it. Every snapshot, and a removal,
  clear the copies that aren't the current guest's (`forgetPlaylists`, from `session.ts`), so after I'm someone else,
  Sign out phones or Delete me they are gone at the next snapshot, not at that moment. Each snapshot also remembers
  who the phone is (`enc.playlist.owner.v1`). While offline (`offlineNow`), before a snapshot names `me`, as on a
  cold load offline, `phoneOwner` answers with that, so G-12 and G-13 still read their copies and an offline edit
  still waits. Online it never guesses: the snapshot on the way says who this is. A removal clears it with the rest,
  and so do a successful join and Leave the room (`forgetThisPhone`), so a new guest on the phone never reads the
  last one's.
  A lost phone that was signed out from elsewhere and stays offline still shows its owner's lists until its next
  snapshot. No push
  channel: it reads again when the page shows, after a reconnect, and when this phone becomes someone else.
- **The page:** "Your playlists"; one `PlaylistLine` per list (the first three songs' art overlapped, one at 320 and
  130 %; the name and count; a chevron), named "Road trip, 6 songs"; New playlist; then the footnote (kept with your
  account, tonight only, or offline) with Keep them for next time when they don't last. A first-time guest gets the
  empty box with the one primary, New playlist. Loading is S-04's rows; a failed read with nothing saved is one line
  and Try again.
- **Offline**, New playlist waits with its reason (a list needs a server id, AR-23c).
- shortcut: New playlist opens G-14's sheet once #2015 builds it; Keep them goes to `/you` until G-31's
  `/you/account`; the tablet and wide layouts are phase 5.

### Playlist (G-13)

`src/lib/client/playlists/PlaylistPage.svelte` at `/playlists/[id]` (ENC-PL-113).

- **The list** is `OnePlaylist` (`playlist.svelte.ts`): `GET /api/me/playlists/{id}` (D-08), kept on the phone per
  list for its owner, as G-12's copy is, and so are the offline edits below. An unknown id or someone else's list is
  the in-page gone state, not S-03. The rows and their one tag
  (can't-make, then in your songs, prep, held) come from `rowsOf` in `playlist.ts`, which is unit-tested.
- **Edits:** move and remove show at once (AR-22), then go as `PUT …/items` with an `Idempotency-Key`; the reply's
  order wins, a failure rolls back with Couldn't save. A grip drop and a remove toast with Undo (`op: 'undo'` with the
  reply's token); ⋯'s Move up and Move down only announce. After a remove, focus goes to the next row's open button.
- **Offline** (AR-23c) the edits wait on the phone in order (`enc.playlist.pending.v1`), each with its own `opId`, and
  go once after the reconnect; Add all and Delete wait with their reason.
- **Rows** are C6 `LineRow` in its `playlist` context: art and words are one button (the song's sheet), the title
  wraps in full, the art drops at 320; ⋯ leads with Add to your songs, In your songs · see the line, or a disabled
  Can't add tonight. A song gone from the library is struck through, with only Remove.
- Rename opens G-14's sheet, and the list is read again when it closes. Add all opens G-16's.
- **Delete playlist (G-17, ENC-PL-117)** opens S-06's `Confirm` ("Delete {name}?", "The songs stay in the library.",
  Delete it and Cancel), with no history entry (AR-34). Delete it sends `DELETE
  /api/me/playlists/{id}`, then My playlists takes this entry's place (so Back never reopens the list) and its `<h1>`
  takes focus. The toast "Deleted {name}" has Undo, which posts `…/restore { undo }` and reads the lists again. A
  failure keeps the confirm open with Couldn't save; a list deleted on another phone goes to My playlists with no toast.
  Offline, Delete playlist waits with its reason: a delete is never queued (AR-23c).
- Songs refresh on show and reconnect, not on `song.upsert`. shortcut: the tablet and wide layouts are phase 5.

### New or rename playlist (G-14)

`src/lib/client/playlists/PlaylistNameSheet.svelte` (ENC-PL-114), mounted by the `(client)` layout when
`page.state.sheet` is `playlist-name`. `openPlaylistName(id?)` pushes it on the page's own URL, so Back closes it and a
cold load never reopens it. G-12's New playlist opens it new, and G-13's Rename opens it for that list.

- **The sheet:** "New playlist" or "Rename playlist", the Name field (24 UTF-16 code units, as `maxlength` and the
  server count; 24 px, so iOS doesn't zoom), its help line, and for a new one the four Ideas chips (`IdeaChips`, plain
  buttons that fill the field). One primary in the footer: Create playlist or Save name. Enter submits.
- **Checks:** `nameOf` in `name.ts` (unit-tested) trims and checks the length. An empty name is the error plate, the
  field `aria-invalid` and focused; typing clears it.
- **Create:** `POST /api/me/playlists`, "Made {name}", then the new list. The sheet's entry is taken back first and
  the list is a plain navigation from the page under it, so Back from the list is that page, never the sheet. A
  `replaceState` goto over the shallow entry left SvelteKit showing the list when Back popped it.
- **Rename:** `PATCH /api/me/playlists/{id}`, starting from the current name, "Renamed to {name}", then close. A list
  deleted elsewhere closes the sheet into G-13's gone state.
- **Failures:** the sheet stays open with the name, and the toast is Couldn't save, or the rate-limit line. Offline,
  the footer waits with "Changes wait until you're back."
- The draft of a new one is kept for the session.
- **Song mode** (G-15's New playlist, `openPlaylistNameFor`): the song card under the chips (its art, "Goes in first"
  and the title; the store's song, else the detail's). Create
  makes the list, puts the song in (`PUT …/items { op: 'add' }`), and goes back two entries to the song sheet, or one
  to G-15 when a cold load opened it (`saveCold`), then toasts "Saved {title} to {name}".
- shortcut: offline, Save name waits like Create rather than queueing (AR-23c's rename queue comes with the shared
  own-edit queue); the tablet and wide layouts are phase 5.

### Add to playlist (G-15)

`src/lib/client/playlists/SaveSheet.svelte` (ENC-PL-115), at the shallow `/save/[mediaId]`, mounted by the `(client)`
layout when `page.state.sheet` is `save`. The song sheet's Save to playlist (or "Saved", once it's in a list, from
D-36's `savedIn`) pushes it with `openSaveSheet`, so Back returns to the song sheet. A cold load of `/save/[mediaId]`
renders Discover and opens it on that entry (`openSaveSheetCold`), and × goes home.

- **The sheet:** "Save to playlist" and "{title} · {artist}", then one `PlaylistTickRow` per list in `GET
  /api/me/playlists?songId=` order. Each row is a pressed button named "{name}, {count}", in a group "Your playlists",
  and `containsItemId` says whether it is ticked. With no lists: "No playlists yet". Then New playlist (G-14 in song
  mode), the note, and Done.
- **Ticks:** each one shows at once (`ticked` in `save.ts`, unit-tested), then goes as `PUT …/items` `add` or
  `remove`. The answer settles the item id, and a failure puts the tick back with Couldn't save. `duplicate`
  (already in it from another phone) reads the lists again. Each toasts with Undo: "Saved to {name}" (Undo removes the
  new item) or "Removed from {name}" (Undo is `op: 'undo'`, back at its old place). A tap while that list's last one
  is on its way is ignored.
- shortcut: offline, the ticks and New playlist wait with their reason rather than queueing (AR-23c's queue comes with
  the shared own-edit queue); Save as the last-call primary comes later (G-21 Mine's ⋯ › Save to playlist opens it, #2780); the
  tablet and wide layouts are phase 5.

### Add all to the line (G-16)

`src/lib/client/playlists/AddAllSheet.svelte` (ENC-PL-116), mounted by the `(client)` layout when `page.state.sheet` is
`add-all`. G-13's Add all pushes it on the page's own URL (`openAddAll`), so Back closes it and keeps the page.

- **Before it adds:** "Add all of {name}?", "{n} songs in this playlist", then `AddAllSummary`'s rows from `POST
  …/add-all/preview` (D-08), each only when it counts something: ready, need prep, can't be made, already in your
  songs, and "Only N fit your picks right now" when the pick limit cuts some (only while something still fits).
  `fitsOf` and `rowsOf` in `addall.ts` are unit-tested.
- **Add {N} songs** posts `…/add-all { confirm: true }`, closes the sheet, then toasts "{n} added from {name} · {cant}
  can't be made tonight. You're {ord}." once the new turns are in the store (`toastOf`). Undo removes each new turn
  with `line.remove`.
- **With nothing that fits:** a disabled Nothing to add. Its reason is the pick-limit sentence when the picks are
  full, else "Every song is already in your songs or can't be made tonight."
- **Picks filled since the preview:** the add re-plans, so it answers with none added and `dontFit`, and the toast is
  the pick-limit sentence.
- **Failures** toast Couldn't save and keep the sheet.
- **Offline**, Add waits with its reason: the server decides what fits.
- shortcut: G-05's Your playlists card's Add all comes with that card; the tablet and wide layouts are phase 5.

### You (G-29)

`src/lib/client/you/You.svelte` at `/you` (ENC-YOU-129), replacing the stand-in.

- **The page:** "You" (focused on arrival), your large chip (your name, never "You"; Host when you are), then four C13
  groups. **Tonight's room:** Room settings, whose line is who holds the room ("Alex is the host · 1 locked", the
  count left out at 0) and whose tag counts the setup checks to fix. **About you:** Name and colour, Account (Tonight,
  Kept or Login set, from `MeView.kept` and `hasLogin`), Your nights and Your playlists with their counts. **This
  phone:** Bigger text (the phone's own, `device.textSize`, ✓ Saved), Phone settings, Help and about. **Leave:**
  G-37's three confirms as danger rows: Leave the room, then, on a kept phone only (D-35's routes need it), Log out on
  this phone and Delete your history (disabled with "Nothing to delete yet" at 0 nights).
- **Reads:** all from the party store, except the nights count (`GET /api/me/nights`, D-35), "–" until it answers or
  when it fails, and the playlists count from the playlists module.
- **Offline:** the links and Bigger text still work; the three Leave rows wait with "Changes wait until you're
  back.", and a confirm already open waits too (S-06).
- **Wide:** the column at the content column's left edge, 1.8 phones; the chip is unlit (R2-31).
- shortcut: Account, Your nights, Phone settings and Help link to G-31, G-33, G-35 and G-36, which their own PRs
  build; the three confirms are G-37's (below).

### Name and colour (G-30)

`src/lib/client/you/NameColour.svelte` at `/you/name` (ENC-YOU-130).

- **The page:** Back and "Name and colour" (focused on arrival), the name field (16 UTF-16 units, `maxlength` and the
  server alike), G-01's `SlotPicker` with `named` (every slot pickable, R9; under each its colour's name or
  "{Name} too" for someone here or away tonight), a preview chip, and Save pinned above the Now bar.
- **Save:** `PATCH /api/me { name, slot }` (D-34), not optimistic and never queued offline (Save waits with "Changes
  wait until you're back."). A name someone here has (409 `duplicate`) shows "{Name}'s taken" under the field, which
  is `aria-invalid` and focused; typing clears it. An empty name puts yours back and sends nothing. Saved: the toast,
  then back to the `/you` entry it came from (or `/you` in its place), so Back from You never reaches `/you/name`.
- **The draft:** filled from `party.me`; a `me.patch` from another of your phones fills it only while untouched.
- **Save keeps the field's focus on press:** a blur would bring the Now bar back (C-NOW-03) and move the pinned Save
  up by its height mid-tap, so the tap would miss.
- shortcut: D-32's `?state=save-fails` isn't a registered fixture state yet.

### Account (G-31)

`src/lib/client/you/Account.svelte` at `/you/account` (ENC-YOU-131).

- **The page:** Back and "Account" (focused on arrival), the state plate (tonight only as the dashed hint; kept, or
  kept with a login, as the ok plate; one sentence, `role="status"`), then the Keep group: Keep me on this phone, the
  password row (Log in on other phones, or Change password with "Set"; disabled until kept, saying why) and, with a
  login, Sign out other phones. Not kept, the footnote repeats why the password row waits.
- **Keep me on this phone** saves on change through C13 (Saving…, ✓ Saved, or rolled back with Couldn't save). On is
  `POST /api/me/keep`; off asks first (`confirmOff`, the S-06 danger confirm "Forget you on this phone?"), because
  `DELETE /api/me/keep` deletes the person, its login, nights and playlists with no Undo (DL-E-04). Cancel sends
  nothing and the switch stays on. Each answers the whole `MeView`, applied as one `me.patch` (DL-E-02).
- **Sign out other phones** confirms, then `DELETE /api/me/sessions/others` and "Other phones signed out."; no history
  entry. A refusal keeps the confirm open with its plate: "Too many tries. Wait a minute." for `rate_limited` (S-06's
  plate for any confirm), else Couldn't save.
- **Offline:** nothing is sent or queued; flipping Keep shows the row's error and the toast "Reconnecting… Changes wait
  until you're back.", and Sign out waits disabled.
- **C13's toggle `confirmOff`** (SettingsRow): asks first before turning off, the switch on until yes; any toggle that
  can't be undone can use it.
- shortcut: AT-04's parity pairs run once G-29's switch PR serves `/you` unpreviewed.

### Set or change password (G-32)

`src/lib/client/you/PasswordSheet.svelte` and `UsernameSheet.svelte` (ENC-YOU-132), mounted by G-31; the checks are
`password.ts` (unit-tested).

- **Opening:** G-31's password row pushes `/you/account/password` (`sheet: 'password'`); a cold load of that URL
  renders G-31 and opens the sheet in place once the phone is known to be kept, else it is G-31 at `/you/account`.
  Closing takes the entry back (a cold one gives it back to `/you/account`), and the fields go with the sheet.
- **No login yet:** Username (3-24 letters, numbers or _, with its count), Password and Type it again; Save password
  sends `PUT /api/me/password { username, password }` and toasts "Password set. Log in as {name} on any phone."
- **With a login:** the Username row (C13) with the current username, then Current password and the new one twice;
  Save sends `{ password, currentPassword }`, the server signs out the other phones, and the toast says so. The row's
  Change opens the **Username sheet** on the same URL (Back returns to the password sheet): Username and Current
  password, `{ username, currentPassword }`, "Username changed".
- **Checks first:** under 8 is "That password is too short", two different ones "The two don't match", each on the
  plate with Password focused; a username that isn't 3-24 letters, numbers or _ is said under the field. Nothing is
  sent for any of them.
- **Refusals:** a taken username (409) under Username; a wrong current password (401 `bad_login`) under Current
  password, which is cleared and focused; `rate_limited` on the plate; anything else Couldn't save, the sheet kept.
- **Offline**, Save waits disabled with "Changes wait until you're back."; a password is never queued or stored.
- shortcut: tablet and wide are phase 5's; AT-04's parity pairs (and `?state=kept` / `login`) wait for the parity
  harness to join a phone, so the probe reaches those states through the real routes.

### Phone settings (G-35)

`src/lib/client/you/PhoneSettings.svelte` at `/you/phone` (ENC-YOU-135), with `LyricPreview.svelte`.

- **The page:** Back and "Phone settings" (focused on arrival), then two C13 groups of toggle rows. **Your turn:** Buzz
  when I'm next. **Seeing:** Bigger text (the same `device.textSize` switch as You's), Reduce motion and Bigger
  lyrics on my phone, then the lyric preview, one line in the sign face, × 1.35 with Bigger lyrics on (decorative,
  `aria-hidden`).
- **This phone's own:** every row writes the device store (`device.svelte.ts`, `enc-device`) and nothing reaches the
  box (AR-43), so the rows work offline and add no history entry. Bigger text and Reduce motion set `html[data-text]`
  and `html[data-motion]` at once, and `app.html`'s pre-paint script has them from a reload's first paint (AR-44).
- **A phone that can't buzz** (no `navigator.vibrate`): Buzz is disabled and off, its helper "This phone can't buzz,
  so we light up the screen instead".
- **Back** (AR-42): the entry before when it is the app's own, else `/you` in its place.
- shortcut: AT-04's parity pair runs once G-29's switch PR serves `/you` unpreviewed; tablet and wide follow You's
  column for now, and their polish is phase 5.

### Help and about (G-36)

`src/lib/client/you/Help.svelte` at `/you/help` (ENC-YOU-136), with `DisclosureRow.svelte` (a native `<details>` whose
summary reads as a C13 row).

- **The page:** Back and "Help and about" (focused on arrival). **Help:** How it works (three steps), Privacy and
  Credits (what ships from the repo's `CREDITS.md`, a unit test keeps them matched) as disclosure rows, opening in
  place. **About:** Version (package.json's, through Vite's `define` as `__APP_VERSION__`), Room code (the room's,
  live, spaced for reading) and one quiet "The box's admin" row (AR-38 keeps "server" out of guest copy), "For {who}:
  song makers, library, storage" with `room.boxAdmin`'s first name, else "the box's admin".
- **The admin door:** the row opens a sheet on a shallow entry with no URL (AR-32): who it's for, what it runs, and
  "Where's my admin key?". Open the admin area is a full load of `/admin` (`data-sveltekit-reload`, AR-03), and Back
  to the party, ×, the scrim, Esc or Back close it, focus back on the row. The row's `href` is `/admin`, so a
  middle-click still works.
- **Guest text** names the box, never the app or its workers (R8, AR-38). Static: no fetch, so it all works offline.
- shortcut: AT-04's parity pairs (and `?state=admin-door`) run once G-29's switch PR serves `/you` unpreviewed.

### Your nights (G-33)

`src/lib/client/you/YourNights.svelte` at `/you/nights` (ENC-RECAP-133), with `NightRow.svelte`.

- **The page:** Back and "Your nights" (focused on arrival), the History group's Keep my nights switch, then the
  nights this person kept, newest first: each row the best song's art, the date (the server's, in the phone's zone),
  and "{place} · {n} songs · {cheers} cheers" ("a party" when the room is gone). No nights, or Keep off, is the empty
  block, which says which. Tablet puts the rows two-up.
- **One fetch:** `loadNights` (`GET /api/me/nights`, D-35), which also refreshes You's count; a failure shows "Some of
  this didn't load" and Try again. Keep my nights saves through C13 with `PUT /api/me/nights/keep`, optimistic, rolled
  back with Couldn't save, and disabled offline with "Changes wait until you're back." (never queued).
- **Back** (AR-42): the `/you` entry it came from, else `/you` in its place. A row opens the night, G-34.
- shortcut: AT-04's parity pair runs once G-29's switch PR serves `/you` unpreviewed.

### Your night (G-34)

`src/lib/client/you/YourNight.svelte` at `/you/nights/[id]` (ENC-RECAP-134), with `RecapCard.svelte`; the card rules
are `night.ts` (unit-tested).

- **The page:** Back and the night's date, or "Tonight" (focused on arrival), the rail of recap cards (each its
  label, the big line in the sign face with its colour's glow, the sub line and the position dots), "Swipe for more
  cards." and Save picture pinned above the Now bar. The rail snaps a card to the centre, and only it scrolls
  sideways; Tab reaches it, and ← / → move one card (a jump under reduced motion).
- **A past night** (`GET /api/me/nights/{id}`, D-35): who and where, what you sang, the cheers, the duet partner if
  there was one, and the room's top song. The partner's first name comes with `NightRecap.with`, since they are seldom
  in tonight's room. **Tonight** (`GET /api/me/nights/tonight`): the room, what you sang or "Not this time", your
  best, your duet, and the night's loudest; its room numbers are the store's live `recap` (D-17) when it has one.
- **The load** is universal (`+page.ts`): an unknown or deleted night, or one you sang nothing in, is the API's 404 and
  S-03, and so is any night on a phone with no session (`not_joined`); any other failure is the error line with Try
  again.
- **Save picture** draws the card in view with `night-picture.ts` (the old page's renderer), in that card's colour,
  then shares or downloads the PNG and toasts "Saved to your photos."; no server call, so it works offline.
- **Back** (AR-42): the parent entry it came from (`/you/nights`, or `/you` for tonight), else the parent in its
  place.
- shortcut: the page waits on its load (for S-03's 404), so S-04's story card shows only while a fixture room holds
  loads; `tonight` after the night ended isn't redirected to its saved id yet; AT-04's parity pairs run once G-29's
  switch PR serves `/you` unpreviewed.

### Leave, log out, delete history (G-37)

Three S-06 confirms over `/you` (ENC-YOU-137), opened by G-29's Leave rows, with no history entry; Back closes one.

- **Leave the room:** `POST /api/room/leave`, then `/join` in place of `/you` (AR-30) and "You left the room. Join
  again any time." at the top. A session already over (`not_joined`) counts as left. Back from `/join` meets AR-31's
  guard, so it never shows a room page again (`/` is a room route).
- **Log out on this phone** (`user` icon): `DELETE /api/me/session`, which also unlinks tonight's session from the
  person (songs already sung keep it), so the room's view agrees after a reload. The phone forgets you (its playlist
  copies, `me.patch` kept and hasLogin off): the row goes and Account reads Tonight. "Logged out on this phone."
- **Delete your history:** `DELETE /api/me/history`; Your nights reads 0 and the row waits. "Your history is deleted."
- **Refused:** the confirm stays open with Couldn't save · Try again on its plate (C9's); never queued offline, where
  the three rows wait with "Changes wait until you're back." (AR-23).
- `?state=confirm-leave|confirm-logout|confirm-delhist` opens one on load, once its row can be pressed; `kept` (and
  the two kept confirms) keep the fixture phone.
- shortcut: AT-04's parity pairs run once G-29's switch PR serves `/you` unpreviewed.

### C8 buttons on new screens

A new screen's root calls `useEncUi()` (`src/lib/design/ui.ts`), and `ui/button` then renders its Encore set
beside the old one (DL-BLD-03). A disabled C8 button is a native `disabled` button, so Tab skips it; its
`disabledReason` sits beside it, linked by `aria-describedby` (C-BTN-02). A disabled C4 browse tile is the
opposite on purpose: it keeps `aria-disabled` and stays focusable, so its caption, the reason, can still be
reached (02 C4). The Encore set's weight is written `font-(--enc-font-weight-bold)`: `cn()` is plain tailwind-merge,
which reads a named `font-enc-bold` as a family and drops `font-sign` for it.

### The error page (S-02, S-03)

`src/routes/+error.svelte` renders S-03 for a 404 on a client route and S-02 for every other failure, each as C16's
`MomentShell` with one C8 Back to the room. S-03 has the search disc and "That doesn't exist"; S-02 has the alert disc and
"Something broke". Neither page echoes the URL or the thrown message. It imports no party store, sheet or Now bar, so it
renders when those are what broke. It reads `page.status` and the path only, and the server and client `handleError`
hooks (`src/lib/error-report.ts`) give it `{ message: 'internal', requestId }`, logging one line under that id. The stack
and the thrown message stay in the log (AR-27, AR-28).

- Back to the room is a link to `/`. With JavaScript on, it replaces the broken entry with a full load
  (`location.replace`), so the broken URL is not one Back away (QA-11). The guards then route a phone that is not joined.
- The page draws the room's glow and ground itself, since no shell is around it. Its styles are inlined by
  `hooks.server.ts` (`data-error-page`), so it is styled with JavaScript off. It preloads the two faces it uses, since they
  are `optional`. If the root layout itself fails, SvelteKit sends `src/error.html`, which has the same title and link.
- The dev fixture door's `?state=error` makes the page's group `load` fail (`src/lib/server/fixture-fault.ts`), with or
  without `?at=`. That is how its parity pair (`/?at=theo&state=error`) and `tests/component/s02.spec.ts` reach it.
  S-03's pairs are plain 404s (`/no-such-page?at=theo`, `/you/nights/nope?at=theo`). The harness lets S-03's 404 and
  S-02's asked-for 500 through to its new-screen check; any other pair whose route 404s is a screen not served yet.
- **Until switch group 1 (#2000, PH-01)** the new pages draw only in a dev build or for a failure inside the previewed
  `(client)` or `(moment)` groups (`fresh` in `+error.svelte`). Everywhere else a built box keeps the old page, so S-02's
  and S-03's pairs skip there as an old screen, and the component specs, on `vite dev`, see the new pages. #2000 deletes
  `fresh`.
- shortcut: `/tv` and `/admin` keep the old page until their own pages ship. With no party store the page cannot read
  your place, so only `/join` drops S-02's "Your place in the line is safe".

### Loading on new screens (S-04)

A new page, sheet or list whose data comes over HTTP wraps its content in `Loading`
(`src/lib/components/enc/loading/`) with its screen's skeleton shape and loading words (S-04 §8.1). The wrapper
shows nothing for the first 300 ms, then the blocks, and after 5 s the slow line above them. It never shows the slow
line while the phone isn't online, because the S-01 banner already says why. Party data never waits this way: it is
there after the snapshot. Each skeleton group carries `data-skeleton`, has the real component's box so the swap
doesn't shift, and is `aria-hidden`; one `role=status` line reads the words. `?state=loading` (fixtures) holds every
page load open, and the lists the phone reads itself (`GET /api/me/playlists`, `…/playlists/{id}`, `/api/me/nights`,
`…/nights/{id}`, `…/nights/tonight`, through `heldRead`) never answer, so G-12, G-13, G-33 and G-34 show theirs too
(`flow/s04-loading.spec.ts`). G-34 reads the hold from the (client) layout's `held` and then fetches nothing, so it
has no server load of its own. The gallery's Skeletons section times the wait with `?delay=<ms>`.

### Join: room code (G-02)

`/join` (`(moment)`): type the 6-character code from the TV in C5's boxes (4 + 2) and press Find the party. It
is the live join since switch group 1 (ENC-JOIN-090, #2000; see The join screen).

- **Find** is `GET /api/join/{code}` (D-33), read for its status only (`src/lib/client/join/find.ts`):
  - **An answer** opens `/join/{code}` (push). The same goes for a night in its Undo window or a full party: G-01's
    ended view and S-11 live there (G-01 is #1989).
  - **404 and 400** leave the "No party with that code" plate; **410 `code_expired`** leaves "That code has changed";
    **429** leaves the rate line; **500** leaves Something broke as a plate, so the typed code stays for a retry.
- **Find waits** until all 6 characters are in, saying "Type the whole code", and while offline ("Changes wait until
  you're back"). Completing the code never submits; Enter does.
- **The plate** is an alert linked to the boxes. Focus goes back into them, and the next edit clears it.
- **Focus** starts in the boxes. Back shows only after an in-app navigation (`afterNavigate`'s `from`).
- **Less text** (owner's rule): no visible "Room code" over the boxes, which the heading already says (it stays their
  accessible name), and no "4 letters, 2 numbers" hint in them, which the intro already says. Pending EncoreUI's
  answer; G-02 §3 and §8 still list both.
- **Dev fixtures:** `?state=code-wrong` and `?state=code-expired` show the plates with no request, the expired one with
  empty boxes.

### Join: name and colour (G-01)

`/join/[code]` (`(moment)`, ENC-JOIN-101); the pure parts are `src/lib/client/join/name.ts`.

- **The load picks the view** from the join preview (`GET /api/join/{code}`, D-33) after `parent()`: the name view;
  "That code has changed" or "No party with that code" in place, each with a way back to G-02; the ended view (moon,
  late tone); S-11's full view. A server fault is S-02. The preview is read again every 15 s while the page shows.
- **The name view:** "You're joining", the party's name as the sign, the live line, the field (16 at most, focused on
  arrival), the preview chip (blank until a name is typed) and Change colour. I'm in waits for a name and while
  offline, its reason linked.
- **A clash** (the name matches one here tonight, ignoring case and spaces) shows "Is that you, …?" and holds I'm in;
  the plate is the reason. That's me joins as returning; I'm someone else adds " B", focused and selected, with the
  toast.
- **Change colour** is a shallow state of the same URL (`page.state.join`): its title takes focus, the slot picker
  takes any colour (D-27), and Back returns focus to Change colour.
- **I'm in** posts `/api/join` with one `opId` per page, closes this page's socket, tells the phone's other tabs
  (#996), and replaces the entry with home (AR-30), or with a checked `?next=` (#2947), as That's me does. No toast.
- **S-11, the party is full** (ENC-PROB-211), in place with no history entry: from the preview's `full` flag (it
  answers 200 with the cap and the name), or from a join refused `409 room_full` after the form was sent. "{cap}
  phones are in {party}…" with the server's cap; Try again re-reads the preview, or re-sends a sent form with its
  `opId`, and a spot opening shows the form with the typed name kept; Back to the start replaces the entry with
  `/join`. Offline, Try again waits with its reason.
- **That's me refused** (401) opens G-04's log in with the typed name.
- **Finding the party…** (§5): the load streams the preview (`lookup`), and the page (`+page.svelte`) shows nothing
  for 300 ms, then "Finding the party…" with a spinner and no form, then from 5 s "Still looking…" with Type the room
  code instead as the main button. A read that fails (or a server fault) is Still looking too, and is tried again
  after 3 s, doubling up to 30 s (`retryDelay`). Once the preview is in, the join itself is `client/join/JoinView.svelte`; a refetch keeps it on screen.
  `?state=join-finding` and `join-slow` hold those views on a fixture build.
- **The party's sign flickers on** once, on a cold load's first render, under the `flicker-on` exception; never with
  reduced motion.
- shortcut: a starting box is S-09's (#1998).

### Join: welcome back (G-03)

The same URL as G-01. When the preview names this phone (`you`, from its own cookies only: a kept person's device,
or tonight's singer), the page greets it first. It shows "Welcome back to …" (only once the room has a name), the
chip with your name and colour, the sign "Hi again, …", the body, Start singing and I'm someone else. Focus starts on
the sign.

- **Start singing** is a returning join (`returning: true`). A device that no longer proves the person (401) or a
  name someone else took tonight (409) drops to G-01's name view with your name and colour kept
  (`returnFallsToName`); the 409 shows the clash plate. Offline it waits, with its reason.
- **I'm someone else** opens G-01's name view on the same URL, empty, with the suggested colour, and adds no history
  entry. The device cookie stays until a new join succeeds.
- **Dev fixtures:** `?state=returning` stands in for a recognised phone as Sam in slot 2, in fixture builds only
  (`server/fixture-returning.ts`).
- **Log in with a saved account** opens G-04's sheet, its name filled with yours.

### Join: log in on this phone (G-04)

A sheet over `/join/[code]` (`src/lib/client/join/LoginSheet.svelte`, the pure parts in `login.ts`), at the shallow
URL `/join/[code]/login`. It opens from G-03's Log in with a saved account or G-01's refused That's me. A cold load of
that URL renders the join page with the sheet open on the same entry, so closing it leaves `/join/[code]`.

- **The form:** Name (filled in) and Password, with `username` / `current-password` autocomplete and no length rule.
  Log in waits for both, and while offline.
- **Log in** posts `/api/account/login`. A wrong name or password is one plate ("Wrong name or password"), and the
  password is cleared and focused. A 429 is "Too many tries. Wait a minute." and Log in stays enabled. A request
  that gets no answer at all is "Couldn't save · Try again".
- **Logged in:** the sheet's entry goes first (`closeSheetTo`), then the page makes its returning join. The join
  replaces the moment's entry with home, with the "Logged in as …" toast, so Back reaches neither. A join that
  can't happen any more (full, changed code, ended) shows that view in place.
- **Use a reset code**, a quiet link under the fields (kept from the old join, ENC-JOIN-090; not in the spec yet,
  EncoreUI-Assets issue filed): the sheet's title becomes Use a reset code and the password becomes Reset code and New
  password. Set password posts `/api/account/reset`, which keeps this phone as a login does, then joins the same way.
  A wrong name or code is "Wrong name or code" (ask the host for a new one); a password the server refuses shows its
  own sentence. Log in with a password goes back.
- **Dev fixtures:** `?state=login-error` and `?state=login-locked` show the plates with no request.
- shortcut: the Name field takes the server's username length (24), not the spec's 16, so no saved login is cut off;
  a 500 is a plate in the sheet, not S-02.

### The banned-song popup (G-06 §12)

A banned song (D-49) gets a light-hearted popup on the phone that tried, and nowhere else.
`src/lib/client/shame/ShamePopup.svelte` is bits-ui's alert variant of the design system's Dialog, with the patched
scrim. The shell (`EncShell`) mounts it only while `shamePopup` (`shame.svelte.ts`) has something to show.

- **Two ways in.**
  - **A refused Add:** a `line.add` or `line.swap` rejected `song_banned`. The ops queue rolls the tick back and calls
    its sink's `banned` instead of any toast, an offline-queued Add included. The title comes from the op's
    `RunOptions.title`, else the store's copy of the song.
  - **A settled search:** G-06 Search opens it when a query settles (600 ms after the last key, Enter, or `?q=` on
    arrival) on a banned top row (`topRow`: the first row drawn, ready, then online, then can't). `QueryShame` keeps
    that to once per query; settling on another query and back reopens it. The banned row then leaves that query's
    results, and `{n} found` drops by one.
  - **Not covered:** without a `banned` sink, the old phone, `song_banned` is the plain "Couldn't save" toast.
- **Headline:**
  - **Built in:** `shame.builtin.headline` and the struck-through "BA BA BAA".
  - **Custom:** a random line from `GET /api/songs/shame-phrases`, fetched on the first custom popup of the session,
    never the line shown last (kept in `sessionStorage` `enc.shame.last`). A failed fetch is `shame.custom.fallback`
    and tries again next time. The body is `shame.body`, with the title in `<i>`.
- **Closing:**
  - **Pick something else:** runs the asker's `onPick`; a search clears `q` and focuses its field.
  - **Fine..., Esc or a scrim tap:** close, and focus goes back to what had it when the popup opened, the Add, or the
    asker's `returnTo` (Search's field, which Enter blurs).
  - Focus opens on Pick something else and stays inside until then.
- **Look:**
  - **Size and edge:** centred, at most 320 wide, a cheer-orange tube edge with its glow, a flat scrim.
  - **Motion:** a 360 ms flicker while it scales from 0.96; with reduced motion a plain fade.
- **Wired:** the Adds of G-05 Discover, G-07 See all and the G-08 crate pass `title`, so a banned song's reject opens
  the popup there (`tests/playwright/specs/probe/shame-crate.spec.ts`); the crate keeps listing the song. Search's
  trigger is `tests/playwright/specs/probe/shame-search.spec.ts`.
- **From the G-10 sheet:** its Add closes the sheet, except for a banned song. That sheet stays open, so the popup
  opens over it and closes back to its Add. `shame-frames.spec.ts` covers this, G-06-AT-15, and `quality(page)` on
  Search and over the sheet at p320/p390 × 100/130 %.
- G-16 Add all shows no popup (it counts the skip); that is #2017's.

### Room is waking up (S-09)

While the box is starting, both layouts (`(client)` and `(moment)`) render `src/lib/client/moment/WakingRoom.svelte`
in the page's place, at the requested URL. There's no Now bar or drawer, and no history entry.

- **The layout loads** answer `{ starting: true }` before AR-31's guard reads the room (`roomStarting`,
  `server/fixture-fault.ts`); the preview gate still comes first.
- **Page loads** run beside the layout's, so each one that reads an API stops at
  `if ((await parent()).starting) return whileStarting()` (`client/moment/starting.ts`). It fetches nothing, so a
  `503 starting` or a 404 can't become S-02 or S-03 in S-09's place (#2539).
- **Mid-session (AT-11):** a socket answered `{ t: 'error', code: 'starting' }` on hello sets `party.starting` until
  the next snapshot. Both layouts show S-09 for it, and the redials on AR-25's backoff raise no S-01 banner unless the
  phone is really offline (`EncShell`).
- **Retrying:** each try is `invalidateAll()`, so the layout's load runs again, on AR-25's schedule (`RetryLoop`,
  `client/state/useRetry.svelte.ts`). The page's own load was the first try, so the next waits 0.5 s, then 1 s, 2 s,
  4 s, then 8 s, ±20 %. No request is sent while the tab is hidden; one goes at once on `online` and when the tab is
  shown again. Once the load stops saying starting, the page renders and focus goes to its heading.
- **What it shows:** MomentShell's spinner, "The box is starting", "The party opens in a moment.", a visually hidden
  "Waiting for the box", and two skeleton shelves of three tiles. Nothing is focusable except the heading
  (`tabindex=-1`, focused on arrival).
- **Less text** (owner's rule): no "This page tries again by itself.", which the spinner already says. Pending
  EncoreUI's answer; S-09 §8 still lists it.
- **Dev fixtures:** `?state=waking`. A fixture room stays starting while the URL keeps the state.
- **Not yet:** the server never reports starting on its own, because it boots its room synchronously before it
  answers anything. The socket's `{ t: 'error', code: 'starting' }` on `hello` (AT-11) isn't handled yet, because
  the server never sends it.

### End the night (H-09)

The Room sheet's and the C-01 hub's End the night rows open S-06's confirm (no history entry, AR-34), or C-24 when
`night` is locked. `src/lib/client/room/end-night.ts` has both ops; a refusal throws its code, so the confirm stays.

- **End now** posts `/api/room/night/end` and replaces this entry with `/ended`, where the ender sees Night saved, which
  says who ended it, with the minute's Undo (S-07, below). No toast: it would cover the sign. Every other phone goes to
  Party's over on `room.ended`.
- **One more song, then end** (only with songs waiting) posts `{ when: 'after-next' }`: "Next song is the last." The
  page under the confirm stays.
- shortcut: nothing offers cancelling a pending One more song yet (`DELETE` does it, D-39).

### Party's over (S-07)

`/ended` (`(moment)`) says who ended the night, thanks you, shows your night inline (`EndFacts`: what you sang or
"You cheered everyone on", the night line, the loudest song) and offers Keep my songs with a See your night link. Kept,
See your night is the button. The phone that ended it reads Night saved, with the night line and End now's Undo for the
minute. The words come from `endedCopy` (`src/lib/client/moment/ended.ts`); every number is the server's recap (D-17).

- **Getting there:** `room.ended` takes the phone to `/ended` from any page of either group, replacing that entry
  (`useNightEnded`, mounted by `EncShell`). A page opened after the end stays put (See your night on `/you`) unless
  it is a room page. Inside the window the guard (AR-31) sends every room route to `/ended`, and Back to a room page
  stays on `/ended` (a redirect on Back would leave the room page's URL in the bar), so Back can't reopen the party.
- **The source:** the live room while End the night's window is open; otherwise the night record from the page's
  load (`endedViewOf`, the same view as `GET /api/room/ended`). The guard lets `/ended` render after the close for a
  night you were in, and sends it home otherwise.
- **Undo:** the ender's Undo sends `DELETE /api/room/night/end`, then goes home with "The party's back on. The line is
  kept." When the live end goes away on any other phone, the page asks `/api/room/ended`: a night record means the
  window closed and the page stays; none means someone undid it, so it goes home with the same toast.
- **Dev fixtures:** `?state=ended` (the host, else Alex, ended it a moment ago), `ended-kept` and `ended-by-me`. At
  `finale` the fixture also fills `MeView.tonight` from the same songs as its recap.
- shortcut: See your night is G-34's `/you/nights/tonight`, which until it ships lands on S-03. A cold load knows no
  name of yours, so with no live room it reads "Thanks for coming".

### The turn: You're up (G-24)

`/turn` (`(moment)`) is one route for every turn screen. Which one shows is state, never the URL:
`resolveTurnScreen` (`src/lib/client/turn/turnState.ts`) reads the store in G-24 §1.2's order. The first rule that
holds wins: your song failed, your song in its intro (You're up, or partner not ready), your song playing (Singing),
the after-song, a yielded turn, On deck, Waiting, else none.

- **The Now bar on `/turn`** (G-18 R10): On deck, Waiting and none dock `PartyNowBar` with `onTurn`, the tab bar
  under it, Discover lit; every other turn screen is full screen, Singing included. `/turn` has no drawer, so the pill
  goes to `/line` or `/now`, which draw it; and it has no Get ready, since this is where that goes, so You're next
  keeps Clap. Each screen's bottom padding and sticky actions sit above the bar's `--dock-h`.

- **Getting there:** `turn.you-up` reaches only the turn's singer and joined partner (D-37). `connectParty`'s
  `onYouUp` buzzes and replaces the current entry with `/turn`, from any page, an open sheet or the drawer included
  (AR-30). AR-31's guard keeps `/turn` only for a phone with a turn queued or on stage. That redirect is the only
  one, once per start: mid-song the singer may go to Search and stay there (#2966).
- **You're up** (`YoureUp.svelte`): the bloom, your chip (and a joined partner's), "You're up, Sam!", the song, and
  what's set ("Key 0 (original) · guide low"). Start sends `play.resume` and shows as loading until the `playback`
  delta changes the screen. Focus starts on the sign.
- **The count** (`countdown.ts`): the room's `autoStartSec` (5 unless set, 0 for none), kept per turn so Back and
  Forward find it. It holds while offline, hidden or asking, comes back at 3 after a reconnect (AR-25), and at 0
  sends Start once.
- **Partner not ready:** a duet whose other phone is away or gone. A warn plate asks Sing it solo (`duet.leave`) or
  Move us later (`line.let-others-first`, then home with the toast). Nothing starts by itself, and there's no bloom.
- **Offline:** Start is disabled with "Waiting for the connection…" and its reason.
- **Motion:** the ignition (bloom, chip, sign flicker-on, Start rising) runs under the one `youre-up` motion
  exception, once per turn per phone (`sessionStorage` `enc-ignited:<turnId>`), never on a return, a reload or
  with reduced motion. At 64em and up Start never rises.
- **Singing** (`Singing.svelte`, the pure parts in `singing.ts`): your chip and "You're singing" (or "Paused by
  …"), the song, then End song and Restart above the lyric card, so they're in view at 320 × 130 %. A search icon
  at the end of the top row (named "Search songs") goes to Search, to queue your next song mid-song (#2966).
  - **End song** opens the shared confirm with no history entry (AR-34); End my song sends `play.end-mine`.
  - **Restart** asks in place ("Start Valerie again from the top?"), sends `play.restart`, and toasts.
  - **The lyric card** follows the server's playhead (`positionSec` at `positionAt`, read four times a second). It
    reads the turn's `LyricDoc` from `/api/tv/turns/{turnId}/lyrics`, the lines the TV shows, and only when the song
    has lyrics. It shows the line being sung, with its pink fill, and the next one (hidden at 320 or 130 %). With no
    lyrics it says so; an instrumental says how long is left.
  - **Then:** the progress bar and times, who's cheering (`cheer.ripple`), and Report a lyrics problem. The report
    is G-10's sheet as a shallow state of `/turn` (`openReportHere`), with no URL of its own.
  - Nothing is optimistic: the screen moves on the `playback` delta. Beat data is never read here (AR-41).
- **After-song** (`AfterSong.svelte`, the memo in `afterSong.ts`): while your song plays the page keeps its title,
  the count and the two newest cheerers. When the stage moves off it, the after-song shows: your chip, "Nice one,
  Sam" in cheer orange (or "Thanks for singing, Sam" with no cheers), "7 people cheered Valerie" (or "Valerie is
  done" / "ended early" after End my song), and the names. The title and count come from `me.tonight` once the
  server has the song. With a turn still in the line, the next song card ("Your next song · you're 3rd") and See
  the line; then Find another song, or Pick your next song. Both replace the entry (AR-30).
  - The memo is page memory only, so Back, Forward or a reload never reopens it (AR-31). Your next turn on stage
    closes it. The sign hums, steady with reduced motion.
- **Dev fixtures:** `?state=youre-up`, `youre-up-duet` and `partner-missing` put the phone's next turn on stage in
  its intro (the last with Priya's phone away); `singing` puts it on stage a minute in. `after-song` and
  `after-song-none` take the phone's song off the stage into `me.tonight`, cheered or not, and `/turn` opens its
  after-song on load (fixture builds only). The fixture door also tells the guard the phone has a turn
  (`server/fixture-turn.ts`). `tests/playwright/specs/flow/youre-up.spec.ts`, `singing.spec.ts` and
  `after-song.spec.ts` run them on a fixture build.
- **Key and guide** (G-26, `SoundSheet.svelte`, writes in `sound.ts`): Singing's middle button opens the Sound sheet
  as a shallow state of `/turn` (`openSheet('', 'sound')`), loaded on open. It holds the song, the key stepper (±4)
  and the guide switch, then Done.
  - Each change sends `play.key` or `play.guide` at once, shows at once and rolls back on a refusal. A landed key
    change toasts "Key +1 on the TV now" for 2 s.
  - Key waits while the TV can't change it (`now.canKey`), the guide while the song has none, and both while
    offline; Done always closes.
  - When the song leaves the stage, the sheet goes and its entry is emptied (`dropSheet`), so Back or Forward never
    reopens it. `flow/sound-sheet.spec.ts` runs it on a fixture build.
- shortcut: Singing has no Now bar pill yet, because the `(moment)` layout has no drawer to open, and no duet part
  labels on the lyric lines.

### The turn: Waiting (G-22)

`/turn` while your turn waits in the line and isn't next (G-24 §1.2 row 8). `Waiting.svelte`, the pure part in
`turn/waiting.ts`; the rows are `BeforeYouRow.svelte` (read-only, so not C6).

- **The place:** "Your song: **Valerie**" (" with Priya" in a duet), the place in big neon ("3rd", the hum steady
  with reduced motion), "in line · about 10 min" (the server's `etaMin`, D-25; no estimate, no minutes) and "We'll
  buzz you two songs before." Focus lands on the place, and on each change between Waiting and its empty states.
- **Before you:** the song on stage (a mic, "Now singing" for screen readers), then each waiting turn before yours
  with its place, title and singer or "A + B". See the whole line goes to `/line`.
- **Actions,** pinned to the bottom so they stay in view at 320 × 130 %: Pick another song while you wait (`/`) and
  Let someone go first. That is G-21's rule: with nobody behind you it says so and sends nothing; otherwise
  `line.let-others-first`, not optimistic, and the toast reads your new place on the ack, with Undo from its token.
  Offline it is disabled with "Changes wait until you're back." (AR-23).
- **Empty states, in place:** out of the line (every song of yours stepped out, kept) offers Get back in line
  (`line.step-in`); no turn left, Find a song. Both have Back to Discover. A load with no turn goes home on the
  server's guard (AR-31).
- **Dev fixtures:** `?at=theo` (3rd), `?at=jo` (2nd), `?state=waiting-duet` (Priya joined) and `out-of-line`.
  `tests/playwright/specs/flow/waiting.spec.ts` runs them on a fixture build.
- shortcut: no Now bar or tab bar on `/turn` yet (the `(moment)` layout has neither), so See the whole line navigates
  to `/line` rather than opening the drawer over the page.

### The turn: On deck (G-23)

`/turn` while your turn is the TV's Up next (G-24 §1.2 row 7). `Deck.svelte`, the When line in `turn/deck.ts`.

- **The card** (the pink tube): "On deck", "You're next" (flickers on once per turn under the `flicker-on`
  exception, `sessionStorage` `enc-deck-lit:<turnId>`, never with reduced motion; then it hums), "After Priya and
  Mina finish Shallow · about 4 min" (a duet on stage names both; nobody on stage, "As soon as the TV is ready"),
  your song, and a joined duet's chips ("sing it together").
- **Key and guide** are set here (C8's `KeyStepper` and `GuideSwitch`): each change sends `turn.prefs` with both,
  shows at once and rolls back on a refusal (AR-22).
- **I'm ready** sends `turn.ready` (toast "Ready. The TV shows it."), then the tag "Ready. Waiting for Priya" (the
  lead on stage, or the TV) and I'm not ready after all. Under it: Let someone go first (G-22's rule) and Leave the
  line (`line.step-out`, Undo steps back in). The footer is sticky inside the card, so I'm ready stays in view at
  320 × 130 %.
- **An open duet nobody claimed:** a warn plate, Sing it solo (`duet.leave`) and Wait a turn. A song still being
  made: a plate with Sing another of mine (Swap) and Go after the next singer.
- Offline, every control is disabled with "Changes wait until you're back." (AR-23).
- **Dev fixtures:** `?at=duet`, `?at=late`, `?state=deck-ready`, `deck-duet` and `deck-open`.
  `tests/playwright/specs/flow/deck.spec.ts` runs them on a fixture build.
- shortcut: no Now bar on `/turn` (as Waiting), so the pill's "You're next" isn't here.

### The turn: Song didn't play (G-25)

`/turn` when your song fails on stage, or your turn yielded while picking and is still first (G-24 §1.2 rows 1 and
6; D-11: you keep your spot). `Failed.svelte`, the pure part in `turn/failed.ts`.

- **The screen:** your chip, "Hold on, Sam" in lilac (no bloom, no ignition, nothing moves, R4A-13), the failed
  song, and the error plate (`role="alert"`): "**Your song couldn’t play.** You keep your spot. Ruth, the box's
  admin, was told." (`turn.fail.plateLead` in bold, `turn.fail.plateBody`, then the server's `fail.adminTold`; no
  admin, "The box's admin was told.").
- **Sing Jolene instead** when another of your turns has a ready song (never the failed one, `cant` for the night):
  `line.swap`, not optimistic, and the screen moves on the server's answer. Else **Pick another song**, which pushes
  Discover in G-21's swap mode (`startTurnSwap`); the pick sends `line.swap` and, once it lands, replaces Discover
  with `/turn`. Back from Discover returns here.
- **Try this one again** sends `turn.retry`, until the turn's one retry is spent (`Turn.retries`).
- Offline, the swap and the retry wait, the reason said once; Pick another song still works (navigation only).
- **Dev fixtures:** `?state=failed`, `failed-has-next` (Jolene in the line) and `failed-yielded`.
  `tests/playwright/specs/flow/failed.spec.ts` runs them on a fixture build.
- **Your next song can't be made** (No dead ends, D-11/D-12): when the turn at the front of the line is yours and
  `failed` (its song `cant`) or `held`, `/turn` shows this screen in On deck's place (`cant`, `cantTurnOf`), with
  `cause` setting the plate: "**Can’t make your song.** You keep your spot." (held: "Can’t make songs right now.").
  Sing … instead or Pick another song (`startSwap`), and for `cant` **Try again**, which makes it again
  (`client/song/remake.ts`, `POST /api/process`). The same turn reads "Can't make your song" (or "Held · can't make
  songs now") on the Now bar, with no I'm ready, and its line row (C-ROW-08) has Try again · Pick another, Remove in
  ⋯; a held row has Pick another. Search lists a `cant` song apart with its Add off, and an add of a held song says
  "held for now". `cant-make-new-screens.spec.ts` drives it with a worker that fails the stems.

### Removed from the room (S-08)

`/removed` (`(moment)`) says who took you out of the room, that your songs left the line and your playlists stayed,
and offers Back to the start (`/join`) and a quiet Join again (`/join/{code}`). Both replace the entry.

- `room.removed-you {by}` reaches the phone from any page, `/turn` included. `connectParty`'s `onRemovedYou` reads
  the remover's first name, the room code and your own singer id from the store at once, then goes to `/removed` with
  them in `page.state.removed`, replacing the page it was on (AR-30). A cold load has none, so it reads "Someone" and
  Join again goes to `/join`. Opened while joined, the guard sends `/removed` home.
- The removal closes the phone's socket for good. For the remover's 10-second Undo (D-24, plus the server's 2 s grace),
  the page asks `/api/me` once a second (`restoreCheck`, `src/lib/client/moment/restored.ts`). Only your own singer id
  back is the Undo: it toasts "You're back in the room." and replaces itself with `/`. A joined answer for someone
  else (a rejoin in another tab, #2471) stops the asking and says nothing. Who was removed, and until when, are kept
  in `sessionStorage` (`enc.removed`) from the removal itself, so a reload inside the window still asks. shortcut: `/` is the old home until switch group 1 (#2000), so its toaster shows that toast; a push
  replaces the polling once a removed phone keeps a socket.
- The dev fixture door's `?state=removed` stands in for `page.state` (`src/lib/server/fixture-removed.ts`): the host,
  else Alex, and the moment's code. Its parity pairs are `/removed?at=theo&state=removed` and `?at=duet`.
- shortcut: `/join/{code}` is G-03's route, so until it ships Join again with a code lands on S-03.

### Can't make songs right now (S-10)

`src/lib/client/cantmake/CantMake.svelte`, the pure parts in `cantmake.ts`. A full page over whichever `(client)` page
it was opened on, as a shallow state of that URL (`page.state.sheet === 'cantmake'`, AR-33), so Back or Escape pops
it and leaves the page as it was. The `(client)` layout mounts it, loaded the first time it opens (AR-08), and makes
the page beneath `inert` while it shows. The Now bar stays above it.

- **It reads only the party store.** The box can't make songs while `room.boxWarnings` carries the maker warning: the
  server's `make` check arrives as `{ id: 'make', key: 'maker' }`, and the fixture door's `maker=off` sends the same.
  The rows are the line's `held` turns, in line order, "Your song" or "{name}'s song" (both
  names for a duet). When the warning clears it turns to Made again in place: the ok plate, "Being made" over the
  turns now being prepared, and no admin note.
- **The admin note** names `room.boxAdmin` when the box has an admin account, else "The box's admin was told."
- **See songs that are ready** goes to `/browse/room?f=ready` (G-07 with Ready now).
- **`?state=cantmake`** (D-32) opens it on a page's first load, on that same entry; its close then replaces the page
  with Discover, as a cold drawer does.
- shortcut: The line's "Held: songs can't be made right now" link (G-20) opens it with `lazySheet('cantmake').open()`
  once The line is built. The wide layout is phase 5.

## The television surface

The TV is a ten-foot, gesture-poor, unattended surface. It is not a wide phone, and the rules below are
the ones an innocent edit breaks.

### The new TV (ENC-TVF-001)

The redesign's TV is built beside the old one. In a previewed box (DL-BLD-58), `/tv?ui=next` is the new TV and plain
`/tv` stays the old one, so a box trying the new phone screens keeps a TV that plays. `src/hooks.ts` reroutes
`/tv?ui=next` to its own route, `src/routes/tv/next`, so the new TV is its own chunk and the old `/tv` page's bundle
doesn't grow; that route sends anyone not previewing back to `/tv`. Its page renders `src/lib/tv/TvApp.svelte`.

- **Its own stylesheet (#2598, TV-13/TV-14):** `next/+layout@.svelte` resets past the `/tv` layout, so the new TV
  never loads `tv.css` or `app.css`, whose global Tailwind rules (blurs, filters, `transition: all`) the TV
  denylist forbids. It imports `lib/tv/next.css`: the design tokens and faces, `glow-tv.css`, and the base rules it
  had from `app.css` (no margin on the page, `border-box`, the body face), scoped to `[data-tv-root]`. Its CSS
  has 0 denylist findings (`css-baseline.mjs --tv` over the files it loads).

- **First paint (TV-41):** the load sets the TV cookie as the old page does and returns `app.tvPageSnapshot`, the `TvSnapshot` this screen's socket would be sent
  (built by the room channel's own `tvSnapshotOf`, with no socket), with the ring's epoch and rev. The right scene
  and the room's real data paint before the socket connects.
- **The store** (`tv-store.svelte.ts`) holds that snapshot. The socket's snapshot of a newer moment replaces it; one of
  the same moment writes only the fields that differ (this screen's seat and its own state), so nothing flashes.
  Deltas apply through `applyTvDelta` (`tv-apply.ts`, the inverse of the server's `diffTv`) after the coalescer:
  at most 4 batches a second, `tv.now` at once, two `tv.patch` in a batch merged in the first one's place.
- **The socket** is the page's one PartyClient with `role: 'tv'` and the store as its `tv` sink, dialled at
  `location.origin` (TV-46).
- **The shell (TV-47):** `?shell=android` is read once into `tvEnv().shell` (`env.ts`).
- **The frame (ENC-TVF-002):** while the new TV is up, `html` is `font-size: min(100vw / 60, 100vh / 33.75)`, so
  `1rem` is 16 px at 960 × 540 and every length is rem (TV-01, TV-02). The root is `position: absolute`, not fixed: a
  fixed root is promoted itself as soon as anything inside it is (a hum), one layer more on every screen (TV-71). It
  holds the phase backdrop (opaque, never a promoted layer) and the one scene, inset by `size.tv-safe-x/y` (48 / 27 px, TV-05). Type uses the
  `font.size.tv960.*` tokens, never under 20 px (24 px for sentences, TV-06).
- **Which screen (TVS-06):** `screenOf(snapshot, local)` in `screen-of.ts`, in the table's order: offline over 3 s and
  not mid-song is T-16, then shut out (T-15), blocked sound on the main screen (T-07), a copy's board or words role
  (T-13, T-14), then the scene. It is on the scene as `data-screen`. TVS-06 names the file `$lib/tv/screen.ts`;
  that is still the old TV's chooser until the switch PR, so the new one is `screen-of.ts`.
- **One loop, one clock (TV-29–31, TVS-25/26, ENC-TVF-003):** `frame.ts` owns the page's one `requestAnimationFrame`
  chain. Register with `onFrame(fn, { fps?, once? })` (it returns the unsubscribe); a lower `fps` is throttled off that
  chain, and the chain stops when nothing is registered, so an idle screen requests no frames. A callback writes the
  DOM, a canvas or a WAAPI `currentTime`, never `$state`. Everything else timed is `rotation-clock.ts`'s `tvClock`:
  one 6 s `setTimeout` chain advancing one rotator a tick, alternating slot `a` (ideas, Up for grabs, crate) and `b`
  (the ticker), plus deadline holds (`holdUntil(expiresAt)` for a notice, `hold(TV_HOLD_MS.codeRefresh)` and the
  rest). `lifecycle.ts` stops both on hidden or `pagehide`, with the audio clock (`audioClock.hidden()`: the context
  suspended, the wake lock let go), and restarts them on visible, holds to their own deadlines. Back from a hide it asks
  the server for the room whole (`PartyClient.resync()`, `{t:'resync'}`; offline, a redial), so the screen repaints
  from that snapshot (TV-43, TVS-34). A reload rebuilds every screen from the server's first paint and snapshot (TV-44).
  ESLint (`config/eslint-surfaces.mjs`) rejects `requestAnimationFrame`, `setInterval` and `requestIdleCallback`
  under `src/lib/tv/**` and `src/routes/tv/**` except in `frame.ts` and the old TV's files, which the switch PR deletes.
- **D-pad, focus and Back (TV-37–40, TVS-30–33, ENC-TVF-006):** `focus.ts` is mounted once by `TvApp` on the scene.
  `focusPlanOf(screen)` is each screen's `{ primary, fallback }`; only T-07 has a primary, its button
  (`[data-tv-primary]`). The first arrow or Enter with nothing focused focuses that primary; a focused node that
  leaves the scene hands focus to `body`. Back, Escape and media keys are never handled (no `history.back()`, no
  `preventDefault()`), and a screen with no control has no focusable element (TVS-33). The ring is
  `0.1875rem solid var(--enc-color-accent-focus-tv)` with the same offset, in rem so it scales with the root
  (DL-BLD-70).
- shortcut: the T- screens, the band, the cheer lane and the host chip mount in the frame as their tasks land; the
  page's sound is unknown until the audio clock (ENC-TVF-004); `?ui=next` goes with the TV switch PR, which deletes
  the old page.

### T-02 Lobby / between songs (ENC-TVL-602)

`src/lib/tv/lobby/`: who's here, who's next, a song idea and the night's facts, between songs. `T02Lobby.svelte` lays
it out at 960 × 540 in rem; every rule it shows by is a pure function of the `TvSnapshot` in `lobby.ts` (unit-tested):
the phase look (warm-up, peak, late, last call), the sign (UP NEXT with someone next, else OPEN; late none; LAST CALL),
"Nice one" only after a song that ended normally (R4C-11), the line card's title, the phase card, the box line and the
open duet.

- **Two columns over Who's here,** in a `minmax(0, 1fr)` row so they never push it out of the safe frame. Each fits by
  its own overflow once per change on `frame.ts` (`watchFit`): the left drops "Nice one", then the "Next up" label,
  then folds the song line to one line, then drops the phase card, so it never cuts a box (#2734);
  the right folds line rows from the bottom into "+ n more in the line", one row kept (under a T-06 band, which takes
  60 px, none: at 1.3 the card may fold to its title and "+ n more", #2761). Text clamped at two lines
  (the hero, the song line) is clamped on its own box, so a hidden line never reads as cut or overlapping.
- **The warm-up join card:** the QR plate is 120 (`min(7.5rem, 12.5vw)`, a frame box that 1.3 doesn't grow), beside
  "Join at …" and the code, which wrap inside the column.
- **The parts:** `LineCard` (C6 on the TV, keyed rows, "Picking another song" and the quiet On hold tag), `IdeaCard`,
  `Rotator` (one child at a time on `tvClock`'s slot, a 420 ms opacity fade, a swap under reduced motion) and
  `WhosHere` (1-4 chips, 5-8 `fitRow`'s fit, 9 and up the bubbles and "n here"; the host chip last; a newcomer lit for
  the join flourish; a live notice takes the row, TVS-17).
- **The snapshot's turns** carry their song, a `picking` or `held` state and an open duet (`TvTurn`), and
  `boxWarnings` is always a list.
- **Fixtures:** `?state=T-02` puts any moment between songs (the song on stage just ended, so "Nice one" names it);
  `T-02/open`, `T-02/join` and `T-02/held` add an open duet, a newcomer and a held next song.
- shortcut: the ticker (Rotator b) and the ideas wait for their feeds, which the server sends empty today (D-17's
  recap, D-10's shelves); with none the screen is section 12's "Ideas empty" row. Room notices are the server's live
  queue, so `T-02/notice` isn't a fixture yet.

### TV component variants (ENC-TVF-008)

The TV's own versions of the shared parts, under `src/lib/tv/`, with TV copy from `en-tv.ts` (never the phone
catalogue) and no `qrcode`. They are shown together in the gallery's `TV-parts` section, at 960 × 540.

- **`chips/TvChip`** (C7): first name only, each name a `<bdi>` capped at 7.5 em then "…" (180 px on a 24 px chip,
  TV-09); a duet is two avatars and "&"; `showHost` adds HOST; `lit` is the Ring in the singer colour, dimmed by the
  phase (TV-19); `arriving` is the Ring at full strength. The stage uses it in place of its old stand-in.
- **`chips/TvBubbles`**: up to 8 newest, 40 px, overlapped 12 %; one image labelled with the count, each colour with
  its name beside it for the colour-name rule; a newcomer is Ringed and named.
- **`qr/TvQr`** (C14): draws `snapshot.room.qrSvg` by reading its viewBox and path back (`tv-qr.ts`), on a cyan-Ringed
  plate whose squares never glow (TV-18); the attract, mid and corner sizes are frame boxes; overlays for success,
  expired, waiting and full.
- **`signs/SignPlate`** and **`signs/NeonWord`**: a lit sign is the Ring in its colour, an unlit one its dim border.
  NeonWord's static 4 px text glow is only at `sign` or `heading` size and never with `stage` (T-04, T-14), so no lyric
  computes a text-shadow (TV-70).
- **`notices/HostChip`** (TVS-19): nothing with no host; the house, avatar, name and "is host", a padlock when any
  control is locked, and with `sayLocks` the locks in words ("Skip, Line locked", or "Everything is locked").
- shortcut: the arriving and catching flickers are the `glow-flicker` extra's (`tv/glow-flicker.ts`, ENC-TVX-102:
  NeonWord's `flicker` and WhosHere's `flicker` props); NeonWord's halo is its
  `::before`, whose opacity `hum` breathes, left unpainted (no gradient or blur on the TV) until the glow atlas's
  sprite lands (ENC-TVF-012), so it requests no image.

### The TV's audio clock (TVF-004)

`createClock()` (`src/lib/tv/clock.ts`) is the new TV's one AudioContext and the song clock (04 §5). The page makes
one and keeps it. It keeps `playhead-sync`'s jump rule, `audio-latency`'s hint and delay, and `wake-lock` behind one
module, and it is unit-tested against a fake context, lock and timer (`clock.test.ts`).

- **One context (TV-32):** made on the first song (or T-07's tap) with `latencyHint: 'playback'`, unless
  `?audioLatency=` asks for another. It is resumed when suspended and never remade per song; only a context someone
  closed is made again, and a song playing then carries its position over to the new one. UI sounds play through
  `context()` (TV-35): T-08's tone is the first.
- **The clock (TV-33):** `songSec()` is what the room hears: the song's position at `play(fromSec)` or `sync()`, plus
  the context's raw `currentTime` since then, less `outputLatency` and `baseLatency` (a missing one counts as 0). It
  holds at `fromSec` until the room hears the start, then stays that delay behind the context. `pause()` holds it and
  `play()` goes on from there. `sync(reported)` moves it only on a real jump or a restart to 0 (`seekPlan`).
- **The key (TV-34):** `setKey()` changes what the screen shows at once; the audio graph follows on its own.
- **Wake lock (TV-45):** held while a song plays, released a minute into a pause (`PAUSE_RELEASE_MS`) and at once by
  `stop()`. A hidden page loses it, and `keepScreenAwake` takes it again when visible while still held.
- **Hidden (TV-43):** `hidden()` suspends the context (if one was made) and lets the lock go; `shown()` resumes it and
  takes the lock back if a song still plays. The page's one clock is `audioClock`, which `lifecycle.ts` drives.
- shortcut: nothing reads the song clock yet. The new TV's player and lyrics (T-04) read `songSec()` instead of an `<audio>`
  element's `currentTime` when they land; until then the old TV keeps its own contexts (`chime.ts`, `pitch-shift.ts`).

### The TV's lyric engine (TVF-010)

`src/lib/tv/stage/lyricsEngine.ts` (04 §4.2) drives C11's lyric rows from the song clock. `buildLines(doc, duet)`
turns a `LyricsDoc` into the stage's built lines once per song, and `createLyricsEngine({ clock, lines, onLine,
onCount })` animates them. `LyricStage`/`LyricRow` take it as `engine`; without one they draw a still `sung` frame.

- **Rows (TV-08):** a line over 28 characters splits at the word boundary nearest its middle, into two rows at most.
  Each row keeps its words' times and letter ranges. A row that still overflows (one long word) is the stage's fit:
  it steps down to the dim size, then wraps, never clips.
- **One pair, on the lit row only (TV-20, TV-21, 04 §4):** as `LyricRow` mounts a line (one line ahead), each row
  hands its `.ly-wipe`, `.ly-fill` and base text node to the engine, which measures each word's edges once (one
  `Range` per word) and keeps the row's keyframes: the clip's `translateX` reaches each word's left edge at its start
  and its right edge at its end, and the fill mirrors it. The pair itself exists only while its row is lit: a line's
  first row from when the line is current, a later row from one check before its first word, each to its last word.
  Chrome composites a paused or delayed animation too, so this is what keeps a two-row line to one wipe. Out of its
  time a row rests by its own style (`.row[data-live]`): a first row sung, a later row unsung. Fill is `backwards`
  only, so nothing lingers (TV-73). The lit line is painted after its siblings and a line's rows sit a hairline
  apart, so a running wipe promotes no other row for overlap.
- **The clock (TV-22, TV-23):** one `frame.ts` callback at 10 fps reads `clock.songSec()`. It moves `onLine` at most
  once per line, the moment a line's last word ends (in a gap the next line is current), so a sung line never rests
  on show. It corrects an animation only past 50 ms of drift. Pause and play pause and play the same animations;
  `resync()` (a seek or a key change) puts every pair back on the clock. Nothing runs per word: no class, attribute
  or custom-property write while a line plays.
- **Parts and the countdown (TV-24, TV-25):** a duet's lines take the document's parts when every line has one, else
  party.js's pattern (`DEFAULT_PARTS`, as `parts()` reads it). `onCount` hears the seconds to the next line, at most
  once a second.
- **Tests:** `tests/unit/lib/tv/lyrics-engine.test.ts` (the build, the keyframes, the driver on a fake clock and fake
  animations) and `tests/component/c11-engine.spec.ts`, on the C11 gallery's live case (`?case=live`, a clock driven
  through `window.encLyricClock`).
- shortcut: nothing mounts it on `/tv` yet: T-04 does, with the §8 perf traces on the build. The room's lyric look
  (TV-49) and the nudge are T-04's too.

### The mid-song lyric stage (T-04)

`src/lib/tv/screens/T04Stage.svelte` mounts C11's `LyricStage` for scene `singing` on the new TV (`/tv?ui=next`).
The views it reads off the TV snapshot, the LyricDoc conversion and the song clock are in `screens/t04.ts`.

- **Lyrics:** once per turn the screen reads `now.lyricsUrl` (D-47's `LyricDoc`), builds the lines (`buildLines`) and
  starts the TVF-010 engine on them. The previous turn's engine and lines go with it. While the doc is on its way
  the region is empty; "No lyrics for this one." is only for a turn with none.
- **The lyric look (D-44 `tvLyrics`, #2558):** `stage/lyric-look.ts`. T04Stage takes `room.settings.tvLyrics` at the
  next line change, or at once while no line is being sung (no lyrics yet, an instrumental gap), so words never jump
  mid-line. `lines` sets the rows around the sung one: `0` it alone, `1` one each side, `2` one behind and two
  ahead (the default: T-04's owner decision). `size` (Big 80 %, Bigger, Huge 125 %), `font` (Sign or Plain) and `caps` reach LyricRow as
  `--ly-scale`, `--ly-face` and `--ly-case`, and the rows are re-made on a change so each is measured again. `line`
  lights the sung line whole with no wipe. `nudge` moves only the lyrics' clock (`nudgedClock`), never the progress.
  shortcut: `bounce` draws as `fill` until the ball is built. Tests: `tests/playwright/specs/probe/tv-lyrics-look.spec.ts`
  and `tests/unit/lib/tv/lyric-look.test.ts`.
- **Paused:** "Paused by [Sam]" is T-06's band over the scene only, over the top band; the stage draws no line of its
  own and keeps no row for one. The Paused band wins over room notices: the top band shows none while paused, and a
  notice live then waits and shows on resume for its whole window from then (`stage/pausedNotices.ts`), so none is lost
  under the band; the re-timed copy replaces the server's own, and a later pause holds it again. Paused, the lines sit a little closer, and if current and next still overflow (a two-row current line over a
  two-row next one at ×1.3) the current line steps down to the dim size; current and next always stay. The first fold
  runs from the stack's ResizeObserver, whose first report comes after the frame's layout and before its paint, so
  the mount's task forces no layout (#3077); a re-run (a line change, a pause) folds at once, so no frame paints
  unfolded.
- **The player (TV-32, `stage/stageAudio.ts`):** the page has one `<audio>` element and one TVF-004 clock, made on
  the first song and kept for every song after it (`stage/page-audio.ts`). T-03 builds the graph during the intro,
  a task after its first frame (`prepareStageAudio`, #3077), so T-04's arrival doesn't; nothing plays until T-04's
  `update`, which asks for the context again so a suspended one resumes. With the intro off, T-04's first `update`
  builds it. The graph is built once: element source,
  instrumental and guide gains, the pitch worklet (TV-34, the key at the same tempo), an analyser tap, the output.
  The room's `now` drives it: the file (the guide mix when the guide level is up, else the stems), play, pause, a
  real jump, the key and the guide level. A new file seeks to the room's playhead once its metadata is in. The old
  TV's player is untouched.
- **The clock:** the lyrics and the progress read the audio clock, so they follow what the room hears. A new song's
  clock stands still at the room's playhead (`hold()`) until the room hears it, so a TV loaded mid-song with no sound
  yet shows that moment (its progress, and Get ready in the last 20 s, #2890), and a song replacing one still playing
  (a skip straight to the next turn) doesn't run its progress before its sound starts. The server
  render has no Audio and reads the server's playhead (`playheadClock`). Both anchor on core's time, the page's
  `serverClock` (`positionAt` is stamped on core's clock), and when its offset moves the player goes back to the
  room's playhead if the song is off it, so a TV whose own clock is off still plays in place.
- **Stalls:** a wait over 1 s shows Catching up (cleared after 1 s of play). At the shared watchdog's retry time the
  file is reloaded at the room's playhead; only at its fail time is the song reported `failed`. Telemetry goes out
  as `tv:telemetry` frames.
- **Bottom band, live:** with a `clock`, the progress is one linear WAAPI `scaleX` per segment (re-made only on a
  pause, resume or seek; no transition, no style write, TV-69). The elapsed time and Get ready come from one 1 Hz
  `frame.ts` callback that writes a text node and one attribute, each only when it changes. So T-04 has 2 frame
  users: the engine's 10 fps check and this.
- **Cheer lane (DL-BLD-51):** `CheerLayer`, 150 px right of the lyrics (which are 698 wide), always present, a static
  foot icon. The top band no longer has a cheer pill. The TV snapshot's `cheers` (D-06) feeds it: `stage/cheerQueue.ts`
  keeps the bursts not yet shown (8 at most, TVS-24; the ones the screen first painted with are history, so a reload
  floats none), and the lane floats one chip at a time, reaction icon and first name, over 1.44 s, the next carrying
  the ones that waited as "+N". Late at night, or with `cheers` off on screen, no chips.
- **`hype-meter` (D-48, ENC-TVX-105):** with the extra on, the lane carries `tv/extras/hype-meter/` (loaded only then,
  see TV extras below): a thin meter on its inner edge, each new cheer adding 1/12 and the level falling back over
  ~4 s (`level.ts`), its `scaleY` step-written by a 4 fps `frame.ts` callback (no animation, no layer of its own);
  and, once the meter has been full, "The room loves this!" (`tv.cheer.peak`) at the top of the lane, `scale` +
  `opacity` over 1.5 s on a solid plate, then not again for 20 s. The flare takes the flourish slot, so a chip waits;
  under reduced motion it just appears. Tests: `tests/playwright/specs/tv/hype-meter.spec.ts`,
  `tests/unit/lib/tv/hype-meter.test.ts`, `tests/playwright/specs/tv-perf/extras/hype-meter.perf.ts`.
- **`dense-cheers` (D-48, ENC-TVX-103):** with the extra on (and motion allowed), the lane's one chip in flight is
  replaced by the fountain in `tv/extras/dense-cheers/` (loaded only then). It flies up to 6 chips in at most 2 groups.
  Each group is one element carrying up to 4 chips (`stage/CheerChip.svelte`, the same plate as the base chip) and
  rises as one piece, `transform` + `opacity`, linear, 1.44 s. A group leaves once the last has cleared its own height
  (`fountain.ts`); with no cheer slot left, what still waits rides on the last chip as "+N". A group holds one of the
  lane's two cheer slots: the flourish slot (which Get ready's brighten or the hype-meter's flare may take, ending
  that group) or `frame.ts`'s `laneSlot`, the lane's own, which no brighten waits for. Under reduced motion and late
  at night the lane is as base. With `hype-meter` also on: ≤ 5 layers, ≤ 6 animations, ≤ 2 cheer slots, the flare
  taking one. Tests: `tests/playwright/specs/tv/dense-cheers.spec.ts`, the "with dense-cheers" case in
  `hype-meter.spec.ts`, `tests/unit/lib/tv/dense-cheers.test.ts`, `tests/playwright/specs/tv-perf/extras/dense-cheers.perf.ts`.
- **One flourish at a time (TVS-28a/b):** `frame.ts`'s `flourish` slot. Get ready's brighten takes it (ending a chip in
  flight); a chip asks for it and waits while another holds it. `dense-cheers` adds the lane's second slot.
- **On screen (D-44 `tvOnScreen`, #2558):** read from `room.settings` (snapshot and `room.patch`), applied at once.
  `progress` off drops the track; `next` is `always`, `off` (no slot) or `end`, which keeps the slot's box hidden until
  the last 20 s; `cheers` off empties the lane but keeps its box. The join mark is `joinShow` (`src/lib/tv/on-screen.ts`):
  mid-song the QR only with `qr: always`, else the code alone when `code` is on. Between songs the corner QR
  (`TvQr`'s `show`, on T-02, T-03, T-05, T-08, T-09 and T-11) hides only with `qr: off`. The join panels of T-01,
  T-02's warm-up join card, T-10, T-13 and T-16 always show. Tests: `tests/playwright/specs/probe/tv-onscreen.spec.ts` (a
  phone's save redraws the stage), `tests/playwright/specs/tv/tv-onscreen.spec.ts` (the defaults) and
  `tests/unit/lib/tv/on-screen.test.ts`.
- **Layers:** the lit line and the lyric stack paint above the bands, the lane above them (so a chip promotes nothing),
  the Next up pill above the stage's middle (so its brighten does not), the progress track above its band, and
  SvelteKit's announcer under the frame. A row's clip-and-mirror pair counts as one layer (04 §4.2, TVS-28a), so T-04
  stays within 4 through a two-row line with the progress, a cheer wave, a notice and Get ready in the same second.
- **Dev fixtures:** a fixture's song on stage plays on from when it loaded (`FixtureTvFacts.loadedAt`), and the door
  serves its turn's lyrics (`fixtureLyricDoc`: party.js's invented lines, one every 4.5 s). Its song is
  `/media/fixture/stage.wav`, which the tests route to a known tone (`serveAudio`, with byte ranges so a seek holds).
  `?state=T-04/paused`, `T-04/soon` (15 s left), `T-04/key-up` (+2), `T-04/notice` (a host lock notice for its 5 s)
  and `T-04/nolyrics`; `reactions=30` (TVS-40) sends a cheer wave.
- **Tests:** `tests/playwright/specs/tv/t04-stage.spec.ts` (layout, text fit over every state, crowd and host, rows,
  the engine's mutations and pairs, Next up, the cheer lane, paused, D-pad, budgets through a wave, progress, no
  lyrics, and first lyric-ready: a warm second load's `enc:first-lyric` mark, which the engine sets once a page as
  its first lit wipe plays, under 1.5 s, TVS-44), `tests/playwright/specs/tv/t04-audio.spec.ts` (the audio is real: decoded bytes climb, not silent, 440 Hz
  in key and two semitones up at +2 at the same tempo, a stall recovers), `tests/playwright/specs/tv-perf/t04.perf.ts`
  (the §8 traces at both rates), `tests/unit/lib/tv/t04.test.ts` and `tests/unit/lib/tv/cheer-queue.test.ts`.

### The TV's server clock (#2771)

`serverClock` (`src/lib/tv/server-clock.svelte.ts`) is the new TV page's view of core's clock, so a screen timed off a
server time shows the same moment on every TV (T-12's reel; T-03's countdown and T-04's line next). On each socket
open, TvApp sends a burst of 5 `tv:ping`s a quarter-second apart, then one every 30 s; each `tv:pong`'s `wallAt` (core's wall clock,
the one its deadlines are on, not the monotonic `serverAt`) adds a sample to `ClockOffset` (`copy-clock.ts`, the old TV's copies use the same one), and the least-queued of the last 8 sets
`offsetMs`. `serverClock.now()` is this page's `Date.now()` plus that offset (none until the first pong), and
`offsetMs` is reactive, so a screen re-reads once it lands. Unit-tested against a fake clock (`server-clock.test.ts`).

### The measured fit (ENC-TVF-005)

`src/lib/tv/fit.ts` (TV-10, SHARED §5); the gallery's `TV-fit` section shows a Who's here row of 20.

- **`fitRow` / `fitCol`** show every item that fits and hide whole items from the oldest end, at least one and never
  the `keep` (the host chip, last), writing "+ n more" into `more`. Text is never shrunk. A pass reads every size
  first and writes after, so it forces no layout between them. A hidden item keeps the size it was last shown at.
- **Once per change (TVS-15):** `watchFit(row, pass)` runs `pass` once just after the next frame (`frame.ts`
  `once`, then a 0 ms timeout, so its reads never force a layout inside rAF), and again when the row's parent
  resizes, the root font size or the visual viewport moves (font scale) or the faces load (`loadingdone`, and
  `fonts.ready` only when it mounts mid-load: Chrome updates style for that getter, #3067); membership and name
  changes call its `refit`. Nothing runs while nothing changes. The parent must be sized by the frame, not by the row.
- **Text measured once (TVS-15a):** `textWidth(text, font)` measures on one offscreen canvas and keeps up to 500
  widths. `clearMeasured()` (faces, font scale) also marks element sizes stale, so the next pass shows and measures
  the hidden items again: one layout then, never on an ordinary pass.
- **Tiers (04 §3):** `hereTier(count)`: 1–4 full chips, 5–8 the fit, 9 and up the bubbles.
- A fitted row's CSS needs `> :global([hidden]) { display: none }`, since an item's own `display` beats the browser's
  `[hidden]` rule.
- shortcut: `fitLys` (the lyric stack's fold) comes with the lyric engine (ENC-TVF-010); the screens wire their rows
  as they land.

### TV room notices and the band (ENC-TVF-009)

The server holds the TV's notices (`server/tv/tv-notices.ts`, D-21), so a reload inside a notice's 5 s shows it again
until its `expiresAt`. Each carries `name` (`{b}`), and the snapshot's `people` carries every live notice's actor.
The rules are pure, in `src/lib/tv/notices/queue.ts`, and the screens read them rather than keeping their own queue.

- **Where:** `noticeSlot`: T-04 shows it in its top band, in the title's place. T-07, T-08 and T-13 to T-16 show none.
  Every other screen shows it in its own bottom row.
- **What:** `noticeAt` gives the newest live notice and how many others are live. Two never overlap: the row shows
  "+n more", and the top band shows the newest only. Skip, pause and `fail.tv` are bands, never notices.
- **The sentence** (`NoticeSentence`): the actor's `TvChip` inside it (`sm` on top, `md` in a row), `{b}` as a plain
  `<bdi>`, from the `en-tv.ts` sentence split where the nodes go. `release` and `open` lead with the host icon and
  name the actor on a second line.
- **Leaving:** `RoomNotice` (a row) and `TopBand` each hold the TV's one clock to the next `expiresAt`, so a notice
  leaves on time with no frame from the server, and the hold stops while the page is hidden.
- **The band** (`bandAt`, for T-06): one at a time. Paused holds until the pause ends; otherwise the newest live
  timed band wins, and Couldn't play > Skipped > Last call > Connected again breaks a tie. None shows on T-07, T-08,
  T-13 to T-16, and Couldn't play waits while T-05 is up (R4C-12). One that lands then is held (`holdFailed`) and
  gets its whole 5 s from when T-05 goes, once per notice (#2795). Only one is held: a second couldn't-play during
  the same T-05 is dropped (it shows by its own `expiresAt` if any of it is left). T-06 below draws it.
- **In the gallery:** `TV-notices` shows each form. `tests/component/tv-notices.spec.ts` checks them, the expiry and
  the budget; `specs/tv-perf/notices.perf.ts` runs the throttled trace at both CPU rates.

### T-06 Notice band (ENC-TVS-606)

`src/lib/tv/notices/NoticeBand.svelte`, mounted by `TvApp` over whichever screen is up, never a screen of its own.
Which band shows is `bandAt` (above).

- **Layout:** a flat plate 0 → 75 across the whole frame with a 3 px edge in its kind's colour, no blur and no
  shadow; the row (icon, then the sentence with the actor's `sm` chip inside it) sits in the safe frame, one line, the
  sentence ending in "…" only as a last resort. `role="status"`; it never takes focus.
- **The scene under it:** while a band is up the scene starts at y 87 (`.scene[data-band]`, one write per band, no
  transition), so every screen refits to what is left. T-02 drops its sign plate and its left column takes that row.
- **Kinds:** Skipped (`notice.skip`, one chip, no "Next up"), Paused (`now.pausedBy`, until the pause ends), Couldn't
  play (`fail.tv`, plain first names, SERVER.md "The failed-song band"), Connected again (the socket back after T-16,
  2 s), Last call (the last song's intro, 5 s).
- **Lifetimes:** one `tvClock` deadline at the next band's end (the server's `expiresAt`, or a local window's), so a
  band leaves on time with no frame; nothing schedules frames.
- **Motion:** one 320 ms opacity fade in (`ui`), none under reduced motion; it unmounts with no exit.
- **Fixtures:** `T-06/skipped` and `T-06/failed` (E2E.md); Paused is `paused`, Last call `T-03/last`.
- shortcut: at ×1.3 T-02's line card can't keep its one row under a band (#2761).

### T-01 Attract (ENC-TVL-601)

`src/lib/tv/screens/T01Attract.svelte` on `/tv?ui=next` for scenes `attract` and `waiting`; its states and words are
`screens/attract.ts`, pure.

- **Layout:** the 288 px QR plate (a frame box, `min(18rem, 30vw)`) and the copy column 48 px apart, centred in the
  safe frame; the host chip in its bottom-right corner, with the column kept clear of it.
- **States:** the box starting (`waiting`) wins, then the room full, then a code change (the old code struck for 4 s),
  then a newcomer ("Joined" and their chip for 2 s, restarted by the next). Both holds are timeouts started by a
  change while T-01 is up, never by the first paint. The OPEN sign is lit and the hero's halo hums only while the
  door is open (default, joined); otherwise the hero takes the dim cyan and the live row a spinner. AT-03,
  self-ruled: the hum follows §4/§5, so it runs only while the door is open, not in every state as AT-03's text says.
- **Fit (TVS-14):** `fitCol` on the column drops the live row, then the address, then the sign; the hero, the code,
  the newcomer chip and the QR stay.
- **Fixtures:** `?state=T-01` makes any moment the doors (not started, nothing on stage), so every state runs at every
  crowd (`TV_SCREENS`); `T-01/joined` brings Theo in (where he's here already, the moment's newest), and each repeat
  adds one more newcomer.
- **Notices:** a live room notice takes the live row's place (`RoomNotice`, row mode).
- shortcut: with `glow-flicker` on (ENC-TVX-102) the Joined plate and the chip each flicker once (`tv/glow-flicker.ts`;
  the plate whole, its ring being its border); at base, or under reduced motion, both simply show.

### T-08 Test screen (ENC-TVL-608)

`src/lib/tv/screens/T08Test.svelte` on `/tv?ui=next` for scene `test`: from a test sound on Ready for tonight until
the room answers "Did you hear it?" or 30 s pass (SERVER.md "Setup checks").

- **Layout:** two columns, .7fr / 1.6fr, from y 120 under the corner QR. Left, the sound ring (120, a 3 px
  `accent.add` ring, no glow), the title and the ask; right, a dashed box with the kicker, a current lyric sample at
  48 px with its first words sung (`LyricRow`, static), a dim one at 32 and the smallest sentence at 24. The samples
  are `tv.t08.sample`, party.js's first two lines.
- **The tone (TV-35):** TvApp plays it on entering T-08, and again for a `tv:chime` while T-08 shows (a second test).
  `tone.ts` renders the chime's two bells once on an `OfflineAudioContext` and plays the buffer through `audioClock`'s
  context with one `AudioBufferSourceNode`; no `<audio>`. A context that won't resume reports `tv:audio` blocked, so
  the server shows T-07.
- **Motion:** the ring's `::before` pulses (scale 1 → 1.45 and opacity, 1000 ms) only while the tone plays, painted
  above its neighbours so it promotes nothing else; at rest nothing runs. Reduced motion: no pulse.
- **Fit (§3):** at a larger font scale the box drops the dim sample, then the kicker; the left column rises into the
  free space beside the QR rather than past the safe frame (a shrinking spacer).
- **No notices, band or host chip; nothing to focus.**
- **Fixtures:** `T-08` (E2E.md "Fixture moments").

### T-09 Phase change (ENC-TVL-609)

`src/lib/tv/screens/T09Phase.svelte` on `/tv?ui=next` for scene `phase`, the server's 8 s card between songs (D-22);
its words are `screens/phase.ts`, pure.

- **Layout:** one centred column, 16 apart: the sign, the phase word (96 px, a static halo in orange, pink or lilac),
  the sub-line and Up next (the singer's chip and the turn's own `song.title`, 2 lines then "…"; a live room notice
  takes its place); the corner QR top-right, the host chip bottom-right.
- **Signs (R4C-10):** OPEN at warm-up and LAST CALL late at last call, each lit and catching once (`SignPlate
  catching`, 1.2 s of opacity steps, painted over its neighbours so nothing is promoted with it); none at peak.
- **The change, at base (TVS-07, TV-26):** the backdrop is the root's own solid phase colour, so it repaints at once
  with the accents (`data-phase` on the root). `PhaseVeil`, over the scene, fades the old phase's colour out over
  320 ms and unmounts on a timeout: one promoted layer for a third of a second, none on the first paint.
- **Dim at late night (D-44 `tvDimLate`, #2558):** on (the default), late night is dimmer and slower on every screen:
  its tokens' glow strength, hum, room spill and back wall. Off, `TvApp`'s root carries `data-dim-late="off"`,
  which sets those four late tokens to peak's, so late night keeps its colours but not its dim. Set on the tokens
  themselves, so PhaseVeil's fade out of late night agrees. From `room.settings` (snapshot and `room.patch`),
  applied at once. Test: `tests/playwright/specs/probe/tv-dim-late.spec.ts` (a phone's save, in a real room).
- **Behind the lyrics (D-44 `tvBehind`, #2558):** `src/lib/tv/behind.ts`, applied at once from `room.settings`.
  - `one`: the night's colour alone, the backdrop as it is.
  - `beat` (Song colours, the default): while T-04 is up and the song has a picture, the backdrop's image is
    `songWash` of `Now.beat.palette`, three soft linear gradients (never radial, RoT §3.2.3) scaled by the phase's
    glow strength, so Dim at late night dims it too. A song with no picture shows the night's colour. No animation is
    added: the beat dots already pulse in the stage's flourish slot. The `theo` fixture's song has a palette, so
    T-04's budget and paint checks at Theo's run under the wash.
  - `viz` (Visualizer): T-04's band behind the lyrics (`stage/StageViz.svelte`; T-14 has none). With the box's
    `beat-visualizer` extra on (D-48) it is the extra's canvas of the song's level on one `{ fps: 30 }` frame user
    (`extras/beat-visualizer/VizCanvas.svelte`, loaded only then: see TV extras below); off (the default) or while
    it loads, the still fallback: 24 bars painted once at the song's mean level, no canvas, no frame user, no layer.
  - Tests: `tests/playwright/specs/probe/tv-behind.spec.ts` (a phone's save, in a real room) and
    `tests/unit/lib/tv/behind.test.ts`.
- **TV extras (D-48, ENC-TVX-005):** the screen reads only its effective map, `TvSnapshot.extras` and each
  `tv.extras` delta (whole), which the party client also keeps in `party.tvExtras` (AR-47). Each extra's render path
  lives under `src/lib/tv/extras/<key>/` and is reached only through `tv/extras-load.ts`'s dynamic `import()` while
  it is on, so the base `/tv` chunks carry none of it (`scripts/tv-bundle.mjs` denylists `src/lib/tv/extras/**`,
  walking the new TV's route files too). The base fallback shows until the module is in and again the moment the
  extra goes off. `?extras=<key,key>|all|none` is a fixture override (D-32: `ENCORE_FIXTURES=1` and loopback only,
  AR-49). Tests: `tests/playwright/specs/probe/tv-extras.spec.ts`, `tests/unit/server/tv/tv-diff.test.ts`,
  `tests/unit/lib/tv/extras-feed.test.ts` and `tests/unit/scripts/tv-bundle.test.ts`.
  - **Auto-off (ENC-TVX-002, TV-66, AR-48):** while any extra is on (and the socket is online), `frame.ts`'s ticks
    feed `frame-guard.ts`'s rolling 10 s window off the wall clock (a rAF timestamp is backdated to vsync, so it
    under-reads a long frame). The sampler is no frame user (`frameStats().users`), but while it is set it keeps the one
    chain running with nothing registered, so a screen with no frame callbacks (T-09) is sampled too (the ruling on
    #3062); extras off, the chain stops as before. D-48's rule: median fps < 55,
    or any frame > 50 ms, turns the most recently enabled extra still on off for this session
    (`extras-guard.svelte.ts`), at once and quietly (no toast, band or notice), and sends `tv:extra-off` with the
    numbers. The guard skips the first `SETTLE_MS` (2 s) after it arms, so the page's own load or an extra's module
    mounting is not counted. Screens read an extra through `extraOn`; one the box turns on again (after the server
    said off) is tried again, and a reload (`fresh=1`) tries them all. Tests:
    `tests/playwright/specs/tv/extras-auto-off.spec.ts`, the auto-off case in `tv-extras.spec.ts`,
    `tests/unit/lib/tv/frame-guard.test.ts`, `frame.test.ts` and `tests/unit/server/ws/tv-extra-off.test.ts`.
- **Fixtures:** `T-09/warmup`, `T-09/peak`, `T-09/late` (E2E.md "Fixture moments").
- **`phase-crossfade` (D-48, ENC-TVX-104, TV-52):** with the extra on and motion allowed, `TvApp` mounts
  `extras/phase-crossfade/PhaseCrossfade.svelte` (loaded only then) in place of `PhaseVeil`, between the backdrop and
  the scene. At a change the accents switch at once, the backdrop holds the old phase's colour (the old layer), and the
  new phase's layer fades in over it by `opacity` over `motion.duration.phase` (8 s); then the backdrop takes the new
  colour as the layer goes. Two `[data-phase-layer]` during the fade, one (the backdrop) after; off, none. Tests:
  `tests/playwright/specs/tv/phase-crossfade.spec.ts` (TV-66 on T-09 included), `tests/playwright/specs/tv-perf/extras/phase-crossfade.perf.ts`.
- shortcut: the room-glow atlas cell waits for ENC-TVF-012.

### T-11 So far (ENC-TVR-611)

`src/lib/tv/screens/T11SoFar.svelte` on `/tv?ui=next` for scene `so-far`, the server's 10 s card between songs after
Show the night or the server's peak moment (D-17, D-21). Every number is the snapshot's `recap` (`RecapTotals`, the
one `recapOf()`), never counted on the TV; the card words are `screens/so-far.ts`, pure.

- **Layout:** "The night so far" (48 px, the phase accent, the screen's one hum) from the safe frame's top; three
  `RecapCard`s (`tv/recap/`, 277 wide, from y 120 under the corner QR, each `contain: layout paint`): Songs sung (the
  stat, "by n singers" or "The first is still to come"), Loudest so far (Ringed in the cheer accent: the song, 2 lines
  then "…", the singer's chip and "n people cheered", or "No cheers yet"), Cheers tonight ("and counting"); then the
  bottom row: Up next (the singer's chip and the turn's own `song.title`, 1 line then "…"; a live room notice takes its
  place) and the host chip at its end. Nothing takes focus.
- **Privacy (OD-12):** the TV names only who the snapshot names; a loudest singer it doesn't name gets no chip, and the
  song still shows. `recapOf()` already never makes an opted-out singer's song the loudest.
- **Motion:** the title's halo hums (opacity on `::before`); under reduced motion it is still. The title paints over
  its neighbours, so only the hum and the word over it are promoted (2 layers). `NeonWord`'s halo and hum light at any
  size off the stage: TV-70 rules out a text glow at lyric size, not the halo.
- **Fixtures:** `T-11` at any moment (E2E.md "Fixture moments").
- shortcut: with `glow-flicker` on (ENC-TVX-102) the sign's halo flickers once as the screen arrives, over its hum; the
  halo is unpainted until the glow atlas (ENC-TVF-012), so the flicker runs but can't be seen until then.

### T-16 The TV can't reach the box (ENC-TVC-616)

`src/lib/tv/screens/T16Offline.svelte` on `/tv?ui=next` once the socket has been off for over 3 s between songs, on
any screen role, a copy too (`screenOf`, TVS-06 order 1; `TvApp`'s `offlineMs`). Mid-song the stage stays up.

- **Layout:** the state on the left (616 at 960 × 540): the wifi icon, "Can't reach the box", the body, the retry line
  and "Still stuck?…"; the last known join QR on the right (a 160 plate as a frame box, "Join at …" and the code),
  still valid for phones that can reach the box. No button (R4C-18), no host chip; nothing takes focus.
- **The retry line:** "Trying again in {n} s" to the next attempt, else "Trying again now...". `PartyClient` writes
  `party.retryAt` when it arms a retry on the AR-25 backoff and clears it as it dials; the line reads it on
  `frame.ts`'s one 1 Hz tick (`screens/offline.ts`, pure), which writes only its text. The spinner is a compositor
  `rotate`, a static arc under reduced motion.
- **Back online:** the window's `online` dials at once, and the snapshot puts the room's screen back.
- shortcut: the "Connected again." band on return is T-06's, which the new TV doesn't mount yet. TVS-42's 10-minute
  heap hold waits for the heap harness.
- Testing note: `tvBudget`'s CDP session, once detached, clears Chromium's offline emulation, so a spec samples the
  budget after its other offline checks.

### T-15 Copy: shut out (ENC-TVC-615)

`src/lib/tv/screens/T15ShutOut.svelte` on `/tv?ui=next` whenever this screen's `screen.status` is `removed` or
`too-many` (D-28), whatever the room's scene. Hands off: the fix is on a phone, Room › Screens (R4C-18).

- **Layout:** one centred column: the screen icon (secondary; the warn colour for too many), the hero and the body
  (at most 44ch). No button, QR, corner, host chip or notice; nothing moves and nothing takes focus.
- **Removed:** "{a} took this screen out of the party…", `{a}` the first name of `screen.removedBy`, never "the host"
  (R4C-15), isolated in a `<bdi>`. The TV snapshot names that person whatever else it shows (`tv-snapshot.ts`), so the
  name is always there. Let back in (`status: 'ok'`), the page shows its role's screen.
- **Too many:** the server's `screen.limit` ("…shows on 4 screens"). The client lets that socket go once told and
  asks again every 8 s (`FULL_RETRY_MS`), staying `full`, which `TvApp` does not count as offline, so the screen
  stays T-15 and never becomes T-16. Once a slot frees, the next ask is let in and the screen leaves T-15 by itself,
  as its copy says (#2755).
- **Fixtures:** the `screen=removed|too-many` override, taken out by the host, else Sam (E2E.md "Fixture moments").

### T-05 Song being made (ENC-TVL-605)

`src/lib/tv/screens/T05Making.svelte` on `/tv?ui=next` for scene `making`: with nothing on stage, the first turn in
line while its song is being made, or for 3 s after it failed (SERVER.md, D-47 `making`). Its words are
`screens/making.ts`, pure, read off the scene's `TvMaking`.

- **Layout:** one centred column: the singer's lit chip (both singers for a duet), "Getting Kai's song ready", the
  song line in one line with "…", the steps 480 px wide, and the footer. The corner QR is top-right, and the host
  chip has a row of its own below the column, so the two never meet.
- **Steps:** each row is an icon and a word (Done, Working, Next, Didn't work), in job order, keyed by job. A step
  changing state swaps a class with no animation, and the panel's `contain: layout paint` repaints only that row.
  After a failed step nothing is listed, and the hero and footer say the singer keeps their spot.
- **Footer:** "Usually about 2 minutes." from `usuallyMin`, then "{who} sings first if it takes longer." for the
  next turn by someone else. A live room notice takes its place.
- **Fit (TVS-14):** at 1.3 `fitCol` drops the footer, then the song line; the chip, the hero and the steps stay.
- **Motion:** the Working pill's spinner is the only loop, a CSS `rotate`, still under reduced motion. Nothing
  schedules frames and nothing is focusable.
- **Fixtures:** `?state=T-05` makes the song on stage at any moment still being made (stems working), and
  `T-05/error` has its vocals step failed, so both run at every crowd (`TV_SCREENS`).

### T-10 Featured crate (ENC-TVL-610)

`src/lib/tv/screens/T10Featured.svelte` on `/tv?ui=next` for scene `featured`, the server's 10 s card between songs
when a crate becomes featured (D-09). It shows `featuredCrate` as the server sends it: at most 3 songs, each ready and
not sung tonight; a crate with none ready is not sent, so the card never shows (`server/tv/featured.ts`).

- **Layout:** the left column (616 at 960 × 540): the kicker ("Tonight's crate, picked by Alex"; who featured it, else
  the maker, else none), the crate's name (96 px, orange, `NeonWord lines={2}` so it clamps at 2 lines inside its
  halo), 3 `IdeaCard variant="row" ready` rows (56 tall, the flame in the song's colour, the Ready tag at the end) and
  the footer, whose place a live room notice takes. The right column (a 200 px frame box): the QR plate at 160, "Join
  at …" and the code. The host chip bottom-right. Nothing takes focus.
- **Fit:** once per change on `frame.ts`, the column drops the footer first, then songs from the end, one always kept.
  While a live room notice holds the footer's place, songs go first and the notice last (TVS-17).
- **Motion:** the name's halo hums (the screen's one loop, opacity on `::before`); under reduced motion it is still.
  The name paints over its neighbours, so only the hum and the word over it are promoted (2 layers).
- **Arrival (#3067):** the song rows mount one task after the first frame (`tv/first-paint.svelte.ts`), into empty
  boxes of the row's own size (`.hold`), so the arrival is two short tasks at 6× and nothing moves (CLS 0, checked at
  ×1 and ×1.3 in `T-10.spec.ts`).
- **Fixtures:** `T-10`, `T-10/long` (E2E.md "Fixture moments").
- shortcut: with `glow-flicker` on (ENC-TVX-102) the sign's halo flickers once as the screen arrives, over its hum; the
  halo is unpainted until the glow atlas (ENC-TVF-012), so the flicker runs but can't be seen until then.

### T-13 Up next board (ENC-TVC-613)

`screens/T13Board.svelte` mounts for any screen whose `screen.role` is `board`, whatever the room's scene
(`screenOf`). `screens/board.ts` holds the rules, unit-tested.

- **Layout:** the copy chip ("Kitchen - Up next board", or "Up next board" for an unnamed screen), then two 421 px
  columns: the now card over the join row (the `tv-mid` QR, "Join at", the code), and the Up next card: T-02's
  `LineCard` at 5 rows (each turn's `song`, On hold, "Picking another song"), "Nobody yet." for an empty line,
  and T-02's box line under it.
- **Now card:** "Now singing", the lit chip (both for a duet), the title in 2 lines then "...", the artist, and the
  progress fill. Nobody on stage, or a song the snapshot doesn't carry, is the mic-free card instead.
- **Progress fill:** one WAAPI `scaleX` from the copy clock's place to the end: T-14's `followClock`, so the main
  TV's relayed `tv:clock` over the room's playhead (#2863). It is made again only when `now` changes (pause, resume,
  seek, a new song) or the clock jumps past 100 ms, which one `onFrame({ fps: 1 })` check reads (§12.1a's one rAF
  user); paused while not playing or once the clock holds. No per-frame writes (TVS-25b).
- **Fit (TVS-14):** at font scale 1.3 the left column drops the artist, then the "Join at" line; the title, the QR
  and the code stay. The right column folds rows from the bottom into "+ n more in the line", one row kept.
- **Never shown here:** notices, the band, the host chip; nothing takes focus.
- **Fixtures:** `role=board` makes the fixture's screen the board, named "Kitchen" (`fixture-tv.ts`); `drift=` as T-14.

### T-14 Copy: Words only (ENC-TVC-614)

`src/lib/tv/screens/T14Words.svelte` on `/tv?ui=next` whenever this screen's role is `words`, whatever the scene: a
second screen with just the lyrics, e.g. a tablet facing the singer.

- **Layout:** the "Words only" copy chip at the safe frame's top, then T-04's turn and engine (`T04Stage
  variant="words"`, LyricStage's own variant): three centred lines, prev, current at 48, next, with T-04's duet labels
  and no far-ahead line. No bands, cheers, notices, host chip or QR; nothing takes focus.
- **States:** instrumental and no lyrics as T-04; paused holds the lines (no band on copies). Between songs, "Next up"
  and the next singer's names, else "The mic is free".
- **Muted:** it never makes an AudioContext (`TvApp` makes one only on the main screen).
- **The copy clock** (`src/lib/tv/stage/followClock.ts`, D-21): the seated TV's `tv:telemetry` comes back to this
  screen as `tv:clock` ([the relay](SERVER.md#the-tv-clock-relay)), timed on core's monotonic clock (`serverClock.core`,
  from each `tv:pong`'s `serverAt`). The words follow it over the room's playhead, jumping when they are more than
  100 ms off and staying put under that (no audio to trim); a new jump re-anchors the wipes. With no clock for 5 s
  (the main TV went) the line holds and the drift is unknown.
- **Catching up with the song...:** at the top right, beside the copy chip, while the room's playhead and the TV's
  clock stay more than 300 ms apart: on after 800 ms over, off after 600 ms under (shorter than §4's "1 s", so §11's
  1.2 s and 1 s budgets hold with a relayed frame and a check on top), gone at once when the drift is unknown. One
  read-only fps-10 check drives both, and writes only the chip's state.
- **Fixtures:** `role=words` at any moment (`fixture-tv.ts`); `drift=<ms>` (client-only) stands in for a main TV that
  far behind the room, since a fixture turn is never the room's current entry and so is never relayed.
- shortcut: no `tv:drift` report to the server (the old TV's copies send one); up when a screen's sync row reads it.

### T-12 Finale (ENC-TVR-612)

`src/lib/tv/screens/T12Finale.svelte` on `/tv?ui=next` for scene `finale`, from End the night (D-23). Its cards are
the server's `scenePayload.cards` (only cards with something true to say, R4C-14), each drawn from the recap's own
`RecapSong` and names (`screens/finale.ts`, pure, and `recap/FinaleCard.svelte`: T-11's `RecapCard` is the three-card
grid's, and the reel's card is centred, wider and has three more kinds).

- **Layout:** "What a night" (48), one card at a time (595 wide, centred, opaque, `contain: layout paint`), then the
  pips and "2 of 6", whose place a live room notice takes. No corner QR and no host chip.
- **Cards:** Songs sung (the stat, "by 7 singers, 8 people here"), Loudest moment (the song, its singer's chip, "7
  people cheered"), Best duet (the most cheered; both chips), First time on the mic (the chips that fit, then "+ n
  more"), Cheers tonight, Thanks for singing. Pink ring on the songs and thanks cards, the cheer colour on the loudest,
  the late colour on the duet. Someone who opted out is counted and never named: the server leaves them out of the
  recap, and a card draws only the people the snapshot names.
- **Timing (TV-44):** card k shows from `reelStartedAt + k × reelCardMs` (5 s), held on the last; `reelStartedAt` is
  the night's `ended.at`, read on core's clock (`serverClock`), so a reload or a second TV shows the same card. One
  timeout per card, no rAF.
- **Motion:** the incoming card fades in over 420 ms (`sheet`) over the outgoing one, which goes after; reduced motion
  swaps. Nothing runs between changes.
- **Fixtures:** `T-12`, `T-12/end`, `T-12/private`, and `card=k` (E2E.md "Fixture moments").
- shortcut: the title's halo is unpainted until the glow atlas (ENC-TVF-012), and `NeonWord` keeps lyric-size words
  without a text glow (TV-70), so the title and "Thanks for singing" are plain until then.

### T-07 Tap for sound (ENC-TVS-607)

The TV's browser needs one press before it can play sound. `TvApp` resumes the page's one AudioContext
(`audioClock`, the one T-08's tone plays through) once the screen's role is `main` (a muted copy, T-13 or T-14,
never makes one); `watchSound` (`src/lib/tv/sound.ts`) calls the page's sound `blocked` when the
context is still suspended a second later, and `ok` the moment it runs. The same check runs again each time the
page is shown (TV-43 resumes the context then), so a resume refused after a hide brings T-07 back; none runs while the
page is hidden, since the hide suspends the context on purpose. `screenOf` then puts T-07 over whatever the
scene is, on the main screen only (copies are muted). The TV reports it as `tv:audio { blocked }` on each change and
again on each connect, so the server's scene becomes `tap-for-sound` (a mirror, D-47) and Ready for tonight's `sound`
check says so.

- **The screen** (`screens/T07TapForSound.svelte`): icon, "Tap for sound", one line, and the TV's one control, Turn on
  sound, 480 × 56, focused on mount so OK works with no arrow first. No hover, no shadow, no transition; the ring is
  the scene's `:focus-visible` rule.
- **The press:** the button, OK, or a click anywhere on the page runs `unlock`: it resumes the context inside the
  gesture and plays 50 ms of silence through it (TV-35). If the context runs, T-07 leaves at once and focus falls to
  `body` (`focus.ts`); a WebView that still refuses leaves it up with the button focused for another press.
- **Motion:** the screen flickers on (`flicker-tv`); reduced motion swaps it in. Nothing else moves, and it schedules
  no frames.
- **Fixture:** on a fixtures build, `/tv?ui=next&at=doors&state=T-07` holds the page's sound blocked until a press
  that lets it run; the room is unchanged. Specs: `tests/playwright/specs/tv/T-07.spec.ts` (its real-path test uses
  `world/autoplay.ts`'s in-page policy, with no hold), `tv-perf/T-07.perf.ts`.
- **Other screens' specs:** in the pinned image the context resumes on load only when a Playwright CDP call granted
  the frame activation first (`docs/E2E.md#autoplay`), so a new-TV spec now and then sees T-07. `openTvRoom` installs
  `soundOn` (`world/tv-room.ts`), which reads the context as `running`, unless `sound: 'as-is'`; a spec that opens the
  page itself adds it with `addInitScript`.
- shortcut: the scene's way out (`power-down`) waits for the shared scene transition; T-07 leaves at once.

### T-03 Singer intro (ENC-TVS-603)

`src/lib/tv/screens/T03Intro.svelte` on `/tv?ui=next` for scene `intro`: a song in its countdown, while the singer's
phone shows You're up (SERVER.md "The intro"). Its words are `screens/intro.ts`, pure.

- **Layout:** one centred column, 12.8 apart: the singer's 104 dot in a 3 px ring of their colour (two 68 dots for
  a duet, none for a room song), "Now singing" or "Singing together", the 96 px sign in the singer's colour, the song
  line (2 lines then "…"), the count pill, and the Then row. A duet's sign breaks to "{a} &" / "{b}" only when one line
  doesn't fit. The corner QR is top-right; the last song's plate sits above the column.
- **Then (R4C-19):** the line after this turn, minus every turn with someone from the stage in it, 3 chips at most,
  as many as fit, then "+ n more" (with the server's `line.more`). The label and the host chip, last, never shrink. A
  live room notice takes the row. A room song shows the people here instead (7 newest at most, fitted); the last song
  has no Then row.
- **Count:** "Starting in 5" … "Starting in 1", then "Here we go", from `ceil((introEndsAt - now) / 1000)` on core's
  clock (`serverClock`, #2771: `tv:ping` / `tv:pong`, the page's own clock until the first pong), re-read when its
  offset moves. One `tvClock` deadline steps it at each whole second: no frames, no animation, and a socket stall
  doesn't hold it.
- **Fit (TVS-14):** `fitCol` drops the Then row, then the dots; the kicker, sign, song and count stay.
- **Fixtures:** `T-03` puts the first turn in line on stage in its 5 s intro, `T-03/duet` a duet (Bartholomew &
  Anne-Marie at a crowd moment, else Priya & Mina), `T-03/room` a room song, `T-03/last` Sam's as the night's last.
- shortcut: the background spill waits for the glow atlas (ENC-TVF-012), and `glow-flicker`'s spill flicker with it
  (with the extra on, only the singer's dot ring flickers as the screen arrives, ENC-TVX-102); the lyric prefetch
  waits for T-04 (#2111).

### The stage and its stacking order

`src/routes/tv/+page.svelte` owns one monotonic z-scale, higher = closer to the viewer. Two unrelated
layers sharing a tier leaves paint order to DOM order, so a reorder silently pushes a transient behind
the chrome. The route keeps the socket, the gapless control and the screen choice; its layers are drawn by
`src/lib/tv/TvAttract.svelte` (attract), `TvNowBar.svelte` (lower-third, progress, up next, and the two
measured heights behind `--tv-chrome-h` and `--tv-upnext-h`), `TvTakeover.svelte` (the transient overlays) and
`TvAudioNotice.svelte` (the autoplay and key taps), mounted in the same DOM order as before.

| tier  | layer                                                                                             |
| ----- | ------------------------------------------------------------------------------------------------- |
| 0     | stage background and visualizer                                                                   |
| 1 / 2 | hidden / visible player slot                                                                      |
| 5     | idle full-screen: attract, lobby                                                                  |
| 6     | lyrics reel — owned by the sibling `src/lib/tv/LyricsOverlay.svelte`, not editable from the route |
| 7     | persistent chrome above the reel: lower-third, progress bar, join corner, fullscreen button       |
| 8     | transient full-screen overlays, which must cover all chrome                                       |
| 9     | connection status dot                                                                             |
| 10    | autoplay-blocked affordance, which must be tappable above everything                              |

Only `src/lib/tv/TvPlayer.svelte` may host a renderer, and it renders an `<audio>` — never a `<video>`.
`playbackRef` resolves to the separated instrumental, which has no video track, and `<audio>` is the more
permissive element for codec support. `display: none` on an `<audio>` does not stop it playing; on a
`<video>` it would. `src/lib/tv/VisualizerStage.svelte` mounts INSIDE the stage-background layer rather
than beside it, so it inherits the one visibility gate and the one crossfade already proven for
backgrounds; `src/lib/tv/background.ts` returns opaque black as its floor so an unpainted first frame
shows the stage, not whatever is beneath.

Visibility for the player slots, the stage background and the wake lock is the single `!isAttract` band,
never `screen === 'playing'`: a literal playing check drops the background during the interstitial (a
black flash between every song) and on `waiting`, where a song IS on stage.

Two bands are MEASURED with a ResizeObserver rather than predicted, because both grow with their content:
`--tv-chrome-h` (the bottom chrome the reel must clear) and `--tv-upnext-h` (which the fullscreen button
offsets below). The static `src/app.css` values are the pre-measurement fallback.

Transient full-screen states are selected by ONE derived value. As independent `{#if}` blocks at one tier
with `inset: 0` and non-exclusive conditions, two panels paint over each other. Precedence: error,
waiting, next, loading.

### The lyrics reel

The reel is one persistent keyed column; only its transform changes, so the browser animates the scroll
and the singer keeps the line they just sang. Offsets are MEASURED from the DOM, never computed as
rows × height, because a long lyric wraps to two rows and fixed-height maths drifts.

`src/lib/tv/reel-offset.ts` places the current row by an asymmetric bias,
`((linesBefore - linesAfter) / 2) * rowHeight`, then clamps it into the UNMASKED window
`[fadeTop, band - fadeBot]` — not the band. Each edge that has context rows fades one row to transparent,
so clamping to the band parks the sung row congruent with a ramp, fainter than the line after it and with
the ball in the lowest-alpha slice. `band` must be the CLIPPED `clientHeight`. The ramp depth is capped by
`min(row-h, (band - row-h) / 2)` in both CSS and JS, so the window always holds one opaque row; the two
must agree. An edge with NO context rows is not faded at all — with `linesBefore: 0` the current line IS
the top row.

**Nothing under the fade holds a compositor layer at rest (#1068).** The fade is a `mask-image` on the
viewport, and a composited layer beneath a mask makes a TV that renders in software redraw the whole masked
box every frame: about 50 dropped frames per 2.6 s on main. So the reel has no `will-change` (only a line
change's glide promotes it), and the bouncing ball moves its dot as a `background-position` inside a box
spanning its travel rather than as a transform. `tv-lyrics-fade-cost` holds it at no more dropped frames than
the same page without the fade.

**The viewport's height is `--lyrics-rows` x a ROW BUDGET, and a romanised row is taller than its
leading.** The budget is `--lyrics-row-h` (the text line's leading, which `.row` reads too) plus
`--lyrics-row-extra`, which is `0em` until `.lyrics` carries the `romanized` class — set when any line of
the doc has a `romanization` and the room's **Romanization** switch is on (Settings › Lyrics on the TV, on by
default, `lyricsRomanization`, proposal 46; off renders no second script and no extra), because EVERY row of
the reel keeps its second script's box. Rows already sung, the sung row and the next one paint it (a past
row's reading dims with its line, #1583); rows further ahead hold it `visibility: hidden`, so a row's height never changes as the reading moves down the reel. The extra is computed from the three tokens `.romanization` itself renders at
(`--romanization-size` x (`--romanization-leading` + `--romanization-gap`), 0.62em x (1.25 + 0.15) =
0.868em), plus the chorus cue's `--cue-room` when the doc has a cue (see [the chorus](#the-chorus)), so the
rendered height and the height the viewport reserves cannot drift. Without it a zh/ja/ko
song on a worker with the `romanize` extra fitted 3.4 rows into a 5-row box with `overflow: hidden` and
lost a context row per edge (worker review r2-correctness-1). The edge-fade cap stays off
`--lyrics-row-h` alone — it is the ramp the fade was tuned to, and `measureReel` mirrors that exact number
in px. `tests/unit/lib/tv/reel-offset.test.ts` recomputes the budget from the component's own declarations.

**Translation, and the reading that fills (proposal 49).** The room's **Translation** switch (on the host's phone,
Settings › Lyrics on the TV; off by default, `lyricsTranslation`) shows a line's English (`translation`, written by
the worker) in one of two places. With Romanization on, the sung line's English is a bar (`.subtitle`) just above the
chrome band, so it clears the singer pill, and 40vw wide at most, so it clears the join corner, whose QR stands
taller than the pill; it fades in as each line starts, and the reel is unchanged. With Romanization off, the English
takes the reading's slot, `.romanization` and its row budget, so it sits under the same rows the reading would. On
the sung row in `word` mode, a reading with `readings` (one in-order `[start, end)` slice per word, checked by
`parseLyricsDoc`) is drawn as its head (whatever comes before the first slice, a `「` say), then one `.word` span per
slice with the word's own `done` / `active` / `--p`, so it fills in step with the characters above. A split long
line, line mode and a `low` line keep the plain reading, and the English stays on a split line's first row.

The reel's `max-height` is EXACTLY `calc(100vh - var(--tv-chrome-h))` and must not subtract a further
`--tv-safe-y`: the box is centred, so charging one against its height buys half of it as top inset while
removing a full one of reel, and `--tv-chrome-h` already contains one. It does bite at the default five
rows on short panels; seating all five needs the type budget to change.
`tests/unit/lib/tv/reel-offset.test.ts` pins the arithmetic, and
`tests/unit/lib/tv/reel-offset.test.ts` pins that the clamp stays on the render path.

Legibility is a STROKE, not a bound on the background. A blurred shadow dissolves against a mid-tone
stage colour of similar luminance — exactly the field a hue-only background paints — so the reel strokes
`-webkit-text-stroke` with `paint-order: stroke fill`. The reversed paint order is load-bearing: the
default paints the stroke on top of the fill and eats the thin parts of each glyph. Width is in `em`,
because a px stroke reads heavy at 720p and hairline at 4K. There is exactly one stroke declaration, and it is why no visualizer or stage colour needs a
brightness bound of its own.

**The sung word fills left to right (proposal 47).** The active word carries one custom property, `--p`,
how far `cuePos` is through that word's own start and end, so the fill reads the same clock as the step: it
stops on pause and jumps with a seek. It is linear between the two edges the aligner gives and claims nothing
past them. The word being sung stays an upcoming word, with the same outline and shadow as its neighbours, and a
sung copy of it (`::after`, from `data-w`) is revealed over it by `clip-path: inset()` from `--p`. So it has
no filter and no edge of its own (#1775). Nothing on a word transitions: a finished word's fully revealed copy
and its sung ink are the same pixels, so the hand-off neither pops (#1572) nor cross-fades a blurred effect,
which re-rasterised every frame on a TV box's GPU. The fill sits inside the reduced-motion gate: with Reduce
Motion the word keeps the three flat states (ahead, active, sung). Line mode,
`off` and `low`-graded lines have no word spans, so they look as before. `word-fill.spec.ts` pins it.

**Backing vocals are smaller and dimmer, in place (proposal 48).** The worker labels a bracketed aside's words
`aside` and a line of only bracketed groups `echo` (docs/arch/04-alignment.md §11.3); `parseLyricsDoc` keeps
each only when it is exactly `true`. Both render at `0.78em` and 72% alpha, and nothing else changes: an aside is
still lit when sung, and an echo row that is current is never the big line. Word mode only: line mode and `off`
keep every row plain text at full size, as before, so there only the sheet's brackets mark them.
`backing-vocals.spec.ts` pins it against the gallery's backing cards and `backing-vocals-tv.spec.ts` on `/tv`.

Highlight colour is a CHAIN of custom properties, not competing selectors: provenance and highlight are
independent axes, and rules of equal specificity broke both ways at once. `--reel-part` falls back to
`--reel-singer`, which falls back to `--accent2`; both treatments read `--reel-part`, so `word` and `line`
cannot disagree about whose colour is showing. Each property is appended to the inline style only when it
applies, so the stylesheet default is the single place a fallback is named. The amber provenance override
takes `--reel-line` and deliberately leaves `--reel-now` alone: where the singer is, is a different
question from whether the text is trustworthy.

Pure white and the 0.66 "not yet" alpha stay literal. `--ink` is deliberately not pure white, so
tokenising them would REDUCE contrast at three metres.

**The word wipe is a PER-LINE decision, not a per-song one.** A line the worker graded `low` renders as one
text node with no ball and no per-word colours, exactly as the `line` highlight setting renders every line
(`wipesWords` in `src/lib/tv/lyrics.ts`, read by the overlay's word branch). A wipe claims to know where
INSIDE the line the singer is, and a `low` grade says nothing could vouch for where the line itself sits —
most often a repeated chorus the decode could have bound to either occurrence. Such a row gets no accent:
`--reel-now` answers "where is the singer", which is the question this row cannot answer. A line with NO
grade keeps the wipe (v1 artifacts and any worker that did not grade), and so does `medium`, which is a
DOCUMENT grade and never a line's. Measured on the alignment bench (worker review §3.7, W6): over 20
Jamendo songs' untimed-text path the grade now covers 33% of lines with 2.8% of them more than 0.5 s out
and NONE more than 2 s, where the rule it replaced covered 51.5% at 11.9% and twenty-three — which was at
chance, since 12.9% of the lines it called `low` were bad too. Fewer wipes, and the ones left are right.
`tests/unit/lib/tv/bench-highlight-parity.json` holds the TV and the bench's port of it to the same rule.

The drawn position is a pure function (`src/lib/tv/lyrics-position.ts`): paused, it is exactly
`positionSec`. A rAF-driven accumulator is the sole keeper of its own value and a backgrounded tab
throttles rAF, so the reel decays to line 0. While playing it extrapolates from the anchor, floored at the
anchor. Advancing needs all three of `screen === 'playing'`, the server's `isPlaying` intent, and the
master element actually running (`src/lib/tv/screen.ts`, `lyricsAdvancing`) — the first two stay true
through an autoplay refusal, and the words would sweep over a silent room.

### The chorus

Proposal 38: when the chorus comes round, the TV tells the room it's their turn. Nothing is stored; the TV finds the
chorus in the words it already has (`chorusLines`, `src/lib/tv/lyrics.ts`), so it reaches every song at once with no
worker change.

- **Which lines.** Each line is matched by its words alone: lowercase, letters and digits, an apostrophe joining,
  ad-libs in brackets dropped unless the line is only one. A line with no words (a music note) breaks a run. The
  chorus is the repeated run of 2+ lines that scores most as lines times non-overlapping times sung, the later one
  on a tie. Only that run is marked (a hook is not marked as well), and nothing when it covers over 60% of the
  song (a chant). When the run's first line is also sung elsewhere right after the same line as here, it ends a
  passage that repeats on its own (a verse's last line) and is dropped.
- **Known reading.** A build that always leads into the chorus repeats with it, so it is marked with it: Fly Away's
  "Don't you be afraid" through "A thousand views". A chorus whose words change each time is found only from the
  runs that did repeat. Audio sections (the proposal's option A2) are the upgrade if that misses often.
  `tests/unit/lib/tv/chorus.test.ts` holds the three benchmark songs' truth sheets and the false-positive shapes.
- **On the TV.** Chorus rows draw `--reel-room` (a warm gold that is no singer's colour, nor the cream of unverified
  words) where the reel draws white, at the same levels: upcoming, past and current. `--reel-now` and the ball are
  untouched, so the singer, or their duet part (35), still leads the wipe, and `hl-line` keeps the singer's line
  colour. A `low` line keeps its whole-line highlight, in gold.
- **The cue.** "Chorus" (`.chorus-cue`), at the second script's size, sits in the leading above the row that opens
  each chorus block. It is always rendered there and only its opacity changes, from the line before until that row
  starts, so nothing reflows (CLS 0). It fades on `--motion-base`, and appears with no fade under Reduce Motion.
  On a romanised doc the row above ends in its reading, so a doc that has a cue gives EVERY row the same
  `--cue-room` (0.35em) above its words, padded on the row and counted in the row budget. The cue sits in it, clear
  of the reading above and of kanji or accented capitals below; row heights stay uniform, so nothing moves (#1581).
- **The switch, off by default (#1513).** The room setting `tvChorus` ("Show the chorus to the room", party
  settings) turns the treatment and the cue on and off live; the phones show nothing of it. It is off by default
  because the chorus is found in the words of every song, a solo included, so a third to a half of a solo's lines
  went gold (Chosen 38%, Fly Away 53%, Mayday 35%). The column defaults to off, and migration `0025_chorus_off`
  turned it off in every room saved before it: a stored `true` could not tell a host's choice from the old default,
  since every save writes the whole row. A host who wants it turns it back on.

`probe/p38-chorus.spec.ts` drives a real TV through it; `bun run ui:review`'s `tv-chorus-cue` row films the cue.

### Lyrics fixes

A host's fix reaches the TV through the next `queue:sync`, as a new `lyricsRef` on the playing song
([SERVER.md#lyrics-fixes](SERVER.md#lyrics-fixes)). The overlay shows nothing new: no banner and no toast. For
the turn already on stage (`songKey`), a new ref is fetched behind the words on screen and held.

- **The current row never steps back.** On every path the held words go in only on a frame where the new
  document's current line stands for the old current line or a later one. `rowsOf` maps each new row to the
  old row it stands for (equal texts in order, a rewritten run by position, an added row just after the row
  before it), so a fix that drops or adds a row above the one being sung is not a step back and can land.
  A held version that has already ended at the playhead is never a step back either (`fixStepsBack`, #1299): its
  last line is past, not a row sung again. So an Undo to automatic words that stop early lands at the next gap,
  with that last line held as the current row, instead of waiting for the next song.
  Every swap cuts the reel to the current slot, with its transition off for two frames. The new rows sit at other
  heights, and an ended version's last row can sit far up the reel, so a slide would carry the words backwards.
- **The swap waits for a gap.** The held words go in at the first frame where neither the old reading nor the new
  one is inside a line (`betweenLines`), so no word is cut off. Paused, or with nothing on screen, only the rule
  above applies, so a fix lands at once. If that rule holds it (the fix put an earlier row under the paused
  playhead), it waits for play to resume and lands under the rules here. After 10 s with no shared gap, the old reading being between lines, or a new line starting, is
  enough: a screen painting a few frames a second steps right over a short gap. That fallback can land a fix
  with the first word of the new line already lit.
- **Only opacity moves.** A row the fix rewrote is keyed by its text too, so it is a new node rather than a
  centred line whose text slides sideways (which the layout-shift API counts); every other row keeps its index
  key. Those rows (`changedRows`) fade in over 250 ms; the rest stay put and the reel does not scroll. Under
  Reduce Motion they appear at once.
- **A fix that fails to load changes nothing**: the old words stay, rather than the "No lyrics" notice.
- **The host's nudge** (`lyricsOffsetMs`) arrives the same way and changes only the lead (`nudgedLeadSec`), so the
  highlight and the current row move at once, with no fetch and no swap.

### The pitch-shift graph

A `MediaElementAudioSourceNode` is a PERMANENT, one-per-element capture. Once created, the element's audio
reaches the speakers only through the graph, and `detach()` frees the context without restoring the native
path. Everything in `src/lib/tv/pitch-shift.ts` follows from that:

- keyShift 0 builds NOTHING — no context, no source node. The audio path is byte-for-byte the plain
  element, and this must never regress: a broken shift is bad, killing all room audio is catastrophic.
- Build lazily on the first non-zero shift, and capture ONLY after `resume()` has confirmed
  `state === 'running'`. A context built without user activation stays suspended, and a TV wall may never
  be clicked; capturing into a dead graph is permanent silence.
- Build every node that CAN THROW before the capture (the worklet node, the splitter). A throw after the
  capture leaves the element owned by a source node whose context the `catch` then closes.
- A throw or teardown BEFORE the capture closes the context; AFTER the capture it must not — reconnect
  the captured source straight to the destination instead.
- Returning to keyShift 0 sets ratio 1 and LEAVES the graph. At ratio 1 the worklet is a bit-exact
  passthrough, so there is nothing to tear down.
- A ±key change on a routed graph reaches the worklet `SHIFT_SETTLE_MS` (100 ms) after the LAST press, so a
  burst of presses costs one re-anchor, not one per press. The key pill reads `keyShift` and does not wait.
  Ratio 1 goes at once: the bypass is free, and a new song must not start in the last one's key.
- `detach()` belongs to the ELEMENT's death (component destroy, or the effect that sees the element
  unmounted), never to a song change — the master outlives a song, and detaching leaves it feeding a
  disconnected node. It must also drop the reference, or the `!masterGraph` build guard never fires again.
- `degraded` is NOT terminal. A failed pre-gesture attempt must stay retryable, and the always-armed
  gesture listener in `src/lib/tv/TvPlayer.svelte` is what re-drives it.
- `canShift` is separate from `degraded`. `AudioWorklet` is secure-context-only, so on the documented
  plain-HTTP LAN deployment it is absent and a graph still splits the mix and owns both gain stages —
  only ±key is unavailable. Conflating them hides a working guide or advertises an impossible transpose.
- Both awaits in a build are bounded, 10 s each: `resume()` (`RESUME_SETTLE_MS`) and the worklet's `addModule`
  (`WORKLET_LOAD_MS`, #1293). A load that never settles is treated as a rejection: the graph builds without
  shifting, so a guide-mix song still gets its split and its src. As with a rejection, that slot's graph is never
  rebuilt, so the slot has no ±key for the rest of the night, even if the load lands later.
- `HTMLMediaElement.volume` is BYPASSED by the capture, so every level must be applied at both the native
  and the graph site, and re-asserted whenever a graph is (re)built — a fresh graph defaults its gain to
  1. The guide gain defaults to 0 on purpose: the worst case of a missed call must be a guide nobody
     hears, never isolated vocals over the backing track.

The graph lifetime is the subtle part, and
`tests/unit/lib/tv/guide-mix-graph.test.ts` the split chain.

The guide mix is one 4-channel file with the isolated vocals at FULL SCALE on channels 2/3. Played
natively the browser downmixes and sums them into the instrumental at full volume, so
`src/lib/tv/guide-mix-src.ts` withholds the mix src until the gate reports BOTH `isRouted` and `isSplit`:
a non-split graph left behind by an earlier transpose satisfies `isRouted` alone. The gate's third state,
`pending`, exists so the src is decided ONCE — rewriting `src` on a playing element runs the load
algorithm, which resets `paused` and `currentTime`, while the memoized transport keeps its `'play'` value
and never re-fires. Each channel pair is re-MERGED to stereo before its gain; feeding a pair's outputs
into one GainNode sums them to mono, and exchanging the two mergers puts full-volume vocals on the gain
that defaults to 1. Both gains then sum into ONE stereo bus, and that bus is what the worklet shifts:
source → splitter(4) → two mergers → two gains → worklet (2 channels) → speakers. The gains are linear, so
the room hears the same mix as shifting the four channels and mixing after, for about half the work, and
the guide cannot leave the instrumental's key or playhead. With no worklet the gains go straight to the
speakers.

Inside the worklet there is ONE read pointer, ONE write head and ONE grain schedule for all channels, and
ONE alignment offset, searched on the channels' SUM (a mono history ring and accumulator kept beside the
per-channel ones). Per-channel offsets would drift the channels apart by up to ±256 samples. The search
is most of a grain's cost on a low-end TV box (#2546), so it reads every 4th sample of its 200-sample
window, at a coarse stride of 16; `tests/unit/lib/tv/pitch-shift-search.test.ts` pins it to the offset an
exhaustive per-channel search picks. A shorter window is cheaper but picks markedly worse offsets.
Per-channel state holds content only — the history ring and the output accumulator — because sharing those
is cross-talk. The analysis hop EQUALS the synthesis hop; the pitch change lives entirely in the intra-grain
stride, and scaling the hop too makes the read pointer diverge without bound.

#### Output latency on TV boxes

Every AudioContext the TV makes (the graph and the test chime) takes its options from
`src/lib/tv/audio-latency.ts` (#1768). Low-end Google TV and Fire TV boxes often get no fast audio path, and
the default `'interactive'` hint then sizes the WebAudio buffer below one hardware period (1920 frames against a
2048-frame period on an onn. 4K), so it underruns on nearly every cycle: a constant, even stutter. So:

- `/tv?shell=android`, or any Android WebView (`; wv)` in the user agent), asks for `latencyHint: 'playback'`.
  Desktop and phone browsers pass no hint and keep their default.
- `?audioLatency=` overrides it on any browser, for tuning a box without a rebuild: `interactive`, `balanced`,
  `playback`, or seconds in (0, 1], e.g. `/tv?shell=android&audioLatency=0.15`. Anything else is ignored.
  On a shell, load the URL from remote DevTools (`chrome://inspect`).
- A routed graph plays BEHIND the element's `currentTime` by `baseLatency + outputLatency` (a missing value
  counts as 0; Safari has no `outputLatency`). `TvPlayer` reports that heard position, so the lyrics, the word
  highlight, the visualizer and the TV's telemetry follow what the room hears. An unrouted element needs none:
  the media pipeline already counts its own output delay. A ±key change is heard that much later.

To check a box: `adb shell dumpsys media.audio_flinger` twice, ~20 s apart, during a song. The active track's
`Underruns` must not grow, and its `FrmCnt` should be at least the output thread's HAL period.

#### Frame cost on TV boxes

An Android WebView redraws the whole page on every frame anything moves (#1775). On the same
`androidWebView()` test, `TvProgress` drops its 1 s glide and steps once a tick, because the always-running
transition made every frame a full redraw, even between sung lines. Everywhere else the bar still glides. Two
rules hold on every browser, since neither changes the look: `.lyrics` arrives with `animation-fill-mode:
backwards`, as a filled finished animation keeps the reel on a layer of its own, and the hidden fullscreen
button is `visibility: hidden`, so it holds no full-screen layer.

### Wake lock and reload resume

`keepScreenAwake()` (`src/lib/tv/wake-lock.ts`) takes the lock and returns the teardown that releases it;
`/tv` calls it through `useScreenAwake` (`src/lib/tv/tv-chrome.svelte.ts`), an `$effect` gated on the on-stage
screens, so the effect cleanup IS the release.
`navigator.wakeLock` is SECURE-CONTEXT ONLY, so on a plain-HTTP LAN room it is `undefined` and the
feature-detect makes the whole thing inert. The platform DROPS the lock whenever the document hides and
never restores it, so it must be re-acquired on `visibilitychange` or it works once and quietly stops. A
request in flight leaves the sentinel null, so a `visibilitychange` arriving mid-flight needs its own guard
or it issues a second request and leaks the first held lock past the song's end — and a sentinel that
resolves AFTER the teardown has to be released on arrival rather than stored.
`tests/unit/lib/tv/wake-lock.test.ts` pins all of it, behaviourally.

On a reload mid-song the room's position arrives BEFORE the `<audio>` exists: the element is gated on
`nowplaying:changed`, which the server sends after `playback:state`, and position telemetry does not bump
`rev`, so the seek effect is never re-woken. The target is HELD and applied on the master's `canplay`
through `resumeSeekTarget` (`src/lib/tv/playhead-sync.ts`), not `seekPlan`: a cold-mounted element has no
playhead to protect, so anything past the alignment tolerance is a resume rather than a scrub, and routing
it through the jump threshold would drop a resume under 1.5s.

The resume is applied ONCE per element-and-src load and the held target is then CLEARED — that is a
contract, not tidiness, because `canplay` fires again on every warm re-buffer and a retained target gets
re-applied by the next decode hiccup, resuming seconds earlier. It is also guarded to the ACTIVE slot
without consuming the target: the hidden pre-warming slot reaches `canplay` too, and would otherwise park
the next song's element at the outgoing song's position. What keeps a stale target off the next song is
the server's advance frame, `positionSec: 0` with a fresh `rev`, re-running the seek effect.
`tests/unit/lib/tv/tv-reload-resume.test.ts` pins it.

After a natural end the TV has usually started the next song itself, one server frame early, so that
advance lands as the server catching up (`GaplessController.isCatchingUp`). An exact 0 there would be a
restart and replay a round trip of the song, so the `playback:state` handler in `src/lib/tv/tv-room.svelte.ts`
passes `NaN` for that `rev` and any repeat of it. The seek effect still runs, which clears the held target,
and `seekPlan` and `resumeSeekTarget` refuse a non-finite target, so nothing seeks. A later restart has a
new `rev` and seeks to 0 as before.

`seekPlan` admits a target of exactly 0 as a rewind when the master is past the alignment tolerance,
because `restart` writes the integer literal 0 while the song plays on and would otherwise read as
sub-threshold telemetry. The equality is load-bearing: a future writer COMPUTING a near-zero restart
target falls outside the clause and needs its own reason to seek.

### The TV socket

The TV opens `role=tv` and is bound to a room, so it is never a phone surface and never an unscoped
spectator. `src/routes/tv/+page.server.ts` resolves which room the display shows — an explicit
`?room=<code>` validated against the room repo, else the room this box serves — and that one resolved code
is both what the QR advertises and what the client passes on its WS URL, so the socket binds to the same
party. An unknown code falls through to the served room, so a stale code never dark-screens the display.
The binding is load-bearing. The client's socket, and the room state it carries, is `tvRoom` in
`src/lib/tv/tv-room.svelte.ts`. The URL also carries `screen=`, the page's random id from localStorage
(`src/lib/tv/screen-id.ts`), so a reload that lost its cookie is still the same screen (#1773). Closed with
`TV_RESCREEN_CLOSE_CODE`, the page mints a new id and redials with it (#1786).

The TV holds NO queue rev of its own: it never handles `queue:patch` and adopts server truth wholesale
from each `queue:sync`, so its `getLastRev` is -1: every `queue:patch` reads as a gap and asks for a `resync`
snapshot, so the first song queued after a boot reaches the lobby. There is no periodic resync
(D-01, `docs/SERVER.md#the-socket-protocol`); `WsClient` unwraps the envelope through `src/lib/ws/legacy-adapter.ts`. It writes `tv:telemetry` only
while the server says it holds the room's seat (`tv:seat`, see `docs/SERVER.md#the-tv-seat`), and a copy writes
`tv:ping` (see "A copy on the TV's clock"). A COPY, or a screen still
waiting for that answer, plays `muted` at volume 0 and makes no AudioContext (`TvPlayer`'s `silent`), with every frame
dropped SILENTLY when the socket is not open — a ~4Hz ephemeral stream whose next frame is 250ms away,
where warning per drop floods the console on every reconnect. Every frame carries the ENTRY id, because
the server's stale-frame guard is conditional on it being present: without the stamp a duplicate `ended`
double-advances and an outgoing song's late position frame overwrites the incoming singer's playhead.

The catalog is the other half of the same boundary. `mergeCatalog` in `src/lib/tv/catalog.ts` is the only
writer, it takes a FULL server list so no partial local edit is expressible, and it preserves object
identity for structurally unchanged records. What reaches a player slot is a branded `PlaybackSnapshot`
taken at an explicit playback transition, so handing a slot a live catalog record is a compile error. A
process event decides exactly one thing, `processIsTerminal` — the lifecycle exit from `waiting` — because
writing the catalog from the progress path is how a process for one song reached the playhead of another.

Because the TV registers no gesture on its own, every gesture-gated capability is re-driven from ONE
always-armed document-wide listener: autoplay recovery, the WebAudio resume a pending transpose needs, and
fullscreen (which requires transient activation in the TV's own document, so a realtime message from a
phone cannot grant it). Gating that listener on a latch is what left a correctly-autoplaying TV with ±key
permanently dead and nothing on screen explaining why. Every degradation that a tap can lift gets an
on-screen say; a failure no tap can lift moves the room on instead (see "A song that won't play").

Motion on this surface lives inside `@media (prefers-reduced-motion: no-preference)` or is gated in JS.
Svelte `transition:`/`in:`/`out:`/`animate:` directives are banned tree-wide because the transition runtime never consults the media query.

### A copy is a room screen

A copy (`docs/SERVER.md#the-tv-seat`) shows the TV's stage, and nothing on it asks to be pressed all song (tenet 6).

- **The join QR** is in its corner mid-song, as on the TV: every screen in the room is a place to scan from. A
  phone-shaped copy (a guest reading along) leaves it out: that guest has joined, and the card does not fit beside
  the lower third there.
- **The chip**, "This screen is quiet" and **Make this the TV**, shows for 20 s after the screen opens and for 10 s
  after any tap or key on it (`CHIP_OPEN_MS`, `CHIP_WAKE_MS` in `lib/tv/tv-chrome.svelte.ts`). On a TV it stands
  top-right in "Up next"'s place, and "Up next" steps aside (a cut, like the lower third's). On a phone it stays
  top-left, and "Up next" steps aside there too, because the two meet across a 320 screen.
- **On a phone the lyrics start below the chip** (`--tv-top-reserve`, the chip slot's measured height plus a gap),
  so it never covers a line (#1205). The reserve holds all song, asleep or awake, so the reel never jumps when a
  tap wakes the chip. Mid-song on a phone the chip's line is as tall as the longest line it can show ("The TV is
  reconnecting...", laid under it unseen, the shown one right-aligned against the button; "TV again after this
  song" is kept shorter than it), so the reel stays put when the line changes too. Every line fits one row at 390, so the line is one row
  tall there; only at 320 does it take two. `p34-room-screen.spec.ts` reads the lyric box asleep, awake and after the
  line changes, and `p34-screens.spec.ts` does the same in the "TV again" state. A TV-shaped copy keeps the reel at
  full height, with the chip where "Up next" stands on the TV.
- **Asleep** it is `visibility: hidden` and takes no pointer. Hiding alone does not make the waking press harmless:
  a touch tap's click is hit-tested after the touch ends, when the chip is back, and a double click's second half
  lands on it. So a claim within 500 ms of the chip waking is dropped (`CLAIM_AFTER_WAKE_MS`), timed by the events'
  own input times (`timeStamp`), so a busy TV that runs its handlers late still drops a quick double tap. The first tap only
  wakes it, and a tap once it is up claims. It fades in and out over `--motion-base`, and cuts under reduced motion.
- **It stays up** in the lobby (where it stands in the QR's place), in attract, while the TV is gone ("The TV
  is reconnecting..."), and on the room's TV back mid-song while another screen stands in ("TV again after this
  song", `tv:seat`'s `next`). A tap there still makes it the TV at once.

`p34-room-screen.spec.ts` holds each of these.

### A copy on the TV's clock

A copy plays the song on its own muted element, which drifts from the TV's. So it follows the TV's clock as core
relays it (`tv:clock`, `docs/SERVER.md#the-tv-clock-relay`). The rules are in `src/lib/tv/copy-clock.ts`.

1. **Offset to core.** The copy sends a short burst of `tv:ping`s on connect and then one every 30 s. It keeps the
   minimum-RTT sample of the last 8 (NTP's rule): offset = `serverAt - (t0 + rtt / 2)`.
2. **Target.** The TV is at `positionSec + (now + offset - serverAt)`, re-read on each `tv:clock` frame.
3. **Correction**, on the active slot only, while it plays the frame's entry:
   - under 20 ms off, it is left alone;
   - from 20 ms to 100 ms, `playbackRate` is trimmed by up to 3% (`1 ± min(0.03, error / 2 s)`), with
     `preservesPitch` off because the element is muted;
   - over 100 ms, it seeks. A seek needs two frames in a row to agree, so one stale frame from before a room seek
     cannot hop the words back. It aims ahead by the lag the last seek landed with (`nextSeekLead`, at most 300 ms);
   - a trim lasts only while frames keep coming: with no frame for 1 s (`CLOCK_STALE_MS`, the seat's socket dropped),
     or as soon as the copy stops following (another entry, paused, seeking), the rate goes back to 1, so a stale
     trim cannot drift the copy 30 ms a second.

   The proposal said 250 ms for the seek line. At 250 ms, a copy that started 150 ms late on a 4x-CPU device took
   5 s of trimming to catch up, and that start alone put p95 at 103 ms.

4. **The seat never follows.** Only a copy is handed `follow` (`isCopy` on the page). A slot without it goes back
   to rate 1 with pitch preserved, so a copy promoted mid-song becomes the room's clock exactly as it plays.
   `p34-copy-drift.spec.ts` checks that the TV's element never sees a `ratechange`.

Song changes and the "Now singing" card still come from the copy's own playback. Because the copy now ends
within its drift of the TV, its card goes up within ~30 ms of the TV's (the probe's `cardGapMs`).

**Measured** by `p34-copy-drift.spec.ts`, which runs a 60 s song with a pause, a resume, a seek and a natural end,
and the copy at 1x and 4x CPU. It reports the p95 |copy - TV|, the card gap and the share of time both screens light
the same line. Headless Chromium on a shared host paints both screens at only 7-12 fps, so two screens on one clock
still light a new line up to a frame apart. That is why the probe's floor for the same line is 98%, not the
proposal's 99.5%. Judge the 99.5% on real devices.

### The Screens page

`/settings/screens` is a Party page: anyone joined renames a screen, picks what a copy shows, and sees **Make this the
TV** and **Remove**, unless the room's host locked `screens` (D-02); then those actions show for the host alone. Its door, **Screens**, is on the room scope. It lists every `/tv` open in the room, the TV
first (`docs/SERVER.md#screens`).

- **Each row** (#1468, less text) starts with a speaker icon on the TV ("Plays the sound") or a muted one on a copy
  ("Quiet"), then the name, then a chip: **TV** on the TV, or a copy's drift ("12 ms behind", "ahead", "in step",
  `driftChip`, `$lib/screens`), none without a fresh report.
- **A screen opened in the last minute that nobody has named** is a `Spotlight` headed "Just opened", so the host
  can tell which one they just switched on.
- **The actions** are **Make this the TV**, **Rename** (inline, 32 characters at most) and **Remove**. Copies only
  get Make this the TV, and every screen but the room's TV gets Remove (`canRemove`), so a screen standing in for the
  TV while it is off can go. While a song is on, Make this the TV is disabled with a lock icon, and its name says
  why ("Make {name} the TV, locked while a song is on"): a screen becomes the TV mid-song only when tapped there.
- **Remove** takes the row off at once and shows a toast, "{name} removed", with **Undo** for the library's window
  (10 s); the server holds the removal until then (`docs/SERVER.md#screens`).
- **The first list comes with the page** from its host-gated load, so the page paints whole (CLS 0). After that it
  is polled every 2 s while the page is visible, not pushed, because a socket never carries the host.
- **The status line** (`role="status"`) is in the DOM from the start, empty, so a screen reader catches its first
  message. A refused action says what to do instead there.
- A row's buttons wait while its action is in flight, so a double tap sends one request. A Remove that finds the
  screen already gone counts as done. Escape cancels a rename.
- The page ends with **Add screen** (filled when no screen is open), which opens the join address with `/tv` as a QR
  and as text, the QR made in the page's load as the TV's is.
- **What each copy shows**, **Everything**, **Words only** or **Up next**, is a radio group (`ScreenShowPicker`, one
  tab stop and arrow keys, as `GuideSegments`). A pick shows at once and the copy follows within a second. The TV row
  has none: the TV always shows the whole stage. Each label keeps one line; where the three do not fit across (a
  Spotlight at 320), a container query stacks them, each still a 44 px tap.

`p34-screens.spec.ts` covers the page, the API, the removed screen, the cookieless cap and a script minting cookies;
`p34-words.spec.ts` covers Words only and `p34-board.spec.ts` Up next.

### The People page

Proposal 50, PR 4. `/settings/people` is for anyone joined, and the host. Its door, **People**, is on the room scope
for everyone. It lists the room's members under **Here** and **Away** (`docs/SERVER.md#removing-people`).

- **Each row** is the member's initial in their colour, their name, and a chip with their turns still to sing
  ("2 songs"), when they have any.
- **A ✕** (`Remove {name}`) is on every row the asker may remove, as the server says (`canRemove`): anyone but
  yourself, unless the room's host locked `people` (D-02); then only the host sees them.
- **The sheet**, a native modal `<dialog>` standing on the dock, asks **Remove {name}?** over the same row, with
  **Cancel** and **Remove**. Esc or a tap on the dim backdrop cancels.
- **The toast**, **{name} removed** with **Undo**, lasts the 10-second window. The row leaves the list at once; Undo
  cancels the removal on the server and the row comes back. A late Undo says "Too late to undo". A Remove the
  server refuses because the host locked it says "The host locked this."
- **The first list comes with the page**, and the page then polls every 2 s while visible, as the Screens page
  does, since the host may have no socket.

`probe/people-remove.spec.ts` covers the sheet, the toast, Undo, a guest removing someone here, the room host's
`people` lock, and the name coming free.

### Words only

A copy the host set to **Words only** (or opened as `/tv?show=words`) is a singer's monitor. Mid-song it shows the
line being sung and the next one, centred on black, and "Theo is next" top right in "Up next"'s place and type. It
has no lower-third, join corner, reactions or background, and the QR leaves the song-change card too. It follows the
song's lyrics offset (Earlier/Later) exactly as the TV does.

- **The two lines always fit.** Each gets a two-row budget (`LyricsOverlay`'s `wrapRows`), since bigger type wraps
  a real line. The type is 1.7× the room's lyric size (`WORDS_ONLY_SCALE`), capped (`fit`) at the size where two
  lines of two rows fill the screen, so the room's 300% cannot push either off it (83.6 px at 720p, from 100% up).
  The cap counts rows, not letters, so a wide font can still take a 42-character line to three: then the overlay
  steps the type down by 8% at a time until every shown line takes two rows at most (mono at 720p lands at 76.9 px).
  A single word longer than a row breaks (`overflow-wrap: anywhere`) rather than running off the side.
  Rows past those two are hidden, and neither edge fades, so nothing peeks in or out at an edge. `p34-words` holds
  it with 42-character lines (`LINE_MAX_CHARS`, the longest the TV keeps whole) at 1280 and 1920, at 100% and 300%,
  in the default font and in mono.
- **Only a copy mid-song.** The lobby and attract stay as they are, since the room scans the QR there.
- **The seat always shows everything.** A copy that takes the seat switches to Everything, and core stores that
  (`tv:show`), so it stays that way if it becomes a copy again. The room's stage always shows the whole night.
- **"Is next" steps aside for the copy chip**, as "Up next" does, so the two never share the top-right corner.
- **The switch:** the chrome cuts away, and the background fades out on its own `--motion-base` crossfade. The reel
  lands on the sung line at once rather than gliding there, as any change of its geometry does (the overlay's
  `snap`). ui:review row `tv-words-only`.

### Up next

A copy the host set to **Up next** (`/tv?show=board`) is a board for a kitchen or a hallway (`TvBoard`). Mid-song it
shows "Singing now" with the singer and song in a pill of their colour, the next three turns in the stored rotation
order (each with its singer's dot and song; a turn held after a failed play is left out, as the rotation skips it), and
a big QR with "Scan to sing" and the room code. It never shows the words, so its drift from the TV does not matter.

- **Everything else is as Words only:** only a copy mid-song, the lobby and attract unchanged, the seat always
  everything, no lower-third, join corner, reactions or background, and no second QR on the song-change card.
- **A turn whose song is still being made** reads "- making the karaoke" after its song, exactly when the singer's
  phone shows its making card (`queueCardKind`), in the lobby's own words.
- **Nobody next:** one line, "Nobody's next yet", over the QR's "Scan to sing".
- **On a phone-shaped screen** the QR goes under the turns.
- **Loaded on demand:** `TvBoard` is a dynamic import, so a screen never set to Up next does not ship its CSS
  (CLAIM 13's `/tv` budget). Until it has loaded, and if it cannot load, the screen shows the whole stage.
- **The switch:** the stage and the words cut away for the board, and the background fades out on its own
  crossfade. ui:review row `tv-up-next`.

### A song that won't play

ONE rule, in `src/lib/tv/stall-watchdog.ts`: **the song isn't moving.** A media error fails it at once. Otherwise,
while the slot's transport is `play` (active, on screen, holding this entry's src, not paused from a phone), a
playhead that has not moved for `STALL_RETRY_MS` (4 s) is reloaded once, quietly, and resumed where it stuck; still
not moving at `STALL_FAIL_MS` (8 s), the song has failed. That one timer covers a `play()` that rejects and leaves
the element paused, a stall mid-file and a file that never arrives. It never runs while the TV waits for a tap
(`NotAllowedError`): that is the whole TV's problem, and skipping there would burn every turn in the queue.

Three readings the watchdog does NOT count. The time inside a gap of more than 1 s between its own ticks (a frozen
tab, a TV out of standby) is forgiven, less one normal tick, so a single sleep does not fail a song on wake while
throttled 1 Hz ticks still add up to a failure. A first load still downloading, or with its fetch open and nothing
arrived yet, is not reloaded until it has been still for 4 s after that too, because the reload restarts it from zero:
a file that lands after 4 s gets until the 8 s failure to start, rather than being thrown away the moment it lands. And a
`play()` still unanswered after 4 s on a TV nobody has touched, for media that has been READY to play for 1 s, is treated
as an autoplay refusal (some TV browsers leave a refused play() pending rather than rejecting it). The 1 s lets a
`play()` that answers just after a slow file lands do so without a flash of the tap screen, and is short enough that a
refused one on a file landing before about 7 s still reaches the tap screen before the 8 s failure: the tap screen shows and
nothing is skipped. Media that never loaded is the song's stall, not the tap screen's, and a media error is the song's
whatever its play() is doing (`unansweredPlayIsAutoplay`). The slot's watchdog resets when its ENTRY changes, and only
then: the slot outlives its songs, and a room update for the same entry must not restart the count.

A guide-mix song has no src until its mix settles, so the watchdog above never sees it. `MixPendingWatch` covers that
wait instead (#1293): on screen, with the room playing and no src yet, past `MIX_PENDING_FAIL_MS` (25 s, beyond both of
the graph's own 10 s bounds), the song fails through the same `onfailed`. A slow mix that settles inside that time
plays as usual.

A `play()` rejection decides nothing by itself. Only `NotAllowedError` arms "Tap anywhere"; any other rejection is
left to the watchdog, because a set-and-forget TV never gets the tap, and an element that still advances is playing.
A rejection for a src the slot has since left is ignored outright (#974: the outgoing song's AbortError). The
element's `error` event asks the watchdog at once rather than at the next tick, so a dead file's card paints at most
one frame.

TvPlayer has ONE way out, `onfailed`, once per entry. The page sends `tv:telemetry` `failed` (never `ended`, which
would mark the turn sung), stamped with the entry the failing SLOT holds, and raises the "wouldn't play" takeover naming whose
song it was — "Theo's song wouldn't play", never the browser's reason — and who replaces it, captured at the failure
because the advance moves `upNext` on. In the missed preload window the failing slot holds `upNext`, so the notice
names that entry's singer and leaves "Up next" off until its replacement is known. A stale pair that re-sends a lost
end (#1001) re-sends it as the TV sent it: the controller keeps the status beside `#endedFrom`.
The next singer's song WAITS for the notice: the server starts it paused, and the TV pauses it locally at the failure,
because #988's swap would otherwise start the warmed song a round trip before the server's paused frame lands. When
the notice clears the TV sends `tv:telemetry` `resume`, stamped with the held song, and the card and the song start
together, so "Up next" stays true and no opening is lost
under a takeover. It is a real pause, so phones show it and the watchdog does not count it; the phone's "You're up"
fires once the TV has started the turn, which puts it beside the TV's card. A tap on "Tap anywhere" that still
cannot start the song spends the latch: the song is then the problem, and the watchdog fails it. There is no "won't play"
overlay: a failure the room can do nothing about is moved past, not displayed.

**The failed singer's phone, and only theirs, says so**, on `/turn`'s G-25 Song didn't play (ENC-TURN-090; the old
`SongDidntPlay` sheet and `$lib/song-didnt-play` are deleted). The held /queue row carries Try again and Pick
another on the owner's phone (`wont-play.spec.ts` drives them); other phones see "Didn't play" with no buttons, and
nothing else.

### The TV type floor

`src/routes/tv/+page.svelte` declares `font-size` on `:global(:root)`, and both halves of that are
load-bearing. It must be `:root`, because every `--tv-*` tier in `src/lib/tv/tokens.css` is a `rem` multiple of it and
a `font-size` on `.tv` would not re-root its descendants. It must come from inside THIS component rather
than `app.css`, because a Svelte stylesheet is injected only while its component is mounted, so the floor
reaches the `/tv` document alone — a global `:root` re-roots the phone's `--ph-*` ladder to ~19px and
regresses SC 1.4.4.

The value is `max(2.7vh, 20px) * clamp(0.8, var(--ui-scale), 1.6)`: the `vh` term scales with the panel and
the `20px` term is the windowed legibility floor. `--ui-scale` is declared with `@property` as a
`<number>`, so a non-numeric write falls back to 1 instead of poisoning the `clamp()` and dropping the whole
declaration — which would silently remove the floor. The stage-scale rule holds the
ten-foot floor this roots.

### Ready for tonight

`/settings/ready` is a Party page, anyone joined. Since D-13 (ENC-API-050) it reads the room's setup checks
(`docs/SERVER.md#setup-checks`) through `ws/legacy-adapter.ts` (`// shim: legacy-adapter`), until H-04's switch PR
replaces it. A guest reads the same rows without the admin's technical **Details**. Its door, **Ready for tonight**,
is the first row of the room scope.

- **One screen.** One row per check the phone lists (the TV, sound, phones can join, making new songs, room for new
  songs, a test song) and **Check again**. Each row has a dot (green; amber while it needs you; red; hollow while it
  checks), the check's name and its one line. Only when it is not ready, its fix in the danger ink. A red row with a
  technical cause has a **Details** disclosure, for the admin.
- **The rows come with the page**, so it paints whole (CLS 0). Opening it runs Check again (the karaoke maker looks
  again), and the page reads `/api/room/checks` every 400 ms until no row is checking, for at most 3 s, so it never
  hangs.
- **Every red row has a next move.** TV: **Show the TV link**, which then names the join address with `/tv`.
  Sound: **Play a test sound on the TV**, then **Yes, I heard it**. Room for new songs: **Open Songs**.
- **The test sound** is `$lib/tv/chime.ts`, which the TV imports only when it is sent one, so `/tv` loads none of
  it. It draws its own tap hint, in the TV's words, so the page's own state and bytes are unchanged.
- **Guest words.** "Karaoke maker", never "worker"; "lyrics service", never the provider's name, except in
  Details.

### Tonight on the TV

Anyone joined taps **Show the night** on the Queue tab, a Party control since the settings split. It is offered only
when nothing is playing or queued, and the server checks that again (docs/SERVER.md#tonight). The TV then plays `TvTonight.svelte` in
place of the lobby or attract screen: up to four slides, 6 s each, then the lobby again. A song starting ends it.

| Slide | Shows | Only when |
| --- | --- | --- |
| Totals | "2 songs · 2 singers · 5 cheers", or songs alone | always; songs alone when anyone in the night opted out |
| First song | its title and singer, in the singer's Spotlight band | its singer may be named |
| Who sang tonight | each named singer with their colour dot, in the order they first sang | anyone may be named |
| Last song | its title and singer, in their band | more than one song, and its singer may be named |

Nothing ranks anyone: there is no "song of the night", no counts per person or per song. The band takes the
singer's palette stop and its certified `on_fill` ink, as the Spotlight does. Every size is a `--tv-*` tier, so
the type floor holds (the probe checks every text box is 20 px or more and inside the safe area at 1920 and
1280). The pager sits beside the title, because the connection dot owns the top-right corner. The slides enter
with `--motion-slow`, transform and opacity only, and not at all under reduced motion.

`TvTonight` is a lazy chunk, loaded when `tv:tonight` arrives, so `/tv`'s first load ships none of it (CLAIM 13).
It has NO `<style>` block: SvelteKit still links a lazy chunk's stylesheet into the page's first load, as a file of
its own, which cost `/tv` more CSS than the inline block did. So its few rules are inline, and each slide rises in
by the Web Animations API with CSS's `ease`, skipped under reduced motion. Tap to first slide stays inside 300 ms
with the fetch. If the chunk will not load, the TV stays as it was and the host's next tap fetches it again under
`?retry=N`, as the toaster does; the URL comes from `config/chunk-url-plugin.ts`. The TV sends no answer, so the
host's phone says "Sent to the TV." rather than that the night is on
(`probe/tv-tonight.spec.ts`).

### The attract and lobby idles

Both idles are on the Spotlight ground (#1427, docs/design/redesign.md §1): ONE centred column each, every
fact said once, no gradient, no eyebrows, and "Encore" as quiet ink in the top-left corner. The QR's white quiet
zone is the screen's one lit surface: a code needs it to scan, and it carries no shadow and no pulse.

| Screen | Its one job | The column, top to bottom |
| --- | --- | --- |
| Attract (nobody here) | the first phone in | the QR, then the address and the code chip on one line, then `Karaoke` and the rotating phrase |
| Lobby (people, nothing playing) | someone picks | the headline, the wait only when a song is being made, Up for grabs, then the QR, the address, the code chip, and the roster at the foot |

The code chip (#1468) is a `#` mark and the code, with no "Room code" words; its `aria-label` keeps them. The
lobby's headline is a mic and "Pick a song" (`LOBBY_HEADLINE`), "Making karaoke..." while a turn is
made, or a stuck turn's own words. The line under it (`lobbyLine`) is there only when it adds a fact: the wait or a
stuck turn's way out. The wait names the soonest song being made, in rotation, in the singer's phone's words:
"Ana's song - ~2 min", "Ana's song - taking longer than usual" once it is overdue (lower case mid-line; the phone's
label and the TV's unnamed line keep "Taking"), and "This takes a minute" while
the room has no history to time it against (proposal 44). Who is in the
room is the roster's to say, so the count is never spelled out; a roster too long to show ends in "+N more".

The fixed `Karaoke` label never rotates, because it is the only thing telling a stranger what they are looking
at, and `.phrase-box` is a FIXED height computed as `--tv-phrase * 1.03 * --tv-phrase-lines` — the `1.03` is
`.phrase-line`'s own `line-height`, and the two must agree or the box no longer holds whole lines. A one-line and a
two-line phrase must not move anything around them.

The phrase set is a shuffled bag (`src/lib/tv/phrases.ts`) seeded from the room code, so a room's rotation
is deterministic and no phrase repeats until the set has shown; the only place a repeat could appear is the
SEAM between two passes, which `refill` re-draws against. `MAX_PHRASE_CHARS` is 24, measured in-browser at
84px/900 in the 820px panel, where 23 chars fits two lines and 30 spills to three. Reduced motion stops the
rotation TWO independent ways, either sufficient: the JS clock never starts, and the crossfade is a CSS
animation gated on `no-preference` replayed by a `{#key}` remount.

A typed address is ONE unbreakable token, so neither `.jt-url` nor the lobby's `.url` carries `overflow-wrap`; the
full-width column is what makes it fit. Wherever a value is tracked out (`.jt-code`, the lobby's `.code-v`) the
`padding-left` must EQUAL that element's own `letter-spacing`: tracking adds its space after the last glyph too,
and a centred shrink-to-fit box includes it, so the glyphs otherwise sit left of true centre by half the tracking.
`shot/tv-lobby.spec.ts` pins both screens at 1920 and 1280: the column's parts in order, on the centre line and on
screen, each fact once, and no host notice.

The lobby is a flex COLUMN whose roster strip is IN FLOW, not `position: absolute`: centred across the full
`inset: 0` box with the strip pinned to the bottom, the two intersected on short panels and DOM order
painted the chips over the typed join address. The strip's own height is what reserves its band at every
resolution. Its horizontal padding is `--tv-strip-corner-clear` on BOTH sides, which carries the overscan
inset AND reserves the bottom-right corner controls, which paint above it — without it a wrapped roster's
last chip landed under the fullscreen button. There is no `overflow: hidden`: a hard clip silently ate
roster members, so the `.dense` step-down shrinks the chips instead. Density keys on total CHARACTERS, not a
count: `displayName` admits 32, so nine long names already overflow the two rows the strip's `26vh` cap holds
while a count rule sits quiet until 13. `CHAR_BUDGET` is `CHIP_STEPDOWN` times a typical name, and both are
read off the DATA rather than a measurement of the rendered strip. The strip has no "In the room" label (an
eyebrow) and no backdrop: the names and their dots are the label. **The strip holds two rows' height (`17.6vh`)
from the first guest, rows at its foot** (#1647): the stack centres in what the strip leaves, so a strip that grew
from one row to two moved the whole lobby up. `tv-lobby-fits` holds both halves at 1280x720 and 1920x1080: the
heading does not move as the roster wraps, and a stuck turn's two-line headline with one row of guests keeps the
whole column on screen, above the roster.
A name is capped by the strip's width, not `16ch`, so a long one uses the room the row has (#1646). On "Up next" and
the words-only line, a long name ellipsises and "is next" never does.

**An unroutable join address is the host's to fix, so no TV screen says so** (redesign T6, P09). The QR renders in
every state, reachable or not, and `/settings/server`'s Joining card says "Phones can't open this address"
(`UNREACHABLE_JOIN` in `src/lib/tv/join-address.ts`) when the address in effect fails `isUnreachableJoinOrigin`,
under the field that fixes it. The STATED TRADE is that a guest can scan a code that will not resolve: the
address is only unroutable when nobody has set a party address, which in practice means a laptop showing this to
itself, and the host who opened it is the one person who reads the settings page. `tv-stage-words` holds both
halves: the host is told, and attract, the lobby and the stage never are.

### Up for grabs

Proposal 42, PR 1. When nobody's queued, the lobby shows one row under its headline, above the QR: **Up for
grabs**, then three songs the box has already made, each its title and artist on ONE line in the room gold (the chorus's `#ffdf7a`,
written out because `/tv` ships no shared token for it; `chorus.test.ts` holds the two equal). One line because
the 720p lobby has no second line to spare: the probe checks the stack stays on screen at 1280 with the row
filled. Which songs, and when the sync carries them, is docs/SERVER.md#up-for-grabs.

- **Its height is held.** While the host's switch is on, the row is in the lobby with a fixed height whether it
  has songs or not, and the songs fade in and out by opacity alone (`--motion-slow`, a cut under reduced motion).
  The last songs stay in the row while it fades out. So the row itself never moves anything: the probe holds its
  height and its gaps to the line above and the QR below through a turn being made and the queue emptying. The
  lobby still re-centres when its headline changes, as it did before this row.
- **Switched off, it is not there at all,** so the lobby is exactly what it was.
- **Lobby only.** Nothing on the stage while a song plays (the stage is for the room), and nothing on attract.
- **On the phone (PR 2), the Queue's empty state lists the same songs,** under "Nothing queued yet" and, with a
  song playing (#1535), under "Nobody's up next". One row each: the title, the
  artist under it, and **Sing it**, a 44 px button. A tap is the queue's ordinary `addSong`, so rotation, the
  per-singer cap and On deck apply as for any add. **Find a song** stays under the list, quiet (ghost) while songs
  are offered. The room store keeps `upForGrabs` from each `queue:sync`, so the Queue sheet, which renders the same
  page, shows it too. The sync carries the songs whenever nothing is queued; the playing song is an entry, so it is
  never offered, and the stage still draws no row.

### The full-screen takeovers

Each takeover says what it is in words, so colour is never the only carrier; the words are sentence case, never an
uppercase eyebrow (redesign step 8). **The Now singing card is one BAND in the singer's colour** across the middle of
the stage (30vh down, 40vh tall), from the singer's palette stop with its certified `on_fill` as the ink, so the card
is in the singer's colour on every one of the 48 stops. **The "wouldn't play" notice is a turn change, not an alarm**
(#1430, the redesign's T7): with a next singer it is the same band in THEIR colour, "Theo's song wouldn't play - Up
next" over their name and song, so the room sees whose turn it is; with nobody next it is the words alone on the
scrim. No warning mark, no red. The processing takeover keeps `--warn` as a non-text border and wash. Behind them
the backdrop is a radial SCRIM, not an opaque wash:
a wash blanks the room's chosen backdrop for every song change, which is the exact black flash the
background layer's visibility band exists to avoid, undone one layer up — and it would hide the join block
that must stay visible through it. "Next up" is untrue for the first song of the evening, so the label reads
"Now singing" until `openedOnce`. The processing takeover's words come from `processStageLabel`, the one
guest-facing process vocabulary shared with the phone. Its bar and current step are the song's `liveStatus`
through `waitingProgress`, the phone's own `overallProcessPct` figure, and with no live status held for the song
it draws neither: a fixed "representative" bar contradicted the phone's real %.

The takeovers share ONE `.takeover-layer` that stays mounted, so a card can fade out as well as in (an `{#if}`
unmount cannot animate, and `transition:` is banned): it fades in over `--motion-slow` while the lines rise one
`--tv-space-4xl`, fades out over `--motion-base` `ease` with the player slots' crossfade, and a change of words while
it is up re-rises only the lines. The lyric reel stays unmounted until the card has gone, then fades in over
`--motion-fast` (`lyrics-arrive`): a real lyric line is as wide as the card's, so the two never share a frame. So the
first line is up when the song starts, the intro card's exit starts `--motion-base` + `--motion-fast` before its hold
ends (when the hold's end would start the song; over a still-loading slot the card stays), and the reel comes up in the
hold's last moment without advancing. A hold too short to fit the fade-in, a 600 ms readable beat and the lead
(the room allows 500 ms) is not led: its card leaves at the hold's end. Under `prefers-reduced-motion: reduce` both cut
at the hold's end. Reduce switched on during a led exit puts the card back in the same frame: the layer's `leading`
class holds it up in CSS, before the page's `matchMedia` listener has run.

While the layer is up, the card is the whole stage. The scrim is transparent past 62% of its radius, so the stage
chrome in the corners shows through it: the lower third and its progress line are hidden, or "Now singing Maya" is on screen twice, and the stage's own corner QR is hidden while `transient`
holds the dimmed `.takeover-join` copy, or the two stack at full brightness in one box. Both hide by `visibility`,
so `--tv-chrome-h` does not move. "Up next" stays: it is a different fact. Both
cut out as the card comes up. The progress line (`edge`, or none: D-44) is the singer pill's own and comes back with
it. The lower
third CUTS back in only once the card's exit fade has ENDED (`cardPainted`), or for the fade's first frames it repeats
the name the card is still showing.

The QR's 1.0 to 0.72 step is a CUT, at both ends of the card, on purpose. A fade needs both copies painted at once
(the stage's under the takeover, the dimmed one above it), and that is two QRs in one box for the fade's length, the
bug this rule removes. Dimming the stage's own copy in place does not work either: it sits under the takeover layer,
and the scrim is still about half up at that corner. The step is the same white tile at 72%, in a slot that does not
move.

**The lower-third is the singer's PILL** (redesign step 8): name, song and key on one opaque fill in the singer's
palette stop, inked in its certified `on_fill`, so it reads on any backdrop with no shadow or stroke, and the singer is
named once, in their own colour. Its underline is the progress: the default `edge` style draws a line along the
pill's bottom edge, inside the safe area, where it used to run along the screen's bottom edge in overscan; `card`
puts the bar and countdown in the pill; `corner` and `off` are unchanged. "Up next" reads "Theo is next" (`IS_NEXT`)
with the song under it, and the join corner drops its "Scan to join" eyebrow: the QR, the address and the code say it.
`.ls-song` clamps to two lines with `-webkit-line-clamp`, which needs the `-webkit` box display and hidden
overflow beside it to take effect at all, and `.ls-artist` must NOT carry `white-space`/`overflow` of its
own: the overflow pair is inert on an inline element while `nowrap` DOES apply and hard-clips a long credit
mid-word.

### TV cheers

A fan's cheer (`room:reacted`) floats up the TV behind the lyrics (#1467, `src/lib/tv/Reactions.svelte`). One
layer covers the safe area on `--z-tv-screen`, below the reel's `--z-tv-reel`, so a line always paints over a disc;
its stroke and shadow keep it readable there. The layer shares its tier with the lobby, attract and Tonight, which
never show during a song. Each disc (`--tv-reaction-w`, 6.4vw, 72-240px) starts at the bottom at a random x, at
least a quarter of the width from the last one, and rises the layer's height in 3.2-4 s while a nested wrapper sways
it sideways on its own random period. Both animate transform and opacity only, over an opaque fill. Discs are
released 800 ms apart from each one's animation start, so at most 5 are on screen, and the waiting line keeps the
newest 6. Under reduced motion each disc fades in place on one of four rows, with no sway. The lyrics keep their
whole width: nothing reserves a lane for the cheers. `reactions-lane` holds the safe area, the tier, the cap, the
rate limit and the reduced-motion path.

### The visualizer stage

Song colours (proposal 31). `src/lib/tv/VisualizerStage.svelte` owns only the loop; the five shapes in
`src/lib/tv/visualizers.ts` (Glow, the default, then Plasma, Starfield, Ripples, Phase curves) are pure
functions of the frame. This is the SECOND rAF loop on the TV, so three costs are managed: the draw is capped
at ~30fps (`FRAME_MS = 33`) because the lyric ball keeps the stronger claim on the frame budget; the backing
store is reduced to `SCALE = 0.5` and stretched by CSS, which cuts fill cost roughly fourfold; and `playing`
going false CANCELS the frame rather than merely hiding the canvas. Under `prefers-reduced-motion: reduce`
it draws ONE frame and stops — a still backdrop is a legitimate background — enforced by
a rendered probe, because a CSS-parsing check cannot see a canvas.

**Its time is the lyrics' clock**, not a wall clock: the song position from `onposition`, anchored on every tick
and on every `playing` flip and extrapolated by `drawPosition`, plus the room's lyric lead, so the swell lands on
the beat as the ball lands on the word. It is still while the song is paused or between songs. Its input is the
worker's `derived/visual/{id}.json` (`docs/arch/05-worker.md` §3.2), fetched from `/media` when the song comes on
and read defensively by `src/lib/tv/song-colours.ts`: `swellAt(t)` is the energy between 50 ms bins plus a kick
that peaks on each onset and fades over 220 ms. A song made before song colours (or with no picture) draws in the
room colour's hue with no swell. Music video and Your pictures draw Song colours until their PRs build them.

Every reactive input is read SYNCHRONOUSLY in the effect body, because a value read only inside the rAF callback
is read outside the effect's synchronous pass and the effect subscribes to nothing. Every colour comes from
`stageHueToHex` or the song's palette, which the worker maps into the same stage tier: that is the brightness
bound, because a raw `hsl()`/`rgb()` value is how a stage backdrop becomes the brightest thing behind the reel.
Spectrum bars and oscilloscopes are deliberately ABSENT: the envelope is loudness and onsets, not a spectrum.

**A moving stage drops the lyric mask.** A software-rendered TV redraws the viewport's `mask-image` whenever
anything under it moves, which a moving backdrop makes true on every frame. So with Song colours on, the viewport
drops its mask and every row at or past the outermost context rows dims to opacity 0.4 instead, so a row crossing
the edge never flashes bright. All of it is inline, the fade included (and only when motion is allowed), so a still
stage and the `/tv` stylesheet are exactly as before. The frame-drop probe
`p31-song-colours-frames` measures lyrics at 1920×1080 in back-to-back pairs of 2.5 s windows, Black and Song
colours, and judges the median of what Song colours adds within a pair.

### Behind the lyrics

`/settings/behind`, a page of the room scope behind a door in "The TV" (proposal 31). Until C-05 replaces it, it
offers D-44's three `tvBehind` choices, each a swatch and a label: The beat, One colour, Visualizer
(`$lib/backdrop-choices.ts`). The old TV draws them as its old Black, the stage colour and Song colours' Glow
(`legacyBackdrop`, `$lib/ws/legacy-tv.ts`). The colour, Darken and Shape controls went with their columns (D-44).

### Reading a lyrics artifact

`src/lib/tv/lyrics.ts` treats model output as UNTRUSTED: every accessor is defensive, and a missing or NaN
bound reads as "not yet sung" rather than throwing. Whisper returns VAD/decoder SEGMENTS of up to ~30s
rather than lyric lines, and after forced alignment every word has timings, so the PAUSES are where lines
break. That resegmentation lives in the DISPLAY layer rather than the worker, so it fixes artifacts already
on disk with no re-process.

Two refusals in it are load-bearing. It only splits a line that is ALREADY too long, because applied
unconditionally a pause splits on any held note and turns a correct short line into two rows that flash
past. And it REFUSES to split at all when the timed words do not cover the line's text (`COVERAGE_MIN`),
because `normalize_lyrics` drops un-timed words and rebuilding from `words` would silently DELETE lyrics
from the screen — one badly-wrapped line beats a line with words missing. An orphan merges into whichever
neighbour it is closer to IN TIME, because both directions occur in real lyrics and always appending
backwards produces "I want to have control. I". A duet `part` is carried onto every row a source line splits
into, or a long duet line loses its colour. A word-timed line can carry `romanization` too (#1555); a split
keeps the whole line's reading on its first row only, because a reading per row would need one per word.

**TWO LEADS, TWO JOBS, AND BOTH ARE APPLIED AT DISPLAY TIME** so the artifact stays a faithful record of
where the words are.

`LYRICS_LEAD_SEC` (`lib/tv/lyrics.ts`) is 0 and stays 0: it is the overlay's default when NO room settings
reach it, and the bench's TV port reads that constant, so every recorded `highlight` number measures the
artifact's own accuracy rather than a room's display compensation.

`DEFAULT_LYRICS_LEAD_MS` — the ROOM setting's default, which is what a real TV runs with — is **40 ms**
since W5 (PLAN-alignment-v3). ITU-R BT.1359's lip-sync tolerance is ASYMMETRIC (video late of audio is
noticed at about −45 ms, early at about +125 ms), a karaoke highlight has the same asymmetry — a word that
lights after it is sung reads as broken, one that lights a hair early reads as correct — and over the 5693
hand-timed word onsets of the bench corpus a +40 ms display lead moves the share inside that band from
**73.2% to 78.6%**, which is also the swept ARGMAX (5 ms steps, same peak on a claim-anchored document, on a
blind decode and on a jittered claim; the review's 66.0% → 75.0% is the same measurement on the pre-W4 clock
and the base bundle and still reproduces there — W4's clock and W5's bundle flip moved the distribution, not
the physics). **EXISTING ROOMS WERE BACKFILLED TO IT**, because a changed column default reaches none of them
— `setRoom` writes every column and `getRoom` returns the stored value, so nothing reads a default at runtime
— and the 5.4 points would otherwise have gone to rooms created after the upgrade only (a pre-release
migration did it once: the knob shipped at 0, so a stored 0 and the old default could not be told apart;
since the [migration reset](SERVER.md#schema-and-migrations) every database starts from the 40 ms default). It is a DISPLAY
compensation, not a timing correction: the worker's acoustic
`generate.ONSET_LEAD_SEC` (30 ms, re-fitted on the exact frame grid) did not move and must not, or the
published artifact lies to every consumer. The exact value is still owed a measurement of the TV's own
video latency (compositor + HDMI + panel processing, commonly 20–100 ms on a consumer TV outside game
mode), which eats into the same budget; `lyricsLeadMs` is the per-room knob until then.
