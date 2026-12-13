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

## Parked (Later)
- Q6 — Chat about orders and shipping: BACKLOG, Phase 12.
- Q7 — A chat across products: covered by bulk-photo-drop; nothing further planned.
