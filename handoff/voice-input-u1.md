# Handoff — voice-input U1 (the private store, VoiceNote, the server routes)

- **Written:** 2026-12-19, lane 2 build session on `ai-listing-lane2`. Local build mode: committed, never pushed. Two `wip:` commits (390d708c, 3047f92d) precede the unit commit; reviewed in a fresh context, findings fixed.
- **State:** done, server only. U2 not started. Decisions: Q1 and Q16 `implemented (unit 1)`; Q5's live audio check and Q2, Q8, Q15, Q17 are only partly served (below), so left `decided`.
- **Lane note:** migration `20261226090000_voice_notes` (additive: `VoiceNote`, 3 enums). Expect merge conflicts in `schema.prisma`, `docs/ARCHITECTURE.md` counts, `docs/contracts/content.md`, `docs/OPERATIONS.md`/`INTEGRATIONS.md` and Verified dates.

## What shipped
- `server/content/voice/`: `voice-object-store.ts` (second R2 bucket, `VOICE_R2_*`: presign PUT 10 min, head, read capped 3 MB, delete; only `voice/` may import it, guarded in `module-boundaries.test.ts`), `voice-note.repository.ts` (the one writer, every query scoped `{id, orgId, productId}`; `deliver` is a compare-and-set on `deliveredAt IS NULL`), `voice.service.ts` (create, uploaded, state, undelivered, delivered), `voice.types.ts`.
- create: org/product ownership, `AI_LISTING`, then one transaction under `lockShop`: in-flight check (Q16), `assertWithin` at the worst case, a `Writing` row reserved directly through `writingRepository.reserve` (purpose `voice_transcribe`, standard tier, key from note id + object key), the `VoiceNote`, the link. Refusal: 429 with `details[0].message` `FEATURE_OFF` or `PAUSED`.
- uploaded: HEAD the object; over 3 MB, another type or empty: delete, `FAILED_FINAL`, reservation released (`writingRepository.release`, settles to 0). Else `QUEUED` and the `content.voice-transcribe` job in the same transaction (spec in `server/shared/jobs/voice-transcribe.job.ts`, priority -5, grouped by shop, 3 retries).
- delivered clears the words and the ledger row's `reply` (`writingRepository.clearReply`). Routes under org and admin `…/products/[id]/voice-notes[/…]`; `feature-registry` classes create as AI, the rest core; `content.voice-transcribe` in `JOB_FEATURES`. `voiceApiClient.ts` (literal paths, for U3).
- Docs: OPERATIONS (variables, "The voice bucket"), `.env.example`, INTEGRATIONS (price basis), contracts/content.md, content CLAUDE.md.

## Deviations (read these)
- **The live audio check was NOT done**: no key or recording in this environment. INTEGRATIONS says so under "NOT YET CONFIRMED LIVE"; the reservation uses Google's documented 32 tokens a second. The owner runs it (one Gujarati WebM, one Hinglish MP4 as `audio/m4a`) before U2's price rule.
- The reservation does not go through `writingPort.prepare/reserve`: that needs a `WritingRequest` with photos and categories and the purpose is U2's. U1 prices the worst case itself from the registry's dated rows (`worstNotePaise`) and reuses the guard's `lockShop`/`assertWithin`. **U2 must add `VOICE_TRANSCRIBE` to the port with the same key (`voiceIdempotencyKey`) so the job's run settles THIS row (`voiceKeyFor`, `voiceSubjectKey`, `VOICE_MODEL_ID`, `VOICE_PROMPT_VERSION` in `voice.types.ts` are the seams).** The purpose string `voice_transcribe` is a constant in `voice.types.ts`; the port's `WRITING_PURPOSE` has no entry yet.
- The `inFlight` rule also counts a `WAITING_UPLOAD` note whose 10-minute link is still good (else a double tap would reserve twice); a stale one no longer holds the box.
- The stale-reservation release for `WAITING_UPLOAD` past 10 minutes is the purge job's (U2); until then such rows only age.
- No per-shop rate limit on create beyond the guard and the one-in-flight rule.

## For U2 (from the review)
- The purge must also delete `voice/<id>` of terminal or already-written notes once the 10-minute link has expired (a reused signed PUT could recreate a recording), release a `WAITING_UPLOAD` note whose object is already gone, and clear `Writing.reply` of delivered notes if any slipped.
- `uploaded` reports a wrong type as `TOO_LARGE` (no separate failure value; the enum is cheapest to change before release). The list query's `factKey` must be omitted, not sent empty (U3's client does).
- Review fixed: the ledger reply is cleared inside the delivery transaction; admin twins now have an integration test.

## Verify
`npx vitest run tests/unit/voice-note-schema.test.ts tests/unit/module-boundaries.test.ts tests/unit/feature-registry.test.ts tests/unit/route-reachability.test.ts`; `DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5433/bhendi_bazaar_ci npx vitest run tests/integration/voice-note.test.ts` (store and rate stubbed, no network).

## Review leftovers (U3 must know)
- `voice-note.schema.ts` imports constants from `voice.types.ts`, which imports `node:crypto` (for the key hash): a client form importing the schema would break the bundle. U3 moves the limits/closed sets to a crypto-free module before using `useServerForm` on it.
- Boundary guard, schema max, deliver CAS, ledger clear, over-size, release and assertWithin were each mutation-tested red.
