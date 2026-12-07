# CLAUDE.md — automations domain

- **Verified:** 2026-12-04
- **Covers:** `server/automations/**`

> Read the project-wide rules first: [`/CLAUDE.md`](../../CLAUDE.md). Requirements are in
> [docs/specs/social-selling/comment-automations/](../../docs/specs/social-selling/comment-automations/); every decision is in its `decisions.md`.

## Purpose
What a shop's social accounts answer on their own: a comment holding a post's keyword gets one DM with
the shop's words and its products' links (comment-to-DM), and a buyer's DM gets a greeting, an answer or a person
([enquiry-autoreplies](../../docs/specs/social-selling/enquiry-autoreplies/)). Knows no platform: comments arrive as neutral facts,
the DM leaves through the inbox.

## Boundaries
**Owns:** `CommentRule`, `CommentMatch`, `AutoReplySettings`, `AutoReplyPending`, `AutoAnswer`. **Does not own:** posts (social, asked through `postService.byPlatformPost`),
conversations and sends (inbox, through `inboxSendService.privateReplyAutomatic` and `publicReplyAutomatic`),
shop hours, the greeting's delay and the bot pause (campaigns' Messaging settings, enquiry Q7), checkout links (cart), products (catalog's `productService.forMessage`), or who an account belongs to (channels'
`socialOwners`).

## Rules
- **A comment is claimed before anything is made for it** (D4, R5): the `CommentMatch` row, inserted with
  `ON CONFLICT DO NOTHING` on the comment id and on one SENT row per (shop, platform post, person), whichever rule sent it. Only the run
  that inserted it, or one resuming a SENT row the inbox never queued, sends; the inbox's dedupe key
  (`comment:<id>`) makes that resume send once; the DM's checkout links are made for that same key, so the inbox finds the orders they became (inbox-core Q31). A throw after the claim releases it, so the drain's retry starts clean.
- **A post's own rule stands in front of the shop-wide rule, paused or not** (Q1): a paused post rule sends
  nothing; it never falls through to the shop-wide one.
- **Never answered** (R6): a reply within a thread, the shop's own comment, a comment with no platform post.
  A comment past the platform's private-reply window is TOO_LATE before any link is made.
- **An archived product is never named** (R8); a DM whose products are all gone sends nothing (NOTHING_TO_SEND,
  Q4).
- **Pacing is the inbox's** (R7): the send job takes the connection's messages lane, and an automatic reply waits
  out the rate limit (`AUTOMATIC_RATE_LIMIT_ATTEMPTS`) rather than failing.
- **A post's rule is made on by default, once** (D2, Q12, Q17): social's after-schedule hook, in schedule's transaction,
  for a post with an Instagram feed destination that names a product. A post that has a rule keeps it as the shop left it.
- **Pause and Resume are a compare-and-set on `version`** (D5): a stale one is 409 and changes nothing; the settings stay.
- **A save is the shop's words only** (R1, R2, Q21): the first one makes the rule (one per post, one shop-wide, by the
  partial unique indexes), later ones carry `version`. A post rule's products are read from the post, never the request;
  the shop-wide rule's are the shop's pick, each id checked against its own products, an archived one dropped (Q24).
- **A DM's fate is the inbox's** (Q16): the activity reads the message's state and the comment through `inboxRead`, never a copy.
- **The sink runs after the inbox's** (order 10 > 0, A-D7), so the comment it answers is stored; one that is not
  is a `PermanentFactError`, so it dies rather than stall the account's drain.

- **Automatic replies decide in one pure function** (enquiry D2): `decide` in `auto-reply-rules.ts`, quiet before
  anything else (off, a comment thread, a member's pause, the hour's loop limit), then a button, then words, then the
  greeting on a first message, else the shop's once. "Talk to the shop" always reaches a person (R6). The shop's own
  account is never answered.
- **A greeting is a row before it is a job** (D3, Q17): one `AutoReplyPending` per chat, ever, claimed with
  `skipDuplicates`; only the run that inserted it enqueues. The job sends while the row is unsettled and settles it
  after (never deletes it), so a retry sends once and an older message arriving late cannot claim a second greeting.
  Only an unsettled row whose job was lost goes stale; the send key is the chat's, so even then the inbox sends one.
  A member's reply (`botPausedUntil`) or replies off cancels it, and that settles the chat's greeting too.
- **An answer is never invented** (Q3, Q8): the shop's wording, else Shop details; nothing else is offered.
- **Starter questions are read when their job runs** (enquiry Q11): every save enqueues `automations.starter-questions`,
  which sets what the settings say now, so a retried older run never overwrites a newer save. Off, or no Social selling, clears them.
- **Try it sends nothing** (D8): `tryIt` runs `decide` as if replies were on and renders the replies; no row, no job.
- **A product is answered only when something concrete named it** (product-answers D1, Q1): a catalogue item, our own
  product link, the story or shared post it answers, or the comment-to-DM it came from, kept on the chat (last one wins).
  Exactly one product in view; never a guess. The card is read at send time: price through promotions' resolver
  (ADR-0018), an auction's hold first (ADR-0023), the family's sizes in stock; a product no longer sold goes to a person.
- **None or several in view is asked, never guessed** (product-answers D4, Q5): up to three products as buttons, the
  several in view, else the shop's recently posted ones ranked by the message's words. A product id coming back on a
  button (`AR:P:`, `AR:B:`) is untrusted: it is answered or kept only when it is the shop's and still listed.
- **Product answers have their own switch** (`parts.products`, product-answers Q9): off, `decideFor` reads no product at all.
- **Each product question is one `AutoAnswer` row** keyed by its message (D6, Q8); a which-one tap answers its row and adds none; only DMs count.
- **A send the inbox refuses is dropped, not retried** (`ConflictError`: the window shut, no source yet).

## Structure
| Path | Holds |
|---|---|
| `automations.types.ts`, `automations-copy.ts` | Outcomes, reasons and limits; the words |
| `comment-rules.ts` | Pure: the keyword matcher (D3) and the DM's text (Q4) |
| `comment-automation.service.ts` | The comment sink's work: rule, claim, links, private reply, public reply (D4) |
| `comment-rule.service.ts` | The default rule on schedule (D2), the panel's and the shop-wide saves (R1, R2), Pause/Resume (D5) |
| `comment-activity.read.ts` | A post's section: rule, counts, still answering, recent matches (D5, Q11) |
| `automations.hooks.ts` | The after-schedule registration; the schedule route imports it |
| `comment-rule.repository.ts`, `comment-match.repository.ts` | The one writers of `CommentRule` and `CommentMatch` |
| `auto-replies.types.ts`, `auto-reply-rules.ts` | Automatic replies' closed sets and shapes; pure matching and `decide` (enquiry D2, D5) |
| `auto-reply-answers.ts` | Pure: answers from the shop's live settings, shop hours in IST, the greeting, away and handover lines (D3, D4, D6) |
| `auto-reply.service.ts`, `auto-reply.job.ts` | Their settings (view, versioned save, the tab, the timing chips), the inbound-message sink's decision and sends, Try it, and the delayed greeting's and starter questions' jobs |
| `product-answers.ts`, `product-answer.service.ts` | Product answers: pure intent, link and card words; the reference a message carries, the card read live, which-one, back-in-stock and the day's counts (product-answers D1–D6) |
| `auto-reply-settings.repository.ts`, `auto-reply-pending.repository.ts`, `auto-answer.repository.ts` | The one writers of `AutoReplySettings`, `AutoReplyPending` and `AutoAnswer` |
| `automations.sinks.ts`, `automations.jobs.ts` | The sinks, the greeting and starter-questions jobs and the forgetter, registered when the worker imports `automations.jobs.ts` |
