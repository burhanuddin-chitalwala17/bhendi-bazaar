# Decisions — bulk-publish

- **Verified:** 2026-11-22

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only
> implemented ones ([ADR-0062](../../adr/0062-a-decision-is-replaced-until-it-is-implemented-and-superseded-after.md)).
> Owner decides money, policy, irreversible data, external commitments, taste. Claude decides the
> rest, marked `Claude · reversible`. Binding here: social-selling Q102; marketplace-integration
> Q44; marketplace-publish Q2, Q7, Q9, Q11, Q12 (implemented, kept as they are).

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | How does "see every change before it is sent" (marketplace-publish Q2) hold for hundreds of products? | A grouped review (so many new listings, so many changes, so many left out with why) in which every product has a checkbox: all ready ones ticked, any group or product untickable, any product opening to its full old-against-new view. Send sends only what is ticked | Owner | 2026-11-22 | Keeps the rule's purpose (nothing reaches a marketplace unseen) without 300 screens; the owner wants each product selectable | decided |
| Q2 | How does a product get its Amazon page in bulk? | Suggested per product (a barcode match "Sell on this page", otherwise "Create a new page"; a family as a family), with one tap to accept every suggestion and any one changeable | Owner | 2026-11-22 | marketplace-publish Q7 asks the shop per product; a suggestion keeps the shop's choice, at one tap for the many | decided |
| Q3 | Where does the screen live, and what does it orchestrate? | One screen per channel, opened from the channel's card and the Products page; it calls readiness-fix's pages and marketplace-publish's create and send, and adds no second way to fix or send | Claude · reversible | 2026-11-22 | Built pieces are kept, not rewritten (owner, 2026-11-22) | decided |
| Q4 | What is "left out by the shop" (R1) on a marketplace, where no per-channel opt-out exists? | A product the shop has taken off sale (archived; ADR-0029), the same rule WhatsApp's catalogue keeps off as not live. Counted, never sent, never in a fix group; a listed product the shop archived counts as left out. Every channel counts the shop's products, WhatsApp included: one with no catalogue row yet is ready. "There" on a marketplace is a live mirror link or a `PlatformListing` we sent or are sending (refines D1, which named only `PlatformListing`) | Claude · reversible | 2026-12-04 | The only choice the shop already makes about a product's sale; a per-channel opt-out would be a second way to leave one off (Q3) | implemented (unit 1) |
| Q5 | How are "no photo" and "photo too small" judged for a marketplace? | On the main image as a marketplace gets it: the first real photograph in gallery (`position`) order (improve-with-ai R11), measured against content's channel rule (`channelFitService.tooSmall`). Every photo AI-made is its own group, as on WhatsApp; a photo never measured is not counted too small; a missing description is a group. Readiness's problems join as their own groups: missing fact and unmapped answer per fact, no category, missing field per field | Claude · reversible | 2026-12-04 | Readiness judges facts only; the photo and text checks are the ones the send and WhatsApp already apply, read from the one rule | implemented (unit 1) |
