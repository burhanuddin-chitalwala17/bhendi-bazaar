# CLAUDE.md — automations domain

- **Verified:** 2026-12-01
- **Covers:** `server/automations/**`

> Read the project-wide rules first: [`/CLAUDE.md`](../../CLAUDE.md). Requirements are in
> [docs/specs/social-selling/comment-automations/](../../docs/specs/social-selling/comment-automations/); every decision is in its `decisions.md`.

## Purpose
What a shop's social accounts answer on their own: today, a comment holding a post's keyword gets one DM with
the shop's words and its products' links (comment-to-DM). Knows no platform: comments arrive as neutral facts,
the DM leaves through the inbox.

## Boundaries
**Owns:** `CommentRule`, `CommentMatch`. **Does not own:** posts (social, asked through `postService.byPlatformPost`),
conversations and sends (inbox, through `inboxSendService.privateReplyAutomatic` and `publicReplyAutomatic`),
checkout links (cart), products (catalog's `productService.forMessage`), or who an account belongs to (channels'
`socialOwners`).

## Rules
- **A comment is claimed before anything is made for it** (D4, R5): the `CommentMatch` row, inserted with
  `ON CONFLICT DO NOTHING` on the comment id and on one SENT row per (shop, platform post, person), whichever rule sent it. Only the run
  that inserted it, or one resuming a SENT row the inbox never queued, sends; the inbox's dedupe key
  (`comment:<id>`) makes that resume send once. A throw after the claim releases it, so the drain's retry starts clean.
- **A post's own rule stands in front of the shop-wide rule, paused or not** (Q1): a paused post rule sends
  nothing; it never falls through to the shop-wide one.
- **Never answered** (R6): a reply within a thread, the shop's own comment, a comment with no platform post.
  A comment past the platform's private-reply window is TOO_LATE before any link is made.
- **An archived product is never named** (R8); a DM whose products are all gone sends nothing (NOTHING_TO_SEND,
  Q4).
- **Pacing is the inbox's** (R7): the send job takes the connection's messages lane, and an automatic reply waits
  out the rate limit (`AUTOMATIC_RATE_LIMIT_ATTEMPTS`) rather than failing.
- **The sink runs after the inbox's** (order 10 > 0, A-D7), so the comment it answers is stored; one that is not
  is a `PermanentFactError`, so it dies rather than stall the account's drain.

## Structure
| Path | Holds |
|---|---|
| `automations.types.ts`, `automations-copy.ts` | Outcomes, reasons and limits; the words |
| `comment-rules.ts` | Pure: the keyword matcher (D3) and the DM's text (Q4) |
| `comment-automation.service.ts` | The comment sink's work: rule, claim, links, private reply, public reply (D4) |
| `comment-rule.repository.ts`, `comment-match.repository.ts` | The one writers of `CommentRule` and `CommentMatch` |
| `automations.sinks.ts`, `automations.jobs.ts` | The sink and the forgetter, registered when the worker imports `automations.jobs.ts` |
