# Handoff — bulk-photo-drop U3 (done; the API makes drafts and writes suggestions)

- **Written:** 2026-12-19, by the lane 3 build session (resumed after a network death; the first draft was reviewed, completed and tested)
- **Branch:** `ai-listing-lane3` (parallel lane; local build mode: committed, never pushed). U4 is **not** started.
- **TRD:** D5, D10 (Delivery item 3) [CONTRACT] [MIGRATION]. Closes A5, A9, A10 server side, H2. Decisions Q2, Q3, Q17 `implemented (unit 3)`.
- **Migration** `20261222090000_batch_group_family`: `ListingBatchGroup.familyId` (additive). Expect conflicts in `schema.prisma`, `docs/ARCHITECTURE.md` counts, `Verified` dates and the contracts.

## What U3 did
- **Make** (`listing/bulk/make.ts` pure, `make.service.ts`, `bulk-make.job.ts`): `requestMake` (under the batch lock, `GROUPED` to `MAKING`, job queued in the
  same transaction) turns the groups into the products to make **once**: Not sure groups dropped, a family of 2+ colours becomes a group per colour sharing
  one `familyKey`. The job's claim is then just a list of group ids. Each group is its own transaction (`makeGroup`): draft, family, `productId`/`familyId`,
  `bulk-suggest` job. A redelivery skips made groups. `endMake`: all made = `QUEUE`; a `closeRequestedAt` closes it (via QUEUE/GROUPED, as the state machine
  has no MAKING to CLOSED); last attempt failing = `GROUPED` with the made drafts kept.
- **Suggest** (`suggest.service.ts`, `bulk-suggest.job.ts`): `assistService.suggestInBatch` = `suggestFor(BULK_SUGGEST, { background }, { fallback })`;
  askId `bulk:{groupId}:{attempt}`; limit refusal / no photo / product gone / feature off end the row `NONE` with the reason, a failure `FAILED`, a non-final
  throw is left for the job's retry. Retry route is the form's `suggest` on that product, with a stale-`WRITING` rule (5 min).
- **Content:** `BULK_SUGGEST` (Flex, the form's codec/prompt/model); Flex failure other than a refusal retries once at standard as a second `Writing` row,
  `assistAskRepository.pointAt` makes a replay read the row that answered. The form's own ask does not fall back (tested).
- **Catalog:** `createDraftIn(tx, …)` extracted from `createDraft` (a `fresh` flag skips the gallery delete); `batchDraftIn` and `mediaBulkService.imageRefs`
  read before the transaction. `settleFacts` moved to `product-lookup.repository.ts` (listing-drafts D1's rule); census and file-size pins updated.
- **Routes:** `POST [id]/make` (free), `POST [id]/groups/[groupId]/suggest` (AI_LISTING); `batchApiClient` has `make`, `retrySuggestion`.

## Seams for U4
- Rows carry `suggestion`, `suggestionReason` (`ASSIST_REFUSAL` codes, `NO_PHOTO`, `REMOVED`); the queue's wording of them is U6's.
- Each draft's colour is a `facts.colour` answer (`origin: "product"`); family members vary on `["colour"]`.
- `batch.repository.ts` is pinned at 28 KB; the next cut is the suggestion-row commands.

## Deviations
- The TRD's "9 statements" per draft counted the transaction's body; measured about 13 per draft all told (BEGIN/COMMIT, the job's reads, the measure row), so the budget test allows 14.
- The measure row is written after the make commits (`draftSaved`), and again by the suggest job if a crash lost it.

## Verify
`npx tsc --noEmit -p .`; unit suite; `DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5434/bhendi_bazaar_ci npx vitest run tests/integration/listing-batch-make.test.ts tests/integration/db-ops-budget.test.ts tests/integration/assist-ask.test.ts`. Mutations are in the commit body.
