# Decisions — ai-listing/sale-preview

- **Verified:** 2026-12-13

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented ones (ADR-0062).
> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids. The
> programme's decisions (../decisions.md) bind here and are not repeated.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | Which preview is shown? | The existing buyer preview of the product form, from what is saved, at full screen on a phone and beside the form on a computer | Claude · reversible | 2026-12-13 | One preview, already built (product-form Q19); a second would drift | decided |
| Q2 | Can marketplaces be added after the sale? | Yes, from the product's page, through the same "Where it will sell" list | Claude · reversible | 2026-12-13 | Readiness changes over time; a seller shouldn't have to decide everything at the first sale | decided |
| Q3 | A shop without the Channels plan? | Its marketplaces are listed and explain the plan on tap; never hidden or greyed out | Claude · reversible | 2026-12-13 | ADR-0053; the existing feature check decides it (subscriptions) | decided |
| Q4 | A different price per marketplace from this screen? | Not in this feature; it stays on each listing screen (channel-listings) | Claude · reversible | 2026-12-13 | Price per channel is a seller's deliberate act, already built where it belongs | parked |
| Q5 | Choosing feeds per product? | Not in this feature; feeds follow the shop's setting (shopfront-feeds R5) | Claude · reversible | 2026-12-13 | Feeds are a shop-level choice today; per product would be a change to a shipped feature | parked |
| Q6 | When does the ready card show? | The first time a draft holds the minimum, and again whenever the seller opens it while it does | Claude · reversible | 2026-12-13 | Seen at the moment it becomes true, and findable after | decided |

## Parked (Later)
- Q4 — Price per marketplace here: no plan; channel-listings covers it.
- Q5 — Feeds chosen per product: BACKLOG, Phase 12.
