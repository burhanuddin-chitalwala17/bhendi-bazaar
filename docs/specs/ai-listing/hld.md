# HLD — ai-listing (programme high-level design)

- **Status:** Draft — awaiting the owner's acceptance (programme Q24)
- **Verified:** 2026-12-12
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [spike.md](spike.md), [ADR-0003](../../adr/0003-one-repository-per-aggregate.md), [ADR-0029](../../adr/0029-a-product-leaves-sale-by-archiving-not-deletion.md), [ADR-0038](../../adr/0038-background-work-runs-on-an-owned-worker-against-a-postgres-job-queue.md), [ADR-0053](../../adr/0053-readiness-advises-and-never-gates.md), [ADR-0063](../../adr/0063-every-public-route-is-classified-for-rate-limiting-in-one-registry.md), [ADR-0076](../../adr/0076-image-generation-goes-through-one-port-and-models-are-data.md)

> The shape all six subfeatures share, decided once so no subfeature's TRD decides it alone.
> Each subfeature's TRD is its low-level design and must cite the D ids here it builds on.
> No code — references to existing code only. Removed with the other planning files when the
> last subfeature is Implemented; its lasting decisions live on as ADRs (§ ADRs this needs).

## Constraints it is built inside
- **Invariants 1–7.** Price, stock and weight are only what the seller stated (programme Q18); money
  is integer paise; every body and every AI reply is parsed, never cast; one repository per table;
  stock moves only through catalog's stock commands.
- **A product's world hangs off `productId`.** Photos (`ProductMedia`), answers (`ProductValue`,
  `ProductValueSet`), stock (`ProductStock`) and channel readiness (`ProductChannelState`, refreshed
  by the `listing.refresh-completeness` job in `server/shared/jobs/completeness.job.ts`) are all
  children of `Product`. Whatever a draft is, it needs all of them.
- **Buyer reads already go through one filter.** `AVAILABLE` in `server/catalog/product.visibility.ts`
  is spread by every buyer query, and `tests/unit/product-visibility.test.ts` records who spreads it.
- **Slow work runs on the worker** against the pg-boss queue, enqueued in the same transaction as
  its row, idempotent, with concurrency limited per shop (ADR-0038 D2, D4, D7).
- **Every database query is budgeted** (ADR-0038 D8): autosave and progress polling must be sparing.
- **Readiness advises and never gates** (ADR-0053), except where the owner set a minimum: Go live
  (programme Q12).
- **AI goes through a port that names no provider**, models are data, a ledger row is written
  before each call, and a refusal is never routed to another model (ADR-0076).
- **Release:** all sellers at once when a subfeature ships (programme Q22). There is no beta to
  catch what testing missed, so each subfeature ships complete, with its failure states built.

## The pieces

```mermaid
flowchart LR
  subgraph Seller app
    F[Form mode] --- C[Chat mode]
    B[Bulk queue]
  end
  F & C & B -->|commands| L[listing: assistant<br/>questions, conversation, orchestration]
  L -->|draft commands, Go live| K[catalog: Product draft state<br/>autosave, slug at Go live, batches]
  L -->|write / read / transcribe| W[content: writing port<br/>ledger, AI budget]
  W -->|one adapter per provider| G[(Gemini)]
  K -->|enqueue in tx| Q[(pg-boss queue)] --> WK[worker]
  WK --> W
  WK --> L
  K --> R[listing: readiness<br/>ProductChannelState]
  K -->|chosen channels| CH[channels: marketplace publish]
  S[subscriptions: feature switch] -.checked by.- L
```

## Decisions

**D1 — A draft is a state of the product, not a separate record.** A new `Product` row is made at
the first photo or word, with a nullable "went live at" timestamp beside `archivedAt`: null means
draft. Why: every child a draft needs already hangs off `productId`, so photos, answers, stock,
readiness, copy-from and the completeness job work on a draft unchanged; a separate record would
duplicate all five and be converted at Go live. `AVAILABLE` gains "has gone live", so every buyer
read that already spreads it hides drafts with no further change. Rejected: a separate draft
record (the spike's first leaning, before chat, bulk and readiness all had to work on drafts).
Costs, for listing-drafts' TRD: the columns a draft may lack (slug, description, price, category,
thumbnail) become nullable, held non-null for every live product by a database check rather than
by fake values; and every non-buyer reader of `Product` (channels' stock push, feeds, analytics,
promotions, bidding, payouts, cart, wishlist) is audited for drafts. Needs ADR "a product is a
draft until it goes live" (ADR-0029 deferred the third state to the feature that needs one).

**D2 — Go live is one catalog command.** In one transaction it checks programme Q12's minimum on
the server, makes the slug from the name then (Invariant 4; listing-drafts Q4), sets the
timestamp, and enqueues the completeness refresh. Marketplace publishing is enqueued per channel
the seller chose (go-live-preview), never in the same step: a marketplace's failure never undoes
BBC. Shared by form, chat and bulk ("go live on a selection" is the same command per product).

**D3 — Autosave writes the draft through catalog's one repository.** Changed fields only, sent
when a field is left, a step changes or after a few seconds of quiet — not per keystroke (D8 of
ADR-0038). Each write is compare-and-set on the version the client last saw (product-form Q11), so
chat and form on two devices cannot silently overwrite each other. Edits to live products keep
today's save and device draft (listing-drafts Q5).

**D4 — AI text has its own port beside the image port: `server/content/writing/`.** Same rules as
ADR-0076: callers speak in purposes (`LISTING_DRAFT`, `ANSWER_READ`, `BULK_GROUPING`,
`TRANSCRIBE`), one adapter per provider API on plain `fetch`, models are registry entries with a
dated price rule, a ledger row per call written before the call with cost in paise at the day's
stored rate, fallback on availability and never on refusal. Its own ledger table, because the
image `Generation` row is shaped by aspect, size and output files. The model for each purpose is
read through a settings seam: Gemini Flash today (programme Q7), the platform configuration when
it lands (programme Q8). The port knows nothing about products, as the image port knows nothing
about listings. Needs ADR "AI text goes through one port" (extends ADR-0076).

**D5 — Every AI reply is untrusted input.** It is asked for in a JSON schema and parsed with Zod
against closed sets: a category must be one of ours, an answer one of the type's permitted
answers, a field one the assistant may fill (ai-listing-assist Q1, Q2). Anything else is dropped,
not repaired. Price, stock and weight are only ever read from the seller's own words and shown back
for a tap (programme Q18).

**D6 — One AI budget guard, asked before every call.** Per shop and per day it counts products
drafted (programme Q4); for the platform it sums the month's cost (programme Q6). Whether these
share a ceiling with image enhancement's limits is programme Q21. The feature switch is a new
`FEATURE` key in `server/subscriptions/feature-access.types.ts`, free for every shop for now
(programme Q5). A refusal by the guard is a message to the seller, never a greyed control.

**D7 — One product: in the request. Many, or slow: on the worker.** Drafting one product from
photos and notes runs in the seller's request with a short timeout, so the fields appear in
seconds; a timeout leaves the form as it was (ai-listing-assist R9). Bulk grouping, bulk drafting
and transcription are jobs enqueued with their batch or draft, grouped by shop so one seller's 50
photos cannot starve another (ADR-0038 D7). The app learns of their progress by reading the batch
or draft at a modest interval; push to the browser is not built until polling proves too slow.

**D8 — The orchestration lives in listing.** Listing already owns what a product is described in
and what each channel still needs, so it owns the assistant: building the request to the writing
port from catalog's draft and the type's vocabulary, applying the reply through catalog's draft
commands, and asking what is missing. Content's port stays generic; catalog stays the one writer
of `Product` (Invariant 5).

**D9 — Questions come from readiness, not from the model.** A question is a `ListingQuestion`: the
fact, its label in the type's words, its permitted answers, single or many. Listing computes them
from the draft's readiness for BBC first, then for the shop's channels; asking costs nothing
(programme Q17). One question card renders them in the bulk queue, the chat and the form's review.
The DTO is a contract in `docs/contracts/listing.md`.

**D10 — The product is the truth; the conversation is a log.** A product's chat is one
conversation row with its messages, owned by listing and keyed by the product. A message records
what was asked, what the seller answered and which fields that changed; it never holds a value the
product does not. Switching to the form and back loses nothing because both edit the product.
Which fields the assistant wrote and the seller has not yet touched is kept on the draft and
cleared on edit or Go live (ai-listing-assist R6); facts reuse the origin `fill-facts.ts` records.

**D11 — A bulk batch is a catalog aggregate.** Catalog already owns bulk import. A batch holds the
uploaded photos, the proposed groups (with "Not sure", programme Q16, and colour families, Q15),
its state, and the drafts it made. Uploading goes through catalog's media seam to R2 as photos do
today; the batch is the job's ledger row (ADR-0038 D2).

**D12 — Voice is a private upload, transcribed on the worker.** A note is stored as a media asset
no buyer can reach (programme Q9), transcribed through the writing port, and the transcript feeds
the same drafting as typed notes. How long audio is kept is voice-input's to decide.

**D13 — Every new route is classified for rate limiting** (ADR-0063): AI-calling routes under a
per-shop policy, autosave under a generous one.

**D14 — Success is recorded from the first subfeature.** listing-drafts records, per product: when
the draft started, when it went live, active editing seconds (summed by autosave, idle time
excluded), and how it was made (form, chat, bulk, spreadsheet, copy). The writing ledger records
cost per product. At Go live the assistant records which drafted fields were kept unchanged.
Because drafts ship before any AI, the form's own numbers become the baseline the AI parts are
measured against. Reading them is a saved query until an admin widget is built (programme Q25).

## Who owns what
| Domain | Owns in this programme |
|---|---|
| catalog | Draft state, autosave, Go live, slug at Go live, bulk batches, photo and audio upload |
| listing | The assistant: orchestration, questions, conversation, field marks, readiness for drafts |
| content | The writing port, its ledger, the AI budget guard |
| subscriptions | The feature switch |
| channels | Publishing to the marketplaces chosen at Go live |
| shared/jobs | The job specs for grouping, bulk drafting and transcription |

## Failure modes
| What fails | What the seller sees | What the system does |
|---|---|---|
| Gemini slow or down | "Couldn't write this just now — fill it in yourself or try again" | Ledger row marked failed, no charge recorded, form unchanged |
| Photo refused by the model | "We couldn't use this photo — try another" | Stops; no other model tried (ADR-0076 D4) |
| Reply doesn't parse or names an unknown category or answer | The fields that did parse; the rest stay empty | The rest dropped, never repaired (D5) |
| Shop's daily limit or platform cap reached | How many are left, or that drafting is resting, and when it returns | Guard refuses before any call (D6) |
| Worker down during bulk | The batch shows "Waiting" with its age | Jobs wait in Postgres; nothing lost (ADR-0038 D4) |
| Two devices edit one draft | "This draft changed on another device" with the newer copy and their changes re-applied | Compare-and-set refuses the stale write (D3) |
| A draft leaks to a buyer | Must not happen | `AVAILABLE` plus the reader audit and its census test (D1) |
| Marketplace publish fails after Go live | Live on BBC; the marketplace shows its own problem to fix | Per-channel job, retried; BBC untouched (D2) |

## ADRs this needs
1. A product is a draft until it goes live (D1, D2) — written with listing-drafts' TRD.
2. AI text goes through one port, like pictures (D4, D5) — written with ai-listing-assist's TRD.

## What each subfeature's TRD (the low-level design) decides
| Subfeature | Decides |
|---|---|
| listing-drafts | Columns made nullable and the database check; the reader audit; autosave cadence and version; Go live command; metrics columns (D14) |
| ai-listing-assist | Writing port, ledger table, Flash price rule and tokens per photo; prompt and reply schema; budget guard storage; timeout |
| bulk-photo-drop | Batch table and states; grouping job; upload resumption; the question card's answer-for-all |
| listing-chat | Conversation and message tables; question ordering; free-text reading; "same as" picker |
| go-live-preview | Ready card and preview; channel choice; per-channel publish jobs |
| voice-input | Recording format and limits; transcription job; audio retention |
