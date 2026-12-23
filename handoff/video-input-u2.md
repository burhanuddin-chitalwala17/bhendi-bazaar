# Handoff — video-input U2 (the read job, VIDEO_READ, frames, the purge's video sweep)

- **Written:** 2026-12-22, lane 2 build session on `ai-listing-lane2`. Local build mode: committed, never pushed. [CONTRACT]. Server only; no migration.
- **State:** done, reviewed in a fresh context, findings fixed. U3 not started. Q6 and Q11 `implemented (unit 2)`; the live token counts for Q6 are NOT confirmed (no key): docs/INTEGRATIONS.md keeps "NOT YET CONFIRMED LIVE".
- **Lane note:** additive blocks in `writing.types.ts`, `registry.ts`, `codecs.ts`, `prompts.ts`, `reply.ts`, `port.ts`, `adapters/`; `VIDEO_SEEN` now lives in `video.constants.ts` (crypto-free) and `writing.types.ts` re-exports it. Expect conflicts in ARCHITECTURE counts, `Verified` dates, `contracts/content.md`, `INTEGRATIONS.md`, `server/content/CLAUDE.md`.
- **Origin:** built on the paused agent's `wip:` draft (6cee5afa), treated as unreviewed. What was missing and added: the run service, the job handler, the purge's video half and its wiring, every test, the `wordsHash`, the standard-tier fallback, the shown-copy reclaim, the docs.

## What shipped
- `shared/ffmpeg.ts` (runner, probe, limit check, per-worker lock; catalog's transcoder and the new reader both use it); `content/video/video-ffmpeg.ts` (480p reading copy, frame cut at most 2,000 px).
- `content/writing/`: `VIDEO_READ` (Flex, low resolution, `reservedAtCreate`, `stripContacts: false`, `maxVideoTokens`), `WritingVideo` inline part in the Gemini adapter, `videoReadPrompt`, `parseVideoReadReply` (suggestion stripped, words marked, moments inside the video / a second apart / at most four / captions stripped), `writingPort.runVideoRead`, `WRITING_MODEL_VIDEO_READ`.
- `content/video/video-run.service.ts`: `run` (claim with a 10-minute lease; product through catalog's `assistBasis`; probe and limits again; reading copy; Flex then standard once under its own row; frames from the original; `finish`; delete the video, or keep it for a shown copy) and `purge`. `video.jobs.ts` registers the job; `voice.jobs.ts`'s daily purge now runs both halves, each isolated. `worker/main.ts` imports `video.jobs`. No new schedule: `JOBS_MAX_SCHEDULES` stays 5.
- Repository: claim (QUEUED, expired READING, or a DONE read owed its shown copy), finish/end/dropClaimed/requeue/unclaim/setShown/setWriting all fenced by the claim's instant; purge queries.
- U1 nit folded in: `uploaded` refuses parts in order but short of the declared bytes (a truncated video). Not folded: the Cancel-racing-begin orphan upload (bounded by the bucket's one-day abort).

## Behaviour to know
- **Abandoned `WAITING_UPLOAD` reads** are deleted by the purge after a day, upload aborted, reservation released exactly once (delete is the compare-and-set; release moves only from `RESERVED`). This closes U1's MUST-DO.
- Passing failure (provider down, refusal, malformed reply, last attempt): `FAILED_PASSING`, video kept for Try again, both ledger rows hold no money. Unreadable or over 90 s: `FAILED_FINAL`, video deleted. Dark/nothing shown and nothing heard: `DONE` with `failure` TOO_DARK / NOTHING_SHOWN, ledger reply cleared (A8).
- `video-shown.ts` still answers null (catalog's `importVideo` is U3): a `showToBuyers` read stays `DONE`, video kept, lease let go, reclaimed by any later delivery for that alone. U3 fills in `copyToLibrary`.
- A call that fails inside `run` before finishing is requeued so the queue's retry takes it at once; a `DONE` read's lease is let go on any error.

## For U3
Fill `video-shown.ts` (importVideo, then `setShown`, then the private video goes: already wired). `use` must clear `text`, `numbers` and the ledger reply, and delete frames (the purge catches what it leaves). `wordsHashOf` (trimmed text) is the comparison for "unchanged since upload". The standard-tier fallback means `VideoRead.writingId` may point at the second row: read the suggestion from `writingId`.

## Verify
`npx vitest run tests/unit/video-read-reply.test.ts tests/unit/jobs-all-schedules.test.ts tests/unit/feature-registry.test.ts tests/unit/module-boundaries.test.ts`; `DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5433/bhendi_bazaar_ci npx vitest run tests/integration/video-read-job.test.ts tests/integration/video-read.test.ts` (uses the real ffmpeg on a generated clip; skips without it).
