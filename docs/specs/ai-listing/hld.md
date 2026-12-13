# HLD — ai-listing (programme high-level design)

- **Status:** Accepted by the owner, 2026-12-13, with both fresh-context reviews' changes (programme Q24)
- **Verified:** 2026-12-13
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [spike.md](spike.md), [ADR-0003](../../adr/0003-one-repository-per-aggregate.md), [ADR-0020](../../adr/0020-money-bearing-records-never-cascade.md), [ADR-0029](../../adr/0029-a-product-leaves-sale-by-archiving-not-deletion.md), [ADR-0036](../../adr/0036-a-files-reasons-to-change-are-a-decision.md), [ADR-0038](../../adr/0038-background-work-runs-on-an-owned-worker-against-a-postgres-job-queue.md), [ADR-0046](../../adr/0046-a-new-model-is-checked-against-the-field-before-the-codebase.md), [ADR-0053](../../adr/0053-readiness-advises-and-never-gates.md), [ADR-0063](../../adr/0063-every-public-route-is-classified-for-rate-limiting-in-one-registry.md), [ADR-0065](../../adr/0065-storefront-reads-are-shared-across-requests-and-cleared-by-the-tables-a-write-touches.md), [ADR-0076](../../adr/0076-image-generation-goes-through-one-port-and-models-are-data.md), [ADR-0087](../../adr/0087-the-site-is-self-hosted-in-mumbai-and-released-blue-green.md)

> The shape all six subfeatures share, decided once so no subfeature's TRD decides it alone.
> Each subfeature's TRD is its low-level design and cites the D ids here it builds on.
> No code — references to existing code only. Removed with the other planning files when the
> last subfeature is Implemented; its lasting decisions live on as ADRs (§ ADRs this needs).
> Words: a **draft** is a product not yet on sale; **Put on sale** is the seller's act that ends it;
> a **suggestion** is what the assistant wrote (programme Q34).

## Constraints it is built inside
- **Invariants 1–7.** Price, stock and weight are only what the seller (or the team for them)
  stated (programme Q18); money is integer paise; every body and every AI reply is parsed, never
  cast; one repository per table; stock moves only through catalog's stock commands.
- **A product's world hangs off `productId`.** Photos (`ProductMedia`), answers (`ProductValue`,
  `ProductValueSet`), stock (`ProductStock`) and channel readiness (`ProductChannelState`) are all
  children of `Product`. Whatever a draft is, it needs all of them.
- **"On sale" is decided in many places.** Buyer reads spread `AVAILABLE` and `FROM_ACTIVE_ORG`
  (`server/catalog/product.visibility.ts`), but about 69 references in about 28 files test
  `archivedAt` directly, some on purpose (the census in `tests/unit/product-visibility.test.ts`
  lists about 20 deliberate unfiltered reads), and its regex sees only Prisma calls, not raw SQL.
  Checkout refuses only archived products (`assertNotArchived` in `product.sale-gate.ts`, called
  from `server/checkout/sale-gates.ts`), and quote paths (checkout totals, promotions quote, stock
  check, rate quote) do arithmetic on products before that gate runs.
- **The storefront cache is cleared from SQL text.** Every statement reaches `noteStatement`
  (`server/shared/prisma.ts`), a regex picks out the tables written (`server/shared/table-writes.ts`),
  and every cached read of those tables is cleared store-wide (ADR-0065). `Product`, `ProductMedia`,
  `MediaAsset`, `ProductStock` and `ProductValue` are all cached tables. Nothing at that point knows
  which row was written. The cache exists because metered statements once blocked the store.
- **A trigger records every price into `ProductPriceHistory`** on insert and on change, and checkout
  reads it to share discounts (`lowestListPricesSince`, `server/checkout/basket-discounts.ts`).
  `pricePaise` is not null.
- **Today's rows are not uniformly complete.** `weight` is nullable with a 0.5 default; marketplace
  import writes that default weight and an empty description (`channel-settle.service.ts`), and the
  marketplace fill treats 0.5 as "unset". `thumbnail` not null is the database's one guarantee of a
  picture.
- **Restrict foreign keys hold products in place**: promotion targets, bidding events, channel
  listings and platform listings all refuse a product's deletion.
- **Releases are blue-green, and a rollback is an older image on the current schema** (ADR-0087;
  `docs/OPERATIONS.md` "Rollback"). The worker is deployed and restarted separately, after the site.
- **Slow work runs on the worker** against pg-boss, idempotent per job, concurrency limited per shop
  (ADR-0038 D2, D4, D7). The worker's queries are budgeted (ADR-0038 D8); request-side queries are
  budgeted by ADR-0065 and `tests/integration/db-ops-budget.test.ts`.
- **Readiness advises and never gates** (ADR-0053). Put on sale's minimum (programme Q12) is not a
  readiness gate: it is Bhendi-Bazaar.Com's own condition of sale (D2).
- **AI goes through a port that names no provider**, models are data, a ledger row is written
  before each call, and a refusal is never routed to another model (ADR-0076).
- **Org routes are classified by feature** in `server/subscriptions/feature-registry.ts`; ADR-0063's
  registry covers routes outside `/api/org`, and its limiter keys on user or address.
- **Stored objects are public**: one bucket behind a public domain (`server/catalog/object-store.ts`),
  and an upload is listed in the shop's media library.
- **Release:** every subfeature is built and tested internally on its own branch, then released to
  every seller at once when the owner judges it ready (programme Q22, Q28, Q33).

## The pieces

```mermaid
flowchart LR
  subgraph Seller app
    F[Form] --- C[Chat]
    B[Bulk queue]
  end
  F & C & B -->|commands| L[listing: assistant<br/>orchestration, questions, conversation,<br/>bulk batches, per-shop counts, measures]
  L -->|draft commands, Put on sale| K[catalog: Product draft state<br/>quiet autosave, sale gate, slug and price history at sale]
  L -->|suggest / read / transcribe| W[content: writing port<br/>ledger, spend guard, contact stripper]
  W -->|one adapter per provider| G[(Gemini)]
  L -->|enqueue in tx| Q[(pg-boss queue)] --> WK[worker]
  WK --> L
  K --> R[listing: readiness]
  K -->|chosen channels| CH[channels: marketplace publish]
  S[subscriptions: AI listing feature] -.checked by.- L
```

## Decisions

**D1 — A draft is a state of the product, guarded everywhere a sale, a buyer or another aggregate
meets it.** A new `Product` row is made when the seller first changes something, with a nullable
"put on sale at" timestamp beside `archivedAt`:

| Put on sale at | Archived at | State | Reachable from |
|---|---|---|---|
| null | null | Draft | Form, copy-from, team, assistant, bulk |
| set | null | On sale | Put on sale; bulk sheet; marketplace import; every product before the release |
| set | set | Archived | Archive, as today (ADR-0029) |
| null | set | — | Refused by a database check |

A draft is never archived and an on-sale product never returns to draft. **Removing a draft deletes
its row** (ADR-0029 D2 allows deletion where nothing refers to the product); its photos stay in the
library as media assets, and its measure row (D14) and ledger rows (D4) carry no foreign key, so they
remain. Why the same row: every child a draft needs already hangs off `productId`. Why timestamps,
not a status enum as Shopify and WooCommerce use (ADR-0046): `archivedAt` is read in about 69 places,
and a status would duplicate it or migrate them all; the check makes the fourth combination
impossible, which is what an enum would buy. What D1 must also do:
- **One predicate, three forms, and every reader classified.** Catalog exposes "is on sale" as a
  Prisma fragment (what `AVAILABLE` becomes), a SQL fragment, and a check for a list of ids. Every
  direct `archivedAt` reference and every census entry is classified as *on sale only*, *sees drafts
  on purpose* (the seller's own lists, SKU and slug uniqueness) or *not archived*; the census is
  extended to raw `"Product"` SQL and literal `archivedAt` tests.
- **Drafts are refused before any money is computed.** The sale gate refuses anything not on sale,
  and so does every path that prices or quotes a product (checkout totals, promotions quote, stock
  check, rate quote), before arithmetic, so a null never becomes a zero.
- **Drafts are refused wherever a product joins another aggregate**: a promotion target, a bidding
  event, a channel link by SKU or by merge, and the product-merge picker. Archive, single, bulk and
  admin, skips or refuses drafts by name before its statement. So a draft can always be removed, and
  no marketplace ever holds one.
- **Nullable where a draft may lack it, never faked.** Name, slug, price, description, category,
  thumbnail and weight are null on a draft; weight loses its 0.5 default; the marketplace fill never
  writes weight onto a draft. A database check requires these on every product put on sale through
  Put on sale; rows before the release and rows from marketplace import are exempt from it and are
  never asked for the minimum (listing-drafts R13). Buyer code receives a narrowed on-sale type from
  catalog's read repository, and every relation include that reaches a buyer (cart, wishlist, review,
  order, channels) goes through a refusing path first; a fallback default on a money field
  (`price ?? 0`) is a defect.
- **Every creator is named.** Form, copy-from, team (`product-team.service.ts`), assistant and bulk
  create drafts. The bulk sheet (`createMany`) creates complete rows on sale and refuses the rest, as
  today; its update by SKU never puts a draft on sale. Marketplace import (`createForListingIn`)
  creates on sale, archived where it does today, setting both timestamps; seed and fixtures likewise.
- **Two releases, then fix forward.** Release N adds the column (set on every existing row), the
  check, the trigger change, the predicate everywhere, the sale gate, the refusals and null-tolerant
  readers, and creates no draft; the worker is restarted on N. Release N+1 turns on draft creation.
  Rolling back N+1 to N is safe, because N already understands drafts; once N+1 has run, nothing
  older than N may serve, so a problem is fixed forward (listing-drafts Q9).
- **Invariant 4's wording** in CLAUDE.md ("generated from the name at creation") becomes "at Put on
  sale", and "put on sale at" joins the server-owned fields, when the ADR is accepted (Golden Rule 1).

**D2 — Put on sale is one catalog command, and Bhendi-Bazaar.Com's condition of sale.** In one
transaction, compare-and-set on the version the seller saw, it checks the minimum (programme Q12: a
photo, a name, a category, a price, stock recorded at a location — zero allowed — a packed weight
the seller or the team entered, a description), makes the slug from the name then and sets the
timestamp. The price history trigger fires when the timestamp goes from null to set, as well as on a
price change of a product on sale, so the history keeps one writer (Invariant 5). Channel publish
jobs for the marketplaces chosen are enqueued in the same transaction and run separately, needing the
shop's Channels feature; a marketplace's failure never undoes the sale. Completeness is asked for as
product saves ask today, after the commit. Shared by form, chat and bulk; what a partly failed
selection shows is bulk-photo-drop's to decide.

**D3 — Autosave writes the draft through catalog's one repository, quietly.** Changed fields only,
when a field is left, a step changes or after a few seconds of quiet — never per keystroke. Each
person's write is compare-and-set on the version they saw (product-form Q11, Q35); the device adopts
the version each autosave returns, so its own saves never conflict with each other. **Quiet saves**
(programme Q39, Q40, amending ADR-0065 D3): catalog wraps every draft-only command, photo uploads for a
draft included, in an explicit scope in which statements do not clear the storefront cache; the
scope refuses if any statement in it touches a product on sale, so a mixed write (a family change,
an answer write) is never silenced. A test proves the scope reaches `noteStatement` through Prisma's
query event in the caller's async context; if it cannot, autosave falls back to step changes only
and the clears are budgeted. Put on sale clears the cache as a save does today. Drafts enqueue no
stock-changed job and ask for completeness only on step change. The TRD states the statements per
seller-minute and holds them in the ops-budget test. A product on sale keeps today's save and
device draft.

**D4 — AI text has its own port beside the image port: `server/content/writing/`.** The rules of
ADR-0076: callers speak in purposes, one adapter per provider API on plain `fetch`, models are
registry entries with a dated price rule, fallback on availability and never on refusal. Its own
ledger table, because the image row is shaped by aspect, size and output files. Each row carries the
shop's id and an opaque subject key (the product or batch id as text), never a foreign key, so
removing a draft never touches a record of money spent — a reading of ADR-0020 that ADR 2 records.
The idempotency key is subject, purpose, attempt number and a hash of the inputs, and the parsed
reply is stored, so a retried request replays a call already paid for while a deliberate second ask
is a new call. A row written before the call reserves the call's maximum possible cost (output and
thinking both capped); a call we stopped waiting for is recorded as possibly billed, as
`Generation.retriedAfterUnknown` does. Photos go at a stated medium resolution (programme Q32).
Background purposes (bulk grouping, bulk suggestions, reading a video) use a half-price tier of the
same model (programme Q37; which tier is bulk-photo-drop Q4); a voice note is written out at the standard price, a seller waiting on it (voice-input Q15). The model per purpose is read through a settings seam:
Gemini Flash today (programme Q7), the platform configuration when it lands (programme Q8). Needs
ADR "AI text goes through one port".

**D5 — Everything the assistant hands back, and everything the seller hands it, is untrusted.**
Replies are asked for in a JSON schema and parsed with Zod against closed sets (a category of ours,
an answer the type permits, a field the assistant may fill); anything else is dropped, not repaired.
Free text (name, description, key points) must pass the product save's own Zod limits
(`product.schema.ts`) and is rendered as text, never HTML. A contact stripper owned by content's
writing module removes phone numbers, emails, UPI ids, social handles and links, in Latin,
Devanagari, Gujarati and Arabic-Indic digits and in spelled-out numbers (programme Q35). The seller's
notes and transcripts are passed to the model as marked data, never as instructions. Price, stock,
weight and every other unclear detail come only from the seller's words, shown back to confirm
(programme Q18).

**D6 — One spend guard, asked before every call, counting what is in flight.** "Listing" means
every writing-port purpose, bulk grouping included. Per shop: 50 counted products a day and 150 a
month (programme Q4, Q29), three suggestions on one product counting as one (Q31), and ₹750 a month
in spend (Q38). For the platform: ₹5,000 a month for listing (Q6) and ₹5,000 for image enhancement
(Q36), under a ₹10,000 ceiling over both (Q30). Days and months are Indian Standard Time, for both
ledgers. The guard takes a per-shop lock for the check and the row's insert, so a batch's parallel
calls cannot all pass an empty budget; across shops the overshoot is bounded by one reserved call
each. Per-shop product counts live in listing; money sums live in content's ledgers. Image
enhancement's own guard is changed to ask the ₹10,000 ceiling and its ₹5,000 monthly limit, in IST:
a change to shipped behaviour that ai-listing-assist's TRD builds. **One plan feature, "AI listing",
covers suggestions, bulk, chat, voice and video** (programme Q41, Q44): a new key in `feature-access.types.ts`
(a [CONTRACT] change to `FeatureAccessDTO`); an absent switch is off today, so a migration switches
it on for every shop and a new shop gets it on creation (Q5). A platform-wide off switch and the
limits live in the settings seam until programme Q8 settles; a plan-level switch for all shops is
parked (Q42). When the guard refuses, the seller is told why and the form and question cards keep
working.

**D7 — One product: in the request. Many, or slow: on the worker.** A suggestion for one product
runs in the seller's request; the server's own timeout sits below the tunnel's limit (ai-listing-
assist Q19), and applying the reply is tied to the request's abort signal, so a request the seller or
the tunnel abandoned never changes the product. Bulk grouping, bulk suggestions and transcription are
jobs grouped by shop (ADR-0038 D7). The app reads the batch or draft at a modest interval; those
reads are in the ops-budget test.

**D8 — The assistant lives in listing, bulk included.** Listing owns the orchestration: building the
request to the writing port, applying the reply, asking what is missing, holding bulk batches and
their proposed groups, counting per shop, writing the measure rows, and registering the worker
handlers. Catalog stores photos and products through named commands and calls no AI. This adds two
domain edges, listing → content and listing → subscriptions, each through the other's public surface
(declared for `module-boundaries.test.ts`), and the orchestration service records its reason in
`tests/unit/file-cohesion.test.ts` (ADR-0036).

**D9 — Questions come from the type and from readiness, computed inline, never from the model.** A
question is a `ListingQuestion`: the fact, its label in the type's words, its permitted answers,
single or many. Bhendi-Bazaar.Com's own questions come from the type's required measures
(`filterQuestions`, `server/listing/form-channels.ts`); each connected marketplace's come from
`channelReadinessService`'s unsaved-input path. Neither reads the worker-refreshed
`ProductChannelState`, so questions follow the seller's answers at once and survive the worker being
down. A draft with no category asks only the minimum's questions. One question card renders them in
the bulk queue, the chat and the form's review. The DTO is a contract in `docs/contracts/listing.md`.

**D10 — The product is the truth; the conversation is a log; a suggestion never reaches a buyer
unsaved.** A product's chat is one conversation row with its messages, owned by listing; a message
records what was asked and answered and which fields it changed, never a value the product does not
hold. **On a draft**, a suggestion is applied by the server field by field, only into fields still
empty when it arrives (ai-listing-assist Q8), without bumping the person-edit version, as marketplace
fills do not (product-form Q35). **On a product on sale**, a suggestion is returned to the seller's
form only and reaches buyers through their own Save. Which fields were suggested and not yet touched
is kept on the product, cleared on edit, on Put on sale, or on a save of a product on sale. Facts gain
an assistant origin in `ORIGIN` (`server/listing/listing-facts.ts`), a closed set also hard-coded in
SQL: `bb_write_answers` maps an unknown origin to `product`, so the function is changed with it.

**D11 — A bulk batch is listing's aggregate, idempotent per item.** It holds the uploaded photo ids,
the proposed groups ("Not sure", programme Q16; colour families, Q15), its state, its active seconds,
and per group the draft it made. Each group records its product id in the transaction that creates
the draft, so a redelivered job finds the group done (ADR-0038 D4). Photos are resized on the phone
and upload one by one with retry, so a batch resumes after the app is closed.

**D12 — Voice is private and kept only as long as needed.** A note is not a media asset: it goes to a
second bucket with no public domain, its own credentials and its own seam in content, read only
through short-lived signed links, never listed in the media library, and deleted after transcription
unless voice-input decides otherwise.

**D12a — A video is read on the worker, privately unless shown to buyers.** The seller's video uses
today's product-video upload and limits (ADR-0039). A writing-port purpose `VIDEO_READ` runs on the
worker at the half-price tier (programme Q37), giving the same suggestion as photos (D5's rules), the
spoken words written out (as D12), and up to four frames, cut by the worker's existing transcoder,
offered as photos. Unless the seller chooses to show it to buyers (video-input Q2), it is stored like a
voice note (D12) and deleted once read; shown, it becomes a product video as today.

**D13 — Routes are classified where their kind is classified.** New org routes are entered in the
feature registry (`ORG_ROUTE_FEATURES`) under the AI listing feature when they call a model, and as
core otherwise (draft routes are core, listing-drafts Q22), and its test; AI-calling routes
are bounded by D6's guard rather than ADR-0063's per-user limiter. Any new route outside `/api/org`
goes in ADR-0063's registry.

**D14 — Success is recorded from the first draft, in one measure row per product.** One row per
product, keyed by product id with no foreign key, updated as the product moves, outlives a removed
draft. It holds: when the draft started; when it first held a photo and one more field ("qualified
at", for M2); when it was put on sale or removed; how it was made (form, copy, team, chat, bulk,
spreadsheet, marketplace, or "before drafts" for a product that existed before the release, whose row
is made at its first save); active seconds, measured on the device as time with the page visible and
an interaction in the last 30 seconds, sent with autosave and with the Put on sale or remove command,
never by a separate heartbeat; the server's time waiting on the assistant; whether a suggestion was
asked for and applied, and at Put on sale (or the first save, on a product on sale) how many
suggested fields were kept, edited or cleared; and the share of the type's Bhendi-Bazaar.Com
questions answered at Put on sale, by origin. Bulk-photo-drop adds batch active seconds (D11);
listing-chat adds chat-to-form switches and the question at which they happened. The writing ledger
gives each call's outcome and cost; the guard records refusals. Orders are order lines on orders not
cancelled; reviews are those passing `VISIBLE_REVIEW_WHERE` and verified. Read through a saved query
written with listing-drafts' TRD, so every definition is fixed in SQL (programme Q25).

## Who owns what
| Domain | Owns in this programme |
|---|---|
| catalog | Draft state and its predicate, quiet autosave, sale gate and quote refusals, attach refusals, Put on sale, slug and price history at sale, photo storage |
| listing | The assistant: orchestration, questions, conversation, field marks, bulk batches, per-shop counts, measure rows, worker handlers |
| content | The writing port, its ledger, spend sums, the contact stripper, the private voice store, image enhancement's ceiling check |
| subscriptions | The AI listing feature and the org route registry |
| channels | Publishing to the marketplaces chosen at Put on sale; refusing drafts at link and merge |
| shared/jobs | The job specs |

## Failure modes
| What fails | What the seller sees | What the system does |
|---|---|---|
| Gemini slow or down | "Couldn't write this just now — fill it in yourself or try again", within the wait limit | Row marked failed, or possibly billed if we stopped waiting; form unchanged |
| Photo refused by the model | "We couldn't use this photo — try another" | Stops; no other model tried (ADR-0076 D4) |
| Reply doesn't parse, or names an unknown category or answer | The fields that parsed; the rest empty | Dropped, never repaired (D5) |
| Suggestion holds a phone number or link | The text without it | Stripped before it is applied (D5) |
| Reply lands while the seller types | Their typing untouched; empty fields filled | Applied to empty fields only, no version bump (D10) |
| Request abandoned mid-call | Nothing changed | Apply is tied to the abort signal (D7) |
| A shop limit, the listing limit or the ceiling reached | Which limit, and when it returns; form and questions still work | Guard refuses before any call (D6) |
| Worker down during bulk | The batch shows "Waiting" with its age | Jobs wait in Postgres; nothing lost (ADR-0038 D4) |
| Job delivered twice | Nothing | The group already has its product (D11) |
| Two people edit one draft | "{who} changed this product {when}", with their own changes re-applied | Compare-and-set refuses the stale write (D3, product-form Q11) |
| A draft reached by a buyer, a promotion or a marketplace | Must not happen | Refused at the sale gate, the quote paths and every attach path; reads use the D1 predicate; the census catches a new bypass |
| A rollback after drafts exist | Must not happen | Only release N or later may serve once N+1 has run (D1) |
| Autosave fails (offline) | "Not saved yet — we'll keep trying"; their typing stays | Retried; kept on the device until saved |
| Autosave refused (duplicate SKU, bad price) | The reason at the field; their typing stays | Nothing written |
| A quiet save touches a product on sale | Nothing | The scope refuses the write (D3) |
| Marketplace publish fails after the sale | On sale on Bhendi-Bazaar.Com; the marketplace shows its own problem | Per-channel job, retried; the sale untouched (D2) |

## ADRs this needs
1. **A product is a draft until it is put on sale** (D1, D2, D3): the state table, removal by
   deletion, the predicate and reader classification, the sale gate and quote refusals, attach
   refusals, price history at sale, slug at sale (amending Invariant 4's wording), the minimum as a
   condition of sale distinct from readiness (ADR-0053 D5), the two-release order, and **quiet draft
   saves as an amendment to ADR-0065 D3**. Written with listing-drafts' TRD.
2. **AI text goes through one port** (D4–D6): extends ADR-0076 to text, the opaque subject key as a
   reading of ADR-0020, the untrusted-input rules, the spend guard and the ceiling over image
   enhancement. Written with ai-listing-assist's TRD.

## What each subfeature's TRD (the low-level design) decides
| Subfeature | Decides |
|---|---|
| listing-drafts | Release N and N+1 and their units; columns, the check and its exemption, the backfill; the predicate's three forms and every reader's class; the census extension; sale gate, quote and attach refusals; archive skipping drafts; price-history trigger; the quiet scope and its test; autosave cadence and statement budget; Put on sale; the measure row and saved query |
| ai-listing-assist | Writing port, ledger, guard and its lock; the AI listing feature and its migration; image enhancement's ceiling check in IST; Flash price rule at medium resolution with capped output and thinking; prompt and reply schema; contact stripper; request time limit (Q19) |
| bulk-photo-drop | Batch table and states; grouping job on the half-price tier (its Q4); resumable upload; answer-for-all and its undo; a partly failed selection; batch active seconds |
| listing-chat | Conversation and message tables; question ordering; reading free text and spoken numbers; the "same as" picker; switch counts |
| sale-preview | Ready card and preview; channel choice; per-channel publish jobs |
| voice-input | Recording format and limits; the private bucket; transcription job at the standard price (voice-input Q15); retention |
| video-input | Video reading job and its cost per second; frame choice; private versus gallery storage; upload resumption |
