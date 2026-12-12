# Decisions — ai-listing/listing-drafts

- **Verified:** 2026-12-12

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented ones (ADR-0062).
> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids. The
> programme's decisions (../decisions.md) bind here and are not repeated.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | Is a draft a state of the product, or a separate record that becomes a product at Go live? | For the TRD, with a new ADR either way (ADR-0029 left a third state to "whatever feature actually needs one"). The spike leaned to a separate record; the programme since added readiness, chat and bulk working on drafts, which favours a state on the product | Claude · reversible | 2026-12-12 | Storage shape is a technical decision; what tips it is how many readers must exclude drafts (R2) against how much must work on them | open |
| Q2 | Can a product go live with no stock? | No: at least one unit at a location | Claude · reversible | 2026-12-12 | A product live at zero shows out of stock on its first day; programme Q12 lists stock as needed | decided |
| Q3 | Can a draft be deleted, unlike a live product? | Yes, outright; its photos stay in the library | Claude · reversible | 2026-12-12 | ADR-0029 forbids deletion because orders refer to products; a draft has none | decided |
| Q4 | When is the web address made? | At Go live, from the name then | Claude · reversible | 2026-12-12 | Invariant 4 freezes a slug once made; a draft's first name is often "test" or a typo | decided |
| Q5 | Do edits to a live product become drafts too? | No: saved at once as today, unsaved changes kept on the device (product-form Q10) | Claude · reversible | 2026-12-12 | The problem is unfinished new products; staging edits is a second outcome | decided |
| Q6 | Who may tap Go live? | Any shop member who may add products, and the team on the shop's behalf, recorded like a team edit | Claude · reversible | 2026-12-12 | The same people who could make it live by saving today | decided |
| Q7 | Spreadsheet rows short of the minimum: refused, or kept as drafts? | Not in this feature | Claude · reversible | 2026-12-12 | A change to bulk-catalog-upload; bulk-photo-drop may want it first | parked |
| Q8 | Are drafts left untouched for months cleared? | Not in this feature | Claude · reversible | 2026-12-12 | No evidence yet that they pile up | parked |

## Parked (Later)
- Q7 — Spreadsheet rows as drafts: BACKLOG, Phase 12 (with bulk-photo-drop).
- Q8 — Clearing stale drafts: BACKLOG, Phase 12.
