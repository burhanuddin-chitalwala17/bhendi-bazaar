# /bb-review — Screens: rendering mode, design tokens, images, mobile-first, front-end layering

Loaded by [SKILL.md](SKILL.md) when the diff touches src/app/**/*.tsx, src/components/**, styles or tokens.

**Rendering mode** ([CLAUDE.md](../../../CLAUDE.md) — render on the server by default)
- A new `"use client"` on a component that only reads and displays. Ask what interactivity earned it; if the answer is "it needed data", it wanted props.
- A client-side `fetch("/api/…")` for a read a server component could have done. The route handler and the client wrapper are both then dead weight, and the user gets a spinner over data the server already had.
- A new route handler with no browser caller — a read reachable from a server component does not need one.
- `"use client"` at the top of a page whose interactive part is one button. Push the boundary down to the leaf.

**Design tokens — every axis, not just colour** ([ADR-0022](../../../docs/adr/0022-design-decisions-go-through-tokens.md))

Every design decision reaches the UI through a token in `src/app/globals.css`. A literal at the call site pins one value in one place, which is what made a rebrand a one-file edit here while a redesign was a hundred-file hunt. `tests/unit/design-tokens.test.ts` fails the build on the mechanical cases across all six axes:

| Axis | Use | Never |
|---|---|---|
| Colour | `primary`, `muted`, `destructive`, `success`/`warning`/`info`, `scrim`, `hero` | `bg-emerald-50`, `text-gray-500`, `text-[#0a0a0a]` |
| Type size | `text-4xs`/`3xs`/`2xs` below Tailwind's `text-xs`, then the normal scale | `text-[0.7rem]`, `text-[11px]` |
| Tracking | `tracking-label`/`-eyebrow`/`-eyebrow-wide`/`-display` | `tracking-[0.18em]` |
| Elevation | `shadow-raised`/`-lifted`/`-overlay`/`-inset-field` | `shadow-sm`, `shadow-lg` |
| Shape | `rounded-card` (surfaces), `rounded-field` (controls) | picking a raw step per component |
| Page width | `<PageShell width=…>`, `max-w-page` | `mx-auto max-w-3xl` on a page |

The test catches those. **The review job is the cases it cannot judge:**

- A **new allowlist entry** — legitimate only for literals that are *data* (`category-accent.ts`) or a third party's property (`social-brand.ts`), never for styling convenience. Each entry names the one rule it is excused from; an entry that widens is a finding.
- A **raw colour smuggled inside an arbitrary value** — `bg-[radial-gradient(…,rgba(250,250,249,0.12),…)]`, `shadow-[0_2px_#000]`, `border-[oklch(…)]`. The regexes scan named palette classes and bare hex, so these pass the suite and are still literals. **This has already shipped once**, in the home hero's two decorative overlays.
- A **`dark:` override next to a token** — usually the wrong token, since tokens flip themes by themselves.
- An **overlay mapped to a theme token** — `bg-foreground/50` as a dim layer inverts in dark mode; that is `scrim`.
- A **new one-off token for a single component** — the vocabulary is small on purpose; ask whether an existing token names the same job. Elevation especially: the roles answer *what is this*, so a fifth role needs a fifth kind of thing, not a fifth shadow size.
- A **type step used against its meaning** — `text-4xs` exists for the 105px product tile ([ADR-0016](../../../docs/adr/0016-mobile-app-shell.md)), not as a way to fit copy that is too long. Nine-pixel text on a desktop surface is a finding.
- **Other arbitrary bracket values** (`w-[123px]`, `max-w-[10rem]`, `h-[42px]`) without a stated reason — Tailwind's scale is the size/spacing token system, and these are outside every regex above.

**A `font-*` class must resolve to a real family.** `--font-heading` was set by `next/font` but never registered as a theme token, so `font-heading` sat in twenty files — every page title among them — generating **no CSS at all** while every heading silently rendered in the body face. The suite now fails any `font-*` class with no matching `--font-*` token. In review, treat a new font utility as a claim to verify, not a class to read past: a class that does nothing looks exactly like a class that works.

**Reuse before invention.** A new UI element hand-rolled where a shared component exists (`PageShell`, `PageHeader`, `HeroBanner`, `DataTable`, `StatusBadge`, `Card`, `FormInput`, `PortalSidebar`, `PortalHeader`) — the org orders page shipped with a hand-rolled table while `DataTable` sat unused, and eight admin pages each spelled out the same `<h1>` before `PageHeader` existed. That is how two of everything happens.

```bash
git diff $RANGE -- 'src/**/*.tsx' | grep -nE 'text-\[[0-9.]+(rem|px|em)|tracking-\[|shadow-(xs|sm|md|lg|xl)\b|rgba?\(|oklch\(|mx-auto max-w-|font-[a-z]+'
```
The grep is a prompt, not the check — the suite already blocks the mechanical cases, so a hit here is usually either a blind spot above or a false positive.

**Image delivery** ([ADR-0026](../../../docs/adr/0026-images-are-delivered-through-the-optimizer.md) — stored small; [ADR-0075](../../../docs/adr/0075-photographs-are-stored-at-each-delivery-width-and-served-without-an-optimizer.md) — stored at each delivery width, served by our loader, no optimizer)

Vercel Blob's free transfer allowance was exhausted pre-launch by three changes that all looked right on screen; images now live in R2 ([ADR-0028](../../../docs/adr/0028-images-live-in-cloudflare-r2.md)) and the same rules hold. `tests/unit/image-delivery.test.ts` fails the build on a raw `<img>`, on `unoptimized`, and on `fill` without `sizes`. **The review job is what it cannot judge:**

- A **new allowlist entry**. Legitimate only for a local `blob:`/`data:` preview (bytes already in the page, and not something `next/image` accepts) or a renderer that cannot take `next/image` — Satori, in `opengraph-image.tsx`. "It was easier" is a finding, and so is an entry whose stated reason does not match what the file does.
- A **`sizes` that overstates the slot.** The test only checks that `sizes` exists. `sizes="100vw"` on a 64px avatar passes it and downloads the viewport width — the same overrun, now invisible. Read the value against the class list: a `size-16` box is `64px`, not `100vw`. The product tile's value is `PRODUCT_TILE_SIZES`; a second spelling of the same grid is a finding.
- A **new upload path that skips normalisation.** A server upload reaching `putObject` (`server/catalog/object-store.ts`) without `normalizeImage`. Browser-direct uploads (`uploadDirect`) must `downscaleImage` first, and `image-delivery.test.ts` fails a caller that doesn't, so judge only new allowlist entries.
- **A second spelling of the size budget.** `MAX_IMAGE_EDGE` and `IMAGE_QUALITY` are declared once in `server/catalog/media.ts` because two paths enforce them; a local `1600` is the drift starting.
- An **image fetched server-side per render** — an OG image or a metadata route pulling an R2 URL on every request.
- **A photograph reaching the store without width copies.** A write through `putObject` gets them; bytes a browser PUT directly need `ensureWidthCopies` before anything renders them through `next/image`, or the loader points at a file that does not exist. A new presigned path with no confirm step is the case to look for.
- **A canvas reading a stored image** needs `crossOrigin = "anonymous"`: the loader's URL is the bucket's domain, not ours.

```bash
git diff $RANGE -- 'src/**/*.tsx' | grep -nE '<img|unoptimized|sizes="100vw"|no-img-element'
```
The grep is a prompt, not the check — the suite blocks the mechanical cases, so a hit is usually a new allowlist entry to judge or an overstated `sizes`.

**Mobile-first** ([ADR-0015](../../../docs/adr/0015-mobile-first-design.md) — base styles target a ~360px phone; breakpoints add, never restore)
- A **multi-column base**: `grid-cols-2/3/4` or a side-by-side flex row with no breakpoint prefix and no single-column base. The base layout is one column; `sm:`/`md:` add columns.
- A **desktop-first breakpoint**: base styles sized for a wide screen with small screens patched afterwards — the tell is a bare `hidden` paired with `md:flex`/`md:block` on something a buyer needs. Hiding a *primary action* (search, sign-in, nav, submit) below a breakpoint requires an equivalent mobile affordance **in the same diff**; hiding decoration is fine.
- A **hover-only affordance**: `opacity-0 group-hover:opacity-100` (or `hover:` revealing a control) with no visible-by-default state below `md`. Touch has no hover; the control simply doesn't exist on a phone.
- An **undersized touch target**: an interactive element below `size-9` (36px) — `h-7 w-7` icon buttons, bare-glyph `<button>`s with only `px-*`. Primary controls (submit, stepper, close) want ≥40px. A destructive control within one `gap-2` of a frequent-use control is the mis-tap setup.
- An **unscrollable overlay**: anything `fixed` + centred without `max-h-overlay` (the cap token in `globals.css`) and `overflow-y-auto` — the content clips and the bottom button becomes unreachable. A raw `max-h-[NNdvh]`/`[NNvh]` is the token's job; `DialogContent` already carries both, so a hand-rolled modal must too (or better, become a `Dialog`).
- An **input override that reintroduces iOS zoom**: `text-xs`/`text-sm` at base on an `Input` — the primitive's `text-base md:text-sm` is a deliberate guard. Also: a numeric field (PIN, OTP, quantity) without `inputMode`, an address/identity field without its `autoComplete` token.
- A **fixed width that can't fit 360px**: `w-[NNNpx]`/`min-w-*` ≥ ~16rem without an `sm:` gate, or `flex-1`/`justify-between` rows of no-wrap content missing `min-w-0`/`flex-wrap` — the classic horizontal-overflow pair.
- **DOM order vs mobile reading order**: stacked grids render in source order. If a buyer must see something before acting on it (the bill before Place Order), it must precede the action in the DOM; grid placement handles desktop.
```bash
git diff $RANGE -- 'src/**/*.tsx' | grep -nE 'grid-cols-[2-9]' | grep -vE '(sm|md|lg):grid-cols'
git diff $RANGE -- 'src/**/*.tsx' | grep -nE 'hidden (sm|md|lg):(flex|block|inline)|opacity-0 group-hover|h-[4-7] w-[4-7]"|size-[4-8]"|text-xs.*<Input|min-w-(64|72|80|96)\b' 
```
The grep is a prompt, not the check — most of these are judged by reading the component at 360px in your head. Dense admin tables satisfy the single-column rule by scrolling inside `overflow-x-auto` instead of reflowing.

**Front-end layering** ([ADR-0048](../../../docs/adr/0048-a-component-renders-a-hook-holds-state-an-api-client-makes-the-call.md), [ADR-0049](../../../docs/adr/0049-colour-is-a-primitive-palette-read-through-semantic-tokens.md), [ADR-0050](../../../docs/adr/0050-three-form-factors-on-tailwinds-own-breakpoints.md); rules in [src/components/CLAUDE.md](../../../src/components/CLAUDE.md))

`api-clients.test.ts`, `module-boundaries.test.ts`, `design-tokens.test.ts` and `form-factors.test.ts` block the mechanical cases: `fetch` outside a client, `@prisma/client` in a component, raw colour outside the palette, an invented breakpoint. **The review job is what they cannot judge:**
- A client that **swallows an error** (returns a fallback, logs and continues) where the caller needed to know. Toasting is the caller's job, and so is deciding a failure is fine.
- A **hook doing two jobs**: fetching *and* holding form state, or returning presentation. Split it.
- A **DTO that is a row in disguise**: a `*.types` interface copying every column so a component can be handed the whole record.
- A **new palette primitive**: a new colour the system now owns. Ask whether an existing one was meant, since the `-soft` twins exist because nobody asked.
- A **`sizes` string that disagrees with its grid**: check it against the layout classes around it. The gallery shipped half-resolution images to tablets this way.
- **A layout branch in a script** (`useIsTabletUp`) where CSS breakpoints would do. Scripts branch only for surface pairs (ADR-0040) and rendition choice.
