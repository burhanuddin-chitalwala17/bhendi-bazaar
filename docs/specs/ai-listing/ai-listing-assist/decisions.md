# Decisions — ai-listing/ai-listing-assist

- **Verified:** 2026-12-12

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented ones (ADR-0062).
> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids. The
> programme's (../decisions.md) and product-form's decisions bind here and are not repeated.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | What does the draft fill? | Name, description, up to five key points, and a suggested category from the platform's own list | Claude · reversible | 2026-12-12 | The fields a blank form loses sellers on; the owner asked for the description box (spike.md) | decided |
| Q2 | What does it never fill? | Price, MRP, stock, weight, brand, barcode, SKU | Claude · reversible | 2026-12-12 | Money is the server's (Invariants 1, 3); weight prices shipping; a guessed brand is a counterfeit claim | decided |
| Q3 | Does it answer the product type's questions (fabric, sleeve…) from permitted answers? | Not in this feature | Claude · reversible | 2026-12-12 | The type is known only after the category is chosen, so it is a second pass; R7 points the seller at the gaps instead | parked |
| Q4 | What language is the draft written in? | English; notes in English, Hindi, Gujarati, Urdu or Hinglish (programme Q3) | Owner | 2026-12-12 | Buyers search in English and marketplaces require it. Was: recommend English, open | decided |
| Q5 | How many drafts may a shop ask for in a day? | 50 products (programme Q4) | Owner | 2026-12-12 | Covers a bulk day. Was: recommend 20, open | decided |
| Q6 | Is it free or a paid feature? | Free for now, behind its own feature switch (programme Q5) | Owner | 2026-12-12 | Can move to a paid plan without a code change. Was: recommendation, open | decided |
| Q7 | Must the seller confirm each drafted field before saving? | No. Drafted fields are marked and listed on Review; saving counts as checking them | Claude · reversible | 2026-12-12 | ADR-0053: readiness advises and never gates. A forced tick per field is tapped through unread | decided |
| Q8 | What if a field is already filled? | Never replaced; the drafted text is offered beside it with "Use this" | Claude · reversible | 2026-12-12 | The seller's own words outrank a guess; mirrors the edit-rebase rule in product-form Q11 | decided |
| Q9 | New products only, or editing too? | Both: the same step of the same form | Claude · reversible | 2026-12-12 | Thin existing listings are where most of the gain is; one form, one behaviour | decided |
| Q10 | Spoken notes instead of typed ones? | Its own subfeature, voice-input (programme Q1) | Owner | 2026-12-12 | A new input on the same engine. Was: parked here | parked |
| Q11 | Draft many products in one go? | Its own subfeature, bulk-photo-drop (programme Q1, Q14–Q16) | Owner | 2026-12-12 | The owner's priority after drafts and this engine. Was: parked here | parked |
| Q12 | An admin screen of AI spend by shop? | Not in this feature; the cost is recorded (R12) so it can be built later without loss | Claude · reversible | 2026-12-12 | A new screen and audience | parked |
| Q13 | Platform-wide monthly spend limit? | ₹5,000 a month, changeable (programme Q6) | Owner | 2026-12-12 | Stops a runaway bill. Was: recommend ₹5,000, open | decided |
| Q14 | Which provider and model, and does the call run in the request or on the worker? | Gemini Flash, chosen by configuration (programme Q7, Q8). Request or worker is for the TRD; bulk will need the worker | Claude · reversible | 2026-12-12 | spike.md leans to a sibling text port in content and an in-request call with a short timeout. Was: provider open too | open |
| Q15 | How many tokens a photo costs on the chosen model, so the price rule is exact | For the TRD, read from the provider's current docs | Claude · reversible | 2026-12-12 | Sources say 258 or 1,120 per image: up to 3× on cost | open |
| Q16 | Drafts kept on the server, across devices? | Its own subfeature, listing-drafts, built first (programme Q1, Q11) | Owner | 2026-12-12 | Everything writes into a draft. Was: parked as a separate feature | parked |
| Q17 | Should the draft show what buyers will still ask? | Yes, up to three gaps, each linking to where it is answered | Claude · reversible | 2026-12-12 | The owner's aim is teaching sellers that details sell; this teaches on the seller's own product | decided |
| Q18 | Are photos sent to an outside AI provider acceptable? | Yes, on the same terms as image enhancement, which already sends product photos to Gemini | Claude · reversible | 2026-12-12 | Precedent within ADR-0076; no new kind of data leaves | decided |

## Parked (Later)
- Q3 — Answering the type's questions from permitted answers: BACKLOG, Phase 12.
- Q10 — Voice notes: the voice-input subfeature.
- Q11 — Bulk: the bulk-photo-drop subfeature.
- Q12 — Admin AI spend screen: BACKLOG, Phase 12.
- Q16 — Server-side drafts: the listing-drafts subfeature, built first.
