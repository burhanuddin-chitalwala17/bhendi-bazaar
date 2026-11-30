# ADR-0086: The review checklist loads only what the diff touches

- **Date:** 2026-11-30
- **Status:** Accepted

## Context

Every build unit ends with `/bb-review` in a fresh subagent (CLAUDE.md, ADR-0080), and that subagent read the whole
27 KB skill every time. Two-thirds of it applies to one kind of change: 12 KB of screen rules (tokens, images,
mobile-first, layering) that a backend unit never needs, 3.5 KB of form and route-handler rules a docs change never
needs. The seven invariants are the part that must be read every time, and they are under 5 KB.

## Decision

1. `SKILL.md` keeps what every review reads: scope, the seven invariants, the two rules for every diff (allowlist edits
   are findings; a new guard is mutation-tested), process and the report.
2. The rest moves, word for word, into `api-and-forms.md`, `ui.md`, `listing-channels.md` and `docs.md` beside it.
   The reviewer runs `git diff --name-only $RANGE` and reads each file whose paths appear, all of them for a change
   that spans the stack.

## Alternatives

- **Shorten the checklist.** Rejected: each line is there because the failure happened; cutting reach is how a gate
  goes quiet.
- **One file per rule.** Rejected: a reviewer would make a dozen reads to cover a screen; four areas match how a
  unit's diff actually divides.

## Consequences

- ✅ A backend unit's review reads about 14 KB instead of 28 KB; a docs-only change about 12 KB.
- ⚠️ A rule lives in a file the reviewer may not open; the routing table in `SKILL.md` is what decides, so a new rule
  goes into the file whose paths it is about.
