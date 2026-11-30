---
name: bb-review
description: Pre-merge review for bhendi-bazaar. Checks a diff against the seven Project Invariants in CLAUDE.md (pricing authority, payment state, integer paise, boundary validation, one repository per aggregate, conditional stock, seed safety) plus design tokens and the primitive palette (ADR-0022, ADR-0049), front-end layering — API clients, hooks, DTO props (ADR-0048) — form factors (ADR-0050), image delivery (ADR-0026), mobile-first UI (ADR-0015), portal guards, allowlist edits, and the documentation conventions. Invoke before any PR is considered done. Different from the built-in /review — this one knows the project's rules. Examples — "/bb-review", "/bb-review before I merge", "review my diff against the invariants".
---

# /bb-review — pre-merge review

Reviews the current diff against **this project's** rules, not general good practice. The built-in `/review` covers generic code quality; this covers the things that have actually gone wrong here.

## Scope

Work is committed on `develop` one PR-sized unit at a time, so `main...HEAD` is weeks of commits, not a PR. Pick the range in this order:
1. A range, commit or path the user names.
2. On a feature branch: `git diff develop...HEAD`.
3. Otherwise, uncommitted work plus the last commit: `git diff HEAD~1`. Ask if the unit spans more commits.

Below, `$RANGE` stands for whichever you chose; `git diff --stat $RANGE` first, to orient.

Read the whole changed file, not just the hunk — several invariants below are about what a file *doesn't* do, which a hunk cannot show.

---

## Part 1 — The seven Invariants

These are **hard blocks** ([CLAUDE.md](../../../CLAUDE.md)). A violation means the PR is not ready, regardless of anything else. Each has an ADR; cite it so the finding is arguable rather than an assertion.

### I1 · Server holds pricing authority — [ADR-0002](../../../docs/adr/0002-server-holds-pricing-authority.md)
Does any new or changed code persist, or charge, a monetary value that arrived in a request body?
- A price, total, subtotal, discount, or gateway amount read from `request.json()` and then written or sent onward.
- A schema newly *accepting* a price field.
- A total "validated" by comparison against other client-supplied numbers — self-consistency is not verification.
```bash
git diff $RANGE -- src/app/api src/lib/validation server | grep -nE '\b(price|salePrice|amount|total|subtotal|grandTotal|discount)\b'
```
Ask of each hit: *where did this number come from?* If the answer is the request, it is a violation.

### I2 · Payment state only on a verified gateway signal — [ADR-0005](../../../docs/adr/0005-payment-state-server-only.md)
- Any write of `paymentStatus` outside the single confirmation path.
- `paymentStatus` appearing in a request schema.
- A handler that verifies a signature and returns a boolean instead of performing the transition.
- **A webhook or verification path that returns 2xx on an unrecognised or unmatched payload.** This is how a dead payment path stayed invisible; treat a silent success as a violation in its own right.
- A signature compared with `===` rather than `crypto.timingSafeEqual`.

### I3 · Money is integer paise — [ADR-0004](../../../docs/adr/0004-money-as-integer-paise.md)
- A new `Float` monetary column, or float arithmetic on money.
- **Any epsilon comparison on an amount** (`Math.abs(a - b) < ...`). This is a violation, not a tolerance.
- A `* 100` or `/ 100` outside `src/lib/format.ts` — the conversion belongs in one place.

### I4 · Every body parsed, never cast — [CLAUDE.md](../../../CLAUDE.md) Invariant 4
```bash
git diff $RANGE | grep -nE 'request\.json\(\)\s*\)?\s*as |as unknown as'
```
- `as SomeType` on `await request.json()` — a compile-time fiction with no runtime effect.
- `data: input` into a Prisma call where `input` traces back to a request body (mass assignment).
- A create that whitelists fields while its matching update does not.
- Server-owned fields accepted as input: `rating`, `reviewsCount`, `createdAt`, `updatedAt`, `paymentStatus`, computed totals, `slug`.
- **`any` in a route handler, auth, or payment code** — a defect at a trust boundary, not a style issue.

### I5 · One aggregate, one repository — [ADR-0003](../../../docs/adr/0003-one-repository-per-aggregate.md)
- A `prisma.<model>` call outside that model's repository — including in a route handler.
- A **new** repository module for a table that already has one.
- A duplicated class or singleton export name.
- A closed set (enum / `as const` union) declared a second time.
```bash
git diff $RANGE -- src/app/api | grep -nE 'prisma\.[a-z]'
```

### I6 · Stock moves conditionally, in-transaction — [ADR-0007](../../../docs/adr/0007-conditional-stock-decrement.md)
- A stock read followed by a stock write. Read-then-write is not a check, even inside `$transaction` — the default isolation permits concurrent callers to pass the same check.
- Stock changed outside the transaction that creates the order.
- More generally: **any invariant guarded by a read rather than by a conditional write.**

### I7 · Seeds refuse non-local databases — [CLAUDE.md](../../../CLAUDE.md) Invariant 7
- Any new destructive operation under `prisma/` without a host check.
- A guard written as a denylist of production hosts rather than an allowlist of local ones — a denylist fails open on an unrecognised host.
- A credential literal in a seed.

---

## Part 1b — Load what the diff touches

The rest of the checklist is split by what a change touches, so a review reads only what applies ([ADR-0086](../../../docs/adr/0086-the-review-checklist-loads-only-what-the-diff-touches.md)). Run `git diff --name-only $RANGE`, then read each file whose paths appear — all of them for a change that spans the stack:

| The diff touches | Read |
|---|---|
| `src/app/api/**`, `server/**`, `src/lib/validation/**`, a form or a `use*Form` hook | [api-and-forms.md](api-and-forms.md) — route handlers, domain errors, client wrappers, forms, portal guards |
| `src/app/**/*.tsx`, `src/components/**`, styles or tokens | [ui.md](ui.md) — rendering mode, design tokens, image delivery, mobile-first, front-end layering |
| `server/listing/**`, `server/channels/**`, a seed, a job | [listing-channels.md](listing-channels.md) |
| any `*.md`, `docs/**`, `.claude/**` | [docs.md](docs.md) — documentation conventions |

Two rules apply to every diff:

**An allowlist edit is a finding to judge, never a formality.** Every gate here keeps an exception list. An entry added, or a reason that no longer matches its file, needs an argument in the diff. That covers `PUBLIC_SURFACE`, `ALLOWED_VIOLATIONS`, `RECORDED`, `MAY_USE_SHEET`, `SHAPE_LEGACY`, `EXTERNALLY_CALLED`, `DATA_DEPENDENT`, `NEVER_ASKS`, `REQUEST_MODULES`, `PINNED` (file size: a raised ceiling is a finding; a pinned file should shrink along its named split), and the design-token allowlists.

**A new guard is mutation-tested.** A new test that scans source must have been seen to fail: break the rule once in the source and watch it go red ([TESTING.md](../../../docs/TESTING.md)). Ask how it was checked. "It passes" is not evidence that it guards anything.

---

## Part 2 — Process

- **Commit subject a reader can use?** `<area>: <what changed>`, `[CONTRACT]`/`[MIGRATION]` where they apply ([ADR-0078](../../../docs/adr/0078-the-changelog-is-retired-and-the-commit-subject-is-the-record.md)). There is no changelog to update.
- **`[CONTRACT]` flag** if a DTO in [CONTRACTS.md](../../../docs/CONTRACTS.md) changed — and that domain's `docs/contracts/<domain>.md` updated in the same PR (read only that file and [CONTRACTS.md](../../../docs/CONTRACTS.md)'s rules). Check especially for a field whose *unit or meaning* changed without its type changing; nothing fails to compile, so nothing else will catch it.
- **`[MIGRATION]` flag** if `prisma/migrations/` gained a file.
- **Tests for changed logic.** No exception. If the change touches an Invariant, the test is the deliverable — see [TESTING.md](../../../docs/TESTING.md) for the 100% targets.
- **A TRD** if the PR changes architecture or data flow, adds a package, starts a feature, or changes a contract.
- **UX followed** ([ADR-0061](../../../docs/adr/0061-a-feature-is-cut-to-one-outcome-its-decisions-are-logged-and-its-ux-is-signed-off-before-the-trd.md)). For each screen the diff adds or changes, open the feature's `ux.md`: every state in its matrix has code that renders it (empty, loading, error, refused and the rest), and the user-facing strings match the copy deck. A missing state is a finding; so is a screen absent from `ux.md`.
- **Scope held.** Work no `R`, `A` or `D` id covers is a finding, as is a decision the code made that `decisions.md` does not record.
- **Decisions read by State.** Code or docs that follow a Q marked `superseded`, `open` or `parked` are a finding: `decided` and `implemented` bind, and a superseded Q defers to the one it names.
- **Decisions kept honest** ([ADR-0062](../../../docs/adr/0062-a-decision-is-replaced-until-it-is-implemented-and-superseded-after.md)). A Q the diff implements is marked `implemented`; an `implemented` Q edited in place rather than superseded is a finding; a not-yet-implemented Q superseded rather than replaced is noise to fold back.
- **`ARCHITECTURE.md` updated** only if structure changed — and *after* the change, never as a plan.
- **`DEPENDENCIES.md` row** if a package was added.

## Part 4 — Report

Order by severity: **Invariant violations first** (they block), then process gaps, then documentation.

For each finding: the file and line, which rule and ADR, what specifically is wrong, and the fix in one line.

Verify before reporting. Read the surrounding code — several of these look like violations in a hunk and are fine in context, and a false positive on a hard block costs more than a missed nitpick. If a rule genuinely does not fit the situation, say so and say why: the rule may need an ADR amendment, and that is a legitimate outcome of a review.

If nothing is wrong, say so plainly. Do not invent findings to look thorough.

## Notes

- **Not a security audit.** This checks the rules the project has written down. A finding that falls outside all seven Invariants and is genuinely a problem should still be reported — and if it represents a rule worth having, propose an ADR via `/bb-sdlc adr-new`.
- **Don't fix while reviewing** unless asked. Report, then let the author decide.
