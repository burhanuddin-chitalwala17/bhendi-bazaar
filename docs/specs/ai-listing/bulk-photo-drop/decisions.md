# Decisions — ai-listing/bulk-photo-drop

- **Verified:** 2026-12-13

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented ones (ADR-0062).
> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids. The
> programme's decisions (../decisions.md) bind here and are not repeated.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | How many batches may a shop have open? | One; a second "Add many products" opens it | Claude · reversible | 2026-12-13 | One queue is easier to follow on a phone, and the per-shop limits already bound the work | decided |
| Q2 | What if grouping or a suggestion fails? | Grouping: every photo in one group to sort by hand. A suggestion: the draft is still made, marked "write it yourself", with its questions | Claude · reversible | 2026-12-13 | Photos are never lost and the seller is never stuck behind the AI (programme Q16, Q32) | decided |
| Q3 | What if a limit is reached part-way through a batch? | The remaining groups become drafts without suggestions, and the queue says which and why | Claude · reversible | 2026-12-13 | The seller's grouping work is kept; only the costly part stops (programme Q32) | decided |
| Q4 | Which half-price tier for background work? | The Flex tier (half price, Google's target about 1–15 minutes, preview, best effort), falling back to the standard price when a Flex call is dropped or slow, so a batch still finishes in minutes. Not the Batch tier, whose target is up to 24 hours | Owner | 2026-12-13 | Programme Q37 chose a half-price tier; Batch's turnaround would leave a seller's queue empty for a day. Google's flex-inference and optimisation docs, read 2026-12-13. Was: open, recommended | decided |
| Q5 | How are photos grouped: one call over all photos, or in pieces? | For the TRD, at medium resolution, within the shop's spend (programme Q32, Q38) | Claude · reversible | 2026-12-13 | A technical choice of cost against accuracy; the spec fixes only what the seller sees | open |
| Q6 | Which channels does putting a selection on sale use? | Bhendi-Bazaar.Com, plus each product's marketplaces that are ready, shown as counts per channel in one confirmation | Claude · reversible | 2026-12-13 | The same rule as one product (programme Q10, sale-preview), without twenty separate choices | decided |
| Q7 | More than 50 photos, or several batches at once? | Not in this feature | Claude · reversible | 2026-12-13 | Phone uploads and one queue first (programme Q14) | parked |
| Q8 | Photos shared in from WhatsApp or the gallery's share button? | Not in this feature | Claude · reversible | 2026-12-13 | A new way in, needing the app to accept shares | parked |
| Q9 | May price be set once for several products? | Yes, for a ticked selection, shown back per product to confirm | Claude · reversible | 2026-12-13 | Colours of one design usually share a price; confirmation keeps it the seller's (programme Q18) | decided |
| Q10 | Can an "Apply to these" answer be undone? | Yes, the last such answer, for every product it changed | Claude · reversible | 2026-12-13 | One wrong tap would otherwise spread to twenty products | decided |

## Parked (Later)
- Q7 — Larger or parallel batches: BACKLOG, Phase 12.
- Q8 — Photos shared in from other apps: BACKLOG, Phase 12.
