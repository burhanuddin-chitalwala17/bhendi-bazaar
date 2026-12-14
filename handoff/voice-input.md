# Handoff — ai-listing/voice-input

- **Written:** 2026-12-14, by the planning session, once the owner accepted the TRD (ADR-0085)
- **Spec and TRD:** [`docs/specs/ai-listing/voice-input/`](../docs/specs/ai-listing/voice-input/) — trd.md's Delivery is the source; this copies it
- **Feature branch:** `ccr-4b1a676a-hyk21k` (all planning; the chains merge back into it)
- **Programme order and chains:** [ai-listing.md](ai-listing.md)

> Each unit is one new session: paste its prompt, build only that unit, write
> `handoff/voice-input-u<n>.md` at its end, start the next unit, stop (`.claude/skills/bb-build/SKILL.md`).

## Before the first unit
Built after sale-preview (programme Q1); it needs ai-listing-assist U7, bulk-photo-drop U6 (`QuestionCard`) and listing-chat U6.

## Units

### U1 — after sale-preview U6 · [MIGRATION] · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/voice-input unit 1` — on branch `ai-listing-build`, reading `handoff/voice-input.md` and the previous unit's handoff
- **What:** The private store, `VoiceNote`, the create, uploaded, state, list and delivered routes and their admin twins, the guard's reservation, the live audio check (D1–D3's server, D5, D7's routes).
- **Files:** `content/voice/voice-object-store.ts`, `content/voice/voice-note.repository.ts`, `content/voice/voice.service.ts`, `content/voice/voice.types.ts`, `lib/validation/schemas/voice-note.schema.ts` (all new), `prisma/schema.prisma`, migration, routes under `src/app/api/org/[orgId]/products/[id]/voice-notes/` and under `src/app/api/admin/products/[id]/voice-notes/`, `server/subscriptions/feature-registry.ts`, `tests/unit/module-boundaries.test.ts`, `docs/OPERATIONS.md`, `docs/INTEGRATIONS.md`, `docs/contracts/content.md`.

### U2 — after U1 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/voice-input unit 2` — on branch `ai-listing-build`, reading `handoff/voice-input.md` and the previous unit's handoff
- **What:** The transcription job with its lease, `VOICE_TRANSCRIBE` and its declarations, contacts marked, deletion, the purge job (D4, D6's server). Closes A2, A5–A7, A10 server side.
- **Files:** `content/voice/voice.jobs.ts` (new), `shared/jobs/voice-transcribe.job.ts` and `shared/jobs/private-media-purge.job.ts` (new), `server/shared/jobs/jobs.registry.ts`, `server/shared/jobs/index.ts`, `server/shared/jobs/jobs.config.ts`, `content/writing/writing.types.ts`, `content/writing/registry.ts`, `content/writing/prompts.ts`, `content/writing/reply.ts`, `content/writing/contact-stripper.ts`, `content/writing/writing.repository.ts`, `content/writing/adapters/gemini.ts`, `server/subscriptions/feature-registry.ts`, `tests/unit/feature-registry.test.ts`, `docs/contracts/content.md`.

### U3 — after U2
- **Prompt:** `/bb-build ai-listing/voice-input unit 3` — on branch `ai-listing-build`, reading `handoff/voice-input.md` and the previous unit's handoff
- **What:** The recorder in the notes box, the phone store and its sweep, upload, polling, delivery and retry (V1–V4 in the form; D3, D6). Closes A1–A3, A9 on screen.
- **Files:** `components/listing/voice/` (new: `VoiceBox.tsx`, `useVoiceRecorder.ts`, `useVoiceNotes.ts`, `voiceApiClient.ts`, `voice-copy.ts`), `lib/offline/draft-store.ts`, `lib/offline/clear.ts` (new), `src/components/layout/SignOutButton.tsx`, `src/components/layout/navbar/ProfileMenu.tsx`, `components/shared/forms/product/AssistPanel.tsx`.

### U4 — after U3
- **Prompt:** `/bb-build ai-listing/voice-input unit 4` — on branch `ai-listing-build`, reading `handoff/voice-input.md` and the previous unit's handoff
- **What:** The chat's and the card's boxes, heard numbers, the blocked-microphone sheet, the admin form, the privacy sentence (V4's numbers, V5, V6; D6's numbers, D7–D9). Closes A4, A5, A8, A11, A12 on screen.
- **Files:** `components/listing/voice/` (`useHeardNumbers.ts`, `AllowMicrophone.tsx`), `components/listing/chat/ChatScreen.tsx`, `components/listing/QuestionCard.tsx` (bulk-photo-drop U6), the admin product form, the policies page copy.

## After the last unit
Start `ai-listing/video-input` U1 on `ai-listing-build`, as [video-input.md](video-input.md) says, under the three-session limit.
