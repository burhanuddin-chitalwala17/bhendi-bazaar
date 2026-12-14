# Handoff — ai-listing/video-input

- **Written:** 2026-12-14, by the planning session, once the owner accepted the TRD (ADR-0085)
- **Spec and TRD:** [`docs/specs/ai-listing/video-input/`](../docs/specs/ai-listing/video-input/) — trd.md's Delivery is the source; this copies it
- **Feature branch:** `ccr-4b1a676a-hyk21k` (all planning; the chains merge back into it)
- **Programme order and chains:** [ai-listing.md](ai-listing.md)

> Each unit is one new session: paste its prompt, build only that unit, write
> `handoff/video-input-u<n>.md` at its end, start the next unit, stop (`.claude/skills/bb-build/SKILL.md`).

## Before the first unit
Built last (programme Q1); it needs voice-input U4 (the private store, the words box, the purge), listing-chat U6 and sale-preview U6.

## Units

### U1 — after voice-input U4 · [MIGRATION] · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/video-input unit 1` — on branch `ai-listing-build`, reading `handoff/video-input.md` and the previous unit's handoff
- **What:** The private store's multipart, prefixes and move, `VideoRead`, counting in listing, the create, parts, uploaded, read and delete routes and admin twins (D1, D3, D8, D10's routes).
- **Files:** `content/private-media/private-object-store.ts` (moved from voice-input's), `content/video/video-read.repository.ts`, `content/video/video-read.service.ts`, `content/video/video.types.ts`, `listing/assist/video-ask.service.ts`, `lib/validation/schemas/video-read.schema.ts` (all new), the voice files that import the store, `prisma/schema.prisma`, migration, routes under `src/app/api/org/[orgId]/products/[id]/video-reads/` and `src/app/api/admin/products/[id]/video-reads/`, `server/subscriptions/feature-registry.ts`, `tests/unit/module-boundaries.test.ts`, `docs/OPERATIONS.md` (the bucket's prefix rules), `docs/contracts/content.md`, `docs/contracts/listing.md`.

### U2 — after U1 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/video-input unit 2` — on branch `ai-listing-build`, reading `handoff/video-input.md` and the previous unit's handoff
- **What:** The read job: shared ffmpeg, the reading copy, `VIDEO_READ` at Flex with the fallback, frames, contacts marked, the shown copy's reclaim, the purge's video sweep, the live check (D4, D9, D11). Closes A4, A5, A8 server side.
- **Files:** `shared/ffmpeg.ts` (new), `server/catalog/video-transcode.ts`, `server/catalog/video.jobs.ts`, `tests/unit/video-transcode-job.test.ts`, `content/video/video.jobs.ts`, `shared/jobs/video-read.job.ts` (new), voice-input's purge job, `server/shared/jobs/jobs.registry.ts`, `server/shared/jobs/index.ts`, `content/writing/` (types, registry, prompts, reply), `server/subscriptions/feature-registry.ts`, `tests/unit/feature-registry.test.ts`, `docs/INTEGRATIONS.md`.

### U3 — after U2 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/video-input unit 3` — on branch `ai-listing-build`, reading `handoff/video-input.md` and the previous unit's handoff
- **What:** Using it and showing it: frames into the library, the suggestion from the read, retry, the shown video and its gallery append, the Drafts row (D6–D8's retry, D10). Closes A6, A7, A9 server side.
- **Files:** `server/catalog/media-import.service.ts`, `server/catalog/product.repository.ts` (`setImages`), `listing/assist/video-ask.service.ts`, `listing/assist/assist.service.ts`, `lib/validation/schemas/assist.schema.ts`, `lib/validation/schemas/video-read.schema.ts` (use, retry), `content/video/video-read.service.ts`, the use and retry routes and their admin twins, the drafts read in `src/data-access-layer/` and `DraftRowDTO`, `tests/unit/file-size.test.ts`, `docs/contracts/catalog.md`, `docs/contracts/listing.md`.

### U4 — after U3
- **Prompt:** `/bb-build ai-listing/video-input unit 4` — on branch `ai-listing-build`, reading `handoff/video-input.md` and the previous unit's handoff
- **What:** The phone: D1's link, D2's sheet with checks and compression, D3's resumable upload with Cancel, D4's line and the Drafts row (D2, D3's device). Closes A1–A3, A9 on screen.
- **Files:** `components/listing/video/` (new: `VideoLink.tsx`, `VideoSheet.tsx`, `useVideoPick.ts`, `useVideoShrink.ts`, `useVideoUpload.ts`, `videoApiClient.ts`, `video-copy.ts`), `lib/offline/draft-store.ts`, the form's Photos and video step, listing-chat's `PhotoSheet.tsx`, the Drafts row, `package.json`, `docs/DEPENDENCIES.md`.

### U5 — after U4
- **Prompt:** `/bb-build ai-listing/video-input unit 5` — on branch `ai-listing-build`, reading `handoff/video-input.md` and the previous unit's handoff
- **What:** D5 in the form and the chat, its ticks, words and numbers, Write it for me from the read, adopting the job's gallery append, the admin form, the privacy sentence (D5, D6 and D7 on screen, D12). Closes A4–A8, A10 on screen.
- **Files:** `components/listing/video/` (`WhatWeFound.tsx`, `useVideoRead.ts`, `useUseVideo.ts`), listing-chat's `ChatScreen.tsx`, `components/shared/forms/product/AssistPanel.tsx`, the draft autosave hook, the admin product form, the policies page copy.

## After the last unit
The chain's last unit: merge `ai-listing-build` into the feature branch at its own commit, run `npm run gate`, push, and tell the owner the programme is built (bb-build § 3 closes each part).
