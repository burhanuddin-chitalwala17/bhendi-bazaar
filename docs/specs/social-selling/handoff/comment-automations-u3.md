# comment-automations U3 — Composer panel, post section, shop-wide rule

- **Status:** done
- **Commit:** `comment-automations unit 3: panel, activity, shop-wide [CONTRACT]` (this file's commit). Gate green; integration
  141 files, 1186 passed, 7 skipped (before the rebase)
- **Verified:** 2026-12-03

## What changed
- Server: `commentRuleService.forPost`, `saveForPost` (post read through `postService.get`, so another shop's post is 404;
  products are the post's as stored), `shopWide` (`ShopWideRuleDTO`: rule or the words it would start with), `saveShopWide`.
  Repository `createIfAbsent` (skipDuplicates on the partial unique indexes: a second first save is 409) and
  `updateIfVersion`. `CommentRuleDTO` gains `messageTemplate`, `publicReplyText`; `CommentRuleSaveInput`, `COMMENT_RULE_ERRORS`.
- Routes: `PUT posts/[id]/comment-rule`, `PUT comment-rules/shop-wide` (`commentRuleSaveSchema`), in the feature registry.
- UI (`src/components/automations/`): `useCommentRule` (autosave, one save at a time at the last version, re-seeds from a
  newer prop after a 409, `flush()` is false while an edit is refused or failed; untouched default words follow the
  products), `useComposerCommentRule`, `comment-rule-fields.tsx` (keyword, DM preview with Buy now / See details, Edit
  message, Also reply publicly), `comment-rule-panel.tsx` (composer section 6), `comment-activity-section.tsx` (post detail:
  counts, Paused + Resume, ⋯ Pause, Answering n, 20 then See all, rows to the thread, Edit message),
  `shop-wide-rule-section.tsx` (in `auto-replies-tab.tsx`, Instagram connected only), `comment-rules-copy.ts`.
  DAL `src/data-access-layer/org/comment-rules.dal.ts`; edit, new, detail and Inbox settings pages read it.
- Composer: Schedule flushes the panel first and stops, pointing at it, when it can't be saved.
- decisions: Q1, Q4 implemented; Q21 (panel save makes the rule; products from the post), Q22 (shop-wide words carry the
  shop's link, no products), Q23 (composer renders the panel directly, no registry). Parked: shop-wide products, the caption
  helper's "Comment SHOP for the link".

## Seams
- A second composer panel (instagram-publishing U3) is the moment to add a panel registry (Q23).
- Shop-wide products picker: `saveShopWide` passes `[]`; a picker would send ids and the service would check them against
  the shop's products.

## Review (fresh context) and what changed for it
- Fixed: composer stuck after a 409 (hook now re-seeds from the re-read rule; its own stale copy); Schedule went ahead with
  an unsaved/refused panel and the hook made the default rule over "off" (flush reports, submit stops); default DM kept an
  old product's name (follows products unless rewritten); shop-wide section keyed on version (removed).
- Accepted: "1 DM today" singular; the shop-wide section is hidden when its read fails (no ux row).

## Mutations (all turned their test red)
Repository version guard, skipDuplicates on first save, post ownership read, client validation gate, re-seed on newer
version, `flush` result, default words following products.

## How to verify
- `npx vitest run tests/unit/comment-rule-ui.test.tsx`; integration `tests/integration/comment-automations.test.ts` "unit 3".
- Not walked in a browser at 360px: composer (Instagram feed + a product → Comment-to-DM folded "On · keyword SHOP"),
  post detail section, Inbox → ⚙ → Auto-replies → Comments on any post.
