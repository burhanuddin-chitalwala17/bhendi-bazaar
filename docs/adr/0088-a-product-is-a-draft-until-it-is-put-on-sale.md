# ADR-0088: A product is a draft until it is put on sale

- **Date:** 2026-12-13
- **Status:** Accepted (owner, 2026-12-14)

## Context

Until now a product went on sale the moment it was first saved, so an interrupted seller either lost their work or sold half a listing. The ai-listing programme needs a product that exists, holds photos, answers and stock, opens on any device, and is seen and sold by nobody until the seller says so (ai-listing hld.md D1–D3). A product's photos, answers, stock and channel readiness are all children of `Product`, and "on sale" is read in about 80 places, many testing `archivedAt` directly. Autosaving such a product every few seconds would also clear the storefront cache store-wide on every save ([ADR-0065](0065-storefront-reads-are-shared-across-requests-and-cleared-by-the-tables-a-write-touches.md) D3).

## Decision

1. **A draft is a state of the same `Product` row**, marked by a nullable `putOnSaleAt` beside `archivedAt`. Null and null is a draft, set and null is on sale, set and set is archived; null with `archivedAt` set is refused by a database check. A draft is never archived, and a product on sale never returns to draft.
2. **Being on sale has one predicate in three forms** — a Prisma fragment, a SQL fragment and a check over a list of ids — and every reader of `Product` is classified as *on sale only*, *sees drafts on purpose* or *not a draft*, by a census test that also reads raw SQL. This extends [ADR-0029](0029-a-product-leaves-sale-by-archiving-not-deletion.md) D3, whose `AVAILABLE` fragment becomes `ON_SALE`.
3. **Anything not on sale is refused before money is computed**: by the sale gate in the order transaction, by every path that prices or quotes a product before that gate, and wherever a product joins another aggregate (promotion targets, bidding events, marketplace links, merges). A draft never enters a `Restrict` relation, so it can always be deleted.
4. **Removing a draft deletes its row** ([ADR-0029](0029-a-product-leaves-sale-by-archiving-not-deletion.md) D2 allows deletion where nothing depends on the product). Its photos stay in the library, and records keyed to it without a foreign key (measures, AI spend) remain.
5. **Fields a draft may lack are nullable, never faked**: name, slug, price, description, category, cover and weight. A draft is made with no weight, so its weight is never a default; the column keeps its default only for the creators that put a product straight on sale (bulk sheet, marketplace import). On a row made as a draft, a check requires them all once it is on sale; rows from before this decision, the bulk sheet and marketplace import are exempt and are never asked for them.
6. **Put on sale is one command and Bhendi-Bazaar.Com's condition of sale**, distinct from channel readiness, which still only advises ([ADR-0053](0053-readiness-advises-and-never-gates.md) D5). Under the row lock and a compare-and-set on the version seen, it checks the minimum (a photo, a name, a category, a price, stock recorded at a location — zero allowed — a packed weight entered, a description), makes the slug from the name at that moment, and sets `putOnSaleAt`. **Invariant 4's slug is therefore generated at Put on sale, not at creation**, and `putOnSaleAt` joins the server-owned fields.
7. **The price history starts at Put on sale.** The trigger that records prices fires when a row goes on sale and when the price of a product on sale changes, never for a draft, and stays the history's one writer.
8. **Draft saves are quiet (amends [ADR-0065](0065-storefront-reads-are-shared-across-requests-and-cleared-by-the-tables-a-write-touches.md) D3).** Writes made inside a declared draft scope are tagged on the statement itself and clear no cached read. The scope refuses any statement that writes a table outside a short list of a product's own tables, and every product write in it carries the draft predicate, so a change to a product on sale is never silenced. Put on sale clears the cache as any save does.
9. **It ships in two releases.** The first teaches every reader, gate and writer about drafts and makes none; the second makes drafts. Once the second has run, no release older than the first may serve, because older code would show drafts to buyers.

## Alternatives

- **A status enum (`DRAFT` / `ACTIVE` / `ARCHIVED`)**, as Shopify and WooCommerce model it, and as ADR-0029 rejected while nothing drafted. It is the option most would pick now that something does. It loses because `archivedAt` is already read in about 80 places: an enum either duplicates it, with two columns that can disagree, or migrates every one of them in one change. Two timestamps with a check make the fourth combination impossible, which is what the enum would buy, and keep "since when" for free.
- **A separate draft table that becomes a product at Put on sale.** Clean for buyers, who could never meet one. Rejected because photos, answers, stock and readiness all hang off `productId`; a draft table would need a copy of each, or a move at Put on sale that rewrites every child and every media link in one transaction.
- **Drafts kept on the device only**, as the product form does today. Costs nothing on the server, but a draft cannot open on another device, cannot be made by the team or by a background job, and is lost with the phone.
- **Let draft saves clear the cache and budget them.** Simplest, and wrong at this rate: autosave every few seconds per seller would clear every cached product read continuously and bring back the metered-statement load the cache was built to stop.

## Consequences

- ✅ Every part of the ai-listing programme writes into one record, and switching between form, chat and bulk loses nothing.
- ✅ A buyer can reach a draft only through a reader the census failed to classify, and even then cannot buy it.
- ⚠️ Every new read of `Product` must choose a class; the census makes forgetting fail, not leak.
- ⚠️ Buyer code must use the narrowed on-sale type; a fallback default on a money field is a defect.
- ⚠️ Abandoned drafts accumulate; clearing them is parked (listing-drafts Q8).
- ⚠️ A rollback past the first release is forbidden once drafts exist; problems are fixed forward.
