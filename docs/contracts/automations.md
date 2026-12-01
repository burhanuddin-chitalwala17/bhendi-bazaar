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
