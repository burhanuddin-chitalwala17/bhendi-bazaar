# CLAUDE.md — content domain

- **Verified:** 2026-12-22
- **Covers:** `server/content/**`

> **Read the project-wide rules first:** [`/CLAUDE.md`](../../CLAUDE.md). This file covers **content** only. Requirements are in [docs/specs/image-enhancement/](../../docs/specs/image-enhancement/) and docs/specs/ai-images/ (`planning-archive-2026-11-25:docs/specs/ai-images/`); every decision, with who made it, is in each spec's `decisions.md`.

## Purpose
What is made from an image: the six exact improvements and their ledger (`Enhancement`), renditions, what each channel asks of a photograph, and — from 2026-11-21 — every AI-generated picture through one generation module. From 2026-12-15, every AI-written text too, through the writing port (`writing/`, [ADR-0089](../../docs/adr/0089-ai-text-goes-through-one-port.md)).

## Boundaries

**Owns:** `server/content/**`, the `Enhancement`, `EnhancementSettings`, `OrgEnhancementPolicy`, `Generation`, `Writing`, `VoiceNote` and `ExchangeRate` tables, and the loose objects under `proposals/` and `generations/`, `VideoRead`, and the private bucket (voice and video).

**Does not own:** the images themselves. Bytes are read and written only through `mediaAssetService` (catalog's public surface), never `object-store` or a catalog repository ([ADR-0033](../../docs/adr/0033-a-domain-is-reached-through-its-public-surface.md)).

## Rules

- **Every AI picture goes through `generation/`** ([ADR-0076](../../docs/adr/0076-image-generation-goes-through-one-port-and-models-are-data.md)). A caller builds a `GenerationRequest` and never names a provider. Only `generation/adapters/` may name a provider's host, field or credential; `tests/unit/generation-vendor-boundary.test.ts` fails otherwise.
- **A model is a registry entry, with its price's source and date.** A new model is an entry in `generation/registry.ts`; a new provider is one adapter that passes `tests/unit/generation-adapter-contract.test.ts`. Which models run comes from the model-order sources in `generation/model-order.ts` (today `IMAGE_GEN_MODELS_<PURPOSE>`), never a code change; an admin screen for it is a new source placed first (ai-images Q12).
- **Fallback only on availability.** A refusal or an unreadable answer ends the run; it is never tried on another model.
- **Money is micro-dollars to integer paise at a stored day's rate** (`generation/pricing.ts`, `generation/exchange-rate.ts`); never a rate typed into code.
- **The exact tools never change the product's pixels** ([ADR-0059](../../docs/adr/0059-an-enhancement-never-changes-the-products-pixels-proven-before-encoding.md)): `white`, `studio` and `scene` paste the cut-out back and check it before encoding, whichever model painted the scene.
- **A prompt version is never edited once a row records it**; a change is a new version in `generation/prompts.ts`. A shop's own words only ever go inside the marked brief section.
- **A purpose is a `PURPOSES` entry and a `CODECS` entry** (`writing/registry.ts`, `writing/codecs.ts`): its tier, limits and prompt, and the schema it asks for and how its reply is checked; the port has no other switch on purpose. A Flex call (half price, best effort) that is unavailable or unanswered is retried once at the standard tier under its own key, by the caller (bulk-photo-drop D3).
- **Every AI text goes through `writing/`** (ADR-0089; ai-listing-assist trd D1–D7), on the same rules as `generation/`: a caller names a purpose, never a model; only `writing/adapters/` names a provider; a model is a `writing/registry.ts` entry with dated price rows; a new provider passes `tests/unit/writing-adapter-contract.test.ts`. `Writing` has no foreign key to its subject (ADR-0089 D3). Catalog asks whether a suggestion mark names a usable reply through `writing.service.ts` (`settledAmong`), never the repository.
- **A `Writing` row is reserved at the call's worst case before the call** (`writingPort.prepare` → `reserve` → `run`) and settled once from the reported usage; a call we stopped waiting for is `UNKNOWN` and its reservation is its cost.
- **A reply is stripped of contact details, then parsed field by field, never repaired** (`contact-stripper.ts`, `reply.ts`), against the product save's limits in `catalog/product-text-limits.ts`. A shop's words go only in the prompt's labelled data part.
- **Every AI call asks the one spend guard** (`writing/spend-guard.ts`, trd D9, D13): inside the transaction that records the call, `lockShop` then `assertWithin` — writing through `spendGuard.reserve`, image enhancement through `enhancementService.assertPlatformSpend`. Limits are read from `ai-settings.ts` (environment, bounded, coded defaults) and count in Indian time (`shared/ist-windows.ts`); writing counts `COALESCE(costPaise, reservedPaise)`, an enhancement its recorded cost.

- **A voice note is never a media asset** (voice-input D1, hld.md D12). `private-media/private-object-store.ts` is a second, private bucket with its own credentials, shared with `video/`: only `voice/` and `video/` import it (`tests/unit/module-boundaries.test.ts`), keys are random, and the recording is deleted once written out. A note is reserved through the spend guard at `create`, before anything is uploaded, and the words are given once (`deliveredAt IS NULL`) and cleared, with the ledger row's stored reply. `content.voice-transcribe` claims a note with a lease and settles the row `create` reserved (same key, `keyInputs`, never the audio); `VOICE_TRANSCRIBE` marks contacts and never strips them (`stripContacts: false`); `content.private-media-purge` is the daily sweep.

- **A video read is a voice note with pictures** (video-input D1, D3, D8; hld.md D12a). It goes to the same private store under `video/{readId}`, uploaded in 8 MB parts (`startParts`, `presignPart`, `listParts`, `completeParts`, `abortParts`), never into the media library. Listing owns the count: `listing/assist/video-ask.service.ts` takes the shop's lock, refuses a second read in progress, counts the product and calls `videoReadService.create(tx, …)`, which checks the money and reserves a ledger row (Flex plus the one standard call, `worstReadPaise`) before any upload. `uploaded` sums the parts the store holds, never the declared size. `video.constants.ts` is crypto-free (the browser's schema imports it); keys and the idempotency key are in `video.types.ts`.
- **Reading a video** (video-input D4, D9, D11). `content.video-read` claims a read with a lease, never asks the guard again, and settles the row `create` reserved (`keyInputs [readId, objectKey]`, `VIDEO_READ` at Flex, then the standard tier once under its own row). ffmpeg comes from `shared/ffmpeg.ts` under the one per-worker lock; the model gets a 480p reading copy, frames are cut from the original. `VIDEO_READ` marks contacts in the words and strips the suggestion's. Every write after the claim is fenced by it. The video half of the daily purge (`videoRunService.purge`) is isolated from voice's and releases an abandoned `WAITING_UPLOAD` read's reservation exactly once.

## Known drift
- `TOOL_COST_PAISE` in `enhancement.types.ts` still prices the paid cut-out model in paise typed from a dollar price (`MODEL_SEGMENT_PAISE`). That is the hard-coded rate ai-images Q13 forbids; it stays until segmentation moves onto the generation registry's pricing (generation-foundation TRD, prior art).
