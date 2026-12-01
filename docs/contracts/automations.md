# Contracts — automations

- **Verified:** 2026-12-01
- **Covers:** `server/automations/*.types.ts`

The automations shapes other domains read. Rules, the error envelope and pagination are in
[CONTRACTS.md](../CONTRACTS.md); read those first.

## social-selling/comment-automations

Comment-to-DM (`server/automations/automations.types.ts`, D1). Nothing outside calls it yet: it is a sink on the
`comment` fact (order 10, after the inbox's). A match's outcome is one of **`COMMENT_MATCH_OUTCOME`** (SENT, FAILED,
TOO_LATE, REPEAT, NOTHING_TO_SEND) with a **`COMMENT_MATCH_REASON`** (`not_ready`, `already_answered`,
`products_gone`) where it is ours. **`DmProduct`** (`name`, `buyUrl` or null, `pageUrl`) is a product as the DM names it.

What it calls elsewhere, added for it: inbox's **`inboxSendService.privateReplyAutomatic({ orgId, platform,
commentId, key, text })`** answering **`AutomaticPrivateReply`** (`{ outcome: "queued", reply: PrivateReplyDTO }` or
`{ outcome: PrivateReplyRefusal }`: `not-ready`, `not-here`, `closed`, `taken`) and
**`publicReplyAutomatic(...)`** answering a boolean ([inbox.md](inbox.md)); social's
**`postService.byPlatformPost(orgId, platformId)`** answering `{ id, productIds }` or null; catalog's
**`productService.forMessage(orgId, productIds)`** answering `{ id, name, slug, archived }[]` in the order asked.

## social-selling/enquiry-autoreplies

Automatic replies to DMs (`server/automations/auto-replies.types.ts`, D1, D2). A sink on the `inbound-message` fact
(order 10, after the inbox's) decides one **`AutoDecision`**: `GREET`, `ANSWER` with a **`QuestionId`** (`QUESTION`:
COD, RETURNS, DELIVERY, WHERE, HOW_TO_ORDER), `HANDOVER` with a `HANDOVER_REASON` (`asked`, `unmatched`) or `QUIET` with
a `QUIET_REASON` (`off`, `not_a_dm`, `paused`, `greeting_pending`, `handed_over`, `loop_limit`). A button we send carries
`AR:TALK` or `AR:Q:<QuestionId>`. Unit 1 decides; unit 2 sends.

`autoReplyService.settings(orgId)` answers **`AutoReplySettingsDTO`** (`enabled`, `greeting { en, hi }` with `{name}` and
`{shop}` to fill, `greetingOn`, `questions: AutoReplyQuestion[]` of `{ id, enabled, keywords, wording }`,
`starterQuestions`, `version`); no row reads as off with every reply pre-filled (Q1). `autoReplyService.save(orgId,
actorId, input)` parses **`autoReplySettingsChange`** (strict; `version` required; greeting up to 1,024 characters; at
most 4 starter questions; `parts` names only what changed, each question replaced whole, the rest kept) and answers the DTO, or a `ConflictError` when the version is stale. The greeting's delay and
the pause after a member replies are Messaging settings' (`messagingSettingsService`, decisions Q7).

What it calls elsewhere, added for it: inbox's **`inboxRead.forAutomaticReply(...)`** ([inbox.md](inbox.md)).

