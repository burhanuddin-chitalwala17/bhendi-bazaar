# Decisions — ai-listing/listing-drafts

- **Verified:** 2026-12-13

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented ones (ADR-0062).
> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids. The
> programme's decisions (../decisions.md) bind here and are not repeated.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | Is a draft a state of the product, or a separate record that becomes a product at Put on sale? | A state of the product, with the states, predicate, sale gate and release steps of programme hld.md D1, and a new ADR | Owner | 2026-12-13 | Photos, answers, stock and readiness all hang off the product; accepted with the HLD (programme Q24). Was: decided by Claude, pending Q24 | decided |
| Q2 | Can a product be put on sale with no stock? | Yes: stock must be recorded at a location, and zero is allowed | Owner | 2026-12-13 | Made-to-order and listing before stock arrives are deliberate today (product schema); programme Q12. Was: at least one unit, by Claude | decided |
| Q3 | What does removing a draft do? | It leaves the seller's lists; photos stay in the library; the measure record and any money record stay | Owner | 2026-12-13 | Deleting outright would erase abandoned drafts from M2 and touch records of AI spend (ADR-0020). Was: deleted outright, by Claude | decided |
| Q4 | When is the web address made? | At Put on sale, from the name then | Claude · reversible | 2026-12-12 | Invariant 4 freezes a slug once made; a draft's first name is often "test" or a typo | decided |
| Q5 | Do edits to a product on sale become drafts too? | No: saved at once as today, unsaved changes kept on the device (product-form Q10) | Claude · reversible | 2026-12-12 | The problem is unfinished new products; staging edits is a second outcome | decided |
| Q6 | Who may tap Put on sale? | Any shop member who may add products, and the team on the shop's behalf, recorded like a team edit | Claude · reversible | 2026-12-12 | The same people who could put it on sale by saving today | decided |
| Q7 | Spreadsheet rows short of the minimum: refused, or kept as drafts? | Not in this feature; they are refused as today | Claude · reversible | 2026-12-12 | A change to bulk-catalog-upload; bulk-photo-drop may want it first | parked |
| Q8 | Are drafts left untouched for months cleared? | Not in this feature | Claude · reversible | 2026-12-12 | No evidence yet that they pile up; about 30% of drafts may stay (M2), so the ADR notes it | parked |
| Q9 | Does listing-drafts have a feature switch? | No. Undoing it is a release; the programme's switches are for the AI subfeatures | Claude · reversible | 2026-12-13 | Turning drafts off with drafts in existence has no safe meaning (hide them, sell them?) | decided |
| Q10 | What do the bulk sheet and marketplace import make? | Products on sale as today: complete sheet rows on sale, incomplete refused; an update by SKU never puts a draft on sale; marketplace import on sale, or archived where it is today | Claude · reversible | 2026-12-13 | Both already produce complete products and are their own features; programme Q11 is about the form and chat | decided |
| Q11 | What happens to an unsaved new product kept on a device from before the release? | Offered once to carry on; carrying on makes it a draft | Claude · reversible | 2026-12-13 | product-form Q10's device draft holds real work on release day | decided |
| Q12 | Does a draft count as the setup list's "add a product"? | No: Put on sale does, and the share step follows it | Claude · reversible | 2026-12-13 | Sharing a shop whose only product is a draft shows buyers nothing | decided |
| Q13 | Is listing-drafts one feature or two? | One outcome; if the TRD's Delivery list passes six units, split into the draft state and sale gate first, then the Drafts list, home and measures | Claude · reversible | 2026-12-13 | ADR-0061's six-unit guide; the split keeps the buyer-safety half shippable alone | decided |

## Changes to shipped behaviour
Supersede rows are added to each file below when listing-drafts is built (ADR-0062); until then
these remain true of the code on main.
- own-store Q16 — live on first save: superseded by own-store Q27 (recorded now, as the owner's
  decision is made).
- product-form Q4 and R3 — "Put on sale" saves for the first time: it now puts a draft on sale.
- product-form Q5 — a refused "Put on sale" saves nothing: the draft is already saved.
- product-form Q10 and R8 — device draft and "Leave without saving?" on create: replaced by the
  server draft (R1, R16); kept for products on sale (R10).
- product-form Q16 — success screen "On sale now": unchanged in words, now after Put on sale.
- product-form Q17 — packed weight prefilled from the type: replaced in place (not yet built) by a
  suggestion the seller must tap (programme Q18).
- product-form parked Q24 (server drafts) and Q28 (time to list): built here, replaced in place.

## Parked (Later)
- Q7 — Spreadsheet rows as drafts: BACKLOG, Phase 12 (with bulk-photo-drop).
- Q8 — Clearing stale drafts: BACKLOG, Phase 12.
