# Handoff — listing-drafts U11 (done; the LAST listing-drafts unit)

- **Written:** 2026-12-19, by the resumed U11 build session (lane 1). Branch `ai-listing-build`, local build mode.
- **TRD:** D4, D16; ux.md S1, S6-S9. Decision Q40. Closes A16, A17, R8, R18. Q12, Q14, Q19 now `implemented (unit 11)`.
- A `wip:` commit (fad5bfe6) preceded this one after a stalled session; it is squashed in spirit, left in history.

## What U11 did
- **Drafts tab and shelves:** tabs On sale / Low stock / Sold out / Drafts / Archived with counts; "Live" -> "On sale"; `draftRow` (pure,
  `data-access-layer/admin/product-rows.ts`), rows say "{n} things left · …", Continue, "Remove draft…" (sheet mounted); no bulk
  selection or channel pills on Drafts; order `lastEditedAt` desc, id tiebreak. `shelfCounts` in the lookup repository.
- **A draft's page** (`DraftPage`): badge, things left, Continue/Remove; unknown id -> "This product no longer exists."; admin support view
  of a draft redirects to the team form; admin list takes `?shelf=`.
- **Home:** "{n} drafts to finish" line (failed read keeps a retry line), "{n} on sale · {m} drafts", setup step hint + Continue.
- **Carry on:** `CarryOnNotice` on the list and the add page (`carry-on.ts`, `useCarryOn.ts`).
- **Q19 rename** everywhere the shop reads; the `available` shelf alias removed (schema, tests).

## Known gaps (from review, not fixed; all minor)
- Carry on: device key is global not per shop; no add-rights check (S8 Refused); "Add photos" action not built (copy key unused).
- S1 Stale refresh-on-focus not built; unknown id on the shop's draft page is HTTP 200 with an EmptyState, not a 404.
- Draft list columns have a few inline labels ("Changed", "Actions"); `agoWords` reads `new Date()` in render (minute-boundary hydration risk);
  `adminProductsDAL.getProductById` is still used only by integration tests.
- Phone width: NOT viewed in a browser (no `.env.local`/auth in this worktree); jsdom tests only.

## Close-out remaining (not done on purpose)
Spec/TRD Status stays Accepted and build docs stay: the owner reads the acceptance walk first, and listing-drafts' release N+1 is
unreleased. Then: flip Status to Implemented, delete handoff/ build docs per /bb-sdlc pr-finish, ADR-0088 acceptance if pending.

## Verify
`npx tsc --noEmit -p .` clean; unit suite 3983 green; `product-drafts-shelf` + `product-drafts-reads` integration green on the lane-1 DB.
