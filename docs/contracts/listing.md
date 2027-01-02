# Contracts — listing

- **Verified:** 2026-12-23
- **Covers:** `server/listing/*.types.ts`, `server/listing/bulk/*.types.ts`, `server/catalog/product-batch.types.ts`

The listing shapes that cross the browser/server boundary. Rules, the error envelope and pagination are in
[CONTRACTS.md](../CONTRACTS.md); read those first.

## Listing vocabulary

Since PR-243 `ProductFormInput` (`server/catalog/admin.product.types.ts`) accepts five more
fields, all optional: `kind`, `familyId`, `brandId`, `facts` and `measurements`. The answers are
**bare values** on the wire — `{ "colour": "black", "material": "nida-matte" }` — never the stored
shape, because an answer is persisted with the level that supplied it and a request that could
set that could claim a shop typed something it inherited.

Since BF-015, `kind`, `familyId` and `brandId` also accept `""` and read it as `null`: a picker's
"none" option ("On its own", "Not specified") submits the empty string, and `familyId` used to
refuse it with a `min(1)` error. Additive — every payload valid before is still valid and means
the same; `""` is never stored.

**`productType` is absent from the wire deliberately**, like `slug` and `thumbnail`. It is
resolved from the category tree when the product is saved and copied onto the row
([categories](../specs/listing-vocabulary/categories) D1b), so a payload cannot put a product under
a type its category does not use. `tests/unit/product-listing-payload.test.ts` holds that, and
holds the stored `{value, origin}` shape out of the inbound schema.

What the repository writes is a **different type**: `ProductPersistInput` is `ProductFormInput`
minus the two answer maps, plus `productType` and the same maps carrying origins. The two are
separate because they genuinely differ, and because forcing both through one is how a
server-owned field comes to look like something a request may set (Invariant 4).

`Category` gains `productType` on its admin DTO — a key validated against `ProductType`, not a
closed enum, since the types are rows an admin creates. The create and update envelopes are
**factories**: `categoryFormSchemaFor(keys)` is built by the form from the options it was handed
and by the route from the database, so what a shop is shown inline stays what the server enforces
([ADR-0013](../adr/0013-one-error-envelope-and-useserverform.md)).

New admin surface: `GET`/`POST /api/admin/product-types` and `PATCH`/`DELETE
/api/admin/product-types/:key`, speaking `ProductTypeRecord`
(`server/listing/product-type.types.ts`). `DELETE` **retires** rather than deletes and answers
`{ retired, usage: { categories, products } }` — the foreign keys refuse a delete while anything
names the type, and the counts are what make that a sentence somebody can act on.

Since PR-248 a product may belong to a **family** — what an abaya in four colours has in common.
`POST /api/org/[orgId]/families` takes `{ name, description?, categoryId }` and answers the row.
`productType` and `variantAxis` are absent from the payload deliberately: both are resolved from
the category when the family is made, so a request cannot group products by a fact their type
never asks about. The listing is read by the product form's page on the server, so there is no
`GET` ([ADR-0034](../adr/0034-render-on-the-server-by-default.md)).

`ProductStats` gains `familyCount` — how many families the available products belong to. Two
numbers rather than one, because twenty abayas in five colours is twenty families and a hundred
sellable things, and a figure that does not say which it counts is the ambiguous one
([variants](../specs/listing-vocabulary/variants) D6).

## What buyers will still ask

Since ai-listing-assist U3, `GET /api/org/[orgId]/products/[id]/questions` answers `ListingQuestionsDTO`
(`server/listing/listing-questions.types.ts`): `{ questions: ListingQuestion[], noType }`. It reads the
saved answers and calls no model, so it answers when suggestions are off; another shop's product is a 404.

A `ListingQuestion` is one card per fact or measure: `key`, `label` in the type's words, `answer` (a fact's
`ANSWER` kind, or `"measure"`), `unit` (a measure's), `options` (a choice's permitted answers for this shop),
`askedBy` (`store` first when Bhendi-Bazaar.Com requires it, then each enabled marketplace whose readiness
calls it compulsory) and `step` (`"details"`). Answered questions are absent. They come ranked — the store's
required first, then by how many marketplaces ask, then the type's order — and the device shows the first
three. With no type yet the list is empty and `noType` is true; the sale minimum's open items join it
once listing-drafts ships `saleMinimum` (ai-listing-assist decisions Q40). Every fact takes one answer, so
there is no `many` flag (Q41).

Since listing-chat U1 each `ListingQuestion` also carries `section` (`MINIMUM`, `REQUIRED`, `TYPE`, `MARKETPLACE`;
`QUESTION_SECTION`). The form's list holds `REQUIRED` and `MARKETPLACE` only; the chat's walk
(`listingQuestionsService.forChat`, `ChatQuestion = ListingQuestion | MinimumQuestion`) adds the sale minimum's open
items first, "What is it?" before the numbers, then the type's other facts.

## The conversation (listing-chat U1)

`server/listing/chat/` owns `ProductChat` (one per product, `productId` unique, deleted with the product),
`ChatMessage` (`authorKind` `SHOP`/`TEAM`/`CHAT`; `kind` `SHOP_TEXT`, `CHAT_SENTENCE`, `SAVED_SET`, `UNDONE_SET`,
`SUGGESTION`, `PUT_ON_SALE`; the shop's own `text` up to 2,000 characters, a `sentence` key, `facts` keys, `setKind`,
and a unique `setId`) and `ChatUndo` (one row per chat, the last saved set's previous values, written by U2). A message never stores an answer's value.
Migration `20261224090000_listing_chat` also adds `ProductMeasure.switchesToForm`, `switchesToChat`, `switchQuestions`.

- `GET /api/org/[orgId]/products/[id]/chat` is `{ core: FREE }` and answers `ChatDTO` (`chatId`, `language`, `product`,
  `messages` oldest first, `hasMore`, `questions`, `noType`, `ready`, `reading`); `product` carries `media` (the gallery in order,
  each `{ kind, ref, isThumbnail }`), `keyFeatures` and `weight` (kilograms or null) for the preview beside the chat (auto-listing); `?before=<id>` / `?after=<id>` answer
  `ChatPageDTO`. The chat is made on first opening (R11); another shop's product is a 404. `language` is `EN` while reading is paused.
- `POST /api/org/[orgId]/products/[id]/auto-scenes` is `IMAGE_ENHANCEMENT`, no body: two Improve with AI runs on the draft's cover
  (`product-only` face, a brief from the product type, name and key features). Answers `{ runs: EnhancementDto[] }`; any refusal
  (plan, credit, allowance, cap, no photo) answers `{ runs: [] }`, never an error the shop must act on.
- `POST …/chat/switch` is `{ core: FREE }`, strict body `{ to: "FORM" | "CHAT", question? }`: one atomic statement counts the
  switch and appends the open question key (at most 50 kept).
- `GET /api/admin/products/[id]/chat` is the team's twin, guarded as the admin product routes.
- `chatService.ensure` is the chat's upsert; `chatService.recordMessage` is called by other commands after they commit,
  is a no-op without a chat or for a seen `setId`, and never throws.

### Sets, undo and copy (listing-chat U2)

All `{ core: FREE }` (no model), under `/api/org/[orgId]/products/[id]/chat/`, each with an admin twin under `/api/admin/products/[id]/chat/`
(the twin's set and undo bodies add `reason`, and its messages are `authorKind: TEAM`).
- `POST sets` takes `ChatSetInput` (`chatSetSchema`, `.strict()`): `setId` (device uuid), `setKind` `ANSWERS` | `NUMBERS` | `COPY`, `seenVersion`,
  and per kind `answers` + `sources[key].askId` + `fields`, or `numbers` (`price`, `mrp` in rupees, `weightGrams`, `stock` rows with
  `seenQuantity`, `packQuantity`, `askId`, `confirmUnusual`), or `fromProductId` + optional `keys`. No origin, no paise. Answers `ChatSetResult`:
  `saved` (`version` to adopt, `facts` keys, `messageId`, `undoAvailable`, `replayed`) or `unusual` (`field`, `category`; nothing saved).
  A seen `setId` replays; one used by another chat is a 409.
- The server decides each answer's origin: `assistant` only when the `CHAT_READ` row stored under `chat:{productId}:{askId}` (this shop's, settled)
  holds that fact and answer (the pack fact from a read's `perSet` count); `copy` only for answers the server re-read on the source product in the
  same shop; otherwise `product`. `ORIGIN` gains `assistant` and `copy`; both are own origins (`isOwnOrigin`).
- `POST undo` takes `{ messageId, seenVersion }` and answers `ChatUndoResult`; refused with `CHAT_MESSAGE.UNDO_REFUSED` (409) unless the id is the
  one `ChatUndo` holds, the version is the one that set returned, and every stock row still holds what that set saved.
- `GET copy-preview?from=<id>` answers `CopyPreviewDTO` (keys only: `copies`, `replaces`, `lacks`, `sameCategory`); another shop's product is a 404.
- `PUT_ON_SALE` (naming the marks left unchecked) and `SUGGESTION` (naming the fields filled) lines are written after those commands commit.

### Reading a typed message (listing-chat U3)

`POST /api/org/[orgId]/products/[id]/chat/read` is `{ feature: AI_LISTING }` (no admin twin: the team taps answers). Body `chatReadSchema`, `.strict()`:
`{ askId, text (1 to 2,000), factKey? }`. Answers **`ChatReadResult`**: `{ askId, intent, language, fact?, answers?, field?, text?, features?, numbers?, perSet?, replayed }`,
`intent` one of `ANSWER` (fact key and label, permitted answers with labels), `FIELD` (`name`, `description` or `keyFeatures` with contacts stripped), `NUMBERS`
(`price`, `mrp`, `stock`, `weight` as numbers in rupees, count or as said, `perSet.count` for "₹500 for 3", never divided), `OFF_TOPIC`, `NONE`. A read saves nothing:
the confirmed set goes through `sets`, and its origin is decided from the stored read as above.
- The typed words are kept as a `SHOP_TEXT` message before the model is asked (so a limit or failure does not lose them); an off-topic read also writes the chat's `offTopic` sentence once.
- The chat's `language` is set to the read's language, if any. `GET chat` still reports English while reading is paused.
- Refusals use the assistant's: `429` with `details[0].message` one of `FEATURE_OFF` (the route guard), `SHOP_MONEY`, `LISTING_MONTH`, `CEILING`; a provider failure is `503`. A read never takes `SHOP_DAY` or `SHOP_MONTH`: it is not a product.
- An `askId` whose call failed (or is still running) answers `503` again: the device sends a fresh `askId` for each try. A replay of a read after its answer was saved labels the answers by their keys (the question has left the open list). A reused `askId` answers with the first read, whatever its text.
- The input is the open question (if a choice) first, then other choice questions, at most 20 questions and 40 answers each, and trimmed to 4,000 input tokens by dropping other questions from the end first.

## Asking for a suggestion

Since ai-listing-assist U5 (`server/listing/assist.types.ts`; the request is `suggestRequestSchema`, `src/lib/validation/schemas/assist.schema.ts`):

- `POST /api/org/[orgId]/products/[id]/suggest` takes `{ askId (uuid, one per tap), notes (at most 2,000 characters) }`, nothing else, and
  answers `SuggestionResultDTO`: `status` (`written`, `nothing_usable`, `unavailable`, `photo_refused`, `photos_changed`), `writingId`, `offers`
  (the whole reply), `applied` (the fields the server filled on a draft; empty on a product on sale), `dropped`, `contactStripped`, `onSale`,
  `photosUsed`, `askedOnProduct`, the first three `questions` and `questionsTotal`, `usage`, and `replayed`. The photos are the product's own,
  read on the server; the request names none. A seen `askId` answers from what was stored and counts and charges nothing. It is a paid-feature route (`ai_listing`).
- `GET /api/org/[orgId]/assist/usage` answers `AssistUsageDTO`: counted new products today and this month, the limits, what is left, `showCount`
  (at five or fewer), and `standing` (`{ reason, until }` when the next new product would be refused). No model is called.
- A refusal is the error envelope with `details: [{ path: "reason", message: <code> }]`: `SHOP_DAY`, `SHOP_MONTH`, `SHOP_MONEY`, `LISTING_MONTH`,
  `CEILING`, `FEATURE_OFF` (429) and, for a request that is not a limit, `NO_PHOTO` (422) or `ASK_NOT_THIS_PRODUCT` (409). The error
  text is the words the device shows.
- The team's twins: `POST /api/admin/products/[id]/suggest`, `GET /api/admin/products/[id]/questions` and `GET /api/admin/orgs/[id]/assist/usage`
  take the same shapes and count against the product's own shop.

## A video as one ask (video-input U1)

`listing/assist/video-ask.service.ts`. `POST /api/org/[orgId]/products/[id]/video-reads` (and its admin twin) is listing's: the body, the replies and the
refusals are content's (docs/contracts/content.md, "Video reads"). What listing adds is the count. In one transaction under the shop's lock it refuses a second
read in progress on the product, writes an `AssistAsk` row for the product (`subjectKey` `product:{id}`, the device's `askId`; a new product against the
day and month unless the product was already asked about, programme Q31) and calls content's `videoReadService.create(tx, …)`, which checks the money and
reserves. A refusal rolls all of it back and is recorded as any ask's is (`SHOP_DAY`, `SHOP_MONTH`, `SHOP_MONEY`, `LISTING_MONTH`, `CEILING`; `FEATURE_OFF`
is not recorded). The ask row is left without a `status`: a video's result is the read's own, never a suggestion's. Cancel keeps the count; Try again and Use are below (U3).

## Using a read video, trying again and the Drafts row (video-input U3)

`listing/assist/video-ask.service.ts`. Routes (org `withOrg`, and the team's twins under `/api/admin/products/[id]/video-reads/[readId]/…`, counted against the product's own shop):

- **`POST …/video-reads/[readId]/use`** (core: finishes what the read paid for, so a feature switched off after the read still lets it through) takes **`videoReadUseSchema`**:
  `{ frames: number[] (0 to 4, each once, in the order ticked), text: string | null (the words as corrected), notes: string }`, strict; it names no photo, asset or field. It is
  a compare-and-set on `usedAt IS NULL` (`409` `reason: ALREADY_USED`, "What we found was already used on another device."; `409` `NOT_READ`; `410` `EXPIRED` past the seven days), undone on any failure so
  it can be repeated. Then, in order: the ticked frames (`422` for a number the read does not list) are copied into the shop's library as photographs, at most as many as the
  product's gallery has room for (`framesLeftOut` counts the rest; the answer's `gallery` is the draft's `{ version, media }` as it now stands, null on a product on sale, for the device to adopt before its next autosave); on a **draft** they join its gallery after what is there, with the shown video if the read made one, never as
  the cover of a video, and the version moves; on a **product on sale** nothing is changed, the frames' assets and the shown video are returned for the form, which Saves them (Q15), and a
  `showToBuyers` read whose video is not yet copied is `409` `NOT_READ`. The suggestion follows Q13: nothing changed since the upload (the words' hash, no notes, the same photos
  the read saw) applies the read's **own stored suggestion** (`applySuggestion`, only empty fields, marked with the read's ledger row, which is filed under `product:{id}` so the marks'
  check passes) with **no call, no new ask, no new charge**; a product on sale is `offered` and nothing is applied; changed words, notes or an added photo is `write_again`;
  a photo the read saw that is gone is `photos_changed`. The read's words, hash and the ledger's transcript are cleared and every frame is deleted from the private store.
  Answers **`VideoUseDTO`** `{ readId, onSale, version, frames [{ assetId, ref }], framesLeftOut, shown, suggestion: { mode (applied, offered, write_again, photos_changed, none), writingId, offers, applied } }`.
- **`POST …/video-reads/[readId]/retry`** (feature `AI_LISTING`, body `{}`) is Try again, only on `FAILED_PASSING`: under the shop's lock it checks and reserves the money again and raises
  `attempt`, and is **not** a new product nor one of its asks (the failed read gave nothing); a second read in progress is `409`. With the private video still in the store the read is queued
  with its job; without it the read waits for an upload again and a new multipart upload begins for the same read. Answers a **`VideoUploadDTO`**. A refusal is a create's.
- **`POST …/suggest`** takes an optional **`readId`** (uuid) after a use that said `write_again`: the ask must still see every photo the used read saw, else `photos_changed` and nothing is
  charged (ai-listing-assist Q34); a read that is not this product's, or was never used, is `404`.
- **`DraftRowDTO.videoRead`** is `DraftRowFacts.videoRead`: `"watching"` for a newest read that is waiting for its upload (inside its day), queued or being read, `"ready"` for one that is `DONE`,
  unused and unexpired, otherwise `null` (no line). Read by `videoReadService.statesFor(productIds)` in `src/data-access-layer/admin/products.dal.ts`.

## The measure row (internal)

Since listing-drafts U9, `ProductMeasure` (`server/listing/product-measure.repository.ts`) holds what the AI listing
measures are read from. It has no HTTP surface and no foreign key to `Product`, so removing a draft keeps its row.
Catalog, a sheet and a marketplace settle write it through `productMeasureService` after their own commit, and a failed
write is logged, never a failed save. The write shapes are in `product-measure.types.ts`.

`ProductMeasure` is keyed by `productId`, with `orgId`, `madeAs` (`FORM`, `COPY`, `TEAM`, `CHAT`, `BULK`, `SPREADSHEET`,
`MARKETPLACE`, `BEFORE_DRAFTS`), `startedAt`, `qualifiedAt`, `putOnSaleAt`, `removedAt`, `activeSeconds`, `assistantWaitMs`,
the suggestion counters (`suggestionAsked`, `suggestionApplied`, `suggestedKept`, `suggestedEdited`, `suggestedCleared`, and `suggestionOutcomeAt`, when the last three were counted: once, at Put on sale or the first save of a product on sale that carries marks) and
the question share set at Put on sale (`questionsAsked`, `answeredByShop`, `answeredByCopy`, `answeredByAssistant`).
`CHAT` and `BULK` are written by later parts, which add their own columns. `madeAs` is also what the Drafts list reads for
the team label. `queries/ai-listing-measures.sql` reads it, read-only.

## The batch (bulk-photo-drop U1)

Since bulk-photo-drop U1, a shop has at most one open batch of photos on its way to products (`server/listing/bulk/`).
Open means not closed and not finished, and a partial unique index (`ListingBatch_one_open_per_org`) makes that a database
fact. Every route is under `/api/org/[orgId]/listing-batches/`, `{ core: FREE }` (except `sort`, AI listing, U2), parsed by
`src/lib/validation/schemas/listing-batch.schema.ts` (strict: an unknown field is refused). Another shop's batch is a 404.

- `POST /` answers `BatchStartDTO` `{ id, state, version, startedAt, created }`: 201 for a new batch, 200 with `created: false`
  for the one already open (two creates at once make one). An open batch that reports finished is finished first.
- `GET current?since={version}` answers `BatchCurrentDTO`: `{ batch: null }`, `{ unchanged: true, version }` (one statement)
  when `since` equals the batch's version, else `{ batch: ListingBatchDTO }`. `ListingBatchDTO` carries `state`, `version`,
  `photos` (`clientKey`, `state`, `assetId`, `ref`: the stored URL while the batch is uploading, sorting or grouped, null after), `sort` (the request and start times, `failedReason`, `attempts`), `rows`
  (`BatchRowDTO`: the `group`, its `product` as `BatchProductSummary` from catalog (`id`, `name`, `thumbnail`, `price` in paise or null, `version`, `onSale`, `missing`; optional `media`, `keyFeatures`, `weight`, read by the chat's preview), a `state` of `unmade`, `removed`, `onSale`,
  `waiting`, `writing`, `needs` or `ready`, and `missing`), `summary` counted from those rows, `finished` and
  `closeRequested`. A read never finishes a batch; the next command does.
- `POST [id]/photos` registers up to 50 files `{ clientKey, contentHash? }` before any bytes move; known keys are kept, so a
  resume is safe; more than 50 in all is a 400 on `photos`. `PATCH [id]/photos/[clientKey]` reports `UPLOADED` (with the
  shop's own ready photograph's `assetId`), `FAILED` or `WAITING`; only an `UPLOADING` batch takes either (409 otherwise).
- `POST [id]/close` answers `BatchCloseDTO` `{ state, closed, closeRequested }`: a batch not being made closes now; one being
  made records the request and the make job closes it (U3); an already closed batch answers success.
- Every command may carry `activeSeconds` (at most 900), summed into the batch.
- `batchService.batchOf(orgId, productIds)` answers `Map<productId, { batchId, startedAt, open }>` for the Drafts list's marker,
  composed in the data-access layer (U4); `batchService.line(orgId)` is B9's projection: `{ batchId, state, startedAt,
  toFinish, sortFailed }`. Catalog reads nothing of listing for either.

`ListingBatch`, `ListingBatchPhoto` and `ListingBatchGroup` are written only by `batch.repository.ts`, `ListingBatchAnswer` by `batch-answer.repository.ts`; reads are `batch.read.repository.ts`'s.
Groups are written by sorting (U2) and, once drafts are made (U3), carry their `productId`; answers are written only by `batch-answer.repository.ts` (U4).

**Sorting (bulk-photo-drop U2, D3, D4, D12).** Three routes join the batch's, bodies strict and carrying `activeSeconds`:
- `POST [id]/sort` is `{ feature: AI_LISTING }`: 202 `BatchVersionDTO` `{ state, version }` with the batch `SORTING` and the sort queued in the
  same transaction. From `UPLOADING` it needs every file settled (409 "still uploading") and one uploaded photo (409); from `GROUPED` it
  is "Try sorting again", only after a failed sort, only while no draft is made, at most once (`sortAttempts` is 2; 409 "tried
  twice"). A batch already `SORTING` answers success and queues nothing more.
- `POST [id]/sort-myself` is free and works with AI listing off: every uploaded photo in one group, batch `GROUPED`, from `UPLOADING` or
  `SORTING`; a batch already `GROUPED` is answered as it is. The device offers it after 30 minutes of `sort.requestedAt` (Q13).
- `PUT [id]/groups` `{ version, groups: [{ label (1-40), notSure, familyKey|null, colours { assetId: name }, photoAssetIds }] }` replaces
  the whole list and answers `{ state, version, groups: BatchGroupDTO[] }`. Only `GROUPED` and only before any draft is made (409
  otherwise); a `version` that moved is 409 "changed on another device". Refused with 400 on `groups`: a photo in two groups, a photo
  that is not the batch's, more than one Not sure group (an empty list is saved: every photo removed, B3's empty state, and Make drafts then refuses "no products to make"), more than 20 products (each colour of a family counts as one). A photo left in no
  group is out of the batch's groups, not out of the library.
- The sort ends in `GROUPED` with `sort.failedReason` null, or with every photo in one group and a reason: `SERVICE`, `UNUSABLE`,
  `EXHAUSTED` (the job's last attempt), `FEATURE_OFF`, or `PAUSED:<SPEND_REFUSAL>` (a limit; the device says "Sorting is paused").
  A photo the model leaves out goes to the Not sure group, never dropped (programme Q16).

`AssistAsk` (`server/listing/assist-ask.repository.ts`, no HTTP surface) holds one row per ask: the device's `askId`, the shop, `product:<id>`,
the attempt number, whether it counted as a new product, the `Writing` row it reserved (no foreign key), `refusedFor`, how it ended and the fields it filled.

**Making and suggesting (bulk-photo-drop U3, D5, D10).**
- `POST [id]/make` is `{ core: FREE }` (a shop without AI listing still gets its drafts): 202 `BatchVersionDTO` with the batch `MAKING` and `listing.bulk-make`
  queued in the same transaction; only from `GROUPED` (409 otherwise; 409 "no products to make" when every group is Not sure). Under the batch's lock the
  groups still without a product become the products to make, once: Not sure groups are dropped (their photos stay in the library) and a family of two
  or more colours becomes a group per colour, all sharing one `familyKey`. A second tap on a `MAKING` batch answers success. `ListingBatchGroup.familyId`
  (migration `20261222090000_batch_group_family`) is the `ProductFamily` the colours share, written with the first colour's draft.
- The make job takes each group without a `productId` in its own transaction: the draft, its family, the group's `productId` and the `listing.bulk-suggest`
  job commit together, so a redelivery skips it. When none is left the batch is `QUEUE`; a close asked meanwhile (`closeRequestedAt`) then closes it. The last
  attempt failing returns it to `GROUPED`, the groups already made keeping their drafts. Bulk jobs run at priority -10, grouped by shop.
- `POST [id]/groups/[groupId]/suggest` is `{ feature: AI_LISTING }`, body `{ askId (uuid), notes? }`, strict: "Try again" on a row, the form's ask on that
  product. Only a `FAILED` or `NONE` row (or a `WRITING` one older than 5 minutes) may be asked again, else 409; the answer is `{ suggestion, reason }`.
- A row's `suggestion` ends `DONE`, `FAILED` (we could not write it) or `NONE` with a `suggestionReason`: an `ASSIST_REFUSAL` code for a limit or the switch,
  `NO_PHOTO` or `REMOVED`. A limit ends the row and never stops the drafts being made.

**Cross-product answers (bulk-photo-drop U4, D7 to D9, D11).** `GET current` also carries `questionCards` (a question two or more products ask with the
same permitted answers; the device shows 3), `valueCards` (price, stock, weight two or more still lack) and `lastApply`; each row's `questions` are its own.
Every body is strict, a selection is at most 20 products each with the `seenVersion` the device read, and every product is its own draft save: one changed
elsewhere is refused (`changed`) and the rest still change. A product on sale is never written. A product id not in the batch refuses the request (400); another shop's batch is a 404.
- `POST [id]/answers` `{ mode: "apply", factKey, answer, products }` answers `{ answerId|null, applied, products: ProductOutcomeDTO[], version }`;
  `{ mode: "skip", factKey, productIds }` writes nothing to a product and answers `{ version }`. Free.
- `POST [id]/answers/[answerId]/undo` puts the batch's **last** apply back, once, per product against the version the apply returned (409 for an older or
  already undone one). Answers `{ answerId, undone, products, version }`.
- `POST [id]/answers/read` `{ factKey, text }` (AI_LISTING; `ANSWER_READ`, standard tier) answers `{ match: {key,label}|null }`; 429 when the shop's spend is
  paused, 503 when the read failed. Chips never call it.
- `POST [id]/values` `{ field: price|mrp|weight|stock, amount, products, confirmUnusual?, locationId? }`: price and MRP are rupees as typed. A price far outside the
  category's usual answers `{ status: "unusual", field, category }` and writes nothing until sent again with `confirmUnusual`. Stock needs a `locationId` when the
  shop has several. Never puts anything on sale.
- `POST [id]/put-on-sale` `{ products }` answers `{ onSale, missing, failed, products: SaleOutcomeDTO[], finished, state, version }`. It takes `channels` (marketplaces, default none; sale-preview D5): the route asks channels' `sellPlacesService.keepReady` for the products and hands `saleService.putOnSale` each product's own kept list, which it passes to catalog's `putOnSale` as `startListings`, so listing never imports channels. A product carries only the marketplaces that are READY for it; an onSale outcome gains `channels: { kept, dropped }`, and `channelsFailed: true` rides the answer when the marketplaces could not be read (no marketplace started, every sale stands).
- `GET [id]/put-on-sale/preview?ids=a,b` (1-20 ids, this batch's) answers channels' `BulkPlacesDTO` `{ products, marketplaces: [{ channel, label, ready, needs, unavailable, locked }] }`: B7's counts per connected marketplace; a read, no marketplace is called. `[CONTRACT]`.
- `batchService.batchOf` marks the Drafts list (R14); `queries/ai-listing-measures.sql` M4 reads the batch's active minutes, products made and on sale, and spend.

## Shopfront feeds, per product (sale-preview U1)

`server/listing/shopfront-feed.types.ts`: **`FeedPlace`** `{ channel, state, gap, outOfStock }` (`FEED_STATE`: `included`, `not_in_feed`, `off`, `locked`) and `FEED_GAP`
(`not_sold`, `no_photo`, `no_description`, `no_category`), read by channels' "Where it will sell". `shopfrontFeedService.placesFor(orgId, plan, subjects)` answers it from
the shop's setting and `feedGap`, the one rule `buildFeed` also asks, so the words the shop reads and what the feed does cannot differ. `channelReadinessService` gains
`unsavedSubject` and `forProductsOn(channels, subjects)`. `[CONTRACT]`.
