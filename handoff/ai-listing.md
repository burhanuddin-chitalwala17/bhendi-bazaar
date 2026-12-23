# Handoff — the ai-listing programme

- **Written:** 2026-12-14, by the planning session, once the owner accepted all seven TRDs and
  ADR-0088 and ADR-0089 (ADR-0085)
- **Feature branch:** `ccr-4b1a676a-hyk21k`, which holds all the planning. Both chains branch from
  it and merge back into it.
- **Planning notes:** [docs/specs/ai-listing/next-steps.md](../docs/specs/ai-listing/next-steps.md)

> Nobody coordinates (ADR-0085). Each unit is one session that builds one unit, writes
> `handoff/<part>-u<n>.md`, starts the next unit and stops. At most three build sessions run at once
> (`.claude/skills/bb-build/SKILL.md` step 10).

## The seven parts, in build order (programme Q1)
| # | Part | Units | Handoff |
|---|---|---|---|
| 1 | listing-drafts | 11, in two releases (U1–U6, U7–U11) | [listing-drafts.md](listing-drafts.md) |
| 2 | ai-listing-assist | 7 | [ai-listing-assist.md](ai-listing-assist.md) |
| 3 | bulk-photo-drop | 6 | [bulk-photo-drop.md](bulk-photo-drop.md) |
| 4 | listing-chat | 6 | [listing-chat.md](listing-chat.md) |
| 5 | sale-preview | 6 | [sale-preview.md](sale-preview.md) |
| 6 | voice-input | 4 | [voice-input.md](voice-input.md) |
| 7 | video-input | 5 | [video-input.md](video-input.md) |

## Two chains
- **Chain A, branch `ai-listing-build`:** listing-drafts U1 → … → U11 → ai-listing-assist U4 → U7 →
  bulk-photo-drop U1 → U6 → listing-chat U1 → U6 → sale-preview U1 → U6 → voice-input U1 → U4 →
  video-input U1 → U5. listing-drafts U9 and U10 both follow U8; the chain runs them in that order.
  Its last unit merges `ai-listing-build` into the feature branch.
- **Chain B, branch `ai-listing-port`:** ai-listing-assist U1 → U3 (the writing port, the spend
  guard, the questions service), which need nothing of listing-drafts. U3 merges into the feature
  branch; chain A's assist U4 takes it from there.

Both chains started on 2026-12-14, from the feature branch: listing-drafts U1 and ai-listing-assist U1.

## Where the build stands (2026-12-17)
- **Chain B: finished.** ai-listing-assist U1–U3 built, reviewed and merged into the feature branch
  (last unit: [ai-listing-assist-u3.md](ai-listing-assist-u3.md)).
- **Chain A: paused after listing-drafts U7**, at the owner's request, on `ai-listing-build`
  (`handoff/listing-drafts-u7.md` on that branch). U1–U6 are release N, ready for the owner to release.
- **Next:** merge the feature branch into `ai-listing-build` (local build mode, below), then
  `/bb-build ai-listing/listing-drafts unit 8` on `ai-listing-build`.

## Local build mode (owner, 2026-12-17) — overrides `/bb-build` steps 8 and 10
From listing-drafts U8 on, the build runs on the owner's own computer with no GitHub access. Until the
owner says otherwise:
- **First, once: merge the feature branch into `ai-listing-build`**, before U8. That brings this note,
  the local-mode `/bb-build` and chain B's work onto the build branch. The only conflict is in the counts
  in `docs/ARCHITECTURE.md`; `npm run gate` checks them. Then work on `ai-listing-build` (check it out,
  or add a git worktree for it), even when the session starts on the feature branch.
- **Commit each unit and its handoff; never push** (`git push` cannot reach GitHub). Skip step 8's push.
- **Never start a cloud session** for the next unit: it clones from GitHub and would not see the local
  commits. Instead, once the unit is committed, run the next unit in this same session, or in a local
  worktree subagent on the same branch, one unit at a time.
- **The chain's last unit** merges `ai-listing-build` into the feature branch locally, runs `npm run gate`,
  and tells the owner both branches are ready to push. The owner pushes them by hand.

## Before an AI part is released (owner)
Listed in next-steps.md: Google's paid-tier training terms, the privacy notice's words, the
20-product evaluation set, the Gemini key serving text, audio and video, and the five-language check.
They gate releases, not builds.

## Build finished (2026-12-23)
All 45 units of the seven parts are built. From 2026-12-19 the build ran as three parallel lanes, each with its own database (ports 5432, 5433, 5434), and their branches were merged into `ai-listing-build`; this replaced the one-unit-at-a-time local mode above (owner decision, 2026-12-19). The feature branch `ccr-4b1a676a-hyk21k` is the merge of everything, at b8ae77a8. Both branches await a manual push. The acceptance report for the owner's phone walk is [docs/specs/ai-listing/acceptance-report.md](../docs/specs/ai-listing/acceptance-report.md). The specs are not closed out: no Status is flipped and no build doc is deleted until the owner has walked the screens.
