# TRD — ai-listing-assist

- **Status:** Accepted — by the owner, 2026-12-14
- **Domain:** content (the writing port, its ledger, the spend guard), listing (the assistant), catalog (applying a suggestion), subscriptions (the AI listing feature)
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-14
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [ux.md](ux.md) (signed off 2026-12-13),
  [../hld.md](../hld.md) D4–D7, D9, D10, D13, D14, [../decisions.md](../decisions.md), [../spike.md](../spike.md),
  [../listing-drafts/trd.md](../listing-drafts/trd.md), ADR-0020, ADR-0038, ADR-0053, ADR-0076,
  [ADR-0089 (Proposed)](../../../adr/0089-ai-text-goes-through-one-port.md)

> Technical approach and decisions. No code — references to existing code only, to justify a decision.
> New files are named without their top folder (`server/`, `src/`, `tests/`, `scripts/`), as they do
> not exist yet; existing files carry their full path. Builds on listing-drafts (the draft, its
> quiet scope, its measure row) and is built after it (programme Q1).

## Approach
A text sibling of the image port, on the same rules (hld.md D4; ADR-0089): `server/content/writing/`
speaks in purposes, one adapter per provider on plain `fetch`, models as registry entries with dated
prices, a ledger row reserved before every call and settled after, and fallback on availability
only. One spend guard in content answers every AI call, image enhancement's included (hld.md D6).
Listing owns the assistant: it counts products per shop, builds the request, applies the reply
through a catalog command that writes only empty fields of a draft, and returns the rest to the form
(hld.md D8, D10). One product's suggestion runs in the seller's request with a server deadline far
inside the tunnel's and inside the seller's own wait (Q19, Q20, hld.md D7). The questions beside it
come from readiness, never the model (hld.md D9), through a `ListingQuestion` service that the bulk
queue and the chat reuse.

## First checks (next-steps.md, Stage 2), 2026-12-13
- **Tunnel time limit (Q19).** Cloudflare's proxy read timeout is 125 seconds by default and only
  Enterprise can raise it (developers.cloudflare.com, "Error 524"); Cloudflare Tunnel traffic is
  proxied, so the same limit applies. The suggestion's server limits are 10 seconds for the call and
  11 seconds from the request's arrival to the last moment it may apply (D8), an order of magnitude
  inside it. Q19 is decided on this.
- **The Gemini key and text.** A Google AI Studio key belongs to a project, not a model, so the key
  in `IMAGE_GEN_GEMINI_API_KEY` (`docs/OPERATIONS.md`) can call the text models too; no key is
  present in this session, so U1 opens with one live call and records the request and reply shape in
  `docs/INTEGRATIONS.md`, as the image adapter's check did (D3 lists what it settles). The writing
  adapter reads its own variable (D3) so its spend can be separated by project if the owner wishes.
- **Prices (aistudio.google.com/docs/pricing, read 2026-12-13).** `gemini-3.8-flash`, paid tier,
  per million tokens: input (text, image, video and audio alike; no separate audio row) $0.75 until
  2026-12-31 and $1.50 from 2027-01-01; output including thinking $3.75, then $7.50. Batch and Flex
  are half of each. Flex is synchronous, best-effort, "1–15 min target" latency, in preview, with
  429/503 to retry. `gemini-3.5-flash-lite`: $0.30 in, $2.50 out. These are D4's dated price rules.
- **For the owner (R15).** The pricing page's "used to improve our products" column reads "Yes" for
  the Standard tier and "No" for Batch and Flex, as the review read it. Suggestions (Standard) and
  voice notes (Standard, voice-input Q15) depend on R15's confirmation that paid-tier data is not
  used for training; the owner checks Google's paid-service terms before release, as R15 already
  requires. Nothing in this TRD waits on it; the release does.

## Prior art
- **ADR-0076's image port** (`server/content/generation/`): followed rule for rule — purposes,
  registry, adapter contract test, ledger before the call, idempotency key, micro-dollars to paise at
  a stored day's rate (`pricing.ts`, `exchange-rate.ts`), `retriedAfterUnknown`. Departed from only
  where text differs: a token price rule instead of per-picture rules, a parsed reply stored on the
  row instead of output files, and no foreign key to a product (hld.md D4).
- **Structured output** (Gemini `responseJsonSchema`, OpenAI structured outputs): ask for a schema,
  then still parse — providers document that schema adherence is best-effort. Followed (D6).
- **Shopify Magic** writes a description from a title and features and asks the merchant to review
  it; nothing is published unseen. Followed (hld.md D10: a suggestion reaches buyers only through
  Put on sale or Save, and always marked on screen first, D8).
- **Prompt injection guidance** (OWASP LLM01): untrusted text delimited and labelled as data, the
  model's output validated against closed sets, never executed or rendered as HTML. Followed (D6).
- **Idempotency keys** (Stripe's `Idempotency-Key`): the client names the attempt once, the server
  replays a seen key without doing the work again. Followed for the ask (D12, Q36).
- **Spend caps** at Google (project spend caps) and OpenAI (usage limits) are monthly and coarse;
  ours must be per shop and per purpose, so they are ours (D9), with the provider's cap as a backstop
  the owner sets in the console.

## Technical decisions

### The writing port (content)
- **D1 — Purposes.** `writing.types.ts` declares the closed set `WRITING_PURPOSE`; this part adds
  `LISTING_SUGGEST`. Later parts add `BULK_GROUP`, `BULK_SUGGEST`, `ANSWER_READ`, `VOICE_TRANSCRIBE`,
  `VIDEO_READ` in their own units. Each purpose declares its tier (`STANDARD` here; `FLEX` arrives
  with the first purpose that uses it, bulk-photo-drop's), its reply schema (Zod, with the JSON
  schema sent to the model derived from it), its output cap (thinking included), and its media
  resolution. A caller passes a purpose, an org, an opaque subject key, an attempt number (numbered
  by server code, never taken from a request: D12), the inputs (text parts marked as seller data,
  image asset ids the server chose) and an abort signal; it never names a model or provider.
  `tests/unit/generation-vendor-boundary.test.ts` widens to `server/content/writing/`.

- **D2 — The ledger [MIGRATION].** A `Writing` table, written only by `writing.repository.ts`:
  `id`, `idempotencyKey` unique (subject, purpose, attempt, hash of the inputs — hld.md D4), `purpose`,
  `orgId`, `subjectKey` (text, **no foreign key**: ADR-0089 D3's reading of ADR-0020), `attempt`,
  `modelId`, `tier`, `promptVersion`, `state` (`RESERVED`, `DONE`, `PARTLY_DROPPED`, `DROPPED`,
  `REFUSED`, `FAILED`, `UNKNOWN`), `reservedPaise`, `costMicroUsd`, `costPaise`, `rateDay`,
  `inputTokens`, `outputTokens`, `thinkingTokens`, `reply` (the parsed, stripped reply as JSON),
  `droppedFields`, `contactStripped`, `latencyMs`, `error`, `createdAt`, `settledAt`. Indexes
  `(orgId, createdAt)`, `(purpose, createdAt)`, `(createdAt)`. A row is `RESERVED` before the call
  with the call's worst-case cost (D4); settling sets `costPaise` from the usage the reply reports.
  A call we stopped waiting for is `UNKNOWN` and its cost stays the reservation (as
  `Generation.retriedAfterUnknown`). A row found `DONE` for the same key replays its stored reply
  without a call; a deliberate second ask has a new attempt number, so a new row.

- **D3 — The Gemini text adapter.** `writing/adapters/gemini.ts`, plain `fetch` to
  `generativelanguage.googleapis.com` `models/{model}:generateContent`, key from
  `WRITING_GEMINI_API_KEY` (falling back to `IMAGE_GEN_GEMINI_API_KEY` when unset, so one key serves
  both until the owner separates them). It sends: the prompt and the seller's data as separate text
  parts; images inline at medium media resolution (programme Q32, Q15); `responseMimeType:
  application/json` with the purpose's JSON schema; `maxOutputTokens` of 3,072, covering thinking
  and answer together; thinking at the model's lowest setting. It reads `usageMetadata` for D4's
  cost, maps 429/503/timeouts to *unavailable* (try the next model), a prompt block
  (`promptFeedback.blockReason`) or `finishReason` `SAFETY` / `PROHIBITED_CONTENT` to *refused*
  (stop, ADR-0076 D4), and `finishReason: MAX_TOKENS` or anything unparseable to *bad output*. A
  settled cost above the reservation logs an error, so a wrong worst case is seen.
  **Settled by U1's live call and recorded in `docs/INTEGRATIONS.md` before the adapter is
  written:** the lowest thinking level's name (`minimal` or `low`) and whether `maxOutputTokens`
  counts thinking (if not, a thinking budget caps it); where the media resolution goes (generation
  config or per part, and which API version) and its token count at medium (560 assumed); which
  keywords `responseJsonSchema` accepts from Zod's `toJSONSchema` output (`$schema`,
  `additionalProperties`); the usage field names (`promptTokenCount`, `candidatesTokenCount`,
  `thoughtsTokenCount`); the model id and its prices. It passes `writing-adapter-contract.test.ts`,
  the text twin of `tests/unit/generation-adapter-contract.test.ts`. Photos are read through
  `mediaAssetService.readImageForModel` (catalog's public surface), which already returns the
  1,200-pixel copy; billing follows the media resolution, not the pixels.

- **D4 — Models and prices are data.** `writing/registry.ts` holds `gemini-3.8-flash` (and
  `gemini-3.5-flash-lite` as an availability fallback, off by default) with a `perToken` price rule
  carrying dated rows: from 2026-12-01 $0.75 / $3.75, from 2027-01-01 $1.50 / $7.50 per million,
  each with its source and the date read (the Flex half is added with the first Flex purpose). A
  row's `from` is the instant Google names, stored in UTC; `writing/pricing.ts` prices a call in
  micro-dollars from the rule in force at the call's start, and converts with `microUsdToPaise`
  (`server/content/generation/pricing.ts`) at the stored day's rate
  (`server/content/generation/exchange-rate.ts`), both reused, not copied. The rate is fetched before
  any transaction opens (it may go to the network); with no rate the ask is refused as unavailable
  (`NO_RATE`) and nothing is charged.
  The **worst case reserved** for `LISTING_SUGGEST`: input = prompt tokens (measured from the
  prompt version and the category list, D7) + photos × 560 + notes at 2,000 characters × 1 token per
  character (a ceiling for Indian scripts), about 10,600 tokens with ten photos; output = 3,072
  tokens, thinking included. At 2027 Flash prices that is about $0.039, about ₹3.3 a call, inside
  the spike's range. Which model runs for a purpose is read from content's settings module (D10),
  Flash today (programme Q7).

- **D5 — The contact stripper.** `writing/contact-stripper.ts`, pure, run on every free-text field
  of every reply before it is parsed (D6), owned by content (hld.md D5). It removes: phone numbers
  of 8–13 digits with separators, in ASCII, Devanagari (०–९), Gujarati (૦–૯) and Arabic-Indic
  (٠–٩, ۰–۹) digits, mixed; numbers spelled out in English or Hindi words where seven or more digit
  words run together ("nine eight seven …", "नौ आठ …"); email addresses; UPI ids (`name@bank`
  handles, including `@ok…`, `@ybl`, `@paytm`); `@handles` and social names followed by a handle
  ("insta", "IG", "FB", "wa.me", "WhatsApp" with a number); and URLs or bare domains. It reports
  whether it removed anything (W3's line, Q25). A table-driven unit test holds every example the
  spec and programme Q35 name, mutation-tested.

- **D6 — Replies are stripped, then parsed, never repaired (hld.md D5).** The reply schema for
  `LISTING_SUGGEST`: `name` (string), `description` (string), `keyFeatures` (array of strings),
  `categoryId` (string). Each free-text field is first stripped by D5, then parsed, so a name that
  was only a phone number is empty and dropped rather than stored short; the stripped reply is what
  is stored. Parsing is per field, against the product save's own limits, which move from
  `src/lib/validation/schemas/product.schema.ts` into a neutral server module,
  `catalog/product-text-limits.ts` (catalog's public surface), imported by both the schema and the
  parser — server code may not import a value from `src/` (`tests/unit/module-boundaries.test.ts`):
  name and description lengths, at most five key features each within its limit, and the category
  against the platform's live leaf categories. A field that fails is dropped and named in
  `droppedFields`; any field not in the schema is ignored. All fail → `DROPPED` (W3 Empty); some
  fail → `PARTLY_DROPPED` (W3 Partial). Text is stored and rendered as text, never HTML.

- **D7 — The prompt.** `writing/prompts.ts` holds `LISTING_SUGGEST` v1, never edited once a row
  records it (as `generation/prompts.ts`). It states R3's rules (only what the photos show or the
  seller wrote; plain English; short sentences; no idioms, sales talk or claims; never price, MRP,
  stock, weight, brand, barcode, SKU), programme Q3's language rule (notes may be in English, Hindi,
  Gujarati, Urdu or Hinglish; the listing is English), and the closed category list as `id: path`
  lines for the platform's leaf categories. The seller's notes go in a delimited part labelled as
  the seller's data, never instructions (programme Q35). A unit test pins that the notes never
  appear outside that part, and that the prompt with the full category list stays under its measured
  token budget.

### The guard and the switches
- **D8 — In the request, inside every limit (hld.md D7; Q19, Q20, Q29).** The route notes the
  instant the request arrived and passes `request.signal`; the port's call uses `AbortSignal.any` of
  that and a 10-second timeout. Applying is a separate transaction that runs only if the signal is
  not aborted and no more than 11 seconds have passed since arrival, both checked inside it, so with
  a phone's latency the server has stopped applying before the device's 15-second timer (Q20,
  counted from the tap) gives up. A timed-out or abandoned call settles as `UNKNOWN` and counts
  (Q29). Should anything still have applied, it is never out of view: on its own timeout the device
  re-reads the draft and shows the server's `suggestionMarks` as marked (W3), so nothing reaches W5
  or Put on sale unseen. Whether `request.signal` fires when a client disconnects through
  cloudflared on Next 16 is checked at build by an integration test that drops the connection
  mid-call; the 11-second deadline holds even if it does not.

- **D9 — One spend guard, in content (hld.md D6; ADR-0089 D5).** `writing/spend-guard.ts` exposes
  `lockShop(tx, orgId)` (`pg_advisory_xact_lock` on a hash of the org id, the one place this key is
  made), `assertWithin(tx, { orgId, kind, worstPaise, now })`, and `reserve(tx, …)`, which asserts
  and inserts the `RESERVED` row. Under the lock it refuses, in this order, with a typed reason:
  platform switch off (`PLATFORM_OFF`); the shop's own ₹750 (`SHOP_MONEY`: this shop's `Writing`
  cost this IST month); listing's ₹5,000 (`LISTING_MONTH`: every shop's `Writing` this IST month);
  the ₹10,000 ceiling (`CEILING`: `Writing` plus image enhancement's `Enhancement` cost this IST
  month). Each sum counts a call once: `Writing` as `COALESCE(costPaise, reservedPaise)`, never
  both; `Enhancement` as its recorded cost. Across shops nothing is locked, so the overshoot is at
  most one reserved call per shop (hld.md D6). IST windows come from `shared/ist-windows.ts` (new;
  day and month in Asia/Kolkata, used by content and listing, which is why it is shared). A refusal
  rolls its transaction back, so it is recorded after the rollback, in a statement of its own, as an
  `AssistAsk` row with `refusedFor` set (D12), so M9's "shops at each limit" is readable.

- **D10 — Settings (programme Q46).** `content/ai-settings.ts` and `listing/assist-settings.ts`:
  each a declared list of settings with name, type, bounds and a coded default, read from the
  environment variable of the same name when set, validated at startup by Zod, never from a request.
  Content: `AI_LISTING_ENABLED` (platform off switch, default on), `WRITING_MODEL_<PURPOSE>`
  (default `gemini-3.8-flash`), `LISTING_MONTHLY_PAISE` 500000, `IMAGE_MONTHLY_PAISE` 500000,
  `AI_CEILING_PAISE` 1000000, `SHOP_MONTHLY_PAISE` 75000. Listing: `SHOP_DAILY_PRODUCTS` 50,
  `SHOP_MONTHLY_PRODUCTS` 150, `ASKS_PER_PRODUCT` 3, `NOTES_MAX_CHARS` 2000. When the platform
  configuration lands (programme Q8) it becomes a source behind these modules; no caller changes.
  Image enhancement's daily cap stays where it is, in the `EnhancementSettings` table the admin
  edits; its new monthly limit and the ceiling come from `content/ai-settings.ts`. Image limits so
  have two sources until programme Q8 joins them, which `docs/OPERATIONS.md`'s environment table
  says beside each new variable.

- **D11 — The AI listing feature (programme Q41, Q5; R13, A15) [CONTRACT] [MIGRATION].**
  `FEATURE.AI_LISTING = "ai_listing"` in `server/subscriptions/feature-access.types.ts`;
  `FeatureAccessDTO` gains `aiListing`; `FEATURE_LABEL`, `ALL_ON` and `ACCESS_KEY` gain it. New
  shops get it through `grantAllToNewShop` (which grants every `FEATURES` entry). A data migration
  inserts an enabled `OrgFeature` row for every existing org, `ON CONFLICT DO NOTHING`. Routes that
  call the writing port are classified `{ feature: AI_LISTING }` in `ORG_ROUTE_FEATURES` (hld.md D13),
  so `withOrg` refuses them for a shop with the switch off; the client maps that refusal to "Write
  it for me isn't available right now." rather than the plan sheet (Q27). The admin's Plan tab
  (`admin-org-plan`, `plan-switch-row`) shows the fourth row from `FEATURE_LABEL` and its
  description; its lead changes per W6.

- **D12 — Product counts and replay, in listing (programme Q4, Q29, Q31; R10, Q32, Q36) [MIGRATION].**
  An `AssistAsk` table owned by listing (`assist-ask.repository.ts`): `id`, `askId` (unique, sent by
  the device once per tap, Q36), `orgId`, `subjectKey`, `attempt`, `askedAt`, `countedAsNew`
  boolean, `writingId` (text, no foreign key), `refusedFor` (null or the guard's reason).
  - **Replay first.** Before the lock and before any count, a request whose `askId` exists returns
    that ask's result (the `Writing` row's stored reply if settled, its state otherwise) and is
    neither counted nor charged.
  - **Otherwise**, in one transaction with D9, under the same lock: `attempt` is the subject's count
    of unrefused asks plus one, which is what makes D2's idempotency key; an ask counts as new unless
    the subject has fewer than three unrefused asks since its last counted one (Q31; refused asks
    never count towards the three). A new ask is refused at 50 counted today or 150 counted this
    month (IST), with its reason (`SHOP_DAY`, `SHOP_MONTH`); asks two and three on a counted product
    pass the counts (Q32) but still meet D9's money limits. The usage line (W1) reads the smaller of
    what is left. Since content's guard and listing's counts share one lock and one transaction,
    listing opens the transaction, calls `contentWriting.lockShop(tx, orgId)` once (content owns the
    key) and then both checks.

- **D13 — Image enhancement's new limits (programme Q30, Q36; R17, A17; Q38).**
  `enhancementService.assertMayRun` (`server/content/enhancement.service.ts`) keeps today's three
  refusals where they are. The two new ones — the platform's enhancement cost this IST month at
  `IMAGE_MONTHLY_PAISE`, and D9's ceiling — are asked inside enhancement's insert transaction, after
  `lockShop` and through `assertWithin`, so an image call and a text call for one shop cannot pass
  the ceiling together (ADR-0089 D5). Both throw a `DomainError` with "Enhancement is paused until 1
  {month}: the platform's monthly limit is reached."; its usage read (`usage`) returns a
  `pausedUntil` so the dialog's usage line says it before a tap (W7). The daily cap and per-shop
  allowance keep their UTC windows (Q38, programme Q36). The image-enhancement spec's text is updated
  in the same unit (decisions.md, "Changes to shipped behaviour").

### The assistant (listing) and applying (catalog)
- **D14 — The questions (hld.md D9; R7, Q17) [CONTRACT].** `listing/listing-questions.service.ts`
  returns `ListingQuestion[]` for a product: Bhendi-Bazaar.Com's from the type's required measures
  through `filterQuestions` (`server/listing/form-channels.ts`), and each connected marketplace's
  through `channelReadinessService`'s unsaved-input path (`forUnsaved`,
  `server/listing/channel-readiness.service.ts`). `filterQuestions` neither ranks nor drops answered
  questions, so the service does both: it removes every question whose fact is answered, merges the
  lists by fact (one card per fact, naming every place that asks), and orders them —
  Bhendi-Bazaar.Com's required first, then by how many connected marketplaces ask, then the type's
  fact order. Each carries the fact, its label in the type's words, its permitted answers, single or
  many, and the form step it lives on. With no category, it returns the minimum's open items
  (listing-drafts' `saleMinimum`). The DTO goes in `docs/contracts/listing.md`; bulk and chat render
  it with one card later. Route: `GET /api/org/[orgId]/products/[id]/questions` (`{ core: FREE }`:
  it calls no model, and works when suggestions are off). On a product on sale the GET reads saved
  answers only, so the device drops a card itself when its answer is entered (W4's "answering one
  removes it") and re-reads after Save.

- **D15 — Field marks and applying (hld.md D10; R5, R6, R16, A3–A5) [MIGRATION].**
  `Product.suggestionMarks` (`jsonb`, default `{}`) maps each marked field — a closed set, `name`,
  `description`, `keyFeatures`, `categoryId`, declared once in catalog — to the `Writing` id whose
  value it holds.
  - **Applying.** Catalog's repository gains `applySuggestion(id, orgId, writingId, fields)`, reached
    by listing through catalog's surface (`server/catalog/product.service.ts`, which listing already
    calls), inside listing-drafts' quiet scope: one `UPDATE` on a draft (`putOnSaleAt IS NULL`) that
    sets each field only where it is still empty — null or blank text, or `cardinality(keyFeatures)
    = 0` (the column is `NOT NULL DEFAULT '{}'`) — marks the filled ones, and does **not** bump
    `version` (product-form Q35's exemption, as marketplace fills); it returns which fields it
    filled. Setting a category fires `Product_type_follows_category`, which writes only `Product`
    (in `QUIET_TABLES`).
  - **Marks as input.** "Use this" (W3) marks a field the server did not fill, and a product on sale
    holds marks only on the device until Save, so listing-drafts' draft schema and the on-sale save
    schema both take `suggestionMarks`: a whitelisted object from the closed set of fields to
    `Writing` ids, each id checked to be a `DONE` or `PARTLY_DROPPED` row for this product's subject.
  - **Clearing.** A field the seller writes loses its mark unless the same save marks it (Use this);
    `putOnSale` and today's `updateProduct` empty the map after D17 has read it.
  - On a product on sale nothing is applied on the server: the reply goes back to the form only
    (Q9, A5). Programme `ORIGIN`'s assistant value is not needed here (this part fills no facts, Q3)
    and is added by the first part that does.

- **D16 — The orchestration (hld.md D8).** `listing/assist/assist.service.ts` (records its reason in
  `tests/unit/file-cohesion.test.ts`, as hld.md D8 asks): `suggest({ orgId, productId, askId, notes,
  editor, arrivedAt, signal })`.
  1. Replay a seen `askId` (D12). Read the product through catalog's surface; refuse a product not
     the org's; check the org's `aiListing` access (the admin twins reach here without `withOrg`'s
     feature check). The photos are the product's own saved `ProductMedia`, read on the server
     (Q35); the request names none. Work out the worst case (D4) and fetch the day's rate, before
     any transaction.
  2. One transaction: `lockShop`, D12's counts, D9's reserve, insert `AssistAsk`.
  3. Call the port outside any transaction, with the signal (D8).
  4. If not aborted and inside D8's deadline: re-read the product; if any photo it read is gone,
     return `photosChanged` (Q34); if the product is a draft, `applySuggestion` with the parsed
     fields (Q8: only empty fields); if it is on sale, or was put on sale meanwhile, apply nothing
     (Q30).
  5. Record on the measure row (listing-drafts' `productMeasureService`): `suggestionAsked`,
     `suggestionApplied`, `assistantWaitMs` += the call's latency (R16).
  6. Return `SuggestionResultDTO`: the full suggestion as offers, which fields were applied (with
     the `Writing` id), which dropped, whether contact details were stripped, the top three
     questions (D14), the asks made on this product (Q21's line), and the usage left.

  Route: `POST /api/org/[orgId]/products/[id]/suggest`, body parsed by
  `lib/validation/schemas/assist.schema.ts` (new: `askId` uuid, `notes` ≤ 2,000 characters,
  `.strict()`), classified `{ feature: AI_LISTING }`; refusals return the error envelope with a
  reason code the client maps to W1's words. `GET /api/org/[orgId]/assist/usage` returns what is
  left (W1 count line, `{ feature: AI_LISTING }`). **Admin twins (Q37):** `POST
  /api/admin/products/[id]/suggest`, `GET /api/admin/products/[id]/questions` and `GET
  /api/admin/orgs/[id]/assist/usage`, guarded as today's admin product routes, ask and count against
  the product's shop through the same service. ADR-0063's registry excludes `/api/admin`, so they
  need no entry there.

- **D17 — Kept, edited, cleared (R16, A14).** At Put on sale, and at a save of a product on sale
  that carries marks, catalog passes the product's `suggestionMarks` before clearing and the fields'
  current values to `productMeasureService.recordSuggestionOutcome`, which compares each field with
  the value in the reply of the `Writing` row its mark names (never "the latest row", which may be
  `UNKNOWN` or a reply never applied) and counts kept (equal), edited (changed, non-empty) and
  cleared (empty). The saved query (`ai-listing-measures.sql`, listing-drafts D14) gains M5, M6 and M9.

## Hazards
- **H1 — A suggestion overwrites the seller's typing.** Answered by D15 (only empty columns, in SQL)
  and the device's rule for touched fields (UI approach, Q31).
- **H2 — A late reply changes the product unseen.** Answered by D8 (an 11-second deadline from
  arrival and the signal, both checked inside the apply transaction; the device re-reads on its own
  timeout) and D16.4.
- **H3 — A retried request is charged or counted twice.** Answered by D12's replay on `askId`,
  before the lock and the counts.
- **H4 — Another shop's photo reaches the model.** Answered by D16.1: the photos are the product's
  own, read on the server (Q35).
- **H5 — A batch of parallel calls passes an empty budget.** Answered by D9's per-shop lock, which
  image enhancement's new checks take too (D13); across shops the bound is one call each.
- **H6 — A contact detail reaches a listing.** Answered by D5, on every free-text field, before parsing.
- **H7 — Seller notes steer the model.** Answered by D7 (data part) and D6 (closed sets, limits).
- **H8 — Money as float.** Answered by D4 (micro-dollars and paise, integers, as `pricing.ts`).
- **H9 — Prices change on 2027-01-01.** Answered by D4's dated rows; a test prices one call a second
  before and a second after the instant Google names, in UTC.

## Packages
None. Plain `fetch`, as ADR-0076; Zod's JSON schema conversion is already a dependency (check
`zod`'s `toJSONSchema` in the installed version at U1; if absent, the JSON schema is written beside
the Zod one and a test holds them equal).

## UI approach
Screens, states and words are ux.md's (W1–W8). Rules: [src/components/CLAUDE.md](../../../../src/components/CLAUDE.md).
- **Per form factor (ADR-0050).** Phone first: W1 is a panel at the top of the What it is step
  (full width), W2 replaces it in place, W4 sits under it, W3's marks are a small label beside each
  field's label and the "Suggested: … · Use this · Keep mine" offer sits under a filled field. `md:`
  the same inside the step pane. `lg:` the same; `BuyerPreview` beside the form shows suggested text
  unmarked. W5 is a section of today's Review step (`ProductEditOverview.tsx` and the Review step's
  summary), listing every marked field. W6 is a fourth `plan-switch-row`. W7 is today's improve
  dialog's usage line. W8 is a paragraph on the policies page.
- **Rendering.** All client leaves inside the existing client form; the privacy page stays server-rendered.
- **Behaviour.** `components/listing/assistApiClient.ts` (new) with `suggest`, `usage`,
  `questions`; the admin products API client gains the twins. Hooks, one job each: `useSuggest` (the
  ask and its `askId`, reused on a retry of the same tap; its 15-second timer; its abort on leaving
  the form; on its own timeout, a re-read of the draft that adopts any fields the server marked, D8;
  and the state of W2), `useAssistUsage` (the count line), `useListingQuestions` (W4),
  `useSuggestionMarks` (which fields are marked, which were touched since the ask: any field with a
  keystroke after the ask is the seller's and gets an offer, not a fill, Q31). Applying on the
  device: fields the server applied are taken from the response and adopted without a version bump
  (D15); fields touched since the ask keep the device's pending autosave, which wins. "Use this"
  sends the field with its mark on the next autosave (D15). On a product on sale every offered field
  that is empty in the form is filled locally and marked, and only Save changes sends it, marks
  included (A5). Waiting for an uploading photo (A13) watches the media manager's upload state.
- **Surfaces.** Existing primitives: the form's panel card, `Badge` for "Written for you", toasts,
  `ErrorState`'s inline variant, today's category-change sheet for "Use this" on Category. No new
  token. Words in `components/shared/forms/product/assist-copy.ts` (new), the admin's in the
  subscriptions copy module, the policies text in its copy module.

## Gates touched
- `module-boundaries`: listing → content (`writing` public surface: `writingPort`, `lockShop`,
  types) and listing → subscriptions (feature check) are declared (hld.md D8); content's surface adds
  `writing/writing.types`, `writing/port`, `writing/spend-guard`; catalog's adds `product-text-limits`;
  listing's adds `listing-questions.service`.
- `file-cohesion`: `assist.service.ts` reaches catalog, content and subscriptions; its reason
  recorded (ADR-0036).
- `generation-vendor-boundary`: widened to `writing/`; only `writing/adapters/` names Google.
- `one-repository`: `Writing` → `writing.repository.ts`; `AssistAsk` → `assist-ask.repository.ts`;
  `Product.suggestionMarks` written only in `product.repository.ts`.
- `feature-registry`: three org routes as D11, D14, D16 classify them; the test's "paid route carries
  its feature in `withOrg`" holds for the two AI routes. The admin twins are outside both registries.
- `route-reachability`, `portal-boundary`: the admin twins with their admin API client callers.
- `file-size`: `enhancement.service.ts` is 22 KB; D13 adds under 2 KB. If it would pass 25 KB, the
  usage reads move to a new `enhancement-usage.ts` first.
- Copy scan (ADR-0067): every string in a copy module.

## Data model
- [MIGRATION] U1: `Writing` and its enum `WritingState`.
- [MIGRATION] U2: data migration enabling `ai_listing` for every org.
- [MIGRATION] U4: `Product.suggestionMarks jsonb NOT NULL DEFAULT '{}'` (additive, safe for blue-green).
- [MIGRATION] U5: `AssistAsk` with its unique `askId`.
None drops anything.

## API / contract changes
[CONTRACT] `docs/contracts/subscriptions.md`: `FeatureAccessDTO.aiListing`, the new `Feature`.
[CONTRACT] `docs/contracts/listing.md`: `ListingQuestion`, `SuggestionResultDTO` (with the asks on
this product), `AssistUsageDTO`, and the refusal reason codes. [CONTRACT] `docs/contracts/catalog.md`:
`ProductDraftDTO.suggestionMarks` and the marks input on both saves. [CONTRACT]
`docs/contracts/content.md`: `EnhancementUsage.pausedUntil`; the writing port's request and result
types (internal, for later parts).

## Test plan
Cross-referenced to docs/TESTING.md; each name carries its A id.
- **Unit:** contact stripper table (A9), mutation-tested; stripping before parsing drops a name that
  was only a phone number; reply parsing per field, unknown category dropped (A8, programme Q45);
  prompt keeps notes in the data part; price rule instants (H9); IST windows at 23:59 and 00:00 IST;
  counts rule — three asks one product, fourth new, refused asks not counted (A10); settings bounds
  refuse out-of-range values.
- **Adapter contract:** the Gemini text adapter against recorded replies: success, safety refusal,
  prompt block, `MAX_TOKENS`, 429, malformed JSON, missing usage.
- **Integration (disposable database, port stubbed):**
  - Applying: fills only empty fields (empty key features included) and never bumps the version
    (A3); a field filled before the ask gets an offer (A3); price, MRP, stock, weight, brand,
    barcode, SKU and answers untouched even when a stub reply includes them (A7); marks cleared by
    edit, Put on sale and save, kept by "Use this" (A4, A5); a product on sale is unchanged on the
    server (A5); a removed photo → not applied (Q34).
  - Time: a stub that hangs → `UNKNOWN`, counted, product unchanged (A6, Q29); a stub that answers
    after the 11-second deadline applies nothing; a dropped connection aborts the call (D8).
  - Money and counts: refusal → no other model (A12); daily, monthly, shop money, listing month and
    ceiling refusals with their codes (A10, A11); a refusal is recorded after its rollback (D9);
    parallel asks for one shop cannot exceed the budget (H5); image and text spend for one shop in
    parallel cannot pass the ceiling, and no call is counted twice in the sums (D9, D13); the same
    `askId` twice → one call, one count (Q36); no rate → refused, nothing charged (D4).
  - Access: the request names no photo, and the photos read are the product's own (Q35); an admin
    twin's ask counts against the product's shop and honours its switch (Q37); new shop has
    `ai_listing` (A15); enhancement refused at the ceiling and the monthly limit (A17).
  - Outcomes: measure outcome 2 kept, 1 edited, on a draft and on a product on sale (A14, R16).
- **Component:** W1 states (no photo, uploading, offline, limits, count at five), W2 timeout at
  15 s with fake timers and the re-read after it, W3 marks and offers, W4 three questions and none
  (A8, A13).
- **Evaluation, owner-judged (A1, A2):** `assist-eval.ts` (new) runs the owner's 20 products
  (photos and notes in `tests/fixtures/assist-eval/`, supplied by the owner) three times each, in
  English and again with Hindi, Gujarati, Urdu and Hinglish notes, against the live model, and writes
  a report with every suggestion, automatic flags (more than five key features, a claim word —
  "handmade", "pure", "original", a material, a size — absent from the notes, a sentence over 20
  words) and the cost of the run. The owner judges the report; A1 and A2 pass on their judgement.
- **Verified manually at 360px, 768px, 1280px:** every ux.md row of W1–W7 reachable, W8's text.

## Delivery
Built after listing-drafts (programme Q1). U1–U3 need nothing of it; U4 needs listing-drafts U8
(the draft commands and quiet scope), U5 its U9 (the measure row).
1. **U1 — independent. [MIGRATION]** The writing port: the first live call recorded in
   INTEGRATIONS, then types, `Writing` ledger and repository, registry and dated prices, pricing,
   the Gemini text adapter and its contract test, contact stripper, reply parsing with the moved
   limits, prompt v1 (D1–D7). No behaviour a seller sees. Files: `content/writing/` (new:
   `writing.types.ts`, `port.ts`, `registry.ts`, `pricing.ts`, `prompts.ts`, `contact-stripper.ts`,
   `reply.ts`, `adapters/gemini.ts`), `content/writing.repository.ts` (new),
   `catalog/product-text-limits.ts` (new), `src/lib/validation/schemas/product.schema.ts`,
   `prisma/schema.prisma`, migration, `tests/unit/generation-vendor-boundary.test.ts`,
   `unit/writing-adapter-contract.test.ts` (new), `docs/INTEGRATIONS.md`, `server/content/CLAUDE.md`,
   `docs/contracts/content.md`.
2. **U2 — after U1. [CONTRACT] [MIGRATION]** Spend guard and its lock, IST windows, settings modules,
   the AI listing feature and its data migration, image enhancement's two limits under the lock
   (D9–D11, D13). Closes A11's limits server side, A15, A17. Files: `content/writing/spend-guard.ts`,
   `shared/ist-windows.ts`, `content/ai-settings.ts`, `listing/assist-settings.ts` (all new),
   `server/subscriptions/feature-access.types.ts`, `server/subscriptions/feature-access.service.ts`,
   migration, `server/content/enhancement.service.ts`, `server/content/enhancement.types.ts`,
   `src/components/content/enhancementsApiClient.ts`, the improve dialog's copy,
   `docs/contracts/subscriptions.md`, `docs/contracts/content.md`, `docs/OPERATIONS.md`,
   `docs/specs/image-enhancement/spec.md`.
3. **U3 — after U2. [CONTRACT]** The questions service and its route (D14). Behaviour: questions,
   no model. Files: `listing/listing-questions.service.ts` (new), the questions route under
   `src/app/api/org/[orgId]/products/[id]/`, `server/subscriptions/feature-registry.ts`,
   `tests/unit/module-boundaries.test.ts`, `docs/contracts/listing.md`.
4. **U4 — after U3 and listing-drafts U8. [CONTRACT] [MIGRATION]** Marks and applying: the column,
   `applySuggestion`, marks as input on both saves, clearing in `patchDraft`, `putOnSale` and
   `updateProduct` (D15). Closes A3–A5 server side. Files: `server/catalog/product.repository.ts`,
   `server/catalog/product.service.ts`, `server/catalog/admin.product.service.ts`,
   `lib/validation/schemas/product-draft.schema.ts`, `src/lib/validation/schemas/product.schema.ts`,
   `prisma/schema.prisma`, migration, `docs/contracts/catalog.md`.
5. **U5 — after U4 and listing-drafts U9. [CONTRACT] [MIGRATION]** `AssistAsk`, replay and counts,
   the suggest and usage routes and the admin twins, the measure fields and outcomes (D12, D16,
   D17). Behaviour: the API suggests. Closes A6–A8, A10, A12, A14, R16 server side. Files:
   `listing/assist/assist.service.ts`, `listing/assist-ask.repository.ts`,
   `lib/validation/schemas/assist.schema.ts` (all new), `listing/product-measure.service.ts`,
   `queries/ai-listing-measures.sql`, `prisma/schema.prisma`, migration,
   `server/subscriptions/feature-registry.ts`, two routes under `src/app/api/org/[orgId]/` and three
   under `src/app/api/admin/`, `tests/unit/module-boundaries.test.ts`,
   `tests/unit/file-cohesion.test.ts`, `docs/contracts/listing.md`.
6. **U6 — after U5.** The form: W1–W5, hooks, API clients, copy (UI approach). Closes A3–A6, A8,
   A10, A11, A13 on screen. Files: `components/listing/assistApiClient.ts` (new),
   `components/shared/forms/product/` (new: `AssistPanel.tsx`, `SuggestionOffer.tsx`,
   `BuyersWillAsk.tsx`, `useSuggest.ts`, `useAssistUsage.ts`, `useListingQuestions.ts`,
   `useSuggestionMarks.ts`, `assist-copy.ts`), `src/components/shared/forms/product/ProductBasicFields.tsx`,
   `KeyFeaturesField.tsx`, `CategoryPicker.tsx`, `ProductStepsForm.tsx`, `ProductEditOverview.tsx`,
   the admin products API client.
7. **U7 — after U6.** Admin row, image enhancement's paused line, the privacy notice, the evaluation
   script and fixtures folder (W6–W8; A1, A2, A16, A17 on screen). Files: the admin plan components
   (`src/components/subscriptions/`), the improve dialog (`src/components/product/improve-dialog.tsx`),
   the policies page copy, `assist-eval.ts` (new), `fixtures/assist-eval/README.md` (new).

## Open questions
None. Q19 is decided by the first checks above; Q35–Q38 came from the review. R15's terms check and
the eval set (A1, A2) are the owner's before release, not open design questions.
