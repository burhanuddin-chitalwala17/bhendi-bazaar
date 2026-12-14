# TRD — video-input

- **Status:** Draft
- **Domain:** content (the private store, the read, the writing port), catalog (frames and a shown video into the media library), listing (counts, the suggestion, the Drafts row)
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-14
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [ux.md](ux.md) (signed off 2026-12-13),
  [../hld.md](../hld.md) D4, D5, D6, D10, D12, D12a, D13, [../decisions.md](../decisions.md),
  [../listing-drafts/trd.md](../listing-drafts/trd.md), [../ai-listing-assist/trd.md](../ai-listing-assist/trd.md),
  [../bulk-photo-drop/trd.md](../bulk-photo-drop/trd.md), [../listing-chat/trd.md](../listing-chat/trd.md),
  [../voice-input/trd.md](../voice-input/trd.md), ADR-0038, ADR-0039, ADR-0089

> Technical approach and decisions. No code — references to existing code only, to justify a decision.
> New files are named without their top folder (`server/`, `src/`, `tests/`, `scripts/`), as they do
> not exist yet; existing files carry their full path. Builds on all six parts before it and is built
> last (programme Q1).

## First check: the price (Q6 — decided here)
Google's media-resolution page (ai.google.dev/gemini-api/docs/media-resolution, read 2026-12-14)
counts video on Gemini 3 models at 70 tokens a frame at the low and medium settings, sampled at one
frame a second. For audio it gives 25 tokens a second and the video guide 32; the larger is used. A 90-second video at low
resolution is about 6,300 frame tokens and 2,880 audio tokens; with the photos already on the draft
(at most six at medium, about 3,400) and a 1,000-token prompt, about 13,600 tokens in. Output is
capped at 4,096 tokens (the suggestion, the words spoken and four frame captions), thinking included.
**At 2027 Flex prices** (half of $1.50 and $7.50 per million): about $0.010 in and $0.015 out,
**about ₹2.2 a video** at ₹86 to the dollar. If Flex does not answer and the standard tier is tried
once (bulk-photo-drop D3's fallback), both count: about ₹6.6 at worst. Q6's estimate of ₹1–2.5 holds;
the low setting is chosen because a product turned round slowly is not dense text, and frames are cut
from the original, not from what the model saw (D5). U2's live call confirms the counts from the
reply's usage before the price rule is written.

## Approach
A video for a suggestion is a voice note with pictures (hld.md D12a): it goes to the private store
voice-input made, never into the media library, is read once on the worker at the half-price tier,
and is deleted once read — unless the seller turned on "Also show this video to buyers", when it is
then copied into the media library as today's product videos are, and transcoded by today's job
(ADR-0039). The phone makes the video smaller before it uploads and uploads it in parts, so a closed
app picks up where it stopped (Q8). The read is one call that returns the suggestion (ai-listing-assist's
rules), the words spoken (voice-input's rules, marked not stripped) and the four clearest moments;
the worker cuts those frames from the original with the ffmpeg it already has. What was found waits
with the product for seven days (Q9). Ticked frames become product photos, and Write it for me uses
the read's suggestion when nothing changed since, or writes again from everything when something did
(Q13).

## Prior art
- **Resumable uploads to object storage** (S3 multipart upload with presigned part URLs, which R2
  implements; tus and Google's resumable uploads follow the same shape): an upload id, numbered parts
  sent independently, the parts received listed on resume, and a complete call. Followed (D3);
  departed from tus, which needs its own server.
- **Compression on the device before upload** (WhatsApp and Instagram re-encode on the phone before
  sending; WebCodecs makes this possible in a browser): followed (D2), with the file as picked as the
  fallback where the browser cannot encode.
- **Video understanding returning timestamps** (Gemini's video guide asks for moments as `MM:SS`;
  frame extraction at those times is the usual pairing): followed — the model names the moments, our
  ffmpeg cuts them at full resolution (D5).
- **Our own voice-input** (private store, claim with a lease, delivery by compare-and-set, ledger
  reply cleared) and **product-video** (limits, transcode job, `media.transcode`): followed exactly;
  the one new shape is the multipart upload.

## Technical decisions
- **D1 — The read and its state [MIGRATION] (hld.md D12a; R3, R9; Q9).** A `VideoRead` table owned by
  content (`content/video/video-read.repository.ts`): `id`, `orgId`, `userId`, `productId` (text, no
  foreign key; swept by D9), `askId` (unique, the device's for Use this video), `showToBuyers`,
  `mime` (closed set `video/mp4`, `video/quicktime`, `video/webm`, as product videos,
  `server/catalog/video.ts`, which U1 adds to catalog's public surface), `durationMs`, `bytes`, `uploadId` (the multipart upload's),
  `state` (`WAITING_UPLOAD`, `QUEUED`, `READING`, `DONE`, `FAILED_PASSING`, `FAILED_FINAL`),
  `claimedAt` (D4's lease), `attempt` (raised only by Try again), `failure` (closed set:
  `TOO_DARK`, `NOTHING_SHOWN`, `NOTHING_HEARD`, `UNREADABLE`, `UNAVAILABLE`, `TOO_LARGE`),
  `writingId`, `text`, `numbers`, `partial`, `contactHeard` (as voice-input D2), `frames` (up to four
  `{ n, atMs, caption }`), `seen` (`CLEAR`, `DARK`, `NOTHING_SHOWN`), `photoIds` (the photos the read
  saw, Q11), `wordsHash` (D6), `shownAssetId` (D7), `usedAt`, `createdAt`, `expiresAt` (seven days
  after `DONE`). Indexes `(productId, createdAt desc)` and `(state, createdAt)` for D9. Every query
  is scoped by `{ id, orgId, productId }`. **One read per product at a time** (ux.md D1, D3): create
  is refused while the product has a read `WAITING_UPLOAD`, `QUEUED` or `READING`, checked under the
  shop's lock (D8), with "Your video is still being read."

- **D2 — On the phone (R1, R2, A1, A2; Q1, Q10, Q8).** `components/listing/video/`:
  - **Picking.** D2's Record opens the phone's camera through a file input with `capture`, Pick from
    your phone without it (Q10); only the first of several files is used. Before anything else, the
    file's size (≤ 200 MB, `VIDEO_LIMITS.maxUploadBytes`) and its length from a `<video>` element's
    metadata (≤ 90 s, rounded up, `VIDEO_LIMITS.maxDurationMs`) are checked against the limits
    product videos have (Q1), with D2's Terminal words.
  - **Making it smaller.** `useVideoShrink` converts to MP4, H.264 at 720p and about 2 Mbit/s,
    through **mediabunny** on WebCodecs (Packages), asking its `canEncode` first: audio is encoded as
    AAC at 96 kbit/s where the browser can, and otherwise copied as it is. "About {n} MB of data" is
    the length times that rate, shown before Use this video. Where the video cannot be encoded (no
    `VideoEncoder`, or the conversion fails), the file as picked is uploaded, and the line shows its
    own size. A 42-second video is about 11 MB.
  - **Kept on the phone.** The smaller file goes into listing-drafts' offline database
    (`lib/offline/draft-store.ts`), a `videoUploads` store keyed by user and read id, with the parts
    sent; kept until the read is `DONE` (so Try again can upload it again, D8), then dropped, and
    dropped after 7 days, when the product is removed, on `FAILED_FINAL`, and by voice-input's `clearOfflineStores()` and its sweep of another user's
    entries.
  - **Use this video** first makes the draft if there is none (listing-drafts S2), then D3's create.

- **D3 — Uploading in parts (R2, A2; Q8, Q14).** The private store voice-input made
  (`content/voice/voice-object-store.ts`) becomes content's private store for both — a departure from
  hld.md D12a's "today's product-video upload", which is a single public PUT and cannot resume (Q8):
  U1 moves it to `content/private-media/private-object-store.ts`, keeps voice's calls, and adds
  multipart —
  `startParts` (S3 CreateMultipartUpload), `presignPart` (UploadPart, query-signed for 10 minutes,
  with the part number and upload id signed), `listParts`, `completeParts` and `abortParts`. Keys are
  `video/{readId}`. **Lifecycle rules by prefix** (R2 applies prefix filters, and the earlier expiry
  wins; developers.cloudflare.com/r2/buckets/object-lifecycles/): `voice/` and `video/` deleted after
  one day, `frames/` after eight days (Q9's seven, plus a day), and incomplete multipart uploads
  aborted after one day; voice-input D1's bucket-wide rule becomes the `voice/` rule (U1).
  - `POST /api/org/[orgId]/products/[id]/video-reads` (`askId`, `mime`, `durationMs` ≤ 90,000, `bytes`
    ≤ 200 MB, `showToBuyers`; `lib/validation/schemas/video-read.schema.ts`, `.strict()`), `{ feature:
    AI_LISTING }`: counts and reserves (D8), creates the read and its multipart upload, and returns
    the id. A seen `askId` returns the same read. The route calls listing (D8), which counts and
    reserves, then content's `videoReadService.create(tx, …)`.
  - `POST …/video-reads/[readId]/parts` (part numbers) returns a signed link per part and the parts
    already received; the device sends parts of 8 MB in order, one at a time, with three tries each
    (R2 wants every part but the last the same size, which fixed parts meet).
    Reopening the app resumes from the parts received; an upload aborted by the lifecycle rule is
    started again for the same read, from the first part.
  - `POST …/video-reads/[readId]/uploaded` sums the parts received (`listParts`) before completing:
    past 200 MB the upload is aborted and the read ends `FAILED_FINAL` with `TOO_LARGE`, its
    reservation released; otherwise it completes the upload, moves to `QUEUED` and enqueues D4's job
    in the same transaction. The type is checked by the job's probe (D4.2), not here.
  - **Cancel** in D3 aborts the upload, deletes the read and releases its reservation (`DELETE
    …/video-reads/[readId]`, a compare-and-set on `WAITING_UPLOAD`, so a racing `uploaded` wins and
    Cancel then shows the read going on; after it, the read is already paid for and has no Cancel,
    ux.md D4). The money comes back; the product stays counted for today, since Cancel is the
    seller's choice, not a refusal (ai-listing-assist D12 frees only refused asks).

- **D4 — Reading it (R3–R5, R9, A3–A5, A8; Q3, Q11, Q15) — the job.** `content.video-read`
  (`shared/jobs/video-read.job.ts`, new; handler in `content/video/video.jobs.ts`, worker only,
  grouped by org, priority below voice's and above bulk's):
  1. **Claim with a lease**, as voice-input D4: `QUEUED` → `READING` with `claimedAt`, after waiting
     for D11's lock; a lease of 10 minutes — the Flex call's 3 minutes before its fallback
     (bulk-photo-drop D3), the standard call's deadline and the ffmpeg steps; a `DONE` read with
     `showToBuyers` and no `shownAssetId` is unfinished work and is claimed for D7 alone; any other
     state ends the job. The product is read through catalog's lookup; a product gone means the video
     is deleted, the reservation released and the read dropped (ux.md D4 Refused).
  2. **Fetch and check.** The object is downloaded to the worker's temporary folder (as the
     transcode job does), probed and checked against `VIDEO_LIMITS` again with `shared/ffmpeg.ts`'s
     probe and limit check (D11); a file ffmpeg cannot read, or of another type, ends `FAILED_FINAL`
     with `UNREADABLE` (ux.md D3 Terminal), its reservation released.
  3. **A reading copy.** ffmpeg makes a 480p MP4 at about 600 kbit/s with mono audio (under 7 MB for
     90 s), sent inline; with base64's third and the draft's photos the request stays under the 20 MB
     limit (aistudio.google.com/docs/video-understanding), so nothing is uploaded to the provider's
     file store. The lock is held around the ffmpeg steps only, never the model call.
  4. **The call.** Purpose `VIDEO_READ` (ai-listing-assist D1 named it), tier `FLEX` with
     bulk-photo-drop D3's fallback to the standard tier once, low media resolution. Inputs, as
     labelled data parts: the reading copy; the photos already on the draft (Q11), their ids kept in
     `photoIds`; the product's category if any. Subject `video:{readId}`, attempt `attempt`; the
     purpose declares its idempotency inputs as the read id and object key, since the reservation is
     made before the video exists (as voice-input D4), so a redelivery replays the settled row and Try
     again is a new attempt. The reply schema is `LISTING_SUGGEST`'s (ai-listing-assist D6, with its
     rules: only what is seen or heard, never price, stock, weight, brand or the type's questions —
     R4) plus `transcript` (voice-input's `text`, `language`, `heard` with `PARTIAL`, `numbers`), `seen`
     and `moments` (up to four, each a time within the video and a caption of what it shows). Parsed
     per field; a moment outside the video's length is dropped.
  5. **Contacts.** The suggestion's fields are stripped as every reply is; the transcript is marked,
     not stripped, under ADR-0089 decision 4's exception for a seller's own spoken words, which this
     part widens from voice notes to a video's words (ADR-0089 amended in U2).
  6. **Frames.** For each moment, ffmpeg cuts one frame from the **original** at that time, as JPEG
     with its longest side at most 2,000 pixels, to `frames/{readId}/{n}.jpg` in the private store. Frames are offered, never added (Q3).
  7. **Write** the transcript, numbers, frames, `seen`, `DONE` and `expiresAt`; then, with
     `showToBuyers`, D7's copy; then delete the private video. `seen: DARK` or `NOTHING_SHOWN` with `heard: NOTHING` → `DONE` with
     nothing to offer and its reasons (ux.md D5 Empty, A8); a passing failure or the final attempt
     (`finalAttempt`) → `FAILED_PASSING`; the object stays until the bucket's one-day rule, and Try
     again uploads the phone's copy again if it is gone (D8). The job does not ask the
     guard again: a feature switched off meanwhile lets it finish (ux.md D4 Refused; ai-listing-assist
     Q33).

- **D5 — What was found, on the screen (R4–R6, R9, A4–A6, A8; Q3, Q9).** `GET …/video-reads?latest`
  returns the product's latest read, its state, and once `DONE` its words, numbers, `seen`, `heard`,
  frame captions and a signed link of 5 minutes per frame (`presignDownload`'s pattern on the private
  store), or "expired" after `expiresAt`. The device polls it every 5 seconds while D4 is on screen
  and every 30 seconds otherwise while the product is open; ux.md D4's 15-minute Stale line is the
  device's. In the form, D5 sits on the Photos and video step; in the chat, it is a card rendered from
  this read, not a stored message — a departure from ux.md's "a message in the chat (C1)" in how it is
  kept, not in what the seller sees: content cannot write listing's chat, and the card sits in the
  message list where the message would. The words are shown in an
  editable box, and in the form the numbers as voice-input's heard-numbers rows (voice-input D6); in
  the chat the numbers wait for the numbers card (listing-chat C5).

- **D6 — Using it (R4, R6, R7, A4, A6; Q11, Q13, Q15) [CONTRACT].**
  `POST …/video-reads/[readId]/use` (ticked frame numbers in the order ticked, the words as corrected,
  the draft's seen version), core: a compare-and-set on `usedAt IS NULL`, so a second device gets
  "What we found was already used on another device" (ux.md D5 Refused). Then:
  - **Frames.** Each ticked frame is copied into the shop's media library through catalog's
    `server/catalog/media-import.service.ts` (which already hashes, dedupes and calls
    `recordServerUpload`; `media-asset.service.ts` is at its size pin), never at more than the
    product's photo limit; on a draft they are added to its gallery after the photos already there
    through `patchDraft`'s media change with the seen version; on a product on sale their asset ids
    are returned for the form to add, reaching buyers with Save changes (Q15).
  - **The suggestion, unchanged.** Nothing changed since the upload — the same photos as `photoIds`
    plus the ticked frames, no notes typed, and the words' hash equal to `wordsHash` — and `use`
    itself applies the read's own suggestion (`applySuggestion`, only empty fields,
    ai-listing-assist Q8) from its `Writing` row, with no call and no new ask, so a feature switched
    off after the read still lets the paid suggestion land (ux.md D4 Refused; ai-listing-assist Q33).
  - **The suggestion, changed.** Otherwise `use` returns "write again", and the device calls
    ai-listing-assist's suggest — `{ feature: AI_LISTING }`, its `.strict()` schema gaining an optional
    read id — which writes from the ticked frames, the photos and all the words, as an ask on the same
    product (programme Q31, ai-listing-assist D12). A photo the read saw that has been removed means
    `photosChanged` (ai-listing-assist Q34). On a product on sale nothing is applied
    (ai-listing-assist Q30).
  - **Clearing.** Using it clears `text`, `numbers` and the `Writing` row's stored transcript, as
    voice-input D6 clears a note's, leaving the suggestion's fields; frames are deleted from the
    private store once imported or at `expiresAt`.

- **D7 — Shown to buyers (R7, A7; Q2, Q12, Q15).** With `showToBuyers`, after the read the job copies
  the original into the shop's media library through catalog's new `mediaAssetService.importVideo`
  (catalog's `putObject`, a pending video asset, and today's `media.transcode` job,
  `server/catalog/video.job.ts`), records `shownAssetId` as a compare-and-set on `shownAssetId IS
  NULL` (a retry never imports twice), and deletes the private copy only after. The import goes
  through `server/catalog/media-import.service.ts` (`importVideo`, beside the image import). On a
  draft the job adds it to the gallery through `productRepository.setImages(…, "append")`, widened to
  take a video asset and to bump `version` — the one writer of `ProductMedia`, within the room
  listing-drafts U1 makes under `product.repository.ts`'s pin. A draft's autosave replaces the gallery
  under a version compare-and-set, so the bump is what keeps the video: the device's D5 poll returns
  the new version and gallery and the device adopts both before its next autosave, so the job's
  append never surfaces as another person's change. "Video is being prepared" shows until the
  transcode finishes, as today. On a product on sale the import waits in `shownAssetId` for D6's
  `use` and goes to the form (Q15); D9 never deletes a pending shown video. The shown video is not edited (Q12).
  Without `showToBuyers`, the video never reaches the media library: catalog has no path to the
  private store (A7).

- **D8 — Counts and money, in listing (R8, A9; Q14; programme Q4, Q29, Q31, Q38, Q41).** Listing owns
  the counts (ai-listing-assist D12) and calls content, never the reverse, so create and retry live in
  `listing/assist/video-ask.service.ts` (new), which opens the transaction, takes the shop's lock,
  refuses a second read in progress (D1), counts, reserves and then calls
  `videoReadService.create(tx, …)`. Create is one ai-listing-assist ask (its D12: the device's `askId`, the product as subject, counted as a new
  product unless the product already was today) and one reservation through its guard (its D9:
  `reserve` under `lockShop`, at the Flex worst case with the fallback, about ₹6.6), both before any
  upload (Q14). A seen `askId` is replayed before the lock. The microphone's rule applies to the link:
  D1 "Add a video instead" reads ai-listing-assist's usage and shows its Refused words when paused,
  off or past the day's 50 (A9), and photos still work. Try again (`POST …/video-reads/[readId]/retry`,
  allowed only on `FAILED_PASSING`, `{ feature: AI_LISTING }`) reserves again and raises `attempt`;
  it is not a new product nor one of the product's three asks, since the failed read gave nothing;
  if the private object is gone it starts a new multipart upload for the same read from the phone's
  copy (D2). Reservations never left: D9 releases those of reads still
  `WAITING_UPLOAD` after a day.

- **D9 — Deletion and the sweep (R7, A7; Q9; hld.md D12).** voice-input's daily purge becomes one
  `content.private-media-purge` for both (`JOBS_MAX_SCHEDULES` in `server/shared/jobs/jobs.config.ts`
  is four and four are taken; voice-input U2 raises it to five with its idle estimate). Video adds:
  delete the private video of reads `DONE` or `FAILED_FINAL` — never `FAILED_PASSING`, kept for Try
  again, nor one awaiting its shown copy — and frames past `expiresAt`; clear the words and the
  ledger's transcript of reads unused past `expiresAt` (ux.md D5 Stale); move a `READING` read whose
  lease ran out an hour ago to `FAILED_PASSING`; release and delete reads still `WAITING_UPLOAD` after
  a day; delete reads whose product no longer exists (through catalog's lookup), with their objects
  and reservations; and delete rows older than 30 days. The bucket's prefix rules (D3) catch anything
  it misses.

- **D10 — Drafts and the team (Q9; ux.md's note on S9).** listing-drafts' `DraftRowDTO` gains
  `videoRead`, read in `src/data-access-layer/` through content's
  `videoReadService.statesFor(productIds)`: `WAITING_UPLOAD`, `QUEUED` or `READING` → "Watching your
  video…" (from Use this video on, ux.md journey 7); `DONE`, unused and unexpired → "Video read —
  check what we found"; failed, used or expired → no line. The admin's product form has the same
  link; its twins of D3's, D5's, D6's and D8's routes under `/api/admin/products/[id]/video-reads/…`
  count against the product's shop as ai-listing-assist Q37 does, and since they skip the org guard
  the services check `aiListing` themselves (ai-listing-assist D16); ADR-0063's registry excludes
  `/api/admin` and `/api/org`.

- **D11 — ffmpeg, shared (ADR-0039).** The ffmpeg runner, its path (`FFMPEG_PATH`), the probe, the
  limit check and the per-process lock move from `server/catalog/video-transcode.ts` to
  `shared/ffmpeg.ts`, which catalog's transcoder and content's reader both use, so a reading copy and
  a transcode never run at once on one worker and content imports nothing of catalog's internals.
  `server/catalog/video.ts` (the limits and types) joins catalog's public surface.

- **D12 — The privacy notice (R10, A10).** ux.md D6's sentence joins ai-listing-assist's W8
  paragraph before release.

## Hazards
- **H1 — A private video reaches buyers or the media library.** Answered by D3 (the private store,
  random keys, signed links), D7 (only `showToBuyers` copies it, after the read) and D9.
- **H2 — A video or its words outlive their use.** Answered by D4.7 (deleted once read), D6's
  clearing, D9's sweep and the bucket's rules.
- **H3 — A spoken phone number reaches a listing.** Answered by D4.5: the suggestion is stripped; the
  marked words are model input to any later call, whose reply is stripped.
- **H4 — A read is paid twice or never settled.** Answered by D4's key and lease, D8's replay and
  Try-again rule, D9's release.
- **H5 — A frame becomes a photo unticked.** Answered by D6: only ticked frame numbers are imported.
- **H6 — The worker is overloaded.** Answered by D11's shared lock and D4's priority.
- **H7 — Data spent on a video that would be refused.** Answered by D2's checks on the phone and D8's
  count before upload.
- **H8 — A shown video lost, or erased by an autosave.** Answered by D4.1 (unfinished copy reclaimed),
  D7's compare-and-set and version bump, D9's exemption.
- **H9 — Two reads paid for one product at once.** Answered by D1's one-at-a-time rule under D8's
  lock.

## Packages
**mediabunny** (MPL-2.0 as its README states; zero dependencies; reads, converts and writes MP4 in
the browser on WebCodecs), for D2's compression, loaded only by the video sheet. U4 confirms the
licence from the package itself and the conversion on a real iPhone (WebCodecs' `VideoEncoder` is in
Safari from 16.4) before adding it; `docs/DEPENDENCIES.md` gains its row then. Alternatives: ffmpeg.wasm (about 30 MB to download on a phone, and slow without threads)
and Remotion's WebCodecs package (not open source, and moving to mediabunny). Where WebCodecs is
missing, the file as picked is sent (D2).

## UI approach
Screens, states and words are ux.md's (D1–D6). Rules: [src/components/CLAUDE.md](../../../../src/components/CLAUDE.md).
- **Per form factor (ADR-0050).** Phone first: D2 a full-screen sheet with the preview at the phone's
  width; D3 and D4 a line under the photo slots; D5 a full-width card in the chat or the panel on the
  form's Photos and video step, frames in a 2 × 2 grid. `md:` D2 a centred `FormDialog`, frames in one
  row of four. `lg:` the same, beside the preview when open; Record is hidden without a camera.
- **Rendering.** Client leaves inside the existing client form and chat; the Drafts row through the
  data-access layer.
- **Behaviour.** `components/listing/video/videoApiClient.ts` (new). Hooks: `useVideoPick` (checks and
  the preview), `useVideoShrink` (mediabunny, loaded on demand), `useVideoUpload` (parts, resume,
  Cancel), `useVideoRead` (polling and D5's data), `useUseVideo` (D6). The words and numbers reuse
  voice-input's box and `useHeardNumbers`; the suggestion reuses ai-listing-assist's `useSuggest`.
- **Surfaces.** `FormDialog`, the photo slots, `Badge`, toasts; checkboxes from the primitives. No new
  token. Words in `components/listing/video/video-copy.ts` (new) and the privacy copy.

## Gates touched
- `one-repository`: `VideoRead` → `video-read.repository.ts`; media assets through
  `media-import.service.ts`, product media through `productRepository.setImages` only.
- `module-boundaries`: content's surface gains `video/video-read.service`; catalog's gains `video`
  (limits and types); listing's assist calls content, never the reverse; no domain imports
  `content/private-media/`; `shared/ffmpeg.ts` is shared.
- `generation-vendor-boundary`: `VIDEO_READ` names no provider outside `writing/adapters/`.
- `feature-registry`: create and retry `{ feature: AI_LISTING }`; parts, uploaded, the reads, use and
  delete core, "Finishing a video already paid for"; `content.video-read` in `JOB_FEATURES` naming
  `ai_listing`, its `how` "Work already queued finishes; the video was paid for at create"; the purge
  is voice-input's, already classified core.
- `file-size`: `media-asset.service.ts` (27 KB pin) and `product.repository.ts` (53 KB pin) gain
  nothing beyond `setImages`' widening, inside the room listing-drafts U1 makes; the imports go in
  `media-import.service.ts`.
- `route-reachability` / `portal-boundary`: the routes and admin twins, with their callers.
- Copy scan (ADR-0067): every word in `video-copy.ts`.

## Data model
[MIGRATION] U1: `VideoRead` and its enums. Additive. No change to media tables.

## API / contract changes
[CONTRACT] `docs/contracts/content.md`: `VideoReadDTO`, the parts, uploaded, read, use and delete
bodies, purpose `VIDEO_READ` and its declarations, the private store's multipart.
`docs/contracts/catalog.md`: `importImage`, `importVideo`, `setImages` taking a video and bumping
`version`. `docs/contracts/listing.md`: the create and retry bodies, `DraftRowDTO.videoRead`, the
suggest body's read id.

## Test plan
Cross-referenced to docs/TESTING.md; each name carries its A id.
- **Unit:** the phone's checks — 2:00 or 300 MB refused before upload, 90.4 s reads 1:31 (A1); the
  data estimate (A2); reply parsing — moments outside the video dropped, `seen` and `heard` values, the
  suggestion's rules (A4, A8); the unchanged-since rule for reusing the read's suggestion (Q13).
- **Integration (disposable database, port, bucket and ffmpeg stubbed where named):** create counts
  one product and reserves, and refuses when paused or off (A9, Q14); a seen `askId` returns the same
  read; parts resume from those received and a lifecycle-aborted upload starts again (A2); uploaded
  refuses over 200 MB and releases (H7); a stubbed read lands `DONE` with four frames cut at the
  named times from a real short fixture video, and the private video is deleted (A6, A7); a
  redelivered job pays once and a job dying after its claim is taken over after the lease (H4); a
  dark, silent fixture ends with nothing to offer and its reasons (A8); a stubbed reply with a phone
  number in the transcript keeps it marked and the suggestion has none (A4, H3); use with two ticked
  frames adds exactly two photos after the existing ones, and a second use is refused (A6, H5);
  unchanged since upload applies the stored suggestion with no call, a corrected word writes again as
  the same product (Q13); on a product on sale nothing is applied and the frames' ids are returned
  (Q15); with `showToBuyers` the video becomes a media asset with a transcode job and joins a draft's
  gallery, and without it no media asset exists (A7); the feature switched off after `uploaded` still
  finishes (ux.md D4); the purge releases a stale reservation, clears unused words after seven days,
  drops reads of removed drafts and keeps a `FAILED_PASSING` video (D9); another shop's read reads as
  not found (H1); a second create while a read is in progress is refused (H9); Cancel releases the
  money and keeps the day's count, and loses to a racing `uploaded` (D3); Try again only on
  `FAILED_PASSING`, raising `attempt`, not a new ask, and starting a new upload when the object is
  gone (D8); a job failing after `DONE` but before the shown copy is reclaimed and imports once (H8);
  an autosave after the job's gallery append keeps the video once the device adopts the version
  (H8); the unchanged suggestion lands with the feature switched off (Q13, ux.md D4).
- **Component:** D1's link in the chat's photo sheet and the form's step, "Add a video too" with
  photos (A1); the sheet's states and the shown-to-buyers warning (A7); upload progress, offline
  pause and resume (A2); typing and moving between steps while reading (A3); D5's ticks, words and
  numbers (A5, A6); paused explanation (A9).
- **Live check (U2):** one 40-second Hinglish video turning a kurta round through the real model at
  Flex; tokens per second recorded in `docs/INTEGRATIONS.md`; A4's cotton and sizes.
- **Verified manually at 360px on Android's Chrome and iPhone's Safari, then 768px and 1280px:** every
  D1–D5 row; A10's notice.

## Delivery
Built last (programme Q1); it needs voice-input U4 (the private store, the words box, the purge),
listing-chat U6 and sale-preview U6.
1. **U1 — after voice-input U4. [MIGRATION] [CONTRACT]** The private store's multipart, prefixes and
   move, `VideoRead`, counting in listing, the create, parts, uploaded, read and delete routes and
   admin twins (D1, D3, D8, D10's routes). Files: `content/private-media/private-object-store.ts`
   (moved from voice-input's), `content/video/video-read.repository.ts`, `content/video/video-read.service.ts`,
   `content/video/video.types.ts`, `listing/assist/video-ask.service.ts`,
   `lib/validation/schemas/video-read.schema.ts` (all new), the voice files that import the store,
   `prisma/schema.prisma`, migration, routes under `src/app/api/org/[orgId]/products/[id]/video-reads/`
   and `src/app/api/admin/products/[id]/video-reads/`, `server/subscriptions/feature-registry.ts`,
   `tests/unit/module-boundaries.test.ts`, `docs/OPERATIONS.md` (the bucket's prefix rules),
   `docs/contracts/content.md`, `docs/contracts/listing.md`.
2. **U2 — after U1. [CONTRACT]** The read job: shared ffmpeg, the reading copy, `VIDEO_READ` at Flex
   with the fallback, frames, contacts marked, the shown copy's reclaim, the purge's video sweep,
   the live check, ADR-0089's exception widened (D4, D9, D11). Closes A4, A5, A8 server side. Files:
   `shared/ffmpeg.ts` (new), `server/catalog/video-transcode.ts`, `server/catalog/video.jobs.ts`,
   `tests/unit/video-transcode-job.test.ts`, `content/video/video.jobs.ts`,
   `shared/jobs/video-read.job.ts` (new), voice-input's purge job, `server/shared/jobs/jobs.registry.ts`,
   `server/shared/jobs/index.ts`, `content/writing/` (types, registry, prompts, reply),
   `server/subscriptions/feature-registry.ts`, `tests/unit/feature-registry.test.ts`,
   `docs/adr/0089-ai-text-goes-through-one-port.md`, `docs/INTEGRATIONS.md`.
3. **U3 — after U2. [CONTRACT]** Using it and showing it: frames into the library, the suggestion
   from the read, retry, the shown video and its gallery append, the Drafts row (D6–D8's retry, D10).
   Closes A6, A7, A9 server side. Files: `server/catalog/media-import.service.ts`,
   `server/catalog/product.repository.ts` (`setImages`), `listing/assist/video-ask.service.ts`,
   `listing/assist/assist.service.ts`, `lib/validation/schemas/assist.schema.ts`,
   `lib/validation/schemas/video-read.schema.ts` (use, retry), `content/video/video-read.service.ts`,
   the use and retry routes and their admin twins, the drafts read in `src/data-access-layer/` and
   `DraftRowDTO`, `tests/unit/file-size.test.ts`, `docs/contracts/catalog.md`, `docs/contracts/listing.md`.
4. **U4 — after U3.** The phone: D1's link, D2's sheet with checks and compression, D3's resumable
   upload with Cancel, D4's line and the Drafts row (D2, D3's device). Closes A1–A3, A9 on screen.
   Files: `components/listing/video/` (new: `VideoLink.tsx`, `VideoSheet.tsx`, `useVideoPick.ts`,
   `useVideoShrink.ts`, `useVideoUpload.ts`, `videoApiClient.ts`, `video-copy.ts`),
   `lib/offline/draft-store.ts`, the form's Photos and video step, listing-chat's `PhotoSheet.tsx`,
   the Drafts row, `package.json`, `docs/DEPENDENCIES.md`.
5. **U5 — after U4.** D5 in the form and the chat, its ticks, words and numbers, Write it for me from
   the read, adopting the job's gallery append, the admin form, the privacy sentence (D5, D6 and D7
   on screen, D12). Closes A4–A8, A10 on screen. Files: `components/listing/video/`
   (`WhatWeFound.tsx`, `useVideoRead.ts`, `useUseVideo.ts`), listing-chat's `ChatScreen.tsx`,
   `components/shared/forms/product/AssistPanel.tsx`, the draft autosave hook, the admin product form,
   the policies page copy.

## Open questions
None. Q6 is decided by the first check above.
