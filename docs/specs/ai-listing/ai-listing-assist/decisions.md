# Decisions — ai-listing/ai-listing-assist

- **Verified:** 2026-12-13

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented ones (ADR-0062).
> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids. The
> programme's (../decisions.md) and product-form's decisions bind here and are not repeated.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | What does a suggestion fill? | Name, description, up to five key points, and a category from the platform's own list | Claude · reversible | 2026-12-12 | The fields a blank form loses sellers on; the owner asked for the description box (spike.md) | decided |
| Q2 | What does it never fill? | Price, MRP, stock, weight, brand, barcode, SKU | Claude · reversible | 2026-12-12 | Money is the server's (Invariants 1, 3); weight prices shipping; a guessed brand is a counterfeit claim | decided |
| Q3 | Does it answer the product type's questions (fabric, sleeve…) from permitted answers? | Not in this feature | Claude · reversible | 2026-12-12 | The type is known only after the category is chosen, so it is a second pass; R7 points the seller at the gaps instead | parked |
| Q4 | What language is the suggestion written in? | See programme Q3, Q27 | Owner | 2026-12-12 | Not repeated here (programme decisions bind). Was: restated programme Q3 | decided |
| Q5 | How many may a shop ask for? | See programme Q4, Q29, Q31, Q38 | Owner | 2026-12-12 | Not repeated here. Was: restated programme Q4 | decided |
| Q6 | Is it free or a paid feature? | See programme Q5, Q41 | Owner | 2026-12-12 | Not repeated here. Was: restated programme Q5 | decided |
| Q7 | Must the seller confirm each suggested field before Put on sale? | No. Suggested fields are marked and listed on Review; Put on sale, or saving a product on sale, counts as checking them | Claude · reversible | 2026-12-13 | ADR-0053: readiness advises and never gates; a forced tick per field is tapped through unread. Was: "saving counts as checking" only | decided |
| Q8 | What if a field is already filled, or filled while waiting? | Never replaced; the suggested text is offered beside it with "Use this" | Claude · reversible | 2026-12-13 | The seller's own words outrank a suggestion; the HLD applies suggestions only to fields still empty (D10). Was: did not cover typing while waiting | decided |
| Q9 | Drafts only, or products already on sale too? | Both, in the same step of the same form; on a product on sale the suggestion fills the form only and reaches buyers when the seller saves | Claude · reversible | 2026-12-13 | Thin existing listings are where much of the gain is, and no AI text reaches a buyer unseen (programme hld.md D10). Was: both, without the save rule | decided |
| Q10 | Spoken notes instead of typed ones? | Its own subfeature, voice-input (programme Q1) | Owner | 2026-12-12 | A new input on the same engine. Was: parked as Later in this feature | parked |
| Q11 | Suggestions for many products in one go? | Its own subfeature, bulk-photo-drop (programme Q1, Q14–Q16) | Owner | 2026-12-12 | The owner's priority after drafts and this. Was: parked as Later in this feature | parked |
| Q12 | An admin screen of AI spend by shop? | Not in this feature; the cost is recorded (R12) so it can be built later | Claude · reversible | 2026-12-12 | A new screen and audience | parked |
| Q13 | Platform-wide spend limits? | See programme Q6, Q30, Q36 | Owner | 2026-12-12 | Not repeated here. Was: restated programme Q6 | decided |
| Q14 | Which model, and does the call run in the request or on the worker? | Gemini Flash by configuration (programme Q7); one product's suggestion in the seller's request, tied to its abort signal (programme hld.md D7) | Owner | 2026-12-13 | One product's suggestion should arrive in seconds; bulk uses the worker and the batch tier (programme Q37). Was: open, by Claude | decided |
| Q15 | How many tokens does a photo cost? | Up to 1,120 at Google's default; we send a stated medium resolution (about 560) and cap thinking (programme Q32) | Owner | 2026-12-13 | Google's media-resolution docs, read 2026-12-13 by the fresh-context review. Was: open, 258 or 1,120 | decided |
| Q16 | Drafts kept on the server, across devices? | Its own subfeature, listing-drafts, built first (programme Q1, Q11) | Owner | 2026-12-12 | Everything writes into a draft. Was: parked as Later in this feature | parked |
| Q17 | Should the suggestion show what buyers will still ask? | Yes, up to three of the questions readiness still has for the product's type and channels, ranked by readiness; none shown when none are left | Claude · reversible | 2026-12-13 | The owner's aim is teaching that details sell; the questions come from readiness, never the model (programme Q17, hld.md D9). Was: "what the photos and notes did not say" | decided |
| Q18 | May product photos (including faces) and notes be sent to an outside AI provider? | Yes, once the provider's paid terms are confirmed not to train on them and the privacy notice says so (R15) | Owner | 2026-12-13 | Notes and faces are new kinds of data beyond image enhancement's product photos. Was: yes, by Claude, on image enhancement's precedent | decided |
| Q19 | What is the request time limit through Cloudflare Tunnel, and does a suggestion fit inside it? | First check of the TRD | Claude · reversible | 2026-12-13 | ADR-0087 routes every request through the tunnel; the limit is unverified (spike.md) | open |
| Q20 | How long does the seller wait for a suggestion? | At most 15 seconds, typing and moving between steps the whole time; then "fill it in yourself" | Claude · reversible | 2026-12-13 | A phone seller won't watch a spinner longer; the server's own limit sits below it and the tunnel's (Q19) | decided |
| Q21 | Is the seller told when another ask will count as another product? | Yes: after the third ask on one product, before the fourth tap, the line under the button says "Asking again here counts as another product." | Claude · reversible | 2026-12-13 | Programme Q31 makes the fourth count; a limit the seller can't see coming feels like a trick | decided |
| Q22 | How long may the notes be? | 2,000 characters, the counter showing from 1,800 | Claude · reversible | 2026-12-13 | A two-minute spoken note runs to about 1,500 characters, more in Gujarati or Urdu script (voice-input Q12); 2,000 still bounds the call's input to about a thousand tokens or two in Indian scripts. Was: 500, the counter from 400 | decided |
| Q23 | When does the remaining count show? | Only at five or fewer left of whichever limit is closer, as R10 says; the prototype's always-on "46 of today's 50 left" on screen 3 was shape, not copy | Claude · reversible | 2026-12-13 | R10 and prototype screen 13 agree; a count on every tap makes a free action feel rationed | decided |
| Q24 | Does Writing show per-field progress ticks, as prototype screen 4 does? | No: one line, "Writing your listing…", with what is being read; the reply arrives whole, so ticks would be invented | Claude · reversible | 2026-12-13 | A progress display that isn't real teaches the seller to distrust the others | decided |
| Q25 | Is the seller told that contact details were left out of a suggestion? | Yes, one line: "We left out contact details — buyers reach you through Bhendi-Bazaar.Com." | Claude · reversible | 2026-12-13 | A missing phone number looks like a bug unless explained, and the line teaches the rule (programme Q35) | decided |
| Q26 | "Key points" (specs, prototype) or "Key features" (today's field)? | The form keeps its shipped label "Key features"; the specs' "key points" name the same field | Claude · reversible | 2026-12-13 | Renaming a shipped field for one feature would make two words for one thing | decided |
| Q27 | Is "AI listing" off shown as a plan lock (LockedAction and its plan sheet)? | No: it says "Write it for me isn't available right now." The plan sheet sells a paid feature, and AI listing is free (programme Q5) | Claude · reversible | 2026-12-13 | A price sheet for something nobody can buy would mislead | decided |
| Q28 | Are the privacy notice's new words (ux.md copy deck) approved? | Recommend approving the drafted paragraph; it names no provider, so a change of provider needs no new notice, and its no-training sentence stands only once R15's terms check passes | Owner | 2026-12-13 | Legal wording is the owner's (R15; next-steps "Owner, before the AI parts are released") | open |
| Q29 | What happens to a reply that comes after the 15-second wait, and does an abandoned ask count? | The server stops waiting before 15 seconds and never applies anything later; an abandoned or timed-out ask counts as one of the product's three and against the shop's limits, since it may have been billed | Claude · reversible | 2026-12-13 | "Nothing you typed has changed" must stay true (Q20, hld.md D7); the ledger records it as possibly billed (hld.md D4) | decided |
| Q30 | The seller puts the draft on sale while a suggestion is being written. Is it applied? | No: once the product is on sale the reply is offered under its fields, as on a product on sale, and reaches buyers only through Save | Claude · reversible | 2026-12-13 | A suggestion never reaches a buyer unsaved (hld.md D10) | decided |
| Q31 | A field the seller touched during the wait but whose autosave hasn't landed: whose is it? | The seller's: the device treats any field touched since the ask as filled, shows the suggestion under it, and its pending save wins | Claude · reversible | 2026-12-13 | Q8 and R5 promise typing is never replaced, whatever the timing of autosave | decided |
| Q32 | At the daily or monthly count, can a product already written today be asked again? | Yes: the counts refuse only a new product; asks two and three on a counted product still work. The shop's ₹750 shows the monthly message | Claude · reversible | 2026-12-13 | Programme Q31 counts three asks as one product; the money limits (Q38, Q6, Q30) refuse any call | decided |
| Q33 | The feature is switched off while a call is in flight. Is the reply used? | Yes: the call was checked and reserved before it started, so it finishes and applies; the next tap is refused | Claude · reversible | 2026-12-13 | The call is already paid for (hld.md D6); dropping it would waste it without protecting anyone | decided |
| Q34 | The seller removes a photo while a suggestion is being written. Is it applied? | No: the reply is not used, and the panel offers "Write it again?" | Claude · reversible | 2026-12-13 | A removed photo is often of another product, and the suggestion would describe it | decided |

## Changes to shipped behaviour
- image-enhancement — the platform's ₹500 a day cap in UTC is joined by a ₹5,000 monthly limit for
  all shops and the ₹10,000 ceiling over all AI, counted in Indian time; image enhancement pauses when
  either is reached (programme Q30, Q36; R17). image-enhancement's spec, which has no decision log,
  is updated when this is built.

## Parked (Later)
- Q3 — Answering the type's questions from permitted answers: BACKLOG, Phase 12.
- Q10 — Voice notes: the voice-input subfeature.
- Q11 — Bulk: the bulk-photo-drop subfeature.
- Q12 — Admin AI spend screen: BACKLOG, Phase 12.
- Q16 — Server-side drafts: the listing-drafts subfeature, built first.
