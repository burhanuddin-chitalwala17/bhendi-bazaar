# Decisions — ai-listing/listing-drafts

- **Verified:** 2026-12-14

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
| Q9 | Does listing-drafts have a feature switch, and how is it undone? | No switch. It ships in two releases (Q13); rolling back the second to the first is safe, and once drafts exist nothing older may serve, so a problem is fixed forward | Claude · reversible | 2026-12-13 | Code from before drafts would show every draft to buyers and crash on a draft's empty price (programme hld.md D1). Was: "undoing it is a release" | decided |
| Q10 | What do the bulk sheet and marketplace import make? | Products on sale as today: complete sheet rows on sale, incomplete refused; an update by SKU never puts a draft on sale; marketplace import on sale, or archived where it is today | Claude · reversible | 2026-12-13 | Both already produce complete products and are their own features; programme Q11 is about the form and chat | decided |
| Q11 | What happens to an unsaved new product kept on a device from before the release? | Offered once to carry on; carrying on makes it a draft | Claude · reversible | 2026-12-13 | product-form Q10's device draft holds real work on release day; the offer names the device, not "this phone" | decided |
| Q12 | Does a draft count as the setup list's "add a product"? | No: Put on sale does, and the share step follows it | Claude · reversible | 2026-12-13 | Sharing a shop whose only product is a draft shows buyers nothing | decided |
| Q13 | Is listing-drafts one feature or two? | One outcome, two releases: first the safety work (columns, predicate, sale gate, quote and attach refusals, archive skipping drafts), creating no draft; then drafts, autosave, Put on sale, the Drafts list, home and the measures | Claude · reversible | 2026-12-13 | Each release stays near six units (ADR-0061), the safety half ships alone, and the measures start with the first draft as Q33 needs. Was: left to the TRD | decided |
| Q14 | How do the product list's tabs and badges change? | "All" becomes "On sale · {n}" (it never counted drafts) and "Drafts · {n}" joins between Sold out and Archived; Low stock and Sold out stay though prototype screen 1 omitted them; the on-sale badge "Live" becomes "On sale"; the admin's list gains the same tab | Claude · reversible | 2026-12-13 | "All" beside a Drafts tab would read as including drafts; "Live" is the word programme Q34 retired. The prototype fixed the shape, not the shipped filters | decided |
| Q15 | Where does Continue open a draft, and in what order is the Drafts list? | At the step the seller last left, else the first step with something missing; the list is newest change first | Claude · reversible | 2026-12-13 | "Picks up where you left off" (prototype screen 1); the draft last touched is the one being worked on | decided |
| Q16 | What does Put on sale do offline? | Waits with the screen open and goes when the connection returns; leaving the screen cancels it | Claude · reversible | 2026-12-13 | R5 says it waits; a sale that fires hours later after the seller walked away would surprise them | decided |
| Q17 | How is zero stock told (R4, A5)? | A line on Review and on On sale now, never a confirmation to tap through | Claude · reversible | 2026-12-13 | Zero is allowed (Q2); an extra tap would gate what readiness only advises (ADR-0053) | decided |
| Q18 | Does a refused Put on sale open the step directly, or a sheet first? | The "Almost there" sheet lists what is missing while the form opens the first missing step behind it; "Go to" focuses the field | Claude · reversible | 2026-12-13 | The signed-off prototype (screen 11, programme Q43); the seller sees everything left at once instead of one field at a time. Keeps product-form Q5's landing step | decided |
| Q19 | Today's screens say "Bhendi Bazaar team" (product-form Q14); new copy says "Bhendi-Bazaar.Com team". Rename the shipped label too? | Yes: "Bhendi-Bazaar.Com team" everywhere, a copy-only change made with this part | Owner | 2026-12-13 | One name everywhere (programme Q34). Was: open, recommended yes | decided |
| Q20 | When the save that Put on sale makes first (R5) is refused on a field outside the minimum (SKU, sale price), does it go on sale? | No: Put on sale stops and shows the field's reason; the seller fixes it or clears it and taps again | Claude · reversible | 2026-12-13 | Going on sale with the last saved copy would leave the seller's newest typing unsaved behind a product on sale | decided |
| Q21 | Which actions follow Put on sale in this part? | Today's success screen (product-form Q16), its words unchanged; the prototype's "Copy link" and "Back to products" and the per-channel lines arrive with sale-preview | Claude · reversible | 2026-12-13 | One success screen at a time; sale-preview owns what screen 9 adds | decided |
| Q22 | hld.md D13 puts new org routes under the AI listing feature. Are the draft routes paid? | No: `{ core: FREE }`. Drafts are how every product is made, not an AI feature; only routes that call a model are `AI_LISTING`. hld.md D13 amended to say so | Claude · reversible | 2026-12-13 | A shop without the AI feature must still be able to add a product (TRD review) | decided |
| Q23 | Does `POST /api/org/[orgId]/products` (create straight onto sale) survive release N+1? | It is retired from the org portal in N+1: the form is its only caller and moves to drafts, and keeping it would leave a second way onto sale that skips the minimum (ADR-0088). The admin's and the services' creators (sheet, marketplace) stay | Claude · reversible | 2026-12-13 | Put on sale is one command (ADR-0088) (TRD review) | decided |
| Q24 | Where is "the step they last left" (Q15, ux.md journey 1) kept, so another device opens there? | `Product.draftStep`, a nullable column from the form's closed set of step keys, sent with autosave, cleared at Put on sale | Claude · reversible | 2026-12-13 | It is the draft's state, read on every device; the measure row is write-only (TRD review) | decided |
| Q25 | Where do `OnSale`, `toOnSale` and its list and single-row forms live (TRD D3 says catalog's read repository)? | In `server/catalog/product.visibility.ts`, beside the predicate they enforce; the read repository's reads use them | Claude · reversible | 2026-12-14 | U3's other domains must narrow their own product includes, and only catalog's public surface may be imported there; the read repository is not on it (U2 build) | implemented (unit 2) |
| Q26 | U2 makes six columns nullable; the compiler then fails in about 30 files outside catalog, which the Delivery list gives to U3 (and U5's quote paths). Does U2 fix them? | Yes: every commit must typecheck (the environment's stop hook refuses a red `tsc`), so U2 narrows each one with the D3 forms: order lines, reviews, bidding events, ledger lines, offer targets and marketplace links `mustBeOnSale`, list reads included: a draft never reaches them (D6's refusals and Restrict keys), so one there is a defect worth a 500; cart and wishlist lists drop and log a line that does not narrow (D5); the seller console leaves drafts out until U10 and U11 widen it. U3 is left to check those choices, not to make them | Claude · reversible | 2026-12-14 | A unit that leaves the tree red hands the next one a broken baseline; the narrowing is mechanical once the forms exist. Was: U2 leaves typecheck red outside catalog for U3 (U2 build) | implemented (unit 2) |

## Changes to shipped behaviour
Policy: a decision the owner reverses is superseded at once (own-store Q16 by Q27); a row whose
behaviour is built is superseded in its own file when listing-drafts is built (ADR-0062).
- own-store Q16 — on sale at first save: superseded by own-store Q27.
- product-form Q4 and R3 — "Put on sale" saves for the first time: it now puts a draft on sale.
- product-form Q5, Q6 and A2 — a refused "Put on sale" opens the step with the first problem: kept
  (R5); what changes is that nothing typed is lost, because the draft is already saved.
- product-form Q10 and R8 — device draft and "Leave without saving?" on create: replaced by the
  server draft (R1, R17); kept for products on sale (R10).
- product-form Q16 — success screen "On sale now": unchanged in words, now after Put on sale.
- product-form Q17 — packed weight prefilled from the type: superseded by product-form Q37 (never
  prefilled), since asking for packed weight is built.
- product-form Q35 — every person's save bumps the version: autosave is a person's save, and the
  device adopts the version each save returns, so its own saves never conflict (programme hld.md D3).
- product-form parked Q24 (server drafts) and Q28 (time to list): picked up here.
- seller-onboarding R10 — sharing offered after the first product is saved: now after the first is
  put on sale (R18).
- The product list's "All" tab and "Live" badge: renamed "On sale", beside a new "Drafts" tab (Q14).
- The empty product list's "Add your first product and it goes on sale in your shop.": now says it stays a draft.

## Parked (Later)
- Q7 — Spreadsheet rows as drafts: BACKLOG, Phase 12 (with bulk-photo-drop).
- Q8 — Clearing stale drafts: BACKLOG, Phase 12.
