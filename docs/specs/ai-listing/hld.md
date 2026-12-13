# HLD — ai-listing (programme high-level design)

- **Status:** Accepted by the owner, 2026-12-13, with the fresh-context review's changes (programme Q24)
- **Verified:** 2026-12-13
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [spike.md](spike.md), [ADR-0003](../../adr/0003-one-repository-per-aggregate.md), [ADR-0020](../../adr/0020-money-bearing-records-never-cascade.md), [ADR-0029](../../adr/0029-a-product-leaves-sale-by-archiving-not-deletion.md), [ADR-0036](../../adr/0036-a-files-reasons-to-change-are-a-decision.md), [ADR-0038](../../adr/0038-background-work-runs-on-an-owned-worker-against-a-postgres-job-queue.md), [ADR-0046](../../adr/0046-a-new-model-is-checked-against-the-field-before-the-codebase.md), [ADR-0053](../../adr/0053-readiness-advises-and-never-gates.md), [ADR-0063](../../adr/0063-every-public-route-is-classified-for-rate-limiting-in-one-registry.md), [ADR-0065](../../adr/0065-storefront-reads-are-shared-across-requests-and-cleared-by-the-tables-a-write-touches.md), [ADR-0076](../../adr/0076-image-generation-goes-through-one-port-and-models-are-data.md), [ADR-0087](../../adr/0087-the-site-is-self-hosted-in-mumbai-and-released-blue-green.md)

> The shape all six subfeatures share, decided once so no subfeature's TRD decides it alone.
> Each subfeature's TRD is its low-level design and cites the D ids here it builds on.
> No code — references to existing code only. Removed with the other planning files when the
> last subfeature is Implemented; its lasting decisions live on as ADRs (§ ADRs this needs).
> Words: a **draft** is a product not yet on sale; **Put on sale** is the seller's act that ends it
> (programme Q34); a **suggestion** is what the assistant wrote. Never "Go live", never "BBC".

## Constraints it is built inside
- **Invariants 1–7.** Price, stock and weight are only what the seller stated (programme Q18); money
  is integer paise; every body and every AI reply is parsed, never cast; one repository per table;
  stock moves only through catalog's stock commands.
- **A product's world hangs off `productId`.** Photos (`ProductMedia`), answers (`ProductValue`,
  `ProductValueSet`), stock (`ProductStock`) and channel readiness (`ProductChannelState`) are all
  children of `Product`. Whatever a draft is, it needs all of them.
- **Buyer reads go through `AVAILABLE` and `FROM_ACTIVE_ORG`** (`server/catalog/product.visibility.ts`),
  **but not all of them, and the sale itself is decided elsewhere.** About thirty reads in eighteen
  files test `archivedAt` directly (for example `getFamilySiblings`, `org-profile.repository.ts`, raw
  SQL in `listing/channel-map.repository.ts`, `listLiveSkus`, `channel-stock.service.ts`). Checkout
  refuses only archived products (`product.sale-gate.ts` `assertNotArchived`, called from
  `server/checkout/sale-gates.ts`), which ADR-0029 names as the real control. The census in
  `tests/unit/product-visibility.test.ts` sees only `prisma.product.find*` calls.
- **A write to `Product`, `ProductMedia`, `ProductStock` or `ProductValue` clears every cached
  storefront read of that table, store-wide** (`CACHED_TABLES` in `server/shared/read-cache.ts`,
  ADR-0065). The cache exists because metered statements once blocked the store.
- **A trigger records every price into `ProductPriceHistory`** on insert and on change
  (migration `20261030000700_product_price_history`), and checkout reads it to share discounts
  (`lowestListPricesSince`, `server/checkout/basket-discounts.ts`). `pricePaise` is not null.
- **`Product.weight` defaults to 0.5** in the schema, and `thumbnail` not null is the database's only
  guarantee that a product has a picture.
- **Releases are blue-green** (ADR-0087): the old build runs against the new schema for a while.
- **Slow work runs on the worker** against pg-boss, idempotent per job, concurrency limited per shop
  (ADR-0038 D2, D4, D7). The worker's own queries are budgeted (ADR-0038 D8); request-side queries
  are budgeted by ADR-0065 and `tests/integration/db-ops-budget.test.ts`.
- **Readiness advises and never gates** (ADR-0053). Put on sale's minimum (programme Q12) is not a
  readiness gate: it is Bhendi-Bazaar.Com's own condition of sale (D2).
- **AI goes through a port that names no provider**, models are data, a ledger row is written
  before each call, and a refusal is never routed to another model (ADR-0076).
- **Org routes are classified by feature** in `server/subscriptions/feature-registry.ts`; ADR-0063's
  rate-limit registry covers routes outside `/api/org`, and its limiter keys on user or address.
- **Stored objects are public** (`server/catalog/object-store.ts`): an upload is served from the
  public base URL and is listed in the shop's media library.
- **Release:** every subfeature is built and tested internally on its own branch and then released
  to every seller at once (programme Q22, Q28).

## The pieces

```mermaid
flowchart LR
  subgraph Seller app
    F[Form] --- C[Chat]
    B[Bulk queue]
  end
  F & C & B -->|commands| L[listing: assistant<br/>orchestration, questions, conversation,<br/>bulk batches, per-shop counts]
  L -->|draft commands, Put on sale| K[catalog: Product draft state<br/>autosave, sale gate, slug and price history at sale]
  L -->|suggest / read / transcribe| W[content: writing port<br/>ledger, spend guard]
  W -->|one adapter per provider| G[(Gemini)]
  L -->|enqueue in tx| Q[(pg-boss queue)] --> WK[worker]
  WK --> L
  K --> R[listing: readiness]
  K -->|chosen channels| CH[channels: marketplace publish]
  S[subscriptions: feature switch] -.checked by.- L
```

## Decisions

**D1 — A draft is a state of the product, guarded everywhere a sale or a buyer is decided.**
A new `Product` row is made when the seller first changes something, with a nullable "put on sale
at" timestamp beside `archivedAt`. The states and the database check that holds them:

| Put on sale at | Archived at | State | Reachable from |
|---|---|---|---|
| null | null | Draft | Created by the form, copy-from, the team, the assistant |
| set | null | On sale | Put on sale; every product that existed before this release |
| set | set | Archived | Archive, as today (ADR-0029) |
| null | set | — | Refused by a database check: a draft is removed, never archived |

An on-sale product never returns to draft. Why the same row: every child a draft needs already hangs
off `productId`, so photos, answers, stock, readiness and copy-from work on a draft unchanged; a
separate record would duplicate all five. Why timestamps rather than a status enum (Shopify and
WooCommerce use a status, ADR-0046): `archivedAt` is already read in about thirty places, and a
status would duplicate it or force a migration of all of them; the check makes the fourth
combination impossible, which is what an enum would buy. What D1 must also do:
- **One predicate, three forms.** Catalog exposes "is on sale" as a Prisma fragment (what
  `AVAILABLE` becomes), a SQL fragment for raw queries, and a check for a list of ids. The sale gate
  in checkout refuses anything not on sale — archived *or* draft — not only archived (ADR-0029 D4).
  Every direct `archivedAt` test is moved onto the predicate, and the census test is extended to
  raw `"Product"` SQL and to literal `archivedAt` tests, so the next one cannot slip past.
- **Nullable where a draft may lack it, never faked.** Slug, price, description, category, thumbnail
  and weight are null on a draft; weight loses its 0.5 default. A database check requires them on
  every product on sale. Catalog's read repository returns a narrowed on-sale product type to every
  buyer-facing caller, so buyer code never sees a null; a fallback default on a money field
  (`price ?? 0`) is a defect. The category trigger and readiness treat a draft with no category as
  having no type.
- **Price history starts at the sale.** The trigger skips rows not on sale; Put on sale writes the
  first history row. Autosaved prices never reach checkout's discount maths (Invariant 1).
- **Every creator is named.** Form, copy-from, team (`product-team.service.ts`) and assistant create
  drafts. The bulk sheet (`createMany`) creates complete rows on sale as today and refuses the rest
  as today; an update by SKU never puts a draft on sale. Marketplace import (`createForListingIn`)
  creates on sale, archived where it does today.
- **The release.** The first release adds the column with a default of now and sets it on every
  existing row, so products the old build makes during the switch are on sale, not invisible
  drafts; the next release drops the default. Every product that existed before is on sale or
  archived as it was, and the minimum is never asked of it.
- **Invariant 4's wording** in CLAUDE.md ("generated from the name at creation") becomes "at Put on
  sale" when the ADR is accepted (Golden Rule 1: after the change, not before).

**D2 — Put on sale is one catalog command, and Bhendi-Bazaar.Com's condition of sale.** In one
transaction, compare-and-set on the version the seller saw, it checks the minimum (programme Q12:
a photo, a name, a category, a price, stock recorded at a location — zero allowed — a packed weight
the seller entered, a description), makes the slug from the name then, writes the first price
history row and sets the timestamp. Channel publish jobs for the marketplaces the seller chose are
enqueued in the same transaction and run separately, so a marketplace's failure never undoes the
sale; they need the shop's Channels feature. Completeness is asked for as product saves ask for it
today, after the commit. Shared by form, chat and bulk; "a selection" is the same command per
product, and what a partly failed selection shows is bulk-photo-drop's to decide.

**D3 — Autosave writes the draft through catalog's one repository, cheaply.** Changed fields only,
when a field is left, a step changes or after a few seconds of quiet — never per keystroke. Each
person's write is compare-and-set on the version they saw (product-form Q11). A write to a draft
does not clear the storefront cache, because no cached read can include a draft once every cached
read uses the D1 predicate; Put on sale clears it as a save does today (ADR-0065). Drafts enqueue no
stock-changed job (they are on no marketplace) and ask for completeness only on step change. The
TRD states the statements per seller-minute and holds them in the ops-budget test. Edits to a
product on sale keep today's save and device draft.

**D4 — AI text has its own port beside the image port: `server/content/writing/`.** The rules of
ADR-0076: callers speak in purposes, one adapter per provider API on plain `fetch`, models are
registry entries with a dated price rule, fallback on availability and never on refusal. Its own
ledger table, because the image row is shaped by aspect, size and output files. Each row carries an
opaque subject key (the product or batch id as text), never a foreign key, so removing a draft can
never touch a record of money spent (ADR-0020); an idempotency key of subject plus a hash of the
inputs, so a retried request replays a call already paid for. A row written before the call holds
the call's estimated cost; a call we stopped waiting for is recorded as possibly billed, as
`Generation.retriedAfterUnknown` does. Photos are sent at a stated resolution and thinking is
capped, so cost is known before the call (programme Q32). The model for each purpose is read
through a settings seam: Gemini Flash today (programme Q7), the platform configuration when it
lands (programme Q8). Needs ADR "AI text goes through one port".

**D5 — Everything the assistant hands back, and everything the seller hands it, is untrusted.**
Replies are asked for in a JSON schema and parsed with Zod against closed sets (a category of ours,
an answer the type permits, a field the assistant may fill); anything else is dropped, not repaired.
Free text (name, description, key points) is length-capped, cleaned through the markdown check
product saves already use (`checkMarkdown`), and stripped of phone numbers, emails, UPI ids, social
handles and links (programme Q35). The seller's notes and transcripts are passed to the model as
marked data, never as instructions. Price, stock and weight come only from the seller's words, shown
back for a tap (programme Q18).

**D6 — One spend guard, asked before every call, counting what is in flight.** Limits are per
purpose with one ceiling over all AI spend (programme Q21): per shop, 50 products a day and a
monthly allowance (Q4, Q29), three suggestions on one product counting as one (Q31); for the
platform, ₹5,000 a month for listing (Q6) under an overall ceiling of ₹10,000 that includes image enhancement
(Q30, Q36). Days and months are Indian Standard Time. The guard counts rows in flight as spent, and takes
a per-shop lock for the check and the row's insert, so a bulk batch's parallel calls cannot all pass
an empty budget. Per-shop product counts live in listing, which knows what a product is; money sums
live in content's ledger. The feature switch is a new key in `feature-access.types.ts`; an absent
switch is off today, so a migration switches it on for every shop and a new shop gets it on
creation (programme Q5). The platform-wide off switch and the caps live in the settings seam until
programme Q8 settles. When the guard refuses, the seller is told why and the form and question
cards keep working: they cost nothing.

**D7 — One product: in the request. Many, or slow: on the worker.** A suggestion for one product
runs in the seller's request with a short timeout; a timeout leaves the form as it was. Bulk
grouping, bulk suggestions and transcription are jobs grouped by shop (ADR-0038 D7). The app learns
of progress by reading the batch or draft at a modest interval. The request time limit through
Cloudflare Tunnel (ADR-0087) is unverified and is ai-listing-assist's first TRD check.

**D8 — The assistant lives in listing, bulk included.** Listing already owns what a product is
described in and what each channel still needs, so it owns the orchestration: building the request
to the writing port, applying the reply through catalog's draft commands, asking what is missing,
holding bulk batches and their proposed groups, and registering the worker handlers for grouping,
bulk suggestions and transcription. Catalog stores photos and products through named commands and
calls no AI. The orchestration service reaches catalog, content and subscriptions, so it records its
reason in `tests/unit/file-cohesion.test.ts` (ADR-0036). Catalog and listing, and catalog and
content, already import each other; this programme adds no new pair.

**D9 — Questions come from readiness computed inline, not from the model.** A question is a
`ListingQuestion`: the fact, its label in the type's words, its permitted answers, single or many.
Listing computes them on request with `channelReadinessService`'s unsaved-input path, never from the
worker-refreshed `ProductChannelState`, so they follow the seller's answers at once and survive the
worker being down. Bhendi-Bazaar.Com's needs come first, then the shop's channels. A draft with no
category asks only the minimum's questions. One question card renders them in the bulk queue, the
chat and the form's review. The DTO is a contract in `docs/contracts/listing.md`.

**D10 — The product is the truth; the conversation is a log; the assistant writes like a machine.**
A product's chat is one conversation row with its messages, owned by listing; a message records
what was asked and answered and which fields it changed, never a value the product does not hold.
A suggestion is applied field by field, only into fields still empty when it arrives (ai-listing-
assist Q8), and does not bump the person-edit version, as marketplace fills do not (product-form
Q35); so a reply landing while the seller types never shows them "changed on another device". Which
fields the assistant wrote and the seller has not touched is kept on the product, cleared on edit,
on Put on sale, or on a save of a product on sale. Facts gain an assistant origin in `ORIGIN`
(`server/listing/listing-facts.ts`), a closed set stored in answer JSON and its Zod enums.

**D11 — A bulk batch is listing's aggregate, and idempotent per item.** It holds the uploaded photo
ids, the proposed groups ("Not sure", programme Q16; colour families, Q15), its state, and per group
the draft it made. Each group records its product id in the transaction that creates the draft, so
a redelivered job finds the group done (ADR-0038 D4). Photos are resized on the phone before upload
and upload one by one with retry, so a batch resumes after the app is closed.

**D12 — Voice is private, and kept only as long as it is needed.** A note is not a media asset: it
goes to a private location read only through short-lived signed links, never the public base URL
and never the media library, is transcribed through the writing port, and is deleted after
transcription unless voice-input decides otherwise.

**D13 — Routes are classified where their kind is classified.** New org routes are entered in the
feature registry (`ORG_ROUTE_FEATURES`) and its test; AI-calling routes are bounded by D6's guard,
which is per shop, rather than by ADR-0063's per-user limiter. Any new route outside `/api/org`
goes in ADR-0063's registry.

**D14 — Success is recorded from the first subfeature, in its own record.** An append-only
listing-measure row per product, keyed by product id with no cascade, outlives a removed draft and
holds: when the draft started; when it was put on sale or removed; how it was made (form, copy,
team, chat, bulk, spreadsheet, marketplace); active seconds, measured on the device as time with the
page visible and an interaction in the last 30 seconds, sent with autosave and never by a separate
heartbeat, plus the server's time waiting on the assistant; whether a suggestion was applied, and at
Put on sale (or the first save, for a product already on sale) how many suggested fields were kept,
edited or cleared; the share of the type's Bhendi-Bazaar.Com questions answered at Put on sale and
by whom. The writing ledger gives each call's outcome (success, timeout, refusal, dropped parse) and
cost; the guard records limit and cap refusals; orders and verified reviews come from their own
tables (reviews through `VISIBLE_REVIEW_WHERE`). Read through a saved query written with the TRD,
so the definitions are fixed in SQL (programme Q25).

## Who owns what
| Domain | Owns in this programme |
|---|---|
| catalog | Draft state and its predicate, autosave, sale gate, Put on sale, slug and price history at sale, photo storage |
| listing | The assistant: orchestration, questions, conversation, field marks, bulk batches, per-shop counts, measure rows, worker handlers |
| content | The writing port, its ledger, spend sums |
| subscriptions | The feature switch and the org route registry |
| channels | Publishing to the marketplaces chosen at Put on sale |
| shared/jobs | The job specs |

## Failure modes
| What fails | What the seller sees | What the system does |
|---|---|---|
| Gemini slow or down | "Couldn't write this just now — fill it in yourself or try again" | Row marked failed, or possibly billed if we stopped waiting; form unchanged |
| Photo refused by the model | "We couldn't use this photo — try another" | Stops; no other model tried (ADR-0076 D4) |
| Reply doesn't parse, or names an unknown category or answer | The fields that parsed; the rest empty | Dropped, never repaired (D5) |
| Suggestion holds a phone number or link | The text without it | Stripped before it is applied (D5) |
| Reply lands while the seller types | Their typing untouched; empty fields filled | Applied to empty fields only, no version bump (D10) |
| Shop's limit or platform cap reached | How many are left, or that suggestions are resting and when they return; form and questions still work | Guard refuses before any call (D6) |
| Worker down during bulk | The batch shows "Waiting" with its age | Jobs wait in Postgres; nothing lost (ADR-0038 D4) |
| Job delivered twice | Nothing | The group already has its product (D11) |
| Two people edit one draft | "This draft changed on another device" with the newer copy and their changes re-applied | Compare-and-set refuses the stale write (D3) |
| A draft reached by a buyer | Must not happen | Sale gate refuses it at checkout; reads use the D1 predicate; the census catches a new bypass |
| Autosave fails (offline) | "Not saved yet — we'll keep trying"; their typing stays | Retried; kept on the device until saved |
| Marketplace publish fails after the sale | On sale on Bhendi-Bazaar.Com; the marketplace shows its own problem | Per-channel job, retried; the sale untouched (D2) |

## ADRs this needs
1. **A product is a draft until it is put on sale** (D1, D2): the state table, the predicate, the
   sale gate, price history at sale, slug at sale (amending Invariant 4's wording), and the minimum
   as a condition of sale distinct from readiness (ADR-0053 D5). Written with listing-drafts' TRD.
2. **AI text goes through one port** (D4, D5, D6): extends ADR-0076 to text, with the untrusted-input
   rules and the spend guard. Written with ai-listing-assist's TRD.

## What each subfeature's TRD (the low-level design) decides
| Subfeature | Decides |
|---|---|
| listing-drafts | Columns, the check and the backfill; the predicate's three forms and every reader moved onto it; the census extension; sale gate; price-history trigger; autosave cadence and statement budget; Put on sale; the measure row |
| ai-listing-assist | Writing port, ledger, guard and its lock; Flash price rule at the stated resolution and thinking cap; prompt and reply schema; contact stripping; request time limit; the switch migration |
| bulk-photo-drop | Batch table and states; grouping job; resumable upload; answer-for-all and its undo; a partly failed selection |
| listing-chat | Conversation and message tables; question ordering; reading free text and spoken numbers; the "same as" picker |
| sale-preview | Ready card and preview; channel choice; per-channel publish jobs |
| voice-input | Recording format and limits; private storage; transcription job; retention |
