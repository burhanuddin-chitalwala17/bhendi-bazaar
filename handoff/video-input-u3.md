# Handoff — video-input U3 (use it, retry it, show it, the Drafts row)

- **Written:** 2026-12-23, lane 2 build session on `ai-listing-lane2`. Local build mode: committed, never pushed. [CONTRACT]. Server only; no migration.
- **State:** done, reviewed in a fresh context, findings fixed. U4 (the phone) not started. Q2, Q3, Q13, Q15 `implemented (unit 3)`. Closes A6, A7, A9 server side.
- **Lane note:** expect conflicts in `docs/ARCHITECTURE.md` counts, `Verified` dates, `docs/contracts/{catalog,listing,content}.md`, `server/content/CLAUDE.md`, `feature-registry.ts`, `file-cohesion.test.ts`, `product-visibility.test.ts`.

## What shipped
- **Use** (`listing/assist/video-ask.service.ts` `use`, `POST …/video-reads/[readId]/use`, core): `claimUse` is a compare-and-set on `usedAt IS NULL` (undone by `unuse` on any failure); ticked frames (`videoReadUseSchema`, order kept, at most the gallery's room) become photographs via `mediaImportService.fromFrame` (hash-deduped); on a draft they and the shown video join the gallery through `productService.appendToGallery` (one command in `product.repository.ts`: under the lock, no duplicates, capped at 10, a video never the cover, **moves `version`**); on a product on sale nothing changes and the frames and the shown video come back for the form (Q15).
- **The suggestion** (Q13): unchanged since the upload (words' hash, no notes, same first six photos) applies the read's own stored suggestion through `applySuggestion` with no call, no new ask and no charge, even with the switch off; the Writing row is filed under `product:{id}` (`writingService.adoptForProduct`) so marks pass `settledAmong`. Changed: `write_again`; a seen photo removed: `photos_changed`; on sale: `offered`. `suggest` takes an optional `readId` (assist schema, both routes): the ask must still see the used read's photos, else `photos_changed`, nothing charged.
- **Clearing** (`finishUse`): words, hash, ledger `transcript` (`writingRepository.clearTranscript`) and every frame go; a used read's purge keeps its suggestion (`clearWords` only drops the transcript when `usedAt`).
- **Retry** (`videoAskService.retry`, `POST …/retry`, feature `AI_LISTING`): only `FAILED_PASSING`, compare-and-set on the attempt; reserves again under the lock, not a new product nor an ask; queued with its job when the private video is held, else `WAITING_UPLOAD` with a new multipart upload.
- **Shown copy** (`video-shown.ts` filled in): `mediaImportService.importVideo` (hash-deduped, `PROCESSING` + `media.transcode` in one transaction), then append to the draft's gallery, then `setShown`, then the private video goes. A crash between is reclaimed and imports once.
- **Drafts row** (D10): `videoReadService.statesFor` -> `DraftRowFacts.videoRead` (`watching` / `ready` / null) via `products.dal.ts`; `draftRow(…, videoRead)`.
- Admin twins for use and retry; `videoApiClient.use` / `.retry`; feature-registry entries.

## Seams for U4/U5
- `VideoUseDTO` (`video.types.ts`): `version` is the draft's new version, which the device must adopt before its next autosave (the job's append also moves it: adopt from `GET …?latest`'s product read).
- `VideoReadDTO` does not carry the product's version or gallery: U5's adoption needs the draft read. `use` answers `409 NOT_READ` for a `showToBuyers` read on a product on sale until the shown copy exists.
- Error codes under `details[0].message` (path `reason`): `ALREADY_USED`, `NOT_READ`, `EXPIRED`.
- `product.repository.ts` stayed under its pin by moving the two bulk statements to `product-bulk.sql.ts` (census entry added).

## Surprises
- A video read's ledger reply holds the suggestion under `suggestion`; `repliesAmong` and the replay now flatten through `suggestionOf`.
- `VIDEO_READ_MAX_PHOTOS` (6) moved to `video.constants.ts`: `use` compares against the same first six the read saw.
- Not live-checked: the shown copy's real store, transcode and the frames' bytes (all stubbed); INTEGRATIONS keeps NOT YET CONFIRMED LIVE.

## Verify
`npx vitest run tests/unit/video-use-schema.test.ts tests/unit/file-size.test.ts tests/unit/product-visibility.test.ts tests/unit/file-cohesion.test.ts`; `DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5433/bhendi_bazaar_ci npx vitest run tests/integration/video-use.test.ts tests/integration/video-read-job.test.ts tests/integration/video-read.test.ts tests/integration/assist-ask.test.ts tests/integration/suggestion-marks.test.ts`.
