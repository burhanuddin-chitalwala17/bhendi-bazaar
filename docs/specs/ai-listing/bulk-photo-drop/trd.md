# TRD — bulk-photo-drop

- **Status:** Accepted — by the owner, 2026-12-14
- **Domain:** listing (the batch, its jobs, cross-product answers), catalog (drafts, photos, Put on sale), content (the writing port)
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-14
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [ux.md](ux.md) (signed off 2026-12-13;
  its "Changes after sign-off" await the owner), [../hld.md](../hld.md) D2, D4, D6, D7, D8, D9, D11,
  D13, D14, [../decisions.md](../decisions.md), [../listing-drafts/trd.md](../listing-drafts/trd.md),
  [../ai-listing-assist/trd.md](../ai-listing-assist/trd.md), ADR-0038, ADR-0053, ADR-0088, ADR-0089

> Technical approach and decisions. No code — references to existing code only, to justify a decision.
> New files are named without their top folder (`server/`, `src/`, `tests/`, `scripts/`), as they do
> not exist yet; existing files carry their full path. Builds on listing-drafts (drafts, `saleMinimum`,
> Put on sale, the offline store, the measure row) and ai-listing-assist (the writing port, the
> guard, `AssistAsk`, `ListingQuestion`), and is built after both (programme Q1).

## Approach
A batch is listing's aggregate (hld.md D11): its photos, its proposed groups, its state, its active
seconds, and per group the draft it made. Photos are shrunk on the phone and uploaded one by one
through today's media upload by a provider that outlives the batch screen, each registered on the
batch first so the upload resumes. Sorting is one worker job over all the photos at the Flex tier
(Q4, Q5), claimed in a short transaction and written back in another, never holding one across the
call; making drafts is one transaction per group that records the group's product id, so a
redelivered job finds it done; each draft's suggestion is its own worker job, counted like one
product's ask and replayed, not repaid, on redelivery. The queue is checked cheaply and read in full
only when it changed. Cross-product questions are listing's `ListingQuestion`s grouped by fact; an
answer is applied product by product through the draft's own compare-and-set save, recorded so it
can be undone. Putting a selection on sale calls listing-drafts' Put on sale once per product and
reports each outcome (Q16).

## Prior art
- **Google Photos / Apple Photos "group similar"** and **Shopify's bulk product import from media**:
  automatic grouping offered for the person to correct before anything is made. Followed: nothing
  is made until "Make drafts" (R4).
- **Our own bulk-publish** (`BulkRun` / `BulkRunItem`, docs history of bulk-publish's TRD) and
  **bulk-catalog-upload**: a run with per-item rows, re-runnable, each item's outcome its own.
  Followed for groups (D1) and for the selection's Put on sale (D9).
- **Resumable uploads** (tus, Google's resumable upload): an upload is registered before bytes move
  and resumed from what the server has. Followed at photo granularity, since our photos are small
  after resizing (D2), rather than chunking one file.
- **Undo as a recorded inverse** (Gmail's "Undo send", Linear's bulk-edit undo): the previous value
  of every changed row is stored with the action, and undo writes it back only where nothing changed
  since. Followed (D7), with the row's own version as the "nothing changed" test.
- **ETag / conditional GET**: a cheap "has it changed?" before a full read. Followed for the queue (D6).

## Technical decisions
- **D1 — The batch [MIGRATION] (hld.md D11; R13, R14, Q1, Q12).** Owned by listing,
  `listing/bulk/batch.repository.ts`:
  - `ListingBatch`: `id`, `orgId`, `state` (`UPLOADING`, `SORTING`, `GROUPED`, `MAKING`, `QUEUE`,
    `FINISHED`, `CLOSED`), `version` (bumped by every write to the batch or its children, jobs
    included), `startedAt`, `sortRequestedAt`, `sortStartedAt`, `sortAttempts`, `sortFailedReason`,
    `activeSeconds`, `photosPicked`, `closeRequestedAt`, `closedAt`. A partial unique index on
    `orgId` where `closedAt IS NULL AND state <> 'FINISHED'` makes one open batch per shop a database
    fact (Q1).
  - `ListingBatchPhoto`: `batchId`, `clientKey` (the device's id for the picked file, unique per
    batch), `position`, `contentHash`, `assetId` (null until uploaded), `state` (`WAITING`,
    `UPLOADED`, `FAILED`).
  - `ListingBatchGroup`: `id`, `batchId`, `position`, `label`, `notSure`, `familyKey`, `colour` per
    photo (a JSON map of asset id to colour name), `photoAssetIds` in order, `productId` (text, set in
    the transaction that makes the draft; no foreign key, so removing a draft leaves the batch's
    record), `suggestion` (`WAITING`, `WRITING`, `DONE`, `FAILED`, `NONE`), `suggestionReason`,
    `suggestAttempts`, `suggestionQueuedAt`, `suggestionStartedAt` (B2's waiting or running, B4's
    "Waiting · {age}" and "Still writing…").
  - `ListingBatchAnswer`: D7's record of each apply, and of each "Not sure" skip (`kind` `APPLY` or
    `SKIP`).

  Batches, groups, photos and answers cascade from `ListingBatch` (they carry no money; spend is in
  `Writing` keyed by the batch or product id). Closing keeps the drafts (R13). **Finishing is a
  command, never a read's side effect:** the queue read reports `finished` (every group's product on
  sale or removed) without writing; the next batch command — Put on sale (D9), close, or create —
  sets `FINISHED` in its own transaction. **Create** first finishes an open batch that reports
  finished, then inserts; a unique-index violation from a racing create returns the open batch (A11).
  **R14's batch marker** on the Drafts list is composed in the data-access layer
  (`src/data-access-layer/`), which reads the drafts from catalog and `batchOf(productIds)` from
  listing's public surface; catalog reads nothing of listing for it.

- **D2 — Picking and uploading (R1, R2, A2, A3).**
  - **On the device.** `useBatchUpload` (`components/listing/bulk/`) takes up to 50 files (the 51st
    onward are dropped with B1's message), skips non-images, reads each into a canvas and encodes a
    JPEG at a 1,600-pixel long edge, quality 0.8 (about 0.5 MB, so "30 photos · about 15 MB" is
    computed from the shrunk sizes), and stores the shrunk blobs in IndexedDB — a `batchPhotos`
    object store beside listing-drafts' draft store in the same database (`lib/offline/batch-store.ts`,
    new, beside listing-drafts' `lib/offline/draft-store.ts`), keyed by batch and `clientKey`, so an
    app closed at photo 12 resumes at 13 from the same device (A3). localStorage cannot hold 15–25 MB.
  - **It outlives the screen.** The uploading runs in `BatchUploadProvider`, mounted in the org
    portal's layout (`src/app/(org)/org/[orgId]/layout.tsx`), so leaving the batch screen for
    another page of the portal does not stop it (B1's "carry on if you leave this screen"); closing
    the app stops it, and reopening the portal resumes it from IndexedDB.
  - **On the server.** It registers all photos on the batch first (`POST …/photos`, one call), then
    uploads one at a time through today's `beginUpload` / `confirmUpload`
    (`server/catalog/media-asset.service.ts`, `mediaFilesApiClient`), sending each photo's
    `contentHash` so a crash between confirm and the batch's `PATCH` finds the asset by hash instead
    of uploading twice, with three retries and backoff per photo, and reports each `assetId` to the
    batch. Two identical photos in one batch return one `assetId`: both photos are `UPLOADED` with it,
    and grouping sees it once. Another device sees the batch read-only with "Uploading on your phone ·
    {i} of {n}" from the photo states. Photos land in the shop's library as every upload does
    (`MediaTag` `PRODUCT`; the closed set has no batch tag and this part adds none), so a closed
    batch's unused photos stay there (B8).

- **D3 — Sorting: one call over all the photos (Q4, Q5 — decided here).**
  - **The call.** Purpose `BULK_GROUP` on the writing port, tier `FLEX` (this part adds the tier and
    the Flex half of each price row to ai-listing-assist's registry), medium resolution (programme
    Q32): one call with every uploaded photo, numbered, and the platform's top-level categories as
    hints. One call rather than pieces, because grouping is a comparison across photos — pieces
    would need a second pass to merge colours split across them — and 50 photos at about 560 tokens
    each (≈28,000 tokens) is far inside the model's input. Worst case at 2027 Flex prices: about ₹3.
  - **The reply.** `groups` (photo numbers, a short label, an optional `familyKey` and a colour per
    photo) and `notSure` (photo numbers). Stripped and parsed per ai-listing-assist D6: every photo
    number must appear once; a missing or out-of-range number goes to Not sure (programme Q16: never
    dropped), a duplicate stays in its first group, a label over 40 characters is cut. More than 20
    products (each colour of a family counting as one) is kept as returned and shown with B3's
    Refused line.
  - **Counted in money, not in products (Q17).** Its `Writing` row (subject: the batch id) counts
    against the shop's ₹750, listing's ₹5,000 and the ceiling; the shop's product counts are spent by
    the drafts' suggestions (D5), so a 9-product batch uses 9 of the day's 50, not 10.
  - **The job** `listing.bulk-sort` (spec `server/shared/jobs/` gains `bulk-sort.job.ts`, handler in
    `server/listing/listing.jobs.ts`, grouped by org, ADR-0038 D7) is enqueued in the transaction that
    moves the batch to `SORTING`. The handler never holds a transaction across the call: (1) a short
    transaction claims the batch — `SORTING`, `closedAt IS NULL`, sets `sortStartedAt` — or ends as a
    no-op; (2) the call, outside any transaction; (3) a short transaction writes the groups only if
    the batch is still `SORTING` and open, and moves it to `GROUPED`.
  - **Paying once.** The call's attempt is `sortAttempts`, which only "Try sorting again" raises, so a
    redelivered job builds the same idempotency key and replays the `DONE` row instead of paying again
    (ai-listing-assist D2). Flex fallback (Q4): a Flex call answered 429/503, or unanswered after 3
    minutes, is settled `UNKNOWN` and retried once at the standard tier, under its own key (the tier
    is part of the inputs hashed). The `UNKNOWN` Flex row keeps its worst case as its cost, so both
    count against the shop's ₹750; if the guard refuses the fallback, the batch takes the failure path
    below.
  - **Failing safe.** Guard refused, service failed, the reply unusable, or the job's final attempt
    exhausted (`finalAttempt`, `server/shared/jobs/jobs.types.ts`): every photo in one group,
    `sortFailedReason` set, batch `GROUPED` (R11, B2). "Try sorting again" is one more call, counted,
    allowed once (`sortAttempts` ≤ 2). The worker down: the batch reads `SORTING` with the age of
    `sortRequestedAt` (waiting) or `sortStartedAt` (running); after 30 minutes the device offers
    "Sort them myself" (`POST …/sort-myself`, D12), which moves the batch to `GROUPED` with one group
    (Q13), and the job, if it ever runs, finds no `SORTING` batch to claim.

- **D4 — Checking the groups (R4, A4).** Group edits (move, join, split, remove, make a product from
  Not sure, "Not the same design") are a `PUT …/groups` of the whole group list with the batch's
  `version`, parsed by `lib/validation/schemas/listing-batch.schema.ts` (new): every photo of the
  batch in at most one group, at most 20 products, labels bounded. Edits are allowed only in `GROUPED`.

- **D5 — Making drafts (R5, hld.md D11).**
  - **The transaction.** "Make {n} drafts" moves the batch to `MAKING` and enqueues `listing.bulk-make`
    (grouped by org). The handler takes each group without a `productId` in its own transaction:
    for a family group, a `ProductFamily` through `product-family.repository.ts`'s `createIn`, then
    one draft per colour; otherwise one draft — each through catalog's `createDraftIn(tx, …)` with
    `madeAs: BULK`, its photos in order (the first as cover) through the transactional media write,
    and the colour as the family member's axis value — and writes the `productId` on the group in the
    same transaction, so a redelivered job skips it (ADR-0038 D4). In the same transaction it enqueues
    `listing.bulk-suggest` for that draft. Drafts appear in the queue as their transactions commit (A5).
  - **Loud, not quiet.** The make transaction writes `ProductFamily`, `ListingBatchGroup` and the job
    table, which listing-drafts' quiet scope refuses (its D9), so it runs outside the scope: at most 20
    transactions per batch, each clearing the product's cached reads as any creation does, held in
    the budget test ("making 20 drafts stays within 20 × 9 statements"). Catalog gains
    `createDraftIn(tx, orgId, fields, madeAs, editor)` and a `tx` form of the media write on its one
    repository; by listing-drafts D1's rule the unit that adds them moves a read of the same size out
    of `product.repository.ts`.
  - **Suggestions** reuse ai-listing-assist's `assist.service` core with purpose `BULK_SUGGEST` (the
    `LISTING_SUGGEST` reply schema and prompt, tier `FLEX`, with D3's fallback) and no request signal;
    each counts one product in `AssistAsk` exactly as a single ask does. Redelivery pays once: the
    attempt is the group's `suggestAttempts` and the ask's `askId` is `bulk:{groupId}:{attempt}`, so a
    redelivered job replays the ask (ai-listing-assist D12) instead of using up ask 2 of 3; D3's
    fallback is a second `Writing` row under the same `AssistAsk`. A guard refusal marks the group
    `NONE` with the reason and the drafts go on being made (R12, Q3, A10); a failure, or the job's
    final attempt exhausted, marks it `FAILED` ("Write it yourself · we couldn't", with Try again as a
    single ask on that product, `LISTING_SUGGEST`, in the request). An exhausted `bulk-make` returns
    the batch to `GROUPED` with B3's Retryable message; the groups already made keep their drafts.
    Applying uses `applySuggestion` (only empty fields), so a seller who opened the draft and typed
    first keeps their typing.
  - **The worker's other work.** Bulk job specs set a `priority` below every existing job, so
    `notify.send` and `payment.reconcile` never wait behind them; jobs grouped by org run two at a
    time per shop (`JOBS_GROUP_CONCURRENCY`). Expected times, against B2's "Usually a few minutes":
    sorting under a minute when Flex is quick and at most about 4 minutes with the fallback; twenty
    suggestions two at a time, usually 5–10 minutes, at worst about 30 when Flex is slow — B4 shows
    each row's own state, so the seller works on the rows already written.

- **D6 — The queue read (R6, hld.md D3, D7).** `GET /api/org/[orgId]/listing-batches/current?since={version}`
  answers in one statement "unchanged" when the batch's `version` equals `since`; otherwise it
  returns `ListingBatchDTO`: state, groups or rows, each row's product summary (listing-drafts'
  `DraftRowDTO` plus the group's suggestion state and its timestamps), the summary counts computed
  from the same rows (A5), whether it is `finished`, and the question cards (D7), with every row's
  answers read in one query, not one per product. The device checks every 5 seconds while the batch
  screen is visible and the batch is in `SORTING`, `MAKING` or has rows `WAITING`/`WRITING`, every 30
  seconds otherwise, never in the background, and always reads in full on returning to the screen
  (a draft edited in the form does not bump the batch). A seller-minute costs about 12 one-statement
  checks plus a full read per change, at most one per finished job; `tests/integration/db-ops-budget.test.ts`
  holds "an unchanged check is one statement" and "a full read of 20 rows stays within 8 statements"
  (U1, where the read is built).

- **D7 — Questions across products, and undo (R7, A6, A9, Q10).**
  - **Cards.** `listing/bulk/batch-questions.ts` takes each queue product's `ListingQuestion`s
    (ai-listing-assist D14) and makes a card for every fact asked of two or more products with the
    same permitted answers (same type), ordered as readiness ranks (Bhendi-Bazaar.Com's, then the
    type's, then marketplaces'), three shown. Each product's own questions show on its row (A9).
  - **Apply** (`POST …/answers`: fact, answer or answers, product ids each with its seen version)
    writes each product's answer through catalog's `patchDraft` (listing-drafts D11) with the
    product's facts merged with the new answer, one product per transaction, compare-and-set on the
    version: the answers function (`bb_write_answers`) rewrites a product's whole answer set and bumps
    no version, so only `patchDraft` makes the write a checked one. A product whose version moved, or
    that is now on sale, is refused ("Not applied to {name}"). Each write records in
    `ListingBatchAnswer` the product's previous answer with its origin and the version `patchDraft`
    returned, and the response returns each product's new version, which the device adopts so a B6
    price or B7 sale straight after does not fail as "changed on another device".
  - **Undo** (`POST …/answers/{id}/undo`) is `patchDraft` with the recorded version as the seen
    version and the previous answer and origin as the change, product by product; one refused
    because it changed since is reported (B5's "Undone for {j}"). Only the last apply of the batch can
    be undone, and only until the next apply or the seller leaves the queue (the device drops the
    offer).
  - **"Not sure"** writes nothing to the product and records a `SKIP` on the batch, so the card leaves
    the queue for those products while each product's own question stays open.
  - **"Other"** is read by a new writing purpose `ANSWER_READ` (standard tier, a seller waits; one
    short text in, one of the fact's permitted answers or none out, parsed against the closed set),
    counted in money and not as a product, on its own route (D12). listing-chat reads with its own `CHAT_READ`, which also reads numbers and
    fields (listing-chat D4), so `ANSWER_READ` stays bulk's.

- **D8 — Price, MRP, stock and weight for a selection (R8, A7, Q9, Q15).** The same card and sheet
  for all four; the device sends `POST …/values` with the field, the amount as typed, and each
  product with its seen version, only after the seller confirms B6's read-back. Price, MRP and weight
  go through catalog's `patchDraft` (paise from rupees as today), stock through catalog's stock
  command at the chosen location (`server/catalog/stock.service.ts`, compare-and-set, Invariant 6);
  each returns the product's new version for the device to adopt. **"Unusual for {category}"**
  (programme Q18): `listing/bulk/price-sense.ts` compares the amount with the 5th–95th percentile of
  on-sale prices in the category (when 20 or more exist) and asks to type it again below a third of
  the lower or above three times the upper; a category with fewer products asks only below ₹10 or
  above ₹1,00,000. Nothing is put on sale (A7).

- **D9 — Putting a selection on sale (R10 as amended, A8, Q14, Q16, Q18).** `POST …/put-on-sale` with
  the ticked product ids and each one's seen version. The server calls listing-drafts' `putOnSale`
  once per product, each in its own transaction, sequentially (at most 20), and returns per product
  `onSale`, `missing` (with its items) or `failed` (with the reason: changed elsewhere, error).
  The response gives B7's counts, and sets the batch `FINISHED` when nothing is left (D1). One
  product's failure never undoes another's sale (programme Q45). **Marketplaces (Q18):** this part
  puts the selection on sale on Bhendi-Bazaar.Com, with B7's interim words (ux.md, "Changes after
  sign-off"). Per-channel publish and B7's per-channel counts arrive with sale-preview, which
  extends this route and sheet (sale-preview Q15).

- **D10 — Closing and finishing (R13, B8).** `POST …/close` on a batch that is not `MAKING` sets
  `closedAt`; uploads still running stop (the provider drops its queue on the close response).
  On a `MAKING` batch it sets `closeRequestedAt`: the make job finishes every group — B8 Partial's
  promise that drafts still being made are finished first — then sets `closedAt`. Drafts made stay.
  Closing an already closed batch answers success (B8 Stale).

- **D11 — Measures (R15, A13; hld.md D14, spec M4).** `ListingBatch.activeSeconds` is summed from the
  device's `useActiveSeconds` count (listing-drafts D17), sent with every batch command and with the
  queue read's next command. M4's time is the batch's active seconds **plus** the active seconds of
  its products' forms opened from it (their measure rows), so time spent finishing a product counts as
  it does for listing-drafts' baseline. Products made and put on sale come from the groups'
  `productId`s joined to `ProductMeasure`; spend from `Writing` rows whose subject is the batch or
  one of its products. The saved query gains M4 (that time ÷ products put on sale from the batch,
  batches with none included) and bulk's share of M6.

- **D12 — Routes and registry (hld.md D13 as amended).** Under `/api/org/[orgId]/listing-batches/`:
  `POST /` (create or return the open one), `GET current`, `POST [id]/photos`,
  `PATCH [id]/photos/[clientKey]`, `POST [id]/sort`, `POST [id]/sort-myself`, `PUT [id]/groups`,
  `POST [id]/make`, `POST [id]/groups/[groupId]/suggest`, `POST [id]/answers`,
  `POST [id]/answers/read`, `POST [id]/answers/[answerId]/undo`, `POST [id]/values`,
  `POST [id]/put-on-sale`, `POST [id]/close`. The three that call a model — `sort`,
  `groups/…/suggest` and `answers/read` — are `{ feature: AI_LISTING }`; the rest are `{ core: FREE }`,
  so a shop without AI listing can still make drafts from photos, sort them itself and answer with
  chips (B1 Refused, hld.md D6, R12). With the feature off, the device offers "Sort them myself" in
  place of sorting. Each body is parsed by `listing-batch.schema.ts`.
  **Jobs** in `JOB_FEATURES` (`server/subscriptions/feature-registry.ts`), each with its `how`:
  `listing.bulk-sort` and `listing.bulk-suggest` name `ai_listing` — with the feature switched off
  after a job was queued, sorting ends as "Sort them myself" (one group) and a suggestion ends `NONE`
  with "AI listing is off"; `listing.bulk-make` is core ("Making drafts from a seller's photos is free").

- **D13 — Words and entry points (Q11, Q12).** `/org/[orgId]/products/photos` is a new server page
  that reads the open batch and hands its stage to a client leaf. The products header shows
  "Add a product" and "Add many products"; the spreadsheet link reads "Upload a spreadsheet" there,
  under B1's primary, and on the admin's shop page. Drafts and home show B9's line from the same
  `GET current` (a light projection: state, date, count to finish).

## Hazards
- **H1 — A photo is lost.** Answered by D2 (registered before upload, kept on the device until
  confirmed, deduped by hash), D3 (every number placed, missing ones to Not sure), D10 (unused photos
  stay in the library).
- **H2 — A redelivered job makes a draft twice, or pays twice.** Answered by D5 (product id written
  in the draft's own transaction) and D3, D5 (attempts fixed per request, not per delivery; asks
  replayed by `askId`).
- **H3 — Twenty parallel suggestions overspend.** Answered by ai-listing-assist D9's per-shop lock,
  and jobs grouped by org (ADR-0038 D7).
- **H4 — An answer applied across products overwrites one changed elsewhere.** Answered by D7: every
  apply and undo is `patchDraft`'s compare-and-set.
- **H5 — The queue read hammers the database.** Answered by D6's one-statement check and budget test.
- **H6 — A Flex call never comes back, or a job dies.** Answered by D3's three-minute fallback,
  settled `UNKNOWN`, and `finalAttempt` paths for all three jobs; no batch stays `SORTING` or
  `MAKING`, and no row stays "Writing…", for ever.
- **H7 — Bulk work starves payments and email.** Answered by D5's lower priority.

## Packages
None. Image shrinking uses the browser's canvas (`createImageBitmap`, `OffscreenCanvas` where
available, `<canvas>` otherwise); IndexedDB through the browser's own API, beside listing-drafts' store.

## UI approach
Screens, states and words are ux.md's (B1–B9), with its changes after sign-off. Rules:
[src/components/CLAUDE.md](../../../../src/components/CLAUDE.md).
- **Per form factor (ADR-0050).** Phone first: one column, sticky primary at the bottom; B3's
  photo moves by tap then **Move to…**, a pick from the batch's groups through `ResponsivePicker`
  (`src/components/shared/overlays/responsive-picker.tsx`), drag is extra; B5 cards above the rows;
  B6, B7, B8 bottom sheets that become centred dialogs from `md:` through `FormDialog`
  (`src/components/shared/overlays/form-dialog.tsx`). `md:` B1 grid of 4, B3 two columns, B4 a table.
  `lg:` B1 grid of 6 with drag-and-drop of files onto the page, B3 three columns with drag between
  them, B4 beside the opened product.
- **Rendering.** `products/photos/page.tsx` is a server component reading the open batch through the
  data-access layer; `BatchScreen` is the client leaf that switches stage. The Drafts tab and home
  read B9's projection on the server; the Drafts list's batch marker is composed there (D1).
- **Behaviour.** `components/listing/bulk/batchApiClient.ts` (new). Hooks, one job each:
  `useBatchUpload` (D2, the provider's queue), `useBatch` (the check, the read and its interval, D6),
  `useGroupEdits` (B3's local edits and their `PUT`), `useBatchAnswers` (apply and undo, adopting
  versions), `useSelectionValues` (B6), `useSelectionSale` (B7). **Back to batch** (R9, A12): the row
  link carries `?from=batch&row={productId}`; the form shows **Back to batch**, and the queue scrolls
  to that row.
- **Surfaces.** Existing primitives: `ResponsivePicker`, `FormDialog`, `ResourceList`, chips,
  `Badge`, toasts, the media grid tiles of `src/components/product/media-thumb.tsx`. The question card
  is a new composite `QuestionCard` (`components/listing/QuestionCard.tsx`), drawn here and reused by
  listing-chat, with an across-products mode. No new token. Words in
  `components/listing/bulk/bulk-copy.ts` (new) and `console-copy.ts`.

## Gates touched
- `one-repository`: `ListingBatch`, `ListingBatchPhoto`, `ListingBatchGroup`, `ListingBatchAnswer` →
  `batch.repository.ts`; drafts and their media through catalog's repository; families through
  `product-family.repository.ts`; stock through `stock.repository.ts` via `stock.service.ts`.
- `file-size`: `product.repository.ts` stays within its pin by listing-drafts D1's rule (D5).
- `feature-registry`: fifteen routes (D12); three jobs in `JOB_FEATURES` with their `how`.
- `route-reachability` / `portal-boundary`: each route's caller is `batchApiClient`; org guard.
- `overlay-surfaces`: none — `ResponsivePicker` and `FormDialog` are already allowed; the gate flags
  only a direct `SheetContent`.
- `file-cohesion`: the batch service reaches catalog, content and listing; reason recorded.
- `db-ops-budget`: D6's check and read, D5's making.
- Copy scan and `ROUTES`: the new page joins `server/shared/routes.ts`.

## Data model
[MIGRATION] U1: `ListingBatch`, `ListingBatchPhoto`, `ListingBatchGroup`, `ListingBatchAnswer`, the
`ListingBatchState`, `GroupSuggestion` and `BatchAnswerKind` enums, the partial unique index. Additive.

## API / contract changes
[CONTRACT] `docs/contracts/listing.md`: `ListingBatchDTO`, `BatchGroupDTO`, `BatchRowDTO`,
`BatchQuestionCardDTO`, `BatchAnswerResult` (with each product's new version), `SelectionSaleResult`,
`batchOf`, and the routes' bodies. [CONTRACT] `docs/contracts/catalog.md`: `createDraftIn` and the
transactional media write. `docs/contracts/content.md`: purposes `BULK_GROUP`, `BULK_SUGGEST`,
`ANSWER_READ`, and the `FLEX` tier.

## Test plan
Cross-referenced to docs/TESTING.md; each name carries its A id.
- **Unit:** grouping reply parse — missing, duplicate, out-of-range numbers, families, more than 20
  (A1, H1); price sense thresholds (A7); batch question grouping by fact and type (A6); 50-photo cap (A2).
- **Integration (disposable database, port stubbed):**
  - Batch: one open batch per shop, and two creates at once return one batch (A11); a finished
    batch is finished by the next command, never by a read (D1); a duplicate photo by hash gets one
    asset (D2).
  - Sorting: a stub reply makes 9 groups with two families (A1); sort failure → one group (A9);
    "Sort them myself" is free and works with the feature off (D12); a redelivered sort job pays once
    (H2); a hung Flex call falls back with two `Writing` rows and one batch outcome, and a refused
    fallback gives one group (D3); the final attempt exhausted → one group (H6).
  - Making: the make job twice → 9 drafts, not 18 (H2); making 20 drafts stays within its budget (D5);
    exhausted make → `GROUPED` (H6); close during `MAKING` finishes every group, then closes (D10).
  - Suggestions: 3 products left → 3 suggested, 6 `NONE` with reason (A10); a failed or exhausted
    suggestion leaves its draft, `FAILED` (A9, H6); a redelivered suggestion uses one ask, not two
    (H2); fallback: two `Writing` rows, one `AssistAsk` (D5).
  - Answers: apply to 4 then undo restores 4, and one changed since is reported (A6, H4); apply
    returns new versions, and a price straight after succeeds (D7); "Not sure" records a skip and
    writes nothing (D7); each product's own questions show (A9); chips work with the feature off and
    "Other" does not (D12).
  - Selection: price writes 3 drafts and puts none on sale (A7); put on sale 9 with 6 complete → 6, 3
    missing with items (A8); close keeps drafts; the Drafts list marks a batch's drafts (R14);
    measure query returns batch minutes with form minutes, made, on sale and spend (A13); queue
    check and read budgets (D6).
- **Component:** upload resumes from IndexedDB after a reload, and goes on after leaving the batch
  screen for another portal page (A3, R2); B3 moves before Make drafts (A4); summary counts equal row
  states (A5); Back to batch returns to the row (A12).
- **Evaluation, owner-judged (A1):** `assist-eval.ts` (ai-listing-assist U7) gains a grouping mode
  over the owner's 30-photo set of 9 products (two in three colours, one bag), run three times.
- **Verified manually at 360px, 768px, 1280px:** every B1–B9 state row; an upload over a throttled
  connection with the app closed at photo 12 (A3).

## Delivery
1. **U1 — after ai-listing-assist U7. [MIGRATION] [CONTRACT]** Batch tables, repository, state
   machine, one-open rule and create race, version check and full read with its budget, create /
   current / photos / close routes, the B9 projection, `batchOf` (D1, D6, D10, D12 in part). Files:
   `listing/bulk/batch.repository.ts`, `listing/bulk/batch.service.ts`, `listing/bulk/batch.types.ts`,
   `lib/validation/schemas/listing-batch.schema.ts` (all new), `prisma/schema.prisma`, migration,
   routes under `src/app/api/org/[orgId]/listing-batches/`, `server/subscriptions/feature-registry.ts`,
   `tests/integration/db-ops-budget.test.ts`, `tests/unit/module-boundaries.test.ts`, `docs/contracts/listing.md`.
2. **U2 — after U1. [CONTRACT]** Sorting: the Flex tier and its prices, `BULK_GROUP`, the sort job
   with claim, call and write, the fallback, sort-myself, group edits (D3, D4). Behaviour: the API
   sorts. Closes A1, A9's sorting half, A4 server side. Files: `listing/bulk/sort.ts` (new),
   `server/listing/listing.jobs.ts`, `server/shared/jobs/` (`bulk-sort.job.ts`, new),
   `content/writing/writing.types.ts`, `content/writing/registry.ts`, `content/writing/prompts.ts`,
   `content/writing/reply.ts`, `content/writing/adapters/gemini.ts`, the sort, sort-myself and groups
   routes, `lib/validation/schemas/listing-batch.schema.ts`, `server/subscriptions/feature-registry.ts`,
   `docs/contracts/content.md`.
3. **U3 — after U2. [CONTRACT]** Making drafts and suggestions: `createDraftIn` and the media `tx`
   write (with a read moved out, listing-drafts D1), the make and suggest jobs, `BULK_SUGGEST`,
   priorities, final attempts, closing during `MAKING` (D5, D10). Behaviour: the API makes and writes
   drafts. Closes A5, A9, A10 server side, H2. Files: `listing/bulk/make.ts` (new),
   `server/listing/listing.jobs.ts`, `server/shared/jobs/` (`bulk-make.job.ts`, `bulk-suggest.job.ts`,
   new), `listing/assist/assist.service.ts`, `server/catalog/product.repository.ts`,
   `catalog/product-lookup.repository.ts`, `server/catalog/product.service.ts`,
   `server/listing/product-family.repository.ts`, the make and suggest routes,
   `server/subscriptions/feature-registry.ts`, `docs/contracts/catalog.md`, `docs/contracts/content.md`.
4. **U4 — after U3.** Cross-product cards, apply and undo through `patchDraft`, skips, "Other"
   through `ANSWER_READ`, values for a selection and price sense, selection Put on sale, measures and
   the saved query's M4 (D7–D9, D11). Closes A6–A8, A13 server side, R14. Files:
   `listing/bulk/batch-questions.ts`, `listing/bulk/price-sense.ts` (new), `listing/bulk/batch.service.ts`,
   `server/catalog/stock.service.ts`, `content/writing/` purposes, the answers, values and put-on-sale
   routes, `server/subscriptions/feature-registry.ts`, `listing/product-measure.service.ts`,
   `queries/ai-listing-measures.sql`, `src/data-access-layer/` (the batch marker).
5. **U5 — after U4.** B1–B3 and the photos page: pick, shrink, the offline store, the upload
   provider, sorting, groups, the header words (D2, D4, D13). Closes A2–A4 on screen. Files:
   `app/(org)/org/[orgId]/products/photos/page.tsx` (new), `src/app/(org)/org/[orgId]/layout.tsx`,
   `lib/offline/batch-store.ts` (new), `components/listing/bulk/` (new: `BatchUploadProvider.tsx`,
   `BatchScreen.tsx`, `PickPhotos.tsx`, `Sorting.tsx`, `CheckGroups.tsx`, `useBatchUpload.ts`,
   `useBatch.ts`, `useGroupEdits.ts`, `batchApiClient.ts`, `bulk-copy.ts`),
   `src/components/product/console/ProductsView.tsx`, `console-copy.ts`, `server/shared/routes.ts`,
   the admin shop page's bulk link.
6. **U6 — after U5.** B4–B9: queue, `QuestionCard`, selection sheets with B7's interim words, close,
   the Drafts and home line, Back to batch (D6–D10 on screen). Closes A5–A8, A11, A12 on screen.
   Files: `components/listing/QuestionCard.tsx`, `components/listing/bulk/` (`Queue.tsx`,
   `SelectionValueSheet.tsx`, `SelectionSaleSheet.tsx`, `CloseBatchSheet.tsx`, `useBatchAnswers.ts`,
   `useSelectionValues.ts`, `useSelectionSale.ts`), `src/components/product/console/productsList/`,
   `src/components/org/home/`, `src/components/shared/forms/product/ProductStepsForm.tsx` (Back to batch).

## Open questions
None for design. Q5 is decided here (D3); the TRD adds Q17–Q20 to decisions.md. Q18's and Q19's
changes to the signed-off ux.md and spec.md wait on the owner's acceptance of this TRD.
