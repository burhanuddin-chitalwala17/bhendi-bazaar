# Contracts — content

- **Verified:** 2026-12-26
- **Covers:** `server/content/*.types.ts`

The content shapes that cross the browser/server boundary. Rules, the error envelope and pagination are in
[CONTRACTS.md](../CONTRACTS.md); read those first.

## Image enhancement

Since PR-185 the org portal speaks **`EnhancementDto`** (`server/content/enhancement.types.ts`): `id`, `tool`, `preset`, `state`, `sourceAssetId`, `sourceRef`, `proposalUrl` (null unless the state is `PROPOSED`), `resultAssetId`, `resultRef`, `error`, `costPaise` (integer paise, [Invariant 3](../../CLAUDE.md)), `createdAt`, `proposedAt`, `decidedAt` — beside **`EnhancementUsage`** (`used`, `allowance`, `paused`, `pauseReason`, and since ai-listing-assist U2 `pausedUntil`: an ISO instant, the first of next month in Indian time, while the platform's monthly image limit or the ceiling over all AI is reached, else null), which every answer carries so the sheet can say where the shop stands. Five routes, all `withOrg` and parsed by `src/lib/validation/schemas/enhancement.schema.ts`: `POST /api/org/:orgId/enhancements` (`{ sourceAssetId? | sourceRef?, tool, preset?, slot?, slotRole? }`, exactly one of the first two: the library names a photo by its asset id, the gallery editor knows only the URL of one it has just put up, and a request carrying both or neither is a 400) → `{ enhancement, usage }`; `GET …/usage` → `{ usage }` (Image enhancement's feature, no model; the dialog reads it on opening so a paused platform limit shows before a tap); `GET …/:id` → `{ enhancement }`, which the sheet polls while the worker runs; `POST …/:id/accept` → `{ enhancement }` with `resultRef`, the derived image's URL; `POST …/:id/discard` → `{ enhancement }`. A refusal is a `DomainError` with the reason the org member reads ([image-enhancement](../specs/image-enhancement) R7, R10). Since PR-198 `preset` is **not free text**: it is one of the keys in `server/content/scene-presets.ts`, required when `tool` is `SCENE` and refused on every other tool, so a request carrying a description nobody approved is a 400 rather than a row (R11).

Two admin routes since PR-190, both `requirePlatformAdminId` and parsed by the same schema module. `PUT /api/admin/enhancements/settings` takes `{ defaultMonthlyAllowance, dailyCapPaise }` — both positive integers, the cap in **paise** (Invariant 3), since the form shows rupees and converts before it sends — and answers `{ settings }`, an **`EnhancementSettingsDto`** of `defaultMonthlyAllowance`, `dailyCapPaise` and `configured` (false while those are the code's fallbacks and nothing has been saved). `PUT /api/admin/enhancements/orgs/:orgId` takes `{ monthlyAllowance, paused, pauseReason }` — `monthlyAllowance` is `number | null`, and **null is not a missing field**: it says the org defers to the platform, which is what lets its row be deleted rather than kept holding a copy — and answers `{ policy }`, an **`OrgEnhancementPolicyView`** of `monthlyAllowance` (resolved), `monthlyAllowanceOverride` (what the org's own row says, or null), `paused` and `pauseReason`. `EnhancementUsage.allowance` is likewise the **resolved** number — the org's override where it has one, else the platform's setting, else the fallback in `server/content/enhancement.types.ts` — so a refusal names the number that actually applied.

The editor's shape is `StorefrontSettingsInput` in `src/lib/validation/schemas/storefront.schema.ts`, parsed by the settings route and rendered by `useServerForm`; it too now reads and writes the profile. Since PR-162 the portal's listing-context screen speaks two private-face shapes, neither of which reaches a storefront payload: **`BrandDto`** (`server/catalog/brand.types.ts` — `id`, `name`, `manufacturer`, `packerOrImporter`, `countryOfOrigin`, `isDefault`, `retiredAt` as ISO or null) and **`OrgListingDefaultsDto`** (`server/listing/org-listing-defaults.types.ts` — `countryOfOrigin`, `taxRatePercent`, `taxCodes` as a list of `{ categoryId, taxCode }`). The write shapes are `brandSchema` / `updateBrandSchema` and `listingDefaultsSchema` in `src/lib/validation/schemas/`, two envelopes for the brand as for locations. **The wire talks percent and a list; the column holds basis points and a JSON map keyed by category id**, converted in one place, so a reader never divides. Only a brand's name is required anywhere here ([seller-profile](../specs/seller-profile) R5). **`countryOfOrigin` is an ISO 3166-1 alpha-2 code** on both shapes, since PR-164 — `COUNTRY_CODES` in `server/shared/countries.ts` is the closed set the schemas accept, and `countryName` is how a code is shown.

## ai-images (tags, credit, payment proof)

**`PUT /api/org/[orgId]/media/[assetId]/tags`** (`withOrg`) parses **`mediaTagSchema`**
(`src/lib/validation/schemas/media-library.schema.ts`): `{ tag: "PRODUCT" | "REFERENCE", on: boolean }`. It answers
the image's **`MediaAssetDto`**, which carries `tags` (`server/catalog/media-library.types.ts`); a video, a retired
image or another org's is `404` "Image not found". The library's filters accept `tag` with the same values.

**`GET /api/org/[orgId]/credits?page=`** (`withOrg`, free) answers **`CreditAccountDto`**
(`server/payouts/credit.types.ts`): `{ balancePaise, lines, hasMore, paymentDetails }`, each line a `CreditLineDto`
whose `providerCostPaise` and `marginBps` are null on the shop's own view. The admin's
**`GET`/`POST /api/admin/orgs/[id]/credits`** answer **`AdminCreditAccountDto`** (the same plus `marginOverrideBps`,
`platformMarginBps`, `spentThisMonthPaise`); the `POST` parses **`topUpSchema`** (`credit.schema.ts`):
`amountPaise` 1–100,000,000 and a payment proof. **`POST …/credits/[lineId]/reverse`** parses `{ reason }` (3–300
characters); only a starting credit or a top-up reverses, once (`409` otherwise). **`PUT …/credits/margin`** parses
`{ marginBps: 0–10,000 | null }`; **`PUT /api/admin/credits/settings`** `{ marginBps: 0–10,000 }`;
**`PUT /api/admin/payment-details`** parses **`paymentDetailsSchema`** and answers **`PaymentDetailsDto`**. No amount
in any of these is a price the platform charges: a top-up is money the admin saw arrive (Invariant 1).

**`POST /api/org/[orgId]/enhancements/styled`** (`withOrg`, Image enhancement) parses **`requestStyledSchema`**
(`enhancement.schema.ts`): the photo (`sourceAssetId` or `sourceRef`, not both), `brief` 1–300 characters, `referenceRefs`
(URLs of the shop's own ready images, at most 13 here; the first model's limit is the server's, a refusal otherwise),
`face` (`no-face` | `with-face`; the server alone uses `product-only`, for the chat's automatic pictures), **`aspect`** (`1:1` | `4:5` | `9:16` | `4:3`; absent is `1:1`, so a page opened before Q42 shipped still works —
the modal itself will not send without one; any other value is "Choose the picture's shape"), optional `previousId`, `slot`, `slotRole`. It answers `{ enhancement, usage }` like the six
tools; a shop short of credit is `409` "Not enough credit for this picture". **`GET …/enhancements/styled/quote?references=n&aspect=4:5`**
(`aspect` defaults to `1:1` when absent or unknown) answers **`StyledQuoteDto`** `{ chargePaise, heldPaise, balancePaise, maxExtraReferences }`. `EnhancementDto` gains `brief`,
`referenceRefs`, `aspect` (null for the six tools and for styled runs from before Q42, which were square) and `previousId`
(empty for the six tools). No amount crosses from the browser: every price is the server's.

**A payment proof** (**`paymentProofSchema`**) is `{ method: "UPI" | "BANK_TRANSFER" | "CASH" | "OTHER", reference
(1–120, "Add the transaction reference"), paidOn (a date, not in the future), receiptRef (a URL in our own store, or
null) }`. **`PATCH /api/admin/settlements/[id]`** now parses **`settlementStatusSchema`**: `{ status: "PAID", ...proof }`
or `{ status: "CANCELLED" }`. **Breaking:** `PAID` without `method` and `reference` is `400`; `paidAt` is replaced by
`paidOn` (ai-images Q18).

## The writing port (internal, ai-listing-assist)

Not on the wire: the shapes later parts call, in `server/content/writing/writing.types.ts` (ADR-0089). A caller
builds a **`WritingRequest`** — `purpose` (`WRITING_PURPOSE`, today `listing_suggest`), `orgId`, `subjectKey`
(opaque, e.g. `product:<id>`), `attempt` (numbered by server code, never a request), `input` (`notes`, and the live
leaf `categories` as `{ id, path }`) and `imageAssetIds` the server chose — and calls `writingPort.prepare` (before
any transaction: reads the photos, fetches the day's rate, prices the worst case), `reserve` (inside the caller's
transaction) and `run(prepared, row, signal)`. `run` answers **`WritingResult`**: `writingId`, `reply` (a
**`ListingSuggestion`** of `name`, `description`, `keyFeatures`, `categoryId`, each absent when dropped),
`droppedFields`, `contactStripped`, `costPaise` (integer paise) and `replayed`; or throws a **`WritingFailure`**
whose `kind` is `UNAVAILABLE`, `REFUSED`, `BAD_OUTPUT` or `UNCERTAIN`, after the row records it. A failure with
`detail` `NO_RATE` from `prepare` means no exchange rate is stored, and nothing was charged.

**`BULK_GROUP` and the Flex tier (bulk-photo-drop U2).** A second purpose, `bulk_group`, sorts a batch's photos in one call: the
request's `input.categories` are the platform's top-level categories as a hint, `imageAssetIds` are every photo of the batch in order
(photo 1 is the first), `subjectKey` is `batch:<id>`; the adapter introduces each photo by its number. `writingPort.runBulkGroup`
answers a **`WritingResult<BulkGroupReply>`**: `groups` (`photos` as 1-based numbers, `label` of at most 40 characters, `familyKey` or null,
`colours` by photo number) and `notSure` (numbers). Every number from 1 to N is in exactly one place: one the model left out or
numbered outside the photos goes to `notSure`, a duplicate stays in its first group, and a reply of the wrong shape is `DROPPED` and
empty. `WRITING_TIER` gains **`FLEX`** (half the standard price, best effort, minutes): a purpose declares its tier, a `WritingRequest`
may name another (`tier`) to fall back, and the tier is part of the call's idempotency key, so a fallback is its own `Writing` row.
A model's Flex price is its `flexPrice` rows (`priceFor(model, tier)`); a model without them is never chosen for Flex. The
`Writing.tier` column records which. The model order for the purpose is `WRITING_MODEL_BULK_GROUP`.

**`BULK_SUGGEST` (bulk-photo-drop U3).** A third purpose, `bulk_suggest`, is the form's `LISTING_SUGGEST` ask run by a worker: the same codec, prompt version
and reply, at the **Flex** tier, with `WRITING_MODEL_BULK_SUGGEST` (default as the form's). A Flex call that fails for any reason but a provider refusal
is retried once at the standard tier (on UNAVAILABLE or UNCERTAIN) as a second `Writing` row under the same `AssistAsk`, which is pointed at the row that answered; a guard refusal of
that retry leaves the first failure as the ask's end. The form's own ask does not fall back.

**`ANSWER_READ` (bulk-photo-drop U4).** A fourth purpose, `answer_read`: a typed "Other" and a fact's closed list in, the permitted keys it names out (zero or more, never an unoffered one), at the standard tier with no photo, with its own codec, `WRITING_MODEL_ANSWER_READ` and the batch as `Writing` subject (`batch:{id}`). It counts in money, never as a product.

**`CHAT_READ` (listing-chat U3).** Purpose `chat_read`, standard tier, 512 output tokens, no photo, its own codec, prompt `chat_read.v1` and `WRITING_MODEL_CHAT_READ` (default `gemini-3.8-flash`). A `WritingRequest` carries `input.chat` (the open question, the others and the fields it may change) and `idempotencyKey`: the purpose declares `keyedByCaller`, so the key is the device's `chat:{productId}:{askId}` and a seen ask replays whatever its text. Subject `product:{id}`; counted in money, never as a product, and not through `AssistAsk`. `writingPort.runChatRead` answers a `WritingResult<ChatReadReply>`: `{ intent: ANSWER | FIELD | NUMBERS | OFF_TOPIC | NONE, language, fact?, answers?, field?, text?, features?, numbers?, perSet? }`, parsed per field against the questions and fields sent: an answer outside the permitted set, a fact not asked, a field not offered, text outside the save's limits and a number without digits are dropped and the read becomes `NONE`; a field's words are contact-stripped; `perSet` is kept only from 2 and only beside a price or MRP. `inputTokensOf(request)` is the port's worst-case input count.

**The spend guard** (`writing/spend-guard.ts`, trd D9): `reserve(tx, prepared)` takes the shop's lock
(`lockShop`), asks `assertWithin` and inserts the RESERVED row in the caller's transaction. A refusal throws
**`SpendRefused`** with `reason` (`SPEND_REFUSAL`: `SHOP_MONEY`, `LISTING_MONTH`, `IMAGE_MONTH`,
`CEILING`) and `pausedUntil` (the first instant of next IST month), and rolls the
transaction back.

## Spoken notes (voice-input U1, U2)

`server/content/voice/voice.types.ts`. A note is **never a media asset**: its recording lives in a private store
(`VOICE_R2_*`, no public domain) under the random key `voice/{noteId}`, and the words are held in the `VoiceNote` row only until
delivered. The routes are under `/api/org/[orgId]/products/[id]/voice-notes` and, for the team, `/api/admin/products/[id]/voice-notes`
(counted against the product's own shop); a note of another shop or product reads as `404`.

- **`POST …/voice-notes`** (feature `AI_LISTING`) takes **`voiceNoteCreateSchema`**: `{ box: "NOTES" | "CHAT" | "ANSWER", factKey?
  (only with `ANSWER`, and required there), mime: "audio/webm" | "audio/mp4" | "audio/ogg", durationMs (1 to 120,000), bytes (1 to
  3 MB) }`, strict. It reserves the note at its worst case through the spend guard and answers `201` **`VoiceUploadDTO`**:
  `{ noteId, uploadUrl, contentType, expiresInSeconds: 600, maxBytes }`; PUT the bytes with exactly that `content-type`. A refusal is
  `429` with `details[0] = { path: "reason", message: "FEATURE_OFF" | "PAUSED" | "UNAVAILABLE" }` before any link is made; a box
  whose last note may still answer is `409` "Your last note is still being written out." (Try again is offered only after
  `FAILED_PASSING`).
- **`POST …/voice-notes/[noteId]/uploaded`** reads the object's HEAD: past 3 MB, another type than declared, or empty, it is deleted
  and the note ends `FAILED_FINAL` (`TOO_LARGE`, or `NOTHING_HEARD`), its reservation released; otherwise the note is `QUEUED` and
  one job `content.voice-transcribe` is enqueued in the same transaction. `409` before the bytes
  arrive. Answers a **`VoiceNoteDTO`**: `{ id, box, factKey, state, failure }`, `state` one of `WAITING_UPLOAD`, `QUEUED`, `WRITING`, `DONE`,
  `FAILED_PASSING`, `FAILED_FINAL`, `REFUSED`; `failure` one of `NOTHING_HEARD`, `TOO_NOISY`, `UNAVAILABLE`, `LIMIT`, `TOO_LARGE`.
- **`GET …/voice-notes/[noteId]`** answers the `VoiceNoteDTO` only, never the words. **`GET …/voice-notes?box=&factKey=`** lists the
  box's `DONE`, undelivered notes (any device of anyone who may edit the product).
- **`POST …/voice-notes/[noteId]/delivered`** answers **`VoiceDeliveryDTO`** `{ delivered, text, numbers, partial, contactHeard }`: a
  compare-and-set on `deliveredAt IS NULL`, so of two devices one gets the words (`delivered: true`) and the other `delivered: false`
  with nothing; the words and the ledger row's stored reply are cleared with it. `409` for a note not written out.
- `uploaded`, the state read, the list and `delivered` are core ("Finishing a note already paid for"): a feature switched off after create
  still lets the note through.
- The ledger purpose is `voice_transcribe` (`WRITING_PURPOSE.VOICE_TRANSCRIBE`, U2), one `Writing` row per note (subject `voice:{noteId}`,
  attempt 1, standard tier, key from the note id and object key, never the audio). A `WritingRequest` for it carries `audio`
  (`{ bytes, mimeType }`, an MP4 note declared `audio/m4a`) and `keyInputs` (what the key is hashed from, instead of the request's text and
  photos), so `idempotencyKeyFor` gives exactly the key `create` reserved and the job settles that row. Its `PurposeSpec` declares
  `stripContacts: false` (a phone number heard is **marked**, `contactHeard`, and the words stay as said, because they go back only to the shop's
  own box; every other purpose strips), `reservedAtCreate` (the port lets the job's call use a row it did not just make; the note's lease is what
  stops two calls) and `maxAudioTokens`. `writingPort.runVoiceTranscribe` answers a **`WritingResult<VoiceTranscribeReply>`**:
  `{ text (at most 2,000 characters), language (EN, HI, GU, UR, HINGLISH), heard (SPEECH, PARTIAL, NOTHING, NOISE), numbers
  [{ kind: price | mrp | stock | weight, amount (digits), unit, perSet (2 or more, else null) }], contactHeard }`; a number without digits is dropped,
  a reply of the wrong shape is `DROPPED`. Model order: `WRITING_MODEL_VOICE_TRANSCRIBE` (default `gemini-3.8-flash`).
- **The job `content.voice-transcribe`** (grouped by shop, priority -5, three retries) claims `QUEUED` to `WRITING` with `claimedAt`; a `WRITING`
  note whose 5-minute lease has run out is claimed again, any other state ends the job. It never asks the guard again. `DONE` carries the words,
  numbers, `partial` (`heard: PARTIAL`) and `contactHeard`, and the recording is deleted. `NOTHING` or `NOISE`: `FAILED_FINAL` with
  `NOTHING_HEARD` / `TOO_NOISY`, the recording deleted and the ledger's reply cleared. A provider failure, a refusal or a malformed reply:
  `FAILED_PASSING` `UNAVAILABLE`, the recording deleted, the reservation released (the phone keeps its copy for Try again). A store failure is
  retried by the queue; on the last attempt it ends the same way. A worker that lost its lease settles nothing.
- **The job `content.private-media-purge`** (the fifth schedule, daily, `JOBS_MAX_SCHEDULES` is now five): deletes a note still `WAITING_UPLOAD`
  past its ten-minute link with its object and releases its reservation; moves a `WRITING` note an hour past its lease (or a `QUEUED` one older than a
  day) to `FAILED_PASSING` and releases its money; deletes again the recording of any note whose link is spent (a reused signed link could have put one
  back); clears the words and the ledger reply of a note undelivered after 7 days or delivered but still holding words; deletes rows older than 30
  days. A wrong audio type at `uploaded` is still reported as `TOO_LARGE` (no separate value: a new failure is an enum migration and the device's
  copy is the same).

## Video reads (video-input U1)

`server/content/video/video.types.ts`, the schemas in `src/lib/validation/schemas/video-read.schema.ts`. A video read is a voice note with
pictures: the video is **never a media asset**. It lives in the private store (`VOICE_R2_*`, shared with spoken notes, now
`content/private-media/private-object-store.ts`) under the random key `video/{readId}` (frames, a later unit, under `frames/{readId}/{n}.jpg`),
uploaded in parts, and is deleted once read unless the shop turns on "Also show this video to buyers". The routes are under
`/api/org/[orgId]/products/[id]/video-reads` and, for the team, `/api/admin/products/[id]/video-reads` (counted against the product's own shop,
and honouring its switch); a read of another shop or product reads as `404`. The private store gains `startParts`, `presignPart`, `listParts`,
`completeParts`, `abortParts`, `presignGet`, with `UploadGone` (the store holds no such upload) and `UploadRejected` (it refused to put the parts together).

- **`POST …/video-reads`** (feature `AI_LISTING`) takes **`videoReadCreateSchema`**: `{ askId (uuid, the device's, one per tap), mime: "video/mp4" |
  "video/quicktime" | "video/webm", durationMs (1 to 90,000), bytes (1 to 200 MB), showToBuyers (default false) }`, strict. Listing opens the transaction
  (`listing/assist/video-ask.service.ts`, D8): under the shop's lock it refuses a second read in progress (`409` "Your video is still being read."),
  counts the product as one ask on `product:{id}` (a new product unless it already was, programme Q31), checks the money at the worst case and
  reserves a `Writing` row (purpose `video_read`, tier `flex`, subject `video:{readId}`, attempt 1; `worstReadPaise`, the Flex call plus the one
  standard call after it), all before any upload; then begins the multipart upload. A seen `askId` answers the same read before anything is counted.
  `201` **`VideoUploadDTO`** `{ readId, state, partBytes: 8 MB, partCount, maxBytes }`. A refusal is `429` with `details[0] = { path: "reason", message }`:
  `FEATURE_OFF`, `SHOP_MONEY`, `LISTING_MONTH`, `CEILING`, `SHOP_DAY`, `SHOP_MONTH` (listing's own words); `503` with no stored rate.
- **`POST …/video-reads/[readId]/parts`** takes `{ partNumbers: number[] }` (each from 1 to 25, once, strict) and answers **`VideoPartLinksDTO`**
  `{ links: [{ partNumber, url }] (10 minutes, the part number and upload id signed), received: [{ partNumber, size }], restarted }`. It starts the
  upload when none is begun, and **again from the first part** (`restarted: true`, nothing received) when the bucket's one-day rule aborted it. `422`
  for a part past the video's own count; `409` when the read is no longer waiting.
- **`POST …/video-reads/[readId]/uploaded`** lists the parts the store holds and sums their **real** sizes (never the declared `bytes`): past 200 MB the
  upload is aborted and the read ends `FAILED_FINAL` `TOO_LARGE`, its reservation released; with a part missing it is `409`; otherwise the upload is
  completed and the read moves to `QUEUED` with one `content.video-read` job (grouped by shop, priority -7, three retries) in the same transaction. A second call
  reports where the read is. The job's handler is U2's: until then a queued read waits. Answers a **`VideoReadDTO`**.
- **`GET …/video-reads/[readId]`** and **`GET …/video-reads?latest`** answer a **`VideoReadDTO`** (or `null` when the product has none): `{ id, productId, state
  (WAITING_UPLOAD, QUEUED, READING, DONE, FAILED_PASSING, FAILED_FINAL), failure (TOO_DARK, NOTHING_SHOWN, NOTHING_HEARD, UNREADABLE, UNAVAILABLE, TOO_LARGE),
  attempt, showToBuyers, seen, text, numbers, partial, contactHeard, frames [{ n, atMs, caption, url (5 minutes) }], expiresAt, used, expired, gallery }`. `gallery` (video-input U5, D7) is the draft's `{ version, media [{ kind, ref, isThumbnail, slot }] }` while the read is offered, or once used, so a device told `ALREADY_USED` adopts what the other device added (null on a product on sale): the job's own append of a shown video moves the version, so the device adopts both before its next autosave. The words,
  numbers, `seen` and frames are present only while the read is `DONE`, unused and unexpired.
- **`DELETE …/video-reads/[readId]`** (Cancel) answers **`VideoCancelDTO`** `{ cancelled, state }`: a compare-and-set on `WAITING_UPLOAD`, so a racing `uploaded`
  wins (`cancelled: false`, the read goes on and is paid for). Cancelling aborts the upload, deletes the object and releases the money; the product stays counted for the day.
- Parts, uploaded, the reads and Cancel are core ("Finishing a video already paid for"): a feature switched off after create still lets the video through.
  `content.video-read` is in `JOB_FEATURES`. Use and retry are listing's (docs/contracts/listing.md, "Using a read video").
- **The read job (U2, D4).** `content.video-read` (`content/video/video-run.service.ts`, handler in `video.jobs.ts`, worker only) claims a `QUEUED`
  read with a 10-minute lease (every later write is fenced by the claim's instant, so a worker that lost it deletes and clears nothing), never asks
  the guard again, reads the product through catalog (`assistBasis`, up to six photos), probes and re-checks the limits with `shared/ffmpeg.ts`
  (unreadable or past 90 s: `FAILED_FINAL` `UNREADABLE`, money released), makes a 480p reading copy and calls **`writingPort.runVideoRead`**:
  purpose `video_read`, `keyInputs [readId, objectKey]` so the call settles the row create reserved; Flex first, then the standard tier once under its
  own row (the read then holds that row; both go back to the shop when the read ends without an answer), a safety refusal is never routed around.
  The reply is `VideoReadReply { suggestion (stripped), transcript (marked, never stripped), seen: CLEAR | DARK | NOTHING_SHOWN, moments (at most four,
  inside the video, a second apart, captions stripped and cut at 80) }`. Frames are cut from the **original** at those times (JPEG, at most 2,000 px) to
  `frames/{readId}/{n}.jpg`. `DONE` with `failure` `TOO_DARK` or `NOTHING_SHOWN` means nothing to offer (A8: dark or nothing shown, and nothing heard);
  the ledger reply is cleared then. A passing failure keeps the video for Try again. With `showToBuyers` the read stays `DONE` with the video until
  catalog's `importVideo` (U3) exists: `video-shown.ts` answers null, the lease is let go, and a later delivery reclaims it for that alone.
- **The purge's video half (D9)** runs in the same daily `content.private-media-purge`, isolated from voice's half: reads still `WAITING_UPLOAD` after a day are
  deleted with their upload aborted and their reservation released exactly once; a `READING` read an hour past its lease (or `QUEUED` over a day) goes to
  `FAILED_PASSING` with its money back and its video kept; videos of `DONE` (not owed a shown copy) and `FAILED_FINAL` reads are deleted again; frames
  past `expiresAt` or used are deleted; words and the ledger's reply are cleared past `expiresAt` or once used; reads of removed products are dropped
  with their objects and money; rows over 30 days are deleted.
- **The bucket's prefix rules** are in docs/OPERATIONS.md: `voice/` and `video/` one day, `frames/` eight, incomplete multipart uploads aborted after one day.
