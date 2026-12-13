# Decisions — ai-listing/listing-chat

- **Verified:** 2026-12-13

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented ones (ADR-0062).
> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids. The
> programme's decisions (../decisions.md) bind here and are not repeated.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | How are questions asked in the chat? | One at a time in a card with dots showing how many there are; picking an answer moves to the next; Back and Next (Skip when unanswered) move freely; after the last, a list of every answer with Change beside each, and Save answers applies them | Owner | 2026-12-13 | The owner's call from the prototype: one thing at a time is easiest on a phone, and the list lets the seller check before anything is saved. Was: up to three questions per card, each saved at once (Claude) | decided |
| Q2 | In what order are questions asked? | Bhendi-Bazaar.Com's minimum, then the type's questions, then each connected marketplace's, each in readiness order | Claude · reversible | 2026-12-13 | What blocks the sale first; marketplaces are optional extras (programme Q10, hld.md D9) | decided |
| Q3 | What can be undone? | Before saving, any answer, by Back or Change in the list; after saving, the last saved set of answers | Claude · reversible | 2026-12-13 | The review list now catches mis-taps before they are saved (Q1). Was: the seller's last answer | decided |
| Q4 | Does the chat answer anything other than this product's listing? | No; it points to Help | Owner | 2026-12-13 | Keeps cost and risk bounded and the chat on its one job; a general assistant is a different product. Was: open, recommended | decided |
| Q5 | What happens to a removed draft's chat? | It goes with the draft; its measures stay (hld.md D14) | Claude · reversible | 2026-12-13 | A chat about a product that no longer exists has no reader; the numbers are kept apart | decided |
| Q6 | Chat about orders, shipping or payments? | Not in this feature | Claude · reversible | 2026-12-13 | A different outcome and audience | parked |
| Q7 | One chat for several products at once? | Not in this feature; bulk-photo-drop's queue answers across products | Claude · reversible | 2026-12-13 | The queue already does this with the same card | parked |
| Q8 | Does an existing product open in chat or form? | The form, as today; its row offers "Chat" | Claude · reversible | 2026-12-13 | Programme Q2 makes chat the default for a new product; a seller editing a known product expects the form | decided |
| Q9 | What are the chat's addresses? | "Add a product" opens the chat at `/org/[orgId]/products/new` (no draft until the first change, as listing-drafts R1); "Switch to form" there opens the same new product in the form; once the draft exists, `/org/[orgId]/products/[id]/chat` and the form at `…/[id]/edit` | Claude · reversible | 2026-12-13 | Chat is the default for a new product (programme Q2) and needs no record before a change; one address per product after | decided |
| Q10 | Where does the photo sheet's quality note ("both look clear and bright") come from? | Checks on the phone only (size, brightness, blur), never an AI call; with nothing to say, it shows only the count | Claude · reversible | 2026-12-13 | Programme Q17 allows AI calls only for reading photos into a suggestion; a note before the seller asks must cost nothing | decided |
| Q11 | While suggestions are paused, are typed answers kept and read later, as prototype screen 12 says? | No: the chat asks for a tap instead and reads nothing later; the typed message stays in the chat | Claude · reversible | 2026-12-13 | R13 asks for taps; reading a backlog when the limit lifts would spend the next period's allowance unasked | decided |
| Q12 | What does "I'll write it myself" or "Fill it in myself" do in the chat? | The chat asks the minimum's questions in turn, starting with "What is it? Give it a short name."; a typed name is taken as written, with no AI call | Claude · reversible | 2026-12-13 | The minimum must be reachable without the AI (programme Q32, Q45); a name needs no reading | decided |
| Q13 | On a draft, what does saving marketplace answers do? | Saves them; the marketplaces they make ready are ticked when the seller puts it on sale (sale-preview). On a product on sale, saving sends it to them | Claude · reversible | 2026-12-13 | A draft is never sent to a marketplace (programme hld.md D1); the act that sends is Put on sale | decided |
| Q14 | Where do a card's picks live before Save answers, and what does Switch to form do with them? | On this device, kept if the seller leaves or closes the app; Switch to form saves the picks so far first ("Your {n} answers so far are saved."), so the form shows every answer (R10, A9) | Claude · reversible | 2026-12-13 | Q1's review list catches mis-taps while the seller stays in the chat; leaving it for the form is a decision to keep what was picked | decided |
| Q15 | Which words come in the seller's language, and how? | The chat's own sentences only, as fixed text in English, Hindi, Gujarati, Urdu and Hinglish (written with the build, checked by someone who reads each before release), in the language of the seller's latest read message; English before any, and while reading is paused. Cards, answers and buttons stay English | Claude · reversible | 2026-12-13 | Programme Q3 and Q27; writing each reply with the AI would cost a call per turn (programme Q17) | decided |
| Q16 | "₹500 for 3": when the seller says it's for a set, what is saved? | Recommend: the product is the set, priced ₹500, with "Set of 3" recorded; the per-piece figure is shown only as a guide and never saved, so no rounding ever reaches a price | Owner | 2026-12-13 | Money (Invariants 1, 3): ₹167 × 3 is ₹501, so a per-piece price can't represent the set exactly | open |

## Parked (Later)
- Q6 — Chat about orders and shipping: BACKLOG, Phase 12.
- Q7 — A chat across products: covered by bulk-photo-drop; nothing further planned.
