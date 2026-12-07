# UX — social-selling/product-answers

- **Status:** Signed off 2026-11-23
- **Verified:** 2026-12-04
- **Prototype:** [prototypes/converse.html](../prototypes/converse.html), sections "What a buyer sees", "Inbox"
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [enquiry-autoreplies ux](../enquiry-autoreplies/ux.md), [inbox-core ux](../inbox-core/ux.md), [checkout-links ux](../../checkout-links/ux.md)

> "Price?" is the most common message a shop gets. The answer is a product card read live, with Buy
> now and See details, sent in seconds. The shop's only screen is a count on the Inbox that opens
> what still needs it; the rest is set with the other automatic replies.

## Journeys
1. **Price on a story (A1).** Buyer replies "price?" to the kurta story → within seconds the
   automatic bubble: "Cotton kurta, indigo · ₹899 (was ₹1,199) · In stock: S, M, L",
   then the Buy now and See details links (Q4) → buyer taps Buy now, picks M on the size step → checkout with
   that kurta in M (checkout-links).
2. **Which one? (A4).** "Price?" with nothing in view → "Which one do you mean?" with three product
   buttons from recent posts → tap → the card.
3. **Out of stock.** The card says "Out of stock right now" and **Tell me when it's back** → "We'll
   message you when it's back." (kept for notification-hub).
4. **On auction.** "This piece is in an auction right now and not for sale." with **See auction**.
5. **Something it can't answer.** "Is it pure cotton?" with no fabric fact → the greeting's
   handover: "Someone from the shop will reply as soon as they can" and Needs you.
6. **The shop's view (A5).** Inbox top strip, once a day's figures exist: "Yesterday · 18 product
   questions · 15 answered · 3 need you" → tapping "3 need you" opens those chats on their own page ([Q9](decisions.md), 2026-12-04).

## Screens
| Screen | Route / place | New or changed | Serves |
|---|---|---|---|
| Product answer bubble | Thread (as Automatic) | New | R3–R5 |
| Which-one buttons | Thread | New | R2 |
| Daily strip | Inbox list, above the filters | New | R7 |
| Switch | Auto-replies tab, "Answer product questions" with the line "Price, offer, sizes in stock and a Buy link, read live" | New | — |

## State matrix — Daily strip
| State | What the shop sees | Action |
|---|---|---|
| First use | Hidden until a day has figures | — |
| Success | "Yesterday · 18 product questions · 15 answered · 3 need you" | "need you" opens the list ([Q9](decisions.md)) |
| All answered | "Yesterday · 18 product questions · all answered ✓" | — |
| Off | Hidden; Auto-replies tab shows the switch off | — |
| Phone / tablet / desktop | One line that scrolls sideways on a phone; inline from `md:` | — |

## State matrix — "Need you" list ([Q9](decisions.md), 2026-12-04)
| State | What the shop sees | Action |
|---|---|---|
| Success | "Product questions that need you", "Yesterday's product questions that weren't answered automatically.", the chats as Inbox rows | Open a chat; Back to Inbox |
| Empty | "Nothing from yesterday needs you." | Back to Inbox |
| Error | "Couldn't load these chats." | Try again |

## Copy deck
- Card "<name> · ₹<price> (was ₹<list>) · In stock: <sizes>"; then the links "Buy now: <url>", "See details: <url>", one a line, no photo ([Q4](decisions.md), 2026-12-03).
- "Which one do you mean?"; "Out of stock right now", "Notify me when back" (a button holds 20 characters: [Q7](decisions.md), 2026-12-04), "We'll message you when it's back."
- "This piece is in an auction right now and not for sale.", "See auction".
- Strip "Yesterday · <n> product questions · <n> answered · <n> need you"; all answered "Yesterday · <n> product questions · all answered ✓".

## Sign-off
Signed off by the owner on 2026-11-23, after the senior UX review ([ux-review](../ux-review.md)) and the final cross-feature check.

The "Need you" list and the "all answered ✓" wording were added in unit 3 under [Q9](decisions.md) (Claude · reversible, 2026-12-04); signed off by the owner on 2026-12-04.
