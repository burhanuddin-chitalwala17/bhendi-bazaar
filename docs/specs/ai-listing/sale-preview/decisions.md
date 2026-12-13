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
| Q7 | Which marketplaces can be ticked at Put on sale? | Those a listing can be made for from here today: Amazon only. Flipkart (made in its Seller Hub, then linked) is listed and explains this on tap; Meesho can't be connected today, so it isn't shown; each becomes tickable when its create exists | Claude · reversible | 2026-12-13 | R7 starts a listing "the way Put on Amazon does today", and only Amazon's provider can create (`listingRules.canCreate`); prototype screens 8 and 18 drew Flipkart tickable as shape | decided |
| Q8 | What does On sale now offer? | Share on WhatsApp and Copy link with the shop's link, the channels' states, then Add another product, Copy this one and Back to products; today's View product goes, since the channel list sits on this screen and Back to products is one tap from it | Claude · reversible | 2026-12-13 | Prototype screen 9, keeping product-form Q16's Copy this one for sellers adding many | decided |
| Q9 | Amazon finds pages like the product when it is sent. What then? | Its row reads "Amazon has pages like this — choose one or make a new page." and Choose opens today's create flow at that choice; with no match, a new page is made as today | Claude · reversible | 2026-12-13 | Today's create asks this choice of the seller; guessing it would list on the wrong page | decided |
| Q10 | The spec's "Needs your attention" on the shop's home is which list? | Today's "Needs you now" list, with one line per refusal or one per marketplace when several | Claude · reversible | 2026-12-13 | One list of things waiting on the seller; a second heading would split it | decided |
| Q11 | Which words name a marketplace's state after the sale? | Today's channel status words ("Pending · waiting for Amazon's answer", "Live on Amazon · checked {when}", "Needs attention · {n} problems", Paused, unanswered, last change not taken, Suppressed, needs reconnecting), and "Where it's selling" replaces today's "On marketplaces" section on the product's page rather than sitting beside it | Claude · reversible | 2026-12-13 | One set of words for one state across the app; "Live" there describes the marketplace, not our Put on sale (programme Q34). Two sections would show the same listing twice | decided |
| Q12 | Opening Preview on a product on sale with unsaved changes — save them? | No. The unsaved values are shown, labelled "Not saved yet — buyers see the saved version"; on a draft, a quiet draft save runs first as anywhere else | Claude · reversible | 2026-12-13 | A product on sale is never written by a quiet save (hld.md D3); opening a preview must not change what buyers see | decided |
| Q13 | A product in a family (variants) with Amazon ticked? | Amazon lists a family together, so its row reads "Lists with its family" and can't be ticked; the sheet says to put it on sale here, then "Put the family on Amazon" from its page as today | Claude · reversible | 2026-12-13 | Today's family create is its own act; sending one member alone would make a page Amazon later refuses | decided |
| Q14 | Put on sale with Amazon ticked: does today's "Review and create" step still come first? | No. The listing is made and sent with the product's own details; ticking Amazon on a button that names it ("Put on sale · Bhendi-Bazaar.Com and Amazon") is the confirmation. A choice of pages (Q9), a missing category or barcode still stop and ask | Claude · reversible | 2026-12-13 | R7 asks one tap; the preview just shown is the review. The steps that need a seller's choice keep it | decided |

## Parked (Later)
- Q4 — Price per marketplace here: no plan; channel-listings covers it.
- Q5 — Feeds chosen per product: BACKLOG, Phase 12.
