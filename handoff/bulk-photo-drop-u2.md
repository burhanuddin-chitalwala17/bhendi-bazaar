# Handoff — bulk-photo-drop U2 (done; the API sorts)

- **Written:** 2026-12-19, by the lane 3 build session
- **Branch:** `ai-listing-lane3` (parallel lane; local build mode: committed, never pushed). U3 is **not** started.
- **TRD:** D3, D4 (Delivery item 2) [CONTRACT]. Closes A1, A9's sorting half, A4 server side. Decisions Q4, Q5, Q13, Q20 `implemented (unit 2)`.
- No migration: the tables are U1's. `ListingBatchGroup` has no unique `(batchId, position)`; groups are replaced as a list inside the batch's row lock, so it is not needed.

## What U2 did
- **Content, `writing/` (small additive edits; lane 2 touches the same files):** `WRITING_PURPOSE.BULK_GROUP`, `WRITING_TIER.FLEX`;
  `WritingModel.flexPrice` + `priceFor(model, tier)`; `PURPOSES[BULK_GROUP]` (Flex, medium, 50 photos, 180s at Flex, 60s at standard,
  numbered photos); `bulkGroupPrompt` v1 and `promptFor(request)`; `parseBulkGroupReply` (every number placed once, never dropped);
  **new `codecs.ts`** = the port's one switch on purpose (schema + parse), which replaced the two hard-wired listing calls in `port.ts`.
  `WritingRequest.tier?` (fallback); the tier is part of `idempotencyKeyFor`; `runBulkGroup`; adapter: `service_tier: "flex"`, `Photo n`
  labels, a longer bound. `WRITING_MODEL_BULK_GROUP` setting. `Writing.tier` already existed.
- **Listing `server/listing/bulk/`:** `sort.ts` (pure: `groupsFromReply`, `oneGroup`, `checkGroups`, `productCount`), `sort.service.ts`
  (`request`, `sortMyself`, `replaceGroups`, `run` = the job body: claim, call outside any transaction, write; Flex then one standard
  retry on UNAVAILABLE/UNCERTAIN; guard refusal, failure, unusable reply, feature off and an exhausted final attempt all end in one
  group with `sortFailedReason`). Repository: `requestSort` (state change + enqueue in one transaction), `claimSort`, `writeSort`,
  `sortMyself`, `replaceGroups`; `lock` now returns `version`, `sortAttempts`, `sortFailedReason`.
- **Job:** `shared/jobs/bulk-sort.job.ts` (`listing.bulk-sort`, priority -10 via `BULK_JOB_PRIORITY`, retry 2, grouped by org),
  handler in `listing.jobs.ts`; `JOB_FEATURES` entry (`ai_listing`).
- **Routes:** `POST [id]/sort` (`AI_LISTING`, 202), `POST [id]/sort-myself` (free), `PUT [id]/groups` (free); `batchApiClient` has
  `sort`, `sortMyself`, `saveGroups`. Schemas `batchSortSchema`, `batchGroupsSchema`.

## Seams for U3
- **Make job:** claim groups with `productId IS NULL` of a `MAKING` batch. `BULK_JOB_PRIORITY` is exported for `bulk-make` and `bulk-suggest`.
  `replaceGroupRows` is private to the repository: U3 adds `setProductId` beside it, bumping `version`.
- **`BULK_SUGGEST`:** `codecs.ts` is where its codec goes; `PURPOSES`/`DEFAULT_WRITING_MODELS` need an entry (they are `Record<WritingPurpose, …>`, so
  tsc says so). Its `LISTING_SUGGEST` codec can be reused as is. `run` is typed for the listing reply; add a `runX` like `runBulkGroup`.
- **Group edits after drafts exist** answer 409 "groups are fixed"; `replaceGroups` refuses when any group has a `productId`.
- The sort's `attempt` is `ListingBatch.sortAttempts`, which only `requestSort` raises; a redelivered job replays the settled row.

## Surprises
- Gemini's `service_tier` field name is the documented one, **unverified against a live reply** (no key here). Record the first live Flex call in INTEGRATIONS.
- Flex row prices are half of the standard rows, read from the same page (2026-12-13), as the TRD says.
- A failed sort's "Try again" is refused (`cannotSort`) when the failure was `FEATURE_OFF`; sorting by hand is the way out.
- The fallback is the caller's (sort.service), not the port's: the port stays one call per row.

## Verify
`npx tsc --noEmit -p .`; unit suite; `DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5434/bhendi_bazaar_ci npx vitest run tests/integration/listing-batch-sort.test.ts tests/integration/writing-port.test.ts`. Mutations are in the commit body.
