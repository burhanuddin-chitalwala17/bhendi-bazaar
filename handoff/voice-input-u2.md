# Handoff — voice-input U2 (the transcription job, VOICE_TRANSCRIBE, the purge)

- **Written:** 2026-12-20, lane 2, branch `ai-listing-lane2`. Local build mode: committed, never pushed. [CONTRACT]. Server only; no migration.
- **State:** done. Q2 and Q15 `implemented (unit 2)`. Q5's live audio check is still NOT done (no key): INTEGRATIONS keeps "NOT YET CONFIRMED LIVE"; every model call in tests is a `fetch` stub.
- **Lane note:** additive blocks in `writing.types.ts`, `registry.ts`, `codecs.ts`, `prompts.ts`, `reply.ts`, `port.ts` (listing-chat U3's `CHAT_READ` lands beside them). Expect conflicts in ARCHITECTURE counts, `Verified` dates, `contracts/content.md`, `OPERATIONS.md`.

## What shipped
- `WRITING_PURPOSE.VOICE_TRANSCRIBE`: standard tier, 2,048 output tokens, `stripContacts: false`, `reservedAtCreate`, `maxAudioTokens` 3,840; codec, prompt `voice_transcribe.v1`, reply parser (`parseVoiceTranscribeReply`: text cut at 2,000, numbers as ASCII digits, a number without digits dropped, `perSet` from 2), `WRITING_MODEL_VOICE_TRANSCRIBE`.
- Port: `WritingRequest.audio` and `keyInputs`; `idempotencyKeyFor` hashes `keyInputs` for a `reservedAtCreate` purpose, which equals U1's `voiceIdempotencyKey`, so the job settles the row `create` reserved. `execute` lets that purpose's call use a row it did not create. `writingPort.runVoiceTranscribe`. Gemini adapter sends `audio` as an inline part (MP4 declared `audio/m4a`).
- `server/content/voice/voice-run.service.ts` (`run`: claim with 5-minute lease, read, call, write words, delete recording; `purge`), `voice.jobs.ts` (both handlers, the fifth schedule), `shared/jobs/private-media-purge.job.ts`; worker imports `voice.jobs`; `JOBS_MAX_SCHEDULES` 5; feature-registry classes the purge core.
- Repository additions: claim/writtenOut/failWriting/requeue fenced by the claim's `claimedAt`; purge queries.

## Behaviour to know
- Provider failure, refusal, malformed reply: `FAILED_PASSING`, recording deleted, money released. Store read failure: queue retries (note requeued); last attempt ends the same way. Nothing/noise: `FAILED_FINAL`, ledger reply cleared.
- Purge (daily): waiting past link (row first, then object, money released); WRITING an hour past lease or QUEUED over a day to `FAILED_PASSING`; re-delete recordings of finished notes; words undelivered 7 days or lingering after delivery cleared with ledger reply; rows over 30 days deleted. Steps are independent.
- Wrong audio type is still reported as `TOO_LARGE` (new enum value = migration for no change on the device); left, documented in contracts/content.md.

## Review (fresh subagent), fixed
Purge no longer deletes in-flight recordings; lost-lease worker deletes nothing and clears nothing; `dropWaiting` before delete; endStale fenced by lease; `keyInputs` honoured only for `reservedAtCreate`; purge steps isolated; dead method removed. Not fixed: two overlapping calls on one row after a worker dies mid-call can both call the model (one settle wins, money paid once); bounded by 60 s call vs 5 min lease.

## For U3
`voice-note.schema.ts` still imports `voice.types.ts` (node:crypto): move limits to a crypto-free module first.

## Verify
`npx vitest run tests/unit/voice-transcribe-purpose.test.ts tests/unit/jobs-all-schedules.test.ts`; `DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5433/bhendi_bazaar_ci npx vitest run tests/integration/voice-transcribe.test.ts tests/integration/voice-note.test.ts`.
