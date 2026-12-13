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
| Q11 | The products header already has "Add many at once" (the spreadsheet). What do the two bulk ways say? | Recommend: "Add a product" and "Add many products" (photos) side by side, as the prototype shows; the spreadsheet becomes "Upload a spreadsheet", a link under them and on the photo screen; the admin's shop page, whose "Add many" opens the spreadsheet, says "Upload a spreadsheet" too | Owner | 2026-12-13 | Two buttons both saying "many" would be guessed between; naming a shipped entry is the owner's | open |
| Q12 | Where does a batch live? | One route, `/org/[orgId]/products/photos`, showing the open batch at its stage (pick, sorting, groups, queue) | Claude · reversible | 2026-12-13 | One open batch (Q1) means one address that always resumes it | decided |
| Q13 | What if sorting waits a long time (worker down)? | It shows "Waiting to start · {age}"; after 30 minutes it offers "Sort them myself", putting every photo in one group | Claude · reversible | 2026-12-13 | The seller is never stuck behind the AI (programme Q32, Q45); jobs wait safely (ADR-0038) | decided |
| Q14 | How is a selection chosen for Put on sale? | Each queue row has a tick; "Put ready ones on sale" ticks the ready ones, and any row can be ticked or unticked; the confirmation counts only those that hold the minimum | Claude · reversible | 2026-12-13 | R10 and A8 put on sale a selection that may include unfinished products; the prototype's single button is the common case | decided |
| Q15 | Are stock, packed weight and MRP set once for a selection too? | Yes, with the same card and confirmation as price (Q9), shown back per product | Claude · reversible | 2026-12-13 | R8 names all four; one way to set them is easier to learn | decided |
| Q16 | What does putting a selection on sale show when some products fail on their own (hld.md D2 leaves it here)? | Each product is its own Put on sale: the result counts those on sale, those still short of the minimum (left in the queue), and those that failed for another reason, with "Try again for these {f}"; "Nothing changed" is said only when none went | Claude · reversible | 2026-12-13 | One product's failure never undoes another's sale (programme Q45); the seller must know exactly which to retry | decided |

## Parked (Later)
- Q7 — Larger or parallel batches: BACKLOG, Phase 12.
- Q8 — Photos shared in from other apps: BACKLOG, Phase 12.
