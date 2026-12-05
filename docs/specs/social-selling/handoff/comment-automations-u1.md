# comment-automations U1 — Model, matcher, sink, claim and send

- **Status:** done
- **Commit:** `comment-automations unit 1: comment-to-DM sink, claim and send [CONTRACT] [MIGRATION]` (this file's commit). Gate green; integration 1052 passed, 7 skipped (before the rebase)
- **Verified:** 2026-12-01

## What changed
- New domain `server/automations/` (CLAUDE.md, PUBLIC_SURFACE `[]`, Domains table, docs/README, ARCHITECTURE, contract `docs/contracts/automations.md`).
- Migration `20261201100000_comment_automations`: `CommentRule` (one per post, one shop-wide via partial unique indexes),
  `CommentMatch` (commentId unique; one SENT per (orgId, mediaId, personKey)), `PostDestination(platformId)` index.
- `comment-rules.ts` (pure): `matchesKeyword` (NFKD, Latin accents stripped, Devanagari marks kept), `isKeyword`, `composeCommentDm`.
- `comment-automation.service.ts`: the `comment` sink (order 10, after inbox): post rule else shop-wide (a paused post
  rule never falls through), claim, TOO_LATE before links, archived products dropped, one checkout link per product
  (source AUTOMATIC, sourceRef = match id), `inboxSendService.privateReplyAutomatic`, optional public reply. A throw
  after the claim releases it; a comment the inbox never stored is a `PermanentFactError`. Forgetter registered.
- Inbox: member and automatic private replies share `answerPrivately`; `privateReplyAutomatic` and
  `publicReplyAutomatic` added; an automatic private reply at the rate limit retries 16 times (Q13), every other reply once.
- Social `postService.byPlatformPost`; catalog `productService.forMessage` (own read file, product.read.repository is pinned).
- decisions: Q4 replaced in place (product lines appended at send; all gone → nothing sent); Q13–Q16 added; Q3, Q6 implemented.

## Seams for U2
- Rules are created only by tests so far: U2's `afterSchedule` hook writes `CommentRule` (keyword `DEFAULT_KEYWORD`,
  text pre-filled from the post's products, `productIds` = the post's) through `comment-rule.repository.ts` — add the
  create and the version-checked Pause/Resume there.
- Activity (D5, Q11): `CommentMatch` by `(ruleId, at DESC)`. **A SENT row with `messageId` null is pending, not sent**
  (Q16); a SENT row's real fate is the inbox message's state (read it through the inbox, never copy it).
- Copy lives in `automations-copy.ts`.

## Review (fresh context) and what changed for it
- Fixed: `not-here` stalled the drain (now poison); stranded claims (released on throw); Devanagari matching; the long
  retry scoped to automatic private replies at the rate limit; inbox CLAUDE.md rule; member rate-limit regression test;
  Q4 replaced in place instead of a contradicting Q; other-org comment id; resume past 7 days asks the inbox;
  per-person key across rules; `platformId` index; copy module.
- Accepted: a concurrent resume may make duplicate checkout links (harmless, never sent twice).

## Acceptance
- A2, A3 proven by tests; A1, A4, A5 proven for this unit's half only: the rule is written by the test (U2's hook),
  Pause/Resume is a raw update (U2's command), "too late" is the row (U2's activity shows it).

## How to verify
- `npx vitest run tests/unit/comment-rules.test.ts`
- Integration (local db): `tests/integration/comment-automations.test.ts` (A1–A5, R4–R8, burst of 500, rate limit).
