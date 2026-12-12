# Decisions — ai-listing (programme)

- **Verified:** 2026-12-12

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented ones (ADR-0062).
> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids. These bind
> every subfeature and are not repeated in them.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | What order are the parts built in? | listing-drafts → ai-listing-assist → bulk-photo-drop → listing-chat → go-live-preview → voice-input | Owner | 2026-12-12 | Drafts are under everything; bulk is where the most time is saved, so it comes before the chat and reuses the question card | decided |
| Q2 | Chat or form? | Chat by default for a new product, form one tap away and always leading back; both edit one draft. Chat is guided: question cards with tappable answers, free text and voice as fallback | Owner | 2026-12-12 | Sellers think in conversation; chips beat typing for structured answers; one record makes switching free | decided |
| Q3 | What language? | The seller writes or speaks in English, Hindi, Gujarati, Urdu or Hinglish, and the chat replies in theirs; the listing is written in English | Owner | 2026-12-12 | Buyers search and marketplaces require English; the seller should never have to translate in their head | decided |
| Q4 | How many AI-drafted products may a shop make in a day? | 50 | Owner | 2026-12-12 | Covers a 50-photo bulk day (Q14); at most about ₹75 a shop a day at Flash prices (spike.md) | decided |
| Q5 | Free or paid? | Free for now, behind its own feature switch so it can move to a paid plan without a code change | Owner | 2026-12-12 | Every shop holds every feature today (#128); the cost per listing is small next to a sale | decided |
| Q6 | A platform-wide monthly AI spend limit? | ₹5,000 a month, changeable; past it, drafting rests for everyone until the month turns and says so | Owner | 2026-12-12 | One number stops a runaway bill whatever a bug or abuse does | decided |
| Q7 | Which model? | Gemini Flash from the start, chosen by configuration rather than code | Owner | 2026-12-12 | Quality first while sellers form their opinion; the difference is about ₹2 a product | decided |
| Q8 | One configuration source for the whole platform? | Its own brainstorm, in a separate session (2026-12-12); this programme reads its settings through whatever that decides | Owner | 2026-12-12 | A platform-wide question, not this programme's | parked |
| Q9 | A voice note buyers can play on the product page? | No | Owner | 2026-12-12 | Sellers would give phone numbers and move sales off the platform; every clip would need checking and storing | parked |
| Q10 | Where does Go live put the product? | On BBC at once; each connected marketplace is a choice, ticked already where the product is ready for it, which the seller confirms | Owner | 2026-12-12 | Marketplaces approve, fail and are a paid feature on their own clock; BBC is ours | decided |
| Q11 | Does the form also keep a new product as a draft until Go live? | Yes, the same as the chat. Supersedes own-store Q16 (live on first save) | Owner | 2026-12-12 | Two modes behaving differently would teach sellers nothing | decided |
| Q12 | What must a product hold to go live on BBC? | At least one photo, a name, a category, a price, stock, a packed weight and a description | Owner | 2026-12-12 | What a buyer needs to decide and the platform needs to ship; everything else is advice | decided |
| Q13 | What does an existing product's chat open with? | "Here's what buyers still want to know about this product", with its gaps as question cards | Owner | 2026-12-12 | A product made in the form or by spreadsheet has no conversation to return to | decided |
| Q14 | Bulk: how big is one batch? | Up to 50 photos or 20 products | Owner | 2026-12-12 | Reliable uploads on a phone; one sitting's work | decided |
| Q15 | Bulk: the same product in several colours? | Proposed as one family with a product per colour | Owner | 2026-12-12 | The form already supports families (variants R6); buyers see the colours together | decided |
| Q16 | Bulk: a photo the platform can't place? | It goes into a "Not sure" group for the seller to place; never dropped | Owner | 2026-12-12 | A lost photo is a silent failure | decided |
| Q17 | Which chat turns cost an AI call? | Only reading photos, a voice note or a free-text answer. The questions themselves come from the readiness checks and cost nothing | Claude · reversible | 2026-12-12 | Keeps a product near ₹2–4 at Flash prices instead of a call per turn | decided |
| Q18 | May the platform fill price, stock or weight? | Only from what the seller said or typed, shown back as a card to confirm with a tap. Never guessed | Claude · reversible | 2026-12-12 | Money is the seller's to state and the server's to hold (Invariants 1, 3); weight prices shipping | decided |
| Q19 | How fast must it be? | A seller reaches Go live on a typical product in under five minutes; timed with three to five real sellers on the prototype before the TRD is accepted | Claude · reversible | 2026-12-12 | The owner's worry is that it feels long; the only answer is to measure it | decided |
| Q20 | "Same as your last product": which product, in a fresh chat? | A picker, like copy-product: it suggests the shop's most recent product in the same category and lets the seller pick any other. It copies the answers to the type's questions only, never photos, price, stock or weight | Claude · reversible | 2026-12-12 | A new chat has no "last product" of its own, but the shop's catalogue does; the copy-product picker already exists and sellers know it | decided |
| Q21 | Image enhancement already has its own AI limits (300 per shop a month, ₹500 a day for the platform). Are listing drafts' limits (Q4, Q6) separate from those, or one shared AI budget? | **Recommend separate limits per purpose, plus one platform-wide monthly ceiling over all AI spend** | Owner | 2026-12-12 | Found by the platform-configuration brainstorm; a shared pool lets one feature starve the other, while separate pools alone have no overall ceiling | open |
| Q22 | Released to a few sellers first, or to everyone? | Everyone at once when each subfeature ships. The feature switch stays, as an off switch | Owner | 2026-12-12 | Owner's call: one store, one seller base; the cost is that each subfeature must ship complete | decided |
| Q23 | How do we know it worked? | Seven measures, M1–M7 in spec.md, recorded from listing-drafts on, with low-star reviews as the guardrail (Q26) | Owner | 2026-12-12 | Asked for by the owner; targets proposed by Claude and the owner's to change | decided |
| Q24 | Is the programme's high-level design accepted? | hld.md D1–D14: a draft is a state of the product; Go live is one command; AI text gets its own port in content; orchestration in listing; questions from readiness; one product in the request, bulk on the worker | Owner | 2026-12-12 | Decided once so no subfeature's TRD decides the shared shape alone | open |
| Q25 | Where are the success measures read? | A saved query for now; an admin widget later | Claude · reversible | 2026-12-12 | Recording them is what cannot be added later; a screen can | parked |
| Q26 | Should the guardrail be returns "not as described"? | Yes once returns record a reason; until then 1–2 star reviews stand in | Claude · reversible | 2026-12-12 | Returns carry no reason today and the customer-return flow is not yet specified (shipment-lifecycle) | parked |

## Parked (Later)
- Q8 — Platform configuration: its own brainstorm, started 2026-12-12 in a separate session.
- Q9 — Buyer-facing voice note: BACKLOG, Phase 12.
- Q26 — Return reasons as the guardrail: with the customer-return flow.
- Q25 — Admin widget for the success measures: BACKLOG, Phase 12.
