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

Both chains start now, from the feature branch: listing-drafts U1 and ai-listing-assist U1.

## Before an AI part is released (owner)
Listed in next-steps.md: Google's paid-tier training terms, the privacy notice's words, the
20-product evaluation set, the Gemini key serving text, audio and video, and the five-language check.
They gate releases, not builds.
