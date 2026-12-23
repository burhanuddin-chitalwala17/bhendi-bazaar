# Handoff — video-input U1 (the private store's multipart, VideoRead, create, parts, uploaded, read, Cancel)

- **Written:** 2026-12-20, lane 2 build session on `ai-listing-lane2`. Local build mode: committed, never pushed. [MIGRATION] [CONTRACT]. Server only.
- **State:** done, reviewed in a fresh context, findings fixed. U2 not started. Q1 and Q14 `implemented (unit 1)`; the rest wait for U2/U3.
- **Dependency check:** U1 needs only voice-input U1/U2 (store, `VoiceNote`, lease, purge). Voice U4, chat U5-U6 and sale-preview U5-U6 are UI and were not needed.
- **Lane note:** migration `20270102090000_video_reads` (additive: `VideoRead`, 3 enums). Expect conflicts in `schema.prisma`, `docs/ARCHITECTURE.md` counts, `contracts/content.md`, `listing.md`, `OPERATIONS.md`, `INTEGRATIONS.md`, Verified dates.

## What shipped
- `content/private-media/private-object-store.ts` (moved from voice): `presignPut/Get`, `headObject`, `readObject(key, max)`, `deleteObject`, multipart `startParts`, `presignPart`, `listParts`, `completeParts`, `abortParts`, `UploadGone`, `UploadRejected`. `voice/voice-object-store.ts` is now a thin wrapper keeping voice's four calls and its 3 MB cap.
- `content/video/`: `video.constants.ts` (crypto-free; the schema imports it), `video.types.ts` (keys `video/{id}`, `frames/{id}/{n}.jpg`, `videoIdempotencyKey(id, attempt)`, DTOs), `video-read.repository.ts` (the one writer, every query scoped; queue/failFinal/removeWaiting are compare-and-sets on `WAITING_UPLOAD`; `swapUploadId` on the id seen), `video-read.service.ts` (`worstReadPaise` = Flex + one standard call; create-in-tx, begin, parts, uploaded, read, latest, cancel).
- `listing/assist/video-ask.service.ts`: replay, owner, feature, then under `lockShop` the same-askId replay, one-read-at-a-time, the counts, money, `AssistAsk` row. Refusals recorded as an ask's are.
- Routes `video-reads`, `[readId]`, `/parts`, `/uploaded` (org, `withOrg`) and admin twins; `videoApiClient.ts` (U4 builds on it); `content.video-read` spec (`shared/jobs/video-read.job.ts`, priority -7) enqueued by `uploaded`, no handler yet; registry, module-boundaries (store only from voice/video/private-media; catalog `video` public), docs.

## Deviations / for U2, U3
- **No handler for `content.video-read`**: a queued read waits until U2. Register the job (`jobs.registry`, worker import) and the purge's video sweep there. The purge must also release reads left `WAITING_UPLOAD` past a day (`VIDEO_WAITING_MS`): until it ships, an abandoned read frees the product but keeps its reservation (about 86 rupees at worst), so U1 must not release without U2's purge.
- `VIDEO_READ` is not in the writing port yet (purpose string `video_read` and `videoIdempotencyKey` are the seams; the job must settle the row create reserved, tier FLEX, keyed from read id and object key).
- The create's ask row has no `status`: a later `suggest` replay with that askId answers `ASK_IN_PROGRESS` forever (the device mints a new id per tap). Cancel deletes the read but keeps the ask row, so reusing a cancelled id is a plain 409.
- Not done (review nits): a Cancel racing `begin` can orphan one multipart upload (the bucket's one-day abort rule bounds it); a second Cancel after success is 404; `uploaded` does not compare parts with the declared bytes (a truncated video fails in U2's probe as UNREADABLE).
- **Live upload/read check not done** (no key or bucket): docs/INTEGRATIONS.md lists it under NOT YET CONFIRMED LIVE; every store call in tests is stubbed.

## Verify
`npx vitest run tests/unit/video-read-schema.test.ts tests/unit/private-object-store.test.ts tests/unit/module-boundaries.test.ts tests/unit/feature-registry.test.ts`; `DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5433/bhendi_bazaar_ci npx vitest run tests/integration/video-read.test.ts tests/integration/voice-note.test.ts tests/integration/voice-transcribe.test.ts` (24 + voice's).
