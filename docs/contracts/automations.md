# Contracts — automations

- **Verified:** 2026-12-04
- **Covers:** `server/automations/*.types.ts`

The automations shapes other domains read. Rules, the error envelope and pagination are in
[CONTRACTS.md](../CONTRACTS.md); read those first.

## social-selling/comment-automations

Comment-to-DM (`server/automations/automations.types.ts`, D1). A sink on the
`comment` fact (order 10, after the inbox's). A match's outcome is one of **`COMMENT_MATCH_OUTCOME`** (SENT, FAILED,
TOO_LATE, REPEAT, NOTHING_TO_SEND) with a **`COMMENT_MATCH_REASON`** (`not_ready`, `already_answered`,
`products_gone`) where it is ours. **`DmProduct`** (`name`, `buyUrl` or null, `pageUrl`) is a product as the DM names it.

What it calls elsewhere, added for it: inbox's **`inboxSendService.privateReplyAutomatic({ orgId, platform,
commentId, key, text })`** answering **`AutomaticPrivateReply`** (`{ outcome: "queued", reply: PrivateReplyDTO }` or
`{ outcome: PrivateReplyRefusal }`: `not-ready`, `not-here`, `closed`, `taken`) and
**`publicReplyAutomatic(...)`** answering a boolean ([inbox.md](inbox.md)); social's
**`postService.byPlatformPost(orgId, platformId)`** answering `{ id, productIds }` or null; catalog's
**`productService.forMessage(orgId, productIds)`** answering `{ id, name, slug, archived }[]` in the order asked.

### Default-on, Pause and Resume, activity (unit 2)

Social's **after-schedule hook** (`server/social/after-schedule.ts`, D2): `registerAfterSchedule({ name, prepare(ScheduledPost) })`:
`prepare` reads outside schedule's transaction and answers an **`AfterScheduleWrite`** (`(tx) => Promise<void>`, run
inside it) or null, given **`ScheduledPost`** (`orgId`, `postId`, `productIds`,
`commentable`: an Instagram feed post is among its destinations). Automations registers it in `automations.hooks.ts`,
which the schedule route imports: a commentable post naming a product gets a rule (keyword SHOP, "Here's the
<product> you asked about 👇" for one product still sold, or "Here's what you asked about 👇" for several); a post with a rule keeps it (Q17).

- `GET /api/org/{orgId}/posts/{id}/comment-activity` answers `{ activity: CommentActivityDTO | null }` (null: the post
  has no rule). **`CommentActivityDTO`**: `rule` (**`CommentRuleDTO`**: `id`, `postId`, `keyword`, `messageTemplate`,
  `paused`, `publicReply`, `publicReplyText` (null is "Sent you a DM 📩"), `version`), `sentToday` (India's day), `sentTotal`, `answering` (matched in the last 7 days and not
  yet taken by the platform), `matches` (newest 50, **`CommentMatchDTO`**: `id`, `outcome`, `reason`, `at`,
  `personName`, `personHandle`, `comment`, `conversationId` — the DM's thread when one was queued, else the
  comment's — and `dmState`, the inbox message's `MESSAGE_STATE` or null).
- `POST /api/org/{orgId}/comment-rules/{id}/pause` and `…/resume` take `commentRulePauseSchema` (`{ version }`,
  `src/lib/validation/schemas/comment-rule.schema.ts`) and answer `{ rule: CommentRuleDTO }`; asking for the state the
  rule is already in at its version answers it unchanged; 409 "This was changed elsewhere. Here it is as it is now."
  when stale, 404 for another shop's rule. All three need Social selling.
- `PUT /api/org/{orgId}/posts/{id}/comment-rule` (the composer panel, the post's section) and
  `PUT /api/org/{orgId}/comment-rules/shop-wide` (Auto-replies) take `commentRuleSaveSchema` (`version` — null for the
  first save, which makes the rule — `keyword`, `messageTemplate` ≤1,000, `publicReply`, `publicReplyText` ≤300 or
  null, `paused`) and answer `{ rule: CommentRuleDTO }`. A post rule's products are the post's as stored, never the
  request's (decisions Q21). The shop-wide save takes `shopWideRuleSaveSchema`, the same plus `productIds` (≤10, the
  shop's pick, may be empty); an id that is not one of the shop's products is 400 on `productIds`, an archived one is
  dropped (Q24).
  409 when stale or when a first save finds a rule already made; 404 for another shop's post. Both need Social
  selling. **`ShopWideRuleDTO`** (`rule | null`, `suggested`, `products` — the picked ones still sold, `{ id, name }`)
  is what the Auto-replies page reads for it.

Inbox reads added for it: **`inboxRead.commentAnswers(orgId, [{ commentId, messageId }])`** answering a map of
**`CommentAnswerDTO`** (`server/inbox/inbox-view.types.ts`) and **`inboxRead.stillSending(orgId, messageIds)`**
answering a count ([inbox.md](inbox.md)).

## social-selling/enquiry-autoreplies

Automatic replies to DMs (`server/automations/auto-replies.types.ts`, D1, D2). A sink on the `inbound-message` fact
(order 10, after the inbox's) decides one **`AutoDecision`**: `GREET`, `ANSWER` with a **`QuestionId`** (`QUESTION`:
COD, RETURNS, DELIVERY, WHERE, HOW_TO_ORDER), `HANDOVER` with a `HANDOVER_REASON` (`asked`, `unmatched`) or `QUIET` with
a `QUIET_REASON` (`off`, `not_a_dm`, `paused`, `greeting_pending`, `handed_over`, `loop_limit`). A button we send carries
`AR:TALK` or `AR:Q:<QuestionId>`. Unit 1 decides; unit 2 sends, as text (buttons are unit 3's, Q9):
- `GREET` claims an `AutoReplyPending` row (one per chat, ever: kept once settled, Q17), shows "typing…" and enqueues **`automations.greet`**
  (`auto-reply.job.ts`: `{ orgId, conversationId, platform, messageId, dueAt, language }`, `startAfter` the shop's
  `greetingDelaySeconds`). The job sends only while its row is unsettled, replies are on and no member answered since; it
  adds the away line outside shop hours (Messaging settings' `hours`, IST). `language` is `en` or `hi` from the buyer's script (Q10).
- Every send asks the inbox to refuse it if a member has replied since (`unlessPaused`), and a refused send is dropped.
- `ANSWER` sends the shop's wording or the answer drawn from Shop details (D4, Q8); a question with neither is never offered.
- `HANDOVER` calls inbox's **`inboxWaiting.markNeedsYou`** (`handover` when asked, `unanswerable` when unmatched) and
  sends the handover line. Every send's key is `<conversationId>:<messageId>:<greet|answer|handover>`.

`autoReplyService.settings(orgId)` answers **`AutoReplySettingsDTO`** (`enabled`, `greeting { en, hi }` with `{name}` and
`{shop}` to fill, `greetingOn`, `questions: AutoReplyQuestion[]` of `{ id, enabled, keywords, wording }`,
`starterQuestions`, `version`); no row reads as off with every reply pre-filled (Q1). `autoReplyService.save(orgId,
actorId, input)` parses **`autoReplySettingsChange`** (strict; `version` required; greeting up to 1,024 characters; at
most 4 starter questions; `parts` names only what changed, each question replaced whole, the rest kept) and answers the DTO, or a `ConflictError` when the version is stale. The greeting's delay and
the pause after a member replies are Messaging settings' (`messagingSettingsService`, decisions Q7).

What it calls elsewhere, added for it: inbox's **`inboxRead.forAutomaticReply(...)`** and **`inboxSendService.typing(...)`**
([inbox.md](inbox.md)); it also reads catalog's `shopDetailsService.get` and campaigns' `messagingSettingsService.get`.

Unit 3 (the tab, Try it, buttons, starter questions; D7, D8): the greeting goes with **buttons**, each an
**`AutoButtonDTO`** `{ payload, title }`: every question it can answer (`AR:Q:<id>`), then always `AR:TALK` "Talk to the
shop". `autoReplyService.tab(orgId)` answers **`AutoRepliesTabDTO`** (`settings`; `questions` as
**`AutoReplyQuestionView`**, each with its **`AnswerSource`** (`ANSWER_SOURCE`: `return_policy`, `address`, `store`,
`own_words`) and the `answer` drawn live or null; `preview { text, buttons }`; `hoursLine`; `awayLine`;
`greetingDelaySeconds`; `botPauseHours`; `connected { instagram, whatsapp }`; `week { answered, handedOver }`). `answeredThisWeek(orgId, now)` is that
`week.answered` alone, for Home's Social selling card (social-home D1).
`saveTiming(orgId, actorId, input)` parses **`autoReplyTimingChange`** (`greetingDelaySeconds` 0, 30 or 60;
`botPauseHours` 1, 2 or 12; Q12) onto Messaging settings and answers the tab. `tryIt(orgId, input)` parses
**`autoReplyTry`** (`{ text, button, first, handedOver }`) and answers **`AutoReplyTryDTO`** (`replies[]` of
`{ text, buttons }`, `waitSeconds`, `handedOver`), sending nothing and answering as if replies were on. Every `save`
enqueues **`automations.starter-questions`** (`{ orgId }`), whose run reads the settings and calls channels'
`conversationSources.setStarterQuestions` (Q11). Routes: `GET`/`PATCH /api/org/[orgId]/inbox/auto-replies`,
`PATCH …/auto-replies/timing`, `POST …/auto-replies/try`, all behind Social selling.


Product-answers unit 1 adds **`AUTO_DECISION.PRODUCT`** (`{ kind, productId }`) to `AutoDecision`, chosen by `decide` after
the common questions and before the greeting, only when the message asks about price, stock or size and exactly one
product is in view; and `PRODUCT_STATE` (in stock, out of stock, auction). Nothing crosses the browser yet.

Product-answers unit 2 adds **`AUTO_DECISION.WHICH_ONE`** (`{ kind, productIds }`, at most `WHICH_ONE_MAX` = 3) and
**`AUTO_DECISION.BACK_IN_STOCK`** (`{ kind, productId }`); `PRODUCT` gains `tapped`. Button payloads
**`productButton(id)`** (`AR:P:<id>`) and **`backInStockButton(id)`** (`AR:B:<id>`). Each product enquiry writes an
**`AutoAnswer`** row (`AUTO_ANSWER_KIND.PRODUCT`; `AUTO_ANSWER_OUTCOME` answered, asked which, not answered);
**`productAnswers.counts(orgId, day)`** answers **`ProductEnquiryCounts`** (`{ questions, answered, needYou }`) for one
India day, for unit 3's Inbox strip. Nothing crosses the browser yet.

Product-answers unit 3: `AutoReplyParts` gains **`products: { enabled? }`** and `AutoReplySettingsDTO` gains
**`productsOn`** (on unless turned off); off, `decideFor` reads no product, so no card, which-one or count.
**`autoReplyService.productStrip(orgId, now?)`** answers **`ProductQuestionsStripDTO`** (`ProductEnquiryCounts` plus
`day`, yesterday's India day) or null while replies or product answers are off, or the day has none.
**`productAnswers.needingYou(orgId, day, take = 100)`** answers the chat ids behind that day's questions not
answered automatically, most recent first. Both reach the browser only as server-rendered Inbox props.
