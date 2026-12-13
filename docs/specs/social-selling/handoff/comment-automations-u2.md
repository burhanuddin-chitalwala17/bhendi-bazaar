# comment-automations U2 — Default-on hook, activity, pause

- **Status:** done
- **Commit:** `comment-automations unit 2: default-on rule, activity, pause [CONTRACT]` (this file's commit). Gate green; integration 1113 passed, 7 skipped (before the rebase)
- **Verified:** 2026-12-01

## What changed
- Social: `after-schedule.ts`, a hook registry (`registerAfterSchedule({ name, prepare })`). `postService.schedule` prepares every
  hook before its transaction (reads) and runs the writes they answer inside it, so the transaction holds one connection.
  `PUBLIC_SURFACE.social` gains `after-schedule`.
- Automations: `comment-rule.service.ts` (`onScheduled`: an IG_FEED post naming a product gets a rule, SHOP, default words
  from the products still sold; a post with a rule keeps it; `setPaused` version-checked), `comment-activity.read.ts`
  (rule, sent today in India's day and in total, `answering`, newest 50 matches with person, words, thread and the DM's
  own state), `automations.hooks.ts` (imported by the schedule route). Repository: `createForPostIfAbsent` (skipDuplicates on
  the partial unique index), `setPausedIfVersion`, `find`; match reads `recent`, `sentCounts`, `sentFrom`.
- Inbox: `inboxRead.commentAnswers` and `stillSending` (sliced `IN`), `CommentAnswerDTO`; message repository reads.
- Routes: `GET posts/[id]/comment-activity`, `POST comment-rules/[id]/pause|resume` (`commentRulePauseSchema`), in the feature
  registry; `src/components/automations/commentRulesApiClient.ts` (no screen yet: U3).
- decisions: Q11, Q12, Q16 implemented; Q17 (reschedule keeps the rule; panel "off" = paused), Q18 (commentable = IG feed;
  default words), Q19 ("Answering n"), Q20 (counts are DMs the inbox accepted) added.

## Seams for U3
- Panel save: add a version-checked `update` (keyword, text, products, publicReply) to `comment-rule.repository.ts`; the
  panel's "off" is `setPaused(true)` (Q17). A draft's panel before its first schedule has no rule yet: U3 must create one
  through the same repository (or save the panel's settings and let the hook read them) — decide in a Q.
- Shop-wide rule: `commentRuleRepository.shopWide`; no create/update command yet. Pause/Resume routes already take any rule id.
- Activity: `commentRulesApiClient.activity` → `CommentActivityDTO`; show 20 of 50 with "See all"; `answering > 0` is the
  "Rate limited" state; outcome copy is in ux.md, not yet in `automations-copy.ts`.

## Review (fresh context) and what changed for it
- Fixed: product read inside schedule's transaction (now prepare/write); unbounded `IN` in `stillSending` (sliced);
  archived product named in default words; other-shop pause/activity tests.
- Accepted: counts include DMs the platform later refused (Q20); "registered twice" on dev hot reload, as plugs do.

## How to verify
- `tests/integration/comment-automations.test.ts`, describe "unit 2" (A1 via schedule, A4 via `setPaused`, A5 in activity).
